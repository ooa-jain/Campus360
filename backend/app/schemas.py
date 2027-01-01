import re
from datetime import date
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from .reference import EVENT_KINDS, FORUM_COLORS, OUTCOMES, RECOGNITIONS, SEMESTERS, TRACKS, semester_of

Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
Long = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
Blankable = Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]
Password = Annotated[str, StringConstraints(min_length=10, max_length=128)]
AnyPassword = Annotated[str, StringConstraints(min_length=1, max_length=128)]
Email = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=160, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")]
Usn = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=3, max_length=40)]
Month = Annotated[str, StringConstraints(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")]
Username = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$")]
Clock = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]
Small = Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)]


Semester = Annotated[Small, AfterValidator(semester_of)]


def web_link(v: str) -> str:
    if v and not v.lower().startswith(("https://", "http://")):
        raise ValueError("The link must start with https://")
    return v


Link = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500), AfterValidator(web_link)]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LoginIn(Body):
    identifier: Short
    password: AnyPassword
    who: Literal["student", "faculty", "forum", "admin"] | None = None   # which section of the sign-in page was used


class CodeAskIn(Body):
    email: Email
    usn: Usn


class CodeIn(CodeAskIn):
    code: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{6}$")]


class DemoLoginIn(Body):
    user_id: Short


class PasswordIn(Body):
    current: Annotated[str, StringConstraints(max_length=128)] = ""   # empty for a student who only ever used codes
    new: Password


Line = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class StudentProfileIn(Body):
    personal_email: Email
    usn: Usn
    class_name: Line
    section: Line
    year: Literal["1st year", "2nd year", "3rd year", "4th year"]
    academic_year: Annotated[str, StringConstraints(pattern=r"^20\d{2}-\d{2}$")]
    semester: Line
    degree: Small = ""
    specialization: Small = ""


class ForumProfileIn(Body):
    name: Short | None = None
    tagline: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] = ""
    about: Long
    contact: Email | Literal[""] = ""
    link: Link = ""
    color: Literal[*FORUM_COLORS]


class StaffProfileIn(Body):
    name: Short
    official_email: Email
    personal_email: Email
    employee_id: Annotated[str, StringConstraints(strip_whitespace=True, max_length=40)] = ""
    department: Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)] = ""


class PictureIn(Body):
    image: str = Field(min_length=4, max_length=3_500_000)   # base64


class MissedIn(Body):
    code: Short
    days: list[date] = Field(default=[], max_length=121)   # empty means every day of the event


class RequestIn(Body):
    track: str
    event_id: Blankable = ""   # an event on the college calendar. Empty when the student adds their own
    event: Blankable = ""
    host: Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)] = ""
    link: Link = ""
    date_from: date
    date_to: date
    time_from: Clock | None = None   # only for an event the student adds. The others have their own times
    time_to: Clock | None = None
    courses: list[MissedIn] = Field(min_length=1, max_length=12)
    note: Blankable = ""
    proof: PictureIn | None = None   # that they are enrolled. Needed when the student adds their own event
    oe_from: Annotated[str, StringConstraints(strip_whitespace=True, max_length=20)] = ""   # the open elective the student had before, if it changed

    @field_validator("track")
    @classmethod
    def known_track(cls, v: str) -> str:
        if v not in TRACKS:
            raise ValueError("This kind of event is not open yet. Choose sports, a fest or a forum event")
        return v

    @model_validator(mode="after")
    def window(self):
        if not self.event_id and not 1 <= len(self.event) <= 160:
            raise ValueError("Write the name of the event")
        if self.date_to < self.date_from:
            raise ValueError("The end date is before the start date")
        if self.date_from == self.date_to and self.time_from and self.time_to and self.time_to <= self.time_from:
            raise ValueError("The event ends before it starts")
        if (self.date_to - self.date_from).days > 120:
            raise ValueError("The window is longer than 120 days")
        if any(not self.date_from <= d <= self.date_to for c in self.courses for d in c.days):
            raise ValueError("A missed day is outside the event dates")
        return self


class ClassTimeIn(Body):
    day: date
    time_from: Clock
    time_to: Clock

    @model_validator(mode="after")
    def order(self):
        if self.time_to <= self.time_from:
            raise ValueError("A class must end after it starts")
        return self


class PlanIn(Body):
    plan: Long   # one activity on each line
    due: date | None = None
    times: list[ClassTimeIn] = Field(default=[], max_length=121)   # when the missed classes are, from the teacher's timetable
    lessons: Blankable = ""   # what is taught on the missed days. The teacher can also write it afterwards


class PlanManyIn(PlanIn):
    """One plan for everyone who asked to go to the same event."""
    ids: list[Short] = Field(min_length=1, max_length=200)


class LessonsIn(Body):
    lessons: Long


class ReasonIn(Body):
    reason: Long


class WorkIn(Body):
    date: date
    hours: float = Field(gt=0, le=12)
    note: Long
    link: Link = ""
    activity: int | None = Field(default=None, ge=0)   # which line of the teacher's list this finishes


class FeedbackIn(Body):
    feedback: Blankable = ""


class ReportIn(Body):
    outcomes: list[str] = Field(min_length=1)
    reflection: Long

    @field_validator("outcomes")
    @classmethod
    def known(cls, v: list[str]) -> list[str]:
        if set(v) - set(OUTCOMES):
            raise ValueError("Unknown programme outcome")
        return sorted(set(v))


class CheckIn(Body):
    student_id: Short
    week: date
    pillar: Literal["loss", "attendance", "performance", "assessment"]
    value: bool


class RecognitionIn(Body):
    student_id: Short
    month: Month
    type: str

    @field_validator("type")
    @classmethod
    def known_type(cls, v: str) -> str:
        if v not in RECOGNITIONS:
            raise ValueError("Unknown recognition")
        return v


class UserIn(Body):
    role: Literal["student", "faculty", "admin"]
    name: Short
    email: Email
    usn: Usn | None = None
    section: Blankable = ""
    semester: Blankable = ""
    department: Blankable = ""

    @model_validator(mode="after")
    def student_needs_usn(self):
        if self.role == "student" and not self.usn:
            raise ValueError("A student needs a register number")
        if self.role != "student":
            self.usn = None
        return self


class UsersIn(Body):
    # Rows are checked one at a time, so one bad line does not reject the whole list.
    users: list[dict] = Field(min_length=1, max_length=500)


class ActiveIn(Body):
    active: bool


class MailTestIn(Body):
    to: Email


class MailSettingsIn(Body):
    way: Literal["off", "script", "smtp", "server"]   # server: back to what is in backend/.env
    url: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""
    host: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=200)] = ""
    port: Literal[465, 587, 2465, 2587] = 587
    user: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = ""
    sender: Email | Literal[""] = ""
    secret: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = Field(default="", repr=False)   # empty keeps the present one

    @model_validator(mode="after")
    def complete(self):
        if self.way == "script":
            if "/edit" in self.url or "/home/projects/" in self.url:
                raise ValueError("This is the link of the editor. In the script, press Deploy, New deployment, Web app, and copy the URL that ends in /exec")
            if not re.fullmatch(r"https://script\.google\.com/[\w./-]+/exec", self.url):
                raise ValueError("The Web app URL starts with https://script.google.com/ and ends in /exec")
        if self.way == "smtp":
            if not re.fullmatch(r"([a-z0-9-]+\.)+[a-z]{2,}", self.host):
                raise ValueError("Write the mail server, such as smtp.gmail.com")
            if not self.user:
                raise ValueError("Write the login of the mail account")
            if not self.sender:
                raise ValueError("Write the email address that people see as the sender")
        return self


class EventMailIn(Body):
    on: bool


class CourseIn(Body):
    code: Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, pattern=r"^[A-Za-z0-9-]{2,20}$")]
    name: Short
    concept: Short
    assessment: Short
    hours: int = Field(ge=1, le=60)
    faculty_id: Short
    semester: Semester = ""   # empty: for every semester
    elective: bool = False   # an open elective. A student takes one at a time and can change it


# ---- a teacher's class ----


class SheetIn(Body):
    """An uploaded file as base64, rows pasted from Excel, or the class list that was uploaded before classes had logins."""
    data: str = Field(default="", max_length=4_000_000)
    text: str = Field(default="", max_length=400_000)
    earlier: bool = False

    @model_validator(mode="after")
    def something(self):
        if not self.data and not self.text.strip() and not self.earlier:
            raise ValueError("Choose a file or paste the list first")
        return self


class StudyIn(Body):
    degree: Small = ""
    specialization: Small = ""
    class_name: Small = ""
    section: Small = ""
    semester: Semester = ""
    department: Small = ""


class ClassRow(StudyIn):
    name: Short
    email: Email | None = None
    usn: Usn | None = None

    @field_validator("email", "usn", mode="before")
    @classmethod
    def not_given(cls, v):
        return v or None

    @model_validator(mode="after")
    def can_sign_in(self):
        if not self.email and not self.usn:
            raise ValueError("An email address or a register number is needed")
        return self


class RowsIn(Body):
    # Rows are checked one at a time, so one bad line does not reject the whole list.
    rows: list[dict] = Field(min_length=1, max_length=200)
    send_mail: bool = False   # email each new student their own login


class NewClassIn(RowsIn):
    name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] = ""   # empty: one is made from the details
    teacher_id: Annotated[str, StringConstraints(max_length=60)] = ""   # only the academic office chooses; a teacher always adds their own class


class ClassEditIn(Body):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    section: Small = ""
    semester: Semester = ""
    teacher_id: Annotated[str, StringConstraints(max_length=60)] | None = None


class StudentEditIn(ClassRow):
    username: Username | None = None
    class_id: Annotated[str, StringConstraints(max_length=60)] | None = None


class LoginsIn(Body):
    student_ids: list[Short] = Field(default=[], max_length=200)   # empty: everyone who has not signed in yet
    send_mail: bool = False


class AnswerIn(Body):
    approve: bool
    reason: Annotated[str, StringConstraints(strip_whitespace=True, max_length=400)] = ""


# ---- forums ----


class ForumIn(Body):
    name: Short
    username: Username
    password: Annotated[str, StringConstraints(max_length=128)] = ""   # empty: one is made
    coordinator_id: Annotated[str, StringConstraints(max_length=60)] = ""

    @field_validator("password")
    @classmethod
    def long_enough(cls, v: str) -> str:
        if v and len(v) < 10:
            raise ValueError("The password needs 10 characters or more")
        return v


class ForumEditIn(Body):
    name: Short
    coordinator_id: Annotated[str, StringConstraints(max_length=60)] = ""


class JoinIn(Body):
    forum_id: Short
    role: Line = "Member"   # what the student does there. The teacher sees it before confirming


class JoinForumsIn(Body):
    forums: list[JoinIn] = Field(min_length=1, max_length=20)
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=400)] = ""


class MemberIn(Body):
    student_id: Short | None = None
    name: Small = ""
    email: Email | None = None
    usn: Usn | None = None
    role: Line
    department: Small = ""
    semester: Semester = ""

    @model_validator(mode="after")
    def someone(self):
        if not self.student_id and not (self.name and (self.email or self.usn)):
            raise ValueError("Pick a student, or enter a name with an email address or register number")
        return self


class MemberEditIn(Body):
    role: Line


# ---- events ----


class AudienceIn(Body):
    """Who an event is for. An empty list means everyone."""
    semesters: list[Literal[*SEMESTERS]] = Field(default=[], max_length=8)
    specializations: list[Small] = Field(default=[], max_length=40)
    members_only: bool = False


class JobIn(Body):
    name: Line
    need: int = Field(ge=1, le=500)


class QuestionIn(Body):
    """One question on the form students fill in to take part."""
    id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9]{4,20}$")]
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
    kind: Literal["short", "long", "choice"] = "short"
    options: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]] = Field(default=[], max_length=20)
    required: bool = True

    @model_validator(mode="after")
    def enough(self):
        if self.kind != "choice":
            self.options = []
        elif len(set(self.options)) < max(2, len(self.options)):
            raise ValueError("A question with choices needs at least two different ones")
        return self


FORM_KINDS = ("short", "long", "email", "phone", "number", "date", "choice", "many", "rating")


class FieldIn(Body):
    """One field of a form that a forum makes and shares."""
    id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9]{4,20}$")]
    label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
    kind: Literal[FORM_KINDS] = "short"
    help: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""
    placeholder: Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)] = ""
    required: bool = True
    options: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]] = Field(default=[], max_length=30)

    @model_validator(mode="after")
    def enough(self):
        if self.kind not in ("choice", "many"):
            self.options = []
        elif len(set(self.options)) < max(2, len(self.options)):
            raise ValueError(f"“{self.label}” needs at least two different choices")
        return self


class FormIn(Body):
    title: Short
    about: Blankable = ""
    thanks: Annotated[str, StringConstraints(strip_whitespace=True, max_length=600)] = ""
    color: Literal[*FORUM_COLORS] = "blue"
    status: Literal["draft", "open", "closed"] = "draft"
    closes_on: date | None = None
    limit: int | None = Field(default=None, ge=1, le=5000)
    event_id: Annotated[str, StringConstraints(max_length=60)] = ""   # the event it registers people for
    fields: list[FieldIn] = Field(default=[], max_length=40)

    @model_validator(mode="after")
    def ready(self):
        if len({f.id for f in self.fields}) < len(self.fields):
            raise ValueError("Two fields have the same name inside")
        if self.status == "open" and not self.fields:
            raise ValueError("Add at least one field before you share the form")
        return self


class FormAnswerIn(Body):
    answers: dict[Annotated[str, StringConstraints(max_length=20)], Annotated[str, StringConstraints(max_length=4000)] | list[Annotated[str, StringConstraints(max_length=100)]]] = Field(max_length=40)


class EventIn(Body):
    title: Short
    about: Long
    kind: Literal[*EVENT_KINDS]
    date_from: date
    date_to: date
    time_from: Clock | None = None
    time_to: Clock | None = None
    venue: Short
    map_link: Link = ""
    audience: AudienceIn = AudienceIn()
    seats: int | None = Field(default=None, ge=1, le=20_000)
    register_by: date | None = None
    jobs: list[JobIn] = Field(default=[], max_length=12)
    questions: list[QuestionIn] = Field(default=[], max_length=20)
    hours: float = Field(default=0, ge=0, le=100)   # credited to each volunteer who came

    @model_validator(mode="after")
    def order(self):
        if self.date_to < self.date_from:
            raise ValueError("The end date is before the start date")
        if (self.date_to - self.date_from).days > 60:
            raise ValueError("An event can be at most 60 days long")
        if self.date_from == self.date_to and self.time_from and self.time_to and self.time_to <= self.time_from:
            raise ValueError("The end time is before the start time")
        if self.register_by and self.register_by > self.date_to:
            raise ValueError("Sign-ups must close before the event ends")
        names = [j.name.lower() for j in self.jobs]
        if len(set(names)) < len(names):
            raise ValueError("Two volunteer jobs have the same name")
        if len({q.id for q in self.questions}) < len(self.questions):
            raise ValueError("Two questions are the same")
        return self


class EventAnswerIn(Body):
    approve: bool
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=600)] = ""   # what to change, when it is not approved yet


class SignupIn(Body):
    kind: Literal["take_part", "volunteer", "no"]
    job: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] = ""
    answers: dict[Annotated[str, StringConstraints(max_length=20)], Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]] = Field(default={}, max_length=20)


class UpdateIn(Body):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)]
    to: Literal["everyone", "volunteers"] = "everyone"


class DoorIn(Body):
    code: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{6}$")]


class CameIn(Body):
    student_id: Short
    came: bool
