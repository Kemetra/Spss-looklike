#!/usr/bin/env python3
"""The licences of the Rust crates, the npm packages and the fonts inside the app.

    python scripts/licences.py src-tauri/licences      # writes LICENCES.txt there

The installer puts the file beside the app (src-tauri/tauri.with-r.json). It is made from the lock files at every build,
so it cannot fall behind them. A part without a licence, or with one that nobody has looked at yet, stops the build.
R and its libraries are programs of their own and have ABOUT.txt (r_runtime.py). Needs cargo, and pnpm after an install.
"""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WINDOWS = "x86_64-pc-windows-msvc"
# Licences that allow a program under Apache-2.0 to hold the part, once its licence comes along. MPL-2.0 also asks that
# the source of the part can be had; it is used unchanged, so the address of its own source is enough.
FINE = {"0BSD", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "BSL-1.0", "CC0-1.0", "CDLA-Permissive-2.0", "ISC", "MIT", "MIT-0", "MPL-2.0", "OFL-1.1", "Unicode-3.0", "Unlicense", "Zlib"}
FONTS = ["src-tauri/resources/drawing_fonts/FONT-LICENSE.txt", "src-tauri/resources/web_report/FONT-LICENSE.txt"]

# For parts that name a licence without bringing its text. The first one that a part offers is taken.
TEXTS = {
    "Apache-2.0": (ROOT / "LICENSE").read_text(encoding="utf-8").strip(),
    "MIT": """Copyright (c) {authors}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.""",
    "0BSD": "Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.",
    "MPL-2.0": "Mozilla Public License 2.0: https://www.mozilla.org/MPL/2.0/. The source of these parts, which are used unchanged, is at the address in the list above.",
}

HEAD = """Thesis Studio is under the Apache License 2.0. These parts of it were made by others.
"A OR B" means that either licence can be chosen. The texts follow the list.

"""


def is_fine(licence: str) -> bool:
    """"OR" needs one side, "AND" needs both. Older crates write a slash for "OR"."""
    words = re.sub(r"\s*/\s*", " OR ", licence)
    # The one exception that is known here only gives more freedom.
    words = words.replace("Apache-2.0 WITH LLVM-exception", "Apache-2.0")
    if re.search(r"[^\w.\-+() ]", words):
        return False
    said = re.sub(r"[\w.\-+]+", lambda m: {"OR": "or", "AND": "and"}.get(m[0], str(m[0] in FINE)), words)
    try:
        return bool(eval(said, {"__builtins__": {}}))  # Only True, False, and, or, and brackets are left.
    except (SyntaxError, TypeError):
        return False


def texts(folder: Path) -> tuple[list[str], list[str]]:
    """The part's own texts, and those from the folders inside: a font that a crate holds has a licence of its own."""
    files: list[Path] = []
    for place, inside, names in os.walk(folder):
        inside[:] = [d for d in inside if d not in {"node_modules", "tests", "test", "examples", "benches", "fuzz", "target"}]
        files += [Path(place) / n for n in names if re.match(r"(un)?licen[sc]e|copying|copyright|notice", n, re.I) and not re.search(r"\.(rs|js|ts|json|py|c|h|spdx|map|toml)$", n, re.I)]
    read = [(f.parent == folder, f.read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n").strip()) for f in sorted(files)]
    return [text for own, text in read if own], [text for own, text in read if not own]


def standard(licence: str, authors: list[str]) -> str | None:
    """The text for a part that names its licence and does not bring it along."""
    for name, text in TEXTS.items():
        if name in re.findall(r"[\w.\-+]+", licence) and " AND " not in licence:
            return f"These parts name the licence {name} and bring no text of it. This is its text.\n\n" + text.replace("{authors}", ", ".join(filter(None, authors)) or "the authors")
    return None


def crates() -> list[tuple]:
    """The crates that are compiled into the app for Windows. What only builds it, or writes code for it, is not inside."""
    said = subprocess.run(["cargo", "metadata", "--locked", "--format-version", "1", "--filter-platform", WINDOWS, "--manifest-path", str(ROOT / "src-tauri/Cargo.toml")], check=True, stdout=subprocess.PIPE, encoding="utf-8")
    known = json.loads(said.stdout)
    package = {p["id"]: p for p in known["packages"]}
    needs = {n["id"]: n["deps"] for n in known["resolve"]["nodes"]}
    inside, waiting = set(), [known["resolve"]["root"]]
    while waiting:
        if (one := waiting.pop()) in inside:
            continue
        inside.add(one)
        for dep in needs[one]:
            writes_code = any("proc-macro" in t["kind"] for t in package[dep["pkg"]]["targets"])
            if not writes_code and any(k["kind"] is None for k in dep["dep_kinds"]):
                waiting.append(dep["pkg"])
    ours = {p for p in inside if package[p]["source"] is None}
    return [(p["name"], p["version"], p["license"] or "", p["repository"] or f"https://crates.io/crates/{p['name']}", *texts(Path(p["manifest_path"]).parent), p["authors"]) for p in (package[i] for i in inside - ours)]


def packages() -> list[tuple]:
    said = subprocess.run([shutil.which("pnpm"), "licenses", "list", "--prod", "--json"], cwd=ROOT, check=True, stdout=subprocess.PIPE, encoding="utf-8")
    found = [one for group in json.loads(said.stdout).values() for one in group]
    read = [[texts(Path(place)) for place in p["paths"]] for p in found]
    return [(p["name"], ", ".join(p["versions"]), p["license"], f"https://www.npmjs.com/package/{p['name']}", [t for own, _ in places for t in own], [t for _, inner in places for t in inner], [p.get("author") or ""]) for p, places in zip(found, read)]


def main() -> None:
    folder = Path(sys.argv[1])
    groups = {"Rust crates": sorted(crates()), "npm packages": sorted(packages())}
    if not all(groups.values()):
        sys.exit("A list is empty, so something could not be read")
    everything = [p for group in groups.values() for p in group]
    if unclear := [f"{name} {version}: {licence or 'no licence'}" for name, version, licence, *_ in everything if not is_fine(licence)]:
        sys.exit("Look at these licences, and add them to FINE only when the app may hold such a part:\n" + "\n".join(unclear))
    # The same text stands in many crates. It is written once, with the names of all of them.
    users: dict[str, list[str]] = {}
    beside = {(place, licence): own for _, _, licence, place, own, *_ in everything if own}
    for name, version, licence, place, own, inner, authors in everything:
        # A crate without the text mostly has a sister from the same source, under the same licence, that brings it.
        for text in (own or beside.get((place, licence)) or [standard(licence, authors) or sys.exit(f"{name} {version} brings no text of its licence, {licence}. Add the text to TEXTS")]) + inner:
            users.setdefault(text, []).append(f"{name} {version}")
    out = HEAD
    for title, group in groups.items():
        out += f"{title} ({len(group)})\n\n" + "".join(f"{name} {version} | {licence} | {place}\n" for name, version, licence, place, *_ in group) + "\n"
    for text, names in users.items():
        out += f"{'=' * 80}\n{', '.join(names)}\n\n{text}\n\n"
    for font in FONTS:
        out += f"{'=' * 80}\nFonts in the files that the app saves\n\n{(ROOT / font).read_text(encoding='utf-8').strip()}\n\n"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "LICENCES.txt").write_text(out, encoding="utf-8")
    print(f"LICENCES.txt: {', '.join(f'{len(group)} {title}' for title, group in groups.items())}, {len(out) // 1000} kB")


if __name__ == "__main__":
    main()
