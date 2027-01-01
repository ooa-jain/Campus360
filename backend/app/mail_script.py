"""Sends email through a Google Apps Script web app instead of a mail server. The script itself is deploy/mail.gs.

Problems are raised as the errors of smtplib, so the rest of the portal does not have to know which way is used.
"""
import http.client
import json
import smtplib
import urllib.error
import urllib.request
from email.message import EmailMessage
from urllib.parse import urlsplit


def google(url: str) -> bool:
    """Google answers from a second address. Anywhere else, above all its sign-in page, is not an answer."""
    at = urlsplit(url)
    host = at.hostname or ""
    return at.scheme == "https" and (host == "script.google.com" or host.endswith(".googleusercontent.com"))


class LimitReached(smtplib.SMTPServerDisconnected):
    """No more today, for anybody."""


class _Follow(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not google(newurl):
            raise smtplib.SMTPException("Google asks for a sign-in")
        return super().redirect_request(req, fp, code, msg, headers, newurl)   # a GET, without the key


def ask(url: str, key: str, **what) -> dict:
    """One call to the script. The key goes in the body, because addresses end up in logs."""
    body = json.dumps({**what, "key": key}).encode()
    request = urllib.request.Request(url, body, {"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.build_opener(_Follow).open(request, timeout=30) as r:
            answer = json.loads(r.read(100_000))
        why = "" if answer["ok"] is True else str(answer["error"])
    except (ValueError, KeyError, TypeError, http.client.HTTPException):   # a page instead of an answer
        raise smtplib.SMTPException("The script gave no proper answer") from None
    if why == "key":
        raise smtplib.SMTPAuthenticationError(535, b"The key is wrong")
    if why == "limit":
        raise LimitReached("The daily limit of the Google account is reached")   # no use in trying the next person
    if why == "address":
        raise smtplib.SMTPRecipientsRefused({str(what.get("to")): (550, b"Not an address")})
    if why:
        raise smtplib.SMTPDataError(451, b"Google did not send it")
    return answer


class ScriptServer:
    """Stands in for a mail server."""

    def __init__(self, url: str, key: str):
        self.url, self.key = url, key

    def send_message(self, message: EmailMessage) -> None:
        ask(self.url, self.key, to=str(message["To"]), subject=str(message["Subject"]), text=message.get_content())
