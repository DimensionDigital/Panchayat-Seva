#!/bin/sh
# Interactive WhatsApp credential setup. Values are read from the terminal
# without echo and are written only into the gitignored server environment file.
set -eu
ROOT="$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)"
ENV_FILE="$ROOT/.env"
TTY=/dev/tty

if [ ! -f "$ENV_FILE" ]; then
  echo "Environment file is missing. Refusing to continue." >&2
  exit 1
fi
if [ ! -r "$TTY" ] || [ ! -w "$TTY" ]; then
  echo "A terminal is required. Run this script from an SSH session." >&2
  exit 1
fi

read_hidden() {
  printf '%s' "$1" >"$TTY"
  stty -echo <"$TTY"
  IFS= read -r REPLY <"$TTY"
  stty echo <"$TTY"
  printf '\n' >"$TTY"
}

read_visible() {
  printf '%s' "$1" >"$TTY"
  IFS= read -r REPLY <"$TTY"
}

read_hidden "WhatsApp access token: "
ACCESS_TOKEN=$REPLY
read_hidden "Meta app secret: "
APP_SECRET=$REPLY
read_visible "Phone number ID: "
PHONE_NUMBER_ID=$REPLY
read_visible "WhatsApp Business Account ID: "
WABA_ID=$REPLY
read_visible "Meta app ID: "
APP_ID=$REPLY
read_visible "Graph API version [v25.0]: "
GRAPH_API_VERSION=${REPLY:-v25.0}
read_visible "Authorized recipients (9198XXXXXXXX:DEMO-1001:Board tester 1, ...): "
RECIPIENTS=$REPLY
read_visible "Type ENABLE to turn WhatsApp on, or press Enter to keep it off: "
ENABLE_WORD=$REPLY

export ACCESS_TOKEN APP_SECRET PHONE_NUMBER_ID WABA_ID APP_ID GRAPH_API_VERSION RECIPIENTS ENABLE_WORD ENV_FILE
python3 - <<'PY'
import os, re, sys
from pathlib import Path

def fail(message):
    print(message, file=sys.stderr)
    sys.exit(1)

token = os.environ["ACCESS_TOKEN"]
secret = os.environ["APP_SECRET"]
phone = os.environ["PHONE_NUMBER_ID"].strip()
waba = os.environ["WABA_ID"].strip()
app_id = os.environ["APP_ID"].strip()
graph = os.environ["GRAPH_API_VERSION"].strip() or "v25.0"
recipients = os.environ["RECIPIENTS"].strip()
enable = os.environ["ENABLE_WORD"].strip() == "ENABLE"

if any(ch.isspace() for ch in token) or len(token) < 20:
    fail("Access token is empty or contains whitespace.")
if any(ch.isspace() for ch in secret) or len(secret) < 16:
    fail("App secret is empty or too short.")
if not re.fullmatch(r"\d{6,20}", phone):
    fail("Phone number ID must be 6 to 20 digits.")
if not re.fullmatch(r"\d{6,20}", waba):
    fail("Business account ID must be 6 to 20 digits.")
if not re.fullmatch(r"\d{6,20}", app_id):
    fail("Meta app ID must be 6 to 20 digits.")
if not re.fullmatch(r"v\d+\.\d+", graph):
    fail("Graph API version must look like v25.0.")
parts = [part.strip() for part in recipients.split(",") if part.strip()]
if enable and not parts:
    fail("At least one authorized test recipient is required before WhatsApp can be enabled.")
for part in parts:
    wa, code, *label = part.split(":")
    if not re.fullmatch(r"\d{8,15}", wa) or not re.fullmatch(r"DEMO-\d{4}", code):
        fail("Recipients must look like 9198XXXXXXXX:DEMO-1001:Board tester 1")
    if any(ch in "".join(label) for ch in "\r\n"):
        fail("Recipient labels cannot contain line breaks.")

updates = {
    "WHATSAPP_ACCESS_TOKEN": token,
    "WHATSAPP_PHONE_NUMBER_ID": phone,
    "WHATSAPP_BUSINESS_ACCOUNT_ID": waba,
    "META_APP_ID": app_id,
    "META_APP_SECRET": secret,
    "GRAPH_API_VERSION": graph,
    "AUTHORIZED_TEST_RECIPIENTS": recipients,
    "WHATSAPP_ENABLED": "true" if enable else "false",
}
path = Path(os.environ["ENV_FILE"])
lines = path.read_text(encoding="utf-8").splitlines()
seen = set()
rewritten = []
for line in lines:
    key = line.split("=", 1)[0]
    if key in updates:
        rewritten.append(f"{key}={updates[key]}")
        seen.add(key)
    else:
        rewritten.append(line)
for key, value in updates.items():
    if key not in seen:
        rewritten.append(f"{key}={value}")
temporary = path.with_suffix(".env.tmp")
temporary.write_text("\n".join(rewritten) + "\n", encoding="utf-8")
os.chmod(temporary, 0o600)
temporary.replace(path)
print("whatsapp-enabled" if enable else "whatsapp-disabled")
print(f"recipients {len(parts)}")
PY
unset ACCESS_TOKEN APP_SECRET PHONE_NUMBER_ID WABA_ID APP_ID GRAPH_API_VERSION RECIPIENTS ENABLE_WORD

cd "$ROOT"
docker compose -p panchayat-seva -f infra/docker/compose.server.yml up -d --no-deps --force-recreate api
echo "API container recreated with the updated environment."
