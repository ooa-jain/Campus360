import base64
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.config import settings, today
from app.db import db
from app.main import app
from app.routes_register import fridays, last_friday

from .tools import PROOF

PILLARS = ("loss", "attendance", "performance", "assessment")


def day(shift: int = 0) -> str:
    return (today() + timedelta(days=shift)).isoformat()


NEW = {
    "event": "Debate at another college", "host": "City College", "track": "College fests", "date_from": day(10), "date_to": day(11),
    "courses": [{"code": "BBA402", "days": [day(10)]}, {"code": "BBA403"}], "note": "", "proof": PROOF,
}


def test_full_journey(as_user):
    s, f, other = as_user("student-g"), as_user("faculty-b"), as_user("student-h")
    r = s.post("/api/requests", json=NEW)
    assert r.status_code == 201
    req, second = r.json()
    url = f"/api/requests/{req['id']}"
    # One request for each subject, each with its own teacher, days, hours and deadlines.
    assert req["trip"] == second["trip"] and [req["faculty_ids"], second["faculty_ids"]] == [["faculty-b"], ["faculty-c"]]
    assert req["courses"][0]["days"] == [day(10)] and second["courses"][0]["days"]
    assert (req["hours_required"], req["approve_by"], req["submit_by"], req["short_notice"]) == (3, day(3), day(8), False)
    assert other.get(url).status_code == 404
    assert f.get(f"/api/requests/{second['id']}").status_code == 404

    work = {"date": day(), "hours": 2, "note": "Audit"}
    assert s.post(url + "/work", json=work).status_code == 409  # not approved yet
    assert s.post(url + "/plan", json={"plan": "self"}).status_code == 403
    assert f.post(url + "/plan", json={"plan": "x", "due": day(-1)}).status_code == 422
    planned = f.post(url + "/plan", json={"plan": "Audit a brand\n\n Read module 4 "}).json()
    assert planned["status"] == "planned" and planned["activities"] == ["Audit a brand", "Read module 4"] and planned["plan_due"] == day(8)
    assert f.post(url + "/plan", json={"plan": "Again"}).status_code == 409
    assert any("Do the activities" in n["text"] and n["link"] == "/plans" for n in s.get("/api/notifications").json())

    assert s.post(url + "/work", json={**work, "activity": 2}).status_code == 422
    w = s.post(url + "/work", json={**work, "hours": 4, "activity": 0}).json()
    assert "last activity" in s.post(url + "/submit").json()["detail"]
    assert s.delete(f"{url}/work/{w['work'][0]['id']}").json()["hours_logged"] == 0
    s.post(url + "/work", json={**work, "hours": 1, "activity": 0})
    s.post(url + "/work", json={**work, "hours": 1, "activity": 1})
    assert "1 more hours" in s.post(url + "/submit").json()["detail"]
    s.post(url + "/work", json={**work, "hours": 1})
    sent = s.post(url + "/submit").json()
    assert (sent["status"], sent["submitted_on"], sent["on_time"]) == ("submitted", day(), True)
    assert f.post(url + "/return", json={"reason": "Add sources"}).json()["returned"] == "Add sources"
    assert s.post(url + "/submit").json()["returned"] == ""
    assert s.post(url + "/report", json={"outcomes": ["PO1"], "reflection": "r"}).status_code == 409
    assert f.post(url + "/approve", json={"feedback": "Well done"}).json()["status"] == "approved"
    done = s.post(url + "/report", json={"outcomes": ["PO3", "PO1"], "reflection": "Negotiated"}).json()
    assert done["outcomes"] == ["PO1", "PO3"]
    assert any("complete" in n["text"] for n in s.get("/api/notifications").json())

    # Withdrawing leaves the finished subject alone.
    assert [d["id"] for d in s.post(url + "/withdraw").json()] == [second["id"]]
    assert s.post(url + "/withdraw").status_code == 409


def test_an_event_from_the_college_calendar(as_user):
    s = as_user("student-g")
    body = {"event_id": "S7", "event": "Typed by hand", "track": "College fests", "date_from": day(12), "date_to": day(13), "courses": [{"code": "BBA401"}]}
    made = s.post("/api/requests", json=body).json()[0]
    assert made["event"] == "Cultural fest prelims" and made["event_id"] == "S7" and made["host"] == "Sample Cultural Team"
    assert s.post("/api/requests", json=body).status_code == 409  # sent twice
    assert s.post("/api/requests", json={**body, "courses": [{"code": "BBA402"}]}).status_code == 201
    assert s.post("/api/requests", json={**body, "date_to": day(14), "courses": [{"code": "BBA403"}]}).status_code == 422
    for closed in ("S8", "S5", "none"):   # no date yet, faculty only, not there
        assert s.post("/api/requests", json={**body, "event_id": closed}).status_code == 409
    db.calendar.update_one({"_id": "S7"}, {"$set": {"status": "Cancelled"}})
    assert s.post("/api/requests", json={**body, "courses": [{"code": "BBA403"}]}).status_code == 409


def test_deadlines_reach_the_bell_once(as_user, monkeypatch):
    s, f = as_user("student-g"), as_user("faculty-b")
    body = {**NEW, "courses": [{"code": "BBA402"}]}
    rid = s.post("/api/requests", json=body).json()[0]["id"]
    texts = lambda c: [n["text"] for n in c.get("/api/notifications").json()]
    at = lambda n: monkeypatch.setattr("app.routes_requests.today", lambda: today() + timedelta(days=n))
    count = lambda c, words: sum(words in t for t in texts(c))
    assert count(f, "waiting for your approval: Marketing Strategy, Debate") == 0
    at(3)   # a week before
    assert count(f, "waiting for your approval: Marketing Strategy, Debate") == 1
    f.post(f"/api/requests/{rid}/plan", json={"plan": "Read"})
    assert count(s, "Submit Marketing") == 0
    at(7)
    assert count(s, "by tomorrow") == 1 and count(s, "by tomorrow") == 1
    at(9)
    assert count(s, "You have not submitted Marketing Strategy") == 1
    assert count(s, "You have not submitted Marketing Strategy") == 1
    assert count(f, "Student G has not submitted Marketing Strategy") == 1
    s.post(f"/api/requests/{rid}/work", json={"date": day(), "hours": 3, "note": "n", "activity": 0})
    assert s.post(f"/api/requests/{rid}/submit").json()["on_time"] is False
    back = f.post(f"/api/requests/{rid}/return", json={"reason": "Fix"}).json()
    assert back["plan_due"] == day(11)


def test_short_notice_still_gets_two_days(as_user):
    r = as_user("student-g").post("/api/requests", json={**NEW, "date_from": day(1), "date_to": day(1), "courses": [{"code": "BBA402"}]}).json()[0]
    assert r["short_notice"] and r["approve_by"] == day() and r["submit_by"] == day(2)


def test_requests_from_before_subjects_were_split_still_open(as_user):
    old = db.requests.find_one({"student_id": "student-a", "status": "planned"})
    for k in ("trip", "event_id", "host", "link", "short_notice", "approve_by", "submitted_on", "on_time"):
        db.requests.update_one({"_id": old["_id"]}, {"$unset": {k: ""}})
    db.requests.update_one({"_id": old["_id"]}, {"$unset": {"courses.0.days": ""}})
    s = as_user("student-a")
    r = s.get(f"/api/requests/{old['_id']}").json()
    assert r["trip"] == r["id"] and r["courses"][0]["days"] and r["approve_by"]
    assert s.post(f"/api/requests/{old['_id']}/withdraw").status_code == 200


def test_faculty_only_see_their_courses(as_user):
    b = as_user("faculty-b")
    seen = b.get("/api/requests").json()
    assert seen and all("faculty-b" in r["faculty_ids"] for r in seen)
    target = db.requests.find_one({"status": "requested", "faculty_ids": "faculty-a"})["_id"]
    assert b.post(f"/api/requests/{target}/plan", json={"plan": "x"}).status_code == 404


@pytest.mark.parametrize("change", [
    {"date_to": day(1)}, {"courses": []}, {"courses": [{"code": "NOPE"}]}, {"track": "Other"}, {"event": "  "}, {"extra": 1},
    {"link": "javascript:alert(1)"}, {"courses": [{"code": "BBA402", "days": [day(20)]}]},
])
def test_bad_requests_rejected(as_user, change):
    assert as_user("student-a").post("/api/requests", json={**NEW, **change}).status_code == 422


def test_an_own_event_needs_proof_of_enrollment(as_user):
    s, f = as_user("student-g"), as_user("faculty-b")
    body = {**NEW, "date_to": NEW["date_from"], "time_from": "10:00", "time_to": "13:30"}
    before = len(s.get("/api/requests").json())
    assert s.post("/api/requests", json={**body, "time_to": "09:00"}).status_code == 422
    for bad in (None, {"image": ""}, {"image": "abc"}, {"image": "bm90IGEgcGljdHVyZQ=="}):   # nothing, empty, unreadable, not a picture
        assert s.post("/api/requests", json={**body, "proof": bad}).status_code == 422
    assert "enrolled" in s.post("/api/requests", json={k: v for k, v in body.items() if k != "proof"}).json()["detail"]
    assert len(s.get("/api/requests").json()) == before   # nothing was sent

    made = s.post("/api/requests", json=body).json()
    assert len(made) == 2 and (made[0]["time_from"], made[0]["time_to"]) == ("10:00", "13:30")
    for r in made:   # every teacher of the trip sees the same proof
        assert r["invitation"] and s.get(f"/api/requests/{r['id']}/invitation").content.startswith(b"\xff\xd8\xff")
    where = f"/api/requests/{made[0]['id']}/invitation"
    assert f.get(where).status_code == 200 and as_user("student-a").get(where).status_code == 404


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
    assert sum(x["value"] for x in d["status"]) == sum(x["value"] for x in d["tracks"]) == 17
    assert len(d["compliance"]) == 8 and d["needs_action"] == 7
    assert TestClient(app).get("/api/public/stats").json()["approved"] == 7


PIC = base64.b64encode(b"\xff\xd8\xff\xe0" + b"0" * 50).decode()
ABOUT = {"personal_email": "Me@Example.com", "usn": "24bba001", "class_name": "BBA", "section": "A", "year": "2nd year", "academic_year": "2026-27", "semester": "IV"}


def test_student_profile(as_user):
    s = as_user("student-a")
    saved = s.put("/api/profile/student", json=ABOUT).json()
    assert saved["usn"] == "24BBA001" and saved["personal_email"] == "me@example.com" and saved["profile_done"]
    assert s.put("/api/profile/student", json={**ABOUT, "usn": "SAMPLE-002"}).status_code == 409
    assert s.put("/api/profile/student", json={**ABOUT, "section": " "}).status_code == 422
    # Students cannot change the name printed on their letters, or use the staff form.
    assert s.put("/api/profile/student", json={**ABOUT, "name": "Someone Else"}).status_code == 422
    assert s.put("/api/profile/staff", json={"name": "X", "official_email": "a@b.co", "personal_email": "a@b.co"}).status_code == 403
    assert s.get("/api/auth/me").json()["guide_seen"] is False
    assert s.put("/api/profile/guide-seen").json()["guide_seen"] is True


def test_staff_profile_renames_courses(as_user):
    f = as_user("faculty-a")
    body = {"name": "Dr. New Name", "official_email": "new@example.com", "personal_email": "home@example.com"}
    assert f.put("/api/profile/staff", json=body).json()["employee_id"] == ""
    assert {c["faculty_name"] for c in f.get("/api/courses").json() if c["faculty_id"] == "faculty-a"} == {"Dr. New Name"}
    assert f.put("/api/profile/student", json=ABOUT).status_code == 403
    assert f.put("/api/profile/id_card", json={"image": PIC}).status_code == 403


def test_pictures_are_private(as_user):
    a, b, f, office = (as_user(x) for x in ("student-a", "student-b", "faculty-a", "admin-a"))
    for kind in ("photo", "id_card"):
        assert a.put(f"/api/profile/{kind}", json={"image": PIC}).json()[kind]
    who = lambda kind: [c.get(f"/api/people/student-a/{kind}").status_code for c in (a, b, f, office, TestClient(app))]
    assert who("photo") == [200, 404, 200, 200, 401]
    assert who("id_card") == [200, 404, 404, 200, 401]
    r = a.get("/api/people/student-a/photo")
    assert r.headers["content-type"] == "image/jpeg" and "no-store" in r.headers["cache-control"]
    assert a.put("/api/profile/photo", json={"image": base64.b64encode(b"<svg onload=x>").decode()}).status_code == 422
    assert a.put("/api/profile/photo", json={"image": base64.b64encode(b"\xff\xd8\xff" + b"0" * 600_000).decode()}).status_code == 413
    assert a.delete("/api/profile/id_card").json()["id_card"] is None
    assert who("id_card") == [404] * 4 + [401]


def test_a_subject_can_belong_to_a_semester(as_user):
    office, course = as_user("admin-a"), {"code": "BBA201", "name": "Business Law", "concept": "Contracts", "assessment": "CA-1", "hours": 3, "faculty_id": "faculty-c"}
    assert office.put("/api/admin/courses", json={**course, "semester": "Sem 2"}).json()["semester"] == "II"
    assert office.put("/api/admin/courses", json={**course, "code": "ENG1", "name": "English"}).json()["semester"] == ""   # for every semester
    mine = lambda who: [c["code"] for c in as_user(who).get("/api/courses").json() if c["mine"]]
    assert mine("student-b") == ["BBA401", "BBA402", "BBA403", "BBA404", "ENG1"]
    assert "BBA201" in mine("faculty-a") and "BBA201" in mine("admin-a")
    db.users.update_one({"_id": "student-b"}, {"$set": {"semester": "2nd"}})
    assert mine("student-b") == ["BBA201", "ENG1"]
    db.users.update_one({"_id": "student-b"}, {"$set": {"semester": ""}})
    assert len(mine("student-b")) == 6
    # Courses saved before there were semesters are for everyone.
    db.courses.update_one({"_id": "BBA201"}, {"$unset": {"semester": ""}})
    assert "BBA201" in mine("student-a")


def test_only_the_kinds_of_phase_one_can_be_asked_for(as_user):
    s = as_user("student-b")
    ask = {"event": "Campus workshop", "proof": PROOF, "date_from": day(12), "date_to": day(13), "courses": [{"code": "BBA401"}]}
    assert s.get("/api/meta").json()["tracks"] == ["College fests", "University sports", "Forum events"]
    assert "Experiential learning" not in s.get("/api/meta").json()["event_kinds"].values()
    assert s.post("/api/requests", json={**ask, "track": "Forum events"}).json()[0]["track"] == "Forum events"
    for later in ("Experiential learning", "Earn While You Learn"):
        assert s.post("/api/requests", json={**ask, "track": later}).status_code == 422


def test_a_request_from_before_still_shows_and_counts(as_user):
    db.requests.update_one({"student_id": "student-c"}, {"$set": {"track": "Experiential learning"}})
    f = as_user("faculty-a")
    assert any(x == {"label": "Experiential learning", "value": 1} for x in f.get("/api/analytics").json()["tracks"])
