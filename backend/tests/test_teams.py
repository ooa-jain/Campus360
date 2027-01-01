"""Festing teams, one plan for many students, class times, questions on an event's form, and email to teachers."""
import smtplib
from datetime import date

import pytest

from app import mailer
from app.config import settings
from app.db import db

from .tools import PROOF, day, news, table
from .test_calendar import book

FEST = {"event": "City fest", "host": "City College", "track": "College fests", "date_from": day(10), "date_to": day(11), "courses": [{"code": "BBA401"}], "proof": PROOF}


def test_a_teacher_sees_who_is_on_a_festing_team(as_user):
    admin, f = as_user("admin-a"), as_user("faculty-a")
    db.fest_teams.delete_many({})
    for s in "bdeh":
        assert as_user(f"student-{s}").post("/api/requests", json=FEST).status_code == 201
    state = lambda: {r["student_name"][-1]: r["who"]["team"] for r in f.get("/api/requests").json() if r["event"] == "City fest"}
    assert {t["state"] for t in state().values()} == {"none"}   # no list has been added yet, so nothing is claimed

    lists = book([["Festing teams"], ["Team", "Student Name", "Register No", "Role"], ["Dance", "Student B", "SAMPLE-002", "Captain"], ["Dance", "Student E", "", ""], ["Quiz", "Another Person", "SAMPLE-004", ""]])
    assert f.post("/api/admin/fest-teams/import", content=lists).status_code == 403
    r = admin.post("/api/admin/fest-teams/import", content=lists).json()
    assert (r["added"], r["teams"], r["errors"]) == (3, ["Dance", "Quiz"], [])
    now = state()
    assert now["B"] == {"state": "on", "teams": [{"team": "Dance", "role": "Captain"}], "listed_as": ""}
    # A number that belongs to someone else in the list, a name without a number, and nobody at all are three different things.
    assert (now["D"]["state"], now["D"]["listed_as"], now["E"]["state"], now["H"]["state"]) == ("other", "Another Person", "name", "off")

    # A new list for one team replaces that team only.
    admin.post("/api/admin/fest-teams/import", content=book([["Team", "Name", "USN"], ["Dance", "Student H", "SAMPLE-008"]]))
    assert sorted(m["name"] for m in f.get("/api/fest-teams").json()) == ["Another Person", "Student H"]
    assert as_user("student-a").get("/api/fest-teams").status_code == as_user("forum-a").get("/api/fest-teams").status_code == 403
    assert all("who" not in r or not r["who"] for r in as_user("student-b").get("/api/requests").json())
    one = admin.post("/api/admin/fest-teams", json={"team": "Quiz", "name": "Student D", "usn": "sample-004"}).json()
    assert state()["D"]["state"] == "on"
    assert admin.delete(f"/api/admin/fest-teams/{one['id']}").status_code == 204


def test_forums_and_role_at_the_event_are_shown(as_user):
    s = as_user("student-b")
    s.post("/api/requests", json={"event_id": "event-0", "track": "College fests", "date_from": day(6), "date_to": day(6), "courses": [{"code": "BBA401"}]})
    who = next(r["who"] for r in as_user("faculty-a").get("/api/requests").json() if r["event_id"] == "event-0")
    assert who["part"] == "Volunteer: Photography" and {"name": "Cultural Forum", "role": "Vice President"} in who["forums"]


def test_one_plan_for_everyone_at_the_same_event(as_user):
    f = as_user("faculty-a")
    held = next(d for d in (day(10), day(11)) if date.fromisoformat(d).weekday() < 6)   # a day of the event with classes, never a Sunday
    ids = [as_user(f"student-{s}").post("/api/requests", json=FEST).json()[0]["id"] for s in "bde"]
    other = as_user("student-g").post("/api/requests", json={**FEST, "courses": [{"code": "BBA402"}]}).json()[0]["id"]
    body = {"ids": [*ids, other], "plan": "Read unit 4\nSolve set 2", "due": day(8), "times": [{"day": held, "time_from": "09:00", "time_to": "10:00"}, {"day": day(30), "time_from": "09:00", "time_to": "10:00"}]}
    assert f.post("/api/requests/plan-many", json={**body, "times": [{"day": held, "time_from": "10:00", "time_to": "09:00"}]}).status_code == 422
    r = f.post("/api/requests/plan-many", json=body).json()
    assert r["sent"] == 3 and [x["id"] for x in r["failed"]] == [other]   # another teacher's subject is never touched
    for s, rid in zip("bde", ids):
        c = as_user(f"student-{s}")
        mine = c.get(f"/api/requests/{rid}").json()
        assert (mine["status"], mine["activities"], mine["plan_due"]) == ("planned", ["Read unit 4", "Solve set 2"], day(8))
        assert mine["times"] == ([] if s == "e" else [{"day": held, "time_from": "09:00", "time_to": "10:00"}])   # Student E is in another section, with other times
        assert any("is approved for City fest" in n for n in news(c))
    assert f.post("/api/requests/plan-many", json=body).status_code == 409   # nothing left to answer
    assert as_user("student-b").post("/api/requests/plan-many", json=body).status_code == 403


QUESTIONS = [{"id": "team1", "text": "Team name", "kind": "short"}, {"id": "size", "text": "How many?", "kind": "choice", "options": ["1", "2"]}, {"id": "note", "text": "Anything else?", "kind": "long", "required": False}]
EVENT = {"title": "Pitch Night", "about": "Five ideas", "kind": "Competition", "date_from": day(5), "date_to": day(5), "venue": "Hall 1", "questions": QUESTIONS}


def test_an_event_with_its_own_form(as_user):
    forum, s = as_user("forum-a"), as_user("student-a")
    for bad in ([{**QUESTIONS[1], "options": ["1"]}], [QUESTIONS[0], QUESTIONS[0]], [{**QUESTIONS[0], "id": "$x"}]):
        assert forum.post("/api/events", json={**EVENT, "questions": bad}).status_code == 422
    url = "/api/events/" + forum.post("/api/events", json=EVENT).json()["id"]
    assert [q["text"] for q in s.get(url).json()["questions"]] == ["Team name", "How many?", "Anything else?"]
    send = lambda **a: s.put(url + "/signup", json={"kind": "take_part", "answers": a})
    assert send(team1="Bulls").json()["detail"] == "Please answer: How many?"
    assert send(team1="Bulls", size="9").status_code == 422
    assert send(team1="=Bulls", size="2", extra="x").status_code == 200
    assert s.get(url).json()["mine"]["answers"] == {"team1": "=Bulls", "size": "2"}
    assert forum.get(url).json()["people"][0]["answers"]["size"] == "2"
    rows = table(forum.get(url + "/people.xlsx").content)
    assert rows[0][-3:] == ["Team name", "How many?", "Anything else?"] and rows[1][len(rows[0]) - 3:][:2] == ["=Bulls", "2"]
    assert s.put(url + "/signup", json={"kind": "no"}).status_code == 200


def test_a_forum_changes_its_name_but_never_takes_another(as_user):
    forum, me = as_user("forum-a"), {"about": "We trade", "color": "blue"}
    assert forum.put("/api/profile/forum", json={**me, "name": "cultural-forum"}).status_code == 409
    assert forum.put("/api/profile/forum", json={**me, "name": "Sample Student Council"}).status_code == 409   # a list of the office
    assert forum.put("/api/profile/forum", json={**me, "name": "Money Forum"}).json()["name"] == "Money Forum"
    assert as_user("student-a").get("/api/events/event-0").json()["organiser"] == "Money Forum"
    assert forum.put("/api/profile/forum", json=me).json()["name"] == "Money Forum"


def test_a_forum_login_does_not_see_staff_notes(as_user):
    assert "remarks" not in as_user("forum-a").get("/api/calendar").json()[0] and "remarks" in as_user("faculty-a").get("/api/calendar").json()[0]


@pytest.fixture
def post(monkeypatch):
    """The real site with email set up, and a mail server that keeps what it gets."""
    sent = []

    class Server:
        def __init__(self, host, port, timeout): sent.append((host, port))
        def __enter__(self): return self
        def __exit__(self, *_): pass
        def starttls(self): sent.append("tls")
        def login(self, user, password): sent.append((user, password))
        def send_message(self, m): sent.append(m)

    monkeypatch.setattr(smtplib, "SMTP", Server)
    monkeypatch.setattr(settings, "smtp_host", "mail.example.com")
    monkeypatch.setattr(settings, "smtp_user", "office")
    monkeypatch.setattr(settings, "smtp_password", "secret")
    monkeypatch.setattr(settings, "mail_from", "office@example.com")
    for line in (mailer._queue, mailer._codes):
        monkeypatch.setattr(line, "submit", lambda f, *a: f(*a))
    return sent


def letters(sent):
    return [m for m in sent if hasattr(m, "get_content")]


def test_teachers_get_an_email_and_students_hear_in_the_bell(as_user, post, monkeypatch):
    s, f, forums = as_user("student-g"), as_user("faculty-a"), {"forums": [{"forum_id": "forum-a", "role": "Member"}]}
    body = {**FEST, "event": "City\nfest", "courses": [{"code": "BBA401"}, {"code": "BBA404"}, {"code": "BBA402"}]}
    s.post("/api/requests", json=body)
    assert not post   # sample data never leaves the server

    monkeypatch.setattr(settings, "demo_mode", False)
    made = s.post("/api/requests", json=body).json()
    got = letters(post)
    assert sorted(m["To"] for m in got) == ["faculty.a@example.com", "faculty.b@example.com"]   # two subjects of one teacher make one email
    mine = next(m for m in got if m["To"] == "faculty.a@example.com")
    assert mine["Subject"] == "Student G asks to miss class for City fest" and "Financial Management, Business Analytics" in mine.get_content()
    assert f"/faculty?open={made[0]['id']}" in mine.get_content() and "tls" in post and ("office", "secret") in post
    assert s.post("/api/forums/join", json=forums).status_code == 200
    assert letters(post)[-1]["To"].startswith("faculty.") and "Finance Forum" in letters(post)[-1].get_content()

    before = len(letters(post))
    f.post(f"/api/requests/{made[0]['id']}/plan", json={"plan": "Read"})
    assert len(letters(post)) == before and any("approved" in n for n in news(s))   # the student hears of it in the portal only

    def broken(*_, **__): raise OSError("no route")
    monkeypatch.setattr(smtplib, "SMTP", broken)
    assert s.post("/api/requests", json=body).status_code == 201   # a mail server that is down never stops a request


def test_the_office_tries_the_email(as_user, post, monkeypatch):
    admin, body = as_user("admin-a"), {"to": "office@example.com"}
    assert admin.get("/api/admin/mail").json()["on"] is False and admin.post("/api/admin/mail/test", json=body).status_code == 409
    monkeypatch.setattr(settings, "demo_mode", False)
    assert {"on": True, "sender": "office@example.com", "where": "server"}.items() <= admin.get("/api/admin/mail").json().items()
    assert admin.post("/api/admin/mail/test", json=body).status_code == 200 and len(letters(post)) == 1
    assert as_user_refused(admin)


def as_user_refused(_) -> bool:
    from fastapi.testclient import TestClient

    from app.main import app
    return TestClient(app).get("/api/admin/mail").status_code == 401


def test_a_shared_link_shows_the_poster_and_nobody_who_signed_up(as_user):
    from fastapi.testclient import TestClient

    from app.main import app
    anyone, forum = TestClient(app), as_user("forum-a")
    new = forum.post("/api/events", json=EVENT).json()["id"]
    as_user("student-a").put(f"/api/events/{new}/signup", json={"kind": "take_part", "answers": {"team1": "Bulls", "size": "2"}})
    seen = anyone.get(f"/api/public/events/{new}")
    assert seen.json()["title"] == "Pitch Night" and seen.json()["questions"][0] == "Team name" and seen.json()["open"]
    assert "Bulls" not in seen.text and "Student A" not in seen.text and "take_part" not in seen.text
    assert anyone.get(f"/api/public/events/{new}/poster").status_code == 404   # no picture yet
    assert anyone.get("/api/public/events/event-5").status_code == anyone.get("/api/public/events/event-5/poster").status_code == 404   # members only
    assert anyone.get(f"/api/events/{new}").status_code == 401
    forum.post(f"/api/events/{new}/cancel", json={"reason": "Hall is taken"})
    assert anyone.get(f"/api/public/events/{new}").status_code == 404
