# Agreement between raters, and many results in one table

Two analyses in base R (plus `stats`), offline, from menus, in Arabic and English. No code was copied from another program.

| On the screen | Method | Script |
|---|---|---|
| Do the raters agree? Answers without an order | Cohen's kappa for two raters; Fleiss' kappa for three or more, for each answer too, with Cohen's kappa of each pair | `raters.R` |
| ... answers with an order | Weighted kappa, linear and quadratic; Kendall's W for three or more | `raters.R` |
| ... marks or amounts | Intraclass correlation, two-way: same mark and same order, one rater and the average; Bland-Altman limits for two raters | `raters.R` |
| ... experts rated my items | Content validity: CVI, CVR, kappa of each item, and the number of approvals that beats guessing | `raters.R` |
| Many results in one table | Welch's t-test, Welch's analysis of variance or Pearson's correlation for each result, with Holm's correction | `outcomes.R` |

## Rules

- The person says what the raters gave. The app does not guess whether answers have an order.
- The same word counts as the same answer, whatever its code in each column.
- Kappa is read with its interval, and beside the share of equal answers. When many answers match and kappa is low, the text says why.
- The intraclass correlation is read by its interval (Koo and Li, 2016), not by the number alone. "Same mark" leads; "same order" is shown, and a clear gap between them is explained by the stricter rater.
- The rows with the least agreement are listed by their number in the file, for the raters to discuss.
- An item that too few experts approved is named. The app never drops it.
- In the table of many results, each row equals the analysis of that result alone. Only results that stay below .05 after Holm's correction are called findings; those lost by it are named, with the number that chance alone would give.
- A result that cannot be calculated is named and left out, not the whole table.

## What was compared

On the "How we checked the numbers" page (`resources/checks/checks.json`):

- A published SPSS output of Cohen's kappa (`checks/two_coders.csv`): kappa, its standard error and its test, every digit printed. No SPSS output was compared for the other measures.
- A second calculation in Python (`scripts/reference_values.py`): kappa and weighted kappa, Fleiss' kappa, the intraclass correlations on the example of Shrout and Fleiss (`checks/four_judges.csv`), content validity, and both kinds of the table of many results.

By hand while building, not repeated by the tests: the intraclass correlations and their intervals against `psych`, and the kappas against statsmodels, equal to 8 digits.

## Limits

- Raters are the same for every row. Designs where each row has other raters (one-way ICC) are not offered. Only rows with every rater's answer are used.
- The interval of Fleiss' kappa uses the spread between rows (Gwet, 2008) and differs from SPSS's. The number needed in content validity comes from the exact binomial test, not from Lawshe's printed table.
- Up to 30 raters, 20 different answers, 300 items for experts and 60 results in one table.
- The table of many results holds no columns constant, and Holm's correction counts only the results in that table.
