"""The one-click sample accounts on the real site. Each visitor works on a private copy and never reaches a real record."""
import pytest
from fastapi.testclient import TestClient

from app import practice
from app.config import settings
from app.db import db
from app.main import app
from app.security import COOKIE
from app.set_admin import set_admin

REAL = "Real Person"
TABLES = ("users", "classes", "class_list", "requests", "checks", "notifications", "members", "memberships", "events", "signups", "calendar", "files")


@pytest.fixture(autouse=True)
def real_site(fresh, monkeypatch):
    """The real site: demo mode off, one real record in every place a visitor might look."""
    monkeypatch.setattr(settings, "demo_mode", False)
    practice._visits.clear()
    db.users.update_many({}, {"$set": {"name": REAL}, "$unset": {"demo": ""}})
    db.requests.update_many({}, {"$set": {"student_name": REAL}})
    db.classes.update_many({}, {"$set": {"name": REAL, "teacher_name": REAL}})
    for name in ("class_list", "memberships", "members"):
        db[name].update_many({}, {"$set": {"name": REAL}})
    for name in ("calendar", "events"):
        db[name].update_many({}, {"$set": {"title": REAL}})


def visitor(user_id: str) -> TestClient:
    c = TestClient(app)
    name = next(n for n, i in practice.LOGINS.items() if i == user_id)
    assert c.post("/api/auth/login", json={"identifier": name, "password": settings.demo_password}).status_code == 200
    return c


def counts() -> dict[str, int]:
    return {n: db[n].count_documents({}) for n in TABLES}


ROW = {"name": "Visitor", "email": "visitor@example.com"}
EVENT = {"title": "Pitch Night", "about": "Five ideas", "kind": "Competition", "date_from": "2099-01-05", "date_to": "2099-01-05", "venue": "Hall 1"}


def test_demo_logins_are_not_offered_and_open_only_with_their_password():
    c = TestClient(app)
    login = lambda name, password, **more: c.post("/api/auth/login", json={"identifier": name, "password": password, **more})
    assert c.get("/api/auth/demo").json() == [] and c.get("/api/meta").json()["demo"] is False
    for who in ("student-a", "faculty-a", "admin-a"):
        assert c.post("/api/auth/demo", json={"user_id": who}).status_code == 404
    assert login("demo.student", "something-else").status_code == login("demo.admin", settings.demo_password).status_code == 401
    assert login("demo.student", settings.demo_password, who="faculty").status_code == 403
    assert c.get("/api/auth/me").status_code == 401
    # Someone who is really called that keeps their own account.
    db.users.update_one({"_id": "student-b"}, {"$set": {"username": "demo.student"}})
    assert login("demo.student", settings.demo_password).json()["name"] == REAL


def test_a_visitor_never_sees_or_changes_real_records():
    before = counts()
    f, s, team = visitor("faculty-a"), visitor("student-a"), visitor("forum-a")
    assert f.get("/api/meta").json()["demo"] is True and f.get("/api/auth/me").json()["demo"] is True
    for path in ("/requests", "/plans", "/classes", "/classes/class-a", "/classes/class-a/forums/forum-a", "/forum-requests", "/forums", "/forums/forum-a", "/events",
                 "/events/event-0", "/passport/student-a", "/class-list", "/memberships", "/calendar", "/courses", "/register", "/register/export.csv", "/recognitions",
                 "/analytics", "/auth/me", "/notifications"):
        r = f.get("/api" + path)
        assert r.status_code == 200 and REAL not in r.text, path
    for c in (s, team):
        for path in ("/plans", "/forums", "/events", "/calendar", "/notifications"):
            assert c.get("/api" + path).status_code == 200 and REAL not in c.get("/api" + path).text, path
    assert "Student A" in f.get("/api/class-list").text
    for path in ("/admin/users", "/admin/forums", "/admin/calendar/import"):
        assert f.request("POST" if "import" in path else "GET", "/api" + path, content=b"x").status_code == 403

    assert f.post("/api/class-list/import", content=b"USN,Name\n99BBA77,Visitor").json()["added"] == 1
    assert len(f.post("/api/classes", json={"rows": [ROW]}).json()["created"]) == 1
    assert team.post("/api/events", json=EVENT).status_code == 201
    assert f.post("/api/auth/password", json={"current": settings.demo_password, "new": "another-one-1"}).status_code == 200
    assert f.get("/api/auth/me").status_code == 200
    assert before == counts()
    # The real account with the same id keeps its own password.
    assert TestClient(app).post("/api/auth/login", json={"identifier": "faculty.a@example.com", "password": settings.demo_password}).status_code == 200


def test_visitors_do_not_see_what_others_typed():
    a, b = visitor("faculty-a"), visitor("faculty-a")
    a.post("/api/classes", json={"rows": [ROW], "name": "Typed by A"})
    assert "Typed by A" in a.get("/api/classes").text and "Typed by A" not in b.get("/api/classes").text


def test_sessions_do_not_cross_over():
    v = visitor("faculty-a")
    kept = v.cookies[COOKIE]
    # Signing in for real from the same browser goes to the real database.
    assert v.post("/api/auth/login", json={"identifier": "admin@example.com", "password": settings.demo_password}).json()["name"] == REAL
    assert v.get("/api/auth/me").json()["role"] == "admin" and v.get("/api/meta").json()["demo"] is False
    # A practice link to the calendar feed is worthless against real accounts that do not exist there.
    path = visitor("student-a").get("/api/calendar/feed-link").json()["path"]
    db.users.delete_one({"_id": "student-a"})
    assert TestClient(app).get(path).status_code == 404

    # Once the visit is over its cookie opens nothing, although a real account has the same id.
    old = TestClient(app, cookies={COOKIE: kept})
    assert old.post("/api/auth/logout").status_code == 204
    for path in ("/auth/me", "/requests", "/classes"):
        assert TestClient(app, cookies={COOKIE: kept}).get("/api" + path).status_code == 401


def test_visits_are_limited(monkeypatch):
    f = visitor("faculty-a")
    assert f.post("/api/class-list/import", content=b"x" * 200_001).status_code == 413
    assert f.post("/api/class-list/import", content=(part for part in [b"USN,Name\n", b"99BBA77,Visitor"])).status_code == 413   # a file that hides its size
    assert "20 students" in f.post("/api/classes", json={"rows": [ROW] * 21}).json()["detail"]

    monkeypatch.setattr(practice, "MAX_CHANGES", 1)
    g = visitor("faculty-a")
    assert g.post("/api/notifications/read").status_code == 204
    assert g.post("/api/notifications/read").status_code == 429 and g.get("/api/classes").status_code == 200

    monkeypatch.setattr(practice, "MAX_VISITS", 2)
    first, second, third = (visitor("student-a") for _ in range(3))
    assert [c.get("/api/auth/me").status_code for c in (first, second, third)] == [401, 200, 200]
    monkeypatch.setattr(practice, "IDLE", -1)
    assert third.get("/api/auth/me").status_code == 401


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
