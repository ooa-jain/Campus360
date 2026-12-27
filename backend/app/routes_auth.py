from fastapi import APIRouter, Depends, HTTPException, Request, Response

from .config import settings
from .db import db, practice_db
from .practice import ACCOUNTS, practice_database
from .schemas import DemoLoginIn, LoginIn, PasswordIn, ShelfIn
from .security import COOKIE, current_user, hash_password, public_user, session_user, start_session, throttle, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response):
    ident = body.identifier.lower()
    key = (request.client.host if request.client else "?", ident)
    throttle.check(key)
    user = db.users.find_one({"$or": [{"email": ident}, {"usn": ident.upper()}]})
    if not verify_password(body.password, user and user["password"]) or not user["active"]:
        throttle.fail(key)
        raise HTTPException(401, "That sign-in did not match. Check your email or register number and password.")
    throttle.clear(key)
    start_session(response, user)
    return public_user(user)


@router.get("/demo")
def demo_accounts():
    if settings.demo_mode:
        return [public_user(u) for u in db.users.find({"demo": True, "active": True}).sort([("role", -1), ("name", 1)])]
    box = practice_database()
    return [public_user(box.users.find_one({"_id": i})) for i in ACCOUNTS]


@router.post("/demo")
def demo_login(body: DemoLoginIn, response: Response):
    # Only sample accounts open without a password. On the real site they live in the practice database.
    if settings.demo_mode:
        user = db.users.find_one({"_id": body.user_id, "demo": True, "active": True})
    else:
        user = None
        if body.user_id in ACCOUNTS:
            practice_db.set(practice_database(writing=True))   # start_session marks the session with this
            user = db.users.find_one({"_id": body.user_id})
    if not user:
        raise HTTPException(404, "Sample sign-in is not available.")
    start_session(response, user)
    return public_user(user)


@router.get("/me")
def me(user: dict = Depends(session_user)):
    return public_user(user)


@router.get("/shelf")
def shelf(user: dict = Depends(current_user)) -> list[str]:
    """The books this person keeps on their shelf in the book room."""
    return user.get("shelf", [])


@router.put("/shelf")
def keep_shelf(body: ShelfIn, user: dict = Depends(current_user)) -> list[str]:
    books = list(dict.fromkeys(body.books))
    db.users.update_one({"_id": user["_id"]}, {"$set": {"shelf": books}})
    return books


@router.post("/logout", status_code=204)
def logout(response: Response):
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
