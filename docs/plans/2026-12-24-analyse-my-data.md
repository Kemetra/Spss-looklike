# Analyse my data: implementation plan

**Goal:** Open an Excel, CSV or SPSS file, choose an analysis from a menu, read the result, and save it to Word, without writing R.

**Architecture:** Rust reads the file into memory and hands R a numbers-only CSV whose columns are named `V1..Vn`. One R script, embedded in the binary, computes every statistic and writes long-format results. Rust puts the real names back; React translates and displays.

**Tech stack:** existing Tauri/React/Rust core, plus `calamine` (Excel) and `encoding_rs` (Arabic CSV files). R uses only packages that ship with R (`stats`, `foreign`).

## What changes in the product contract
The README says the app is not a statistics engine. That stays true: R computes everything. What is new is that the app ships its own R script, so a study no longer needs pre-approved scripts for common analyses. Registered studies, gates and passports are untouched, and these quick results are not added to them.

## Constraints
- Raw data is never copied into app storage. It lives in memory; the files R needs go to a temporary folder that is deleted after each run, also on failure.
- The source file is never written to.
- Column names, group names and file paths never reach R, so Arabic text and odd characters cannot break or inject into it.
- Limits: 100 MB, 200,000 rows, 1,000 columns. R runs time out after 120 seconds.
- Every text exists in Arabic and English. Errors are codes that the screen translates.

## Analyses
| Id | Inputs | Output |
|---|---|---|
| `descriptives` | 1+ columns | n, missing, mean, SD, min, median, max; frequencies for text, labelled or few-valued columns |
| `compare_groups` | numeric outcome, group column | 2 groups: Welch t first, Student t below, Cohen's d with CI. 3+: Welch ANOVA and Games-Howell first, classic ANOVA, Tukey and eta squared below. Levene is shown but never picks the test |
| `correlation` | 2+ numeric, Pearson or Spearman | r with CI, p, Holm-adjusted p for 3+ columns, n per pair |
| `regression` | numeric outcome, 1+ predictors | R², ANOVA, B, SE, beta, t, p, CI, VIF; text predictors become dummies |
| `reliability` | 2+ numeric items | Cronbach's alpha with CI, corrected item-total correlation, alpha if item deleted |

The statistics council of this project reviewed these choices on 2026-12-24.

Numbers that may be codes are never reinterpreted silently: the screen asks whether a labelled or few-valued column is a category or a quantity, and points out isolated values such as 99 or 999.

## Review focus
1. A Windows-1256 or semicolon CSV from Arabic Excel opens with readable names.
2. A numeric column with a few text cells is explained, not silently treated as text.
3. Duplicate or blank column headings still give distinct, selectable columns.
4. Constant columns, one-group comparisons and tiny groups give a plain message, not an R error.
5. A reverse-worded questionnaire item is pointed out.

## Tasks
- [ ] **1. Read files** `core/src/dataset.rs`: `load_table_file(path, sheet) -> Dataset`. Tests cover review focus 1 to 3, Arabic digits, and an `.xlsx`.
- [ ] **2. Compute** `src-tauri/resources/r_bridge/analyze_data.R` and `core/src/data_analysis.rs`: `import_sav`, `run_analysis(dataset, request, rscript) -> AnalysisResult`. Tests compare with published values for R's `sleep`, `PlantGrowth`, `cars` and `attitude` data, and cover 4 and 5.
- [ ] **3. Word** `export_docs.rs`: split packaging out as `package_docx(body)`, add `simple_docx(doc)`. Test that the XML is well formed and right-to-left in Arabic.
- [ ] **4. Wire up** `AppService::{open_dataset, run_data_analysis, export_analysis_docx}`, the Tauri commands (off the main thread) and `preview_bridge`.
- [ ] **5. Screen** `src/views/DataAnalysisView.tsx`, `src/i18n/dataAnalysis.ts`, `src/styles/data-analysis.css`, one navigation entry. Built on the redesign branch's frame.
- [ ] **6. Check** the whole path in a browser in both languages, and independently recompute the numbers outside R.

Not in this version: checking data before analysis, suggesting an analysis, recoding questionnaires, paired t-test, chi-square, `.zsav`.
