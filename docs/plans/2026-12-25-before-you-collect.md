# Before you collect: scale library, sample size, rehearsal

**Goal:** Help with a study before any answer exists. A new section, **Before you collect**, with three tabs. It is general: nothing in it belongs to one thesis.

## 1. Scale library
- A *scale* is kept once: name, source, the answers with their numbers, axes, items, reverse-worded items, optional total. It is kept in the app's own database, never in a study file, and holds no one's answers.
- It is made by hand (paste the items, one on each line) or from the axes already made in **Prepare the questionnaire**.
- **Prepare** offers a saved scale when its items are found in the open file. The person sees which column stands for which item, can change it, and approves. Items are matched by their text; when columns have short names, by their order from a first column that the person chooses.
- Using a scale only fills in the existing *preparation* (codings and axes), so every rule there still holds and it can be undone. An answer in the file that the scale does not know blocks the conversion and is named.

## 2. Sample size
| Question | Test | Size of effect | Conventions (Cohen) |
|---|---|---|---|
| Describe a population | precision of a percentage, with correction for a known population | margin | 5 points |
| Two groups | independent t, groups may be unequal | d | .2 .5 .8 |
| Same people twice | paired t | d of the differences | .2 .5 .8 |
| Three groups or more | one-way ANOVA | eta squared | f .1 .25 .4 |
| Relationship | Pearson, exact for bivariate normal data | r | .1 .3 .5 |
| Regression | all predictors together, or one of them | R squared or partial R squared | f² .02 .15 .35 |
| Two category columns | chi-square | Cramér's V | w .1 .3 .5 |

- Always shows small, medium and large side by side, so that nobody sees one number without its assumption.
- Also answers "I can only reach n people": the smallest effect that n can show. This is asked before the study. Power calculated from a finished result stays ruled out.
- Adds people for unusable replies. Warns about people inside places (classes, branches).

## 3. Rehearsal
- The person describes the study: axes (from the library or by hand), groups, hypotheses, number of people, and for each hypothesis a *supposed truth*: none, small, medium, large.
- R invents answers for that truth, many times over, analyses each time as the app would (Welch, Pearson, regression), and reports how often each hypothesis was found, at this number of people and at others. One rehearsal is shown in full beside the truth.
- **Invented answers never pass as real.** They live only inside R while it works. The rows are never returned, shown, saved or opened as data. The page says "invented" at all times, and its result has no Word button and does not enter the outputs.
- The model: normal axis scores with the wanted relationships, items that share the axis with the reliability the person expects, cut into the answer options. Truth is defined on the axes themselves, so what is found is weaker, as with real items.

- Since 2026-12-27 the rehearsal can also [compare ways to collect](2026-12-27-compare-designs.md): people inside places, people who leave, empty answers and another reliability.

## Checks
- Sample sizes: 84 of them against the same formulas in SciPy, and the usual published values (788, 128 and 52 people for two groups; 969, 159 and 66 for three; 218 from a population of 500).
- Rehearsal: power of each test against the exact formula for single-number axes; a truth of "none" is found about 5% of the time; reliability comes out as asked.
