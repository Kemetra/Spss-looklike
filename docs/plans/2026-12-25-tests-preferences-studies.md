# Tests, preferences, maps, trends, groups of people, and studies put together

Base R (plus `stats`), offline, from menus, in Arabic and English. No code was copied from another program.

| On the screen | Method | Script |
|---|---|---|
| The items of a test | Difficulty, discrimination between the top and the bottom 27%, correlation of each item with the rest, KR-20 with Feldt's interval, KR-21, who chose each wrong answer | `test_items.R` |
| What do people prefer? | Rankings: Friedman's test and the Plackett-Luce model. Paired choices: the Bradley-Terry model. Errors come from the spread between people. Each two options: exact binomial test with Holm's correction | `preferences.R` |
| A map of the answers | Correspondence analysis with principal coordinates; the chi-square test; adjusted residuals with Holm's correction | `answer_map.R` |
| Did a trend change? | Interrupted time series: a line before and one after, AR(1) errors, restricted maximum likelihood, Satterthwaite's degrees of freedom; optional seasons | `trend_change.R` |
| Divide people into groups | Ward's method, then k-means, on standardised columns; silhouette; a check against samples without groups; how often each group is found again | `clusters.R` |
| Several studies together (under "Analyse a published study") | Random effects by restricted maximum likelihood with the interval of Knapp and Hartung, Q, I², the range of a new study, each study left out, Egger's test | `studies.R` |
| All the effects in one picture (on the output page) | None: it draws saved effect sizes and their intervals | none; `effectForest.ts` |

## Rules

- Items: an empty answer is wrong, unless the person says that such people should be left out. People with the same score stay on the same side, so the two sides can hold more than 27%.
- Preferences: people who gave one place to two options are left out and counted. When most people did, the columns hold marks and not places, and the analysis is refused. When one option always wins, no strengths exist, and only the counts are shown.
- Map: the result says that the distance between answers of two different columns has no exact meaning. What goes together is read from the table of cells. An answer that the map shows badly has a hollow mark.
- Trend: the person gives the time of the change; the app does not look for one. Three periods are needed on each side. When rows are left out and there is no time column, the analysis is refused, because the order of the rows no longer tells the time.
- Groups: the first sentence says whether there is evidence that groups exist at all. The comparison uses 99 simulated samples with the same correlations and the same shape of each column, but with one top. The start is fixed, so the same file gives the same groups.
- Studies: the interval of Knapp and Hartung is never made narrower than the usual one. Egger's test needs ten studies. A study in which nobody, or everybody, had the event in both groups is refused by name.
- The picture: each kind of effect size has a drawing of its own, and none is changed into another. Results without an interval are listed under it. Typed studies are not results of the thesis, so they stay out.

## What was compared

On the "How we checked the numbers" page (`resources/checks/checks.json`), with a second calculation in Python (`scripts/reference_values.py`): items, rankings, paired choices, the map, the trend, and the groups. Python uses other routes where there are some, such as the full covariance matrix for the trend and eigenvalues for the map.

`survey_tests.rs` compares 13 published vaccine trials with the R package metafor.

By hand while building, not repeated by the tests: psych (items), PlackettLuce-type models with psychotools, ca (map), cluster (silhouette), nlme (trend).

None of these was compared with an SPSS output.

## Limits

- The check for real groups was tried on simulated people without groups, 60 samples of each shape. It wrongly found groups in 2% of samples from normal columns, 8% from answers piled at the top of a scale, 10% from strongly leaning columns and 17% from columns with very heavy tails. Its p-value has no second calculation.
- The test of the jump gave a false alarm in 5% to 7% of 1,500 simulated series without a change (16 to 48 periods).
- Groups: 20 to 3,000 people, up to 8 groups suggested. With more than 600 people, the two checks use a part of them.
- Trend: one change, one series, up to 600 periods at equal steps. There is no comparison series.
- The answer of an item can only be marked right if somebody chose it.
- Studies: one number from each study. Several effects from one study are not allowed for, and there are no factors that explain the differences.
