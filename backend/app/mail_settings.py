"""Which way email goes out. The academic office sets it under Admin, Email. Until then, backend/.env on the server counts.

The key or password is kept encrypted in the database, and can only be opened with SECRET_KEY, which is not in the database.
No page ever gets it back.
"""
import base64
import hashlib
from dataclasses import dataclass, field

from cryptography.fernet import Fernet, InvalidToken

from .config import now_iso, settings
from .db import db


@dataclass(frozen=True)
class Way:
    way: str                # off, script or smtp
    url: str = ""           # script: the Web app URL
    host: str = ""          # smtp, and the next three
    port: int = 587
    user: str = ""
    sender: str = ""
    secret: str = field(default="", repr=False)   # the key of the script, or the password
    where: str = "server"   # admin when it was set in the portal


def _lock() -> Fernet:
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(f"mail-settings:{settings.secret_key}".encode()).digest()))


def _open(locked: str) -> str:
    try:
        return _lock().decrypt(locked.encode()).decode() if locked else ""
    except InvalidToken:   # SECRET_KEY has changed, so it must be typed again
        return ""


def _server() -> Way:
    s = settings
    if s.mail_script_url and s.mail_script_key:
        return Way("script", url=s.mail_script_url, secret=s.mail_script_key)
    if s.smtp_host and s.mail_from:
        return Way("smtp", host=s.smtp_host, port=s.smtp_port, user=s.smtp_user, sender=s.mail_from, secret=s.smtp_password)
    return Way("off")


def current() -> Way:
    kept = db.settings.find_one({"_id": "mail"})
    if not kept:
        return _server()
    way = Way(**{k: kept[k] for k in ("way", "url", "host", "port", "user", "sender")}, secret=_open(kept["secret"]), where="admin")
    return way if way.secret or way.way == "off" else Way("off", where="admin")


def keep(way: Way, by: str) -> None:
    db.settings.replace_one({"_id": "mail"}, {
        "_id": "mail", "way": way.way, "url": way.url, "host": way.host, "port": way.port, "user": way.user, "sender": way.sender,
        "secret": _lock().encrypt(way.secret.encode()).decode() if way.secret else "", "by": by, "at": now_iso(),
    }, upsert=True)


def forget() -> None:
    """Back to what is in backend/.env."""
    db.settings.delete_one({"_id": "mail"})
