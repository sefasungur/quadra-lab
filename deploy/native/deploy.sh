#!/usr/bin/env bash
# Docker'sız kurulum (CyberPanel sunucusu): son kodu çeker, bağımlılıkları kurar, servisi yeniden başlatır.
# root olarak veya sudo ile çalıştırın.
set -euo pipefail
ROOT=/opt/quadra-lab
cd "$ROOT"
if [ "${QL_DEPLOY_REEXEC:-}" != 1 ]; then
  sudo -u quadra git fetch --quiet origin main
  sudo -u quadra git reset --hard --quiet origin/main
  # Betiğin kendisi de değişmiş olabilir: yeni sürümle baştan çalış.
  QL_DEPLOY_REEXEC=1 exec bash "$ROOT/deploy/native/deploy.sh"
fi
sudo -u quadra "$ROOT/.venv/bin/pip" install --quiet -r backend/requirements.txt
MODEL=backend/models/pose_landmarker_full.task
if [ ! -s "$MODEL" ]; then
  sudo -u quadra mkdir -p backend/models
  sudo -u quadra curl -fsSL -o "$MODEL" \
    https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task
fi
for u in quadra-lab.service quadra-lab-update.service quadra-lab-update.timer; do
  install -m 644 "deploy/native/$u" "/etc/systemd/system/$u"
done
systemctl daemon-reload
systemctl enable --quiet quadra-lab
systemctl enable --quiet --now quadra-lab-update.timer
systemctl restart quadra-lab
PORT=$(grep -E '^QL_API_PORT=' deploy/.env | cut -d= -f2); PORT=${PORT:-8010}
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1; then
    echo "Quadra Lab ayakta: $(sudo -u quadra git rev-parse --short HEAD)"; exit 0
  fi
  sleep 2
done
echo "API sağlık kontrolü başarısız"; journalctl -u quadra-lab -n 50 --no-pager; exit 1
