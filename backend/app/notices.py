"""Event notices by email: the academic office sends an event to the students it is for.

Off until NOTICES_PER_DAY is in backend/.env. The emails wait in the database, so a restart loses none, and one thread sends them
one after the other. Logins, sign-in codes and mail to teachers do not wait here (see mailer.py).
"""
import hashlib
import hmac
import logging
import smtplib
import threading
from datetime import datetime, timedelta, timezone

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from . import mailer
from .config import now_iso, settings
from .db import db, is_sample
from .routes_events import invited, signups_open, when
from .security import mail_of

log = logging.getLogger("uvicorn.error")
PER_WEEK = 2        # notices one student gets in seven days, at most
KEEP = 90           # days a sent email stays in the list
AT_ONCE = 200       # emails over one connection
PACE = 0.08         # seconds between two emails. Amazon SES usually starts with 14 a second, and 20,000 take about half an hour
REFUSED = 10        # so many refused addresses in a row mean that something else is wrong
_wake = threading.Event()
_ending = threading.Event()
trouble = {"text": "", "at": ""}   # why nothing goes out just now. The portal runs as one process.


def is_on() -> bool:
    # A Google account is too small for them, and a script cannot add the Unsubscribe button.
    return settings.notices_per_day > 0 and mailer.is_on() and not mailer.by_script() and not is_sample()


def ago(**span) -> str:
    return (datetime.fromisoformat(now_iso()) - timedelta(**span)).isoformat(timespec="seconds")


# ---- who does not want them ----


def secret(what: str) -> str:
    return hmac.new(settings.secret_key.encode(), what.encode(), hashlib.sha256).hexdigest()[:40]


def stop_path(user_id: str) -> str:
    return f"/stop/{user_id}/{secret(f'stop-notices:{user_id}')}"


def has_stopped(student: dict) -> bool:
    """They said so, or their address does not work or reported us as spam. A new address starts afresh."""
    stop = student.get("mail_stop")
    return bool(stop) and (stop["why"] == "asked" or stop["address"] == mail_of(student))


def stop(student: dict, why: str) -> None:
    db.users.update_one({"_id": student["_id"]}, {"$set": {"mail_stop": {"why": why, "address": mail_of(student), "at": now_iso()}}})


def bad_address(address: str, why: str) -> None:
    """Amazon SES tells this later, after the email has left: `failed` for an address that does not exist, `spam` for a complaint."""
    student = db.users.find_one({"email": address.strip().lower(), "role": "student"})
    if not student:
        return
    if not (student.get("mail_stop") or {}).get("why") == "asked":
        stop(student, why)
    db.mails.find_one_and_update({"student_id": student["_id"], "state": "sent"}, {"$set": {"state": why}}, sort=[("sent_at", -1)])


# ---- the waiting list ----


def plan(event: dict) -> dict:
    """The students who would get this notice, and how many are left out, and why."""
    answered = {s["student_id"] for s in db.signups.find({"event_id": event["_id"]}, {"student_id": 1})}
    ids = [i for i in invited(event["audience"], event["forum_id"]) if i not in answered]
    enough = {r["_id"] for r in db.mails.aggregate([
        {"$match": {"at": {"$gte": ago(days=7)}, "state": {"$in": ["waiting", "sending", "sent"]}}},
        {"$group": {"_id": "$student_id", "n": {"$sum": 1}}}, {"$match": {"n": {"$gte": PER_WEEK}}},
    ])}
    out = {"to": [], "answered": len(answered), "no_address": 0, "stopped": 0, "enough": 0}
    for s in db.users.find({"_id": {"$in": ids}}, {"email": 1, "username": 1, "mail_stop": 1}):
        if "@" not in mail_of(s):
            out["no_address"] += 1
        elif has_stopped(s):
            out["stopped"] += 1
        elif s["_id"] in enough:
            out["enough"] += 1
        else:
            out["to"].append(s["_id"])
    return out


def queue(event: dict, by: str) -> int | None:
    """Puts one email for each student on the list. None when this event was already sent."""
    to, at = plan(event)["to"], now_iso()
    if not to:
        return 0
    try:
        db.notices.insert_one({"_id": event["_id"], "title": event["title"], "by": by, "at": at, "total": len(to)})
    except DuplicateKeyError:
        return None
    gone = datetime.now(timezone.utc) + timedelta(days=KEEP)
    db.mails.insert_many([
        {"_id": f"{event['_id']}:{i}", "event_id": event["_id"], "student_id": i, "state": "waiting", "at": at, "tries": 0, "gone": gone} for i in to
    ], ordered=False)
    _wake.set()
    return len(to)


def end(event_id: str) -> int:
    """Whoever did not get it yet, will not."""
    return db.mails.update_many({"event_id": event_id, "state": "waiting"}, {"$set": {"state": "stopped"}}).modified_count


# ---- sending ----


def letter(event: dict, student: dict):
    site = settings.site_url.rstrip("/")
    about = event["about"].strip()
    text = "\n".join([
        f"Hello {' '.join(student['name'].split())},", "", event["title"], f"When: {when(event)}", f"Where: {event['venue']}", f"By: {event['organiser']}", "",
        about if len(about) <= 700 else about[:700].rsplit(" ", 1)[0] + " ...", "", f"See it and sign up: {site}/events/{event['_id']}",
        *(["", f"Sign up by {event['register_by']}."] if event["register_by"] else []), *mailer.END, "",
        f"Do not want emails about events? Stop them here: {site}{stop_path(student['_id'])}",
        "Your login and sign-in codes will still come.",
    ])
    message = mailer.compose(mail_of(student), f"{event['title']}, {when(event)}", text)
    # The Unsubscribe button of Gmail and others.
    message["List-Unsubscribe"] = f"<{site}/api{stop_path(student['_id'])}>"
    message["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
    return message


def left_today() -> int:
    return settings.notices_per_day - db.mails.count_documents({"sent_at": {"$gte": ago(hours=24)}})


def _mark(mail: dict, state: str, **more) -> None:
    db.mails.update_one({"_id": mail["_id"]}, {"$set": {"state": state, **more}})


def _reason(e: Exception) -> str:
    if isinstance(e, smtplib.SMTPAuthenticationError):
        return "The mail server refused the login or the key."
    if isinstance(e, smtplib.SMTPRecipientsRefused):
        return f"The mail server refused {REFUSED} addresses in a row." if e.recipients else "The mail server refuses to send just now."
    if isinstance(e, smtplib.SMTPResponseException):
        return f"The mail server refuses to send (code {e.smtp_code}). The sender may not be approved, or a limit is reached."
    return f"The mail server cannot be reached ({type(e).__name__})."


def send_some() -> tuple[int, str]:
    """Sends the next emails on the list. Returns how many went out, and what stopped it, if something did."""
    if not is_on() or not db.mails.find_one({"state": "waiting"}, {"_id": 1}):
        return 0, ""
    room, sent, refused = min(AT_ONCE, left_today()), 0, 0
    if room <= 0:
        return 0, ""
    events: dict[str, dict | None] = {}
    try:
        with mailer.mail_server() as server:
            while sent < room and not _ending.is_set():
                mail = db.mails.find_one_and_update({"state": "waiting"}, {"$set": {"state": "sending"}}, sort=[("at", 1)], return_document=ReturnDocument.AFTER)
                if not mail:
                    break
                key = mail["event_id"]
                if key not in events:
                    events[key] = db.events.find_one({"_id": key})
                if not events[key] or not signups_open(events[key]):   # cancelled, or too late to sign up
                    _mark(mail, "stopped")
                    end(key)
                    continue
                student = db.users.find_one({"_id": mail["student_id"], "active": True})
                if not student or has_stopped(student) or "@" not in mail_of(student):
                    _mark(mail, "stopped")
                    continue
                try:
                    server.send_message(letter(events[key], student))
                except smtplib.SMTPRecipientsRefused as e:
                    code = next(iter(e.recipients.values()), (0, b""))[0]
                    if code < 500:   # later, perhaps
                        _mark(mail, "waiting")
                        raise smtplib.SMTPRecipientsRefused({}) from None
                    _mark(mail, "failed")
                    refused += 1
                    if refused >= REFUSED:
                        raise
                except ValueError:   # not an address at all
                    _mark(mail, "failed")
                except smtplib.SMTPDataError as e:
                    # Usually the sender or a limit, so everything waits. Only after five tries is it this one email.
                    tries = mail["tries"] + (e.smtp_code >= 500)
                    _mark(mail, "failed" if tries >= 5 else "waiting", tries=tries)
                    raise
                except Exception:
                    _mark(mail, "waiting")
                    raise
                else:
                    at = now_iso()
                    _mark(mail, "sent", sent_at=at, day=at[:10])
                    sent, refused = sent + 1, 0
                    _ending.wait(PACE)
    except Exception as e:
        log.warning("Event notices are waiting: %s", type(e).__name__)   # no names or addresses in the log
        return sent, _reason(e)
    return sent, ""


def _work() -> None:
    while not _ending.is_set():
        _wake.clear()
        try:
            sent, why = send_some()
        except Exception as e:   # the database is away for a moment
            log.warning("Event notices are waiting: %s", type(e).__name__)
            sent, why = 0, "The database did not answer."
        if why and not sent:
            trouble.update(text=why, at=now_iso())
            _ending.wait(300)
        elif sent:
            trouble.update(text="", at="")
            _ending.wait(2 if why else 0)
        else:
            _wake.wait(60)   # nothing to do, or today's number is reached


def start() -> None:
    """When the site starts. An email that was on its way when it stopped is sent again, because it may not have left."""
    _ending.clear()
    if settings.notices_per_day > 0 and not is_sample():   # email itself can be switched on later, in the portal
        db.mails.update_many({"state": "sending"}, {"$set": {"state": "waiting"}})
        threading.Thread(target=_work, name="notices", daemon=True).start()


def finish() -> None:
    _ending.set()
    _wake.set()
