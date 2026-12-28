# What SPSS, SmartPLS and jamovi do well, in our own way: the depth round

Three programs that researchers know were read for ideas, through their public documentation and nothing else. Of each idea one question was asked: does the app do this already? Where it did, nothing was built. Where it did not, the smallest change was made, on a contract that was there. No program was copied, none was run, and nothing here says that the app equals one of them.

The first part of this round is in the app since pull request 99. While it went on, `main` moved by 84 commits, some of them on the same ideas. The second part was fitted onto that `main`: what `main` had by then was kept, and the version of this round was thrown away.

## What the second part adds

| | A researcher could not | Now | Held by |
|---|---|---|---|
| One table from several results | Put the correlations of women and of men, or three regressions, into one table without copying numbers by hand | Results of one kind go into one table, with the columns, rows, order, decimals, title and note that the person picks. Every cell is a cell of its own result and leads back to it. What does not fit cannot be ticked, and the reason stands beside it. When a result behind the table changes, the table says that it is old until the person takes the new numbers | `joinedTable.test.ts`, `joinedAxes.test.ts`, `joinPanel.test.tsx`, `e2e/same_everywhere.py` |
| A model changed on its drawing | Change an arrow where it is seen; the drawing only showed what the lists said | An arrow is drawn, turned or taken away on the drawing, with the mouse or the keyboard, and taken back. The drawing and the lists change one model, which is also the one that is calculated. What the method cannot calculate is refused at once, with the reason | `structurePicker.test.tsx`, `modelEdits.test.ts`, `e2e/model_drawing.py` |
| Two versions of a model side by side | See what is different between two versions, and which numbers can be compared | Both drawings with every axis in one place, the differences in sentences, and a † at each number that is not about the same thing in both. No test says which version is better, and the page says so | `joinedModels.test.ts`, `joinedParts.test.ts`, `e2e/model_drawing.py` |
| A template of a study | Begin this year's study with the hypotheses, axes, codes and analyses of last year's | A `.tstemplate` file holds the choices of a study and nothing that was found: no answers, no numbers, no place of a file. Columns with another name are matched by the person, and every decision about the answers is agreed to before anything runs | `template.test.ts`, `TemplateStart.test.tsx`, `e2e/template.py` |
| An axis made of axes in the covariance model | Calculate a second-order factor in CB-SEM; PLS-SEM had it since #122 | The same form and the same drawing as in PLS-SEM. With three axes and nothing beside them the page says that the data cannot tell such a model from axes that are only correlated | `axis_of_axes_tests.rs`, `madeOfAxes.test.tsx`, `e2e/axes_of_axes.py`, `compare.py` (cases `cfah`) |
| Codes with many values | Notice that the numbers of 27 governorates went into a regression as an amount | The app asks. It also points out a 9 behind a scale that ends at 7 | `codedNumbers.test.ts`, `kept_columns_tests.rs` |
| AIC and BIC | Know what the two numbers are for | A sentence says which models they can choose between | `details.test.ts` |

## Three things that behave otherwise than before

No estimator, default, interval or treatment of missing answers changed, and `ENGINE` stays at 11. But:

1. A column of whole numbers with many different values is asked about before it is used as an amount.
2. A 9 that stands apart from the end of a scale, such as after 1 to 7, is pointed out in the check of the data as a possible “no answer”. So is an 8 with it, after 1 to 5 or 1 to 6. Nothing is left out before the person agrees.
3. When a prepared axis gets other items, the models built from it are named as old, and calculating them again takes the items of today, as the check of an axis already did. Before, one name could stand for two sets of items: those of the model and those of the preparation. The old numbers stay until the person asks.

## Each idea, what was there, and what was done

**There already** means that the app did it before this round looked, and a test shows it. **Part 1** is pull request 99, **part 2** is this one.

| Idea, and where it is known from | What the app had | What was missing, and the smallest change | Left out on purpose | State |
|---|---|---|---|---|
| **What every column means** (SPSS, jamovi) | Labels, codes for no answer, scales, reversed items, the preparation as a list of steps | #153 and #164 on `main` made one codebook with a version. This round added only the questions about codes and about a 9 | A second place for the same facts; formulas that a person types | There already, and part 2 |
| **Templates of a study** (jamovi) | Repeating the list on another file, a library of scales | A new thesis could not begin from an earlier one. The template takes the choices from the thesis and goes the way of repeating on another file | A market of templates, a cloud, a second engine for steps | Part 2 |
| **The model as a drawing** (SmartPLS) | A drawing of every model, and lists to change it | The drawing could not be touched. It now writes into the same choices as the lists | Free placing of boxes, a drawing that is not the calculated model | Part 2 |
| **Results that follow their data** (jamovi) | A result knew that its file had changed | A changed decision about the data was not told. Part 1 says before and after a change which results and hypotheses it reaches, and one press calculates these alone | Calculating by itself behind the person's back | Part 1 |
| **Tables as journals want them** (SPSS custom tables) | One look for all tables, many outcomes in one table | Results that belong together stood in separate tables | A designer for any table, matrices beside each other | Part 2 |
| **The same analysis for each group** (SPSS split file) | Choosing one group by hand each time | One press for all groups, each with its own result, and the sentence that clear in one group and unclear in another is no difference between them | A hidden state that splits everything from then on | Part 1 |
| **Seeing the code** (SPSS syntax, jamovi) | R code of each result | The evidence pack holds all of it, and one script runs the rest | An interpreter for the syntax of SPSS | There already, and part 1 |
| **Comparing and checking models** (SmartPLS) | Steps of a regression, two theories, prediction for new people, fit and reliability | Two versions of one model could not be put side by side, and AIC and BIC stood without a word | A verdict which model is better | Part 2 |
| **Axes made of axes** (SmartPLS) | PLS-SEM, by #122 | The covariance model | Comparing groups, and answers taken as an order, in such a model: both are refused with the reason | Part 2 |
| **A look at a column** (jamovi) | Descriptives as a result | A picture of one column or two before any analysis. It is no result and enters no file | A picture of single people to save | Part 1 |

The rest of the list that this round began with, each with the test that shows it:

| Looked at | Found |
|---|---|
| All analyses beside another program | Part 1 brought the last 18 of 52 analyses into the comparison. `main` made it wider since: see the [verification matrix](../VERIFICATION-MATRIX.md) |
| Pairs, and people of one branch | Part 1 finds pairs with missing partners and a manager with several employees (`careful_tests.rs`). `main` asks how the answers were collected (#143) |
| Answers that are an order | Part 1 said it on the page and studied the cost. `main` built it as a choice (#158), so this round has nothing of its own |
| Hidden groups that were missed | `main` repaired it (#105), so the question that was open here was withdrawn |
| Prediction, places, raters, missing answers | There already; no leak from the held-out people was found when the errors were worked out again by hand |
| The decision of a hypothesis | Part 1 puts what weakens a decision beside it: results that disagree, a level that is not the planned one, old numbers. It goes along into the summary, Word and the slides |
| The numbers and sentences of a written thesis | Part 1: wrong numbers, decisions against their result, another sample size or test, words of cause. `main` added claims wider than the study (#180) |
| Evidence for a supervisor | Part 1: one ZIP with tables, scripts, choices, cautions and checksums, without the answers of people unless asked for |

## The numbers of the new model

An axis made of axes in the covariance model was compared with `lavaan` on eight made-up files of 80 to 800 people, with two, three and four parts, with and without an arrow past the axis: 40,502 numbers, with no difference beyond the rounding of a search. That is every column that the page shows for such a model: estimates, errors, robust errors, fit, what could be added, scores, the squares behind them, and on one file the intervals from 5,000 samples with the same draws. Reliability of the parts together (rho_C and AVE) and the scores of ten Berge and Bartlett are worked out by hand from the solution of `lavaan`, because it has none for such a model.

`compare.py` holds this from now on: a number that is wrong, missing or turned round fails the run.

## One whole study

`e2e/whole_rehearsal.py` goes from last year's study to the evidence pack of this year's, with 150 new made-up people:

| | |
|---|---|
| Decisions that the template brought | 18: 3 axes, 10 analyses, 5 hypotheses |
| Decisions that the person still had to make | 17 new ones, and 0 of the 18 a second time |
| Calculations | 10 from the template and 4 new. After one axis changed, 9 of the 14 again; the other 5 were not touched and not needed |
| Numbers in the old chapter that the change made wrong | 144 pointed out; 0 in the new chapter |
| Numbers of the pack that a clean R gave again | 1,103, none different |

## The check of a written thesis

These were measured before the second part was fitted onto today's `main`, and were not counted again after it. The tests that hold the rules (`thesisWording.test.ts`, `thesisCheck.test.ts`) pass on both.

- One wrong number was planted in every table of a chapter that the app wrote, from made-up results of 100 kinds: 421 tables in each language. Every one was noticed. In English 404 were told with the right number beside them and 17 only as a number without a source; in Arabic 407 and 14. None was called right, and no other number was blamed.
- The same chapters without errors: 7,373 of 7,373 numbers fit, in each language.
- 20 faults in the text (a decision against its result, another number of people, another test, words of cause) were found, each with one remark, and 23 right sentences raised none. These sentences were written together with the rules. They show that the rules work, and not how often a real thesis is read rightly.
- What the check has no result for, it calls a number without a source. It never calls such a number wrong.

## Who sees the answers of people

- A template holds names of columns, answers in words that a choice needs, and hypotheses. The page lists them before the file is written, and lists what stays out. `template.test.ts` puts a private word into every place of a thesis that must not get in, and finds none in the file.
- A table from several results holds numbers that its results show already. A table with a row for each person cannot be ticked.
- The evidence pack leaves the answers of people out unless the person asks for them, and treats a table from several results as it treats those results.
- None of this goes over a network.

## Checks

Everything ran on the made-up files of the repository, on commit `fae6c0c` or on the one of the same calculations before it. After `fae6c0c` this record, one sentence in Arabic and two browser scripts changed, and one fault was repaired that only a look at the pictures showed: a table of several results that was made a moment ago said that an older version of the app had calculated it. It has the rules of its results now. The tests of the pages and the browser scripts that touch such tables ran again after that. Then #185 went into `main` (a ready plan for a study of pairs, and what is left to report) and was taken in. No calculation differs by it. The checks of the pull request run again on its last commit before it is merged.

| What ran | Result |
|---|---|
| Tests of the pages (`vitest`), types, lint, build | 5,601 passed, none failed, together with the tests of #185; nothing found |
| Tests of the calculations (`cargo test`, with R), format, `clippy` | 821 passed, none failed; 1 was not run, because it asks a service on the internet; nothing found |
| Every made-up file beside the other programs (GitHub, run 52331050711) | 515,920 numbers agree. Two known cases stay different, with the reason in the [matrix](../VERIFICATION-MATRIX.md): both were there before |
| The comparison itself: an error of each kind is planted (`test_gate.py`) | 46 passed |
| Every browser script, and a template of a thesis with every ready example | 102 passed. Three failed at first. `barriers` lacked a package on this computer. `awkward_files` waited 8 seconds for a page while the computer was busy, and passed when it ran alone. `same_everywhere` still counted arrows that today's drawing no longer has; it now looks for what stands there instead |
| One result in Word, Excel, PDF and the page for a browser (`same_everywhere.py`) | The same in 111,400 cells of 24 files |
| GitHub, Linux and Windows (runs 52330984235, 52330984119) | Passed: the tests on both, and on Windows Server the installer, the first journey, and updates from an older version |

## Ready to use?

**Go** for one person's own thesis, with the look at the real files that is named below. **No go** for handing the app to others: the installer has no signature, and the app was not tried on other people's computers.

At the beginning of the round 34 of the 52 analyses had been compared with another program and 18 had not. Part 1 brought in these 18. Every analysis has its row in the matrix now.

## `NOT RUN`

- A person's own Windows computer, an antivirus program, a computer that a university manages, a screen reader with a person.
- Microsoft Word, Excel and PowerPoint. The files were read by programs and looked at in LibreOffice.
- SPSS, AMOS and SmartPLS as programs, and a real service behind the assistant: `BLOCKED`, a licence or a key is needed.
- Whether the new pages save a real researcher time. The counts above come from a script.

What to try on a real computer in twenty minutes: [Try it yourself](../TRY-IT-YOURSELF.md).

## Limits that stay

- The table from several results does not adjust p-values for the number of tests, and its note says so. The slides leave such tables out.
- Places on the drawing are automatic. The number of a hypothesis is not on its arrow.
- Two versions of a model at a time.
- A template does not carry people who were left out, single mended words, ideas from written answers, or two people in one row. It says so by name.
- A model with an axis made of axes is not compared between groups, and it takes answers from 1 to 5 as numbers.

## For the owner to decide

Nothing in this round waits for a decision. Three things stay as they were offered: a correction over several hypotheses is a sentence and no calculation; a signature for the installer costs money each year, and without it Windows shows its blue page; a key for trying the assistant with a real service has to come from the owner.
