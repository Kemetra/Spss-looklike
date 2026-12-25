# One page for the whole result, and the full tables of PLS-SEM

Two additions. The report page works for every analysis and for the whole output list. The new tables and drawings are for the model of axes (PLS-SEM). Nothing needs AI or the internet, and no number that was printed before has changed.

## What the person gets

1. **A report page (HTML).** One file that opens in any browser without the app. Beside the content stands a menu of its parts with a search box. Each part is a card; a card with several tables has tabs and, for the many tables of one kind, a list to pick from. Tables can be copied into Word or Excel. It has light and dark colours, works on a phone, and prints all its parts, open or not.
2. **What was calculated, from what.** The top has the name of the analysis, what it is about, the way to the sources to cite, and then the data file, the number of people used, the day and hour, and the programs, each on a line. A result that the person has named keeps its own name there, and says under it what it is. The mark of the app stands over the menu, and over the title on paper and on a phone.
3. **More detail for PLS-SEM**, in the order that a reader checks a model: relationships, measurement, the model as a whole, the bootstrap samples, the answers.
   - Fit of the saturated and the estimated model: SRMR, d_ULS, chi-square, NFI.
   - The bootstrap in full: mean of the samples, bias, plain and bias-corrected intervals for paths, indirect routes, R², f², reliability and AVE.
   - Weights of the items, BIC, pairs as squares (HTMT, correlations, f², total effects).
   - Was the sample enough: power, the number of people that each path needs, and the smallest path this sample can show.
   - The answers to each item: mean, median, range, skewness and kurtosis.
4. **Everything behind a PLS-SEM model, on the page only.** The page starts with the drawing of the model and ends with the words. Each result stands as a square and as a list in tabs, with its drawing below them. Then come the scores of the axes, what is left of each item and of each result, the answers as given and standardised, their correlations as seen and as the model implies them, the weights round by round, the settings, and a histogram of the bootstrap samples for each path, loading and weight.
   - The same page exists for CFA and CB-SEM, with robust errors, three kinds of scores, every modification index, all fit measures and the four matrices of the model.
   - **Prediction** (PLSpredict and CVPAT) and the **importance-performance map of the items** have parts of their own in it.
5. **Drawings**: the whole model with its items and loadings, reliability and AVE with their usual limits, R², f², every path with its interval, and where the bootstrap samples fell.

## Decisions

- **The detail rule.** What a reader needs first stays as it was. What only a supervisor or a reviewer asks for is `more` in a report: folded on the screen under "More details", present in the page and in Excel, absent from Word, PDF, slides and the results chapter. It has no table numbers, so the numbers of the handed-in tables do not move.
- **Everything is kept apart.** R writes these tables as `full/...`, and the core puts them in `printout`, not in `tables`. The AI, the chapter, the comparison of versions, Word and Excel read `tables`, so none of them can meet the answers of a person by accident.
- **Answers of each person are a choice.** At first the page held no answers of people. A reader who knows such reports looks for the scores and the data, so they are in it now, and the export window has a box to leave them out ("Answers of each person in the HTML page"). It is remembered. A person is named by the row in the data file. Above 30,000 answers they are left out, and a note says so.
- **One file that asks for nothing.** Styles, script and letters are inside, pictures are data, and the page forbids every connection. All text is escaped, and only the one script whose fingerprint the page names may run.
- **Limits are guides.** Usual limits (0.70, 0.50, 0.90, 0.08) are drawn as lines, a number that meets one is green, and a number outside one is red with a small ▾ or ▴, so colour never speaks alone. The line under the table names the limit. In tables of relationships a p-value above .05 is red. In a check such as normality it is not, because there a small p is no success.
- **Tables are tight and striped.** A line stands after the names of the rows, and numbers that meet a guide are green in plain weight, so that a full table stays calm and only what is outside a guide is bold. The page is white beside a quiet menu.
- **No drawing for one number.** With one result, R² has its table and no bar.
- **Drawings stand on white paper in dark colours too**, so that a copied drawing looks the same everywhere.
- **Written by us.** The idea of cards, tabs and a menu is common to reports of statistics programs. No code, text or style was taken from any.

## Compared with another program

The same three models were run in SmartPLS 4 by a person and here. All 645 numbers of the first tables that the app already had (paths, loadings, reliability, HTMT, R², f², VIF) were equal in every printed digit. Of 774 numbers in the new tables, only the 69 standard deviations of the items differed. Bootstrap numbers come from other random samples, and differed by at most 0.011. The reasons, and what is left out:

- **SD of the items**: here divided by n − 1, as SPSS does; there by n. The tables on the page only (scores, residuals) divide by n, so that a score has a spread of exactly 1, and a note says so.
- **rho_a** has no bootstrap interval. In samples with weak paths it leaves any sensible range.

The tables on the page only were compared too: scores, residuals, answers, standardised answers and the squares of the items, about 27,000 numbers in each of the three files. None differed by more than rounding (0.0005).

### CFA and CB-SEM

Five more reports of the same person, three CB-SEM and two CFA models, were compared in the same way: about 18,000 numbers in each, from the estimates with their robust errors, t and p to the scores by three methods, the matrices of the items, every modification index and Mardia's test. All were equal in every printed digit, except where the two programs define a number differently:

- **Chi-square** is multiplied here by n − 1, as in AMOS, and there by n. AIC, BIC, the p-value and the modification indices follow it. The table of all fit measures has a row with n, so that both can be read from it.
- **What is left over** of a covariance is here the answers minus the model, and there the model minus the answers. A line under the table says so.
- **t values** keep their sign here. There they are printed without it.
- **rho_C** of the main table comes from standardised loadings, and there from the raw ones. The page has a table with both.
- **Mardia's kurtosis** of the page allows for the number of people, as there. The table that other files get is the one of AMOS, which does not.

Robust errors follow Huber (1967) and White (1980), with the curvature of the discrepancy as it is in the data, found by small steps to both sides of the solution. The scaled chi-square follows Yuan & Bentler (2000).

### Importance-performance map

The map of one report was compared: scores from 0 to 100 of 325 people, answers from 0 to 100, levels of 6 axes and 23 items, weights and total effects of axes and items. All 11,508 numbers were equal. That report was set to standardised results, so its importance is the standardised total effect. Ringle & Sarstedt (2016) advise the unstandardised one, which our map and its first table use. The standardised one stands beside it, and a note tells the two apart.

### Prediction: PLSpredict and CVPAT

`pls_predict.R` is written from Shmueli et al. (2016, 2019), Liengaard et al. (2021) and Sharma et al. (2023).

- People are divided at random in 10 parts, 10 times. Each part is predicted from the model of the others, from the axes that no arrow leads to (earliest antecedents), as the 2019 paper and the other program do.
- Three ways are compared: the model, a linear regression on all the items of those axes, and the average of the other people.
- The test takes the squared errors of all divisions together for their spread, and the number of people for their count, since the ten errors of one person are not ten people. The other program does so too.
- "All together" is the average over all predicted items.

The other program lists every case in the order of its divisions. With those same divisions, all 286 summary figures in each of three reports were equal, and so were the errors and predictions of each person. With our own fixed divisions, Q², RMSE and MAE differ by up to 0.006, and t of the test by up to 0.4 for an axis and 0.6 for an item.

What is different on purpose: t keeps its sign, the page shows for each person the average of the ten predictions and not all ten, and a sentence only says that the model predicts better when the test says so. Fewer than 30 people give no prediction.

## Direction of arrows in files

In Arabic files, a relationship between two English names ("A ← B") was written from the left in Word, Excel and PDF, so the arrow seemed to start at the wrong name. Each name is now a piece of its own in a line that runs from the right, and two short names with their arrow keep to one line.

## Not checked

The page in a real Microsoft Edge on Windows, and with a screen reader. Models with formative axes were not compared with another program's report.

## Time

A model runs again whenever an arrow changes, so these tables must not slow it. For 325 people, 23 items and 5,000 samples it takes as long as before them (about 7.5 seconds): each round of the weights multiplies by the correlations once, and the 500 samples behind the fit are samples that the bootstrap had already drawn. Their mean is within 1% of a run with 4,000.

The prediction adds a quarter of a second, also with 60 items.

For CB-SEM the page adds about a second: 1.2 seconds with 60 items and 400 people, the most items allowed.

## Checks

`crates/core/tests/web_report_tests.rs`, `pls_shows_what_is_behind_the_model`, `pls_keeps_the_people_and_the_squares_for_the_page`, `pls_maps_the_items_and_predicts_people_it_has_not_seen` and `sem_keeps_the_scores_and_the_matrices_for_the_page` in `data_analysis_tests.rs`, `src/views/webReport.test.ts`, `src/views/plsPredictReport.test.ts`, and `e2e/saved_files.py`, which also opens the page and walks through it.
