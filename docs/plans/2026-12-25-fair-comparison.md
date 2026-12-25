# Is the comparison fair?

Before two groups are compared on an axis, its items must mean the same thing in both. This analysis
(measurement invariance) says how far that holds. It is on the "Analyse my data" page.

## What is calculated

`fairness.R` fits the same axes in every group at once, with averages, by maximum likelihood. It is
written in base R from the published formulas. No code of another program or R package is used.

1. Same axes and items (configural).
2. And equal loadings (metric): enough to compare relationships.
3. And equal starting points of the items (scalar): needed to compare averages.
4. And equal errors (strict): shown, and not needed for averages.

Each step has its fit and what it costs against the step before. For each item a score test says how
much chi-square would fall if that item alone could differ, with Holm's correction. The averages of the
axes come from step 3, with the first group at zero.

## Decisions

- A step is supported when CFI falls by at most 0.010 and RMSEA rises by at most 0.015 (Cheung and
  Rensvold, 2002; Chen, 2007). These are shown as guides, not laws. The p-value of a step is shown and
  does not decide.
- When the axes do not fit the groups in the first place, the next steps are not read.
- Averages are put in words only when step 3 is supported.
- The app never lets an item differ by itself. The person chooses such items, at least two equal items
  must stay in each axis, and the result says that they were chosen.
- Two to six groups. Below 100 people in a group there is a note.

## What was compared

| Compared with | What | Result |
| --- | --- | --- |
| `lavaan` in R | 12 random models: chi-square, df, CFI, RMSEA, SRMR, averages, score tests | within about 1e-5; averages within about 1e-4, the precision that `lavaan` stops at |
| Python, written separately | the steps, items and averages of `two_schools.csv` | every digit in `checks.json` |

`lavaan` was used only to compare, and the app does not need it. `two_schools.csv` holds invented answers
of 400 people; the third item was made 0.9 higher in one school on purpose, and the analysis points to it.

## Not covered

- People with a missing answer in one of the items are left out.
- Answers are treated as amounts, not as ordered categories. This is less safe with fewer than five
  choices.
- An item that may differ is free in both its loading and its starting point, not in one of them.
- A model that fits very badly can have more than one solution. Each step starts from two places and
  keeps the better one, which is not a guarantee.
