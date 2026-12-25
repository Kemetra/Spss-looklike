# The result under other choices

A result can depend on small choices: which test, and whether the farthest values stay. This shows the main analysis beside every other choice that a careful researcher could defend. The idea is known as multiverse analysis (Steegen, Tuerlinckx, Gelman and Vanpaemel, 2016).

It must never become a way to look for a favourable result. The rules below come from that.

## Rules

1. The person writes why they chose the main analysis before any other way is calculated. The core refuses to run without a reason, and the reason is saved with the result and cannot be edited.
2. All the ways are shown: contrary ones, and ones that could not be calculated.
3. The main analysis is first. The others follow in an order fixed in `shake.R`, never by p or by size.
4. Nothing on the screen puts another way in the place of the main analysis.
5. "8 of 8" is called neither a probability nor extra evidence, because all the ways use the same people.
6. An unclear main result stays unclear, also when another way gives p below .05. The words say that this happens by chance when many ways are tried.
7. Each run is a separate entry in the outputs, so trying again never hides an earlier run. It gives the results chapter no finding to pick.

## What is tried

Every combination, in one run of R (`src-tauri/resources/r_bridge/shake.R`):

| Main analysis | Test | People | Factors |
|---|---|---|---|
| Two groups | Welch, ordinary t, Mann-Whitney | everyone; without values over 3 and over 1.5 interquartile ranges beyond the quartiles of their group | |
| More groups | Welch's ANOVA, ordinary ANOVA, Kruskal-Wallis | the same | |
| Correlation of two columns | Pearson, Spearman | the same, on either column | |
| One factor of a regression | usual and HC3 errors | everyone; without deleted studentized residuals over 3; without Cook's distance over 4/n | with and without up to 3 factors that the person names as debatable |

- A rule that leaves out nobody, or the same people as another rule, is not counted as a way. The notes say so.
- In a regression, far people are found once, in the main model, and every way uses the people who answered all the factors. So the ways differ only in the choice they name.
- Two groups by ranks: the typical difference between a person of each group (Hodges-Lehmann) with its interval, so that it stands on the same scale as the difference of means.
- "The same result": p on the same side of .05 and, below it, the same direction.

## How the numbers were checked

- `scripts/reference_values.py` calculates every way again in Python without R. Its regression finds far people by leaving out each person in turn, instead of the formulas that R uses. On awkward data (wild values, ties, unequal spread) all 422 compared numbers agree to 13 digits. Two examples are in `checks.json`.
- `shake_tests.rs`: the first way equals the main analysis for eight kinds of analysis, and the order is the fixed one.
- Data without any difference, 2000 samples of two groups of 30: the main analysis gives p below .05 in 4.6% of normal samples and 4.7% of samples with heavy tails, as it should. At least one of the ways does so in 7.2% and 11.6%. This is why rules 4 and 6 exist.

## Limits

- People left out while preparing the data are in none of the ways.
- Not for paired measurements, mediation, PLS-SEM or covariance-based models yet.
- The app cannot know whether the person had already looked at other tests before writing the reason.
