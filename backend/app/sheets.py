"""Reads the Excel or CSV lists that staff upload, and writes the Excel files they download."""
import csv
import io
import re
import zipfile
from collections.abc import Iterator
from datetime import date, datetime

from fastapi import HTTPException, Request

TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
MAX_BYTES, MAX_UNPACKED, MAX_ROWS = 4_000_000, 40_000_000, 5000


async def upload(request: Request) -> bytes:
    """The raw file sent as the request body."""
    data = bytearray()
    async for part in request.stream():
        data += part
        if len(data) > MAX_BYTES:
            raise HTTPException(413, "The file is larger than 4 MB.")
    if not data:
        raise HTTPException(422, "The file is empty.")
    return bytes(data)


def text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return re.sub(r"[ \t\xa0]+", " ", str(value)).strip()


def as_date(value) -> str | None:
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    for pattern in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d.%m.%Y", "%d %b %Y", "%d %B %Y", "%d-%b-%Y", "%d-%b-%y"):
        try:
            return datetime.strptime(text(value), pattern).date().isoformat()
        except ValueError:
            pass
    return None


def pages(data: bytes) -> Iterator[list]:
    """The rows of every sheet that is not hidden. A CSV file, or rows pasted from Excel, is one sheet."""
    if data[:2] == b"PK":
        from openpyxl import load_workbook

        try:
            # A small file can unpack to a huge one, so look at the real size first. The BBA calendar is 4 MB unpacked.
            if sum(i.file_size for i in zipfile.ZipFile(io.BytesIO(data)).infolist()) > MAX_UNPACKED:
                raise ValueError("too large")
            book = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
            for sheet in book.worksheets:
                if sheet.sheet_state == "visible":
                    sheet.reset_dimensions()   # some programs write a wrong size here, which would cut the list short
                    yield [r for _, r in zip(range(MAX_ROWS), sheet.iter_rows(values_only=True))]
        except Exception:
            raise HTTPException(422, "This Excel file could not be opened. Save it again as .xlsx and retry.") from None
        return
    if data[:4] == b"\xd0\xcf\x11\xe0":
        raise HTTPException(422, "This is an old or password-protected Excel file. In Excel choose Save As, then Excel Workbook (.xlsx), and upload that one.")
    try:
        content = data.decode("utf-16" if data[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig")
    except UnicodeDecodeError:
        content = data.decode("cp1252", "replace")
    if data[:4] == b"%PDF" or "\0" in content:
        raise HTTPException(422, "Upload an Excel (.xlsx) or CSV file.")
    first = next((line for line in content.splitlines() if line.strip()), "")
    mark = max(",\t;", key=first.count)   # pasted rows have tabs, and some computers save CSV with semicolons
    try:
        yield [r for _, r in zip(range(MAX_ROWS), csv.reader(io.StringIO(content, newline=""), delimiter=mark))]
    except csv.Error:
        raise HTTPException(422, "Upload an Excel (.xlsx) or CSV file.") from None


def read_table(data: bytes, columns: dict[str, str], required: tuple[str, ...]) -> list[dict]:
    """Rows from every sheet whose heading row has the required columns.

    `columns` maps our name to a pattern for the heading. The first heading that fits wins.
    """
    found, rows = False, []
    for sheet in pages(data):
        where: dict[str, int] = {}
        for row in sheet:
            heads = [text(c).lower() for c in row]
            if any("@" in h for h in heads):   # a line with an address is a person, whatever words are in it
                heads = []
            here: dict[str, int] = {}
            for key, pattern in columns.items():
                for i, head in enumerate(heads):
                    if i not in here.values() and len(head) < 80 and re.search(pattern, head):
                        here[key] = i
                        break
            # A heading row can come again further down, for example once per class.
            if all(k in here for k in required) and len(here) >= 2:
                where, found = here, True
            elif where:
                item = {k: row[i] if i < len(row) else None for k, i in where.items()}
                if any(text(v) for v in item.values()):
                    rows.append(item)
    if not found:
        raise HTTPException(422, f"No heading row was found. The list needs these columns: {', '.join(required)}.")
    return rows


def write(title: str, columns: list[tuple[str, int]], rows: list[list], choices: dict[int, list[str]] | None = None) -> bytes:
    """An Excel file with one sheet. `columns` are headings with their widths. `choices` gives a column a drop-down list."""
    from openpyxl import Workbook
    from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    from openpyxl.worksheet.datavalidation import DataValidation

    book = Workbook()
    page = book.active
    page.title = re.sub(r"[\[\]:*?/\\']", " ", title)[:31].strip() or "List"
    page.freeze_panes = "A2"
    for r, row in enumerate([[name for name, _ in columns], *rows], 1):
        for c, value in enumerate(row, 1):
            words = ILLEGAL_CHARACTERS_RE.sub("", "" if value is None else str(value))
            if not words:
                continue
            cell = page.cell(r, c, words)
            # Always text, so a name that starts with = never runs as a formula and 007 keeps its zeros.
            cell.data_type, cell.number_format = "s", "@"
            cell.alignment = Alignment(vertical="top", wrap_text=r > 1)
            if r == 1:
                cell.font, cell.fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="121C3B")
    for i, (_, width) in enumerate(columns, 1):
        page.column_dimensions[get_column_letter(i)].width = width
    for i, options in (choices or {}).items():
        rule = DataValidation(type="list", formula1=f'"{",".join(options)}"', allow_blank=True)
        rule.add(f"{get_column_letter(i + 1)}2:{get_column_letter(i + 1)}1000")
        page.add_data_validation(rule)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()
