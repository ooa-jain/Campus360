import mimetypes
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pymongo.errors import ServerSelectionTimeoutError

from . import (
    routes_auth, routes_calendar, routes_classes, routes_department, routes_events, routes_forms, routes_forums, routes_misc, routes_notices, routes_plans, routes_profile, routes_proofs, routes_register, routes_requests, routes_teams,
)
from . import mailer, notices
from .config import settings
from .db import db, ensure_indexes, in_memory
from .seed import seed_demo


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings.demo_mode and settings.mongo_url.startswith("mongodb+srv"):
        raise RuntimeError("DEMO_MODE fills the database with made-up people. Use it with a local MongoDB, not the online one.")
    try:
        ensure_indexes()
    except ServerSelectionTimeoutError:
        raise RuntimeError("Cannot reach MongoDB. Start it, or fix MONGO_URL in backend/.env (see README.md).") from None
    if settings.demo_mode:
        seed_demo()
    notices.start()
    mailer.start()
    yield
    mailer.finish()
    notices.finish()


# The API documentation is for developers, so the public (https) site does not show it.
docs = {"docs_url": None, "redoc_url": None, "openapi_url": None} if settings.cookie_secure else {}
app = FastAPI(title="EAA & AoL API", version="3.0.0", lifespan=lifespan, **docs)
for module in (
    routes_auth, routes_profile, routes_requests, routes_proofs, routes_plans, routes_register, routes_department, routes_classes, routes_forums, routes_events, routes_calendar, routes_teams, routes_forms, routes_notices, routes_misc,
):
    app.include_router(module.router)


@app.exception_handler(ServerSelectionTimeoutError)
async def db_down(_: Request, __: ServerSelectionTimeoutError):
    return JSONResponse({"detail": "The database is not reachable right now."}, status_code=503)


@app.get("/api/health", tags=["public"])
def health():
    db.users.find_one({}, {"_id": 1})
    return {"ok": True, "database": "memory" if in_memory else "mongodb"}


# After `npm run build`, this one process serves the website too.
DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    mimetypes.add_type("application/manifest+json", ".webmanifest")
    for folder in ("media", "art", "icons"):
        if (DIST / folder).exists():
            app.mount(f"/{folder}", StaticFiles(directory=DIST / folder), name=folder)

    @app.get("/favicon.ico", include_in_schema=False)
    def favicon():
        return FileResponse(DIST / "favicon.ico")

    @app.get("/{path:path}", include_in_schema=False)
    def website(path: str):
        if path.startswith("api/"):
            raise HTTPException(404, "Not found")
        return FileResponse(DIST / "index.html")
