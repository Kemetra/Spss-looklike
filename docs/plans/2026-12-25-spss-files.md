# Files of SPSS: a comparison with the person's own SPSS, and old output files

## What it is for

1. **Compare with your own SPSS.** The numbers page shows published answers of SPSS, but most analyses of the app have none. A person who has SPSS can now test 43 analyses and 321 numbers with one run.
2. **Open an SPSS output file.** `.spv` files open in the output list without SPSS, and go to Word and Excel.

## The comparison

- `trial.csv` holds 160 invented people, made by `scripts/make_spss_trial.py` (fixed seed). `trial.json` holds, for each question, the choices of the app, the commands of SPSS, and which numbers to compare.
- The app writes one `.sps` file with the people inside, so no path has to be right on the other computer. It is plain ASCII, and suits SPSS 20 and later. `ECHO "TS-CHECK name"` stands before each question, so its tables are found again in the output.
- The saved `.spv` keeps every digit. Each number of ours is looked for in the tables of the same question:
  - **Agrees**: an equal number is there (six digits; three where both programs search step by step for the best answer).
  - **Differs**: the one cell with the expected names holds another number.
  - **Not found**: the place was not recognised. The nearest number is shown, and nothing is claimed.
- A question without tables is listed by name, because SPSS lacks a module or did not know the command.
- The app calculates its side at that moment, on the same computer.

To change the trial: the people and the commands of an output that somebody saved earlier must stay the same, or old outputs would seem to differ.

## Reading `.spv`

Written from the description of the format in the manual of PSPP; no code was taken. Read-only.

- Shown: headings, texts, commands (folded), tables with footnotes and captions, one table for each layer. Empty rows and columns are left out, as SPSS does. Numbers look as SPSS writes them, and the full number goes to Excel.
- Named in their place, not shown: charts, tables in the older XML form, models, damaged tables.
- Refused with a reason: `.spo` (before version 16), files with a password, damaged or very large files.
- Dates are always written as 30-Nov-2024, whatever their format in SPSS was.
- The notes that SPSS hides are left out.

## Checked

- The reader against `pspp-output` on real files of SPSS 20: every displayed number was the same. Those files are private and not in the repository.
- The fixtures in `src-tauri/crates/core/tests/spv/` were made by PSPP from our own data. A table cut or changed at many places never stops the app.
- The commands ran in PSPP where it knows them, about half of the questions. Every number there that PSPP can show agreed with the app, except one: the standard error of kappa, where a separate calculation in Python (Fleiss, Cohen and Everitt, 1969) gives the app's number.

## Not checked

- The commands have **not run in SPSS itself** yet. PSPP lacks UNIANOVA, repeated measures, PLUM, NOMREG, GENLIN, KM, COXREG, CORRESPONDENCE, MIXED and some options, so mistakes there would show only in SPSS.
- Output files of other versions than 20, and files with charts from SPSS.
