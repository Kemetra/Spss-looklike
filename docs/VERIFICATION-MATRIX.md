# Verification matrix of the analyses

Every analysis that a person can choose, what its numbers were compared with, and what was not tried. The status says that the comparison passed on 2026-12-26 or 27; it says nothing about SPSS or AMOS as programs, because neither was run for this project. "Printed output" is output that others published.

Two kinds of comparison stand behind each row:

- **Stored values**: 614 numbers in `resources/checks/checks.json`. The app calculates them again on the page "How we checked the numbers" and in `number_checks_tests.rs`, and `scripts/reference_values.py` works out the Python ones without the app.
- **Made-up files**: 106 files. 40 are questionnaires of 24 to 320 rows with gaps, uneven groups, ties, rounding and few answers per group; 64 have other shapes (answers that are an order, tests with right answers, axes with a turned question, ranks, pairs, offers, periods, two people of one branch); one holds published studies, and one the correlation tables of studies. The app and another program got the same file, and 379,755 numbers of the app agree with the other side. The app itself uses none of these programs.

**How close is close?** Where both sides work out the same formula, the two may differ by a hundred-millionth of the number (p-values by a ten-millionth). Where a package searches step by step, by a hundred-thousandth, and by a ten-thousandth at most. Signs count. 2,718 numbers hang on random draws or on a search that the app ends earlier on purpose that are not the app's; for these the room is four standard errors of the difference, and the table says which they are. Most of them are the results of `missing_answers` when the filled answers are moved. For the place where a conclusion turns, the room is the stretch in which those four standard errors leave open on which side it lies, and a file without a sure place is not counted. 308 more follow the app's draws but hang on a few samples: ends of intervals in `sem`, where some samples have no solution and the search in each one ends early on purpose, and bars of `pls`, where a sample can lie on an edge. Their room is what those samples can change. Everywhere else in the table where chance takes part, the other side repeats the app's draws with the seed that stands beside the result, so the numbers have to be equal.

**How to repeat it.** `scripts/compare_with_r/compare.py quick WORK` takes one file of every shape and one to two minutes; use it after any change to the numbers. `all` takes every file and more than an hour. Both end with an error when a number is wrong, missing on one or both sides, turned round, not asked for, or read from another file; `expected.json` says what has to be there, `gate.py` holds the rules, and `test_gate.py` plants an error of each kind and sees it found. The first lines of `compare.py` name the packages. `quick` and `test_gate.py` run on every pull request (`numbers-and-pages.yml`), with the packages that `.github/scripts/reference_r.sh` installs. Every file is compared every night, shared between six machines (`compare-nightly.yml`).

"By hand" in the last column means that the published rule was written out once more, mostly the slow way, without a line of the app: every place where a line may bend is tried, and hidden people really are left out.

| Analysis | Status | Stored values, or the test that holds them | Numbers on made-up files (compared with) |
|---|---|---|---|
| `descriptives` | PASS | 5 printed SPSS or PROCESS output, 9 Python | 640 (stats, psych) |
| `compare_groups` | PASS | 2 NIST, 12 printed SPSS or PROCESS output, 19 Python | 8,941 (stats, car, coin, effectsize) |
| `correlation` | PASS | 2 printed SPSS or PROCESS output, 6 Python | 4,320 (stats, psych) |
| `regression` | PASS | 10 NIST, 1 printed SPSS or PROCESS output, 13 Python | 7,420 (stats, sandwich, car, effectsize) |
| `reliability` | PASS | 3 Python | 1,880 (psych) |
| `item_table` | PASS | `r_code_tests`: `a_prepared_questionnaire`, `scales_of_four_and_seven_answers`; `scale_points_tests` | 1,624 (by hand) |
| `mediation` | PASS | 23 printed SPSS or PROCESS output, 5 Python; other levels, seeds and kinds of interval: `model_settings_tests` | 16,002 (stats, sandwich; moderated mediation by `lm()` on the same draws) |
| `moderation` | PASS | 10 Python | 2,440 (stats, sandwich) |
| `pls` | PASS | 18 Python; `model_settings_tests`: `both_ways_of_weighting_agree_with_plspm` | 103,173 (plspm, semTools, nortest; moderators, samples, hidden people and groups by hand, same draws) |
| `sem` | PASS | 19 printed AMOS output, 21 Python | 76,254 (lavaan, semTools, nortest; intervals by hand, same draws) |
| `sem`, answers as an order | PASS | `ordered_answers_tests` | 30,540 (lavaan, semTools, psych, nortest; the reliability of the sum with pbivnorm) |
| `fairness` | PASS | 21 Python | 3,699 (lavaan) |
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
| `missing_answers` | PASS | 7 Python; `moved_answers.R` works the moved results out again in the same copies | 3,017 (stats, lavaan, mice; filled answers by other draws) |
| `profiles` | PASS | 7 Python | 3,102 (mclust, poLCA, by hand; one chance value by other draws) |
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
| `who_missing` | PASS | 14 printed by Stata (Hernán and Robins, 2020, program 12.7) | 9,996 (stats, effectsize, vcd, by hand) |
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

`scripts/compare_with_r/columns.json` names every column of every table that the app showed on the made-up files, in one of four lists: compared by the quick run (`quick`), compared only by the whole run (`whole`), held only by a stored value (`stored`), or held by nothing (`nowhere`). `compare.py` writes the lists and checks them. The run on every pull request fails when a column is new and stands in none of them, and when one of the first list is gone or no longer compared, so a new column cannot be called compared by writing its name there. The run on a pull request cannot tell whether a name in one of the other lists is true: it prints how many columns it leaves to the whole run, and the whole run checks all four lists. The rows of a table count together, so a column is one kind of number, such as the standard error of a path. What stands after an `@` is the measure that a table is about; `made` is an axis made of axes, which is worked out in two steps.

These columns are held by nothing. Some are a plain count or an average, and many are the interval, the error or the p-value beside a number that was compared. That they are right is not shown here. `#` stands for any number in a row that only counts, and a star for the names of a file.

<!-- gap -->
| Analysis | Columns | Which |
|---|---|---|
| `agreement` | 101 of 110 | `agreement_groups`: all; `agreement_lines`: `agree_curve/ci_high`, `agree_curve/ci_low`, `agree_curve/p`, `agree_curve/t`, `agree_slope/ci_high`, `agree_slope/ci_low`, `agree_slope/p`, `agree_slope/se`, `agree_slope/t`, `differ_curve/ci_high`, `differ_curve/ci_low`, `differ_curve/t`, `differ_slope/ci_high`, `differ_slope/ci_low`, `differ_slope/p`, `differ_slope/se`, `differ_slope/t`, `first_alone/b`, `first_alone/ci_high`, `first_alone/ci_low`, `first_alone/p`, `first_alone/se`, `first_alone/t`, `first_minus_second/b`, `first_minus_second/ci_high`, `first_minus_second/ci_low`, `first_minus_second/p`, `first_minus_second/se`, `first_minus_second/t`, `ridge/b`, `ridge/ci_high`, `ridge/ci_low`, `ridge/p`, `ridge/se`, `ridge/t`, `second_alone/b`, `second_alone/ci_high`, `second_alone/ci_low`, `second_alone/p`, `second_alone/se`, `second_alone/t`; `agreement_model`: all; `agreement_tests`: `beyond_lines/df1`, `beyond_lines/df2`, `beyond_lines/f`, `both_people/df1`, `both_people/df2`, `both_people/f`, `both_people/p`, `both_people/r2`, `top_on_agreement/df1`, `top_on_agreement/df2`, `top_on_agreement/f`, `top_on_agreement/p`; `surface`: all |
| `answer_map` | 22 of 26 | `crossmap_axes`: `axis1/cum_percent`, `axis1/inertia`, `axis1/singular`, `axis2/cum_percent`, `axis2/inertia`, `axis2/percent`, `axis2/singular`; `crossmap_columns`: all; `crossmap_rows`: `mass_percent`, `n`, `part1`, `part2`, `shown_percent`; `crossmap_test`: `pearson/df`, `pearson/inertia`, `pearson/p` |
| `answer_signs` | 5 of 15 | `signed_people`: all |
| `association` | 4 of 27 | `chi_square`: `fisher_simulated/p`; `crosstab`: `total/count\|*`, `total/n`, `total/percent\|*` |
| `blocks` | 2 of 36 | `block_steps`: `step#/df1`, `step#/df2` |
| `cause_map` | 18 of 37 | `hidden_cause`: `*|x1/times`, `*|x2/times`, `*|x3/times`; `hidden_limit`: all; `map_effect`: `alone/b`, `alone/ci_high`, `alone/ci_low`, `alone/p`, `alone/se`, `alone/std_effect`, `alone/t`, `held/ci_high`, `held/ci_low`, `held/p`, `held/std_effect`, `held/t`; `overturn`: `partial_r2` |
| `checkup` | 19 of 27 | `assumption_checks`: `bell_shape/p`, `even_spread/df1`, `even_spread/p`, `straight_line/df1`, `straight_line/df2`, `straight_line/p`; `error_shape`: `errors/kurtosis`, `errors/skewness`; `people_counts`: all; `pulling_people`: `row#/actual`, `row#/leverage`, `row#/predicted`; `without_one`: `b`, `b_highest`, `p`, `p_lowest`, `turning_people` |
| `clusters` | 2 of 19 | `cluster_check`: `real_groups/cloud_high`, `real_groups/clouds` |
| `compare_groups` | 18 of 95 | `group_dots`: all; `group_ranges`: all; `group_stats`: `ci_high`, `ci_low`, `max`, `min`, `total/ci_high`, `total/ci_low`, `total/max`, `total/mean`, `total/min`, `total/n`, `total/sd`, `total/se`; `welch_anova`: `welch/df1` |
| `counts` | 22 of 63 | `count_coefficients`: `df`, `wald`, `constant/df`, `constant/p`, `constant/rate_ratio`, `constant/se`, `constant/wald`; `count_fit`: `poisson/alpha`; `count_model`: `model/df`; `count_result`: `zeros_percent`; `count_scenes`: `count`, `count_high`, `count_low`, `*|p16/at_value`, `*|p16/count_high`, `*|p16/count_low`, `*|p84/at_value`, `*|p84/count_high`, `*|p84/count_low`; `count_spread`: all |
| `descriptives` | 16 of 32 | `frequencies`: all; `normality`: `ks_p`, `n`; `statistics`: all |
| `factorial` | 26 of 63 | `between_effects`: `corrected_model/df`, `corrected_model/effect_high`, `corrected_model/effect_low`, `corrected_model/ms`, `corrected_model/p`, `corrected_model/partial_eta2`, `corrected_total/df`, `corrected_total/ss`, `error/df`, `error/ms`, `error/ss`, `raw_total/df`, `raw_total/ss`; `cell_stats`: all; `simple_effects`: `df1`, `df2`, `p`, `p_holm`; `slopes_check`: `df1`, `df2`, `p` |
| `find_factors` | 15 of 23 | `factor_items`: `initial`, `mean`, `msa`, `sd`; `factor_loadings`: `extraction`; `factor_variance`: `factor#/eigen_cum_percent`, `factor#/eigen_percent`, `factor#/extracted_cum_percent`, `factor#/extracted_percent`, `factor#/random_eigen`, `factor#/rotated`, `factor#/rotated_percent`; `kmo`: `items_together/df`, `items_together/n`, `items_together/p` |
| `growth` | 45 of 56 | `growth_coefficients`: `ci_high`, `ci_low`, `df`, `p`, `t`, `*|time/ci_high`, `*|time/ci_low`, `*|time/df`, `*|time/p`, `*|time/t`, `start/ci_high`, `start/ci_low`, `start/df`, `start/p`, `start/t`, `step/ci_high`, `step/ci_low`, `step/df`, `step/p`, `step/t`; `growth_line`: all; `growth_lines`: all; `growth_link`: all; `growth_means`: all; `growth_people`: all; `growth_spread`: `step/chi2`, `step/p`; `growth_up`: all |
| `importance` | 7 of 15 | `importance`: `ci_high_percent`, `ci_low_percent`, `leads_percent`, `together/of_explained_percent`; `importance_gap`: all |
| `known_number` | 1 of 15 | `known_tests`: `known` |
| `logistic` | 20 of 50 | `auc`: `auc/ci_high`, `auc/ci_low`; `chances`: `chance_percent`, `high_percent`, `low_percent`, `*|p16/at_value`, `*|p16/low_percent`, `*|p84/at_value`, `*|p84/chance_percent`, `*|p84/high_percent`, `*|p84/low_percent`; `classification`: `total/guess_no`, `total/guess_yes`; `hosmer`: `model/df`, `model/p`; `hosmer_groups`: all; `logit_counts`: all |
| `many_answers` | 12 of 50 | `answer_chances`: all; `answer_limits`: `se`; `ordered_coefficients`: `df`, `odds_high`, `odds_low`; `same_slopes`: `df`, `p`, `total/df` |
| `many_choices` | 3 of 21 | `choice_counts`: `total/answers_percent`, `total/n`, `total/people_percent` |
| `mediation` | 13 of 116 | `conditional_indirect`: `at_mean/w_value`, `mean_less_sd/w_value`, `mean_plus_sd/w_value`, `p16/w_value`, `p50/w_value`, `p84/w_value`; `indirect`: `boot_high`, `boot_low`, `boot_se`, `total_indirect/boot_high`, `total_indirect/boot_low`, `total_indirect/boot_se`, `total_indirect/std_effect` |
| `missing_answers` | 44 of 90 | `missing_coefficients`: `ci_high`, `ci_low`, `df`, `lost`, `p`, `t`, `constant/ci_high`, `constant/ci_low`, `constant/df`, `constant/lost`, `constant/p`, `constant/t`; `missing_columns`: all; `missing_filled`: `mean_seen`; `missing_left_out`: `ci_high`, `ci_low`, `p`, `constant/b`, `constant/ci_high`, `constant/ci_low`, `constant/p`, `constant/se`; `missing_model`: all; `missing_people`: all; `missing_tips`: `*|own/turn_high`, `*|own/turn_high_sd`, `*|ref/turn_low`, `*|ref/turn_low_sd` |
| `mixed_design` | 53 of 99 | `mixed_differences`: `effect_high`, `effect_low`; `mixed_mauchly`: `mauchly/chi2`, `mauchly/df`, `mauchly/p`; `mixed_tests`: `groups/df1`, `groups/df2`, `groups/effect_high`, `groups/effect_low`, `groups/p`, `groups/partial_eta2`, `groups/ss`, `times_greenhouse_geisser/df1`, `times_greenhouse_geisser/df2`, `times_greenhouse_geisser/effect_high`, `times_greenhouse_geisser/effect_low`, `times_greenhouse_geisser/partial_eta2`, `times_greenhouse_geisser/ss`, `times_groups_greenhouse_geisser/df2`, `times_groups_greenhouse_geisser/effect_high`, `times_groups_greenhouse_geisser/effect_low`, `times_groups_greenhouse_geisser/partial_eta2`, `times_groups_greenhouse_geisser/ss`, `times_groups_huynh_feldt/df1`, `times_groups_huynh_feldt/df2`, `times_groups_huynh_feldt/effect_high`, `times_groups_huynh_feldt/effect_low`, `times_groups_huynh_feldt/f`, `times_groups_huynh_feldt/partial_eta2`, `times_groups_huynh_feldt/ss`, `times_groups_sphericity/df1`, `times_groups_sphericity/df2`, `times_groups_sphericity/effect_high`, `times_groups_sphericity/effect_low`, `times_groups_sphericity/epsilon`, `times_groups_sphericity/p`, `times_groups_sphericity/partial_eta2`, `times_groups_sphericity/ss`, `times_huynh_feldt/df1`, `times_huynh_feldt/df2`, `times_huynh_feldt/effect_high`, `times_huynh_feldt/effect_low`, `times_huynh_feldt/f`, `times_huynh_feldt/partial_eta2`, `times_huynh_feldt/ss`, `times_sphericity/df1`, `times_sphericity/df2`, `times_sphericity/effect_high`, `times_sphericity/effect_low`, `times_sphericity/epsilon`, `times_sphericity/p`, `times_sphericity/partial_eta2`, `times_sphericity/ss` |
| `moderation` | 16 of 59 | `lines`: all; `regions`: all |
| `must_have` | 13 of 20 | `must_cells`: all; `must_edges`: all; `must_effects`: `above_line`; `must_levels`: `level#/y_value`; `must_line`: all; `must_steps`: all |
| `nested` | 10 of 37 | `nested_model`: all; `nested_ordinary`: `b_nested`, `p_nested`, `se_nested`; `place_share`: `icc/chi2`, `icc/ci_high`, `icc/ci_low`, `icc/design_effect`, `icc/p` |
| `partial` | 4 of 8 | `partial_pairs`: `ci_high`, `df`, `p_plain`, `r_plain` |
| `pls` | 2 of 785 | `pls_settings`: `most_rounds/value`, `tolerance/value` |
| `prediction` | 5 of 19 | `prediction_groups`: all |
| `profiles` | 3 of 25 | `profile_fit`: `groups#/smallest_percent`; `profile_test`: `one_fewer/samples`; `profile_z`: all |
| `published` | 35 of 78 | `joint_fit`: `rmsea/ci_high`, `rmsea/ci_low`; `joint_left`: all; `joint_paths`: `highest_without`, `lowest_without`; `joint_pooled`: `new_high`, `new_low`; `joint_studies`: all; `meta_common`: `common/ci_low`, `common/p`, `common/z`; `meta_model`: `random/ci_high`, `random/df`, `random/new_high`, `random/t`; `meta_small`: all; `meta_spread`: `between/df`; `meta_studies`: `ci_high`, `ci_low`, `weight`; `meta_without`: `ci_high`, `ci_low`, `i2` |
| `raters` | 18 of 74 | `disputed_rows`: all; `judge_table`: all; `kappa`: `linear/agree_percent`, `linear/ci_high`, `linear/ci_low`, `linear/p`, `linear/z`, `plain/luck_percent`, `plain/p`, `plain/z`, `quadratic/agree_percent`, `quadratic/ci_high`, `quadratic/ci_low`, `quadratic/p`, `quadratic/z` |
| `recipes` | 8 of 79 | `recipe_parts`: all; `recipe_sets`: all |
| `regression` | 1 of 43 | `coefficients`: `tolerance` |
| `repeated` | 6 of 88 | `repeated_anova`: `greenhouse_geisser/df1`, `greenhouse_geisser/df2`, `huynh_feldt/df1`, `huynh_feldt/df2`, `huynh_feldt/f`; `repeated_mauchly`: `mauchly/df` |
| `sem` | 7 of 221 | `sem_rounds`: all; `sem_settings`: all; `sem_unknowns`: `start` |
| `shake` | 89 of 226 | `shake`: `equal|all/same`, `equal|no_extreme/same`, `equal|no_far/same`, `hc3|all/same`, `hc3|all|without\|*/same`, `hc3|no_pull/same`, `hc3|no_pull|without\|*/same`, `hc3|no_residual/same`, `hc3|no_residual|without\|*/same`, `kendall|all/same`, `kendall|no_far/same`, `pearson|all/same`, `pearson|no_far/same`, `ranks|all/same`, `ranks|no_extreme/same`, `ranks|no_far/same`, `spearman|all/same`, `spearman|no_far/same`, `usual|all/same`, `usual|all|without\|*/same`, `usual|no_pull/same`, `usual|no_pull|without\|*/same`, `usual|no_residual/same`, `usual|no_residual|without\|*/same`, `welch|all/same`, `welch|no_extreme/same`, `welch|no_far/same`; `shake_choices`: `all/not_calculated`, `all/other_result`, `all/same_result`, `all/ways`, `all_factors/not_calculated`, `all_factors/other_result`, `all_factors/same_result`, `all_factors/ways`, `all_ways/not_calculated`, `all_ways/other_result`, `equal/not_calculated`, `equal/other_result`, `equal/same_result`, `equal/ways`, `hc3/not_calculated`, `hc3/other_result`, `hc3/same_result`, `hc3/ways`, `kendall/not_calculated`, `kendall/other_result`, `kendall/same_result`, `kendall/ways`, `no_extreme/not_calculated`, `no_extreme/other_result`, `no_extreme/same_result`, `no_extreme/ways`, `no_far/not_calculated`, `no_far/other_result`, `no_far/same_result`, `no_far/ways`, `no_pull/not_calculated`, `no_pull/other_result`, `no_pull/same_result`, `no_pull/ways`, `no_residual/not_calculated`, `no_residual/other_result`, `no_residual/same_result`, `no_residual/ways`, `pearson/not_calculated`, `pearson/other_result`, `pearson/same_result`, `pearson/ways`, `ranks/not_calculated`, `ranks/other_result`, `ranks/same_result`, `ranks/ways`, `spearman/not_calculated`, `spearman/other_result`, `spearman/same_result`, `spearman/ways`, `usual/not_calculated`, `usual/other_result`, `usual/same_result`, `usual/ways`, `welch/not_calculated`, `welch/other_result`, `welch/same_result`, `welch/ways`, `without\|*/not_calculated`, `without\|*/other_result`, `without\|*/same_result`, `without\|*/ways` |
| `steadiness` | 19 of 29 | `halves`: `first_second/alpha_first`, `first_second/alpha_second`, `first_second/guttman`, `first_second/items_first`, `first_second/items_second`, `first_second/r`, `first_second/spearman_brown`, `first_second/spearman_brown_unequal`, `odd_even/alpha_first`, `odd_even/alpha_second`, `odd_even/items_first`, `odd_even/items_second`, `odd_even/r`; `lambdas`: `lambda4/value`; `omega`: `scale/alpha`, `scale/ci_high`, `scale/ci_low`, `scale/items`, `scale/n` |
| `theories` | 7 of 26 | `theory_factors`: `ci_high`, `ci_low`; `theory_prior`: all; `theory_ratio`: `ratio/second` |
| `trend_change` | 4 of 45 | `trend_points`: all |
| `turning` | 8 of 36 | `lines`: all |
| `waiting` | 24 of 49 | `same_hazards`: all; `waiting_curve`: all; `waiting_people`: `median_high`, `median_low`, `total/happened`, `total/longest`, `total/median`, `total/median_high`, `total/median_low`, `total/n`, `total/not_yet`; `waiting_shares`: `*|time#/followed`, `*|time#/time`, `total|time#/followed`, `total|time#/high_percent`, `total|time#/low_percent`, `total|time#/still_percent`, `total|time#/time` |
| `weighted` | 14 of 27 | `weight_summary`: `weights/effective_n`, `weights/lightest`, `weights/n`; `weighted_gaps`: `ci_high`, `ci_low`, `p_holm`; `weighted_groups`: `ci_high`, `ci_low`, `n`, `plain_mean`; `weighted_means`: `n`, `plain_mean`; `weighted_tests`: `df1`, `df2` |
<!-- /gap -->

In `sem`, `pls` and `fairness`, where a report leans on errors, intervals and fit indices that nobody can check by eye, nothing may be left out in silence. Every column there is compared, or its reason stands here (`REASONS` in `gate.py`); without one the comparison fails.

How much stands behind a column differs. It counts as compared when one of its numbers is, in one file at least. Of the tables with a row for each person, four people of each file are compared. The samples are the thinnest part, because repeating them takes minutes: six of the 40 questionnaires do it. For the intervals of `sem` there is less still:

- The smaller model is compared on four files, the wider one on three. On the other two files of the smaller model more than 1% of the 5,000 samples have no solution. The app shows its intervals there and says how many samples it lost, but nothing stands beside them. On the other three files the app itself shows no intervals of the wider model, because too few samples have a solution, or it refuses the model.
- On one of the four files the lost samples leave a room of up to .86 standard errors, so that file alone would not show a fault. On the other three the room is .12 at most, and on one of them .001.

Whether these intervals hold what they promise was tried in another way, see below.

<!-- reasons -->
| Analysis | Column | Why nothing stands beside it |
|---|---|---|
| `sem` | `sem_rounds/round#/*` | The way of the app to the solution, round by round. Every program goes its own way; where it ends is compared: every unknown, every implied covariance and chi-square. |
| `sem` | `sem_settings/*rounds/value` | How many rounds the app allows and how many it took on its own way. |
| `sem` | `sem_unknowns/*/start` | The first guess of the app. No result keeps it; the value at the end is compared. |
| `pls` | `pls_settings/most_rounds/value` | A limit that the app sets itself, printed as it is. |
| `pls` | `pls_settings/tolerance/value` | The point where the app stops, set by itself and printed as it is; the weights at the end and the number of rounds are compared. |
<!-- /reasons -->

## What the comparison found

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
| `sem`, the model with only its measures | 28 people answer six questions. The search comes closer so slowly that the app gives up after 300 rounds and leaves out the table that says whether the axes are apart; `lavaan` reaches the solution. | 1 of 71 fits |
| `sem`, the model with only its measures | With 15 and with 55 people for 25 unknowns, the discrepancy has several low points and the app ends in one where chi-square is 1.3 and .07 above the lowest known. With 55 people a single search of `lavaan` ends in the same one. | 2 of 71 fits |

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

- **Answers from 1 to 5 are taken for numbers** in `sem`, `fairness` and `pls`, and the page says so. With five answers loadings come out about 5% too low, with four 8%, with three 11%, with two 20%; the arrows between axes stay nearly right. The engine can also fit `sem` to the answers as an order (WLSMV), as a choice (`details.ordered`); the page does not offer it yet. How often it is right, and with how many people, is in `docs/plans/2026-12-26-ordered-answers.md`.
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
