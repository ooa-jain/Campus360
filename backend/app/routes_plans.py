"""Plans for missed classes, to look at by teacher, by student and by forum."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends

from .config import today
from .db import db
from .directory import all_forums, brief, classes_of, events_of, forums_behind
from .reference import STATUSES
from .routes_classes import seen
from .routes_requests import submit_by
from .security import current_user, staff_only

router = APIRouter(prefix="/api/plans", tags=["plans"])
BACK = 180   # days: older events are left out, so the page stays quick


def visible(user: dict) -> dict:
    """A teacher sees the plans for their own subjects, and every plan of the class they are class teacher of."""
    if user["role"] == "admin":
        return {}
    if user["role"] == "student":
        return {"student_id": user["_id"]}
    own = [s["_id"] for s in db.users.find({"role": "student", "class_teacher_id": user["_id"]}, {"_id": 1})]
    return {"$or": [{"faculty_ids": user["_id"]}, {"student_id": {"$in": own}}]}


def for_forum(user: dict, since: str) -> dict:
    """A forum login is shared by a team. It learns who is coming and whether their classes are settled, and nothing about subjects or teachers."""
    forum = next(f for f in all_forums() if f["_id"] == user["_id"])
    events = events_of([forum], since)[forum["_id"]]
    rows: dict[tuple[str, str], dict] = {}
    for r in db.requests.find({"event_id": {"$in": [e["id"] for e in events]}, "status": {"$in": ["requested", "planned", "submitted", "approved"]}}).sort("date_from", 1):
        row = rows.setdefault((r["student_id"], r["event_id"]), {
            "id": f"{r['student_id']}:{r['event_id']}", "student_id": r["student_id"], "student_name": r["student_name"], "section": r.get("section") or "",
            "event": r["event"], "event_id": r["event_id"], "date_from": r["date_from"], "date_to": r["date_to"], "forum_ids": [forum["_id"]],
            "status": "planned", "status_label": "Classes are settled",
        })
        if r["status"] == "requested":
            row |= {"status": "requested", "status_label": "Waiting for a teacher"}
    return {"plans": list(rows.values()), "forums": [{**brief(forum), "events": [e for e in events if e["date_to"] >= today().isoformat()]}]}


@router.get("")
def plans(user: dict = Depends(current_user)):
    since = (today() - timedelta(days=BACK)).isoformat()
    if user["role"] == "forum":
        return for_forum(user, since)
    found = list(db.requests.find({"$and": [visible(user), {"date_to": {"$gte": since}, "status": {"$ne": "withdrawn"}}]}).sort("date_from", 1))
    forums, group = all_forums(), classes_of(r["student_id"] for r in found)
    behind, coming = forums_behind(forums, found), events_of(forums, private=user["role"] != "student")
    return {
        "plans": [{
            "id": r["_id"], **{k: r.get(k) or "" for k in ("student_id", "student_name", "usn", "section", "event", "event_id", "date_from", "date_to", "status")},
            "status_label": STATUSES[r["status"]], "subjects": [c["name"] for c in r["courses"]], "code": r["courses"][0]["code"],
            "teachers": [{"id": c["faculty_id"], "name": c["faculty_name"]} for c in r["courses"]],
            "hours_required": r["hours_required"], "hours_logged": r["hours_logged"], "submit_by": r["plan_due"] or submit_by(r["date_from"]),
            "days": max(len(c.get("days") or []) for c in r["courses"]) or (date.fromisoformat(r["date_to"]) - date.fromisoformat(r["date_from"])).days + 1,
            "forum_ids": behind[r["_id"]], "class_id": group.get(r["student_id"], "none"), "open": user["role"] != "faculty" or user["_id"] in r["faculty_ids"],
        } for r in found],
        "forums": [{**brief(f), "events": coming[f["_id"]]} for f in forums],
    }


@router.get("/going")
def going(user: dict = Depends(staff_only)):
    """Who takes part in what is coming up: sign-ups for forum events, and plans for events anywhere. One line for each student and event."""
    day = today().isoformat()
    mine = {s["_id"] for s in db.users.find({**seen(user), "active": True}, {"_id": 1})}
    events = {e["_id"]: e for e in db.events.find({"date_to": {"$gte": day}, "status": "open"})}
    rows: dict[tuple[str, str], dict] = {}
    for s in db.signups.find({"event_id": {"$in": list(events)}, "kind": {"$in": ["take_part", "volunteer"]}}):
        if s["student_id"] in mine:
            e = events[s["event_id"]]
            rows[s["student_id"], e["_id"]] = {
                "student_id": s["student_id"], "event": e["title"], "date_from": e["date_from"], "date_to": e["date_to"], "link": f"/events/{e['_id']}",
                "as": f"Volunteer: {s['job']}" if s["kind"] == "volunteer" else "Taking part",
            }
    for r in db.requests.find({"$and": [visible(user), {"date_to": {"$gte": day}, "status": {"$nin": ["declined", "withdrawn"]}}]}):
        rows.setdefault((r["student_id"], r.get("event_id") or f"{r['event']} {r['date_from']}"), {
            **{k: r[k] for k in ("student_id", "event", "date_from", "date_to")}, "link": "", "as": "Asked to go" if r["status"] == "requested" else "Going",
        })
    people = {s["_id"]: s for s in db.users.find({"_id": {"$in": list({student for student, _ in rows})}})}
    names = {c["_id"]: c["name"] for c in db.classes.find({}, {"name": 1})}
    return sorted(({
        **row, "id": f"{row['student_id']}:{key}", "name": s["name"], "usn": s.get("usn") or "", "class_id": s.get("class_id") or "none", "class_name": names.get(s.get("class_id"), ""),
    } for (_, key), row in rows.items() if (s := people.get(row["student_id"]))), key=lambda r: (r["date_from"], r["event"], r["name"]))
