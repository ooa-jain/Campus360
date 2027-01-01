import smtplib
from dataclasses import replace
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import ValidationError

from . import mail_settings, mailer
from .accounts import create_user, first_error, login_sheet, renew
from .config import settings, today
from .db import db, in_memory, is_sample
from .department import is_for, setup, teachers_of
from .mail_settings import Way
from .reference import EVENT_KINDS, FORUM_COLORS, FORUM_ROLES, LATER_TRACKS, OUTCOMES, PILLARS, RECOGNITIONS, SEMESTERS, STATUSES, STEPS, TRACKS, semester_of
from .routes_calendar import remind
from .routes_classes import find_class, in_class
from .routes_events import remind_events
from .routes_register import last_friday
from .routes_requests import COURSE_KEYS, remind_work
from .schemas import ActiveIn, CourseIn, MailSettingsIn, MailTestIn, UserIn, UsersIn
from .security import academic, admin_only, current_user, public_user, staff_only

router = APIRouter(prefix="/api")


def course_out(c: dict) -> dict:
    return {"code": c["_id"], **{k: c[k] for k in COURSE_KEYS}, "semester": c.get("semester", ""), "elective": c.get("elective", False)}


@router.get("/meta", tags=["public"])
def meta():
    return {
        "steps": STEPS, "tracks": TRACKS, "outcomes": OUTCOMES, "pillars": PILLARS, "statuses": STATUSES,
        "recognitions": RECOGNITIONS, "demo": is_sample(), "in_memory": in_memory, "today": today().isoformat(),
        "event_kinds": EVENT_KINDS, "forum_roles": FORUM_ROLES, "forum_colors": FORUM_COLORS, "semesters": SEMESTERS, "specializations": setup()["specializations"],
        "mail": mailer.is_on() and not is_sample(),   # can students get codes and logins by email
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
def courses(user: dict = Depends(academic)):
    """`mine` marks the subjects of a student's own semester, and those without one. The page shows these first."""
    found = list(db.courses.find().sort("_id", 1))
    if user["role"] != "student":
        return [{**course_out(c), "mine": True} for c in found]
    now, rows = semester_of(user.get("semester") or ""), list(db.teaching.find())
    people = {u["_id"]: u["name"] for u in db.users.find({"role": "faculty", "active": True}, {"name": 1})}
    taught = {r["code"] for r in rows if is_for(r, user) and r["section"]}   # the faculty mapping of their own section, if there is one
    made = []
    for c in found:
        who = teachers_of(c, user, rows, people)
        mine = c["_id"] in taught or c.get("elective", False) if taught else True
        made.append({**course_out(c), "faculty_id": who[0]["id"], "faculty_name": " and ".join(t["name"] for t in who), "mine": mine and (not now or c.get("semester", "") in ("", now))})
    return made


@router.get("/notifications", tags=["notifications"])
def notifications(user: dict = Depends(current_user)):
    for look in (remind, remind_events, remind_work):   # each says something once, when it is time
        look(user)
    rows = db.notifications.find({"user_id": user["_id"]}).sort("at", -1).limit(30)
    return [{"id": r["_id"], **{k: r[k] for k in ("text", "link", "read", "at")}} for r in rows]


@router.post("/notifications/read", status_code=204, tags=["notifications"])
def mark_read(user: dict = Depends(current_user)):
    db.notifications.update_many({"user_id": user["_id"], "read": False}, {"$set": {"read": True}})


@router.get("/analytics", tags=["analytics"])
def analytics(class_id: str = "", user: dict = Depends(staff_only)):
    """The whole programme, or one class on its own."""
    who = in_class(find_class(user, class_id)) if class_id else {"role": "student"}
    asked = {"student_id": {"$in": [s["_id"] for s in db.users.find(who, {"_id": 1})]}} if class_id else {}

    def group(field: str) -> dict:
        return {r["_id"]: r["n"] for r in db.requests.aggregate([{"$match": asked}, {"$group": {"_id": f"${field}", "n": {"$sum": 1}}}])}

    status, track = group("status"), group("track")
    month_hours: dict[str, float] = {}
    for d in db.requests.find(asked, {"work": 1}):
        for w in d["work"]:
            month = w["date"][:7]
            month_hours[month] = month_hours.get(month, 0) + w["hours"]
    po = {r["_id"]: r["n"] for r in db.requests.aggregate([
        {"$match": asked}, {"$unwind": "$outcomes"}, {"$group": {"_id": "$outcomes", "n": {"$sum": 1}}},
    ])}

    students = [s["_id"] for s in db.users.find({**who, "active": True}, {"_id": 1})]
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
        "tracks": [{"label": t, "value": track.get(t, 0)} for t in TRACKS + [x for x in LATER_TRACKS if track.get(x)]],   # an older request still counts
        "hours": [{"label": m, "value": round(h, 1)} for m, h in sorted(month_hours.items())][-12:],
        "outcomes": [{"label": f"{k} {v}", "value": po.get(k, 0)} for k, v in OUTCOMES.items()],
        # None marks a week with no records at all, so it is drawn as a gap and not as 0%.
        "compliance": [{"label": w, "value": round(100 * ticks[w] / (4 * n)) if w in ticks and n else None} for w in weeks],
        "pillars": [{"label": v, "value": round(100 * pillar_ticks[k] / n) if n else 0} for k, v in PILLARS.items()],
        "latest_week": weeks[-1],
        "recognitions": db.recognitions.count_documents(asked),
    }


# ---- administration ----


@router.get("/admin/users", tags=["admin"])
def users(user: dict = Depends(admin_only)):
    # Forum logins belong to a team and not to a person, so they have their own list.
    return [public_user(u) for u in db.users.find({"role": {"$ne": "forum"}}).sort([("role", 1), ("name", 1)])]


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
    students = [c for c in created if c["username"]]   # only students get a username
    return {"created": created, "errors": errors, "file": login_sheet(students) if students else ""}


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
    person = db.users.find_one({"_id": user_id})
    if not person:
        raise HTTPException(404, "User not found.")
    return renew([person])[0]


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


@router.get("/admin/mail", tags=["admin"])
def mail_status(user: dict = Depends(admin_only)):
    """Everything but the key or password."""
    way = Way("off") if is_sample() else mail_settings.current()
    return {
        "on": way.way != "off", "way": way.way, "url": way.url, "host": way.host, "port": way.port, "user": way.user, "sender": way.sender,
        "has_secret": bool(way.secret), "where": way.where, "sample": is_sample(),
    }


def mail_trouble(e: Exception, script: bool) -> HTTPException:
    if isinstance(e, smtplib.SMTPAuthenticationError):
        return HTTPException(409, "The script refused the key. Run setup in the script again and copy the key from the log." if script else "The mail server refused the login or password. Gmail needs an app password.")
    if script and isinstance(e, smtplib.SMTPServerDisconnected):
        return HTTPException(409, "The daily limit of the Google account is reached. Try again tomorrow.")
    if script:
        return HTTPException(409, f"The script did not answer as it should ({type(e).__name__}). In the script, Deploy must say Execute as: Me, and Who has access: Anyone.")
    return HTTPException(409, f"The mail server cannot be used ({type(e).__name__}). Check its name and the port.")


@router.put("/admin/mail", tags=["admin"])
def save_mail(body: MailSettingsIn, user: dict = Depends(admin_only)):
    """Tries the new settings first. When they do not work, the present ones stay."""
    if is_sample():
        raise HTTPException(409, "Sample data cannot change the email settings.")
    left = None
    if body.way == "server":
        mail_settings.forget()
    elif body.way == "off":
        mail_settings.keep(Way("off"), user["_id"])
    else:
        new = Way(body.way, url=body.url, secret=body.secret) if body.way == "script" else Way("smtp", host=body.host, port=body.port, user=body.user, sender=body.sender, secret=body.secret)
        if not new.secret:
            # The present key or password is only used again at the same place. Otherwise it could be sent to a stranger.
            old = mail_settings.current()
            if (old.way, old.url, old.host, old.port, old.user) != (new.way, new.url, new.host, new.port, new.user) or not old.secret:
                raise HTTPException(422, "Type the key of the script." if body.way == "script" else "Type the password of the mail account.")
            new = replace(new, secret=old.secret)
        try:
            left = mailer.check(new)
        except (OSError, smtplib.SMTPException, ValueError) as e:
            raise mail_trouble(e, body.way == "script") from None
        mail_settings.keep(new, user["_id"])
    return {**mail_status(user), "left": left}


@router.post("/admin/mail/test", tags=["admin"])
def mail_test(body: MailTestIn, user: dict = Depends(admin_only)):
    """Sends one email now and says what went wrong, if something did."""
    if is_sample() or not mailer.is_on():
        raise HTTPException(409, "Email is not set up yet.")
    try:
        mailer.deliver(body.to, "Campus360 can send email", "This is a test. Teachers will get an email like this when a student sends a request.")
    except (OSError, smtplib.SMTPException) as e:
        raise mail_trouble(e, mailer.by_script()) from None
    return {"ok": True}
