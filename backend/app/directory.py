"""Every forum in one list, with who is in it and what it runs.

A forum can have its own login and keep its own team, or be a committee that is only in a list the academic office
uploaded. Many are both, and the same name is the same forum.
"""
import re

from .config import today
from .db import db
from .reference import FORUM_COLORS, FORUM_ROLES
from .routes_calendar import digest, usn_key


def name_of(text: str) -> str:
    """Capitals, dots and dashes do not make another forum."""
    return re.sub(r"[\W_]+", " ", text.casefold()).strip()


def all_forums() -> list[dict]:
    """`groups` holds the names under which the office's lists know this forum. `login` is false for a forum that is only in those lists."""
    found = {name_of(f["name"]): {**f, "login": True, "groups": []} for f in db.users.find({"role": "forum", "active": True})}
    for group in db.memberships.distinct("group"):
        key = name_of(group)
        code = digest(key)[:12]
        found.setdefault(key, {
            "_id": f"list-{code}", "name": group, "login": False, "groups": [], "color": FORUM_COLORS[int(code, 16) % len(FORUM_COLORS)],
        })["groups"].append(group)
    return [found[key] for key in sorted(found)]


def classes_of(student_ids) -> dict[str, str]:
    """The class each of these students is in. "none" is for students without one, as on the page of the classes."""
    return {s["_id"]: s.get("class_id") or "none" for s in db.users.find({"_id": {"$in": list(set(student_ids))}}, {"class_id": 1})}


def brief(forum: dict) -> dict:
    return {"id": forum["_id"], "name": forum["name"], "color": forum.get("color") or FORUM_COLORS[0], "photo": forum.get("photo"), "login": forum["login"]}


def listed_role(entry: dict) -> str:
    """Dance, Coordinator"""
    return ", ".join(filter(None, (entry["team"], entry["role"])))


def rank(role: str) -> tuple[int, str]:
    """President first, a role the forum made up after the usual ones, plain members last."""
    if is_plain(role):
        return len(FORUM_ROLES), role
    title = role.rsplit(", ", 1)[-1]
    return (FORUM_ROLES.index(title), role) if title in FORUM_ROLES else (len(FORUM_ROLES) - 1, role)


def is_plain(role: str) -> bool:
    return role.rsplit(", ", 1)[-1] == "Member"


def roles_in(forums: list[dict], students: list[dict]) -> dict[str, dict[str, list[str]]]:
    """For each forum, which of these students are in it and what they do there. `students` need their `usn`."""
    held: dict[str, dict[str, list[str]]] = {f["_id"]: {} for f in forums}
    for m in db.members.find({"student_id": {"$in": [s["_id"] for s in students]}, "status": "active"}):
        if m["forum_id"] in held:
            held[m["forum_id"]].setdefault(m["student_id"], []).append(m["role"])
    by_usn = {key: s["_id"] for s in students if (key := usn_key(s.get("usn")))}
    forum_of = {group: f["_id"] for f in forums for group in f["groups"]}
    for m in db.memberships.find({"keys": {"$in": list(by_usn)}}):
        if m["group"] in forum_of:
            for student_id in {by_usn[k] for k in m["keys"] if k in by_usn}:
                held[forum_of[m["group"]]].setdefault(student_id, []).append(listed_role(m))
    # Listed twice, once by the forum and once by the office: "Member" adds nothing next to a real role.
    return {
        forum_id: {s: sorted(set(roles) - ({"Member"} if set(roles) != {"Member"} else set()), key=rank) for s, roles in people.items()}
        for forum_id, people in held.items()
    }


def forums_behind(forums: list[dict], requests: list[dict]) -> dict[str, list[str]]:
    """Which forums run the event each plan is for. An event outside the college has none."""
    ids = list({r.get("event_id") for r in requests} - {None, ""})
    posted = {e["_id"]: e["forum_id"] for e in db.events.find({"_id": {"$in": ids}}, {"forum_id": 1})}
    led_by = {e["_id"]: e.get("led_by") or "" for e in db.calendar.find({"_id": {"$in": ids}}, {"led_by": 1})}
    found = {}
    for r in requests:
        event_id = r.get("event_id")
        if event_id in posted:
            found[r["_id"]] = [posted[event_id]] if posted[event_id] else []
        else:
            words = f" {name_of(led_by.get(event_id) or r.get('host') or '')} "
            found[r["_id"]] = [f["_id"] for f in forums if f" {name_of(f['name'])} " in words]
    return found


def events_of(forums: list[dict], since: str | None = None, private: bool = True) -> dict[str, list[dict]]:
    """What each forum runs from a day on: the events it posted here, and the ones the college calendar says it leads."""
    since = since or today().isoformat()
    rows: dict[str, list[dict]] = {f["_id"]: [] for f in forums}
    for e in db.events.find({"date_to": {"$gte": since}, "status": "open"}):
        if e["forum_id"] in rows and (private or not e["audience"]["members_only"]):
            rows[e["forum_id"]].append({"id": e["_id"], **{k: e[k] for k in ("title", "date_from", "date_to", "venue")}, "link": f"/events/{e['_id']}"})
    names = {f["_id"]: f" {name_of(f['name'])} " for f in forums}
    for e in db.calendar.find({"end": {"$gte": since}, "status": {"$nin": ["Cancelled", "Postponed"]}}):
        led_by = f" {name_of(e.get('led_by') or '')} "
        for forum_id, name in names.items():
            # The same event can be on the calendar and be posted by the forum. Then the forum's own page is the one to open.
            if name in led_by and not any(name_of(x["title"]) == name_of(e["title"]) and x["date_from"] <= e["end"] and e["start"] <= x["date_to"] for x in rows[forum_id]):
                rows[forum_id].append({"id": e["_id"], "title": e["title"], "date_from": e["start"], "date_to": e["end"], "venue": "", "link": f"/calendar?event={e['_id']}"})
    for found in rows.values():
        found.sort(key=lambda e: (e["date_from"], e["title"]))
    return rows
