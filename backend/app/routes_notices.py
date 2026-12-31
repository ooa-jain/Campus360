"""Event notices by email: sending one, the report for the academic office, and the way out for students."""
import hmac
import json
import re
import urllib.request
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse

from . import notices
from .config import settings
from .db import db
from .routes_events import find_event, signups_open
from .schemas import EventMailIn
from .security import admin_only, public_user, student_only
from .sheets import upload

router = APIRouter(prefix="/api", tags=["notices"])
AMAZON = re.compile(r"sns\.[a-z0-9-]+\.amazonaws\.com")


def tally(event_ids: list[str]) -> dict[str, dict]:
    out: dict[str, dict] = {i: {} for i in event_ids}
    for r in db.mails.aggregate([{"$match": {"event_id": {"$in": event_ids}}}, {"$group": {"_id": {"event": "$event_id", "state": "$state"}, "n": {"$sum": 1}}}]):
        state = {"sending": "waiting"}.get(r["_id"]["state"], r["_id"]["state"])
        mine = out[r["_id"]["event"]]
        mine[state] = mine.get(state, 0) + r["n"]
    return out


def notice_out(n: dict, counts: dict) -> dict:
    return {"id": n["_id"], **{k: n[k] for k in ("title", "by", "at", "total")}, **{k: counts.get(k, 0) for k in ("sent", "waiting", "failed", "spam", "stopped")}}


@router.get("/events/{event_id}/notice")
def notice(event_id: str, user: dict = Depends(admin_only)):
    """Who would get it, or how far it is."""
    event = find_event(event_id)
    done = db.notices.find_one({"_id": event_id})
    sent = notice_out(done, tally([event_id])[event_id]) if done else None
    who = notices.plan(event) if not done else None
    return {
        "on": notices.is_on(), "open": signups_open(event), "per_week": notices.PER_WEEK, "notice": sent,
        "plan": who and {**who, "to": len(who["to"])},
    }


@router.post("/events/{event_id}/notice", status_code=201)
def send_notice(event_id: str, user: dict = Depends(admin_only)):
    if not notices.is_on():
        raise HTTPException(409, "Event emails are switched off. They are switched on once on the server, with bash deploy/settings.sh.")
    event = find_event(event_id)
    if not signups_open(event):
        raise HTTPException(409, "Students cannot sign up for this event any more, so no email was sent.")
    total = notices.queue(event, user["name"])
    if total is None:
        raise HTTPException(409, "This event was already sent by email.")
    if not total:
        raise HTTPException(409, "No student is left to write to.")
    return {"total": total}


@router.post("/events/{event_id}/notice/stop")
def stop_notice(event_id: str, user: dict = Depends(admin_only)):
    return {"stopped": notices.end(event_id)}


@router.get("/admin/notices")
def report(user: dict = Depends(admin_only)):
    rows = list(db.notices.find({"at": {"$gte": notices.ago(days=notices.KEEP)}}).sort("at", -1).limit(8))
    counts = tally([n["_id"] for n in rows])
    days = db.mails.aggregate([{"$match": {"day": {"$gte": notices.ago(days=6)[:10]}}}, {"$group": {"_id": "$day", "n": {"$sum": 1}}}, {"$sort": {"_id": -1}}])
    on = notices.is_on()
    return {
        "on": on, "per_day": settings.notices_per_day, "left": max(0, notices.left_today()) if on else 0, "trouble": notices.trouble["text"] if on else "",
        "waiting": db.mails.count_documents({"state": {"$in": ["waiting", "sending"]}}),
        "stopped": {r["_id"]: r["n"] for r in db.users.aggregate([{"$match": {"role": "student", "mail_stop": {"$exists": True}}}, {"$group": {"_id": "$mail_stop.why", "n": {"$sum": 1}}}])},
        "days": [{"day": d["_id"], "sent": d["n"]} for d in days], "notices": [notice_out(n, counts[n["_id"]]) for n in rows],
        "feedback": f"{settings.site_url.rstrip('/')}/api/mail/feedback/{notices.secret('mail-feedback')}" if on else "",
    }


# ---- the way out ----


def asked_by(user_id: str, key: str) -> dict:
    """The address in the email is the proof. It opens nothing else."""
    student = hmac.compare_digest(key.encode(), notices.stop_path(user_id).rsplit("/", 1)[1].encode()) and db.users.find_one({"_id": user_id, "role": "student"})
    if not student:
        raise HTTPException(404, "This link is not complete. Copy the whole link from the email.")
    return student


@router.get("/stop/{user_id}/{key}", include_in_schema=False)
def stop_page(user_id: str, key: str):
    """Opening a link must change nothing, because mail scanners open every link. The page has a button."""
    asked_by(user_id, key)
    return RedirectResponse(notices.stop_path(user_id), 303)


@router.post("/stop/{user_id}/{key}")
def stop(user_id: str, key: str):
    """The button on that page, and the Unsubscribe button of Gmail."""
    notices.stop(asked_by(user_id, key), "asked")
    return {"ok": True}


@router.put("/event-emails")
def choose(body: EventMailIn, user: dict = Depends(student_only)):
    if body.on:
        db.users.update_one({"_id": user["_id"]}, {"$unset": {"mail_stop": ""}})
    else:
        notices.stop(user, "asked")
    return public_user(db.users.find_one({"_id": user["_id"]}))


# ---- what Amazon SES tells us afterwards ----


@router.post("/mail/feedback/{key}", include_in_schema=False)
def feedback(key: str, data: bytes = Depends(upload)):
    """Amazon SNS posts here when an address does not exist or somebody marks an email as spam. The address is secret, and only the office sees it."""
    if not hmac.compare_digest(key.encode(), notices.secret("mail-feedback").encode()):
        raise HTTPException(404, "Not found")
    try:
        note = json.loads(data)
        if note.get("Type") == "SubscriptionConfirmation":
            url = urlsplit(note["SubscribeURL"])
            if url.scheme != "https" or not AMAZON.fullmatch(url.netloc):
                raise HTTPException(422, "This does not come from Amazon.")
            urllib.request.urlopen(url.geturl(), timeout=10).close()
            return {"ok": True}
        if note.get("Type") != "Notification":
            return {"ok": True}
        said = json.loads(note["Message"])
        kind = said.get("notificationType") or said.get("eventType")
        if kind == "Bounce" and said["bounce"]["bounceType"] == "Permanent":
            who, why = said["bounce"]["bouncedRecipients"], "failed"
        elif kind == "Complaint":
            who, why = said["complaint"]["complainedRecipients"], "spam"
        else:
            return {"ok": True}
        for w in who:
            notices.bad_address(str(w["emailAddress"]), why)
    except (ValueError, KeyError, TypeError, AttributeError):
        # A first test message is plain text. Nothing to do.
        return {"ok": True}
    except OSError:
        raise HTTPException(502, "Amazon did not answer.") from None
    return {"ok": True}
