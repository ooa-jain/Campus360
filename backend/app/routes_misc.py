import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import ValidationError
from pymongo.errors import DuplicateKeyError

from .config import settings, today
from .db import db, in_memory, is_sample
from .reference import OUTCOMES, PILLARS, RECOGNITIONS, STATUSES, STEPS, TRACKS
from .routes_calendar import remind
from .routes_register import last_friday
from .routes_requests import COURSE_KEYS, remind_work
from .schemas import ActiveIn, CourseIn, UserIn, UsersIn
from .security import admin_only, current_user, hash_password, public_user, staff_only

router = APIRouter(prefix="/api")


def course_out(c: dict) -> dict:
    return {"code": c["_id"], **{k: c[k] for k in COURSE_KEYS}}


@router.get("/meta", tags=["public"])
def meta():
    return {
        "steps": STEPS, "tracks": TRACKS, "outcomes": OUTCOMES, "pillars": PILLARS, "statuses": STATUSES,
        "recognitions": RECOGNITIONS, "demo": is_sample(), "in_memory": in_memory, "today": today().isoformat(),
    }


@router.get("/public/stats", tags=["public"])
def public_stats():
    hours = list(db.requests.aggregate([{"$group": {"_id": None, "h": {"$sum": "$hours_logged"}}}]))
    return {
        "requests": db.requests.count_documents({"status": {"$nin": ["withdrawn", "declined"]}}),
        "approved": db.requests.count_documents({"status": "approved"}),
        "hours": round(hours[0]["h"]) if hours else 0,
        "recognitions": db.recognitions.count_documents({}),
    }


@router.get("/courses", tags=["courses"])
def courses(user: dict = Depends(current_user)):
    return [course_out(c) for c in db.courses.find().sort("_id", 1)]


@router.get("/notifications", tags=["notifications"])
def notifications(user: dict = Depends(current_user)):
    remind(user)
    remind_work(user)
    rows = db.notifications.find({"user_id": user["_id"]}).sort("at", -1).limit(30)
    return [{"id": r["_id"], **{k: r[k] for k in ("text", "link", "read", "at")}} for r in rows]


@router.post("/notifications/read", status_code=204, tags=["notifications"])
def mark_read(user: dict = Depends(current_user)):
    db.notifications.update_many({"user_id": user["_id"], "read": False}, {"$set": {"read": True}})


@router.get("/analytics", tags=["analytics"])
def analytics(user: dict = Depends(staff_only)):
    def group(field: str) -> dict:
        return {r["_id"]: r["n"] for r in db.requests.aggregate([{"$group": {"_id": f"${field}", "n": {"$sum": 1}}}])}

    status, track = group("status"), group("track")
    month_hours: dict[str, float] = {}
    for d in db.requests.find({}, {"work": 1}):
        for w in d["work"]:
            month = w["date"][:7]
            month_hours[month] = month_hours.get(month, 0) + w["hours"]
    po = {r["_id"]: r["n"] for r in db.requests.aggregate([
        {"$unwind": "$outcomes"}, {"$group": {"_id": "$outcomes", "n": {"$sum": 1}}},
    ])}

    students = [s["_id"] for s in db.users.find({"role": "student", "active": True}, {"_id": 1})]
    latest = last_friday(today())
    weeks = [(latest - timedelta(days=7 * i)).isoformat() for i in range(7, -1, -1)]
    ticks: dict[str, int] = {}
    pillar_ticks = dict.fromkeys(PILLARS, 0)
    for c in db.checks.find({"week": {"$in": weeks}, "student_id": {"$in": students}}):
        done = [p for p in PILLARS if c["pillars"].get(p)]
        ticks[c["week"]] = ticks.get(c["week"], 0) + len(done)
        if c["week"] == weeks[-1]:
            for p in done:
                pillar_ticks[p] += 1
    n = len(students)
    return {
        "students": n,
        "needs_action": status.get("requested", 0) + status.get("submitted", 0),
        "status": [{"label": v, "value": status.get(k, 0)} for k, v in STATUSES.items()],
        "tracks": [{"label": t, "value": track.get(t, 0)} for t in TRACKS],
        "hours": [{"label": m, "value": round(h, 1)} for m, h in sorted(month_hours.items())][-12:],
        "outcomes": [{"label": f"{k} {v}", "value": po.get(k, 0)} for k, v in OUTCOMES.items()],
        # None marks a week with no records at all, so it is drawn as a gap and not as 0%.
        "compliance": [{"label": w, "value": round(100 * ticks[w] / (4 * n)) if w in ticks and n else None} for w in weeks],
        "pillars": [{"label": v, "value": round(100 * pillar_ticks[k] / n) if n else 0} for k, v in PILLARS.items()],
        "latest_week": weeks[-1],
        "recognitions": db.recognitions.count_documents({}),
    }


# ---- administration ----


@router.get("/admin/users", tags=["admin"])
def users(user: dict = Depends(admin_only)):
    return [public_user(u) for u in db.users.find().sort([("role", 1), ("name", 1)])]


def create_user(body: UserIn) -> dict:
    password = secrets.token_urlsafe(9)
    doc = {
        "_id": secrets.token_hex(12), **body.model_dump(exclude_none=True), "password": hash_password(password),
        "active": True, "must_change_password": True, "token_version": 0,
    }
    try:
        db.users.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(409, f"{body.email} or its register number already has an account.")
    return {"name": body.name, "email": body.email, "temporary_password": password}


def first_error(e: Exception) -> str:
    if not isinstance(e, ValidationError):
        return "This line could not be read."
    first = e.errors()[0]
    field = {"usn": "register number"}.get(str(first["loc"][0]), str(first["loc"][0])) if first["loc"] else ""
    if first["type"] == "string_pattern_mismatch":
        return f"The {field} is not in the right format."
    if first["type"] in ("missing", "string_too_short"):
        return f"The {field} is missing or too short."
    return f"{field} {first['msg'].removeprefix('Value error, ')}".strip()


@router.post("/admin/users", status_code=201, tags=["admin"])
def add_users(body: UsersIn, user: dict = Depends(admin_only)):
    """Add one or many people. Temporary passwords are returned once and never stored in plain text."""
    created, errors = [], []
    for i, row in enumerate(body.users, 1):
        try:
            created.append(create_user(UserIn(**row)))
        except HTTPException as e:
            errors.append({"row": i, "error": e.detail})
        except (ValidationError, TypeError) as e:
            errors.append({"row": i, "error": first_error(e)})
    return {"created": created, "errors": errors}


@router.patch("/admin/users/{user_id}", tags=["admin"])
def set_active(user_id: str, body: ActiveIn, user: dict = Depends(admin_only)):
    if user_id == user["_id"]:
        raise HTTPException(409, "You cannot switch off your own account.")
    done = db.users.update_one({"_id": user_id}, {"$set": {"active": body.active}, "$inc": {"token_version": 1}})
    if not done.matched_count:
        raise HTTPException(404, "User not found.")
    return public_user(db.users.find_one({"_id": user_id}))


@router.post("/admin/users/{user_id}/reset-password", tags=["admin"])
def reset_password(user_id: str, user: dict = Depends(admin_only)):
    password = secrets.token_urlsafe(9)
    done = db.users.update_one(
        {"_id": user_id},
        {"$set": {"password": hash_password(password), "must_change_password": True}, "$inc": {"token_version": 1}},
    )
    if not done.matched_count:
        raise HTTPException(404, "User not found.")
    return {"temporary_password": password}


@router.put("/admin/courses", tags=["admin"])
def save_course(body: CourseIn, user: dict = Depends(admin_only)):
    lead = db.users.find_one({"_id": body.faculty_id, "role": "faculty", "active": True})
    if not lead:
        raise HTTPException(422, "Pick an active faculty member as course in-charge.")
    data = body.model_dump(exclude={"code"})
    db.courses.update_one({"_id": body.code}, {"$set": {**data, "faculty_name": lead["name"]}}, upsert=True)
    return course_out(db.courses.find_one({"_id": body.code}))


@router.delete("/admin/courses/{code}", status_code=204, tags=["admin"])
def delete_course(code: str, user: dict = Depends(admin_only)):
    # Past requests keep their own copy of the course details.
    db.courses.delete_one({"_id": code})


@router.post("/admin/reset-demo", tags=["admin"])
def reset_demo(user: dict = Depends(admin_only)):
    from .seed import seed_demo

    if not settings.demo_mode:
        raise HTTPException(404, "Not available.")
    if db.users.find_one({"demo": {"$ne": True}}):
        raise HTTPException(409, "Real accounts exist in this database, so it will not be wiped.")
    seed_demo(wipe=True)
    return {"ok": True}
