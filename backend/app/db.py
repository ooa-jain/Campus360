from pymongo import ASCENDING, DESCENDING, MongoClient, ReturnDocument

from .config import settings, today

in_memory = settings.mongo_url == "memory"
if in_memory:
    import mongomock

    client = mongomock.MongoClient()
else:
    client = MongoClient(settings.mongo_url, serverSelectionTimeoutMS=8000)

db = client[settings.mongo_db]


def ensure_indexes() -> None:
    db.users.create_index("email", unique=True)
    db.users.create_index("usn", unique=True, sparse=True)
    db.requests.create_index([("student_id", ASCENDING), ("created_at", DESCENDING)])
    db.requests.create_index([("faculty_ids", ASCENDING), ("status", ASCENDING)])
    db.checks.create_index([("week", ASCENDING), ("student_id", ASCENDING)])
    db.recognitions.create_index(
        [("student_id", ASCENDING), ("month", ASCENDING), ("type", ASCENDING)], unique=True
    )
    db.memberships.create_index("keys")
    db.notifications.create_index([("user_id", ASCENDING), ("at", DESCENDING)])


def next_request_id() -> str:
    year = today().year
    row = db.counters.find_one_and_update(
        {"_id": f"requests-{year}"},
        {"$inc": {"n": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return f"EAA-{year}-{row['n']:04d}"
