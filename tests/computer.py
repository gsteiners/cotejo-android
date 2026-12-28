"""The computer of a test: the real Cotejo, over the invented data of its own tests, an empty vault and the Koofr at the address given.

Runs with the Python and the folder of Cotejo. Each line it reads is a request, `[method, address, body]`, and is answered in one line."""

import json
import os
import sys
import tempfile
from pathlib import Path

koofr, folder = sys.argv[1:]
assert koofr.startswith("http://127.0.0.1:")
sys.path[0] = os.getcwd()

import tests  # noqa: E402, F401  before all the rest: it is what keeps away the data, the Zotero and the DeepL of the user
from tests.test_api import client  # noqa: E402

os.environ["COTEJO_KOOFR_URL"] = koofr
os.environ["COTEJO_OBSIDIAN_DIR"] = folder

from app import db  # noqa: E402
from app.services import tablet  # noqa: E402

assert Path(tempfile.gettempdir()).resolve() in db.DATA_DIR.resolve().parents
db.init_db()
tablet.TOOL = Path(__file__).resolve().parents[1] / "pack" / "send.py"
print("ready", flush=True)
for line in sys.stdin:
    method, url, body = json.loads(line)
    r = client().request(method, url, json=body)
    print(json.dumps([r.status_code, r.json()]), flush=True)
