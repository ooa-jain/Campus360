import io
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook

from app.config import today
from app.db import db
from app.main import app
from app.routes_calendar import usn_key


@pytest.fixture(autouse=True)
def empty(fresh):
    """These tests bring their own events and lists, so the sample ones go first."""
    for name in ("calendar", "memberships", "class_list"):
        db[name].delete_many({})


EVENT = {"title": "Youth Day", "start": "2027-01-12"}


def book(*sheets) -> bytes:
    wb = Workbook()
    wb.remove(wb.active)
    for rows in sheets:
        ws = wb.create_sheet()
        for r in rows:
            ws.append(r)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


CALENDAR = book(
    [["Dashboard"], ["#", "Start", "End", "Event / Activity", "Category", "Led by", "Status"], [1, datetime(2027, 1, 4), None, "Not from here", "x", "y", "Planned"]],
    [["Title line"], ["ID", "Category", "Event / Activity", "Start Date", "End Date", "Semester", "Led by (Committee / Cell)", "Coordinator / In charge", "Status", "Remarks"],
     ["E1", "Exam", "Classes begin", datetime(2027, 1, 4), datetime(2027, 1, 4), 2.0, "Office", "Dean", "Planned", "private note"],
     ["E2", "Fest", "Farewell", None, None, "6", "", "", "Planned", ""],
     ["E3", "Fest", "Bad date", "soon", None, "6", "", "", "Planned", ""]],
)


def test_usn_forms_are_the_same_number():
    assert usn_key("JUUG26BBA12345") == usn_key(" 26bba-12345 ") == "26BBA12345"
    assert usn_key("No Number") == usn_key("") == usn_key(None) == ""


def test_calendar_import_edit_and_view(as_user):
    admin, student = as_user("admin-a"), as_user("student-a")
    r = admin.post("/api/admin/calendar/import", content=CALENDAR).json()
    assert (r["added"], r["undated"], len(r["errors"])) == (2, 1, 1)
    seen = student.get("/api/calendar").json()
    assert [e["title"] for e in seen] == ["Classes begin", "Farewell"]
    assert seen[0]["semester"] == "2" and "remarks" not in seen[0]
    assert admin.get("/api/calendar").json()[0]["remarks"] == "private note"

    # An event edited in the portal is not overwritten by the next upload.
    assert admin.put("/api/calendar/E1", json={**EVENT, "title": "Moved"}).json()["end"] == "2027-01-12"
    again = admin.post("/api/admin/calendar/import", content=CALENDAR).json()
    assert (again["added"], again["updated"], again["kept"]) == (0, 1, 1)
    assert db.calendar.find_one({"_id": "E1"})["title"] == "Moved"

    new = admin.post("/api/calendar", json=EVENT).json()["id"]
    assert admin.post("/api/calendar", json={**EVENT, "end": "2027-01-01"}).status_code == 422
    assert admin.delete(f"/api/calendar/{new}").status_code == 204
    assert len(student.get("/api/calendar").json()) == 2


def test_teachers_add_to_the_calendar_and_change_only_their_own(as_user):
    a, b, s = as_user("faculty-a"), as_user("faculty-b"), as_user("student-a")
    as_user("admin-a").post("/api/admin/calendar/import", content=CALENDAR)
    new = a.post("/api/calendar", json={**EVENT, "title": "Guest lecture", "semester": "All"}).json()["id"]
    line = lambda c: next(e for e in c.get("/api/calendar").json() if e["id"] == new)
    assert (line(a)["change"], line(b)["change"], line(s)["change"]) == (True, False, False)
    assert line(b)["added_by"] and "added_by" not in line(s)
    assert b.put(f"/api/calendar/{new}", json=EVENT).status_code == b.delete(f"/api/calendar/{new}").status_code == 403
    assert a.put("/api/calendar/E1", json=EVENT).status_code == a.delete("/api/calendar/E1").status_code == 403   # from the office's workbook
    assert a.put(f"/api/calendar/{new}", json={**EVENT, "title": "Moved"}).json()["title"] == "Moved"
    assert a.delete(f"/api/calendar/{new}").status_code == 204 and a.delete(f"/api/calendar/{new}").status_code == 404


def test_only_admin_uploads_and_students_never_change_the_calendar(as_user):
    for who in ("student-a", "forum-a"):   # a forum posts its events under /events
        c = as_user(who)
        assert c.post("/api/calendar", json=EVENT).status_code == 403
        assert c.put("/api/calendar/E1", json=EVENT).status_code == c.delete("/api/calendar/E1").status_code == 403
    for who in ("student-a", "faculty-a"):
        c = as_user(who)
        assert c.post("/api/admin/calendar/import", content=CALENDAR).status_code == 403
        assert c.post("/api/admin/memberships/import", content=b"x").status_code == 403
        assert c.post("/api/admin/memberships/x/match", json={"usn": "SAMPLE-001"}).status_code == 403
    s = as_user("student-a")
    assert s.get("/api/memberships").status_code == s.get("/api/class-list").status_code == 403
    assert s.post("/api/class-list/import", content=b"USN,Name\n1A2,B").status_code == 403


MEMBERS = book([
    ["Committee", "Team", "Role", "Name", "USN", "Section"],
    ["Cultural", "Nartak", "Member", "Student A", "sample001", "1 A"],
    ["Cultural", "Mirage", "", "Student B", "JUUG99BBA1", "1 A"],
    ["Council", "", "Treasurer", "Student B", "", ""],
])


def test_members_match_by_number_and_names_wait_for_a_person(as_user):
    admin, a, b = as_user("admin-a"), as_user("student-a"), as_user("student-b")
    assert admin.post("/api/admin/memberships/import", content=MEMBERS).json()["groups"] == ["Council", "Cultural"]
    mine = a.get("/api/memberships/mine").json()
    assert [(m["group"], m["team"], m["role"]) for m in mine] == [("Cultural", "Nartak", "Member")]
    assert b.get("/api/memberships/mine").json() == []   # the same name is never enough

    treasurer = next(m for m in admin.get("/api/memberships").json() if m["role"] == "Treasurer")
    assert treasurer["match"] is None and treasurer["maybe"][0]["usn"] == "SAMPLE-002"
    url = f"/api/admin/memberships/{treasurer['id']}/match"
    assert admin.post(url, json={"usn": "NOBODY-9"}).status_code == 404
    assert admin.post(url, json={"usn": "SAMPLE-002"}).status_code == 200
    assert [m["role"] for m in b.get("/api/memberships/mine").json()] == ["Treasurer"]

    # Uploading again replaces the list, without doubling it or losing the confirmed match.
    admin.post("/api/admin/memberships/import", content=MEMBERS)
    assert db.memberships.count_documents({}) == 3
    assert [m["role"] for m in b.get("/api/memberships/mine").json()] == ["Treasurer"]

    # A number that belongs to somebody with a different name is pointed out.
    admin.post("/api/admin/memberships", json={"group": "Club", "name": "Zed Other", "usn": "SAMPLE-004"})
    assert [m["name"] for m in admin.get("/api/memberships").json() if m["check_name"]] == ["Zed Other"]

    # A corrected number drops the old match.
    row = next(m for m in admin.get("/api/memberships").json() if m["role"] == "Treasurer")
    body = {k: row[k] for k in ("group", "team", "role", "name", "section")}
    admin.put(f"/api/admin/memberships/{row['id']}", json={**body, "usn": "SAMPLE-003"})
    assert b.get("/api/memberships/mine").json() == []


def test_teacher_uploads_a_class_list(as_user):
    admin, teacher = as_user("admin-a"), as_user("faculty-a")
    admin.post("/api/admin/memberships/import", content=MEMBERS)
    csv = b"Sl No,USN,Student Name,Section\n1,99BBA1,Student B,A\n2,99BBA2,Someone Else,A\n3,,No Number,A\n4,99BBA2,Twice,A\n"
    r = teacher.post("/api/class-list/import", content=csv).json()
    assert (r["added"], r["in_committees"], len(r["errors"])) == (2, 1, 2)
    rows = {s["usn"]: s for s in teacher.get("/api/class-list").json()}
    assert rows["99BBA1"]["roles"] == [{"group": "Cultural", "team": "Mirage", "role": "Member"}]
    assert rows["99BBA2"]["roles"] == []
    # Without a section column, the saved section stays.
    assert teacher.post("/api/class-list/import", content=b"USN,Name\n99BBA1,Student B").json()["updated"] == 1
    assert db.class_list.find_one({"_id": "99BBA1"})["section"] == "A"
    assert teacher.delete("/api/class-list/99BBA1").status_code == 403


def test_bad_files_are_refused(as_user):
    admin = as_user("admin-a")
    for bad in (b"", b"%PDF-1.7 x", b"PKnot a workbook", b"a,b\n1,2"):
        assert admin.post("/api/admin/memberships/import", content=bad).status_code == 422
    assert admin.post("/api/class-list/import", content=b"x" * 4_000_001).status_code == 413


def test_daily_reminder_and_calendar_feed(as_user):
    admin, s, f = as_user("admin-a"), as_user("student-a"), as_user("faculty-a")   # student A is in semester IV
    now, tomorrow = today().isoformat(), (today() + timedelta(days=1)).isoformat()
    before = len(s.get("/api/notifications").json())
    for title, start, extra in (
        ("Quiz, final; round", now, {"semester": "2, 4", "remarks": "secret note"}), ("Sixth only", now, {"semester": "6"}),
        ("Staff meeting", now, {"semester": "Faculty"}), ("Called off", now, {"status": "Cancelled"}), ("Trek " + "é" * 60, tomorrow, {}), ("No date", None, {}),
    ):
        assert admin.post("/api/calendar", json={"title": title, "start": start, **extra}).status_code == 201
    for _ in range(2):   # asked again and again, told once
        notes = s.get("/api/notifications").json()
    assert len(notes) == before + 1
    note = next(n for n in notes if n["link"] == "/calendar")
    assert note["text"].startswith("Today: Quiz, final; round. Tomorrow: Trek")
    assert "Staff meeting" in next(n for n in f.get("/api/notifications").json() if n["link"] == "/calendar")["text"]

    path = s.get("/api/calendar/feed-link").json()["path"]
    r = TestClient(app).get(path)   # no sign-in, as Google reads it
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/calendar")
    assert r.text.count("BEGIN:VEVENT") == 2 and "SUMMARY:Quiz\\, final\\; round\r\n" in r.text
    assert f"DTEND;VALUE=DATE:{tomorrow.replace('-', '')}" in r.text and "secret note" not in r.text
    assert all(len(line.encode()) <= 75 for line in r.text.split("\r\n"))
    assert TestClient(app).get(path.replace("student-a", "faculty-a")).status_code == 404
    admin.patch("/api/admin/users/student-a", json={"active": False})
    assert TestClient(app).get(path).status_code == 404
