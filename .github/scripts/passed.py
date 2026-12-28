#!/usr/bin/env python3
"""The one answer of a workflow, which GitHub asks for before a merge.

  NEEDS='${{ toJSON(needs) }}' python3 .github/scripts/passed.py

GitHub counts a skipped job as passed, whatever the reason. Here a job may be skipped only when the choice of the checks
(what_to_check.py) said so. Everything else that is not a success stops the merge: a failure, a job that was cancelled, a
choice that failed, and a job that this file does not know.
"""
import json
import os
import sys

# The check that decides about each job.
JOBS = {
    "pages": "pages",
    "pages-windows": "pages_windows",
    "linux-verify": "rust",
    "windows-verify": "windows",
    "numbers": "numbers",
    "browser": "browser",
    "build": "installer",
    "first-journey": "installer",
    "small-journey": "installer",
    "older": "installer",
    "update": "installer",
}


def problems(needs):
    choice = needs.get("choose", {})
    found = [] if choice.get("result") == "success" else ["choose: the checks of this change were not chosen"]
    if len(needs) < 2:
        found.append("no job to ask about")
    for job, said in needs.items():
        if job == "choose" or said["result"] == "success":
            continue
        not_needed = job in JOBS and choice.get("result") == "success" and choice.get("outputs", {}).get(JOBS[job]) == "false"
        if not (said["result"] == "skipped" and not_needed):
            found.append(f"{job}: {said['result']}")
    return found


def main():
    needs = json.loads(os.environ["NEEDS"])
    for job, said in needs.items():
        print(f"{job}: {said['result']}")
    if found := problems(needs):
        sys.exit("Not passed.\n" + "\n".join(found))
    print("Passed: every check that this change needs.")


if __name__ == "__main__":
    main()
