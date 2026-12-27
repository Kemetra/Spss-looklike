# Ordered answers in a model of axes: a study

**The study changes nothing in the app. What it leads to stands under "The decision".**

An answer from 1 to 5 is an order: "agree" stands above "neutral", and nobody knows by how much. The covariance model (CFA and SEM) and the comparison of a scale between groups take such answers as numbers with equal steps, by maximum likelihood, as AMOS does. Mplus and `lavaan` also have a method for ordered answers (WLSMV), and an examiner may ask for it. This page compares two ways to have it, `lavaan` and own code in base R, on scales of two to seven answers.

## In short

- **Own code can do it.** A prototype in base R gives the numbers of `lavaan` 0.7-4, the version that comes with the app, on 108 files with one group: every number that is compared agrees to 0.00001.
- **It helps with two to four answers, and with any scale when nearly everybody chose one end.** There the app's loadings are 7% to 29% too low, and the ordered ones are right. With five to seven answers otherwise, the app's are 3% to 6% too low.
- **It needs about 200 people.** With 100 its intervals are too narrow.
- **It is no better between groups.** There the way of today finds a changed item as often or more often, and the ordered one cannot run when an answer is missing in one group.
- **Decision:** build it in base R, for one group, as a choice and never the default. `lavaan` stays the program that the app is checked against.

## What the way of today costs

Made-up people from a model that is known: three axes, four items each, standardised loadings .80, .70, .60 and .70, every two axes .40 together. 400 files for each line. "As numbers" is the app itself (`sem.R`), which goes by the scaled test when the answers are far from normal. "As ordered" is the prototype. "Leaning" means that most people are at one end, as in many questionnaires on satisfaction; "strong" that nearly everybody is. In the wrong model one item also belongs to a second axis (.35), which the model does not know.

With 200 people:

| Answers | Loadings too low, as numbers | As ordered | Two axes (.40), as numbers | As ordered | Right model refused, as numbers | As ordered | Wrong model found, as numbers | As ordered |
|---|---|---|---|---|---|---|---|---|
| 2, even | 18% | 0% | 0.38 | 0.41 | 8% | 4% | 31% | 22% |
| 2, leaning | 21% | 0% | 0.36 | 0.41 | 12% | 6% | 28% | 18% |
| 2, strong | 29% | 1% | 0.30 | 0.41 | 24% | 2% | 37% | 7% |
| 3, even | 10% | 0% | 0.39 | 0.41 | 10% | 4% | 52% | 44% |
| 3, leaning | 12% | 0% | 0.38 | 0.41 | 10% | 5% | 44% | 31% |
| 3, strong | 18% | 0% | 0.36 | 0.41 | 14% | 10% | 34% | 27% |
| 4, even | 7% | 0% | 0.38 | 0.40 | 11% | 7% | 62% | 51% |
| 4, leaning | 9% | 0% | 0.38 | 0.41 | 11% | 4% | 57% | 46% |
| 4, strong | 12% | 0% | 0.36 | 0.40 | 12% | 8% | 44% | 42% |
| 5, even | 5% | 0% | 0.39 | 0.40 | 10% | 4% | 63% | 54% |
| 5, leaning | 6% | 0% | 0.38 | 0.41 | 14% | 8% | 64% | 58% |
| 5, strong | 10% | 0% | 0.37 | 0.40 | 12% | 10% | 54% | 52% |
| 6, even | 4% | 0% | 0.40 | 0.41 | 7% | 4% | 66% | 60% |
| 6, leaning | 5% | 0% | 0.38 | 0.40 | 11% | 8% | 70% | 64% |
| 6, strong | 8% | 0% | 0.37 | 0.40 | 12% | 10% | 52% | 52% |
| 7, even | 3% | 0% | 0.40 | 0.41 | 8% | 6% | 73% | 66% |
| 7, leaning | 4% | 0% | 0.39 | 0.40 | 16% | 10% | 73% | 69% |
| 7, strong | 7% | 0% | 0.38 | 0.41 | 12% | 12% | 58% | 63% |

- A test should refuse 5% of right models. With 400 files that share moves by about 2 points either way by chance alone.
- **Loadings.** A loading that is 12% too low makes the AVE of its axis 23% too low, so a good axis can fall below .50.
- **Links between axes**, which carry the hypotheses, are at most .02 too low in the app when answers are spread out, .01 to .04 when they lean, and .02 to .10 when they lean strongly.
- **The wrong model** is found more often as numbers in most lines. Part of that is the other side of refusing too many right ones: with two answers that lean strongly it is 37% against 24%.
- **The test of fit** refuses too many right models in both ways with few people. With 100 people it is 9% to 50% as numbers and 2% to 14% as ordered; with 400 people 5% to 11% and 2% to 9%. The limits written down before the run (3% to 8%) are therefore not met everywhere by either.
- **Intervals of the ordered way** should hold the true loading 95 times in 100. They do so 91 times with 100 people, 93 with 200 and 94 with 400. For the links between axes it is 89, 92 and 93. The intervals of the app were not counted here; the [verification matrix](../VERIFICATION-MATRIX.md) has them for another set of files.
- **Two answers and 100 people** are too little for the ordered way: when most people chose the same one, 20% to 51% of its solutions are impossible, such as a loading above 1.

All 54 lines are in `scripts/ordered_study/fit.csv`. They agree with Rhemtulla, Brosseau-Liard and Savalei ([2012](https://psychmodels.ucdavis.edu/sites/g/files/dgvnsk12156/files/inline-files/rhemtullabrosseauliardsavalei_pm.pdf)), who advise the ordered way below five answers and either way with six or seven. What the study adds is that the lean of the answers counts as much as their number.

## The two ways side by side

| | `lavaan` in the app | Own code in base R |
|---|---|---|
| Same numbers | | Loadings, links, errors, chi-square, p, CFI, TLI, RMSEA and SRMR agree to 0.00001 on 108 files (2 to 7 answers, 150 and 400 people, with and without arrows and joined errors) |
| Between groups | | Chi-square, p, CFI, RMSEA and the averages of the four steps agree to 0.00002 on 39 files; the test of a step to 0.013 in chi-square and 0.001 in p |
| 20 items, 200 people, 5 answers | 0.75 s | 0.11 s |
| 40 items, 1,000 people, 7 answers | 8.3 s | 1.8 s |
| Starting R | 0.19 s | 0.12 s |
| Size | 7.7 MB with what it needs, already in the installer | 272 lines for one group, 109 more for groups, comments included. `sem.R` has 590 |
| Licence | GPL 2 or later. A script of the app that loads it has to have a licence that goes with the GPL ([GNU](https://www.gnu.org/licenses/old-licenses/gpl-2.0-faq)). GNU [lists](https://www.gnu.org/licenses/license-list.html) Apache 2.0, the licence of the app, among those that do, so nothing was found that stands in the way. This is a reading, not legal advice | None of it is copied |
| Where it runs | Only where `lavaan` is. A person can choose an R of their own, which may lack it or have another version | With every R |
| When a version changes | Numbers can move. Since 0.7-3 the standard errors of WLSMV are [worked out in another way](https://lavaan.ugent.be/history/dot7.html): on the 108 files the middle change is +1.4%, and single errors move from -9% to +56% | Numbers move only when we change them |
| Who checks it | Another program has to be found. `lavaan` is the second source for `sem` and `fairness` today, and it cannot check itself | `lavaan` |

The table compares with the classic errors (`information.bread = "expected"`). The errors that `lavaan` gives since 0.7-3 can also be had from the prototype; there the two agree to 0.003, and the reason for the rest was not found.

## Files that go wrong

| File | `lavaan` | Prototype |
|---|---|---|
| Nobody chose one of the answers | Leaves the answer out | The same |
| One item with the same answer from everybody | Stops | Stops and names the item |
| A rare answer to one item comes only from people with the lowest answer to another | **Gives a result and says nothing.** The correlation of the two has no best value; `lavaan` takes the place where its search stopped, such as -.95 | Stops and names the two items |
| Two items that are the same, or almost | Result with loadings of 1.00 and a warning | Stops and names the two items |
| Two answers, and one pair of them never occurs | Counts half a person there, as is usual; here a loading of 1.01 with a warning | The same, marked as impossible |
| Items that have nothing in common | An impossible result with a warning | Another impossible result, marked |
| 60 people and 30 items | Result; the only warning is about a matrix | Result |
| Empty answers | Leaves these people out unless asked for `missing = "pairwise"` | Leaves them out, as the app does |
| Nobody in one group chose an answer | Stops | Stops |

So neither way is ready as it is. Each needs rules of the app around it: a named reason to stop, a caution with few people, and a caution for impossible values. With `lavaan` they would hang on the words of its warnings.

## Between groups

Two groups of 200 people, the second half a standard deviation higher, and the scale the same in both. 400 files for each line. Equal cut points come first, then equal loadings, then equal intercepts (Wu and Estabrook, [2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC5458787)).

- **As numbers, the comparison of today holds.** The step that averages need is refused wrongly in 3% to 11% of the files by the limits of the page (CFI and RMSEA), and in 4% to 8% by its p-value, from three to seven answers, leaning or not. The difference of .50 comes out as .46 to .51. One weakness: when answers lean strongly, equal loadings are refused wrongly in 8% to 23%.
- **As ordered, many files cannot be calculated.** Every answer has to occur in both groups. With strongly leaning answers that fails in 64% of the files with four answers and in 98% or more with five to seven; with leaning ones in 12% with six and 39% with seven.
- **One item was moved on purpose**, by .40. By the limits of the page both ways find it about equally often when answers are spread out (83% to 91% against 71% to 95%). When they lean, the way of today finds it in 79% to 88% and the ordered one in 45% to 83%.

All lines are in `scripts/ordered_study/groups.csv`. Nothing should be built here.

## What has to be built

1. A choice in the form of the covariance model. The default and every number of today stay as they are.
2. One group, and only people who answered every item, as today.
3. The caution that stands under five answers today should also look at how far the answers lean, and name this choice.
4. Below 200 people a caution; the stops and cautions of the table above, each with its reason.
5. No repeated samples until they have been tried for this method. The errors come from the formula.
6. The usual limits for CFI and RMSEA come from maximum likelihood and do not carry over. A model can look better here with the same faults (Xia and Yang, [2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC7221491)). SRMR does carry over, and the page has to say this.
7. `scripts/compare_with_r` gets the method with `lavaan` as the other side, and the result names the line of `lavaan` that repeats it, for an examiner.

## The decision

The first line of the table. It keeps the rule that the analyses of the menu are the app's own base R, so the rule does not have to be opened. The other two were weighed and left.

| Choice | What it means |
|---|---|
| **Own code in base R** | The rule that no analysis of the menu needs a library stays. `lavaan` keeps checking the app. The calculation exists; tables, words in two languages, the form, the R code for the person and the tests do not |
| `lavaan` inside the analysis | About 270 lines less to look after. The rule changes, the analysis is missing with an R that has no `lavaan`, its numbers can move with its versions, and another program has to be found to check it |
| Leave it as it is | No work. People with two to four answers keep loadings that are too low, and the caution that sends them to another program |

## What was not tried

- Mplus, which has the method from its authors, was not at hand. The second source is `lavaan` alone.
- The feelings behind the answers were normal in every made-up file. With others the ordered way can be off as well; by how much was not counted.
- Arrows between axes were compared with `lavaan`, but not in the 400 files.
- Nothing was tried with more than 40 items or more than three groups.

## How to repeat it

`scripts/ordered_study/` holds everything: `ordered.R` (the prototype, which reads `sem.R` of the app), `made_up.R`, `side_by_side.R` (needs `lavaan`; about three minutes at most for each of its parts `numbers`, `groups`, `awkward` and `time`) and `trials.R` (`fit 400` and `groups 400`, together about two hours on one processor; the numbers at the end divide the work). Run on 2026-12-27 with R 4.6.2 and the `lavaan` 0.7-4 of the installer, on Linux.

One thing was changed after a first part of the trials had run, in favour of the app: its results are now read as its pages read them, with the scaled test when answers are far from normal and with the limits for CFI and RMSEA between groups. Before that only the plain p-value was counted.

## The first look

An earlier and smaller trial, with `lavaan` alone: two axes that go together (.40), three items each, every loading .70, 200 files of 200 people for each line (`scripts/compare_with_r/ordered.R`). Its test of the numbers is a scaled one.

| Answers | Loading, as numbers | Loading, as ordered | Link of the axes, as numbers | As ordered | Right models refused, as numbers | As ordered |
|---|---|---|---|---|---|---|
| 2, even | .57 | .70 | .39 | .41 | 5.0% | 3.5% |
| 2, leaning | .55 | .71 | .35 | .40 | 11.0% | 5.5% |
| 3, even | .63 | .70 | .38 | .40 | 6.5% | 8.0% |
| 3, leaning | .62 | .70 | .39 | .42 | 10.5% | 8.0% |
| 4, even | .65 | .70 | .39 | .41 | 8.0% | 7.0% |
| 4, leaning | .64 | .70 | .38 | .40 | 8.5% | 3.0% |
| 5, even | .67 | .70 | .40 | .41 | 5.5% | 6.0% |
| 5, leaning | .65 | .70 | .39 | .42 | 8.6% | 6.1% |
| 7, even | .68 | .70 | .40 | .42 | 6.0% | 4.0% |
| 7, leaning | .67 | .70 | .41 | .43 | 9.9% | 9.2% |
