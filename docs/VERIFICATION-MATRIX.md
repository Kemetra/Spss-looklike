# Verification matrix of the analyses

Every analysis that a person can choose, what its numbers were compared with, and what was not tried. The status says that the comparison passed on 2026-12-26; it says nothing about SPSS or AMOS as programs, because neither was run for this project. "Printed output" is output that others published.

Two kinds of comparison stand behind each row:

- **Stored values**: 599 numbers in `resources/checks/checks.json`. The app calculates them again on the page "How we checked the numbers" and in `number_checks_tests.rs`, and `scripts/reference_values.py` works out the Python ones without the app.
- **Made-up files**: 105 files. 40 are questionnaires of 24 to 320 rows with gaps, uneven groups, ties, rounding and few answers per group; 64 have other shapes (tests with right answers, axes with a turned question, axes made of axes, ranks, pairs, offers, periods, two people of one branch); one holds published studies. The app and another program got the same file, and 123,469 numbers of the app agree with the other side. The app itself uses none of these programs.

**How close is close?** Where both sides work out the same formula, the two may differ by a hundred-millionth of the number (p-values by a ten-millionth). Where a package searches step by step, by a hundred-thousandth, and by a ten-thousandth at most. Signs count. 172 numbers hang on random draws that are not the app's; for these the room is four standard errors of the difference, and the table says which they are. Everywhere else in the table where chance takes part, the other side repeats the app's draws with the seed that stands beside the result, so the numbers have to be equal.

**How to repeat it.** `scripts/compare_with_r/compare.py quick WORK` takes one file of every shape and one to two minutes; use it after any change to the numbers. `all` takes every file and more than an hour. Both end with an error when a number is wrong, missing on one or both sides, turned round, not asked for, or read from another file; `expected.json` says what has to be there, `gate.py` holds the rules, and `test_gate.py` plants an error of each kind and sees it found. The first lines of `compare.py` name the packages. It is not part of CI, because the packages are not installed there.

**The 105 files were not made in one go.** While differences were being worked through, the other side was repeated for single analyses in 11 files, and only one file ran again with the last build of the app. The check at the end covers all 105 files, but one complete run with a single build is still `NOT RUN`.

"By hand" in the last column means that the published rule was written out once more, mostly the slow way, without a line of the app: every place where a line may bend is tried, and hidden people really are left out.

| Analysis | Status | Stored values, or the test that holds them | Numbers on made-up files (compared with) |
|---|---|---|---|
| `descriptives` | PASS | 5 printed SPSS or PROCESS output, 9 Python | 640 (stats, psych) |
| `compare_groups` | PASS | 2 NIST, 12 printed SPSS or PROCESS output, 19 Python | 8,783 (stats, car, coin, effectsize) |
| `correlation` | PASS | 2 printed SPSS or PROCESS output, 6 Python | 4,320 (stats, psych) |
| `regression` | PASS | 10 NIST, 1 printed SPSS or PROCESS output, 13 Python | 7,420 (stats, sandwich, car, effectsize) |
| `reliability` | PASS | 3 Python | 1,880 (psych) |
| `item_table` | PASS | `r_code_tests`: `a_prepared_questionnaire` | 1,624 (by hand) |
| `mediation` | PASS | 23 printed SPSS or PROCESS output, 5 Python | 4,280 (stats, sandwich) |
| `moderation` | PASS | 10 Python | 2,440 (stats, sandwich) |
| `pls` | PASS | 18 Python | 19,371 (plspm, run twice where axes are made of axes; samples, hidden people and groups by hand, same draws) |
| `sem` | PASS | 19 printed AMOS output, 21 Python | 3,448 (lavaan, semTools) |
| `fairness` | PASS | 21 Python | 81 (lavaan) |
| `theories` | PASS | 6 Python | 2,564 (mvtnorm, bain) |
| `repeated` | PASS | 12 printed SPSS or PROCESS output, 17 Python | 8,309 (stats, car, effectsize, coin) |
| `association` | PASS | 5 printed SPSS or PROCESS output, 3 Python | 3,412 (stats, vcd) |
| `cause_map` | PASS | 6 Python | 160 (stats) |
| `agreement` | PASS | 7 Python | 240 (stats) |
| `importance` | PASS | 5 Python | 320 (stats) |
| `turning` | PASS | 5 Python | 1,008 (stats, by hand) |
| `answer_signs` | PASS | `six_questions_tests`: `signs_of_not_reading_name_the_rows_of_the_file` | 76 (by hand) |
| `published` | PASS | `survey_tests`: `thirteen_trials_give_the_numbers_of_metafor`; `stronger_tests`: `a_model_on_published_tables` | 835 (metafor) |
| `ask` | PASS | `data_analysis_tests`: `a_question_about_a_regression_matches_statsmodels` | 546 (stats, emmeans) |
| `prediction` | PASS | 6 Python | 504 (by hand, same draws) |
| `shake` | PASS | 17 Python | 4,043 (stats, sandwich, lmtest) |
| `logistic` | PASS | 12 printed SPSS or PROCESS output, 9 Python | 2,168 (stats, pROC) |
| `factorial` | PASS | 16 printed SPSS or PROCESS output, 7 Python | 6,682 (car, emmeans) |
| `find_factors` | PASS | 8 printed SPSS or PROCESS output, 10 Python | 184 (psych, own loop) |
| `raters` | PASS | 3 printed SPSS or PROCESS output, 16 Python | 2,452 (psych) |
| `outcomes` | PASS | 6 Python | 1,920 (stats, effectsize) |
| `checkup` | PASS | 8 Python | 280 (stats) |
| `nested` | PASS | 7 Python | 1,480 (lme4, lmerTest, performance) |
| `growth` | PASS | 7 Python | 320 (lme4) |
| `readers` | PASS | 6 Python | 1,240 (psych) |
| `missing_answers` | PASS | 7 Python | 96 (stats) |
| `profiles` | PASS | 7 Python | 3,053 (mclust, poLCA, by hand; one chance value by other draws) |
| `steadiness` | PASS | 11 Python | 199 (psych, lavaan) |
| `mixed_design` | PASS | 10 Python | 114 (car) |
| `blocks` | PASS | 4 Python | 4,120 (stats, car) |
| `partial` | PASS | 4 Python | 80 (stats) |
| `known_number` | PASS | 3 printed SPSS or PROCESS output, 8 Python | 1,120 (stats, effectsize) |
| `many_choices` | PASS | 5 Python | 2,402 (stats, by hand) |
| `many_answers` | PASS | 34 printed SPSS or PROCESS output, 6 Python | 3,840 (ordinal, nnet) |
| `counts` | PASS | 19 Python | 1,560 (MASS) |
| `waiting` | PASS | 15 Python | 1,398 (survival) |
| `weighted` | PASS | 11 Python | 402 (survey) |
| `test_items` | PASS | 7 Python | 3,734 (psych, by hand) |
| `preferences` | PASS | 11 Python | 1,835 (survival, by hand) |
| `answer_map` | PASS | 6 Python | 80 (MASS) |
| `trend_change` | PASS | 5 Python | 328 (nlme, numDeriv) |
| `clusters` | PASS | 4 Python | 1,007 (cluster; clouds by other draws) |
| `must_have` | PASS | 5 Python | 983 (by hand, same draws) |
| `recipes` | PASS | 7 Python | 3,382 (by hand) |
| `choices` | PASS | 7 Python | 706 (survival; intervals of the shares by other draws) |

`PASS` is about the numbers that were compared. The next table names those that were not.

### Shown in the app, but compared with no other program: `NOT RUN`

At least one column of each of these tables has no stored value and no counterpart on the made-up files; the other columns may have one. Most are a plain count, an average, or a number that follows from one that was compared (the odds ratio beside its coefficient). The ones that would be worth a comparison of their own: the modification indices and robust errors of `sem`, the loadings after rotation of `find_factors`, the pairs of `mixed_design`, the filled answers of `missing_answers`, and the steps of `fairness`.

<!-- gap -->
| Analysis | Tables with such a column | Names |
|---|---|---|
| `agreement` | 5 of 5 | `agreement_groups`, `agreement_lines`, `agreement_model`, `agreement_tests`, `surface` |
| `answer_map` | 4 of 4 | `crossmap_axes`, `crossmap_columns`, `crossmap_rows`, `crossmap_test` |
| `answer_signs` | 1 of 2 | `signed_people` |
| `blocks` | 1 of 4 | `block_steps` |
| `cause_map` | 4 of 4 | `hidden_cause`, `hidden_limit`, `map_effect`, `overturn` |
| `checkup` | 5 of 5 | `assumption_checks`, `error_shape`, `people_counts`, `pulling_people`, `without_one` |
| `clusters` | 1 of 4 | `cluster_check` |
| `compare_groups` | 3 of 14 | `group_ranges`, `group_stats`, `welch_anova` |
| `counts` | 5 of 7 | `count_coefficients`, `count_model`, `count_result`, `count_scenes`, `count_spread` |
| `descriptives` | 3 of 5 | `frequencies`, `normality`, `statistics` |
| `factorial` | 3 of 8 | `cell_stats`, `simple_effects`, `slopes_check` |
| `fairness` | 7 of 7 | `fair_changes`, `fair_groups`, `fair_items_intercepts`, `fair_items_loadings`, `fair_loadings`, `fair_means`, `fair_steps` |
| `find_factors` | 6 of 6 | `factor_correlations`, `factor_items`, `factor_loadings`, `factor_structure`, `factor_variance`, `kmo` |
| `growth` | 8 of 8 | `growth_coefficients`, `growth_line`, `growth_lines`, `growth_link`, `growth_means`, `growth_people`, `growth_spread`, `growth_up` |
| `importance` | 2 of 3 | `importance`, `importance_gap` |
| `known_number` | 1 of 2 | `known_tests` |
| `logistic` | 5 of 9 | `auc`, `chances`, `hosmer`, `hosmer_groups`, `logit_counts` |
| `many_answers` | 4 of 10 | `answer_chances`, `answer_limits`, `ordered_coefficients`, `same_slopes` |
| `mediation` | 1 of 4 | `indirect` |
| `missing_answers` | 7 of 7 | `little`, `missing_coefficients`, `missing_columns`, `missing_filled`, `missing_left_out`, `missing_model`, `missing_people` |
| `mixed_design` | 7 of 7 | `mixed_changes`, `mixed_differences`, `mixed_gaps`, `mixed_levene`, `mixed_mauchly`, `mixed_stats`, `mixed_tests` |
| `moderation` | 2 of 6 | `lines`, `regions` |
| `must_have` | 6 of 6 | `must_cells`, `must_edges`, `must_effects`, `must_levels`, `must_line`, `must_steps` |
| `nested` | 3 of 6 | `nested_model`, `nested_ordinary`, `place_share` |
| `partial` | 1 of 1 | `partial_pairs` |
| `pls` | 54 of 78 | `pls_answers`, `pls_answers_100`, `pls_answers_standard`, `pls_axis_levels`, `pls_fit_boot`, `pls_group_paths`, `pls_group_sizes`, `pls_htmt_boot`, `pls_indirect_boot`, `pls_item_importance`, `pls_item_left`, `pls_item_left_joined`, `pls_item_left_seen`, `pls_item_levels`, `pls_item_vif_boot`, `pls_items_covariance`, `pls_items_estimated`, `pls_items_joined`, `pls_items_saturated`, `pls_items_seen`, `pls_joined`, `pls_joined_boot`, `pls_least`, `pls_loadings_boot`, `pls_paths_100`, `pls_paths_boot`, `pls_predict_axes_given`, `pls_predict_axes_left`, `pls_predict_axes_left_seen`, `pls_predict_axes_seen`, `pls_predict_axes_spread`, `pls_predict_items`, `pls_predict_items_left`, `pls_predict_items_left_seen`, `pls_predict_items_seen`, `pls_predict_items_spread`, `pls_quality`, `pls_result_left`, `pls_result_left_joined`, `pls_result_left_seen`, `pls_rounds`, `pls_scores`, `pls_scores_100`, `pls_scores_seen`, `pls_settings`, `pls_spread`, `pls_total_100`, `pls_total_boot`, `pls_total_indirect`, `pls_total_indirect_boot`, `pls_total_spread`, `pls_vif_boot`, `pls_weights_boot`, `pls_weights_spread` |
| `prediction` | 1 of 3 | `prediction_groups` |
| `profiles` | 3 of 9 | `profile_fit`, `profile_test`, `profile_z` |
| `published` | 6 of 6 | `meta_common`, `meta_model`, `meta_small`, `meta_spread`, `meta_studies`, `meta_without` |
| `raters` | 3 of 6 | `disputed_rows`, `judge_table`, `kappa` |
| `recipes` | 2 of 9 | `recipe_parts`, `recipe_sets` |
| `regression` | 1 of 5 | `coefficients` |
| `repeated` | 1 of 14 | `repeated_mauchly` |
| `sem` | 43 of 45 | `fornell_larcker`, `htmt`, `sem_add_errors`, `sem_add_loadings`, `sem_all_errors`, `sem_all_loadings`, `sem_all_paths`, `sem_answers`, `sem_axes_covariance`, `sem_axes_joined`, `sem_axes_robust`, `sem_errors_covariance`, `sem_errors_robust`, `sem_fit_all`, `sem_indirect`, `sem_items_covariance`, `sem_items_given`, `sem_items_given_joined`, `sem_items_joined`, `sem_items_seen`, `sem_left`, `sem_left_joined`, `sem_loadings`, `sem_loadings_robust`, `sem_mardia`, `sem_measurement`, `sem_normality`, `sem_parts`, `sem_paths`, `sem_paths_robust`, `sem_quality`, `sem_quality_two`, `sem_r2`, `sem_rounds`, `sem_scores_bartlett`, `sem_scores_berge`, `sem_scores_thurstone`, `sem_settings`, `sem_test`, `sem_total`, `sem_total_indirect`, `sem_unknowns`, `sem_variances` |
| `shake` | 2 of 2 | `shake`, `shake_choices` |
| `steadiness` | 2 of 4 | `halves`, `omega` |
| `theories` | 3 of 5 | `theory_factors`, `theory_prior`, `theory_ratio` |
| `trend_change` | 1 of 4 | `trend_points` |
| `turning` | 1 of 4 | `lines` |
| `waiting` | 4 of 7 | `same_hazards`, `waiting_curve`, `waiting_people`, `waiting_shares` |
| `weighted` | 5 of 5 | `weight_summary`, `weighted_gaps`, `weighted_groups`, `weighted_means`, `weighted_tests` |
<!-- /gap -->

## What the comparison found

- **Repaired:** the covariance model (`sem`) gave no result at all on 5 of the 40 files, all with few people. The repeated samples without a solution were searched for so long that the limit of five minutes passed. The same files now give their result with intervals, and the page says how many samples had no solution.
- **Repaired:** PLS-SEM with fewer people than items showed a chi-square of some hundreds, an NFI and a d_G that were only what rounding leaves. They are missing now.
- **Repaired:** the assistant's number check let three kinds of invented numbers pass unmarked (see `crates/ai/src/numbers.rs`).
- **The app was right where a package was not:** `mauchly.test()` and `car` put the number of times where the number of differences belongs (a gap below .00001 in p); `effectsize` stops its search for the ends of an interval too early (eta squared .1511 instead of .1495); `multinom()` stops before the top; `bain` draws its volumes at random and leans to one side (.846 where the exact volume is .784); `mclustBootstrapLRT()` searches once. In each case the other side was worked out from the definition, and what the package says by itself is kept and counted.

### Differences that wait for a decision

| Analysis | What | How often |
|---|---|---|
| `profiles` | Of 60 starts only the 12 most promising are followed to the end. A split with a slightly higher likelihood can be missed when one of its groups has one or two people. In these files no groups fit best, and the app says so. More starts would change numbers that are already in theses, so it was not changed. | 4 of the 76 fits that were compared |
| `profiles` | The search ends when the fit rises by less than a billionth. Where groups overlap the fourth digit can still move then (14.315% instead of 14.321%). | 1 file |

The comparison counts these numbers by themselves and never as agreement, and it fails when one of them is gone and still stands in the list.

## Where the app differs from R on purpose

| Analysis | The app | R package | Why |
|---|---|---|---|
| `waiting` | The median is the first time when half or fewer are left | `survival` takes the middle when exactly half are left for a while | SPSS |
| `many_answers`, ordered | Standard errors from the expected information | `ordinal` uses the observed one | SPSS (PLUM); compared with the expected one worked out apart |
| `sem` | Chi-square with n − 1 | `lavaan` uses n unless told otherwise | AMOS; compared with `likelihood = "wishart"` |
| `sem`, variances | Divided by the number of people | `lavaan` divides by one fewer when it is told to count like AMOS | AMOS; compared after taking that out |
| `find_factors`, principal axis | Stops when the shares change by less than .001 | `psych` goes on longer | SPSS; compared with a loop of its own |
| `weighted` | People without an answer count as a part of the sample that is not looked at | a plain `svydesign` drops them | Lumley (2010); compared with `subset()` |
| `compare_groups` | The interval of eta squared divides by the number of people | `effectsize` divides by the degrees of freedom | Steiger (2004) |
| `counts` | The spread counts as one more number that was estimated | `glm.nb` leaves it out | The fit measures would favour this model too much |
| `pls`, prediction against the average | The spread is taken over the errors of all ten divisions | a paired test on the average error of each person says a little less or more | SmartPLS |
| `theories` | What stays unexplained is divided by the degrees of freedom; volumes are worked out | `bain` divides by the number of people and draws at random | As in every regression of the app; compared with exact volumes from `mvtnorm` |
| `test_items` | A question that everybody has right stays one of the questions | `psych` and SPSS take it out | The reliability belongs to the test that was given |
| `shake` | When nobody stays of the group that the others are compared with, this way is not calculated | `lm` takes the next group instead | The number would answer another question for the groups |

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

## Limits that are known

- **Answers from 1 to 5 are taken for numbers** in `sem`, `fairness` and `pls`, and the page says so. With five answers loadings come out about 5% too low, with four 8%, with three 11%, with two 20%; the arrows between axes stay nearly right. What another method would need is in `docs/plans/2026-12-26-ordered-answers.md`.
- **Rows that belong together** (two people of one branch, a manager and the employees) are found when the column repeats in small groups. Whole schools or classes stay unnoticed, and a number that starts again in each group can look like a pair, so the sentence says "if".
- **The same analysis for each group apart** gives to the last digit what a file with only that group gives (`apart_tests.rs`, ten analyses, `sem` and `pls` on one group). It is not offered where a row is a pair of people.

- **An axis that is made of axes** (a second-order factor) is in `sem` and `pls`. In `sem`, eight files with two to four axes in it, alone and between two others, agree with `lavaan` in loadings, errors, fit and arrows; `axis_of_axes_tests.rs` keeps one of them. With three axes and nothing else such a model fits exactly as well as the axes alone, and the page says that the fit is no evidence for it. Two axes alone are refused before the run. `pls` works in two stages (the disjoint way of Sarstedt and others, 2019: first the axes that have items, then their scores in place of the items), and does so again in every sample. The same eight files agree with `plspm` run twice, with the axes as sides of one thing and, in four files, as the things that make it up. Not calculated for such a model: prediction, the map of what matters, two groups (the form says so before the run), and the samples of the fit. `fairness` refuses axes of axes with a reason.

## What happens when an analysis cannot be done

On the made-up files the app refused with a reason, and never gave a number, in these cases: a group that is empty in a two-way table, a group too small for a model, an outcome that a factor separates perfectly, robust errors that do not exist, factors that do not fit, an axis with a negative variance, and a model without a solution. `hard_files_tests.rs` holds difficult files, `interrupted_tests.rs` holds an R that is stopped, silent or out of disk space.

## What the app takes a column for, and what each kind of file keeps

The kind of a column is a guess, and a wrong one changes results. Where the app guesses, the person sees it and can change it:

| In the file | What the app does | What the person can do |
|---|---|---|
| Whole numbers with ten different values or fewer, such as 1 to 5 or 1 = Cairo | Asks before the run whether they are amounts or codes. The items of an axis, of a factor analysis and of a model count as amounts | Answer |
| More different whole numbers, such as the codes of 27 governorates | Takes them for amounts. When the name says "code", "city", "branch" and the like, it asks as above (`codedNumbers.test.ts`) | Answer. Under any other name nothing is asked: write the names of the groups in the file |
| Ordered words, such as "often" | Groups, in the order of the words. They become numbers only when the person gives each word its number | Change the order; give the numbers |
| 99, 999, -1 and the like, far from the other answers; 9 after a scale of 1 to 7; a code that the file calls "no answer" | Points at them and changes nothing | Say that they are no answer. With 8 and 9 both used after a scale of 1 to 7, nothing shows that they are codes |
| A code of digits | A number, so 0012 is 12. With more than 15 digits that a number cannot hold, it stays a text, so that two people never become one (`kept_columns_tests.rs`) | |
| "1,200" where the comma can mean two things; words among numbers | Says how it was read | Choose the other way; mend the words |

What stays when a file is opened, and when the data are saved for SPSS (.sav, the only kind that the app writes) and opened again. `kept_columns_tests.rs` holds it; the saved files were also read by the R package `haven`.

| | CSV | Excel | SPSS (.sav) | Saved as .sav and opened again |
|---|---|---|---|---|
| Numbers, words, empty cells | kept | kept | kept | the same, to the last digit |
| Names of the answers | the words themselves | the words themselves | kept; lost for a number with decimals (1.5 = "one and a half") | kept |
| The full question beside a short name | the heading | the heading | kept | kept, up to 255 bytes |
| "This code is no answer" | the file cannot say it | the file cannot say it | the cells come in as empty, and the code is not named | said by the person: kept, up to three codes in a column. Said by an SPSS file: the cells are empty now |
| Order of words | the file cannot say it | the file cannot say it | through the numbers | kept once the words have numbers |
| Days and times | text such as 2026-03-01 | the same text | the same text | text, no longer a day for SPSS |
| Percent | "45%" is a text, and the app offers to read the number | 0.45 | the number | as it was read |
| Nominal, ordinal or scale | the file cannot say it | the file cannot say it | not read, because SPSS often sets it by counting the answers | written for amounts, words, and words that got numbers; "unknown" where only the person can say |
| How a score or a turned item was made | | | | the label of a turned item names the item; of a score only its name stays. The rule stays in the file of the thesis |

## `BLOCKED`: needs something that is not here

| What | Needs |
|---|---|
| The same analysis in SPSS and AMOS themselves | A licence. The trial file for SPSS is made by `scripts/make_spss_trial.py` |
| The numbers of a real thesis | The files of the researcher, on their own computer. Nothing real belongs in this repository |
