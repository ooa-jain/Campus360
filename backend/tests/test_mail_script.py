"""Email through a Google Apps Script. A small server here plays the part of Google, with its second address."""
import json
import smtplib
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from app import mail_script, mailer, notices
from app.config import settings

from .test_codes import ROWS

KEY = "k" * 64


@pytest.fixture
def google(monkeypatch):
    got = []

    class Web(BaseHTTPRequestHandler):
        say = {"ok": True}
        away = ""

        def do_POST(self):
            ask = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            got.append(ask)
            Web.answer = {"ok": False, "error": "key"} if ask["key"] != KEY else Web.say(ask) if callable(Web.say) else Web.say
            self.send_response(302)
            self.send_header("Location", Web.away or "/answer")
            self.end_headers()

        def do_GET(self):
            self.send_response(200)
            self.end_headers()
            self.wfile.write(Web.answer if isinstance(Web.answer, bytes) else json.dumps(Web.answer).encode())

        def log_message(self, *_): pass

    web = HTTPServer(("127.0.0.1", 0), Web)
    threading.Thread(target=web.serve_forever, daemon=True).start()
    at = f"http://127.0.0.1:{web.server_port}/"
    real = mail_script.google
    monkeypatch.setattr(mail_script, "google", lambda url: url.startswith(at) or real(url))
    for line in (mailer._queue, mailer._codes):
        monkeypatch.setattr(line, "submit", lambda f, *a: f(*a))
    monkeypatch.setattr(settings, "mail_script_url", at + "exec")
    monkeypatch.setattr(settings, "mail_script_key", KEY)
    Web.got = got
    yield Web
    web.shutdown()
    web.server_close()


def add_class(as_user, monkeypatch):
    teacher = as_user("faculty-a")
    monkeypatch.setattr(settings, "demo_mode", False)
    made = teacher.post("/api/classes", json={"rows": ROWS, "name": "Test class", "send_mail": True}).json()
    return [s["login_mail"] for s in teacher.get(f"/api/classes/{made['class']['id']}").json()["students"]]


def test_logins_go_through_the_script(as_user, google, monkeypatch):
    assert add_class(as_user, monkeypatch) == ["sent", "sent", None]
    assert [m["to"] for m in google.got] == ["asha@example.com", "bina@example.com"]
    assert google.got[0]["subject"] == "Your Campus360 login" and "Hello Asha Test," in google.got[0]["text"]


def test_a_bad_address_does_not_stop_the_others(as_user, google, monkeypatch):
    google.say = lambda ask: {"ok": False, "error": "address"} if ask["to"].startswith("asha") else {"ok": True}
    assert add_class(as_user, monkeypatch) == ["failed", "sent", None]


@pytest.mark.parametrize("why", ["limit", "key"])
def test_nobody_else_is_tried_when_the_account_is_the_problem(as_user, google, monkeypatch, why):
    google.say = {"ok": False, "error": why}
    assert add_class(as_user, monkeypatch) == ["failed", "failed", None] and len(google.got) == 1


def test_the_admin_hears_what_is_wrong(as_user, google, monkeypatch):
    a = as_user("admin-a")
    monkeypatch.setattr(settings, "demo_mode", False)
    test = lambda: a.post("/api/admin/mail/test", json={"to": "office@example.com"})
    assert a.get("/api/admin/mail").json()["on"] and test().status_code == 200
    google.say = {"ok": False, "error": "limit"}
    assert "daily limit" in test().json()["detail"]
    google.say = b"<html>Something else</html>"
    assert test().status_code == 409
    monkeypatch.setattr(settings, "mail_script_key", "wrong")
    r = test()
    assert r.status_code == 409 and "key" in r.json()["detail"] and "wrong" not in r.text


def test_a_sign_in_page_is_not_followed(google):
    google.away = "https://accounts.google.com/ServiceLogin"
    with pytest.raises(smtplib.SMTPException, match="sign-in"):
        mail_script.ask(settings.mail_script_url, KEY, check=True)
    assert not mail_script.google("https://script.google.com.example.com/") and mail_script.google("https://script.googleusercontent.com/macros/echo?x=1")


def test_event_emails_do_not_go_this_way(google, monkeypatch):
    monkeypatch.setattr(settings, "demo_mode", False)
    monkeypatch.setattr(settings, "notices_per_day", 1000)
    assert mailer.is_on() and not notices.is_on()


def test_a_short_silence_of_google_loses_nobody(as_user, google, monkeypatch):
    monkeypatch.setattr(mailer, "PAUSES", (0, 0))
    real, calls = mail_script.ask, []

    def ask(*a, **what):
        calls.append(1)
        if len(calls) in (2, 3):
            raise TimeoutError
        return real(*a, **what)

    monkeypatch.setattr(mail_script, "ask", ask)
    assert add_class(as_user, monkeypatch) == ["sent", "sent", None]


def test_logins_still_in_line_when_the_site_stops_are_shown_as_failed():
    from app.db import db
    db.users.update_one({"_id": "student-a"}, {"$set": {"login_mail": "waiting"}})
    mailer.start()
    assert db.users.find_one({"_id": "student-a"})["login_mail"] == "failed"
