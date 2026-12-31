# Verification matrix of the analyses

Every analysis that a person can choose, what its numbers were compared with, and what was not tried. The status says that the comparison passed on 2026-12-26 to 28; it says nothing about SPSS or AMOS as programs, because neither was run for this project. "Printed output" is output that others published.

Two kinds of comparison stand behind each row:

- **Stored values**: 614 numbers in `resources/checks/checks.json`. The app calculates them again on the page "How we checked the numbers" and in `number_checks_tests.rs`, and `scripts/reference_values.py` works out the Python ones without the app.
- **Made-up files**: 130 files. 40 are questionnaires of 24 to 320 rows with gaps, uneven groups, ties, rounding and few answers per group; 88 have other shapes (answers that are an order, axes made of axes, tests with right answers, axes with a turned question, ranks, pairs, offers, offers in the titles of the questions, periods, two people of one branch, the same question before and after beside a written remark); one holds published studies and what other papers printed, and one the correlation tables of studies. The app and another program got the same file, and 711,170 numbers of the app agree with the other side. The app itself uses none of these programs.

**How close is close?** Where both sides work out the same formula, the two may differ by a hundred-millionth of the number (p-values by a ten-millionth). Where a package searches step by step, by a hundred-thousandth, and by a ten-thousandth at most. Signs count. 884 numbers hang on random draws that are not the app's, or on a search that one side ends earlier. The room of each is worked out beside it in the reference script (`within`). For most it is four standard errors of the difference between the two draws; where few repeats make the share uneven (`clusters`, one test of `profiles`) a little is added, .01 to .05 or one percent. Fisher's simulated p has five, a p of the normal shape between .1 and .2 has three, because it is read from a printed table that was simulated. The ends of the interval of a share in `choices` have the ranks around them. The interval of omega has what the samples with two solutions can move, and axes turned by oblimin a fixed .01. 308 more follow the app's draws but hang on a few samples: ends of intervals in `sem`, where some samples have no solution and the search in each one ends early on purpose, and bars of `pls`, where a sample can lie on an edge. Their room is what those samples can change. Everywhere else in the table where chance takes part, the other side repeats the app's draws with the seed that stands beside the result, so the numbers have to be equal.

**How to repeat it.** `scripts/compare_with_r/compare.py quick WORK` takes one file of every shape and about three minutes; use it after any change to the numbers. `all` takes every file and more than an hour. Both end with an error when a number is wrong, missing on one or both sides, turned round, not asked for, or read from another file; `expected.json` says what has to be there, `gate.py` holds the rules, and `test_gate.py` plants an error of each kind and sees it found. The first lines of `compare.py` name the packages. `quick` and `test_gate.py` run on every pull request (`numbers-and-pages.yml`), with the packages that `.github/scripts/reference_r.sh` installs. Every file is compared every night, shared between six machines (`compare-nightly.yml`).

"By hand" in the last column means that the published rule was written out once more, mostly the slow way, without a line of the app: every place where a line may bend is tried, and hidden people really are left out.

| Analysis | Status | Stored values, or the test that holds them | Numbers on made-up files (compared with) |
|---|---|---|---|
| `descriptives` | PASS | 5 printed SPSS or PROCESS output, 9 Python | 1,477 (stats, psych, nortest; a p above .1 by other draws) |
| `compare_groups` | PASS | 2 NIST, 12 printed SPSS or PROCESS output, 19 Python | 12,071 (stats, car, coin, effectsize) |
| `correlation` | PASS | 2 printed SPSS or PROCESS output, 6 Python | 4,320 (stats, psych) |
| `regression` | PASS | 10 NIST, 1 printed SPSS or PROCESS output, 13 Python | 7,847 (stats, sandwich, car, effectsize) |
| `reliability` | PASS | 3 Python | 1,880 (psych) |
| `item_table` | PASS | `r_code_tests`: `a_prepared_questionnaire`, `scales_of_four_and_seven_answers`; `scale_points_tests` | 1,624 (by hand) |
| `mediation` | PASS | 23 printed SPSS or PROCESS output, 5 Python; other levels, seeds and kinds of interval: `model_settings_tests` | 17,099 (stats, sandwich; intervals and moderated mediation by `lm()` on the same draws) |
| `moderation` | PASS | 10 Python | 3,220 (stats, sandwich) |
| `pls` | PASS | 18 Python; `model_settings_tests`: `both_ways_of_weighting_agree_with_plspm`; `pls_signs_tests` | 103,173 (plspm, semTools, nortest; moderators, samples, hidden people and groups by hand, same draws) |
| `sem` | PASS | 19 printed AMOS output, 21 Python | 191,476 (lavaan, semTools, nortest; intervals by hand, same draws); 40,502 of them of axes made of axes |
| `sem`, answers as an order | PASS | `ordered_answers_tests` | 38,091 (lavaan, semTools, psych, nortest; the reliability of the sum with pbivnorm) |
| `sem`, everybody who answered an item | PASS | `everyone_tests` | 96,028 (lavaan with `missing = "fiml"`) |
| `sem`, relationships between groups | PASS | `paths_between_groups_tests` | 4,182 (lavaan with `group.equal` and `lavTestLRT`, on 27 of 40 made-up files) |
| `fairness` | PASS | 21 Python | 3,699 (lavaan) |
| `manova` | PASS | `manova_tests` | 21,000 (stats, car, MASS, by hand) |
| `pair_links` | PASS | `pair_links_tests` | 667 (nlme, numDeriv, stats) |
| `method_bias` | PASS | `method_bias_tests` | 883 (stats, by hand) |
| `theories` | PASS | 6 Python | 4,244 (mvtnorm, bain) |
| `repeated` | PASS | 12 printed SPSS or PROCESS output, 17 Python | 9,325 (stats, car, effectsize, coin) |
| `association` | PASS | 5 printed SPSS or PROCESS output, 3 Python | 4,342 (stats, vcd, by hand; a simulated p by other draws) |
| `cause_map` | PASS | 6 Python | 2,002 (stats, sensemakr) |
| `agreement` | PASS | 7 Python | 9,684 (stats) |
| `importance` | PASS | 5 Python | 840 (stats, by hand, same draws) |
| `turning` | PASS | 5 Python | 1,296 (stats, by hand) |
| `answer_signs` | PASS | `six_questions_tests`: `signs_of_not_reading_name_the_rows_of_the_file` | 1,233 (by hand) |
| `published` | PASS | `survey_tests`: `thirteen_trials_give_the_numbers_of_metafor`; `stronger_tests`: `a_model_on_published_tables` | 4,662 (metafor, stats, car, by hand) |
| `ask` | PASS | `data_analysis_tests`: `a_question_about_a_regression_matches_statsmodels` | 546 (stats, emmeans) |
| `prediction` | PASS | 6 Python | 1,835 (by hand, same draws) |
| `shake` | PASS | 17 Python; `shake_tests` | 18,758 (stats, sandwich, lmtest, coin, lme4, clubSandwich, mvtnorm; mediation by `lm()` on the same draws) |
| `logistic` | PASS | 12 printed SPSS or PROCESS output, 9 Python | 4,523 (stats, pROC, numDeriv) |
| `factorial` | PASS | 16 printed SPSS or PROCESS output, 7 Python | 11,664 (stats, car, emmeans) |
| `find_factors` | PASS | 8 printed SPSS or PROCESS output, 10 Python | 1,977 (psych, GPArotation, own loop) |
| `raters` | PASS | 3 printed SPSS or PROCESS output, 16 Python | 8,416 (psych; bootstrap intervals by hand, same draws) |
| `outcomes` | PASS | 6 Python | 5,609 (stats, effectsize) |
| `checkup` | PASS | 8 Python | 2,395 (stats, lmtest, psych) |
| `nested` | PASS | 7 Python | 3,635 (lme4, lmerTest, performance; errors by place: clubSandwich) |
| `growth` | PASS | 7 Python | 5,809 (lme4, lmerTest, numDeriv) |
| `readers` | PASS | 6 Python | 1,240 (psych) |
| `missing_answers` | PASS | 7 Python; `moved_answers.R` holds the moved results of three groups against regressions worked out again | 4,526 (stats, lavaan, mice; filled answers by the same and by other draws) |
| `profiles` | PASS | 7 Python | 3,368 (mclust, poLCA, by hand; one chance value by other draws) |
| `steadiness` | PASS | 11 Python | 3,431 (stats, psych, lavaan; the interval of omega by `factanal()`, same draws) |
| `mixed_design` | PASS | 10 Python | 18,264 (stats, car, effectsize) |
| `blocks` | PASS | 4 Python | 4,280 (stats, car) |
| `partial` | PASS | 4 Python | 560 (stats) |
| `known_number` | PASS | 3 printed SPSS or PROCESS output, 8 Python | 1,480 (stats, effectsize) |
| `many_choices` | PASS | 5 Python | 2,522 (stats, by hand) |
| `many_answers` | PASS | 34 printed SPSS or PROCESS output, 6 Python | 5,800 (ordinal, nnet, numDeriv) |
| `counts` | PASS | 19 Python | 3,240 (MASS, numDeriv) |
| `waiting` | PASS | 15 Python | 8,549 (survival) |
| `weighted` | PASS | 11 Python | 3,821 (survey) |
| `who_missing` | PASS | 14 printed by Stata (Hernán and Robins, 2020, program 12.7) | 9,751 (stats, effectsize, vcd, by hand) |
| `test_items` | PASS | 7 Python | 3,734 (psych, by hand) |
| `preferences` | PASS | 11 Python | 1,835 (survival, by hand) |
| `answer_map` | PASS | 6 Python | 3,253 (MASS) |
| `trend_change` | PASS | 5 Python | 2,070 (nlme, numDeriv) |
| `clusters` | PASS | 4 Python | 1,055 (cluster; clouds by other draws) |
| `must_have` | PASS | 5 Python | 11,327 (by hand, same draws) |
| `recipes` | PASS | 7 Python | 4,250 (by hand) |
| `choices` | PASS | 7 Python | 1,282 (survival, by hand; intervals of the shares by other draws) |

`PASS` is about the numbers that were compared. The next part says what stands behind each column that the app shows.

### Shown in the app, but compared with no other program

`scripts/compare_with_r/columns.json` names every column of every table that the app showed on the made-up files, in one of four lists: compared by the quick run (`quick`), compared only by the whole run (`whole`), held only by a stored value (`stored`), or held by nothing (`nowhere`). `compare.py` writes the lists and checks them. The run on every pull request fails when a column is new and stands in none of them, and when one of the first list is gone or no longer compared, so a new column cannot be called compared by writing its name there. The run on a pull request cannot tell whether a name in one of the other lists is true: it prints how many columns it leaves to the whole run, and the whole run checks all four lists. The rows of a table count together, so a column is one kind of number, such as the standard error of a path. What stands after an `@` is the measure that a table is about; `made` is an axis made of axes, which is worked out in two steps.

Of the columns that the made-up files bring up none is left out in silence. Each one is compared, or it holds a stored value, or its reason stands here (`REASONS` in `gate.py`); without one of the three the comparison fails, for a new column too. In `sem`, `pls` and `fairness`, where a report leans on errors, intervals and fit indices that nobody can check by eye, a stored value is not enough. `#` stands for any number in a row that only counts, and a star for the names of a file.

What no file brings up stands in no list. For whole tables a test looks after that: `test_gate.py` reads the scripts of the app and fails when one of them can write a table that was never shown. Three things stay outside. A row or a column that only rare data bring up can be missing, such as the line in the settings of `sem` which says that the slower search was needed (`careful_tests` holds it), or the one in the settings of the ordered model for files with more than 30,000 answers. Each analysis is asked in one or a few ways, so not every setting of the page was tried here on its own (`usual_settings_tests`, `model_settings_tests` and others hold them). And how many people to ask is worked out before there is a file; `planning_tests` holds that against published numbers.

How much stands behind a column differs. It counts as compared when one of its numbers is, in one file at least. Of all numbers that the app showed on these files 711,170 of about 2.3 million are compared one by one; most of the others are more rows of the same kind, such as the scores of each person and the samples of `sem` and `pls` on the other files. In some tables with a row for each person only four people of each file are compared. The samples of `sem` and `pls` are the thinnest part, because repeating them takes minutes: six of the 40 questionnaires do it. For the intervals of `sem` there is less still:

- The smaller model is compared on four files, the wider one on three. On the other two files of the smaller model more than 1% of the 5,000 samples have no solution. The app shows its intervals there and says how many samples it lost, but nothing stands beside them. On the other three files the app itself shows no intervals of the wider model, because too few samples have a solution, or it refuses the model.
- On one of the four files the lost samples leave a room of up to .86 standard errors, so that file alone would not show a fault. On the other three the room is .12 at most, and on one of them .001.

Whether these intervals hold what they promise was tried in another way, see below.

<!-- reasons -->
| Analysis | Column | Why nothing stands beside it |
|---|---|---|
| `sem` | `sem_rounds/round#/*` | The way of the app to the solution, round by round. Every program goes its own way; where it ends is compared: every unknown, every implied covariance and chi-square. |
| `sem` | `sem_settings/slowly/value` | Says only that the app took its slower search, which it needs for some models of few people. |
| `sem` | `sem_settings/*rounds/value` | How many rounds the app allows and how many it took on its own way. |
| `sem` | `sem_unknowns/*/start` | The first guess of the app. No result keeps it; the value at the end is compared. |
| `pls` | `pls_settings/most_rounds/value` | A limit that the app sets itself, printed as it is. |
| `pls` | `pls_settings/tolerance/value` | The point where the app stops, set by itself and printed as it is; the weights at the end and the number of rounds are compared. |
<!-- /reasons -->

## What the comparison found

- **Repaired, and not found by this comparison:** in `pls` the errors of weak arrows were too small, because each repeated sample was turned to agree with the weights of the whole file. The second side used the same rule, so both agreed on every number. The trials with difficult data, which count false arrows, found it. [The rule now, and what changes](plans/2026-12-25-pls-sem.md#the-sign-of-an-axis-in-the-samples-2026-12-28-engine-11). `plspm`, which has a rule of its own, now looks at 500 samples of each of the six files that repeat them. It has to find the same arrows, and the same signs where all loadings of an axis agree, but for 1 in 100. The old rule passes this too. What tells the two apart is one file in `pls_signs_tests`: the error of its weak arrow was .102 and is .232, and `plspm` gives .198.
- **Repaired:** `pls` stopped with an error when every axis had an item with a negative weight, such as a question asked the other way round. No axis then has a score from 0 to 100, and the empty table of these scores broke the result (`pls_signs_tests`).
- **Repaired:** the other ways of an analysis (`shake`). When the main result was clear, a way that could not be calculated was counted as a way with another result. This happened where one person stood alone in a group and the robust errors had no answer. The page now counts it as not calculated.
- **Repaired, and not found by this comparison:** impossible solutions without a word. The covariance model (`sem`, maximum likelihood) did not see axes whose correlations cannot be true together although none of them reaches 1, and the comparison of groups (`fairness`) looked only at its first step for a variance below zero, while the averages come from its third. The numbers agreed with `lavaan` and still do; what was missing is the warning, and with it the rule that nothing is decided from such a solution. [How the two were compared](#does-the-app-see-every-impossible-solution).
- **Repaired before it went in:** the covariance model with a link between two axes side by side could end above the same model without the link, in a file of 16 people. It now also starts where that model ends, and the lower point counts (`two_mediators_tests`). Models without such a link do not take this way.
- **Repaired:** the covariance model (`sem`) said that it has no solution for some models of weak items that have one. Its steps use the curvature that the model expects, and where the real one is far from that they do not come to rest. A slower search that learns the curvature on its way now takes over. One such file, seven items and 200 people, stands in `careful_tests`; `lavaan` gives the same chi-square from five starts. Results that existed keep their numbers.
- **Repaired:** the question whether two axes are apart (Fornell and Larcker, and the correlations between the axes, `sem`) is answered by a model with only the measures, which is fitted beside the one with arrows. That one could end in a solution with a larger chi-square than the model with arrows, although it allows more and so cannot fit worse. It now also starts from the solution of the model with arrows, and the better end counts. On the made-up files this changed the table in two cases, with 28 and 55 people (a correlation of .79 became 1.49, and one of .57 became .82), and no other number.
- **Repaired:** offers in the titles of the questions (`choices`). When the same question was asked twice, the second column got a "(2)" behind its title as the file was opened, and that became a level of its own: "speed: fast (2)" beside "speed: fast". The two are now one level again.
- **Repaired:** the map of two columns (`answer_map`) showed parts of an axis that holds nothing, when two answers had exactly the same shares. They were made of rounding, and are missing now.
- **Repaired:** the covariance model (`sem`) gave no result at all on 5 of the 40 files, all with few people. The repeated samples without a solution were searched for so long that the limit of five minutes passed. The same files now give their result with intervals, and the page says how many samples had no solution.
- **Repaired:** PLS-SEM with fewer people than items showed a chi-square of some hundreds, an NFI and a d_G that were only what rounding leaves. They are missing now.
- **Repaired:** what the samples say of d_G (`pls`, average and limits by chance) came from the logarithm of rounding errors when there are few people, because many samples then hold fewer different people than items. With 14 people and nine items the limit of 95% was 228 beside a d_G of 1.0. Such a sample now counts among the highest, the average is missing, and so is a limit that too many of them reach. d_G itself was right.
- **Repaired:** HTMT (`pls`) could stop the analysis, or show an average and a standard error of many thousands, when the items of an axis had no correlation at all in one of the bootstrap samples. Such a sample now counts among the highest, and the average and the standard error are missing.
- **Repaired:** hidden groups (`profiles`). Only the 12 most promising of 60 starts were followed to the end, so a better split was missed when a group was very small, and often when the questions had a few answers. The search now goes on in further rounds and is settled to more digits. Results that were saved keep their numbers; the same analysis can give other groups when it is run again.
- **Repaired:** omega (`steadiness`) was missing for 15 to 18 of 100 good scales of three items, and its interval for more, because the search gave up. It now ends at the exact solution.
- **Repaired:** the assistant's number check let three kinds of invented numbers pass unmarked (see `crates/ai/src/numbers.rs`).
- **The app was nearer than `lavaan`:** `lavaan` ends its search for a covariance model up to .00004 of a number beside the best point, most of all where two axes go together by more than 1. The other side now follows the search to its end and lets `lavaan` work out errors and tests at that point. In the same case `modindices()` first corrects one covariance and then speaks of another model than the one that was fitted: an arrow that would take 1.5 off the chi-square stood there with 630. Held at the solution, it gives the numbers of the app. For 14 arrows in five files it gives none (`NA`); there the formula of Sörbom is written out by hand, so no package stands behind these.
- **The app was right where a package was not:** `mauchly.test()` and `car` put the number of times where the number of differences belongs (a gap below .00001 in p); `effectsize` stops its search for the ends of an interval too early (eta squared .1511 instead of .1495); `multinom()` stops before the top; `bain` draws its volumes at random and leans to one side (.846 where the exact volume is .784); `mclustBootstrapLRT()` searches once. In each case the other side was worked out from the definition, and what the package says by itself is kept and counted.

### When a result warns about its own assumptions

These notes change no number and choose no other test. A small p alone never raises one, because in a large file everything is significant: what is wrong also has to be large enough to matter. The shares come from 400 made-up files of 30 to 1,000 people for each case. The rules, all counts and what the warnings miss: [when a model does not hold](plans/2026-12-27-when-a-model-does-not-hold.md); `cautions.R` counts them again.

| Warning | Raised when | Files without the fault | Files with a clear fault, 120 people |
|---|---|---|---|
| `uneven_spread` (regression, steps, moderation, "ask") | Koenker's test below .01 and errors by HC3 at least 1.15 times as large | 0 to 1.5%; up to 4.5% where the errors are skewed | 84 to 98% |
| `bent_pair`, `bent_relation` | A square explains 5% more of the result, with p below .01 divided by the number of tests, also with errors by HC3 | 0 to 1.8% | 100% (a U shape) |
| `curve_or_interaction` (moderation) | The interaction is significant, and no longer when both factors may bend | none of 500 real interactions | 94% of 500 curves (200 people) |
| `groups_apart` (covariance analysis) | Less than 40% of two groups lie where both have people | none from 30 people in each group | 81% at two standard deviations (100 in each group) |
| `uneven_arrow`, `bent_arrow` (mediation) | The two rules of the regression, for each arrow | 0 to 3% for all arrows together | 99 to 100% (150 people) |
| `bent_relation` (logistic, ordered answers, choices, counts) | A square makes the model clearly better | 0 to 2% | 94 to 100% (150 people), 17 to 58% with 40 |
| `one_person_turns`, `one_person_pulls` (all of these models) | Somebody stands far from the others, and without this person the test says something else, or the number is clearly different | 0 to 3%; up to 17% with 40 people and very skewed factors, and up to 35% in a mediation with 40 people and skewed errors (19% with 150) | One person 8 standard deviations out, 150 people: 100% in a regression and a mediation, 85% logistic and choices, 40% ordered answers, 9% counts |
| `uneven_by_group` (comparisons) | Welch's error at least 1.15 times as large, and the spreads differ at .05 (Brown and Forsythe) | 0 to 1%; up to 5% where the answers are like income | 73 to 87% where the small group is spread twice as widely (80 or 160 people) |
| `leaning_small_group` (averages) | The difference of the averages leans by more than .3, also without the person farthest out | 0% | 91 to 100% with 10 people against 150 who lean |
| `uneven_pair` (correlation) | The rule of the uneven errors, and it matters for p or makes the error half as large again | 0 to 1%; up to 11% where half give the highest answer | 31, 54 and 72% with 40, 100 and 300 people; by ranks, where it does less harm, at most 3% |
| `one_person_turns`, `one_person_pulls` (Pearson's correlation) | The person is far out, and without them the shown answer turns, or r moves by .10 and by a third of its size or two errors | None to 0.3% for a bell, five answers and means of items; up to 6% for satisfaction with 40 people; 4 to 16% between columns like income | With nobody else related and one person 8 out in both, all files; 5 out, all, all and 26% with 40, 100 and 300 people |
| `changes_by_place` (people inside places) | Lines of their own fit better, and errors that take a place as one piece are at least 1.15 times as large | 0 to 2% | 62 to 94% where the factor differs by .4 (12 or 30 places of 15) |
| `end_of_scale` (moderation, mediation with a moderator) | The interaction is significant, and no longer in a model of ordered answers; a quarter of the people stand at an end | none of the interactions that strengthen; 4 to 16% of those that weaken with 150 people, none with 400 | 71 to 88% of the clear interactions that only the end of the scale makes (150 or 400 people) |
| `arrow_from_weights` (PLS-SEM) | An arrow is significant, and no longer when every item of an axis counts the same (errors by HC3) | 2 and 0% of the true arrows (.4) with good items and 150 or 400 people; 10% with 60 | 26 to 45% of the clear arrows that are not there with good items, 34 to 43% with weak ones |
| `arrow_size_unsure` (PLS-SEM) | By the reliability of the two axes less than .70 of a significant arrow is left | 0 to 2% with good items (.80, .75, .70), 1 to 17% where all have .70, none with strong ones | 82 to 100% with weak items (.60, .50, .40) |
| `item_against` (PLS-SEM) | The other items of the axis contradict an item, although its loading runs along the axis | none with good items, 0 to 5% with weak ones | 44 to 53% where one of three items is about something else, also where it leads the axis |
| `loading_unclear` (PLS-SEM) | An item has a loading against its axis, although it goes along with the other items | 0 to 2% with strong items | It says why, and asks nobody to reverse the item: 2 to 12% with good items, 10 to 44% with weak ones |

### Differences that stay, and why

| Analysis | What | How often | Decision |
|---|---|---|---|
| `profiles` | With 51 people and six questions of five answers each, hardly any two starts end at the same split. The app finds a split whose log-likelihood is .2 below the best one known. | 1 of the 76 fits that were compared | It stays. No groups fit best in this file, and the app says so. |
| `sem`, the model with only its measures | With 15 people for 29 unknowns the discrepancy has several low points, and the app ends in one where chi-square is 1.3 above the lowest known. | 1 of 71 fits | It stays. The lowest point is no answer either: three correlations between axes lie above 1 there, and a variance is negative. The page says that a variance is negative, that the axes are not apart, and that the people are few. |
| `sem`, two axes side by side that are linked | With 10 people for 20 unknowns the fit hardly changes near its lowest point, and the app stops a hundred-thousandth beside it, where no step looks better. Sizes agree to four digits, errors that count the shape of the answers to three. | 181 numbers of 1 of 40 files | It stays. A finer end would move the last digits of saved results. The page says that a variance is negative and that the people are few. |
| `shake`, one indirect relationship | Where 8 or 10 people are left in one way of trying again, a few bootstrap samples are regressions with no single answer. The app tells most of them from the others, and counts the rest. | Four ends of one way in one file of 24 people, in two requests; the largest moves by 2.7% of the width of its interval | It stays. The repair would move saved intervals of the mediation page, which draws its samples in the same way. No conclusion changes, here or in 1,320 made-up files of 8 to 50 people, and none of those with 20 people or more had such a sample. |

How often the search of `sem` misses was counted apart from these files (`later_trials.R`, `search`): 3,200 made-up files of 28, 55, 100 and 200 people, three axes of two or three items with loadings of .5 or .75, with and without arrows. Each was also searched from 12 other places. The app gave no answer to 535, and for 3 of these another start found one. It ended above the lowest known point in 13, of which 7 had a lowest point that is a possible answer (no negative variance, no correlation above 1). Of the 1,600 files with 100 or 200 people these were 95, 2 and 2. Before the slower search it gave no answer to 583, and 12 of them had one.

The comparison counts these numbers by themselves and never as agreement, and it fails when one of them is gone and still stands in the list.

## Where the app differs from R on purpose

| Analysis | The app | R package | Why |
|---|---|---|---|
| `waiting` | The median is the first time when half or fewer are left | `survival` takes the middle when exactly half are left for a while | SPSS |
| `many_answers`, ordered | Standard errors from the expected information | `ordinal` uses the observed one | SPSS (PLUM); compared with the expected one worked out apart |
| `sem` | Chi-square with n − 1, covariances with n | `lavaan` uses n for both unless told otherwise | AMOS; compared with `likelihood = "wishart"`, and what could be added with its chi-square put on n − 1 |
| `sem`, interval of the scaled RMSEA | Comes from the scaled chi-square with the degrees of freedom of the model | `lavaan` takes the plain chi-square and multiplies the degrees of freedom | As the robust interval of `lavaan` itself does |
| `sem`, answers as an order | Standard errors that also count how the slopes of the model move | `lavaan` before 0.7-3, and Mplus, leave that out | Their intervals hold the true value more often ([counted](plans/2026-12-26-ordered-answers.md#which-errors)). `lavaan` since 0.7-3 does the same; the older one of the comparison is given these errors from its own table of second slopes |
| `sem` and `pls`, test of the normal shape | The spread divides by n | `nortest` divides by n − 1 | SmartPLS, and as every spread on these pages |
| `find_factors`, oblimin | Stops when a round gains less than .0001 | `GPArotation` goes on to the very top | SPSS; the loadings and correlations lie within .01 of the top |
| `mixed_design` | Huynh and Feldt's epsilon ends at 1 | `car` shows it above 1 | SPSS; the p-values are the same |
| `cause_map` | A missing cause takes one more degree of freedom from the interval | `sensemakr` leaves that out of the ends | Cinelli and Hazlett (2020) |
| `choices` | t and F with the number of people behind them | `survival` uses the normal and the chi-square curve | With few people those say too much, see below |
| `find_factors`, principal axis | Stops when the shares change by less than .001 | `psych` goes on longer | SPSS; compared with a loop of its own |
| `weighted` | People without an answer count as a part of the sample that is not looked at | a plain `svydesign` drops them | Lumley (2010); compared with `subset()` |
| `compare_groups` | The interval of eta squared divides by the number of people | `effectsize` divides by the degrees of freedom | Steiger (2004) |
| `counts` | The spread counts as one more number that was estimated | `glm.nb` leaves it out | The fit measures would favour this model too much |
| `pls`, prediction against the average | The spread is taken over the errors of all ten divisions | a paired test on the average error of each person says a little less or more | SmartPLS |
| `theories` | What stays unexplained is divided by the degrees of freedom; volumes are worked out | `bain` divides by the number of people and draws at random | As in every regression of the app; compared with exact volumes from `mvtnorm` |
| `test_items` | A question that everybody has right stays one of the questions | `psych` and SPSS take it out | The reliability belongs to the test that was given |
| `shake`, a regression | When nobody stays of the group that the others are compared with, this way is not calculated | `lm` takes the next group instead | The number would answer another question for the groups. In a mediation the groups are only held equal, so there the next group is taken as in `lm` |
| `shake`, a mediation | The Monte Carlo interval comes from 100,000 draws | a million draws by `mvtnorm` | The two may differ by five times what chance gives, worked out for every end |

`CONVENTIONS` in `gate.py` names the numbers that each rule applies to, and every run counts them.

## Do the intervals of the covariance model hold what they promise?

The 95% intervals of `sem` come from repeated samples, and a sample without a solution is left out. That could make them too narrow, so it was tried: 1,280 made-up files from models that are known (30 to 400 people, strong to weak items, two or three for each axis), each through the app's own script with 600 samples. 1,183 gave intervals, 52 gave a result without intervals because more than half of the samples had no solution, 44 had no solution at all, and 1 could not be identified. `scripts/compare_with_r/intervals.R` repeats it (some hours).

Share of intervals that hold the true number, with its standard error:

| Samples without a solution | Files | Arrows | Loadings | Between axes | R² |
|---|---|---|---|---|---|
| None | 410 | .957 (.007) | .952 (.004) | .961 (.010) | .927 (.013) |
| Up to 1% | 170 | .959 (.012) | .957 (.006) | .976 (.012) | .959 (.015) |
| 1 to 2.5% | 81 | .969 (.013) | .964 (.008) | 1.000 (.000) | 1.000 (.000) |
| 2.5 to 5% | 102 | .941 (.016) | .961 (.007) | .951 (.021) | .931 (.025) |
| 5 to 10% | 108 | .986 (.008) | .961 (.007) | .972 (.016) | .981 (.013) |
| 10 to 20% | 123 | .972 (.010) | .970 (.007) | .967 (.016) | 1.000 (.000) |
| 20 to 30% | 99 | .980 (.010) | .962 (.008) | .919 (.028) | 1.000 (.000) |
| 30 to 50% | 90 | .983 (.010) | .961 (.010) | .956 (.022) | 1.000 (.000) |

So the intervals hold: with many lost samples they are, if anything, a little too wide. This is true for answers from a normal distribution and a model that is right. It says nothing about a wrong model. From 2.5% on, the page says how many samples were lost and that the interval is less sure; whether such intervals should disappear is the owner's decision, and this table gives no reason for it.

## Do the intervals of the effect sizes hold what they promise?

In `pls`, `regression` and `find_factors` a person can choose the mean of a column in the place of its missing answers. `fill_means_tests` holds every number against a file in which those means stand already. It is never the default, the result says how many answers were filled, and it warns above 5% of a column.

Every effect size of the tests has an interval, of 95% unless the person sets another level (`usual_settings_tests`, `level_everywhere_tests`). For the rank tests no one formula is agreed on, so the choice was made by counting: 2,000 made-up files for each of 81 cases, most of them answers from 1 to 5 with many ties, from 10 people upwards. `scripts/compare_with_r/effect_intervals.R` repeats it (some minutes).

| Effect size | How the interval is worked out | Share of intervals that hold the truth, lowest and highest case |
|---|---|---|
| Rank-biserial correlation, two groups | Brunner and Munzel's spread in Wilson's interval; Newcombe's fifth method when the groups do not overlap | .935 to .976 |
| Rank-biserial correlation, the same people twice | What leaving out one person changes, in Wilson's interval | .958 to .988 |
| Epsilon squared | Noncentral F on the ranks | .932 to .977 |
| Kendall's W | The wider of noncentral F on the ranks and what leaving out one person changes | .927 to .979 |
| Cramér's V | Noncentral chi-square | .919 to .999 |
| Partial eta squared, the same people several times | Noncentral F with Greenhouse and Geisser's correction | .950 to .980 |

- `effectsize` puts another interval beside the rank-biserial correlations. It takes the spread that the ranks have when nothing differs, and on the same kinds of files it held the truth in 67 to 96 of 100 files for two groups and, for a strong change of the same people, in as few as 4 of 100. So the app does not follow it.
- Partial eta squared of a two-way design uses the noncentral F, and d of a change the noncentral t, as `compare_groups` does. Without equal spreads there is no interval of partial eta squared (robust errors).
- When the groups are even more alike than chance makes them, the noncentral rule ends at [0, 0]. That would read as proof, so the app shows no interval and says why. The one-way eta squared of `compare_groups`, `outcomes` and `published` is calculated and saved by the rule as it is, and the page, the chapter and the saved files show no interval there either (`emptyInterval.ts`).
- The intervals of a mixed design are not in `compare.py`; `effect_interval_tests.rs` holds the d of a change against `compare_groups` on the change itself.

## How often are the later analyses right?

Agreement with a package does not say that a method is right with few people. So the nine analyses that came last (`theories`, `cause_map`, `preferences`, `choices`, `must_have`, `recipes`, `trend_change`, `profiles` and the model on published studies) were read once more against their papers, and those whose answer rests on an approximation were tried on made-up data whose truth is known: 1,000 files for each case with `scripts/compare_with_r/later_trials.R`, and 200 for the hidden groups. A test should find something that is not there in 5 of 100 files, and an interval should hold the truth in 95.

| What | Counted | Result |
|---|---|---|
| `choices`: a level, and a whole part | Found although it moves nobody; 10 to 50 people | 3 to 6 and 4 to 6 of 100. **Repaired:** with the normal and the chi-square curve it was up to 10 and 13 of 100 with 10 to 15 people |
| `preferences`: strengths from ranks | Interval holds the truth; 10 to 100 people | 95 to 98 of 100 |
| `preferences`: are all options equal? | Found although they are; 8 to 100 people | 2 to 5 of 100. **Repaired:** the analysis stopped without a result when a few people agreed on nearly everything; now only this test is left out |
| Model on published studies, whose true correlations are the same | Arrows held; a right model rejected; 4 to 20 studies | 95 to 96; 3 to 4 of 100 |
| The same, when the true correlations differ by .1 | 4, 6, 10 and 20 studies | 80, 86, 90 and 92; 25, 16, 10 and 8 of 100. This is the method as published, so the numbers stay. **New:** the page warns below 20 studies when they differ |
| `trend_change`: slope after the change, and the last period | Found although nothing changed; 12 to 50 periods | 4 to 7 of 100 |
| `trend_change`: the jump | The same | 6 of 100 without memory between the periods, 8 to 10 with it in 12 to 20 periods, 6 in 50 |
| `profiles`: one hidden group more | Found although it is not there; 150 to 200 people | 3 of 100 without any group, 6 with answers on a scale of 1 to 5, and 6 for a third group beside two real ones |
| `profiles`: another column | Differs between groups although it has nothing to do with them; groups 1.5 and 2.5 apart | 13 and 8 of 100 with 60 people, 10 and 7 with 100, 6 and 7 with 200, 8 and 6 with 400 |
| `theories`: errors of the standardised slopes | The formula against a numerical delta method; interval holds the truth | The same to 11 digits; 89 of 100 with 15 people, 92 with 30, 94 with 100 |

## Does the app see every impossible solution?

A solution can fit well and still hold numbers that cannot be right together: a variance below zero, a correlation of 1 or more, or correlations that are each below 1 and cannot all be true. `lavaan` tests this after every fit. `scripts/compare_with_r/impossible.R` makes 150 files of 60 to 150 people near that border and keeps what `lavaan` says; `impossible.py` asks the app about the same files. Five covariance models (only measures, all arrows, fewer arrows, three tied errors, an axis made of axes) and the four steps of the comparison of groups:

| | Judgements |
|---|---|
| The app and `lavaan` say the same | 1,503 |
| They differ | 0 |
| Only one of the two found a solution, or neither did, so nothing could be compared | 14 |

`lavaan` calls a smallest eigenvalue below -1.8e-12 impossible, however near its search came to the best point. The app takes -1e-7, because its own search ends within 3e-8 standard errors of that point (within 1e-5 in the few cases where no step goes further) and the sign of a smaller number means nothing. In these files the value nearest to zero is .0001, so no judgement hangs on the difference. The run used 60 bootstrap samples for each result instead of 5,000: they are not part of the solution that is judged. Four solutions with a warning, from these files and one more, and a sound one near the border stand in `impossible_solution_tests`.

## Does the bootstrap interval of the ICC hold what it promises?

The table of the intraclass correlation has two 95% intervals: the one from the F distribution (McGraw and Wong, 1996), which SPSS also prints, and a percentile bootstrap of whole rows with 5,000 samples. `scripts/compare_with_r/icc_intervals.R` counts how often each holds the truth: 1,000 made-up files for each of 64 cases, with 2 or 4 raters and an ICC of about .3 or .8, for one rater (some minutes). Lowest and highest case:

| Marks | Rows | Same mark, from F | Same mark, bootstrap | Same order, from F | Same order, bootstrap |
|---|---|---|---|---|---|
| Normal, or answers 1 to 5 | 10 and 20 | .952 to .978 | .841 to .925 | .937 to .968 | .872 to .932 |
| | 30 | .952 to .988 | .917 to .940 | .939 to .960 | .916 to .938 |
| | 100 | .944 to .999 | .930 to .951 | .938 to .961 | .930 to .954 |
| Skewed, or with far values | 10 and 20 | .835 to .963 | .691 to .905 | .799 to .943 | .765 to .925 |
| | 30 | .852 to .952 | .816 to .914 | .781 to .930 | .834 to .914 |
| | 100 | .880 to .986 | .862 to .952 | .757 to .924 | .874 to .949 |

- The two answer different questions for the same mark. The bootstrap keeps the raters as they are, as the made-up files do; the interval from F also allows for other raters, so here it holds the truth more often than it promises and can be much wider. The page says so.
- With fewer than 30 rows the bootstrap interval is too narrow, so the page says that the first interval is the safer one.
- With 100 rows of skewed marks the bootstrap holds better for the order, where the interval from F can miss the truth in 1 of 4 files. That is what it is for.
- A corrected bootstrap (BCa) was tried on a smaller number of files. It helped with skewed marks but not with few rows of ordinary ones, so the app keeps the percentile interval that it uses everywhere else.

**Where the first interval turns round:** its lower end for one judge can fall below -1/(k - 1), the lowest value that the agreement of k judges can have. The one for the average then lands above 1 (23.76 to .91 in a file of six rows). It happens with weak agreement in very few rows: in 0 to 41 of 100 made-up files of five rows, 0 to 4 of ten rows, and none of thirty, with 2 to 6 judges. It is most common with two judges who are equally strict and agree on nothing. It also happens in larger files whose judges contradict each other, as when one used the scale the other way round. `psych` uses the same rule. The numbers are saved as they come. With two judges who turn the scale, R can also give no ends at all. The page and the saved files show neither F interval of the same mark there and say why. The questions of a committee leave them out. All of them leave out an average above 1 (`agreementInterval.ts`). The check of a finished thesis does not confirm these numbers either. The bootstrap interval is judged by itself: it is left out only where its own lower end falls below the limit (-1.118 in one file of twelve rows). `scripts/compare_with_r/icc_turned.R` counts it.

## Limits that are known

- **Hidden groups that lie close together:** a difference in another column is found a little too often, and with fewer than 200 people clearly too often (see above). The page says below 500 people that the file is small for this analysis.
- **A jump in a short series** whose periods remember each other is found a little too often (see above).

- **Answers from 1 to 5 are taken for numbers** in `sem`, `fairness` and `pls`, and the page says so. With five answers loadings come out about 5% too low, with four 8%, with three 11%, with two 20%; the arrows between axes stay nearly right. The engine can also fit `sem` to the answers as an order (WLSMV), as a choice (`details.ordered`), which the page offers in the settings of the model. How often it is right, and with how many people, is in `docs/plans/2026-12-26-ordered-answers.md`.
- **Eta squared beside [0, 0]:** when the groups differ so little that fewer than 2.5% of studies without any difference would show less, both ends of the interval of eta squared are 0 by its definition (Steiger, 2004), and the value itself, such as .001, lies outside. The numbers of `compare_groups`, `outcomes` and `published` keep these ends, so nothing that was saved changes, but no page shows them: like the partial eta squared of the other analyses, it stands without an interval and with the reason.
- **Rows that belong together** (two people of one family, a mother and her children) are found when the column repeats in small groups. Whole schools or classes stay unnoticed, and a number that starts again in each group can look like a pair, so the sentence says "if".
- **The same analysis for each group apart** gives to the last digit what a file with only that group gives (`apart_tests.rs`, ten analyses, `sem` and `pls` on one group). It is not offered where a row is a pair of people.
- **Rows that stand there twice** are said at the result when they are equal in every column that could tell people apart (`repeated_rows_tests.rs`). In 73 kinds of files without copies that was wrong in 0.1% at most, but in 4.7% of files of 40 rows with nothing but a mark and its grade; on short scales alone copies stay unnoticed. The counts are in `docs/plans/2026-12-29-rows-that-stand-there-twice.md`.

## What happens when an analysis cannot be done

On the made-up files the app refused with a reason, and never gave a number, in these cases: a group that is empty in a two-way table, a group too small for a model, an outcome that a factor separates perfectly, robust errors that do not exist, factors that do not fit, an axis with a negative variance, and a model without a solution. `hard_files_tests.rs` holds difficult files, and ten damaged ones (a factor twice or nearly twice, a column without spread, an outcome that is a factor, a second time that is the first, a group of one person, one item four times, an item without spread, four people). Each stands before those of eight common analyses that it touches, 31 pairs in all: the analysis gives the expected reason, or its main number and no chance, correlation, share or interval that cannot be. The comparison of groups, correlation, regression and the two-way analysis give the same chances for the outcome a thousand million times larger and moved up, and as many times smaller. `interrupted_tests.rs` holds an R that is stopped, silent or out of disk space.

## `BLOCKED`: needs something that is not here

| What | Needs |
|---|---|
| The same analysis in SPSS and AMOS themselves | A licence. The trial file for SPSS is made by `scripts/make_spss_trial.py` |
| Files that the app saves for SPSS, opened in SPSS itself | A licence. The commands and the files are in [`tests/data/files`](../src-tauri/crates/core/tests/data/files/README.md); what PSPP and R say of them is in [Files in and out](FILES-IN-AND-OUT.md) |
| The numbers of a real thesis | The files of the researcher, on their own computer. Nothing real belongs in this repository |
