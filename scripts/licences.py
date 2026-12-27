#!/usr/bin/env python3
"""The licences of everything by others that is inside the app: the Rust crates, the npm packages and the fonts.

    python scripts/licences.py src-tauri/licences      # writes LICENCES.txt there

The installer puts the file beside the app (src-tauri/tauri.with-r.json). It is made from the lock files at every build,
so it cannot fall behind them. A part without a licence, or with one that nobody has looked at yet, stops the build.
R and its libraries are programs of their own and have ABOUT.txt (r_runtime.py). Needs cargo, and pnpm after an install.
"""
import json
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

HEAD = """Thesis Studio is under the Apache License 2.0. These parts of it were made by others.
"A OR B" means that either licence can be chosen. The texts follow the list.

"""


def is_fine(licence: str) -> bool:
    """"OR" needs one side, "AND" needs both. Older crates write a slash for "OR"."""
    words = re.sub(r"\s*/\s*", " OR ", licence)
    words = re.sub(r"(\S+) WITH \S+", r"\1", words)
    if re.search(r"[^\w.\-+() ]", words):
        return False
    said = re.sub(r"[\w.\-+]+", lambda m: {"OR": "or", "AND": "and"}.get(m[0], str(m[0] in FINE)), words)
    try:
        return bool(eval(said, {"__builtins__": {}}))  # Only True, False, and, or, and brackets are left.
    except SyntaxError:
        return False


def texts(folder: Path) -> list[str]:
    files = sorted(f for f in folder.iterdir() if f.is_file() and re.match(r"(un)?licen[sc]e|copying|copyright|notice", f.name, re.I))
    return [f.read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n").strip() for f in files]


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
    return [(p["name"], p["version"], p["license"] or "", p["repository"] or f"https://crates.io/crates/{p['name']}", texts(Path(p["manifest_path"]).parent)) for p in (package[i] for i in inside - ours)]


def packages() -> list[tuple]:
    said = subprocess.run([shutil.which("pnpm"), "licenses", "list", "--prod", "--json"], cwd=ROOT, check=True, stdout=subprocess.PIPE, encoding="utf-8")
    found = [one for group in json.loads(said.stdout).values() for one in group]
    return [(p["name"], ", ".join(p["versions"]), p["license"], f"https://www.npmjs.com/package/{p['name']}", [t for place in p["paths"] for t in texts(Path(place))]) for p in found]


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
    for name, version, licence, _, found in everything:
        for text in found or [f"The package brings no text of its licence with it. It names: {licence}\nThe text is at https://spdx.org/licenses/"]:
            users.setdefault(text, []).append(f"{name} {version}")
    out = HEAD
    for title, group in groups.items():
        out += f"{title} ({len(group)})\n\n" + "".join(f"{name} {version} | {licence} | {place}\n" for name, version, licence, place, _ in group) + "\n"
    for text, names in users.items():
        out += f"{'=' * 80}\n{', '.join(names)}\n\n{text}\n\n"
    for font in FONTS:
        out += f"{'=' * 80}\nFonts in the files that the app saves\n\n{(ROOT / font).read_text(encoding='utf-8').strip()}\n\n"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "LICENCES.txt").write_text(out, encoding="utf-8")
    print(f"LICENCES.txt: {', '.join(f'{len(group)} {title}' for title, group in groups.items())}, {len(out) // 1000} kB")


if __name__ == "__main__":
    main()
