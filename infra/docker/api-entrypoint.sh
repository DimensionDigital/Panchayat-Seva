#!/bin/sh
set -eu
mkdir -p /data/evidence /app/secrets
chown -R node:node /data/evidence /app/secrets
cd /app/apps/api
setpriv --reuid=node --regid=node --init-groups -- node /app/apps/api/node_modules/prisma/build/index.js migrate deploy
setpriv --reuid=node --regid=node --init-groups -- node --import tsx prisma/seed.ts
if [ -n "${HOST_UID:-}" ] && [ -f /app/secrets/demo-admin-credentials.txt ]; then
  chown "${HOST_UID}:${HOST_UID}" /app/secrets/demo-admin-credentials.txt
  chmod 600 /app/secrets/demo-admin-credentials.txt
fi
chmod 755 /app/secrets
exec setpriv --reuid=node --regid=node --init-groups -- node dist/main.js
