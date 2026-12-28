# Handoff for the next engineering agent

**State of:** 2026-12-28, 19:07 UTC, `main` at `724996b`. The [log at the end](#log-of-this-page) says what changed when.

This page says where things stand, what must not break, and what to do next. It does not repeat the evidence. The evidence for each of the 20 items stands in the [ledger](ROADMAP-AND-LEDGER.md#candidate-register-of-the-evolution-program), and for each promise of the brief in [the whole program, tried from end to end](plans/2026-12-28-whole-program.md). Where this page and the ledger differ, the ledger and the code are right.

## 1. Start here

**You own engineering and integration from here on**, by the owner's decision of 2026-12-28. The remaining reviews, the planned checks still to be looked at, the last critique, and then the R3.0 work are yours. You need no further permission for them; [section 6](#6-only-the-owner-can-decide) lists what still needs the owner.

| | |
|---|---|
| **Completed** | 14 of the 20 items: A1 to A5, A7, B1, B3 to B6, C2, C4, C6. Built, reviewed, merged and checked, with the limits in the ledger. Until #192 is merged, A5, B1, C2 and C6 still hold faults 1, 2, 3, 5 and 6 of [section 3](#3-open-work-in-order) |
| **Verified** in a named scope | 5 items: A6, B2, B7, C1, C3. B7 still holds fault 4 |
| **Deferred or blocked** | The tutor (B7); a public release and a certificate, and a real assistant service, which need the owner |
| **Pending** | C5 (two nights of checks), #192 (six repairs), the independent critique, the final report, R3.0 |
| **`NOT RUN`** | A real assistant service, a person's own Windows computer, Microsoft Office, SPSS, AMOS and SmartPLS, a screen reader, a trial with a person who did not build the app, the whole way with the network cut off, speed on an ordinary laptop |

1. Read this page, then the ledger rows of the items you touch, then the page in `docs/plans/` that the row links to.
2. Check what changed since the time above: `git fetch origin && git log --oneline 724996b..origin/main`, the open pull requests, and the last runs on `main`.
3. Finish what is open in [section 3](#3-open-work-in-order) before anything new.

**The R3.0 Final Blueprint is not in this repository**, and whoever wrote this page has not seen it. Nothing here guesses what it says. The owner has to give it to you. Until then, section 3 can go on without it. The 20 items below come from the brief before it (R2.1). That brief is not in the repository either; the ledger holds its items, their conditions for being done, and their state.

## 2. State of the repository

| | |
|---|---|
| `main` | `724996b`, 2026-12-28 19:06 UTC. After #187 (`e00c428`) only this page changed. Its runs were still going when this was written: [CI](https://github.com/Kemetra/Thesis-Studio/actions/runs/52364854823), [Numbers and pages](https://github.com/Kemetra/Thesis-Studio/actions/runs/52364854832), [Windows installer](https://github.com/Kemetra/Thesis-Studio/actions/runs/52364854824). If they stand as cancelled, look at the runs of the newest commit. The runs of `e00c428` itself were replaced by these before they started, so they stand as cancelled. The last commit whose runs were seen to the end is `b2762ff` (#189), all without a failure: [CI](https://github.com/Kemetra/Thesis-Studio/actions/runs/52354446874), [Numbers and pages](https://github.com/Kemetra/Thesis-Studio/actions/runs/52354446921), [Windows installer](https://github.com/Kemetra/Thesis-Studio/actions/runs/52354446942). #187 passed its own [CI](https://github.com/Kemetra/Thesis-Studio/actions/runs/52357895523), [Numbers and pages](https://github.com/Kemetra/Thesis-Studio/actions/runs/52357895572) and [Windows installer](https://github.com/Kemetra/Thesis-Studio/actions/runs/52357895508) before the merge |
| Rules of calculation | `ENGINE` is 11 on `main`, and 12 with #192; in `data_analysis.rs` and `engineRules.ts` |
| Published release | None |
| Open issues | None |

**Open pull requests**

| | What | State at the time above | What to do |
|---|---|---|---|
| [#192](https://github.com/Kemetra/Thesis-Studio/pull/192) | Repair of the six faults from #186 ([section 3](#3-open-work-in-order)), and `ENGINE` 12 | Branch `claude/project-thread-h827x7`, head `4319264`. A first independent review asked for a stronger test and for the higher `ENGINE`; the author says that both are in. **Pending:** a second review, and the required checks: [CI](https://github.com/Kemetra/Thesis-Studio/actions/runs/52364875141), [Numbers and pages](https://github.com/Kemetra/Thesis-Studio/actions/runs/52364875107), [Windows installer](https://github.com/Kemetra/Thesis-Studio/actions/runs/52364875155). The whole comparison with R and all browser scripts were not seen running on it | Next action 1 |
| [#107](https://github.com/Kemetra/Thesis-Studio/pull/107) | A bot that makes 13 pictures smaller | Open since 2026-12-27, reviewed by nobody. It touches the icons of the app | Optional. Close it, or look at the icons before taking it |

**Branches.** Apart from the branch of this page, that of #192, and `imgbot`, every `claude/…` branch belongs to a merged pull request. Changes are squashed, so `git branch --merged` does not show that. None holds work that is missing on `main`. `claude/project-thread-wwcr7g` stands on an older point of `main` and holds nothing of its own.

**Planned runs.** Five workflows run every night. The first night (2026-12-28) all five passed, but GitHub started them seven to nine hours late: [CI](https://github.com/Kemetra/Thesis-Studio/actions/runs/52269847713), [numbers and pages](https://github.com/Kemetra/Thesis-Studio/actions/runs/52274272129), [installer](https://github.com/Kemetra/Thesis-Studio/actions/runs/52275950947), [all browser scripts](https://github.com/Kemetra/Thesis-Studio/actions/runs/52254742534), [every number beside R](https://github.com/Kemetra/Thesis-Studio/actions/runs/52295075736).

## 3. Open work, in order

| | Next action | Waits for | Done when |
|---|---|---|---|
| 1 | **Finish #192.** Let somebody who did not write it look at it again: do the new tests fail without the repair, and is the new row in `CHANGED_BY` right? Start `compare-nightly.yml` and `browser-nightly.yml` by hand on its branch, because it changes `sem.R`. The comparison has no case whose first part runs the other way. It shows only that other numbers still agree; the repair itself rests on `axis_of_axes_tests.rs`. The other limits stand in the description of #192. Write the outcome into the pull request, then merge | Nothing | Merged, and the runs on `main` pass. Then change `ENGINE`, the fault notes in section 4 and this row |
| 2 | **Look at the planned runs** of 2026-12-29 and 2026-12-30 (C5): `gh api "repos/Kemetra/Thesis-Studio/actions/runs?event=schedule"` | Time. Look after about 13:30 UTC; before that a missing run means nothing. Do not wait for it, go on with 3 | Five workflows passed on each of the two nights, or the cause of a failure is repaired. One that is still missing in the evening is started by hand on `main`. Then C5 becomes DONE in the ledger |
| 3 | **An independent critique of the whole work.** The owner asked for it: a fresh agent on Opus at extra high effort, which wrote none of the work, judges and critiques it, and then repairs and polishes. Give it the ledger and the work, not an opinion of them. Good first places: the limits in section 4, what is `NOT RUN`, and the candidates below | 1 | Its findings are repaired, each with a review, or written down as limits |
| 4 | **A final report to the owner** on the 20 items | 3 | It says plainly what is `NOT RUN` |
| 5 | **R3.0** | The Blueprint, and 1 to 3 | As the Blueprint says |

**The six faults** that #192 repairs. #186 was merged on 2026-12-28 at 17:08 UTC without a review that can be seen on GitHub. A later review found that 171,990 numbers of ordinary models did not change (in a trial whose files are not kept), that the new model agrees with `lavaan`, and that older files open. It also found what follows. All six are still on `main` until #192 is merged:

1. A PLS-SEM model with importance and performance keeps the old range of answers of an axis when it is calculated again. When only the range changed and no question is turned, the model is not named as old at all. **This one gives a wrong number.**
2. An axis made of axes in the covariance model gives no result when its first part runs the other way.
3. A hypothesis that rests only on a table from several results loses the sentence that its analyses were not in the plan.
4. A damaged template can blank the page.
5. So can a saved result that was damaged in one place.
6. No file of the version before #186 was kept for the test of older files.

**Good candidates afterwards**, none of them promised or started. Each needs a reason and a small proof first:

- "Trust predicted commitment. Workload was not significant. Its only predictor was trust (B = 0.475)." passes the check of a written thesis, where an earlier version said "could not be checked" (B3).
- The Windows test `a_declined_or_cut_reply_is_never_shown_as_an_answer` failed once and passed on its repeat. A guess, not proved: tests side by side reach the Windows credential store at once.
- PLS-SEM points to the covariance model also for 61 to 100 items, where that model refuses (its limit is 60).
- In "Checks and evidence" at a width of 1280 pixels, the opened panel with the R code is wider than the page.
- The 201 places where axe-core could not decide, nearly all about contrast.
- When data moved and the person shows a different file, there is a warning, but that file takes the place of the missing one in the list of data files.
- Eta squared can lie outside its own interval of [0, 0], while partial eta squared shows none in the same case.

## 4. The 20 items

"Completed" means what the ledger calls DONE: built, reviewed, merged and checked, **with the limits in the ledger**. "Verified" is the ledger's word for something that holds only in the scope that is named. The states are those of the ledger. Nothing here was tried with a real assistant service, on a person's own Windows computer, or by a person who did not build the app.

| Item | Status | Main pull requests | Evidence to start from | What is left or not shown |
|---|---|---|---|---|
| **A1** Depth of validation | Completed | #142, #165 | [Matrix](VERIFICATION-MATRIX.md), `columns.json`, `test_gate.py` | 3,826 columns: 3,794 compared, 20 with a stored value, 12 with a written reason. A row that only rare data bring up can be missing. SPSS, AMOS and SmartPLS are `NOT RUN` |
| **A2** Design of the study, codebook | Completed | #143, #153, #183 | [Design](plans/2026-12-27-how-answers-were-collected.md), [codebook](plans/2026-12-27-codebook.md), `study_design.py`, `codebook.py` | Usual tests are not corrected for places. Pairs inside places cannot be said |
| **A3** Ordered answers | Completed for one group | #139, #158, #168 | [Study and decision](plans/2026-12-26-ordered-answers.md) | Nothing between groups, on purpose. Not held against Mplus itself |
| **A4** Robustness | Completed | #147, #150, #156, #172, #174, #177, #184, #188 | [Trials](plans/2026-12-27-difficult-data.md), [warnings](plans/2026-12-27-when-a-model-does-not-hold.md), [designs](plans/2026-12-27-compare-designs.md) | With good items, 64 of 100 PLS-SEM arrows that are not there get no warning. Weights of formative axes, interactions and indirect relationships of PLS-SEM have no check |
| **A5** Locked plan | Completed | #140, #141, #182 | [Rules](plans/2026-12-27-locked-plan.md), `locked_plan.py` | The time is that of the computer. What was run outside the app is not known. Fault 3 above belongs here |
| **A6** Register, a method of one's own | Verified for what a row is, how many columns an analysis takes, and a method of one's own | #143, #166, #179 | `needs.json`, `register_tests.rs`, [own methods](plans/2026-12-28-own-methods.md), `own_method.py` | Which kinds of columns suit still stands in the pages and the engine |
| **A7** Who is missing | Completed | #172 | [Rules](plans/2026-12-28-who-is-missing.md), `who_missing.py` | No weights for those who stayed. No score, on purpose |
| **B1** From question to claim | Completed | #140, #153, #187 | [Tried from end to end](plans/2026-12-28-whole-program.md), `e2e/whole_program.py` | A model whose axis the person renamed keeps its own questions, and nothing is said about it. A model that holds both people of a pair was tried in tests only, not in the browser. Fault 1 above belongs here |
| **B2** Planner with approval | Verified with a pretend service | #152, #164, #179 | `going_on.py`, `ai_abilities.py`, [kinds](plans/2026-12-28-plan-more-and-say-what-is-missing.md) | **Real service: blocked by the owner.** 18 of 50 kinds of analysis fit into a plan |
| **B3** Check of claims | Completed; real service `NOT RUN` | #129, #134, #180 | `numbersInText.test.ts`, `numbersInAiText.test.ts`, [wide claims](plans/2026-12-28-claims-wider-than-the-study.md) | It knows words, not meaning. 14 of 90 unseen sentences that claim too much are found. The ledger lists the known misses |
| **B4** Trust tests of the assistant | Completed with a false service | #134, #140 | `crates/ai/tests/assistant.rs` | **Real service: blocked by the owner** |
| **B5** Files to hand in, evidence pack | Completed | #163, #182 | [Rules](plans/2026-12-27-reviewers-copy.md), `same_everywhere.py`, `pack_rehearsal.py` | Microsoft Office itself is `NOT RUN`. Some help of an assistant leaves no trace, and the pack says so |
| **B6** Guided research | Completed | #151, #157, #160, #161, #167, #169 | [Steps before and after](plans/2026-12-27-steps-of-whole-journeys.md), `journeys.py`, `barriers.py` | No person was watched, no screen reader was tried |
| **B7** Viva room, ready plan, reporting list | Verified within limits; the tutor is deferred | #180, #185, #186 | [Rules](plans/2026-12-28-templates-and-what-to-report.md), `study_template.py`, `viva.py` | **The tutor is deferred.** One ready plan only (pairs). Fault 4 above belongs here |
| **C1** Harmful files, privacy | Verified for the files that were tried | #135 | [Threat model](THREAT-MODEL.md), `harmful_files_tests.rs` | A file just below the limits can still take gigabytes and minutes |
| **C2** Updates and release | Completed on GitHub's Windows Server | #133, #136, #145, #148 | [Windows guide, section 5](USER-GUIDE-WINDOWS.md#5-checked-on-windows-and-not-run), `tests/data/saved` | **Release and certificate: blocked by the owner.** Faults 5 and 6 above belong here |
| **C3** Files in and out | Verified for files in and out, and for a study that moves to another computer | #144, #154 | [Files in and out](FILES-IN-AND-OUT.md), [moving a study](plans/2026-12-27-study-on-another-computer.md) | Attributes that an SPSS file defines itself are lost. The file for another computer is not encrypted |
| **C4** Speed and resilience | Completed | #149, #159, #170, #171, #173, #178 | [Baseline and repairs](plans/2026-12-27-speed-baseline.md) | Not measured on an ordinary laptop. A small-sample covariance model with many questions still takes half a minute or more |
| **C5** Lean checks | **Pending** | #121, #124, #127, #155, #189 | Section 2, and the ledger | Two more nights to look at |
| **C6** Comparison with other programs | Completed, bounded | #118, #119, #122, #125, #131, #132, #137, #186 | [Depth round](plans/2026-12-28-depth-round.md) | PLS-SEM and covariance models over more than two groups are not built. Fault 2 above belongs here |

## 5. Rules that must hold

### Decided by the owner

Written down here from the owner's instructions. Some also stand in the ledger and in `docs/plans/`; there is no other full list.

- An independent review, by somebody who did not write the change, before every merge. Then it may be merged without asking.
- Routine decisions are delegated. Ask only about what stands in [section 6](#6-only-the-owner-can-decide).
- The three required checks are never passed by and never weakened. Which checks run depends on the files that changed. The rule does not ask for the newest `main`: take it in and let the checks run again before merging the second of two pull requests that touch the same things.
- Made-up data only. This repository is public: no names of people, no real thesis data, nothing private, in code, tests, commits or pull requests.
- The app is for any researcher and any scale. Do not justify a default by one thesis or by five answers.
- Defaults stay as they are. Settings are choices beside them.
- An analysis that suits the design runs. Doubt gets a clear warning. A design that surely does not suit is never shown as confirming evidence. Exploring is allowed and named. What is not defined is refused.
- The large installer with R inside stays the main one. The small one that downloads R is an extra choice.
- The logo (the hoopoe) is chosen.

### Scientific contracts

- R calculates. The assistant proposes and explains, and never makes a number. The assistant and the way for Claude are off until a person turns them on, and no rows of data are sent. Answers in people's own words go out only when the person asks for topics in them.
- **A number that exists never changes in silence.** If a change can alter one, raise `ENGINE` in both places and add a row to `CHANGED_BY` in `engineRules.ts`. New numbers beside old ones do not raise it.
- Every column that an analysis shows is compared with a second source, has a stored value, or has a written reason. Never widen a tolerance to pass. A second source must not share the rule that it checks: the fault in the signs of PLS-SEM stayed hidden for that reason.
- The label "as planned" is worked out each time by `standingOf` in `planRecord.ts` and never saved. No other place works it out.
- `lavaan` is the program to compare with and is not used by an analysis in the menus. The ordered way (WLSMV) is a choice, for one group, and its fit is judged by the unbiased SRMR.
- In PLS-SEM the samples are never turned to agree with the whole file ([reason](plans/2026-12-25-pls-sem.md#the-sign-of-an-axis-in-the-samples-2026-12-28-engine-11)).
- In the check of claims, a right sentence is never called wrong, and unclear means "could not be checked". New wordings that slip through go to the list of limits.
- A warning may name a factor or an arrow, never a person's row or answer. Warnings repair nothing.

### Contracts in the code

| If you change | Then |
|---|---|
| What a thesis saves | First keep a file of the version before: `python3 e2e/older_files.py --keep NAME`, with pages and engine both of that version. New parts are optional. Never edit or make again the files in `tests/data/saved`. A new part goes into `asFile` in `useOutputs.ts` |
| A saved part that holds the place of a file | Its key is `path`, and nothing else is ever called `path`, because moving a study shortens it. Add it to `filesOf` in `studyMove.ts` and to `movePlace` |
| Analyses | One entry in `resources/analyses/needs.json`, and its place in `modelChecks.ts`, `chooser.ts` and `references.ts`. In R take interval ends from `ENDS`, `LEVEL`, `SIDES`, never a fixed 0.975. If a plan can hold it: `PLANNED` in `assistantPlan.ts` |
| A setting | A field of `Details` in Rust and TypeScript; `Details::of` and `readDetails` must agree. Its name goes into `i18n/planRecord.ts` |
| The preparation of the data | Save through `prepareWith((now) => …)` and build on `now`. Something that changes no number stays out of the comparisons in `decisions.ts` and `useMapChange.ts` |
| Readers of files | Update [Files in and out](FILES-IN-AND-OUT.md) in the same pull request. `Reading.as_written` keeps old work reading as before: never "fix" the old way. A new way to harm is a case in `harmful_files_tests.rs`. After an update of `calamine` or `ambers`, look again at `workbook_limits.rs` and `spss_file.rs` |
| A way to save one result | Add the line about the plan (`withPlanLine`) |
| Something that an assistant leaves in a thesis | `evidenceAssistant.ts`, the text `assistantLimit`, and the ledger |
| Long calculations | `share.R`: numbers stay the same to the last digit. Its limits stand beside `share_work` |
| A new folder or script | A rule in `.github/scripts/what_to_check.py`, or it asks for every check |
| A browser script | Two ports that no other script uses, also not in an open pull request |
| A workflow, or the name of one of the three answers | The owner has to change the rule on GitHub |
| A crate or package | `licences.py` stops the build for an unknown licence |
| Texts | English and Arabic, both |

The [architecture decisions](ADR-001-Architecture.md) and the "Structure" part of the [README](../README.md) say what lies where.

## 6. Only the owner can decide

| What | Why it waits | Until then |
|---|---|---|
| A key and a budget for a real assistant service | It costs money and is the owner's account. B2, B3 and B4 are proved only with a pretend service | Keep the pretend service, and say `NOT RUN` |
| A public release, and a certificate that signs it | Money, and it goes to other people | Build installers on GitHub only |
| Trying real data, a person's own Windows computer, Microsoft Office, SPSS, AMOS, SmartPLS | Licences, devices and private files | [Try it yourself](TRY-IT-YOURSELF.md) takes about 20 minutes |
| Three researchers with a study of their own (B6) | People who are willing | |
| The R3.0 Final Blueprint | It is not in the repository | Do actions 1 to 3 of section 3 |
| The rule for required checks on GitHub | Only the owner's account can change it. It asks for "CI passed", "Numbers and pages passed" and "Windows installer passed" on `main`, and nobody can pass by it | It works; #189 proved it with a planted failing test |

Nothing else waits for the owner.

## 7. Commands and what they gave

**Run for this page** on `b2762ff`: `pnpm typecheck` and `pnpm lint` without a finding, `pnpm test` 5,616 passed in 198 files (107 seconds), `test_what_to_check.py` 14 passed. Rust, R and the browser scripts were **not** run for this page; their results are those of the runs on GitHub in section 2.

```bash
pnpm install --frozen-lockfile                       # pnpm, not npm
pnpm typecheck && pnpm lint && pnpm test && pnpm build
cargo fmt --all --manifest-path src-tauri/Cargo.toml -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --workspace --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --workspace      # needs R
cargo build --manifest-path src-tauri/Cargo.toml -p preview_bridge   # before every script below; the R files are built into it
python3 e2e/run_all.py --small                       # the few of a pull request
python3 e2e/run_all.py --jobs 3                      # all; about 15 minutes in the container where it was measured
python3 scripts/compare_with_r/compare.py quick WORK # after any change to numbers
```

- The whole comparison with R: start the workflow `compare-nightly.yml` by hand on the branch (22 to 26 minutes from start to end, on six machines). `browser-nightly.yml` does the same for all browser scripts. Do both after a change of the engine.
- Last whole runs by hand, on `07019c3`: [numbers](https://github.com/Kemetra/Thesis-Studio/actions/runs/52338514746) and [browser](https://github.com/Kemetra/Thesis-Studio/actions/runs/52338510849), both passed. Both were run again on a commit of #187 before its last corrections, `e0913a0` (none has been made on `e00c428`; the planned run of the next night is the first), and passed: [numbers](https://github.com/Kemetra/Thesis-Studio/actions/runs/52352360846), [browser](https://github.com/Kemetra/Thesis-Studio/actions/runs/52352356998).
- After a change of numbers on purpose, `compare.py expect` writes the lists and the tables of the matrix. The counts in its text and in the ledger are changed by hand.
- A pull request that changes only pages does not build the installer. Look at the run on `main` after such a merge.
- Trials that no workflow runs: `scripts/robustness/trials.R` (about 100 minutes for a whole run on four cores; `app` takes 90 seconds to 5 minutes), `scripts/ordered_study/`, `scripts/design_comparison.R`, `scripts/compare_with_r/cautions.R`, `scripts/measure/measure.py`.

**In a small Linux container**

- R and what the scripts need: `apt-get install r-base-core r-cran-psych r-cran-broom r-cran-foreign poppler-utils`, and `pip install -r .github/requirements.txt`. `CHROMIUM` names the browser when it is not Playwright's own.
- For the comparison: `poLCA`, `plspm`, `bain` and `sensemakr` come from conda-forge; put their folder into `R_LIBS`. The other packages are named at the top of `compare.py`.
- A full Rust build fills a small disk: set `CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_INCREMENTAL=0`. GitHub uses the newest Rust, so update before `clippy`.
- A shallow clone gives wrong answers about history: `git fetch --unshallow` first.
- Two worktrees must not share one `CARGO_TARGET_DIR`. Do not edit `src/` while browser scripts run from the same folder.

**Fixtures.** `fixtures/` (three invented studies), `src-tauri/resources/sample/`, `src-tauri/crates/core/tests/data/` (files, saved work of older versions), `src-tauri/resources/checks/checks.json`, `scripts/compare_with_r/more_files.py`. All are made up. The large sets of made-up sentences behind the counts in B3 are not in the repository; the tests hold the cases that matter.

## 8. Known trouble in the checks

| What you see | What is known |
|---|---|
| `first-journey` or `update (small)` stands still | Three times on 2026-12-28, cause unknown. Since #181 the log says "Stuck" and where |
| "The address of R no longer leads to its installer" | The site of R was away or refused (429). Run it again |
| `pages` fails only in `numbersInText`, `papers` or `thesisCheck` on time | A slow machine, once. Compare the time of the whole run first |
| `pages` fails only in counts of sample results | GitHub tests the pull request with the newest `main`. Take `main` in |
| "Save in Word" in `first-journey` | Stopped once, never again in 240 tries. The log names the step since #146 |
| A run on `main` says cancelled | A run that still waits is replaced by that of the next push. Look at the run of the newest commit |
| A planned run is missing | GitHub starts them hours late. Look at `actions/runs?event=schedule`. By hand: `gh api -X POST repos/Kemetra/Thesis-Studio/actions/workflows/FILE/dispatches -f ref=main` |
| `compare-nightly` lists `cfaw 1`, `lca 31`, `known` and `rep` | Expected: two differences that stay and two rules that differ on purpose ([matrix](VERIFICATION-MATRIX.md)). They do not fail it |

A run may be repeated once to see whether a failure is by chance. A failure that comes back is real until its cause is known.

## 9. Working safely

- One owner at a time for: `columns.json` with `expected.json` and the matrix; the saved format; the ledger; `needs.json`; `what_to_check.py`.
- Search for what exists before writing that something is missing. A review of the ledger found two false gaps.
- In a pull request that changes an item, change its ledger row, and this page where it is affected.
- Let the reviewer try things, not only read. Most serious faults here were found by running made-up cases.
- If a slice does not prove its value, leave it out and write down why.

## Log of this page

| Time (UTC) | What |
|---|---|
| 2026-12-28 18:58 | First version, on `b2762ff` |
| 2026-12-28 19:04 | #187 is merged; what the review of the repair of the six faults found |
| 2026-12-28 19:07 | Ownership goes to the next agent; #192 is open; each item is marked as completed, verified, pending or `NOT RUN` |
