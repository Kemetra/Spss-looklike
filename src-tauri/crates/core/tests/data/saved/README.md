# Files that older versions really saved

Every pair holds the same work of a made-up person: `.tsout` is the thesis they saved, and `.sqlite` is the store of the app beside it, which an update finds on the computer. On 27 December 2026 (the last five on the 28th) the versions below were built, and a script used each of them the way a person does. So the app of that version wrote the files, and the dates inside them are of that day. The stores were then packed into one file (`VACUUM`). Nobody changes them afterwards.

| File, with the day of the version | Written by | Why this version |
|---|---|---|
| `2026-12-24-first-list` | `b73c438` | The first version that saved a thesis. Format 1. Its results do not say how they were made, or by which rules they were calculated |
| `2026-12-25-three-data-files` | `f344d06` | The first one with more than one data file in a thesis. Format 2 |
| `2026-12-27-approved-plan` | `afc48bb` | Format 2, results of calculation rules 8, a thesis map that was approved and the chapter that came from it |
| `2026-12-27-asked-and-drafted` | `fba2687` | The last version whose approved plans are only a note: it does not say which plan a result came from, and it does not say who wrote the draft of the assistant (a pretend one). One test was asked for in words, and no plan of it is kept |
| `2026-12-27-before-going-on` | `2dd1f1c` | From before two additions. It forgets an approved plan when the app is closed: the plans are there with their text, and none of them says how far it came. And it knows no codebook: no result says what the columns meant |
| `2026-12-28-before-own-methods` | `aea6f2f` | The last version that keeps a screen for a command of R only on the computer. The thesis holds a result that such a screen gave, and nothing in it says so |
| `2026-12-28-before-more-kinds` | `3e2bc37` | The last version whose locked plans do not say which kinds of analysis a plan could hold. So a MANOVA beside such a plan is one that it could not hold, and not one that the person left out of it |
| `2026-12-28-before-chance` | `5e91aa2` | The last version that does not ask whether chance decided who came into which group |
| `2026-12-28-before-templates` | `dade38b` | The last version without ready plans, and without the list of what a thesis still has to report. No plan names a template, and nothing says which points are in the thesis |
| `2026-12-28-before-joined-tables` | `07019c3` | The last version without one table from several results, and without templates of a study |
| `2026-12-28-before-names-apart` | `e0bd8c7` | The last version that read two numbers of an SPSS file with one name as one answer, and that said nothing of the damaged parts of a thesis. Nothing says how such names are read |

Read by `saved_files_tests.rs` (the engine), `src/views/olderFiles.test.ts` (the pages) and `e2e/older_files.py` (the whole app).

Before the format gains a field, keep a file of the version without it: `python e2e/older_files.py --keep DAY-WHAT-IS-IN-IT`, and add a line here.
