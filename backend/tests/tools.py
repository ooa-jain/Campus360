"""Small helpers that several test files share."""
import base64
import io
import zipfile
from datetime import timedelta

from fastapi.testclient import TestClient

from app import sheets
from app.config import today
from app.main import app

SAMPLE = "sample-pass-2026"
MINE = "a-new-password-1"
PROOF = {"image": base64.b64encode(b"\xff\xd8\xff" + b"0" * 50).decode()}   # a made-up picture

# The way teachers write a list: a title on top, more than one email column, and lines that are not students.
LIST = [
    ["JAIN University"], [],
    ["Sl. No", "Student Name", "USN", "Father's Name", "Personal Email", "College Email ID", "Programme", "Stream", "Sem", "Sec"],
    [1, "Ananya Rao", "24bbar0101", "K Rao", "ananya.home@example.com", "Ananya.Rao@Example.com", "BBA", "finance", 3, "A"],
    [2, "Ananya Rao", "24bbar0102", "", "", "ananya.rao2@example.com", "BBA", "Marketing", "III Sem", "A"],
    [3, "Zoë D'Souza", "", "", "", "zoe@example.com", "BBA", "", 3, "A"],
    [4, "No Address", "24bbar0104", "", "", "", "BBA", "", 3, "A"],
    ["", "Total", "", "", "", "", "", "", "", ""],
]


def day(shift: int = 0) -> str:
    return (today() + timedelta(days=shift)).isoformat()


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


def sign_in(who: str, password: str, section: str | None = None) -> tuple[TestClient, dict]:
    c = TestClient(app)
    r = c.post("/api/auth/login", json={"identifier": who, "password": password, **({"who": section} if section else {})})
    return c, {"status": r.status_code, **r.json()}


def first_time(who: str, password: str) -> TestClient:
    """Signs in with a first password and chooses an own one, as every new person has to."""
    c, me = sign_in(who, password)
    assert me["status"] == 200 and me["must_change_password"]
    assert c.get("/api/forums").status_code == 403
    assert c.post("/api/auth/password", json={"current": password, "new": MINE}).status_code == 200
    return c


def news(c: TestClient) -> list[str]:
    return [n["text"] for n in c.get("/api/notifications").json()]


def table(data: bytes) -> list[list[str]]:
    """The first sheet of a file, as words."""
    return [[sheets.text(c) for c in row] for row in next(sheets.pages(data))]


def excel(rows: list[list], **swapped: bytes) -> bytes:
    """A file the way Excel itself writes it: shared words, plain numbers, no trace of empty cells, and a hidden sheet in front.

    `swapped` puts other content in a part of the file, to see what a broken or hostile one does.
    """
    words, lines = [], []
    for r, row in enumerate(rows, 1):
        cells = ""
        for c, v in enumerate(row):
            at = f"{chr(65 + c)}{r}"
            if isinstance(v, (int, float)):
                cells += f'<c r="{at}"><v>{v}</v></c>'
            elif v:
                words.append(v)
                cells += f'<c r="{at}" t="s"><v>{len(words) - 1}</v></c>'
        lines.append(f'<row r="{r}">{cells}</row>')
    base = "http://schemas.openxmlformats.org"
    main, rel, kind = f'xmlns="{base}/spreadsheetml/2006/main"', f"{base}/officeDocument/2006/relationships", "application/vnd.openxmlformats-officedocument.spreadsheetml"
    parts = {
        "types": ("[Content_Types].xml", f'<Types xmlns="{base}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                  f'<Override PartName="/xl/workbook.xml" ContentType="{kind}.sheet.main+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="{kind}.sharedStrings+xml"/>'
                  f'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="{kind}.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="{kind}.worksheet+xml"/></Types>'),
        "book": ("xl/workbook.xml", f'<workbook {main} xmlns:r="{rel}"><sheets><sheet name="Hidden" sheetId="1" state="hidden" r:id="rId1"/><sheet name="List" sheetId="2" r:id="rId7"/></sheets></workbook>'),
        "links": ("xl/_rels/workbook.xml.rels", f'<Relationships xmlns="{base}/package/2006/relationships"><Relationship Id="rId1" Type="{rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId7" Type="{rel}/worksheet" Target="/xl/worksheets/sheet2.xml"/></Relationships>'),
        "words": ("xl/sharedStrings.xml", f"<sst {main}>" + "".join(f"<si><r><t>{w[:2]}</t></r><r><t>{w[2:]}</t></r></si>" for w in words) + "</sst>"),
        "hidden": ("xl/worksheets/sheet1.xml", f'<worksheet {main}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c><c r="B1" t="inlineStr"><is><t>Email</t></is></c></row>'
                   '<row r="2"><c r="A2" t="inlineStr"><is><t>Hidden Person</t></is></c><c r="B2" t="inlineStr"><is><t>hidden@example.com</t></is></c></row></sheetData></worksheet>'),
        # Excel writes the size of the sheet first. Other programs often get it wrong, as here.
        "list": ("xl/worksheets/sheet2.xml", f'<worksheet {main}><dimension ref="A1"/><sheetData>{"".join(lines)}</sheetData></worksheet>'),
    }
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for key, (name, content) in parts.items():
            z.writestr(name, swapped.get(key, content))
    return out.getvalue()
