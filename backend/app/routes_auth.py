import hashlib
import hmac
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from . import mailer, practice
from .accounts import note_sign_in
from .config import settings
from .db import db, is_sample, visit
from .routes_calendar import usn_key
from .schemas import CodeAskIn, CodeIn, DemoLoginIn, LoginIn, PasswordIn
from .security import COOKIE, LoginThrottle, hash_password, public_user, session_user, start_session, throttle, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

# The three sections of the sign-in page, and the admin page, which is separate. Which accounts belong in each.
SECTIONS = {"student": ("student",), "faculty": ("faculty",), "forum": ("forum",), "admin": ("admin",)}


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response):
    ident = body.identifier.lower()
    key = (request.client.host if request.client else "?", ident)
    throttle.check(key)
    # Students can edit their own register number, so it comes last: it can never hide someone else's email or username.
    # The same number is written with and without JUUG in front.
    usn = ident.upper()
    ways = ({"email": ident}, {"username": ident}, {"usn": usn}, {"usn": usn.removeprefix("JUUG")}, {"usn": f"JUUG{usn}"})
    user = next(filter(None, (db.users.find_one(q) for q in ways)), None)
    if not user and ident in practice.LOGINS and body.password == settings.demo_password:
        # Never a real record: the visitor gets a copy of their own with made-up people. A real account of that name comes first.
        if not settings.demo_mode:
            visit.set(practice.start())   # start_session names this copy in the cookie
        user = db.users.find_one({"_id": practice.LOGINS[ident]})
    if not verify_password(body.password, user and user["password"]) or not user["active"]:
        throttle.fail(key)
        raise HTTPException(401, "That sign-in did not match. Check your username and password.")
    if body.who and user["role"] not in SECTIONS[body.who]:
        right = next(name for name, roles in SECTIONS.items() if user["role"] in roles)
        if "admin" in (right, body.who):
            raise HTTPException(403, f"This account signs in on the {right.capitalize()} page. Open /login/{right} and try again.")
        raise HTTPException(403, f"This account signs in under {right.capitalize()}. Choose {right.capitalize()} above and try again.")
    throttle.clear(key)
    note_sign_in(user)
    start_session(response, user)
    return public_user(user)


# ---- a student's code by email ----

CODE_LIFE, CODE_TRIES, CODE_WAIT, CODES_AN_HOUR = 600, 5, 45, 6   # seconds, wrong guesses for each code, seconds between two codes
code_tries = LoginThrottle("Too many tries. Wait 10 minutes, or sign in with your password.")


def student_with(body: CodeAskIn) -> dict | None:
    """The email and the register number must belong to the same student. Staff and forums always use a password."""
    user = db.users.find_one({"email": body.email, "role": "student", "active": True})
    key = usn_key(body.usn)
    return user if user and key and key == usn_key(user.get("usn")) else None


def sealed(user_id: str, code: str) -> str:
    """Codes are kept like passwords. The server's own key is part of it, so a copy of the database does not reveal them."""
    return hmac.new(settings.secret_key.encode(), f"{user_id}:{code}".encode(), hashlib.sha256).hexdigest()


def send_code(body: CodeAskIn) -> None:
    user, now = student_with(body), time.time()
    if not user:
        return
    sent = [t for t in (db.codes.find_one({"_id": user["_id"]}) or {}).get("sent", []) if t > now - 3600]
    if len(sent) >= CODES_AN_HOUR or (sent and now - sent[-1] < CODE_WAIT):
        return   # the last one is on its way; nobody can fill a student's mailbox
    code = f"{secrets.randbelow(10**6):06d}"
    db.codes.replace_one({"_id": user["_id"]}, {"_id": user["_id"], "code": sealed(user["_id"], code), "until": now + CODE_LIFE, "tries": 0, "sent": [*sent, now]}, upsert=True)
    mailer.send_code(user, code, CODE_LIFE // 60)


@router.post("/code", status_code=202)
def ask_code(body: CodeAskIn, request: Request):
    """Always the same answer, whether or not there is such a student."""
    if is_sample() or not mailer.is_on():
        raise HTTPException(409, "Codes by email are not switched on yet. Sign in with your username and password.")
    key = (request.client.host if request.client else "?", f"ask {body.email}")
    code_tries.check(key)
    code_tries.fail(key)
    mailer.behind_the_page(send_code, body)
    return {"wait": CODE_WAIT, "minutes": CODE_LIFE // 60}


@router.post("/code/enter")
def enter_code(body: CodeIn, request: Request, response: Response):
    key = (request.client.host if request.client else "?", f"enter {body.email}")
    code_tries.check(key)
    user = student_with(body)
    # Counting the try and reading the code are one step, so many guesses at the same moment are still counted.
    kept = user and db.codes.find_one_and_update({"_id": user["_id"], "tries": {"$lt": CODE_TRIES}, "until": {"$gt": time.time()}}, {"$inc": {"tries": 1}})
    right = bool(kept) and hmac.compare_digest(kept["code"], sealed(user["_id"], body.code))
    # Taking the code away decides who was first, so it works once.
    if not right or not db.codes.update_one({"_id": user["_id"], "code": kept["code"]}, {"$set": {"code": "", "until": 0}}).modified_count:
        code_tries.fail(key)
        raise HTTPException(401, "That code did not match, or it has run out. Check it, or ask for a new one.")
    code_tries.clear(key)
    if user.get("must_change_password"):
        # The first password came from the teacher and is in an email. It ends here; the student can choose one of their own later.
        db.users.update_one({"_id": user["_id"]}, {"$set": {"password": None, "must_change_password": False}, "$inc": {"token_version": 1}})
        user = db.users.find_one({"_id": user["_id"]})
    note_sign_in(user)
    start_session(response, user)
    return public_user(user)


@router.get("/demo")
def demo_accounts():
    """The sample people who open without a password. Only in demo mode, never on the real site."""
    if not settings.demo_mode:
        return []
    rows = db.users.find({"demo": True, "active": True}).sort([("role", -1), ("name", 1)])
    return [{"id": u["_id"], "role": u["role"], "name": u["name"]} for u in rows]


@router.post("/demo")
def demo_login(body: DemoLoginIn, response: Response):
    user = settings.demo_mode and db.users.find_one({"_id": body.user_id, "demo": True, "active": True})
    if not user:
        raise HTTPException(404, "Sample sign-in is not available.")
    start_session(response, user)
    return public_user(user)


@router.get("/me")
def me(user: dict = Depends(session_user)):
    return public_user(user)


@router.post("/logout", status_code=204)
def logout(response: Response):
    if visit.get():
        practice.end(visit.get())
    response.delete_cookie(COOKIE, path="/")


@router.post("/password")
def change_password(body: PasswordIn, response: Response, user: dict = Depends(session_user)):
    if user["password"] and not verify_password(body.current, user["password"]):
        raise HTTPException(400, "Your current password is not right.")
    if body.new == body.current:
        raise HTTPException(400, "Choose a password you have not just used.")
    # Raising token_version signs out every other device.
    version = user.get("token_version", 0) + 1
    db.users.update_one(
        {"_id": user["_id"]},
        {"$set": {"password": hash_password(body.new), "must_change_password": False, "token_version": version}},
    )
    user = db.users.find_one({"_id": user["_id"]})
    start_session(response, user)
    return public_user(user)
