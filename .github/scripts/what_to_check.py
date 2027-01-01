#!/usr/bin/env python3
"""Chooses the checks of a pull request from the files that it changes.

  python3 .github/scripts/what_to_check.py BASE HEAD        two commits; prints one line for each check, and the browser scripts that changed
  python3 .github/scripts/what_to_check.py                  everything, as on main and every night

A file that no rule knows asks for everything, so a new part of the app is checked until somebody writes a rule for it.
test_what_to_check.py holds examples.
"""
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CHECKS = {
    "pages": "types, lint, tests and build of the pages, on Linux",
    "pages_windows": "the same on Windows",
    "rust": "Rust and R tests on Linux",
    "windows": "Rust and R tests on Windows",
    "numbers": "the numbers beside those of R packages",
    "browser": "scripts that go through the app in a browser",
    "installer": "the Windows installer, and a first day with it on a bare computer",
}
EVERYTHING = set(CHECKS)
# What people see is the same page on Windows; main and the nightly runs look at it there.
ENGINE = EVERYTHING - {"pages_windows"}

# The first rule that fits a file counts.
RULES = [
    # A browser script follows this page word by word.
    (r"docs/TRY-IT-YOURSELF\.md$", {"browser"}),
    # test_gate.py finds a reason there for every column that is compared with nothing.
    # It also holds the table of methods against the files that it is written from.
    (r"docs/(VERIFICATION-MATRIX|METHOD-COVERAGE)\.md$", {"numbers"}),
    (r"docs/|(README|CLAUDE)\.md$|LICENSE$", set()),
    # Tools that a person runs by hand. No check runs them.
    (r"scripts/(guide_pictures|make_icons|make_sample_questionnaire|make_spss_trial|generate_fixtures|generate_manifest)\.py$", set()),
    # Times and memory depend on the computer, so a person measures them by hand.
    (r"scripts/measure/", set()),
    # Studies beside the app, run by hand. Nothing of the app reads them.
    (r"scripts/(ordered_study|robustness)/", set()),
    (r"scripts/(\w+_trials|design_comparison)\.(R|py)$", set()),
    # What only the installer and the window of the app use.
    (r"src-tauri/(icons|installer|capabilities)/|src-tauri/tauri\.[\w.-]+$", {"installer"}),
    # Every other part of the engine: Rust, R, and the files that both, the pages and their tests read.
    (r"src-tauri/", ENGINE),
    (r"scripts/compare_with_r/|scripts/reference_values\.py$|\.github/scripts/reference_r\.sh$", {"numbers"}),
    # The part that gets R has the list built into it, and the table of methods is written from it.
    (r"scripts/r_runtime\.json$", {"pages", "rust", "windows", "installer", "numbers"}),
    # A test of the pages reads the list of libraries.
    (r"scripts/r_runtime\.", {"pages", "installer"}),
    (r"scripts/licences\.py$", {"installer"}),
    (r"fixtures/", {"rust", "windows", "browser", "installer"}),
    # The table of methods is written from these.
    (r"src/(i18n/(notHere|dataAnalysis)|views/catalogueGuide)\.ts$", {"pages", "browser", "numbers"}),
    (r"src/|vitest\.config\.ts$|eslint\.config\.js$", {"pages", "browser"}),
    # These change how the pages are built or first loaded, and the window of the app is stricter than a browser.
    (r"public/|index\.html$|package\.json$|pnpm-(lock|workspace)\.yaml$|tsconfig\.json$|vite\.config\.ts$", {"pages", "browser", "installer"}),
    (r"e2e/installed_app_smoke\.cjs$", {"installer"}),
    (r"e2e/windows/on_linux\.cjs$", {"browser"}),
    (r"e2e/windows/", {"browser", "installer"}),
    (r"e2e/(\w+\.py|every_place\.json)$", {"browser"}),
    (r"\.github/requirements\.txt$|\.github/actions/app/", {"numbers", "browser"}),
    (r"\.github/actions/pages/", {"browser"}),
    # Every check on Linux installs with it.
    (r"\.github/scripts/apt\.sh$", {"rust", "numbers", "browser"}),
    (r"\.github/scripts/test_share\.py$", {"rust", "windows"}),
    (r"\.github/workflows/ci\.yml$", {"pages", "pages_windows", "rust", "windows"}),
    (r"\.github/workflows/numbers-and-pages\.yml$", {"numbers", "browser"}),
    (r"\.github/workflows/windows-installer\.yml$", {"installer"}),
    # Each starts itself when it changes.
    (r"\.github/workflows/(browser|compare)-nightly\.yml$", set()),
]


def checks_of(file):
    return next((checks for rule, checks in RULES if re.match(rule, file)), EVERYTHING)


def choose(files):
    """The checks for these files. No file at all is no reason to check nothing."""
    return set().union(*map(checks_of, files)) if files else EVERYTHING


def scripts(files):
    """The browser scripts that a change is about, beside the few that always run. Those that others import do nothing alone."""
    names = {match[1] for file in files if (match := re.fullmatch(r"e2e/(\w+)\.py", file))} - {"pdf_rows", "run_all", "sav", "shell"}
    if "docs/TRY-IT-YOURSELF.md" in files:
        names.add("try_it_yourself")
    return sorted(name for name in names if (ROOT / f"e2e/{name}.py").exists())


def changed(base, head):
    # Without renames, so that a file that moves counts in its old and in its new place.
    said = subprocess.run(["git", "diff", "--name-only", "--no-renames", "-z", base, head], check=True, capture_output=True, text=True)
    return [file for file in said.stdout.split("\0") if file]


def main():
    files = changed(*sys.argv[1:3]) if len(sys.argv) == 3 else []
    chosen = choose(files)
    for check in CHECKS:
        print(f"{check}={'true' if check in chosen else 'false'}")
    print(f"scripts={' '.join(scripts(files))}")


if __name__ == "__main__":
    main()
