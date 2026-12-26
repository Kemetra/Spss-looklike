# Several measurements of the same people

A before-and-after study usually lies in two files, or in two sheets of one file, with a row for each person in each. A comparison of the same people needs one table with a row for each person, where the measurements stand side by side. Putting it together by hand, by sorting and pasting columns, is where such a study goes wrong without anybody seeing it: one missing person moves everybody below by a row, and every number after that is wrong.

## The way

1. The person opens the second file. When its people are those of a file of the thesis, with other answers, the app says so and offers **The same people, measured again**. The same page opens from **My data**, and from a file with several sheets.
2. Each measurement gets a short name, such as "before" and "after". There can be six.
3. **Who is who?** The app proposes the column that says who each person is, and nothing is written before the person confirms it.
4. **What was found**: how many people are in all measurements, and by name everybody who is not simply there: who is missing where, who is there twice, which rows say nobody, and which two could be one person written in two ways.
5. The app writes one new file at a place that the person chooses, and opens it. An axis that was made for the first measurement is there for each of them. One button leads to the comparison.
6. When one of the files changes later, the app says it, and the same page puts them together again.

## Matching

- Only the values of the confirmed column decide. The order of the rows never does.
- Two values are the same person when they differ only in spaces, capital letters, Arabic or Latin digits, the marks and the stretching of Arabic letters, or zeros before a number.
- Any other difference is a question. Names that differ in a letter or two, or in the forms of an Arabic letter, are proposed as one person; codes with digits only when they are the same without such forms, because the next code belongs to the next person.
- A column that only counts the rows (1, 2, 3) is not proposed when it does so in more than one file, and the page says why when it is chosen.
- A person who is in one measurement twice stays out until the person says whether the first or the last answers count.
- People who are not in every measurement stay out, or in with empty cells when the person wants that. Either way they are listed, with their rows.

## The columns

- A question that was asked each time becomes a column for each measurement: "Q1 (before)", "Q1 (after)". Names are compared without spaces, capital letters and square brackets.
- A column whose answer is the same each time for everybody, for at least five people, stands once. The person can change that for each column; if the answers differ then, the first measurement counts.
- When something that does not change in a person, such as the gender or the date of birth, differs between the measurements, the page says how often and gives examples. It is the best sign that the column is the wrong one.

## Files

- The files of the person are only read. The new one never takes the place of one of them, and nothing is written when one changed after the page showed its numbers.
- The new file is an Excel file. When one of the files is from SPSS, it is an SPSS file, because the names of the answers would be lost otherwise. Answers whose names differ between the files are written as words.
- The thesis keeps how the file was made, so that it can be made again, but no name of a person: spellings that were joined by hand are asked again.
- A combined file that was changed by hand is not written over. The app asks for another name.

## Code

`src-tauri/crates/core/src/measurements.rs` matches and writes; `src/views/measurements.ts` carries the preparation over; `src/views/MeasurementsPanel.tsx` is the page. `e2e/measurements.py` walks the whole way in Arabic and English and compares the result with one calculated apart.
