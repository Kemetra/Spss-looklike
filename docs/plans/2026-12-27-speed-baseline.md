# How fast the app is, and what it does when something goes wrong: the baseline

Item C4 of the evolution program, first part. Nothing of the app was changed. This page holds what was measured, which points a person would notice most, and which files each repair would touch. The numbers of [the quality round](2026-12-26-excellence-round.md#size-and-speed) are the starting point: opening large files was made about twice as fast there, and that still holds.

## How it was measured

[`scripts/measure/measure.py`](../../scripts/measure/measure.py) makes its own data and measures the release build of the app without its window, the real R and the built pages in a browser.

```bash
cargo build --release --manifest-path src-tauri/Cargo.toml -p preview_bridge && pnpm build
python3 scripts/measure/measure.py WORK
```

The computer: 4 cores of an Intel Xeon at 2.6 GHz, 15 GB, Linux, R 4.3.3, commit `2dd1f1c`. Times are the middle of three or five runs; the first question to R, and what follows the opening of a file, ran once. The long models ran once each, the two sizes side by side on the four cores; the models of three axes took up to a tenth longer that way than alone.

**An ordinary laptop with Windows was not measured.** Expect R to start slower there, because Windows starts programs slower. Compare numbers of one computer only.

## What is fast already

| | Seconds |
|---|---|
| The app without its window, until it answers | 0.01 |
| The first question to R, about its version and libraries. The answer is kept for five minutes | 0.3 to 0.4, then 0.002 |
| R alone, doing nothing | 0.15 |
| First page of the app; the same on a processor four times slower | 0.4; 0.9 |
| 20 of 27 usual analyses with 300 people, R's start included (averages, t, F, ranks, chi-square, regression, alpha, factors, MANOVA, two-way, moderation and others) | 0.3 to 0.7 |
| Two groups in a file of 33,000 rows and 150 columns | 0.5 |
| Mediation with 5,000 samples, and with 10,000 | 1.1, 1.6 |
| Is the questionnaire fair to two groups, 2 axes | 0.9 |
| Stop, from the press until R and its files are gone | 0.06 to 0.09 |

R takes 66 to 120 MB for these.

## Opening files

| Rows × columns | | First look, s | Most memory of the app, MB | The same when it is looked at again while it is open, MB |
|---|---|---|---|---|
| 300 × 40 | CSV, Excel, SPSS | 0.01 to 0.03 | 20 | 21 |
| 5,000 × 100 | CSV | 0.3 | 55 | 71 |
| | Excel | 0.6 | 62 | 87 |
| | SPSS | 0.3 | 61 | 78 |
| 33,000 × 150 | CSV | 2.7 | 374 | 527 |
| | Excel | 6.1 | 455 | 800 |
| | SPSS | 3.7 | 442 | 596 |

The last column is what counts for a small laptop: the open file stays in memory while another one is looked at.

The page itself is never blocked for much longer than 0.1 s meanwhile, also on the slower processor. After opening the largest file, checking its data takes 0.7 s, making five scores 0.2 s, and saving it for SPSS 1.0 s. The app holds 364 MB with the file open, and 366 MB after all of this.

## What takes long

Everything here is R working on one core. Seconds with 300 and with 1,000 people, four questions for each axis:

| | 300 people | 1,000 people | R at most, MB |
|---|---|---|---|
| PLS-SEM, 3 axes | 6.5 | 6.7 | 131 |
| PLS-SEM, 6 axes | 8.7 | 9.6 | 143 |
| PLS-SEM, 6 axes, 10,000 samples | 14.0 | 16.7 | 160 |
| PLS-SEM, 12 axes | 14.1 | 20.2 | 187 |
| Covariance model (CB-SEM), 3 axes | 10.4 | 8.3 | 98 |
| Covariance model, 6 axes | 17.1 | 14.3 | 136 |
| Covariance model, 6 axes, 10,000 samples | 31.2 | 25.2 | 155 |
| Covariance model, 12 axes | 68.2 | 49.9 | 236 |
| Covariance model, 15 axes of 60 questions | **139.3** | **98.9** | 385 |
| The same with 10,000 samples | **272**, alone on the computer | | |
| Hidden groups, two of them, 3 columns | 11.3 | | 78 |
| Omega, 12 questions | 3.0 | | 77 |
| Clusters, 3 columns | 1.7 | | 119 |

Covariance models are faster with more people here: the samples of 1,000 need fewer steps to their solution (40,554 against 57,156 with 6 axes), while the people themselves cost little.

The samples take nearly all of the time of these models: `sem_fit` is 88% of the covariance model with 12 axes, and within it 41% of the whole goes into working out the information matrix again for a sample.

A large thesis: one PLS-SEM result of 6 axes is 0.7 MB, one of 12 axes 1.2 MB, a comparison of two groups 3 KB. With 20 PLS-SEM results of 6 axes the kept work is 13.4 MB. All of it is written again after every change, which takes 0.5 to 0.6 s beside the page. The first page still comes in 0.4 s (0.9 s on the slower processor, with one block of 0.6 s), and Output opens in 0.2 s (1.6 to 2.8 s).

## When something goes wrong

A real disk of 8 MB was filled, another program held the app's store, and the app was killed in the middle of its work.

| | What happened |
|---|---|
| Analysis on a full disk | Refused: "The disk is full…". A result that is cut short is refused too: this happened once in a further trial with 632 KB of room, and `interrupted_tests.rs` holds it. Nothing is left behind, and it works again once there is room |
| Thesis, Word, Excel, PDF, web page or SPSS file onto a full disk | Refused, the older thesis stays whole, no half file is left. **But the message says to close the file in another program or to choose another folder, and not that the disk is full** |
| The app's own store on a full disk | The page says that the work is not being kept and offers to save it as a file. What was kept before is whole, the app starts with it, and keeping works again once there is room. That message does not name the full disk either |
| Another program holds the store for 2 s | It waits, and the work is kept |
| Another program holds the store for 8 s | Given up after 5 s. The page says so, and tries again 5 s after each failure |
| Killed at 20 moments spread over a write of 10 MB, then opened | 15 times the whole older work and 5 times the whole newer one, never a part. So a kill can lose the change that was being written |
| Killed while R calculates | On Linux R goes on by itself, and its folder, with the numbers of the data, stays until a start of the app more than 25 minutes later. On Windows a job object ends R with the app |

A file held by another program and a folder that may not be written are tried on Windows with every change to the installer (`first_journey.cjs`), and were not tried again here.

## The weakest points, by what a person notices

1. **Covariance models with many questions.** 17 s for six axes and more than a minute for twelve. After the first run, each changed choice starts all of it again, unless the person turns that off. With 60 questions and 10,000 samples it ends 28 s before the limit of five minutes, so a computer that is a little slower shows nothing at all, although everything but the intervals is there after 1.2 s. The message then advises fewer columns and does not mention the number of samples.
   *Repair:* draw the samples in the same order as today and share their calculation between the cores. Tried on a copy outside the repository with 12 axes: 64.7 s became 27.9 s with three helpers, and the 47,563 rows of the result were the same to the last digit. Each helper is one more R, 506 MB together instead of 235, so their number has to follow the free memory and the cores, and the first 200 samples stay in one row because the rules for giving up depend on them. Starting three helpers took 2.2 s here, so a model of less than about 4 s gains nothing. On Windows that border lies higher and has to be measured.
   *Files:* `r_bridge/sem.R`, `r_bridge/models.R` (one shared helper), `analysis_run.rs` and `data_analysis.rs` (how many helpers), the R code that is handed out (`r_code.rs`), `i18n/dataAnalysis.ts` (the message), and tests for equal numbers and for Stop with helpers.
   *Done:* with `r_bridge/share.R`, like point 2. The first 200 samples stay in one R, because they decide whether the others are worth it. Twelve kinds of data gave the same `result.csv`, byte for byte, with the old script, with one R and with three more. 300 people and six axes: 16.4 s, now 6.3, with 320 MB together instead of 129. 400 people and twelve axes of five questions: 98 s, now 31, with 450 MB instead of 355. *Left:* with few people and many questions the first 200 samples can themselves take most of the time, so 28 people and six axes still take 32 s.
2. **PLS-SEM.** 6.5 to 20 s, and run again after each changed choice as well.
   *Repair:* the same helper in `r_bridge/pls.R`, after point 1 has shown its worth. The gain is smaller, because a small model ends before the helpers would pay.
   *Done:* `r_bridge/share.R`. Seventeen kinds of models gave the same `result.csv`, byte for byte, with the old scripts, with one R and with three more. On this computer of four cores: 300 people and six axes 8.4 s, now 4.8; 400 people and twelve axes 21.6 s, now 9.9; 3,000 people 14.7 s, now 6.8. All copies together held 274, 452 and 421 MB, against 145, 200 and 153 for one R. The app allows one copy for each core but one, three at most, and only within the memory that is free beyond 1 GB; otherwise one R does everything as before. Nothing is shared when less than about 3 s of work is left. The copies find their work in files of the run folder and open no port, because Windows would ask about that. *Not measured:* what a single copy costs on Windows; the whole calculation was timed there, see below.
3. **A long calculation says only how many seconds have passed.** Nobody can tell 20 s from four minutes, or whether to stop.
   *Repair:* R writes how many samples are done, and the bar shows it. *Files:* `r_bridge/models.R`, `pls.R`, `sem.R`, `analysis_run.rs`, `service.rs`, `src-tauri/src/lib.rs`, `preview_bridge`, `src/api/client.ts`, `DataAnalysisView.tsx`, `StopCalculation.tsx`, `i18n/scripts.ts`. Best together with point 1, because both change the same loops.
   *Done:* `share.R` writes how many samples are done and the bar shows it, for PLS-SEM, covariance models and the test for hidden groups. The others with samples end in a few seconds and say only the seconds.
4. **A full disk while saving is not named.** It is rare, but the advice sends the person the wrong way.
   *Repair:* answer `disk_full` when a thesis, an export or an SPSS file is saved, with words of its own. *Files:* `output_file.rs`, `spss_file.rs`, `service.rs`, the exports that say `save_failed`, `i18n/{outputs,dataAnalysis}.ts`. Small, and touches no calculation. The other savers have codes of their own and could follow: `measurements.rs`, `responses.rs`, `r_code.rs`, and `i18n/{measurements,responses,rCode,spssFiles,thesis}.ts`. For the work that the app keeps by itself, `keep.ts` drops the reason today, so `error.rs`, `keep.ts`, `ThesisNotices.tsx` and `i18n/theses.ts` belong together.
   *Done:* `CoreError::not_saved` gives the thesis, the exports, the data files, the scripts and the evidence pack the code `disk_full` for that reason, and the backup and the report of a study and the app's own store give it too. A backup used to be written straight over the older one, which a full disk destroyed; now the older one stays. *Left:* the extension for Claude has its own message, and the pages before collecting (`usePlanning.ts`) still say nothing when a draft is not kept. One text for all pages is in `i18n/unknownError.ts`. Tried again on a disk that is really full: thesis, SPSS file, Word, Excel, PDF, web page, a backup over an older one and the store.
5. **Hidden groups**, 11.3 s for a small question. *Repair:* the random starts could be shared in the same way. *Files:* `r_bridge/profiles.R`.
   *Done:* the steps work on whole columns instead of row by row, and the 99 samples of the test for one more group are shared as in point 2. Nine kinds of data gave the same `result.csv`, byte for byte, with the old script, with one R and with three more. 300 people: six questions 32 s, now 15.5 (21 with one R); five scores 12.6 s, now 6.7 (10.1). 2,000 people with five scores: 32 s, now about 15. All copies together held 281 and 307 MB, against 82 and 91 for one R. *Left:* the random starts of the search stay in one R. Sharing them made it slower, because the search leaves out most of what it could do and only knows that as it goes. So 12,000 people still take 71 s, nearly all of it for that search.
6. **A thesis with many large models is written whole after every change.** About 0.5 s for 13 MB, beside the page, so hardly noticed today. *Repair, only if it grows:* keep each result by itself. *Files:* `db.rs`, `service.rs`, `useOutputs.ts`. It changes what is kept on the computer, so its risk is larger than its use now.

Left alone on purpose: opening a file of 33,000 rows (3 to 6 s, rare for a thesis), the 5 MB of page scripts in one piece (0.4 s of work on the slower processor), and an R that is always kept ready, which would save about 0.2 s and take memory all day.

## `NOT RUN`

- A real laptop with Windows. The first journey prints three times on GitHub's Windows Server (`e2e/windows/first_journey.cjs`). On 28 December 2026, with four processors, 300 made-up people and the installed app: a correlation 0.5 s, a PLS model of six axes 4.9 s, a covariance model of six axes 7.6 s. Each ran once. The same three requests took 0.4, 4.3 and 5.9 s on a Linux computer like the one above, once each, with a test build of the app without its window and R 4.3.3. The two differ in more than Windows, so this is only a rough comparison. One R alone was not timed on Windows, and the journey does not say whether the samples were shared, so these times do not show how much the sharing gains there.
- Every other time on this page is from Linux with R 4.3.3, not with the R 4.6.2 that comes with the app.
- The window of the app itself. The pages were measured in Chromium with the app behind them.
- Little free memory, a disk in the network, and a computer that sleeps during a calculation.
- Any file of a real person.
