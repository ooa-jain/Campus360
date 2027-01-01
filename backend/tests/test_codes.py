"""Logins by email, and signing in with a 6-digit code."""
import re
import smtplib

import pytest
from fastapi.testclient import TestClient

from app import routes_auth
from app.config import settings
from app.db import db
from app.main import app

from .test_teams import letters, post  # noqa: F401

ROWS = [
    {"name": "Asha\nTest", "email": "asha@example.com", "usn": "24TEST0001"}, {"name": "Bina Test", "email": "bina@example.com"}, {"name": "Chetan Test", "usn": "24TEST0003"},
]
ASHA = {"email": "asha@example.com", "usn": "24test0001"}


@pytest.fixture
def live(as_user, post, monkeypatch):
    """A class that a teacher added on the real site, with email on."""
    teacher = as_user("faculty-a")
    monkeypatch.setattr(settings, "demo_mode", False)
    made = teacher.post("/api/classes", json={"rows": ROWS, "name": "Test class", "send_mail": True}).json()
    return teacher, made, post


def ask(c, **change):
    return c.post("/api/auth/code", json={**ASHA, **change})


def enter(c, code, **change):
    return c.post("/api/auth/code/enter", json={**ASHA, "code": code, **change})


def last_code(post) -> str:
    return re.search(r"is (\d{6})$", letters(post)[-1].get_content(), re.M)[1]


@pytest.fixture
def now(monkeypatch):
    """A clock the test moves by hand."""
    clock = {"at": 1_000_000.0}
    monkeypatch.setattr(routes_auth.time, "time", lambda: clock["at"])
    return clock


def test_each_student_gets_only_their_own_login(live):
    teacher, made, post = live
    got = {m["To"]: m.get_content() for m in letters(post)}
    logins = {p["email"]: p for p in made["created"]}
    assert made["mailed"] == 2 and set(got) == {"asha@example.com", "bina@example.com"}
    for to, text in got.items():
        assert logins[to]["temporary_password"] in text and logins[to]["username"] in text and f"Open {settings.site_url}\n" in text
        assert not any(p["temporary_password"] in text for other, p in logins.items() if other != to)
    assert "24TEST0001" in got["asha@example.com"] and "6-digit" not in got["bina@example.com"]   # without a register number there are no codes
    room = teacher.get(f"/api/classes/{made['class']['id']}").json()["students"]
    assert [s["login_mail"] for s in room] == ["sent", "sent", None]
    again = teacher.post(f"/api/classes/{made['class']['id']}/logins", json={}).json()
    assert again["mailed"] == 0 and len(letters(post)) == 2   # only when the teacher says so


def test_nothing_is_sent_for_sample_people_or_without_a_mail_server(as_user, post):
    r = as_user("faculty-a").post("/api/classes", json={"rows": ROWS, "send_mail": True}).json()
    assert r["mailed"] == 0 and not post
    assert TestClient(app).get("/api/meta").json()["mail"] is False and ask(TestClient(app)).status_code == 409


def test_a_bad_address_does_not_stop_the_others(as_user, post, monkeypatch):
    class Picky(smtplib.SMTP):
        def send_message(self, m):
            if m["To"].startswith("asha"):
                raise smtplib.SMTPRecipientsRefused({})
            super().send_message(m)

    monkeypatch.setattr(smtplib, "SMTP", Picky)
    teacher = as_user("faculty-a")
    monkeypatch.setattr(settings, "demo_mode", False)
    made = teacher.post("/api/classes", json={"rows": ROWS, "name": "Test class", "send_mail": True}).json()
    state = lambda: [s["login_mail"] for s in teacher.get(f"/api/classes/{made['class']['id']}").json()["students"]]
    assert state() == ["failed", "sent", None]

    def down(*_, **__): raise OSError("no route")
    monkeypatch.setattr(smtplib, "SMTP", down)
    assert teacher.post(f"/api/classes/{made['class']['id']}/logins", json={"send_mail": True}).status_code == 200
    assert state() == ["failed", "failed", None]


def test_a_student_signs_in_with_a_code(live, now):
    _, made, post = live
    first = next(p for p in made["created"] if p["usn"])
    c, before = TestClient(app), len(letters(post))
    assert ask(c, usn="JUUG24TEST0001").status_code == 202 and letters(post)[-1]["To"] == "asha@example.com"
    code = last_code(post)
    assert code not in str(db.codes.find_one({}))
    me = enter(c, code).json()
    assert me["name"] and me["role"] == "student" and not me["must_change_password"] and not me["has_password"]
    assert c.get("/api/requests").status_code == 200   # straight in, with no password to change
    assert enter(TestClient(app), code).status_code == 401   # works once
    assert len(letters(post)) == before + 1

    # The first password, which is in an email and an Excel file, has ended. They can choose one of their own.
    old = {"identifier": first["username"], "password": first["temporary_password"]}
    assert TestClient(app).post("/api/auth/login", json=old).status_code == 401
    assert c.post("/api/auth/password", json={"new": "my own words 1"}).json()["has_password"] is True
    assert TestClient(app).post("/api/auth/login", json={**old, "password": "my own words 1"}).status_code == 200
    assert c.post("/api/auth/password", json={"new": "my own words 2"}).status_code == 400   # from now on the present one is needed


def test_codes_run_out_and_cannot_be_guessed(live, now):
    _, _, post = live
    c = TestClient(app)
    ask(c)
    code = last_code(post)
    wrong = "000000" if code != "000000" else "000001"
    now["at"] += 601
    assert enter(c, code).status_code == 401
    ask(c)
    code = last_code(post)
    for i in range(5):
        db_try = enter(TestClient(app, client=(f"10.0.0.{i}", 1)), wrong)   # from different places, and still counted
        assert db_try.status_code == 401
    assert enter(TestClient(app, client=("10.0.1.1", 1)), code).status_code == 401
    assert [enter(c, wrong).status_code for _ in range(9)][-1] == 429


def test_the_page_never_says_who_has_an_account(live, now):
    _, made, post = live
    before = len(letters(post))
    answers = [ask(TestClient(app), **x) for x in ({"usn": "24TEST9999"}, {"email": "nobody@example.com"}, {"usn": "no number"}, {"email": "bina@example.com"}, {"email": "faculty.a@example.com"})]
    assert {a.status_code for a in answers} == {202} and len(letters(post)) == before
    good = ask(TestClient(app))
    assert good.json() == answers[0].json() and len(letters(post)) == before + 1
    assert enter(TestClient(app), last_code(post), email="bina@example.com").json() == enter(TestClient(app), "123456", email="nobody@example.com").json()
    # Asking again and again does not fill the mailbox.
    for _ in range(3):
        ask(TestClient(app))
    assert len(letters(post)) == before + 1
    for i in range(12):
        now["at"] += 50
        ask(TestClient(app, client=(f"10.0.0.{i}", 1)))
    assert len(letters(post)) == before + 6
    db.users.update_one({"email": "asha@example.com"}, {"$set": {"active": False}})
    assert enter(TestClient(app), last_code(post)).status_code == 401


def test_a_teacher_changes_a_username(live):
    teacher, made, _ = live
    a, b, c = sorted(made["created"], key=lambda p: p["name"])
    url, body = f"/api/students/{a['id']}", {"name": "Asha Test", "email": "asha@example.com", "usn": "24TEST0001"}
    assert teacher.put(url, json={**body, "username": b["username"]}).status_code == 409
    assert teacher.put(url, json={**body, "username": "24test0003"}).status_code == 409   # someone's register number
    assert teacher.put(url, json={**body, "username": "Asha.T"}).status_code == 200
    assert TestClient(app).post("/api/auth/login", json={"identifier": "asha.t", "password": a["temporary_password"]}).status_code == 200
    assert teacher.put(f"/api/students/{c['id']}", json={"name": "Chetan Test", "usn": "24TEST0003", "username": "chetan.t"}).status_code == 200
    assert TestClient(app).post("/api/auth/login", json={"identifier": "chetan.t", "password": c["temporary_password"]}).status_code == 200


def test_the_admin_has_a_page_of_their_own():
    from app.set_admin import set_admin
    set_admin("office", "a-long-made-up-one")
    enter = lambda who, login="office", word="a-long-made-up-one": TestClient(app).post("/api/auth/login", json={"identifier": login, "password": word, "who": who})
    assert enter("admin").json()["role"] == "admin"
    for door in ("faculty", "student", "forum"):
        assert enter(door).status_code == 403 and "/login/admin" in enter(door).json()["detail"]
    assert enter("admin", word="not-this-one").status_code == 401
    with pytest.raises(ValueError):
        set_admin("office", "admin123")
