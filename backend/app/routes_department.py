"""The lists of the department: specializations, faculty mapping, timetable, and who verifies the proof of an outside event."""
import re
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import Field, StringConstraints, TypeAdapter, ValidationError

from . import mailer, sheets
from .accounts import add_account, fresh_passwords, login_sheet
from .config import now_iso
from .db import db
from .department import DAYS, DUTIES, as_clock, as_day, group_of, holders, is_for, section_of, setup, slots_of
from .directory import name_of
from .reference import SEMESTERS
from .routes_classes import find_class
from .routes_requests import notify
from .schemas import Blankable, Body, Email, Line, Short
from .security import admin_only, staff_only, student_only
from .sheets import read_table, text, upload

router = APIRouter(prefix="/api", tags=["department"])
CODE = r"^[A-Z0-9-]{2,20}$"
is_email = TypeAdapter(Email)


class DepartmentIn(Body):
    specializations: list[Line] = Field(default=[], max_length=60)
    plan_template: Blankable = ""
    area_chair: list[Short] = Field(default=[], max_length=40)
    program_coordinator: list[Short] = Field(default=[], max_length=40)


@router.get("/department")
def department(user: dict = Depends(staff_only)):
    """The template is for every teacher. The size of each list is for the academic office."""
    kept = setup()
    return {
        "specializations": kept["specializations"], "plan_template": kept["plan_template"], **{d: [u["_id"] for u in holders(d)] for d in DUTIES},
        "teaching": db.teaching.count_documents({}), "timetable": db.timetable.count_documents({}),
    }


@router.put("/admin/department")
def save_department(body: DepartmentIn, user: dict = Depends(admin_only)):
    chosen = {d: set(getattr(body, d)) for d in DUTIES}
    everyone = set().union(*chosen.values())
    if db.users.count_documents({"_id": {"$in": list(everyone)}, "role": "faculty", "active": True}) < len(everyone):
        raise HTTPException(422, "Choose active faculty members.")
    unique = list({name_of(s): s for s in body.specializations}.values())
    db.settings.update_one({"_id": "department"}, {"$set": {"specializations": sorted(unique, key=str.lower), "plan_template": body.plan_template}}, upsert=True)
    for duty, ids in chosen.items():
        new = ids - {u["_id"] for u in holders(duty)}
        db.users.update_many({"duties": duty, "_id": {"$nin": list(ids)}}, {"$pull": {"duties": duty}})
        db.users.update_many({"_id": {"$in": list(ids)}}, {"$addToSet": {"duties": duty}})
        notify(sorted(new), f"You now verify the proof of outside events as {DUTIES[duty].lower()}. Upload your signature under My account.", "/account")
    return department(user)


# ---- reading the two lists ----

WHO = {"semester": r"\bsem", "section": r"\bsec|\bdivision", "specialization": r"speciali[sz]|\bstream\b|\bmajor\b"}
MAPPING = {**WHO, "code": r"\bcode\b", "email": r"e-?mail|mail id", "name": r"faculty|teacher|^name", "subject": r"subject|course|paper"}
TIMETABLE = {**WHO, "code": r"\bcode\b", "day": r"^day|weekday", "time_from": r"start|from|begin", "time_to": r"\bend|\bto\b|finish", "teacher": r"faculty|teacher", "subject": r"subject|course|paper"}


def code_of(value) -> str:
    return text(value).upper().replace(" ", "")


class Subjects:
    """Finds a subject by its code, or by its name when the list has no code."""

    def __init__(self) -> None:
        self.all = {c["_id"]: c for c in db.courses.find()}
        self.by_name: dict[str, str] = {}
        for c in self.all.values():
            self.by_name.setdefault(name_of(c["name"]), c["_id"])

    def find(self, code: str, name: str) -> str:
        return code if code in self.all else self.by_name.get(name_of(name), "") if not code and name else ""


def replace_groups(collection, rows: list[dict]) -> None:
    """The list of a section in the file replaces the one that was there. Sections that are not in the file stay. The new one goes in first."""
    keys = [dict(k) for k in {tuple((f, r[f]) for f in WHO) for r in rows}]
    old = [r["_id"] for r in collection.find({"$or": keys}, {"_id": 1})]
    collection.insert_many(rows)
    collection.delete_many({"_id": {"$in": old}})


def line(row: dict) -> str:
    return " · ".join(filter(None, (text(row.get("subject")) or text(row.get("code")), text(row.get("section")) and f"Section {section_of(row.get('section'))}")))


def once(rows: list[dict], keys: tuple[str, ...]) -> list[dict]:
    return list({tuple(r[k] for k in keys): r for r in rows}.values())


@router.get("/department/{kind}.xlsx")
def template(kind: str, user: dict = Depends(staff_only)):
    who = [("Semester", 12), ("Specialization", 24), ("Section", 12)]
    made = {
        "faculty-mapping": ("Faculty mapping", [("Faculty name", 28), ("Mail ID", 34), ("Subject code", 14), ("Subject", 34), *who], {4: SEMESTERS}),
        "timetable": ("Timetable", [*who, ("Day", 14), ("Starts at", 12), ("Ends at", 12), ("Subject code", 14), ("Subject", 34), ("Faculty name", 28)], {0: SEMESTERS, 3: DAYS}),
    }.get(kind)
    if not made:
        raise HTTPException(404, "Not found")
    return Response(sheets.write(made[0], made[1], [], made[2]), media_type=sheets.TYPE, headers={"Content-Disposition": f'attachment; filename="{kind}-template.xlsx"'})


@router.get("/admin/teaching")
def teaching(user: dict = Depends(admin_only)):
    names = {u["_id"]: u["name"] for u in db.users.find({"role": "faculty"}, {"name": 1})}
    subjects = {c["_id"]: c["name"] for c in db.courses.find({}, {"name": 1})}
    rows = [{"id": r["_id"], **{k: r[k] for k in (*WHO, "code")}, "subject": subjects.get(r["code"], r["code"]), "teacher": names.get(r["faculty_id"], "Nobody")} for r in db.teaching.find()]
    return sorted(rows, key=lambda r: (r["semester"], r["section"], r["specialization"], r["subject"]))


@router.delete("/admin/teaching/{row_id}", status_code=204)
def remove_teaching(row_id: str, user: dict = Depends(admin_only)):
    db.teaching.delete_one({"_id": row_id})


@router.post("/admin/teaching/import")
def import_teaching(save: bool = False, send_mail: bool = False, data: bytes = Depends(upload), user: dict = Depends(admin_only)):
    """Who teaches what, and where. First it only says what would happen. With `save` it also makes the missing subjects and faculty logins."""
    subjects, rows, errors, new_people, new_subjects = Subjects(), [], [], {}, {}
    staff = list(db.users.find({"role": {"$ne": "forum"}}))
    known = {a: u for u in staff for a in (u.get("official_email"), u["email"]) if a}
    for row in read_table(data, MAPPING, ("name", "subject")):
        who, name, email, subject = line(row), text(row.get("name")), text(row.get("email")).lower().removeprefix("mailto:").replace(" ", ""), text(row.get("subject"))
        code = code_of(row.get("code"))
        found = subjects.find(code, subject) or (code if code in new_subjects else "")
        try:
            email = is_email.validate_python(email)
        except ValidationError:
            errors.append(f"{who or name}: the mail ID of {name or 'the teacher'} is missing or wrong.")
            continue
        person = known.get(email)
        if person and (person["role"] != "faculty" or not person["active"]):
            errors.append(f"{who}: {email} does not belong to an active faculty account.")
        elif not name or not (subject or found):
            errors.append(f"{who or name or email}: the faculty name or the subject is missing.")
        elif not found and not re.match(CODE, code):
            errors.append(f"{who}: this subject is new, so it needs a subject code such as BBA401.")
        else:
            if not found:
                found, new_subjects[code] = code, {"name": subject[:160], "semester": group_of(row)["semester"], "email": email}
            if not person:
                new_people.setdefault(email, name[:160])
            rows.append({"_id": secrets.token_hex(10), **group_of(row), "code": found, "email": email})
    rows = once(rows, ("semester", "section", "specialization", "code", "email"))
    if not rows:
        raise HTTPException(422, errors[0] if errors else "The file has headings, but no lines under them.")
    made = []
    if save:
        for (email, name), ready in zip(new_people.items(), fresh_passwords(len(new_people))):
            made.append(add_account({"role": "faculty", "name": name, "email": email, "official_email": email, "department": "BBA"}, ready))
        ids = {**{a: u["_id"] for a, u in known.items()}, **{m["email"]: m["id"] for m in made}}
        names = {**{u["_id"]: u["name"] for u in staff}, **{m["id"]: m["name"] for m in made}}
        for code, s in new_subjects.items():
            teacher = ids[s["email"]]
            db.courses.update_one({"_id": code}, {"$setOnInsert": {
                "name": s["name"], "semester": s["semester"], "concept": "As in the course plan", "assessment": "As given by the teacher", "hours": 4,
                "faculty_id": teacher, "faculty_name": names[teacher],
            }}, upsert=True)
        replace_groups(db.teaching, [{**{k: v for k, v in r.items() if k != "email"}, "faculty_id": ids[r["email"]], "at": now_iso()} for r in rows])
    return {
        "saved": save, "added": len(rows), "sections": len({(r["semester"], r["section"], r["specialization"]) for r in rows}), "errors": errors,
        "people": [{"name": n, "email": e} for e, n in new_people.items()], "subjects": [f"{c} {s['name']}" for c, s in new_subjects.items()],
        "created": made, "file": login_sheet(made, "faculty") if made else "", "mailed": mailer.send_logins(made, "faculty") if made and send_mail else 0,
    }


@router.post("/timetable/import")
def import_timetable(data: bytes = Depends(upload), user: dict = Depends(staff_only)):
    """A teacher uploads the timetable of a class they handle, the academic office of any class."""
    subjects, rows, errors = Subjects(), [], []
    own = None if user["role"] == "admin" else list(db.classes.find({"$or": [{"teacher_id": user["_id"]}, {"also": user["_id"]}]}))
    for row in read_table(data, TIMETABLE, ("day", "time_from", "subject")):
        group, day, start, end = group_of(row), as_day(row.get("day")), as_clock(row.get("time_from")), as_clock(row.get("time_to"))
        code, who = subjects.find(code_of(row.get("code")), text(row.get("subject"))), f"{line(row)} {text(row.get('day'))}".strip()
        if day is None or not start or not end or end <= start:
            errors.append(f"{who or 'A line'}: the day or the time could not be read. Write the time like 09:00.")
        elif not group["semester"] or not group["section"]:
            errors.append(f"{who}: the semester or the section is missing.")
        elif own is not None and not any(is_for(group, c) for c in own):
            errors.append(f"{who}: semester {group['semester']}, section {group['section']} is not one of your classes.")
        elif not code:
            errors.append(f"{who}: this subject is not in the portal yet. The academic office adds it with the faculty mapping.")
        else:
            rows.append({"_id": secrets.token_hex(10), **group, "day": day, "time_from": start, "time_to": end, "code": code, "teacher": text(row.get("teacher"))[:160], "at": now_iso()})
    rows = once(rows, ("semester", "section", "specialization", "day", "time_from", "code"))
    if not rows:
        raise HTTPException(422, errors[0] if errors else "The file has headings, but no lines under them.")
    replace_groups(db.timetable, rows)
    return {"added": len(rows), "sections": len({(r["semester"], r["section"], r["specialization"]) for r in rows}), "errors": errors}


def week(slots: list[dict]) -> list[dict]:
    names = {c["_id"]: c["name"] for c in db.courses.find({}, {"name": 1})}
    return [{**{k: s[k] for k in ("day", "time_from", "time_to", "code", "teacher")}, "subject": names.get(s["code"], s["code"])} for s in slots]


@router.get("/timetable")
def my_timetable(user: dict = Depends(student_only)):
    return week(slots_of(user))


@router.get("/classes/{class_id}/timetable")
def class_timetable(class_id: str, user: dict = Depends(staff_only)):
    return week(slots_of(find_class(user, class_id)))
