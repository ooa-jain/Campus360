import secrets

from fastapi import APIRouter, Depends, HTTPException
from pymongo import ReturnDocument

from .config import now_iso, today
from .db import db, next_request_id
from .reference import STATUSES
from .schemas import FeedbackIn, PlanIn, ReasonIn, ReportIn, RequestIn, WorkIn
from .security import current_user, staff_only, student_only

router = APIRouter(prefix="/api/requests", tags=["requests"])

COURSE_KEYS = ("name", "concept", "assessment", "hours", "faculty_id", "faculty_name")


def out(doc: dict) -> dict:
    doc = dict(doc)
    doc["id"] = doc.pop("_id")
    doc["status_label"] = STATUSES[doc["status"]]
    return doc


def scope(user: dict) -> dict:
    """Which requests this user may see."""
    if user["role"] == "student":
        return {"student_id": user["_id"]}
    if user["role"] == "faculty":
        return {"faculty_ids": user["_id"]}
    return {}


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
def list_requests(user: dict = Depends(current_user)):
    return [out(d) for d in db.requests.find(scope(user)).sort("created_at", -1)]


@router.get("/{request_id}")
def get_request(request_id: str, user: dict = Depends(current_user)):
    doc = db.requests.find_one({"_id": request_id, **scope(user)})
    if not doc:
        raise HTTPException(404, "Request not found.")
    return out(doc)


@router.post("", status_code=201)
def create_request(body: RequestIn, user: dict = Depends(student_only)):
    codes = list(dict.fromkeys(body.courses))
    found = {c["_id"]: c for c in db.courses.find({"_id": {"$in": codes}})}
    if len(found) != len(codes):
        raise HTTPException(422, "One of the courses no longer exists.")
    courses = [{"code": c, **{k: found[c][k] for k in COURSE_KEYS}} for c in codes]
    at = now_iso()
    doc = {
        "_id": next_request_id(),
        "student_id": user["_id"], "student_name": user["name"], "usn": user["usn"], "section": user.get("section", ""),
        "event": body.event, "track": body.track,
        "date_from": body.date_from.isoformat(), "date_to": body.date_to.isoformat(),
        "late": body.date_from < today(),
        "courses": courses, "faculty_ids": list(dict.fromkeys(c["faculty_id"] for c in courses)),
        "hours_required": sum(c["hours"] for c in courses), "hours_logged": 0,
        "sdl": body.sdl, "status": "requested",
        "plan": "", "plan_by": "", "plan_due": None, "work": [], "returned": "", "feedback": "", "reviewed_by": "",
        "outcomes": [], "reflection": "",
        "timeline": [entry(user, "Request sent")],
        "created_at": at, "updated_at": at,
    }
    db.requests.insert_one(doc)
    notify(doc["faculty_ids"], f"{user['name']} sent a request: {body.event}", "/faculty")
    return out(doc)


@router.post("/{request_id}/withdraw")
def withdraw(request_id: str, user: dict = Depends(student_only)):
    doc = move(request_id, user, ["requested", "planned"], {"status": "withdrawn"}, "Withdrawn")
    notify(doc["faculty_ids"], f"{user['name']} withdrew {request_id}", "/faculty")
    return out(doc)


@router.post("/{request_id}/plan")
def prescribe(request_id: str, body: PlanIn, user: dict = Depends(staff_only)):
    due = body.due.isoformat() if body.due else None
    doc = move(
        request_id, user, ["requested"],
        {"status": "planned", "plan": body.plan, "plan_by": user["name"], "plan_due": due},
        "Academic plan prescribed",
    )
    notify([doc["student_id"]], f"Your plan for {doc['event']} is ready", "/student")
    return out(doc)


@router.post("/{request_id}/decline")
def decline(request_id: str, body: ReasonIn, user: dict = Depends(staff_only)):
    doc = move(
        request_id, user, ["requested"],
        {"status": "declined", "returned": body.reason, "reviewed_by": user["name"]}, "Declined", body.reason,
    )
    notify([doc["student_id"]], f"Your request for {doc['event']} was declined", "/student")
    return out(doc)


@router.post("/{request_id}/work")
def log_work(request_id: str, body: WorkIn, user: dict = Depends(student_only)):
    if body.date > today():
        raise HTTPException(422, "You can only log work you have already done.")
    row = {"id": secrets.token_hex(6), **body.model_dump(mode="json")}
    # Approved requests stay open for step 8, self-directed study after the event.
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
    short = doc["hours_required"] - doc["hours_logged"]
    if doc["status"] == "planned" and short > 0:
        raise HTTPException(409, f"Log {short:g} more hours before sending for review.")
    doc = move(request_id, user, ["planned"], {"status": "submitted", "returned": ""}, "Sent for review")
    notify(doc["faculty_ids"], f"{user['name']} sent work for review: {doc['event']}", "/faculty")
    return out(doc)


@router.post("/{request_id}/approve")
def approve(request_id: str, body: FeedbackIn, user: dict = Depends(staff_only)):
    doc = move(
        request_id, user, ["submitted"],
        {"status": "approved", "feedback": body.feedback, "reviewed_by": user["name"]}, "Approved", body.feedback,
    )
    notify([doc["student_id"]], f"{doc['event']} is approved. Map it to outcomes next.", "/student")
    return out(doc)


@router.post("/{request_id}/return")
def send_back(request_id: str, body: ReasonIn, user: dict = Depends(staff_only)):
    doc = move(
        request_id, user, ["submitted"],
        {"status": "planned", "returned": body.reason, "reviewed_by": user["name"]}, "Sent back", body.reason,
    )
    notify([doc["student_id"]], f"{doc['event']} was sent back with feedback", "/student")
    return out(doc)


@router.post("/{request_id}/report")
def report(request_id: str, body: ReportIn, user: dict = Depends(student_only)):
    doc = move(
        request_id, user, ["approved"], {"outcomes": body.outcomes, "reflection": body.reflection},
        "Outcome report submitted", ", ".join(body.outcomes),
    )
    notify(doc["faculty_ids"], f"{user['name']} submitted the outcome report for {doc['event']}", "/faculty")
    return out(doc)
