import os

# Set TEST_MONGO_URL to run the same tests against a real MongoDB (they use their own database).
os.environ.update(
    MONGO_URL=os.getenv("TEST_MONGO_URL", "memory"), MONGO_DB=os.getenv("TEST_MONGO_DB", "eaa_aol_test"), SECRET_KEY="t" * 40,
    DEMO_MODE="true", DEMO_PASSWORD="sample-pass-2026",
)

import pytest
from fastapi.testclient import TestClient

from app import mailer
from app.db import db
from app.main import app
from app.routes_auth import code_tries
from app.routes_events import door_tries
from app.security import throttle
from app.seed import seed_demo


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    monkeypatch.setattr(mailer, "PAUSES", (0, 0))   # no waiting for a mail server that is not there
    with TestClient(app):
        seed_demo(wipe=True)
        throttle._hits.clear()
        door_tries._hits.clear()
        code_tries._hits.clear()
        db.codes.delete_many({})
        yield


@pytest.fixture
def as_user():
    def make(user_id: str) -> TestClient:
        client = TestClient(app)
        assert client.post("/api/auth/demo", json={"user_id": user_id}).status_code == 200
        return client

    return make
