import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


@pytest.mark.parametrize("user_id,email,role", [
    ("student-a", "student.a@example.com", "student"), ("faculty-a", "faculty.a@example.com", "faculty"), ("admin-a", "admin@example.com", "admin"),
])
def test_demo_sign_in_works_only_in_demo_mode(user_id, email, role, monkeypatch):
    c = TestClient(app)
    assert c.post("/api/auth/demo", json={"user_id": user_id}).json()["role"] == role
    assert len(c.get("/api/calendar").json()) == 8
    assert TestClient(app).post("/api/auth/login", json={"identifier": email, "password": settings.demo_password}).status_code == 200
    monkeypatch.setattr(settings, "demo_mode", False)
    assert c.get("/api/auth/demo").json() == []
    assert TestClient(app).post("/api/auth/demo", json={"user_id": user_id}).status_code == 404


def test_demo_shows_committees(as_user):
    assert [m["role"] for m in as_user("student-a").get("/api/memberships/mine").json()] == ["Coordinator", "Treasurer"]
    rows = as_user("faculty-a").get("/api/class-list").json()
    assert len(rows) == 8 and sum(bool(r["roles"]) for r in rows) == 4
