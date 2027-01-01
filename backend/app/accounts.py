"""Makes accounts: usernames, first passwords, the Excel file to hand them out, and the link to what forums already wrote down."""
import base64
import re
import secrets
import unicodedata
from concurrent.futures import ThreadPoolExecutor

from fastapi import HTTPException
from pydantic import ValidationError
from pymongo.errors import DuplicateKeyError

from . import sheets
from .config import now_iso, settings
from .db import db
from .routes_requests import notify
from .schemas import UserIn
from .security import hash_password, mail_of

LETTERS = "abcdefghjkmnpqrstuvwxyz23456789"   # without 0, o, 1, l and i, which look alike on paper


def fresh_passwords(count: int) -> list[tuple[str, str]]:
    """First passwords with their stored form. Hashing is slow on purpose, so a whole class is shared between processor cores."""
    made = ["-".join("".join(secrets.choice(LETTERS) for _ in range(4)) for _ in range(3)) for _ in range(count)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        return list(zip(made, pool.map(hash_password, made)))


def username_for(name: str, email: str = "") -> str:
    """ananya.rao from the name, with a number behind it if someone already has that one."""
    def plain(text: str) -> str:
        letters = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
        return re.sub(r"[^a-z0-9]+", ".", letters).strip(".")[:30].strip(".")

    base = next((b for b in (plain(name), plain(email.split("@")[0])) if len(b) >= 3), "student")
    taken = {u["username"] for u in db.users.find({"username": {"$regex": f"^{re.escape(base)}[0-9]*$"}}, {"username": 1})}
    return next(u for u in (base, *(f"{base}{n}" for n in range(2, len(taken) + 3))) if u not in taken)


def add_account(details: dict, ready: tuple[str, str] | None = None) -> dict:
    """Saves a new account and returns what the person needs to sign in. The password is never stored in plain text."""
    password, hashed = ready or fresh_passwords(1)[0]
    # An empty register number must be left out: only missing ones may repeat.
    user = {
        "_id": secrets.token_hex(12), **{k: v for k, v in details.items() if v is not None and (k != "usn" or v)},
        "password": hashed, "active": True, "must_change_password": True, "token_version": 0,
    }
    chosen, address = "username" in user, user.get("email") or ""
    for _ in range(5):
        if user["role"] == "student" and not chosen:
            user["username"] = username_for(user["name"], address)
        user["email"] = address or user["username"]   # see mail_of
        try:
            db.users.insert_one(user)
            break
        except DuplicateKeyError:
            same = [*([{"email": address}] if address else []), *([{"usn": user["usn"]}] if user.get("usn") else [])]
            if chosen or user["role"] != "student" or db.users.find_one({"$or": same}, {"_id": 1}):
                raise HTTPException(409, f"{address or user['name']} or the register number already has an account.") from None
            # Otherwise someone took the same username a moment ago, so pick the next one.
    else:
        raise HTTPException(409, "This account could not be made just now. Try again.")
    if user["role"] == "student":
        join_up(user)
    return {"id": user["_id"], "name": user["name"], "email": mail_of(user), "usn": user.get("usn") or "", "username": user.get("username", ""), "temporary_password": password}


def create_user(body: UserIn) -> dict:
    return add_account(body.model_dump(exclude_none=True))


def renew(users: list[dict]) -> list[dict]:
    """Gives people a new first password and signs them out everywhere."""
    made = []
    for user, (password, hashed) in zip(users, fresh_passwords(len(users))):
        db.users.update_one({"_id": user["_id"]}, {"$set": {"password": hashed, "must_change_password": True}, "$inc": {"token_version": 1}})
        made.append({"id": user["_id"], "name": user["name"], "email": mail_of(user), "usn": user.get("usn") or "", "username": user.get("username", ""), "temporary_password": password})
    return made


def join_up(student: dict) -> None:
    """A forum can list a student before the account exists. Once it does, the two become one."""
    same = [{"email": student["email"]}, *([{"usn": student["usn"]}] if student.get("usn") else [])]
    for m in list(db.members.find({"student_id": None, "$or": same})):
        try:
            db.members.insert_one({**m, "_id": f"{m['forum_id']}:{student['_id']}", "student_id": student["_id"]})
        except DuplicateKeyError:
            pass   # listed twice, once by email and once by register number
        db.members.delete_one({"_id": m["_id"]})
        forum = db.users.find_one({"_id": m["forum_id"]}, {"name": 1})
        if forum:
            notify([student["_id"]], f"{forum['name']} has you on its team as {m['role']}", "/forums")


def step_apart(student: dict) -> None:
    """The opposite, for an account that is removed: the forum keeps its entry, waiting for a new account."""
    for m in list(db.members.find({"student_id": student["_id"]})):
        db.members.delete_one({"_id": m["_id"]})
        if m["status"] == "active":
            waiting = {**m, "_id": f"{m['forum_id']}:{student['email']}", "student_id": None, "name": student["name"], "email": mail_of(student), "usn": student.get("usn", "")}
            db.members.replace_one({"_id": waiting["_id"]}, waiting, upsert=True)


def study(student: dict) -> str:
    """BBA Finance"""
    return " ".join(filter(None, (student.get("degree") or student.get("department"), student.get("specialization"))))


def door(who: str) -> str:
    """Where this kind of user signs in. Students share the address of the site itself."""
    return settings.site_url.rstrip("/") + ("" if who == "student" else f"/login/{who}")


def login_sheet(people: list[dict], who: str = "student") -> str:
    """The Excel file with everyone's sign-in details, as base64. It is made once and not kept."""
    page = door(who)
    columns = [("Name", 26), ("Username", 24), ("Password", 18), ("Email ID", 32), ("Register number", 18), ("Class", 14), ("Section", 9), ("Semester", 10), ("Degree", 14), ("Specialization", 20), ("Sign-in page", 40), ("Message to send", 90)]
    rows = [[
        p["name"], p["username"], p["temporary_password"], p["email"], p["usn"], *(p.get(k, "") for k in ("class_name", "section", "semester", "degree", "specialization")), page,
        f"Hello {p['name']}, your Campus360 account is ready. Open {page} and sign in with username {p['username'] or p['email']} and password {p['temporary_password']}. You will choose your own password the first time.",
    ] for p in people]
    return base64.b64encode(sheets.write("Sign-in details", columns, rows)).decode()


def first_error(e: Exception) -> str:
    if not isinstance(e, ValidationError):
        return "This line could not be read."
    first = e.errors()[0]
    names = {"usn": "register number", "class_name": "class"}
    field = names.get(str(first["loc"][0]), str(first["loc"][0])) if first["loc"] else ""
    if first["type"] == "string_pattern_mismatch":
        return f"The {field} is not in the right format."
    if first["type"] in ("missing", "string_too_short"):
        return f"The {field} is missing or too short."
    if first["type"] == "string_too_long":
        return f"The {field} is too long."
    return f"{field} {first['msg'].removeprefix('Value error, ')}".strip()


def note_sign_in(user: dict) -> None:
    db.users.update_one({"_id": user["_id"]}, {"$set": {"signed_in_at": now_iso()}})
