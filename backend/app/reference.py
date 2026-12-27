"""Fixed programme reference data: the 11 steps, tracks, outcomes and AoL pillars."""


def _step(who: str, title: str, text: str, output: str) -> dict:
    return {"who": who, "title": title, "text": text, "output": output}


STEPS = [
    _step("Student", "Pick your event", "Choose sports or a fest, then pick it from the college calendar. If it is not there, add it yourself.", "Event and dates"),
    _step("Student", "Choose the classes", "Tick each subject you will miss, and the days you will miss it.", "Subjects and days"),
    _step("Student", "Send it a week before", "The request goes to the teacher of each subject, at least 7 days before the event.", "Request for each subject"),
    _step("Faculty", "Approve and give activities", "The teacher approves and lists the activities to finish before the event.", "Activities for the subject"),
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

TRACKS = ["College fests", "University sports", "Experiential learning", "Earn While You Learn"]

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
