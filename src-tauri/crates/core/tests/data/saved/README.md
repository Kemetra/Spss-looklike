# Files that older versions really saved

Every pair holds the same work of a made-up person: `.tsout` is the thesis they saved, and `.sqlite` is the store of the app beside it, which an update finds on the computer. They were written by the app of that day, not by a test, and nobody changes them afterwards.

| File | Written by | Why this version |
|---|---|---|
| `2026-12-24-first-list` | `b73c438` | The first version that saved a thesis. Format 1. Its results do not say how they were made, or by which rules they were calculated |
| `2026-12-25-three-data-files` | `f344d06` | The first one with more than one data file in a thesis. Format 2 |
| `2026-12-27-approved-plan` | `afc48bb` | Format 2, results of calculation rules 8, a thesis map that was approved and the chapter that came from it |

Read by `saved_files_tests.rs` (the engine), `src/views/olderFiles.test.ts` (the pages) and `e2e/older_files.py` (the whole app).

Before the format gains a field, keep a file of the version without it: `python e2e/older_files.py --keep DAY-WHAT-IS-IN-IT`, and add a line here.
