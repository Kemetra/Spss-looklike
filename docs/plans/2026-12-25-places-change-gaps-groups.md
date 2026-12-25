# People inside places, change over time, missing answers, hidden groups

Four analyses on the "Analyse my data" page. All are calculated in base R, written from the published
formulas. No code of another program or R package is used.

## What is calculated

**People inside places** (`mixed.R`, `nested`): a mixed model by REML with an average of its own for
each place. The share of the place (ICC) with a likelihood interval; the factors with Satterthwaite's
degrees of freedom; the same factors in an ordinary regression beside them; marginal and conditional
R² (Nakagawa and Schielzeth). On request each factor is split into its two sides: inside a place, and
between places. At least 5 places; a note below 10 and below 30.

**Change over time** (`mixed.R`, `growth`): one column for each time, three or more, with the times
typed by the person. Each person has a start and a change of their own. Reasons may explain the start
and the change. A person clearly went up or down when the 95% interval of their own change leaves out
zero; they are listed by row of the file. A likelihood test says when a straight line is not enough.
People who missed a time stay in.

**Missing answers** (`missing.R`): a linear regression after multiple imputation by chained equations.
20 to 60 copies, 10 rounds, a fixed seed. Amounts are drawn from a linear regression, categories from a
multinomial one. Rubin's rules with Barnard and Rubin's degrees of freedom, Reiter's joint test, Harel's
R², and Little's test. The result without the incomplete people stands beside it. Nothing is written
back to the data.

**Hidden groups** (`profiles.R`): latent profiles with equal spreads. One to six groups by lowest BIC, or
the number the person chooses (2 to 8); a bootstrap test against one group fewer; other columns compared
with the BCH method and Holm's correction.

## Decisions

- Nothing runs or changes by itself: the page never suggests filling gaps, and the number of groups can
  always be chosen.
- Limits such as 30 places or 500 people are shown as usual guidance, not as rules.
- Relationships are never called causes, and hidden groups are called a summary of the answers.
- The two tables with a row for each person are never sent to the optional AI.
- Amounts are not filled with the answers of similar people (predictive mean matching). In our simulation
  that was biased when the gaps depended strongly on the result.

## What was compared

| Compared with | What | Result |
| --- | --- | --- |
| `lme4`, `lmerTest` in R | 9 data sets: coefficients, standard errors, degrees of freedom, deviance, joint tests | relative difference about 1e-7 or less |
| `mice`, `mitml` in R | pooling of the same copies: b, SE, df, information lost, R², joint test | equal |
| `lavaan` in R (full information) | means and covariances with gaps | within 4e-6 |
| `mclust` in R (EEI) | log-likelihood and BIC for 1 to 4 groups | equal |
| Python, written separately | mixed models on Potthoff and Roy (1964), Little's test, mixtures | every digit in `checks.json` |
| simulation, 200 samples each | coverage of 95% intervals: imputation; BCH averages | 93.5 to 97%; about 92% with strongly overlapping groups |

The packages were used only to compare, and the app does not need them.

## Not covered

- Results with two values or in categories, places inside places, and slopes that differ between places.
- Curved change, and gaps in the reasons for change (those people are left out).
- Gaps in other analyses than the regression, and gaps that depend on the hidden answer itself.
- Hidden groups with different spreads or related columns, and groups made from categories.
- Large files: 1,500 people with 8 columns took about 25 seconds for hidden groups.
