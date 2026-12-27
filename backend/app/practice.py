"""One-click "Login as Student" and "Login as Faculty" on the real site.

Those accounts live in a separate in-memory database full of made-up people. Their session carries a signed mark, and
every request with that mark is pointed at the practice database before any route runs. So a visitor who clicks
"Faculty" can never read or change a real record, whatever the routes do.
"""
import threading

import jwt
import mongomock
from starlette.requests import HTTPConnection
from starlette.responses import JSONResponse

from .config import settings, today
from .db import practice_db
from .seed import seed_demo

ACCOUNTS = ("student-a", "faculty-a")   # no admin: that one always signs in with a password
MAX_WRITES = 400   # then the sample data is put back, so nobody can fill the server's memory
MAX_UPLOAD = 200_000

_lock = threading.Lock()
_box, _day, _writes = None, None, 0


def practice_database(writing: bool = False):
    """The practice database. It is made afresh every day and after many changes."""
    global _box, _day, _writes
    with _lock:
        if _box is None or _day != today() or _writes >= MAX_WRITES:
            fresh = mongomock.MongoClient()["practice"]
            token = practice_db.set(fresh)
            try:
                seed_demo()
            finally:
                practice_db.reset(token)
            _box, _day, _writes = fresh, today(), 0
        _writes += writing
        return _box


class PracticeMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        # Signing in for real must always look in the real database, even from a browser that was practising.
        if scope["type"] != "http" or not scope["path"].startswith("/api/") or scope["path"].startswith(("/api/auth/login", "/api/auth/demo")):
            return await self.app(scope, receive, send)
        from .security import COOKIE

        request = HTTPConnection(scope)
        try:
            marked = jwt.decode(request.cookies.get(COOKIE, ""), settings.secret_key, algorithms=["HS256"]).get("practice")
        except jwt.PyJWTError:
            marked = False
        if not marked:
            return await self.app(scope, receive, send)
        writing = scope["method"] not in ("GET", "HEAD")
        size = request.headers.get("content-length", "")
        if writing and ("transfer-encoding" in request.headers or (size.isdigit() and int(size) > MAX_UPLOAD)):
            return await JSONResponse({"detail": "The practice account takes files up to 200 KB."}, 413)(scope, receive, send)
        token = practice_db.set(practice_database(writing))
        try:
            await self.app(scope, receive, send)
        finally:
            practice_db.reset(token)
