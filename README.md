# Panchayat Seva demonstration

Internal WhatsApp-first citizen-service proof of concept for a board demonstration. Every citizen record is synthetic. This is not a government service and it is not production software.

The live citizen channel is WhatsApp. A separate invitation-gated browser app demonstrates the same conversation engine without calling Meta. The administrative console is a local website. PostgreSQL is the system of record.

## What you need

- Node.js 22 or newer, below 27. This machine used Node.js 22.20.0. Current Active LTS at the time of the build was 26.15.0.
- Docker Desktop, for PostgreSQL 18.
- A Meta WhatsApp development app, only when you are ready to send live test messages. The local build runs with WhatsApp sending turned off.

The npm installed with the portable Node build on this machine is missing some command files. Use the `node` commands below. `npm install --ignore-scripts` is the install command that completed successfully here.

## Start

From PowerShell, in this folder:

```powershell
docker compose up -d postgres
npm install --ignore-scripts
node .\scripts\generate-secrets.mjs
node .\node_modules\typescript\bin\tsc -p .\packages\contracts\tsconfig.json
node .\apps\api\node_modules\prisma\build\index.js generate
node .\apps\api\node_modules\prisma\build\index.js migrate deploy
node --import tsx .\apps\api\prisma\seed.ts
node .\node_modules\typescript\bin\tsc -p .\apps\api\tsconfig.build.json
node .\apps\api\scripts\copy-assets.mjs
node .\apps\api\dist\main.js
```

In a second terminal, from `apps\admin`:

```powershell
node ..\..\node_modules\next\dist\bin\next dev -H 127.0.0.1 -p 3000
```

In a third terminal, from `apps\demo`:

```powershell
node ..\..\node_modules\next\dist\bin\next dev -H 127.0.0.1 -p 3002
```

Open `http://127.0.0.1:3000`. Sign in with a username from `secrets\demo-admin-credentials.txt`. Open `http://127.0.0.1:3002` to start a browser demonstration session. No invitation code is required. The API listens on `http://127.0.0.1:3001`. These ports stay on this computer unless an authorized office deploy publishes the LAN ports.

`generate-secrets.mjs` fills `ADMIN_SESSION_SECRET` and `WEBHOOK_VERIFY_TOKEN` in `.env` and does not print them. The seed writes administrator passwords only into `secrets\demo-admin-credentials.txt`. Re-running the seed does not rotate those passwords.

## Test

From `apps\api`:

```powershell
node --import tsx .\scripts\run-tests.ts
$env:PILOT_DB_TESTS = "1"
node --import tsx .\scripts\run-tests.ts
```

The first command is the in-memory and unit suite. The second also runs the PostgreSQL isolation test and requires the migrated, seeded database.

## Reset and password rotation

Both commands refuse to run unless `APP_MODE=demo` and the confirmation argument is exact. From `apps\api`:

```powershell
node --import tsx .\src\scripts\reset-demo.ts RESET-DEMO-DATA
node --import tsx .\src\scripts\rotate-admins.ts ROTATE-DEMO-PASSWORDS
```

Reset clears sessions, consents, grievances, evidence files, notifications, queues, audit events, and WhatsApp registration. It keeps the synthetic citizens, schemes, applications, benefits, locations, and administrator accounts.

## Stop

Stop the two Node processes, then:

```powershell
docker compose stop postgres
```

## Live WhatsApp

Leave `WHATSAPP_ENABLED=false` until the Meta development credentials are in `.env`. Instructions are in `docs\META-WEBHOOK.md`. Live WhatsApp delivery has not been verified in this build.

## Further reading

- `docs\ARCHITECTURE.md`
- `docs\CLIENT-DEMO-FRONTEND.md`
- `docs\WORKFLOWS.md`
- `docs\BOARD-DEMONSTRATION.md`
- `docs\SECURITY-LIMITATIONS.md`
