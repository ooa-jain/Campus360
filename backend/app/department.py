"""What the department sets up once: the specializations, who teaches which subject in which section, the timetable, and who verifies proof."""
import re
from datetime import date, datetime, time

from .db import db
from .directory import name_of
from .reference import semester_of
from .sheets import text

DUTIES = {"area_chair": "Area chair", "program_coordinator": "Program coordinator"}
DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def setup() -> dict:
    return {"specializations": [], "plan_template": "", **(db.settings.find_one({"_id": "department"}, {"_id": 0}) or {})}


def holders(duty: str) -> list[dict]:
    return list(db.users.find({"duties": duty, "role": "faculty", "active": True}))


# ---- which group of students a line is for ----


def section_of(value) -> str:
    """A, Sec A and Section - A are the same section."""
    return re.sub(r"\bsec(tion)?\b|[^a-z0-9]", "", text(value).lower()).upper()


def group_of(row: dict) -> dict:
    return {"semester": semester_of(text(row.get("semester"))), "section": section_of(row.get("section")), "specialization": text(row.get("specialization"))[:60]}


def is_for(row: dict, who: dict) -> bool:
    """An empty cell in the list means everyone. A student without a specialization fits every specialization of the section."""
    mine, special = group_of(who), name_of(row["specialization"])
    return (row["semester"] in ("", mine["semester"]) and row["section"] in ("", mine["section"])
            and (not special or not mine["specialization"] or special == name_of(mine["specialization"])))


def teachers_of(course: dict, student: dict, rows: list[dict] | None = None, people: dict | None = None) -> list[dict]:
    """Who teaches this subject to this student. Without a line in the faculty mapping it is the teacher in charge of the course."""
    rows = list(db.teaching.find({"code": course["_id"]})) if rows is None else rows
    ids = list(dict.fromkeys(r["faculty_id"] for r in rows if r["code"] == course["_id"] and is_for(r, student)))
    if ids and people is None:
        people = {u["_id"]: u["name"] for u in db.users.find({"_id": {"$in": ids}, "active": True}, {"name": 1})}
    return [{"id": i, "name": people[i]} for i in ids if i in people] or [{"id": course["faculty_id"], "name": course["faculty_name"]}]


# ---- the timetable ----


def slots_of(student: dict) -> list[dict]:
    """The week of one student, or of one class."""
    found = [r for r in db.timetable.find() if is_for(r, student)]
    return sorted(found, key=lambda r: (r["day"], r["time_from"]))


def class_times(slots: list[dict], code: str, days: list[str]) -> list[dict]:
    """When this subject is taught on each of these days, for the days on which it is."""
    first: dict[int, dict] = {}
    for s in slots:
        if s["code"] == code:
            first.setdefault(s["day"], s)
    return [{"day": d, "time_from": s["time_from"], "time_to": s["time_to"]} for d in days if (s := first.get(date.fromisoformat(d).weekday()))]


def as_day(value) -> int | None:
    word = text(value).lower()[:3]
    return next((i for i, d in enumerate(DAYS) if word and len(word) == 3 and d.lower().startswith(word)), None)


def as_clock(value) -> str | None:
    """9:00, 09.00, 9 am, 2:30 PM or a time cell from Excel. 1:30 without am or pm is in the afternoon: no class starts at night."""
    if isinstance(value, (time, datetime)):
        return f"{value.hour + 12 * (1 <= value.hour <= 6):02d}:{value.minute:02d}"
    if isinstance(value, float) and 0 < value < 1:   # a time cell without a time format
        return f"{round(value * 1440) // 60:02d}:{round(value * 1440) % 60:02d}"
    found = re.fullmatch(r"(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*([ap])?\.?m?\.?", text(value).lower())
    if not found:
        return None
    hour, minute, half = int(found[1]), int(found[2] or 0), found[3]
    if half:
        if not 1 <= hour <= 12:
            return None
        hour = hour % 12 + (12 if half == "p" else 0)
    elif 1 <= hour <= 6:
        hour += 12
    return f"{hour:02d}:{minute:02d}" if hour < 24 and minute < 60 else None
