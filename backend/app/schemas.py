from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from .reference import OUTCOMES, RECOGNITIONS, TRACKS

Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
Long = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
Blankable = Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]
Password = Annotated[str, StringConstraints(min_length=10, max_length=128)]
AnyPassword = Annotated[str, StringConstraints(min_length=1, max_length=128)]
Email = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=160, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")]
Usn = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=3, max_length=40)]
Month = Annotated[str, StringConstraints(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")]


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


class ShelfIn(Body):
    books: list[Short] = Field(max_length=40)


class RequestIn(Body):
    event: Short
    track: str
    date_from: date
    date_to: date
    courses: list[Short] = Field(min_length=1, max_length=12)
    sdl: Long

    @field_validator("track")
    @classmethod
    def known_track(cls, v: str) -> str:
        if v not in TRACKS:
            raise ValueError("Unknown track")
        return v

    @model_validator(mode="after")
    def window(self):
        if self.date_to < self.date_from:
            raise ValueError("The end date is before the start date")
        if (self.date_to - self.date_from).days > 120:
            raise ValueError("The window is longer than 120 days")
        return self


class PlanIn(Body):
    plan: Long
    due: date | None = None


class ReasonIn(Body):
    reason: Long


class WorkIn(Body):
    date: date
    hours: float = Field(gt=0, le=12)
    note: Long
    link: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""

    @field_validator("link")
    @classmethod
    def web_link(cls, v: str) -> str:
        if v and not v.lower().startswith(("https://", "http://")):
            raise ValueError("The evidence link must start with https://")
        return v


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
