# One way of answering behind everything (common-method bias)

When the same people answer everything in one questionnaire at one time, the way they answer can make axes
correlate. Readers of a thesis ask for a check. The checks that they ask for are weak, so the page gives them and
says so.

## What is calculated

`src-tauri/resources/r_bridge/method_bias.R`, in base R, for two axes or more with three items or more in all.

- **Harman's test:** the share of the first component of all the items, without rotation, beside the usual limit of
  50%. The share as a common factor (principal axis) stands beside it.
- **Full collinearity** (Kock, 2015): the VIF of the average of each axis, explained by all the others. The limit
  of 3.3 was proposed for the scores of PLS-SEM.
- **How strong would the bias have to be?** The correction of Lindell and Whitney (2001), `(r - m) / (1 - m)`, turned
  round: the shared correlation `m` at which a relationship is no longer clear at .05. It is empty for a relationship
  that is not clear or is negative, and the page names the clear negative ones. This says something even when the other two pass.

## Why the page never says "no bias"

Podsakoff et al. (2024) advise against Harman's test in any situation. A simulation
(`scripts/method_bias_trials.py`) shows what both checks miss: 300 made-up samples of 300 people for each row, loadings
of .7, true correlations of .30 between the axes. The last column compares with answers without such a bias.

| Axes and items | Choices | Share of each item from the way of answering | Harman above 50% | VIF above 3.3 | Average correlation found |
| --- | --- | --- | --- | --- | --- |
| 4 x 4 | 2 | 25% | 0% | 0% | .40 instead of .19 |
| 4 x 4 | 3 | 25% | 0% | 0% | .44 instead of .21 |
| 4 x 4 | 4 | 25% | 0% | 0% | .46 instead of .22 |
| 4 x 4 | 5 | 25% | 3% | 0% | .47 instead of .22 |
| 4 x 4 | 7 | 25% | 9% | 0% | .47 instead of .23 |
| 3 x 5 | 7 | 25% | 52% | 0% | .48 instead of .24 |
| 6 x 4 | 7 | 25% | 0% | 0% | .47 instead of .23 |
| 4 x 4 | 2 | 36% | 0% | 0% | .46 instead of .19 |
| 4 x 4 | 5 | 36% | 100% | 0% | .54 instead of .22 |

So the way of answering can double a correlation while both checks pass, and with fewer choices they see less.

## What was compared

`scripts/compare_with_r/reference_bias.R` works everything out again with `prcomp()`, `lm()`, `cor.test()` and a search
with `uniroot()`, on 40 made-up files. `method_bias_tests.rs` runs scales with 2, 3, 4, 5 and 7 answers.

## Not built

- A marker variable, and a method factor inside CB-SEM. Both need a claim that the data cannot check.
- A correction of the relationships for the bias.
