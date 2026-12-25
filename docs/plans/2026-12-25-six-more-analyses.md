# Six more analyses that a thesis often needs

Base R (plus `stats`), offline, from menus, in Arabic and English. No code was copied from another program.

| On the screen | Method | Script |
|---|---|---|
| More ways to check reliability, once | McDonald's omega (one axis, maximum likelihood) with a bootstrap interval, split halves (Spearman-Brown, also for unequal lengths; Guttman), Guttman's lambda 1 to 6 | `steady.R` |
| ... twice | Test-retest correlation, intraclass correlation, standard error of measurement, smallest real change, Bland-Altman limits | `steady.R`, `raters.R` |
| Groups before and after | Mixed analysis of variance (Type III) with Greenhouse-Geisser and Huynh-Feldt, Mauchly's test; the change inside each group and the gap at each time, with Holm's correction | `mixed_design.R` |
| Factors that enter in steps | Hierarchical regression: what each step adds, and its F test | `blocks.R` |
| A relationship with something held constant | Partial correlation, Pearson or Spearman, beside the plain one | `blocks.R` |
| Compare with a known number | One-sample t-test with Cohen's d; exact binomial test for a percentage | `counting.R` |
| "Choose all that apply" questions | Counts, percentage of the people and of the choices; a test of each choice between groups, with Holm's correction | `counting.R` |
| Make these axes in my file (under the axes behind items) | Turns the axes that a factor analysis found into axes of the questionnaire | none; `foundAxes.ts` |

The choices that only these analyses have live in `more.rs` (`More`) and `moreChoices.ts`. Each analysis describes its form there, and one component (`MorePicker.tsx`) draws all of them.

## Rules

- Before and after: the leading result is whether the change **differs** between the groups. The change of one group alone is never presented as the effect of what was done with it, and a gap that was there at the start is named.
- With more than two times, the words come from the Greenhouse-Geisser row.
- Steps: every step uses the same people. A step without a factor, or a single step, is refused.
- What is held constant is named in the result, beside the relationship without it.
- Each column against a known average uses everybody who has a value in it.
- Choices in columns: a column with one answer that no other column has counts as chosen wherever it is filled. Otherwise the person says which answers mean "chosen". Choices in one cell are split at the first of these that appears in the column: semicolon, upright line, new line, comma.
- People who chose nothing are left out, their number is told, and so is what this does to the percentages.
- Omega is not shown for two items, or when the model cannot be fitted. The text says why.
- Axes from a factor analysis are made only for the ones that the person names. An item in two axes starts unticked. An item that runs against most of its axis is turned round, and says so.

## What was compared

On the "How we checked the numbers" page (`resources/checks/checks.json`), with a second calculation in Python (`scripts/reference_values.py`), written from other formulas where there are some: all the analyses above. The groups at four times use the data of Potthoff and Roy (1964).

`more_tests.rs` also checks what must be equal by definition: the test of two changes and the t-test of the differences, the last step and the ordinary regression, a partial correlation and the factor's test in a regression, choices in columns and the same ones in one cell.

By hand while building, not repeated by the tests: the mixed design against `anova.mlm` and `mauchly.test`.

None of these was compared with an SPSS output.

## Limits

- The interval of omega comes from 1,000 samples drawn from the same people, and has no second calculation to compare with. Omega is for one axis; there is no hierarchical omega.
- Huynh-Feldt is in Lecoutre's corrected form, as in newer SPSS versions, and can differ from older outputs.
- Groups before and after: one column of groups (up to 10 groups and 10 times), and only people with every time. For gaps in the times, the change over time (growth) analysis keeps everyone.
- Up to five steps and 30 factors; 20 columns to hold constant; 40 choices.
- The intervals of partial correlations use Fisher's z, with Bonett and Wright's error for ranks.
- A known number is treated as exact.
