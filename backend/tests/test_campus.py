"""The three sign-ins, reading class lists, forums, events and check-in. Classes and plans have their own file."""
import io
import zipfile

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from openpyxl import Workbook

from app import routes_events, sheets
from app.classlist import understand
from app.config import settings
from app.db import db
from app.main import app

from .tools import LIST, SAMPLE, b64, day, excel, first_time, news, sign_in, table

# ---- signing in ----


def test_each_section_takes_its_own_accounts():
    for who, section, role in (("student.a", "student", "student"), ("student.a@example.com", "student", "student"), ("sample-001", "student", "student"),
                               ("faculty.a@example.com", "faculty", "faculty"), ("admin@example.com", "admin", "admin"), ("Finance.Forum", "forum", "forum")):
        assert sign_in(who, SAMPLE, section)[1]["role"] == role
    _, wrong = sign_in("student.a", SAMPLE, "faculty")
    assert wrong["status"] == 403 and "student account" in wrong["detail"] and wrong["detail"].endswith(settings.site_url)
    # The right section is only given away to someone who knows the password.
    assert sign_in("student.a", "not-the-password", "faculty")[1]["status"] == 401
    assert sign_in("student.a", SAMPLE)[1]["status"] == 200


def test_a_register_number_cannot_stand_in_for_someone_else(as_user):
    a = as_user("student-a")
    about = {"personal_email": "a@example.com", "class_name": "BBA", "section": "A", "year": "2nd year", "academic_year": "2026-27", "semester": "IV"}
    assert a.put("/api/profile/student", json={**about, "usn": "student.b"}).status_code == 200
    assert sign_in("student.b", SAMPLE)[1]["name"] == "Student B"


# ---- Excel ----


def test_excel_files_are_read_the_way_teachers_write_them():
    rows, has, note = understand(sheets.pages(excel(LIST)))
    assert [r["name"] for r in rows] == ["Ananya Rao", "Ananya Rao", "Zoë D'Souza", "No Address", "Total"]
    assert rows[0] == {"name": "Ananya Rao", "usn": "24BBAR0101", "email": "ananya.rao@example.com", "degree": "BBA", "specialization": "finance", "semester": "III", "section": "A"}
    assert rows[1]["semester"] == "III" and note == "" and "class_name" not in has

    pasted = "Name;Reg No;Email\nAsha K;21BBA01;asha@example.com\n".encode("cp1252")
    assert understand(sheets.pages(pasted))[0][0]["usn"] == "21BBA01"
    assert understand(sheets.pages("Full Name\tEmail\nAsha K\tasha@example.com".encode("utf-16")))[0][0]["name"] == "Asha K"
    bare, _, note = understand(sheets.pages(b"1,Asha K,asha@example.com\n2,Ravi S,ravi@example.com"))
    assert [r["name"] for r in bare] == ["Asha K", "Ravi S"] and "no headings" in note

    # One sheet for each section, with the headings written again further down.
    two = Workbook()
    for title, section in ((two.active, "A"), (two.create_sheet(), "B")):
        for row in (["Name", "USN", "Section"], [f"Asha {section}", f"21BBA0{section}", section], ["Name", "USN", "Section"], [f"Ravi {section}", f"21BBA1{section}", section]):
            title.append(row)
    out = io.BytesIO()
    two.save(out)
    assert [(r["name"], r["section"]) for r in understand(sheets.pages(out.getvalue()))[0]] == [("Asha A", "A"), ("Ravi A", "A"), ("Asha B", "B"), ("Ravi B", "B")]


def test_excel_files_we_write_can_be_read_again():
    rows = [["=HYPERLINK(1)", "007", "a & <b>"], ["", "", "last"]]
    made = sheets.write("Any: name?", [("One", 9), ("Two", 9), ("Three", 9)], rows)
    assert table(made) == [["One", "Two", "Three"], *rows]
    with zipfile.ZipFile(io.BytesIO(made)) as z:   # a name that looks like a formula stays a name
        assert b"<f>" not in z.read("xl/worksheets/sheet1.xml")


def test_broken_and_hostile_files_are_refused():
    bomb = b'<!DOCTYPE x [<!ENTITY a "' + b"a" * 1000 + b'">' + b"".join(b'<!ENTITY %c "%s">' % (98 + i, b"&%c;" % (97 + i) * 30) for i in range(6)) + b"]>"
    grows = bomb + b'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>&g;</t></si></sst>'
    for bad in (b"PK nothing", b"\xd0\xcf\x11\xe0 old", b"%PDF-1.7", b"\0\1\2", excel(LIST, words=grows), excel(LIST, words=b"0" * 41_000_000), excel(LIST, book=b"<workbook"), b"Name,Phone\nAsha,1", b""):
        with pytest.raises(HTTPException) as e:
            understand(sheets.pages(bad))
        assert e.value.status_code == 422


# ---- forums ----


def test_only_the_office_makes_forums(as_user):
    body = {"name": "Debate Forum", "username": "Debate.Forum", "password": "first-password", "coordinator_id": "faculty-b"}
    for who in ("student-a", "faculty-a", "forum-a"):
        assert as_user(who).post("/api/admin/forums", json=body).status_code == 403
    office = as_user("admin-a")
    made = office.post("/api/admin/forums", json=body).json()
    assert made["username"] == "debate.forum" and made["temporary_password"] == "first-password"
    assert office.post("/api/admin/forums", json=body).status_code == 409
    assert office.post("/api/admin/forums", json={**body, "username": "x"}).status_code == 422
    c = first_time("debate.forum", "first-password")
    me = c.get("/api/auth/me").json()
    assert me["role"] == "forum" and me["email"] == "" and me["coordinator_name"] == "Course in-charge B"
    assert "debate.forum" not in str(office.get("/api/admin/users").json())
    assert next(f for f in office.get("/api/admin/forums").json() if f["name"] == "Debate Forum")["signed_in"]


def test_a_forum_builds_its_team_and_students_see_it(as_user):
    f, e = as_user("forum-c"), as_user("student-a")
    found = f.get("/api/forum/find?q=student a").json()
    assert found == [{"id": "student-a", "name": "Student A", "department": "BBA Finance", "semester": "IV", "section": "A", "member": False}]
    assert f.get("/api/forum/find?q=st").json() == []
    assert f.post("/api/forum/members", json={"student_id": "student-a", "role": "Pitch Coach"}).json()["linked"]
    assert f.post("/api/forum/members", json={"student_id": "student-a", "role": "Member"}).status_code == 409
    row = next(m for m in f.get("/api/forums/forum-c").json()["team"] if m["name"] == "Student A")
    assert (row["role"], row["department"], row["semester"]) == ("Pitch Coach", "BBA Finance", "IV")

    mine = {x["name"]: x["mine"] for x in e.get("/api/forums").json()}
    assert mine["Entrepreneurship Cell"]["role"] == "Pitch Coach" and mine["Cultural Forum"] is None
    assert any("Pitch Coach" in x for x in news(e))
    assert e.get("/api/forums/forum-c").json()["team"] is None   # contact details are not for other students
    assert "@example.com" not in str([x["leaders"] for x in e.get("/api/forums").json()])

    assert f.patch(f"/api/forum/members/{row['id']}", json={"role": "President"}).status_code == 200
    assert as_user("forum-b").patch(f"/api/forum/members/{row['id']}", json={"role": "Member"}).status_code == 404
    assert as_user("forum-b").delete(f"/api/forum/members/{row['id']}").status_code == 404
    assert f.delete(f"/api/forum/members/{row['id']}").status_code == 204


def test_someone_listed_early_is_linked_once_the_class_is_uploaded(as_user):
    f = as_user("forum-b")
    late = {"name": "Zoe", "email": "Zoe@Example.com", "role": "Lead Singer", "semester": "3"}
    assert f.post("/api/forum/members", json=late).json()["linked"] is False
    assert f.post("/api/forum/members", json=late).status_code == 409
    made = as_user("faculty-a").post("/api/classes", json={"rows": [{"name": "Zoë D'Souza", "email": "zoe@example.com"}]}).json()["created"]
    row = next(m for m in f.get("/api/forums/forum-b").json()["team"] if m["role"] == "Lead Singer")
    assert row["linked"] and row["name"] == "Zoë D'Souza"
    z = first_time(made[0]["username"], made[0]["temporary_password"])
    assert next(x for x in z.get("/api/forums").json() if x["id"] == "forum-b")["mine"]["status"] == "active"


def test_class_teacher_confirms_who_is_in_a_forum(as_user):
    s, a, b = as_user("student-e"), as_user("faculty-a"), as_user("faculty-b")
    assert not s.get("/api/auth/me").json()["forums_asked"]
    r = s.post("/api/forums/join", json={"forums": [{"forum_id": "forum-a", "role": "Event Head"}, {"forum_id": "forum-b"}], "note": "Since June"}).json()
    assert r == {"asked": ["Finance Forum (Event Head)", "Cultural Forum"], "teacher": "Course in-charge A"}
    assert s.get("/api/auth/me").json()["forums_asked"]
    mine = [x for x in a.get("/api/forum-requests").json() if x["student"]["name"] == "Student E"]
    assert len(mine) == 2 and mine[0]["note"] == "Since June" and {x["role"] for x in mine} == {"Event Head", "Member"}
    assert not [x for x in b.get("/api/forum-requests").json() if x["student"]["name"] == "Student E"]
    assert b.post(f"/api/forum-requests/{mine[0]['id']}", json={"approve": True}).status_code == 404
    assert as_user("forum-a").post(f"/api/forum-requests/{mine[0]['id']}", json={"approve": True}).status_code == 403
    by = {x["forum"]: x["id"] for x in mine}
    assert a.post(f"/api/forum-requests/{by['Finance Forum']}", json={"approve": True}).json()["status"] == "active"
    assert a.post(f"/api/forum-requests/{by['Cultural Forum']}", json={"approve": False, "reason": "Ask again after exams"}).status_code == 200
    assert a.post(f"/api/forum-requests/{by['Finance Forum']}", json={"approve": False}).status_code == 404
    state = {x["name"]: x["mine"] for x in s.get("/api/forums").json()}
    assert state["Finance Forum"] == {"status": "active", "role": "Event Head", "reason": "", "listed": False} and state["Cultural Forum"]["reason"] == "Ask again after exams"
    assert any("Student E joined as Event Head" in x for x in news(as_user("forum-a")))
    assert s.delete("/api/forums/forum-a/join").status_code == 204
    assert s.post("/api/forums/join", json={"forums": [{"forum_id": "forum-b"}]}).json()["asked"] == ["Cultural Forum"]   # may ask again


# ---- who may see what ----


@pytest.mark.parametrize("path", [
    "/requests", "/requests/EAA-2026-0001", "/register", "/register/export.csv", "/recognitions", "/courses", "/analytics", "/admin/users", "/admin/forums",
    "/classes", "/classes/class-a", "/classes/class-a/forums/forum-a", "/classes/template.xlsx", "/forum-requests", "/passport", "/passport/student-a",
])
def test_forum_logins_cannot_open_academic_pages(as_user, path):
    assert as_user("forum-a").get("/api" + path).status_code == 403


def test_students_and_teachers_cannot_use_the_forum_desk(as_user):
    for who in ("student-a", "faculty-a"):
        c = as_user(who)
        assert c.get("/api/forum/find?q=student").status_code == 403
        assert c.post("/api/forum/members", json={"student_id": "student-a", "role": "President"}).status_code == 403
        assert c.post("/api/events", json=EVENT).status_code == 403
        assert c.get("/api/events/event-4/door").status_code == 403
        assert c.post("/api/events/event-4/came", json={"student_id": "student-a", "came": True}).status_code == 403
    s = as_user("student-a")
    assert s.get("/api/classes").status_code == s.get("/api/classes/class-a").status_code == s.get("/api/forum-requests").status_code == 403
    assert s.get("/api/people/forum-a/photo").status_code == 404 and s.get("/api/people/student-b/photo").status_code == 404


# ---- events ----


EVENT = {
    "title": "Pitch Night", "about": "Five ideas, one stage", "kind": "Competition", "date_from": day(5), "date_to": day(5), "time_from": "10:00", "time_to": "12:00",
    "venue": "Hall 1", "seats": 2, "jobs": [{"name": "Timekeeper", "need": 1}, {"name": "Stage", "need": 2}], "hours": 3,
}


def post(c: TestClient, **change) -> str:
    r = c.post("/api/events", json={**EVENT, **change})
    assert r.status_code == 201, r.text
    return "/api/events/" + r.json()["id"]


def test_an_event_reaches_the_students_it_is_for(as_user):
    f = as_user("forum-b")   # its members: d, b, g, h
    everyone = f.post("/api/event-reach", json={}).json()
    assert everyone["students"] == 8 and "Human Resources" in everyone["specializations"]
    finance = {"specializations": ["finance"]}
    assert f.post("/api/event-reach", json=finance).json()["students"] == 7   # a, c, f and the forum's own four
    url = post(f, audience=finance)
    assert any("Pitch Night" in x for x in news(as_user("student-c")))
    e = as_user("student-e")
    assert not any("Pitch Night" in x for x in news(e))
    seen = next(x for x in e.get("/api/events").json() if x["title"] == "Pitch Night")
    assert not seen["for_me"] and e.put(url + "/signup", json={"kind": "take_part"}).status_code == 403
    assert any("Cultural Forum posted an event" in x for x in news(as_user("admin-a")))

    team = post(f, title="Rehearsal", audience={"members_only": True})
    assert f.post("/api/event-reach", json={"members_only": True}).json()["students"] == 4
    assert "Rehearsal" not in str(e.get("/api/events").json()) and e.get(team).status_code == 404
    assert as_user("student-g").get(team).json()["for_me"]
    assert as_user("admin-a").post("/api/events", json={**EVENT, "audience": {"members_only": True}}).status_code == 422


def test_seats_and_volunteer_jobs_run_out(as_user):
    url = post(as_user("forum-b"))
    a, b, c, d = (as_user(f"student-{x}") for x in "abcd")
    yes = {"kind": "take_part"}
    assert a.put(url + "/signup", json=yes).status_code == b.put(url + "/signup", json=yes).status_code == 200
    assert "seats" in c.put(url + "/signup", json=yes).json()["detail"]
    assert a.put(url + "/signup", json=yes).status_code == 200   # asking twice does not take a second seat
    assert c.put(url + "/signup", json={"kind": "volunteer", "job": "Timekeeper"}).status_code == 200
    assert "Timekeeper" in d.put(url + "/signup", json={"kind": "volunteer", "job": "Timekeeper"}).json()["detail"]
    assert d.put(url + "/signup", json={"kind": "volunteer", "job": "Dancer"}).status_code == 422
    assert a.put(url + "/signup", json={"kind": "no"}).status_code == 200 and d.put(url + "/signup", json=yes).status_code == 200
    seen = c.get(url).json()
    assert (seen["take_part"], seen["volunteers"], seen["jobs"][0]["taken"], seen["mine"]["job"]) == (2, 1, 1, "Timekeeper")
    assert any("Student C volunteers for Pitch Night: Timekeeper" in x for x in news(as_user("forum-b")))
    assert seen["people"] is None


def test_teachers_look_into_it(as_user):
    url = post(as_user("forum-b"))   # coordinator: faculty-c
    for x in "ab":
        as_user(f"student-{x}").put(url + "/signup", json={"kind": "volunteer", "job": "Stage"})
    names = lambda who: [p["name"] for p in as_user(who).get(url).json()["people"]]
    assert names("faculty-b") == ["Student B"] and names("faculty-a") == ["Student A", "Student B"]   # A teaches in both classes
    assert names("faculty-c") == names("admin-a") == names("forum-b") == ["Student A", "Student B"]
    assert as_user("forum-a").get(url).json()["people"] is None and as_user("forum-a").get(url + "/people.xlsx").status_code == 403
    assert next(e for e in as_user("faculty-b").get("/api/events").json() if e["title"] == "Pitch Night")["my_class"] == 1
    listed = table(as_user("faculty-b").get(url + "/people.xlsx").content)
    assert [r[0] for r in listed] == ["Name", "Student B"]


def test_changing_and_cancelling_an_event(as_user):
    f, a, office = as_user("forum-b"), as_user("student-a"), as_user("admin-a")
    url = post(f, audience={"specializations": ["Finance"]})
    a.put(url + "/signup", json={"kind": "volunteer", "job": "Stage"})
    body = {**EVENT, "audience": {"specializations": ["Finance"]}}
    assert as_user("forum-a").put(url, json=body).status_code == 404
    assert "Stage" in f.put(url, json={**body, "jobs": []}).json()["detail"]
    assert f.put(url, json={**body, "venue": "Hall 9", "audience": {}}).status_code == 200
    assert any("Hall 9" in x for x in news(a))
    assert any("Pitch Night" in x for x in news(as_user("student-e")))   # newly invited
    assert f.post(url + "/updates", json={"text": "Meet at nine", "to": "volunteers"}).json()["told"] == 1
    assert "Meet at nine" in str(a.get(url).json()["updates"]) and "Meet at nine" not in str(as_user("student-e").get(url).json())
    assert office.post(url + "/cancel", json={"reason": "Hall is flooded"}).json()["told"] == 2   # the volunteer and the forum
    assert any("cancelled. Hall is flooded" in x for x in news(a)) and any("cancelled" in x for x in news(f))
    assert a.put(url + "/signup", json={"kind": "take_part"}).status_code == 409 and f.put(url, json=body).status_code == 409
    assert "Pitch Night" not in str(as_user("student-e").get("/api/events").json()) and "Pitch Night" in str(a.get("/api/events").json())


@pytest.mark.parametrize("change", [
    {"date_to": day(4)}, {"date_from": day(-3), "date_to": day(-2)}, {"time_to": "09:00"}, {"time_from": "25:00"}, {"map_link": "javascript:alert(1)"}, {"kind": "Party"},
    {"seats": 0}, {"register_by": day(9)}, {"jobs": [{"name": "Stage", "need": 1}, {"name": "stage", "need": 1}]}, {"audience": {"semesters": ["9"]}}, {"title": " "}, {"extra": 1},
])
def test_bad_events_rejected(as_user, change):
    assert as_user("forum-a").post("/api/events", json={**EVENT, **change}).status_code == 422


def test_reminder_comes_once(as_user):
    url = post(as_user("forum-b"), date_from=day(4), date_to=day(4))
    a = as_user("student-a")
    a.put(url + "/signup", json={"kind": "take_part"})
    db.events.update_one({"_id": url.rsplit("/", 1)[1]}, {"$set": {"date_from": day(1), "date_to": day(1)}})
    assert [x for x in news(a) if x.startswith("Tomorrow: Pitch Night")] == ["Tomorrow: Pitch Night at 10:00, Hall 1"]
    assert len([x for x in news(a) if x.startswith("Tomorrow: Pitch Night")]) == 1


def test_door_code_certificate_and_passport(as_user, monkeypatch):
    f, a, h = as_user("forum-a"), as_user("student-a"), as_user("student-h")
    url = "/api/events/event-4"   # today
    assert f.get("/api/events/event-0/door").status_code == 409   # not today
    code = f.get(url + "/door").json()["code"]
    before = a.get("/api/passport").json()
    wrong = f"{(int(code) + 1) % 1_000_000:06d}"
    assert "run out" in a.post(url + "/checkin", json={"code": wrong}).json()["detail"]
    assert a.post(url + "/checkin", json={"code": code}).json() == {"kind": "take_part", "job": "", "hours": 0}
    assert a.put(url + "/signup", json={"kind": "no"}).status_code == 409
    after = a.get("/api/passport").json()
    assert len(after["stamps"]) == len(before["stamps"]) + 1 and after["hours"] == before["hours"] == 11
    assert after["stamps"][0]["title"] == "Budget Clinic" and after["forums"][0]["role"] == "Event Head"

    cert = after["stamps"][0]["certificate"]
    public = TestClient(app).get(f"/api/verify/{cert['code'].lower()}").json()
    assert public["name"] == "Student A" and public["label"] == "Certificate of participation" and "student_id" not in public

    real = routes_events.time.time
    monkeypatch.setattr(routes_events.time, "time", lambda: real() + 90)
    assert h.post(url + "/checkin", json={"code": code}).status_code == 409   # an old code, sent on by a friend
    monkeypatch.undo()
    assert f.post(url + "/came", json={"student_id": "student-h", "came": True}).status_code == 200   # walks in without a phone
    assert h.get(url).json()["mine"]["attended"]
    assert f.post(url + "/came", json={"student_id": "student-h", "came": False}).status_code == 200 and h.get(url).json()["mine"] is None
    f.post(url + "/came", json={"student_id": "student-a", "came": False})
    assert TestClient(app).get(f"/api/verify/{cert['code']}").status_code == 404
    assert not a.get(url).json()["mine"]["attended"]


def test_guessing_door_codes_is_stopped(as_user):
    b = as_user("student-b")
    good = as_user("forum-a").get("/api/events/event-4/door").json()["code"]
    for n in range(8):
        assert b.post("/api/events/event-4/checkin", json={"code": f"{(int(good) + 7 + n) % 1_000_000:06d}"}).status_code == 409
    assert b.post("/api/events/event-4/checkin", json={"code": good}).status_code == 429


def test_posters_and_forum_profile(as_user):
    f = as_user("forum-a")
    picture = {"image": b64(b"\xff\xd8\xff" + b"0" * 50)}
    assert f.put("/api/events/event-0/poster", json=picture).status_code == 200
    assert as_user("student-a").get("/api/events/event-0/poster").headers["content-type"] == "image/jpeg"
    assert as_user("forum-b").put("/api/events/event-0/poster", json=picture).status_code == 404
    assert f.put("/api/events/event-0/poster", json={"image": b64(b"<svg onload=alert(1)>")}).status_code == 422
    assert f.put("/api/profile/forum", json={"about": "New words", "color": "sun", "link": "https://example.com"}).json()["about"] == "New words"
    assert f.put("/api/profile/forum", json={"about": "x", "color": "sun", "link": "javascript:alert(1)"}).status_code == 422
    assert f.put("/api/profile/photo", json=picture).status_code == 200 and as_user("student-a").get("/api/people/forum-a/photo").status_code == 200
    assert as_user("student-a").put("/api/profile/forum", json={"about": "x", "color": "sun"}).status_code == 403


# ---- a forum sends an event to its teacher first ----


def plan(**change) -> dict:
    return {"title": "Pitch Night", "about": "Five minutes each", "kind": "Workshop", "date_from": day(5), "date_to": day(5), "venue": "Hall 1", **change}


def test_an_event_waits_for_the_forums_teacher(as_user):
    forum = as_user("forum-a")
    lead = db.users.find_one({"_id": "forum-a"})["coordinator_id"]
    other = next(u["_id"] for u in db.users.find({"role": "faculty"}) if u["_id"] != lead)
    db.users.update_one({"_id": "forum-a"}, {"$set": {"coordinator_id": lead}})
    r = forum.post("/api/events?approval=true", json=plan()).json()
    url = f"/api/events/{r['id']}"
    assert r["told"] == 0 and forum.get(url).json()["review"]["state"] == "waiting"
    assert any("asks you to approve: Pitch Night" in t for t in news(as_user(lead)))
    # Nobody else can see it, sign up for it or approve it.
    for who in ("student-a", other, "forum-b"):
        c = as_user(who)
        assert c.get(url).status_code == 404 and r["id"] not in [e["id"] for e in c.get("/api/events").json()]
        assert c.put(url, json=plan()).status_code in (403, 404) and c.post(url + "/review", json={"approve": True}).status_code in (403, 404)
    assert as_user("student-a").put(url + "/signup", json={"kind": "take_part"}).status_code == 404
    assert TestClient(app).get(f"/api/public/events/{r['id']}").status_code == 404
    assert forum.post(url + "/review", json={"approve": True}).status_code == 403
    # Its form can be shared meanwhile.
    form = forum.post("/api/forms", json={"title": "Pitch", "status": "open", "event_id": r["id"], "fields": [{"id": "name", "label": "Name"}]}).json()
    assert TestClient(app).get(f"/api/public/forms/{form['code']}").json()["shut"] == ""

    teacher = as_user(lead)
    assert teacher.post(url + "/review", json={"approve": False}).status_code == 422
    assert teacher.post(url + "/review", json={"approve": False, "note": "Take the big hall"}).status_code == 200
    assert forum.get(url).json()["review"]["note"] == "Take the big hall" and forum.post(url + "/ask").status_code == 200 and forum.post(url + "/ask").status_code == 409
    assert teacher.post(f"/api/event-reach?event_id={r['id']}", json={}).status_code == 200
    assert teacher.put(url, json=plan(venue="Auditorium")).status_code == 200
    assert any("corrected your event" in t for t in news(forum)) and not any("Pitch Night" in t for t in news(as_user("student-a")))
    assert teacher.post(url + "/review", json={"approve": True}).json()["told"] > 0
    assert teacher.post(url + "/review", json={"approve": True}).status_code == 409 == forum.delete(url).status_code
    seen = as_user("student-a").get(url).json()
    assert (seen["venue"], seen["status"], seen["review"], seen["fix"]) == ("Auditorium", "open", None, False)
    assert any("approved Pitch Night" in t for t in news(forum))


def test_a_forum_can_go_ahead_without_the_approval(as_user):
    forum = as_user("forum-a")
    first, second = (forum.post("/api/events?approval=true", json=plan()).json()["id"] for _ in range(2))
    assert forum.post(f"/api/events/{first}/post").json()["told"] > 0 and forum.get(f"/api/events/{first}").json()["status"] == "open"
    assert forum.post(f"/api/events/{first}/post").status_code == 409
    assert as_user("forum-b").delete(f"/api/events/{second}").status_code == 404
    assert forum.delete(f"/api/events/{second}").status_code == 204 and forum.get(f"/api/events/{second}").status_code == 404
    # One whose day has passed needs a new date before it can be posted.
    late = forum.post("/api/events?approval=true", json=plan()).json()["id"]
    db.events.update_one({"_id": late}, {"$set": {"date_from": day(-2), "date_to": day(-2)}})
    assert forum.post(f"/api/events/{late}/post").status_code == 409 and forum.put(f"/api/events/{late}", json=plan()).status_code == 200
    assert forum.post(f"/api/events/{late}/post").status_code == 200
