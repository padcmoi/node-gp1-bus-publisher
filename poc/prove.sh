#!/usr/bin/env bash
# Proves the library end to end, then cleans up (KEEP=1 leaves the stack running):
#   1. builds the library and the POC's NestJS application, starts the GED Messenger stand-in and the application;
#   2. sends every example and checks what GED Messenger delivered to GP1, key for key and file for file;
#   3. restarts GED Messenger and proves again that values and files still reach GP1.
set -euo pipefail
cd "$(dirname "$0")"

if [ "${KEEP:-0}" != "1" ]; then
  trap 'docker compose --profile proof down -v --rmi local >/dev/null 2>&1' EXIT
fi

echo "== Build and start"
docker compose up -d --build --wait ged-messenger nestjs-app

echo "== Every example"
docker compose run --rm proof

echo "== GED Messenger restarted, the application still reaches it"
docker compose restart ged-messenger
docker compose up -d --wait ged-messenger nestjs-app
docker compose run --rm proof apres-redemarrage/dossier-bail.json apres-redemarrage/mail-quittance.json
