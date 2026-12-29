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

## Said once

The sheet says who answers: single people, pairs with a role for each of the two, or people of places. The same was asked again in two places, so what the sheet said is offered there:

| Where | What is offered | Steps before | Now |
| --- | --- | --- | --- |
| "Who has answered so far?" | The columns of the pair, the role and the place, and the two people | 3 | 1 |
| "How were these answers collected?" | The answer, with its column | 2, or 3 without a sign in the file | 1 |
| Two people in one row (step 3) | The column of the role and which of the two comes first, filled in and named as from the sheet | 0 to 3 | 0 |

- **Nothing is taken over before a press.** No answer is marked, and the questions stay below the offer.
- **Only for the file of this study.** At least half of the questions of the sheet have to be in the file, by their names. With less, nothing is said, and also when a scale of the sheet is no longer in the library, because its questions are not known then. In an SPSS file the short name or the name beside it counts. A sheet with few questions is a weak sign: another study with the same names gets the offer too.
- **What does not fit is shown:** a column that is gone, codes that no two rows share, one code in all rows, more than two rows for each pair on average, other people than the two of the sheet, one person in several rows, or rows that seem to go together although the sheet names no pairs. "Who has answered so far?" names nobody, so it says only that the file has others there, not whom. The app then offers only what can still be so.
- **An answer that differs from the sheet stays as it was given**, and the page says what the sheet said. The same two people in the other order are no difference for the count of pairs.
- **Pairs and places at once:** an answer holds one of the two, so both are offered and neither is suggested.
- A sheet of single people only did not ask about places, so it contradicts no answer.

The rehearsal of a study ("people in places") is not joined with the sheet. The sheet that is open under "Plan" counts, not a file of meanings from another computer.

An older fault came to light: when the answer about the whole file was given, a template lost what it said of the groups, and a comparison of two groups in other data stopped with "another kind of answers". It now takes that answer along, unless the rows were pairs or times. A template that was saved before this still stops there.

## Limits

One row for each person: repeated times have no codes of their own. At most 1,000 columns and 5,000 codes. Codes that the app gave and that never came back are not named. A question that begins with `=`, `+`, `-` or `@` stands as it is in the CSV file, where Excel can take it for a formula; in the Excel file it is text. The table must begin with the names of its columns; a title above them is named and not skipped. When two scales hold the same sentence and the column of one was deleted, the column of the other is marked for a look only if the file gives a sign of it: a question of the other scale, or a second column with the sentence. Without such a sign the check of the sheet still names the deleted column. A whole file can also be marked for a look when one scale holds only sentences of the other. An empty Excel sheet saved in one language of the app and saved again at the same place in the other is refused, although it is empty. The result of a check is gone when the person leaves the tab. At most a few examples of each kind of mistake are listed, with the number of all. The cells of the Excel file offer the known answers as a list; a CSV file cannot. Excel itself is NOT RUN; the files were opened with `openpyxl` and with the reader of the app.

## Where it is

`answer_sheet.rs` (files and comparison), `answerSheet.ts` (what the sheet holds), `sheetCheck.ts` (the sentences), `sheetDesign.ts` (what is offered later), `AnswerSheetPanel.tsx` (the page). Tests: `answer_sheet_tests.rs`, `answerSheet.test.ts`, `e2e/answer_sheet.py`.
