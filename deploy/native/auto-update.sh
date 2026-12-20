#!/usr/bin/env bash
# main dalında yeni commit varsa deploy.sh'ı çalıştırır. quadra-lab-update.timer her 5 dakikada bir çağırır.
set -euo pipefail
cd /opt/quadra-lab
sudo -u quadra git fetch --quiet origin main
LOCAL=$(sudo -u quadra git rev-parse HEAD)
REMOTE=$(sudo -u quadra git rev-parse origin/main)
if [ "$LOCAL" != "$REMOTE" ]; then
  echo "Yeni sürüm: ${LOCAL:0:7} -> ${REMOTE:0:7}"
  exec bash /opt/quadra-lab/deploy/native/deploy.sh
fi
