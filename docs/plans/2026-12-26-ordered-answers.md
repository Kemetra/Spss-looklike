# Ordered answers in a model of axes: a proposal

**Nothing here is built. It is a choice for the owner.**

An answer from 1 to 5 is an order: "agree" stands above "neutral", and nobody knows by how much. The covariance model (CFA and SEM) and the comparison of a scale between groups take such answers as numbers with equal steps, by maximum likelihood, as AMOS does. lavaan and Mplus also have a method for ordered answers (WLSMV), and an examiner may ask for it.

## What the present way costs

Made-up people from a model that is known: two axes that go together (.40), three items each, and every standardised loading .70. 200 files of 200 people for each line, analysed by lavaan. "Leaning" means that most people chose the answers at one end, as in many questionnaires on satisfaction.

| Answers | Loading, as numbers | Loading, as ordered | Link of the axes, as numbers | As ordered | Right models refused, as numbers | As ordered |
|---|---|---|---|---|---|---|
| 2, even | .57 | .70 | .39 | .41 | 5.0% | 3.5% |
| 2, leaning | .55 | .71 | .35 | .40 | 11.0% | 5.5% |
| 3, even | .63 | .70 | .38 | .40 | 6.5% | 8.0% |
| 3, leaning | .62 | .70 | .39 | .42 | 10.5% | 8.0% |
| 4, even | .65 | .70 | .39 | .41 | 8.0% | 7.0% |
| 4, leaning | .64 | .70 | .38 | .40 | 8.5% | 3.0% |
| 5, even | .67 | .70 | .40 | .41 | 5.5% | 6.0% |
| 5, leaning | .65 | .70 | .39 | .42 | 8.6% | 6.1% |
| 7, even | .68 | .70 | .40 | .42 | 6.0% | 4.0% |
| 7, leaning | .67 | .70 | .41 | .43 | 9.9% | 9.2% |

- A test of fit should refuse 5% of right models. With 200 files that share itself moves by about 3 points either way, so only the large ones say something.
- With 100 and with 400 people the loadings differ by at most .03 from these.
- With five answers a loading is about 5% too low, with four 8%, with three 11%, with two 20%. So AVE and composite reliability are too low as well, and a good item with two or three answers can fall below .60.
- The links between the axes, which carry the hypotheses, are nearly right in both ways.

Rhemtulla, Brosseau-Liard and Savalei (2012, *Psychological Methods*, 17, 354–373) compared the two on two models with two to seven answers. Their advice is the ordered way below five answers, numbers from five answers on when the sample is small and the answers do not lean much, and either way with six or seven.

## What the app does today

It never said that it treats the answers as ordered. Since this round the method under every covariance model with such items says that they are taken as numbers. When an item has fewer than five different answers a caution says that the loadings are too low, which method suits better, and which programs have it. No number changed.

## What a method for ordered answers needs

All of it in base R, as everything the app calculates:

1. The cut points of each item, from the shares of its answers.
2. The correlation behind each pair of items (polychoric), by maximum likelihood. Base R has no two-dimensional normal distribution, so that has to be written too.
3. How sure each of these is, together: with 30 items that is a table of 435 by 435, from the answers of every person.
4. The model on those correlations: weighted least squares, robust standard errors, and the corrected test of fit with CFI, TLI and RMSEA from it.
5. Rules for what often happens in a thesis: an answer that nobody chose, a pair of answers that never occurs, a correlation close to 1, a missing answer (only people who answered both items of a pair count), and fewer people than step 3 needs. Each must end in a named reason and never in a guessed number.
6. Its own words: standardised loadings only, no Bollen-Stine, no full-information treatment of missing answers, and an explanation of why the fit looks different from the same model in AMOS.

The comparison of a scale between groups needs its own steps (cut points before intercepts). That is separate work and should come later.

## How it would be checked

- `scripts/compare_with_r` against lavaan with `estimator = "WLSMV"`: cut points, correlations, loadings, standard errors, test of fit, CFI, TLI and RMSEA, on files with 2 to 7 answers, leaning ones, gaps and empty answers.
- The simulation above with the app in the place of lavaan (`scripts/compare_with_r/ordered.R`).
- Every existing model gives the same numbers as before to the last digit.

## Cost

About as much R as the whole covariance model of today (`sem.R` has 584 lines), because only the drawing, the tables and the reading of the model can be shared. A choice in the form, its texts in both languages, its place in the R code that the app writes, and a new column in the comparison. No new package, and no change to the file of a thesis beyond one optional field.

## Recommendation

**Do not build it now.** The usual questionnaire has five answers. There the links are right, the loadings are about 5% low, which is the careful side, and the result now says how the answers were taken. That is what AMOS gives too, so the numbers match what supervisors expect.

Build it as a choice that the person makes, never as the default, when researchers come with items of two, three or four answers and an examiner who asks for WLSMV. Until then the caution names the programs that have it.
