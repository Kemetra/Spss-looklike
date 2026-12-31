# Does a relationship differ between groups?

**Baseline:** `eb147c3` (2026-12-31), on top of [everybody who answered an item counts](2026-12-31-everybody-counts.md). Made-up data only.

**The gap.** The app compares the paths of two groups in PLS-SEM, and tests whether the items mean the same in groups ("Is the comparison fair?"). The covariance model had neither beside its arrows, so a researcher who asks "is the effect of support stronger in villages?" had to leave the app for AMOS, or to run each group apart, which does not test a difference.

## What it is

- **A choice, off by itself.** "Do the relationships differ between groups?" stands under the arrows of the covariance model, for a column with two to six answers. Without it, the request, the calculation and every number are the same as before.
- **A field of its own** (`semGroup`). A saved model may still hold a group that was chosen for another analysis (`modelGroup`); it opens as before, without a comparison that nobody asked for. The request uses the field `group` that it has already.
- **The model of everybody stays.** The comparison comes after it, in tables of its own at the end. No number before them changes.
- **Its calculation** (`sem_groups.R`, on the search of `fairness.R`): the model in all groups at once with the same pattern, then with equal loadings, then with all arrows equal. Each arrow is then made equal by itself beside equal loadings. What chi-square rises by is its test, with one degree of freedom less than there are groups, and p is corrected for the number of arrows (Holm). Chi-square multiplies by n, as lavaan does and as "Is the comparison fair?" does.
- **The size in each group** is not standardised and comes from the model with equal loadings, because that is what the test compares. For two groups the difference has an interval, for that arrow alone; a note says that p (Holm) decides. The standardised value stands in the table of each group, and the page says why it can differ although the test finds nothing.

- **A group that is far from everybody**, for example with an item that runs the other way in it, is searched from its own numbers when the solution of everybody leads nowhere.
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

## Known limit

When an item runs the other way in one group (a reversed item that was not turned), the search with equal loadings can end at a point that is not the lowest. The chi-square of that step, the tests after it and their p-values can then be far from the right ones, and lavaan with its usual start can end at the same point or at another. In a review with made-up groups this came up in seven files. In all seven the fit fell far when the loadings were made equal (CFI by .09 to .18), so the title of the table says that the tests are not to be relied on, and no sentence is made from them. Starting from two places at once did not repair the five files where it was tried.
