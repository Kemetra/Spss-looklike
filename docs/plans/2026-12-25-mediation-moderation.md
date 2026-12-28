# Mediation and moderation

The first stage of the advanced models. PLS-SEM, confirmatory factor analysis and structural models
have plans of their own.

## What is calculated

`src-tauri/resources/r_bridge/models.R`, in base R, from the published formulas (Hayes).

- **Mediation:** one to ten mediators side by side, or up to four in sequence, with covariates. One
  ordinary regression for each mediator and one for the result. The evidence for an indirect
  relationship is a 95% percentile bootstrap interval (5,000 samples; 1,000 above 20,000 people), so
  no p-value is shown for it. The seed is fixed: the same file gives the same numbers.
- **Moderation:** a moderator that is an amount or a category. The test is the added R squared of the
  interaction. Then the relationship at the 16th, 50th and 84th percentiles or in each group, and the
  Johnson-Neyman ranges, only within values that occur in the file.
- **HC3** standard errors on request, for both.

- **Moderated mediation** (`moderated_mediation.R`): one moderator, a number or two groups, that may
  change the arrows from the factor to the mediators, from the mediators to the result, and the
  straight one, in any set that holds at least one arrow of the route. Mediators stand side by side.
  - The test is Hayes' (2015) index of moderated mediation when one arrow of the route changes. When
    both change with a quantity, no single number says how much, so the test is the indirect
    relationship at the highest place minus the one at the lowest. Between two groups it is the
    second minus the first.
  - The places are the 16th, 50th and 84th percentiles, or the mean and one standard deviation
    around it. Columns that are multiplied are centred, except those with two values.
  - The reader is told whether the change is clear by its own interval. That one place is clear and
    another is not does not show a change.

The bootstrap does not refit regressions. Every coefficient depends only on sums of products, so each
sample needs one weighted sum and one Cholesky factor.

## What was compared

| Compared with | What | Result |
| --- | --- | --- |
| Published SPSS PROCESS 3.5 output (n = 123) | coefficients, standard errors, tests, intervals, R squared, total, direct, indirect, partly standardised | every printed digit |
| The same output | bootstrap interval, .0074 to .5201 | .0090 to .5175: another random stream |
| Published PROCESS 4.0.1 for R output (n = 211) | interaction test, conditional effects, Johnson-Neyman points and shares | every printed digit |
| statsmodels in Python, simulated data | both analyses with covariates, categories, sequence, HC3 | relative difference below 1e-11 |
| `reference_mediated.R`: `lm()` and the same drawn people, 40 made-up files | moderated mediation, all sets of arrows, both kinds of moderator | 11,665 numbers, largest difference 5e-13 |
| Refitting `lm` on the same drawn people | 40 bootstrap samples | relative difference below 1e-11 |

The two published data sets are not in the repository, because their terms were not checked. The
tests use R's `attitude` data and the fictional questionnaire, with values from Python.

## Not covered

- Results with two values (logistic models), factors with three or more groups, repeated measures.
- Moderated mediation with mediators in sequence, two moderators, or a moderator with three or more groups.
- A mediator or a moderator is taken as measured without error, unlike in a structural model.
- The drawings are on the screen only. The Word file has the tables.
