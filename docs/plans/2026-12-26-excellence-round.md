# Numbers, lost work and whole journeys: one quality round

No new analysis in this round. Every analysis that exists was compared with another program where that was possible, the app was interrupted on purpose, and four made-up studies went from the file to what is handed in. This page is the record: what was wrong, what holds each repair, what was measured, and what nobody has tried yet.

## What was wrong, and what holds the repair

| | What a researcher met | Now | Held by |
|---|---|---|---|
| Numbers | A covariance model (CB-SEM) with 12 to 28 complete rows ended with "R took too long" and gave nothing | When more than one in twenty of the first 50 samples has no solution, a sample is searched up to 500 points and then left out. The estimates do not change, and the result says how many samples stand behind its intervals | `sem_with_few_people_gives_up_on_a_sample_in_time` |
| Numbers | Manager and deputy of one branch were compared as 172 independent people, without a word | The caution comes first in every view and stays in the saved file, with the way to put each branch in one row | `rows_that_go_together_are_not_called_independent_people` |
| Numbers | A result cut short by a full disk could be shown as a whole one | It is refused, with the reason | `a_result_that_was_cut_short_is_never_shown` |
| Numbers | A hypothesis with a measure that the app did not understand lost that measure | The app asks | `readHypothesis.test.ts` |
| Assistant | Three kinds of invented numbers were not marked: one in the reason of a remark on the chapter, one stuck to a letter ("M4.99"), and one with a minus that the result does not have | Marked | `crates/ai/tests/assistant.rs`, `assistant.test.tsx` |
| Lost work | A thesis that was saved from another computer meanwhile was written over | The app stops and asks | `a_thesis_that_was_saved_elsewhere_since_is_not_replaced_unasked`, `useTheses.test.tsx` |
| Lost work | Two windows of the app wiped out each other's work | One window; the second start says so | `one_window.rs` |
| Lost work | A damaged store kept the app from opening | It is set aside, never deleted, and the app opens | `a_damaged_store_is_set_aside_and_the_app_opens` |
| Lost work | A script saved while the power went was half a script | Written beside the old one, then renamed | `r_jobs_tests.rs` |
| Lost work | An R that never answers held the search for R for ever | 90 seconds, then a message | `an_r_that_never_answers_is_given_up_with_all_it_started` |
| Written thesis | "Check the numbers of my thesis" called about 60 right numbers different, and never compared Arabic interval ends, group sizes and df | No false difference on any sample result in both languages | `thesisCheck.test.ts` |
| Files | Names on the importance map and in the model drawing overlapped or were cut; an Arabic bracket of numbers broke over two lines; Excel showed "-0.000" | Repaired | `webReport.test.ts`, `drawingRoom.test.tsx`, `chapterPage.test.tsx`, `a_number_looks_in_excel_as_it_does_on_the_screen` |
| Screen | On a window of 1024 pixels an interval ran into the number beside it, seen on the pictures of the Windows journey | The interval goes under its name | `data_analysis.py` |
| Files | The slides left out a hypothesis that has no result yet | "Not tested yet", as in the chapter | `papers.test.ts` |

## Numbers

The [verification matrix](../VERIFICATION-MATRIX.md) has a row for every analysis. 40 made-up files went to the app and to established R packages: 12,668 numbers of 34 analyses agree, and every remaining difference is a rule that the app follows on purpose and that is listed there. Nothing about an estimator, a default, a missing answer or a hypothesis was changed.

```bash
python3 scripts/compare_with_r/compare.py run WORK 1 40
python3 scripts/compare_with_r/compare.py report WORK
```

`e2e/same_everywhere.py` then follows the numbers into the files: 79,528 cells of 24 files (Word, Excel, PDF and the page for a browser, three looks, two languages) are the cells on the screen. For the slides it checks that every number is one of the results.

## Four made-up studies

| Study | Went through | Left out |
|---|---|---|
| Satisfaction questionnaire | Preparation, 11 results, every kind of file, opened again, all 11 calculated again and equal | Nothing |
| Manager and deputy of a branch | Reversed items, scores, pairs in one row, paired comparison, Word, PDF, Excel | Opening again, slides |
| A supervisor asks for people to be left out | 148 to 126 people, 10 results again, the older chapter compared with the new numbers | Opening again; one hypothesis stays without a result |
| Twelve axes, eighteen arrows | PLS and covariance model, Word, PDF, opened and calculated again | Slides |

No page was wider than its window at 1024 pixels, 1366 with letters of 150% and 1920, in both languages and themes.

## Size and speed

Release build, 4 cores, middle of several runs, before and after:

| | Before | After |
|---|---|---|
| Open 33,000 rows and 150 columns, CSV | 5.7 to 5.9 s | 2.9 to 4.0 s |
| First look at that file, CSV | 6.8 to 7.6 s | 3.0 to 3.7 s |
| First look at that file, Excel | 9.4 to 11.1 s | 6.3 to 7.1 s |
| Most memory of the app | 1,259 MB | 836 MB |

A file of 200 rows and 30 columns opens in 0.02 s, one of 5,000 and 100 in 0.8 s, and the usual analyses take 0.6 to 3 s, R's start included. 864 answers over 216 files are the same as before the change.

## The checks of the whole

After everything was joined: type check, lint and build; 1,839 interface tests; `cargo fmt`, clippy with warnings as errors, 502 Rust tests, with one left out because it needs a real key; all 69 browser scripts. On GitHub's Windows Server: the same tests, the installer, and the first journey, which now also makes a second analysis, saves the thesis, starts the app a second time, installs again and opens the thesis with both results ([Windows guide, section 5](../USER-GUIDE-WINDOWS.md#5-checked-on-windows-and-not-run)).

## `NOT RUN`

- On Windows itself: Excel holding the file that is saved, paths over 260 characters, names that Windows reserves, a newer app over an older one with work in it.
- R refuses a temporary folder with a space in its path. Seen on Linux. On Windows this may meet a user name with a space where short names are turned off.
- A folder that may only be read, and R's time limit on a long analysis of a real study.
- Microsoft Word, Excel and PowerPoint. The pages were looked at in LibreOffice, which has other fonts.
- SPSS, AMOS and SmartPLS as programs, a real assistant with a real key, and any file of a real person: `BLOCKED`, they are not here.

## For the owner of a thesis to decide

1. **Two different people in two columns.** Such a file reads "for the same people", because the app cannot tell. Suggested: leave it, and name the columns after the two people.
2. **After people are left out**, old tables of pairs of groups and of sizes in a written thesis are marked and not rewritten. Suggested: leave it, since rewriting them would be guessing.
3. **The slides say "a clear difference"** for every p below .05, also for .033. Suggested: leave it, because the numbers stand beside it.
