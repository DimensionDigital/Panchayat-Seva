#!/usr/bin/env python3
"""Inspect authorized testers and privacy-safe webhook rejection evidence. No secrets printed."""
from pathlib import Path
import re
import subprocess

ENV = Path("/home/unnamed/panchayat-seva/.env")
NEW_WA = "919731601949"
TARGET_CODE = "DEMO-1002"


def env_value(key: str) -> str:
    for line in ENV.read_text().splitlines():
        if line.startswith(key + "="):
            return line.split("=", 1)[1]
    return ""


def mask_wa(wa: str) -> str:
    if len(wa) < 6:
        return "***"
    return wa[:4] + "****" + wa[-3:]


recipients_raw = env_value("AUTHORIZED_TEST_RECIPIENTS")
print(f"APP_MODE={env_value('APP_MODE')}")
print(f"WHATSAPP_ENABLED={env_value('WHATSAPP_ENABLED')}")
print(f"GRAPH_API_VERSION={env_value('GRAPH_API_VERSION')}")
print(f"token_present={bool(env_value('WHATSAPP_ACCESS_TOKEN'))}")
print(f"phone_id_present={bool(env_value('WHATSAPP_PHONE_NUMBER_ID'))}")
print(f"app_id_present={bool(env_value('META_APP_ID') or env_value('WHATSAPP_APP_ID'))}")

parts = [p.strip() for p in recipients_raw.split(",") if p.strip()]
print(f"env_recipient_count={len(parts)}")
for part in parts:
    bits = part.split(":")
    wa = bits[0] if bits else ""
    code = bits[1] if len(bits) > 1 else ""
    label = bits[2] if len(bits) > 2 else ""
    print(f"env_recipient wa={mask_wa(wa)} code={code} label={label} is_new={wa == NEW_WA}")

sql = f"""
SELECT at.wa_id, at.label, at.enabled, dc.code, dc.registered_wa_id IS NOT NULL AS registered
FROM authorized_testers at
JOIN demo_citizens dc ON dc.id = at.citizen_id
ORDER BY dc.code;
SELECT code, registered_wa_id IS NOT NULL AS registered,
       CASE WHEN registered_wa_id IS NULL THEN 'none' ELSE left(registered_wa_id,4) || '****' || right(registered_wa_id,3) END AS masked_reg
FROM demo_citizens
WHERE code IN ('DEMO-1001','DEMO-1002','DEMO-1003')
ORDER BY code;
SELECT COUNT(*) AS unauthorized_events
FROM audit_events
WHERE action = 'webhook.unauthorized_recipient';
SELECT COUNT(*) AS inbound_for_new
FROM inbound_events
WHERE wa_id = '{NEW_WA}';
SELECT COUNT(*) AS ignored_for_new
FROM inbound_events
WHERE wa_id = '{NEW_WA}' AND processing = 'ignored';
SELECT COUNT(*) AS sessions_for_new
FROM conversation_sessions
WHERE wa_id = '{NEW_WA}';
"""

cmd = [
    "docker",
    "compose",
    "-p",
    "panchayat-seva",
    "-f",
    "infra/docker/compose.server.yml",
    "exec",
    "-T",
    "postgres",
    "psql",
    "-U",
    "panchayat",
    "-d",
    "panchayat_seva",
    "-c",
    sql,
]
print("---db---")
result = subprocess.run(cmd, cwd="/home/unnamed/panchayat-seva", capture_output=True, text=True)
print(result.stdout)
if result.returncode != 0:
    print(result.stderr)
    raise SystemExit(result.returncode)

# Check whether DEMO-1002 is free in env recipients
codes = [p.split(":")[1] for p in parts if ":" in p]
print(f"demo_1002_in_env={TARGET_CODE in codes}")
print(f"new_wa_in_env={any(p.startswith(NEW_WA + ':') for p in parts)}")
