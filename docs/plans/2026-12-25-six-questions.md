# Six more questions to ask your data

Status: built. Every calculation is written from the published formulas, with base R only.

| Question | Where | Method |
| --- | --- | --- |
| When two people disagree | a kind of analysis (`agreement`) | Second-degree regression of the result on both people, read along the lines of agreement and disagreement (Edwards 2002; Humberg, Nestler and Back 2019) |
| No difference, or not enough people? | a field and sentences under group comparisons, two measurements and correlations | The 95% interval against the smallest difference that matters to the person |
| Who really answered? | a kind of analysis (`answer_signs`), then a comparison | Longest run of one answer, agreeing with a sentence and its opposite, Mahalanobis distance |
| Which factor matters most? | a kind of analysis (`importance`) | R² shared out over every order of the factors (Lindeman, Merenda and Gold 1980), with a percentile bootstrap |
| Turning point | a kind of analysis (`turning`) | Two straight lines that meet at an unknown place, with a wild bootstrap test of the bend (Hansen 2017) |
| Analyse another study | a panel that needs no open file (`published`) | Tests from printed means, SDs and counts; regression from a printed correlation table; p recalculated from a printed statistic; whether a mean is possible for whole-number answers |

## Rules

- No test switches another test on or off. Every sentence says what the interval allows.
- Signs of careless answers are reasons to look, never proof. The app deletes nobody: it runs the last
  analysis once with everyone and once without the people whom the person picked, and shows both.
- `leaveOut` in a request belongs to that one run. It goes through the same preparation as before,
  so scores and pairs of people are rebuilt. With two people in one row, the signs are looked for in the people.
- The smallest difference that matters should be chosen before looking. The 95% interval is stricter
  than the usual equivalence test, which uses 90%.
- Two people need one shared scale; prepared scores with different ranges are refused.
- At most 10 factors for the shares, because every set of factors is estimated.
- A printed number stands for everything that rounds to it. Only a p that no such value can give is
  called wrong. A one-sided p is pointed out, not called wrong.

## What the numbers were compared with

- `agreement`: statsmodels, with HC3 and covariates.
- `importance`: every order of the factors, calculated one by one with statsmodels.
- `answer_signs`: Mahalanobis distances from NumPy and SciPy.
- `turning`: the R package segmented gives the same place, slopes and R², and nearly the same standard
  errors. Simulated straight lines were called bent in about 5% of runs.
- `published`: the same data through `compare_groups` and through statsmodels.

None of these was compared with SPSS output.

## Not covered

More than one turning point, more than two people in a unit, results with two values, repeated
measures in published tables, and the number of people a new study would need.
