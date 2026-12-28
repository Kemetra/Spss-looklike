# Files in and out: what is kept, what is said, what is not supported

What happens to each part of a data file when the app opens it and when it saves the data for SPSS. Every line has one of three answers:

- **Kept**: the same after opening, or the same in the saved file.
- **Said**: read or saved in another way, and the page says so with the name of the column and an example. For empty cells, merged cells and missing codes it also says how many cells there are. Where data are lost, every column is named; of the other changes, the first three and how many more there are. The page says so beside the first rows of a new file, when it shows them, and in one line under the data for as long as they are open. Codes that stay as they are stand in **Check the data** instead. When something is lost, a new file waits for the person before it is used.
- **Not supported**: left out or read in a fixed way, and written here.

The person's own file is never changed. Everything below was tried on made-up files on 2026-12-27.

## Opening CSV and Excel

`.csv`, `.tsv`, `.txt`, the same inside a `.zip`, `.xlsx`, `.xlsm`, `.xlsb`, `.xls` and `.ods`. No `.xlsb` file was tried, because no program here writes one: what is said of it comes from its reader, which gives the same cells as for `.xlsx`.

| Part of the file | Answer | What happens |
|---|---|---|
| Arabic, and other letters | Kept | CSV in UTF-8, UTF-16 and the older Windows letters. When the letters look wrong the page offers another way to read them |
| Codes such as `007` or `01001234567` | Kept, and said | A column of codes stays text: at least one cell has three characters or more and begins with a zero, and all cells are equally long or half of them are such codes. One negative answer for "unknown", such as `-99`, may stand among codes of one length. A column with decimals is never one of codes. **Check the data** turns it into numbers when the person says so |
| Telephone numbers with a plus, `+201001234567` | Kept, and said, when half of the column is like that | Otherwise read as numbers, without the plus |
| Other numbers with a zero before them (`05` among `12`, `-05`, `05.5`) | Said | Read as numbers: 5, -5, 5.5 |
| Long numbers, more than 15 digits | Kept, and said, when most of the column is like that or all are equally long | Otherwise read as numbers, and the page says that the last digits are not right. The same is said of negative numbers and of numbers with commas between the thousands. In Excel itself a number has only 15 digits, so such a code has to be text there |
| Long numbers in Excel | Said | Excel writes zeros after the fifteenth digit, and the page says that the last digits are not right. The same for longer numbers that another program wrote into an Excel file |
| Numbers that were shortened in a CSV (`2.98E+13` by Excel, `2.98010112345679E+017` by LibreOffice, R or Python) | Said | The last digits are not in the file. The page says how to save it again |
| `1E2` | Kept, and said, among codes | Among numbers it is read as 100, and the page says so |
| Decimals | Kept | As many digits as a number holds, 15 to 17. Those after them are left out without a word. The page shows ten decimals at most; the analyses use the whole number |
| A comma in numbers (`60,5`) | Said | Asked, or read and said |
| Days | Kept | As 2024-03-25 |
| A time beside a day, and a time alone | Kept | As 2024-03-25 10:30:15 and 10:30:15, the same from all kinds of Excel files, with thousandths of a second (00:00:01.234) when there are any |
| Lengths of time (`30:10:10`) | Said in `.xlsx`, `.xlsm`, `.xlsb` and `.xls` | Read as days, because Excel holds them so. From `.ods` they come as text, `30:10:10` |
| Percent, money and other looks of a number | Not supported | The number itself: 35% is 0.35. `0001` that is only a look of the number 1 is 1 |
| `NA`, `N/A`, `#N/A`, `NaN`, `.`, `#NULL!`, and `null` among numbers | Said | An empty cell. A single dot is an empty cell without a word |
| Codes for "no answer" such as 99 | Said | Never guessed: they are pointed out, and the person decides |
| Merged cells with a value | Said in `.xlsx`, `.xlsm` and `.xls` | Only the first cell has the value, and the others are empty. The page names the cells as Excel does, also when the table was turned on its side. **Not supported** in `.xlsb` and `.ods`: they are read in the same way, and nothing is said |
| Formulas | Kept | Their results. A formula that failed or was never calculated is said |
| Rows with a sum below the table | Said | Pointed out, and left out unless the person says otherwise |
| Hidden rows | Said in `.xlsx` and `.xlsm` | Read like the others, and pointed out. **Not supported** in `.xls`, `.xlsb` and `.ods`: read, and nothing is said |
| Hidden columns | Not supported | Read like the others, and nothing is said |
| Labels of variables and of values, kind of measurement, weights | Not supported | These files have none. The app has its own names of answers and questions |
| TRUE and FALSE | Kept | As words |
| Spaces at the ends of a text; rows without a single filled cell | Not supported | Left out |
| Colours, notes, pictures, other sheets | Not supported | Left out. The page asks which sheet |

## Opening SPSS files, and saving them again

`.sav` and `.zsav`. The two last columns say what is in the file that **Save the data for SPSS** makes from an SPSS file.

| Part of the file | Opened | Saved again |
|---|---|---|
| Names of variables | Kept | Kept, also the ones with Arabic letters. A new column gets its own name when SPSS allows it |
| Labels of variables | Kept, as the question | Kept. A meaning and a unit that the person wrote in **Definitions** stand there, and in a row of two people which of them it is about. **Said** when one has more than 255 bytes and is cut |
| Labels of values | Kept. Labels of 1.5 and other decimals are **said**: the app shows the number | Kept. **Said** when one is longer than 120 bytes and is cut |
| Codes that differ only by a space before them (` 1` and `1`) | Kept as two answers when one of them has a label or is declared as missing. Otherwise the space is left out | The same |
| Two codes with one label (N and S, or 1 and 2, are both "Other") | **Said**: the code stands beside it, "Other (N)" or "Other (1)". A code that is declared as missing takes no part | Kept as two codes with one label |
| Codes behind words (N for "North", or a for "2019") | The app shows the label, as words | Kept: the codes and their labels |
| Codes declared as missing: single ones, a range, text | **Said**: empty cells | Kept, the declaration and the codes in the cells, also beside long texts and in a column where nobody answered. What the person marked as "no answer" is added. **Said** when there are more than SPSS can hold, or when a code has more than 8 bytes, as an Arabic code of an old file can have now: its cells are empty |
| System-missing cells | Kept, empty | Kept |
| Text that holds only numbers | **Said**: read as numbers, unless they are codes such as `007`, or `09` with a label or declared as missing beside `9` | Numbers, when they were read as numbers, with the labels of whole numbers. **Said** when a label or a missing code is no such number and is left out |
| Numbers | Kept. SPSS holds 15 digits | Kept to the last digit |
| Kind of measurement, role, width, alignment, attributes of variables | Not shown | Kept |
| Formats of numbers (dollar, percent, decimals) | Not shown | Kept. A format for writing (WRITE FORMATS) that differs from the one for showing is not supported: it becomes the same |
| Days, times and lengths of time | Kept, as 2024-03-25 10:30:15, to a hundred thousandth of a second. A time that SPSS holds behind a day and does not show is shown. A number that is no day, such as 99, is shown as that number | Kept, with their format and every digit. Columns of CSV and Excel become days and times of SPSS when all their cells are written as 2024-03-25, 2024-03-25 10:30, 2024-03-25 10:30:15 or 10:30:15. In other ways they stay text |
| Codes declared as missing in a column of days or times | **Said**: empty cells | Kept |
| WKDAY and MONTH | Not supported: numbers from 1 | Kept |
| Weight | **Said**: the app counts each row once | Kept, and **said**, because SPSS will count by it again. A weight of 1 for everybody makes no difference, so nothing is said. Left out, and **said**, when two people were joined in one row or the column is not there any more |
| Rows in which every cell is empty or declared as missing | Not supported: left out | Not there |
| Questions with several answers (MRSETS) | Not shown | Kept. **Said** when one of their columns is not there any more |
| Label of the file, notes (DOCUMENT) | Not shown | Kept. An Arabic label of the file from an old SPSS file is cut to 64 bytes, because its letters need more room now |
| Attributes of the file (DATAFILE ATTRIBUTE) | Not supported: the reader does not give them | Lost |
| Old files with Arabic letters of Windows | Kept, and asked | Saved in UTF-8 |
| `.por`, files with a password | Refused, with what to do | |

When the data was prepared before saving, its new columns, the people who were left out and the pairs of people are in the file as the page shows them. A column whose answers were mended in **Check the data** is saved as it is now. When the codes or labels that the file had for it are not all in the new file, the page says so with the name of the column.

A file for two measurements (**The same people in another measurement**) carries the labels of questions and answers only. What is read in another way of each file is named under that file, where the measurements are chosen.

## Output of SPSS (`.spv`)

Opened to read, never written. Each table that is shown is equal to what PSPP reads from the same file. What is named and not shown is in [the plan of SPSS files](plans/2026-12-25-spss-files.md).

## Other files that the app writes

| File | Numbers |
|---|---|
| Data beside an R script (`data.csv`) | Every digit. The app runs the script and compares its numbers before it hands it over |
| Tables in Excel | The whole number in the cell, shown with the decimals of the thesis |
| The file of all responses | What each export said, as text, with codes as they stand |
| A thesis (`.tsout`) | Never the rows of the data, only the place of the file and how it is read. What a script printed is kept as it is |
| A study for another computer (`.tsmove`) | The thesis, and the data files that the person chose, byte by byte. Each is compared with its fingerprint when it is opened ([what is in it](plans/2026-12-27-study-on-another-computer.md)) |
| The empty sheet for the answers of a study (`.xlsx`, `.csv`) | Only codes that the app counted, as text, and the names of the columns. Excel offers the known answers as a list. It is never written over a table that holds answers |
| The meaning of its columns (`.json`) | Questions, answers with their numbers, scales. No answers of people and no places of files |

A filled sheet is read like any other table, in the words that stand in its cells. What does not fit its study is **said** with rows and columns, and nothing is changed: missing, unknown and doubled columns, unknown answers, numbers beside words, codes that stand twice or differ only in writing, pairs that are not whole, formulas without a result and merged cells. Hidden rows count like the others, and nothing is said. A file of meanings is refused when it is damaged, newer than the app, or contradicts itself ([rules](plans/2026-12-28-answer-sheet.md)).

## Large files

The limits are 100 MB, 200,000 rows, 1,000 columns and 5 million cells. Three made-up files near these limits, each with codes, times and Arabic answers, were opened with the version before and with this one, on Linux:

| File | Before | Now, work from before | Now, a new file |
|---|---|---|---|
| CSV, 150,000 rows and 33 columns, 22 MB | 2.4 s, 398 MB | 2.6 s, 403 MB | 2.7 s, 431 MB |
| Excel, 25,000 rows and 40 columns, 5 MB | 1.0 s, 97 MB | 1.1 s, 98 MB | 1.2 s, 97 MB |
| SPSS, 150,000 rows and 33 columns, 42 MB | 4.2 s, 475 MB | 4.4 s, 482 MB | 4.5 s, 496 MB |

Each is the time to open and the most memory that was in use. As work from before, every number, word and label is the same as in the version before. The SPSS file was saved again in 0.8 s.

## Work from before

How a file is read is kept with the work. Work that an earlier version saved reads its file as it did, so that no number changes by itself. What is read in another way is named under the data there too, also what only the old way leaves out: the time beside a day, the time that SPSS holds behind one, two codes in letters with one name that count as one answer, and two numbers with one name that nothing tells apart. Earlier versions showed some days of SPSS before 1970 as the day after, and a missing code among days as a day in 1582; such columns are named as well. When such data are saved for SPSS, the page names the columns whose codes or labels do not come back. Two codes that differ only by a space before them count as one there, on the page and in the saved file. That is **not said**, except on saving when both have a label. The new way holds for files that are opened from now on, and for one that is read again as a new file.

## How this was checked

| With | What | Result |
|---|---|---|
| `faithful_files_tests.rs` | Most of the lines above that say "Kept" or "Said", on made-up tables and on the files in [`tests/data/files`](../src-tauri/crates/core/tests/data/files/README.md) | PASS |
| `table_file_tests.rs`, `old_sav_tests.rs`, `hard_files_tests.rs`, `harmful_files_tests.rs` | Letters, commas, headings, old Arabic SPSS files, damaged and harmful files | PASS |
| The version before and this one, side by side | 1,620 made-up CSV and SPSS files with codes, times, labels and missing codes in every mix, read as work from before | The same rows, cells, labels and counts |
| `pyreadstat` 1.3.9 (ReadStat) | 2,000 made-up columns of codes in letters, with spaces and zeros before them, labels and missing codes in every mix, before and after saving | Each person has the same code with the same label, and is missing or not as before, or the page says so |
| `pyreadstat` 1.3.9 (ReadStat) | 718 of these SPSS files before and after saving, read as new files: cells, labels, missing codes, formats | The same, except texts that became numbers, which the page says, and a text that needs one byte more for an Arabic letter |
| `e2e/files_as_written.py` | Some of the messages on the page in both languages, codes that become numbers and back, saving for SPSS | PASS |
| R 4.3.3, `foreign` 0.8.86 | Values, labels and missing codes of the SPSS file before and after | The same |
| PSPP 2.0.0 | The whole description and all cells of the SPSS file before and after | The same |
| LibreOffice 24.2 | `.xls` and `.ods` made from one `.xlsx` give the same table, except lengths of time | The same |
| **SPSS, AMOS, SmartPLS and Excel themselves** | **NOT RUN**: nobody who worked on this has them. For SPSS there is a [file of commands](../src-tauri/crates/core/tests/data/files/compare_in_spss.sps) that compares the two files | NOT RUN |

Files that PSPP and R read in the same way are no proof that SPSS does.
