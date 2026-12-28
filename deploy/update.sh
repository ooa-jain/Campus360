#!/usr/bin/env bash
# Run on the server, as root, inside a git copy of this project: pulls the newest version and restarts the site.
#   bash deploy/update.sh
# It needs the site to be installed already (deploy.ps1 does that once). The site stays up while this builds,
# and install.sh puts the previous version back if the new one does not start.
set -euo pipefail
umask 077   # the package holds the database password

main() {
  local domain=${1:-campus360.juooa.cloud} env=/var/www/campus360/backend/.env root work
  root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
  [ "$(id -u)" = 0 ] || { echo "!! Run this as root."; exit 1; }
  [ -f "$env" ] || { echo "!! Campus360 is not installed here yet ($env is missing). Nothing was changed."; exit 1; }
  command -v npm >/dev/null || { echo "!! Node.js is not on this server. Nothing was changed."; exit 1; }

  echo "> Pulling the newest version"
  git -C "$root" pull --ff-only
  echo "> Building the website"
  ( cd "$root/frontend" && npm ci --include=dev --no-audit --no-fund --silent && npm run build )

  work=$(mktemp -d)
  trap "rm -rf '$work'" EXIT
  mkdir -p "$work/site/backend" "$work/site/frontend"
  cp -r "$root/backend/app" "$root/backend/requirements.txt" "$work/site/backend/"
  cp "$env" "$work/site/backend/.env"   # the database address stays on the server
  cp -r "$root/frontend/dist" "$work/site/frontend/"
  tar -czf "$work/campus360.tgz" -C "$work/site" --exclude __pycache__ backend frontend
  bash "$root/deploy/install.sh" "$work/campus360.tgz" "$domain"
  remove_old_demo
  echo "Version: $(git -C "$root" log -1 --format='%h %s')"
}

# An earlier version set up a second site, campus360-demo. The sample logins are on the real site now.
remove_old_demo() {
  local unit=/etc/systemd/system/campus360-demo.service
  [ -f "$unit" ] || [ -d /var/www/campus360-demo ] || return 0
  echo "> Removing the separate demo site"
  systemctl disable -q --now campus360-demo 2>/dev/null || true
  rm -f "$unit" /etc/nginx/sites-enabled/campus360-demo /etc/nginx/sites-available/campus360-demo
  rm -rf /var/www/campus360-demo
  systemctl daemon-reload
  if id campus360-demo >/dev/null 2>&1; then userdel campus360-demo || true; fi
  if nginx -t -q; then systemctl reload nginx; fi
}

# Inside a function, so a pull that changes this file cannot disturb the run.
main "$@"; exit
