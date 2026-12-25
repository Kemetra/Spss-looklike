import type { DataAnalysisResult } from "../types/dataAnalysis";
import { find, isRobust, testKey } from "./findings";

/**
 * The published source of each method, in APA form. Written by hand and looked up at Crossref on 2026-12-25; Holm (1979), which has
 * no record there, at JSTOR. Never add one from memory alone. The part between two asterisks is in italics.
 */
export const SOURCES = {
  aiken: "Cohen, J., Cohen, P., West, S. G., & Aiken, L. S. (2003). *Applied multiple regression/correlation analysis for the behavioral sciences* (3rd ed.). Lawrence Erlbaum. https://doi.org/10.4324/9780203774441",
  ayre: "Ayre, C., & Scally, A. J. (2014). Critical values for Lawshe’s content validity ratio: Revisiting the original methods of calculation. *Measurement and Evaluation in Counseling and Development, 47*(1), 79–86. https://doi.org/10.1177/0748175613513808",
  barnard: "Barnard, J., & Rubin, D. B. (1999). Small-sample degrees of freedom with multiple imputation. *Biometrika, 86*(4), 948–955. https://doi.org/10.1093/biomet/86.4.948",
  bauer: "Bauer, D. J., & Curran, P. J. (2005). Probing interactions in fixed and multilevel regression: Inferential and graphical techniques. *Multivariate Behavioral Research, 40*(3), 373–400. https://doi.org/10.1207/s15327906mbr4003_5",
  bernal: "Lopez Bernal, J., Cummins, S., & Gasparrini, A. (2017). Interrupted time series regression for the evaluation of public health interventions: A tutorial. *International Journal of Epidemiology, 46*(1), 348–355. https://doi.org/10.1093/ije/dyw098",
  bland: "Bland, J. M., & Altman, D. G. (1986). Statistical methods for assessing agreement between two methods of clinical measurement. *The Lancet, 327*(8476), 307–310. https://doi.org/10.1016/S0140-6736(86)90837-8",
  bonett: "Bonett, D. G., & Wright, T. A. (2000). Sample size requirements for estimating Pearson, Kendall and Spearman correlations. *Psychometrika, 65*(1), 23–28. https://doi.org/10.1007/BF02294183",
  bradley: "Bradley, R. A., & Terry, M. E. (1952). Rank analysis of incomplete block designs: I. The method of paired comparisons. *Biometrika, 39*(3–4), 324–345. https://doi.org/10.1093/biomet/39.3-4.324",
  brown: "Brown, N. J. L., & Heathers, J. A. J. (2017). The GRIM test: A simple technique detects numerous anomalies in the reporting of results in psychology. *Social Psychological and Personality Science, 8*(4), 363–369. https://doi.org/10.1177/1948550616673876",
  brownHalves: "Brown, W. (1910). Some experimental results in the correlation of mental abilities. *British Journal of Psychology, 3*(3), 296–322. https://doi.org/10.1111/j.2044-8295.1910.tb00207.x",
  buuren: "van Buuren, S., & Groothuis-Oudshoorn, K. (2011). mice: Multivariate imputation by chained equations in R. *Journal of Statistical Software, 45*(3), 1–67. https://doi.org/10.18637/jss.v045.i03",
  campbell: "Campbell, I. (2007). Chi-squared and Fisher–Irwin tests of two-by-two tables with small sample recommendations. *Statistics in Medicine, 26*(19), 3661–3675. https://doi.org/10.1002/sim.2832",
  chen: "Chen, F. F. (2007). Sensitivity of goodness of fit indexes to lack of measurement invariance. *Structural Equation Modeling: A Multidisciplinary Journal, 14*(3), 464–504. https://doi.org/10.1080/10705510701301834",
  cinelli: "Cinelli, C., & Hazlett, C. (2020). Making sense of sensitivity: Extending omitted variable bias. *Journal of the Royal Statistical Society Series B: Statistical Methodology, 82*(1), 39–67. https://doi.org/10.1111/rssb.12348",
  clopper: "Clopper, C. J., & Pearson, E. S. (1934). The use of confidence or fiducial limits illustrated in the case of the binomial. *Biometrika, 26*(4), 404–413. https://doi.org/10.1093/biomet/26.4.404",
  cochran: "Cochran, W. G. (1957). Analysis of covariance: Its nature and uses. *Biometrics, 13*(3), 261–281. https://doi.org/10.2307/2527916",
  cohen: "Cohen, J. (1988). *Statistical power analysis for the behavioral sciences* (2nd ed.). Lawrence Erlbaum. https://doi.org/10.4324/9780203771587",
  cohenKappa: "Cohen, J. (1960). A coefficient of agreement for nominal scales. *Educational and Psychological Measurement, 20*(1), 37–46. https://doi.org/10.1177/001316446002000104",
  cohenSteps: "Cohen, J., Cohen, P., West, S. G., & Aiken, L. S. (2003). *Applied multiple regression/correlation analysis for the behavioral sciences* (3rd ed.). Lawrence Erlbaum. https://doi.org/10.4324/9780203774441",
  cohenWeighted: "Cohen, J. (1968). Weighted kappa: Nominal scale agreement provision for scaled disagreement or partial credit. *Psychological Bulletin, 70*(4), 213–220. https://doi.org/10.1037/h0026256",
  cook: "Cook, R. D. (1977). Detection of influential observation in linear regression. *Technometrics, 19*(1), 15–18. https://doi.org/10.1080/00401706.1977.10489493",
  cronbach: "Cronbach, L. J. (1951). Coefficient alpha and the internal structure of tests. *Psychometrika, 16*(3), 297–334. https://doi.org/10.1007/BF02310555",
  curran: "Curran, P. G. (2016). Methods for the detection of carelessly invalid responses in survey data. *Journal of Experimental Social Psychology, 66*, 4–19. https://doi.org/10.1016/j.jesp.2015.07.006",
  delacre: "Delacre, M., Lakens, D., & Leys, C. (2017). Why psychologists should by default use Welch’s t-test instead of Student’s t-test. *International Review of Social Psychology, 30*(1), 92–101. https://doi.org/10.5334/irsp.82",
  dunn: "Dunn, O. J. (1964). Multiple comparisons using rank sums. *Technometrics, 6*(3), 241–252. https://doi.org/10.1080/00401706.1964.10490181",
  dunnOmega: "Dunn, T. J., Baguley, T., & Brunsden, V. (2014). From alpha to omega: A practical solution to the pervasive problem of internal consistency estimation. *British Journal of Psychology, 105*(3), 399–412. https://doi.org/10.1111/bjop.12046",
  edwards: "Edwards, J. R., & Parry, M. E. (1993). On the use of polynomial regression equations as an alternative to difference scores in organizational research. *Academy of Management Journal, 36*(6), 1577–1613. https://doi.org/10.5465/256822",
  egger: "Egger, M., Davey Smith, G., Schneider, M., & Minder, C. (1997). Bias in meta-analysis detected by a simple, graphical test. *BMJ, 315*(7109), 629–634. https://doi.org/10.1136/bmj.315.7109.629",
  fabrigar: "Fabrigar, L. R., Wegener, D. T., MacCallum, R. C., & Strahan, E. J. (1999). Evaluating the use of exploratory factor analysis in psychological research. *Psychological Methods, 4*(3), 272–299. https://doi.org/10.1037/1082-989X.4.3.272",
  feldt: "Feldt, L. S. (1965). The approximate sampling distribution of Kuder-Richardson reliability coefficient twenty. *Psychometrika, 30*(3), 357–370. https://doi.org/10.1007/BF02289499",
  fisher: "Fisher, R. A. (1922). On the interpretation of χ² from contingency tables, and the calculation of P. *Journal of the Royal Statistical Society, 85*(1), 87–94. https://doi.org/10.2307/2340521",
  fleiss: "Fleiss, J. L. (1971). Measuring nominal scale agreement among many raters. *Psychological Bulletin, 76*(5), 378–382. https://doi.org/10.1037/h0031619",
  fornell: "Fornell, C., & Larcker, D. F. (1981). Evaluating structural equation models with unobservable variables and measurement error. *Journal of Marketing Research, 18*(1), 39–50. https://doi.org/10.1177/002224378101800104",
  fraley: "Fraley, C., & Raftery, A. E. (2002). Model-based clustering, discriminant analysis, and density estimation. *Journal of the American Statistical Association, 97*(458), 611–631. https://doi.org/10.1198/016214502760047131",
  friedman: "Friedman, M. (1937). The use of ranks to avoid the assumption of normality implicit in the analysis of variance. *Journal of the American Statistical Association, 32*(200), 675–701. https://doi.org/10.1080/01621459.1937.10503522",
  games: "Games, P. A., & Howell, J. F. (1976). Pairwise multiple comparison procedures with unequal N’s and/or variances: A Monte Carlo study. *Journal of Educational Statistics, 1*(2), 113–125. https://doi.org/10.3102/10769986001002113",
  greenacre: "Greenacre, M. (2017). *Correspondence analysis in practice* (3rd ed.). Chapman and Hall/CRC. https://doi.org/10.1201/9781315369983",
  greenhouse: "Greenhouse, S. W., & Geisser, S. (1959). On methods in the analysis of profile data. *Psychometrika, 24*(2), 95–112. https://doi.org/10.1007/BF02289823",
  gromping: "Grömping, U. (2006). Relative importance for linear regression in R: The package relaimpo. *Journal of Statistical Software, 17*(1), 1–27. https://doi.org/10.18637/jss.v017.i01",
  gu: "Gu, X., Mulder, J., & Hoijtink, H. (2018). Approximated adjusted fractional Bayes factors: A general method for testing informative hypotheses. *British Journal of Mathematical and Statistical Psychology, 71*(2), 229–261. https://doi.org/10.1111/bmsp.12110",
  guttman: "Guttman, L. (1945). A basis for analyzing test-retest reliability. *Psychometrika, 10*(4), 255–282. https://doi.org/10.1007/BF02288892",
  hair: "Hair, J. F., Risher, J. J., Sarstedt, M., & Ringle, C. M. (2019). When to use and how to report the results of PLS-SEM. *European Business Review, 31*(1), 2–24. https://doi.org/10.1108/EBR-11-2018-0203",
  hansen: "Hansen, B. E. (2017). Regression kink with an unknown threshold. *Journal of Business & Economic Statistics, 35*(2), 228–240. https://doi.org/10.1080/07350015.2015.1073595",
  hartigan: "Hartigan, J. A., & Wong, M. A. (1979). Algorithm AS 136: A k-means clustering algorithm. *Applied Statistics, 28*(1), 100–108. https://doi.org/10.2307/2346830",
  hendrickson: "Hendrickson, A. E., & White, P. O. (1964). Promax: A quick method for rotation to oblique simple structure. *British Journal of Statistical Psychology, 17*(1), 65–70. https://doi.org/10.1111/j.2044-8317.1964.tb00244.x",
  henseler: "Henseler, J., Ringle, C. M., & Sarstedt, M. (2015). A new criterion for assessing discriminant validity in variance-based structural equation modeling. *Journal of the Academy of Marketing Science, 43*(1), 115–135. https://doi.org/10.1007/s11747-014-0403-8",
  higgins: "Higgins, J. P. T., & Thompson, S. G. (2002). Quantifying heterogeneity in a meta-analysis. *Statistics in Medicine, 21*(11), 1539–1558. https://doi.org/10.1002/sim.1186",
  kelleyItems: "Kelley, T. L. (1939). The selection of upper and lower groups for the validation of test items. *Journal of Educational Psychology, 30*(1), 17–24. https://doi.org/10.1037/h0057123",
  knapp: "Knapp, G., & Hartung, J. (2003). Improved tests for a random effects meta-regression with a single covariate. *Statistics in Medicine, 22*(17), 2693–2710. https://doi.org/10.1002/sim.1482",
  kuder: "Kuder, G. F., & Richardson, M. W. (1937). The theory of the estimation of test reliability. *Psychometrika, 2*(3), 151–160. https://doi.org/10.1007/BF02288391",
  mauchly: "Mauchly, J. W. (1940). Significance test for sphericity of a normal n-variate distribution. *The Annals of Mathematical Statistics, 11*(2), 204–209. https://doi.org/10.1214/aoms/1177731915",
  maxwell: "Maxwell, S. E., Delaney, H. D., & Kelley, K. (2018). *Designing experiments and analyzing data: A model comparison perspective* (3rd ed.). Routledge. https://doi.org/10.4324/9781315642956",
  mcdonald: "McDonald, R. P. (1999). *Test theory: A unified treatment*. Lawrence Erlbaum. https://doi.org/10.4324/9781410601087",
  micom: "Henseler, J., Ringle, C. M., & Sarstedt, M. (2016). Testing measurement invariance of composites using partial least squares. *International Marketing Review, 33*(3), 405–431. https://doi.org/10.1108/IMR-09-2014-0304",
  hoijtink: "Hoijtink, H., Mulder, J., van Lissa, C., & Gu, X. (2019). A tutorial on testing hypotheses using the Bayes factor. *Psychological Methods, 24*(5), 539–556. https://doi.org/10.1037/met0000201",
  holm: "Holm, S. (1979). A simple sequentially rejective multiple test procedure. *Scandinavian Journal of Statistics, 6*(2), 65–70. https://www.jstor.org/stable/4615733",
  horn: "Horn, J. L. (1965). A rationale and test for the number of factors in factor analysis. *Psychometrika, 30*(2), 179–185. https://doi.org/10.1007/BF02289447",
  hosmer: "Hosmer, D. W., Lemeshow, S., & Sturdivant, R. X. (2013). *Applied logistic regression* (3rd ed.). Wiley. https://doi.org/10.1002/9781118548387",
  hotelling: "Hotelling, H. (1933). Analysis of a complex of statistical variables into principal components. *Journal of Educational Psychology, 24*(6), 417–441. https://doi.org/10.1037/h0071325",
  hu: "Hu, L., & Bentler, P. M. (1999). Cutoff criteria for fit indexes in covariance structure analysis: Conventional criteria versus new alternatives. *Structural Equation Modeling: A Multidisciplinary Journal, 6*(1), 1–55. https://doi.org/10.1080/10705519909540118",
  joreskogCfa: "Jöreskog, K. G. (1969). A general approach to confirmatory maximum likelihood factor analysis. *Psychometrika, 34*(2), 183–202. https://doi.org/10.1007/BF02289343",
  joreskogSem: "Jöreskog, K. G. (1970). A general method for analysis of covariance structures. *Biometrika, 57*(2), 239–251. https://doi.org/10.1093/biomet/57.2.239",
  kaiserIndex: "Kaiser, H. F. (1974). An index of factorial simplicity. *Psychometrika, 39*(1), 31–36. https://doi.org/10.1007/BF02291575",
  kaiserVarimax: "Kaiser, H. F. (1958). The varimax criterion for analytic rotation in factor analysis. *Psychometrika, 23*(3), 187–200. https://doi.org/10.1007/BF02289233",
  kendall: "Kendall, M. G., & Babington Smith, B. (1939). The problem of m rankings. *The Annals of Mathematical Statistics, 10*(3), 275–287. https://doi.org/10.1214/aoms/1177732186",
  kruskal: "Kruskal, W. H., & Wallis, W. A. (1952). Use of ranks in one-criterion variance analysis. *Journal of the American Statistical Association, 47*(260), 583–621. https://doi.org/10.1080/01621459.1952.10483441",
  laird: "Laird, N. M., & Ware, J. H. (1982). Random-effects models for longitudinal data. *Biometrics, 38*(4), 963–974. https://doi.org/10.2307/2529876",
  lawshe: "Lawshe, C. H. (1975). A quantitative approach to content validity. *Personnel Psychology, 28*(4), 563–575. https://doi.org/10.1111/j.1744-6570.1975.tb01393.x",
  little: "Little, R. J. A. (1988). A test of missing completely at random for multivariate data with missing values. *Journal of the American Statistical Association, 83*(404), 1198–1202. https://doi.org/10.1080/01621459.1988.10478722",
  long: "Long, J. S., & Ervin, L. H. (2000). Using heteroscedasticity consistent standard errors in the linear regression model. *The American Statistician, 54*(3), 217–224. https://doi.org/10.1080/00031305.2000.10474549",
  mackinnon: "MacKinnon, J. G., & White, H. (1985). Some heteroskedasticity-consistent covariance matrix estimators with improved finite sample properties. *Journal of Econometrics, 29*(3), 305–325. https://doi.org/10.1016/0304-4076(85)90158-7",
  mann: "Mann, H. B., & Whitney, D. R. (1947). On a test of whether one of two random variables is stochastically larger than the other. *The Annals of Mathematical Statistics, 18*(1), 50–60. https://doi.org/10.1214/aoms/1177730491",
  mcgraw: "McGraw, K. O., & Wong, S. P. (1996). Forming inferences about some intraclass correlation coefficients. *Psychological Methods, 1*(1), 30–46. https://doi.org/10.1037/1082-989X.1.1.30",
  mcnemar: "McNemar, Q. (1947). Note on the sampling error of the difference between correlated proportions or percentages. *Psychometrika, 12*(2), 153–157. https://doi.org/10.1007/BF02295996",
  meade: "Meade, A. W., & Craig, S. B. (2012). Identifying careless responses in survey data. *Psychological Methods, 17*(3), 437–455. https://doi.org/10.1037/a0028085",
  mehta: "Mehta, C. R., & Patel, N. R. (1983). A network algorithm for performing Fisher’s exact test in r × c contingency tables. *Journal of the American Statistical Association, 78*(382), 427–434. https://doi.org/10.1080/01621459.1983.10477989",
  nagelkerke: "Nagelkerke, N. J. D. (1991). A note on a general definition of the coefficient of determination. *Biometrika, 78*(3), 691–692. https://doi.org/10.1093/biomet/78.3.691",
  nuijten: "Nuijten, M. B., Hartgerink, C. H. J., van Assen, M. A. L. M., Epskamp, S., & Wicherts, J. M. (2016). The prevalence of statistical reporting errors in psychology (1985–2013). *Behavior Research Methods, 48*(4), 1205–1226. https://doi.org/10.3758/s13428-015-0664-2",
  patterson: "Patterson, H. D., & Thompson, R. (1971). Recovery of inter-block information when block sizes are unequal. *Biometrika, 58*(3), 545–554. https://doi.org/10.1093/biomet/58.3.545",
  pearl: "Pearl, J. (1995). Causal diagrams for empirical research. *Biometrika, 82*(4), 669–688. https://doi.org/10.1093/biomet/82.4.669",
  pearson: "Pearson, K. (1896). Mathematical contributions to the theory of evolution. III. Regression, heredity, and panmixia. *Philosophical Transactions of the Royal Society of London. Series A, 187*, 253–318. https://doi.org/10.1098/rsta.1896.0007",
  pearsonChi: "Pearson, K. (1900). On the criterion that a given system of deviations from the probable in the case of a correlated system of variables is such that it can be reasonably supposed to have arisen from random sampling. *The London, Edinburgh, and Dublin Philosophical Magazine and Journal of Science, 50*(302), 157–175. https://doi.org/10.1080/14786440009463897",
  plackett: "Plackett, R. L. (1975). The analysis of permutations. *Applied Statistics, 24*(2), 193–202. https://doi.org/10.2307/2346567",
  polit: "Polit, D. F., Beck, C. T., & Owen, S. V. (2007). Is the CVI an acceptable indicator of content validity? Appraisal and recommendations. *Research in Nursing & Health, 30*(4), 459–467. https://doi.org/10.1002/nur.20199",
  preacher: "Preacher, K. J., & Hayes, A. F. (2008). Asymptotic and resampling strategies for assessing and comparing indirect effects in multiple mediator models. *Behavior Research Methods, 40*(3), 879–891. https://doi.org/10.3758/BRM.40.3.879",
  rousseeuw: "Rousseeuw, P. J. (1987). Silhouettes: A graphical aid to the interpretation and validation of cluster analysis. *Journal of Computational and Applied Mathematics, 20*, 53–65. https://doi.org/10.1016/0377-0427(87)90125-7",
  rubin: "Rubin, D. B. (1987). *Multiple imputation for nonresponse in surveys*. Wiley. https://doi.org/10.1002/9780470316696",
  scheffe: "Scheffé, H. (1953). A method for judging all contrasts in the analysis of variance. *Biometrika, 40*(1–2), 87–110. https://doi.org/10.1093/biomet/40.1-2.87",
  shanock: "Shanock, L. R., Baran, B. E., Gentry, W. A., Pattison, S. C., & Heggestad, E. D. (2010). Polynomial regression with response surface analysis: A powerful approach for examining moderation and overcoming limitations of difference scores. *Journal of Business and Psychology, 25*(4), 543–554. https://doi.org/10.1007/s10869-010-9183-4",
  shrout: "Shrout, P. E., & Bolger, N. (2002). Mediation in experimental and nonexperimental studies: New procedures and recommendations. *Psychological Methods, 7*(4), 422–445. https://doi.org/10.1037/1082-989X.7.4.422",
  spearman: "Spearman, C. (1904). The proof and measurement of association between two things. *The American Journal of Psychology, 15*(1), 72–101. https://doi.org/10.2307/1412159",
  spearmanHalves: "Spearman, C. (1910). Correlation calculated from faulty data. *British Journal of Psychology, 3*(3), 271–295. https://doi.org/10.1111/j.2044-8295.1910.tb00206.x",
  spurk: "Spurk, D., Hirschi, A., Wang, M., Valero, D., & Kauffeld, S. (2020). Latent profile analysis: A review and “how to” guide of its application within vocational behavior research. *Journal of Vocational Behavior, 120*, Article 103445. https://doi.org/10.1016/j.jvb.2020.103445",
  steegen: "Steegen, S., Tuerlinckx, F., Gelman, A., & Vanpaemel, W. (2016). Increasing transparency through a multiverse analysis. *Perspectives on Psychological Science, 11*(5), 702–712. https://doi.org/10.1177/1745691616658637",
  stone: "Stone, M. (1974). Cross-validatory choice and assessment of statistical predictions. *Journal of the Royal Statistical Society: Series B (Methodological), 36*(2), 111–133. https://doi.org/10.1111/j.2517-6161.1974.tb00994.x",
  student: "Student. (1908). The probable error of a mean. *Biometrika, 6*(1), 1–25. https://doi.org/10.1093/biomet/6.1.1",
  vandenberg: "Vandenberg, R. J., & Lance, C. E. (2000). A review and synthesis of the measurement invariance literature: Suggestions, practices, and recommendations for organizational research. *Organizational Research Methods, 3*(1), 4–70. https://doi.org/10.1177/109442810031002",
  viechtbauer: "Viechtbauer, W. (2005). Bias and efficiency of meta-analytic variance estimators in the random-effects model. *Journal of Educational and Behavioral Statistics, 30*(3), 261–293. https://doi.org/10.3102/10769986030003261",
  wagner: "Wagner, A. K., Soumerai, S. B., Zhang, F., & Ross-Degnan, D. (2002). Segmented regression analysis of interrupted time series studies in medication use research. *Journal of Clinical Pharmacy and Therapeutics, 27*(4), 299–309. https://doi.org/10.1046/j.1365-2710.2002.00430.x",
  ward: "Ward, J. H., Jr. (1963). Hierarchical grouping to optimize an objective function. *Journal of the American Statistical Association, 58*(301), 236–244. https://doi.org/10.1080/01621459.1963.10500845",
  weir: "Weir, J. P. (2005). Quantifying test-retest reliability using the intraclass correlation coefficient and the SEM. *The Journal of Strength and Conditioning Research, 19*(1), 231–240. https://doi.org/10.1519/15184.1",
  welch: "Welch, B. L. (1947). The generalization of ‘Student’s’ problem when several different population variances are involved. *Biometrika, 34*(1–2), 28–35. https://doi.org/10.1093/biomet/34.1-2.28",
  welchAnova: "Welch, B. L. (1951). On the comparison of several mean values: An alternative approach. *Biometrika, 38*(3–4), 330–336. https://doi.org/10.1093/biomet/38.3-4.330",
  wilcoxon: "Wilcoxon, F. (1945). Individual comparisons by ranking methods. *Biometrics Bulletin, 1*(6), 80–83. https://doi.org/10.2307/3001968",
  wilson: "Wilson, E. B. (1927). Probable inference, the law of succession, and statistical inference. *Journal of the American Statistical Association, 22*(158), 209–212. https://doi.org/10.1080/01621459.1927.10502953",
  yates: "Yates, F. (1934). The analysis of multiple classifications with unequal numbers in the different classes. *Journal of the American Statistical Association, 29*(185), 51–66. https://doi.org/10.1080/01621459.1934.10502686",
} as const;
export type SourceId = keyof typeof SOURCES;

/** The sources of each test in `TESTS` of findings.ts. An empty list: describing a sample needs no source. */
export const TEST_SOURCES: Record<string, SourceId[]> = {
  descriptives: [],
  item_table: [],
  reliability: ["cronbach"],
  welch: ["welch", "delacre"],
  welch_anova: ["welchAnova", "games"],
  mann_whitney: ["mann"],
  kruskal: ["kruskal", "dunn"],
  pearson: ["pearson"],
  spearman: ["spearman"],
  simple: ["aiken"],
  multiple: ["aiken"],
  logistic: ["hosmer"],
  two_way: ["yates"],
  ancova: ["cochran"],
  two_way_ancova: ["cochran", "yates"],
  find_factors: ["fabrigar"],
  components: ["hotelling"],
  kappa: ["cohenKappa"],
  weighted_kappa: ["cohenWeighted"],
  fleiss: ["fleiss"],
  kendall_w: ["kendall"],
  icc: ["mcgraw"],
  content_items: ["lawshe", "polit", "ayre"],
  outcomes_two: ["welch", "holm"],
  outcomes_many: ["welchAnova", "holm"],
  outcomes_relation: ["pearson", "holm"],
  checkup: ["cook", "aiken"],
  mediation: ["preacher", "shrout"],
  moderation: ["aiken", "bauer"],
  pls: ["hair"],
  sem: ["joreskogSem", "hu"],
  cfa: ["joreskogCfa", "hu"],
  fairness: ["vandenberg", "chen"],
  agreement: ["edwards", "shanock"],
  turning: ["hansen"],
  importance: ["gromping"],
  answer_signs: ["curran", "meade"],
  nested: ["laird", "patterson"],
  growth: ["laird", "patterson"],
  missing_answers: ["rubin", "buuren", "barnard"],
  profiles: ["fraley", "spurk"],
  readers: ["cohenKappa"],
  published: ["nuijten", "brown"],
  published_slopes: ["aiken"],
  theories: ["gu", "hoijtink"],
  paired_test: ["student"],
  repeated_anova: ["greenhouse"],
  wilcoxon: ["wilcoxon"],
  friedman: ["friedman"],
  n_minus_1: ["campbell"],
  pearson_chi2: ["pearsonChi"],
  fisher: ["fisher"],
  fisher_simulated: ["fisher", "mehta"],
  mcnemar: ["mcnemar"],
  mcnemar_exact: ["mcnemar"],
  shake: ["steegen"],
  cause_map: ["pearl", "cinelli"],
  prediction: ["stone"],
  steady_once: ["mcdonald", "dunnOmega", "spearmanHalves", "brownHalves", "guttman"],
  steady_twice: ["pearson", "mcgraw", "weir"],
  mixed_design: ["maxwell"],
  mixed_design_gg: ["maxwell", "greenhouse"],
  blocks: ["cohenSteps"],
  partial: ["cohenSteps"],
  partial_ranks: ["cohenSteps", "bonett"],
  known_mean: ["student"],
  known_share: ["clopper"],
  many_choices: [],
  many_choices_groups: ["pearsonChi", "holm"],
  test_items: ["kuder", "kelleyItems", "feldt"],
  preferences_rank: ["friedman", "plackett"],
  preferences_some: ["plackett"],
  preferences_pairs: ["bradley"],
  answer_map: ["greenacre", "pearsonChi"],
  trend_change: ["wagner", "bernal"],
  clusters: ["ward", "hartigan", "rousseeuw"],
  studies: ["viechtbauer", "knapp"],
};

const has = (result: DataAnalysisResult, id: string) => find(result, id) !== undefined;

/** What else a result shows, which needs a source only where the thesis mentions it. */
const PARTS: { is: (r: DataAnalysisResult) => boolean; name: readonly [en: string, ar: string]; sources: SourceId[] }[] = [
  { is: isRobust, name: ["Robust standard errors (HC3)", "الأخطاء المعيارية المتينة (HC3)"], sources: ["mackinnon", "long"] },
  { is: (r) => r.tables.some((t) => t.columns.some((c) => c.key === "p_holm")) && !sourcesOf(r)?.includes("holm"), name: ["Correction for several tests (Holm)", "تصحيح عدد الاختبارات (هولم)"], sources: ["holm"] },
  { is: (r) => has(r, "scheffe"), name: ["Scheffé's comparisons", "مقارنات شيفيه البعدية"], sources: ["scheffe"] },
  { is: (r) => has(r, "t_test") || has(r, "paired_test") || has(r, "known_tests"), name: ["Cohen's d", "حجم الأثر (d) لكوهين"], sources: ["cohen"] },
  { is: (r) => has(r, "logit_summary"), name: ["Nagelkerke's R²", "معامل ناجلكيرك (R²)"], sources: ["nagelkerke"] },
  { is: (r) => has(r, "kmo"), name: ["Sampling adequacy (KMO)", "كفاية العينة (KMO)"], sources: ["kaiserIndex"] },
  { is: (r) => r.analysis === "find_factors" && r.factoring?.count == null, name: ["Number of axes by parallel analysis", "عدد المحاور بالتحليل الموازي"], sources: ["horn"] },
  { is: (r) => r.analysis === "find_factors" && r.factoring?.rotation === "promax", name: ["Promax rotation", "تدوير بروماكس"], sources: ["hendrickson"] },
  { is: (r) => r.analysis === "find_factors" && r.factoring?.rotation === "varimax", name: ["Varimax rotation", "تدوير فاريماكس"], sources: ["kaiserVarimax"] },
  { is: (r) => has(r, "fornell_larcker"), name: ["Average variance extracted, and the Fornell-Larcker criterion", "متوسط التباين المستخلص (AVE) ومعيار فورنل-لاركر"], sources: ["fornell"] },
  { is: (r) => has(r, "htmt"), name: ["HTMT", "معيار (HTMT)"], sources: ["henseler"] },
  { is: (r) => has(r, "pls_invariance"), name: ["Whether the axes mean the same in both groups (MICOM)", "تكافؤ المحاور بين المجموعتين (MICOM)"], sources: ["micom"] },
  { is: (r) => has(r, "little"), name: ["Little's test of the missing answers", "اختبار ليتل للإجابات الناقصة"], sources: ["little"] },
  { is: (r) => has(r, "meta_model"), name: ["Share of real differences between studies (I²)", "نسبة الاختلاف الحقيقي بين الدراسات (I²)"], sources: ["higgins"] },
  { is: (r) => has(r, "meta_small"), name: ["Egger's test", "اختبار إيجر"], sources: ["egger"] },
  { is: (r) => has(r, "mixed_mauchly"), name: ["Mauchly's test of sphericity", "اختبار ماوكلي للكروية"], sources: ["mauchly"] },
  { is: (r) => has(r, "twice_gap"), name: ["Limits of agreement (Bland-Altman)", "حدود الاتفاق (بلاند-ألتمان)"], sources: ["bland"] },
  { is: (r) => has(r, "known_share") || has(r, "choice_counts"), name: ["Interval of a percentage (Wilson)", "فترة الثقة للنسبة (ويلسون)"], sources: ["wilson"] },
];

export interface Cited {
  /** What the sources are for. */
  name: readonly [en: string, ar: string];
  sources: SourceId[];
}

/** The sources of the main test of a result; null when the app has none for it, which the page must say. */
export function sourcesOf(result: DataAnalysisResult): SourceId[] | null {
  const key = testKey(result);
  return key ? (TEST_SOURCES[key] ?? null) : null;
}
export const partsOf = (result: DataAnalysisResult): Cited[] => PARTS.filter((p) => p.is(result)).map(({ name, sources }) => ({ name, sources }));

/** The years in which versions of R came out, as R's own `citation()` gives them. */
export const R_YEARS: Record<string, number> = { "4.2.0": 2022, "4.2.1": 2022, "4.2.2": 2022, "4.2.3": 2023, "4.3.0": 2023, "4.3.1": 2023, "4.3.2": 2023, "4.3.3": 2024, "4.4.0": 2024, "4.4.1": 2024, "4.4.2": 2024, "4.4.3": 2025, "4.5.0": 2025, "4.5.1": 2025, "4.5.2": 2025, "4.5.3": 2026, "4.6.0": 2026, "4.6.1": 2026 };

/** R asks to be cited by whoever uses it. The year of a version that is not known here is left to the person. */
export const citeR = (version: string, year: string) =>
  `R Core Team. (${R_YEARS[version] ?? year}). *R: A language and environment for statistical computing* (Version ${version}) [Computer software]. R Foundation for Statistical Computing. https://www.R-project.org/`;

/** "Welch, 1947": how the text names a source, for a pair of brackets. */
export function inText(source: string): string {
  const [authors, year] = [source.slice(0, source.indexOf(" (")), /\((\d{4})\)/.exec(source)?.[1] ?? ""];
  const names = [...authors.matchAll(/([\p{L}’ -]+), (?:\p{Lu}\.[ -]?)+/gu)].map((m) => m[1].replace(/^[ &]+/, "").trim());
  const who = names.length === 0 ? authors.replace(/\.$/, "") : names.length < 3 ? names.join(" & ") : `${names[0]} et al.`;
  return `${who}, ${year}`;
}

/** The order of a list of references. */
export const inOrder = (texts: string[]) => [...new Set(texts)].sort((a, b) => a.replace(/^van /, "Van ").localeCompare(b.replace(/^van /, "Van "), "en"));
