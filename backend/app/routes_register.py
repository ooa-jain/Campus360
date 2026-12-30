import csv
import io
import secrets
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pymongo.errors import DuplicateKeyError

from .config import now_iso, today
from .db import db, is_sample
from .reference import PILLARS, RECOGNITIONS
from .routes_events import certificate
from .routes_requests import notify
from .schemas import CheckIn, RecognitionIn
from .security import academic, staff_only

router = APIRouter(prefix="/api", tags=["register"])
MonthQ = Query(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$")


def last_friday(day: date) -> date:
    return day - timedelta(days=(day.weekday() - 4) % 7)


def fridays(month: str) -> list[str]:
    """Fridays in the month that have already come round."""
    year, m = map(int, month.split("-"))
    day = date(year, m, 1)
    day += timedelta(days=(4 - day.weekday()) % 7)
    found = []
    while day.month == m and day <= today():
        found.append(day.isoformat())
        day += timedelta(days=7)
    return found


def month_over(month: str) -> bool:
    """True once the month's last Friday has come round, so a letter can speak for the whole month."""
    year, m = map(int, month.split("-"))
    first_of_next = date(year + m // 12, m % 12 + 1, 1)
    return last_friday(first_of_next - timedelta(days=1)) <= today()


def default_month() -> str:
    return last_friday(today()).isoformat()[:7]


def month_rows(month: str, student_id: str | None = None) -> list[dict]:
    """One row per student. A week nobody recorded counts as zero, so gaps show up in the score."""
    weeks = fridays(month)
    who = {"role": "student", "active": True, **({"_id": student_id} if student_id else {})}
    students = list(db.users.find(who).sort("name", 1))
    ids = [s["_id"] for s in students]
    checks: dict[str, dict] = {i: {} for i in ids}
    for c in db.checks.find({"week": {"$in": weeks}, "student_id": {"$in": ids}}):
        checks[c["student_id"]][c["week"]] = {p: bool(c["pillars"].get(p)) for p in PILLARS}
    done = db.requests.find({"status": "approved", "student_id": {"$in": ids}}, {"student_id": 1, "date_from": 1})
    approved = {d["student_id"] for d in done if d["date_from"][:7] <= month}
    over = month_over(month)
    awards: dict[str, list] = {i: [] for i in ids}
    for r in db.recognitions.find({"month": month, "student_id": {"$in": ids}}):
        awards[r["student_id"]].append({"code": r["_id"], "type": r["type"], "label": RECOGNITIONS[r["type"]]})
    rows = []
    for s in students:
        mine = checks[s["_id"]]
        ticks = sum(sum(w.values()) for w in mine.values())
        on_track = bool(weeks) and ticks == 4 * len(weeks) and s["_id"] in approved
        rows.append({
            "student_id": s["_id"], "name": s["name"], "usn": s.get("usn", ""), "section": s.get("section", ""), "class_id": s.get("class_id") or "none",
            "weeks": mine, "score": round(100 * ticks / (4 * len(weeks))) if weeks else 0,
            "has_approved": s["_id"] in approved,
            "on_track": on_track, "eligible": on_track and over,
            "recognitions": awards[s["_id"]],
        })
    return rows


@router.get("/register")
def register(month: str | None = MonthQ, user: dict = Depends(academic)):
    month = month or default_month()
    only = user["_id"] if user["role"] == "student" else None
    return {
        "month": month, "latest_month": default_month(), "weeks": fridays(month),
        "pillars": PILLARS, "rows": month_rows(month, only),
    }


@router.put("/register")
def tick(body: CheckIn, user: dict = Depends(staff_only)):
    if body.week.weekday() != 4 or body.week > today():
        raise HTTPException(422, "Checks are recorded for a Friday that has already come round.")
    if not db.users.find_one({"_id": body.student_id, "role": "student"}):
        raise HTTPException(404, "Student not found.")
    week = body.week.isoformat()
    db.checks.update_one(
        {"_id": f"{body.student_id}:{week}"},
        {"$set": {
            "student_id": body.student_id, "week": week, f"pillars.{body.pillar}": body.value,
            "by": user["name"], "updated_at": now_iso(),
        }},
        upsert=True,
    )
    return {"ok": True}


def safe_cell(value) -> str:
    """Stop Excel from running a name that starts like a formula."""
    text = str(value)
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


@router.get("/register/export.csv")
def export(month: str | None = MonthQ, class_id: str = "", user: dict = Depends(staff_only)):
    month = month or default_month()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Register number", "Name", "Section", "Week", *PILLARS.values(), "Month score %", "Recognition"])
    for r in month_rows(month):
        if class_id and r["class_id"] != class_id:
            continue
        for week in fridays(month):
            ticks = r["weeks"].get(week)
            marks = [("Yes" if ticks[p] else "No") if ticks else "Not recorded" for p in PILLARS]
            awards = "; ".join(a["label"] for a in r["recognitions"])
            w.writerow([safe_cell(x) for x in (r["usn"], r["name"], r["section"], week, *marks, r["score"], awards)])
    # The byte order mark makes Excel read the file as UTF-8.
    return Response(
        "﻿" + buf.getvalue(), media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="aol-register-{month}.csv"'},
    )


def letter(r: dict) -> dict:
    keys = ("type", "name", "month", "events", "issued_by", "issued_at", "sample")
    return {"code": r["_id"], "label": RECOGNITIONS[r["type"]], **{k: r[k] for k in keys}}


@router.post("/recognitions", status_code=201)
def issue(body: RecognitionIn, user: dict = Depends(staff_only)):
    row = next(iter(month_rows(body.month, body.student_id)), None)
    if not row:
        raise HTTPException(404, "Student not found.")
    if not row["eligible"]:
        raise HTTPException(409, "Recognition opens after the month's last Friday. It needs an approved activity and all four pillars ticked every Friday.")
    done = db.requests.find({"student_id": body.student_id, "status": "approved"}).sort("date_from", -1)
    events = list(dict.fromkeys(d["event"] for d in done if d["date_from"][:7] <= body.month))[:3]
    doc = {
        "_id": secrets.token_hex(6).upper(), "student_id": body.student_id, "name": row["name"], "usn": row["usn"],
        "month": body.month, "type": body.type, "events": events,
        "issued_by": user["name"], "issued_at": now_iso(), "sample": is_sample(),
    }
    try:
        db.recognitions.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(409, "This recognition was already issued for the month.")
    notify([body.student_id], f"You received: {RECOGNITIONS[body.type]}", "/account")
    return letter(doc)


@router.get("/recognitions")
def list_recognitions(user: dict = Depends(academic)):
    query = {"student_id": user["_id"]} if user["role"] == "student" else {}
    return [letter(r) for r in db.recognitions.find(query).sort("issued_at", -1)]


@router.get("/verify/{code}")
def verify(code: str):
    """Public check that a letter or an event certificate is real. Shows only what is printed on it."""
    code = code.strip().upper()
    r = db.recognitions.find_one({"_id": code})
    found = letter(r) if r else certificate(db.signups.find_one({"code": code}))
    if not found:
        raise HTTPException(404, "No letter has this code.")
    return found
