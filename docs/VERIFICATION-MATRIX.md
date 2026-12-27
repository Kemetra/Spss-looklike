# Verification matrix of the analyses

Every analysis that a person can choose, what its numbers were compared with, and what was not tried. The status says that the comparison passed on 2026-12-26 or 27; it says nothing about SPSS or AMOS as programs, because neither was run for this project. "Printed output" is output that others published.

Two kinds of comparison stand behind each row:

- **Stored values**: 600 numbers in `resources/checks/checks.json`. The app calculates them again on the page "How we checked the numbers" and in `number_checks_tests.rs`, and `scripts/reference_values.py` works out the Python ones without the app.
- **Made-up files**: 98 files. 40 are questionnaires of 24 to 320 rows with gaps, uneven groups, ties, rounding and few answers per group; 56 have other shapes (tests with right answers, axes with a turned question, ranks, pairs, offers, periods, two people of one branch); one holds published studies, and one the correlation tables of studies. The app and another program got the same file, and 177,516 numbers of the app agree with the other side. The app itself uses none of these programs.

**How close is close?** Where both sides work out the same formula, the two may differ by a hundred-millionth of the number (p-values by a ten-millionth). Where a package searches step by step, by a hundred-thousandth, and by a ten-thousandth at most. Signs count. 490 numbers hang on random draws or on a search that the app ends earlier on purpose that are not the app's; for these the room is four standard errors of the difference, and the table says which they are. Everywhere else in the table where chance takes part, the other side repeats the app's draws with the seed that stands beside the result, so the numbers have to be equal.

**How to repeat it.** `scripts/compare_with_r/compare.py quick WORK` takes one file of every shape and one to two minutes; use it after any change to the numbers. `all` takes every file and more than an hour. Both end with an error when a number is wrong, missing on one or both sides, turned round, not asked for, or read from another file; `expected.json` says what has to be there, `gate.py` holds the rules, and `test_gate.py` plants an error of each kind and sees it found. The first lines of `compare.py` name the packages. `quick` and `test_gate.py` run on every pull request (`numbers-and-pages.yml`), with the packages that `.github/scripts/reference_r.sh` installs.

"By hand" in the last column means that the published rule was written out once more, mostly the slow way, without a line of the app: every place where a line may bend is tried, and hidden people really are left out.

| Analysis | Status | Stored values, or the test that holds them | Numbers on made-up files (compared with) |
|---|---|---|---|
| `descriptives` | PASS | 5 printed SPSS or PROCESS output, 9 Python | 640 (stats, psych) |
| `compare_groups` | PASS | 2 NIST, 12 printed SPSS or PROCESS output, 19 Python | 8,941 (stats, car, coin, effectsize) |
| `correlation` | PASS | 2 printed SPSS or PROCESS output, 6 Python | 4,320 (stats, psych) |
| `regression` | PASS | 10 NIST, 1 printed SPSS or PROCESS output, 13 Python | 7,420 (stats, sandwich, car, effectsize) |
| `reliability` | PASS | 3 Python | 1,880 (psych) |
| `item_table` | PASS | `r_code_tests`: `a_prepared_questionnaire`, `scales_of_four_and_seven_answers`; `scale_points_tests` | 1,624 (by hand) |
| `mediation` | PASS | 23 printed SPSS or PROCESS output, 5 Python; other levels, seeds and kinds of interval: `model_settings_tests` | 15,945 (stats, sandwich; moderated mediation by `lm()` on the same draws) |
| `moderation` | PASS | 10 Python | 2,440 (stats, sandwich) |
| `pls` | PASS | 18 Python; `model_settings_tests`: `both_ways_of_weighting_agree_with_plspm` | 14,194 (plspm, semTools; axes made of axes, moderators, samples, hidden people and groups by hand, same draws) |
| `sem` | PASS | 19 printed AMOS output, 21 Python | 6,542 (lavaan, semTools) |
| `fairness` | PASS | 21 Python | 3,267 (lavaan) |
| `manova` | PASS | `manova_tests` | 21,000 (stats, car, MASS, by hand) |
| `method_bias` | PASS | `method_bias_tests` | 883 (stats, by hand) |
| `theories` | PASS | 6 Python | 2,564 (mvtnorm, bain) |
| `repeated` | PASS | 12 printed SPSS or PROCESS output, 17 Python | 9,045 (stats, car, effectsize, coin) |
| `association` | PASS | 5 printed SPSS or PROCESS output, 3 Python | 3,562 (stats, vcd) |
| `cause_map` | PASS | 6 Python | 730 (stats, sensemakr) |
| `agreement` | PASS | 7 Python | 240 (stats) |
| `importance` | PASS | 5 Python | 320 (stats) |
| `turning` | PASS | 5 Python | 1,008 (stats, by hand) |
| `answer_signs` | PASS | `six_questions_tests`: `signs_of_not_reading_name_the_rows_of_the_file` | 76 (by hand) |
| `published` | PASS | `survey_tests`: `thirteen_trials_give_the_numbers_of_metafor`; `stronger_tests`: `a_model_on_published_tables` | 1,891 (metafor) |
| `ask` | PASS | `data_analysis_tests`: `a_question_about_a_regression_matches_statsmodels` | 546 (stats, emmeans) |
| `prediction` | PASS | 6 Python | 504 (by hand, same draws) |
| `shake` | PASS | 17 Python | 4,043 (stats, sandwich, lmtest) |
| `logistic` | PASS | 12 printed SPSS or PROCESS output, 9 Python | 2,168 (stats, pROC) |
| `factorial` | PASS | 16 printed SPSS or PROCESS output, 7 Python | 7,130 (car, emmeans) |
| `find_factors` | PASS | 8 printed SPSS or PROCESS output, 10 Python | 457 (psych, GPArotation, own loop) |
| `raters` | PASS | 3 printed SPSS or PROCESS output, 16 Python | 2,836 (psych; bootstrap intervals by hand, same draws) |
| `outcomes` | PASS | 6 Python | 1,920 (stats, effectsize) |
| `checkup` | PASS | 8 Python | 280 (stats) |
| `nested` | PASS | 7 Python | 1,480 (lme4, lmerTest, performance) |
| `growth` | PASS | 7 Python | 320 (lme4) |
| `readers` | PASS | 6 Python | 1,240 (psych) |
| `missing_answers` | PASS | 7 Python | 431 (stats, lavaan, mice; filled answers by other draws) |
| `profiles` | PASS | 7 Python | 3,165 (mclust, poLCA, by hand; one chance value by other draws) |
| `steadiness` | PASS | 11 Python | 199 (psych, lavaan) |
| `mixed_design` | PASS | 10 Python | 15,264 (stats, car, effectsize) |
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
| `choices` | PASS | 7 Python | 730 (survival; intervals of the shares by other draws) |

`PASS` is about the numbers that were compared. The next table names those that were not.

### Shown in the app, but compared with no other program: `NOT RUN`

At least one column of each of these tables has no stored value and no counterpart on the made-up files; the other columns may have one. Most are a plain count, an average, or a number that follows from one that was compared (the odds ratio beside its coefficient).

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
| `pls` | 56 of 79 | `pls_answers`, `pls_answers_100`, `pls_answers_standard`, `pls_axis_levels`, `pls_fit_boot`, `pls_group_paths`, `pls_group_sizes`, `pls_htmt_boot`, `pls_indirect_boot`, `pls_item_importance`, `pls_item_left`, `pls_item_left_joined`, `pls_item_left_seen`, `pls_item_levels`, `pls_item_vif_boot`, `pls_item_weights`, `pls_items_covariance`, `pls_items_estimated`, `pls_items_joined`, `pls_items_saturated`, `pls_items_seen`, `pls_joined`, `pls_joined_boot`, `pls_least`, `pls_loadings_boot`, `pls_paths_100`, `pls_paths_boot`, `pls_predict_axes_given`, `pls_predict_axes_left`, `pls_predict_axes_left_seen`, `pls_predict_axes_seen`, `pls_predict_axes_spread`, `pls_predict_items`, `pls_predict_items_left`, `pls_predict_items_left_seen`, `pls_predict_items_seen`, `pls_predict_items_spread`, `pls_quality`, `pls_result_left`, `pls_result_left_joined`, `pls_result_left_seen`, `pls_rounds`, `pls_scores`, `pls_scores_100`, `pls_scores_seen`, `pls_settings`, `pls_spread`, `pls_total_100`, `pls_total_boot`, `pls_total_indirect`, `pls_total_indirect_boot`, `pls_total_spread`, `pls_vif_boot`, `pls_weights`, `pls_weights_boot`, `pls_weights_spread` |
| `prediction` | 1 of 3 | `prediction_groups` |
| `profiles` | 3 of 9 | `profile_fit`, `profile_test`, `profile_z` |
| `published` | 6 of 6 | `meta_common`, `meta_model`, `meta_small`, `meta_spread`, `meta_studies`, `meta_without` |
| `raters` | 3 of 6 | `disputed_rows`, `judge_table`, `kappa` |
| `recipes` | 2 of 9 | `recipe_parts`, `recipe_sets` |
| `regression` | 1 of 5 | `coefficients` |
| `repeated` | 1 of 14 | `repeated_mauchly` |
| `sem` | 38 of 39 | `fornell_larcker`, `htmt`, `htmt2`, `sem_add_errors`, `sem_add_loadings`, `sem_all_errors`, `sem_all_loadings`, `sem_answers`, `sem_axes_covariance`, `sem_axes_joined`, `sem_axes_robust`, `sem_errors_covariance`, `sem_errors_robust`, `sem_fit_all`, `sem_items_covariance`, `sem_items_given`, `sem_items_given_joined`, `sem_items_joined`, `sem_items_seen`, `sem_left`, `sem_left_joined`, `sem_loadings`, `sem_loadings_robust`, `sem_mardia`, `sem_normality`, `sem_paths`, `sem_paths_robust`, `sem_quality`, `sem_quality_two`, `sem_r2`, `sem_rounds`, `sem_scores_bartlett`, `sem_scores_berge`, `sem_scores_thurstone`, `sem_settings`, `sem_test`, `sem_unknowns`, `sem_variances` |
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
- **Repaired:** HTMT (`pls`) could stop the analysis, or show an average and a standard error of many thousands, when the items of an axis had no correlation at all in one of the bootstrap samples. Such a sample now counts among the highest, and the average and the standard error are missing.
- **Repaired:** hidden groups (`profiles`). Only the 12 most promising of 60 starts were followed to the end, so a better split was missed when a group was very small, and often when the questions had a few answers. The search now goes on in further rounds and is settled to more digits. Results that were saved keep their numbers; the same analysis can give other groups when it is run again.
- **Repaired:** omega (`steadiness`) was missing for 15 to 18 of 100 good scales of three items, and its interval for more, because the search gave up. It now ends at the exact solution.
- **Repaired:** the assistant's number check let three kinds of invented numbers pass unmarked (see `crates/ai/src/numbers.rs`).
- **The app was right where a package was not:** `mauchly.test()` and `car` put the number of times where the number of differences belongs (a gap below .00001 in p); `effectsize` stops its search for the ends of an interval too early (eta squared .1511 instead of .1495); `multinom()` stops before the top; `bain` draws its volumes at random and leans to one side (.846 where the exact volume is .784); `mclustBootstrapLRT()` searches once. In each case the other side was worked out from the definition, and what the package says by itself is kept and counted.

### When a result warns about its own assumptions

These notes change no number and choose no other test. A small p alone never raises one, because in a large file everything is significant: what is wrong also has to be large enough to matter. The shares come from 400 made-up files of 30 to 1,000 people for each case.

| Warning | Raised when | Files without the fault | Files with a clear fault, 120 people |
|---|---|---|---|
| `uneven_spread` (regression, steps, moderation, "ask") | Koenker's test below .01 and errors by HC3 at least 1.15 times as large | 0 to 1.5%; up to 4.5% where the errors are skewed | 84 to 98% |
| `bent_pair`, `bent_relation` | A square explains 5% more of the result, with p below .01 divided by the number of tests | 0 to 1.8% | 100% (a U shape) |
| `curve_or_interaction` (moderation) | The interaction is significant, and no longer when both factors may bend | none of 500 real interactions | 94% of 500 curves (200 people) |
| `groups_apart` (covariance analysis) | Less than 40% of two groups lie where both have people | none from 30 people in each group | 81% at two standard deviations (100 in each group) |

### Differences that wait for a decision

| Analysis | What | How often |
|---|---|---|
| `profiles` | With 51 people and six questions of five answers each, hardly any two starts end at the same split. The app finds a split whose log-likelihood is .2 below the best one known. No groups fit best in this file, and the app says so. | 1 of the 76 fits that were compared |

The comparison counts these numbers by themselves and never as agreement, and it fails when one of them is gone and still stands in the list.

## Where the app differs from R on purpose

| Analysis | The app | R package | Why |
|---|---|---|---|
| `waiting` | The median is the first time when half or fewer are left | `survival` takes the middle when exactly half are left for a while | SPSS |
| `many_answers`, ordered | Standard errors from the expected information | `ordinal` uses the observed one | SPSS (PLUM); compared with the expected one worked out apart |
| `sem` | Chi-square with n − 1, covariances with n | `lavaan` uses n for both unless told otherwise | AMOS; compared with `likelihood = "wishart"`, and what could be added with its chi-square put on n − 1 |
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
- When the groups are even more alike than chance makes them, the noncentral rule ends at [0, 0]. That would read as proof, so the app shows no interval and says why. The one-way eta squared of `compare_groups` still follows the rule as it is.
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

## Limits that are known

- **Hidden groups that lie close together:** a difference in another column is found a little too often, and with fewer than 200 people clearly too often (see above). The page says below 500 people that the file is small for this analysis.
- **A jump in a short series** whose periods remember each other is found a little too often (see above).

- **Answers from 1 to 5 are taken for numbers** in `sem`, `fairness` and `pls`, and the page says so. With five answers loadings come out about 5% too low, with four 8%, with three 11%, with two 20%; the arrows between axes stay nearly right. What another method would need is in `docs/plans/2026-12-26-ordered-answers.md`.
- **Rows that belong together** (two people of one branch, a manager and the employees) are found when the column repeats in small groups. Whole schools or classes stay unnoticed, and a number that starts again in each group can look like a pair, so the sentence says "if".
- **The same analysis for each group apart** gives to the last digit what a file with only that group gives (`apart_tests.rs`, ten analyses, `sem` and `pls` on one group). It is not offered where a row is a pair of people.

## What happens when an analysis cannot be done

On the made-up files the app refused with a reason, and never gave a number, in these cases: a group that is empty in a two-way table, a group too small for a model, an outcome that a factor separates perfectly, robust errors that do not exist, factors that do not fit, an axis with a negative variance, and a model without a solution. `hard_files_tests.rs` holds difficult files, `interrupted_tests.rs` holds an R that is stopped, silent or out of disk space.

## `BLOCKED`: needs something that is not here

| What | Needs |
|---|---|
| The same analysis in SPSS and AMOS themselves | A licence. The trial file for SPSS is made by `scripts/make_spss_trial.py` |
| Files that the app saves for SPSS, opened in SPSS itself | A licence. The commands and the files are in [`tests/data/files`](../src-tauri/crates/core/tests/data/files/README.md); what PSPP and R say of them is in [Files in and out](FILES-IN-AND-OUT.md) |
| The numbers of a real thesis | The files of the researcher, on their own computer. Nothing real belongs in this repository |
