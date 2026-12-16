from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.config import settings, today
from app.db import db
from app.main import app
from app.routes_register import fridays, last_friday

PILLARS = ("loss", "attendance", "performance", "assessment")


def day(shift: int = 0) -> str:
    return (today() + timedelta(days=shift)).isoformat()


NEW = {
    "event": "Debate finals", "track": "College fests", "date_from": day(5), "date_to": day(6),
    "courses": ["BBA402", "BBA403"], "sdl": "Read module 4",
}


def test_full_journey(as_user):
    s, f, other = as_user("student-g"), as_user("faculty-b"), as_user("student-h")
    r = s.post("/api/requests", json=NEW)
    assert r.status_code == 201
    req = r.json()
    url = f"/api/requests/{req['id']}"
    assert req["hours_required"] == 6 and req["id"].endswith("0010")
    assert other.get(url).status_code == 404
    assert s.post(url + "/work", json={"date": day(), "hours": 2, "note": "x"}).status_code == 409  # no plan yet
    assert s.post(url + "/plan", json={"plan": "self"}).status_code == 403
    assert f.post(url + "/plan", json={"plan": "Audit a brand"}).json()["status"] == "planned"
    assert f.post(url + "/plan", json={"plan": "Again"}).status_code == 409

    w = s.post(url + "/work", json={"date": day(), "hours": 4, "note": "Audit"}).json()
    assert s.post(url + "/submit").status_code == 409  # 2 h short
    assert s.delete(f"{url}/work/{w['work'][0]['id']}").json()["hours_logged"] == 0
    for _ in range(2):
        s.post(url + "/work", json={"date": day(), "hours": 3, "note": "Audit"})
    assert s.post(url + "/submit").json()["status"] == "submitted"
    assert f.post(url + "/return", json={"reason": "Add sources"}).json()["returned"] == "Add sources"
    assert s.post(url + "/submit").json()["returned"] == ""
    assert s.post(url + "/report", json={"outcomes": ["PO1"], "reflection": "r"}).status_code == 409
    assert f.post(url + "/approve", json={"feedback": "Well done"}).json()["status"] == "approved"
    done = s.post(url + "/report", json={"outcomes": ["PO3", "PO1"], "reflection": "Negotiated"}).json()
    assert done["outcomes"] == ["PO1", "PO3"]
    assert len(done["timeline"]) == 11
    assert any("approved" in n["text"] for n in s.get("/api/notifications").json())


def test_faculty_only_see_their_courses(as_user):
    b = as_user("faculty-b")
    seen = b.get("/api/requests").json()
    assert seen and all("faculty-b" in r["faculty_ids"] for r in seen)
    target = db.requests.find_one({"status": "requested", "faculty_ids": "faculty-a"})["_id"]
    assert b.post(f"/api/requests/{target}/plan", json={"plan": "x"}).status_code == 404


@pytest.mark.parametrize("change", [
    {"date_to": day(1)}, {"courses": []}, {"courses": ["NOPE"]}, {"track": "Other"}, {"sdl": "  "}, {"extra": 1},
])
def test_bad_requests_rejected(as_user, change):
    assert as_user("student-a").post("/api/requests", json={**NEW, **change}).status_code == 422


def test_work_entries_are_checked(as_user):
    s = as_user("student-c")
    rid = next(r["id"] for r in s.get("/api/requests").json() if r["status"] == "planned")
    body = {"date": day(), "hours": 1, "note": "n", "link": ""}
    for bad in ({"link": "javascript:alert(1)"}, {"date": day(1)}, {"hours": 0}, {"hours": 13}):
        assert s.post(f"/api/requests/{rid}/work", json={**body, **bad}).status_code == 422


def test_register_and_recognition(as_user, monkeypatch):
    last_month_end = today().replace(day=1) - timedelta(days=1)
    f, month = as_user("faculty-a"), last_month_end.isoformat()[:7]
    rows = {r["student_id"]: r for r in f.get(f"/api/register?month={month}").json()["rows"]}
    assert rows["student-c"]["eligible"] and rows["student-c"]["score"] == 100
    give = {"student_id": "student-c", "month": month, "type": "appreciation"}

    # Part way through the month the same perfect record is only "on track".
    with monkeypatch.context() as m:
        m.setattr("app.routes_register.today", lambda: last_month_end.replace(day=15))
        early = next(r for r in f.get(f"/api/register?month={month}").json()["rows"] if r["student_id"] == "student-f")
        assert not early["eligible"]
        assert f.post("/api/recognitions", json=give).status_code == 409

    made = f.post("/api/recognitions", json=give)
    assert made.status_code == 201 and made.json()["sample"]
    assert f.post("/api/recognitions", json=give).status_code == 409
    public = TestClient(app).get(f"/api/verify/{made.json()['code'].lower()}").json()
    assert public["name"] == "Student C" and "usn" not in public
    assert public["events"] == ["Campus venture showcase"]

    # Student G has no approved activity, so full ticks alone are not enough.
    for week in fridays(month):
        for p in PILLARS:
            r = f.put("/api/register", json={"student_id": "student-g", "week": week, "pillar": p, "value": True})
            assert r.status_code == 200
    g = next(r for r in f.get(f"/api/register?month={month}").json()["rows"] if r["student_id"] == "student-g")
    assert g["score"] == 100 and not g["eligible"]
    assert f.post("/api/recognitions", json={**give, "student_id": "student-g"}).status_code == 409

    # One missed tick removes eligibility.
    f.put("/api/register", json={"student_id": "student-f", "week": fridays(month)[0], "pillar": "loss", "value": False})
    assert f.post("/api/recognitions", json={**give, "student_id": "student-f"}).status_code == 409
    ahead = (last_friday(today()) + timedelta(days=7)).isoformat()
    assert f.put("/api/register", json={"student_id": "student-g", "week": ahead, "pillar": "loss", "value": True}).status_code == 422


def test_register_is_private(as_user):
    s = as_user("student-a")
    assert [r["student_id"] for r in s.get("/api/register").json()["rows"]] == ["student-a"]
    tick = {"student_id": "student-a", "week": last_friday(today()).isoformat(), "pillar": "loss", "value": True}
    assert s.put("/api/register", json=tick).status_code == 403
    for path in ("/api/analytics", "/api/register/export.csv", "/api/admin/users"):
        assert s.get(path).status_code == 403
        assert TestClient(app).get(path).status_code == 401


def test_export_escapes_formulas(as_user):
    db.users.update_one({"_id": "student-b"}, {"$set": {"name": "=HYPERLINK(1)"}})
    text = as_user("admin-a").get("/api/register/export.csv").text
    assert "'=HYPERLINK(1)" in text and ",=HYPERLINK" not in text


def test_password_sign_in_and_throttle():
    c = TestClient(app)
    good = {"identifier": "sample-001", "password": settings.demo_password}
    assert c.post("/api/auth/login", json=good).json()["id"] == "student-a"
    assert c.get("/api/auth/me").json()["name"] == "Student A"
    for _ in range(8):
        assert c.post("/api/auth/login", json={**good, "password": "wrong"}).status_code == 401
    assert c.post("/api/auth/login", json=good).status_code == 429


def test_admin_adds_people_who_must_change_password(as_user):
    a = as_user("admin-a")
    row = {"role": "student", "name": "New Person", "email": "New@Example.com", "usn": "t-1"}
    no_usn = {"role": "student", "name": "No USN", "email": "x@example.com"}
    r = a.post("/api/admin/users", json={"users": [row, row, no_usn]}).json()
    assert len(r["created"]) == 1 and [e["row"] for e in r["errors"]] == [2, 3]
    bad = a.post("/api/admin/users", json={"users": [{**row, "email": "nope"}]}).json()
    assert bad["errors"][0]["error"] == "The email is not in the right format."

    c, temp = TestClient(app), r["created"][0]["temporary_password"]
    signed = c.post("/api/auth/login", json={"identifier": "new@example.com", "password": temp}).json()
    assert signed["must_change_password"] and c.get("/api/requests").status_code == 403
    assert c.post("/api/auth/password", json={"current": temp, "new": "a-longer-phrase"}).status_code == 200
    assert c.get("/api/requests").json() == []

    # Real accounts always need their password, and their presence blocks a demo wipe.
    assert a.post("/api/auth/demo", json={"user_id": signed["id"]}).status_code == 404
    assert a.post("/api/admin/reset-demo").status_code == 409
    a.patch(f"/api/admin/users/{signed['id']}", json={"active": False})
    assert c.get("/api/auth/me").status_code == 401
    assert a.patch("/api/admin/users/admin-a", json={"active": False}).status_code == 409


def test_courses_and_analytics(as_user):
    a = as_user("admin-a")
    course = {"code": "bba405", "name": "Operations", "concept": "Queues", "assessment": "Lab", "hours": 5, "faculty_id": "faculty-c"}
    assert a.put("/api/admin/courses", json=course).json()["code"] == "BBA405"
    assert a.put("/api/admin/courses", json={**course, "faculty_id": "student-a"}).status_code == 422
    assert len(a.get("/api/courses").json()) == 5
    d = a.get("/api/analytics").json()
    assert sum(x["value"] for x in d["status"]) == sum(x["value"] for x in d["tracks"]) == 9
    assert len(d["compliance"]) == 8 and d["needs_action"] == 3
    assert TestClient(app).get("/api/public/stats").json()["approved"] == 4


def test_shelf_is_personal(as_user):
    a, b = as_user("student-a"), as_user("student-b")
    assert a.get("/api/auth/shelf").json() == []
    assert a.put("/api/auth/shelf", json={"books": ["plan", "course:BBA401", "plan"]}).json() == ["plan", "course:BBA401"]
    assert a.get("/api/auth/shelf").json() == ["plan", "course:BBA401"]
    assert b.get("/api/auth/shelf").json() == []
    assert a.put("/api/auth/shelf", json={"books": ["x"] * 41}).status_code == 422
    assert "shelf" not in a.get("/api/auth/me").json()
    assert TestClient(app).get("/api/auth/shelf").status_code == 401
