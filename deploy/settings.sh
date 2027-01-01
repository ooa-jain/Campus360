#!/usr/bin/env bash
# Run on the server, as root: sets the database address and the email account of the site, checks both and restarts it.
#   bash deploy/settings.sh
# Everything typed here stays in /var/www/campus360/backend/.env on this server. Nothing goes to GitHub.
# Press Enter to leave something as it is.
set -euo pipefail
umask 077
APP=/var/www/campus360
ENV=$APP/backend/.env
[ "$(id -u)" = 0 ] || { echo "!! Run this as root."; exit 1; }
[ -f "$ENV" ] || { echo "!! Campus360 is not installed here yet."; exit 1; }

NEW=$(mktemp "$APP/backend/.env.XXXXXX")
trap 'rm -f "$NEW"' EXIT
cp "$ENV" "$NEW"

now() { sed -n "s/^$1=//p" "$NEW" | tail -1; }
put() {   # put NAME VALUE. The value goes in by itself, so no sign in a password can be misread.
  NAME=$1 VALUE=$2 python3 - "$NEW" <<'PY'
import os, sys
name, value, path = os.environ["NAME"], os.environ["VALUE"], sys.argv[1]
if "'" in value and any(c in value for c in ' #"\\'):
    value = '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'
elif any(c in value for c in ' #"\\$'):
    value = f"'{value}'"
lines = [l for l in open(path, encoding="utf-8").read().splitlines() if not l.startswith(name + "=")]
open(path, "w", encoding="utf-8").write("\n".join([*lines, f"{name}={value}", ""]))
PY
}
ask() {   # ask NAME QUESTION
  local v; read -r -p "$2 [$(now "$1")]: " v || true
  [ -z "$v" ] || put "$1" "$v"
}
hide() {   # the same, for what nobody should see on the screen
  local v; read -r -s -p "$2 (not shown while you type, Enter keeps the present one): " v || true; echo
  [ -z "$v" ] || put "$1" "$v"
}

echo "== Database (MongoDB)"
hide MONGO_URL "Connection string, starts with mongodb+srv://"
ask MONGO_DB "Database name"
echo
echo "== Email to teachers, and login codes to students"
echo "   What the academic office has set in the portal, under Admin, Email, is used first."
echo "   1 = a mail account or mail service   2 = a Google Apps Script (see deploy/mail.gs)"
WAY=1; [ -z "$(now MAIL_SCRIPT_URL)" ] || WAY=2
read -r -p "Which one [$WAY]: " PICK || true
case "${PICK:-$WAY}" in 1|2) WAY=${PICK:-$WAY} ;; *) echo "!! Type 1 or 2. Nothing was changed."; exit 1 ;; esac
if [ "$WAY" = 2 ]; then
  ask MAIL_SCRIPT_URL "Web app URL, ends in /exec"
  case "$(now MAIL_SCRIPT_URL)" in https://script.google.com/*/exec) ;; *) echo "!! The URL must start with https://script.google.com/ and end in /exec. Nothing was changed."; exit 1 ;; esac
  hide MAIL_SCRIPT_KEY "The key that the script showed"
  [ -n "$(now MAIL_SCRIPT_KEY)" ] || { echo "!! The key is missing. Nothing was changed."; exit 1; }
else
  put MAIL_SCRIPT_URL ""
  echo "For Gmail: smtp.gmail.com, port 587, and an app password"
  ask SMTP_HOST "Mail server"
fi
if [ "$WAY" = 1 ] && [ -n "$(now SMTP_HOST)" ]; then
  [ -n "$(now SMTP_PORT)" ] || put SMTP_PORT 587
  ask SMTP_PORT "Port"
  OLD_USER=$(now SMTP_USER)
  ask SMTP_USER "Login of the mail account. An email address, or the SMTP username of a service such as Amazon SES"
  hide SMTP_PASSWORD "Its app password or SMTP password"
  # With an ordinary mail account the sender is the login. A mail service gives a key as the login, so the sender is asked for.
  case "$(now SMTP_USER)" in *@*) if [ -z "$(now MAIL_FROM)" ] || [ "$(now MAIL_FROM)" = "$OLD_USER" ]; then put MAIL_FROM "$(now SMTP_USER)"; fi ;; esac
  ask MAIL_FROM "Sender that people see, such as events@mail.example.com"
  case "$(now MAIL_FROM)" in *@*.*) ;; *) echo "!! The sender must be an email address. Nothing was changed."; exit 1 ;; esac
  echo
  echo "== Event emails to students. Type 0 to keep them off. Leave room for logins and codes: with a limit of 25000 a day, type 20000"
  [ -n "$(now NOTICES_PER_DAY)" ] || put NOTICES_PER_DAY 0
  ask NOTICES_PER_DAY "How many in 24 hours"
  case "$(now NOTICES_PER_DAY)" in ''|*[!0-9]*) echo "!! That is not a number. Nothing was changed."; exit 1 ;; esac
fi

echo "> Checking"
( cd "$APP/backend" && CAMPUS_ENV="$NEW" "$APP/venv/bin/python" -B - <<'PY'
import os, smtplib, sys
from dotenv import dotenv_values
from pymongo import MongoClient
v = dotenv_values(os.environ["CAMPUS_ENV"])
try:
    MongoClient(v["MONGO_URL"], serverSelectionTimeoutMS=10000)[v.get("MONGO_DB") or "eaa_aol"].command("ping")
    print("  database: connected")
except Exception as e:
    sys.exit(f"!! The database did not answer ({type(e).__name__}). Check the connection string, and that Atlas, Network Access, allows this server. Nothing was changed.")
if v.get("MAIL_SCRIPT_URL"):
    from app.mail_script import ask
    try:
        left = ask(v["MAIL_SCRIPT_URL"], v["MAIL_SCRIPT_KEY"], check=True)["left"]
        print(f"  email: the script answers. It can still email {left} people today")
    except smtplib.SMTPAuthenticationError:
        sys.exit("!! The mail script refused the key. Run setup in the script again and copy the key from the log. Nothing was changed.")
    except Exception as e:
        sys.exit(f"!! The mail script did not answer ({type(e).__name__}). In the script, Deploy must say Execute as: Me, and Who has access: Anyone. Nothing was changed.")
elif v.get("SMTP_HOST"):
    try:
        port = int(v.get("SMTP_PORT") or 587)
        with (smtplib.SMTP_SSL if port == 465 else smtplib.SMTP)(v["SMTP_HOST"], port, timeout=20) as s:
            if port != 465:
                s.starttls()
            if v.get("SMTP_USER"):
                s.login(v["SMTP_USER"], v.get("SMTP_PASSWORD") or "")
        print("  email: signed in")
    except Exception as e:
        sys.exit(f"!! The mail server did not accept this ({type(e).__name__}). Gmail needs an app password, not your own. Nothing was changed.")
PY
)
chown root:campus360 "$NEW"
chmod 640 "$NEW"
cp -p "$ENV" "$ENV.before"
mv "$NEW" "$ENV"
systemctl restart campus360
PORT=$(sed -n 's/.*--port \([0-9]*\).*/\1/p' /etc/systemd/system/campus360.service)
for _ in $(seq 30); do
  if curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then rm -f "$ENV.before"; echo "Done. The site is running with the new settings."; exit 0; fi
  sleep 1
done
mv "$ENV.before" "$ENV"
systemctl restart campus360
echo "!! The site did not start with these settings, so the earlier ones are back."; exit 1
