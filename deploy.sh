#!/usr/bin/env bash
# Deploy youtube-agent to the ia2 server.
# Syncs the code, bumps DEPLOY_ID (cache-busting for /_next/static assets),
# rebuilds and restarts the PM2 process.
set -euo pipefail

SERVER="lishu@66.179.138.192"
SSH_OPTS="-o IdentitiesOnly=yes -i $HOME/.ssh/id_ed25519_ia2 -p 2234"
REMOTE_DIR="/home/lishu/youtube-agent/code"

echo "==> Syncing code"
rsync -az --exclude='.env' --exclude='node_modules' --exclude='.next' --exclude='.git' \
  -e "ssh $SSH_OPTS" ./ "$SERVER:$REMOTE_DIR/"

echo "==> Building and restarting"
ssh $SSH_OPTS "$SERVER" "
  set -e
  cd $REMOTE_DIR
  DEPLOY_ID=\$(date +%Y%m%d%H%M%S)
  if grep -q '^DEPLOY_ID=' .env; then
    sed -i \"s/^DEPLOY_ID=.*/DEPLOY_ID=\$DEPLOY_ID/\" .env
  else
    echo \"DEPLOY_ID=\$DEPLOY_ID\" >> .env
  fi
  npm install --silent 2>&1 | tail -1
  npx prisma generate > /dev/null
  npm run build 2>&1 | tail -2
  pm2 restart youtube-agent --update-env > /dev/null
  sleep 3
  curl -s -o /dev/null -w \"health: %{http_code}\n\" http://127.0.0.1:3020/
  echo \"deployed with DEPLOY_ID=\$DEPLOY_ID\"
"
