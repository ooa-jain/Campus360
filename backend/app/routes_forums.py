"""Campus forums. The academic office makes the login, the forum lists its team, and students say which forums they are in."""
import re

from fastapi import APIRouter, Depends, HTTPException
from pymongo import ReturnDocument

from . import mailer
from .accounts import add_account, study
from .config import now_iso
from .db import db
from .directory import all_forums, brief, events_of, is_plain, listed_role, rank, roles_in
from .reference import FORUM_COLORS
from .routes_calendar import usn_key
from .routes_requests import notify
from .schemas import ForumEditIn, ForumIn, JoinForumsIn, MemberEditIn, MemberIn
from .security import admin_only, current_user, forum_only, hash_password, mail_of, organiser_only, public_user, student_only

router = APIRouter(prefix="/api", tags=["forums"])


def get_forum(forum_id: str) -> dict:
    """A forum with its own login. The ones that are only in the office's lists cannot be joined here."""
    found = db.users.find_one({"_id": forum_id, "role": "forum", "active": True})
    if not found:
        raise HTTPException(404, "This forum was not found.")
    return found


def team(forums: list[dict], everyone: bool) -> dict[str, list[dict]]:
    """Who is in each forum. Department and semester come from the student's own record, so they stay up to date by themselves."""
    def entry(m: dict, s: dict, role: str, **more) -> dict:
        return {
            "id": m["_id"], "role": role, "status": "active", "name": s.get("name") or m.get("name", ""),
            "department": study(s) or m.get("department", ""), "semester": s.get("semester") or m.get("semester", ""),
            "section": s.get("section") or m.get("section") or "", "email": mail_of(s) if s else m.get("email", ""), "usn": s.get("usn") or m.get("usn") or "",
            "student_id": s.get("_id"), "linked": bool(s), "note": m.get("note", ""), "class_teacher": s.get("class_teacher_name") or "", "listed": False, **more,
        }

    teams: dict[str, list[dict]] = {f["_id"]: [] for f in forums}
    joined = list(db.members.find({"forum_id": {"$in": list(teams)}, **({} if everyone else {"status": "active"})}))
    listed = {group: f["_id"] for f in forums for group in f["groups"]}
    rows = list(db.memberships.find({"group": {"$in": list(listed)}}))
    students = {s["_id"]: s for s in db.users.find({"role": "student"} if rows else {"_id": {"$in": [m["student_id"] for m in joined if m["student_id"]]}})}
    by_usn = {key: s for s in students.values() if (key := usn_key(s.get("usn")))}
    for m in joined:
        teams[m["forum_id"]].append(entry(m, students.get(m["student_id"], {}), m["role"], status=m["status"]))
    for m in rows:
        people, s = teams[listed[m["group"]]], next((by_usn[k] for k in m["keys"] if k in by_usn), {})
        twin = s and next((p for p in people if p["student_id"] == s["_id"] and p["status"] == "active"), None)
        if not twin:
            people.append(entry(m, s, listed_role(m), listed=True))
        elif is_plain(twin["role"]):   # listed by the office with a role the forum has not given yet
            twin["role"] = listed_role(m)
    for people in teams.values():
        people.sort(key=lambda m: (rank(m["role"]), m["name"].lower()))
    return teams


def card(forum: dict, people: list[dict], events: int, mine: dict | None) -> dict:
    here = [m for m in people if m["status"] == "active"]
    return {
        **brief(forum), **{k: forum.get(k) or "" for k in ("tagline", "about", "contact", "link", "coordinator_name")}, "members": len(here), "events": events,
        # Names of the people in charge are for everyone. Contact details are not, and an entry's id can hold an email address.
        "leaders": [{k: m[k] for k in ("name", "role", "department", "semester")} for m in here if not is_plain(m["role"])], "mine": mine,
    }


def standing(forums: list[dict], user: dict) -> dict[str, dict]:
    """How a student stands with each forum: in it, still waiting for the class teacher, or declined."""
    if user["role"] != "student":
        return {}
    found = {m["forum_id"]: {"status": m["status"], "role": m["role"], "reason": m.get("reason", ""), "listed": False} for m in db.members.find({"student_id": user["_id"]})}
    # `listed`: only the office's list says so, so the student cannot leave it here.
    return found | {
        forum_id: {"status": "active", "role": " · ".join(who[user["_id"]]), "reason": "", "listed": found.get(forum_id, {}).get("status") != "active"}
        for forum_id, who in roles_in(forums, [user]).items() if who
    }


@router.get("/forums")
def forums(user: dict = Depends(current_user)):
    rows = all_forums()
    teams, events, mine = team(rows, False), events_of(rows, private=False), standing(rows, user)
    return [card(f, teams[f["_id"]], len(events[f["_id"]]), mine.get(f["_id"])) for f in rows]


@router.get("/forums/{forum_id}")
def forum(forum_id: str, user: dict = Depends(current_user)):
    found = next((f for f in all_forums() if f["_id"] == forum_id), None)
    if not found:
        raise HTTPException(404, "This forum was not found.")
    # The full list with contact details is for the forum itself and for staff.
    inside = user["_id"] == forum_id or user["role"] in ("faculty", "admin")
    mine = standing([found], user).get(forum_id)
    people = team([found], inside)[forum_id]
    events = events_of([found], private=inside or bool(mine and mine["status"] == "active"))[forum_id]
    return {**card(found, people, len(events), mine), "team": people if inside else None, "coming": events}


# ---- students: which forums are you in? ----


@router.post("/forums/join")
def join(body: JoinForumsIn, user: dict = Depends(student_only)):
    """The class teacher confirms it. Without a class teacher, the academic office does."""
    asked = []
    for forum_id, role in {f.forum_id: f.role for f in body.forums}.items():
        found, key = get_forum(forum_id), f"{forum_id}:{user['_id']}"
        old = db.members.find_one({"_id": key})
        if old and old["status"] in ("active", "requested"):
            continue
        db.members.replace_one({"_id": key}, {
            "_id": key, "forum_id": forum_id, "student_id": user["_id"], "role": role, "status": "requested",
            "note": body.note, "source": "student", "asked_at": now_iso(),
        }, upsert=True)
        asked.append(found["name"] if role == "Member" else f"{found['name']} ({role})")
    db.users.update_one({"_id": user["_id"]}, {"$set": {"forums_asked": True}})
    if asked:
        teacher = user.get("class_teacher_id")
        to = [teacher] if teacher else [a["_id"] for a in db.users.find({"role": "admin", "active": True}, {"_id": 1})]
        notify(to, f"{user['name']} says they are in {' and '.join(asked)}. Please confirm.", "/classes")
        mailer.write_to(
            list(db.users.find({"_id": {"$in": to}, "active": True})), f"Please confirm: {user['name']} is in a forum",
            [f"{user['name']} ({user.get('usn') or 'no register number'}) says they are in:", *(f"- {a}" for a in asked)], "/classes",
        )
    return {"asked": asked, "teacher": user.get("class_teacher_name") or "the academic office"}


@router.put("/forums/asked")
def no_forum(user: dict = Depends(student_only)):
    """The student has seen the question, so it does not come up again by itself."""
    db.users.update_one({"_id": user["_id"]}, {"$set": {"forums_asked": True}})
    return {"ok": True}


@router.delete("/forums/{forum_id}/join", status_code=204)
def leave(forum_id: str, user: dict = Depends(student_only)):
    gone = db.members.find_one_and_delete({"_id": f"{forum_id}:{user['_id']}"})
    if not gone:
        raise HTTPException(404, "You are not in this forum.")
    if gone["status"] == "active":
        notify([forum_id], f"{user['name']} left the forum", "/team")


# ---- the forum's own desk ----


@router.get("/forum/find")
def find_student(q: str, user: dict = Depends(organiser_only)):
    """Finds students by part of a name, or by the whole email, username or register number. Contact details are not shown."""
    q = " ".join(q.split())[:80]
    if len(q) < 3:
        return []
    exact = [{"email": q.lower()}, {"username": q.lower()}, {"usn": q.upper()}]
    found = db.users.find({"role": "student", "active": True, "$or": [{"name": {"$regex": re.escape(q), "$options": "i"}}, *exact]}).sort("name", 1).limit(8)
    return [{
        "id": s["_id"], "name": s["name"], "department": study(s), "semester": s.get("semester") or "", "section": s.get("section") or "",
        "member": bool(db.members.find_one({"_id": f"{user['_id']}:{s['_id']}", "status": "active"}, {"_id": 1})),
    } for s in found]


@router.post("/forum/members", status_code=201)
def add_member(body: MemberIn, user: dict = Depends(forum_only)):
    """Adds someone to the team. A student who is not in the portal yet is linked by email or register number as soon as their class is uploaded."""
    who = {"_id": body.student_id} if body.student_id else {"$or": [{"email": body.email or "-"}, {"usn": body.usn or "-"}]}
    student = db.users.find_one({**who, "role": "student", "active": True})
    if body.student_id and not student:
        raise HTTPException(404, "This student was not found.")
    key = f"{user['_id']}:{student['_id'] if student else body.email or body.usn}"
    old = db.members.find_one({"_id": key})
    if old and old["status"] == "active":
        raise HTTPException(409, f"{student['name'] if student else body.name} is already on your team as {old['role']}.")
    entry = {"_id": key, "forum_id": user["_id"], "student_id": student["_id"] if student else None, "role": body.role, "status": "active", "source": "forum", "added_at": now_iso()}
    if not student:
        entry |= {"name": body.name, "email": body.email or "", "usn": body.usn or "", "department": body.department, "semester": body.semester}
    db.members.replace_one({"_id": key}, entry, upsert=True)
    if student:
        notify([student["_id"]], f"{user['name']} added you to its team as {body.role}", "/forums")
    return {"linked": bool(student), "name": student["name"] if student else body.name}


@router.patch("/forum/members/{member_id}")
def change_role(member_id: str, body: MemberEditIn, user: dict = Depends(forum_only)):
    done = db.members.find_one_and_update(
        {"_id": member_id, "forum_id": user["_id"], "status": "active"}, {"$set": {"role": body.role}}, return_document=ReturnDocument.AFTER,
    )
    if not done:
        raise HTTPException(404, "This person is not on your team.")
    if done["student_id"]:
        notify([done["student_id"]], f"Your role in {user['name']} is now {body.role}", "/forums")
    return {"ok": True}


@router.delete("/forum/members/{member_id}", status_code=204)
def remove_member(member_id: str, user: dict = Depends(forum_only)):
    gone = db.members.find_one_and_delete({"_id": member_id, "forum_id": user["_id"], "status": "active"})
    if not gone:
        raise HTTPException(404, "This person is not on your team.")
    if gone["student_id"]:
        notify([gone["student_id"]], f"{user['name']} took you off its team", "/forums")


# ---- the academic office ----


def coordinator(faculty_id: str) -> dict:
    if not faculty_id:
        return {"coordinator_id": None, "coordinator_name": ""}
    found = db.users.find_one({"_id": faculty_id, "role": "faculty", "active": True})
    if not found:
        raise HTTPException(422, "Pick an active faculty member as coordinator.")
    return {"coordinator_id": faculty_id, "coordinator_name": found["name"]}


@router.get("/admin/forums")
def forum_logins(user: dict = Depends(admin_only)):
    rows = [{**f, "groups": []} for f in db.users.find({"role": "forum"}).sort("name", 1)]
    names = {f["_id"]: f["groups"] for f in all_forums()}
    teams = team([{**f, "groups": names.get(f["_id"], [])} for f in rows], False)
    return [{**public_user(f), "coordinator_id": f.get("coordinator_id") or "", "members": len(teams[f["_id"]]), "signed_in": bool(f.get("signed_in_at"))} for f in rows]


@router.post("/admin/forums", status_code=201)
def make_forum(body: ForumIn, user: dict = Depends(admin_only)):
    details = {
        "role": "forum", "name": body.name, "username": body.username, "created_at": now_iso(), **coordinator(body.coordinator_id),
        # Every account needs its own value here, and a forum has no email address, so it holds the username. No real address looks like one.
        "email": body.username, "color": FORUM_COLORS[db.users.count_documents({"role": "forum"}) % len(FORUM_COLORS)],
    }
    if db.users.find_one({"username": body.username}, {"_id": 1}):
        raise HTTPException(409, f"The username {body.username} is taken. Choose another one.")
    made = add_account(details, (body.password, hash_password(body.password)) if body.password else None)
    if body.coordinator_id:
        notify([body.coordinator_id], f"You are the faculty coordinator of {body.name}", f"/forums/{made['id']}")
    return made


@router.put("/admin/forums/{forum_id}")
def edit_forum(forum_id: str, body: ForumEditIn, user: dict = Depends(admin_only)):
    done = db.users.find_one_and_update({"_id": forum_id, "role": "forum"}, {"$set": {"name": body.name, **coordinator(body.coordinator_id)}})
    if not done:
        raise HTTPException(404, "This forum was not found.")
    db.events.update_many({"forum_id": forum_id}, {"$set": {"organiser": body.name}})
    if body.coordinator_id and body.coordinator_id != done.get("coordinator_id"):
        notify([body.coordinator_id], f"You are the faculty coordinator of {body.name}", f"/forums/{forum_id}")
    return {"ok": True}
