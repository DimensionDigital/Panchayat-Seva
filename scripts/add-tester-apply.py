#!/usr/bin/env python3
"""Add second authorized WhatsApp tester. Preserve the original recipient. No secrets printed."""
from pathlib import Path
import json
import subprocess
import urllib.error
import urllib.request

ENV = Path("/home/unnamed/panchayat-seva/.env")
NEW_WA = "919731601949"
NEW_CODE = "DEMO-1002"
NEW_LABEL = "Board tester 2"


def env_map() -> dict[str, str]:
    values = {}
    for line in ENV.read_text().splitlines():
        if "=" in line and not line.startswith("#"):
            key, value = line.split("=", 1)
            values[key] = value
    return values


def write_env(values: dict[str, str], original_lines: list[str]) -> None:
    seen = set()
    out = []
    for line in original_lines:
        if "=" in line and not line.startswith("#"):
            key = line.split("=", 1)[0]
            if key in values:
                out.append(f"{key}={values[key]}")
                seen.add(key)
                continue
        out.append(line)
    for key, value in values.items():
        if key not in seen:
            out.append(f"{key}={value}")
    ENV.write_text("\n".join(out) + "\n")


def mask_wa(wa: str) -> str:
    return wa[:4] + "****" + wa[-3:] if len(wa) >= 6 else "***"


def parse_recipients(raw: str) -> list[dict[str, str]]:
    rows = []
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        bits = part.split(":")
        rows.append(
            {
                "waId": bits[0],
                "citizenCode": bits[1] if len(bits) > 1 else "",
                "label": ":".join(bits[2:]) if len(bits) > 2 else "",
            }
        )
    return rows


def recipients_to_env(rows: list[dict[str, str]]) -> str:
    return ",".join(f"{r['waId']}:{r['citizenCode']}:{r['label']}" for r in rows)


def compose(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["docker", "compose", "-p", "panchayat-seva", "-f", "infra/docker/compose.server.yml", *args],
        cwd="/home/unnamed/panchayat-seva",
        capture_output=True,
        text=True,
        check=False,
    )


values = env_map()
original_lines = ENV.read_text().splitlines()
rows = parse_recipients(values.get("AUTHORIZED_TEST_RECIPIENTS", ""))
print(f"before_count={len(rows)}")
for row in rows:
    print(f"before wa={mask_wa(row['waId'])} code={row['citizenCode']} label={row['label']}")

if any(row["waId"] == NEW_WA for row in rows):
    print("new_recipient_already_present=True")
else:
    if any(row["citizenCode"] == NEW_CODE for row in rows):
        raise SystemExit(f"{NEW_CODE} is already assigned in AUTHORIZED_TEST_RECIPIENTS")
    rows.append({"waId": NEW_WA, "citizenCode": NEW_CODE, "label": NEW_LABEL})
    values["AUTHORIZED_TEST_RECIPIENTS"] = recipients_to_env(rows)
    write_env(values, original_lines)
    print("new_recipient_added=True")

print(f"after_count={len(rows)}")
for row in rows:
    print(f"after wa={mask_wa(row['waId'])} code={row['citizenCode']} label={row['label']}")

# Record current API image before recreate
images = compose("images", "api")
print("---images_before---")
print(images.stdout.strip())

print("---recreate_api---")
recreate = compose("up", "-d", "--no-deps", "--force-recreate", "api")
print(recreate.stdout)
print(recreate.stderr)
if recreate.returncode != 0:
    raise SystemExit(recreate.returncode)

# Wait for healthy
import time

healthy = False
for _ in range(40):
    time.sleep(3)
    ps = compose("ps", "api")
    if "(healthy)" in ps.stdout:
        healthy = True
        break
print(f"api_healthy={healthy}")
print(ps.stdout)

logs = compose("logs", "api", "--tail", "40")
print("---api_logs---")
print(logs.stdout)

# DB verification
sql = f"""
SELECT at.wa_id, at.label, at.enabled, dc.code, dc.registered_wa_id IS NOT NULL AS citizen_registered
FROM authorized_testers at
JOIN demo_citizens dc ON dc.id = at.citizen_id
ORDER BY dc.code;
SELECT code, registered_wa_id IS NOT NULL AS registered
FROM demo_citizens WHERE code = '{NEW_CODE}';
SELECT COUNT(*) AS sessions_for_new FROM conversation_sessions WHERE wa_id = '{NEW_WA}';
SELECT COUNT(*) AS testers FROM authorized_testers WHERE enabled;
"""
db = compose("exec", "-T", "postgres", "psql", "-U", "panchayat", "-d", "panchayat_seva", "-c", sql)
print("---db_after---")
print(db.stdout)
if db.returncode != 0:
    print(db.stderr)
    raise SystemExit(db.returncode)

# Token debug without printing the token
token = values.get("WHATSAPP_ACCESS_TOKEN", "")
app_id = values.get("META_APP_ID") or values.get("WHATSAPP_APP_ID") or ""
app_secret = values.get("META_APP_SECRET") or values.get("WHATSAPP_APP_SECRET") or ""
graph = values.get("GRAPH_API_VERSION", "v25.0")
print(f"graph={graph}")
if not token or not app_id or not app_secret:
    print("token_check=skipped_missing_fields")
else:
    url = f"https://graph.facebook.com/{graph}/debug_token?input_token={token}&access_token={app_id}|{app_secret}"
    try:
        with urllib.request.urlopen(url, timeout=30) as resp:
            payload = json.loads(resp.read().decode())
        data = payload.get("data", {})
        print(f"token_http=200")
        print(f"token_valid={data.get('is_valid')}")
        print(f"token_type={data.get('type')}")
        print(f"token_expires_at={data.get('expires_at')}")
        scopes = data.get("scopes") or []
        print(f"token_scopes={','.join(scopes)}")
        print(f"token_app_id_match={str(data.get('app_id')) == str(app_id)}")
    except urllib.error.HTTPError as err:
        print(f"token_http={err.code}")
        print("token_valid=False")
    except Exception as err:
        print(f"token_check_error={type(err).__name__}")

images_after = compose("images", "api")
print("---images_after---")
print(images_after.stdout.strip())
ps_all = compose("ps")
print("---ps---")
print(ps_all.stdout)
