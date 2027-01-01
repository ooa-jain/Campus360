"""What people tell the portal about themselves, under My account."""
import base64
import binascii
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pymongo.errors import DuplicateKeyError

from .config import now_iso
from .db import db
from .directory import all_forums, name_of
from .schemas import ForumProfileIn, PictureIn, StaffProfileIn, StudentProfileIn
from .security import current_user, forum_only, public_user, staff_only, student_only

router = APIRouter(prefix="/api", tags=["profile"])
Kind = Literal["photo", "id_card", "signature"]
LARGEST = {"photo": 600_000, "id_card": 2_500_000, "signature": 400_000}


def jpeg(body: PictureIn, largest: int) -> bytes:
    try:
        data = base64.b64decode(body.image, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, "This picture could not be read.")
    if not data.startswith(b"\xff\xd8\xff"):
        raise HTTPException(422, "Choose a JPG or PNG picture.")
    if len(data) > largest:
        raise HTTPException(413, "This picture is too large.")
    return data


def show(file_id: str) -> Response:
    found = db.files.find_one({"_id": file_id})
    if not found:
        raise HTTPException(404, "There is no picture here.")
    return Response(bytes(found["data"]), media_type="image/jpeg", headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})


def _save(user: dict, changes: dict) -> dict:
    try:
        db.users.update_one({"_id": user["_id"]}, {"$set": changes})
    except DuplicateKeyError:
        raise HTTPException(409, "Another student already has this register number (USN). Check it, or ask the academic office.")
    return public_user(db.users.find_one({"_id": user["_id"]}))


@router.put("/profile/student")
def save_student(body: StudentProfileIn, user: dict = Depends(student_only)):
    return _save(user, body.model_dump(exclude_unset=True))


@router.put("/profile/forum")
def save_forum(body: ForumProfileIn, user: dict = Depends(forum_only)):
    changes = body.model_dump(exclude_none=True)
    if (name := body.name) and name != user["name"]:
        # The same name is the same forum everywhere, so a new name must not land on another forum or on a list of the office.
        others = {name_of(f["name"]) for f in all_forums() if f["_id"] != user["_id"]}
        listed = {name_of(g) for g in db.memberships.distinct("group")}
        if name_of(name) in others | listed:
            raise HTTPException(409, "Another forum or committee already has this name.")
        if name_of(user["name"]) in listed:
            raise HTTPException(409, "The academic office has a member list under your present name. Ask the office to change the name.")
        db.events.update_many({"forum_id": user["_id"]}, {"$set": {"organiser": name}})
    return _save(user, changes)


@router.put("/profile/staff")
def save_staff(body: StaffProfileIn, user: dict = Depends(staff_only)):
    saved = _save(user, body.model_dump())
    # Courses, students and forums keep a copy of the teacher's name for lists.
    db.courses.update_many({"faculty_id": user["_id"]}, {"$set": {"faculty_name": body.name}})
    db.classes.update_many({"teacher_id": user["_id"]}, {"$set": {"teacher_name": body.name}})
    db.users.update_many({"class_teacher_id": user["_id"]}, {"$set": {"class_teacher_name": body.name}})
    db.users.update_many({"coordinator_id": user["_id"]}, {"$set": {"coordinator_name": body.name}})
    return saved


@router.put("/profile/guide-seen")
def guide_seen(user: dict = Depends(current_user)):
    return _save(user, {"guide_seen": True})


@router.put("/profile/{kind}")
def save_picture(kind: Kind, body: PictureIn, user: dict = Depends(current_user)):
    """The website shrinks every picture and turns it into a JPEG first, which also removes hidden details such as the place it was taken."""
    if kind == "id_card" and user["role"] != "student":
        raise HTTPException(403, "Only students upload an ID card.")
    if kind == "signature" and user["role"] not in ("faculty", "admin"):
        raise HTTPException(403, "Only faculty and the academic office upload a signature.")
    data = jpeg(body, LARGEST[kind])
    at = now_iso()
    db.files.replace_one({"_id": f"{user['_id']}:{kind}"}, {"_id": f"{user['_id']}:{kind}", "data": data, "at": at}, upsert=True)
    return _save(user, {kind: at})


@router.delete("/profile/{kind}")
def remove_picture(kind: Kind, user: dict = Depends(current_user)):
    db.files.delete_one({"_id": f"{user['_id']}:{kind}"})
    return _save(user, {kind: None})


@router.get("/people/{user_id}/{kind}")
def picture(user_id: str, kind: Kind, user: dict = Depends(current_user)):
    """Photos: the person and staff. ID cards: the student and the academic office only. A signature: nobody but its owner, except on what was signed. Forum logos: everyone who is signed in."""
    allowed = user_id == user["_id"] or (kind != "signature" and user["role"] == "admin") or (kind == "photo" and user["role"] == "faculty")
    if not allowed and not (kind == "photo" and db.users.find_one({"_id": user_id, "role": "forum"}, {"_id": 1})):
        raise HTTPException(404, "There is no picture here.")
    return show(f"{user_id}:{kind}")
