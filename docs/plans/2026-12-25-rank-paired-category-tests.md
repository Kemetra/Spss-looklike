# Rank tests, repeated measures and category tests

Stage 4 of the statistical plan, and the repeated measures analysis of variance from stage 6, so that
three measurements of the same people can be compared by averages too.

## What is calculated

`src-tauri/resources/r_bridge/tests.R`, in base R.

| Question | Averages | Ranks |
| --- | --- | --- |
| Two groups | Welch's t (as before) | Mann-Whitney, rank-biserial correlation |
| Three or more groups | Welch's ANOVA (as before), Scheffé on request | Kruskal-Wallis, Dunn with Holm, epsilon squared |
| Same people, two columns | paired t, d of the differences | Wilcoxon, sign test, matched rank-biserial |
| Same people, three or more | repeated ANOVA, paired t with Holm, partial eta squared | Friedman, Wilcoxon with Holm, Kendall's W |

Two categories: crosstabulation, expected counts, chi-square, Fisher, Cramér's V, adjusted residuals
or the difference of two percentages. The same two answers asked twice: McNemar.

## Rules

- The person chooses averages or ranks. No p-value chooses a test.
- Differences are the first column minus the second.
- With 50 people or fewer, the rank tests give the exact p-value, also with ties, and the sentence uses it.
- Two by two tables: the N-1 chi-square leads, and Fisher only if an expected count is below 1. Larger
  tables: Fisher (simulated, fixed seed) if more than 20% of the expected counts are below 5 or any is below 1.
- McNemar: the exact test leads when fewer than 25 people changed.
- Repeated ANOVA: the Greenhouse-Geisser row leads always.
- McNemar compares words, not codes, because a word can have a different code in each column.
- Averages that are equal on paper must keep their ties. Round a difference once, never its parts first.

## What was compared

- SciPy, statsmodels, scikit-posthocs and enumeration of every arrangement: about 2,500 values on random
  data with ties and unequal groups. The largest relative difference was 5e-10, from the root finding
  behind the interval of d.
- Examples printed in R's documentation, from published books, in `data_analysis_tests.rs`.
- The page "How we checked the numbers" repeats seven of these analyses against Python.

## Not covered

- Data with one row per measurement: each measurement must be in its own column.
- McNemar with more than two answers, Mauchly's test, exact Kruskal-Wallis and Friedman.

## Compared with SPSS

The formulas were read in the public "IBM SPSS Statistics 24 Algorithms", and the numbers were compared with SPSS output that others published. The compared numbers that can be repeated are in `checks.json` (`spss_*`). The app keeps the method in the first column and shows SPSS's number beside it where they differ:

| Test | The app leads with | SPSS |
| --- | --- | --- |
| Pairs after Kruskal-Wallis | Dunn, Holm | Dunn, Bonferroni (`p_bonferroni`) |
| Pairs after Friedman | Wilcoxon, Holm | Dunn on the ranks of all measurements, Bonferroni (`friedman_dunn`). Its standard error has no correction for ties |
| Pairs after repeated measures ANOVA | paired t, Holm | the same t with LSD, Bonferroni or Sidak (`p_bonferroni`) |
| Sign test | exact p | exact up to 25 changes, then normal with continuity correction (`p_approx`) |
| McNemar | exact below 25 changes, then chi-square without correction | exact up to 25 changes, then chi-square with continuity correction (`mcnemar_corrected`). CROSSTABS always prints the exact p |
| Mann-Whitney, exact p | corrected for ties | not corrected for ties, small samples only |
| Chi-square, two by two | N-1 chi-square | Pearson, Yates and Fisher, which the app also shows |
| Fisher, larger tables | simulated | needs the Exact Tests module |
