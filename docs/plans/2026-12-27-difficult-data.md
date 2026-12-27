# How often are the analyses right when the data are difficult?

**A study beside the app. It finds faults and repairs none.**

The app says "significant" at .05 and draws 95% intervals. Both promise something: a false alarm in 5 of 100 studies where nothing is there, and an interval that holds the truth in 95 of 100. Earlier trials counted this for the covariance model, the effect sizes, the later analyses and the comparison on several results ([verification matrix](../VERIFICATION-MATRIX.md)). Nobody had counted it for the intervals of PLS and mediation, for a model that leaves out something true, or for most of the difficulties below in the usual tests.

`scripts/robustness/trials.R` makes people whose truth is known, gives them to the app's own functions, and counts.

## What was fixed before the first run

`scripts/robustness/limits.csv` was committed before the first run: 94 cases, 452 things that are counted, the limits, the number of files, the seeds, and for each line whether we expect it to be right or not, with the reason. A review then added 7 lines and changed 4 limits, as told below.

| What is counted | Right when | Where the limit comes from |
|---|---|---|
| `false`: "significant" where nothing is there | .025 to .075 | The liberal criterion of Bradley (1978) |
| `held`: the 95% interval holds the truth | .925 to .975 | The same distance from .95 |
| `off`: how far the estimate is from the truth, as a share of it | -.10 to .10 | Muthén and Muthén ([2002](https://www.StatModel.com/download/FinalSEMsingle.pdf)) |
| `noticed`: a wrong model is called wrong | .80 or more | The usual aim for the power of a test |
| `blamed`: the guides of fit call a right model wrong | .075 or less | As for a false alarm. These guides have no level of their own, so never is best |

- Chance moves every count. A line is **right** when the count and two Monte Carlo errors on both sides lie within the limits, **outside** when they lie beyond them, and **cannot tell** otherwise. A line that cannot tell is run once more with four times the files, and then stays as it is.
- 2,000 files for the usual analyses, 1,000 for mediation and places, 600 for PLS and 400 for the covariance model. Bootstrap intervals use 1,000, 500 and 200 samples in place of the 5,000 of the app, which would take days.
- An expectation that turns out wrong is reported as such. The first version of this page also said that no limit is moved afterwards. Four were, for the reason below, and none after a result of these runs was read.
- "Nothing is there" is meant for the people and not for the columns. When a cause is left out, or a scale is measured with error, the columns really do go together. The same holds where a curve, or a scale that ends too soon, looks like an interaction. The test is then right about the columns, and a reader who takes it for the cause is wrong. `false` counts that reader.
- The truth of a logistic slope is the one that the same model finds among very many people. A cause that is left out brings that slope closer to zero even when it goes together with nothing else, so the slope of the full model is not what the interval is for.

## What a review changed while the first runs were going

A reviewer who had not written the trials (another Claude session) worked out the truths again. No result of these runs had been read. The reviewer had made small runs with other seeds for about 40 of the cases, and those numbers were known when the repairs were made. Each repair also follows from theory or from the code:

- `mediation39` made the errors spread with the middle column and not with the yes.
- The guides of fit had a lower limit of .025, so a guide that never complains about a right model would have been a fault. They now have the limit `blamed`.
- `logistic82` measured the smaller model by the slope of the full one. `logistic83` used a formula that is 3% off. Both now use the slope of the smaller model.
- In the covariance model the app goes by the interval of an arrow and not by P. Now both are counted (`false_arrow`, `false_arrow_p`), with the same expectation.

The three repaired cases were run again from the start. No file of the covariance model had been made before.

The review also found expectations that theory already contradicts: three lines of `regression29`, three of `sem71` and one of `mediation39`. They stay as they were written, and will be counted as wrong.

## Is it the app that is tried?

`trials.R app` gives one file of each case to these functions and to the app's own script, started as the app starts it. All numbers of all 94 cases were the same to the last digit.

## Results

The runs are under way, and nothing of them has been read yet.
