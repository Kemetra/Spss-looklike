#!/usr/bin/env python3
"""The Rust tests of one machine, when several share them.

  python .github/scripts/test_share.py 2/3      prints what `cargo test` is to run: every test file is in exactly one share

The first share also holds the tests inside the source files, and the format and lint checks of the workflow.
"""
import json
import subprocess
import sys
from pathlib import Path

MANIFEST = Path(__file__).resolve().parents[2] / "src-tauri/Cargo.toml"
# Seconds on GitHub's Linux machine, 2026-12-27. Only to share fairly: a file that is not here is tested all the same.
SECONDS = {
    "apart_tests": 187,
    "r_code_tests": 132,
    "data_analysis_tests": 100,
    "number_checks_tests": 99,
    "hidden_groups_tests": 35,
    "hard_files_tests": 34,
    "harmful_files_tests": 130,
    "htmt2_tests": 34,
    "more_tests": 26,
    "careful_tests": 20,
}
OTHER = 4
# What the first share does beside its test files.
FIRST = 80


def files():
    """The names of all test files. Fails on a kind of target that the shares would leave out."""
    said = subprocess.run(["cargo", "metadata", "--no-deps", "--format-version", "1", "--manifest-path", str(MANIFEST)], check=True, capture_output=True, encoding="utf-8")
    names = set()
    for package in json.loads(said.stdout)["packages"]:
        for target in package["targets"]:
            kinds = set(target["kind"])
            if kinds == {"test"}:
                names.add(target["name"])
            elif not kinds <= {"lib", "rlib", "cdylib", "staticlib", "proc-macro", "bin", "custom-build"}:
                sys.exit(f"No share runs {target['name']} of {package['name']}: {', '.join(kinds)}")
    return names


def shares(names, of):
    """The slowest file first, always to the share with the least to do."""
    parts = [[] for _ in range(of)]
    load = [FIRST] + [0] * (of - 1)
    for name in sorted(names, key=lambda name: (-SECONDS.get(name, OTHER), name)):
        least = load.index(min(load))
        parts[least].append(name)
        load[least] += SECONDS.get(name, OTHER)
    return parts


def main():
    part, of = map(int, sys.argv[1].split("/"))
    if not 1 <= part <= of:
        sys.exit("A share is such as 2/3")
    names = files()
    parts = shares(names, of)
    if sorted(name for share in parts for name in share) != sorted(names) or not all(parts):
        sys.exit("The shares do not hold every test file exactly once")
    # Bash on Windows would take the end of a Windows line for a part of the last name.
    sys.stdout.reconfigure(newline="\n")
    print(*(["--lib", "--bins"] if part == 1 else []), *(f"--test {name}" for name in parts[part - 1]))


if __name__ == "__main__":
    main()
