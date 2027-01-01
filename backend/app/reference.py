"""Fixed programme reference data: the 11 steps, tracks, outcomes and AoL pillars, and the choices for forums and events."""
import re


def _step(who: str, title: str, text: str, output: str) -> dict:
    return {"who": who, "title": title, "text": text, "output": output}


STEPS = [
    _step("Student", "Pick your event", "Choose sports or a fest, then pick it from the college calendar. If it is not there, add it yourself with proof, and the area chair and program coordinator verify it.", "Event and dates"),
    _step("Student", "Choose the classes", "Tick each subject you will miss, and the days you will miss it.", "Subjects and days"),
    _step("Student", "Send it a week before", "The request goes to the teacher of each subject, at least 7 days before the event.", "Request for each subject"),
    _step("Faculty", "Approve and give activities", "The teacher approves, lists the activities to finish before the event, and writes the lessons covered on the missed days.", "Activities for the subject"),
    _step("Student", "Do the activities", "Open the subject in My Library and mark each activity done, with the hours it took.", "Activities and hours"),
    _step("Student", "Submit 2 days before", "Send the finished work at least 2 days before the event. If it is late, the portal reminds you.", "Work submitted"),
    _step("Faculty", "Check the work", "The teacher completes the subject, or sends it back with what to fix.", "Feedback"),
    _step("Student", "Go and take part", "Every class you miss is already covered.", "A clear mind"),
    _step("Student", "Map to outcomes", "Link what you did to the programme outcomes, with a short reflection.", "Outcome report"),
    _step("Faculty", "Check every Friday", "Four Assurance of Learning pillars, ticked once a week.", "Monthly AoL score"),
    _step("Joint", "Report and reward", "Appreciation letters and recommendations after the month ends.", "Recognition"),
]

# A request should reach the teacher this many days before the event, and the work this many days before it.
ASK_DAYS, SUBMIT_DAYS = 7, 2

TRACKS = ["College fests", "University sports", "Forum events"]   # phase 1: what a student can ask for
LATER_TRACKS = ["Experiential learning", "Earn While You Learn"]   # hidden until their phase. Move one to TRACKS to open it

OUTCOMES = {
    "PO1": "Business decision making",
    "PO2": "Leadership and teams",
    "PO3": "Communication and negotiation",
    "PO4": "Ethics and social responsibility",
    "PO5": "Analytical problem solving",
}

PILLARS = {
    "loss": "Learning loss covered",
    "attendance": "Attendance regularised",
    "performance": "Class performance",
    "assessment": "Continuous assessment",
}

STATUSES = {
    "requested": "Waiting for teacher",
    "planned": "Approved, do the activities",
    "submitted": "Work submitted",
    "approved": "Completed",
    "declined": "Declined",
    "withdrawn": "Withdrawn",
}

RECOGNITIONS = {
    "appreciation": "Letter of appreciation",
    "recommendation": "Employer recommendation",
    "honours": "Honours citation",
}

SEMESTERS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"]
_SPELLED = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"]

# Suggestions only. A forum can type any role it likes. The order is the order on the team page.
FORUM_ROLES = [
    "President", "Vice President", "Secretary", "Joint Secretary", "Treasurer", "Event Head", "Public Relations Head",
    "Design Head", "Social Media Head", "Member",
]
FORUM_COLORS = ["coral", "sky", "green", "sun", "blue", "navy"]

# Each kind of event, and the track to choose when a student plans an absence for it.
EVENT_KINDS = {
    "Fest": "College fests", "Competition": "College fests", "Cultural": "College fests", "Sports": "University sports",
    "Workshop": "Forum events", "Guest talk": "Forum events", "Industry visit": "Forum events",
    "Community service": "Forum events", "Meeting": "Forum events",
}

CERTIFICATES = {"take_part": "Certificate of participation", "volunteer": "Certificate of volunteering"}


def semester_of(text: str) -> str:
    """4, 4th, Sem 4, Semester IV and fourth all become IV. Anything else is kept as it was written."""
    words = re.sub(r"sem(ester)?|[^a-z0-9]+", " ", text.lower())
    number = re.search(r"[1-8]", words)
    if number and not re.search(r"\d\d", words):
        return SEMESTERS[int(number[0]) - 1]
    for word in words.split():
        if word.upper() in SEMESTERS:
            return word.upper()
        if word in _SPELLED:
            return SEMESTERS[_SPELLED.index(word)]
    return text.strip()


def year_of(semester: str) -> str | None:
    """Two semesters make a year."""
    if semester not in SEMESTERS:
        return None
    return ("1st year", "2nd year", "3rd year", "4th year")[SEMESTERS.index(semester) // 2]
