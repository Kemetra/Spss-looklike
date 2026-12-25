# One page for the whole result, and the full tables of PLS-SEM

Two additions. The report page works for every analysis and for the whole output list. The new tables and drawings are for the model of axes (PLS-SEM). Nothing needs AI or the internet, and no number that was printed before has changed.

## What the person gets

1. **A report page (HTML).** One file that opens in any browser without the app. Beside the content stands a menu of its parts with a search box. Each part is a card; a card with several tables has tabs and, for the many tables of one kind, a list to pick from. Tables can be copied into Word or Excel. It has light and dark colours, works on a phone, and prints all its parts, open or not.
2. **What was calculated, from what.** The data file, the number of people used, the date and the programs stand at the top.
3. **More detail for PLS-SEM**, in the order that a reader checks a model: relationships, measurement, the model as a whole, the bootstrap samples, the answers.
   - Fit of the saturated and the estimated model: SRMR, d_ULS, chi-square, NFI.
   - The bootstrap in full: mean of the samples, bias, plain and bias-corrected intervals for paths, indirect routes, R², f², reliability and AVE.
   - Weights of the items, BIC, pairs as squares (HTMT, correlations, f², total effects).
   - Was the sample enough: power, the number of people that each path needs, and the smallest path this sample can show.
   - The answers to each item: mean, median, range, skewness and kurtosis.
4. **Drawings**: the whole model with its items and loadings, reliability and AVE with their usual limits, R², f², every path with its interval, and where the bootstrap samples fell.

## Decisions

- **The detail rule.** What a reader needs first stays as it was. What only a supervisor or a reviewer asks for is `more` in a report: folded on the screen under "More details", present in the page and in Excel, absent from Word, PDF, slides and the results chapter. It has no table numbers, so the numbers of the handed-in tables do not move.
- **No raw answers in the page.** Other programs put every row of the data and the score of every person in their report. This page is made to be sent, so it holds results only.
- **One file that asks for nothing.** Styles, script and letters are inside, pictures are data, and the page forbids every connection. All text is escaped, and only the one script whose fingerprint the page names may run.
- **Limits are guides.** Usual limits (0.70, 0.50, 0.90, 0.08) are drawn as lines, and a number outside one gets a small ▾ or ▴ that the line under the table explains. Nothing is called good or bad.
- **Drawings stand on white paper in dark colours too**, so that a copied drawing looks the same everywhere.
- **Written by us.** The idea of cards, tabs and a menu is common to reports of statistics programs. No code, text or style was taken from any.

## Compared with another program

The same three models were run in SmartPLS 4 by a person and here. All 645 numbers of the tables that the app already had (paths, loadings, reliability, HTMT, R², f², VIF) were equal in every printed digit. Of 774 numbers in the new tables, only the 69 standard deviations of the items differed. Bootstrap numbers come from other random samples, and differed by at most 0.011. The reasons, and what is left out:

- **SD of the items**: here divided by n − 1, as SPSS does; there by n.
- **d_G** is not printed. It adds nothing to d_ULS and SRMR, and programs do not agree on its logarithm.
- **rho_a** has no bootstrap interval. In samples with weak paths it leaves any sensible range.

## Direction of arrows in files

In Arabic files, a relationship between two English names ("A ← B") was written from the left in Word, Excel and PDF, so the arrow seemed to start at the wrong name. Each name is now a piece of its own in a line that runs from the right, and two short names with their arrow keep to one line.

## Not checked

The page in a real Microsoft Edge on Windows, and with a screen reader. Models with formative axes were not compared with another program's report.

## Checks

`crates/core/tests/web_report_tests.rs`, `pls_shows_what_is_behind_the_model` in `data_analysis_tests.rs`, `src/views/webReport.test.ts`, and `e2e/saved_files.py`, which also opens the page and walks through it.
