#!/usr/bin/env bash
# Ubuntu 22.04/24.04 sunucusunda BİR KEZ, root olarak çalıştırılır.
#  1) Docker ve güvenlik duvarı kurulur.
#  2) "deploy" kullanıcısı açılır; GitHub Actions bu kullanıcıyla bağlanır.
#  3) Repo, salt okunur bir GitHub "deploy key" ile /opt/quadra-lab'a çekilir.
# Kullanım: sudo bash setup-server.sh <github-sahibi/repo>   ör: sefasungur/quadra-lab
set -euo pipefail
REPO="${1:?github repo gerekli, ör. sefasungur/quadra-lab}"
APP=/opt/quadra-lab

# CyberPanel varsa 80/443 ve güvenlik duvarı panelindir: onlara dokunulmaz, yalnız eksik araçlar kurulur.
if [ -d /usr/local/CyberCP ]; then
  CYBERPANEL=1
  command -v git >/dev/null || apt-get install -y git
  command -v docker >/dev/null || { apt-get update -y && apt-get install -y docker.io; }
  docker compose version >/dev/null 2>&1 || apt-get install -y docker-compose-v2 || apt-get install -y docker-compose-plugin
else
  CYBERPANEL=0
  apt-get update -y
  apt-get install -y ca-certificates curl git ufw docker.io docker-compose-v2
  ufw allow OpenSSH
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw allow 443/udp
  ufw --force enable
fi
systemctl enable --now docker

id deploy >/dev/null 2>&1 || useradd -m -s /bin/bash deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
touch /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys && chmod 600 /home/deploy/.ssh/authorized_keys

# Sunucunun GitHub'dan okuyabilmesi için anahtar (GitHub'da repo → Settings → Deploy keys, salt okunur)
if [ ! -f /home/deploy/.ssh/github_deploy ]; then
  sudo -u deploy ssh-keygen -t ed25519 -N "" -C "quadra-lab-server" -f /home/deploy/.ssh/github_deploy
fi
sudo -u deploy bash -c 'cat > ~/.ssh/config <<CFG
Host github.com
  IdentityFile ~/.ssh/github_deploy
  IdentitiesOnly yes
CFG
chmod 600 ~/.ssh/config
ssh-keyscan -t ed25519 github.com >> ~/.ssh/known_hosts 2>/dev/null'

echo
echo "=== Bu anahtarı GitHub'da $REPO → Settings → Deploy keys'e ekleyin (Allow write access KAPALI) ==="
cat /home/deploy/.ssh/github_deploy.pub
echo "=== Ekledikten sonra Enter'a basın ==="
read -r _

install -d -o deploy -g deploy "$APP"
if [ ! -d "$APP/.git" ]; then
  sudo -u deploy git clone "git@github.com:$REPO.git" "$APP"
fi
if [ ! -f "$APP/deploy/.env" ]; then
  sudo -u deploy cp "$APP/deploy/.env.example" "$APP/deploy/.env"
  chmod 600 "$APP/deploy/.env"
  echo "deploy/.env oluşturuldu; anahtarları doldurmak için: nano $APP/deploy/.env"
fi
if [ "$CYBERPANEL" = 0 ]; then
  grep -q '^COMPOSE_PROFILES=' "$APP/deploy/.env" || echo "COMPOSE_PROFILES=standalone" >> "$APP/deploy/.env"
fi
sudo -u deploy bash "$APP/deploy/deploy.sh"
if [ "$CYBERPANEL" = 1 ]; then
  echo "CyberPanel: lab.quadrafutbol.com sitesini açın, SSL verin ve vHost'a http://127.0.0.1:8010 ters vekilini ekleyin."
fi
echo "Kurulum tamam. İlk kulüp için:"
echo "  cd $APP/deploy && docker compose exec api python -m app.admin_cli create-club --club 'Kulüp' --name 'Ad Soyad' --email e@posta --plan pro"
