"""Sample data for DEMO_MODE. Every person, event and date here is made up."""
from datetime import timedelta

from .config import settings, today
from .db import db
from .reference import PILLARS
from .routes_register import last_friday
from .routes_requests import COURSE_KEYS
from .security import hash_password

COLLECTIONS = ("users", "courses", "requests", "checks", "recognitions", "notifications", "counters", "calendar", "memberships", "class_list")

COURSES = [
    ("BBA401", "Financial Management", "Capital budgeting", "CA-2 case analysis", 4, "faculty-a"),
    ("BBA402", "Marketing Strategy", "STP and positioning", "Brand audit deck", 3, "faculty-b"),
    ("BBA403", "Organisational Behaviour", "Leadership and conflict", "Simulation quiz", 3, "faculty-c"),
    ("BBA404", "Business Analytics", "Regression and decision trees", "CA-2 lab", 8, "faculty-a"),
]

# student, event, track, start day, end day, courses, status, plan, hours per entry, outcomes, reflection, feedback
REQUESTS = [
    ("a", "Inter-college management fest", "College fests", -42, -39, ["BBA401", "BBA402"], "approved",
     "Write a capital budgeting note on the fest sponsorship tiers and finish the CA-2 workbook.", [3, 2, 2],
     ["PO1", "PO2", "PO3"], "Ran the sponsorship budget and used break-even analysis to set the sponsor tiers.",
     "Good link between theory and the event budget."),
    ("a", "Zonal basketball championship", "University sports", -10, -5, ["BBA401", "BBA403"], "submitted",
     "Solve the working capital problem set and write a team dynamics reflection.", [4, 3], [], "", ""),
    ("b", "Rural enterprise field study", "Experiential learning", 1, 4, ["BBA404"], "requested", "", [], [], "", ""),
    ("c", "Startup incubation fellowship", "Earn While You Learn", -1, 3, ["BBA404"], "planned",
     "Regression forecast on one dataset, with a short summary.", [2.5], [], "", ""),
    ("c", "Campus venture showcase", "Earn While You Learn", -35, -33, ["BBA402"], "approved",
     "Prepare a positioning statement for two showcase ventures.", [3], ["PO1", "PO5"],
     "Compared two venture pitches and rebuilt one positioning statement.",
     "Clear thinking. Keep the customer evidence in the next one."),
    ("d", "National case competition", "College fests", -28, -26, ["BBA402", "BBA403"], "approved",
     "Turn your case deck into a brand audit and complete the leadership quiz.", [2, 2, 2], ["PO3", "PO5"],
     "Led the marketing section and defended it in the final round.", "Strong audit."),
    ("d", "Spring cultural fest planning", "College fests", 12, 15, ["BBA401"], "requested", "", [], [], "", ""),
    ("e", "University football trials", "University sports", -2, 1, ["BBA403"], "planned",
     "Keep a conflict diary during the trials and relate it to two course models.", [], [], "", ""),
    ("f", "Community audit immersion", "Experiential learning", -20, -16, ["BBA401", "BBA404"], "approved",
     "Build a cash flow sheet for one community shop and test one regression.", [4, 4, 4], ["PO1", "PO4", "PO5"],
     "Helped a small shop track credit sales for the first time.", "Very good field evidence."),
]
SELF_STUDY = "I will finish the LMS module, use peer notes for the missed classes and ask for a compensatory assessment date."


def _people() -> list[dict]:
    people = [{"_id": "admin-a", "role": "admin", "name": "Office Admin", "email": "admin@example.com", "department": "Academic office"}]
    for x in "ABC":
        people.append({
            "_id": f"faculty-{x.lower()}", "role": "faculty", "name": f"Course in-charge {x}",
            "email": f"faculty.{x.lower()}@example.com", "department": "Management Studies",
        })
    for i, x in enumerate("ABCDEFGH", 1):
        people.append({
            "_id": f"student-{x.lower()}", "role": "student", "name": f"Student {x}",
            "email": f"student.{x.lower()}@example.com", "usn": f"SAMPLE-{i:03d}",
            "section": "BA"[i % 2], "semester": "IV", "department": "BBA",
        })
    return people


def seed_demo(wipe: bool = False) -> None:
    if wipe:
        for name in COLLECTIONS:
            db[name].delete_many({})
    elif db.users.find_one({}):
        return

    day = today()

    def on(shift: int) -> str:
        return (day + timedelta(days=shift)).isoformat()

    def at(days_ago: int) -> str:
        return f"{on(-days_ago)}T10:00:00+05:30"

    shared = {
        "password": hash_password(settings.demo_password), "active": True, "demo": True,
        "token_version": 0, "must_change_password": False,
    }
    people = {p["_id"]: p for p in _people()}
    db.users.insert_many([{**p, **shared} for p in people.values()])

    courses = {
        code: {"name": n, "concept": k, "assessment": a, "hours": h, "faculty_id": f, "faculty_name": people[f]["name"]}
        for code, n, k, a, h, f in COURSES
    }
    db.courses.insert_many([{"_id": code, **c} for code, c in courses.items()])

    for i, row in enumerate(REQUESTS, 1):
        s, event, track, start, end, codes, status, plan, logged, outcomes, reflection, feedback = row
        st = people[f"student-{s}"]
        picked = [{"code": c, **{k: courses[c][k] for k in COURSE_KEYS}} for c in codes]
        lead = picked[0]["faculty_name"]
        sent = 3 - start if start < 0 else 2
        reviewed = max(-end - 2, 0)

        def line(days_ago: int, by: str, role: str, action: str, note: str = "") -> dict:
            return {"at": at(days_ago), "by": by, "role": role, "action": action, "note": note}

        timeline = [line(sent, st["name"], "student", "Request sent")]
        if plan:
            timeline.append(line(sent - 1, lead, "faculty", "Academic plan prescribed"))
        if status in ("submitted", "approved"):
            timeline.append(line(reviewed + 1, st["name"], "student", "Sent for review"))
        if status == "approved":
            timeline.append(line(reviewed, lead, "faculty", "Approved", feedback))
        db.requests.insert_one({
            "_id": f"EAA-{day.year}-{i:04d}", "student_id": st["_id"], "student_name": st["name"],
            "usn": st["usn"], "section": st["section"], "event": event, "track": track,
            "date_from": on(start), "date_to": on(end), "late": False,
            "courses": picked, "faculty_ids": list(dict.fromkeys(c["faculty_id"] for c in picked)),
            "hours_required": sum(c["hours"] for c in picked), "hours_logged": sum(logged),
            "sdl": SELF_STUDY, "status": status,
            "plan": plan, "plan_by": lead if plan else "", "plan_due": on(end + 5) if plan else None,
            "work": [
                {"id": f"w{i}{k}", "date": on(min(end, 0) - k), "hours": h, "note": f"Worked on part {k + 1} of the plan.", "link": ""}
                for k, h in enumerate(logged)
            ],
            "returned": "", "feedback": feedback, "reviewed_by": lead if status == "approved" else "",
            "outcomes": outcomes, "reflection": reflection,
            "timeline": timeline, "created_at": at(sent), "updated_at": timeline[-1]["at"],
        })
    db.counters.insert_one({"_id": f"requests-{day.year}", "n": len(REQUESTS)})

    # Ten weeks of Friday checks, enough to always cover the whole previous month. Students C and F are complete, the others have gaps.
    for w in range(10):
        week = (last_friday(day) - timedelta(days=7 * w)).isoformat()
        for i, s in enumerate("abcdefgh"):
            pillars = {
                p: s in "cf" or (i * 3 + w * 5 + k * 7) % 11 > 2 + w // 3
                for k, p in enumerate(PILLARS)
            }
            db.checks.insert_one({
                "_id": f"student-{s}:{week}", "student_id": f"student-{s}", "week": week,
                "pillars": pillars, "by": "Course in-charge A", "updated_at": f"{week}T16:00:00+05:30",
            })

    notes = [
        ("faculty-a", "Student B sent a request: Rural enterprise field study", "/faculty", 2),
        ("faculty-a", "Student A sent work for review: Zonal basketball championship", "/faculty", 4),
        ("student-c", "Your plan for Startup incubation fellowship is ready", "/student", 3),
    ]
    db.notifications.insert_many([
        {"_id": f"n{i}", "user_id": u, "text": t, "link": link, "read": False, "at": at(ago)}
        for i, (u, t, link, ago) in enumerate(notes)
    ])
