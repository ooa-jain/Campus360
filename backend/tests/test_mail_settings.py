"""The academic office sets the email in the portal."""
import smtplib

import pytest

from app import mail_settings, mailer
from app.config import settings
from app.db import db

from .test_mail_script import KEY, google  # noqa: F401
from .test_teams import letters, post  # noqa: F401

URL = "https://script.google.com/macros/s/AKfy-made_up/exec"
ACCOUNT = {"way": "smtp", "host": "smtp.example.com", "port": 465, "user": "office@example.com", "sender": "office@example.com", "secret": "pass-word-1"}


@pytest.fixture
def office(as_user, monkeypatch):
    a = as_user("admin-a")
    monkeypatch.setattr(settings, "demo_mode", False)
    yield a
    mail_settings.forget()


@pytest.fixture
def script(google, monkeypatch):  # noqa: F811
    """The made-up Google answers for the real-looking address."""
    from app import mail_script
    here, ask = settings.mail_script_url, mail_script.ask
    monkeypatch.setattr(mail_script, "ask", lambda url, key, **what: ask(here if url == URL else url, key, **what))
    monkeypatch.setattr(settings, "mail_script_url", "")   # nothing on the server
    google.say = {"ok": True, "left": 1499}
    return google


def put(c, **body):
    return c.put("/api/admin/mail", json=body)


def test_a_script_is_set_in_the_portal(office, script):
    assert office.get("/api/admin/mail").json()["on"] is False
    r = put(office, way="script", url=URL, secret=KEY)
    assert r.status_code == 200 and r.json()["left"] == 1499 and r.json()["way"] == "script" and r.json()["has_secret"]
    for text in (r.text, office.get("/api/admin/mail").text, str(db.settings.find_one({"_id": "mail"}))):
        assert KEY not in text
    assert mail_settings.current().secret == KEY and KEY not in repr(mail_settings.current())
    assert office.post("/api/admin/mail/test", json={"to": "a@example.com"}).status_code == 200 and script.got[-1]["to"] == "a@example.com"
    assert put(office, way="script", url=URL).status_code == 200   # the present key stays
    assert put(office, way="script", url=URL.replace("made", "other")).status_code == 422   # but goes nowhere else


def test_settings_that_do_not_work_are_not_saved(office, script):
    assert put(office, way="script", url=URL, secret=KEY).status_code == 200
    r = put(office, way="script", url=URL, secret="wrong-key")
    assert r.status_code == 409 and "key" in r.json()["detail"] and mail_settings.current().secret == KEY
    for url in ("https://script.google.com/d/1made_up/edit?usp=sharing", "https://example.com/exec", "http://script.google.com/macros/s/x/exec", "https://script.google.com@example.com/exec", ""):
        assert put(office, way="script", url=url, secret=KEY).status_code == 422
    assert "editor" in put(office, way="script", url="https://script.google.com/d/1made_up/edit", secret=KEY).text


def test_a_mail_account_is_set_in_the_portal(office, post, monkeypatch):  # noqa: F811
    monkeypatch.setattr(smtplib, "SMTP_SSL", smtplib.SMTP)
    monkeypatch.setattr(settings, "smtp_host", "")
    assert put(office, **ACCOUNT).status_code == 200
    assert office.post("/api/admin/mail/test", json={"to": "a@example.com"}).status_code == 200
    assert "office@example.com" in letters(post)[-1]["From"]
    assert put(office, **{**ACCOUNT, "secret": ""}).status_code == 200
    assert put(office, **{**ACCOUNT, "host": "mail.stranger.com", "secret": ""}).status_code == 422   # the password is not sent to another server
    for bad in ({"host": "localhost"}, {"host": "10.0.0.1"}, {"port": 22}, {"sender": "nobody"}, {"user": ""}):
        assert put(office, **{**ACCOUNT, **bad}).status_code == 422


def test_off_and_back_to_the_server(office, post, monkeypatch):  # noqa: F811
    assert office.get("/api/admin/mail").json()["where"] == "server" and mailer.is_on()
    assert put(office, way="off").json()["on"] is False and not mailer.is_on()
    assert put(office, way="server").json()["on"] is True
    db.settings.insert_one({"_id": "mail", "way": "script", "url": URL, "host": "", "port": 587, "user": "", "sender": "", "secret": "made with another SECRET_KEY"})
    assert not mailer.is_on()   # rather off than broken


def test_only_the_real_academic_office(as_user, monkeypatch):
    for who in ("faculty-a", "student-a"):
        assert put(as_user(who), way="off").status_code == 403
    assert put(as_user("admin-a"), way="off").status_code == 409 and not db.settings.find_one({"_id": "mail"})   # sample data
