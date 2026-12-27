# Thesis Studio

Local-first desktop research workspace (Tauri 2 + React 19 + TypeScript + Vanilla CSS + ECharts + Rust core + metadata-only SQLite) that orchestrates R (its own copy on Windows, or one that is installed) and previously approved statistical scripts.

> **Scientific Contract:** Thesis Studio is **not** a statistics engine, **not** an SPSS clone, and **not** a replacement for R. R remains the sole source of truth for every calculation: registered studies run their own validated scripts, and **Analyse my data** runs R scripts that ship with the app (descriptives, items of each axis, group comparison by averages or ranks, repeated measurements, two categories, correlation, linear regression with questions about it and a test on new people, mediation, moderation, PLS-SEM with an importance map and a comparison of two groups, confirmatory factor analysis and covariance-based SEM, two theories against each other, a cause map, when two people disagree, no difference or not known, signs of careless answers, how the explained part is shared, a turning point, a result with two answers, groups by two columns or with a column held constant, the axes behind a set of items, a check-up of a regression, the agreement of raters and of experts, one question repeated for many results, reliability by halves and omega or from two times, groups before and after, factors in steps, a relationship with something held constant, a known number, questions with several answers, a result with three answers or more, a count, the time until something happens, a sample with weights, the printed numbers of a published study, Cronbach's alpha). Before the analysis, the app itself turns answers into numbers, reverses items, averages each axis and joins two people of one unit, only as the person asked. All development, tests, and screenshots use **fictional synthetic fixtures only**.

## Quick Links
- [Architecture Decision Record (ADR-001)](docs/ADR-001-Architecture.md)
- [Threat Model](docs/THREAT-MODEL.md)
- [UX Specification & Visual System](docs/UX-SPECIFICATION.md)
- [Roadmap & Implementation Ledger](docs/ROADMAP-AND-LEDGER.md)
- [Acceptance Matrix & F–J Depth Matrix](docs/ACCEPTANCE-MATRIX.md)
- [Verification matrix of the analyses](docs/VERIFICATION-MATRIX.md) — what each number was compared with, and what was not tried
- [Files in and out](docs/FILES-IN-AND-OUT.md) — what is kept of a CSV, Excel or SPSS file, what is said, and what is not supported
- [Windows User & Launch Guide](docs/USER-GUIDE-WINDOWS.md)
- [Adapter Authoring Guide](docs/ADAPTER-AUTHORING-GUIDE.md)

## Structure
- `src-tauri/crates/core/` — Pure Rust domain core (`security`, `db`, `runtime` + `renv.lock` Environment Doctor, `gates`, `runner`, `evidence`, `lineage` + 5-column `LineageGraph`, `passport`, `comparison`, `archive`, `report`, `export_docs` [pure-Rust APA 7 `.docx` + printable HTML5], `onboarding` [read-only scanner + manifest generator], `search` [global evidence search], `explainer` [V3 advisory offline EN/AR + opt-in loopback-only local LLM], `adapters/{v38,eduwell,generic}`, `service`).
- `scripts/r_runtime.py`, `scripts/r_runtime.json`, `src-tauri/tauri.with-r.json` — **R inside the installer**: which R and which libraries the Windows installer brings, each file with its SHA-256, and how to choose newer ones ([Windows guide](docs/USER-GUIDE-WINDOWS.md)).
- `scripts/licences.py` — **Licences of the parts by others**: written from the lock files whenever the installer is built, and installed beside the app
- `src-tauri/installer/`, `src-tauri/src/start.rs`, `src-tauri/crates/core/src/runtime.rs`, `src/components/RSetup.tsx`, `e2e/windows/` — **The first day**: the words of the Windows installer (WebView2 is inside it), what a person sees when the window cannot open, finding R, the steps to get it, and a check of the whole journey on a Windows machine without R and WebView2 ([guide and what was tested](docs/USER-GUIDE-WINDOWS.md)).
- `src-tauri/crates/core/src/{dataset,data_analysis}.rs`, `src-tauri/resources/r_bridge/analyze_data.R`, `src/views/DataAnalysisView.tsx` — **My data** and **Analysis**: Excel, CSV and SPSS files are read into memory (`spss_file.rs` also saves the prepared data as `.sav`), R receives coded numbers only, and no rows are stored; the app keeps the place of the file, its column names and your choices, so work can continue after a restart ([plan and limits](docs/plans/2026-12-24-analyse-my-data.md)).
- `src-tauri/crates/core/src/planning.rs`, `src-tauri/resources/r_bridge/planning.R`, `src/views/{PlanView,ScaleLibraryPanel,SampleSizePanel,RehearsalPanel,UseScale}.tsx` — **Before you collect**: a library of scales to reuse in any study, the number of people an analysis needs, and a rehearsal of the study on invented answers, which are never saved or exported ([plan, checks and limits](docs/plans/2026-12-25-before-you-collect.md)).
- `src-tauri/crates/core/src/responses.rs`, `src/views/{ResponsesPanel.tsx,responses.ts}` — **Follow the responses**: each new export of an open questionnaire goes into one file of the person, every response once, beside the number of people needed. The app keeps counts and the place of the file, never answers ([rules and limits](docs/plans/2026-12-25-responses.md)).
- `src-tauri/crates/core/src/{prepare,join,data_check}.rs`, `src/views/{PreparePanel,DataCheckPanel}.tsx` — **Prepare the questionnaire** and **Check the data**: answers in words become numbers, reverse-worded items are reversed, each axis gets a score, axes can be averaged into a total, two people who answered for one unit can share a row, and empty, repeated and odd answers are pointed out. The file is never changed; the steps are kept as choices and replayed when it opens ([plan and limits](docs/plans/2026-12-25-prepare-questionnaire.md)).
- `src-tauri/resources/r_bridge/{logistic,factorial,factors,checkup}.R`, `src/views/classicReport.ts`, `src/views/{ClassicPicker,CheckupPanel}.tsx` — **Logistic regression, two-way analysis of variance and ANCOVA, exploratory factor analysis**, and a check-up under a linear regression that also takes away one person at a time ([plan and limits](docs/plans/2026-12-25-classic-analyses.md)).
- `src-tauri/resources/r_bridge/{steady,mixed_design,blocks,counting}.R`, `src-tauri/crates/core/src/more.rs`, `src/views/more*.ts`, `src/views/MorePicker.tsx`, `src/views/foundAxes.ts` — **six more analyses** (omega and split halves, test-retest, mixed design, hierarchical regression, partial correlation, a known number, questions with several answers) and **axes made from a factor analysis** ([plan and limits](docs/plans/2026-12-25-six-more-analyses.md)).
- `src-tauri/resources/r_bridge/{answers,counts,waiting,weighted}.R`, `src/views/laterReport.ts` — **results of other kinds** (ordinal and multinomial regression, Poisson and negative binomial counts, survival analysis) and **a sample with weights** ([plan, differences from SPSS and limits](docs/plans/2026-12-25-other-results.md)).
- `src-tauri/resources/r_bridge/{test_items,preferences,answer_map,trend_change,clusters,studies}.R`, `src/views/surveyReport.ts`, `src/views/effectForest.ts` — **tests, preferences and studies** (items of a test, rankings and paired choices, correspondence analysis, interrupted time series, clusters with a check that they are real, meta-analysis of typed numbers) and **one picture of every effect** ([plan and limits](docs/plans/2026-12-25-tests-preferences-studies.md)).
- `src-tauri/resources/r_bridge/{raters,outcomes}.R`, `src/views/ratersReport.ts`, `src/views/RatersPicker.tsx` — **Do the raters agree?** (kappa, weighted kappa, Fleiss, Kendall's W, intraclass correlation, content validity) and **many results in one table** with a correction for their number ([plan and limits](docs/plans/2026-12-25-raters-and-outcomes.md)).
- `src-tauri/resources/r_bridge/{extras,published}.R`, `src-tauri/crates/core/src/published.rs`, `src/views/{sixReport,publishedNumbers}.ts`, `src/views/{SignsPanel,PublishedPanel}.tsx` — **Six more questions**: two people or two measurements that disagree, a difference that is too small to matter, careless answers (pointed out, never deleted), the share of each factor, a turning point, and a study known only from its printed tables ([plan and limits](docs/plans/2026-12-25-six-questions.md)).
- `src-tauri/crates/core/src/output_file.rs`, `src/views/{outputs,useOutputs}.ts`, `src/views/OutputsView.tsx` — **Output**: every finished result in one list, saved to and opened from a `.tsout` file (versioned JSON with full-precision numbers and no data rows). Each analysis also keeps what made it: the place of the file, the preparation and the choices.
- `src-tauri/crates/core/src/export_html.rs`, `src-tauri/resources/web_report/`, `src-tauri/resources/r_bridge/{pls_detail,pls_printout,pls_predict,sem_printout}.R`, `src/views/{plsDetailReport,plsPredictReport,plsPrintout,semPrintout,printer,reportParts}.ts`, `src/components/{DetailFigures,WholeModelDiagram}.tsx` — **The report page**: any result, or the whole list, as one HTML file with a menu, tabs and search, which asks the internet for nothing; and **the full tables of PLS-SEM** (fit, bootstrap in full, power, answers to each item, prediction of new people by PLSpredict and CVPAT) with their drawings, and, on the page only, the scores, residuals, data and settings behind them, for PLS-SEM, CB-SEM and CFA ([decisions, comparison and limits](docs/plans/2026-12-25-web-report.md)). Its letters are IBM Plex Sans Arabic, under the SIL Open Font License beside them.
- `src-tauri/crates/core/src/{spv_file,spss_trial}.rs`, `src-tauri/resources/checks/trial.{json,csv}`, `src/views/spssTrial.ts`, `src/components/{SpssTrial,SpssOutputBody}.tsx` — **Files of SPSS**: output files (`.spv`) open in the output list without SPSS, and the page of number checks makes one file of commands with invented people, to run in the person's own SPSS and compare number by number ([plan and limits](docs/plans/2026-12-25-spss-files.md)).
- `src/keep.ts`, `src/views/{useTheses,useClosing}.ts`, `src-tauri/src/closing.rs` — **Work that is not lost**: every change is written within two seconds and once more before the window closes, a thesis whose place is gone gets another one, and the page says so when nothing can be kept. `e2e/keep_work.py` goes through each case.
- `src/views/{repeat,useRepeat,compareResults}.ts`, `src/views/RepeatPanel.tsx` — **Repeat on another file**: runs the kept analyses again on the same or another data file, suggests matches for renamed columns, stops when the same question cannot be asked, and shows old and new numbers side by side.
- `src-tauri/crates/core/src/r_code.rs`, `src-tauri/resources/r_code/`, `src/views/RCodePanel.tsx` — **R code**: any result of the menus as an R script that runs without the app, with its data beside it. The app runs the script and compares every number before handing it over ([plan and limits](docs/plans/2026-12-25-r-code.md)). `evidence_pack.rs` and `src/views/evidencePack.ts` put all of them in one ZIP for a supervisor.
- `src/views/{planRecord,plansNow,engineRules}.ts`, `src/views/PlanRecordPanel.tsx`, `src/components/PlanMark.tsx` — **The locked plan**: an approved plan is kept with its time and fingerprint before its first analysis runs, and every result says whether it is as planned, what differs, or that it is exploratory. Results of older calculation rules are marked ([rules and limits](docs/plans/2026-12-27-locked-plan.md)).
- `src/views/{history,useHistory}.ts`, `src/views/HistoryPanel.tsx` — **Go back in time**: every opened file, preparation change and run is kept with its time and an optional reason (the last 500, choices only). Returning to a step adds a step and removes none.
- `src-tauri/crates/core/src/thesis_file.rs`, `src/views/{thesisNumbers,thesisCheck,useThesis}.ts`, `src/views/ThesisView.tsx` — **Check the numbers in my thesis**: reads the tables of a `.docx` (never changes it) and compares each number with the saved results. `thesisUpdate.ts` picks the numbers that changed after an analysis was repeated, and writes them into a **new copy** of the file. `thesis{Sentences,Verdicts,Wording}.ts` compare what the text says: decisions, sample, tests, words of cause and statistics. `numbersInText.ts` ties each number in a sentence (`equations.ts`) to its row and column in the results (`numberPlaces.ts`), so that a right number beside another variable is found; `reportWords.ts` holds the words with which a thesis reports a result, and the words for people and places; any other word may be a variable that no result knows, and then the number stays "could not be checked".
- `src/views/{viva,vivaReport}.ts`, `src/views/VivaView.tsx` — **Viva room**: questions that a committee may ask, made by fixed rules from the saved results, each with its numbers. Plan: `docs/plans/2026-12-25-viva-room.md`.
- `src-tauri/resources/r_bridge/{must_have,recipes,choices,joint_model}.R`, `src/views/strongerReport.ts`, `src/views/choiceQuestions.ts` — **must-haves** (necessary condition analysis), **recipes** (fsQCA), **how people choose** (choice experiment, with a tool that makes its questions) and **a model tested on published correlation tables** ([plan and limits](docs/plans/2026-12-25-stronger-analyses.md)).
- `src/views/{papers,methodReport,referencesReport,definitionsReport,plainReport,slides}.ts`, `src/views/PapersView.tsx` — **Papers of the thesis**: the method, a published source for each test (`references.ts`, checked by hand), the table of definitions, the results in plain words, and slides for the defence (`export_pptx.rs`). Fixed rules, from the saved results. A new analysis needs its source in `references.ts` and its place in `chooser.ts`. Plan: `docs/plans/2026-12-25-around-the-analysis.md`.
- `src-tauri/crates/core/src/comments_file.rs`, `src/views/{comments,commentsReport}.ts`, `src/views/CommentsView.tsx` — **The supervisor's comments**: every comment in a `.docx` becomes a task with a reply, a state and links to saved results; a newer file adds only what is new; the table of comments and replies goes to Word. The file is only read ([plan and limits](docs/plans/2026-12-25-comments-and-studies.md)).
- `src/views/{commentReading,commentReply}.ts`, `src/views/CommentChanges.tsx` — **From a comment to its reply**: the assistant reads all open comments in one request, each comment gets its own list of changes to approve, and after the change it is linked to its result with a reply made of the chapter's sentences and R's numbers ([plan](docs/plans/2026-12-26-a-comment-to-its-reply.md)).
- `src/views/{priorStudies,priorReport}.ts`, `src/views/PriorStudiesView.tsx` — **Earlier studies**: which studies agree with a saved result and which differ, by fixed rules, and whether two effect sizes really differ (calculated by R). The reasons stay for the person to write (same plan).
- `src-tauri/crates/core/src/versions.rs`, `src/views/{versions.ts,VersionsView.tsx}` — **What changed in the data**: people, columns and answers that differ between two files, and the saved results that they touch.
- `src/views/chooser.ts`, `src/components/Chooser.tsx` — plain questions that lead to an analysis. They fill in the choice and never run anything.
- `src-tauri/resources/r_bridge/{mixed,missing,profiles}.R`, `src/views/{FurtherPicker.tsx,furtherReport.ts}` — people inside places (multilevel), change over three or more times, regression with missing answers (multiple imputation) and hidden groups (latent profiles), in our own base R ([plan, comparisons and limits](docs/plans/2026-12-25-places-change-gaps-groups.md)).
- `src-tauri/resources/r_bridge/fairness.R`, `src/views/fairReport.ts` — **Is the comparison fair?** Whether a questionnaire measures the same in every group (measurement invariance), and which items differ ([plan, comparisons and limits](docs/plans/2026-12-25-fair-comparison.md)).
- `src-tauri/crates/core/src/themes.rs`, `src/views/{OpenAnswersPanel.tsx,openAnswers.ts}`, `r_bridge/readers.R` — written answers read by hand into columns, and how far two people agree (Cohen's kappa) ([plan, comparisons and limits](docs/plans/2026-12-25-open-answers.md)).
- `src-tauri/crates/ai/` — **Optional AI assistant**, off until a person turns it on and adds their own key ([design](docs/superpowers/specs/2026-12-24-optional-ai-assistant-design.md)). It proposes analyses from a request or from hypotheses, explains a result, drafts a paragraph, answers from saved results, checks a chapter, plays the examiner, and groups written answers ([second wave](docs/plans/2026-12-25-assistant-second-wave.md)). It never calculates, nothing runs without approval, its requests have no place for data rows, and `core` does not depend on it.
- `src-tauri/crates/link/` — **The app inside Claude**, off until a person turns it on. Writes an extension for the Claude desktop app and answers its questions about columns and saved results. Claude can propose analyses; the person approves them in the app.
- `src-tauri/resources/r_bridge/shake.R`, `src/views/{ShakePanel.tsx,shakeReport.ts}` — **Does the result hold with other choices?**: the main analysis beside every other defensible choice, after its reason is written ([plan](docs/plans/2026-12-25-shake-the-result.md)).
- **R scripts** (`core/src/r_jobs.rs`, `src/views/ScriptsView.tsx`): the person writes or opens an R script, runs it on the open file, and installs or updates R libraries from CRAN ([plan](docs/plans/2026-12-25-r-scripts.md)). Separate from the menu analyses, which never run the person's code.
- `src-tauri/` — Tauri 2 desktop binary with minimal permissions (`core:default`, `dialog:allow-open`, `dialog:allow-save`), static audited `resources/r_bridge/invoke_approved.R` (incl. validated `custom_r_entrypoint`), and the dev/E2E-only `crates/preview_bridge/` server, which is not part of the installer.
- `src/` — Unified 5-area bilingual (EN/AR RTL) React frontend with Archival Monograph design tokens, ECharts visual intelligence (Forest, Fit, Reliability, Diagnostics, Comparison Sensitivity, and interactive 5-column Lineage Graph with SVG/3× PNG export and mandatory tabular toggles), Onboarding Manifest Wizard, Quick Evidence Search, Environment Doctor, Academic Export Bundle + Printable Preview, and Advisory Explainer.
- `fixtures/v38_fictional/`, `fixtures/eduwell_fictional/`, & `fixtures/custom_study_fictional/` — Clearly fictional synthetic study fixtures with SHA256 manifests and synthetic `renv.lock` files.
- `scripts/generate_manifest.py` — Standalone Python stdlib CLI for generating read-only SHA256 `manifest.json` files locally.
- `.github/workflows/` — the checks on Ubuntu and Windows. A pull request runs those that its files need, by the rules in `.github/scripts/what_to_check.py`; `main` and every night run all of them. Three answers, `CI passed`, `Numbers and pages passed` and `Windows installer passed`, say whether everything that the change needed has passed, and are made to be required before a merge. A pull request that gets another base needs a new commit, because its checks do not start again by themselves.
- `src-tauri/resources/checks/checks.json` — every number on the **How we checked the numbers** page, with its source. The Rust tests, the page and the check on the user's computer all read this file.
- `src-tauri/resources/sample/` — the fictional sample questionnaire, made by `scripts/make_sample_questionnaire.py`.
- `e2e/verify_ui.py` — Playwright E2E, `.docx` XML validation, and visual screenshot inspection suite (runs against isolated sandbox copies).

## Quality Commands
```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
cargo fmt --all --manifest-path src-tauri/Cargo.toml -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --workspace --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --workspace
python3 scripts/generate_manifest.py --help
python3 e2e/verify_ui.py
python3 e2e/run_all.py --small  # the browser scripts of pull requests that change the app; without --small all of them, as every night
python3 e2e/first_journey.py  # needs R and openpyxl; a computer without R: the steps, R arriving, an Excel file, the result
node e2e/windows/on_linux.cjs  # needs R, openpyxl and python-docx; the steps of the Windows journey in a browser, before a round of 40 minutes on GitHub
python3 e2e/ai_assistant.py   # needs R; uses a pretend model
python3 e2e/ai_abilities.py   # needs R and Node; the other abilities, and the extension for Claude
python3 e2e/column_look.py  # one look at a column, or at two, before an analysis, on a small and a large file
python3 e2e/data_analysis.py  # needs R; sample, file preview, automatic updates, restart, number checks
python3 e2e/models.py  # needs R; mediation, moderation, PLS-SEM and CB-SEM, their drawings, saved choices
python3 e2e/axes_of_axes.py  # needs R; a PLS-SEM axis made of other axes: picking it, its drawing and tables
python3 e2e/method_bias.py  # needs R; common-method bias: the form without arrows, the warning, an item turned the other way
python3 e2e/manova.py  # needs R; MANOVA: the sample's question, a second grouping, something held constant
python3 e2e/moderated_mediation.py  # needs R; mediation that changes with a moderator: picking it, its drawing and tables
python3 e2e/pls_moderator.py  # needs R; a PLS-SEM axis that changes an arrow: picking it, its drawing and tables
python3 e2e/theories.py  # needs R; two theories, about groups and about factors
python3 e2e/six_questions.py  # needs R; two people, limits, careless answers, shares, turning points, published studies
python3 e2e/classic_analyses.py  # needs R; two answers, two groupings, axes behind items, check-up of a regression
python3 e2e/raters_outcomes.py  # needs R; agreement of raters and experts, many results in one table
python3 e2e/more_analyses.py    # needs R; six more analyses, and axes made from a factor analysis
python3 e2e/other_results.py    # needs R; several answers, counts, waiting times, a weighted sample
python3 e2e/further.py  # needs R; people inside places, change over time, missing answers, hidden groups
python3 e2e/open_answers.py  # needs R; written answers read by hand, a second reader, counts, a repeat
python3 e2e/fairness.py  # needs R; the same questionnaire in two groups, one item that differs, a restart
python3 e2e/ask.py     # needs R; questions about a regression
python3 e2e/prediction.py  # needs R; how well a regression predicts new people
python3 e2e/cause_map.py  # needs R; drawing a cause map and its answer
python3 e2e/command_screens.py  # needs R; a screen for any R command
python3 e2e/outputs.py  # needs R; the output list, saved files, Word and Excel
python3 e2e/saved_files.py  # needs R; the same results in Word, Excel, PDF and the report page, with their drawings, in every look
python3 e2e/spss_files.py  # needs R; the comparison with SPSS, and old SPSS output files in the list, Word and Excel
python3 e2e/files_as_written.py  # needs R; codes with zeros, dates, merged cells and labels: what the page says, and the file for SPSS
python3 e2e/thesis_whole.py  # needs R and python-docx; the text of an invented thesis beside its results, without a fault and with planted ones
python3 e2e/own_chapter.py  # needs R and python-docx; the chapter that the app writes from the ready example, checked by the app itself
python3 e2e/pack_rehearsal.py  # needs R; the evidence pack as a supervisor uses it: unpacked, checked and run without the app
python3 e2e/locked_plan.py     # needs R; the locked plan, what differs from it, the file on another computer, and a file of an older version
python3 e2e/r_code.py     # needs R; the R code of every kind of result (also: r_code.py every_kind)
python3 e2e/shake.py     # needs R; the main analysis beside every other defensible choice
python3 e2e/thesis.py  # needs R; an invented thesis against saved results
python3 e2e/group_tests.py  # needs R; rank, paired and category tests
python3 e2e/planning.py  # needs R; saved scales, sample sizes, rehearsal on invented answers
python3 e2e/responses.py  # needs openpyxl; exports of an open questionnaire gathered in one file
python3 e2e/looks.py  # needs R; the four looks of tables hold the same numbers
python3 e2e/chapter.py  # needs R; the results chapter from the hypotheses
python3 e2e/living_thesis.py  # needs R; a new copy of an invented thesis with updated numbers
python3 e2e/viva.py  # needs R; committee questions from saved results
python3 e2e/around.py  # needs R, python-docx and python-pptx; question tree, papers of the thesis, two versions of the data, large text
python3 e2e/comments_studies.py  # needs R and python-docx 1.2; a Word file with comments, replies, earlier studies, sizes compared by R
python3 e2e/comments_to_replies.py  # needs R and python-docx 1.2; uses a pretend model; from the comments of a Word file to the changes, the replies and the way back
python3 e2e/repeat.py files  # needs R; the output list on another data file
python3 e2e/repeat.py every_kind  # needs R; every ready example again, with the same numbers
python3 e2e/prepare_questionnaire.py  # needs R; data check, words to numbers, reversed items, axis scores, totals, two people in one row and their difference, people left out
python3 scripts/reference_values.py  # needs numpy and scipy; recalculates the Python values of checks.json
```

## License
Apache License 2.0 (see [LICENSE](LICENSE)).
