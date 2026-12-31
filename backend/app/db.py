from contextvars import ContextVar

from pymongo import ASCENDING, DESCENDING, MongoClient, ReturnDocument

from .config import settings, today

in_memory = settings.mongo_url == "memory"
if in_memory:
    import mongomock

    client = mongomock.MongoClient()
else:
    client = MongoClient(settings.mongo_url, serverSelectionTimeoutMS=8000)

_real = client[settings.mongo_db]
# Set for the length of one request when it comes from a sample account (see practice.py).
visit: ContextVar = ContextVar("visit", default=None)


class _Database:
    """The real database, or the visitor's own practice copy when the request belongs to a sample account."""

    def __getattr__(self, name: str):
        return getattr(self._now(), name)

    def __getitem__(self, name: str):
        return self._now()[name]

    @staticmethod
    def _now():
        here = visit.get()
        return here.db if here else _real


db = _Database()


def is_sample() -> bool:
    """True when everything this request can see is made up."""
    return settings.demo_mode or visit.get() is not None


def ensure_indexes() -> None:
    db.users.create_index("email", unique=True)
    db.users.create_index("usn", unique=True, sparse=True)
    db.users.create_index("username", unique=True, sparse=True)
    db.users.create_index("class_id", sparse=True)
    db.requests.create_index([("student_id", ASCENDING), ("created_at", DESCENDING)])
    db.requests.create_index([("faculty_ids", ASCENDING), ("status", ASCENDING)])
    db.checks.create_index([("week", ASCENDING), ("student_id", ASCENDING)])
    db.recognitions.create_index(
        [("student_id", ASCENDING), ("month", ASCENDING), ("type", ASCENDING)], unique=True
    )
    db.memberships.create_index("keys")
    db.fest_teams.create_index("key")
    db.fest_teams.create_index("name_key")
    db.notifications.create_index([("user_id", ASCENDING), ("at", DESCENDING)])
    db.members.create_index([("forum_id", ASCENDING), ("status", ASCENDING)])
    db.members.create_index([("student_id", ASCENDING), ("status", ASCENDING)])
    db.events.create_index([("date_to", DESCENDING)])
    db.signups.create_index([("event_id", ASCENDING), ("kind", ASCENDING)])
    db.signups.create_index("student_id")
    db.forms.create_index("code", unique=True)
    db.forms.create_index("forum_id")
    db.form_answers.create_index([("form_id", ASCENDING), ("at", ASCENDING)])
    db.signups.create_index("code", unique=True, sparse=True)
    db.mails.create_index([("state", ASCENDING), ("at", ASCENDING)])
    db.mails.create_index([("event_id", ASCENDING), ("state", ASCENDING)])
    db.mails.create_index([("student_id", ASCENDING), ("state", ASCENDING), ("sent_at", DESCENDING)])
    db.mails.create_index("at")
    db.mails.create_index("sent_at", sparse=True)
    db.mails.create_index("day", sparse=True)
    db.mails.create_index("gone", expireAfterSeconds=0)


def next_request_id() -> str:
    year = today().year
    row = db.counters.find_one_and_update(
        {"_id": f"requests-{year}"},
        {"$inc": {"n": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return f"EAA-{year}-{row['n']:04d}"
