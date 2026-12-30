"""The calendar of events, committee and forum lists, and class lists matched to them by register number."""
import hashlib
import hmac
import re
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import Field, StringConstraints, model_validator
from pymongo.errors import DuplicateKeyError

from .config import now_iso, settings, today
from .db import db
from .schemas import Body, Short
from .security import admin_only, current_user, staff_only
from .sheets import as_date, read_table, text, upload

router = APIRouter(prefix="/api")

STATUSES = ("Planned", "In Progress", "Done", "Postponed", "Cancelled")
Line = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]
Notes = Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]


class EventIn(Body):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
    category: Line = ""
    description: Notes = ""
    start: date | None = None
    end: date | None = None
    semester: Line = ""
    led_by: Line = ""
    coordinator: Line = ""
    team: Line = ""
    date_status: Line = ""
    status: Literal[STATUSES] = "Planned"
    remarks: Notes = ""

    @model_validator(mode="after")
    def dates(self):
        if self.end and not self.start:
            raise ValueError("Add a start date")
        if self.start and self.end and self.end < self.start:
            raise ValueError("The end date is before the start date")
        self.end = self.end or self.start
        return self


class MemberIn(Body):
    group: Short
    team: Line = ""
    role: Short = "Member"
    name: Short
    usn: Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, max_length=40)] = ""
    section: Line = ""


class LinkIn(Body):
    usn: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=40)]


class StudentIn(Body):
    name: Short
    usn: Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=3, max_length=40)]
    section: Line = ""
    semester: Line = ""


def digest(*parts: str) -> str:
    return hashlib.sha256("|".join(parts).encode()).hexdigest()[:20]


def usn_key(usn: str | None) -> str:
    """The same number can be typed JUUG26BBA12345, 26BBA12345 or 26 bba-12345. A value with no digits is not a number."""
    key = re.sub(r"[^A-Z0-9]", "", (usn or "").upper())
    if re.match(r"JUUG\d", key):
        key = key[4:]
    return key if len(key) >= 3 and re.search(r"\d", key) else ""


def name_key(name: str) -> str:
    return " ".join(re.sub(r"[^a-z]+", " ", name.lower()).split())


# ---- events ----


def event_out(e: dict, staff: bool) -> dict:
    row = {"id": e["_id"], **{k: e.get(k) for k in EventIn.model_fields}}
    if staff:
        row["added_by"] = e.get("added_name", "")
    else:
        row.pop("remarks")   # planning notes between staff
    return row


def may_change(e: dict, user: dict) -> bool:
    return user["role"] == "admin" or (user["role"] == "faculty" and e.get("added_by") == user["_id"])


def event_doc(body: EventIn) -> dict:
    return body.model_dump(mode="json")


@router.get("/calendar", tags=["calendar"])
def calendar(user: dict = Depends(current_user)):
    rows = [{**event_out(e, user["role"] in ("faculty", "admin")), "mine": concerns(e, user), "change": may_change(e, user)} for e in db.calendar.find()]
    return sorted(rows, key=lambda e: (e["start"] or "9999", e["end"] or "", e["title"]))


ROMAN = {"I": "1", "II": "2", "III": "3", "IV": "4", "V": "5", "VI": "6"}


def concerns(event: dict, user: dict) -> bool:
    """Is this event for the person? Students skip staff-only events and other semesters, when theirs is known."""
    wanted = event.get("semester") or ""
    if user["role"] != "student" or wanted in ("", "All"):
        return True
    if wanted == "Faculty":
        return False
    typed = (user.get("semester") or "").strip().upper()
    mine = ROMAN.get(typed) or "".join(re.findall(r"\d", typed)[:1])
    return not mine or mine in re.findall(r"\d", wanted)


def remind(user: dict) -> None:
    """Once a day, put what starts today and tomorrow in the person's bell. A forum login is shared by a team, so it only gets news of its own."""
    if user["role"] == "forum":
        return
    day = today()
    key = f"calendar:{user['_id']}:{day.isoformat()}"
    if db.notifications.find_one({"_id": key}, {"_id": 1}):
        return
    days = {"Today": day.isoformat(), "Tomorrow": (day + timedelta(days=1)).isoformat()}
    live = {"start": {"$in": list(days.values())}, "status": {"$nin": ["Cancelled", "Postponed"]}}
    events = [e for e in db.calendar.find(live).sort("title", 1) if concerns(e, user)]
    parts = []
    for label, iso in days.items():
        titles = [e["title"] for e in events if e["start"] == iso]
        if titles:
            more = f" and {len(titles) - 3} more" if len(titles) > 3 else ""
            parts.append(f"{label}: {', '.join(titles[:3])}{more}")
    if parts:
        try:
            db.notifications.insert_one({
                "_id": key, "user_id": user["_id"], "text": ". ".join(parts), "link": "/calendar", "read": False, "at": now_iso(),
            })
        except DuplicateKeyError:
            pass   # two open tabs asked at the same moment


# ---- Google Calendar, Outlook and phones read this feed. They cannot sign in, so the address itself is the secret. ----


def feed_key(user_id: str) -> str:
    return hmac.new(settings.secret_key.encode(), f"calendar-feed:{user_id}".encode(), hashlib.sha256).hexdigest()[:40]


@router.get("/calendar/feed-link", tags=["calendar"])
def feed_link(user: dict = Depends(current_user)):
    return {"path": f"/api/calendar/feed/{user['_id']}/{feed_key(user['_id'])}.ics"}


def ics_line(name: str, value: str) -> str:
    """One line of an .ics file: special characters escaped, folded at 75 bytes as the format requires."""
    for a, b in (("\\", "\\\\"), (";", "\\;"), (",", "\\,"), ("\r", ""), ("\n", "\\n")):
        value = value.replace(a, b)
    out, size = [], 0
    for ch in f"{name}:{value}":
        n = len(ch.encode())
        if size + n > 74:
            out.append("\r\n ")
            size = 1
        out.append(ch)
        size += n
    return "".join(out) + "\r\n"


@router.get("/calendar/feed/{user_id}/{key}.ics", tags=["calendar"])
def feed(user_id: str, key: str):
    user = db.users.find_one({"_id": user_id, "active": True}) if hmac.compare_digest(key.encode(), feed_key(user_id).encode()) else None
    if not user:
        raise HTTPException(404, "Not found")
    lines = ["BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Campus360//Calendar of events//EN\r\n", ics_line("X-WR-CALNAME", "BBA Calendar of Events")]
    for e in db.calendar.find({"start": {"$ne": None}, "status": {"$nin": ["Cancelled", "Postponed"]}}).sort("start", 1):
        if not concerns(e, user):
            continue
        after = date.fromisoformat(e["end"]) + timedelta(days=1)   # the format wants the day after the last one
        stamp = datetime.fromisoformat(e["updated_at"]).astimezone(timezone.utc)
        about = "\n".join(filter(None, [e["description"], e["led_by"] and f"Led by: {e['led_by']}", e["coordinator"] and f"Coordinator: {e['coordinator']}"]))
        lines += [
            "BEGIN:VEVENT\r\n", ics_line("UID", f"{e['_id']}@campus360"), f"DTSTAMP:{stamp:%Y%m%dT%H%M%SZ}\r\n",
            f"DTSTART;VALUE=DATE:{e['start'].replace('-', '')}\r\nDTEND;VALUE=DATE:{after:%Y%m%d}\r\n",
            ics_line("SUMMARY", e["title"]), ics_line("DESCRIPTION", about), "TRANSP:TRANSPARENT\r\nEND:VEVENT\r\n",
        ]
    return Response("".join(lines) + "END:VCALENDAR\r\n", media_type="text/calendar; charset=utf-8", headers={"Cache-Control": "private, max-age=900"})


def own_event(event_id: str, user: dict) -> dict:
    """The office changes every event, a teacher only those they added."""
    found = db.calendar.find_one({"_id": event_id})
    if not found:
        raise HTTPException(404, "This event no longer exists.")
    if not may_change(found, user):
        raise HTTPException(403, "Only the academic office, or the teacher who added this event, can change it.")
    return found


# Teachers add events here. A forum posts its events under /events, where students sign up. Students only look.
@router.post("/calendar", status_code=201, tags=["calendar"])
def add_event(body: EventIn, user: dict = Depends(staff_only)):
    doc = {"_id": f"N{secrets.token_hex(5)}", **event_doc(body), "edited": True, "updated_at": now_iso(), "added_by": user["_id"], "added_name": user["name"]}
    db.calendar.insert_one(doc)
    return event_out(doc, True)


@router.put("/calendar/{event_id}", tags=["calendar"])
def edit_event(event_id: str, body: EventIn, user: dict = Depends(staff_only)):
    own_event(event_id, user)
    db.calendar.update_one({"_id": event_id}, {"$set": {**event_doc(body), "edited": True, "updated_at": now_iso()}})
    return event_out(db.calendar.find_one({"_id": event_id}), True)


@router.delete("/calendar/{event_id}", status_code=204, tags=["calendar"])
def delete_event(event_id: str, user: dict = Depends(staff_only)):
    own_event(event_id, user)
    db.calendar.delete_one({"_id": event_id})


EVENT_COLUMNS = {
    "id": r"^(event )?id$", "title": r"^event|activity|^title", "category": r"^category", "description": r"description|scope",
    "start": r"^start|^date$|^from", "end": r"^end|^to$", "semester": r"^sem", "led_by": r"^led by|committee",
    "coordinator": r"coordinator|in charge|in-charge", "team": r"student team", "date_status": r"^date status",
    "status": r"^status", "remarks": r"remarks|notes",
}


@router.post("/admin/calendar/import", tags=["calendar"])
def import_events(data: bytes = Depends(upload), user: dict = Depends(admin_only)):
    """Add the calendar workbook. A later upload updates events, except the ones edited here in the portal."""
    # The workbook also has a dashboard and a month view. Only the full list has both a start and a status column.
    rows = read_table(data, EVENT_COLUMNS, ("title", "start", "led_by", "coordinator"))
    known = {e["_id"]: e for e in db.calendar.find()}
    result = {"added": 0, "updated": 0, "kept": 0, "undated": 0, "errors": []}
    for row in rows:
        title = text(row.get("title"))
        if not title:
            continue
        values = {k: text(row.get(k)) for k in EVENT_COLUMNS if k not in ("id", "start", "end")}
        start, end = as_date(row.get("start")), as_date(row.get("end"))
        unread = next((text(row.get(k)) for k, v in (("start", start), ("end", end)) if text(row.get(k)) and not v), "")
        if unread:
            result["errors"].append(f"{title}: the date “{unread}” could not be read.")
            continue
        values["status"] = next((s for s in STATUSES if s.lower() == values.get("status", "").lower()), "Planned")
        try:
            doc = event_doc(EventIn(**values, start=start, end=end))
        except ValueError as e:
            result["errors"].append(f"{title}: {e.errors()[0]['msg'].removeprefix('Value error, ')}.")
            continue
        key = text(row.get("id")) or digest(title, start or "")
        if key in known and known[key].get("edited"):
            result["kept"] += 1
            continue
        db.calendar.update_one({"_id": key}, {"$set": {**doc, "updated_at": now_iso()}}, upsert=True)
        result["updated" if key in known else "added"] += 1
        result["undated"] += not start
        known.setdefault(key, {})
    return result


# ---- committees and forums ----


def member_out(m: dict) -> dict:
    return {"id": m["_id"], **{k: m[k] for k in ("group", "team", "role", "name", "usn", "section")}}


def known_students() -> dict[str, dict]:
    """Everyone we know as a student, by register number: class lists first, then accounts."""
    people: dict[str, dict] = {}
    for s in db.class_list.find():
        people[s["_id"]] = {"name": s["name"], "usn": s["usn"], "section": s["section"], "account": False, "class_id": "none"}
    for u in db.users.find({"role": "student"}, {"name": 1, "usn": 1, "section": 1, "class_id": 1}):
        key = usn_key(u.get("usn"))
        if key:
            old = people.get(key, {})
            people[key] = {
                "name": u["name"], "usn": u["usn"], "section": u.get("section") or old.get("section", ""), "account": True, "class_id": u.get("class_id") or "none",
            }
    return people


@router.get("/memberships/mine", tags=["committees"])
def my_memberships(user: dict = Depends(current_user)):
    key = usn_key(user.get("usn")) if user["role"] == "student" else ""
    return [member_out(m) for m in db.memberships.find({"keys": key}).sort([("group", 1), ("role", 1)])] if key else []


@router.get("/memberships", tags=["committees"])
def memberships(user: dict = Depends(staff_only)):
    """Every member, the student they were matched to, and possible matches by name for someone to confirm."""
    people = known_students()
    by_name: dict[str, list[dict]] = {}
    for p in people.values():
        by_name.setdefault(name_key(p["name"]), []).append(p)
    out = []
    for m in db.memberships.find().sort([("group", 1), ("name", 1)]):
        match = next((people[k] for k in m["keys"] if k in people), None)
        maybe = [] if match else by_name.get(name_key(m["name"]), []) if name_key(m["name"]) else []
        # Lists sometimes carry someone else's number, so say when the two names have nothing in common.
        odd = bool(match) and len(m["keys"]) == 1 and not {*name_key(m["name"]).split()} & {*name_key(match["name"]).split()}
        out.append({**member_out(m), "match": match, "maybe": maybe[:5], "check_name": odd})
    return out


def member_doc(body: MemberIn) -> dict:
    key = usn_key(body.usn)
    return {**body.model_dump(), "keys": [key] if key else [], "updated_at": now_iso()}


@router.post("/admin/memberships", status_code=201, tags=["committees"])
def add_member(body: MemberIn, user: dict = Depends(admin_only)):
    doc = {"_id": secrets.token_hex(10), **member_doc(body)}
    db.memberships.insert_one(doc)
    return member_out(doc)


@router.put("/admin/memberships/{member_id}", tags=["committees"])
def edit_member(member_id: str, body: MemberIn, user: dict = Depends(admin_only)):
    old = db.memberships.find_one({"_id": member_id})
    if not old:
        raise HTTPException(404, "This member no longer exists.")
    doc = member_doc(body)
    if doc["usn"] == old["usn"] and name_key(doc["name"]) == name_key(old["name"]):
        doc["keys"] = old["keys"]   # still the same person, so a confirmed match stays
    db.memberships.update_one({"_id": member_id}, {"$set": doc})
    return member_out({"_id": member_id, **doc})


@router.delete("/admin/memberships/{member_id}", status_code=204, tags=["committees"])
def delete_member(member_id: str, user: dict = Depends(admin_only)):
    db.memberships.delete_one({"_id": member_id})


@router.post("/admin/memberships/{member_id}/match", tags=["committees"])
def confirm_match(member_id: str, body: LinkIn, user: dict = Depends(admin_only)):
    """Say that a listed member is this student, when the list has another number or none."""
    key = usn_key(body.usn)
    if key not in known_students():
        raise HTTPException(404, "No student has this register number.")
    m = db.memberships.find_one_and_update({"_id": member_id}, {"$addToSet": {"keys": key}}, return_document=True)
    if not m:
        raise HTTPException(404, "This member no longer exists.")
    return member_out(m)


MEMBER_COLUMNS = {
    "group": r"^(committee|forum|group|club)", "team": r"^team", "role": r"^role|responsib|position", "name": r"name",
    "usn": r"\busn\b|register|reg\.? ?no|roll", "section": r"section|^class",
}


@router.post("/admin/memberships/import", tags=["committees"])
def import_members(data: bytes = Depends(upload), user: dict = Depends(admin_only)):
    """Add committee lists. Each committee in the file replaces what was there; confirmed matches are kept."""
    docs, errors = [], []
    for row in read_table(data, MEMBER_COLUMNS, ("group", "name")):
        values = {k: text(row.get(k)) for k in MEMBER_COLUMNS}
        values["role"] = values["role"] or "Member"
        if not values["name"]:
            continue
        try:
            docs.append({"_id": secrets.token_hex(10), **member_doc(MemberIn(**values))})
        except ValueError as e:
            errors.append(f"{values['name']}: {e.errors()[0]['msg']}.")
    if not docs:
        raise HTTPException(422, "The file has no members in it.")
    groups = sorted({d["group"] for d in docs})
    old = list(db.memberships.find({"group": {"$in": groups}}))
    confirmed = {(m["group"], usn_key(m["usn"]), name_key(m["name"])): m["keys"] for m in old}
    for d in docs:
        d["keys"] = sorted({*d["keys"], *confirmed.get((d["group"], usn_key(d["usn"]), name_key(d["name"])), [])})
    # Put the new list in before taking the old one out, so a failure never leaves a committee empty.
    db.memberships.insert_many(docs)
    db.memberships.delete_many({"_id": {"$in": [m["_id"] for m in old]}})
    return {"added": len(docs), "groups": groups, "errors": errors}


# ---- class lists ----


def with_roles(rows: list[dict]) -> list[dict]:
    held: dict[str, list[dict]] = {}
    for m in db.memberships.find({"keys": {"$in": [s["_id"] for s in rows]}}):
        for key in m["keys"]:
            held.setdefault(key, []).append({k: m[k] for k in ("group", "team", "role")})
    return [
        {"id": s["_id"], **{k: s[k] for k in ("name", "usn", "section", "semester", "added_by")}, "roles": held.get(s["_id"], [])}
        for s in rows
    ]


@router.get("/class-list", tags=["class list"])
def class_list(user: dict = Depends(staff_only)):
    return with_roles(list(db.class_list.find().sort([("section", 1), ("name", 1)])))


STUDENT_COLUMNS = {
    "usn": r"\busn\b|register|reg\.? ?no|roll", "name": r"name", "section": r"section|^class", "semester": r"^sem",
}


@router.post("/class-list/import", tags=["class list"])
def import_class(data: bytes = Depends(upload), user: dict = Depends(staff_only)):
    """A teacher uploads a class list. Each student is saved by register number and matched to the committees."""
    rows, errors = {}, []
    for row in read_table(data, STUDENT_COLUMNS, ("usn", "name")):
        values = {k: text(row.get(k)) for k in STUDENT_COLUMNS}
        if not values["name"] and not values["usn"]:
            continue
        key = usn_key(values["usn"])
        try:
            if not key:
                raise HTTPException(422, "the register number is missing or not valid")
            if key in rows:
                raise HTTPException(422, "this register number is in the file twice")
            rows[key] = StudentIn(**values).model_dump()
        except HTTPException as e:
            errors.append(f"{values['name'] or values['usn']}: {e.detail}.")
        except ValueError as e:
            errors.append(f"{values['name'] or values['usn']}: {e.errors()[0]['msg']}.")
    known = {s["_id"] for s in db.class_list.find({"_id": {"$in": list(rows)}}, {"_id": 1})}
    for key, s in rows.items():
        # A list without a section or semester column does not wipe the ones saved before.
        keep = {k: v for k, v in s.items() if v}
        blank = {k: "" for k in s if k not in keep}
        change = {"$set": {**keep, "added_by": user["name"], "updated_at": now_iso()}}
        db.class_list.update_one({"_id": key}, {**change, **({"$setOnInsert": blank} if blank else {})}, upsert=True)
    students = with_roles(list(db.class_list.find({"_id": {"$in": list(rows)}})))
    return {
        "added": len(rows) - len(known), "updated": len(known), "in_committees": sum(bool(s["roles"]) for s in students),
        "errors": errors,
    }


@router.delete("/class-list/{key}", status_code=204, tags=["class list"])
def remove_student(key: str, user: dict = Depends(admin_only)):
    db.class_list.delete_one({"_id": key})
