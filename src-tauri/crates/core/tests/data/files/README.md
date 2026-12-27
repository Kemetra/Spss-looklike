# Made-up files that hold everything a data file can say

Read by `faithful_files_tests.rs` and `e2e/files_as_written.py`. What is kept of them is in [Files in and out](../../../../../../docs/FILES-IN-AND-OUT.md).

| File | What is in it | Made by |
|---|---|---|
| `study.sav` | Labels, missing codes, formats, roles, a weight, notes, a set of answers, Arabic | `pspp study.sps` (PSPP 2.0.0) |
| `tables.xlsx` | Codes with zeros, a card number, days, times, thousandths of a second, lengths of time, percent, money, merged cells, `NA` | `python3 tables.py` (openpyxl) |
| `tables.xls`, `tables.ods` | The same | `soffice --headless --convert-to xls tables.xlsx`, and `ods` (LibreOffice 24.2) |

A new file has another time inside it. The tests look at what the files say, not at their bytes.

## Compare in SPSS: NOT RUN

Nobody who worked on this had SPSS. A person who has it can do it in five minutes:

1. Open `study.sav` in the app, go to **My data** and press **Save the data for SPSS**. Save it in this folder as `study_from_app.sav`. Do the same with `tables.xlsx`, as `tables_from_app.sav`.
2. Open `compare_in_spss.sps` in SPSS, write the place of this folder in its `CD` line, and run all of it.
3. Right is: the comparison finds no case and no property that differs; and the table from Excel has `001` to `006` in its first column, days and times as days and times, and the Arabic words.

Please send what differs together with the version of SPSS.

## The same with PSPP, which is free

Without the lines of `COMPARE DATASETS`, which PSPP does not know:

```bash
for f in study study_from_app; do
  printf "GET FILE='%s.sav'.\nDISPLAY DICTIONARY.\nDISPLAY DOCUMENTS.\nMRSETS /DISPLAY NAME=ALL.\nSHOW WEIGHT.\nLIST.\n" $f > $f.look.sps
  pspp -o $f.txt $f.look.sps
done
diff study.txt study_from_app.txt && echo same
```

On 2026-12-27 it said `same`.
