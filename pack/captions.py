"""The figures of a PDF, by their captions, for the reader to show one beside the highlight or the citation that has its caption.

Cotejo finds them (`pdf_pictures.py` there), from the drawing of the page, and what the user drew in it counts more (`figure_areas`). The package has all
of the book, and not only those of what is highlighted already, so that a highlight made in the tablet has its figure at once. Of whom each one is, the
reader says (`src/figures.ts`). A figure is

  caption  the two places between which its caption is
  page     where it is, which may not be the page of the caption
  box      in points of the page as it is seen; not there when the user took the figure off, and then the caption has none
  turn     only when it lies on its side: 1 when it is read upwards, and -1 downwards
  mine     only when it is the user who drew it, or took it off. One with many parts comes once for each
  alone    only when Cotejo knows of no caption there: it is the passage for which the user drew it that stands for one

They come in the order in which Cotejo shows them. An EPUB says its captions in its pictures (`pictures.py`).

The user may also adjust them in the tablet (*Ajustar a figura*), and for that there are two more, only if there is something to say:

  replaced  the figures that Cotejo finds where the user drew others or took them off, to go back to them there without internet
  adjusted  of each caption of whose figure the user said something, here or there: where it is, its text, and when. The tablet forgets what it had said
            until then, as `figures` has it or something later. One that is not in the text any more is there too, or it would be said for ever
"""

import json
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import cotejo  # noqa: F401, first: it is what lets `app` be found
from app.services import figures, pdf_pictures
from app.services.pages import Page

Span = Tuple[Tuple[int, int], Tuple[int, int]]


def _figure(span: Span, page: int, box: Optional[Sequence[float]], turn: int, **more: bool) -> Dict[str, Any]:
    return {"caption": [list(place) for place in span], "page": page, **({"box": list(box)} if box else {}), **({"turn": turn} if turn else {}), **{k: True for k, v in more.items() if v}}


def _has(conn: sqlite3.Connection, table: str) -> bool:
    """The tables are made when Cotejo opens, and may not be there yet."""
    return bool(conn.execute("SELECT 1 FROM sqlite_master WHERE name = ?", (table,)).fetchone())


def of(conn: sqlite3.Connection, doc: sqlite3.Row, file: Optional[Path], pages: Sequence[Page]) -> Dict[str, List[Dict[str, Any]]]:
    """What the package of a PDF says of its figures: `figures`, `replaced` and `adjusted`, each only if it has some. Without the file, only what the user said."""
    drawn: Dict[Span, List[Dict[str, Any]]] = {}  # in the place of what Cotejo finds
    alone: List[Dict[str, Any]] = []
    if _has(conn, "figure_areas"):
        for a in figures._areas(conn, doc["id"], [p.num for p in pages]):
            span = (a["start_page"], a["start_pos"]), (a["end_page"], a["end_pos"])
            figure = _figure(span, a["page_num"], json.loads(a["box_json"] or "null"), a["turn"], mine=True, alone=not a["labelled"])
            (drawn.setdefault(span, []) if a["labelled"] else alone).append(figure)
    found: List[Dict[str, Any]] = []
    replaced: List[Dict[str, Any]] = []
    instead = set(drawn)
    for page in pages if file else ():
        for f in pdf_pictures.pictures(file, page):
            span = (page.num, f["caption"][0]), (page.num, f["caption"][1])
            figure = _figure(span, page.num, f["box"], f["turn"])
            if span in instead:
                replaced.append(figure)
            found += drawn.pop(span, []) if span in instead else [figure]
    said = figures.dates(conn, doc["id"]) if _has(conn, "figure_dates") else []
    adjusted = [{"caption": [[d["start_page"], d["start_pos"]], [d["end_page"], d["end_pos"]]], "text": d["text"], "at": d["at"]} for d in said]
    whole = {"figures": found + [f for some in drawn.values() for f in some] + alone, "replaced": replaced, "adjusted": adjusted}
    return {name: some for name, some in whole.items() if some}
