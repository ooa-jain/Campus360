"""Sample data for DEMO_MODE. Every person, event and date here is made up."""
from datetime import timedelta
from functools import lru_cache

from .config import academic_year, settings, today
from .db import db
from .reference import PILLARS
from .routes_calendar import name_key, usn_key
from .routes_register import last_friday
from .routes_requests import COURSE_KEYS, missed_days
from .security import hash_password
from .seed_campus import seed_campus

COLLECTIONS = (
    "users", "classes", "courses", "requests", "checks", "recognitions", "notifications", "counters", "files",
    "calendar", "memberships", "class_list", "members", "events", "signups", "fest_teams", "forms", "form_answers", "codes",
)

COURSES = [
    ("BBA401", "Financial Management", "Capital budgeting", "CA-2 case analysis", 4, "faculty-a"),
    ("BBA402", "Marketing Strategy", "STP and positioning", "Brand audit deck", 3, "faculty-b"),
    ("BBA403", "Organisational Behaviour", "Leadership and conflict", "Simulation quiz", 3, "faculty-c"),
    ("BBA404", "Business Analytics", "Regression and decision trees", "CA-2 lab", 8, "faculty-a"),
]

# student, event, track, start day, end day, college calendar event, subjects, outcomes, reflection.
# Each subject: course, status, the teacher's activities, hours logged on each, feedback.
REQUESTS = [
    ("a", "Inter-college management fest", "College fests", -42, -39, "", [
        ("BBA401", "approved", ["Write a capital budgeting note on the sponsorship tiers", "Finish the CA-2 workbook"], [2, 2], "Good link between theory and the event budget."),
        ("BBA402", "approved", ["Prepare a one-page positioning of the fest"], [3], "Sharp positioning."),
    ], ["PO1", "PO2", "PO3"], "Ran the sponsorship budget and used break-even analysis to set the sponsor tiers."),
    ("a", "Zonal basketball championship", "University sports", 3, 5, "", [
        ("BBA401", "submitted", ["Solve the working capital problem set", "Summarise unit 3 in one page"], [2, 2], ""),
        ("BBA403", "planned", ["Read chapter 5 on conflict", "Write a team dynamics reflection"], [1.5], ""),
    ], [], ""),
    ("a", "Cultural fest prelims", "College fests", 12, 13, "S7", [("BBA402", "requested", [], [], "")], [], ""),
    ("b", "Rural enterprise field study", "Experiential learning", 7, 10, "", [("BBA404", "requested", [], [], "")], [], ""),
    ("c", "Startup incubation fellowship", "Earn While You Learn", 5, 8, "", [
        ("BBA404", "planned", ["Regression forecast on one dataset", "Write a short summary"], [4], "")], [], ""),
    ("c", "Campus venture showcase", "Earn While You Learn", -35, -33, "", [
        ("BBA402", "approved", ["Prepare a positioning statement for two ventures"], [3], "Clear thinking. Keep the customer evidence in the next one."),
    ], ["PO1", "PO5"], "Compared two venture pitches and rebuilt one positioning statement."),
    ("d", "National case competition", "College fests", -28, -26, "", [
        ("BBA402", "approved", ["Turn your case deck into a brand audit"], [3], "Strong audit."),
        ("BBA403", "approved", ["Complete the leadership quiz", "List three conflicts your team solved"], [2, 1], "Good examples."),
    ], ["PO3", "PO5"], "Led the marketing section and defended it in the final round."),
    ("d", "Cultural fest prelims", "College fests", 12, 13, "S7", [("BBA401", "requested", [], [], "")], [], ""),
    ("e", "University football trials", "University sports", 1, 2, "", [
        ("BBA403", "planned", ["Keep a conflict diary during practice", "Relate it to two course models"], [], "")], [], ""),
    ("f", "Community audit immersion", "Experiential learning", -20, -16, "", [
        ("BBA401", "approved", ["Build a cash flow sheet for one community shop"], [4], "Very good field evidence."),
        ("BBA404", "approved", ["Test one regression on the shop's sales", "Explain the result to the owner"], [4, 4], "Clear and honest."),
    ], ["PO1", "PO4", "PO5"], "Helped a small shop track credit sales for the first time."),
    # Three more for the same fest and the same class, so a teacher can answer all of them with one plan.
    ("b", "Cultural fest prelims", "College fests", 12, 13, "S7", [("BBA401", "requested", [], [], "")], [], ""),
    ("e", "Cultural fest prelims", "College fests", 12, 13, "S7", [("BBA401", "requested", [], [], "")], [], ""),
    ("h", "Cultural fest prelims", "College fests", 12, 13, "S7", [("BBA401", "requested", [], [], "")], [], ""),
]
# team, student, role: the only ones who may go to a fest at another college
FEST_TEAMS = [("Dance", "a", "Coordinator"), ("Dance", "b", "Member"), ("Dance", "d", "Member"), ("Music", "e", "Captain"), ("Quiz", "c", "Member")]
# title, category, first day, last day (counted from today), semester, led by
EVENTS = [
    ("Inter-class quiz", "Co-Scholastic (Student-led)", -1, -1, "All", "Sample Quiz Club"),
    ("Debate finals", "Co-Scholastic (Student-led)", 0, 0, "All", "Sample Debate Forum"),
    ("Continuous assessment 1", "Continuous Assessment", -4, 8, "2, 4, 6", "Course in-charge A"),
    ("Marketing workshop", "Academic (Area Chair-led)", 1, 2, "4", "Course in-charge B"),
    ("Faculty development session", "Committee-led", 3, 3, "Faculty", "Office Admin"),
    ("Tree planting drive", "Committee-led", 6, 6, "All", "Sample Green Forum"),
    ("Cultural fest prelims", "Co-Scholastic (Student-led)", 12, 13, "All", "Sample Cultural Team"),
    ("Industry visit", "Experiential Learning", None, None, "4", "Course in-charge C"),
    ("Inter-department basketball tournament", "Sports", 16, 17, "All", "Sample Sports Council"),
    ("Annual management fest", "Co-Scholastic (Student-led)", 20, 22, "All", "Sample Student Council"),
]
# student, committee, team, role
MEMBERS = [
    ("a", "Sample Cultural Team", "Dance", "Coordinator"), ("a", "Sample Student Council", "", "Treasurer"),
    ("b", "Sample Debate Forum", "", "Member"), ("c", "Sample Green Forum", "Logistics", "Member"),
    ("d", "Sample Cultural Team", "Music", "Member"),
]
# class, class teacher, a teacher who takes a subject there. Course in-charge A handles both.
CLASSES = [("a", "faculty-a", "faculty-c"), ("b", "faculty-b", "faculty-a")]
SELF_STUDY = "I will use peer notes for the classes I miss."


@lru_cache(1)
def _hashed(password: str) -> str:
    """Hashing is slow on purpose, and every sample account has the same password."""
    return hash_password(password)


def _people() -> list[dict]:
    people = [{"_id": "admin-a", "role": "admin", "name": "Office Admin", "email": "admin@example.com", "department": "Academic office",
               "official_email": "admin@example.com", "personal_email": "office.admin@example.com"}]
    for x in "ABC":
        people.append({
            "_id": f"faculty-{x.lower()}", "role": "faculty", "name": f"Course in-charge {x}",
            "email": f"faculty.{x.lower()}@example.com", "department": "Management Studies",
            "official_email": f"faculty.{x.lower()}@example.com", "personal_email": f"in-charge.{x.lower()}@example.com", "employee_id": f"EMP-{ord(x) - 64:03d}",
        })
    subjects = ("Finance", "Marketing", "Finance", "Marketing", "Human Resources", "Finance", "Marketing", "Business Analytics")
    for i, x in enumerate("ABCDEFGH", 1):
        lead = "AB"[i % 2 == 0]   # each section has its own class teacher
        people.append({
            "_id": f"student-{x.lower()}", "role": "student", "name": f"Student {x}",
            "email": f"student.{x.lower()}@example.com", "usn": f"SAMPLE-{i:03d}",
            "section": "BA"[i % 2], "semester": "IV", "department": "BBA", "personal_email": f"student.{x.lower()}@example.com",
            "class_name": "BBA", "year": "2nd year", "academic_year": academic_year(),
            "username": f"student.{x.lower()}", "degree": "BBA", "specialization": subjects[i - 1], "class_id": f"class-{lead.lower()}",
            "class_teacher_id": f"faculty-{lead.lower()}", "class_teacher_name": f"Course in-charge {lead}",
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
        "password": _hashed(settings.demo_password), "active": True, "demo": True,
        "token_version": 0, "must_change_password": False,
    }
    people = {p["_id"]: p for p in _people()}
    db.users.insert_many([{**p, **shared} for p in people.values()])
    db.classes.insert_many([{
        "_id": f"class-{x}", "name": f"BBA · Sem IV · Section {x.upper()}", "teacher_id": lead, "teacher_name": people[lead]["name"], "also": [other],
        "degree": "BBA", "specialization": "", "class_name": "BBA", "section": x.upper(), "semester": "IV", "department": "BBA", "created_at": at(150),
    } for x, lead, other in CLASSES])

    courses = {
        code: {"name": n, "concept": k, "assessment": a, "hours": h, "faculty_id": f, "faculty_name": people[f]["name"], "semester": "IV"}
        for code, n, k, a, h, f in COURSES
    }
    db.courses.insert_many([{"_id": code, **c} for code, c in courses.items()])

    n = 0
    for t, (s, event, track, start, end, known, subjects, outcomes, reflection) in enumerate(REQUESTS, 1):
        st = people[f"student-{s}"]
        sent = 12 - start if start < 0 else 4   # days ago
        due = start - 2
        days = missed_days(day + timedelta(days=start), day + timedelta(days=end))
        for code, status, tasks, logged, feedback in subjects:
            n += 1
            course = {"code": code, **{k: courses[code][k] for k in COURSE_KEYS}, "days": days}
            lead = course["faculty_name"]
            handed = max(-due + 1, 1) if start < 0 else 1

            def line(days_ago: int, by: str, role: str, action: str, note: str = "") -> dict:
                return {"at": at(days_ago), "by": by, "role": role, "action": action, "note": note}

            timeline = [line(sent, st["name"], "student", "Request sent")]
            if tasks:
                timeline.append(line(sent - 1, lead, "faculty", "Approved, with activities"))
            if status in ("submitted", "approved"):
                timeline.append(line(handed, st["name"], "student", "Work submitted"))
            if status == "approved":
                timeline.append(line(handed - 1, lead, "faculty", "Completed", feedback))
            db.requests.insert_one({
                "_id": f"EAA-{day.year}-{n:04d}", "trip": f"trip-{t}", "student_id": st["_id"], "student_name": st["name"],
                "usn": st["usn"], "section": st["section"], "event": event, "event_id": known, "track": track,
                "host": "Sample Cultural Team" if known else "Sample City College", "link": "",
                "date_from": on(start), "date_to": on(end), "late": False, "short_notice": False, "approve_by": on(start - 7),
                "courses": [course], "faculty_ids": [course["faculty_id"]],
                "hours_required": course["hours"], "hours_logged": sum(logged),
                "sdl": SELF_STUDY, "status": status,
                "plan": "\n".join(tasks), "plan_by": lead if tasks else "", "plan_due": on(due) if tasks else None,
                "work": [
                    {"id": f"w{n}{k}", "date": on(-handed), "hours": h, "note": f"Finished: {tasks[k]}.", "link": "", "activity": k}
                    for k, h in enumerate(logged)
                ],
                "submitted_on": on(-handed) if status in ("submitted", "approved") else None,
                "on_time": True if status in ("submitted", "approved") else None,
                "returned": "", "feedback": feedback, "reviewed_by": lead if status == "approved" else "",
                "outcomes": outcomes if status == "approved" else [], "reflection": reflection if status == "approved" else "",
                "timeline": timeline, "created_at": at(sent), "updated_at": timeline[-1]["at"],
            })
    db.counters.insert_one({"_id": f"requests-{day.year}", "n": n})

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

    db.calendar.insert_many([
        {
            "_id": f"S{i}", "title": title, "category": kind, "description": "A made-up event for the demo.",
            "start": None if a is None else on(a), "end": None if b is None else on(b), "semester": sem, "led_by": lead, "coordinator": "",
            "team": "", "date_status": "Date to be announced" if a is None else "Confirmed", "status": "Done" if b is not None and b < 0 else "Planned",
            "remarks": "", "updated_at": at(1),
        }
        for i, (title, kind, a, b, sem, lead) in enumerate(EVENTS, 1)
    ])
    db.memberships.insert_many([
        {
            "_id": f"m{i}", "group": group, "team": team, "role": role, "name": people[f"student-{s}"]["name"],
            "usn": people[f"student-{s}"]["usn"], "section": people[f"student-{s}"]["section"],
            "keys": [usn_key(people[f"student-{s}"]["usn"])], "updated_at": at(1),
        }
        for i, (s, group, team, role) in enumerate(MEMBERS, 1)
    ])
    db.fest_teams.insert_many([
        {
            "_id": f"t{i}", "team": team, "role": role, "name": people[f"student-{s}"]["name"], "usn": people[f"student-{s}"]["usn"],
            "key": usn_key(people[f"student-{s}"]["usn"]), "name_key": name_key(people[f"student-{s}"]["name"]), "updated_at": at(1),
        }
        for i, (team, s, role) in enumerate(FEST_TEAMS, 1)
    ])
    db.class_list.insert_many([
        {
            "_id": usn_key(p["usn"]), "name": p["name"], "usn": p["usn"], "section": p["section"], "semester": p["semester"],
            "added_by": "Course in-charge A", "updated_at": at(1),
        }
        for p in people.values() if p["role"] == "student"
    ])

    notes = [
        ("faculty-a", "Student A submitted work for Financial Management: Zonal basketball championship", "/faculty", 1),
        ("student-a", "Organisational Behaviour is approved for Zonal basketball championship. Do the activities and submit 2 days before.", "/plans", 3),
    ]
    db.notifications.insert_many([
        {"_id": f"n{i}", "user_id": u, "text": t, "link": link, "read": False, "at": at(ago)}
        for i, (u, t, link, ago) in enumerate(notes)
    ])
    seed_campus(people, shared, on, at)
