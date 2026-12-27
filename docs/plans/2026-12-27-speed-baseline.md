# How fast the app is, and what it does when something goes wrong: the baseline

Item C4 of the evolution program, first part. Nothing of the app was changed. This page holds what was measured, which points a person would notice most, and which files each repair would touch. The numbers of [the quality round](2026-12-26-excellence-round.md#size-and-speed) are the starting point: opening large files was made about twice as fast there, and that still holds.

## How it was measured

[`scripts/measure/measure.py`](../../scripts/measure/measure.py) makes its own data and measures the release build of the app without its window, the real R and the built pages in a browser.

```bash
cargo build --release --manifest-path src-tauri/Cargo.toml -p preview_bridge && pnpm build
python3 scripts/measure/measure.py WORK
```

The computer: 4 cores of an Intel Xeon at 2.6 GHz, 15 GB, Linux, R 4.3.3, commit `2dd1f1c`. Times are the middle of three or five runs. The long models ran once each, the two sizes side by side on the four cores; the models of three axes took up to a tenth longer that way than alone.

**An ordinary laptop with Windows was not measured.** Expect R to start slower there, because Windows starts programs slower. Compare numbers of one computer only.

## What is fast already

| | Seconds |
|---|---|
| The app without its window, until it answers | 0.01 |
| The first question to R, about its version and libraries. The answer is kept for five minutes | 0.29, then 0.002 |
| R alone, doing nothing | 0.15 |
| First page of the app; the same on a processor four times slower | 0.4; 0.9 |
| 20 of 27 usual analyses with 300 people, R's start included (averages, t, F, ranks, chi-square, regression, alpha, factors, MANOVA, two-way, moderation and others) | 0.3 to 0.7 |
| Two groups in a file of 33,000 rows and 150 columns | 0.5 |
| Mediation with 5,000 samples, and with 10,000 | 1.1, 1.6 |
| Stop, from the press until R and its files are gone | 0.07 to 0.09 |

R takes 66 to 120 MB for these.

## Opening files

| Rows × columns | | First look, s | Most memory of the app, MB |
|---|---|---|---|
| 300 × 40 | CSV, Excel, SPSS | 0.02 to 0.03 | 21 |
| 5,000 × 100 | CSV | 0.3 | 55 |
| | Excel | 0.6 | 63 |
| | SPSS | 0.4 | 62 |
| 33,000 × 150 | CSV | 2.9 | 374 |
| | Excel | 6.3 | 456 |
| | SPSS | 3.6 | 443 |

The page itself is never blocked for longer than 0.1 s meanwhile, also on the slower processor. After opening the largest file, checking its data takes 0.7 s, making five scores 0.2 s, and saving it for SPSS 1.0 s. The memory stays at 375 MB while the file is open.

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
| Hidden groups, two of them, 3 columns | 11.6 | | 78 |
| Omega, 12 questions | 3.2 | | 77 |
| Clusters, 3 columns | 1.9 | | 117 |

The samples take nearly all of the time of these models: `sem_fit` is 88% of the covariance model with 12 axes, and within it 41% of the whole goes into working out the information matrix again for a sample.

A large thesis: one PLS-SEM result of 6 axes is 0.7 MB, one of 12 axes 1.2 MB, one of two groups 3 KB. With 20 PLS-SEM results of 6 axes the kept work is 13.4 MB. All of it is written again after every change, which takes 0.5 s beside the page. The first page still comes in 0.4 s (0.9 s on the slower processor, with one block of 0.6 s), and Output opens in 0.2 s (1.6 s).

## When something goes wrong

A real disk of 8 MB was filled, another program held the app's store, and the app was killed in the middle of its work.

| | What happened |
|---|---|
| Analysis on a full disk | Refused: "The disk is full…". A result that is cut short is refused too. Nothing is left behind, and it works again once there is room |
| Thesis, Word, Excel, PDF, web page or SPSS file onto a full disk | Refused, the older thesis stays whole, no half file is left. **But the message says to close the file in another program or to choose another folder, and not that the disk is full** |
| The app's own store on a full disk | The page says that the work is not being kept and offers to save it as a file. What was kept before is whole, the app starts with it, and keeping works again once there is room. That message does not name the full disk either |
| Another program holds the store for 2 s | It waits, and the work is kept |
| Another program holds the store for 8 s | Given up after 5 s. The page says so and tries again every 5 s |
| Killed at 20 moments of a write of 10 MB, then opened | 20 times the whole older or the whole newer work, never a part |
| Killed while R calculates | On Linux R goes on by itself, and its folder stays until a later start of the app. On Windows a job object ends R with the app |

A file held by another program and a folder that may not be written are tried on Windows with every change to the installer (`first_journey.cjs`), and were not tried again here.

## The weakest points, by what a person notices

1. **Covariance models with many questions.** 17 s for six axes and more than a minute for twelve. After the first run, each changed choice starts all of it again, unless the person turns that off. With 60 questions and 10,000 samples it ends 28 s before the limit of five minutes, so a computer that is a little slower shows nothing at all, although everything but the intervals is there after 1.2 s. The message then advises fewer columns and does not mention the number of samples.
   *Repair:* draw the samples in the same order as today and share their calculation between the cores. Tried on a copy outside the repository with 12 axes: 64.7 s became 27.9 s with three helpers, and the 47,563 rows of the result were the same to the last digit. Each helper is one more R, 506 MB together instead of 235, so their number has to follow the free memory and the cores, and the first 200 samples stay in one row because the rules for giving up depend on them. Below about 10 s it is not worth it: starting three helpers took 2.2 s here and will take longer on Windows.
   *Files:* `r_bridge/sem.R`, `r_bridge/models.R` (one shared helper), `analysis_run.rs` and `data_analysis.rs` (how many helpers), the R code that is handed out (`r_code.rs`), `i18n/dataAnalysis.ts` (the message), and tests for equal numbers and for Stop with helpers.
2. **PLS-SEM.** 6.5 to 20 s, and run again after each changed choice as well.
   *Repair:* the same helper in `r_bridge/pls.R`, after point 1 has shown its worth. Not tried yet. The gain is smaller, because a small model ends before the helpers would pay.
3. **A long calculation says only how many seconds have passed.** Nobody can tell 20 s from four minutes, or whether to stop.
   *Repair:* R writes how many samples are done, and the bar shows it. *Files:* `r_bridge/models.R`, `pls.R`, `sem.R`, `analysis_run.rs`, `service.rs`, `src-tauri/src/lib.rs`, `preview_bridge`, `StopCalculation.tsx`, `i18n/scripts.ts`. Best together with point 1, because both change the same loops.
4. **A full disk while saving is not named.** It is rare, but the advice sends the person the wrong way.
   *Repair:* answer `disk_full` wherever a file is saved, with words of its own. *Files:* `output_file.rs`, `spss_file.rs`, `service.rs` and the exports that say `save_failed`, `error.rs` (the store), `i18n/{outputs,dataAnalysis,theses}.ts`. Small, and touches no calculation.
5. **Hidden groups**, 11.6 s for a small question. *Repair:* the random starts could be shared in the same way. *Files:* `r_bridge/profiles.R`. After point 1.
6. **A thesis with many large models is written whole after every change.** 0.5 s for 13 MB, beside the page, so hardly noticed today. *Repair, only if it grows:* keep each result by itself. *Files:* `db.rs`, `service.rs`, `useOutputs.ts`. It changes what is kept on the computer, so its risk is larger than its use now.

Left alone on purpose: opening a file of 33,000 rows (3 to 6 s, rare for a thesis), the 5 MB of page scripts in one piece (0.4 s of work on the slower processor), and an R that is always kept ready, which would save about 0.2 s and take memory all day.

## `NOT RUN`

- Windows, and a real laptop: every time above is from Linux. The first journey on GitHub's Windows Server could print how long the app, R and one PLS model take (`e2e/windows/first_journey.cjs`).
- The window of the app itself. The pages were measured in Chromium with the app behind them.
- Little free memory, a disk in the network, and a computer that sleeps during a calculation.
- Any file of a real person.
