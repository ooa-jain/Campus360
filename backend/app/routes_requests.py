import secrets
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from . import mailer
from .config import now_iso, today
from .db import db, next_request_id
from .department import DUTIES, class_times, holders, slots_of, teachers_of
from .directory import all_forums, classes_of, roles_in
from .reference import ASK_DAYS, STATUSES, SUBMIT_DAYS
from .routes_calendar import concerns
from .routes_teams import who_they_are
from .routes_profile import jpeg, show
from .schemas import ClassTimeIn, FeedbackIn, LessonsIn, PlanIn, PlanManyIn, ReasonIn, ReportIn, RequestIn, WorkIn
from .security import academic, staff_only, student_only

router = APIRouter(prefix="/api/requests", tags=["requests"])

COURSE_KEYS = ("name", "concept", "assessment", "hours", "faculty_id", "faculty_name")


def activities(doc: dict) -> list[str]:
    return [line.strip() for line in doc["plan"].splitlines() if line.strip()]


def missed_days(start: date, end: date) -> list[str]:
    """Every day of the event except Sundays, unless Sundays are all there is."""
    days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
    return [d.isoformat() for d in [d for d in days if d.weekday() != 6] or days]


def submit_by(starts: str) -> str:
    """Two days before the event. On short notice, two days from now."""
    due = date.fromisoformat(starts) - timedelta(days=SUBMIT_DAYS)
    return max(due, today() + timedelta(days=SUBMIT_DAYS)).isoformat() if due <= today() else due.isoformat()


def waiting_for(doc: dict) -> list[str]:
    """Who still has to verify the proof of an event that is not on the calendar. Older requests have nobody here."""
    return [duty for duty, signed in (doc.get("checks") or {}).items() if not signed]


def label(doc: dict) -> str:
    left = waiting_for(doc) if doc["status"] == "requested" else []
    return f"Proof with the {' and '.join(DUTIES[d].lower() for d in left)}" if left else STATUSES[doc["status"]]


def out(doc: dict) -> dict:
    # Requests sent before subjects were split have none of these.
    doc = {"trip": doc["_id"], "event_id": "", "host": "", "link": "", "short_notice": False, "submitted_on": None, "on_time": None, "times": [],
           "time_from": None, "time_to": None, "invitation": None, "lessons": "", "oe_change": None, "class_times": [], "checks": {},
           "approve_by": (date.fromisoformat(doc["date_from"]) - timedelta(days=ASK_DAYS)).isoformat(), **doc}
    doc["id"] = doc.pop("_id")
    doc["status_label"], doc["waiting_for"] = label(doc), [DUTIES[d] for d in waiting_for(doc)]
    doc["checks"] = [{"duty": d, "title": DUTIES[d], **signed} for d, signed in doc["checks"].items() if signed]
    doc["activities"] = activities(doc)
    doc["submit_by"] = doc["plan_due"] or submit_by(doc["date_from"])
    whole = missed_days(date.fromisoformat(doc["date_from"]), date.fromisoformat(doc["date_to"]))
    doc["courses"] = [{"days": whole, **c} for c in doc["courses"]]
    return doc


def scope(user: dict) -> dict:
    """Which requests this user may see."""
    if user["role"] == "student":
        return {"student_id": user["_id"]}
    if user["role"] == "faculty":
        return {"faculty_ids": user["_id"]}
    if user["role"] == "admin":
        return {}
    raise HTTPException(403, "Your account cannot do this.")


def day_name(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{d.day} {d:%b}"


def notify(user_ids: list[str], text: str, link: str) -> None:
    rows = [
        {"_id": secrets.token_hex(12), "user_id": u, "text": text, "link": link, "read": False, "at": now_iso()}
        for u in dict.fromkeys(user_ids)
    ]
    if rows:
        db.notifications.insert_many(rows)


def entry(user: dict, action: str, note: str = "") -> dict:
    return {"at": now_iso(), "by": user["name"], "role": user["role"], "action": action, "note": note}


def move(request_id: str, user: dict, allowed: list[str], changes: dict, action: str, note: str = "",
         push: dict | None = None, inc: dict | None = None) -> dict:
    """Change a request only if this user may see it and it is still in an allowed status."""
    query = {"_id": request_id, **scope(user)}
    update = {
        "$set": {**changes, "updated_at": now_iso()},
        "$push": {"timeline": entry(user, action, note), **(push or {})},
    }
    if inc:
        update["$inc"] = inc
    doc = db.requests.find_one_and_update(
        {**query, "status": {"$in": allowed}}, update, return_document=ReturnDocument.AFTER
    )
    if doc:
        return doc
    found = db.requests.find_one(query)
    if not found:
        raise HTTPException(404, "Request not found.")
    raise HTTPException(409, f"This request is already at '{STATUSES[found['status']]}'. Refresh to see the latest.")


@router.get("")
def list_requests(user: dict = Depends(academic)):
    rows = list(db.requests.find(scope(user)).sort("created_at", -1))
    if user["role"] == "student":
        return [out(d) for d in rows]
    who, group = who_they_are(rows), classes_of(d["student_id"] for d in rows)
    return [{**out(d), "who": who.get(d["_id"]), "class_id": group.get(d["student_id"], "none")} for d in rows]


@router.get("/{request_id}")
def get_request(request_id: str, user: dict = Depends(academic)):
    doc = db.requests.find_one({"_id": request_id, **scope(user)})
    if not doc:
        raise HTTPException(404, "Request not found.")
    return out(doc)


def listed_event(event_id: str, user: dict) -> dict | None:
    """An event a student may plan for: one on the college calendar, or one a forum posted."""
    e = db.calendar.find_one({"_id": event_id})
    if e:
        live = e["start"] and e["status"] not in ("Cancelled", "Postponed") and concerns(e, user)
        return {"title": e["title"], "start": e["start"], "end": e["end"], "led_by": e.get("led_by") or "", "times": (None, None)} if live else None
    e = db.events.find_one({"_id": event_id, "status": "open"})
    if not e or (e["audience"]["members_only"] and not roles_in(all_forums(), [user]).get(e["forum_id"])):
        return None
    return {"title": e["title"], "start": e["date_from"], "end": e["date_to"], "led_by": e["organiser"], "times": (e.get("time_from"), e.get("time_to"))}


def changed_elective(student: dict, now: dict, before: str) -> dict | None:
    """What the portal knows from the last approved plan counts first, then what the student says."""
    old = db.courses.find_one({"_id": student.get("oe") or before, "elective": True})
    if not old or old["_id"] == now["_id"]:
        return None
    return {"from": old["_id"], "from_name": old["name"], "to": now["_id"], "to_name": now["name"]}


def tell_teachers(docs: list[dict]) -> None:
    """In the bell for each subject, and one email for each teacher, also when two of their subjects are missed."""
    name, event, host = docs[0]["student_name"], docs[0]["event"], docs[0]["host"]

    def moved(d: dict) -> str:
        change = d.get("oe_change")
        return f"{name} changed the open elective from {change['from_name']} to {change['to_name']}." if change else ""

    for d in docs:
        notify(d["faculty_ids"], f"{moved(d)} {name} will miss {d['courses'][0]['name']} for {event}. Please approve.".strip(), f"/faculty?open={d['_id']}")
    ids = list(dict.fromkeys(i for d in docs for i in d["faculty_ids"]))
    for teacher in db.users.find({"_id": {"$in": ids}, "active": True}):
        own = [d for d in docs if teacher["_id"] in d["faculty_ids"]]
        mailer.write_to([teacher], f"{name} asks to miss class for {event}", [
            f"{name} ({docs[0]['usn'] or 'no register number'}) is going to {event}{f' at {host}' if host else ''}.",
            f"Dates: {day_name(docs[0]['date_from'])} to {day_name(docs[0]['date_to'])}",
            f"Classes missed: {', '.join(d['courses'][0]['name'] for d in own)}",
            *filter(None, map(moved, own)),
            f"Please approve and give the activities by {day_name(docs[0]['approve_by'])}.",
        ], f"/faculty?open={own[0]['_id']}")


@router.post("", status_code=201)
def create_request(body: RequestIn, user: dict = Depends(student_only)):
    """One event becomes one request for each subject, so every teacher decides on their own class."""
    missed = {c.code: c.days for c in body.courses}
    found = {c["_id"]: c for c in db.courses.find({"_id": {"$in": list(missed)}})}
    if len(found) != len(missed):
        raise HTTPException(422, "One of the courses no longer exists.")
    event, host, link, times = body.event, body.host, body.link, (body.time_from, body.time_to)
    if not body.event_id and not body.proof:
        raise HTTPException(422, "Add a picture that shows you are enrolled in this event.")
    picture = None if body.event_id else jpeg(body.proof, 900_000)
    if body.event_id:
        known = listed_event(body.event_id, user)
        if not known:
            raise HTTPException(409, "This event is not open on the college calendar. Pick another, or add it yourself.")
        if body.date_from.isoformat() < known["start"] or body.date_to.isoformat() > known["end"]:
            raise HTTPException(422, "Those days are outside the event's dates on the college calendar.")
        if db.requests.find_one({
            "student_id": user["_id"], "event_id": body.event_id, "courses.code": {"$in": list(missed)},
            "status": {"$nin": ["declined", "withdrawn"]},
        }):
            raise HTTPException(409, "You already sent a plan for this event and subject. See My Plans.")
        event, host, link = known["title"][:160], known["led_by"], ""
        times = known["times"]
    electives = [c for c in found.values() if c.get("elective")]
    if len(electives) > 1:
        raise HTTPException(422, "You have one open elective at a time. Tick only the one you take now.")
    change = changed_elective(user, electives[0], body.oe_from) if electives else None
    checks = {} if body.event_id else {duty: None for duty in DUTIES if holders(duty)}   # nobody has the duty yet: the teacher checks the proof, as before
    slots = slots_of(user)
    at, trip = now_iso(), secrets.token_hex(8)
    if picture:   # one proof for the whole trip, so every teacher sees it
        key = f"trip:{trip}:invitation"
        db.files.replace_one({"_id": key}, {"_id": key, "data": picture, "at": at}, upsert=True)
    docs = []
    for code, days in missed.items():
        c = found[code]
        teachers, missing = teachers_of(c, user), sorted({d.isoformat() for d in days}) or missed_days(body.date_from, body.date_to)
        docs.append({
            "_id": next_request_id(), "trip": trip,
            "student_id": user["_id"], "student_name": user["name"], "usn": user.get("usn") or "", "section": user.get("section", ""),
            "event": event, "event_id": body.event_id, "host": host, "link": link, "track": body.track,
            "date_from": body.date_from.isoformat(), "date_to": body.date_to.isoformat(),
            "time_from": times[0], "time_to": times[1], "invitation": at if picture else None,
            "late": body.date_from < today(), "short_notice": (body.date_from - today()).days < ASK_DAYS,
            "approve_by": max(body.date_from - timedelta(days=ASK_DAYS), today()).isoformat(),
            "courses": [{
                "code": code, **{k: c[k] for k in COURSE_KEYS}, "days": missing,
                "faculty_id": teachers[0]["id"], "faculty_name": " and ".join(t["name"] for t in teachers), "teachers": teachers,
            }],
            "faculty_ids": [t["id"] for t in teachers],
            "checks": checks, "class_times": class_times(slots, code, missing), "oe_change": change if c.get("elective") else None, "lessons": "",
            "hours_required": c["hours"], "hours_logged": 0,
            "sdl": body.note, "status": "requested",
            "plan": "", "plan_by": "", "plan_due": None, "work": [], "returned": "", "feedback": "", "reviewed_by": "",
            "submitted_on": None, "on_time": None, "outcomes": [], "reflection": "",
            "timeline": [entry(user, "Request sent")],
            "created_at": at, "updated_at": at,
        })
    db.requests.insert_many(docs)
    if checks:
        who = [u for duty in checks for u in holders(duty)]
        notify([u["_id"] for u in who], f"{user['name']} sent proof for {event}. Please verify it.", "/faculty#proofs")
        mailer.write_to(list({u["_id"]: u for u in who}.values()), f"Proof to verify: {event}", [
            f"{user['name']} ({user.get('usn') or 'no register number'}) is going to {event}{f' at {host}' if host else ''}, which is not on the college calendar.",
            f"Dates: {day_name(docs[0]['date_from'])} to {day_name(docs[0]['date_to'])}", "Please check the proof and sign it. The teachers plan after that.",
        ], "/faculty#proofs")
    else:
        tell_teachers(docs)
    return [out(d) for d in docs]


@router.get("/{request_id}/invitation")
def invitation(request_id: str, user: dict = Depends(academic)):
    doc = db.requests.find_one({"_id": request_id, **scope(user)})
    if not doc:
        raise HTTPException(404, "Request not found.")
    return show(f"trip:{doc.get('trip', request_id)}:invitation")


@router.get("/{request_id}/signature/{duty}")
def signature(request_id: str, duty: str, user: dict = Depends(staff_only)):
    """For staff only. A student sees who verified the proof and when, but not a picture that could be copied."""
    doc = db.requests.find_one({"_id": request_id, **scope(user)})
    if not doc or not (doc.get("checks") or {}).get(duty):
        raise HTTPException(404, "There is no signature here.")
    return show(f"trip:{doc['trip']}:{duty}")


@router.put("/{request_id}/lessons")
def lessons(request_id: str, body: LessonsIn, user: dict = Depends(staff_only)):
    """What was taught on the missed days. The teacher can write it before the event or after the class."""
    doc = move(request_id, user, ["planned", "submitted", "approved"], {"lessons": body.lessons}, "Wrote the lessons covered")
    subject = doc["courses"][0]
    notify([doc["student_id"]], f"{user['name']} wrote what was taught in {subject['name']} while you were away", f"/library?subject={subject['code']}&plan={doc['_id']}")
    return out(doc)


@router.post("/{request_id}/withdraw")
def withdraw(request_id: str, user: dict = Depends(student_only)):
    """Withdraws the whole event: every subject that is not submitted yet."""
    first = db.requests.find_one({"_id": request_id, **scope(user)})
    if not first:
        raise HTTPException(404, "Request not found.")
    trip = [first] if "trip" not in first else list(db.requests.find({"trip": first["trip"], **scope(user)}))
    still = [d for d in trip if d["status"] in ("requested", "planned")]
    if not still:
        raise HTTPException(409, "Work for this event is already submitted, so it cannot be withdrawn.")
    done = [move(d["_id"], user, ["requested", "planned"], {"status": "withdrawn"}, "Withdrawn") for d in still]
    notify([f for d in done for f in d["faculty_ids"]], f"{user['name']} is not going to {first['event']}", "/faculty")
    return [out(d) for d in done]


@router.post("/plan-many")
def prescribe_many(body: PlanManyIn, user: dict = Depends(staff_only)):
    """The same activities for everyone who goes to the same event. Whoever cannot be approved any more is named, and the rest still go through."""
    sent, failed = [], []
    # The class times come from the timetable of the first student's section. Another section has other times.
    first = db.requests.find_one({"_id": body.ids[0], **scope(user)}) or {}
    asked = {d["_id"]: d for d in db.requests.find({"_id": {"$in": body.ids}})}
    for request_id in dict.fromkeys(body.ids):
        try:
            own = asked.get(request_id, {})
            plan = body if own.get("section") == first.get("section") else body.model_copy(update={"times": [ClassTimeIn(**t) for t in own.get("class_times", [])]})
            sent.append(give_plan(request_id, plan, user)["student_name"])
        except HTTPException as e:
            failed.append({"id": request_id, "error": e.detail})
    if not sent:
        raise HTTPException(409, failed[0]["error"])
    return {"sent": len(sent), "failed": failed}


@router.post("/{request_id}/plan")
def prescribe(request_id: str, body: PlanIn, user: dict = Depends(staff_only)):
    return out(give_plan(request_id, body, user))


def give_plan(request_id: str, body: PlanIn, user: dict) -> dict:
    doc = db.requests.find_one({"_id": request_id, **scope(user)})
    if not doc:
        raise HTTPException(404, "Request not found.")
    if left := waiting_for(doc):
        raise HTTPException(409, f"The proof is still with the {' and '.join(DUTIES[d].lower() for d in left)}. You can plan after that.")
    due = body.due.isoformat() if body.due else submit_by(doc["date_from"])
    if due < today().isoformat():
        raise HTTPException(422, "The submit date has already passed.")
    days = {d for c in out(dict(doc))["courses"] for d in c["days"]}
    times = sorted((t for t in body.model_dump(mode="json")["times"] if t["day"] in days), key=lambda t: (t["day"], t["time_from"]))
    doc = move(
        request_id, user, ["requested"],
        {"status": "planned", "plan": body.plan, "plan_by": user["name"], "plan_due": due, "times": times, "lessons": body.lessons},
        "Approved, with activities",
    )
    settle_elective(doc)
    subjects = ", ".join(c["name"] for c in doc["courses"])
    notify([doc["student_id"]], f"{subjects} is approved for {doc['event']}. Do the activities and submit by {day_name(due)}.", "/plans")
    return doc


def settle_elective(doc: dict) -> None:
    """The teacher said yes, so this is the student's open elective from now on. The teacher of the old one is told too."""
    course = db.courses.find_one({"_id": doc["courses"][0]["code"], "elective": True})
    if not course:
        return
    db.users.update_one({"_id": doc["student_id"]}, {"$set": {"oe": course["_id"]}})
    change, student = doc.get("oe_change"), db.users.find_one({"_id": doc["student_id"]})
    old = change and db.courses.find_one({"_id": change["from"]})
    if old:
        notify([t["id"] for t in teachers_of(old, student) if t["id"] not in doc["faculty_ids"]], f"{doc['student_name']} changed the open elective from {change['from_name']} to {change['to_name']}", "/plans?by=student")


@router.post("/{request_id}/decline")
def decline(request_id: str, body: ReasonIn, user: dict = Depends(staff_only)):
    doc = move(
        request_id, user, ["requested"],
        {"status": "declined", "returned": body.reason, "reviewed_by": user["name"]}, "Declined", body.reason,
    )
    notify([doc["student_id"]], f"{doc['courses'][0]['name']}: your request for {doc['event']} was declined", "/plans")
    return out(doc)


@router.post("/{request_id}/work")
def log_work(request_id: str, body: WorkIn, user: dict = Depends(student_only)):
    if body.date > today():
        raise HTTPException(422, "You can only log work you have already done.")
    if body.activity is not None:
        doc = db.requests.find_one({"_id": request_id, **scope(user)})
        if doc and body.activity >= len(activities(doc)):
            raise HTTPException(422, "That activity is not on the teacher's list.")
    row = {"id": secrets.token_hex(6), **body.model_dump(mode="json")}
    # Completed subjects stay open, so a student can add study done after the event.
    doc = move(
        request_id, user, ["planned", "approved"], {}, f"Logged {body.hours:g} h",
        push={"work": row}, inc={"hours_logged": body.hours},
    )
    return out(doc)


@router.delete("/{request_id}/work/{work_id}")
def remove_work(request_id: str, work_id: str, user: dict = Depends(student_only)):
    doc = db.requests.find_one({"_id": request_id, **scope(user)})
    row = doc and next((w for w in doc["work"] if w["id"] == work_id), None)
    if not row:
        raise HTTPException(404, "That entry was not found.")
    updated = db.requests.find_one_and_update(
        {"_id": request_id, "status": "planned", "work.id": work_id},
        {
            "$pull": {"work": {"id": work_id}},
            "$inc": {"hours_logged": -row["hours"]},
            "$push": {"timeline": entry(user, f"Removed a {row['hours']:g} h entry")},
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        raise HTTPException(409, "Entries cannot be removed after the work is submitted.")
    return out(updated)


@router.post("/{request_id}/submit")
def submit(request_id: str, user: dict = Depends(student_only)):
    doc = db.requests.find_one({"_id": request_id, **scope(user)})
    if not doc:
        raise HTTPException(404, "Request not found.")
    if doc["status"] == "planned":
        left = len(set(range(len(activities(doc)))) - {w.get("activity") for w in doc["work"]})
        if left:
            raise HTTPException(409, f"Finish the {left} activities left before you submit." if left > 1 else "Finish the last activity before you submit.")
        short = doc["hours_required"] - doc["hours_logged"]
        if short > 0:
            raise HTTPException(409, f"Log {short:g} more hours before you submit.")
    day = today().isoformat()
    # The first submission decides whether it was on time, not a later correction.
    first = {} if doc.get("submitted_on") else {"submitted_on": day, "on_time": not doc["plan_due"] or day <= doc["plan_due"]}
    doc = move(request_id, user, ["planned"], {"status": "submitted", "returned": "", **first}, "Work submitted")
    notify(doc["faculty_ids"], f"{user['name']} submitted work for {doc['courses'][0]['name']}: {doc['event']}", f"/faculty?open={doc['_id']}")
    return out(doc)


@router.post("/{request_id}/approve")
def approve(request_id: str, body: FeedbackIn, user: dict = Depends(staff_only)):
    doc = move(
        request_id, user, ["submitted"],
        {"status": "approved", "feedback": body.feedback, "reviewed_by": user["name"]}, "Completed", body.feedback,
    )
    notify([doc["student_id"]], f"{doc['courses'][0]['name']} is complete for {doc['event']}", f"/library?subject={doc['courses'][0]['code']}&plan={doc['_id']}")
    return out(doc)


@router.post("/{request_id}/return")
def send_back(request_id: str, body: ReasonIn, user: dict = Depends(staff_only)):
    # Always leave at least two days to fix it.
    extra = (today() + timedelta(days=SUBMIT_DAYS)).isoformat()
    doc = db.requests.find_one({"_id": request_id, **scope(user)})
    if not doc:
        raise HTTPException(404, "Request not found.")
    doc = move(
        request_id, user, ["submitted"],
        {"status": "planned", "returned": body.reason, "reviewed_by": user["name"], "plan_due": max(doc["plan_due"] or extra, extra)}, "Sent back", body.reason,
    )
    notify([doc["student_id"]], f"{doc['courses'][0]['name']} was sent back. Fix it by {day_name(doc['plan_due'])}.", f"/library?subject={doc['courses'][0]['code']}&plan={doc['_id']}")
    return out(doc)


@router.post("/{request_id}/report")
def report(request_id: str, body: ReportIn, user: dict = Depends(student_only)):
    doc = move(
        request_id, user, ["approved"], {"outcomes": body.outcomes, "reflection": body.reflection},
        "Outcome report submitted", ", ".join(body.outcomes),
    )
    notify(doc["faculty_ids"], f"{user['name']} submitted the outcome report for {doc['event']}", "/faculty")
    return out(doc)


def remind_work(user: dict) -> None:
    """Puts each deadline in the bell once: work due by tomorrow, work not submitted, and requests waiting for a teacher."""
    day, tomorrow = today().isoformat(), (today() + timedelta(days=1)).isoformat()
    rows = {}
    if user["role"] == "student":
        for r in db.requests.find({"student_id": user["_id"], "status": "planned", "plan_due": {"$ne": None, "$lte": tomorrow}}):
            subject, due = r["courses"][0], r["plan_due"]
            text = (f"You have not submitted {subject['name']} for {r['event']}. It was due on {day_name(due)}." if due < day
                    else f"Submit {subject['name']} for {r['event']} {'today' if due == day else 'by tomorrow'}.")
            rows[f"{'missed' if due < day else 'soon'}:{r['_id']}:{due}"] = (text, f"/library?subject={subject['code']}&plan={r['_id']}")
    elif user["role"] == "faculty":
        for r in db.requests.find({"faculty_ids": user["_id"], "status": {"$in": ["planned", "submitted", "approved"]}, "lessons": "", "date_from": {"$lt": day}}):
            if max(r["courses"][0]["days"]) < day:
                rows[f"lessons:{r['_id']}:{user['_id']}"] = (f"What did you teach in {r['courses'][0]['name']} while {r['student_name']} was away? Write it, so they can catch up.", f"/faculty?open={r['_id']}")
        for r in db.requests.find({"faculty_ids": user["_id"], "status": {"$in": ["requested", "planned"]}}):
            subject = r["courses"][0]["name"]
            if waiting_for(r):
                continue
            if r["status"] == "requested" and r.get("approve_by", day) <= day:
                rows[f"approve:{r['_id']}:{user['_id']}"] = (f"{r['student_name']} is waiting for your approval: {subject}, {r['event']}", f"/faculty?open={r['_id']}")
            elif r["status"] == "planned" and (r["plan_due"] or day) < day:
                rows[f"unsent:{r['_id']}:{r['plan_due']}:{user['_id']}"] = (f"{r['student_name']} has not submitted {subject} for {r['event']}", f"/faculty?open={r['_id']}")
    told = {n["_id"] for n in db.notifications.find({"_id": {"$in": list(rows)}}, {"_id": 1})}
    for key in rows.keys() - told:
        text, link = rows[key]
        try:
            db.notifications.insert_one({"_id": key, "user_id": user["_id"], "text": text, "link": link, "read": False, "at": now_iso()})
        except DuplicateKeyError:
            pass   # two open tabs asked at the same moment
