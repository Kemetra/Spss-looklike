# What the app can calculate, and what not

Written by `scripts/method_coverage.py` from the registers that the app itself reads. Do not change it by hand: `test_gate.py` fails when it is out of date.

**56 analyses**, each calculated by R alone. Five of them start from a result or from published numbers, and not from the menu: `ask`, `prediction`, `checkup`, `shake` and `published`. Three ways exist for a method:

- **Native**: part of the app, compared with packages of R, or with a second calculation written by hand where no package has it. The first table.
- **By an R method of one's own**: a screen for a command of R, with its source and an example ([how](plans/2026-12-28-own-methods.md)). The app checks the example and not the method. The second and third table. Where a command wants a fitted model first, it takes a few lines on the page “R scripts” instead. None of the commands named there was tried in the app: NOT RUN.
- **Not supported**: nothing in the app does it.

## Native: method, estimator and design

The four columns of the design say what happens after each answer to “How were these answers collected?”:

- **yes**: the analysis is made for such rows, or allows for them, or describes them without any test.
- **no evidence**: it takes every row for another person. The result is shown and says so first, and decides no hypothesis. Beside it stands the analysis that is offered instead, once both people or all times are in one row. Where fewer than 5 in 100 rows go together, it is warned about only.
- **warned**: the same, with a warning, and the result still counts. About a column that a whole place shares it is no evidence. Beside it stands the analysis that is offered.
- **no warning**: it describes such rows rightly, but the few tests in it (of the shape, of the correlation of two axes, of Bartlett) take every row for another person and find too much. The app does not say so.
- **counts rows**: it describes, and a line says that somebody stands in several rows. When groups are compared in it, it is treated as an analysis that takes rows for people.
- **needs the column**: it asks for the column that says which rows belong together.
- **—**: a row is something else, such as a judged thing, a period or a published study.

`repeated`, `mixed_design`, `growth` and `pair_links` want one row for each person or pair, with the times or the two people side by side. The preparation makes such rows.

| Analysis | Method | Estimator | Errors, tests and intervals | Every row another person | Pairs | Several times | People in places | Compared with |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `descriptives` | Descriptive statistics | Sample moments and quantiles as in SPSS | none of an average; Shapiro-Wilk and Kolmogorov-Smirnov (Lilliefors) for the shape | yes | counts rows | counts rows | no warning | stats, psych, nortest; a p above .1 by other draws |
| `item_table` | Item analysis of a scale: means and relative weights | Averages, spreads and relative weights of answers | none: it describes | yes | counts rows | counts rows | yes | by hand |
| `compare_groups` | Independent t test and one-way ANOVA (Welch), or ranks | Averages by least squares, Welch or equal spreads; or ranks (Mann-Whitney, Kruskal-Wallis) | Welch, pooled, Games-Howell, Tukey, Scheffé, Dunn with Holm and Bonferroni; exact ranks in small files | yes | no evidence; `repeated` | no evidence; `repeated` | warned; `nested` | stats, car, coin, effectsize |
| `repeated` | Paired t test and repeated measures ANOVA, or ranks | Averages of the same people; or ranks (Wilcoxon, Friedman) | Paired t; Greenhouse-Geisser and Huynh-Feldt; exact ranks in small files; Holm | yes | no evidence | no evidence | warned | stats, car, effectsize, coin |
| `mixed_design` | Mixed (split-plot) ANOVA | Split-plot analysis of variance by least squares | Greenhouse-Geisser and Huynh-Feldt | yes | no evidence | no evidence | warned | stats, car, effectsize |
| `known_number` | One-sample t test and binomial test | Average, or a share | One-sample t; exact binomial | yes | no evidence | no evidence | warned | stats, effectsize |
| `association` | Chi-square test of independence, with Cramer's V | Table of counts; McNemar for the same people | Chi-square with n - 1, Pearson, Fisher (exact or simulated) | yes | no evidence; `association` | no evidence; `association` | warned | stats, vcd, by hand; a simulated p by other draws |
| `many_choices` | Multiple response analysis | Share of people for each choice | Wilson; chi-square for each choice with Holm | yes | counts rows | counts rows | warned | stats, by hand |
| `weighted` | Survey weighting (post-stratification and raking) | Weighted averages and shares; weights from a column or by raking | Linearisation of survey statistics, one stage, no strata | yes | no evidence | no evidence | warned | survey |
| `who_missing` | Attrition and non-response analysis | Shares and averages of those who stayed and those who left | Chi-square or exact, Welch | yes | no evidence | no evidence | warned | stats, effectsize, vcd, by hand |
| `answer_map` | Correspondence analysis | Correspondence analysis (singular values of the table) | Chi-square of the table | yes | no evidence | no evidence | warned | MASS |
| `preferences` | Bradley-Terry and Plackett-Luce models of preference | Plackett-Luce and Bradley-Terry by maximum likelihood | Errors by person | yes | no evidence | no evidence | warned | survival, by hand |
| `choices` | Discrete choice experiment (conditional logit) | Conditional logit by maximum likelihood | Errors by person, with t and F | yes | no evidence | yes, by the column of the person | warned | survival, by hand; intervals of the shares by other draws |
| `correlation` | Correlation: Pearson, Spearman, Kendall | Pearson, Spearman, Kendall's tau-b | Fisher's z, with the spread of Bonett and Wright for Spearman and of Fieller, Hartley and Pearson for Kendall | yes | no evidence | no evidence | warned; `nested` | stats, psych |
| `partial` | Partial correlation | Partial correlation, of values or ranks | t and Fisher's z; Holm | yes | no evidence | no evidence | warned; `nested` | stats |
| `outcomes` | One comparison for many results, with Holm's correction | One comparison of averages, or one Pearson correlation, for each of many results | Welch, or Fisher's z; Holm over all results | yes | no evidence; `repeated` | no evidence; `repeated` | warned; `nested` | stats, effectsize |
| `manova` | Multivariate analysis of variance (MANOVA and MANCOVA), with discriminant functions | Least squares for several results at once | Pillai, Wilks, Hotelling, Roy; Johansen for unequal spreads | yes | no evidence; `repeated` | no evidence; `repeated` | warned; `nested` | stats, car, MASS, by hand |
| `pair_links` | Actor-partner model for two people in different roles, with a test of the difference | Actor-partner model for two people with different roles; same estimates as two regressions | Satterthwaite; Holm over all differences | yes | no evidence | no evidence | warned | nlme, numDeriv, stats |
| `regression` | Multiple linear regression | Least squares | Errors of the model, or HC3 | yes | no evidence | no evidence | warned; `nested` | stats, sandwich, car, effectsize |
| `blocks` | Hierarchical multiple regression | Least squares in steps | F of the change, or HC3 | yes | no evidence | no evidence | warned; `nested` | stats, car |
| `mediation` | Mediation analysis with bootstrap | Least squares for each arrow; side by side, in a chain, or with a moderator | Percentile or bias-corrected bootstrap; errors of the model, or HC3 | yes | no evidence | no evidence | warned | stats, sandwich; intervals and moderated mediation by `lm()` on the same draws |
| `moderation` | Moderation analysis (interaction) | Least squares with a product | Errors of the model, or HC3; simple slopes and Johnson-Neyman | yes | no evidence | no evidence | warned | stats, sandwich |
| `pls` | Partial least squares structural equation modelling | PLS path model, weights by correlation or regression, path or factor scheme | Bootstrap, percentile or bias-corrected | yes | no evidence | no evidence | warned | plspm, semTools, nortest; moderators, samples, hidden people and groups by hand, same draws |
| `sem` | Confirmatory factor analysis and covariance-based SEM, by maximum likelihood, with everybody who skipped an item (FIML) if you choose so, or for ordered answers (WLSMV) | Maximum likelihood on covariances; from every answer that is there (FIML) by choice; in groups at once with equal loadings, each arrow by the difference of chi-square; WLSMV for answers as an order | Expected information, bootstrap intervals, and robust errors with a scaled chi-square; observed information with FIML | yes | no evidence | no evidence | warned | lavaan, semTools, nortest; intervals by hand, same draws; 40,502 of them of axes made of axes; answers as an order: lavaan, semTools, psych, nortest; the reliability of the sum with pbivnorm; everybody who answered an item: lavaan with `missing = "fiml"`; relationships between groups: lavaan with `group.equal` and `lavTestLRT`, on 27 of 40 made-up files |
| `fairness` | Measurement invariance (multi-group CFA) | Maximum likelihood in several groups with equal parts | Change of chi-square and of CFI and RMSEA | yes | no evidence | no evidence | warned | lavaan |
| `method_bias` | Harman's test and full collinearity | Share of one factor; full collinearity | none for the shares; t for the correlation of two axes | yes | counts rows | counts rows | no warning | stats, by hand |
| `theories` | Bayesian comparison of informative hypotheses | Approximate adjusted fractional Bayes factor | Volumes of the normal distribution | yes | no evidence | no evidence | warned | mvtnorm, bain |
| `cause_map` | Causal graph with sensitivity analysis | Least squares with what the drawing says to hold constant | Errors of the model; sensitivity by Cinelli and Hazlett; partial correlations with Holm for what the drawing says is unrelated | yes | no evidence | no evidence | warned | stats, sensemakr |
| `nested` | Multilevel (mixed) model | Mixed model by restricted maximum likelihood, one kind of place, random averages | Satterthwaite; or errors by place (CR2) beside them | needs the column | yes | yes | yes | lme4, lmerTest, performance; errors by place: clubSandwich |
| `growth` | Linear growth model (mixed model) | Mixed model by restricted maximum likelihood, a line for each person | Satterthwaite, Fai and Cornelius | yes | no evidence | no evidence | warned | lme4, lmerTest, numDeriv |
| `trend_change` | Interrupted time series | Two lines with AR(1) errors by restricted maximum likelihood | Satterthwaite | — | — | — | — | nlme, numDeriv |
| `missing_answers` | Regression after multiple imputation | Least squares after multiple imputation by chained equations | Rubin, Barnard and Rubin; Li-Raghunathan-Rubin for several together, with the degrees of freedom of Reiter | yes | no evidence | no evidence | warned | stats, lavaan, mice; filled answers by the same and by other draws |
| `clusters` | K-means cluster analysis | Ward, then k-means | Set beside one cloud without groups, and beside new samples | yes | no evidence | no evidence | warned | cluster; clouds by other draws |
| `profiles` | Latent profile analysis | Mixture of normal distributions or of shares by the EM algorithm | Bootstrap test of one group more; BCH for other columns | yes | no evidence | no evidence | warned | mclust, poLCA, by hand; one chance value by other draws |
| `readers` | Cohen's kappa | Cohen's kappa | Error of the published formula | — | — | — | — | psych |
| `agreement` | Polynomial regression with response surface | Least squares with squares and a product (response surface) | Errors of the model, or HC3 | yes | no evidence | no evidence | warned | stats |
| `importance` | Relative importance (LMG, Shapley) | Shares of R squared averaged over all orders (LMG) | Bootstrap | yes | no evidence | no evidence | warned; `nested` | stats, by hand, same draws |
| `turning` | Segmented (threshold) regression | Two lines that meet, the place by search | Test over all places where the line may bend, by simulation | yes | no evidence | no evidence | warned | stats, by hand |
| `must_have` | Necessary condition analysis | Empty corner of the drawing (CE-FDH and CR-FDH) | Permutation | yes | no evidence | no evidence | warned | by hand, same draws |
| `recipes` | Fuzzy-set qualitative comparative analysis | Fuzzy-set truth table, intermediate solution | Consistency and coverage; a permutation test of the whole | yes | no evidence | no evidence | warned | by hand |
| `logistic` | Binary logistic regression | Maximum likelihood | Wald and likelihood ratio | yes | no evidence | no evidence | warned | stats, pROC, numDeriv |
| `many_answers` | Ordinal and multinomial logistic regression | Proportional odds, or multinomial logit, by maximum likelihood | Wald and likelihood ratio; Brant | yes | no evidence | no evidence | warned | ordinal, nnet, numDeriv |
| `counts` | Poisson and negative binomial regression | Poisson, or negative binomial, by maximum likelihood | Wald and likelihood ratio | yes | no evidence | no evidence | warned | MASS, numDeriv |
| `waiting` | Survival analysis: Kaplan-Meier, log-rank and Cox | Kaplan-Meier; Cox with Efron's ties | Greenwood on the log-log scale, log-rank, Wald, Grambsch-Therneau | yes | no evidence | no evidence | warned | survival |
| `factorial` | Two-way ANOVA and ANCOVA | Least squares, two columns of groups and covariates | Partial F, or HC3 | yes | no evidence; `mixed_design` | no evidence; `mixed_design` | warned; `nested` | stats, car, emmeans |
| `reliability` | Internal consistency: Cronbach's alpha | Cronbach's alpha | Feldt, from the F distribution | yes | counts rows | counts rows | warned | psych |
| `steadiness` | McDonald's omega, split halves, Guttman and test-retest | Omega by one factor (maximum likelihood), halves, Guttman; test and retest | Bootstrap for omega | yes | no evidence | no evidence | warned | stats, psych, lavaan; the interval of omega by `factanal()`, same draws |
| `test_items` | Classical item analysis: difficulty, discrimination, KR-20 | Difficulty, discrimination, KR-20 | F distribution for the reliability | yes | counts rows | counts rows | warned | psych, by hand |
| `find_factors` | Exploratory factor analysis | Principal axis or principal components; varimax, promax, oblimin | none for the loadings; Bartlett and KMO say whether the columns suit it, parallel analysis how many factors | yes | counts rows | counts rows | no warning | psych, GPArotation, own loop |
| `raters` | Interrater agreement: kappa, ICC, Kendall's W and content validity | Kappa (also weighted, and Fleiss), intraclass correlation, Kendall's W, content validity | Published formulas; F distribution and bootstrap for the ICC | — | — | — | — | psych; bootstrap intervals by hand, same draws |
| `answer_signs` | Indices of careless responding | Indices of careless answers for each person | none: signs, no test | — | — | — | — | by hand |
| `published` | Published study | Effects by random effects (REML); a model on correlation tables in two stages; checks of printed numbers | Knapp and Hartung; weighted least squares | — | — | — | — | metafor, stats, car, by hand |
| `ask` | Ask the result | The regression, read at two values | Errors of the model, or HC3 | yes | no evidence | no evidence | warned | stats, emmeans |
| `prediction` | Prediction for new people | Least squares, tried on people it did not see | Each person left out once; beside it ten divisions, repeated | yes | no evidence | no evidence | warned | by hand, same draws |
| `checkup` | Check-up of the regression | The regression once more, with tests of its assumptions | Koenker, RESET, Shapiro-Wilk, Durbin-Watson, and each person left out once | yes | no evidence | no evidence | warned | stats, lmtest, psych |
| `shake` | Shake the result | The same claim by other defensible ways, in a fixed order | That of each way | yes | no evidence | no evidence | warned | stats, sandwich, lmtest, coin, lme4, clubSandwich, mvtnorm; mediation by `lm()` on the same draws |

“Compared with” is about numbers on made-up files, and “by hand” is a second calculation that uses no package for it. SPSS, AMOS and SmartPLS themselves were not run. What was compared, how closely and what was not: [verification matrix](VERIFICATION-MATRIX.md).

## A method that is there, for a design that it does not allow for

| What | Why the menu does not do it | Command of R | Library |
| --- | --- | --- | --- |
| A result with two answers, or a count, for people inside places | `nested` takes a number as its result only | `lme4::glmer` | lme4, comes with the app |
| People in classes in schools (three levels), or in two kinds of places at once | `nested` knows one kind of place | `lme4::lmer` | lme4, comes with the app |
| A factor whose relationship differs from place to place | `nested` warns of it (`changes_by_place`) and can give errors that allow for it (CR2), but does not fit the spread of the slopes | `lme4::lmer` | lme4, comes with the app |
| Two people of a pair whose roles cannot be told apart, such as twins or friends | `pair_links` needs a role for each of the two | `lavaan::sem` | lavaan, comes with the app |
| Mediation or a model of axes for people inside places | `mediation`, `pls` and `sem` take every row for another person | `lavaan::sem` | lavaan, comes with the app |
| A sample in stages or strata | `weighted` knows weights only | `survey::svydesign` | survey, has to be installed |

## Methods that people ask for by name

The middle column is what the app itself answers when a plan or a request names the method.

| Way | What the app says | Where, or by which command |
| --- | --- | --- |
| `before_after`: other name | The app has it under another name, when the same people were measured before and after. It asks whether one group changed more than the other. | `mixed_design` |
| `cochran`: other name | The app has it under another name. Write yes as 1 and no as 0, and Friedman's test for the same people gives the same number. | `repeated` |
| `loose_pairs`: not offered | The app leaves these out, because with more than three groups they call more false differences significant than the level that you set. The comparison of groups answers the same question: it compares every pair and keeps to that level. | `compare_groups` |
| `stepwise`: not offered | The app has no such analysis, because it picks the factors by the results themselves. Ask your supervisor whether a multiple or a hierarchical regression will do. | — |
| `anova_three`: own R method | The app compares by two columns at most, and no test here shows whether what one column does to an average depends on two others. Three columns also divide the people into many small groups. | `stats::aov` (comes with the app) |
| `canonical`: own R method | It relates two whole sets of columns to each other. The app relates several columns to one result, or axes to one another, which are other questions. | `stats::cancor` (comes with the app) |
| `dunnett`: own R method | The app does not compare with a control group alone. The comparison of groups has the same differences among all its pairs. It is a little stricter, because it allows for all of them. | `emmeans::contrast` (comes with the app) |
| `envelopment`: own R method | It compares units, such as banks or hospitals, by what they make of what they get. The app has no such calculation. | `Benchmarking::dea` (has to be installed) |
| `forecast`: own R method | The app does not calculate what comes next in a series. It only asks whether a series changed after something new. | `forecast::auto.arima` (comes with the app) |
| `instruments`: own R method | The app has no such model. It rests on a column that changes the cause and reaches the result in no other way, and no analysis here takes such a column. | `AER::ivreg` (has to be installed) |
| `item_response`: own R method | The app has no such model. For questions with a right answer, the analysis of a test answers the same question: how hard each one is, and whether it tells strong from weak. Its numbers belong to the people who took the test. | `mirt::mirt` (has to be installed) |
| `learning`: own R method | These learn to predict from many rows. The app explains and tests with models whose every number can be read, and has none of them. | `randomForest::randomForest` (has to be installed) |
| `long_series`: own R method | These are tests for long series, such as prices over many years, where each value follows from the ones before it. The app has none of them. | `urca::ur.df` (comes with the app) |
| `matching`: own R method | The app does not match people. Analysis of covariance answers the same question: how the groups differ with the same things held constant. Both allow only for what you measured. | `MatchIt::matchit` (has to be installed) |
| `panel`: own R method | These models are for the same companies or countries over many years. The app has none that allows for one year following from the last. | `plm::plm` (has to be installed) |
| `probit`: own R method | The app uses the logistic form. It answers the same question, and its percentages come out nearly the same. The coefficients are on another scale. | `stats::glm` (comes with the app) |
| `quantile`: own R method | It asks about low and high results apart. The regressions of the app are about the average result, which is another question. | `quantreg::rq` (comes with the app) |
| `weighing`: not supported | These give weights to choices from the judgement of experts. The app has no such calculation. | — |
