from datetime import date
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from .reference import OUTCOMES, RECOGNITIONS, TRACKS

Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
Long = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
Blankable = Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]
Password = Annotated[str, StringConstraints(min_length=10, max_length=128)]
AnyPassword = Annotated[str, StringConstraints(min_length=1, max_length=128)]
Email = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=160, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")]
Usn = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=3, max_length=40)]
Month = Annotated[str, StringConstraints(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")]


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


class DemoLoginIn(Body):
    user_id: Short


class PasswordIn(Body):
    current: AnyPassword
    new: Password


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
    courses: list[MissedIn] = Field(min_length=1, max_length=12)
    note: Blankable = ""

    @field_validator("track")
    @classmethod
    def known_track(cls, v: str) -> str:
        if v not in TRACKS:
            raise ValueError("Unknown track")
        return v

    @model_validator(mode="after")
    def window(self):
        if not self.event_id and not 1 <= len(self.event) <= 160:
            raise ValueError("Write the name of the event")
        if self.date_to < self.date_from:
            raise ValueError("The end date is before the start date")
        if (self.date_to - self.date_from).days > 120:
            raise ValueError("The window is longer than 120 days")
        if any(not self.date_from <= d <= self.date_to for c in self.courses for d in c.days):
            raise ValueError("A missed day is outside the event dates")
        return self


class PlanIn(Body):
    plan: Long   # one activity on each line
    due: date | None = None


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


class CourseIn(Body):
    code: Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, pattern=r"^[A-Za-z0-9-]{2,20}$")]
    name: Short
    concept: Short
    assessment: Short
    hours: int = Field(ge=1, le=60)
    faculty_id: Short
