"""Campus events: who each one is for, who takes part, who volunteers, who came, and the student's passport of all of it."""
import hashlib
import hmac
import re
import secrets
import threading
import time
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Response
from pymongo import ReturnDocument

from . import mailer, sheets
from .accounts import study
from .config import now_iso, settings, today
from .db import db, is_sample, visit
from .directory import all_forums, brief, roles_in
from .reference import CERTIFICATES, FORUM_COLORS, semester_of
from .routes_classes import my_student, seen
from .routes_profile import jpeg
from .routes_requests import notify
from .schemas import AudienceIn, CameIn, DoorIn, EventAnswerIn, EventIn, PictureIn, ReasonIn, SignupIn, UpdateIn
from .security import LoginThrottle, current_user, mail_of, organiser_only, staff_only, student_only

router = APIRouter(prefix="/api", tags=["events"])

GOING = ("take_part", "volunteer")
STEP = 30          # seconds one door code is shown
KEEP = 365         # days a past event stays in the lists
door_tries = LoginThrottle("Too many wrong codes. Wait 10 minutes, or ask the organiser to tick you in.")
_places = threading.Lock()   # the portal runs as one process, so this is enough to never give the last seat away twice


# ---- who an event is for ----


def forums_of(student: dict) -> set[str]:
    return {forum_id for forum_id, who in roles_in(all_forums(), [student]).items() if who}


def fits(audience: dict, student: dict, member: bool) -> bool:
    """A forum's own members are always welcome at its events, because they are the ones who run them."""
    if member or audience["members_only"]:
        return member
    subjects = {s.lower() for s in audience["specializations"]}
    return (
        (not audience["semesters"] or semester_of(student.get("semester") or "") in audience["semesters"])
        and (not subjects or (student.get("specialization") or "").strip().lower() in subjects)
    )


def invited(audience: dict, forum_id: str | None) -> list[str]:
    rows = list(db.users.find({"role": "student", "active": True}, {"semester": 1, "specialization": 1, "usn": 1}))
    members = roles_in([f for f in all_forums() if f["_id"] == forum_id], rows).get(forum_id, {})
    return [s["_id"] for s in rows if fits(audience, s, s["_id"] in members)]


# ---- reading ----


def manages(event: dict, user: dict) -> bool:
    return user["role"] == "admin" or (user["role"] == "forum" and event["forum_id"] == user["_id"])


def helps(event: dict, user: dict) -> bool:
    """The faculty coordinator of the forum. They approve its events and may correct them."""
    if user["role"] != "faculty" or not event["forum_id"]:
        return False
    return db.users.count_documents({"_id": event["forum_id"], "coordinator_id": user["_id"]}, limit=1) > 0


def over(event: dict) -> bool:
    return event["date_to"] < today().isoformat()


def signups_open(event: dict) -> bool:
    return event["status"] == "open" and today().isoformat() <= (event["register_by"] or event["date_to"])


def when(event: dict) -> str:
    """4 Jan, 10:00 or 4 Jan to 6 Jan"""
    def short(day: str) -> str:
        d = date.fromisoformat(day)
        return f"{d.day} {d:%b}"

    if event["date_to"] != event["date_from"]:
        return f"{short(event['date_from'])} to {short(event['date_to'])}"
    return short(event["date_from"]) + (f", {event['time_from']}" if event["time_from"] else "")


def tally(event_ids: list[str], student_ids: list[str] | None = None) -> dict[str, dict]:
    """How many take part, volunteer for each job, and came."""
    counts = {i: {"take_part": 0, "volunteer": 0, "came": 0, "jobs": {}} for i in event_ids}
    who = {} if student_ids is None else {"student_id": {"$in": student_ids}}
    for r in db.signups.aggregate([
        {"$match": {"event_id": {"$in": event_ids}, "kind": {"$in": GOING}, **who}},
        {"$group": {"_id": {"event": "$event_id", "kind": "$kind", "job": "$job", "came": "$attended"}, "n": {"$sum": 1}}},
    ]):
        key, c = r["_id"], counts[r["_id"]["event"]]
        c[key["kind"]] += r["n"]
        c["came"] += r["n"] if key["came"] else 0
        if key["kind"] == "volunteer":
            c["jobs"][key["job"]] = c["jobs"].get(key["job"], 0) + r["n"]
    return counts


def certificate(signup: dict | None) -> dict | None:
    """What is printed on a certificate. It is ready on the last day of the event."""
    event = signup and signup.get("code") and db.events.find_one({"_id": signup["event_id"]})
    if not event or event["date_to"] > today().isoformat():
        return None
    return {
        "code": signup["code"], "type": signup["kind"], "label": CERTIFICATES[signup["kind"]], "name": signup["name"],
        "month": event["date_to"][:7], "events": [event["title"]], "issued_by": event["organiser"], "issued_at": signup["came_at"], "sample": is_sample(),
        "event": {**{k: event[k] for k in ("title", "date_from", "date_to", "venue")}, "job": signup["job"], "hours": event["hours"] if signup["kind"] == "volunteer" else 0},
    }


def event_out(event: dict, counts: dict, user: dict, signup: dict | None = None, member: bool = False, look: dict | None = None) -> dict:
    keys = (
        "title", "about", "kind", "date_from", "date_to", "time_from", "time_to", "venue", "map_link", "audience", "seats", "register_by",
        "hours", "organiser", "forum_id", "status", "cancelled_why", "poster",
    )
    boss = manages(event, user)
    helper = bool(signup and signup["kind"] == "volunteer")
    return {
        "id": event["_id"], **{k: event.get(k) for k in keys}, "questions": event.get("questions") or [],
        "color": (look or {}).get("color") or FORUM_COLORS[-1], "logo": (look or {}).get("photo"),
        # A forum sends an event for approval before students see it. "changes" means that it came back.
        "review": event.get("review") if event["status"] == "waiting" else None,
        "fix": boss or (user["role"] == "faculty" and (look or {}).get("coordinator_id") == user["_id"]),
        "jobs": [{**j, "taken": counts["jobs"].get(j["name"], 0)} for j in event["jobs"]],
        "take_part": counts["take_part"], "volunteers": counts["volunteer"], "came": counts["came"],
        "open": signups_open(event), "manage": boss,
        "for_me": user["role"] == "student" and fits(event["audience"], user, member),
        "mine": signup and {"kind": signup["kind"], "job": signup["job"], "attended": signup["attended"], "answers": signup.get("answers") or {}, "certificate": bool(certificate(signup))},
        "updates": [u for u in event.get("updates", []) if boss or user["role"] in ("faculty", "admin") or helper or u["to"] == "everyone"],
    }


def looks(events: list[dict]) -> dict[str, dict]:
    ids = list({e["forum_id"] for e in events if e["forum_id"]})
    return {f["_id"]: f for f in db.users.find({"_id": {"$in": ids}}, {"color": 1, "photo": 1, "coordinator_id": 1})}


@router.get("/events")
def events(user: dict = Depends(current_user)):
    since = (today() - timedelta(days=KEEP)).isoformat()
    rows = list(db.events.find({"date_to": {"$gte": since}}).sort([("date_from", 1), ("time_from", 1)]))
    mine, own, my_class = {}, set(), None
    if user["role"] == "student":
        own = forums_of(user)
        mine = {s["event_id"]: s for s in db.signups.find({"student_id": user["_id"]})}
        # Meetings of other forums, and cancelled events the student had nothing to do with, are left out.
        rows = [e for e in rows if e["_id"] in mine or (e["status"] == "open" and (e["forum_id"] in own or not e["audience"]["members_only"]))]
    look = looks(rows)
    # What waits for approval is seen only by the forum, its coordinator and the office.
    rows = [e for e in rows if e["status"] != "waiting" or manages(e, user) or look.get(e["forum_id"], {}).get("coordinator_id") == user["_id"]]
    ids = [e["_id"] for e in rows]
    counts = tally(ids)
    if user["role"] == "faculty":
        my_class = tally(ids, [s["_id"] for s in db.users.find(seen(user), {"_id": 1})])
    return [{
        **event_out(e, counts[e["_id"]], user, mine.get(e["_id"]), e["forum_id"] in own, look.get(e["forum_id"])),
        "my_class": my_class and my_class[e["_id"]]["take_part"] + my_class[e["_id"]]["volunteer"],
    } for e in rows]


def find_event(event_id: str) -> dict:
    found = db.events.find_one({"_id": event_id})
    if not found:
        raise HTTPException(404, "This event was not found.")
    return found


def seen_by(event_id: str, user: dict) -> tuple[dict, bool]:
    """The event, and whether this student is in the forum that runs it."""
    event = find_event(event_id)
    if event["status"] == "waiting" and not manages(event, user) and not helps(event, user):
        raise HTTPException(404, "This event was not found.")
    member = user["role"] == "student" and event["forum_id"] in forums_of(user)
    if user["role"] == "student" and event["audience"]["members_only"] and not member and not db.signups.find_one({"_id": f"{event_id}:{user['_id']}"}, {"_id": 1}):
        raise HTTPException(404, "This event was not found.")
    return event, member


def managed(event_id: str, user: dict) -> dict:
    event = find_event(event_id)
    if not manages(event, user):
        raise HTTPException(404, "This event was not found.")
    return event


def fixable(event_id: str, user: dict) -> dict:
    """An event this person may correct: the forum's own, or one of a forum they coordinate."""
    event = find_event(event_id)
    if not manages(event, user) and not helps(event, user):
        raise HTTPException(404, "This event was not found.")
    return event


def people(event: dict, user: dict) -> list[dict] | None:
    """Who signed up. The organiser, the forum's coordinator and the office see everyone, a teacher sees the classes they handle, others see nobody."""
    who: dict = {"event_id": event["_id"], "kind": {"$in": GOING}}
    if user["role"] == "faculty":
        forum = db.users.find_one({"_id": event["forum_id"]}, {"coordinator_id": 1}) if event["forum_id"] else None
        if not forum or forum.get("coordinator_id") != user["_id"]:
            who["student_id"] = {"$in": [s["_id"] for s in db.users.find(seen(user), {"_id": 1})]}
    elif not manages(event, user):
        return None
    rows = list(db.signups.find(who))
    students = {s["_id"]: s for s in db.users.find({"_id": {"$in": [r["student_id"] for r in rows]}})}
    # An email address is only shown for volunteers, because the organiser has to reach them.
    return sorted(({
        "student_id": r["student_id"], "kind": r["kind"], "job": r["job"], "attended": r["attended"], "how": r.get("how", ""), "answers": r.get("answers") or {}, "name": s["name"], "study": study(s),
        "class_name": s.get("class_name") or "", "section": s.get("section") or "", "semester": s.get("semester") or "",
        "usn": s.get("usn") or "", "email": mail_of(s) if r["kind"] == "volunteer" else "",
    } for r in rows if (s := students.get(r["student_id"]))), key=lambda p: (p["kind"] != "volunteer", p["job"], p["name"].lower()))


@router.get("/events/{event_id}")
def event(event_id: str, user: dict = Depends(current_user)):
    found, member = seen_by(event_id, user)
    signup = db.signups.find_one({"_id": f"{event_id}:{user['_id']}"}) if user["role"] == "student" else None
    listed = people(found, user)
    return {
        **event_out(found, tally([event_id])[event_id], user, signup, member, looks([found]).get(found["forum_id"])),
        "my_class": len(listed) if listed is not None and user["role"] == "faculty" else None, "people": listed,
    }


@router.get("/events/{event_id}/people.xlsx")
def people_sheet(event_id: str, user: dict = Depends(current_user)):
    """The list to give to teachers or to take to the door."""
    found = find_event(event_id)
    listed = people(found, user)
    if listed is None:
        raise HTTPException(403, "Your account cannot do this.")
    columns = [("Name", 28), ("Register number", 18), ("Degree and specialization", 26), ("Class", 14), ("Section", 9), ("Semester", 10), ("Takes part as", 16), ("Job", 22), ("Came", 9)]
    asked = found.get("questions") or []
    columns += [(q["text"], 30) for q in asked]
    rows = [[p["name"], p["usn"], p["study"], p["class_name"], p["section"], p["semester"], "Volunteer" if p["kind"] == "volunteer" else "Participant", p["job"], "Yes" if p["attended"] else "No", *(p["answers"].get(q["id"], "") for q in asked)] for p in listed]
    name = re.sub(r"[^a-z0-9]+", "-", found["title"].lower()).strip("-")[:40] or "event"
    return Response(sheets.write(found["title"], columns, rows), media_type=sheets.TYPE, headers={"Content-Disposition": f'attachment; filename="{name}-{found["date_from"]}.xlsx"'})


# ---- organising ----


def fields(body: EventIn) -> dict:
    return body.model_dump(mode="json")


def not_student(user: dict = Depends(current_user)) -> dict:
    if user["role"] == "student":
        raise HTTPException(403, "Your account cannot do this.")
    return user


@router.post("/event-reach")
def reach(body: AudienceIn, event_id: str = "", user: dict = Depends(not_student)):
    """How many students an event with this audience would reach, and the groups there are to choose from."""
    names: dict[str, str] = {}
    for s in db.users.distinct("specialization", {"role": "student", "active": True}):
        if s and s.strip():
            names.setdefault(s.strip().lower(), s.strip())
    return {"students": len(invited(body.model_dump(), fixable(event_id, user)["forum_id"] if event_id else user["_id"] if user["role"] == "forum" else None)), "specializations": sorted(names.values(), key=str.lower)}


def deciders(event: dict) -> list[str]:
    """Who approves what a forum plans: its faculty coordinator, and the academic office."""
    forum = db.users.find_one({"_id": event["forum_id"]}, {"coordinator_id": 1}) or {}
    office = [a["_id"] for a in db.users.find({"role": "admin", "active": True}, {"_id": 1})]
    return list(dict.fromkeys(i for i in (forum.get("coordinator_id"), *office) if i))


def tell_students(event: dict) -> int:
    told = invited(event["audience"], event["forum_id"])
    ask = "Take part or volunteer?" if event["jobs"] else "Do you want to take part?"
    notify(told, f"{event['title']} · {when(event)}. {ask}", f"/events/{event['_id']}")
    return len(told)


def publish(event_id: str) -> dict:
    """Opens an event that waited. Only one of two people who press at the same moment gets through."""
    event = db.events.find_one_and_update(
        {"_id": event_id, "status": "waiting", "date_to": {"$gte": today().isoformat()}},
        {"$set": {"status": "open", "updated_at": now_iso()}, "$unset": {"review": ""}}, return_document=ReturnDocument.AFTER,
    )
    if not event:
        raise HTTPException(409, "This event is already posted, or its date has passed. Correct the date first.")
    return event


@router.post("/events", status_code=201)
def add_event(body: EventIn, approval: bool = False, user: dict = Depends(organiser_only)):
    """`approval` sends it to the forum's teacher first. Without it, students are told at once."""
    if body.date_to < today():
        raise HTTPException(422, "This event is already over. Check the dates.")
    forum_id = user["_id"] if user["role"] == "forum" else None
    if body.audience.members_only and not forum_id:
        raise HTTPException(422, "Only a forum can post an event for its own members.")
    made = {
        "_id": secrets.token_hex(12), **fields(body), "forum_id": forum_id, "organiser": user["name"] if forum_id else "Academic office",
        "created_by": user["_id"], "created_at": now_iso(), "status": "open", "updates": [],
    }
    if approval and forum_id:
        made |= {"status": "waiting", "review": {"state": "waiting", "note": "", "by": "", "at": now_iso()}}
        db.events.insert_one(made)
        ask_for_approval(made)
        return {"id": made["_id"], "told": 0}
    db.events.insert_one(made)
    told = tell_students(made)
    if forum_id:
        notify(deciders(made), f"{user['name']} posted an event: {made['title']}, {when(made)}", f"/events/{made['_id']}")
    return {"id": made["_id"], "told": told}


def ask_for_approval(event: dict) -> None:
    notify(deciders(event), f"{event['organiser']} asks you to approve: {event['title']}, {when(event)}", f"/events/{event['_id']}")
    forum = db.users.find_one({"_id": event["forum_id"]}, {"coordinator_id": 1}) or {}
    lead = list(db.users.find({"_id": forum.get("coordinator_id"), "active": True})) if forum.get("coordinator_id") else []
    mailer.write_to(lead, f"{event['organiser']} asks you to approve {event['title']}", [
        f"{event['organiser']} plans {event['title']} on {when(event)} at {event['venue']}.", "You can approve it, correct it, or ask for a change.",
    ], f"/events/{event['_id']}")


@router.post("/events/{event_id}/ask")
def ask_again(event_id: str, user: dict = Depends(organiser_only)):
    """After the forum has changed what the teacher asked for."""
    managed(event_id, user)
    event = db.events.find_one_and_update(
        {"_id": event_id, "status": "waiting", "review.state": "changes"},
        {"$set": {"review": {"state": "waiting", "note": "", "by": "", "at": now_iso()}}}, return_document=ReturnDocument.AFTER,
    )
    if not event:
        raise HTTPException(409, "This event is not waiting for changes.")
    ask_for_approval(event)
    return {"id": event_id}


@router.post("/events/{event_id}/post")
def post_now(event_id: str, user: dict = Depends(organiser_only)):
    """A forum may always go ahead without waiting for the approval."""
    managed(event_id, user)
    event = publish(event_id)
    told = tell_students(event)
    notify([i for i in deciders(event) if i != user["_id"]], f"{event['organiser']} posted an event: {event['title']}, {when(event)}", f"/events/{event_id}")
    return {"id": event_id, "told": told}


@router.post("/events/{event_id}/review")
def review(event_id: str, body: EventAnswerIn, user: dict = Depends(staff_only)):
    found = fixable(event_id, user)
    link = f"/events/{event_id}"
    if body.approve:
        told = tell_students(event := publish(event_id))
        notify([event["forum_id"]], f"{user['name']} approved {event['title']}. Students have been told.", link)
        return {"id": event_id, "told": told}
    if not body.note:
        raise HTTPException(422, "Write what the forum should change.")
    if not db.events.update_one({"_id": event_id, "status": "waiting"}, {"$set": {"review": {"state": "changes", "note": body.note, "by": user["name"], "at": now_iso()}}}).matched_count:
        raise HTTPException(409, "This event is already posted.")
    notify([found["forum_id"]], f"{user['name']} asks for a change in {found['title']}: {body.note[:200]}", link)
    return {"id": event_id, "told": 0}


@router.delete("/events/{event_id}", status_code=204)
def drop_event(event_id: str, user: dict = Depends(organiser_only)):
    """Only for an event that students have not seen yet. A posted one is cancelled, so everyone hears why."""
    managed(event_id, user)
    if not db.events.delete_one({"_id": event_id, "status": "waiting"}).deleted_count:
        raise HTTPException(409, "This event is already posted. Cancel it, so students are told.")
    db.files.delete_one({"_id": f"event:{event_id}:poster"})


@router.put("/events/{event_id}")
def edit_event(event_id: str, body: EventIn, user: dict = Depends(current_user)):
    old = fixable(event_id, user)
    hidden = old["status"] == "waiting"
    if old["status"] == "cancelled" or (over(old) and not hidden):
        raise HTTPException(409, "This event is over or cancelled, so it cannot be changed.")
    if body.date_to < today():
        raise HTTPException(422, "This event is already over. Check the dates.")
    if body.audience.members_only and not old["forum_id"]:
        raise HTTPException(422, "Only a forum can post an event for its own members.")
    new = fields(body)
    with _places:
        counts = tally([event_id])[event_id]
        need = {j["name"]: j["need"] for j in new["jobs"]}
        for job, taken in counts["jobs"].items():
            if need.get(job, 0) < taken:
                raise HTTPException(409, f"{taken} already volunteered for {job}. Keep that job with at least {taken} places.")
        if new["seats"] and new["seats"] < counts["take_part"]:
            raise HTTPException(409, f"{counts['take_part']} students already have a seat, so there must be at least that many.")
        db.events.update_one({"_id": event_id}, {"$set": {**new, "updated_at": now_iso()}})
    link = f"/events/{event_id}"
    if user["role"] == "faculty":
        notify([old["forum_id"]], f"{user['name']} corrected your event {new['title']}. Please have a look.", link)
    if hidden:   # students have not heard of it yet
        return {"id": event_id}
    before, after = invited(old["audience"], old["forum_id"]), invited(new["audience"], old["forum_id"])
    going = signed_up(event_id)
    notify([i for i in after if i not in {*before, *going}], f"{new['title']} · {when(new)}. Do you want to take part?", link)
    if any(old[k] != new[k] for k in ("date_from", "date_to", "time_from", "venue")):
        notify(going, f"{new['title']} has changed. It is now on {when(new)} at {new['venue']}.", link)
        db.signups.update_many({"event_id": event_id}, {"$set": {"reminded": False}})
    return {"id": event_id}


def signed_up(event_id: str, kinds: tuple[str, ...] = GOING) -> list[str]:
    return [s["student_id"] for s in db.signups.find({"event_id": event_id, "kind": {"$in": kinds}}, {"student_id": 1})]


@router.post("/events/{event_id}/cancel")
def cancel(event_id: str, body: ReasonIn, user: dict = Depends(organiser_only)):
    found = managed(event_id, user)
    if found["status"] != "open" or over(found):
        raise HTTPException(409, "This event is already over or cancelled.")
    db.events.update_one({"_id": event_id}, {"$set": {"status": "cancelled", "cancelled_why": body.reason, "updated_at": now_iso()}})
    db.mails.update_many({"event_id": event_id, "state": "waiting"}, {"$set": {"state": "stopped"}})   # nobody is invited by email any more
    to = signed_up(event_id) + ([found["forum_id"]] if found["forum_id"] and found["forum_id"] != user["_id"] else [])
    notify(to, f"{found['title']} on {when(found)} is cancelled. {body.reason[:200]}", f"/events/{event_id}")
    return {"told": len(to)}


@router.post("/events/{event_id}/updates")
def send_update(event_id: str, body: UpdateIn, user: dict = Depends(organiser_only)):
    """A message to the people who signed up, such as where volunteers meet."""
    found = managed(event_id, user)
    to = signed_up(event_id, GOING if body.to == "everyone" else ("volunteer",))
    if not to:
        raise HTTPException(409, "Nobody has signed up yet, so there is no one to write to.")
    db.events.update_one({"_id": event_id}, {"$push": {"updates": {"text": body.text, "to": body.to, "at": now_iso()}}})
    notify(to, f"{found['title']}: {body.text}", f"/events/{event_id}")
    return {"told": len(to)}


@router.put("/events/{event_id}/poster")
def save_poster(event_id: str, body: PictureIn, user: dict = Depends(current_user)):
    fixable(event_id, user)
    data, at, key = jpeg(body, 900_000), now_iso(), f"event:{event_id}:poster"
    db.files.replace_one({"_id": key}, {"_id": key, "data": data, "at": at}, upsert=True)
    db.events.update_one({"_id": event_id}, {"$set": {"poster": at}})
    return {"poster": at}


@router.get("/events/{event_id}/poster")
def poster(event_id: str, user: dict = Depends(current_user)):
    seen_by(event_id, user)
    return picture(event_id)


def picture(event_id: str) -> Response:
    found = db.files.find_one({"_id": f"event:{event_id}:poster"})
    if not found:
        raise HTTPException(404, "There is no picture here.")
    # Each upload has its own address, so the browser may keep it.
    return Response(bytes(found["data"]), media_type="image/jpeg", headers={"Cache-Control": "private, max-age=604800", "X-Content-Type-Options": "nosniff"})


# ---- the shared link, before signing in ----


def shared(event_id: str) -> dict:
    found = db.events.find_one({"_id": event_id, "status": "open"})
    if not found or found["audience"]["members_only"]:
        raise HTTPException(404, "Sign in to see this event.")
    return found


@router.get("/public/events/{event_id}")
def shared_event(event_id: str):
    """What stands on the poster and on the form. Nothing about who signed up."""
    found = shared(event_id)
    forum = db.users.find_one({"_id": found["forum_id"]}, {"color": 1}) if found.get("forum_id") else None
    keys = ("title", "about", "kind", "date_from", "date_to", "time_from", "time_to", "venue", "map_link", "audience", "organiser", "poster", "register_by")
    return {
        "id": found["_id"], **{k: found.get(k) for k in keys}, "questions": [q["text"] for q in found.get("questions") or []],
        "color": (forum or {}).get("color") or FORUM_COLORS[-1], "open": signups_open(found),
    }


@router.get("/public/events/{event_id}/poster")
def shared_poster(event_id: str):
    shared(event_id)
    return picture(event_id)


# ---- students ----


def answered(questions: list[dict], given: dict[str, str]) -> dict[str, str]:
    """The answers that belong to this form. Anything else that was sent is dropped."""
    kept = {}
    for q in questions:
        value = given.get(q["id"], "")
        if not value and q["required"]:
            raise HTTPException(422, f"Please answer: {q['text']}")
        if value and q["kind"] == "choice" and value not in q["options"]:
            raise HTTPException(422, f"Pick one of the choices: {q['text']}")
        if value:
            kept[q["id"]] = value
    return kept


@router.put("/events/{event_id}/signup")
def sign_up(event_id: str, body: SignupIn, user: dict = Depends(student_only)):
    found, member = seen_by(event_id, user)
    if found["status"] != "open" or over(found):
        raise HTTPException(409, "This event is over or cancelled.")
    key, job = f"{event_id}:{user['_id']}", ""
    answers = {} if body.kind == "no" else answered(found.get("questions") or [], body.answers)
    with _places:
        old = db.signups.find_one({"_id": key})
        if old and old["attended"]:
            raise HTTPException(409, "You are already marked as there.")
        if body.kind != "no":
            if not fits(found["audience"], user, member):
                raise HTTPException(403, "This event is for other classes.")
            if not signups_open(found):
                raise HTTPException(409, "Sign-ups for this event are closed.")
        others = {"event_id": event_id, "kind": body.kind, "_id": {"$ne": key}}
        if body.kind == "volunteer":
            pick = next((j for j in found["jobs"] if j["name"] == body.job), None)
            if not pick:
                raise HTTPException(422, "Pick one of the volunteer jobs.")
            job = pick["name"]
            if db.signups.count_documents({**others, "job": job}) >= pick["need"]:
                raise HTTPException(409, f"{job} has all the volunteers it needs. Pick another job.")
        if body.kind == "take_part" and found["seats"] and db.signups.count_documents(others) >= found["seats"]:
            raise HTTPException(409, "All seats are taken.")
        soon = found["date_from"] <= (today() + timedelta(days=1)).isoformat()   # signing up the day before needs no reminder
        db.signups.replace_one({"_id": key}, {
            "_id": key, "event_id": event_id, "student_id": user["_id"], "kind": body.kind, "job": job, "answers": answers, "attended": False, "at": now_iso(), "reminded": soon,
        }, upsert=True)
    was = old if old and old["kind"] == "volunteer" else None
    link, boss = f"/events/{event_id}", [found["forum_id"] or found["created_by"]]
    if job and not (was and was["job"] == job):
        notify(boss, f"{user['name']} volunteers for {found['title']}: {job}", link)
    elif was and not job:
        notify(boss, f"{user['name']} can no longer volunteer for {found['title']} ({was['job']})", link)
    return {"kind": body.kind, "job": job}


def remind_events(user: dict) -> None:
    """Says once that an event is tomorrow. It runs when a student's page asks for news, so the server needs no timer."""
    if user["role"] != "student":
        return
    waiting = {s["event_id"]: s["_id"] for s in db.signups.find({"student_id": user["_id"], "kind": {"$in": GOING}, "reminded": False})}
    if not waiting:
        return
    day, tomorrow = today().isoformat(), (today() + timedelta(days=1)).isoformat()
    for e in db.events.find({"_id": {"$in": list(waiting)}, "status": "open", "date_from": {"$lte": tomorrow}, "date_to": {"$gte": day}}):
        if db.signups.update_one({"_id": waiting[e["_id"]], "reminded": False}, {"$set": {"reminded": True}}).modified_count:
            start = f" at {e['time_from']}" if e["time_from"] else ""
            notify([user["_id"]], f"{'Tomorrow' if e['date_from'] == tomorrow else 'Today'}: {e['title']}{start}, {e['venue']}", f"/events/{e['_id']}")


# ---- at the door ----


def door_code(event_id: str, back: int = 0) -> str:
    """Six digits that change every 30 seconds, so a photo of the screen is no use to someone at home."""
    turn = int(time.time()) // STEP - back
    made = hmac.new(settings.secret_key.encode(), f"door:{event_id}:{turn}".encode(), hashlib.sha256).digest()
    return f"{int.from_bytes(made[:8]) % 1_000_000:06d}"


def running(event: dict) -> bool:
    return event["status"] == "open" and event["date_from"] <= today().isoformat() <= event["date_to"]


@router.get("/events/{event_id}/door")
def door(event_id: str, user: dict = Depends(organiser_only)):
    found = managed(event_id, user)
    if not running(found):
        raise HTTPException(409, f"The door opens on the day of the event: {when(found)}.")
    return {"code": door_code(event_id), "left": STEP - int(time.time()) % STEP, "came": db.signups.count_documents({"event_id": event_id, "attended": True})}


def mark_came(event: dict, student: dict, how: str) -> dict:
    key = f"{event['_id']}:{student['_id']}"
    with _places:
        old = db.signups.find_one({"_id": key})
        if old and old["attended"]:
            return old
        if not old or old["kind"] == "no":   # came without signing up first
            old = {"_id": key, "event_id": event["_id"], "student_id": student["_id"], "kind": "take_part", "job": "", "at": now_iso(), "reminded": True, "walk_in": True}
        # The certificate keeps the name as it was on the day.
        done = {**old, "attended": True, "came_at": now_iso(), "how": how, "name": student["name"], "code": secrets.token_hex(6).upper()}
        db.signups.replace_one({"_id": key}, done, upsert=True)
        return done


@router.post("/events/{event_id}/checkin")
def check_in(event_id: str, body: DoorIn, user: dict = Depends(student_only)):
    found, member = seen_by(event_id, user)
    if not running(found):
        raise HTTPException(409, f"Check-in opens on the day of the event: {when(found)}.")
    if not fits(found["audience"], user, member):
        raise HTTPException(403, "This event is for other classes.")
    here = visit.get()
    key = (here.id if here else "", f"{event_id}:{user['_id']}")
    door_tries.check(key)
    # The code before this one still works, so a slow phone is not turned away.
    if not any(hmac.compare_digest(body.code, door_code(event_id, back)) for back in (0, 1)):
        door_tries.fail(key)
        raise HTTPException(409, "This code has run out. Scan the one on the screen now.")
    door_tries.clear(key)
    done = mark_came(found, user, "code")
    return {"kind": done["kind"], "job": done["job"], "hours": found["hours"] if done["kind"] == "volunteer" else 0}


@router.post("/events/{event_id}/came")
def came(event_id: str, body: CameIn, user: dict = Depends(organiser_only)):
    """The organiser ticks someone by hand, for a student without a phone or one who forgot to scan."""
    found = managed(event_id, user)
    if found["status"] != "open" or found["date_from"] > today().isoformat():
        raise HTTPException(409, "You can tick people from the day the event starts.")
    student = db.users.find_one({"_id": body.student_id, "role": "student"})
    if not student:
        raise HTTPException(404, "This student was not found.")
    if body.came:
        mark_came(found, student, "organiser")
        return {"ok": True}
    key = f"{event_id}:{student['_id']}"
    with _places:
        old = db.signups.find_one({"_id": key, "attended": True})
        if old and old.get("walk_in"):
            db.signups.delete_one({"_id": key})
        elif old:
            db.signups.update_one({"_id": key}, {"$set": {"attended": False}, "$unset": {"code": "", "came_at": "", "how": "", "name": ""}})
    return {"ok": True}


# ---- the campus passport ----


def passport_of(student: dict) -> dict:
    forums = all_forums()
    roles = {forum_id: who[student["_id"]] for forum_id, who in roles_in(forums, [student]).items() if who}
    signups = list(db.signups.find({"student_id": student["_id"], "kind": {"$in": GOING}}))
    held = {e["_id"]: e for e in db.events.find({"_id": {"$in": [s["event_id"] for s in signups]}})}
    look = looks(list(held.values()))
    stamps, coming = [], []
    for s in signups:
        e = held.get(s["event_id"])
        if not e:
            continue
        row = {
            "id": e["_id"], **{k: e[k] for k in ("title", "kind", "date_from", "date_to", "time_from", "venue", "organiser")},
            "color": look.get(e["forum_id"], {}).get("color") or FORUM_COLORS[-1], "as": s["kind"], "job": s["job"],
            "hours": e["hours"] if s["kind"] == "volunteer" else 0,
        }
        if s["attended"]:
            stamps.append({**row, "certificate": certificate(s)})
        elif e["status"] == "open" and not over(e):
            coming.append(row)
    return {
        "name": student["name"], "study": study(student), "semester": student.get("semester") or "", "section": student.get("section") or "", "photo": student.get("photo"), "id": student["_id"],
        "forums": [{**brief(f), "role": " · ".join(roles[f["_id"]])} for f in forums if f["_id"] in roles],
        "stamps": sorted(stamps, key=lambda r: r["date_from"], reverse=True), "coming": sorted(coming, key=lambda r: r["date_from"]),
        "hours": round(sum(r["hours"] for r in stamps), 1),
    }


@router.get("/passport")
def my_passport(user: dict = Depends(student_only)):
    return passport_of(user)


@router.get("/passport/{student_id}")
def student_passport(student_id: str, user: dict = Depends(staff_only)):
    return passport_of(my_student(user, student_id))
