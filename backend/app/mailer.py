"""Email to teachers when a student asks for something. Students are never emailed: their news is in the bell.

It is off until SMTP_HOST and MAIL_FROM are in backend/.env. An email that cannot be sent never stops the request itself.
"""
import logging
import smtplib
from concurrent.futures import ThreadPoolExecutor
from email.message import EmailMessage

from .config import settings
from .db import is_sample
from .security import mail_of

log = logging.getLogger("uvicorn.error")
_queue = ThreadPoolExecutor(max_workers=1, thread_name_prefix="mail")   # one after the other, behind the page


def is_on() -> bool:
    return bool(settings.smtp_host and settings.mail_from)


def deliver(to: str, subject: str, text: str) -> None:
    message = EmailMessage()
    message["From"], message["To"] = f"Campus360 <{settings.mail_from}>", to
    message["Subject"] = " ".join(subject.split())[:180]   # a line break in an event's name must not become a new heading
    message.set_content(text)
    if settings.smtp_port == 465:
        server = smtplib.SMTP_SSL(settings.smtp_host, 465, timeout=20)
    else:
        server = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20)
    with server:
        if settings.smtp_port != 465:
            server.starttls()
        if settings.smtp_user:
            server.login(settings.smtp_user, settings.smtp_password)
        server.send_message(message)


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
            text = "\n".join([f"Dear {person['name']},", "", *(" ".join(line.split()) for line in lines), "", f"Open it here: {settings.site_url.rstrip('/')}{link}", "", "Campus360, Center for Management Studies"])
            _queue.submit(_try, address, subject, text)
