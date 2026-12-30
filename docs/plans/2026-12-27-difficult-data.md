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

`trials.R app` gives one file of each case to these functions and to the app's own script, started as the app starts it. All numbers of all 94 cases were the same to the last digit. Since the warnings are counted too, it also compares what the app warns of. That is the same in all 94 as well, and with `ENGINE` 11 so are the numbers. The first version of this check left the warnings out, and one of them, the end of a scale, was not counted because these functions lacked a part of the app.

## Results

Of the 459 lines, 272 are right, 163 lie outside their limits, and 24 stay open after four times the files. 398 of the 435 decided lines came out as we had expected. The runs made 257,400 files. Every line, with its error, its seeds and its number of files, is in `scripts/robustness/results.csv`. The app was the one of commit 2dd1f1c, with R 4.3.3. The app of 28 December (22cc8fb) gives the same numbers in one file of each case, and `trials.R app` was repeated with it: all numbers of all 94 cases are still the same as from the app's own script, to the last digit.

35 cases had a line that the first round left open. These cases were run again whole, so a line that was clear before is counted on four times the files too. The app gave no answer in 111 of the 8,000 files of `logistic77` (five who said yes), in 18 of `logistic78`, and in five or fewer of three other cases. Those files are not counted.

What a reader should take from this:

- **Where the spread is uneven, Welch, HC3 and the percentile bootstrap keep their word.** Welch's test and Games-Howell hold with very unequal groups and spreads. HC3 holds in the regression and in the moderation. The percentile interval of a mediation gives no more false alarms than it should with few people, leaning or uneven errors, and sometimes too few. Welch and Games-Howell fail with about ten people who lean, against many. None of these helps against a cause that was left out, people inside places, a curve, or a scale that ends too soon.
- **What takes the spread to be even fails when it is not**, with up to 29 false alarms in 100: the usual errors of a regression, a moderation and the direct effect of a mediation, the row for equal variances, the usual analysis of variance, and also the rank tests, which many people take for safe.
- **PLS sees arrows that are not there, and makes the true ones too small.** Where the drawing is right and nobody shares a place, an arrow that is not there was called significant in 8 to 14 of 100 files. The 8 stands for good items and 150 people, where the runs leave it open whether that is too many; 1,000 other files (.094) say that it is. A part of these, a third with weak items, came from a rule of the app that is repaired since. Now it is 7 to 10 of 100, [see below](#the-ten-cases-of-pls-again-with-engine-11). True arrows came out 21% too small with good items and 42% with weak ones.
- **The covariance model mostly gives right intervals for its arrows** when the model is right and nobody shares a place, **but its fit says less than it seems to.** Its chi-square calls a right model wrong in about 14 of 100 files with 60 people or with leaning answers, and in about 8 with 150 people and good items. The guides of fit let a wrong model pass in 86 to 97 of 100 files.
- **People inside places who are counted as separate people** give 13 to 34 false alarms in 100 for a factor or an axis that goes with the place. The app warns of it when the person says so. Without that answer it says nothing about classes, schools or branches; by itself it notices only pairs, a mother with her children, and small units of equal size.
- **No test finds what is not in the file.** A cause that was left out gave a false answer in 46 to 78 of 100 files, and nothing in the numbers shows it.

### How to read the tables

A share such as .052 is the count itself: 5.2 in 100 files. **Bold** lies outside its limits, and a question mark stands where chance still leaves it open. `few` and `many` in the names of the cases are the smaller and the larger group.

| Name in the tables | What it counts |
|---|---|
| `false_welch`, `false_equal`, `false_ranks`, `false_anova` | False alarms of Welch's test, of the t test that takes the spreads to be equal, of the tests by ranks, and of the usual analysis of variance |
| `false_tukey`, `false_games` | False alarms when each pair of groups is compared, by Tukey and by Games-Howell. Like Welch's test, Games-Howell allows for unequal spreads |
| `held_gap`, `held_d` | The interval of the difference between two averages, and that of Cohen's d |
| `false_pearson`, `held_pearson`, `off_pearson`, `held_ranks` | The usual correlation (Pearson): its false alarms, its interval, and how far it is from the truth. `held_ranks` is the interval of the correlation by ranks (Spearman), and `false_ranks` there its false alarms |
| `..._usual`, `..._hc3` | The same model with the usual errors, and with robust errors (HC3), which allow for uneven spread |
| `false_indirect`, `false_corrected`, `false_direct` | False alarms of the way through the middle, by the percentile interval that the app uses, and by the bias-corrected one that a person can choose; and of the direct way. `held_indirect` and `held_corrected` are these two intervals where the way through the middle is there |
| `held_arrow`, `held_aim` | PLS and the covariance model: the interval holds the true arrow between the axes. `aim` is what PLS itself finds with very many people, which is less than the true arrow |
| `held_through`, `held_aim_through` | The same for the way over two arrows |
| `false_arrow`, `false_arrow_p` | An arrow that is not there. In the covariance model the page goes by the interval; `_p` goes by P |
| `false_test`, `blamed_fit`, `noticed_test`, `noticed_fit` | The chi-square test, and the guides of fit (CFI, TLI, RMSEA, SRMR): a right model is called wrong, and a wrong model is noticed |
| `false_wald`, `held_odds`, `off_b` | The logistic regression: its test, the interval of its odds ratio, and its slope |
| `false_place`, `held_place`, `false_person` | A factor that belongs to the place, and one that belongs to each person |
| `held_alpha` | The interval of Cronbach's alpha |
| `off_...` | How far the estimate is from the truth, in percent of it. `off_second` is the arrow from C to D |

"The app warns" is newer than the runs: it was counted with the app of 28 December that has all the warnings named below, in 200 files of each case (`trials.R warns`, `warnings.csv`), so chance moves a share by up to 7 in 100. The names are those of the notes in the R scripts, and the number is how many of 100 sets of people get the note. Many cases make two sets for each file, one with the effect and one without it, and both count. Notes that fewer than 5 in 100 get are left out. The page may say more than these notes; that is written further below.

### `compare_groups`

| Case | `false_welch` | `false_equal` | `false_ranks` | `held_gap` | `held_d` | Files | The app warns |
|---|---|---|---|---|---|---|---|
| 50 and 50 people | .052 | .052 | .052 | .942 | .940 | 2,000 |  |
| 8 and 8 people | .058 | .059 | .057 | .953 | .951 | 2,000 | `small_groups` 100 |
| 10 and 150 people | .054 | .057 | .053 | .951 | .953 | 2,000 |  |
| 10 and 150, the few twice as widely spread | .059 | **.287** | **.142** | .960 | **.730** | 2,000 | `uneven_by_group` 78 |
| 10 and 150, the many twice as widely spread | .052 | **.000** | **.004** | .949 | **.999** | 2,000 |  |
| 50 and 50, answers 1 to 5 that lean | .048 | .048 | .050 | .949 | .952 | 2,000 |  |
| 10 and 150, answers 1 to 5 that lean | .080? | .048 | .051 | **.896** | **.987** | 8,000 | `leaning_small_group` 72 |
| 10 and 150, an amount such as income | **.146** | .043 | .043 | **.845** | **.833** | 2,000 | `leaning_small_group` 100, `far_value` 34, `uneven_by_group` 14 |

Monte Carlo error at most .010.

### `compare_three`

| Case | `false_anova` | `false_welch` | `false_tukey` | `false_games` | `false_ranks` | Files | The app warns |
|---|---|---|---|---|---|---|---|
| 40, 40 and 40 people | .052 | .054 | .051 | .051 | .046 | 2,000 |  |
| 10, 40 and 150, the few twice as widely spread | **.232** | .056 | **.237** | .053 | **.107** | 2,000 | `uneven_by_group` 67 |
| 10, 40 and 150, answers 1 to 5 that lean | .046 | **.082** | .042 | **.082** | .048 | 8,000 | `leaning_small_group` 72 |

Monte Carlo error at most .009.

### `correlation`

| Case | `false_pearson` | `false_ranks` | `held_pearson` | `held_ranks` | `off_pearson` | Files | The app warns |
|---|---|---|---|---|---|---|---|
| 100 people | .053 | .054 | .948 | .955 | 0% | 2,000 |  |
| 10 people | .043 | .054 | .948 | .959 | -4% | 2,000 |  |
| 100, answers 1 to 5 that lean | .063 | .056 | **.905** | .946 | -1% | 2,000 |  |
| 100, amounts such as income | .050 | .050 | **.778** | .956 | +5% | 2,000 | `far_value` 44, `uneven_pair` 12, `bent_pair` 7 |
| 100, one spreads where the other is far out | **.209** | **.097** | **.817** | **.903** | -1% | 8,000 | `uneven_pair` 53, `bent_pair` 6 |
| 150, one answer in five missing | .057 | .058 | .954 | .959 | 0% | 2,000 | `many_left_out` 100 |
| 150, people with a low second value leave the first empty | .045 | .051 | **.897** | **.906** | **-11%** | 2,000 | `many_left_out` 100 |

Monte Carlo error at most .009, and 1.2 points for `off`.

### `regression`

| Case | `false_usual` | `false_hc3` | `held_usual` | `held_hc3` | `off_slope` | Files | The app warns |
|---|---|---|---|---|---|---|---|
| 100 people | .058 | .050 | .947 | .950 | 0% | 2,000 |  |
| 15 people | .037 | .038 | .950 | .956 | -1% | 2,000 | `few_rows_per_predictor` 100 |
| 100, leaning errors | .049 | .041 | .949 | .955 | -1% | 8,000 |  |
| 15, leaning errors | .059 | .038 | .950 | .967 | -1% | 2,000 | `few_rows_per_predictor` 100, `one_person_pulls` 9 |
| 100, uneven errors | **.127** | .060 | **.869** | .944 | 0% | 2,000 | `uneven_spread` 68 |
| 20, uneven errors | **.114** | .059 | **.901** | .939 | +4% | 2,000 | `few_rows_per_predictor` 100, `uneven_spread` 6 |
| 150, a yes from 15 people who spread twice as widely | **.236** | .057 | .948 | .950 | 0% | 2,000 | `uneven_spread` 74, `one_person_turns` 9 |
| 150, one answer in seven missing in each column | .049 | .043 | .952 | .951 | +1% | 2,000 | `many_left_out` 100 |
| 150, the same gaps filled with the mean | .060 | .062 | **.887** | **.890** | **-16%** | 2,000 | `many_filled` 100 |
| 150, people with a low result leave the first factor empty | .053 | .059 | **.838** | **.844** | **-22%** | 2,000 | `many_left_out` 100 |
| 150, a cause that is not in the model | **.598** | **.579** | .946 | .946 | -1% | 2,000 |  |
| 150, the first factor measured with alpha .70 | .072? | .071? | **.860** | **.863** | **-19%** | 8,000 |  |
| 12 places of 15, the second factor belongs to the place | **.310** | **.316** | .957 | .955 | 0% | 2,000 | `bent_relation` 7 |

Monte Carlo error at most .011, and 1.8 points for `off`.

### `mediation`

| Case | `false_indirect` | `false_corrected` | `false_direct` | `held_indirect` | `held_corrected` | `off_indirect` | Files | The app warns |
|---|---|---|---|---|---|---|---|---|
| 100 people | .056 | **.085** | .044 | .940 | .949 | 0% | 4,000 |  |
| 100, neither arrow is there | **.006** | **.013** |  |  |  |  | 1,000 |  |
| 50 people | .044 | .077? | .047 | .939 | .949 | 0% | 4,000 | `few_rows_per_predictor` 100 |
| 20 people | **.018** | .039 | .049 | .934 | **.914** | -1% | 4,000 | `few_rows_per_predictor` 100 |
| 100, leaning errors | .058 | **.091** | .045 | .942 | .950 | 0% | 4,000 | `one_person_turns` 5 |
| 30, leaning errors | .043 | .068? | .056 | .929? | .946 | -1% | 4,000 | `few_rows_per_predictor` 100, `one_person_turns` 9, `one_person_pulls` 7, `uneven_arrow` 5 |
| 100, uneven errors | .041 | **.086** | **.196** | .938 | .943 | +1% | 4,000 | `uneven_arrow` 99, `one_person_turns` 19, `one_person_pulls` 11 |
| 150, a yes from 15 people who spread twice as widely | **.005** | **.015** | **.247** | .935 | **.912** | 0% | 4,000 | `uneven_arrow` 97, `one_person_turns` 21, `one_person_pulls` 6 |
| 150, one answer in ten missing in each column | .057 | .080? | .054 | .952 | .957 | 0% | 4,000 | `many_left_out` 96 |
| 150, people with a low result leave the middle empty | .050 | .075? | .055 | **.859** | **.895** | **-23%** | 4,000 | `many_left_out` 100 |
| 100, a cause of both the middle and the result is not in the model | **.455** | **.553** | **.105** | **.847** | **.819** | **+50%** | 1,000 |  |
| 150, the middle measured with alpha .70 | .055 | .081? | **.084** | **.734** | **.788** | **-32%** | 4,000 |  |
| 150, the result really comes before the middle | **.401** | **.455** |  |  |  |  | 1,000 |  |
| 12 places of 15, X belongs to the place | **.343** | **.373** | **.313** | **.763** | **.772** | 0% | 1,000 | `bent_arrow` 21 |

Monte Carlo error at most .016, and 2.2 points for `off`.

### `moderation`

| Case | `false_usual` | `false_hc3` | `held_usual` | `held_hc3` | `off_change` | Files | The app warns |
|---|---|---|---|---|---|---|---|
| 100 people | .053 | .051 | .948 | .953 | +1% | 2,000 |  |
| 30 people | .051 | .044 | .953 | .958 | +2% | 2,000 | `few_rows_per_predictor` 100 |
| 100, leaning errors | .047 | .043 | .948 | .948 | -1% | 2,000 |  |
| 100, both factors lean | .056 | .058 | .955 | .952 | -1% | 2,000 | `one_person_turns` 5 |
| 100, uneven errors | **.210** | .067 | **.795** | .934 | +1% | 8,000 | `uneven_spread` 66, `one_person_turns` 9, `one_person_pulls` 6 |
| 150, a yes from 15 people who spread twice as widely | **.248** | .062 | **.752** | .934 | +6%? | 8,000 | `uneven_spread` 70, `one_person_turns` 12 |
| 150, one answer in ten missing in each column | .052 | .053 | .946 | .946 | -2% | 2,000 | `many_left_out` 98 |
| 150, both factors measured with alpha .70 | .045 | .052 | **.895** | **.899** | **-27%** | 2,000 |  |
| 150, a curve instead of an interaction | **.789** | **.712** |  |  |  | 2,000 | `bent_relation` 68, `curve_or_interaction` 68, `uneven_spread` 16 |
| 150, most people gave the top answer to the result | **.491** | **.483** |  |  |  | 2,000 | `end_of_scale` 41, `uneven_spread` 31, `curve_or_interaction` 6 |
| 12 places of 15, the moderator belongs to the place | .044 | .048 | .952 | .952 | 0% | 2,000 | `bent_relation` 8 |

Monte Carlo error at most .011, and 3.2 points for `off`.

### `pls`

| Case | `false_arrow` | `held_aim` | `held_arrow` | `held_aim_through` | `held_through` | `off_arrow` | `off_second` | Files | The app warns |
|---|---|---|---|---|---|---|---|---|---|
| 150 people | .083? | .940 | **.833** | .950 | **.699** | **-21%** | **-18%** | 2,400 | `arrow_from_weights` 7 |
| 60 people | **.089** | .945 | .956 | .945 | .940 | **-17%** | **-13%** | 2,400 | `few_rows_per_predictor` 100, `arrow_from_weights` 20, `loading_unclear` 9 |
| 30 people | **.103** | .930? | .958 | .943 | .974? | **-15%** | -9%? | 2,400 | `few_rows_per_predictor` 100, `arrow_from_weights` 30, `loading_unclear` 15 |
| 150, answers 1 to 5 that lean | **.104** | .940 | **.746** | .943 | **.536** | **-30%** | **-28%** | 2,400 | `arrow_size_unsure` 32, `arrow_from_weights` 14, `loading_unclear` 10 |
| 150, weak items (.60, .50, .40) | **.141** | **.908** | **.537** | **.886** | **.193** | **-42%** | **-40%** | 2,400 | `arrow_size_unsure` 89, `loading_unclear` 40, `arrow_from_weights` 16 |
| 250, one answer in 25 missing in each item | **.095** | .944 | **.813** | .951 | **.707** | **-21%** | **-18%** | 2,400 | `many_left_out` 100, `loading_unclear` 5 |
| 250, one in seven missing, filled with the mean | **.113** | .953 | **.580** | .952 | **.335** | **-27%** | **-24%** | 600 | `many_filled` 100, `arrow_size_unsure` 14, `loading_unclear` 7, `arrow_from_weights` 5 |
| 12 places of 15, all axes alike by .30 | **.160** | **.880** | **.718** | **.878** | **.600** | **-22%** | **-17%** | 600 | `loading_unclear` 8, `arrow_from_weights` 7 |
| 150, an item of B belongs to C as well | **.938** | .945 | **.422** | .957 | **.362** | **-41%** | **-18%** | 2,400 | `arrow_from_weights` 42 |
| 150, an arrow from A to D is left out | **.095** | .951 | **.828** | .948 | .924? | **-21%** | +6% | 2,400 | `arrow_from_weights` 7 |

Monte Carlo error at most .020, and 0.9 points for `off`.

### `sem`

| Case | `false_arrow` | `false_arrow_p` | `held_arrow` | `held_through` | `off_arrow` | `off_second` | `false_test` | `blamed_fit` | `noticed_test` | `noticed_fit` | Files | The app warns |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 150 people | .048 | .059 | .941 | .946 | +1% | -1% | **.099** | .001 |  |  | 1,600 |  |
| 60 people | .034? | .064? | .959 | .958 | -1% | -2% | **.126** | **.556** |  |  | 1,600 | `few_people_for_model` 100 |
| 150, answers 1 to 5 that lean | .043 | .066? | .953 | .919? | -7% | -9%? | **.137** | .029 |  |  | 1,600 |  |
| 12 places of 15, all axes alike by .30 | **.130** | **.131** | **.876** | **.879** | 0% | -1% | **.091** | .007 |  |  | 1,600 |  |
| 150, an item of B belongs to C as well | **.535** | **.801** | **.844** | **.842** | **-28%** | -1% |  |  | **.648** | **.131** | 400 | `negative_variance` 49 |
| 150, the errors of two items go together by .40 | .061 | .077? | .948 | .954 | -2% | +1% |  |  | **.519** | **.032** | 1,600 |  |
| 150, an arrow from A to D is left out | .052 | .051 | .936? | **.822** | +9%? | **+37%** |  |  | **.237** | **.140** | 1,600 |  |

Monte Carlo error at most .025, and 1.3 points for `off`.

### `logistic`

| Case | `false_wald` | `held_odds` | `off_b` | Files | The app warns |
|---|---|---|---|---|---|
| 300 people, half say yes | .048 | .953 | +2% | 2,000 |  |
| 40 people, half say yes | .041 | .959 | **+14%** | 8,000 | `few_events` 82 |
| 200, 12 say yes | .048 | .954 | +4% | 2,000 | `few_events` 98 |
| 100, 5 say yes | .034 | .967 | **+13%** | 8,000 | `few_events` 99 |
| 200, the second factor is a yes from 10 people | .026? | .950 | +2% | 8,000 |  |
| 200, both factors lean | .051 | .946 | +3% | 2,000 |  |
| 150, one person far out who goes against the rest | .059 | **.681** | **-45%** | 2,000 | `one_person_turns` 47, `one_person_pulls` 31 |
| 200, people who say no often leave the first factor empty | .043 | .954 | +3% | 2,000 | `many_left_out` 94 |
| 200, a cause that is not in the model | **.780** | .958 | +4% | 2,000 |  |
| 12 places of 15, the second factor belongs to the place | **.278** | .943 | +5% | 2,000 | `bent_relation` 7 |

Monte Carlo error at most .010, and 1.6 points for `off`.

### `nested`

| Case | `false_place` | `false_person` | `held_place` | Files | The app warns |
|---|---|---|---|---|---|
| 30 places of 15 | .042 | .059 | .941 | 1,000 |  |
| 12 places of 15 | .044 | .051 | .957 | 1,000 |  |
| 6 places of 15 | .047 | .046 | .955 | 1,000 | `few_places` 100 |
| 12 places of 5 to 60 people | .049 | .042 | .954 | 1,000 |  |
| 12 places of 15 that lean | .046 | .053 | .950 | 4,000 |  |
| 12 places of 15, the second factor matters differently in each | .055 | **.273** | .960 | 1,000 | `changes_by_place` 57 |

Monte Carlo error at most .014.

### `reliability`

| Case | `held_alpha` | Files | The app warns |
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
- **The chi-square of the covariance model** came out too high with 150 people and good items (.099), and where people share a place (.091). The first was partly chance, see below.
- **Leaning answers** make the interval of a correlation too narrow (.905) and that of Cohen's d too wide (.987).
- **An indirect effect** is found too rarely with 20 people (.018) and where it starts from a yes of 15 people (.005 and .015). There the corrected interval also misses the true effect too often (.912).
- `sem71`, an item that belongs to two axes: three lines. The review of the limits had already said that the wrong arrow takes from the true one.

15 lines that we expected to fail are right:

- **Few people** do less harm than we thought to the percentile interval of a mediation with 20 people, to the corrected one with 30 (and with 20 it gives no false alarms too many), to the intervals of PLS with 30 and 60, and to places when there are only six. With 5 who said yes the test of the logistic regression stays right, and with 12 its slope does. PLS holds the true arrow there for a poor reason: with few people its intervals are wide.
- `regression29`, a cause that is not in the model: the slope of the other factor stays right (three lines). The review of the limits had said this too.
- With leaning answers the guides of fit hardly blame a right model (.029).

The 24 open lines all lie close to a limit. The highest share of false alarms among them is .083, and the lowest share of intervals that hold the truth is .919.

### Looked at afterwards

These three were not declared before the runs. They were counted because of what the runs, and a second review, had shown.

**The chi-square of the covariance model, in 5,000 other files each** (`trials.R fit`):

| A right model is called wrong | In the runs | In 5,000 other files |
|---|---|---|
| 150 people | .099 | .078 |
| 60 people | .126 | .141 |
| 150, answers 1 to 5 that lean | .137 | .136 |
| 12 places of 15, all axes alike by .30 | .091 | .089 |

The Monte Carlo error is .007 to .009 in the runs and .004 to .005 here. With 150 people and good items the share is about 8 in 100, right at the limit; the .099 of the runs was partly chance. It stays in the tables, because no count is replaced after it was read. With 60 people the test is too strict without doubt. So it is with leaning answers, although the page goes by the scaled test there.

**Why PLS sees arrows that are not there** (`trials.R empty`, 2,000 other files each). The same people were also given to an ordinary regression between the mean scores of their axes.

| | Spread of the empty arrow: PLS | Mean scores | Within .04 of zero: PLS | Mean scores | False alarms with mean scores |
|---|---|---|---|---|---|
| 150 people | .090 | .080 | 28 in 100 | 37 in 100 | .054 |
| 60 people | .163 | .128 | 12 in 100 | 25 in 100 | .054 |
| 150, weak items | .124 | .082 | 7 in 100 | 35 in 100 | .068 |
| 150, leaning answers | .102 | .083 | 16 in 100 | 35 in 100 | .070 |

PLS chooses the weights of the items so that the axes go together well. Where there is nothing, it finds the chance that is there, so its empty arrows avoid zero. It is strongest with few people and with weak items. The weights and arrows of the app agree with the R package plspm ([verification matrix](../VERIFICATION-MATRIX.md)), so this comes with the method.

**A part of it came from the app, and is repaired since `ENGINE` 11** ([the rule now, its reasons and its counts](2026-12-25-pls-sem.md#the-sign-of-an-axis-in-the-samples-2026-12-28-engine-11)). The lines of `pls` in the tables above are from before the repair, except what the app warns of; the same cases with the app of today [stand below](#the-ten-cases-of-pls-again-with-engine-11). How it was found (1,000 other files each, 500 samples): the sign of an axis is arbitrary, and each repeated sample has to settle it. The app turned an axis so that it agrees with the weights of the whole file. Where an arrow is not there, the weights of its axis are mostly chance. This rule then kept the arrow on the same side of zero in most samples, so its error came out too small. The same samples, with the sign settled in three ways:

| | False alarms, 150 people | 60 people | 150, weak items | A true arrow is found, 150 people | 60 people | 150, weak items |
|---|---|---|---|---|---|---|
| As the whole file (the app before) | .094 | .092 | .138 | .982 | .716 | .717 |
| So that the loadings of the axis add up to more than zero | .087 | .076 | .074 | .981 | .706 | .648 |
| Left as it comes | .087 | .080 | .088 | .981 | .715 | .705 |

The Monte Carlo error is about .009 for the false alarms and up to .015 for the true arrow. A reviewer's own program, which uses nothing of the app, found .088, .094 and .150 for the rule of the app and .080, .075 and .076 for the sum of the loadings, in 20,000 files each (error .002). The interval of the true arrow holds what PLS aims at equally often in all three (.95, .95 and .91). With weak items the second way takes nearly half of the false alarms away. The price is that it finds a true arrow of weak items in fewer files. `reference_pls.R`, the second source, used the rule of the app, so the comparison of the two could not show this. The rule of today is close to the third way: it leaves each axis as it comes, after items that go against the others of their axis have changed sides. That puts items asked the other way round right. It also turns some that only chance contradicts, and there it can lose an arrow that the third way keeps ([what stays wrong](2026-12-25-pls-sem.md#the-sign-of-an-axis-in-the-samples-2026-12-28-engine-11)). `trials.R signs` counts eight ways now, the rule of today among them, also with axes of two parts, with an axis led by one item, and with items asked the other way round, where the sum of the loadings and the axis as it comes both fail.

### The ten cases of PLS again, with `ENGINE` 11

The rule that settles the sign of an axis is repaired since these runs. So the ten cases of `pls` were run again with the app of today: the same people from the same seeds, against the same limits. All ten were run on 2,400 files at once, because nearly all had needed them the first time (2,398 count with 30 people, where the app gave no answer twice). This was not declared before, and it replaces nothing: the first counts stay above and in `results.csv`, these are in `results_engine11.csv`.

| Case | `false_arrow` | `held_aim` | `held_arrow` | `held_aim_through` | `held_through` | `off_arrow` | `off_second` | Files |
|---|---|---|---|---|---|---|---|---|
| 150 people | .074? | .940 | **.833** | .950 | **.699** | **-21%** | **-18%** | 2,400 |
| 60 people | .080? | .945 | .955 | .945 | .939 | **-17%** | **-13%** | 2,400 |
| 30 people | .085? | .933? | .967 | .948 | **.981** | **-15%** | -9%? | 2,400 |
| 150, answers 1 to 5 that lean | .086? | .939 | **.746** | .943 | **.536** | **-30%** | **-28%** | 2,400 |
| 150, weak items (.60, .50, .40) | **.095** | **.909** | **.536** | **.894** | **.192** | **-42%** | **-40%** | 2,400 |
| 250, one answer in 25 missing in each item | .085? | .944 | **.813** | .951 | **.707** | **-21%** | **-18%** | 2,400 |
| 250, one in seven missing, filled with the mean | **.102** | .947 | **.574** | .947 | **.325** | **-27%** | **-24%** | 2,400 |
| 12 places of 15, all axes alike by .30 | **.153** | **.877** | **.731** | **.881** | **.584** | **-21%** | **-18%** | 2,400 |
| 150, an item of B belongs to C as well | **.785** | .945 | **.422** | .957 | **.362** | **-41%** | **-18%** | 2,400 |
| 150, an arrow from A to D is left out | **.088** | .951 | **.828** | .947 | .924? | **-21%** | +6% | 2,400 |

Monte Carlo error at most .010, and 0.9 points for `off`.

- **An arrow that is not there is called significant less often in every case.** With weak items it is .095 in place of .141, and with 30 people .085 in place of .103. Five cases now lie between .074 and .086, where chance leaves it open whether they keep to the limit of .075; before it was one.
- **It is still more often than 5 in 100 in all of them.** That comes with the method, as told above. The page says of such an arrow that it may be only chance where the chosen weights alone make it clear.
- **The true arrows did not change, and their intervals hardly did.** They come out as much too small as before, because the repair touches only the errors. No share of intervals that hold the truth moved by more than 2 in 100.
- **An item that belongs to two axes** still makes a false arrow in most files (.785 in place of .938), because PLS-SEM gives that item the most weight. The page doubts the arrow in 42 of 100, as it is weaker when every item counts the same.

## What each failure becomes

`scripts/robustness/failures.csv` names for each of the 163 lines the row below that it belongs to.

**The app warns of it since [pull request 156](https://github.com/Kemetra/Thesis-Studio/pull/156)**, which was merged while the runs were going. The numbers are the same; the page now says that they are not safe:

| What fails | Counted | What the app says now |
|---|---|---|
| Mediation: uneven errors, the direct effect | False .196 and .247 | It names an arrow with uneven errors in 99 and 97 of 100 sets of people. In the first case it also called an arrow bent in 17 of 100, which is wrong there. Since pull request 177 a curve has to hold with HC3 errors as well, and it is 3 of 100 |
| Logistic regression: one person far out who goes against the rest | -45%; the interval holds .681 | It says that one person turns or pulls the answer in 78 of 100 |

**Handed over as a repair of the calculation, and done with `ENGINE` 11:** how PLS settles the sign of an axis in the repeated samples, see above. It changed errors, t and P in PLS, mostly of weak arrows, and of strong ones where the items of an axis hardly go together. The warning of row 1 comes after it, counted on the new numbers.

**Handed to the work on warnings** (item A4, "say when a model does not hold"), because the file itself shows the difficulty and the page said nothing of it, or the wrong thing. All eleven have their words since: rows 3 to 8 with [pull request 177](https://github.com/Kemetra/Thesis-Studio/pull/177), the others with the pull request that brought the warnings of PLS-SEM. A warning does not come in every such file; the column on the right gives the shares. How often each warning is right is counted in [when a model does not hold](2026-12-27-when-a-model-does-not-hold.md#how-often-the-warnings-are-right).

| # | What fails | Counted | What the page said when it was handed over | What the page says now |
|---|---|---|---|---|
| 1 | PLS: an arrow that is not there | False .083 with good items and 150 people (open in the runs, .094 in 1,000 other files), .089 with 60 people, .103 with 30, .104 with leaning answers, .141 with weak items; with gaps .095, with gaps filled .113, and .095 where another arrow is missing. With weak items the interval also holds what PLS aims at too rarely (.908, over two arrows .886) | P, and nothing about it. With 60 people or fewer it warns of few people | That an arrow may be only chance, where it is clear with the chosen weights and not with plain averages. This catches a quarter to a half of them ([rules and rates](2026-12-27-when-a-model-does-not-hold.md#the-axes-of-pls-sem-1)). It also names an item that does not go along with its axis, and no longer calls every loading against the axis an item worded in reverse |
| 2 | PLS: true arrows come out too small | -21% with good items, -42% with weak ones; the interval holds the true arrow in .833 and .537 | Nothing | That the size of an arrow is not dependable, where the reliability of its axes leaves less than .70 of it: about 30% or more too small for a single cause, and often too large for the weaker one of several. Under every model with arrows: the errors of the items stay in the axes, and the intervals do not allow for that |
| 3 | Rank tests with very unequal groups and spreads | False .142 for two groups and .107 for three; .004 the other way round | That one group "tends to be higher" | That a small group is spread more widely, and that the test of ranks can then find a difference too often: in 78 and 67 of 100 sets of people |
| 4 | Cohen's d with very unequal groups | The interval holds .730 where the few spread more widely, .999 the other way round, and .833 for incomes | That d is divided by the pooled standard deviation | The same warning. It says that the interval of the size of the difference does not allow for it: in 78 of 100 for the first, and in 14 for incomes. In the other direction it says nothing; the interval is too wide there, so it errs on the careful side |
| 5 | Welch's test and Games-Howell with a small group that leans | Two groups: the interval holds .896 for answers and .845 for incomes (false .146). Three groups of answers: false .082 and .082 | Nothing for answers; "a far value" in 34 of 100 for incomes | That the answers of a small group lean to one side, and that Welch's test then finds too much: in 72 of 100 for answers and in all for incomes, and in 72 with three groups |
| 6 | Correlation: one column spreads where the other is far out | False .209, by ranks .097; the interval holds .817, by ranks .903 | That uneven errors are not looked for; and in 20 of 100 that the relationship is bent, which is wrong here | That the spread is uneven, in 53 of 100. A curve is said there in 6 and no longer in 20, because it now has to hold with HC3 errors as well |
| 7 | Places: a factor matters differently in each | False .273 | That there are few places, and that uneven errors are not looked for | That the factor matters differently in each place, and what the one line hides: in 57 of 100 |
| 8 | Moderation: most people gave the top answer to the result | False .491 | Uneven errors in 31 of 100; HC3, which it then offers, does not help (.483) | That the interaction may come only from the end of the scale: in 41 of 100, and it is significant in 49 |
| 9 | Covariance model: chi-square calls a right model wrong | False .141 with 60 people, .136 with 150 people and leaning answers, and about 8 in 100 with 150 people and good items (5,000 files each, see above) | "With a large sample even small differences are found". With leaning answers it goes by the scaled test and says that chi-square may come out too high; with 60 people it says that the sample is small | That the exact test finds a difference too often in a small sample although the model is right, also where it goes by the scaled test, and that with very few people the measures of fit blame right models too |
| 10 | Covariance model: a wrong model passes | Noticed by the guides of fit in .131, .032 and .140, by chi-square in .648, .519 and .237 | "The model fits the data well by the usual guides". Where chi-square finds nothing, also "Other models may fit as well". Its tables of what is left over can show the place | Beside every good fit: it does not show that the model is right, because these measures often stay good when an arrow is missing or an item belongs to another axis as well |
| 11 | Mediation: the bias-corrected interval, which a person can choose | False .085 with 100 people and nothing difficult, .091 and .086 with leaning and uneven errors; the usual interval has .056, .058 and .041. It also misses the true effect too often with 20 people (.914) and from a yes of 15 people (.912) | At the choice: "The percentile interval is the first choice of SmartPLS and PROCESS" | At the choice: the corrected one gives more false alarms for an indirect relationship, about 8 in 100 in place of 5 |

**Limits that stay**, because the file does not show them, because the page already says it, or because the error is small or on the careful side:

| What fails | Counted | Why it stays |
|---|---|---|
| A cause that is not in the model | False .598 in a regression, .780 in a logistic one, .455 for an indirect effect, which also comes out +50% | The file does not hold it. The pages say "a relationship, not a cause" |
| An arrow that is not in the covariance model | The arrow beside it comes out +37%, and the way over two arrows is held in .822 | The arrows are the person's assumption, as the page says. Row 10 above asks for more |
| The result comes before the middle | False .401 | The numbers do not know the order. The page says that the order is an assumption |
| A scale with alpha .70 | -19% in a regression, -32% in a mediation (false .084 for the direct effect), -27% for an interaction | Known only where the axis was made in the app. A sentence there would be a useful addition |
| People inside places, counted as separate | False .310 in a regression, .343 in a mediation, .278 in a logistic regression, .160 in PLS and .130 in the covariance model; alpha is held in .875, and chi-square calls a right model wrong in .091 | The app asks how the answers were collected, and warns when the person says "places". Without that answer it says nothing about places such as classes or schools |
| People with a low value left a column empty | -11% in a correlation (held .897), -22% in a regression, -23% in a mediation | The page says how many were left out, and asks to check whether they differ. With more than two columns the page of correlations gives only the number of people of each pair; the same sentence would help there |
| Gaps filled with the mean | -16% in a regression | The page says so, and names a better way |
| Uneven errors in a regression or a moderation | False .127 and .236, .210 and .248 | The page warns in 68, 74, 66 and 70 of 100 and offers HC3, which is right (.060, .057, .067, .062). With 20 people (false .114) it sees the spread in 6 of 100, but warns of few people in all |
| The usual analysis of variance, Tukey's comparisons and the row for equal variances | False .232, .237 and .287 | The sentence uses Welch and Games-Howell, which are right there (.056 and .053) |
| A curve that looks like an interaction | False .789 | The page says so in 68 of 100, and calls a factor bent in 68 |
| Correlation of leaning answers or of incomes | The interval holds .905 and .778 | Small for answers. For incomes the page warns of a far value in 44 of 100. By ranks the interval is right |
| Alpha of leaning answers | The interval holds .908 | Small |
| Cohen's d of leaning answers | The interval holds .987 | A little too wide, never too narrow |
| An indirect effect with 20 people, with no arrow at all, or from a yes of 15 people | False .018, .006 and .005; by the corrected interval .013 and .015 in the last two | Too careful, never too bold |
| Few answers of one kind in a logistic regression | +14% with 40 people, +13% with five who said yes | The page warns in 82 and 99 of 100 |
| An item that belongs to two axes | False .938 in PLS, .535 in the covariance model, and true arrows -41% and -28% | PLS has a table of cross-loadings, and the covariance model one of what is left over between an item and another axis. Both show it to a reader who looks. Since the warnings of PLS-SEM the page also says in 42 of 100 that the false arrow may be only chance |
| Guides of fit with 60 people | A right model is blamed in .556 | The page says that the sample is small for the model, and that these measures then blame right models too |

## What was not tried

- The same people several times, tables of counts, several middles at once, a moderated mediation, comparisons between groups in PLS and the covariance model, and the intervals of HTMT.
- Weights, and missing answers filled by several estimates.
- Dependent rows in t tests and correlations: counted earlier, see the matrix.
- Reversed arrows in PLS and in the covariance model. With these drawings they often fit exactly as well, so no number could show them.
- Other sizes of the same difficulty. Each case is one example, and a stronger or weaker one gives another number.
