# Ordered answers in a model of axes: a study, and what was built

**The study led to a choice in the covariance model, never the default. The engine and the page have it. See "What was built" and "What the page says".**

An answer from 1 to 5 is an order: "agree" stands above "neutral", and nobody knows by how much. The covariance model (CFA and SEM) and the comparison of a scale between groups take such answers as numbers with equal steps, by maximum likelihood, as AMOS does. Mplus and `lavaan` also have a method for ordered answers (WLSMV), and an examiner may ask for it. This page compares two ways to have it, `lavaan` and own code in base R, on scales of two to seven answers.

## In short

- **Own code can do it.** A prototype in base R gives the numbers of `lavaan` 0.7-4, the version that comes with the app, on 108 files with one group: every number that is compared agrees to 0.00002.
- **It helps with two to four answers, and with any scale when the answers lean strongly to one side.** There the app's loadings are 7% to 29% too low, and the ordered ones are right. With five to seven answers otherwise, the app's are 3% to 6% too low.
- **It needs 200 people at the very least.** With 100 its intervals are too narrow, and with 200 those of the links between axes still are when answers lean.
- **It is no better between groups.** Both find a changed item about equally often when answers are spread out, and the way of today finds it more often when they lean. The ordered one cannot run when an answer is missing in one group.
- **The errors are those that `lavaan` has since 0.7-3.** Counted on arrows, links and routes, they hold more often than the classic ones.
- **Decision:** build it in base R, for one group, as a choice and never the default. `lavaan` stays the program that the app is checked against.

## What the way of today costs

Made-up people from a model that is known: three axes, four items each, standardised loadings .80, .70, .60 and .70, every two axes .40 together. 400 files for each line. "As numbers" is the app itself (`sem.R`), which goes by the scaled test when the answers are far from normal. "As ordered" is the prototype. "Leaning" means that most people are at one end, as in many questionnaires on satisfaction; "strong" that they lean more: of two answers 89% chose the last one, of five 56% and of seven 44%. In the wrong model one item also belongs to a second axis (.35), which the model does not know.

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
- **Intervals of the ordered way** should hold the true value 95 times in 100, and 92 to 97 was the limit written down before the run. For loadings they hold it 86 to 93 times with 100 people, 92 to 94 with 200 and 93 to 95 with 400. For the links between axes it is 85 to 93, 88 to 95 and 92 to 95. So with 200 people the links miss the limit in 9 of the 18 lines, all of them with answers that lean, and with 400 in 3. The loadings miss it just barely in 3 lines with 200 people. The intervals of the app were not counted here; the [verification matrix](../VERIFICATION-MATRIX.md) has them for another set of files.
- **Impossible solutions**, such as a loading above 1, are more frequent in the ordered way. With 100 people and two answers of which most people chose one it is 20% to 51%, against 4% to 23% as numbers. With strongly leaning answers a further 15% have no result at all as numbers, and 3% as ordered. With 200 people and two strongly leaning answers it is 15% against 2%, and in every other line with 200 or more at most 4%. An axis with a spread below zero counts here for the ordered way and as no result for the app, which stops there; that is at most 1 file in 200 in the worst line.
- The shares and averages are those of the files that gave a result. `fit.csv` names how many did not (`none_`) and how many were impossible (`odd_`).

All 54 lines are in `scripts/ordered_study/fit.csv`. They go with Rhemtulla, Brosseau-Liard and Savalei ([2012](https://psychmodels.ucdavis.edu/sites/g/files/dgvnsk12156/files/inline-files/rhemtullabrosseauliardsavalei_pm.pdf)), who also tried cut points that lean. Their advice is the ordered way below five answers, numbers from five answers on when the sample is small and the cut points are about symmetric, and either way with six or seven.

## The two ways side by side

| | `lavaan` in the app | Own code in base R |
|---|---|---|
| Same numbers | | Loadings, links, arrows before they are standardised, the errors of all of these, chi-square, p, CFI, TLI, RMSEA and SRMR agree to 0.00002 on 108 files (2 to 7 answers, 150 and 400 people, with and without arrows and joined errors) |
| Between groups | | Chi-square, p, CFI, RMSEA and the averages of the four steps agree to 0.00002 on 48 files (3 to 7 answers, two and three groups); the test of a step to 0.012 in chi-square and 0.001 in p |
| 20 items, 200 people, 5 answers | 0.8 s | 0.1 s |
| 40 items, 1,000 people, 7 answers | 8.2 s | 1.6 s |
| Starting R | 0.20 s | 0.12 s |
| Size | 7.7 MB with what it needs, already in the installer | 278 lines for one group, 111 more for groups, comments included. `sem.R` has 590 |
| Licence | GPL 2 or later. A script of the app that loads it has to have a licence that goes with the GPL ([GNU](https://www.gnu.org/licenses/old-licenses/gpl-2.0-faq)). GNU [lists](https://www.gnu.org/licenses/license-list.html) Apache 2.0, the licence of the app, among those that do. That holds for version 3 of the GPL, which "2 or later" allows. So nothing was found that stands in the way. This is a reading, not legal advice | None of it is copied |
| Where it runs | Only where `lavaan` is. A person can choose an R of their own, which may lack it or have another version | With every R |
| When a version changes | Numbers can move. Since 0.7-3 the standard errors of WLSMV are [worked out in another way](https://lavaan.ugent.be/history/dot7.html): on the 108 files the middle change is +1.4%, and single errors move from -9% to +56% | Numbers move only when we change them |
| Who checks it | Another program has to be found. `lavaan` is the second source for `sem` and `fairness` today, and it cannot check itself | `lavaan` |

The table compares with the classic errors (`information.bread = "expected"`). The prototype also gives the errors that `lavaan` has since 0.7-3, and they agree to 0.00001. In the trials above the intervals from the new errors held the true loading a little more often (92, 93.5 and 94 times in 100 with 100, 200 and 400 people, against 91, 93 and 94), and from 200 people on they met the limit of 92 in every line. Which of the two the app shows was left to the build, see "Which errors".

## Files that go wrong

| File | `lavaan` | Prototype |
|---|---|---|
| Nobody chose one of the answers | Leaves the answer out | The same |
| One item with the same answer from everybody | Stops | Stops and names the item |
| A rare answer to one item comes only from people with the lowest answer to another | **Gives a result and says nothing.** The correlation of the two gets better all the way to -1; `lavaan` takes the place where its search stopped, such as -.95 | Stops at .99 and names the two items |
| Two items that are the same, or almost | Result with loadings of 1.00 and a warning | Stops and names the two items |
| Two answers, and one pair of them never occurs | Counts half a person there, as is usual; here a loading of 1.01 with a warning | The same, marked as impossible |
| A model that cannot be told apart, such as four items with two pairs of errors joined | Loadings without errors or chi-square, and warnings about a matrix | Stops, as `sem` does |
| An axis with one item | Loadings without errors or chi-square, and warnings about a matrix | Stops and names the axis. `sem` can do it |
| Items that have nothing in common | An impossible result with a warning | Another impossible result, marked |
| 60 people and 30 items | Result; the only warning is about a matrix | Result |
| Empty answers | Leaves these people out unless asked for `missing = "pairwise"` | Leaves them out, as the app does |
| An answer that nobody in one group chose | Stops | Stops |
| Joined errors between groups | Not tried | Stops: not written |

So neither way is ready as it is. Each needs rules of the app around it: a named reason to stop, a caution with few people, and a caution for impossible values. With `lavaan` they would hang on the words of its warnings.

## Between groups

Two groups of 200 people, the second half a standard deviation higher, and the scale the same in both. 400 files for each line. Equal cut points come first, then equal loadings, then equal intercepts (Wu and Estabrook, [2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC5458787)).

The page calls a step "not supported" when CFI falls by more than .010 and RMSEA rises by more than .015, and "not clear" when only one of them does. The ordered way was read by the same limits, and both by the p-value of the step.

- **As numbers, the comparison of today holds.** The step that averages need is wrongly called not supported in at most 2% of the files and not clear in 2% to 11%. By its p-value it is refused in 4% to 8%. This is so from three to seven answers, leaning or not. The difference of .50 comes out as .46 to .51. One weakness: when answers lean strongly, equal loadings are wrongly refused by the p-value in 9% to 18%, and by the limits they are not supported in 2% to 5% and not clear in 6% to 18%.
- **As ordered, many files cannot be calculated.** Every answer has to occur in both groups. With strongly leaning answers that fails in 64% of the files with four answers and in 98% or more with five to seven; with leaning ones in 12% with six and 39% with seven. Where it can be calculated, the step that averages need is refused by its p-value in 4% to 7%.
- **One item was moved on purpose**, by .40. The share of files in which the step is then called not supported, from three to seven answers:

| Answers | As numbers | As ordered | By p, as numbers | By p, as ordered |
|---|---|---|---|---|
| even | 59% to 76% | 48% to 84% | 86% to 96% | 80% to 94% |
| leaning | 48% to 70% | 23% to 59% | 80% to 93% | 55% to 86% |
| strong, three and four answers | 27% to 41% | 11% to 16% | 69% to 80% | 33% to 55% |

With even answers the way of today is ahead with three and four of them, and the ordered one with five to seven, where it also calls a scale that is the same in both a little more often not supported (2% to 4% against 1% at most). By the p-value the way of today is ahead everywhere.

All lines are in `scripts/ordered_study/groups.csv`. A share of fewer than 40 files stands as NA there. Nothing should be built here.

## What was built

`sem_ordered.R` in the app, read by the covariance model when a request says `details.ordered`. The request without it gives every number that it gave before, and `ENGINE` stays the same.

1. **The model.** One group, and only people who answered every item. Loadings, arrows, routes, total effects, links and joined errors, each as it is and standardised, with its error, test and interval from the formula. Chi-square, CFI, TLI, RMSEA with its interval, SRMR as it is usually counted and unbiased, AVE, composite reliability, the reliability of the sum of the answers (Green and Yang, 2009), HTMT and HTMT2, the cut points, and the correlations behind the answers.
2. **No repeated samples.** They have not been tried for this method, so a request for them is dropped and does not stay with the result.
3. **The search and the errors use the unit of the item that goes best with the others**, and the result is then written in the unit of the first one. When the first item hardly belongs to its axis, the usual way walks along an edge and can end nowhere. If the solution says that the first item goes against the rest of its axis, or has nothing to do with it, the next one that does not gives the unit, and the result says so (`other_first_item`). The model of the measures alone, behind the table of Fornell and Larcker, keeps the directions of the main one.
4. **Stops, each with its reason:** fewer people than items, or as many (`too_few_rows`), an item with one answer only (`constant_column`), with more than ten different answers (`not_ordered_answers`), two items without a best correlation (`no_correlation`, both are named), an axis with one item (`axis_of_one_item`), more unknowns than correlations (`too_many_unknowns`), a model that cannot be told apart (`not_identified`), no solution (`no_solution`), and a solution in which an axis has no spread (`axis_without_variance`; its items hardly go together).
5. **Cautions:** fewer than 200 people or five for each unknown, where the cut points do not count as unknowns (`few_people_for_model`); from 200 to 399 people when answers lean, the intervals of links and arrows (`narrow_links`); an impossible value (`negative_variance`, `constructs_not_apart`, `axes_impossible_together`); a loading whose 95% interval reaches 1 or more to each side, so that it says nothing (`loading_unknown`). Answers lean when the middle item has a skewness of .75 or more; in the trials the leaning shapes have .8 to 1.2 and the strong ones 1.2 to 2.5.
6. **`lavaan` as the other side:** `scripts/compare_with_r` has eight files of 2 to 10 answers with four models each. 30,636 numbers agree, every column of the result among them, and one file is in the check of every pull request.

This line of `lavaan` 0.7-3 or later repeats a result of the app, for an examiner:

    sem(model, data, ordered = TRUE, estimator = "WLSMV", auto.cov.lv.x = TRUE, auto.cov.y = FALSE)

The last two words matter. The app joins only the axes that no arrow reaches. Without `auto.cov.y = FALSE`, `lavaan` also joins what is left over of two results that no arrow connects, which is another model with other numbers.

### Which errors

`lavaan` changed the standard errors of this method in 0.7-3. The classic ones (Mplus, and the papers) take the slopes that the model expects; the newer ones also count how these slopes move. The rule was written into `trials.R` before the count, though the repository cannot show it, because both came in with the same change: the app takes the classic errors, unless the newer ones meet the limits (intervals 92% to 97%, tests 3% to 8%) in at least three more of the 18 lines with 200 people or more.

800 files for each of 27 lines: two, three and five answers in the three shapes, the axes and items of the trials above, once with arrows of .40 between all three axes and once with none. Lowest and highest line:

| People | Errors | Loadings held | Links held | Arrows held | Route over an axis held | An arrow that is not there taken for one |
|---|---|---|---|---|---|---|
| 100 | classic | 87% to 92% | 84% to 92% | 85% to 92% | 88% to 94% | 8% to 16% |
| | newer | 90% to 93% | 85% to 93% | 87% to 93% | 89% to 95% | 6% to 13% |
| 200 | classic | 92% to 94% | 90% to 94% | 90% to 94% | 89% to 94% | 7% to 11% |
| | newer | 92% to 94% | 91% to 94% | 90% to 94% | 90% to 95% | 6% to 9% |
| 400 | classic | 93% to 95% | 92% to 94% | 92% to 94% | 92% to 96% | 6% to 9% |
| | newer | 94% to 95% | 93% to 95% | 92% to 94% | 92% to 96% | 5% to 7% |

- **The newer errors meet all limits in 15 of the 18 lines, the classic ones in 10.** So the app has the newer ones. The three lines that neither meets are those with 200 people and strongly leaning answers, where the caution stands.
- **With 100 people neither is good enough:** the newer errors meet the limits in one of the nine lines, the classic ones in none. That is what the caution below 200 people is for.
- A route over an axis that is not there is hardly ever found (at most 3 files in 800), because both of its arrows have to be wrong at once.

All lines are in `scripts/ordered_study/errors.csv` (`_new` for the newer errors).

### Which SRMR

The first form of the page, which nobody has used, called a model wrong as soon as SRMR stood above .08. The review of it found that chance alone does that: the correlations behind a few answers move a lot from one sample to the next, and SRMR counts every one of these moves as a fault. With two strongly leaning answers and 200 people it hit every right model, and the exact test found nothing in 98% of them. So `trials.R srmr` counts four rules on 400 files for each of 54 lines (two to seven answers, three shapes, 100, 200 and 400 people). What was asked of a rule was written into the script before the count: it may call at most 8% of right models wrong in every line with 200 people or more, and of the rules that meet this, the one that finds the badly wrong model most often is taken.

The unbiased SRMR takes out the part that chance puts in (Maydeu-Olivares, [2017](https://doi.org/10.1007/s11336-016-9552-7)). It estimates the SRMR of the whole population, which is what the limit was compared for. `lavResiduals()` of `lavaan` has it as `usrmr`, with a 90% interval, and the numbers of the app are the same. In the badly wrong model the items of two axes are taken for one, which gives an SRMR of .090 in a population. In the mildly wrong one, one item also belongs to a second axis (.35), which gives .030.

Lowest and highest line with 200 people or more:

| "Does not fit" is said when | Of right models | Of mildly wrong ones | Of badly wrong ones | |
|---|---|---|---|---|
| SRMR is above .08 | 0% to 100% | 0% to 100% | 95% to 100% | the first form of the page |
| SRMR is above .08 and p is below .05 | 0% to 10% | 0% to 26% | 58% to 100% | more than 8% in one line |
| the unbiased SRMR is above .08 | 0% to 9% | 0% to 19% | 65% to 88% | more than 8% in one line |
| **the unbiased SRMR is above .08 and p is below .05** | 0% to 2% | 0% to 7% | 57% to 88% | the only one that meets the rule |

- **A badly wrong model near the limit is missed in 12% to 43% of the files.** Its SRMR in the population is .090, so an honest estimate falls below .08 now and then. The page then adds that a poorer fit is not ruled out: with 200 people or more, the whole interval stays below .08 in at most 5% of these files, and in 48% to 100% of the right ones.
- **A mildly wrong model passes this limit nearly always**, because .030 is far below it. Only the exact test can find it (7% to 69% of them with 200 people, by the first table), and the page says when it does. Shi, Maydeu-Olivares and DiStefano ([2018](https://doi.org/10.1080/00273171.2018.1476221)) hold .08 for too kind for that reason.
- **With 100 people** the rule calls at most 8% of right models wrong and finds 21% to 76% of the badly wrong ones.

- **The 90% interval is a little too narrow.** It holds the .090 of the badly wrong model in 81% to 90% of the files with 200 people or more, and in 79% to 89% with 100.
- **Very small models get no interval.** It rests on an approximation that breaks down with a few degrees of freedom: for one axis of four items it could end at 17 or have hardly any width. The app leaves it out where its correction (`k` in the paper) falls below one half, and the page says that a poorer fit is not ruled out. That happens in about half of the files with one axis of four items, three quarters of those with two axes of two, fewer than one in ten with two axes of three, and in none of 2,160 files made as those above with 100 people.

All lines are in `scripts/ordered_study/srmr.csv` (`_unbiased` for the unbiased one, `_p` with the exact test, `_sure` for the whole interval below .08, `bad_held` for the interval that holds .090).

### What the page says

1. **The choice** stands in the settings of the covariance model: "As numbers with equal steps", which is the usual one, or "As an order (WLSMV)". With the order, the settings of repeated samples go away, because nothing is drawn again. A plan that is locked holds the choice by name.
2. **The caution about few answers** names the choice, and says what it needs. It also comes with five answers or more when the middle item of the model has a skewness of 1 or more, to either side, which is what the app can measure of a strong lean. With five to seven answers the shape "strong" of the study has 1.15 to 1.25, and there the loadings are 7% to 10% too low; "leaning" has 0.8. The app looks at this only where the result has the table of the answers. A comparison of groups gets the caution without the choice, because it does not have it.
3. **Fit.** Of the measures only the unbiased SRMR has a limit (at most 0.08), and above it the exact test decides; see "Which SRMR". At or below the limit the model fits by the usual guide, and when the 90% interval reaches beyond it, the page adds that a poorer fit is not ruled out. Above the limit the model does not fit when the exact test finds a difference as well. When the test finds none, the page leaves the question open and gives the number no colour. At or below the limit a difference that the exact test finds is said as what it is: something in the model does not match, even though SRMR calls it small. The usual SRMR stands beside it, with the reason when chance has lifted it above the limit. CFI, TLI and RMSEA stand without a colour and without a verdict, and the page says why: their usual limits come from maximum likelihood and do not carry over, and a model can look better here with the same faults (Xia and Yang, 2019, as the next paper reports them). For SRMR one limit fits every method, as far as whole populations go (Shi and Maydeu-Olivares, [2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7221491)).
4. **Arrows and routes** go by their p. The intervals come from the formula and belong to the standardised values, so close to the limit the two can point two ways.
5. **The line of `lavaan`** stands under the tables for whoever wants to check. It is left out of the sentences that are handed in. The evidence for an examiner still has it, among the settings of the calculation.
6. All reasons and cautions above are said in both languages, and so are the names of the method in the thesis, the sources and the questions of an examiner.

## The decision

The first line of the table below. It keeps the rule that the analyses of the menu are the app's own base R, so the rule does not have to be opened. The other two were weighed and left. This was decided on 2026-12-27, before the build; the table says what was known then.

The first form of this page advised not to build it. It took the usual questionnaire of five answers as the measure and expected as much R as the whole covariance model. The app is meant for any scale of two to seven answers, and the calculation turned out to be less than half of that and is written. No researcher has asked for it yet, so it stands behind the work on what is there already. The owner passed decisions of this kind on to the project on 2026-12-27.

| Choice | What it means |
|---|---|
| **Own code in base R** | The rule that no analysis of the menu needs a library stays. `lavaan` keeps checking the app. The calculation exists; tables, words in two languages, the form, the R code for the person and the tests do not |
| `lavaan` inside the analysis | About 270 lines less to look after. The rule changes, the analysis is missing with an R that has no `lavaan`, its numbers can move with its versions, and another program has to be found to check it |
| Leave it as it is | No work. People with two to four answers keep loadings that are too low, and the caution that sends them to another program |

## What was not tried

- Mplus, which has the method from its authors, was not at hand. The second source is `lavaan` alone.
- The feelings behind the answers were normal in every made-up file. With others the ordered way can be off as well; by how much was not counted.
- Repeated samples (bootstrap) for this method.
- More than three groups, and how often the method is right with more than 12 items. Twelve axes of five items take about 5 seconds with 1,000 people and half a minute with 20,000.

## How to repeat it

`scripts/ordered_study/` holds everything: `ordered.R` (reads the calculation from `sem.R` and `sem_ordered.R` of the app, and adds the comparison between groups, which the app does not have), `made_up.R`, `side_by_side.R` (needs `lavaan`; about three minutes at most for each of its parts `numbers`, `groups`, `awkward` and `time`) and `trials.R` (`fit 400` and `groups 400`, together about two hours on one processor, and `errors 800`, about 50 minutes; the numbers at the end divide the work). Run on 2026-12-27 with R 4.6.2 and the `lavaan` 0.7-4 of the installer, on Linux.

Two things were put right after trials had run, and all of them were run again. At first only the plain p-value of the app was counted; its results are now read as its pages read them, with the scaled test when answers are far from normal and with the limits for CFI and RMSEA between groups. Then a second look by another Claude session, which had not written any of it, found that the study had read those limits wrongly, as if passing one of them were enough.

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
