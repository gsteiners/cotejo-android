"""The boards in Koofr, as files that go and come."""

import json
import tempfile
import unittest
from pathlib import Path

import cotejo  # noqa: F401, first: it is what lets the others be found
import tests  # noqa: F401, before `send`, which imports `app`: it says where the database is, or it would be that of the user
import boards
import koofr
import send
from test_koofr import Fake
from test_send import KoofrCase

KEY = "0123456789abcdef" * 2
BOARD, OTHER = (f"quadro-{KEY}-{who}.stacks" for who in ("aaaaaaaa", "bbbbbbbb"))
PICTURE = f"imagem-{KEY}.stacks"


class TestBoards(KoofrCase):
    def setUp(self):
        super().setUp()
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name) / "quadros"

    def run_(self, action):
        said = []
        send.program([action, str(self.folder)], self.koofr, said.append)
        return said[-1]

    def here(self):
        return {f.name: f.read_bytes() for f in self.folder.glob("*.stacks")}

    def asked(self):
        names, part = [], self.koofr.part
        self.koofr.part = lambda name, *more: names.append(name) or part(name, *more)
        self.run_("look")
        self.koofr.part = part
        return names

    def test_what_is_there_comes_once_and_again_when_it_changes(self):
        Fake.files.update({BOARD: b"one", OTHER: b"two", PICTURE: b"photo", "quadro-x.stacks": b"-", "imagem-../x.stacks": b"-", f"quadro-{KEY}-cccccccc.stacks": b""})
        self.assertEqual(self.asked(), [BOARD, OTHER, PICTURE])
        self.assertEqual(self.here(), {BOARD: b"one", OTHER: b"two", PICTURE: b"photo"})
        self.assertEqual(self.asked(), [])
        Fake.files[BOARD] = b"new"
        del Fake.files[OTHER], Fake.files[PICTURE]
        self.assertEqual(self.asked(), [BOARD])
        self.assertEqual(self.here(), {BOARD: b"new", PICTURE: b"photo"}, "a picture stays: it is what its name says")
        self.assertEqual(list(json.loads((self.folder / boards.INDEX).read_text("utf-8"))), [BOARD], "but it is known not to be there")

    def test_what_waits_goes_first_the_pictures(self):
        out = self.folder / boards.OUT
        out.mkdir(parents=True)
        for name in (BOARD, PICTURE, "outra coisa.stacks"):
            (out / name).write_bytes(name.encode())
        order, sent = [], self.koofr.send
        self.koofr.send = lambda name, *more: order.append(name) or sent(name, *more)
        self.assertIn("koofr", self.run_("boards"))
        self.assertEqual((order, [f.name for f in out.iterdir()]), ([PICTURE, BOARD], ["outra coisa.stacks"]))
        self.assertEqual(self.asked(), [], "what went from here does not come back")
        self.koofr.files = lambda: []
        (out / BOARD).write_bytes(b"again")
        with self.assertRaisesRegex(koofr.Problem, "não chegou inteiro"):
            boards.leave(self.koofr, self.folder)
        self.assertTrue((out / BOARD).is_file(), "it goes the next time")

    def test_what_looks_for_books_does_not_see_them(self):
        """Neither do the programs of before: what they look for are these same names."""
        Fake.files.update({BOARD: b"\x1f\x8b not json", PICTURE: b"\x1f\x8b"})
        said = self.look()
        self.assertEqual((said["koofr"], said["tablet"], said["requests"]), ([], None, None))
        self.assertFalse(self.folder.exists())


if __name__ == "__main__":
    unittest.main()
