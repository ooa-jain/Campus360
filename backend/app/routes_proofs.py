"""An event that is not on the calendar: the area chair and the program coordinator check the proof and sign. Only then do the teachers plan."""
from fastapi import APIRouter, Depends, HTTPException
from pymongo import ReturnDocument

from .config import now_iso
from .db import db
from .department import DUTIES
from .routes_profile import show
from .routes_requests import entry, notify, tell_teachers, waiting_for
from .schemas import AnswerIn
from .security import staff_only

router = APIRouter(prefix="/api/proofs", tags=["proofs"])


def mine(user: dict, doc: dict) -> list[str]:
    """What this person can still sign here. The academic office can stand in for anyone, so nothing gets stuck when somebody is on leave."""
    return [d for d in waiting_for(doc) if user["role"] == "admin" or d in user.get("duties", [])]


@router.get("")
def proofs(user: dict = Depends(staff_only)):
    if user["role"] != "admin" and not user.get("duties"):
        return []
    trips: dict[str, list[dict]] = {}
    for r in db.requests.find({"status": "requested", "checks": {"$nin": [None, {}]}}).sort("date_from", 1):
        if mine(user, r):
            trips.setdefault(r["trip"], []).append(r)
    return [{
        "trip": trip, **{k: rows[0][k] for k in ("student_name", "usn", "section", "event", "host", "link", "track", "date_from", "date_to", "time_from", "time_to", "invitation", "sdl")},
        "subjects": [c["name"] for r in rows for c in r["courses"]], "sign_as": [DUTIES[d] for d in mine(user, rows[0])],
        "signed": [{"duty": DUTIES[d], "by": c["by"]} for d, c in rows[0]["checks"].items() if c],
    } for trip, rows in trips.items()]


@router.get("/{trip}/picture")
def picture(trip: str, user: dict = Depends(staff_only)):
    if (user["role"] != "admin" and not user.get("duties")) or not db.requests.find_one({"trip": trip, "checks": {"$nin": [None, {}]}}, {"_id": 1}):
        raise HTTPException(404, "There is no picture here.")
    return show(f"trip:{trip}:invitation")


@router.post("/{trip}")
def answer(trip: str, body: AnswerIn, user: dict = Depends(staff_only)):
    docs = list(db.requests.find({"trip": trip, "status": "requested"}))
    duties = mine(user, docs[0]) if docs else []
    if not duties:
        raise HTTPException(409, "This proof was already answered, or the student took the request back.")
    first, ids = docs[0], [d["_id"] for d in docs]
    titles = " and ".join(DUTIES[d].lower() for d in duties)
    if not body.approve:
        if not body.reason:
            raise HTTPException(422, "Write why, so the student knows what to do.")
        db.requests.update_many({"_id": {"$in": ids}, "status": "requested"}, {
            "$set": {"status": "declined", "returned": body.reason, "reviewed_by": user["name"], "updated_at": now_iso()}, "$push": {"timeline": entry(user, "Proof not accepted", body.reason)},
        })
        notify([first["student_id"]], f"Your proof for {first['event']} was not accepted: {body.reason[:160]}", "/plans")
        return {"state": "declined"}
    signature = db.files.find_one({"_id": f"{user['_id']}:signature"})
    if not signature:
        raise HTTPException(409, "Upload your signature first.")
    at = now_iso()
    for d in duties:   # a copy stays with the request, so a new signature later does not change what was signed
        db.files.replace_one({"_id": f"trip:{trip}:{d}"}, {"_id": f"trip:{trip}:{d}", "data": signature["data"], "at": at}, upsert=True)
    change = {"$set": {**{f"checks.{d}": {"by": user["name"], "at": at} for d in duties}, "updated_at": at}, "$push": {"timeline": entry(user, f"Proof verified and signed as {titles}")}}
    # The last of the two to sign sees every signature here, and only that one tells the teachers.
    done = db.requests.find_one_and_update({"_id": ids[0], "status": "requested", **{f"checks.{d}": None for d in duties}}, change, return_document=ReturnDocument.AFTER)
    if not done:
        raise HTTPException(409, "This proof was already answered, or the student took the request back.")
    db.requests.update_many({"_id": {"$in": ids[1:]}, "status": "requested"}, change)
    if left := waiting_for(done):
        return {"state": "waiting", "for": [DUTIES[d] for d in left]}
    tell_teachers(list(db.requests.find({"_id": {"$in": ids}, "status": "requested"})))
    notify([first["student_id"]], f"Your proof for {first['event']} is verified. Your teachers can now plan.", "/plans")
    return {"state": "verified"}
