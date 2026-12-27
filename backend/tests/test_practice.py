import pytest
from fastapi.testclient import TestClient

from app import practice
from app.config import settings
from app.db import db
from app.main import app
from app.security import COOKIE
from app.set_admin import set_admin

REAL = "Real Person"


@pytest.fixture(autouse=True)
def real_site(fresh, monkeypatch):
    """The real site: demo mode off, one real record in every place a visitor might look."""
    monkeypatch.setattr(settings, "demo_mode", False)
    monkeypatch.setattr(practice, "_box", None)
    db.users.update_many({}, {"$set": {"name": REAL}, "$unset": {"demo": ""}})
    db.requests.update_many({}, {"$set": {"student_name": REAL}})
    db.class_list.update_many({}, {"$set": {"name": REAL}})
    db.memberships.update_many({}, {"$set": {"name": REAL}})
    db.calendar.update_many({}, {"$set": {"title": REAL}})


def visitor(user_id: str) -> TestClient:
    c = TestClient(app)
    assert c.post("/api/auth/demo", json={"user_id": user_id}).status_code == 200
    return c


def test_only_student_and_faculty_open_without_a_password():
    c = TestClient(app)
    assert [u["role"] for u in c.get("/api/auth/demo").json()] == ["student", "faculty"]
    assert c.get("/api/meta").json()["demo"] is False
    for who in ("admin-a", "faculty-b", "nobody"):
        assert c.post("/api/auth/demo", json={"user_id": who}).status_code == 404
    assert c.get("/api/auth/me").status_code == 401


def test_a_visitor_never_sees_or_changes_real_records():
    f, s = visitor("faculty-a"), visitor("student-a")
    assert f.get("/api/meta").json()["demo"] is True
    for path in ("/requests", "/class-list", "/memberships", "/calendar", "/courses", "/register", "/register/export.csv", "/recognitions", "/analytics", "/auth/me", "/notifications"):
        r = f.get("/api" + path)
        assert r.status_code == 200 and REAL not in r.text, path
    assert "Student A" in f.get("/api/class-list").text
    assert REAL not in s.get("/api/requests").text
    for path in ("/admin/users", "/admin/calendar/import"):
        assert f.request("GET" if "users" in path else "POST", "/api" + path, content=b"x").status_code == 403

    before = {n: db[n].count_documents({}) for n in ("class_list", "requests", "checks", "notifications", "users")}
    assert f.post("/api/class-list/import", content=b"USN,Name\n99BBA77,Visitor").json()["added"] == 1
    assert f.post("/api/auth/password", json={"current": settings.demo_password, "new": "another-one-1"}).status_code == 200
    assert f.get("/api/auth/me").status_code == 200
    assert before == {n: db[n].count_documents({}) for n in before}
    # The real account with the same id keeps its own password.
    assert TestClient(app).post("/api/auth/login", json={"identifier": "faculty.a@example.com", "password": settings.demo_password}).status_code == 200


def test_sessions_do_not_cross_over(monkeypatch):
    v = visitor("faculty-a")
    # Signing in for real from the same browser goes to the real database.
    assert v.post("/api/auth/login", json={"identifier": "admin@example.com", "password": settings.demo_password}).json()["name"] == REAL
    assert v.get("/api/auth/me").json()["role"] == "admin" and v.get("/api/meta").json()["demo"] is False
    # A practice link to the calendar feed is worthless against real accounts that do not exist there.
    path = visitor("student-a").get("/api/calendar/feed-link").json()["path"]
    db.users.delete_one({"_id": "student-a"})
    assert TestClient(app).get(path).status_code == 404
    assert COOKIE in v.cookies


def test_practice_data_is_put_back_and_uploads_are_small(monkeypatch):
    f = visitor("faculty-a")
    assert f.post("/api/class-list/import", content=b"x" * 200_001).status_code == 413
    f.post("/api/class-list/import", content=b"USN,Name\n99BBA77,Visitor")
    assert "Visitor" in f.get("/api/class-list").text
    monkeypatch.setattr(practice, "_writes", practice.MAX_WRITES)
    assert "Visitor" not in f.get("/api/class-list").text


def test_admin_login_with_a_chosen_password():
    for bad in ("admin123", "Admin12345", "short"):
        with pytest.raises(ValueError):
            set_admin("admin", bad)
    assert set_admin("Admin", "blue-Lotus-47") == "created"
    login = lambda p: TestClient(app).post("/api/auth/login", json={"identifier": "admin", "password": p}).status_code
    assert login("blue-Lotus-47") == 200
    assert set_admin("admin", "green-Mango-58") == "changed"
    assert (login("blue-Lotus-47"), login("green-Mango-58")) == (401, 200)
    with pytest.raises(ValueError):
        set_admin("faculty.a@example.com", "green-Mango-58")
