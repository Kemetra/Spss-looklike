# From the study to the sheet for the answers (R3-D1)

**What was missing.** The app knew the scales of a study before collecting, and it could explain the columns of a file after collecting. Between the two, every researcher made a table by hand. Names of columns changed on the way, numbers for "no answer" were chosen late, and halves of pairs lost each other.

**What there is now**, under "Plan", in "Sheet for the answers":

1. The person picks scales from their library and says who answers: single people with a code, pairs with a role for each of the two, people in places, and other questions with their answers.
2. The app saves an empty sheet as `.xlsx` (with a second page that explains each column) or `.csv`, and the same explanation as `.json` for other programs.
3. When the sheet comes back, the app compares it with the study, or with the saved file of meanings on another computer, and names what does not fit.

## Rules

- **Codes name nobody.** `S001` and `P001` are counted, never made from anything of a person. They begin with a letter, because `001` comes back from Excel as 1.
- **The name of a column holds the letter of its scale, its number and the whole question**, such as `B3: We talk`. Two scales can hold the same question; the library of scales then takes the columns that hold more of its scale, and asks the person where nothing tells two columns apart. A scale keeps its letter when another one is taken out or deleted, because the sheet may be out already.
- **Reversed items are written as they were answered.** The preparation turns them, once.
- **The file is only read.** Nothing is mended, joined or renamed by the app. A column that looks like a missing one is named as a question to the person.
- **Codes that differ only in writing** (`P-04` and `p4`) are counted as different, and named.
- The number for "no answer" is for questions with a list, and cannot be one of their answers. Where people write a number of their own, such as their age, it could be a true answer, so the cell stays empty.
- **A row that only has codes is no answer.** It is counted apart, and a pair with one such row is a pair in which one person answered. The page says "Everything fits" only when nothing at all is left to say.
- **The empty sheet never takes the place of answers.** Saving refuses a file that holds more than codes on any of its pages, also one that the app has not seen since it started, and one that it cannot read, such as a file with a password. So a sheet with roles under another heading is refused too, although it is empty.
- The file of meanings says which version it has, and a newer one is refused. It holds no answers and no places of files.
- What the person chose is kept on this computer like the other parts of "Plan" (`answer_sheet`), and is no part of a thesis file.

## Limits

One row for each person: repeated times have no codes of their own. At most 1,000 columns and 5,000 codes. Codes that the app gave and that never came back are not named. A question that begins with `=`, `+`, `-` or `@` stands as it is in the CSV file, where Excel can take it for a formula; in the Excel file it is text. The table must begin with the names of its columns; a title above them is named and not skipped. When two scales hold the same sentence and the column of one was deleted, the column of the other is marked for a look only if the file gives a sign of it: a question of the other scale, or a second column with the sentence. Without such a sign the check of the sheet still names the deleted column. A whole file can also be marked for a look when one scale holds only sentences of the other. An empty Excel sheet saved in one language of the app and saved again at the same place in the other is refused, although it is empty. The result of a check is gone when the person leaves the tab. At most a few examples of each kind of mistake are listed, with the number of all. The cells of the Excel file offer the known answers as a list; a CSV file cannot. Excel itself is NOT RUN; the files were opened with `openpyxl` and with the reader of the app.

## Where it is

`answer_sheet.rs` (files and comparison), `answerSheet.ts` (what the sheet holds), `sheetCheck.ts` (the sentences), `AnswerSheetPanel.tsx` (the page). Tests: `answer_sheet_tests.rs`, `answerSheet.test.ts`, `e2e/answer_sheet.py`.
