"""Fixed programme reference data: the 11 steps, tracks, outcomes and AoL pillars."""


def _step(who: str, title: str, text: str, output: str) -> dict:
    return {"who": who, "title": title, "text": text, "output": output}


STEPS = [
    _step("Student", "Spot your dates", "Forecast the fest, match, field study or work window before it arrives.", "Event and date window"),
    _step("Student", "List commitments", "Note the classes, concepts and assessments that fall in that window.", "Affected course list"),
    _step("Student", "Send the request", "Commit to a self-study plan and send it to the course in-charge.", "Planned absence request"),
    _step("Faculty", "Get your plan", "The course in-charge prescribes the academic work to complete.", "Academic plan"),
    _step("Student", "Log learning hours", "Complete the notional hours and submit the deliverables.", "Hours log and evidence"),
    _step("Faculty", "Approve or return", "The course in-charge reviews the request and the work.", "Decision on record"),
    _step("Faculty", "Give feedback", "Feedback on whether learning continued, and what to fix.", "Continuity feedback"),
    _step("Student", "Keep learning", "Carry on with self-directed study after you return.", "Ongoing study log"),
    _step("Student", "Map to outcomes", "Link what you did to course outcomes and programme outcomes.", "Outcome map and reflection"),
    _step("Faculty", "Evaluate overall", "Holistic Assurance of Learning evaluation across the four pillars.", "Monthly AoL score"),
    _step("Joint", "Report and reward", "Final report, then appreciation letters and recommendations.", "Report and recognition"),
]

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
    "requested": "Needs a plan",
    "planned": "Work in progress",
    "submitted": "Ready for review",
    "approved": "Approved",
    "declined": "Declined",
    "withdrawn": "Withdrawn",
}

RECOGNITIONS = {
    "appreciation": "Letter of appreciation",
    "recommendation": "Employer recommendation",
    "honours": "Honours citation",
}
