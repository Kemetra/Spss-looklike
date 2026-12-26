"""Puts R and the libraries that scripts use most into one folder, for the Windows installer.

    python scripts/r_runtime.py src-tauri/r-runtime [--keep FOLDER]    # FOLDER: downloads for the next time
    python scripts/r_runtime.py --choose 4.6.2 2026-12-24              # writes r_runtime.json again

What goes in stands in r_runtime.json beside this file: the version of R, the day of the libraries, and the
SHA-256 of every file. A file that is not the same stops the build, so the installer never holds
something that nobody looked at. R and the libraries are left as their authors made them; only the uninstaller of
R and its manuals stay out. ABOUT.txt in the folder says what is inside, under which licences, and where
the sources are.

Runs on Windows only, because R's own installer unpacks R.
"""

import argparse
import hashlib
import io
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

LIST = Path(__file__).with_name("r_runtime.json")
# A version moves to "old" when the next one comes. The first two are copies of the third, which is not always within reach.
R_PLACES = [
    f"https://{site}/bin/windows/base/{folder}R-{{0}}-win.exe"
    for site in ("cloud.r-project.org", "cran.rstudio.com", "cran.r-project.org")
    for folder in ("", "old/{0}/")
]
# A copy of CRAN as it was on one day. CRAN itself removes the files of a library when a newer one comes.
LIBRARIES = "https://packagemanager.posit.co/cran/{day}/bin/windows/contrib/{series}/"
# Programs of Windows that do not know long paths stop at 260 letters, and the folder of the app comes before these.
LONGEST_PATH = 160

ABOUT = """R {version} for Windows, and libraries for it, as they came from their authors.
Thesis Studio starts this R as a program of its own. It is not part of the code of Thesis Studio.

Left out: the uninstaller of R and its manuals. Nothing else was changed.

R is free software under the GNU General Public License, version 2 or 3. The licence is in COPYING, and
those of its parts are in share/licenses. Source: https://cran.r-project.org/src/base/R-{major}/R-{version}.tar.gz

Libraries, as they were on CRAN on {day}. Sources: https://cran.r-project.org/package=NAME, where NAME is the name of the library.

{libraries}
"""


def download(*addresses: str) -> bytes:
    problems = {}
    for attempt in range(4):
        for address in addresses:
            try:
                with urllib.request.urlopen(address, timeout=60) as answer:
                    return answer.read()
            except OSError as e:
                problems[address] = str(e)
        time.sleep(5 * attempt)
    sys.exit("Could not download:\n" + "\n".join(f"{address}: {problem}" for address, problem in problems.items()))


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def the_file(digest: str, keep: Path | None, *addresses: str) -> bytes:
    """The file with this SHA-256, from the folder of earlier downloads or from one of the addresses."""
    kept = keep / digest if keep else None
    if kept and kept.is_file() and sha256(data := kept.read_bytes()) == digest:
        return data
    data = download(*addresses)
    if sha256(data) != digest:
        sys.exit(f"{addresses[0]} is not the file in {LIST.name}: {sha256(data)}")
    if kept:
        kept.parent.mkdir(parents=True, exist_ok=True)
        kept.write_bytes(data)
    return data


def series(version: str) -> str:
    return ".".join(version.split(".")[:2])


def records(text: str) -> dict[str, dict[str, str]]:
    """The file PACKAGES or DESCRIPTION: a field on each line, and a line that begins with a space goes on."""
    found = {}
    for block in re.split(r"\n\s*\n", text.replace("\r", "").strip()):
        fields = dict(re.findall(r"^([\w@/.-]+):[ \t]*((?:.*)(?:\n[ \t]+.*)*)", block, re.M))
        found[fields["Package"].strip()] = {k: " ".join(v.split()) for k, v in fields.items()}
    return found


def needs(fields: dict[str, str]) -> list[str]:
    """The libraries without which this one does not start."""
    named = ",".join(fields.get(k, "") for k in ("Depends", "Imports"))
    return [m.group() for part in named.split(",") if (m := re.match(r"[A-Za-z][\w.]*", part.strip())) and m.group() != "R"]


def with_needs(asked: list[str], available: dict[str, dict[str, str]], in_r: set[str]) -> list[str]:
    """The libraries and all that they need, without those that R brings itself."""
    found: set[str] = set()
    left = list(asked)
    while left:
        name = left.pop()
        if name in found or name in in_r:
            continue
        if name not in available:
            sys.exit(f"There is no library {name} for this R")
        found.add(name)
        left += needs(available[name])
    return sorted(found, key=str.lower)


def unpack_r(program: bytes, folder: Path) -> None:
    if folder.exists():
        if not (folder / "ABOUT.txt").exists() and any(folder.iterdir()):
            sys.exit(f"{folder} holds something else")
        shutil.rmtree(folder)
    with tempfile.TemporaryDirectory() as tmp:
        setup = Path(tmp) / "R.exe"
        setup.write_bytes(program)
        quiet = ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CURRENTUSER", "/NOICONS"]
        subprocess.run([str(setup), *quiet, "/COMPONENTS=main,x64", "/MERGETASKS=!recordversion,!associate,!desktopicon", f"/DIR={folder}"], check=True)
    if not (folder / "bin" / "Rscript.exe").is_file():
        sys.exit("The installer of R left no R")
    for uninstaller in folder.glob("unins*"):
        uninstaller.unlink()
    shutil.rmtree(folder / "doc" / "manual", ignore_errors=True)


def libraries_in(folder: Path) -> dict[str, dict[str, str]]:
    found = {}
    for description in (folder / "library").glob("*/DESCRIPTION"):
        found |= records(description.read_text(encoding="utf-8", errors="replace"))
    return found


def choose(version: str, day: str) -> None:
    asked = json.loads(LIST.read_text(encoding="utf-8"))["asked"]
    program = download(*(p.format(version) for p in R_PLACES))
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp) / "r"
        unpack_r(program, folder)
        in_r = set(libraries_in(folder))
    base = LIBRARIES.format(day=day, series=series(version))
    available = records(download(base + "PACKAGES").decode("utf-8"))
    libraries = []
    for name in with_needs(asked, available, in_r):
        of = available[name]
        data = download(f"{base}{name}_{of['Version']}.zip")
        libraries.append({"name": name, "version": of["Version"], "license": of.get("License", ""), "sha256": sha256(data)})
        print(f"{name} {of['Version']}: {len(data) / 1e6:.1f} MB", flush=True)
    chosen = {"r": {"version": version, "sha256": sha256(program)}, "day": day, "asked": asked, "libraries": libraries}
    # One library on each line, so that a change is easy to read.
    text = json.dumps({**chosen, "libraries": []}, indent=2, ensure_ascii=False)
    lines = ",\n".join("    " + json.dumps(one, ensure_ascii=False) for one in libraries)
    LIST.write_text(text.replace('"libraries": []', f'"libraries": [\n{lines}\n  ]') + "\n", encoding="utf-8", newline="\n")


def build(folder: Path, keep: Path | None) -> None:
    wanted = json.loads(LIST.read_text(encoding="utf-8"))
    version, day = wanted["r"]["version"], wanted["day"]
    unpack_r(the_file(wanted["r"]["sha256"], keep, *(p.format(version) for p in R_PLACES)), folder)
    base = LIBRARIES.format(day=day, series=series(version))
    for one in wanted["libraries"]:
        data = the_file(one["sha256"], keep, f"{base}{one['name']}_{one['version']}.zip")
        with zipfile.ZipFile(io.BytesIO(data)) as packed:
            if any(not n.startswith(one["name"] + "/") or ".." in n for n in packed.namelist()):
                sys.exit(f"{one['name']} would write outside its own folder")
            packed.extractall(folder / "library")
    named = "\n".join(f"{one['name']} {one['version']}: {one['license']}" for one in wanted["libraries"])
    (folder / "ABOUT.txt").write_text(ABOUT.format(version=version, major=version.split(".")[0], day=day, libraries=named), encoding="utf-8")
    check(folder, wanted)


def check(folder: Path, wanted: dict) -> None:
    """Starts this R, without the internet and without the libraries of this computer, and opens each library."""
    code = (
        ".libPaths(character()); stopifnot(length(.libPaths()) == 1L);"
        "for (p in commandArgs(TRUE)) suppressPackageStartupMessages(library(p, character.only = TRUE));"
        "cat(as.character(getRversion()), nrow(installed.packages()))"
    )
    run = subprocess.run([str(folder / "bin" / "Rscript.exe"), "--vanilla", "-e", code, *wanted["asked"]], capture_output=True, text=True, encoding="utf-8")
    print(run.stdout, run.stderr)
    if run.returncode != 0 or run.stdout.split()[0] != wanted["r"]["version"]:
        sys.exit("The R in the folder does not work")
    files = [p for p in folder.rglob("*") if p.is_file()]
    longest = max(files, key=lambda p: len(str(p.relative_to(folder))))
    length = len(str(longest.relative_to(folder)))
    print(f"{len(files)} files, {sum(p.stat().st_size for p in files) / 1e6:.0f} MB; the longest path has {length} letters: {longest.relative_to(folder)}")
    if length > LONGEST_PATH:
        sys.exit("A path in the folder is too long for Windows")


if __name__ == "__main__":
    ask = argparse.ArgumentParser()
    ask.add_argument("folder", nargs="?", type=Path)
    ask.add_argument("--keep", type=Path)
    ask.add_argument("--choose", nargs=2, metavar=("R", "DAY"))
    given = ask.parse_args()
    if given.choose:
        choose(*given.choose)
    elif given.folder:
        build(given.folder.resolve(), given.keep)
    else:
        ask.error("Name the folder, or choose the versions")
