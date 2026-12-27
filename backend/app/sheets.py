"""Reads the Excel or CSV lists that staff upload. Finds the heading row by itself, on any sheet."""
import csv
import io
import re
import zipfile
from datetime import date, datetime

from fastapi import HTTPException, Request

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


def _sheets(data: bytes):
    if data[:2] == b"PK":
        from openpyxl import load_workbook

        try:
            # A small file can unpack to a huge one, so look at the real size first. The BBA calendar is 4 MB unpacked.
            if sum(i.file_size for i in zipfile.ZipFile(io.BytesIO(data)).infolist()) > MAX_UNPACKED:
                raise ValueError("too large")
            book = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
            for sheet in book.worksheets:
                if sheet.sheet_state == "visible":
                    yield [r for _, r in zip(range(MAX_ROWS), sheet.iter_rows(values_only=True))]
        except Exception:
            raise HTTPException(422, "This Excel file could not be opened. Save it again as .xlsx and retry.") from None
        return
    if data[:4] in (b"%PDF", b"\xd0\xcf\x11\xe0") or b"\0" in data[:2000]:
        raise HTTPException(422, "Upload an Excel (.xlsx) or CSV file.")
    try:
        content = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        content = data.decode("cp1252", "replace")
    yield [r for _, r in zip(range(MAX_ROWS), csv.reader(io.StringIO(content)))]


def read_table(data: bytes, columns: dict[str, str], required: tuple[str, ...]) -> list[dict]:
    """Rows from every sheet whose heading row has the required columns.

    `columns` maps our name to a pattern for the heading. The first heading that fits wins.
    """
    found, rows = False, []
    for sheet in _sheets(data):
        where: dict[str, int] = {}
        for row in sheet:
            heads = [text(c).lower() for c in row]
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
