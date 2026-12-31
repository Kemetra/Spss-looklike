#!/usr/bin/env python3
"""Runs the browser scripts of this folder, some at a time, and says which of them failed.

  python e2e/run_all.py                    every script
  python e2e/run_all.py --small            the few that run when a pull request changes the app
  python e2e/run_all.py viva looks         only these; with --small also the few
  python e2e/run_all.py --part 2/4         every fourth script, from the second on

Needs what the scripts need: R, Playwright, python-docx, python-pptx, openpyxl and lxml for Python, Node, a debug build
of preview_bridge, `pnpm build` for verify_ui.py, pdftotext (poppler-utils) for same_everywhere.py, and the R libraries
psych and broom for command_screens.py and foreign for files_as_written.py. CHROMIUM is the browser, when it is not the one of Playwright.
What each script said, and its pictures, are kept in the folder of --keep.
"""
import argparse
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
# Other scripts import these; they do nothing by themselves.
HELPERS = {"pdf_rows", "question_study", "run_all", "sav", "shell"}
# Run by hand only: it asks a real assistant app, which needs a signed-in account and uses part of its owner's quota.
# GitHub has no such account, and what a model answers differs from run to run. e2e/same_by_claude.py checks the same way there.
BY_HAND = {"real_client"}
# Scripts that do another part of their work when they are asked for it by name.
PARTS = {"r_code": ["every_kind"], "repeat": ["every_kind"]}
# From a file to a result, the saved files, the chapter, the thesis map, and every page in both languages.
SMALL = ["data_analysis", "prepare_questionnaire", "group_tests", "outputs", "chapter", "thesis_map_example", "verify_ui", "every_place"]


def everything():
    names = [f.stem for f in sorted(HERE.glob("*.py")) if f.stem not in HELPERS | BY_HAND]
    return [job for name in names for job in [name, *(f"{name}:{part}" for part in PARTS.get(name, []))]]


def shared_ports():
    """Two scripts with one port cannot run at once, and the second one would talk to the app of the first."""
    users = defaultdict(set)
    for file in [*HERE.glob("*.py"), *HERE.glob("windows/*.cjs")]:
        for line in file.read_text(encoding="utf-8").splitlines():
            if re.search(r"\b(BRIDGE|UI|BRIDGE_PORT|WEB_PORT)\]? = ", line):
                for port in re.findall(r"\b\d{4,5}\b", line):
                    users[port].add(file.name)
    return {port: sorted(files) for port, files in users.items() if len(files) > 1}


def run(job, keep, limit):
    name, _, part = job.partition(":")
    folder = keep / job.replace(":", "-")
    folder.mkdir(parents=True, exist_ok=True)
    env = {**os.environ, "SHOTS": str(folder), "THESIS_STUDIO_E2E_SHOTS": str(folder), "PYTHONUNBUFFERED": "1", "PYTHONUTF8": "1"}
    if env.get("CHROMIUM"):
        env.setdefault("THESIS_STUDIO_E2E_CHROMIUM", env["CHROMIUM"])
    begin = time.time()
    with open(folder / "log.txt", "w", encoding="utf-8") as log:
        # A group of its own, so that a script that hangs is stopped together with its app and its browser.
        script = subprocess.Popen([sys.executable, str(HERE / f"{name}.py"), *([part] if part else [])], cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            code = script.wait(timeout=limit)
            why = "" if code == 0 else f"ended with {code}"
        except subprocess.TimeoutExpired:
            why = f"not finished after {limit} seconds"
        finally:
            try:
                os.killpg(script.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            script.wait()
    took = round(time.time() - begin)
    print(f"{'FAILED' if why else 'passed'}  {job}  {took} s  {why}".rstrip(), flush=True)
    return job, took, why


def ending(said):
    """The end of a log. The picture in words that Playwright adds is long, and would push the line that failed out of sight."""
    begins = max((i for i, line in enumerate(said) if line.startswith("Traceback")), default=None)
    if begins is None:
        return said[-25:]
    fault = said[begins:]
    page = next((i for i, line in enumerate(fault) if line.strip().lower().startswith("aria snapshot")), len(fault))
    return fault[:page][-40:]


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("names", nargs="*", help="names of scripts, without .py")
    ask.add_argument("--small", action="store_true", help="the few for pull requests")
    ask.add_argument("--part", default="1/1", help="which share of the scripts, such as 2/4")
    ask.add_argument("--jobs", type=int, default=2, help="how many run at once")
    ask.add_argument("--limit", type=int, default=900, help="seconds until a script counts as hanging")
    ask.add_argument("--keep", type=Path, help="folder for what the scripts said and their pictures")
    chosen = ask.parse_args()

    if shared := shared_ports():
        sys.exit("\n".join(f"Port {port} is used by more than one script: {', '.join(files)}" for port, files in sorted(shared.items())))
    known = everything()
    # A pull request names every file that it changes, also one that does nothing by itself.
    jobs = list(dict.fromkeys([*(SMALL if chosen.small else []), *(n for n in chosen.names if n not in HELPERS | BY_HAND)])) or known
    if strange := [j for j in jobs if j not in known]:
        sys.exit(f"No such script: {', '.join(strange)}")
    which, of = map(int, chosen.part.split("/"))
    if not 1 <= which <= of:
        ask.error("--part is a share such as 2/4")
    jobs = jobs[which - 1 :: of]
    if not (ROOT / "src-tauri/target/debug/preview_bridge").exists():
        sys.exit("Build the app first: cargo build --manifest-path src-tauri/Cargo.toml -p preview_bridge")
    if "verify_ui" in jobs and not (ROOT / "dist/index.html").exists():
        sys.exit("verify_ui needs the built pages first: pnpm build")
    # Without these the scripts fail in the middle, and it looks like a fault of the app.
    if "command_screens" in jobs:
        r = shutil.which("Rscript")
        if not r or subprocess.run([r, "-e", 'quit(status = !all(sapply(c("psych", "broom"), requireNamespace, quietly = TRUE)))'], stderr=subprocess.DEVNULL).returncode:
            sys.exit("command_screens needs R with its libraries psych and broom (Ubuntu: apt-get install r-cran-psych r-cran-broom)")
    if "same_everywhere" in jobs and not shutil.which("pdftotext"):
        sys.exit("same_everywhere needs pdftotext (Ubuntu: apt-get install poppler-utils)")
    # Every script starts a Vite of its own. They share one folder of prepared libraries, so it is filled before they start.
    subprocess.run([ROOT / "node_modules/.bin/vite", "optimize"], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)

    keep = (chosen.keep or Path(tempfile.mkdtemp(prefix="thesis-studio-e2e-"))).resolve()
    with ThreadPoolExecutor(chosen.jobs) as pool:
        done = list(pool.map(lambda job: run(job, keep, chosen.limit), jobs))
    failed = [(job, why) for job, _, why in done if why]
    for job, why in failed:
        said = (keep / job.replace(":", "-") / "log.txt").read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"\n--- {job}: {why}", *ending(said), sep="\n")
    words = f"{len(done) - len(failed)} of {len(done)} browser scripts passed"
    print(f"\n{words}. Logs and pictures: {keep}")
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(summary, "a", encoding="utf-8") as page:
            page.write(f"### {words}\n\n" + "".join(f"- `{job}`: {why}\n" for job, why in failed))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
