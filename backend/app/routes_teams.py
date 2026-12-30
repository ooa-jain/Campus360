"""The festing teams: the only students who may go to a fest at another college. Teachers see at once who is on one."""
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import StringConstraints

from .config import now_iso
from .db import db
from .directory import all_forums, roles_in
from .routes_calendar import name_key, usn_key
from .schemas import Body, Line
from .security import admin_only, staff_only
from .sheets import read_table, text, upload

router = APIRouter(prefix="/api", tags=["festing teams"])


class FestMemberIn(Body):
    team: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    usn: Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, max_length=40)] = ""
    role: Line = "Member"


COLUMNS = {
    "committee": r"^(committee|forum|club)", "team": r"^(fest(ing)? ?)?(team|group|event)", "role": r"^role|responsib|position",
    "usn": r"\busn\b|register|reg\.? ?no|roll", "name": r"name|student",
}


def doc_of(body: FestMemberIn) -> dict:
    return {"_id": secrets.token_hex(10), **body.model_dump(), "key": usn_key(body.usn), "name_key": name_key(body.name), "updated_at": now_iso()}


def out(m: dict) -> dict:
    return {"id": m["_id"], **{k: m[k] for k in ("team", "name", "usn", "role")}}


@router.get("/fest-teams")
def fest_teams(user: dict = Depends(staff_only)):
    rows = list(db.fest_teams.find().sort([("team", 1), ("name", 1)]))
    # The class comes from the student with this register number, if the name fits too.
    people = {usn_key(s["usn"]): s for s in db.users.find({"role": "student", "usn": {"$nin": [None, ""]}}, {"name": 1, "usn": 1, "class_id": 1})}
    names = {c["_id"]: c["name"] for c in db.classes.find({}, {"name": 1})}

    def group(m: dict) -> dict:
        s = people.get(m["key"]) if m["key"] else None
        found = s.get("class_id") if s and set(m["name_key"].split()) & set(name_key(s["name"]).split()) else None
        return {"class_id": found or "none", "class_name": names.get(found, "")}

    return [{**out(m), **group(m)} for m in rows]


@router.post("/admin/fest-teams", status_code=201)
def add(body: FestMemberIn, user: dict = Depends(admin_only)):
    made = doc_of(body)
    db.fest_teams.insert_one(made)
    return out(made)


@router.delete("/admin/fest-teams/{member_id}", status_code=204)
def remove(member_id: str, user: dict = Depends(admin_only)):
    db.fest_teams.delete_one({"_id": member_id})


@router.post("/admin/fest-teams/import")
def import_teams(data: bytes = Depends(upload), user: dict = Depends(admin_only)):
    """Each team in the file replaces the list that was there for that team."""
    docs, errors = [], []
    for row in read_table(data, COLUMNS, ("name",)):
        v = {k: text(row.get(k)) for k in COLUMNS}
        if not v["name"]:
            continue
        team = " · ".join(dict.fromkeys(filter(None, (v["committee"], v["team"])))) or "Festing team"
        try:
            docs.append(doc_of(FestMemberIn(team=team, name=v["name"], usn=v["usn"], role=v["role"] or "Member")))
        except ValueError as e:
            errors.append(f"{v['name']}: {e.errors()[0]['msg']}.")
    if not docs:
        raise HTTPException(422, "The file has no students in it.")
    teams = sorted({d["team"] for d in docs})
    old = [m["_id"] for m in db.fest_teams.find({"team": {"$in": teams}}, {"_id": 1})]
    db.fest_teams.insert_many(docs)   # the new list goes in first, so a failure never leaves a team empty
    db.fest_teams.delete_many({"_id": {"$in": old}})
    return {"added": len(docs), "teams": teams, "errors": errors}


def _standing(student: dict, rows: list[dict], any_list: bool) -> dict:
    """on, name (the name fits but there is no number to be sure), other (the number belongs to another name), off, or none (no lists yet)."""
    key, name = usn_key(student.get("usn")), name_key(student["name"])
    mine = [m for m in rows if key and m["key"] == key]
    # Students type their own register number, so the name in the list has to fit too.
    sure = [m for m in mine if set(m["name_key"].split()) & set(name.split())]
    alike = [m for m in rows if name and m["name_key"] == name and not m["key"]]
    state, found = next(((s, f) for s, f in (("on", sure), ("name", alike), ("other", mine)) if f), ("off" if any_list else "none", []))
    return {"state": state, "teams": [{"team": m["team"], "role": m["role"]} for m in found], "listed_as": found[0]["name"] if state == "other" else ""}


def who_they_are(requests: list[dict]) -> dict[str, dict]:
    """For the teacher who decides: is the student on a festing team, which forums are they in, and what do they do at this event?"""
    students = list(db.users.find({"_id": {"$in": list({r["student_id"] for r in requests})}}))
    forums, by_id = all_forums(), {s["_id"]: s for s in students}
    held = roles_in(forums, students)
    keys, names = [k for s in students if (k := usn_key(s.get("usn")))], [name_key(s["name"]) for s in students]
    rows = list(db.fest_teams.find({"$or": [{"key": {"$in": keys}}, {"name_key": {"$in": names}}]}))
    any_list = bool(rows) or bool(db.fest_teams.find_one({}, {"_id": 1}))
    signups = {s["_id"]: s for s in db.signups.find({"_id": {"$in": [f"{r.get('event_id')}:{r['student_id']}" for r in requests]}})}
    team = {i: _standing(s, rows, any_list) for i, s in by_id.items()}
    found = {}
    for r in requests:
        s, signed = by_id.get(r["student_id"]), signups.get(f"{r.get('event_id')}:{r['student_id']}")
        if s:
            part = "" if not signed or signed["kind"] == "no" else f"Volunteer: {signed['job']}" if signed["kind"] == "volunteer" else "Taking part"
            found[r["_id"]] = {
                "photo": s.get("photo"), "semester": s.get("semester") or "", "team": team[s["_id"]], "part": part,
                "forums": [{"name": f["name"], "role": " · ".join(held[f["_id"]][s["_id"]])} for f in forums if s["_id"] in held[f["_id"]]],
            }
    return found
