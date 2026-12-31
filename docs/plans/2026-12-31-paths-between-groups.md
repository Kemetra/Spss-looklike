# Does a relationship differ between groups?

**Baseline:** `eb147c3` (2026-12-31), on top of [everybody who answered an item counts](2026-12-31-everybody-counts.md). Made-up data only.

**The gap.** The app compares the paths of two groups in PLS-SEM, and tests whether the items mean the same in groups ("Is the comparison fair?"). The covariance model had neither beside its arrows, so a researcher who asks "is the effect of support stronger in villages?" had to leave the app for AMOS, or to run each group apart, which does not test a difference.

## What it is

- **A choice, off by itself.** "Do the relationships differ between groups?" stands under the arrows of the covariance model, for a column with two to six answers. Without it, the request, the calculation and every number are the same as before.
- **A field of its own** (`semGroup`). A saved model may still hold a group that was chosen for another analysis (`modelGroup`); it opens as before, without a comparison that nobody asked for. The request uses the field `group` that it has already.
- **The model of everybody stays.** The comparison comes after it, in tables of its own at the end. No number before them changes.
- **Its calculation** (`sem_groups.R`, on the search of `fairness.R`): the model in all groups at once with the same pattern, then with equal loadings, then with all arrows equal. Each arrow is then made equal by itself beside equal loadings. What chi-square rises by is its test, with one degree of freedom less than there are groups, and p is corrected for the number of arrows (Holm). Chi-square multiplies by n, as lavaan does and as "Is the comparison fair?" does.
- **The size in each group** is not standardised and comes from the model with equal loadings, because that is what the test compares. For two groups the difference has an interval, for that arrow alone; a note says that p (Holm) decides. The standardised value stands in the table of each group, and the page says why it can differ although the test finds nothing.

- **A group that is far from everybody**, for example with a whole axis that runs the other way in it, is searched from its own numbers when the solution of everybody leads nowhere.
- **Time.** From 200 people in every group on, one start of the search is enough, and the second is kept for when it leads nowhere. 3,000 people, 60 items, six groups and 17 arrows take 141 seconds on the machine that built this, and 289 with two starts everywhere, with the same numbers; the limit is 300.

## Rules

- **The tests stand on equal loadings.** By the guides that the app has (CFI falls by 0.010 at most, RMSEA rises by 0.015 at most) the result says first whether they hold. Where they do not, where it is not clear, where the model does not fit the groups, or where the solution is impossible, a caution stands before any p, in the titles of the tables themselves, and in the chapter. In those cases, apart from "not clear", the tests are no findings, and no sentence says from them that something differs or does not.
- **No evidence of a difference is not sameness.** The sentence says so.
- **It decides no hypothesis by itself.** The tests are findings beside the model, never its main answer.
- **Nobody is left out in silence.** People without a group are counted and named as outside the comparison. A group that is too small, or in which an item has one answer alone, is refused with its name, also when nobody in it answered every item. Where all groups at once have no clear solution, the page names the groups that have none by themselves. A group whose numbers cannot be, and a model that does not settle, have a sentence each.
- **Not together with** answers taken as an order, with keeping everybody who skipped an item, or with an axis made of axes. The form closes the choice and says why, and the core refuses such a request.

## Compared

| What | With | Where |
|---|---|---|
| Two and three groups: steps, sizes, errors, the interval of the difference, every test | lavaan 0.6-17, on the made-up file `two_places.csv` | `paths_between_groups_tests.rs` |
| The model of everybody with and without the comparison is the same | itself | `paths_between_groups_tests.rs` |
| Every number of the comparison, on 27 of 40 made-up files with two to five groups. In the others both sides refuse or find no solution; two with groups of 8 and 12 people differ, and `gate.py` says why | lavaan with `group.equal` and `lavTestLRT` | cases `grp` and `grpt` |
| The words, the cautions, the form and saved work | | `semGroupsReport.test.tsx` |

The parts of `fairness.R` and `sem.R` that both calculations now share were moved into functions. Their numbers are held by the values that were stored before.

## Not built

- No comparison of indirect effects, and no pairs among three or more groups: the test says that the groups differ, not which two.
- No partly equal loadings: when one item differs, the app says which step fails, and "Is the comparison fair?" shows the items.
- Not compared with AMOS itself.

## An item that runs the other way in one group

**What was wrong.** A reversed item that was not turned in one group (or that means the opposite there) made the search with equal loadings end too high, find nothing, or lose a test. Looked at with a search from many places, the lowest point itself is no answer: the axis gets a variance below zero in that group, because no equal loading can say both directions. So a better search does not help. And the guides for equal loadings do not always see it: with 40 people against 360 and axes of six or eight items, CFI fell by less than .010 and the tests stood there without a caution.

**What the app does now.** Before the model of the groups, it looks at the answers (`sem_items_turned` in `sem_groups.R`): how each item goes with the others of its axis in each group, and then, for every two groups, which items keep their direction to each other. Directions are never counted inside one group, because an axis may hold items worded both ways.

- An item is sure of its direction in both groups (5%, two-sided, divided by the number of other groups; 1% in one of them) and changes it beside the others: **nothing is compared**. The page names the item and its axis. It names one group where all the other items run the same way, and both groups where they do not. It says what to check, and that the other items may be the reversed ones. No answer is turned by the app.
- As many items changed as stayed: the axis and the two groups are named, and no item is blamed.
- The direction differs by more than chance parts two groups, but is not sure in both: the comparison stays with every number, and the item and the group are named as a caution, also in the title of the tests. Both groups are named where neither can be blamed.
- With three or more groups, a pair that blames no group is told only when the items already named do not explain it. Without this, one item reversed in the first group and another in the second made these two groups blame the innocent rest.

An item that is worded the other way for everybody changes nothing. Files without such an item keep every number.

**How often** (made-up answers from 1 to 5, 400 files each, axes of three items with loadings of .7 unless said; other ways of making the files move the last rows by some points):

| Files | Stopped with the right name | Stopped with the axis alone | Caution or nothing |
|---|---|---|---|
| One item reversed, 200 and 200 people | 100% | 0% | 0% |
| One item reversed in 40 people, beside 300 | 93% | 3% | 4% |
| One item reversed, 20 and 20 people | 36% | 14% | 50% |
| The same beside an item worded in the negative for everybody, 200 and 200 | 100% (both groups named) | 0% | 0% |

Without a reversed item, under 1% of the files were stopped (none in most kinds): equal loadings, unequal ones of the same sign, weak items, items worded both ways beside a weak one. An item that has nothing to do with its axis in one group alone stopped 1.5 to 3%. With loadings of .4 and 20 people in both groups, about a fifth got a caution. The limit allows for the number of groups and not for the number of items, so a long questionnaire with weak items and many small groups often gets one (five axes of five items with loadings from .3 to .8 in six groups of 50: about 7 files in 10). The numbers stay.

## Known limits

- An axis that was coded the other way as a whole in one group cannot be seen like this. Its items still go together, the comparison holds, and its relationships have the opposite sign there. A footnote says so.
- An item that hardly belongs to its axis, or a very small group, can hide a reversed item. The caution above is for the second, and it can be missing where both groups are very small.
- "Is the comparison fair?" uses the same search and does not look for such items yet.
