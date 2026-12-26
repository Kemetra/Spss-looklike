# Verification matrix of the analyses

Every analysis that a person can choose, what its numbers were compared with, and what was not tried. The status says that the comparison passed on 2026-12-26; it says nothing about SPSS or AMOS as programs, because neither was run for this project. "Printed output" is output that others published.

Two kinds of comparison stand behind each row:

- **Stored values**: 599 numbers in `resources/checks/checks.json`. The app calculates them again on the page "How we checked the numbers" and in `number_checks_tests.rs`, and `scripts/reference_values.py` works out the Python ones without the app.
- **Made-up files**: 40 files of 24 to 320 rows with gaps, uneven groups, ties, rounding and few answers per group. The app and an established R package got the same file, and 12,668 numbers agree within 0.0001 of their size. The app itself uses none of these packages. `scripts/compare_with_r/compare.py` repeats it; its first lines say how. It is not part of CI, because it needs twelve packages and more than an hour.

| Analysis | Status | Stored values, or the test that holds them | Numbers on made-up files (package) |
|---|---|---|---|
| `descriptives` | PASS | 5 printed SPSS or PROCESS output, 9 Python | 320 (stats, psych) |
| `compare_groups` | PASS | 2 NIST, 12 printed SPSS or PROCESS output, 19 Python | 937 (stats, car) |
| `correlation` | PASS | 2 printed SPSS or PROCESS output, 6 Python | 320 (stats) |
| `regression` | PASS | 10 NIST, 1 printed SPSS or PROCESS output, 13 Python | 1,583 (stats, sandwich, car) |
| `reliability` | PASS | 3 Python | 560 (psych) |
| `item_table` | PASS | `r_code_tests`: `a_prepared_questionnaire` | NOT RUN |
| `mediation` | PASS | 23 printed SPSS or PROCESS output, 5 Python | 240 (stats, sandwich) |
| `moderation` | PASS | 10 Python | 360 (stats, sandwich) |
| `pls` | PASS | 18 Python | NOT RUN |
| `sem` | PASS | 19 printed AMOS output, 21 Python | 429 (lavaan) |
| `fairness` | PASS | 21 Python | 81 (lavaan) |
| `theories` | PASS | 6 Python | NOT RUN |
| `repeated` | PASS | 12 printed SPSS or PROCESS output, 17 Python | 520 (stats, car) |
| `association` | PASS | 5 printed SPSS or PROCESS output, 3 Python | 240 (stats) |
| `cause_map` | PASS | 6 Python | 160 (stats) |
| `agreement` | PASS | 7 Python | 240 (stats) |
| `importance` | PASS | 5 Python | 120 (stats) |
| `turning` | PASS | 5 Python | NOT RUN |
| `answer_signs` | PASS | `six_questions_tests`: `signs_of_not_reading_name_the_rows_of_the_file` | NOT RUN |
| `published` | PASS | `survey_tests`: `thirteen_trials_give_the_numbers_of_metafor`; `stronger_tests`: `a_model_on_published_tables` | 835 (metafor), 4 kinds of studies |
| `ask` | PASS | `data_analysis_tests`: `a_question_about_a_regression_matches_statsmodels` | NOT RUN |
| `prediction` | PASS | 6 Python | NOT RUN |
| `shake` | PASS | 17 Python | NOT RUN |
| `logistic` | PASS | 12 printed SPSS or PROCESS output, 9 Python | 677 (stats) |
| `factorial` | PASS | 16 printed SPSS or PROCESS output, 7 Python | 840 (car, emmeans) |
| `find_factors` | PASS | 8 printed SPSS or PROCESS output, 10 Python | 183 (psych, own loop) |
| `raters` | PASS | 3 printed SPSS or PROCESS output, 16 Python | 500 (psych) |
| `outcomes` | PASS | 6 Python | 240 (stats) |
| `checkup` | PASS | 8 Python | 280 (stats) |
| `nested` | PASS | 7 Python | 636 (lme4, lmerTest) |
| `growth` | PASS | 7 Python | 320 (lme4) |
| `readers` | PASS | 6 Python | NOT RUN |
| `missing_answers` | PASS | 7 Python | 96 (stats) |
| `profiles` | PASS | 7 Python | NOT RUN |
| `steadiness` | PASS | 11 Python | 199 (psych, lavaan) |
| `mixed_design` | PASS | 10 Python | 114 (car) |
| `blocks` | PASS | 4 Python | 120 (stats, car) |
| `partial` | PASS | 4 Python | 80 (stats) |
| `known_number` | PASS | 3 printed SPSS or PROCESS output, 8 Python | 160 (stats) |
| `many_choices` | PASS | 5 Python | NOT RUN |
| `many_answers` | PASS | 34 printed SPSS or PROCESS output, 6 Python | 360 (ordinal, nnet) |
| `counts` | PASS | 19 Python | 120 (MASS) |
| `waiting` | PASS | 15 Python | 316 (survival) |
| `weighted` | PASS | 11 Python | 402 (survey) |
| `test_items` | PASS | 7 Python | NOT RUN |
| `preferences` | PASS | 11 Python | NOT RUN |
| `answer_map` | PASS | 6 Python | 80 (MASS) |
| `trend_change` | PASS | 5 Python | NOT RUN |
| `clusters` | PASS | 4 Python | NOT RUN |
| `must_have` | PASS | 5 Python | NOT RUN |
| `recipes` | PASS | 7 Python | NOT RUN |
| `choices` | PASS | 7 Python | NOT RUN |

`NOT RUN` in the last column means only that this analysis was left out of the made-up files. Its stored values and tests pass.

## What the comparison found

- **Repaired:** the covariance model (`sem`) gave no result at all on 5 of the 40 files, all with few people. The repeated samples without a solution were searched for so long that the limit of five minutes passed. The same files now give their result with intervals, and the page says how many samples had no solution.
- **Repaired:** the assistant's number check let three kinds of invented numbers pass unmarked (see `crates/ai/src/numbers.rs`).

## Where the app differs from R on purpose

| Analysis | The app | R package | Why |
|---|---|---|---|
| `waiting` | The median is the first time when half or fewer are left | `survival` takes the middle when exactly half are left for a while | SPSS |
| `many_answers`, ordered | Standard errors from the expected information | `ordinal` uses the observed one | SPSS (PLUM); compared with the expected one worked out apart |
| `sem` | Chi-square with n − 1 | `lavaan` uses n unless told otherwise | AMOS; compared with `likelihood = "wishart"` |
| `find_factors`, principal axis | Stops when the shares change by less than .001 | `psych` goes on longer | SPSS; compared with a loop of its own |
| `weighted` | People without an answer count as a part of the sample that is not looked at | a plain `svydesign` drops them | Lumley (2010); compared with `subset()` |

## What happens when an analysis cannot be done

On the made-up files the app refused with a reason, and never gave a number, in these cases: a group that is empty in a two-way table, a group too small for a model, an outcome that a factor separates perfectly, robust errors that do not exist, factors that do not fit, an axis with a negative variance, and a model without a solution. `hard_files_tests.rs` holds difficult files, `interrupted_tests.rs` holds an R that is stopped, silent or out of disk space.

## `BLOCKED`: needs something that is not here

| What | Needs |
|---|---|
| The same analysis in SPSS and AMOS themselves | A licence. The trial file for SPSS is made by `scripts/make_spss_trial.py` |
| The numbers of a real thesis | The files of the researcher, on their own computer. Nothing real belongs in this repository |
