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

Of the 459 lines, 272 are right, 163 lie outside their limits, and 24 stay open after four times the files. 398 of the 435 decided lines came out as we had expected. The runs made 257,400 files. Every line, with its error, its seeds and its number of files, is in `scripts/robustness/results.csv`. The app was the one of commit 2dd1f1c, with R 4.3.3. One file of each case gives the same numbers with the app of 28 December (0d41b4c), and `trials.R app` was repeated with it: again all numbers of all 94 cases are the same to the last digit.

What a reader should take from this:

- **Welch, HC3 and the percentile bootstrap keep their word.** Welch's test and Games-Howell hold with very unequal groups and spreads. HC3 holds with uneven errors, in the regression and in the moderation. The percentile interval of a mediation gives no more false alarms than it should with few people, leaning or uneven errors. Only Welch has a limit that we found: about ten people who lean, against many.
- **What takes the spread to be even fails when it is not**, with up to 29 false alarms in 100: the usual errors of a regression, a moderation and the direct effect of a mediation, the row for equal variances, the usual analysis of variance, and also the rank tests, which many people take for safe.
- **PLS sees arrows that are not there, and makes the true ones too small.** An arrow that is not there was called significant in 8 to 14 of 100 files. The 8 stands for good items and 150 people, where chance still leaves it open whether that is too many. True arrows came out 21% too small with good items and 42% with weak ones.
- **The covariance model gives right intervals for its arrows, but its fit says less than it seems to.** This was so where the model is right and nobody shares a place. Its chi-square calls a right model wrong in 10 to 14 of 100 files with 60 to 150 people, and the guides of fit let a wrong model pass in 86 to 97 of 100.
- **People inside places counted as separate people** are the largest silent danger: 13 to 34 false alarms in 100 for a factor or an axis that goes with the place.
- **No test finds what is not in the file.** A cause that was left out gave a false answer in 46 to 78 of 100 files, and nothing in the numbers shows it.

### How to read the tables

A share such as .052 is the count itself. **Bold** lies outside its limits, and a question mark stands where chance still leaves it open. `off` is in percent of the truth. "The app warned" counts the files in which the app of these runs raised one of the notes that take weight from an answer. The page may say more, and the app has learned more since; both are written below.

### `compare_groups`

| Case | `false_welch` | `false_equal` | `false_ranks` | `held_gap` | `held_d` | Files | The app warned |
|---|---|---|---|---|---|---|---|
| 50 and 50 people | .052 | .052 | .052 | .942 | .940 | 2,000 |  |
| 8 and 8 people | .058 | .059 | .057 | .953 | .951 | 2,000 | 100 in 100: `small_groups` |
| 10 and 150 people | .054 | .057 | .053 | .951 | .953 | 2,000 |  |
| 10 and 150, the few twice as widely spread | .059 | **.287** | **.142** | .960 | **.730** | 2,000 |  |
| 10 and 150, the many twice as widely spread | .052 | **.000** | **.004** | .949 | **.999** | 2,000 |  |
| 50 and 50, answers 1 to 5 that lean | .048 | .048 | .050 | .949 | .952 | 2,000 |  |
| 10 and 150, answers 1 to 5 that lean | .080? | .048 | .051 | **.896** | **.987** | 8,000 |  |
| 10 and 150, an amount such as income | **.146** | .043 | .043 | **.845** | **.833** | 2,000 | 57 in 100: `far_value` |

Monte Carlo error at most .010.

### `compare_three`

| Case | `false_anova` | `false_welch` | `false_tukey` | `false_games` | `false_ranks` | Files | The app warned |
|---|---|---|---|---|---|---|---|
| 40, 40 and 40 people | .052 | .054 | .051 | .051 | .046 | 2,000 |  |
| 10, 40 and 150, the few twice as widely spread | **.232** | .056 | **.237** | .053 | **.107** | 2,000 |  |
| 10, 40 and 150, answers 1 to 5 that lean | .046 | **.082** | .042 | **.082** | .048 | 8,000 |  |

Monte Carlo error at most .009.

### `correlation`

| Case | `false_pearson` | `false_ranks` | `held_pearson` | `held_ranks` | `off_pearson` | Files | The app warned |
|---|---|---|---|---|---|---|---|
| 100 people | .053 | .054 | .948 | .955 | 0% | 2,000 |  |
| 10 people | .043 | .054 | .948 | .959 | -4% | 2,000 |  |
| 100, answers 1 to 5 that lean | .063 | .056 | **.905** | .946 | -1% | 2,000 |  |
| 100, amounts such as income | .050 | .050 | **.778** | .956 | +5% | 2,000 | 77 in 100: `far_value`, `bent_pair` |
| 100, one spreads where the other is far out | **.209** | **.097** | **.817** | **.903** | -1% | 8,000 | 36 in 100: `bent_pair` |
| 150, one answer in five missing | .057 | .058 | .954 | .959 | 0% | 2,000 |  |
| 150, people with a low second value leave the first empty | .045 | .051 | **.897** | **.906** | **-11%** | 2,000 |  |

Monte Carlo error at most .009, and 1.2 points for `off`.

### `regression`

| Case | `false_usual` | `false_hc3` | `held_usual` | `held_hc3` | `off_slope` | Files | The app warned |
|---|---|---|---|---|---|---|---|
| 100 people | .058 | .050 | .947 | .950 | 0% | 2,000 |  |
| 15 people | .037 | .038 | .950 | .956 | -1% | 2,000 | 100 in 100: `few_rows_per_predictor` |
| 100, leaning errors | .049 | .041 | .949 | .955 | -1% | 8,000 |  |
| 15, leaning errors | .059 | .038 | .950 | .967 | -1% | 2,000 | 100 in 100: `few_rows_per_predictor` |
| 100, uneven errors | **.127** | .060 | **.869** | .944 | 0% | 2,000 | 77 in 100: `uneven_spread`, `bent_relation` |
| 20, uneven errors | **.114** | .059 | **.901** | .939 | +4% | 2,000 | 100 in 100: `few_rows_per_predictor`, `uneven_spread` |
| 150, a yes from 15 people who spread twice as widely | **.236** | .057 | .948 | .950 | 0% | 2,000 | 80 in 100: `uneven_spread` |
| 150, one answer in seven missing in each column | .049 | .043 | .952 | .951 | +1% | 2,000 | 100 in 100: `many_left_out` |
| 150, the same gaps filled with the mean | .060 | .062 | **.887** | **.890** | **-16%** | 2,000 | 100 in 100: `many_filled` |
| 150, people with a low result leave the first factor empty | .053 | .059 | **.838** | **.844** | **-22%** | 2,000 | 100 in 100: `many_left_out` |
| 150, a cause that is not in the model | **.598** | **.579** | .946 | .946 | -1% | 2,000 |  |
| 150, the first factor measured with alpha .70 | .072? | .071? | **.860** | **.863** | **-19%** | 8,000 |  |
| 12 places of 15, the second factor belongs to the place | **.310** | **.316** | .957 | .955 | 0% | 2,000 | 10 in 100: `bent_relation` |

Monte Carlo error at most .011, and 1.8 points for `off`.

### `mediation`

| Case | `false_indirect` | `false_corrected` | `false_direct` | `held_indirect` | `held_corrected` | `off_indirect` | Files | The app warned |
|---|---|---|---|---|---|---|---|---|
| 100 people | .056 | **.085** | .044 | .940 | .949 | 0% | 4,000 |  |
| 100, neither arrow is there | **.006** | **.013** |  |  |  |  | 1,000 |  |
| 50 people | .044 | .077? | .047 | .939 | .949 | 0% | 4,000 | 100 in 100: `few_rows_per_predictor` |
| 20 people | **.018** | .039 | .049 | .934 | **.914** | -1% | 4,000 | 100 in 100: `few_rows_per_predictor` |
| 100, leaning errors | .058 | **.091** | .045 | .942 | .950 | 0% | 4,000 |  |
| 30, leaning errors | .043 | .068? | .056 | .929? | .946 | -1% | 4,000 | 100 in 100: `few_rows_per_predictor` |
| 100, uneven errors | .041 | **.086** | **.196** | .938 | .943 | +1% | 4,000 |  |
| 150, a yes from 15 people who spread twice as widely | **.005** | **.015** | **.247** | .935 | **.912** | 0% | 4,000 |  |
| 150, one answer in ten missing in each column | .057 | .080? | .054 | .952 | .957 | 0% | 4,000 | 100 in 100: `many_left_out` |
| 150, people with a low result leave the middle empty | .050 | .075? | .055 | **.859** | **.895** | **-23%** | 4,000 | 100 in 100: `many_left_out` |
| 100, a cause of both the middle and the result is not in the model | **.455** | **.553** | **.105** | **.847** | **.819** | **+50%** | 1,000 |  |
| 150, the middle measured with alpha .70 | .055 | .081? | **.084** | **.734** | **.788** | **-32%** | 4,000 |  |
| 150, the result really comes before the middle | **.401** | **.455** |  |  |  |  | 1,000 |  |
| 12 places of 15, X belongs to the place | **.343** | **.373** | **.313** | **.763** | **.772** | 0% | 1,000 |  |

Monte Carlo error at most .016, and 2.2 points for `off`.

### `moderation`

| Case | `false_usual` | `false_hc3` | `held_usual` | `held_hc3` | `off_change` | Files | The app warned |
|---|---|---|---|---|---|---|---|
| 100 people | .053 | .051 | .948 | .953 | +1% | 2,000 |  |
| 30 people | .051 | .044 | .953 | .958 | +2% | 2,000 | 100 in 100: `few_rows_per_predictor` |
| 100, leaning errors | .047 | .043 | .948 | .948 | -1% | 2,000 | 10 in 100: `uneven_spread` |
| 100, both factors lean | .056 | .058 | .955 | .952 | -1% | 2,000 |  |
| 100, uneven errors | **.210** | .067 | **.795** | .934 | +1% | 8,000 | 93 in 100: `uneven_spread`, `curve_or_interaction` |
| 150, a yes from 15 people who spread twice as widely | **.248** | .062 | **.752** | .934 | +6%? | 8,000 | 95 in 100: `uneven_spread` |
| 150, one answer in ten missing in each column | .052 | .053 | .946 | .946 | -2% | 2,000 | 100 in 100: `many_left_out` |
| 150, both factors measured with alpha .70 | .045 | .052 | **.895** | **.899** | **-27%** | 2,000 |  |
| 150, a curve instead of an interaction | **.789** | **.712** |  |  |  | 2,000 | 74 in 100: `curve_or_interaction`, `uneven_spread` |
| 150, most people gave the top answer to the result | **.491** | **.483** |  |  |  | 2,000 | 31 in 100: `uneven_spread`, `curve_or_interaction` |
| 12 places of 15, the moderator belongs to the place | .044 | .048 | .952 | .952 | 0% | 2,000 |  |

Monte Carlo error at most .011, and 3.2 points for `off`.

### `pls`

| Case | `false_arrow` | `held_aim` | `held_arrow` | `held_aim_through` | `held_through` | `off_arrow` | `off_second` | Files | The app warned |
|---|---|---|---|---|---|---|---|---|---|
| 150 people | .083? | .940 | **.833** | .950 | **.699** | **-21%** | **-18%** | 2,400 | 5 in 100: `negative_loading` |
| 60 people | **.089** | .945 | .956 | .945 | .940 | **-17%** | **-13%** | 2,400 | 100 in 100: `few_rows_per_predictor`, `negative_loading` |
| 30 people | **.103** | .930? | .958 | .943 | .974? | **-15%** | -9%? | 2,400 | 100 in 100: `few_rows_per_predictor`, `negative_loading` |
| 150, answers 1 to 5 that lean | **.104** | .940 | **.746** | .943 | **.536** | **-30%** | **-28%** | 2,400 | 12 in 100: `negative_loading` |
| 150, weak items (.60, .50, .40) | **.141** | **.908** | **.537** | **.886** | **.193** | **-42%** | **-40%** | 2,400 | 36 in 100: `negative_loading` |
| 250, one answer in 25 missing in each item | **.095** | .944 | **.813** | .951 | **.707** | **-21%** | **-18%** | 2,400 | 100 in 100: `many_left_out`, `negative_loading` |
| 250, one in seven missing, filled with the mean | **.113** | .953 | **.580** | .952 | **.335** | **-27%** | **-24%** | 600 | 100 in 100: `many_filled`, `negative_loading` |
| 12 places of 15, all axes alike by .30 | **.160** | **.880** | **.718** | **.878** | **.600** | **-22%** | **-17%** | 600 | 6 in 100: `negative_loading` |
| 150, an item of B belongs to C as well | **.938** | .945 | **.422** | .957 | **.362** | **-41%** | **-18%** | 2,400 |  |
| 150, an arrow from A to D is left out | **.095** | .951 | **.828** | .948 | .924? | **-21%** | +6% | 2,400 | 6 in 100: `negative_loading` |

Monte Carlo error at most .020, and 0.9 points for `off`.

### `sem`

| Case | `false_arrow` | `false_arrow_p` | `held_arrow` | `held_through` | `off_arrow` | `off_second` | `false_test` | `blamed_fit` | `noticed_test` | `noticed_fit` | Files | The app warned |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 150 people | .048 | .059 | .941 | .946 | +1% | -1% | **.099** | .001 |  |  | 1,600 |  |
| 60 people | .034? | .064? | .959 | .958 | -1% | -2% | **.126** | **.556** |  |  | 1,600 | 100 in 100: `few_people_for_model` |
| 150, answers 1 to 5 that lean | .043 | .066? | .953 | .919? | -7% | -9%? | **.137** | .029 |  |  | 1,600 |  |
| 12 places of 15, all axes alike by .30 | **.130** | **.131** | **.876** | **.879** | 0% | -1% | **.091** | .007 |  |  | 1,600 |  |
| 150, an item of B belongs to C as well | **.535** | **.801** | **.844** | **.842** | **-28%** | -1% |  |  | **.648** | **.131** | 400 | 44 in 100: `negative_variance` |
| 150, the errors of two items go together by .40 | .061 | .077? | .948 | .954 | -2% | +1% |  |  | **.519** | **.032** | 1,600 |  |
| 150, an arrow from A to D is left out | .052 | .051 | .936? | **.822** | +9%? | **+37%** |  |  | **.237** | **.140** | 1,600 |  |

Monte Carlo error at most .025, and 1.3 points for `off`.

### `logistic`

| Case | `false_wald` | `held_odds` | `off_b` | Files | The app warned |
|---|---|---|---|---|---|
| 300 people, half say yes | .048 | .953 | +2% | 2,000 |  |
| 40 people, half say yes | .041 | .959 | **+14%** | 8,000 | 88 in 100: `few_events` |
| 200, 12 say yes | .048 | .954 | +4% | 2,000 | 98 in 100: `few_events` |
| 100, 5 say yes | .034 | .967 | **+13%** | 8,000 | 99 in 100: `few_events` |
| 200, the second factor is a yes from 10 people | .026? | .950 | +2% | 8,000 |  |
| 200, both factors lean | .051 | .946 | +3% | 2,000 |  |
| 150, one person far out who goes against the rest | .059 | **.681** | **-45%** | 2,000 |  |
| 200, people who say no often leave the first factor empty | .043 | .954 | +3% | 2,000 | 94 in 100: `many_left_out` |
| 200, a cause that is not in the model | **.780** | .958 | +4% | 2,000 |  |
| 12 places of 15, the second factor belongs to the place | **.278** | .943 | +5% | 2,000 |  |

Monte Carlo error at most .010, and 1.6 points for `off`.

### `nested`

| Case | `false_place` | `false_person` | `held_place` | Files | The app warned |
|---|---|---|---|---|---|
| 30 places of 15 | .042 | .059 | .941 | 1,000 |  |
| 12 places of 15 | .044 | .051 | .957 | 1,000 |  |
| 6 places of 15 | .047 | .046 | .955 | 1,000 | 100 in 100: `few_places` |
| 12 places of 5 to 60 people | .049 | .042 | .954 | 1,000 |  |
| 12 places of 15 that lean | .046 | .053 | .950 | 4,000 |  |
| 12 places of 15, the second factor matters differently in each | .055 | **.273** | .960 | 1,000 |  |

Monte Carlo error at most .014.

### `reliability`

| Case | `held_alpha` | Files | The app warned |
|---|---|---|---|
| 100 people, five equal items | .947 | 2,000 |  |
| 15 people, five equal items | .954 | 2,000 |  |
| 100, five unequal items | .950 | 2,000 |  |
| 100, answers 1 to 5 that lean | **.908** | 2,000 |  |
| 12 places of 15, the axis alike by .30 | **.875** | 2,000 |  |

Monte Carlo error at most .007.

### What we had expected wrongly

22 lines that we expected to be right lie outside their limits:

- **The bias-corrected interval of a mediation** gives false alarms in 8 to 9 of 100 files with 100 people, also where nothing is difficult (.085). We expected this only with few people. Fritz, Taylor and MacKinnon ([2012](https://pmc.ncbi.nlm.nih.gov/articles/PMC3773882)) describe the same for small samples where the other arrow is medium or larger, as it is here.
- **PLS** sees arrows that are not there not only with 30 people but in every other case too (only .083, with 150 people and good items, stays open). With weak items its interval also misses what PLS itself aims at (.908 and .886).
- **The chi-square of the covariance model** is already too high with 150 people and good items (.099).
- **Leaning answers** make the interval of a correlation too narrow (.905) and that of Cohen's d too wide (.987).
- **An indirect effect** is found too rarely with 20 people (.018) and where it starts from a yes of 15 people (.005). There the corrected interval also misses the true effect too often (.912).
- `sem71`, an item that belongs to two axes: three lines. The review had already said that the wrong arrow takes from the true one.

15 lines that we expected to fail are right:

- **Few people** do less harm than we thought: the intervals of a mediation with 20 and 30 people, those of PLS with 30 and 60 for what PLS aims at, places when there are only six, and a logistic regression with 5 or 12 who said yes.
- `regression29`, a cause that is not in the model: the slope of the other factor stays right (three lines). The review had said this too.
- With leaning answers the guides of fit hardly blame a right model (.029).

The 24 open lines all lie close to a limit. The highest share of false alarms among them is .083, and the lowest share of intervals that hold the truth is .919.

### Why PLS sees arrows that are not there

This was looked at after the first round and not declared before (`trials.R empty`, 2,000 other files each). The same people were also given to an ordinary regression between the mean scores of their axes.

| | Spread of the empty arrow: PLS | Mean scores | Within .04 of zero: PLS | Mean scores | False alarms with mean scores |
|---|---|---|---|---|---|
| 150 people | .090 | .080 | 28 in 100 | 37 in 100 | .054 |
| 60 people | .163 | .128 | 12 in 100 | 25 in 100 | .054 |
| 150, weak items | .124 | .082 | 7 in 100 | 35 in 100 | .068 |
| 150, leaning answers | .102 | .083 | 16 in 100 | 35 in 100 | .070 |

PLS chooses the weights of the items so that the axes go together well. Where there is nothing, it finds the chance that is there, so its empty arrows avoid zero. This belongs to the method and not to the app, whose numbers agree with the R package plspm ([verification matrix](../VERIFICATION-MATRIX.md)). It is strongest with few people and with weak items.

## What each failure becomes

**Repaired while the runs were going** ([pull request 156](https://github.com/Kemetra/Thesis-Studio/pull/156)). Counted with the app of 28 December in 200 files of each case (`trials.R warns`, chance moves a share by up to 7 in 100):

| What failed | Counted | Now |
|---|---|---|
| Mediation: uneven errors, the direct effect | False .196 and .247 | Warned in 100 of 100 files of both cases, by arrow. In the first case it also calls an arrow bent in 31 of 100 files, which is wrong there |
| Logistic regression: one person far out who goes against the rest | -45%; the interval holds .681 | Warned in 78 of 100 files that one person turns or pulls the answer |

**Handed to the work on warnings** (item A4, "say when a model does not hold"), because the file itself shows the difficulty and the page says nothing of it, or the wrong thing:

| # | What fails | Counted | What the page says today | What would help the reader |
|---|---|---|---|---|
| 1 | PLS: an arrow that is not there | False .083 with good items and 150 people, .089 with 60 people, .104 with leaning answers, .141 with weak items | P, and nothing about it. With 60 people it warns of few people | An arrow with P near .05 is uncertain here, above all with weak items. Compare it with the covariance model or with mean scores |
| 2 | PLS: true arrows come out too small | -21% with good items, -42% with weak ones; the interval holds the true arrow in .833 and .537 | Nothing | One sentence: the errors of the items make every arrow smaller than it is between the axes themselves |
| 3 | Rank tests with very unequal groups and spreads | False .142 for two groups and .107 for three; .004 the other way round | That one group "tends to be higher" | The test also reacts to a difference in spread |
| 4 | Cohen's d, the same groups | The interval holds .730, or .999 the other way round | That d is divided by the pooled standard deviation | The interval takes the spreads to be equal |
| 5 | Welch's test with a small group that leans | The interval holds .896 for answers and .845 for incomes (false .146); false .082 for three groups of answers | Nothing for answers; "a far value" in 57 of 100 files for incomes | With about ten people who lean, t is a rough guide |
| 6 | Correlation: one column spreads where the other is far out | False .209, by ranks .097; the interval holds .817 | That uneven errors are not looked for; and in 36 of 100 files that the relationship is bent, which is wrong here | Say that the spread is uneven, as the regression does |
| 7 | Correlation: a third left one column empty | -11%; the interval holds .897 | Only the number of people of each pair | Say how many were left out, as the regression does |
| 8 | Places: a factor matters differently in each | False .273 | That there are few places, and that uneven errors are not looked for | Say that the model gives every place the same line, or look whether the lines differ |
| 9 | Moderation: most people gave the top answer to the result | False .491 | Uneven errors in 31 of 100 files; HC3, which it then offers, does not help (.483) | Where over half gave the highest answer, an interaction can be the end of the scale |
| 10 | Covariance model: chi-square calls a right model wrong | False .099 with 150 people, .126 with 60, .137 with leaning answers | "With a large sample even small differences are found" | With 150 people or fewer it also comes out too high when the model is right |
| 11 | Covariance model: a wrong model passes the guides of fit | Noticed by them in .131, .032 and .140 | "The model fits the data well by the usual guides" | A good fit does not show that no arrow is missing or wrong |
| 12 | Mediation: the bias-corrected interval, which a person can choose | False .085 with 100 people and nothing difficult, .091 with leaning errors; the usual interval has .056 and .058 | At the choice: "The percentile interval is the first choice of SmartPLS and PROCESS" | Say at the choice that the corrected one gives more false alarms |

**Limits that stay**, because the file does not show them, or because the page already says it:

| What fails | Counted | Why it stays |
|---|---|---|
| A cause that is not in the model | False .598 in a regression, .780 in a logistic one, .455 for an indirect effect | The file does not hold it. The pages say "a relationship, not a cause" |
| The result comes before the middle | False .401 | The numbers do not know the order. The page says that the order is an assumption |
| A scale with alpha .70 | -19% in a regression, -32% in a mediation, -27% for an interaction | Known only where the axis was made in the app. A sentence there would be a useful addition |
| People inside places, counted as separate | False .310, .343, .278, .160 (PLS), .130 (covariance model); alpha holds .875 | The app asks how the answers were collected and warns when the person says "places". Without that answer it is silent |
| People with a low result left a column empty | -22%, -23% | The page says that they were left out and may differ |
| Gaps filled with the mean | -16% in a regression; false .113 in PLS | The page says so, and names a better way |
| Uneven errors in a regression or a moderation | False .127 and .236, .210 and .248 | The page warns in 68 to 93 of 100 files and offers HC3, which is right (.060, .057, .067, .062). With 20 people (false .114) it sees the spread in 6 of 100 files, but warns of few people in all |
| The usual analysis of variance, Tukey's comparisons and the row for equal variances | False .232, .237 and .287 | The sentence uses Welch and Games-Howell, which are right there (.056 and .053) |
| A curve that looks like an interaction | False .789 | The page names the curve in most files |
| Correlation of leaning answers or of incomes | The interval holds .905 and .778 | Small for answers. For incomes the page warns in about three of four files. By ranks the interval is right |
| Alpha of leaning answers | The interval holds .908 | Small |
| Cohen's d of leaning answers | The interval holds .987 | A little too wide, never too narrow |
| An indirect effect with 20 people, with no arrow at all, or from a yes of 15 people | False .018, .006 and .005 | Too careful, never too bold |
| Few answers of one kind in a logistic regression | +14% with 40 people, +13% with five who said yes | The page warns |
| An item that belongs to two axes | False .938 in PLS, .535 in the covariance model | The table of cross-loadings shows it to a reader who looks |
| Guides of fit with 60 people | A right model is blamed in .556 | The page says that the sample is small for the model |

## What was not tried

- The same people several times, tables of counts, several middles at once, a moderated mediation, comparisons between groups in PLS and the covariance model, and the intervals of HTMT.
- Weights, and missing answers filled by several estimates.
- Dependent rows in t tests and correlations: counted earlier, see the matrix.
- Reversed arrows in PLS and in the covariance model. With these drawings they often fit exactly as well, so no number could show them.
- Other sizes of the same difficulty. Each case is one example, and a stronger or weaker one gives another number.
