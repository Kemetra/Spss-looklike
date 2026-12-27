# How often are the analyses right when the data are difficult?

**A study beside the app. It finds faults and repairs none.**

The app says "significant" at .05 and draws 95% intervals. Both promise something: a false alarm in 5 of 100 studies where nothing is there, and an interval that holds the truth in 95 of 100. Earlier trials counted this for the covariance model, the effect sizes, the later analyses and the comparison on several results ([verification matrix](../VERIFICATION-MATRIX.md)). Nobody had counted it for the intervals of PLS and mediation, for a model that leaves out something true, or for most of the difficulties below in the usual tests.

`scripts/robustness/trials.R` makes people whose truth is known, gives them to the app's own functions, and counts.

## What was fixed before the first run

`scripts/robustness/limits.csv` was committed before any run: 94 cases, 452 things that are counted, the limits, the number of files, the seeds, and for each line whether we expect it to be right or not, with the reason.

| What is counted | Right when | Where the limit comes from |
|---|---|---|
| `false`: "significant" where nothing is there | .025 to .075 | The liberal criterion of Bradley (1978) |
| `held`: the 95% interval holds the truth | .925 to .975 | The same distance from .95 |
| `off`: how far the estimate is from the truth, as a share of it | -.10 to .10 | Muthén and Muthén ([2002](https://www.StatModel.com/download/FinalSEMsingle.pdf)) |
| `noticed`: a wrong model is called wrong | .80 or more | The usual aim for the power of a test |

- Chance moves every count. A line is **right** when the count and two Monte Carlo errors on both sides lie within the limits, **outside** when they lie beyond them, and **cannot tell** otherwise. A line that cannot tell is run once more with four times the files, and then stays as it is.
- 2,000 files for the usual analyses, 1,000 for mediation and places, 600 for PLS and 400 for the covariance model. Bootstrap intervals use 1,000, 500 and 200 samples in place of the 5,000 of the app, which would take days.
- An expectation that turns out wrong is reported as such. No limit is moved afterwards.

## Is it the app that is tried?

`trials.R app` gives one file of each case to these functions and to the app's own script, started as the app starts it. All numbers of all 94 cases were the same to the last digit.

## Results

None yet. The runs begin after this page and the limits are committed.
