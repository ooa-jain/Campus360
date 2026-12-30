"""Sample forums and events for DEMO_MODE and for demo visits. Everything here is made up."""
import secrets
from collections.abc import Callable

from .db import db

# id, name, username, colour, coordinator, tagline, about
FORUMS = [
    ("forum-a", "Finance Forum", "finance.forum", "blue", "faculty-a", "Money, markets and clear thinking",
     "We run mock trading, budget quizzes and money clinics for the whole campus. No finance background needed."),
    ("forum-b", "Cultural Forum", "cultural.forum", "coral", "faculty-c", "Stage, sound and stories",
     "Music, dance, theatre and everything behind the curtain. If you can carry a speaker, you are in."),
    ("forum-c", "Entrepreneurship Cell", "ecell.forum", "green", "faculty-b", "From idea to first customer",
     "We help student ideas meet real customers, and bring founders to campus every month."),
]

# forum, student, role, status
MEMBERS = [
    ("a", "c", "President", "active"), ("a", "d", "Vice President", "active"), ("a", "f", "Treasurer", "active"),
    ("a", "a", "Event Head", "active"), ("a", "h", "Member", "active"),
    ("b", "d", "President", "active"), ("b", "b", "Vice President", "active"), ("b", "g", "Stage Manager", "active"), ("b", "h", "Member", "active"),
    ("c", "e", "President", "active"), ("c", "b", "Secretary", "active"), ("c", "g", "Member", "requested"),
]

# forum (None is the academic office), title, kind, start day, end day, from, to, venue, seats, jobs, volunteer hours, semesters, about
EVENTS = [
    ("a", "Mock Stock Exchange", "Competition", 6, 6, "10:00", "16:00", "Seminar hall 2", 60, [("Registration desk", 2), ("Stage and sound", 2), ("Photography", 1)], 5, [],
     "Teams of three get the same starting money and one trading day. The market moves every ten minutes, and so does the news. Bring one laptop for each team."),
    ("c", "Founders' Table", "Guest talk", 3, 3, "14:00", "15:30", "Board room", 40, [], 0, ["IV", "VI"],
     "Three founders, one table and no slides. Send your question when you arrive and the first ten are answered."),
    ("b", "Open Mic Evening", "Cultural", 12, 12, "16:30", "19:00", "Open air theatre", None, [("Stage crew", 4), ("Hosts", 2)], 3, [],
     "Five minutes each: a song, a poem, a story or a joke. Come to perform or just to clap."),
    (None, "BBA Sports Day", "Sports", 20, 21, "08:30", "16:00", "Main ground", None, [("Scoring", 4), ("First aid desk", 2), ("Lanes and crowd", 6)], 8, [],
     "Track, relay, tug of war and the staff against students match. Sections play for the campus shield."),
    ("a", "Budget Clinic", "Workshop", 0, 0, "11:00", "17:00", "Room 204", None, [("Help desk", 3)], 4, [],
     "Bring one month of your own spending. Leave with a plan you can keep to."),
    ("a", "Core team meeting", "Meeting", 2, 2, "13:00", "13:45", "Room 204", None, [], 0, "members",
     "Roles for the Mock Stock Exchange, and who opens the hall."),
    ("a", "Personal Finance Bootcamp", "Workshop", -16, -15, "09:30", "13:00", "Seminar hall 1", 80, [("Registration desk", 3), ("Hall team", 3)], 6, [],
     "Two mornings on saving, borrowing and the first salary."),
    (None, "Blood Donation Drive", "Community service", -33, -33, "09:00", "15:00", "Main block foyer", None, [("Donor care", 6)], 5, [],
     "Run with a city hospital team. Every donor got juice, a biscuit and a thank-you card."),
]

# event number, student, kind, job, came
SIGNUPS = [
    (0, "b", "volunteer", "Photography", False), (0, "d", "volunteer", "Registration desk", False), (0, "c", "take_part", "", False), (0, "e", "take_part", "", False), (0, "g", "take_part", "", False),
    (1, "a", "take_part", "", False), (1, "e", "take_part", "", False), (1, "b", "take_part", "", False),
    (2, "g", "volunteer", "Stage crew", False), (2, "h", "take_part", "", False),
    (3, "f", "volunteer", "Scoring", False),
    (4, "c", "volunteer", "Help desk", True), (4, "f", "take_part", "", True), (4, "a", "take_part", "", False),
    (6, "a", "volunteer", "Registration desk", True), (6, "c", "volunteer", "Hall team", True), (6, "d", "take_part", "", True), (6, "f", "take_part", "", True), (6, "g", "take_part", "", False),
    (7, "a", "volunteer", "Donor care", True), (7, "b", "take_part", "", True), (7, "e", "volunteer", "Donor care", True),
]

QUESTIONS = [
    {"id": "team", "text": "What is the name of your team?", "kind": "short", "options": [], "required": True},
    {"id": "level", "text": "Have you traded before?", "kind": "choice", "options": ["First time", "A little", "Often"], "required": True},
]

NOTES = [
    ("student-a", "Finance Forum added you to its team as Event Head", "/forums", 9),
    ("student-a", "Mock Stock Exchange · {0}. Take part or volunteer?", "/events/event-0", 1),
    ("faculty-a", "Student G says they are in Entrepreneurship Cell. Please confirm.", "/classes", 1),
    ("forum-a", "Student B volunteers for Mock Stock Exchange: Photography", "/events/event-0", 1),
    ("forum-a", "Student D volunteers for Mock Stock Exchange: Registration desk", "/events/event-0", 1),
]


def seed_campus(people: dict[str, dict], shared: dict, on: Callable[[int], str], at: Callable[[int], str]) -> None:
    from .routes_events import when

    names = {f"forum-{x}": n for x, n in (("a", FORUMS[0][1]), ("b", FORUMS[1][1]), ("c", FORUMS[2][1]))}
    db.users.insert_many([{
        "_id": i, "role": "forum", "name": name, "username": username, "email": username, "color": color, "coordinator_id": lead, "coordinator_name": people[lead]["name"],
        "tagline": tagline, "about": about, "contact": f"{username}@example.com", "link": "", "created_at": at(120), "signed_in_at": at(118), **shared,
    } for i, name, username, color, lead, tagline, about in FORUMS])

    members = [{
        "_id": f"forum-{f}:student-{s}", "forum_id": f"forum-{f}", "student_id": f"student-{s}", "role": role, "status": status, "source": "forum" if status == "active" else "student",
        **({"added_at": at(90)} if status == "active" else {"asked_at": at(1), "note": "I joined at the August orientation."}),
    } for f, s, role, status in MEMBERS]
    # Listed by the forum before the student has an account. It links by itself once a teacher uploads the class.
    members.append({
        "_id": "forum-a:student.z@example.com", "forum_id": "forum-a", "student_id": None, "role": "Design Head", "status": "active", "source": "forum", "added_at": at(4),
        "name": "Student Z", "email": "student.z@example.com", "usn": "", "department": "BBA", "semester": "II",
    })
    db.members.insert_many(members)

    events = []
    for i, (f, title, kind, start, end, begins, ends, venue, seats, jobs, hours, semesters, about) in enumerate(EVENTS):
        private = semesters == "members"
        events.append({
            "_id": f"event-{i}", "title": title, "about": about, "kind": kind, "date_from": on(start), "date_to": on(end), "time_from": begins, "time_to": ends, "venue": venue, "map_link": "",
            "audience": {"semesters": [] if private else semesters, "specializations": [], "members_only": private}, "seats": seats, "register_by": None,
            "jobs": [{"name": n, "need": need} for n, need in jobs], "hours": hours,
            "questions": QUESTIONS if i == 0 else [],
            "forum_id": f and f"forum-{f}", "organiser": names[f"forum-{f}"] if f else "Academic office", "created_by": f"forum-{f}" if f else "admin-a", "created_at": at(max(1 - start, 1) + 14),
            "status": "open", "updates": [{"text": "Registration desk volunteers: please be at the hall by 9:15.", "to": "volunteers", "at": at(1)}] if i == 0 else [],
        })
    db.events.insert_many(events)
    db.signups.insert_many([{
        "_id": f"event-{e}:student-{s}", "event_id": f"event-{e}", "student_id": f"student-{s}", "kind": kind, "job": job, "attended": here, "at": at(2), "reminded": True,
        "answers": {"team": f"Team of Student {s.upper()}", "level": "First time"} if e == 0 else {},
        **({"came_at": f"{events[e]['date_from']}T10:20:00+05:30", "how": "code", "name": people[f"student-{s}"]["name"], "code": secrets.token_hex(6).upper()} if here else {}),
    } for e, s, kind, job, here in SIGNUPS])
    db.notifications.insert_many([
        {"_id": f"c{i}", "user_id": u, "text": text.format(when(events[0])), "link": link, "read": False, "at": at(ago)} for i, (u, text, link, ago) in enumerate(NOTES)
    ])
