# Results of other kinds, and samples with weights

Base R (plus `stats`), offline, from menus, in Arabic and English. No code was copied from another program.

| On the screen | Method | Script |
|---|---|---|
| A result with three answers or more, in order | Ordinal logistic regression (proportional odds) with Brant's test of its assumption, and the expected chance of each answer | `answers.R` |
| ... without an order | Multinomial logistic regression, with a likelihood-ratio test for each factor as a whole | `answers.R` |
| A result that counts something | Negative binomial regression (NB2), or Poisson where the counts do not spread more than it allows; optionally over an unequal time or size | `counts.R` |
| How long until something happens | Kaplan-Meier with log-log intervals, log-rank (with Holm's correction for pairs), Cox regression with the Grambsch-Therneau test | `waiting.R` |
| Correct a sample that does not look like the population | Weights from known percentages (raking) or from a column; averages, percentages and groups with errors by Taylor linearisation; Kish's design effect | `weighted.R` |

Choices and checks live in `more.rs` and `moreChoices.ts`, as for the [six more analyses](2026-12-25-six-more-analyses.md). The words are in `laterReport.ts`.

## Rules

- The order of answers is never guessed from the alphabet. It is offered for words the app knows and for numbers; for anything else the person puts the answers in order and says that it is right.
- Orders and percentages are kept by the text of the answer, because the number behind a text belongs to one file.
- Without an order, the other answers are compared with the most common one unless the person chooses another.
- A code that looks like "no answer" stays among the answers until the person says that it is one.
- Odds are explained beside expected chances, and "odds" is never written as "chance" or "risk".
- No test decides between Poisson and the negative binomial model: the second contains the first. Both are shown when they differ.
- Someone to whom it has not happened yet stays in the calculation up to the last time they were seen. When Cox's ratio has no end (nobody in one group), the percentages and the log-rank test stay, and the text says why the rest is missing.
- Percentages of the population must cover every group and add up to 100 (1 is allowed for rounding). The text says what weights cannot correct, and how many people without weights the sample is worth.

## Where the numbers differ from SPSS

- Ordered answers: errors come from the expected information, as in SPSS. `-2 Log likelihood` differs, because SPSS adds up people with the same values of every factor; the chi-square of the model is the same.
- SPSS tests the parallel lines with another test (a score or likelihood-ratio one) and not with Brant's.
- Waiting times: Efron's way for equal times leads. The ratio by Breslow's way, which SPSS uses, stands beside it.
- Weights: SPSS's "Weight Cases" repeats people, so its errors and p-values are wrong for such weights. The errors here are those of survey statistics.

## What was compared

On the "How we checked the numbers" page: ordered and unordered answers with the SPSS output that UCLA published; Brant's test, counts, waiting times (leukaemia data of Freireich and others, 1963) and weights with a second calculation in Python (`scripts/reference_values.py`).

`later_tests.rs` checks what must be equal by definition: turning the order round, another answer to compare with, expected counts and the averages of the groups, a survival curve by hand, and the sample's own percentages as weights.

By hand while building, not repeated by the tests: MASS, nnet, VGAM, survival and survey.

## Limits

- 3 to 10 answers, 30 factors, 6 columns of known percentages, 20 groups.
- The errors with weights take the weights as known and the sample as drawn in one step: no strata and no clusters. Raking usually makes the real errors a little smaller.
- One event for each person: no competing risks, repeated events, late entry or factors that change with time.
- No model for extra zeros. When there are more zeros than expected, the text says so.
- Weights reach averages, percentages and comparisons of groups, and no other analysis yet.
