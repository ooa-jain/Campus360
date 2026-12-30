"""A teacher's classes: add one from an uploaded list, hand out the sign-ins, and see which forums the class works in."""
import base64
import secrets
from collections import Counter
from datetime import timedelta
from typing import NamedTuple

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import ValidationError
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from . import classlist, mailer, sheets
from .accounts import add_account, first_error, fresh_passwords, login_sheet, renew, step_apart
from .config import academic_year, now_iso, today
from .db import db, visit
from .directory import all_forums, brief, events_of, roles_in
from .reference import SEMESTERS, year_of
from .routes_calendar import usn_key
from .routes_requests import notify
from .schemas import AnswerIn, ClassEditIn, ClassRow, LoginsIn, NewClassIn, RowsIn, SheetIn, StudentEditIn
from .security import has_signed_in, mail_of, staff_only

router = APIRouter(prefix="/api", tags=["classes"])
DETAILS = ("degree", "specialization", "class_name", "section", "semester", "department")
LOOSE = {"_id": "none", "name": "Not in a class yet", "teacher_id": None, "teacher_name": "", "also": []}   # only the academic office sees these students


# ---- who may see and change what ----


def looks_after(user: dict, group: dict) -> bool:
    """The class teacher and the academic office change a class. Other teachers who handle it can only look."""
    return user["role"] == "admin" or group["teacher_id"] == user["_id"]


def find_class(user: dict, class_id: str, change: bool = False) -> dict:
    group = LOOSE if class_id == "none" and user["role"] == "admin" else db.classes.find_one({"_id": class_id})
    if not group or not (looks_after(user, group) or user["_id"] in group["also"]):
        raise HTTPException(404, "This class is not one of yours.")
    if change and not looks_after(user, group):
        raise HTTPException(403, f"Only the class teacher, {group['teacher_name'] or 'or the academic office'}, can change this class.")
    return group


def own(user: dict) -> dict:
    """The students this person looks after: a class teacher's own, or everyone for the academic office."""
    return {"role": "student", **({} if user["role"] == "admin" else {"class_teacher_id": user["_id"]})}


def seen(user: dict) -> dict:
    """The students in every class this person handles."""
    if user["role"] == "admin":
        return {"role": "student"}
    handled = [c["_id"] for c in db.classes.find({"$or": [{"teacher_id": user["_id"]}, {"also": user["_id"]}]}, {"_id": 1})]
    return {"role": "student", "class_id": {"$in": handled}}


def in_class(group: dict) -> dict:
    return {"role": "student", "class_id": None if group is LOOSE else group["_id"]}   # None also finds students with no class at all


def my_student(user: dict, student_id: str, change: bool = False) -> dict:
    found = db.users.find_one({"$and": [{"_id": student_id}, own(user) if change else seen(user)]})
    if not found:
        raise HTTPException(404, "This student is not in your class.")
    return found


def teacher_named(user: dict, chosen: str) -> dict:
    if user["role"] == "faculty":
        return {"teacher_id": user["_id"], "teacher_name": user["name"]}
    found = chosen and db.users.find_one({"_id": chosen, "role": "faculty", "active": True})
    if chosen and not found:
        raise HTTPException(422, "Pick an active faculty member as class teacher.")
    return {"teacher_id": found["_id"] if found else None, "teacher_name": found["name"] if found else ""}


def placed(group: dict | None) -> dict:
    """What a student's own record says about the class."""
    return {"class_id": group and group["_id"], "class_teacher_id": group and group["teacher_id"], "class_teacher_name": group["teacher_name"] if group else ""}


# ---- the classes ----


def class_out(group: dict, user: dict, count: Counter) -> dict:
    return {
        "id": group["_id"], **{k: group.get(k) or "" for k in ("name", "teacher_id", "teacher_name", *DETAILS)},
        "mine": looks_after(user, group) or user["_id"] in group["also"], "change": looks_after(user, group) and group is not LOOSE,
        "students": count["students"], "signed_in": count["signed_in"], "asked": count["asked"],
    }


def counts() -> dict[str, Counter]:
    asked = Counter(m["student_id"] for m in db.members.find({"status": "requested"}, {"student_id": 1}))
    found: dict[str, Counter] = {}
    for s in db.users.find({"role": "student"}, {"class_id": 1, "must_change_password": 1, "signed_in_at": 1}):
        count = found.setdefault(s.get("class_id") or "none", Counter())
        count.update(students=1, signed_in=has_signed_in(s), asked=asked[s["_id"]])
    return found


def earlier_list() -> list[dict]:
    """Lists of register numbers uploaded before classes had logins, without the students who have an account by now."""
    have = {usn_key(u.get("usn")) for u in db.users.find({"role": "student"}, {"usn": 1})}
    return [s for s in db.class_list.find().sort([("section", 1), ("name", 1)]) if s["_id"] not in have]


@router.get("/classes")
def classes(user: dict = Depends(staff_only)):
    """Every class with its name and teacher. `mine` marks the ones this person handles, and only those can be opened."""
    count = counts()
    groups = list(db.classes.find()) + ([LOOSE] if user["role"] == "admin" and count.get("none") else [])
    return {
        "classes": sorted((class_out(g, user, count.get(g["_id"], Counter())) for g in groups), key=lambda c: (c["id"] == "none", c["name"].lower())),
        "earlier": len(earlier_list()),
    }


@router.get("/classes/template.xlsx")
def template(user: dict = Depends(staff_only)):
    columns = [("Name", 28), ("Email ID", 34), ("Register number", 18), ("Degree", 14), ("Specialization", 22), ("Class", 14), ("Section", 10), ("Semester", 11)]
    made = sheets.write("Class list", columns, [], {7: SEMESTERS})
    return Response(made, media_type=sheets.TYPE, headers={"Content-Disposition": 'attachment; filename="class-list-template.xlsx"'})


@router.get("/classes/{class_id}")
def one_class(class_id: str, user: dict = Depends(staff_only)):
    """The class with its students, and beside them every forum: how many of the class work there and what is coming up."""
    group = find_class(user, class_id)
    rows = list(db.users.find(in_class(group)).sort("name", 1))
    ids, forums = [s["_id"] for s in rows], all_forums()
    roles, coming = roles_in(forums, rows), events_of(forums)
    came = Counter(s["student_id"] for s in db.signups.find({"student_id": {"$in": ids}, "attended": True}, {"student_id": 1}))
    keys = ("name", "username", "usn", "photo", "active", "login_mail", *DETAILS)
    return {
        **class_out(group, user, counts().get(class_id, Counter())),
        "students": [{
            "id": s["_id"], **{k: s.get(k) for k in keys}, "email": mail_of(s), "signed_in": has_signed_in(s), "events": came[s["_id"]],
            "forums": [{"id": f["_id"], "name": f["name"], "role": " · ".join(roles[f["_id"]][s["_id"]])} for f in forums if s["_id"] in roles[f["_id"]]],
        } for s in rows],
        "forums": [{**brief(f), "here": len(roles[f["_id"]]), "coming": len(coming[f["_id"]])} for f in forums],
    }


@router.get("/classes/{class_id}/forums/{forum_id}")
def class_in_forum(class_id: str, forum_id: str, user: dict = Depends(staff_only)):
    """One forum, seen from one class: who works in it, what it has coming up, and who took part."""
    group = find_class(user, class_id)
    forum = next((f for f in all_forums() if f["_id"] == forum_id), None)
    if not forum:
        raise HTTPException(404, "This forum was not found.")
    students = {s["_id"]: s for s in db.users.find(in_class(group))}
    day = today()
    events = events_of([forum], (day - timedelta(days=365)).isoformat())[forum_id]
    here = {"event_id": {"$in": [e["id"] for e in events]}, "student_id": {"$in": list(students)}}
    going: dict[str, dict[str, dict]] = {e["id"]: {} for e in events}
    # A plan to be away for the event counts too, because events on the college calendar have no sign-up of their own.
    for r in db.requests.find({**here, "status": {"$in": ["requested", "planned", "submitted", "approved"]}}):
        going[r["event_id"]][r["student_id"]] = {"as": "Has a plan for missed classes", "came": False}
    for s in db.signups.find({**here, "kind": {"$in": ["take_part", "volunteer"]}}):
        going[s["event_id"]][s["student_id"]] = {"as": f"Volunteer: {s['job']}" if s["kind"] == "volunteer" else "Takes part", "came": s["attended"]}

    def person(student_id: str) -> dict:
        s = students[student_id]
        return {"id": student_id, "name": s["name"], "usn": s.get("usn") or "", "photo": s.get("photo"), "section": s.get("section") or ""}

    def shown(e: dict) -> dict:
        people = [{**person(i), **how} for i, how in going[e["id"]].items()]
        return {**e, "people": sorted(people, key=lambda p: (not p["came"], p["name"].lower()))}

    roles = roles_in([forum], list(students.values()))[forum_id]
    return {
        **brief(forum), "tagline": forum.get("tagline") or "", "coordinator_name": forum.get("coordinator_name") or "",
        "members": sorted(({**person(i), "role": " · ".join(r)} for i, r in roles.items()), key=lambda p: (p["role"] == "Member", p["name"].lower())),
        "coming": [shown(e) for e in events if e["date_to"] >= day.isoformat()],
        "past": [shown(e) for e in reversed(events) if e["date_to"] < day.isoformat()],
    }


@router.put("/classes/{class_id}")
def edit_class(class_id: str, body: ClassEditIn, user: dict = Depends(staff_only)):
    """A new semester or section reaches every student in the class, so a class moves up in one step."""
    group = find_class(user, class_id, change=True)
    if group is LOOSE:
        raise HTTPException(404, "This class is not one of yours.")
    changes: dict = {"name": body.name, "section": body.section, "semester": body.semester}
    each = {k: changes[k] for k in ("section", "semester") if changes[k] and changes[k] != group.get(k)}
    if each.get("semester") in SEMESTERS:
        each["year"] = year_of(each["semester"])
    if body.teacher_id is not None and user["role"] == "admin":
        teacher = teacher_named(user, body.teacher_id)
        changes |= teacher
        if teacher["teacher_id"] != group["teacher_id"]:
            changes["also"] = [i for i in group["also"] if i != teacher["teacher_id"]]
            each |= {f"class_{k}": v for k, v in teacher.items()}
            notify([teacher["teacher_id"]] if teacher["teacher_id"] else [], f"You are now the class teacher of {body.name}", f"/classes/{class_id}")
    db.classes.update_one({"_id": class_id}, {"$set": changes})
    if each:
        db.users.update_many(in_class(group), {"$set": each})
    return {"id": class_id}


@router.delete("/classes/{class_id}", status_code=204)
def delete_class(class_id: str, user: dict = Depends(staff_only)):
    """For a class that was added by mistake. Accounts nobody has used go with it."""
    group = find_class(user, class_id, change=True)
    if group is LOOSE:
        raise HTTPException(404, "This class is not one of yours.")
    rows = list(db.users.find(in_class(group)))
    used = sum(in_use(s) for s in rows)
    if used:
        raise HTTPException(409, f"{used} of these students already use the portal, so the class stays. You can move them to another class one by one.")
    for s in rows:
        forget(s)
    db.classes.delete_one({"_id": class_id})


@router.post("/classes/{class_id}/handle")
def handle(class_id: str, user: dict = Depends(staff_only)):
    """A teacher who takes a subject in this class adds it to the classes they handle. The class teacher hears about it."""
    group = db.classes.find_one({"_id": class_id})
    if not group or user["role"] != "faculty":
        raise HTTPException(404, "This class was not found.")
    if group["teacher_id"] != user["_id"] and user["_id"] not in group["also"]:
        db.classes.update_one({"_id": class_id}, {"$addToSet": {"also": user["_id"]}})
        notify([group["teacher_id"]] if group["teacher_id"] else [], f"{user['name']} also handles {group['name']} and can see its students", f"/classes/{class_id}")
    return {"id": class_id}


@router.delete("/classes/{class_id}/handle", status_code=204)
def let_go(class_id: str, user: dict = Depends(staff_only)):
    db.classes.update_one({"_id": class_id}, {"$pull": {"also": user["_id"]}})


# ---- uploading students ----


class Fate(NamedTuple):
    """What happens to one line of the list: new, same (in this class already), join, move (from another class of the same teacher) or no."""
    what: str
    why: str = ""
    student: dict | None = None
    class_id: str = ""


def fates(rows: list[ClassRow], group: dict, user: dict) -> list[Fate]:
    groups = {c["_id"]: c for c in db.classes.find()}
    known = list(db.users.find({"$or": [{"role": "student"}, {"email": {"$in": [r.email for r in rows if r.email]}}]}))
    by_email, by_usn = {u["email"]: u for u in known}, {usn_key(u.get("usn")) or u.get("usn"): u for u in known if u.get("usn")}
    found, taken = [], set()
    for r in rows:
        number = usn_key(r.usn) or r.usn
        u, twin = by_email.get(r.email) if r.email else None, by_usn.get(number) if number else None
        keys = {k for k in (r.email, number, (u or twin or {}).get("_id")) if k}
        if keys & taken:
            fate = Fate("no", "This student is in the list twice.")
        elif u and u["role"] != "student":
            fate = Fate("no", "This email belongs to a faculty or office account.")
        elif twin and twin is not u and (u or (r.email and mail_of(twin))):
            fate = Fate("no", f"Register number {r.usn} already belongs to {twin['name']}{f' ({mail_of(twin)})' if mail_of(twin) else ''}.")
        elif not (u := u or twin):
            fate = Fate("new")
        elif (now := groups.get(u.get("class_id"))) is None:
            fate = Fate("join", "Already has an account. Joins this class.", u)
        elif now["_id"] == group["_id"]:
            fate = Fate("same", "Already in this class. The details are updated.", u)
        elif looks_after(user, now):
            fate = Fate("move", f"Moves here from {now['name']}.", u)
        else:
            fate = Fate("no", f"Already in {now['name']}{f', the class of ' + now['teacher_name'] if now['teacher_name'] else ''}.", None, now["_id"])
        taken |= keys
        found.append(fate)
    return found


def same_spelling(rows: list[ClassRow]) -> None:
    """finance and FINANCE become Finance if that is how it is already written, so events can be aimed at one group."""
    for field in ("degree", "specialization", "class_name", "section", "department"):
        known = {v.lower(): v for v in db.users.distinct(field, {"role": "student"}) if v}
        for r in rows:
            value = " ".join(getattr(r, field).split())
            if value:
                setattr(r, field, known.setdefault(value.lower(), value.title() if value.islower() and len(value) > 3 else value))


def check(raw: list[dict]) -> tuple[list[tuple[int, ClassRow]], list[dict]]:
    good, errors = [], []
    for i, row in enumerate(raw, 1):
        try:
            good.append((i, ClassRow(**row)))
        except (ValidationError, TypeError) as e:
            errors.append({"row": i, "error": first_error(e)})
    return good, errors


@router.post("/class-list/read")
def read_list(body: SheetIn, class_id: str = "", teacher_id: str = "", user: dict = Depends(staff_only)):
    """Reads an uploaded list and says what would happen to each student. Nothing is saved."""
    group = find_class(user, class_id, change=True) if class_id else {"_id": "", **teacher_named(user, teacher_id)}
    if body.earlier:
        people = [{k: s.get(k) or "" for k in ("name", "usn", "section", "semester")} for s in earlier_list()]
        has, note = ["name", "usn", *(k for k in ("section", "semester") if any(p[k] for p in people))], ""
        if not people:
            raise HTTPException(422, "There is no earlier list to bring in.")
    else:
        try:
            data = base64.b64decode(body.data, validate=True) if body.data else body.text.encode()
        except ValueError:
            raise HTTPException(422, "This file could not be read.") from None
        people, has, note = classlist.understand(sheets.pages(data))
    if len(people) > 1000:
        raise HTTPException(422, f"This list has {len(people)} students. Upload up to 1000 at a time.")
    good, errors = check(people)
    fate = {i: f for (i, _), f in zip(good, fates([r for _, r in good], group, user))} | {e["row"]: Fate("no", e["error"]) for e in errors}
    blank = dict.fromkeys(("name", "email", "usn", *DETAILS), "")
    # Most of the list is in another teacher's class: this is one class with two teachers, and not a new one.
    there, many = next(iter(Counter(f.class_id for f in fate.values() if f.class_id).most_common(1)), ("", 0))
    twin = db.classes.find_one({"_id": there}) if many * 2 > len(people) else None
    return {
        "rows": [{**blank, **p, "state": fate[i].what, "why": fate[i].why} for i, p in enumerate(people, 1)],
        "has": [classlist.NAMES[f] for f in has], "missing": [f for f in ("degree", "specialization", "class_name", "section", "semester") if f not in has], "note": note,
        "twin": twin and {"id": twin["_id"], "name": twin["name"], "teacher_name": twin["teacher_name"], "students": many},
    }


def save_rows(group: dict, good: list[tuple[int, ClassRow]], plan: list[Fate], errors: list[dict], request: Request, send_mail: bool) -> dict:
    """Makes an account for every new student. First passwords are returned once, here, and never stored in plain text."""
    ready = iter(fresh_passwords(sum(f.what == "new" for f in plan)))
    created, updated, joined = [], 0, []
    for (i, r), fate in zip(good, plan):
        details = {k: getattr(r, k) for k in DETAILS if getattr(r, k)}
        if r.semester in SEMESTERS:
            details["year"] = year_of(r.semester)
        try:
            if fate.what == "no":
                errors.append({"row": i, "error": fate.why})
            elif fate.what == "new":
                account = {"role": "student", "name": r.name, "email": r.email, "usn": r.usn, "academic_year": academic_year(), "department": r.degree, **details, **placed(group)}
                created.append({**add_account(account, next(ready)), **details})
            else:
                known = fate.student
                if r.usn and not known.get("usn"):
                    details["usn"] = r.usn
                if r.email and not mail_of(known):
                    details["email"] = r.email
                db.users.update_one({"_id": known["_id"]}, {"$set": {**details, **placed(group)}})
                updated += fate.what == "same"
                if fate.what != "same":
                    joined.append(known["name"])
                    if group["teacher_name"]:
                        notify([known["_id"]], f"{group['teacher_name']} is now your class teacher", "/account")
        except HTTPException as e:
            errors.append({"row": i, "error": e.detail})
        except DuplicateKeyError:
            errors.append({"row": i, "error": "Someone else already has this email or register number."})
    return {
        "class": {"id": group["_id"], "name": group["name"]}, "created": created, "updated": updated, "joined": joined,
        "errors": sorted(errors, key=lambda e: e["row"]), "file": login_sheet(created, request) if created else "",
        "mailed": mailer.send_logins(created) if send_mail else 0,
    }


def ready_rows(raw: list[dict], group: dict, user: dict) -> tuple[list[tuple[int, ClassRow]], list[Fate], list[dict]]:
    if visit.get() and len(raw) > 20:
        raise HTTPException(422, "The practice account adds up to 20 students at a time.")
    good, errors = check(raw)
    same_spelling([r for _, r in good])
    return good, fates([r for _, r in good], group, user), errors


def shared(rows: list[ClassRow], field: str) -> str:
    """What the whole class has in common, such as its semester."""
    values = {getattr(r, field) for r in rows} - {""}
    return values.pop() if len(values) == 1 else ""


def name_for(d: dict) -> str:
    """BBA Finance · Sem IV · Section A"""
    what = " ".join(filter(None, (d["degree"] or d["class_name"] or d["department"], d["specialization"])))
    return " · ".join(filter(None, (what, d["semester"] and f"Sem {d['semester']}", d["section"] and f"Section {d['section']}"))) or "New class"


@router.post("/classes", status_code=201)
def add_class(body: NewClassIn, request: Request, user: dict = Depends(staff_only)):
    group = {"_id": "", **teacher_named(user, body.teacher_id)}
    good, plan, errors = ready_rows(body.rows, group, user)
    used = [r for (_, r), fate in zip(good, plan) if fate.what != "no"]
    if not used:
        why = next((f.why for f in plan if f.what == "no"), "") or errors[0]["error"]
        raise HTTPException(422, f"No student in this list can join a new class. {why}")
    details = {k: shared(used, k) for k in DETAILS}
    group |= {"_id": secrets.token_hex(8), **details, "name": body.name or name_for(details), "also": [], "created_at": now_iso()}
    db.classes.insert_one(group)
    if user["role"] == "admin" and group["teacher_id"]:
        notify([group["teacher_id"]], f"You are the class teacher of {group['name']}", f"/classes/{group['_id']}")
    return save_rows(group, good, plan, errors, request, body.send_mail)


@router.post("/classes/{class_id}/students", status_code=201)
def add_students(class_id: str, body: RowsIn, request: Request, user: dict = Depends(staff_only)):
    group = find_class(user, class_id, change=True)
    if group is LOOSE:
        raise HTTPException(404, "This class is not one of yours.")
    good, plan, errors = ready_rows(body.rows, group, user)
    return save_rows(group, good, plan, errors, request, body.send_mail)


# ---- one student, and the sign-ins ----


@router.post("/classes/{class_id}/logins")
def new_logins(class_id: str, body: LoginsIn, request: Request, user: dict = Depends(staff_only)):
    """New first passwords: for the students named, or for everyone in the class who has not signed in yet."""
    group = find_class(user, class_id, change=True)
    who = {**in_class(group), "active": True, **({"_id": {"$in": body.student_ids}} if body.student_ids else {"must_change_password": True})}
    people = [s for s in db.users.find(who).sort("name", 1) if body.student_ids or not has_signed_in(s)][:200]
    if not people:
        raise HTTPException(404 if body.student_ids else 409, "This student is not in your class." if body.student_ids else "Everyone in this class has already signed in.")
    made = [{**login, **{k: s.get(k, "") for k in DETAILS}} for login, s in zip(renew(people), people)]
    return {"created": made, "file": login_sheet(made, request), "mailed": mailer.send_logins(made) if body.send_mail else 0}


@router.put("/students/{student_id}")
def edit_student(student_id: str, body: StudentEditIn, user: dict = Depends(staff_only)):
    student = my_student(user, student_id, change=True)
    same_spelling([body])
    username = body.username or student.get("username")
    if body.username and body.username != student.get("username") and db.users.find_one({"_id": {"$ne": student["_id"]}, "$or": [{"usn": body.username.upper()}, {"email": body.username}, {"username": body.username}]}, {"_id": 1}):
        raise HTTPException(409, "Someone else already signs in with this username.")
    changes = {"name": body.name, "email": body.email or username or student["email"], **({"username": username} if username else {}), **{k: getattr(body, k) for k in DETAILS if k in body.model_fields_set}}
    if body.semester in SEMESTERS:
        changes["year"] = year_of(body.semester)
    moved = body.class_id is not None and body.class_id != (student.get("class_id") or "")
    if moved:
        if not body.class_id and user["role"] != "admin":
            raise HTTPException(422, "Pick the class this student moves to.")
        group = find_class(user, body.class_id, change=True) if body.class_id else None
        changes |= placed(group)
    update = {"$set": changes}
    # An empty register number must be missing and not blank, because only missing ones may repeat.
    update |= {"$set": {**changes, "usn": body.usn}} if body.usn else {"$unset": {"usn": ""}}
    try:
        db.users.update_one({"_id": student["_id"]}, update)
    except DuplicateKeyError:
        raise HTTPException(409, "Someone else already has this email or register number.")
    if moved and changes["class_teacher_id"] and changes["class_teacher_id"] != student.get("class_teacher_id"):
        notify([student["_id"]], f"{changes['class_teacher_name']} is now your class teacher", "/account")
        notify([changes["class_teacher_id"]], f"{body.name} has moved to your class", f"/classes/{changes['class_id']}")
    return {"ok": True}


def in_use(student: dict) -> bool:
    return has_signed_in(student) or any(rows.find_one({"student_id": student["_id"]}, {"_id": 1}) for rows in (db.requests, db.checks))


def forget(student: dict) -> None:
    step_apart(student)
    db.notifications.delete_many({"user_id": student["_id"]})
    db.signups.delete_many({"student_id": student["_id"]})
    db.users.delete_one({"_id": student["_id"]})


@router.delete("/students/{student_id}", status_code=204)
def remove_student(student_id: str, user: dict = Depends(staff_only)):
    """For a line that was uploaded by mistake. Once a student has signed in, their record stays."""
    student = my_student(user, student_id, change=True)
    if in_use(student):
        raise HTTPException(409, f"{student['name']} already uses the portal, so the record stays. The academic office can switch the account off.")
    forget(student)


# ---- students who say they are in a forum ----


@router.get("/forum-requests")
def forum_requests(user: dict = Depends(staff_only)):
    asked = list(db.members.find({"status": "requested"}).sort("asked_at", 1))
    who = {s["_id"]: s for s in db.users.find({"_id": {"$in": [m["student_id"] for m in asked]}, **own(user)})}
    names = {f["_id"]: f["name"] for f in db.users.find({"role": "forum"}, {"name": 1})}
    return [{
        "id": m["_id"], "forum": names[m["forum_id"]], "forum_id": m["forum_id"], "role": m["role"], "note": m.get("note", ""), "asked_at": m["asked_at"],
        "student": {k: who[m["student_id"]].get(k) for k in ("name", "usn", "photo", "class_id", "class_teacher_name", *DETAILS)} | {"id": m["student_id"]},
    } for m in asked if m["student_id"] in who and m["forum_id"] in names]


@router.post("/forum-requests/{member_id}")
def answer(member_id: str, body: AnswerIn, user: dict = Depends(staff_only)):
    asked = db.members.find_one({"_id": member_id, "status": "requested"})
    student = asked and db.users.find_one({"_id": asked["student_id"], **own(user)})
    if not student:
        raise HTTPException(404, "This request was already answered or taken back.")
    status = "active" if body.approve else "declined"
    done = db.members.find_one_and_update(
        {"_id": member_id, "status": "requested"},
        {"$set": {"status": status, "reason": body.reason, "decided_by": user["name"], "decided_at": now_iso()}},
        return_document=ReturnDocument.AFTER,
    )
    forum = db.users.find_one({"_id": asked["forum_id"]}, {"name": 1})
    if not done or not forum:
        raise HTTPException(409, "This request was already answered or taken back.")
    if body.approve:
        notify([student["_id"]], f"{user['name']} confirmed it: you are in {forum['name']} as {asked['role']}", "/forums")
        notify([forum["_id"]], f"{student['name']} joined as {asked['role']}. You can change the role on your team page.", "/team")
    else:
        notify([student["_id"]], f"Your request for {forum['name']} was declined", "/forums")
    return {"status": status}
