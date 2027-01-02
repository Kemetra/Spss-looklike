# Handoff for the next engineering agent

**State of:** 2026-12-31, 08:00 UTC, `main` with #273, together with the last rows of the ledger for [round 7](ROADMAP-AND-LEDGER.md#round-7-what-a-look-at-the-whole-app-asked-for) that come with this version of the page. The [log at the end](#log-of-this-page) says what changed when.

This page says where things stand, what must not break, and what to do next. It does not repeat the evidence. The evidence for each of the 20 items stands in the [ledger](ROADMAP-AND-LEDGER.md#candidate-register-of-the-evolution-program), and for each promise of the brief in [the whole program, tried from end to end](plans/2026-12-28-whole-program.md). Where this page and the ledger differ, the ledger and the code are right.

## 1. Start here

**You own engineering and integration from here on**, by the owner's decision of 2026-12-28. The open work below is yours. You need no further permission for them; [section 6](#6-only-the-owner-can-decide) lists what still needs the owner.

| | |
|---|---|
| **Completed** | 15 of the 20 items: A1 to A5, A7, B1, B3 to B6, C2, C4, C5, C6, with the limits in the ledger |
| **Verified** in a named scope | 5 items: A6, B2, B7, C1, C3 |
| **Deferred or blocked** | The tutor (B7); a public release and a certificate, and a real assistant service, which need the owner |
| **Pending** | Nothing for engineering: the 20 items, R3.0, R4.0, R4.1, the new interface and round 7 are in, with their limits in the ledger. The candidates in section 3 are optional. A copy of the results for the supervisor (round 7, item 10) is kept for later by the owner: do not build it before the owner asks |
| **`NOT RUN`** | A real assistant service, a person's own Windows computer, Microsoft Office, SPSS, AMOS and SmartPLS, a screen reader, a trial with a person who did not build the app, the whole way with the network cut off, speed on an ordinary laptop |

1. Read this page, then the ledger rows of the items you touch, then the page in `docs/plans/` that the row links to.
2. Check what changed since the time above: `git fetch origin && git log --oneline --since=2026-12-31T08:00Z origin/main`, the open pull requests, and the last runs on `main`.
3. Finish what is open in [section 3](#3-open-work-in-order) before anything new.

**The R3.0 Final Blueprint is not in this repository.** The owner has given it to the lead, and what it asks for was held against the code: the result is the table [R3.0 in the ledger](ROADMAP-AND-LEDGER.md#r30-what-is-added-to-the-items-above), with what is there, the real gap, and when a line is done. The 20 items below come from the brief before it (R2.1).

## 2. State of the repository

| | |
|---|---|
| `main` | #273, then this page. See the newest runs with `gh api "repos/Kemetra/Thesis-Studio/actions/runs?branch=main"` |
| Rules of calculation | `ENGINE` is 16; in `data_analysis.rs` and `engineRules.ts` |
| Published release | None |
| Open issues | None |

**Open pull requests**

| | What | State at the time above | What to do |
|---|---|---|---|
| [#107](https://github.com/Kemetra/Thesis-Studio/pull/107) | A bot that makes 13 pictures smaller | Open since 2026-12-27, reviewed by nobody. It touches the icons of the app | Optional. Close it, or look at the icons before taking it |

**Branches.** Apart from the branch of an open pull request and `imgbot`, every `claude/…` branch belongs to a merged pull request, or to #227, whose work went in with #229. Changes are squashed, so `git branch --merged` does not show that. None holds work that is missing on `main`. `claude/project-thread-wwcr7g` stands on an older point of `main` and holds nothing of its own.

**Planned runs.** Five workflows run every night. On 2026-12-30 four passed; two of 111 browser scripts [failed](https://github.com/Kemetra/Thesis-Studio/actions/runs/52707426478), one because it expected older words and one because it was too fast for the app; both are repaired, with three others that had too little time on a slow machine. The first would have been found by starting this workflow by hand after the new `ENGINE`. On 2026-12-29 all five passed. The first night (2026-12-28) they passed too, but GitHub started them seven to nine hours late: [CI](https://github.com/Kemetra/Thesis-Studio/actions/runs/52269847713), [numbers and pages](https://github.com/Kemetra/Thesis-Studio/actions/runs/52274272129), [installer](https://github.com/Kemetra/Thesis-Studio/actions/runs/52275950947), [all browser scripts](https://github.com/Kemetra/Thesis-Studio/actions/runs/52254742534), [every number beside R](https://github.com/Kemetra/Thesis-Studio/actions/runs/52295075736).

## 3. Open work, in order

| | Next action | Waits for | Done when |
|---|---|---|---|
| – | Round 7, finished: six pieces around questionnaires, hypotheses and sample size, wide tables on paper, and three additions to the covariance model (#262 to #273) | – | Its rows, with their limits, are in [the ledger](ROADMAP-AND-LEDGER.md#round-7-what-a-look-at-the-whole-app-asked-for) |
| 1 | **The new interface**, by order of the owner of 2026-12-30, is in | – | Only what a person's trial shows. [The plan](plans/2026-12-30-new-interface.md) says what changed and what must stay; `python e2e/every_place.py` must lose nothing |
| – | The planned runs of three nights (C5), finished | – | What came of them stands in the ledger |
| – | The last critique of R4.0 and R4.1, finished | – | An independent critic looked at `main` at `6245fc49` and planned the changes; others built them, and each was reviewed by somebody who had not written it. Its rows, with what is left, are at the end of [R4.0 and R4.1 in the ledger](ROADMAP-AND-LEDGER.md#r40-and-r41-what-is-added-to-the-items-above) |
| – | R3.0, finished | – | All its lines are done, verified or were satisfied before (W1, W5), with their limits in the table, and `e2e/from_the_design.py` goes the whole road. What is left needs the owner (section 6), or is one of the small candidates below. Up to four pieces can go on side by side. One hand at a time changes the ledger and this page, `columns.json` with `expected.json` and the matrix, `ENGINE`, the format of a saved file, `needs.json` and `what_to_check.py` |

**Finished:** #192 (the six faults of #186), and the critique of the whole work by three reviewers who wrote none of it. What they found, and what came of it, is in [the ledger](ROADMAP-AND-LEDGER.md#takeover-and-closing-review-2026-12-28). #192 was merged seconds before the third reviewer asked to wait for one more repair (B4 there); that repair came with the closing repairs, #194, which a fourth reviewer tried before they went in.

**Good candidates afterwards**, none of them promised or started. Each needs a reason and a small proof first:

- The Windows test `a_declined_or_cut_reply_is_never_shown_as_an_answer` failed twice: it found no key right after it had saved one (`NoKey`, runs 52345045923, first attempt, and 52547628574). The cause is not known. The guess that tests side by side disturb each other in the Windows credential store was tried in #206 and not confirmed (none of 480 keys lost), but that trial was too small for a fault of about 1 in 4,000 saves. Since #225 all calls go through one lock, as a precaution. The authors of the store warn only of several threads at the same name, and here each test has its own. If `NoKey` comes again, look for another cause.
- The 201 places where axe-core could not decide, nearly all about contrast.
- After #269, the number of pages before saving can stay on the screen out of date when a save fails during the count.
- A claim such as "significant, p = .925" gets no remark (R4-B3).

## 4. The 20 items

"Completed" means what the ledger calls DONE: built, reviewed, merged and checked, **with the limits in the ledger**. "Verified" is the ledger's word for something that holds only in the scope that is named. The states are those of the ledger. Nothing here was tried with a real assistant service, on a person's own Windows computer, or by a person who did not build the app.

| Item | Status | Main pull requests | Evidence to start from | What is left or not shown |
|---|---|---|---|---|
| **A1** Depth of validation | Completed | #142, #165 | [Matrix](VERIFICATION-MATRIX.md), `columns.json`, `test_gate.py` | 3,826 columns: 3,794 compared, 20 with a stored value, 12 with a written reason. A row that only rare data bring up can be missing. SPSS, AMOS and SmartPLS are `NOT RUN` |
| **A2** Design of the study, codebook | Completed | #143, #153, #183 | [Design](plans/2026-12-27-how-answers-were-collected.md), [codebook](plans/2026-12-27-codebook.md), `study_design.py`, `codebook.py` | Usual tests are not corrected for places. Pairs inside places cannot be said |
| **A3** Ordered answers | Completed for one group | #139, #158, #168 | [Study and decision](plans/2026-12-26-ordered-answers.md) | Nothing between groups, on purpose. Not held against Mplus itself |
| **A4** Robustness | Completed | #147, #150, #156, #172, #174, #177, #184, #188 | [Trials](plans/2026-12-27-difficult-data.md), [warnings](plans/2026-12-27-when-a-model-does-not-hold.md), [designs](plans/2026-12-27-compare-designs.md) | With good items, 64 of 100 PLS-SEM arrows that are not there get no warning. Weights of formative axes, interactions and indirect relationships of PLS-SEM have no check |
| **A5** Locked plan | Completed | #140, #141, #182 | [Rules](plans/2026-12-27-locked-plan.md), `locked_plan.py` | The time is that of the computer. What was run outside the app is not known |
| **A6** Register, a method of one's own | Verified for what a row is, how many columns an analysis takes, and a method of one's own | #143, #166, #179 | `needs.json`, `register_tests.rs`, [own methods](plans/2026-12-28-own-methods.md), `own_method.py` | Which kinds of columns suit still stands in the pages and the engine |
| **A7** Who is missing | Completed | #172 | [Rules](plans/2026-12-28-who-is-missing.md), `who_missing.py` | No weights for those who stayed. No score, on purpose |
| **B1** From question to claim | Completed | #140, #153, #187 | [Tried from end to end](plans/2026-12-28-whole-program.md), `e2e/whole_program.py` | A result that the app cannot judge after a change gets a question mark, not a yes or no. A model that holds both people of a pair was tried in tests only, not in the browser |
| **B2** Planner with approval | Verified with a pretend service | #152, #164, #179 | `going_on.py`, `ai_abilities.py`, [kinds](plans/2026-12-28-plan-more-and-say-what-is-missing.md) | **Real service: blocked by the owner.** 25 of 51 kinds of analysis fit into a plan since #233 |
| **B3** Check of claims | Completed; real service `NOT RUN` | #129, #134, #180 | `numbersInText.test.ts`, `numbersInAiText.test.ts`, [wide claims](plans/2026-12-28-claims-wider-than-the-study.md) | It knows words, not meaning. 14 of 90 unseen sentences that claim too much are found. The ledger lists the known misses |
| **B4** Trust tests of the assistant | Completed with a false service | #134, #140 | `crates/ai/tests/assistant.rs` | **Real service: blocked by the owner** |
| **B5** Files to hand in, evidence pack | Completed | #163, #182 | [Rules](plans/2026-12-27-reviewers-copy.md), `same_everywhere.py`, `pack_rehearsal.py` | Microsoft Office itself is `NOT RUN`. Some help of an assistant leaves no trace, and the pack says so |
| **B6** Guided research | Completed | #151, #157, #160, #161, #167, #169 | [Steps before and after](plans/2026-12-27-steps-of-whole-journeys.md), `journeys.py`, `barriers.py` | No person was watched, no screen reader was tried |
| **B7** Viva room, ready plan, reporting list | Verified within limits; the tutor is deferred | #180, #185, #186 | [Rules](plans/2026-12-28-templates-and-what-to-report.md), `study_template.py`, `viva.py` | **The tutor is deferred.** One ready plan only (pairs) |
| **C1** Harmful files, privacy | Verified for the files that were tried | #135 | [Threat model](THREAT-MODEL.md), `harmful_files_tests.rs` | A file just below the limits can still take gigabytes and minutes |
| **C2** Updates and release | Completed on GitHub's Windows Server | #133, #136, #145, #148 | [Windows guide, section 5](USER-GUIDE-WINDOWS.md#5-checked-on-windows-and-not-run), `tests/data/saved` | **Release and certificate: blocked by the owner.** |
| **C3** Files in and out | Verified for files in and out, and for a study that moves to another computer | #144, #154 | [Files in and out](FILES-IN-AND-OUT.md), [moving a study](plans/2026-12-27-study-on-another-computer.md) | Attributes that an SPSS file defines itself are lost. The file for another computer is not encrypted |
| **C4** Speed and resilience | Completed | #149, #159, #170, #171, #173, #178 | [Baseline and repairs](plans/2026-12-27-speed-baseline.md) | Not measured on an ordinary laptop. A small-sample covariance model with many questions still takes half a minute or more |
| **C5** Lean checks | Completed | #121, #124, #127, #155, #189 | Section 2, and the ledger | A script that a pull request does not run can fail first at night |
| **C6** Comparison with other programs | Completed, bounded | #118, #119, #122, #125, #131, #132, #137, #186 | [Depth round](plans/2026-12-28-depth-round.md) | PLS-SEM over more than two groups is not built |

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
| The rule for required checks on GitHub | Only the owner's account can change it. It asks for "CI passed", "Numbers and pages passed" and "Windows installer passed" on `main`, and nobody can pass by it | It works; #189 proved it with a planted failing test |
| Whether the bootstrap of a mediation drops every sample that has no single answer (`path_slopes` in `models.R`) | A repair needs a new `ENGINE` and moves saved intervals of a few studies with fewer than 20 people. In 1,320 made-up files of three model shapes no conclusion changed | No change, as recommended. If it is wanted, make it together with another change to mediation |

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
- All browser scripts by hand, on 2026-12-30: [run](https://github.com/Kemetra/Thesis-Studio/actions/runs/52775299028). Before that, on `07019c3`: [numbers](https://github.com/Kemetra/Thesis-Studio/actions/runs/52338514746) and [browser](https://github.com/Kemetra/Thesis-Studio/actions/runs/52338510849), both passed. Both were run again on a commit of #187 before its last corrections, `e0913a0` (none has been made on `e00c428`; the planned run of the next night is the first), and passed: [numbers](https://github.com/Kemetra/Thesis-Studio/actions/runs/52352360846), [browser](https://github.com/Kemetra/Thesis-Studio/actions/runs/52352356998).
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
| `first-journey` or `update (small)` stands still | Three times on 2026-12-28, and three times on 2027-01-02 in `update (small)`. Of the last one the place is known: removing the app, with the whole machine gone. Cause unknown; the same removal passed in the other journeys of these runs. `holders.txt` among the pictures names the programs that hold the app's file, which its uninstaller ends. Since #181 the log says "Stuck" and where, but not when the whole machine stands still: then GitHub keeps no log. Since #284 each part of that journey is a step of its own, which shows the place, and says how much room is free |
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
| 2026-12-28 20:45 | #192 is merged; three reviewers looked at the whole work, and their findings are repaired; `ENGINE` 13; the Blueprint is here and has its table in the ledger |
| 2026-12-28 22:40 | #194 is merged and the 20 items are closed, except for two nights of checks (C5); R3.0 begins with the sheet for the answers |
| 2026-12-28 23:15 | #195 and #198 are merged (R3-D1, R3-D3); one script goes the whole road from the scales of a study to the pack of a reviewer |
| 2026-12-29 00:10 | R3-E1 (#196), E2 (#199), E3 (#202) and D2 (#197) are merged; a drop of a file in the scripts waits for the page (#201), and the Windows journey looks at a page of the installer again right before it presses (#203). Two small candidates of section 3 are repaired, and a decision that was kept but no longer shown is now mentioned |
| 2026-12-29 01:05 | All lines of R3.0 are done, verified or were satisfied before, with their limits (#204, #205, #207); the key that was once not found on Windows could not be made to happen again |
| 2026-12-29 03:16 | The owner chose both: no decision on a hypothesis from an impossible solution, and an answer that only one person gave is hidden from the assistant. The first is built. The second is next: taking such an answer out of finished sentences can turn them into their opposite ("no", "لا"), and a regression names an answer without its count, so the count has to come from the data and the names have to change before the report is written |
| 2026-12-29 03:35 | The second choice is built: each result says which of its answers one person gave (`saidByOne`, an optional part of the saved format), and `oneAnswer.ts` changes the labels before the report for the assistant is written. `studyWithoutRare` does the same for the examiner's evidence and the chapter that is reviewed, and `changeForAi` for the changes of the data. The numbers are the same, so `ENGINE` stays |
| 2026-12-29 10:36 | R4.0 and R4.1 have begun, in three lanes; their table is [in the ledger](ROADMAP-AND-LEDGER.md#r40-and-r41-what-is-added-to-the-items-above). Merged so far: #210, #212 and #213. The rehearsal of a whole chapter works for made-up studies; the real chapter is BLOCKED OWNER / NOT RUN |
| 2026-12-29 14:20 | Merged since: #211, #214 to #220. An independent critique of main found six gaps: numbers of an impossible solution taken as sound, titles that said too much, and a limit such as `p < .05` held against the rounded number. They are closed. `ENGINE` 14 |
| 2026-12-29 16:35 | Merged since: #221, #222, #225 and #226. A second audit of the researcher's way found seven things; the file that is gone is repaired with this change, the others follow |
| 2026-12-29 19:10 | Merged since: #223, #224 and #228 to #233. The pieces of R4.0 and R4.1 are in, with what is left in their ledger rows; `main` stands still for the last critique |
| 2026-12-30 02:30 | Merged since: #235 to #251. The last critique is done, and the changes it planned are in. A hypothesis can be “Not settled” (`ENGINE` 15, the same numbers). An installer of a pull request is kept for two days and any other for two weeks. Left: the planned runs of 2026-12-30 (C5) |
| 2026-12-30 15:00 | #252 and #253 are merged. The third night is looked at, five browser scripts are repaired, and C5 is done |
| 2026-12-30 17:00 | #254 to #258 are merged: the new interface is in, and all browser scripts passed on the joined version, before its last small repairs. No number, rule of calculation or saved format changed |
| 2026-12-30 19:00 | In Arabic sentences on the screen and in the page for a browser, a p-value could stand between “95%” and its interval, and some other numbers beside the wrong word. One rule for the sentences of every report and of the results chapter keeps them in place (`numbersFollow` in `src/i18n/direction.ts`); no number changed |
| 2026-12-31 08:00 | #259 to #273 are merged (#107 is still open). Three looks at the whole app found no wrong number and ten things to build; nine are in, and the tenth is kept for later by the owner. The run of all browser scripts on the joined version found that wide tables were divided without need; that is repaired. `ENGINE` stays 15: the covariance model has three new choices, off by themselves, and without them every number is as before |
| 2026-12-31 14:50 | [#276](https://github.com/Kemetra/Thesis-Studio/pull/276): the comparison of a chapter with agreed numbers is stricter and writes its own empty list, a script for people inside few places is added, and the way for assistant apps was tried with one real client, Claude Code in the terminal on Linux. ChatGPT itself is NOT RUN. The nightly comparison with R had failed on `main` for one file with many gaps: the expected reason was out of date, and the app was right. No number of the app and no `ENGINE` changed. The real chapter stays BLOCKED OWNER / NOT RUN |
| 2027-01-01 19:00 | The way through the app is being changed in three parts ([ledger](ROADMAP-AND-LEDGER.md#the-way-through-the-app-what-five-people-who-walked-it-found)). The first one repairs four things that could mislead. One of them concerns earlier work: the answer about the same people used to stay when the groups changed, so a saved thesis can hold a comparison of the wrong kind. No number, rule of calculation or saved format changed |
| 2027-01-01 19:30 | The second part of the way through the app: the choices of an earlier result open again from Output, a table, a drawing or the main sentence is copied with its warnings, and a result names the hypothesis that it answers ([ledger](ROADMAP-AND-LEDGER.md#the-way-through-the-app-what-five-people-who-walked-it-found)). No number, default or saved format changed. Pasting into real Word, and the clipboard of a real Windows computer, are NOT RUN |
| 2027-01-01 21:00 | The third part of the way through the app: a shorter start ([ledger](ROADMAP-AND-LEDGER.md#the-way-through-the-app-what-five-people-who-walked-it-found)). An axis is no longer made from the app's proposal before the question about items that may be worded the other way round is answered. No number, default or saved format changed. A trial with real newcomers is NOT RUN |
| 2027-01-01 22:30 | Names for coded groups, such as 1 = Male ([ledger](ROADMAP-AND-LEDGER.md#the-way-through-the-app-what-five-people-who-walked-it-found)). A new kind of correction, `names`, is saved with the preparation of the data; the numbers stay, and no number, default or `ENGINE` changed. Versions of the app from before it cannot read a preparation with such names |
| 2027-01-02 12:00 | Each hypothesis is decided by the line of its own factor, the map asks what rows with the same unit are, and every decision is explained in plain words ([ledger](ROADMAP-AND-LEDGER.md#the-right-test-for-each-hypothesis)). `ENGINE` is 16 by decision of the owner: no number changed, but a new result whose rows may belong together settles nothing until somebody says what they are. Saved results keep their decision. The real chapter with the new version is NOT RUN |
