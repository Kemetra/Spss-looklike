# The engine against SPSS, difficult data, and the choices that were missing

What was compared, what differed, and the choices added because of it. No code was copied from another program.

## Compared with other programs

Every analysis that had no printed number from SPSS was compared with established packages or with published SPSS, SmartPLS or PROCESS output. The numbers that may stand in this repository are on the "How we checked the numbers" page (`resources/checks/checks.json`); `scripts/reference_values.py` calculates the Python ones again.

Three differences were found and removed:

- **Varimax** stops where SPSS stops (a round of turning that gains less than .0001, Kaiser's normalisation, axes turned in pairs). This moves loadings in the third decimal. 17 rotations printed by SPSS 23 and 27 are reproduced.
- **Negative binomial** errors come from the curve of the likelihood itself, as in SPSS and Stata, and not from its expected curve.
- **Skewness and kurtosis** of regression errors use the formula that SPSS prints everywhere else.

## Difficult data

Every analysis ran on tiny samples, uneven groups, many missing answers, twin and constant columns, extreme values, and other units (thousands and thousandths). Rules that came out of it:

- An analysis answers, or refuses with a reason in words. It never shows a number that the data cannot carry.
- The result says when more than a fifth of the rows were left out (`many_left_out`), on very few people (`few_people_used`), or on a column where one value stands far away (`far_value`). The notes change no number and leave nobody out.

## Choices

Under **More choices**, closed at first. Without a choice, nothing changes and nothing extra is written. A result keeps only the choices that it used, prints them in its notes, and the R code carries them.

| Choice | Where | Field |
|---|---|---|
| 10,000 samples instead of 5,000 | mediation, PLS-SEM, covariance-based models | `details.samples` |
| One route against another | mediation | `details.contrasts` |
| The moderator at its mean and one standard deviation on either side, instead of the 16th, 50th and 84th percentiles | moderation | `details.aroundMean` |
| Skewness, kurtosis, Kolmogorov-Smirnov (Lilliefors) and Shapiro-Wilk | describing columns | `details.shape` |
| Three or five levels of agreement, or none | item tables | `details.levels` |
| Kendall's tau-b | correlation, and trying it in other ways | `method` |
| As many axes as eigenvalues above 1; direct Oblimin; small loadings not shown | axes behind items | `factoring.rule`, `rotation`, `hideBelow` |
| "As SPSS does it": principal components, eigenvalues above 1, Varimax | axes behind items | the button fills the fields above |

Mauchly's test now stands beside the repeated-measures ANOVA for three times or more. It is shown and changes nothing: the corrected test is always the one that is read.

## Rules

- Percentile intervals, two-sided tests, 95%, the fixed seed, Welch first and Holm are not choices.
- No test of a normal shape, of equal spread or of sphericity picks another test, and a result that is not significant is never called proof of a normal shape.
- With more than 20,000 rows, mediation draws 1,000 samples whatever was asked, and says so.
- A mean plus or minus one standard deviation that lies beyond the answers people gave is moved to the nearest answer, and the result says so.
- A hidden loading is only not shown: the saved result and the R code keep it.

## Compared

Kolmogorov-Smirnov with Lilliefors' table, Shapiro-Wilk, Mauchly, tau-b, contrasts of routes, slopes around the mean and Oblimin: with published SPSS or PROCESS output, or with Python. The p-value of Kolmogorov-Smirnov stops at .200, as in SPSS: .200 stands for .200 or more, and the note says so.
