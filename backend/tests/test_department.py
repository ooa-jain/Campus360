"""What the department asked for in the meeting: faculty mapping, timetable, proof check with signature, open elective, lessons covered."""
from datetime import date, timedelta

import pytest

from app.config import today
from app.db import db
from app.department import as_clock, as_day, section_of

from .tools import PROOF, day, excel, news

MAP = ["Faculty name", "Mail ID", "Subject code", "Subject", "Semester", "Section", "Specialization"]
TABLE = ["Semester", "Specialization", "Section", "Day", "Starts at", "Ends at", "Subject", "Faculty name"]
OWN = {"event": "State athletics meet", "track": "University sports", "date_from": day(10), "date_to": day(10), "courses": [{"code": "BBA401"}], "proof": PROOF}


def put(client, path, rows):
    return client.post(path, content=excel(rows))


def test_times_days_and_sections_as_people_write_them():
    assert [as_clock(t) for t in ("09:00", "9.30", "2:30 PM", "1:15", "12 pm", "25:00", "soon")] == ["09:00", "09:30", "14:30", "13:15", "12:00", None, None]
    assert [as_day(d) for d in ("Mon", "TUESDAY", "x", "")] == [0, 1, None, None]
    assert {section_of(s) for s in ("A", "Sec A", "Section - A", "sec. a")} == {"A"}


def test_the_mapping_sends_a_request_to_the_teacher_of_that_section(as_user):
    a = as_user("admin-a")
    rows = [MAP, ["Course in-charge C", "faculty.c@example.com", "", "Financial Management", 4, "Section A", ""],
            ["Course in-charge B", "faculty.b@example.com", "BBA401", "Financial Management", "IV", "A", ""],
            ["Asha Test", "asha.new@example.com", "BBA450", "Business Law", 4, "B", "Marketing"], ["No Mail", "", "BBA402", "Marketing Strategy", 4, "A", ""]]
    look = put(a, "/api/admin/teaching/import", rows).json()
    assert (look["saved"], look["added"], look["people"], look["subjects"]) == (False, 3, [{"name": "Asha Test", "email": "asha.new@example.com"}], ["BBA450 Business Law"])
    assert len(look["errors"]) == 1 and not db.teaching.count_documents({}) and not db.users.find_one({"email": "asha.new@example.com"})
    done = put(a, "/api/admin/teaching/import?save=true", rows).json()
    assert done["created"][0]["temporary_password"] and done["file"] and len(a.get("/api/admin/teaching").json()) == 3
    put(a, "/api/admin/teaching/import?save=true", rows[:3])   # again: replaced, not doubled, and section B stays
    assert len(a.get("/api/admin/teaching").json()) == 3
    assert put(as_user("faculty-a"), "/api/admin/teaching/import", rows).status_code == 403

    s = as_user("student-a")   # section A
    course = next(c for c in s.get("/api/courses").json() if c["code"] == "BBA401")
    assert course["mine"] and "Course in-charge C" in course["faculty_name"] and "Course in-charge B" in course["faculty_name"]
    made = s.post("/api/requests", json={**OWN, "event": "Chess open"}).json()[0]
    assert sorted(made["faculty_ids"]) == ["faculty-b", "faculty-c"]   # two teachers, either one can plan
    assert as_user("faculty-c").post(f"/api/requests/{made['id']}/plan", json={"plan": "Read unit 2"}).json()["plan_by"] == "Course in-charge C"
    other = as_user("student-b").post("/api/requests", json={**OWN, "event": "Chess open"}).json()[0]
    assert other["faculty_ids"] == ["faculty-a"]   # section B has no line for this subject, so the teacher in charge of it


def test_the_timetable_fills_in_the_times(as_user):
    monday = next(today() + timedelta(days=n) for n in range(10, 20) if (today() + timedelta(days=n)).weekday() == 0)
    rows = [TABLE, [4, "", "A", "Monday", "09:00", "10:00", "Financial Management", "Course in-charge A"], [4, "", "A", "Tue", "2:00", "3:00", "Marketing Strategy", ""],
            [4, "", "B", "Monday", "11:00", "12:00", "Financial Management", ""], [4, "", "A", "Monday", "late", "", "Financial Management", ""]]
    done = put(as_user("admin-a"), "/api/timetable/import", rows).json()
    assert (done["added"], done["sections"], len(done["errors"])) == (3, 2, 1)
    s = as_user("student-a")
    assert [(x["day"], x["time_from"], x["subject"]) for x in s.get("/api/timetable").json()] == [(0, "09:00", "Financial Management"), (1, "14:00", "Marketing Strategy")]
    made = s.post("/api/requests", json={**OWN, "event": "Chess open", "date_from": monday.isoformat(), "date_to": monday.isoformat()}).json()[0]
    assert made["class_times"] == [{"day": monday.isoformat(), "time_from": "09:00", "time_to": "10:00"}]
    # A teacher uploads only for the classes they handle.
    assert put(as_user("faculty-c"), "/api/timetable/import", [TABLE, [6, "", "Z", "Monday", "9:00", "10:00", "Financial Management", ""]]).status_code == 422
    assert as_user("faculty-a").get("/api/department/timetable.xlsx").status_code == 200


def duties(admin, **who):
    return admin.put("/api/admin/department", json={"specializations": ["Finance", "finance", "Marketing"], **who})


def test_an_outside_event_is_verified_and_signed_by_both(as_user):
    a = as_user("admin-a")
    assert duties(a, area_chair=["student-a"]).status_code == 422
    assert duties(a, area_chair=["faculty-b"], program_coordinator=["faculty-c"]).json()["specializations"] == ["finance", "Marketing"]
    s, chair, pc, teacher = as_user("student-a"), as_user("faculty-b"), as_user("faculty-c"), as_user("faculty-a")
    made = s.post("/api/requests", json=OWN).json()[0]
    assert made["waiting_for"] == ["Area chair", "Program coordinator"] and "Proof with" in made["status_label"]
    assert not any("athletics" in n for n in news(teacher))
    assert teacher.post(f"/api/requests/{made['id']}/plan", json={"plan": "Read"}).status_code == 409
    assert teacher.get("/api/proofs").json() == [] and teacher.post(f"/api/proofs/{made['trip']}", json={"approve": True}).status_code == 409
    assert teacher.get(f"/api/proofs/{made['trip']}/picture").status_code == 404
    assert [p["trip"] for p in chair.get("/api/proofs").json()] == [made["trip"]] and chair.get(f"/api/proofs/{made['trip']}/picture").status_code == 200

    assert chair.post(f"/api/proofs/{made['trip']}", json={"approve": True}).json()["detail"] == "Upload your signature first."
    for c in (chair, pc):
        assert c.put("/api/profile/signature", json=PROOF).status_code == 200
    assert s.put("/api/profile/signature", json=PROOF).status_code == 403
    assert chair.get("/api/people/faculty-b/signature").status_code == 200 and a.get("/api/people/faculty-b/signature").status_code in (403, 404)   # nobody can copy a signature
    assert chair.post(f"/api/proofs/{made['trip']}", json={"approve": True}).json() == {"state": "waiting", "for": ["Program coordinator"]}
    assert chair.post(f"/api/proofs/{made['trip']}", json={"approve": True}).status_code == 409
    assert pc.post(f"/api/proofs/{made['trip']}", json={"approve": True}).json()["state"] == "verified"
    assert any("athletics" in n for n in news(teacher))
    seen = teacher.get(f"/api/requests/{made['id']}").json()
    assert [c["by"] for c in seen["checks"]] == ["Course in-charge B", "Course in-charge C"] and seen["waiting_for"] == []
    assert teacher.get(f"/api/requests/{made['id']}/signature/area_chair").status_code == 200
    assert s.get(f"/api/requests/{made['id']}/signature/area_chair").status_code == 403
    assert teacher.post(f"/api/requests/{made['id']}/plan", json={"plan": "Read"}).status_code == 200


def test_proof_can_be_refused_and_calendar_events_skip_the_check(as_user):
    a, s = as_user("admin-a"), as_user("student-a")
    duties(a, area_chair=["faculty-b"])
    made = s.post("/api/requests", json=OWN).json()[0]
    assert a.post(f"/api/proofs/{made['trip']}", json={"approve": False}).status_code == 422
    assert as_user("faculty-b").post(f"/api/proofs/{made['trip']}", json={"approve": False, "reason": "Your name is not on it"}).json()["state"] == "declined"
    assert s.get(f"/api/requests/{made['id']}").json()["returned"] == "Your name is not on it"
    college = s.post("/api/requests", json={"event_id": "S9", "track": "University sports", "date_from": day(16), "date_to": day(16), "courses": [{"code": "BBA403"}]}).json()[0]
    assert college["waiting_for"] == []


@pytest.fixture
def electives(as_user):
    a = as_user("admin-a")
    for code, name, teacher in (("OE101", "Film studies", "faculty-b"), ("OE102", "Public speaking", "faculty-c")):
        assert a.put("/api/admin/courses", json={"code": code, "name": name, "concept": "Unit 1", "assessment": "Quiz", "hours": 2, "faculty_id": teacher, "semester": "", "elective": True}).status_code == 200


def test_a_changed_open_elective_is_told_to_the_teachers(as_user, electives):
    s = as_user("student-a")
    both = {**OWN, "courses": [{"code": "OE101"}, {"code": "OE102"}]}
    assert s.post("/api/requests", json=both).status_code == 422
    made = s.post("/api/requests", json={**OWN, "courses": [{"code": "OE102"}], "oe_from": "OE101"}).json()[0]
    assert (made["oe_change"]["from_name"], made["oe_change"]["to_name"]) == ("Film studies", "Public speaking")
    new = as_user("faculty-c")
    assert any("from Film studies to Public speaking" in n for n in news(new))
    new.post(f"/api/requests/{made['id']}/plan", json={"plan": "Prepare a speech"})
    assert s.get("/api/auth/me").json()["oe"] == "OE102" and any("changed the open elective" in n for n in news(as_user("faculty-b")))
    # Next time the portal knows it, even if the student says nothing.
    again = s.post("/api/requests", json={**OWN, "event": "Zonal meet", "courses": [{"code": "OE101"}]}).json()[0]
    assert again["oe_change"]["from_name"] == "Public speaking"


def test_the_teacher_writes_the_lessons_covered(as_user):
    s, f = as_user("student-a"), as_user("faculty-a")
    made = s.post("/api/requests", json=OWN).json()[0]
    url = f"/api/requests/{made['id']}"
    assert f.put(url + "/lessons", json={"lessons": "Unit 3"}).status_code == 409
    assert f.post(url + "/plan", json={"plan": "Read", "lessons": "Unit 3, cost of capital"}).json()["lessons"] == "Unit 3, cost of capital"
    assert f.put(url + "/lessons", json={"lessons": "Unit 3 and 4"}).status_code == 200
    assert s.get(url).json()["lessons"] == "Unit 3 and 4" and any("what was taught" in n for n in news(s))
    assert s.put(url + "/lessons", json={"lessons": "x"}).status_code == 403 and date.fromisoformat(OWN["date_from"])
