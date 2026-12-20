#!/usr/bin/env bash
# Sunucuda son kodu çekip yeniden kurar. GitHub Actions her main güncellemesinde bunu çalıştırır.
set -euo pipefail
cd "$(dirname "$0")/.."
git fetch --quiet origin main
git reset --hard --quiet origin/main
cd deploy
docker compose up -d --build --remove-orphans
docker image prune -f >/dev/null
for i in $(seq 1 30); do
  if docker compose exec -T api curl -fsS http://localhost:8000/healthz >/dev/null 2>&1; then
    echo "Quadra Lab ayakta: $(git rev-parse --short HEAD)"; exit 0
  fi
  sleep 2
done
echo "API sağlık kontrolü başarısız"; docker compose logs --tail 50 api; exit 1
