import hashlib
import hmac
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, Request, Response

from .config import settings
from .db import db, visit

COOKIE = "eaa_session"
_N, _R, _P = 2**15, 8, 3


def _derive(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, maxmem=2**27, dklen=32)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}${_derive(password, salt).hex()}"


_DUMMY = hash_password(secrets.token_hex(8))


def verify_password(password: str, stored: str | None) -> bool:
    # Unknown users still cost one hash, so response time does not reveal who exists.
    salt, digest = (stored or _DUMMY).split("$")
    ok = hmac.compare_digest(_derive(password, bytes.fromhex(salt)).hex(), digest)
    return ok and stored is not None


class LoginThrottle:
    """Per-process limit: 8 failed tries per address and account in 10 minutes."""

    limit, window = 8, 600

    def __init__(self, message: str) -> None:
        self.message = message
        self._hits: dict[tuple[str, str], list[float]] = {}
        self._lock = threading.Lock()

    def check(self, key: tuple[str, str]) -> None:
        with self._lock:
            cutoff = time.monotonic() - self.window
            self._hits = {k: v for k, v in self._hits.items() if v[-1] > cutoff}
            if len([t for t in self._hits.get(key, []) if t > cutoff]) >= self.limit:
                raise HTTPException(429, self.message)

    def fail(self, key: tuple[str, str]) -> None:
        with self._lock:
            self._hits.setdefault(key, []).append(time.monotonic())

    def clear(self, key: tuple[str, str]) -> None:
        with self._lock:
            self._hits.pop(key, None)


throttle = LoginThrottle("Too many failed sign-ins. Try again in 10 minutes.")


def start_session(response: Response, user: dict) -> None:
    expires = datetime.now(timezone.utc) + timedelta(hours=settings.session_hours)
    claims = {"sub": user["_id"], "tv": user.get("token_version", 0), "exp": expires}
    if visit.get():
        claims["practice"] = visit.get().id
    token = jwt.encode(claims, settings.secret_key, algorithm="HS256")
    response.set_cookie(
        COOKIE, token, httponly=True, samesite="lax", secure=settings.cookie_secure,
        max_age=settings.session_hours * 3600, path="/",
    )


def session_user(request: Request) -> dict:
    """Signed-in user, even one who still has to change a temporary password."""
    try:
        claims = jwt.decode(request.cookies.get(COOKIE, ""), settings.secret_key, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Please sign in.")
    here = visit.get()
    if claims.get("practice") != (here.id if here else None):
        raise HTTPException(401, "This practice visit has ended. Start a new one from the sign-in page.")
    user = db.users.find_one({"_id": claims["sub"]})
    if not user or not user["active"] or user.get("token_version", 0) != claims["tv"]:
        raise HTTPException(401, "Please sign in again.")
    return user


def current_user(user: dict = Depends(session_user)) -> dict:
    if user.get("must_change_password"):
        raise HTTPException(403, "Change your temporary password first.")
    return user


def require(*roles: str):
    def check(user: dict = Depends(current_user)) -> dict:
        if user["role"] not in roles:
            raise HTTPException(403, "Your account cannot do this.")
        return user

    return check


student_only = require("student")
staff_only = require("faculty", "admin")
admin_only = require("admin")
forum_only = require("forum")
organiser_only = require("forum", "admin")
# Requests, the register and letters are not for forum accounts, which several students share.
academic = require("student", "faculty", "admin")


def has_signed_in(user: dict) -> bool:
    return bool(user.get("signed_in_at")) or not user.get("must_change_password")


def mail_of(user: dict) -> str:
    """Every account needs its own value as email, so one without an address (a forum, or a student listed by register number only) holds its username there."""
    return "" if user["email"] == user.get("username") else user["email"]


def public_user(user: dict) -> dict:
    keys = (
        "role", "name", "email", "usn", "section", "semester", "department", "active", "class_name", "year", "academic_year",
        "personal_email", "official_email", "employee_id", "photo", "id_card", "username", "degree", "specialization", "class_teacher_name",
    )
    if user["role"] == "forum":
        keys += ("tagline", "about", "contact", "link", "color", "coordinator_name")
    needed = {
        "student": ("personal_email", "usn", "class_name", "section", "year", "academic_year", "semester"),
        "forum": ("about",),
    }.get(user["role"], ("name", "official_email", "personal_email"))
    return {
        "id": user["_id"],
        **{k: user.get(k) for k in keys},
        "email": mail_of(user),
        "must_change_password": bool(user.get("must_change_password")),
        "has_password": bool(user.get("password")),
        "profile_done": all(user.get(k) for k in needed),
        "guide_seen": bool(user.get("guide_seen")),
        "forums_asked": bool(user.get("forums_asked")),
        "event_emails": not user.get("mail_stop"),
        "demo": visit.get() is not None,
    }
