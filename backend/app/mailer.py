"""Email: teachers hear when a student asks for something, and students get their login and their sign-in codes.

All other news for students stays in the bell. Event notices, when they are switched on, are in notices.py.

It is off until the academic office sets it under Admin, Email, or it is in backend/.env (see mail_settings.py). An email that cannot be sent never stops the request itself.
"""
import logging
import smtplib
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from email import policy
from email.message import EmailMessage
from threading import Event

from . import mail_script
from .config import settings
from .db import db, is_sample
from .mail_settings import Way, current
from .security import mail_of

log = logging.getLogger("uvicorn.error")
_queue = ThreadPoolExecutor(max_workers=1, thread_name_prefix="mail")   # one after the other, behind the page
# A student waiting for a code must not wait behind a whole class. Google takes about 2 seconds for each, and a code lives for 10 minutes.
_codes = ThreadPoolExecutor(max_workers=10, thread_name_prefix="codes")
_stopping = Event()
PAUSES = (5, 30)   # seconds before the next tries, when the mail server does not answer
LINES = policy.default.clone(max_line_length=400)   # shorter lines would break the unsubscribe address, and Gmail could not read it
END = ["", "Campus360, Center for Management Studies"]


def start() -> None:
    """Logins that were still in line when the site stopped are lost, because their passwords are kept nowhere. The teacher sees it and sends new ones."""
    _stopping.clear()
    db.users.update_many({"login_mail": "waiting"}, {"$set": {"login_mail": "failed"}})


def finish() -> None:
    """An update of the site does not wait for a long line of emails."""
    _stopping.set()


def by_script() -> bool:
    return current().way == "script"


def is_on() -> bool:
    return current().way != "off"


def compose(to: str, subject: str, text: str) -> EmailMessage:
    message = EmailMessage(policy=LINES)
    message["From"], message["To"] = f"Campus360 <{current().sender}>", to
    message["Subject"] = " ".join(subject.split())[:180]   # a line break in an event's name must not become a new heading
    message.set_content(text)
    return message


@contextmanager
def mail_server(way: Way | None = None):
    way = way or current()
    if way.way == "off":
        raise OSError("Email is off")
    if way.way == "script":   # Google writes the sender itself: the account that owns the script
        yield mail_script.ScriptServer(way.url, way.secret)
        return
    if way.port in (465, 2465):
        server = smtplib.SMTP_SSL(way.host, way.port, timeout=20)
    else:
        server = smtplib.SMTP(way.host, way.port, timeout=20)
    with server:
        if way.port not in (465, 2465):
            server.starttls()
        if way.user:
            server.login(way.user, way.secret)
        yield server


def check(way: Way) -> int | None:
    """Signs in without sending anything. A script also says how many people it can still email today."""
    if way.way == "script":
        return int(mail_script.ask(way.url, way.secret, check=True).get("left", 0))
    with mail_server(way):
        return None


def deliver(to: str, subject: str, text: str) -> None:
    with mail_server() as server:
        server.send_message(compose(to, subject, text))


def _try(to: str, subject: str, text: str) -> None:
    try:
        deliver(to, subject, text)
    except Exception as e:
        log.warning("Email could not be sent: %s", type(e).__name__)   # no names or addresses in the log


def write_to(people: list[dict], subject: str, lines: list[str], link: str) -> None:
    """Emails faculty and the academic office. Sample accounts never send anything."""
    if not is_on() or is_sample():
        return
    for person in people:
        address = person.get("official_email") or mail_of(person)
        if person["role"] in ("faculty", "admin") and "@" in address:
            text = "\n".join([f"Dear {person['name']},", "", *(" ".join(line.split()) for line in lines), "", f"Open it here: {settings.site_url.rstrip('/')}{link}", *END])
            _queue.submit(_try, address, subject, text)


def behind_the_page(job: Callable, *args) -> None:
    """For sign-in codes. The page answers at once, so how long it takes says nothing about who has an account."""
    _codes.submit(job, *args)


def send_code(student: dict, code: str, minutes: int) -> None:
    text = "\n".join([
        f"Hello {' '.join(student['name'].split())},", "", f"Your code to sign in to Campus360 is {code}", "", f"It works once, for {minutes} minutes.",
        "Nobody from the university will ask you for it. If you did not ask for a code, you can ignore this email.", *END,
    ])
    _try(mail_of(student), f"{code} is your Campus360 code", text)


def send_logins(people: list[dict], who: str = "student") -> int:
    """Emails students or faculty their own first login, and nobody else's. Returns how many have an address."""
    if not is_on() or is_sample():
        return 0
    to = [p for p in people if "@" in p["email"]]
    if to:
        db.users.update_many({"_id": {"$in": [p["id"] for p in to]}}, {"$set": {"login_mail": "waiting"}})
        _queue.submit(_logins, to, who)
    return len(to)


def _login_text(p: dict, who: str = "student") -> str:
    page = settings.site_url.rstrip("/") + ("" if who == "student" else f"/login/{who}")
    by_code = [
        "The easy way: type this email address and your register number (USN), and press \"Email me a code\".", f"We send you a 6-digit code to sign in with. Your register number is {p['usn']}.", "", "Or use your password:",
    ] if p["usn"] and who == "student" else []
    return "\n".join([
        f"Hello {' '.join(p['name'].split())},", "", "Your Campus360 account is ready.", "", f"Open {page}", "", *by_code,
        f"Username: {p['username'] or p['email']}", f"First password: {p['temporary_password']}", "",
        "This login is only for you. Please do not forward this email.", *END,
    ])


def _logins(people: list[dict], who: str = "student") -> None:
    """A whole class goes out over one connection. A new one is made when the mail server hangs up."""
    left, tries = list(people), 0
    while left and not _stopping.is_set():
        before = len(left)
        try:
            with mail_server() as server:
                while left and not _stopping.is_set():
                    p = left[0]
                    try:
                        server.send_message(compose(p["email"], "Your Campus360 login", _login_text(p, who)))
                        state = "sent"
                    except (smtplib.SMTPServerDisconnected, smtplib.SMTPAuthenticationError):   # the same for everybody
                        raise
                    except (smtplib.SMTPException, ValueError):   # only this address is the problem
                        state = "failed"
                    left.pop(0)
                    _note(p, state)
        except Exception as e:
            log.warning("Logins could not be sent: %s", type(e).__name__)
            tries = tries + 1 if len(left) == before else 1
            final = isinstance(e, (mail_script.LimitReached, smtplib.SMTPAuthenticationError))   # waiting does not help
            if final or tries > len(PAUSES):
                for p in left:
                    _note(p, "failed")
                return
            _stopping.wait(PAUSES[tries - 1])


def _note(p: dict, state: str) -> None:
    try:
        db.users.update_one({"_id": p["id"]}, {"$set": {"login_mail": state}})
    except Exception as e:
        log.warning("Could not note an email: %s", type(e).__name__)
