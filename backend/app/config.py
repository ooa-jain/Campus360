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
    demo_url: str = ""   # the separate demo site, linked from the real sign-in page
    cookie_secure: bool = False
    session_hours: int = 12


settings = Settings()

IST = timezone(timedelta(hours=5, minutes=30))


def now_iso() -> str:
    return datetime.now(IST).isoformat(timespec="seconds")


def today() -> date:
    return datetime.now(IST).date()
