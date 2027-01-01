from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    mongo_url: str = "mongodb://localhost:27017"
    mongo_db: str = "eaa_aol"
    secret_key: str = Field(min_length=32)
    demo_mode: bool = False
    demo_password: str = "sample-pass-2026"
    cookie_secure: bool = False
    session_hours: int = 12
    # Email to teachers, and logins and codes to students. Empty means that none is sent.
    site_url: str = "https://campus360.juooa.cloud"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    mail_from: str = ""
    # Or through a Google Apps Script (deploy/mail.gs). When both are filled in, the mail server above is not used.
    mail_script_url: str = ""
    mail_script_key: str = ""
    # Event notices to students, sent by the academic office. 0 means that they are switched off.
    notices_per_day: int = Field(default=0, ge=0)


settings = Settings()

IST = timezone(timedelta(hours=5, minutes=30))


def now_iso() -> str:
    return datetime.now(IST).isoformat(timespec="seconds")


def today() -> date:
    return datetime.now(IST).date()


def academic_year() -> str:
    """The year starts in July: December 2026 and March 2027 are both in 2026-27."""
    start = today().year - (today().month < 7)
    return f"{start}-{(start + 1) % 100:02d}"
