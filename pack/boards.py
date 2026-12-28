"""The boards on their way through Koofr. Here they are only files that go and come: what is in them, and how they are joined, is of
`board_share.py` of Cotejo and of `src/boards.ts`.

`quadro-<key>-<who>.stacks` is what one device, or the computer, says of a board, and only who it is of writes it. `imagem-<digest>.stacks` is
a picture that is in some of them: its name says what it has, so it goes once and never changes. All of them are JSON in gzip, with the ending
that Koofr is known to give back. An older reader or Cotejo looks for other names, and does not see them.

Cotejo gives a folder of its own. There `bring` leaves what is in Koofr, with `indice.json`, which says what is there and as it was; and from
`enviar`, inside it, `leave` takes what goes.
"""

import hashlib
import json
import re
from pathlib import Path
from typing import Any, Dict, List

import koofr

OURS = re.compile(r"(quadro-[0-9a-f]{32}-[0-9a-f]{8}|imagem-[0-9a-f]{32})\.stacks")
INDEX, OUT = "indice.json", "enviar"

Listed = List[Dict[str, Any]]


def _put(file: Path, data: bytes) -> None:
    new = file.with_name(file.name + ".new")
    new.write_bytes(data)
    new.replace(file)


def _as(f: Dict[str, Any]) -> List[Any]:
    return [f["size"], f.get("modified"), f.get("hash")]


def _index(folder: Path) -> Dict[str, Any]:
    try:
        return json.loads((folder / INDEX).read_text("utf-8"))
    except (OSError, ValueError):
        return {}


def bring(k: koofr.Koofr, listed: Listed, folder: Path) -> None:
    """What changed there since the last time. One that did not come whole is asked again the next time."""
    folder.mkdir(parents=True, exist_ok=True)
    before, now = _index(folder), {}
    for f in listed:
        name = f["name"]
        if not OURS.fullmatch(name) or not f["size"]:
            continue
        if (folder / name).is_file() and (before.get(name) == _as(f) or name.startswith("imagem-")):
            now[name] = _as(f)
            continue
        data = k.part(name, 0, f["size"])[0]
        if len(data) == f["size"]:
            _put(folder / name, data)
            now[name] = _as(f)
    _put(folder / INDEX, json.dumps(now).encode())
    for file in folder.glob("quadro-*.stacks"):
        if file.name not in now:
            file.unlink()


def leave(k: koofr.Koofr, folder: Path) -> int:
    """Sends what waits in `enviar`, first the pictures: a board never names what did not arrive. Gives how many boards went."""
    boards = 0
    for kind in ("imagem", "quadro"):
        going = {f.name: f for f in sorted((folder / OUT).glob(f"{kind}-*.stacks")) if OURS.fullmatch(f.name)}
        for name, file in going.items():
            with file.open("rb") as data:
                k.send(name, data, file.stat().st_size)
        there = {f["name"]: f for f in k.files()} if going else {}
        for name, file in going.items():
            data, f = file.read_bytes(), there.get(name, {})
            digest = hashlib.md5(data).hexdigest()
            if f.get("size") != len(data) or f.get("hash", digest) != digest:
                raise koofr.Problem("Um quadro não chegou inteiro ao Koofr. Tente de novo.")
            file.replace(folder / name)
            _put(folder / INDEX, json.dumps({**_index(folder), name: _as(f)}).encode())
        boards = len(going)
    return boards
