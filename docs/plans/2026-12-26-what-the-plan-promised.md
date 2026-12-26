# What the plan says it will use

The tenth stage of the [thesis map](2026-12-25-thesis-map.md). A plan names its methods: Cronbach's alpha, a correlation, a t-test, a check of the normal distribution. An examiner lays that list beside the results chapter. The map read the hypotheses of the plan and ignored its list, so a promised table could be missing without a word.

The app compares the two by itself. It needs no assistant, and nothing is sent.

## How a method is found

- Only under headings that speak of the method or the analysis, as for [hypotheses with one outcome](2026-12-26-hypotheses-with-one-outcome.md). Methods of earlier studies do not count.
- Sentence by sentence, in Arabic and in English, with the usual spellings of names such as كولموجوروف.
- A sentence that says what is not done, or what is done only under a condition ("if the data are not normal"), names nothing that was promised.
- Many plans name all their methods in one sentence. Each is then read with its own part of it, up to the next method, and with what stands before the first one. "To see if there are differences" is no condition.
- Words with two meanings are read with that part: a Pearson correlation of each item with its axis is a check of the items, and a normal distribution of residuals belongs to the regression.
- The sentence is kept, and the page shows it. The person sees why the app says so.

## What the map says about each

| The plan names | On the map |
|---|---|
| Something that the map has already | One line lists them all |
| A description that needs no choice: the normal distribution of the axes, the correlations between them, their omega, a factor analysis of the items | Ticked, and made with the other descriptions before the hypotheses. The person can take off each one. |
| A test that the map answers in another way: Mann-Whitney in the plan, a t-test on the map | Both are named, and the person decides |
| A test that no hypothesis uses | Said so. Often it shows a hypothesis that was left out of the plan. |

Nothing is chosen for the person where a choice is needed: the app does not guess whom a t-test should compare.

A total and its own parts do not stand in one table of correlations, because the same answers are in both.

## After the approval

The chapter keeps the list. Where the results chapter says what it still needs, the promised descriptions that are missing can be added with one press, and the promised tests that no result answers are named. A test with another one in its place was decided on the map, and is not brought up again. "It is not needed" takes a line away, for a plan that has changed.

Two hypotheses about the same columns share a result only when they have the same test. Until now the map took Pearson and Spearman, or a t-test and Mann-Whitney, for one analysis.

## The parts

- `src/views/plannedMethods.ts`: finds the methods, and compares them with analyses. No page and no state.
- `src/views/chapterNeeds.ts`: the four new descriptions.
- `src/components/PlannedMethods.tsx`: the list on the map.
- `src/i18n/plannedMethods.ts`: the texts.

## How it is tested

`plannedMethods.test.ts`, `chapterNeeds.test.ts`, `thesisMap.test.ts` and the page tests. `e2e/thesis_map_promised.py` walks the list in Arabic and in English, takes one method off, adds the others with the map or later in the chapter, and compares skewness, kurtosis and Spearman's correlation in the saved Word file with its own calculation.

## Not covered

- Comparisons after an analysis of variance (Scheffé, Tukey) and corrections for several tests are not compared.
- The app finds the names of methods, and does not judge whether a method fits the study.
