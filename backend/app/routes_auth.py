from fastapi import APIRouter, Depends, HTTPException, Request, Response

from . import practice
from .accounts import note_sign_in
from .config import settings
from .db import db, visit
from .schemas import DemoLoginIn, LoginIn, PasswordIn
from .security import COOKIE, hash_password, public_user, session_user, start_session, throttle, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

# The three sections of the sign-in page, and which accounts belong in each.
SECTIONS = {"student": ("student",), "faculty": ("faculty", "admin"), "forum": ("forum",)}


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
        raise HTTPException(403, f"This account signs in under {right.capitalize()}. Choose {right.capitalize()} above and try again.")
    throttle.clear(key)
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
    if not verify_password(body.current, user["password"]):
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
