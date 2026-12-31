# Everybody who answered an item counts

**Baseline:** `2732b85` (2026-12-31), on top of [two mediators side by side](2026-12-31-two-mediators.md). Made-up data only.

**The gap.** The covariance model leaves out everybody who skipped a single item. With 20 items and 3% of the answers missing, almost half of the people are gone. AMOS (once means and intercepts are estimated) and lavaan (`missing = "fiml"`) use every answer that is there.

## What it is

- **A choice, off by itself.** "Keep everybody who answered at least one item" stands in the settings of the covariance model. Without it, the request, its key, the calculation and every number are the same as before, so saved work opens unchanged.
- **Its own calculation** (`sem_everyone.R`): maximum likelihood from the answers of each person (full information maximum likelihood). The means of the items are estimated too. Chi-square compares the model with the means and covariances that fit all answers best, and multiplies by n, as lavaan does. Standard errors come from the observed information. The intervals of standardised numbers and of routes come from the formula (delta method), because nobody is drawn again.
- **Said everywhere.** The choice is part of the saved request and of the result: the page, the report, the saved files, the plan of the study, the R code and a repeat all say which way was used.
- **Honest numbers of people.** The page gives how many are in the file, how many answered every item, how many answered some, and how many answered none. Only the last are not counted, and the caution about people who were left out speaks of them alone.

## Rules

- **Answers as an order** keep their own way. There the choice cannot be ticked, the form says why, and the core refuses a request with both. The app never goes back to the other way in silence.
- **What it takes for granted** stands under the result whenever somebody skipped an item: it is right only when skipping depends on nothing but the answers in the model (missing at random), and the data cannot show that.
- **Too little to go on is refused:** two items that nobody answered together (`never_together`), two that too few answered together (`overlap_too_small`), and so many gaps that the best covariances have no solution (`too_many_gaps`, which blames no item). Where few did, the page says so. It also says when too few people answered every item to look at the normal shape that the errors take for granted.
- **Not given,** because it needs everybody's answers or another way: GFI and AGFI, modification indices, the bootstrap, and the scaled chi-square with robust errors.

## Compared

| What | With | Where |
|---|---|---|
| The whole model, the refusals, a file without gaps | lavaan 0.6-17, on the made-up file `skipped_items.csv` | `everyone_tests.rs` |
| Every number, on 40 made-up files, and on 8 with an axis that is made of axes (4 of these have gaps) | lavaan `missing = "fiml"`, settled to the last digit; semTools and psych for the measures | cases `kept`, `keptw`, `keptt` and `kepth` |
| The words, the numbers of people and the settings | | `everyoneCounts.test.tsx` |

## Not built

- PLS-SEM, the comparison of groups and the bias of one method leave people out as before.
- No other variables to help with the gaps (auxiliary variables), and no multiple imputation in the model.
- Not compared with AMOS itself.
