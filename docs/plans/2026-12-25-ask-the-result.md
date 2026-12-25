# Ask the result

A person who has run a linear regression can ask: how different is the result when one factor goes
from this value to that one? The answer is a number, its 95% interval, and a drawing.

## How it works

- The answer is a new kind of analysis, `ask`. It sends the regression's own request again with a
  question, and R refits the same model. No fitted model is stored.
- `ask()` in `src-tauri/resources/r_bridge/models.R`: the difference is a weighted sum of
  coefficients; the two expected averages keep the other factors at their averages. With robust
  errors chosen, the intervals are HC3 too.
- Values outside those in the file are refused, because the model says nothing about them.
- The person may name the smallest difference that matters. The whole 95% interval is judged against
  it: it matters, it is too small to matter, or there is not enough information.
- Each answer is added to the outputs beside the regression.

## What was compared

statsmodels in Python (`fit()` and `fit(cov_type="HC3", use_t=True)`), on R's `attitude` and
`PlantGrowth` data: the difference, both expected averages, their standard errors and intervals.
The values are in `a_question_about_a_regression_matches_statsmodels`.

## Not covered

- Questions about moderation ("for whom?") and mediation. In a plain regression the difference is the
  same for everyone, and the answer says so.
- The drawing is on the screen only.
