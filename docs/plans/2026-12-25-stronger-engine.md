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

## What an expert review found afterwards

Six reviewers read the engine and ran it against known answers: scales, group tests, regression, models with paths, difficult numbers, and what a thesis committee would send back. What they found is repaired; what would be a new analysis is only listed. The rules that came out of it:

### Reading a file

- "1,200" and "1.200" can be a thousand or a decimal. A cell that shows it by itself decides ("1,200.50", "3,5"), then the other cells of its column, then the rest of the file, then the numbers without a mark around it. Where a doubt is left the column says how one of its numbers was read (`doubtfulNumber`). See `written_numbers.rs`.
- In a file without ";" between its columns, a comma stands before decimals only after the person said so, because "1,3" may be two answers of one person.
- Words such as "n/a" and "null" count as no answer among numbers only. Marks of writing direction that nobody can see do not make two answers out of one. Names that SPSS gave to words ("M" is "Male") are used.
- A file that SPSS saved with weights says so. The weights are not applied by themselves.

### Tests and numbers

- A category is one factor: it is tested as a whole, counts once in the check for overlap (Fox and Monette, 1992), and none of its groups is called a factor.
- An outcome that is calculated from its own factors has no error left to test, so the analysis refuses it, or warns when next to nothing is left (`nearly_exact`).
- Robust errors take the spread from the people themselves. Where a group has none, the analysis says that they cannot be used.
- Studies with means or events are tested for small-study effects with the sizes of the studies (Pustejovsky and Rodgers, 2019; Peters and others, 2006), because the usual test finds a link by itself there.
- Change over time counts from the first measurement, whatever number it has.
- Missing answers are filled 200 times for up to 2,000 people. With 40 copies one p-value moved between .025 and .101 from one seed to another; with 200 it stays between .043 and .066.
- "Was the sample enough?" of PLS-SEM is two-sided, like every other test here.

### Models

- A covariance model starts again from the strongest item when the first item of an axis is a weak one, and gives the result in the unit of the first item. An axis whose variance comes out below zero is named.
- A step of a fair comparison fails when CFI falls by more than .010 and RMSEA rises by more than .015 together. One of the two alone is called not clear.
- The search for hidden groups has a limit of work and not of time, so a slow computer gives the same answer. It stops when two sizes in a row fit worse, and says what it left out.

### Words

- A hypothesis that names a direction gets a decision only after the person said which direction it is. The thesis map reads the sign itself where the words leave no doubt.
- Pairs that differ are named with the higher one first, by how much, and with the interval. The line of a result holds the effect size and the degrees of freedom.
- The two parts of a mediation with opposite signs are pointed out. Its type follows Zhao, Lynch and Chen (2010).

### Results that are there already

A saved result keeps its numbers. When a change gives the same request another number, `ENGINE` in `data_analysis.rs` goes up by one, every result carries that number, and a sentence that names the new rule asks `byNewRules` (`engineRules.ts`) first. A result without the number is from before the second set of rules.

### Not built, only listed

Axes made of axes; moderation inside PLS-SEM; moderated mediation; models with unanswered questions left in; a text column as a control in models; subgroups of studies; random slopes; comparing two covariance models; one table of internal consistency for a whole questionnaire; the choice of the comparison group; goodness of fit of one column; comparing two correlations.
