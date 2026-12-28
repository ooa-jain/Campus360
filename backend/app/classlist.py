"""Understands a class list however the teacher wrote it: finds the row of headings, then what each column holds."""
import re

from fastapi import HTTPException

from .reference import semester_of
from .sheets import text

NAMES = {
    "name": "Name", "email": "Email", "usn": "Register number", "degree": "Degree", "specialization": "Specialization",
    "class_name": "Class", "section": "Section", "semester": "Semester", "department": "Department",
}
# Words that give a column away. The first match wins, so "Class roll no" is a register number and not a class.
_HINTS = [
    ("email", r"\be ?mail|\bg?mail\b"),
    ("usn", r"\busn\b|\bu s n\b|\bseat n|\bregist\w* (no|num|id)|\breg ?(no|num|id)|\broll\b|\benrol\w* (no|num|id)|\bstudent (id|no|num)|^regist\w*$"),
    ("specialization", r"speciali[sz]|\bstream\b|\bmajor\b|\belective\b|\bbranch\b"),
    ("semester", r"\bsem"),
    ("section", r"\bsec(tion)?\b|\bdivision\b"),
    ("department", r"\bdep"),
    ("degree", r"\bdegree\b|\bprogram|\bcourse\b"),
    ("class_name", r"\bclass\b"),
    ("name", r"\bname\b|\bstudents?$|\bsurname\b"),
]
_NOT_THE_STUDENT = r"father|mother|parent|guardian|teacher|mentor|proctor|faculty|emergency|phone|mobile|contact n"
_EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
_BLANK = ("-", "--", "na", "n/a", "nil", "none", "null")   # what people write in a cell they leave empty
_HEADINGS = "Give the columns headings such as Name, Email ID and Register number, or use the template."


def _columns(cells: list[str]) -> dict[str, list[int]]:
    found: dict[str, list[int]] = {}
    for i, cell in enumerate(cells):
        words = re.sub(r"[^a-z0-9]+", " ", cell.lower()).strip()
        if words and len(words) < 60 and "@" not in cell and not re.search(_NOT_THE_STUDENT, words):
            field = next((f for f, hint in _HINTS if re.search(hint, words)), None)
            if field:
                found.setdefault(field, []).append(i)
    return found


def _cell(row: list[str], i: int) -> str:
    return " ".join(row[i].split()) if i < len(row) else ""


def understand(sheets) -> tuple[list[dict], list[str], str]:
    """Gives the students, the fields the list has, and a note for the teacher. Sheets without a list on them are passed over."""
    book = [[[text(c) for c in row] for row in sheet] for sheet in sheets]
    people, has, headed = [], set(), False
    for rows in book:
        for top, cells in enumerate(rows[:15]):
            columns = _columns(cells)
            if "name" in columns and ("email" in columns or "usn" in columns):
                found, fields = _people(rows[top + 1:], cells, columns)
                people, has, headed = people + found, has | fields, True
                break
    note = ""
    if not headed:
        # No headings: the column of addresses is the email, and the first one with words is the name.
        body = [r for rows in book for r in rows if any(_EMAIL.fullmatch(c) for c in r)]
        if not body:
            raise HTTPException(422, f"No Name column with an Email or Register number column was found. {_HEADINGS}")
        email = next(i for i, c in enumerate(body[0]) if _EMAIL.fullmatch(c))
        name = next((i for i, c in enumerate(body[0]) if i != email and re.search(r"[^\W\d_]{2}", c)), None)
        if name is None:
            raise HTTPException(422, f"The names were not found. {_HEADINGS}")
        people, has = _people(body, [], {"name": [name], "email": [email]})
        note = "This list has no headings, so only names and email addresses were read. Add a row of headings to bring in the rest."
    if not people:
        raise HTTPException(422, "There are headings, but no students under them.")
    return people, [f for f in NAMES if f in has], note


def _people(body: list[list[str]], cells: list[str], columns: dict[str, list[int]]) -> tuple[list[dict], set[str]]:
    heads = {i: cells[i].lower() for found in columns.values() for i in found if i < len(cells)}
    pick = {field: found[0] for field, found in columns.items()}
    if "email" in columns:
        # With several email columns, the college one is for signing in.
        pick["email"] = min(columns["email"], key=lambda i: (bool(re.search("personal|gmail|alternat", heads.get(i, ""))), not re.search("official|college|university|jain", heads.get(i, "")), i))
    parts = sorted((k, i) for i in columns["name"] for k, word in enumerate(("first", "middle", r"last|surname|family")) if re.search(word, heads.get(i, "")))
    names = [i for _, i in parts] if len(parts) > 1 else [pick["name"]]
    if "usn" in pick:
        # 1, 2, 3 is a serial number, not a register number.
        real = [i for i in columns["usn"] if sum(len(_cell(r, i)) >= 5 for r in body) * 2 >= sum(bool(_cell(r, i)) for r in body) > 0]
        if real:
            pick["usn"] = real[0]
        else:
            del pick["usn"]

    people = []
    for row in body:
        if row == cells:
            continue   # the headings again, further down
        person = {field: _cell(row, i) for field, i in pick.items()}
        person = {k: "" if v.lower() in _BLANK else v for k, v in person.items()}
        person["name"] = " ".join(filter(None, (_cell(row, i) for i in names)))
        if not person["name"] and "@" not in person.get("email", ""):
            continue   # an empty line, or a total at the bottom
        if "email" in person:
            person["email"] = person["email"].lower().removeprefix("mailto:").replace(" ", "")
        if "usn" in person:
            person["usn"] = person["usn"].upper().replace(" ", "")
        if "semester" in person:
            person["semester"] = semester_of(person["semester"])
        people.append(person)
    return people, {f for f in pick if any(p.get(f) for p in people)}
