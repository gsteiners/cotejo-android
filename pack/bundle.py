"""A work of Cotejo in one file, for the reader, which has neither the program nor the database. It runs with the code of Cotejo: see `cotejo.py`.

It has what the Reader asks of the server, in the same shapes: the pages with their words, the notes, the highlights
and the citations. The book itself goes apart.

The tablet makes and changes highlights, which go to Zotero by the internet and from there come here. For that, the
package has their keys and how they are in Zotero, and what `highlights._in_pdf` needs to say where a passage is.

It also says what is wrong in the citations, by requests that Cotejo carries out (`services/tablet_requests.py` there). For that, the package
has the works that may be the one cited, and the requests that Cotejo has already dealt with.

If the user chose the day when the new readings began (`services/reviewing.py` there), it says which highlights are from before it, `old`, and which of
those were said to stay as they are, `kept`, for the tablet to go over the rest. What Zotero has says the rest of it: a code, a comment, the star.

It also says where the figures are and which caption is of each (`captions.py`): only Cotejo can find them, and the tablet draws them from the PDF.
With those come the ones that the user replaced, and when each caption was last spoken of, as they may be adjusted there too.

An EPUB is text, and has no words with boxes: its pages, each a file of the book, say how the text is formatted, what gives the places of
Zotero (`addresses.py`), how the book wants it to look (`looks.py`) and where the pictures are in the file, with their captions (`pictures.py`).
"""

import gzip
import json
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cotejo  # noqa: F401, first: it is what lets `app` be found
from app import db
from app.services import abnt, reviewing, zotero
from app.services.documents import resolve_document
from app.services.epub import page_of_cfi
from app.services.highlights import place_on
from app.services.llm_provider import get_settings
from app.services.pages import load_pages

import addresses
import captions
import looks

FORMAT = 2  # raise it when the reader of the tablet could no longer open the file
FORMAT_EPUB = 3  # apart, as the readers that know only PDF must refuse it, and the PDFs have nothing new
CITATION = (
    "id", "cited_work_id", "cited_author_name", "cited_title", "cited_year", "cited_kind", "cited_zotero_key", "stance", "engagement_depth", "page_num", "printed_page",
    "document_id", "start_page", "start_pos", "end_page", "end_pos", "note_id", "confidence", "review", "quote_passage", "note_text", "explanation",
)


def library(conn: sqlite3.Connection, work_id: int) -> List[list]:
    """The works that may be the one cited: those of Cotejo, with their number there, and those that are only in Zotero, with 0. The first two authors are enough to find one."""
    found = [
        [r["zotero_key"], r["authors"] or "", r["title"], r["year"], r["id"]]
        for r in conn.execute("SELECT id, zotero_key, title, year, (SELECT group_concat(author_name, '; ') FROM work_authors WHERE work_id = w.id) AS authors FROM works w WHERE id != ? ORDER BY id", (work_id,))
    ]
    here = {r[0] for r in conn.execute("SELECT zotero_key FROM works WHERE zotero_key != ''")}
    try:
        items = zotero.open_library(get_settings(conn)).items.values()
    except zotero.ZoteroError:
        return found  # without Zotero, those of Cotejo still help
    return found + [[i.key, "; ".join(n for n, _ in i.creators[:2]), i.title, i.year, 0] for i in items if i.key not in here]


def answered(conn: sqlite3.Connection, work_id: int) -> List[str]:
    """The requests of the tablet that Cotejo has dealt with. The table is made when Cotejo opens, and may not be there yet."""
    if not conn.execute("SELECT 1 FROM sqlite_master WHERE name = 'tablet_requests'").fetchone():
        return []
    return [r[0] for r in conn.execute("SELECT id FROM tablet_requests WHERE work_id = ? AND outcome != '' ORDER BY id", (work_id,))]


def reviewed(conn: sqlite3.Connection, marks: List[sqlite3.Row]) -> Dict[str, Any]:
    """
    `old`, the keys of the old highlights that may be gone over; `kept`, those of which the user said to keep them as they are or, with 0, no longer,
    and when, for the tablet to forget what it had said before. Nothing, if the day was not chosen: then a package is as it always was.
    """
    before = reviewing.limit(conn)
    if not before:
        return {}
    keys = json.dumps([h["zotero_key"] for h in marks])
    rows = conn.execute(
        f"SELECT h.zotero_key, h.embedded, h.comment, h.tags_json, {reviewing.COLUMNS}, COALESCE(r.kept_at, '') AS kept_at FROM highlights h {reviewing.JOIN} "
        "WHERE h.zotero_key IN (SELECT value FROM json_each(?)) ORDER BY h.zotero_key", (keys,)
    ).fetchall()
    return {
        "old": [r["zotero_key"] for r in rows if reviewing.standing(r, before) in ("todo", "done")],
        "kept": [[r["zotero_key"], r["kept"], r["kept_at"]] for r in rows if r["kept"] or r["kept_at"]],
    }


def bundle(conn: sqlite3.Connection, work_id: int) -> Dict[str, Any]:
    """The main file of a work as the tablet shows it. A ValueError is for the user."""
    doc = conn.execute("SELECT * FROM documents WHERE work_id = ? AND is_main = 1", (work_id,)).fetchone()
    if not doc:
        raise ValueError("Esta obra não tem arquivo no acervo.")
    if doc["format"] not in ("pdf", "epub"):
        raise ValueError("O leitor do tablet só abre PDF e EPUB.")
    epub = doc["format"] == "epub"
    pages = load_pages(conn, doc["id"])
    if not pages:
        raise ValueError("As citações desta obra ainda não foram lidas.")
    file = resolve_document(conn, doc)
    if epub and not file:
        raise ValueError("O EPUB não está no caminho indicado, e preciso dele para dizer onde ficam os destaques.")
    work = conn.execute(
        """SELECT w.title, w.year, (SELECT group_concat(author_name, '; ') FROM work_authors WHERE work_id = w.id) AS authors
           FROM works w WHERE w.id = ?""",
        (work_id,),
    ).fetchone()

    notes = []
    for r in conn.execute("SELECT * FROM notes WHERE document_id = ? ORDER BY id", (doc["id"],)):
        parts = [[[r["start_page"], r["start_pos"]], [r["end_page"], r["end_pos"]]], *([[p, a], [p, b]] for p, a, b in json.loads(r["more_json"]))]
        notes.append({**{k: r[k] for k in ("id", "number", "text", "start_page", "start_pos", "marker_page", "marker_start", "marker_end")}, "parts": parts})

    marks = conn.execute("SELECT * FROM highlights WHERE document_id = ? ORDER BY sort_index", (doc["id"],)).fetchall()
    on_page: Dict[int, list] = {}
    for h in marks:
        num = page_of_cfi(h["position_json"]) if epub else h["page_num"]
        for page in pages[max(0, num - 1):num if epub else num + 1]:  # in a PDF, a highlight may go on in the next page
            if place := place_on(h, page, file):
                about = {
                    **{k: h[k] for k in ("id", "kind", "color", "comment", "text")}, "tags": json.loads(h["tags_json"]), "key": h["zotero_key"],
                    "embedded": bool(h["embedded"]), "label": h["page_label"], "sort": h["sort_index"], "position": h["position_json"],
                }
                on_page.setdefault(page.num, []).append({**about, **place})

    seen = looks.of(file, pages) if epub else {}
    figures = {} if epub else captions.of(conn, doc, file, pages)

    def shown(p: Any) -> Dict[str, Any]:
        if epub:
            return {**seen.get(p.num, {}), "format": p.format, "address": addresses.table(file, p.num, p.text)}
        return {"width": p.width, "height": p.height, "words": [[w.start, w.end, w.x0, w.y0, w.x1, w.y1] for w in p.words], "matrix": p.matrix}

    return {
        "format": FORMAT_EPUB if epub else FORMAT,
        "made": f"{datetime.now(timezone.utc):%Y-%m-%dT%H:%M:%SZ}",
        "reading": doc["readings"],
        "work": dict(work),
        # How the work is cited, to go with a passage to the reading note: `(Hale, 1990)`, where the reader puts the page.
        "said": abnt.citation(abnt.records(conn, [work_id])[work_id]),
        "file": {"size": doc["size"], "attachment": doc["zotero_key"]},
        "outline": [{"level": level, "title": title, "page_num": page, **({"offset": rest[0]} if epub and rest else {})} for level, title, page, *rest in json.loads(doc["outline_json"])],
        "pages": [
            {
                "page_num": p.num, "printed_page": p.printed, "text": p.text, "highlights": on_page.get(p.num, []),
                "body": [p.body_start, p.body_end], "holes": p.holes, "markers": p.markers, **shown(p),
            }
            for p in pages
        ],
        "notes": notes,
        "citations": [
            {**{k: r[k] for k in CITATION}, "origins": json.loads(r["origins_json"]), **({"via": True} if r["via_source_id"] else {})}
            for r in conn.execute("SELECT * FROM citation_events WHERE citing_work_id = ? AND document_id = ? ORDER BY page_num, id", (work_id, doc["id"]))
        ],
        "library": library(conn, work_id),
        "answered": answered(conn, work_id),
        **figures,
        **reviewed(conn, marks),
    }


def packed(data: Dict[str, Any]) -> bytes:
    return gzip.compress(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0)


def works(conn: sqlite3.Connection) -> List[sqlite3.Row]:
    """The works that may go to the tablet."""
    return conn.execute("SELECT w.id, w.title FROM works w JOIN documents d ON d.work_id = w.id AND d.is_main = 1 WHERE d.format IN ('pdf', 'epub') AND d.status = 'read' ORDER BY w.title").fetchall()


def main_file(conn: sqlite3.Connection, work_id: int) -> Optional[Path]:
    doc = conn.execute("SELECT * FROM documents WHERE work_id = ? AND is_main = 1", (work_id,)).fetchone()
    return resolve_document(conn, doc) if doc else None


def prepare(conn: sqlite3.Connection, work_id: int) -> Tuple[Dict[str, Any], Path]:
    """A work as the tablet shows it, and its file. A ValueError is for the user."""
    data = bundle(conn, work_id)
    file = main_file(conn, work_id)
    if not file:
        raise ValueError(f"O arquivo de “{data['work']['title']}” não está no caminho indicado.")
    return data, file


def kind_of(data: Dict[str, Any]) -> str:
    return "EPUB" if data["format"] == FORMAT_EPUB else "PDF"


def named(data: Dict[str, Any]) -> str:
    return re.sub(r'[<>:"/\\|?*]+', " ", data["work"]["title"])[:60].strip()


def unready() -> str:
    """Why the database cannot be read, if it cannot."""
    if not db.DB_PATH.is_file():
        return f"Não há acervo em {db.DB_PATH}."
    with db.db_session() as conn:
        if conn.execute("PRAGMA user_version").fetchone()[0] != len(db.MIGRATIONS):
            return "O banco é de outra versão do Cotejo. Abra o Cotejo uma vez, para ele se atualizar, e tente de novo."
    return ""
