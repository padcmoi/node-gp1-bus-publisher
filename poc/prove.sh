#!/usr/bin/env bash
# Proves the library end to end, then cleans up (KEEP=1 leaves the stack running):
#   1. builds the library and the POC's NestJS application, starts RabbitMQ, the GP1 stand-in, the GED Messenger
#      stand-in and the application;
#   2. sends every example and checks what GP1 received, key for key and file for file;
#   3. restarts RabbitMQ and proves again that values and files still reach GP1.
set -euo pipefail
cd "$(dirname "$0")"

if [ "${KEEP:-0}" != "1" ]; then
  trap 'docker compose --profile proof down -v --rmi local >/dev/null 2>&1' EXIT
fi

echo "== Build and start"
docker compose up -d --build --wait rabbitmq gp1-reader ged-messenger nestjs-app

echo "== Every example"
docker compose run --rm proof

echo "== RabbitMQ restarted, the application reconnects"
docker compose restart rabbitmq
docker compose up -d --wait rabbitmq gp1-reader ged-messenger nestjs-app
docker compose run --rm proof examples/03-bail.json apres-redemarrage/mail-quittance.json
