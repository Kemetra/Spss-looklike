# Two answers, two groupings, axes behind items, and a check-up of a regression

Four analyses that theses ask for often and that the app did not have. All of them run in base R (plus `stats`), offline, from menus, in Arabic and English. No code was copied from another program.

| On the screen | Method | Script |
|---|---|---|
| A result with two answers | Binary logistic regression, maximum likelihood, all factors entered together | `logistic.R` |
| Compare groups by two columns, or with something held constant | Two-way ANOVA and ANCOVA, Type III, optional HC3 errors | `factorial.R` |
| Find the axes behind the items | Exploratory factor analysis: principal axis or principal components; Promax, Oblimin, Varimax or no rotation | `factors.R` |
| Can this regression be trusted? (a panel under a linear regression) | Breusch-Pagan (Koenker), RESET, Shapiro-Wilk, Cook's distance, and the regression again without each person | `checkup.R` |

## Rules

- The person chooses which answer a logistic regression is about, and every sentence names it. Odds are explained, and each clear factor is also given as average expected chances at a low and a high value.
- A result that a factor decides alone (complete separation) is refused with the name of the factor. No made-up odds are shown.
- With two groupings, the interaction is read first. When it is clear, the sentences send the reader to the groups one by one. Levene's test is shown and changes nothing.
- ANCOVA tests whether the slopes are the same in all groups and says when they are not. It does not claim that holding a column constant replaces random assignment.
- The suggested number of axes comes from parallel analysis (500 random files, 95th percentile, fixed seed). The eigenvalue-above-1 rule is mentioned when it disagrees, and is used only when the person asks for it ([stronger engine](2026-12-25-stronger-engine.md)). With KMO below 0.50 the app stops.
- The app never names an axis, never drops an item and never removes a person. The check-up says which conclusions hang on one person, and asks for a look at typing mistakes only.
- No p-value of a check picks another test.

## What was compared

On the "How we checked the numbers" page (`resources/checks/checks.json`), every digit printed:

- Published SPSS output from UCLA, on their file of 200 students (`checks/hsb2.csv`): logistic regression, two-way ANOVA, ANCOVA, principal components with Varimax.
- A second calculation in Python (`scripts/reference_values.py`) on the sample questionnaire: logistic regression with the area under the curve, Hosmer-Lemeshow and expected chances; two groupings with a column held constant and HC3; principal axis with Promax; the check-up.

By hand while building, not repeated by the tests: Hosmer-Lemeshow on the UIS data against the book, Type III and HC3 against `car`, the area under the curve against `pROC`, KMO against `psych`, the check-up against `lmtest` and `car`. Principal axis with Promax was also compared with a published SPSS output rebuilt from its rounded correlations: equal to two or three decimals, which is as far as such input allows.

## Limits

- Logistic regression: two answers only, no interactions, no stepwise entry. The Hosmer-Lemeshow groups can differ from SPSS's when many people share the same expected chance.
- Two groupings at most, both between people. No random effects and no repeated measurements with groups.
- Factor analysis works on Pearson correlations of complete rows. Maximum likelihood extraction is not offered.
- With HC3 errors, the check-up tries the p-values only for the people with the most pull, and says so.
