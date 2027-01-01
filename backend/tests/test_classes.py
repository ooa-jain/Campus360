"""A teacher's classes, the forums a class works in, and plans by teacher, student and forum."""
import base64

import pytest

from app.config import settings
from app.db import db
from app.directory import all_forums

from .tools import LIST, MINE, b64, day, excel, first_time, news, sign_in, table


def read(teacher, rows=LIST, **query) -> dict:
    r = teacher.post("/api/class-list/read", json={"data": b64(excel(rows))}, params=query)
    assert r.status_code == 200, r.text
    return r.json()


def plain(found: dict) -> list[dict]:
    return [{k: v for k, v in r.items() if k not in ("state", "why")} for r in found["rows"]]


def add(teacher, rows=LIST, **more) -> dict:
    """Uploads a list the way the page does: read it first, then save what came back."""
    r = teacher.post("/api/classes", json={"rows": plain(read(teacher, rows)), **more})
    assert r.status_code == 201, r.text
    return r.json()


def names(c, class_id: str) -> str:
    """Sample students are called Student A to Student H, so their last letters say who is there."""
    return "".join(s["name"][-1] for s in c.get(f"/api/classes/{class_id}").json()["students"])


# ---- a new class ----


def test_a_teacher_adds_a_class_and_hands_out_the_logins(as_user):
    t = as_user("faculty-a")
    seen = read(t)
    assert [r["state"] for r in seen["rows"]] == ["new", "new", "new", "new", "no"] and "register number" in seen["rows"][4]["why"]
    assert seen["missing"] == ["class_name"] and seen["twin"] is None
    assert db.users.count_documents({"email": "zoe@example.com"}) == 0   # reading alone saves nothing

    done = add(t)
    assert [c["username"] for c in done["created"]] == ["ananya.rao", "ananya.rao2", "zoe.d.souza", "no.address"]
    assert [e["row"] for e in done["errors"]] == [5] and done["class"]["name"] == "BBA · Sem III · Section A"
    saved = db.users.find_one({"username": "ananya.rao"})
    assert (saved["class_id"], saved["class_teacher_id"], saved["year"], saved["specialization"]) == (done["class"]["id"], "faculty-a", "2nd year", "Finance")
    assert "usn" not in db.users.find_one({"username": "zoe.d.souza"})
    assert done["created"][0]["temporary_password"] not in str(saved)

    listed = next(c for c in t.get("/api/classes").json()["classes"] if c["id"] == done["class"]["id"])
    assert listed["mine"] and listed["change"] and (listed["students"], listed["signed_in"]) == (4, 0)

    sheet = table(base64.b64decode(done["file"]))
    first, last = (dict(zip(sheet[0], sheet[i])) for i in (1, 4))
    assert sheet[0][:4] == ["Name", "Username", "Password", "Email ID"] and f"Open {settings.site_url} and sign in" in first["Message to send"]
    me = first_time(first["Username"], first["Password"])
    assert me.get("/api/auth/me").json()["class_teacher_name"] == "Course in-charge A"
    # A student without an email address signs in with the register number, with or without JUUG in front.
    assert last["Email ID"] == "" and sign_in("juug24bbar0104", last["Password"], "student")[1]["status"] == 200
    assert sign_in(last["Username"], last["Password"])[1]["email"] == ""


def test_the_same_list_again_changes_nothing_twice(as_user):
    t = as_user("faculty-a")
    made = add(t)["class"]["id"]
    seen = read(t, class_id=made)
    assert [r["state"] for r in seen["rows"]] == ["same"] * 4 + ["no"]
    again = t.post(f"/api/classes/{made}/students", json={"rows": plain(seen)}).json()
    assert (again["created"], again["updated"], again["joined"], again["file"]) == ([], 4, [], "")
    # One more student, and an address for the one who had none.
    more = t.post(f"/api/classes/{made}/students", json={"rows": [{"name": "Late Comer", "usn": "24BBAR0105"}, {"name": "No Address", "usn": "24BBAR0104", "email": "found@example.com"}]}).json()
    assert [c["name"] for c in more["created"]] == ["Late Comer"] and more["updated"] == 1
    assert db.users.find_one({"usn": "24BBAR0104"})["email"] == "found@example.com"


def test_two_teachers_with_the_same_list_share_one_class(as_user):
    a, b = as_user("faculty-a"), as_user("faculty-b")
    made = add(a)["class"]["id"]
    seen = read(b)
    assert {r["state"] for r in seen["rows"]} == {"no"} and "the class of Course in-charge A" in seen["rows"][0]["why"]
    assert seen["twin"] == {"id": made, "name": "BBA · Sem III · Section A", "teacher_name": "Course in-charge A", "students": 4}
    refused = b.post("/api/classes", json={"rows": plain(seen)})
    assert refused.status_code == 422 and "Already in BBA" in refused.json()["detail"]
    assert db.classes.count_documents({}) == 3   # no empty class is left behind

    assert b.get(f"/api/classes/{made}").status_code == 404
    assert b.post(f"/api/classes/{made}/handle").status_code == 200 and b.post(f"/api/classes/{made}/handle").status_code == 200
    page = b.get(f"/api/classes/{made}").json()
    assert page["mine"] and not page["change"] and len(page["students"]) == 4
    assert [x for x in news(a) if "also handles" in x] == ["Course in-charge B also handles BBA · Sem III · Section A and can see its students"]
    # Looking is allowed, changing is not.
    student = page["students"][0]["id"]
    assert b.put(f"/api/classes/{made}", json={"name": "Mine now"}).status_code == 403
    assert b.post(f"/api/classes/{made}/students", json={"rows": [{"name": "X Y", "usn": "24BBAR0199"}]}).status_code == 403
    assert b.post(f"/api/classes/{made}/logins", json={}).status_code == b.delete(f"/api/classes/{made}").status_code == 403
    assert b.put(f"/api/students/{student}", json={"name": "X", "email": "x@example.com"}).status_code == b.delete(f"/api/students/{student}").status_code == 404
    assert b.delete(f"/api/classes/{made}/handle").status_code == 204 and b.get(f"/api/classes/{made}").status_code == 404


def test_students_join_or_move_but_are_never_taken(as_user):
    db.users.update_one({"_id": "student-g"}, {"$unset": {"class_id": "", "class_teacher_id": "", "class_teacher_name": ""}})
    a, b = as_user("faculty-a"), as_user("faculty-b")
    rows = [["Name", "Email", "USN"], ["Student G", "student.g@example.com"], ["Student B", "", "sample 002"], ["Student A", "student.a@example.com"], ["Boss", "admin@example.com"],
            ["Student G", "student.g@example.com"], ["Someone Else", "else@example.com", "SAMPLE-004"]]
    seen = read(b, rows)["rows"]
    assert [r["state"] for r in seen] == ["join", "move", "no", "no", "no", "no"]
    assert "Moves here from BBA · Sem IV · Section B" in seen[1]["why"] and "class of Course in-charge A" in seen[2]["why"] and "office account" in seen[3]["why"]
    assert "twice" in seen[4]["why"] and "already belongs to Student D" in seen[5]["why"]
    done = add(b, rows, name="Honours batch")
    assert done["joined"] == ["Student G", "Student B"] and done["created"] == [] and names(b, done["class"]["id"]) == "BG"
    assert names(b, "class-b") == "DFH" and names(a, "class-a") == "ACE"
    assert any("your class teacher" in x for x in news(as_user("student-g")))


def test_teachers_only_reach_their_own_classes(as_user):
    a, b, office = as_user("faculty-a"), as_user("faculty-b"), as_user("admin-a")
    assert (names(a, "class-a"), names(a, "class-b"), names(b, "class-b")) == ("ACEG", "BDFH", "BDFH")   # A teaches in both
    assert b.get("/api/classes/class-a").status_code == 404
    mine = lambda c: [x["id"] for x in c.get("/api/classes").json()["classes"] if x["mine"]]
    assert (mine(a), mine(b), mine(office)) == (["class-a", "class-b"], ["class-b"], ["class-a", "class-b"])
    change = {"name": "Student B", "email": "student.b@example.com", "usn": "SAMPLE-002", "semester": "5"}
    assert a.put("/api/students/student-b", json=change).status_code == a.delete("/api/students/student-b").status_code == 404
    assert a.post("/api/classes/class-a/logins", json={"student_ids": ["student-b"]}).status_code == 404
    assert a.get("/api/passport/student-b").status_code == 200 and b.get("/api/passport/student-a").status_code == 404

    assert b.put("/api/students/student-b", json={**change, "class_id": "class-a"}).status_code == 404   # another teacher's class
    assert b.put("/api/students/student-b", json=change).status_code == 200
    saved = db.users.find_one({"_id": "student-b"})
    assert (saved["semester"], saved["year"], saved["class_id"], saved["section"]) == ("V", "3rd year", "class-b", "B")
    assert office.put("/api/students/student-b", json={**change, "class_id": "class-a"}).status_code == 200
    assert db.users.find_one({"_id": "student-b"})["class_teacher_name"] == "Course in-charge A" and "B" in names(a, "class-a")
    assert any("moved to your class" in x for x in news(a))
    assert b.put("/api/students/student-d", json={**change, "email": "student.d@example.com", "usn": "SAMPLE-001"}).status_code == 409


def test_a_class_moves_up_a_semester_in_one_step(as_user):
    b, office = as_user("faculty-b"), as_user("admin-a")
    assert b.put("/api/classes/class-b", json={"name": "BBA V B", "semester": "5", "teacher_id": "faculty-c"}).status_code == 200
    saved = db.users.find_one({"_id": "student-f"})
    assert (saved["semester"], saved["year"], saved["section"], saved["class_teacher_id"]) == ("V", "3rd year", "B", "faculty-b")   # only the office gives a class to someone else
    assert db.users.find_one({"_id": "student-a"})["semester"] == "IV"
    assert office.put("/api/classes/class-b", json={"name": "BBA V B", "semester": "V", "teacher_id": "faculty-c"}).status_code == 200
    assert db.users.find_one({"_id": "student-f"})["class_teacher_name"] == "Course in-charge C" and b.get("/api/classes/class-b").status_code == 404
    assert any("class teacher of BBA V B" in x for x in news(as_user("faculty-c")))


def test_new_logins_and_taking_back_a_mistake(as_user):
    t = as_user("faculty-a")
    done = add(t)
    url, made = f"/api/classes/{done['class']['id']}", done["created"]
    first_time(made[0]["username"], made[0]["temporary_password"])
    fresh = t.post(url + "/logins", json={}).json()["created"]
    assert {f["username"] for f in fresh} == {"ananya.rao2", "zoe.d.souza", "no.address"}   # the first one has signed in already
    assert sign_in("ananya.rao2", made[1]["temporary_password"])[1]["status"] == 401
    assert t.delete(f"/api/students/{made[0]['id']}").status_code == 409 and t.delete(url).status_code == 409
    assert t.delete(f"/api/students/{made[2]['id']}").status_code == 204
    assert t.post(url + "/logins", json={"student_ids": [made[0]["id"]]}).status_code == 200
    assert sign_in("ananya.rao", MINE)[1]["status"] == 401

    wrong = add(t, [["Name", "USN"], ["Wrong Line", "24BBAR0777"]], name="By mistake")["class"]["id"]
    assert t.delete(f"/api/classes/{wrong}").status_code == 204
    assert not db.users.find_one({"usn": "24BBAR0777"}) and not db.classes.find_one({"_id": wrong})


def test_a_list_from_before_classes_had_logins(as_user):
    t = as_user("faculty-a")
    assert t.get("/api/classes").json()["earlier"] == 0   # everyone on the sample list has an account
    t.post("/api/class-list/import", content=excel([["Name", "USN", "Section"], ["Early Bird", "24BBAR0301", "C"], ["Second Bird", "24BBAR0302", "C"]]))
    assert t.get("/api/classes").json()["earlier"] == 2
    seen = t.post("/api/class-list/read", json={"earlier": True}).json()
    assert [(r["name"], r["section"], r["state"]) for r in seen["rows"]] == [("Early Bird", "C", "new"), ("Second Bird", "C", "new")]
    assert len(t.post("/api/classes", json={"rows": plain(seen)}).json()["created"]) == 2
    assert t.get("/api/classes").json()["earlier"] == 0


def test_the_office_adds_a_class_for_a_teacher(as_user):
    office = as_user("admin-a")
    made = add(office, teacher_id="faculty-c")["class"]["id"]
    assert db.users.find_one({"username": "ananya.rao"})["class_teacher_id"] == "faculty-c"
    assert as_user("faculty-c").get(f"/api/classes/{made}").json()["change"]
    assert any("You are the class teacher" in x for x in news(as_user("faculty-c")))
    assert office.post("/api/classes", json={"rows": [{"name": "X Y", "usn": "24BBAR0999"}], "teacher_id": "student-a"}).status_code == 422
    db.users.update_one({"_id": "student-h"}, {"$unset": {"class_id": ""}})
    loose = next(c for c in office.get("/api/classes").json()["classes"] if c["id"] == "none")
    assert loose["students"] == 1 and names(office, "none") == "H"
    assert as_user("faculty-a").get("/api/classes/none").status_code == 404


@pytest.mark.parametrize("body", [{}, {"rows": []}, {"rows": [{"name": "X"}]}, {"rows": [{"name": "X Y", "usn": "24BBAR0999"}] * 201}, {"rows": [{"name": "", "email": "a@b.co"}]}, {"rows": ["x"]}])
def test_bad_lists_are_refused(as_user, body):
    before = db.classes.count_documents({}), db.users.count_documents({})
    assert as_user("faculty-a").post("/api/classes", json=body).status_code == 422
    assert before == (db.classes.count_documents({}), db.users.count_documents({}))


# ---- the forums beside a class ----


def test_every_forum_is_listed_beside_the_class(as_user):
    a = as_user("faculty-a")
    page = a.get("/api/classes/class-a").json()
    here = {f["name"]: (f["here"], f["login"]) for f in page["forums"]}
    # Forums with their own login and committees from the office's lists stand in one list, also those without anyone from this class.
    assert here == {"Cultural Forum": (1, True), "Entrepreneurship Cell": (1, True), "Finance Forum": (2, True),
                    "Sample Cultural Team": (1, False), "Sample Debate Forum": (0, False), "Sample Green Forum": (1, False), "Sample Student Council": (1, False)}
    first = page["students"][0]
    assert [(f["name"], f["role"]) for f in first["forums"]] == [("Finance Forum", "Event Head"), ("Sample Cultural Team", "Dance, Coordinator"), ("Sample Student Council", "Treasurer")]
    assert first["events"] == 2


def test_a_forum_seen_from_a_class(as_user):
    a = as_user("faculty-a")
    seen = a.get("/api/classes/class-a/forums/forum-a").json()
    assert [(m["name"], m["role"]) for m in seen["members"]] == [("Student A", "Event Head"), ("Student C", "President")]
    assert [e["title"] for e in seen["coming"]] == ["Budget Clinic", "Core team meeting", "Mock Stock Exchange"]
    clinic = {p["name"]: (p["as"], p["came"]) for p in seen["coming"][0]["people"]}
    assert clinic == {"Student C": ("Volunteer: Help desk", True), "Student A": ("Takes part", False)}
    assert [p["name"] for p in seen["past"][0]["people"]] == ["Student A", "Student C", "Student G"]   # those who came stand first
    # The same forum from the other class shows other students.
    assert [m["name"][-1] for m in a.get("/api/classes/class-b/forums/forum-a").json()["members"]] == ["D", "F", "H"]
    assert as_user("faculty-b").get("/api/classes/class-a/forums/forum-a").status_code == 404
    assert a.get("/api/classes/class-a/forums/nothing").status_code == 404


def test_a_forum_that_is_only_on_a_list_has_events_too(as_user):
    a = as_user("faculty-a")
    team = next(f["id"] for f in a.get("/api/classes/class-a").json()["forums"] if f["name"] == "Sample Cultural Team")
    seen = a.get(f"/api/classes/class-a/forums/{team}").json()
    assert [(m["name"], m["role"]) for m in seen["members"]] == [("Student A", "Dance, Coordinator")]
    assert [(e["title"], [p["as"] for p in e["people"]]) for e in seen["coming"]] == [("Cultural fest prelims", ["Has a plan for missed classes"] * 2)]


def test_a_forum_with_a_login_and_a_list_is_one_forum(as_user):
    before = len(all_forums())
    db.memberships.insert_many([
        {"_id": "x1", "group": "FINANCE-FORUM", "team": "Media", "role": "Photographer", "name": "Student E", "usn": "SAMPLE-005", "section": "A", "keys": ["SAMPLE005"], "updated_at": day()},
        {"_id": "x2", "group": "FINANCE-FORUM", "team": "", "role": "Member", "name": "Student A", "usn": "SAMPLE-001", "section": "A", "keys": ["SAMPLE001"], "updated_at": day()},
    ])
    assert len(all_forums()) == before
    mine = {f["name"]: f["mine"] for f in as_user("student-e").get("/api/forums").json()}
    assert mine["Finance Forum"] == {"status": "active", "role": "Media, Photographer", "reason": "", "listed": True}
    assert {f["name"]: f["mine"] for f in as_user("student-a").get("/api/forums").json()}["Finance Forum"]["role"] == "Event Head"
    team = as_user("forum-a").get("/api/forums/forum-a").json()["team"]
    assert [m["listed"] for m in team if m["name"] in ("Student A", "Student E")] == [False, True]
    # Members-only events reach everyone in the forum, however they were listed.
    assert as_user("student-e").get("/api/events/event-5").status_code == 200 and as_user("student-b").get("/api/events/event-5").status_code == 404


# ---- plans by teacher, by student and by forum ----


def test_plans_show_each_person_what_is_theirs(as_user):
    plans = lambda who: as_user(who).get("/api/plans").json()["plans"]
    office = plans("admin-a")
    assert len(office) == 17 and {t["name"][-1] for p in office for t in p["teachers"]} == set("ABC")
    assert {p["student_id"] for p in plans("student-a")} == {"student-a"} and len(plans("student-a")) == 5
    b = plans("faculty-b")
    # Their own subject in any class, and every subject of the class they are class teacher of.
    assert all(p["teachers"][0]["id"] == "faculty-b" or p["section"] == "B" for p in b)
    assert any(p["teachers"][0]["id"] != "faculty-b" for p in b) and any(p["section"] == "A" for p in b)
    assert all(p["open"] == (p["teachers"][0]["id"] == "faculty-b") for p in b)
    # Teaching in a class is not enough to see its plans for other subjects.
    assert not [p for p in plans("faculty-c") if p["teachers"][0]["id"] != "faculty-c"]


def test_plans_by_forum(as_user):
    s = as_user("student-g")
    mine = {"event_id": "event-0", "track": "College fests", "date_from": day(6), "date_to": day(6), "courses": [{"code": "BBA401"}, {"code": "BBA402"}]}
    made = s.post("/api/requests", json=mine)
    assert made.status_code == 201 and made.json()[0]["event"] == "Mock Stock Exchange" and made.json()[0]["host"] == "Finance Forum"
    assert s.post("/api/requests", json={**mine, "event_id": "event-5", "date_from": day(2), "date_to": day(2)}).status_code == 409   # for members only

    seen = as_user("admin-a").get("/api/plans").json()
    forum = {f["id"]: f["name"] for f in seen["forums"]}
    by = {(p["student_name"][-1], p["event"]): [forum[i] for i in p["forum_ids"]] for p in seen["plans"]}
    assert by["G", "Mock Stock Exchange"] == ["Finance Forum"] and by["D", "Cultural fest prelims"] == ["Sample Cultural Team"] and by["F", "Community audit drive"] == []
    assert "Mock Stock Exchange" in [e["title"] for f in seen["forums"] if f["id"] == "forum-a" for e in f["events"]]

    # The forum learns who is free, and nothing about subjects, teachers or register numbers.
    f = as_user("forum-a")
    first = f.get("/api/plans").json()
    assert [(p["student_name"], p["status_label"]) for p in first["plans"]] == [("Student G", "Waiting for a teacher")] and [x["id"] for x in first["forums"]] == ["forum-a"]
    assert not {"teachers", "subjects", "usn", "hours_logged"} & set(first["plans"][0])
    for r, teacher in zip(made.json(), ("faculty-a", "faculty-b")):
        as_user(teacher).post(f"/api/requests/{r['id']}/plan", json={"plan": "Read"})
    assert f.get("/api/plans").json()["plans"][0]["status_label"] == "Classes are settled"
    assert as_user("forum-b").get("/api/plans").json()["plans"] == []
    # A withdrawn plan is gone everywhere, and private events of a forum stay private.
    s.post(f"/api/requests/{made.json()[0]['id']}/withdraw")
    assert f.get("/api/plans").json()["plans"] == [] and s.get("/api/plans").json()["plans"] == []
    assert "Core team meeting" not in s.get("/api/plans").text and "Core team meeting" in f.get("/api/plans").text


# ---- one class on its own ----


def test_everything_can_be_read_class_by_class(as_user):
    t, stranger = as_user("faculty-a"), as_user("faculty-b")
    mine = [c["id"] for c in t.get("/api/classes").json()["classes"] if c["mine"]]
    assert len(mine) == 2
    where = {s["_id"]: s["class_id"] for s in db.users.find({"role": "student", "class_id": {"$ne": None}})}
    for rows in (t.get("/api/requests").json(), t.get("/api/plans").json()["plans"], t.get("/api/register").json()["rows"], t.get("/api/plans/going").json()):
        assert rows and all(r["class_id"] == where.get(r["student_id"], "none") for r in rows)
    total = lambda d: sum(p["value"] for p in d["status"])
    each = [t.get("/api/analytics", params={"class_id": c}).json() for c in mine]
    for c, d in zip(mine, each):
        ids = [s for s, g in where.items() if g == c]
        assert d["students"] == len(ids) and total(d) == db.requests.count_documents({"student_id": {"$in": ids}})
    theirs = next(c["id"] for c in stranger.get("/api/classes").json()["classes"] if not c["mine"])
    assert stranger.get("/api/analytics", params={"class_id": theirs}).status_code == 404
    csv = t.get("/api/register/export.csv", params={"class_id": mine[0]}).text
    assert all((s["usn"] in csv) == (s.get("class_id") == mine[0]) for s in db.users.find({"role": "student"}))


def test_who_takes_part_is_only_told_to_staff_and_about_their_classes(as_user):
    assert as_user("student-a").get("/api/plans/going").status_code == 403 and as_user("forum-a").get("/api/plans/going").status_code == 403
    b = as_user("faculty-b")
    own = {s["_id"] for s in db.users.find({"class_teacher_id": "faculty-b"})} | {r["student_id"] for r in db.requests.find({"faculty_ids": "faculty-b"})}
    assert {r["student_id"] for r in b.get("/api/plans/going").json()} <= own
