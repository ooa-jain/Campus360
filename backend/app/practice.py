"""The three demo logins on the real site: demo.student, demo.faculty and demo.forum.

Each visitor gets a private copy of made-up people and events, kept only in this server's memory. The session cookie
names that copy, and every request with the cookie is pointed at it before any route runs. So a visitor can never read
or change a real record, whatever the routes do, and never sees what another visitor typed or uploaded.
"""
import secrets
import threading
import time

import jwt
import mongomock
from starlette.requests import HTTPConnection
from starlette.responses import JSONResponse

from .config import settings
from .db import ensure_indexes, visit
from .security import COOKIE
from .seed import seed_demo

# These names open the practice copy with DEMO_PASSWORD. There is no admin here: that one signs in for real.
LOGINS = {"demo.student": "student-a", "demo.faculty": "faculty-a", "demo.forum": "forum-a"}
IDLE = 2 * 3600   # seconds without a click before a copy is forgotten
# These keep visitors from filling the server's memory: copies kept at once, changes and bytes sent in each, and one file.
MAX_VISITS, MAX_CHANGES, MAX_BYTES, MAX_UPLOAD = 40, 300, 3_000_000, 200_000

# Signing in for real must always look in the real database, even from a browser that was practising.
OUTSIDE = ("/api/auth/login", "/api/auth/code", "/api/auth/code/enter")


class Visit:
    def __init__(self) -> None:
        self.id = secrets.token_urlsafe(16)
        self.db = mongomock.MongoClient()["practice"]
        self.used = time.monotonic()
        self.changes = self.bytes = 0


_visits: dict[str, Visit] = {}
_lock = threading.Lock()


def start() -> Visit:
    made = Visit()
    before = visit.set(made)
    try:
        ensure_indexes()
        seed_demo()
    finally:
        visit.reset(before)
    with _lock:
        _forget_idle()
        while len(_visits) >= MAX_VISITS:   # the one idle longest makes room
            del _visits[min(_visits, key=lambda k: _visits[k].used)]
        _visits[made.id] = made
    return made


def end(made: Visit) -> None:
    with _lock:
        _visits.pop(made.id, None)


def _forget_idle() -> None:
    for key in [k for k, v in _visits.items() if time.monotonic() - v.used > IDLE]:
        del _visits[key]


def _find(cookie: str) -> Visit | None:
    try:
        named = jwt.decode(cookie, settings.secret_key, algorithms=["HS256"]).get("practice")
    except jwt.PyJWTError:
        return None
    with _lock:
        _forget_idle()
        found = _visits.get(named) if isinstance(named, str) else None
        if found:
            found.used = time.monotonic()
        return found


class PracticeMiddleware:
    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        path = scope.get("path", "")
        found = None
        if scope["type"] == "http" and path.startswith("/api/") and path not in OUTSIDE:
            request = HTTPConnection(scope)
            found = _find(request.cookies.get(COOKIE, ""))
        if not found:
            # A cookie that names a copy which is gone opens nothing: session_user refuses it.
            return await self.app(scope, receive, send)
        if scope["method"] not in ("GET", "HEAD") and path != "/api/auth/logout":
            size = request.headers.get("content-length", "0")
            if "transfer-encoding" in request.headers or not size.isdigit() or int(size) > MAX_UPLOAD:
                return await JSONResponse({"detail": "The practice account takes files up to 200 KB."}, 413)(scope, receive, send)
            found.changes += 1
            found.bytes += int(size)
            if found.changes > MAX_CHANGES or found.bytes > MAX_BYTES:
                return await JSONResponse({"detail": "This practice visit has reached its limit. Sign out and start a new one."}, 429)(scope, receive, send)
        before = visit.set(found)
        try:
            await self.app(scope, receive, send)
        finally:
            visit.reset(before)
