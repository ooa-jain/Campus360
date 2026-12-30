"""Forms that a forum builds, shares with a link and reads the answers of."""
import pytest
from fastapi.testclient import TestClient

from app import practice
from app.config import settings
from app.main import app
from app.routes_forms import crowd

from .tools import day, table

FIELDS = [
    {"id": "name", "label": "First name", "placeholder": "Asha"}, {"id": "mail", "label": "Email", "kind": "email"},
    {"id": "size", "label": "Team size", "kind": "choice", "options": ["Solo", "Group"]}, {"id": "food", "label": "Food", "kind": "many", "options": ["Veg", "Jain", "Any"], "required": False},
    {"id": "rate", "label": "How was it?", "kind": "rating", "required": False}, {"id": "years", "label": "Age", "kind": "number", "required": False},
]
FORM = {"title": "Pitch Night registration", "about": "One form for each team", "thanks": "See you there", "status": "open", "fields": FIELDS}
GOOD = {"name": " Asha ", "mail": "Asha@Example.com", "size": "Solo", "food": ["Jain", "Veg"], "rate": "4", "years": "19"}


@pytest.fixture(autouse=True)
def quiet():
    crowd._hits.clear()


def made(c, **change) -> dict:
    r = c.post("/api/forms", json={**FORM, **change})
    assert r.status_code == 201, r.text
    return r.json()


def send(code, **answers):
    return TestClient(app).post(f"/api/public/forms/{code}", json={"answers": answers})


def test_anyone_with_the_link_fills_it_in_and_only_the_forum_reads_it(as_user):
    forum, guest = as_user("forum-a"), TestClient(app)
    form = made(forum)
    url = f"/api/public/forms/{form['code']}"
    seen = guest.get(url + "?first=true").json()
    assert set(seen) == {"title", "about", "color", "by", "fields", "shut", "event"} and seen["by"] == "Finance Forum" and form["id"] not in str(seen)
    assert send(form["code"], **GOOD).json() == {"thanks": "See you there"}
    assert send(form["code"], name="Bina", mail="b@example.com", size="Group", rate="5").status_code == 201
    r = forum.get(f"/api/forms/{form['id']}").json()
    assert (r["answers"], r["views"], len(r["days"])) == (2, 1, 1)
    assert r["people"][1]["answers"] == {**GOOD, "name": "Asha", "mail": "asha@example.com", "food": ["Veg", "Jain"]}
    by = {s["id"]: s for s in r["summary"]}
    assert by["size"]["counts"] == [{"label": "Solo", "value": 1}, {"label": "Group", "value": 1}] and by["rate"]["average"] == 4.5
    assert (by["food"]["answered"], by["years"]["average"], by["name"]["texts"]) == (1, 19, ["Bina", "Asha"])
    rows = table(forum.get(f"/api/forms/{form['id']}/answers.xlsx").content)
    assert rows[0][:3] == ["Sent", "First name", "Email"] and rows[1][4] == "Veg, Jain"

    for who in ("student-a", "faculty-a"):
        c = as_user(who)
        assert c.get("/api/forms").status_code == c.post("/api/forms", json=FORM).status_code == c.get(f"/api/forms/{form['id']}").status_code == 403
    other = as_user("forum-b")
    assert other.get("/api/forms").json() == [] and as_user("admin-a").get(f"/api/forms/{form['id']}").status_code == 200
    for r in (other.get(f"/api/forms/{form['id']}"), other.put(f"/api/forms/{form['id']}", json=FORM), other.delete(f"/api/forms/{form['id']}"), other.get(f"/api/forms/{form['id']}/answers.xlsx")):
        assert r.status_code == 404
    # The link opens the form and nothing behind it.
    for path in ("/forms", f"/forms/{form['id']}", "/events", "/calendar", "/requests"):
        assert guest.get("/api" + path).status_code == 401

    assert forum.delete(f"/api/forms/{form['id']}/answers/{forum.get(f'/api/forms/{form['id']}').json()['people'][0]['id']}").status_code == 204
    assert forum.get("/api/forms").json()[0]["answers"] == 1
    assert forum.delete(f"/api/forms/{form['id']}").status_code == 204 and guest.get(url).status_code == 404


@pytest.mark.parametrize("change", [{"name": ""}, {"mail": "asha"}, {"size": "Both"}, {"food": ["Meat"]}, {"rate": "9"}, {"years": "nineteen"}, {"name": ["Asha"]}, {"name": "x" * 301}, {"food": "Veg", "name": None}])
def test_wrong_answers_are_refused(as_user, change):
    code = made(as_user("forum-a"))["code"]
    assert send(code, **{**GOOD, **change}).status_code == 422


def test_a_form_opens_and_closes(as_user):
    forum = as_user("forum-a")
    assert forum.post("/api/forms", json={**FORM, "fields": []}).status_code == 422
    assert forum.post("/api/forms", json={**FORM, "fields": [FIELDS[0], FIELDS[0]]}).status_code == 422
    assert forum.post("/api/forms", json={**FORM, "fields": [{**FIELDS[2], "options": ["Solo"]}]}).status_code == 422
    draft = made(forum, status="draft", fields=[])
    assert TestClient(app).get(f"/api/public/forms/{draft['code']}").status_code == 404 == send(draft["code"], **GOOD).status_code
    change = lambda **x: forum.put(f"/api/forms/{draft['id']}", json={**FORM, **x}).json()
    look = lambda: TestClient(app).get(f"/api/public/forms/{draft['code']}").json()
    assert change()["code"] == draft["code"] and send(draft["code"], **GOOD).status_code == 201
    for x, why in (({"limit": 1}, "full"), ({"closes_on": day(-1)}, "closed on"), ({"status": "closed"}, "closed")):
        change(**x)
        assert why in look()["shut"] and look()["fields"] == [] and send(draft["code"], **GOOD).status_code == 409
    assert change(closes_on=day(0))["shut"] == ""


def test_a_form_that_registers_for_an_event(as_user):
    forum = as_user("forum-a")
    own = next(e["id"] for e in forum.get("/api/events").json() if e["manage"] and e["open"])
    other = next(e["id"] for e in forum.get("/api/events").json() if not e["manage"])
    assert forum.post("/api/forms", json={**FORM, "event_id": other}).status_code == 404
    form = made(forum, event_id=own)
    assert TestClient(app).get(f"/api/public/forms/{form['code']}").json()["event"]["venue"]
    forum.post(f"/api/events/{own}/cancel", json={"reason": "Rain all day"})
    assert send(form["code"], **GOOD).json()["detail"] == "This event is cancelled."


def test_a_practice_form_is_not_on_the_real_site(monkeypatch):
    monkeypatch.setattr(settings, "demo_mode", False)
    c = TestClient(app)
    assert c.post("/api/auth/login", json={"identifier": "demo.forum", "password": settings.demo_password}).status_code == 200
    form = made(c)
    assert c.get(f"/api/public/forms/{form['code']}").status_code == 200 and TestClient(app).get(f"/api/public/forms/{form['code']}").status_code == 404
    practice._visits.clear()
