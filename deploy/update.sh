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

  echo "> Demo site"
  echo 'MONGO_URL=memory' > "$work/site/backend/.env"   # made-up data only; the real address never goes near it
  tar -czf "$work/demo.tgz" -C "$work/site" --exclude __pycache__ backend frontend
  bash "$root/deploy/install.sh" "$work/demo.tgz" "${CAMPUS360_DEMO:-campus360-demo.juooa.cloud}" campus360-demo || echo "!! The demo site was not updated. Carrying on with the real one."

  echo "> Real site"
  bash "$root/deploy/install.sh" "$work/campus360.tgz" "$domain"
  echo "Version: $(git -C "$root" log -1 --format='%h %s')"
}

# Inside a function, so a pull that changes this file cannot disturb the run.
main "$@"; exit
