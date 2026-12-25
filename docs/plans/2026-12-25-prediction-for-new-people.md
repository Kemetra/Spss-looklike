# Prediction for new people

How close is a linear regression for people it has not seen? The person presses one button under a
regression result. The answer is kept in the outputs beside the regression.

## What is calculated

`src-tauri/resources/r_bridge/prediction.R`, in base R. The regression is fitted again from the same
request; no fitted object is saved.

- **One person hidden at a time** (leave-one-out) leads, because it needs no random draw.
- **A tenth hidden at a time** (10-fold), the average of 20 random divisions, or 5 above 20,000
  people. The seed is fixed and the rows are sorted first, so their order in the file changes nothing.
- **Guessing the average for everyone**, for the same hidden people, is the comparison. R squared for
  new people is 1 minus the ratio of the two sums of squared misses, and can be below zero.
- **The 95% range for one new person**, and how often it held the real value.
- **Groups of similar guesses** for the drawing. No single person is shown: the middle 80% is left out
  for groups under 10.

The regression is not refitted for each hidden group. With Q the orthonormal basis of its columns, the
errors of a hidden group S are (I - Q_S Q_S')^-1 e_S.

## What was compared

| Compared with | What | Result |
| --- | --- | --- |
| Published value (James et al., An Introduction to Statistical Learning; Auto data, n = 392) | leave-one-out mean squared error, 24.23151 | every printed digit |
| `boot::cv.glm` in R, `mtcars` with a category | leave-one-out mean squared error | relative difference below 1e-14 |
| Refitting `lm` without the hidden people, `mtcars` | every leave-one-out value, the range, and 10-fold with the same divisions | relative difference below 1e-14 |
| Refitting in Python (`scripts/reference_values.py`), sample questionnaire | leave-one-out, comparison and range | six decimals |

200,000 people and 30 factors took 8 seconds.

## Refused, with a reason

Fewer than 20 people, too few people for the number of factors, a result with two values, and a person
who is alone in a group or alone with some value.

## Not covered

- Results with two values (logistic models), mediation and moderation.
- Hiding whole classes or schools together. The footnote warns that the test is too optimistic when
  several rows belong together, or when the factors were picked after looking at their results.
- An interval around the accuracy itself.
