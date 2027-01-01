"""Create an administrator who picks their own login name and password, or change that password:

    python -m app.set_admin          (on the server: bash deploy/admin.sh)

It asks for both. The password is not shown while typing and is stored only as a hash.
"""
import getpass
import secrets
import sys

from .config import settings
from .db import db, ensure_indexes, in_memory
from .security import hash_password


def set_admin(login: str, password: str) -> str:
    login = login.strip().lower()
    if not login or " " in login or len(login) > 160:
        raise ValueError("Choose a login name without spaces.")
    if not 10 <= len(password) <= 128:
        raise ValueError("The password needs 10 characters or more.")
    if any(easy in password.lower() for easy in ("admin123", "password", "12345678")):
        raise ValueError("That password is too easy to guess.")
    old = db.users.find_one({"email": login})
    if old and old["role"] != "admin":
        raise ValueError("That login belongs to someone who is not an admin.")
    change = {"password": hash_password(password), "active": True, "must_change_password": False}
    if old:
        db.users.update_one({"_id": old["_id"]}, {"$set": change, "$inc": {"token_version": 1}})
        return "changed"
    db.users.insert_one({"_id": secrets.token_hex(12), "role": "admin", "name": "Admin", "email": login, "department": "Academic office", **change, "token_version": 0})
    return "created"


if __name__ == "__main__":
    if in_memory:
        sys.exit("MONGO_URL is 'memory', so the account would vanish. Point it at a real MongoDB first.")
    ensure_indexes()
    name = input("Admin login name [admin]: ").strip() or "admin"
    first = getpass.getpass("New password, 10 characters or more (nothing shows while you type): ")
    if first != getpass.getpass("The same password again: "):
        sys.exit("The two passwords are different. Nothing was changed.")
    try:
        print(f"Admin login {set_admin(name, first)}. Open {settings.site_url.rstrip('/')}/login/admin and sign in as: {name.lower()}")
    except ValueError as e:
        sys.exit(f"{e} Nothing was changed.")
