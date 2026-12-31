"""Event notices by email: off until they are switched on, one per student, never lost and easy to stop."""
import json
import smtplib
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app import notices, routes_notices
from app.config import settings, today
from app.db import db
from app.main import app
from app.security import mail_of


def soon(n: int) -> str:
    return (today() + timedelta(days=n)).isoformat()


@pytest.fixture
def box(monkeypatch):
    """The real site with notices on. `box.say` makes the mail server refuse."""
    class Box(list):
        say = None

    box = Box()

    class Server:
        def __init__(self, *_, **__): pass
        def __enter__(self): return self
        def __exit__(self, *_): pass
        def starttls(self): pass
        def login(self, *_): pass
        def send_message(self, m):
            if box.say and (e := box.say(m)):
                raise e
            box.append(m)

    monkeypatch.setattr(smtplib, "SMTP", Server)
    for k, v in {"smtp_host": "mail.example.com", "mail_from": "events@example.com", "notices_per_day": 1000, "demo_mode": False}.items():
        monkeypatch.setattr(settings, k, v)
    monkeypatch.setattr(notices, "PACE", 0)
    for name in ("mails", "notices"):
        db[name].delete_many({})
    return box


@pytest.fixture
def admin(as_user, monkeypatch):
    monkeypatch.setattr(settings, "demo_mode", True)
    return as_user("admin-a")


def post(admin, title="Open day", **more) -> str:
    r = admin.post("/api/events", json={
        "title": title, "about": "Come and see.", "kind": "Workshop", "date_from": soon(8), "date_to": soon(8), "venue": "Hall",
        "audience": {"semesters": [], "specializations": [], "members_only": False}, "seats": None, "jobs": [], "questions": [], **more,
    })
    assert r.status_code == 201, r.text
    return r.json()["id"]


def states(event_id: str) -> dict:
    out: dict = {}
    for m in db.mails.find({"event_id": event_id}):
        out[m["state"]] = out.get(m["state"], 0) + 1
    return out


def test_nothing_goes_out_until_it_is_switched_on(admin, box, monkeypatch):
    event = post(admin)
    for off in ({"notices_per_day": 0, "demo_mode": False}, {"notices_per_day": 1000, "demo_mode": True}, {"demo_mode": False, "smtp_host": ""}):
        with monkeypatch.context() as m:
            for k, v in off.items():
                m.setattr(settings, k, v)
            assert admin.get(f"/api/events/{event}/notice").json()["on"] is False
            assert admin.post(f"/api/events/{event}/notice").status_code == 409
            assert admin.get("/api/admin/notices").json()["feedback"] == ""
            assert notices.send_some() == (0, "")
    assert db.mails.count_documents({}) == 0 and not box


def test_each_student_gets_one_email_with_a_way_out(admin, box, monkeypatch):
    event = post(admin)
    monkeypatch.setattr(settings, "demo_mode", False)
    plan = admin.get(f"/api/events/{event}/notice").json()["plan"]
    students = db.users.count_documents({"role": "student", "active": True})
    assert plan["to"] + plan["no_address"] == students and plan["to"] > 3
    assert not box
    assert admin.post(f"/api/events/{event}/notice").json() == {"total": plan["to"]}
    assert admin.post(f"/api/events/{event}/notice").status_code == 409   # pressed twice
    assert notices.send_some() == (plan["to"], "") and notices.send_some() == (0, "")
    assert len({m["To"] for m in box}) == len(box) == plan["to"]
    m = box[0]
    assert "@" in m["To"] and "," not in m["To"] and m["Subject"].startswith("Open day, ")
    text = m.get_content()
    assert f"/events/{event}" in text and "/stop/" in text
    assert m["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click" and "/api/stop/" in m["List-Unsubscribe"]
    # Gmail reads the line as it is written, so it must not be cut or encoded.
    m.replace_header("List-Unsubscribe", f"<https://campus360.example.com/api{notices.stop_path('a' * 24)}>")
    assert f"List-Unsubscribe: <https://campus360.example.com/api{notices.stop_path('a' * 24)}>\n" in m.as_bytes().decode()
    r = admin.get("/api/admin/notices").json()
    assert r["notices"][0]["sent"] == plan["to"] and r["days"][0]["sent"] == plan["to"] and r["waiting"] == 0 and r["left"] == 1000 - plan["to"]


def test_only_the_office_can(admin, box, as_user, monkeypatch):
    event = post(admin)
    monkeypatch.setattr(settings, "demo_mode", True)
    others = [as_user(u) for u in ("student-a", "faculty-a", "forum-a")]
    monkeypatch.setattr(settings, "demo_mode", False)
    for c in others:
        assert c.post(f"/api/events/{event}/notice").status_code == 403
        assert c.get(f"/api/events/{event}/notice").status_code == 403
        assert c.post(f"/api/events/{event}/notice/stop").status_code == 403
        assert c.get("/api/admin/notices").status_code == 403


def test_a_student_stops_them_and_still_gets_codes(admin, box, as_user, monkeypatch):
    monkeypatch.setattr(settings, "demo_mode", True)
    s = as_user("student-b")
    monkeypatch.setattr(settings, "demo_mode", False)
    path, anyone = notices.stop_path("student-b"), TestClient(app)
    assert anyone.get("/api" + path, follow_redirects=False).headers["location"] == path
    assert s.get("/api/auth/me").json()["event_emails"] is True   # a scanner that opens the link changes nothing
    assert anyone.post("/api" + path[:-1] + ("0" if path[-1] != "0" else "1")).status_code == 404
    assert anyone.post("/api" + path.replace("student-b", "student-c")).status_code == 404
    assert anyone.post("/api" + path, data={"List-Unsubscribe": "One-Click"}).status_code == 200
    assert s.get("/api/auth/me").json()["event_emails"] is False
    event = post(admin)
    address = mail_of(db.users.find_one({"_id": "student-b"}))
    assert admin.get(f"/api/events/{event}/notice").json()["plan"]["stopped"] == 1
    admin.post(f"/api/events/{event}/notice")
    notices.send_some()
    assert box and address not in {m["To"] for m in box}
    assert s.put("/api/event-emails", json={"on": True}).json()["event_emails"] is True


def test_stopping_counts_for_emails_already_waiting(admin, box):
    event = post(admin)
    admin.post(f"/api/events/{event}/notice")
    notices.stop(db.users.find_one({"_id": "student-b"}), "asked")
    notices.send_some()
    assert db.mails.find_one({"_id": f"{event}:student-b"})["state"] == "stopped"


def test_two_a_week_at_most(admin, box):
    first = [post(admin, f"Event {i}") for i in range(3)]
    for e in first[:2]:
        assert admin.post(f"/api/events/{e}/notice").status_code == 201
    plan = admin.get(f"/api/events/{first[2]}/notice").json()["plan"]
    assert plan["to"] == 0 and plan["enough"] > 3
    assert admin.post(f"/api/events/{first[2]}/notice").status_code == 409
    db.mails.update_many({}, {"$set": {"at": notices.ago(days=8)}})
    assert admin.post(f"/api/events/{first[2]}/notice").status_code == 201


def test_the_daily_number_is_kept_and_the_rest_waits(admin, box, monkeypatch):
    monkeypatch.setattr(settings, "notices_per_day", 3)
    event = post(admin)
    total = admin.post(f"/api/events/{event}/notice").json()["total"]
    assert notices.send_some() == (3, "") and notices.send_some() == (0, "")
    assert states(event) == {"sent": 3, "waiting": total - 3}
    db.mails.update_many({"state": "sent"}, {"$set": {"sent_at": notices.ago(hours=25)}})
    assert notices.send_some()[0] == 3


def test_a_restart_or_a_server_that_is_down_loses_nothing(admin, box, monkeypatch):
    event = post(admin)
    total = admin.post(f"/api/events/{event}/notice").json()["total"]
    box.say = lambda m: smtplib.SMTPServerDisconnected("gone") if len(box) == 2 else None
    sent, why = notices.send_some()
    assert sent == 2 and why and states(event) == {"sent": 2, "waiting": total - 2}
    db.mails.update_one({"state": "waiting"}, {"$set": {"state": "sending"}})   # the site stopped in the middle of one
    monkeypatch.setattr(notices.threading, "Thread", lambda **_: type("T", (), {"start": lambda self: None})())
    notices.start()
    box.say = None
    assert notices.send_some() == (total - 2, "") and len({m["To"] for m in box}) == total


def test_a_wrong_address_fails_alone_and_a_wrong_sender_fails_nobody(admin, box):
    event = post(admin)
    total = admin.post(f"/api/events/{event}/notice").json()["total"]
    box.say = lambda m: smtplib.SMTPDataError(554, b"Email address is not verified")
    for _ in range(3):
        assert notices.send_some()[0] == 0
    assert states(event) == {"waiting": total}
    bad = mail_of(db.users.find_one({"_id": "student-b"}))
    box.say = lambda m: smtplib.SMTPRecipientsRefused({bad: (550, b"no")}) if m["To"] == bad else None
    assert notices.send_some() == (total - 1, "") and states(event) == {"sent": total - 1, "failed": 1}


def test_a_cancelled_event_is_not_sent(admin, box):
    event, other = post(admin), post(admin, "Other")
    for e in (event, other):
        admin.post(f"/api/events/{e}/notice")
    assert admin.post(f"/api/events/{event}/cancel", json={"reason": "Rain"}).status_code == 200
    assert set(states(event)) == {"stopped"}
    assert admin.post(f"/api/events/{other}/notice/stop").json()["stopped"] > 0
    assert notices.send_some() == (0, "") and not box
    assert admin.post(f"/api/events/{event}/notice").status_code == 409


def test_amazon_reports_bad_addresses_and_spam(admin, box, monkeypatch):
    event = post(admin)
    admin.post(f"/api/events/{event}/notice")
    notices.send_some()
    url, c = admin.get("/api/admin/notices").json()["feedback"].split("example.com")[-1], TestClient(app)
    url = "/api/" + url.split("/api/")[1]
    say = lambda **m: json.dumps({"Type": "Notification", "Message": json.dumps(m)})
    address = lambda u: mail_of(db.users.find_one({"_id": u}))
    bounce = lambda kind, u: say(notificationType="Bounce", bounce={"bounceType": kind, "bouncedRecipients": [{"emailAddress": address(u).upper()}]})
    assert c.post(url[:-1] + "x", content=bounce("Permanent", "student-b")).status_code == 404
    for body in (bounce("Permanent", "student-b"), bounce("Transient", "student-c"), say(eventType="Complaint", complaint={"complainedRecipients": [{"emailAddress": address("student-d")}]}), "hello", "[]"):
        assert c.post(url, content=body).status_code == 200
    why = lambda u: (db.users.find_one({"_id": u}).get("mail_stop") or {}).get("why")
    assert [why(u) for u in ("student-b", "student-c", "student-d")] == ["failed", None, "spam"]
    assert states(event)["failed"] == 1 and states(event)["spam"] == 1
    db.users.update_one({"_id": "student-b"}, {"$set": {"email": "new.address@example.com"}})
    assert not notices.has_stopped(db.users.find_one({"_id": "student-b"})) and notices.has_stopped(db.users.find_one({"_id": "student-d"}))

    opened = []
    monkeypatch.setattr(routes_notices.urllib.request, "urlopen", lambda u, timeout: opened.append(u) or type("R", (), {"close": lambda self: None})())
    ask = lambda u: c.post(url, content=json.dumps({"Type": "SubscriptionConfirmation", "SubscribeURL": u})).status_code
    assert ask("https://sns.ap-south-1.amazonaws.com/?Action=ConfirmSubscription") == 200 and len(opened) == 1
    for u in ("http://sns.ap-south-1.amazonaws.com/", "https://evil.example.com/", "https://sns.ap-south-1.amazonaws.com@evil.example.com/", "https://sns.a.amazonaws.com.evil.example.com/"):
        assert ask(u) == 422
    assert len(opened) == 1
