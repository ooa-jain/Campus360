#!/usr/bin/env bash
# Runs on the server, as root. deploy.ps1 uploads this and starts it. Running it again updates the site.
#   bash install.sh /path/to/campus360.tgz campus360.juooa.cloud
# It only touches things named campus360: its folder, its service and its nginx site.
set -euo pipefail
PACKAGE=$1
DOMAIN=$2
NAME=${3:-campus360}   # update.sh also installs campus360-demo: its own folder, account and service, with made-up data
DEMO=; [ "$NAME" = campus360-demo ] && DEMO=1
APP=/var/www/$NAME
SITE=/etc/nginx/sites-available/$NAME
LINK=/etc/nginx/sites-enabled/$NAME
UNIT=/etc/systemd/system/$NAME.service
trap 'rm -rf "$PACKAGE" "${NEW:-$PACKAGE}"' EXIT   # the package holds the database password

[ "$(id -u)" = 0 ] || { echo "!! Run this as root."; exit 1; }
command -v nginx >/dev/null || { echo "!! nginx is not on this server."; exit 1; }
if grep -RlsE "server_name[^;]*[[:space:]]$DOMAIN[[:space:];]" /etc/nginx/sites-enabled | grep -qv "^$LINK$"; then
  echo "!! Another nginx site already uses $DOMAIN. Nothing was changed."; exit 1
fi

echo "> Python"
python3 -c 'import sys; sys.exit(sys.version_info < (3, 12))' || { echo "!! Python 3.12 or newer is needed."; exit 1; }
python3 -c 'import venv, ensurepip' 2>/dev/null || { apt-get update -qq; apt-get install -y -qq python3-venv; }

# Keep the port from last time, otherwise take the first free one.
PORT=$(sed -n 's/.*--port \([0-9]*\).*/\1/p' "$UNIT" 2>/dev/null || true)
if [ -z "$PORT" ]; then
  PORT=8120
  while ss -ltnH "sport = :$PORT" | grep -q . || grep -Rqs "127.0.0.1:$PORT\|localhost:$PORT" /etc/nginx/sites-enabled; do PORT=$((PORT + 1)); done
fi
echo "  using port $PORT"

echo "> Files"
id $NAME >/dev/null 2>&1 || useradd --system --home-dir "$APP" --shell /usr/sbin/nologin $NAME
NEW=$(mktemp -d /var/www/.$NAME.XXXXXX)
tar -xzf "$PACKAGE" -C "$NEW"
if [ -f "$APP/backend/.env" ]; then
  # Keep the server's own secret so people stay signed in.
  SECRET=$(sed -n 's/^SECRET_KEY=//p' "$APP/backend/.env")
else
  SECRET=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
fi
if [ -n "$DEMO" ] && ! grep -qx 'MONGO_URL=memory' "$NEW/backend/.env"; then
  echo "!! The demo must never use the real database. Nothing was changed."; rm -rf "$NEW"; exit 1
fi
sed -i '/^SECRET_KEY=/d; /^COOKIE_SECURE=/d; /^DEMO_/d' "$NEW/backend/.env"
printf '\nSECRET_KEY=%s\nCOOKIE_SECURE=true\nDEMO_MODE=%s\n' "$SECRET" "$([ -n "$DEMO" ] && echo true || echo false)" >> "$NEW/backend/.env"
# The real sign-in page links to the demo site while that one runs.
if [ -z "$DEMO" ] && systemctl is-active -q campus360-demo; then
  printf 'DEMO_URL=https://%s\n' "$(cat /var/www/campus360-demo/address)" >> "$NEW/backend/.env"
fi
[ -z "$DEMO" ] || echo "$DOMAIN" > "$NEW/address"
python3 -m venv "$NEW/venv"
"$NEW/venv/bin/python" -m pip install -q -r "$NEW/backend/requirements.txt"

echo "> Database"
( cd "$NEW/backend" && "$NEW/venv/bin/python" -c 'from app.db import ensure_indexes; ensure_indexes()' ) || {
  echo "!! The server cannot reach MongoDB Atlas. In Atlas, open Network Access and add this server's address. Nothing was changed."
  rm -rf "$NEW"; exit 1; }

chown -R root:$NAME "$NEW"
chmod -R u=rwX,g=rX,o= "$NEW"
chmod 640 "$NEW/backend/.env"
rm -rf "$APP.old"
[ -d "$APP" ] && mv "$APP" "$APP.old"
mv "$NEW" "$APP"

echo "> Service"
cat > "$UNIT" <<UNITFILE
[Unit]
Description=Campus360, the EAA and AoL portal for CMS, JAIN
After=network-online.target
Wants=network-online.target

[Service]
User=$NAME
Group=$NAME
WorkingDirectory=$APP/backend
Environment=PYTHONDONTWRITEBYTECODE=1
ExecStart=$APP/venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port $PORT --proxy-headers --forwarded-allow-ips 127.0.0.1
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
${DEMO:+# Starts afresh every day, which also puts the sample data back.
RuntimeMaxSec=1d
MemoryMax=700M}

[Install]
WantedBy=multi-user.target
UNITFILE
systemctl daemon-reload
systemctl enable -q $NAME
systemctl restart $NAME
OK=
for _ in $(seq 30); do curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1 && { OK=1; break; }; sleep 1; done
if [ -z "$OK" ]; then
  echo "!! The site did not start. Last messages:"; journalctl -u $NAME -n 25 --no-pager
  if [ -d "$APP.old" ]; then rm -rf "$APP"; mv "$APP.old" "$APP"; systemctl restart $NAME; echo "   The previous version is back."; fi
  exit 1
fi
rm -rf "$APP.old"

echo "> Web address"
LIVE=/etc/letsencrypt/live/$DOMAIN
if [ ! -f "$LIVE/fullchain.pem" ] && command -v certbot >/dev/null; then
  certbot certonly --nginx -d "$DOMAIN" --cert-name "$DOMAIN" --non-interactive || echo "  no new certificate, using the server's default one"
fi
if [ -f "$LIVE/fullchain.pem" ]; then
  CERT=$LIVE/fullchain.pem; KEY=$LIVE/privkey.pem
else
  # The catch-all site already answers for this address, so its certificate works behind Cloudflare.
  DEFAULT=$(grep -lsE 'listen[^;]*443[^;]*default_server' /etc/nginx/sites-enabled/* | head -1 || true)
  CERT=$(sed -nE 's/^[[:space:]]*ssl_certificate[[:space:]]+([^;]+);.*/\1/p' "${DEFAULT:-/dev/null}" | head -1)
  KEY=$(sed -nE 's/^[[:space:]]*ssl_certificate_key[[:space:]]+([^;]+);.*/\1/p' "${DEFAULT:-/dev/null}" | head -1)
fi
[ -n "$CERT" ] && [ -n "$KEY" ] || { echo "!! No https certificate found, so the address was not switched on."; exit 1; }

[ -f "$SITE" ] && cp "$SITE" /root/$NAME.nginx.bak
CLOUDFLARE="173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18 108.162.192.0/18 190.93.240.0/20 188.114.96.0/20 197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13 104.24.0.0/14 172.64.0.0/13 131.0.72.0/22 2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32 2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32"
{
  cat <<SITEFILE
server {
    listen 80;
    listen [::]:80;
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name $DOMAIN;
    ssl_certificate $CERT;
    ssl_certificate_key $KEY;

    # Visitors reach this server through Cloudflare. Use their own address, not Cloudflare's.
    real_ip_header CF-Connecting-IP;
SITEFILE
  for ip in $CLOUDFLARE; do echo "    set_real_ip_from $ip;"; done
  cat <<SITEFILE

    if (\$http_x_forwarded_proto = http) { return 301 https://\$host\$request_uri; }

    client_max_body_size 5m;
    add_header X-Frame-Options SAMEORIGIN always;
    add_header X-Content-Type-Options nosniff always;
    ${DEMO:+add_header X-Robots-Tag noindex always;}
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto https;
    }
}
SITEFILE
} > "$SITE"
ln -sf "$SITE" "$LINK"
if ! nginx -t; then
  if [ -f /root/$NAME.nginx.bak ]; then mv /root/$NAME.nginx.bak "$SITE"; else rm -f "$LINK" "$SITE"; fi
  echo "!! nginx did not accept the new address, so it was taken out again. Your other sites are untouched."; exit 1
fi
rm -f /root/$NAME.nginx.bak
systemctl reload nginx
sleep 1
curl -fsk --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/health" >/dev/null || { echo "!! The portal runs, but nginx does not answer for $DOMAIN yet."; exit 1; }
echo "Done. Open https://$DOMAIN"
