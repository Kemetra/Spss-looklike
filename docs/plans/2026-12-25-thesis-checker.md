# Thesis checker: design and plan

**Goal:** Open the thesis (.docx) and see, for every number in its tables, whether it matches a saved result, differs from it, comes from data that has changed since, or has no source in the output list.

**Rules**
- The thesis file is only read. Nothing from it is stored, logged or sent anywhere.
- "No source found" is not "wrong", and the page says so. The page never writes that a thesis is correct.
- A number is compared only after its place is known. Equal digits alone (".45" is everywhere) prove nothing: such a number stays "no source found", with a hint where the same number stands.
- Tables only. The page says that numbers in running text are not read.
- Rounding in the thesis is accepted: 3.412 may be written 3.41. So is ".000" and "< .001".

## Approaches
1. *Search every number in the saved results.* Simple, but short numbers always match something. Rejected.
2. *Let the person link each table to a result.* Exact, but slow for forty tables. Possible later as a correction.
3. **Find each row's place by its headings, names and numbers together, then compare the rest of the row (chosen).** A changed number stands out because the numbers beside it still match.

## How a row finds its source
- Headings become statistics through a list of Arabic and English names (`المتوسط`, `Mean`, `ع`, `Sig.`). A heading that is not on the list is never used to say "differs".
- Each number has a weight: its significant digits. Counts weigh little; `.000` weighs nothing.
- A row is linked when its names fit a saved row and some of its numbers agree, when many digits agree without names, or when several rows of one table point to the same saved table.
- A row that also names another saved variable or group is about something else and is not linked by name.
- Robust and ordinary errors are never compared with each other, and a heading that says more than a statistic's name ("Mean absolute") cannot make a number "different".
- Two p-values below .001 are not called different.
- A table whose names fit but whose numbers all disagree is reported as a whole: it may come from another analysis.
- When a newer result of the same analysis exists for changed data, the newer numbers count.

## Parts
- [x] `core/src/thesis_file.rs`: tables of a .docx as text cells (merged cells, tracked changes, nested tables); command `read_thesis`
- [x] `src/views/thesisNumbers.ts`: reading numbers and headings
- [x] `src/views/thesisCheck.ts`: linking and comparing
- [x] `src/views/ThesisView.tsx`, opened from **Output**
- [x] Browser test with an invented thesis, Arabic and English

Not included: running text, PDF and .doc files, results of the person's own scripts, writing corrected numbers into a copy.
