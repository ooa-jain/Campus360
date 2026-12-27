#!/usr/bin/env bash
# Run on the server, as root: creates the admin login, or sets a new password for it.
#   bash deploy/admin.sh
set -euo pipefail
cd /var/www/campus360/backend
PYTHONDONTWRITEBYTECODE=1 ../venv/bin/python -m app.set_admin
