"""The figures of a PDF in the package, over the invented pages of the tests of Cotejo, and those that the user drew."""

import json
import unittest

import cotejo  # noqa: F401, first: it is what lets the others be found
from tests import test_pdf_pictures as drawn  # before `app`, as it says where the database is; the module, or its tests would run here too
from tests.test_reader import ReaderCase
from app import db

import bundle
import captions
from test_bundle import in_zotero


class TestCaptions(ReaderCase):
    def setUp(self):
        super().setUp()
        change = in_zotero()
        change.start()
        self.addCleanup(change.stop)
        self.read_again(drawn.book())

    def packed(self):
        with db.db_session() as conn:
            return json.loads(json.dumps(bundle.bundle(conn, self.id)))

    def said(self, data=None):
        """The beginning of each caption, and what is said of its figure."""
        data = data or self.packed()
        texts = {p["page_num"]: p["text"] for p in data["pages"]}
        return [(texts[f["caption"][0][0]][f["caption"][0][1]:][:8].split("\n")[0], f["page"], *(f.get(k) for k in ("turn", "mine", "alone")), "box" in f) for f in data["figures"]]

    def draw(self, num, words, labelled, *boxes):
        """As `change`, in `figures.py` of Cotejo, keeps them."""
        with db.db_session() as conn:
            text = conn.execute("SELECT text FROM pages WHERE document_id = ? AND page_num = ?", (self.doc, num)).fetchone()[0]
            start = text.index(words)
            for page, box in boxes:
                conn.execute("INSERT INTO figure_areas (document_id, start_page, start_pos, end_page, end_pos, text, labelled, page_num, box_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                             (self.doc, num, start, num, start + len(words), words, labelled, page, json.dumps(box) if box else ""))

    def test_all_the_captions_of_the_book_have_their_figures(self):
        data = self.packed()
        self.assertEqual(self.said(data), [("Figura 1", 1, None, None, None, True), ("Grafico ", 2, None, None, None, True), ("Figura 1", 3, None, None, None, True), ("Mapa 3. ", 4, 1, None, None, True)])
        [first, *_] = data["figures"]
        self.assertTrue(all(abs(a - b) < 2 for a, b in zip(first["box"], [60, 200, 360, 400])), first)
        self.assertEqual(data["pages"][0]["text"][first["caption"][0][1]:first["caption"][1][1]], drawn.CAPTION + "\nAcervo da Sociedade Dramatica.")

    def test_what_the_user_drew_counts_more(self):
        self.draw(1, drawn.CAPTION + "\nAcervo da Sociedade Dramatica.", 1, (1, [10, 10, 90, 90]), (2, [20, 20, 80, 80]))  # in two parts
        self.draw(2, "Grafico 2\nEntradas vendidas por ano", 1, (2, None))  # taken off
        self.draw(5, "Tabela 1. Atores da companhia", 0, (5, [50, 215, 300, 330]))
        self.assertEqual(self.said(), [
            ("Figura 1", 1, None, True, None, True), ("Figura 1", 2, None, True, None, True), ("Grafico ", 2, None, True, None, False),
            ("Figura 1", 3, None, None, None, True), ("Mapa 3. ", 4, 1, None, None, True), ("Tabela 1", 5, None, True, True, True),
        ])
        with db.db_session() as conn:  # with another file in the place of the old one, what is not there any more is not said
            conn.execute("UPDATE figure_areas SET text = 'Outra coisa' WHERE labelled = 0")
        self.assertEqual(len(self.said()), 5)

    def test_without_the_file_or_the_table_the_rest_goes(self):
        self.draw(5, "Tabela 1. Atores da companhia", 0, (5, [50, 215, 300, 330]))
        with db.db_session() as conn:
            doc = conn.execute("SELECT * FROM documents WHERE id = ?", (self.doc,)).fetchone()
            pages = captions.figures.load_pages(conn, self.doc)
            self.assertEqual([f["page"] for f in captions.of(conn, doc, None, pages)["figures"]], [5])
            for table in ("figure_areas", "figure_dates"):
                conn.execute(f"ALTER TABLE {table} RENAME TO away_{table}")
            try:
                found = captions.of(conn, doc, bundle.main_file(conn, self.id), pages)
                self.assertEqual((len(found["figures"]), list(found)), (4, ["figures"]))
            finally:
                for table in ("figure_areas", "figure_dates"):
                    conn.execute(f"ALTER TABLE away_{table} RENAME TO {table}")

    def test_what_was_said_in_the_tablet_is_answered(self):
        first = self.packed()
        self.assertFalse({"replaced", "adjusted"} & set(first))
        [figure, *_] = first["figures"]
        (page, start), (_, end) = figure["caption"]
        caption, text = ((page, start), (page, end)), first["pages"][0]["text"][start:end]

        def say(at, areas, text=text, alone=False):
            with db.db_session() as conn:
                return captions.figures.take(conn, self.doc, *caption, text, alone, areas, f"2099-01-01T{at}:00.000Z")

        self.assertTrue(say("10:00", [(1, [10, 10, 90, 90])]))
        now = self.packed()
        self.assertEqual((now["figures"][0]["box"], now["figures"][0]["mine"], now["replaced"]), ([10, 10, 90, 90], True, [figure]))
        self.assertEqual(now["adjusted"], [{"caption": figure["caption"], "text": text, "at": "2099-01-01T10:00:00.000Z"}])
        self.assertTrue(say("11:00", []))
        now = self.packed()
        self.assertEqual(("box" in now["figures"][0], now["replaced"]), (False, [figure]))
        self.assertTrue(say("12:00", None))
        now = self.packed()
        self.assertEqual((now["figures"], "replaced" in now, now["adjusted"][0]["at"][11:16]), (first["figures"], False, "12:00"))
        # What has no place here is answered too, or the tablet would say it for ever.
        self.assertFalse(say("13:00", [], text="Figura 99. Outra"))
        self.assertEqual([a["text"] for a in self.packed()["adjusted"]], [text, "Figura 99. Outra"])

    def test_a_book_without_figures_has_the_package_of_before(self):
        self.read_again(drawn.files.book())
        self.assertFalse({"figures", "replaced", "adjusted"} & set(self.packed()))


if __name__ == "__main__":
    unittest.main()
