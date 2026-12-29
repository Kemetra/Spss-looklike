# The whole program, tried from end to end

The parts of the evolution program were each checked when they were built. This page says what holds when they are used one
after the other, answers the lines "evidence of success" of the program one by one, and names what is **not** proved. All
data are made up. Tried on `main` of 28 December with the last warnings of PLS-SEM (#188), and with the repair named below.

## Two studies, from the file to a file that is opened again

`python3 e2e/whole_program.py` plays both in the app, with a pretend window for files and a real R.

| | A study of pairs, in English and in Arabic | A questionnaire with five hypotheses, in Arabic |
|---|---|---|
| Data | 70 branches, a manager and a deputy in each | 186 teachers, with a written plan and a questionnaire in Word |
| Before anything runs | The person says that the rows are pairs; an analysis that takes them for independent says that it will decide nothing | The map is made from the plan; nothing runs before it is approved |
| Results | 14, of which 6 answer a question of the plan and are "as planned" | 9, of which 4 answer a hypothesis and are "as planned" |
| Held against | One model of both people (`nlme::gls`): coefficients and errors of both regressions within 0.00001 | numpy, from the file itself: r, the indirect effect, Welch's t and Welch's F within 0.000000001 |
| One number followed | From the table to Word, Excel and the sentence of a thesis | From the hypothesis over the locked plan, the data and the analysis to its table (five steps on the page), then to Word, the pack and the sentence of a thesis |
| The pack in a clean R, without the app | 958 numbers come out again; 908 after the change | 502, and 479 after the change |
| The written thesis | A right sentence gets no mark. The number of another variable and "causes" are both marked | A right sentence gets no mark |
| One question less in one axis | 8 of 14 results are named and calculated again. The other 6 are the same to the last digit | 4 of 9. The two comparisons, which do not use the axis, are the same and stay "as planned" |
| After it | The text and the fingerprint of the plan are as before, the changed results are "not as planned", the earlier numbers are kept beside them, and the old number in the thesis is called "the data has changed since" | The same |
| Opened again | In one file on a second computer, with the first data file taken away: the same results, plans and marks, and 14 of 14 calculated again with exactly the same numbers | The saved thesis in an app that has never seen it: the same results and marks, and the same chapter in Word |

**Found and repaired.** When two people stand in one row, the reliability of an axis for each of them was not called old after
the axis got other items: the app named 6 results instead of 8. The check of an axis, and a model that is drawn for one of the
two, are now recognised for each person (`decisions.ts`, a test in `touched.test.ts`).

**Looked at afterwards.** Pull request #186 (one table from several results, changes on the drawing, templates of a study, an axis
made of axes in the covariance model) was merged on 28 December without a review that can be seen on GitHub. Somebody who did not
write it went through it later. In a trial of their own, whose files are not kept here, 171,990 numbers of ordinary
models came out the same before and after it, and the new model agreed with `lavaan`. Older files open unchanged (`older_files.py`). Six faults were found, and repaired in
a pull request of their own:

1. A PLS-SEM model with importance and performance kept the old range of answers of an axis when it was calculated again. When only
   the range had changed and no question was turned, the model was not named as old at all (`touched.test.ts`).
2. An axis made of axes in the covariance model could give no result when its first part ran the other way (`axis_of_axes_tests.rs`). The
   search begins elsewhere now. So the starting values, the rounds in the full output and the last digits of the results can differ, and with
   few people or weak parts the limits from the samples. That is `ENGINE` 12, and only a saved model with such an axis is called older.
3. A hypothesis that rested only on a table from several results lost the sentence that its analyses were not in the plan. Now each
   result behind the table says it, as long as it is still in the list (`chapterPlan.test.ts`). The first repair still called the whole table planned when one of its sources
   was gone; the closing review found that, and now nothing is called planned unless every source is known.
4. A damaged template could blank the page (`template.test.ts`).
5. So could a saved result that was damaged in one place (`joinedTable.test.ts`).
6. No file of the version before #186 was kept for the test of older files. Now there is one (`olderFiles.test.ts`).

Left as they are: no made file of the whole comparison with R has a first part that runs the other way, only the test of point 2 has; five weak
models of the review that were refused as "an axis without variance" are now refused as "no solution"; and a saved result of another kind
with a broken `structure`, which only a damaged or altered file has, still stops the page.

## From the design to the reviewer (R3.0)

`python3 e2e/from_the_design.py` begins earlier: with the scales of a study, before anybody has answered. No question and no answer
is typed again, and no R is written. Two things are still said twice: that people answer in pairs, for the sheet and again for the analyses, and the
design, because the choice of the rehearsal is a note that changes nothing later. The script puts the scales into the library itself.

| | Pairs of mothers and fathers, in English, Excel | Single people over two years, in Arabic, CSV |
|---|---|---|
| Before collecting | The three scales are rehearsed with invented answers, one by one and in places; the choice and its reason are kept. The rehearsal knows no pairs | The scales of the library and one more question |
| The sheet | 70 pairs with codes and roles. A father written down as a mother is named with the code of the pair | 90 people with codes, answers in words |
| In the middle of collecting | 121 rows are there: the page counts 60 whole pairs and one mother alone, 61 of the 70 pairs that were asked | Not tried here |
| The meaning of the columns | The library finds each of three scales with all its items and turns the one that is worded in reverse | The same with two scales |
| The plan | The ready plan for pairs; nothing runs before it is approved | Two questions, kept as a template. The second year goes through it, and only the data are chosen. A sheet that lost a question is named; both analyses need it, so nothing can start |
| Held against | One model of both people (`nlme::gls`), made from the answers themselves: within 0.00001 | numpy, from the answers themselves, in both years: r and the two means within 0.000000001 |
| The reviewer | 958 numbers that a clean R gives again stand in the tables of the pack. Nothing of the rehearsal is in the pack or in the thesis. A script that was changed in a copy is named and does not run; the other results come out as before | 41 numbers |

On this run 958 of the 958 numbers of the clean R and 41 of 46 stood in the tables. The other five are inside words, such as the ends of a range; the script allows this for up to 15% of a result. A template does not hold analyses of pairs; a second study of pairs takes the ready plan again. All answers are made up, so this shows that the road
holds, not that a real study was done again.

## The lines of the program

"Run" names a script of `e2e/` or a test. Two commits stand behind it. `58548f2` is `main` with #188, where the
[tests](https://github.com/Kemetra/Thesis-Studio/actions/runs/52349943001) (842 of Rust and R on Linux, 828 on Windows) and the
[installer](https://github.com/Kemetra/Thesis-Studio/actions/runs/52349943106) passed. `e0913a0` is the same with the repair above, except that a model
with both people in it was not recognised yet; that part is held by the test. There
[all browser scripts](https://github.com/Kemetra/Thesis-Studio/actions/runs/52352356998) (103 runs), the
[whole comparison with R](https://github.com/Kemetra/Thesis-Studio/actions/runs/52352360846) and the
[tests of the pages](https://github.com/Kemetra/Thesis-Studio/actions/runs/52352367927) (5,617) passed.

| Line | State | Evidence | What it does not show |
|---|---|---|---|
| **1.** A whole study of pairs, from import to a reopened export | Shown | The first study above; `study_design.py`, `study_template.py` | No test of whether a link is stronger for one role. Pairs inside places are not supported. Nor are two people without different roles, as the page of the plan says |
| **2.** Another whole study with methods that were checked independently | Shown | The second study above; `pack_rehearsal.py`, `thesis_whole.py`, `journeys.py` | It uses correlation, mediation and comparisons. The other analyses are held against other programs one by one, not in a whole study |
| **3.** Cells that nothing had checked are covered, or have a reason | Shown for what the made-up files bring up | 3,826 columns: 3,794 compared, 20 more with a stored value, 12 with a written reason ([matrix](../VERIFICATION-MATRIX.md)) | A column counts as compared when one of its numbers is. A row that only rare data bring up can be missing. SPSS, AMOS and SmartPLS themselves are **NOT RUN** |
| **4a.** The assistant's wrong but plausible number is marked | Shown with a pretend service | `ai_assistant.py` (the average of the women given to the men), `numbersInAiText.ts` and its tests | Some exchanged numbers in new wordings still pass; the [ledger](../ROADMAP-AND-LEDGER.md) lists examples |
| **4b.** A design that does not suit the analysis | Shown, by rules of the app and not by the model | `study_design.py`; the plan of the assistant says which of its analyses do not suit how the answers were collected | It depends on what the person answers about the file |
| **4c.** Unsafe transfer | Shown | `data_rows_cannot_be_sent_and_the_preview_is_what_is_sent`, `a_redirect_is_not_followed` in `crates/ai/tests/assistant.rs`; `another_computer.py` (no answers of people go along unasked) | What people wrote themselves does go out when the person asks for topics in written answers, and only then |
| **4d.** Orders hidden in the material | Shown with a pretend service | `orders_in_names_answers_results_and_comments_stay_data`, `a_service_that_obeys_such_orders_gets_nothing_done` | Whether a real model follows such orders |
| **4e.** An approved plan with limits, and nothing beyond it | Shown with a pretend service | `ai_abilities.py`, `going_on.py`; at most 12 steps, and none runs before the plan is approved | How well a real model chooses |
| **4, with a real service** | **NOT RUN** | None: it needs a key and a budget from the owner | All of it |
| **5.** A change marks what it reaches and keeps the rest | Shown | Both studies above; `what_it_touches.py`, `locked_plan.py`, `whole_rehearsal.py` | A model that calls the axis something else is marked too. One with a list of questions of its own is not called old: it gets a question mark, because nobody can tell whether the change belongs in it. The evidence pack and the saved files do not mention that mark |
| **6.** Work survives an update, Stop, a restart and recovery, without the internet | Shown for the work. On GitHub's Windows Server: the update, a second install, a saved thesis opened again, and Stop. On Linux only: an app that is ended while it writes, and going on after it was closed in the middle of a plan | `keep_work.py`, `going_on.py`, `older_files.py`, `interrupted_tests.rs`, `stop_analysis_tests.rs`; `update` and `first-journey` of the installer | The whole way with the network cut off is **NOT RUN**: only the R libraries were opened so on Windows. Also **NOT RUN:** a person's own Windows computer, SmartScreen, Microsoft Word itself ([guide, section 5](../USER-GUIDE-WINDOWS.md#5-checked-on-windows-and-not-run)). A kill can lose the change that was being written |
| **7.** Files look right and say the same; faster and easier without losing accuracy | Shown | `same_everywhere.py`, `saved_files.py`; [speed](2026-12-27-speed-baseline.md), with the same numbers to the last digit; [steps](2026-12-27-steps-of-whole-journeys.md) before and after | No person was watched at work, no screen reader was used, and axe-core left 201 places open. Speed on an ordinary laptop is **NOT RUN** |
| **8a.** The codebook keeps its meaning | Shown | `codebook.py` | Attributes that an SPSS file defines itself are lost |
| **8b.** Invented answers never reach real data | Shown | `planning.py`: stamped, no way out, and nothing of them is stored | |
| **8c.** Checks of a model and of bias say what they cannot | Shown, within limits | [Warnings](2026-12-27-when-a-model-does-not-hold.md), [who is missing](2026-12-28-who-is-missing.md), [94 difficult cases](2026-12-27-difficult-data.md) | Each of the 11 failures that the trials handed over has its words on the page now, but a warning does not come in every such file: with good items, 64 of 100 arrows of PLS-SEM that are not there get none |
| **8d.** Methods that the app lacks are named, without a false substitute | Shown | `notHere.test.tsx`, `ai_abilities.py` | A closed list of names |
| **8e.** A method of one's own needs an example and an approval | Shown | `own_method.py` (Quade's test, against the numbers of the book) | |
| **8f.** An objection can be looked at beside its evidence | Shown | `viva.py`, `thesis_whole.py` | Fixed questions; of 90 sentences that claim too much, by a writer who did not know the rules, 14 are found |
| **8g.** A study opens elsewhere and keeps where everything came from | Shown | The last row of the table above; `another_computer.py` | The windows for files of Windows itself, by hand: **NOT RUN** |
| **Deferred** | | | A tutor; lavaan as the engine of an analysis in the menus; ready plans for other kinds of study than pairs; ordered answers compared between groups |

## Waits for the owner

- A key and a budget for a real assistant service.
- A public release and a certificate that signs it.
