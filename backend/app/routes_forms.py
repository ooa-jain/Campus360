"""Forms that a forum builds and shares with a link. Whoever has the link sees that one form and nothing else of the portal.

Only the forum that made a form, and the academic office, see its answers.
"""
import re
import secrets
import threading
from collections import Counter
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import TypeAdapter, ValidationError

from . import sheets
from .config import now_iso, today
from .db import db
from .routes_events import managed, when
from .schemas import Email, FormAnswerIn, FormIn
from .security import LoginThrottle, organiser_only

router = APIRouter(prefix="/api", tags=["forms"])
MOST_FORMS, MOST_ANSWERS = 100, 5000
_seats = threading.Lock()   # one process, so this is enough to never go over the limit of a form
_email = TypeAdapter(Email)


class Crowd(LoginThrottle):
    """A whole hall can share one address on the campus network, so this only stops a machine that floods a form."""
    limit = 300


crowd = Crowd("Too many answers came from here just now. Please try again in 10 minutes.")


# ---- for the forum ----


def mine(user: dict) -> dict:
    return {} if user["role"] == "admin" else {"forum_id": user["_id"]}


def find_form(form_id: str, user: dict) -> dict:
    found = db.forms.find_one({"_id": form_id, **mine(user)})
    if not found:
        raise HTTPException(404, "This form was not found.")
    return found


def event_of(form: dict) -> dict | None:
    return db.events.find_one({"_id": form["event_id"]}) if form["event_id"] else None


def why_shut(form: dict, answers: int, event: dict | None) -> str:
    """Empty while people can still answer."""
    if form["status"] != "open":
        return "This form is closed."
    if form["closes_on"] and form["closes_on"] < today().isoformat():
        return "This form closed on " + f"{date.fromisoformat(form['closes_on']):%d %B %Y}."
    if event and event["status"] == "cancelled":   # a form may open before its event is approved
        return "This event is cancelled."
    if answers >= (form["limit"] or MOST_ANSWERS):
        return "This form is full."
    return ""


def form_out(form: dict, answers: int, event: dict | None) -> dict:
    keys = ("title", "about", "thanks", "color", "status", "closes_on", "limit", "event_id", "fields", "code", "by", "views", "created_at")
    return {"id": form["_id"], **{k: form[k] for k in keys}, "answers": answers, "shut": why_shut(form, answers, event), "event": event_out(event)}


def event_out(event: dict | None) -> dict | None:
    return event and {"title": event["title"], "when": when(event), "venue": event["venue"]}


def checked(body: FormIn, user: dict, old: dict | None = None) -> dict:
    if body.event_id and body.event_id != (old or {}).get("event_id"):
        managed(body.event_id, user)
    return body.model_dump(mode="json")


@router.get("/forms")
def forms(user: dict = Depends(organiser_only)):
    rows = list(db.forms.find(mine(user)).sort("created_at", -1))
    count = {r["_id"]: r["n"] for r in db.form_answers.aggregate([{"$match": {"form_id": {"$in": [f["_id"] for f in rows]}}}, {"$group": {"_id": "$form_id", "n": {"$sum": 1}}}])}
    return [form_out(f, count.get(f["_id"], 0), event_of(f)) for f in rows]


@router.post("/forms", status_code=201)
def add_form(body: FormIn, user: dict = Depends(organiser_only)):
    if db.forms.count_documents(mine(user)) >= MOST_FORMS:
        raise HTTPException(409, f"There are already {MOST_FORMS} forms. Delete one that you no longer need.")
    made = {
        "_id": secrets.token_hex(12), **checked(body, user), "code": secrets.token_hex(8), "views": 0, "created_at": now_iso(),
        "forum_id": user["_id"] if user["role"] == "forum" else None, "by": user["name"] if user["role"] == "forum" else "Academic office",
    }
    db.forms.insert_one(made)
    return form_out(made, 0, event_of(made))


@router.put("/forms/{form_id}")
def save_form(form_id: str, body: FormIn, user: dict = Depends(organiser_only)):
    old = find_form(form_id, user)
    db.forms.update_one({"_id": form_id}, {"$set": {**checked(body, user, old), "updated_at": now_iso()}})
    form = find_form(form_id, user)
    return form_out(form, db.form_answers.count_documents({"form_id": form_id}), event_of(form))


@router.delete("/forms/{form_id}", status_code=204)
def delete_form(form_id: str, user: dict = Depends(organiser_only)):
    find_form(form_id, user)
    db.forms.delete_one({"_id": form_id})
    db.form_answers.delete_many({"form_id": form_id})


def summary(field: dict, answers: list[dict]) -> dict:
    """What everyone said to one question, in numbers where there are numbers."""
    given = [a["answers"][field["id"]] for a in answers if a["answers"].get(field["id"])]
    out = {"id": field["id"], "label": field["label"], "kind": field["kind"], "answered": len(given), "counts": [], "average": None, "texts": []}
    if field["kind"] in ("choice", "many", "rating"):
        said = Counter(v for g in given for v in (g if isinstance(g, list) else [g]))
        names = ["1", "2", "3", "4", "5"] if field["kind"] == "rating" else field["options"]
        # A choice that was taken out of the form later is still counted.
        out["counts"] = [{"label": n, "value": said[n]} for n in [*names, *sorted(set(said) - set(names))]]
    else:
        out["texts"] = [g if isinstance(g, str) else ", ".join(g) for g in given[-5:]][::-1]
    if field["kind"] in ("number", "rating"):
        numbers = [float(g) for g in given if isinstance(g, str) and re.fullmatch(r"-?\d+(\.\d+)?", g)]
        out["average"] = round(sum(numbers) / len(numbers), 1) if numbers else None
    return out


@router.get("/forms/{form_id}")
def one_form(form_id: str, user: dict = Depends(organiser_only)):
    form = find_form(form_id, user)
    answers = list(db.form_answers.find({"form_id": form_id}).sort("at", 1))
    days = Counter(a["at"][:10] for a in answers)
    return {
        **form_out(form, len(answers), event_of(form)),
        "people": [{"id": a["_id"], "at": a["at"], "answers": a["answers"]} for a in answers[::-1]],
        "days": [{"label": d, "value": n} for d, n in sorted(days.items())][-30:],
        "summary": [summary(f, answers) for f in form["fields"]],
    }


@router.delete("/forms/{form_id}/answers/{answer_id}", status_code=204)
def delete_answer(form_id: str, answer_id: str, user: dict = Depends(organiser_only)):
    find_form(form_id, user)
    db.form_answers.delete_one({"_id": answer_id, "form_id": form_id})


@router.get("/forms/{form_id}/answers.xlsx")
def answers_sheet(form_id: str, user: dict = Depends(organiser_only)):
    form = find_form(form_id, user)
    rows = [
        [a["at"][:16].replace("T", " "), *(", ".join(v) if isinstance(v := a["answers"].get(f["id"], ""), list) else v for f in form["fields"])]
        for a in db.form_answers.find({"form_id": form_id}).sort("at", 1)
    ]
    name = re.sub(r"[^a-z0-9]+", "-", form["title"].lower()).strip("-")[:40] or "form"
    return Response(
        sheets.write(form["title"], [("Sent", 18), *((f["label"], 28) for f in form["fields"])], rows), media_type=sheets.TYPE,
        headers={"Content-Disposition": f'attachment; filename="{name}-answers.xlsx"'},
    )


# ---- for whoever has the link, without signing in ----


def shared(code: str) -> dict:
    found = db.forms.find_one({"code": code, "status": {"$ne": "draft"}})
    if not found:
        raise HTTPException(404, "This form was not found. Ask for the link again.")
    return found


@router.get("/public/forms/{code}")
def open_form(code: str, first: bool = False):
    """Only what is on the form. `first` is sent once by each browser, to count how many opened it."""
    form = shared(code)
    event = event_of(form)
    shut = why_shut(form, db.form_answers.count_documents({"form_id": form["_id"]}), event)
    if first and not shut:
        db.forms.update_one({"_id": form["_id"]}, {"$inc": {"views": 1}})
    return {**{k: form[k] for k in ("title", "about", "color", "by")}, "fields": [] if shut else form["fields"], "shut": shut, "event": event_out(event)}


def fits(field: dict, given: str | list[str] | None) -> str | list[str]:
    """The answer as it is kept, or a 422 that says what to change."""
    def no(why: str):
        raise HTTPException(422, f"{field['label']}: {why}")

    kind = field["kind"]
    if kind == "many":
        chosen = [o for o in field["options"] if isinstance(given, list) and o in given]
        if isinstance(given, list) and len(chosen) < len(set(given)):
            no("pick from the list.")
        return chosen or (no("pick at least one.") if field["required"] else [])
    if isinstance(given, list):
        no("this answer is not in the right form.")
    value = (given or "").strip()
    if not value:
        return no("please answer this.") if field["required"] else ""
    if kind == "choice" and value not in field["options"]:
        no("pick from the list.")
    if kind == "rating" and value not in ("1", "2", "3", "4", "5"):
        no("pick 1 to 5.")
    if kind == "number" and not re.fullmatch(r"-?\d{1,12}(\.\d{1,6})?", value):
        no("type a number.")
    if kind == "phone" and not re.fullmatch(r"\+?[\d ()-]{7,20}", value):
        no("type a phone number.")
    if kind == "date":
        try:
            date.fromisoformat(value)
        except ValueError:
            no("choose a date.")
    if kind == "email":
        try:
            value = _email.validate_python(value)
        except ValidationError:
            no("type an email address, such as name@example.com.")
    if kind == "short" and len(value) > 300:
        no("keep it under 300 letters.")
    return value


@router.post("/public/forms/{code}", status_code=201)
def answer_form(code: str, body: FormAnswerIn, request: Request):
    form = shared(code)
    key = (request.client.host if request.client else "?", code)
    crowd.check(key)
    kept = {f["id"]: value for f in form["fields"] if (value := fits(f, body.answers.get(f["id"])))}
    if not kept:
        raise HTTPException(422, "The form is still empty.")
    with _seats:
        shut = why_shut(form, db.form_answers.count_documents({"form_id": form["_id"]}), event_of(form))
        if shut:
            raise HTTPException(409, shut)
        db.form_answers.insert_one({"_id": secrets.token_hex(12), "form_id": form["_id"], "at": now_iso(), "answers": kept})
    crowd.fail(key)
    return {"thanks": form["thanks"]}
