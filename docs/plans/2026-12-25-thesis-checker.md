# Thesis checker: design and plan

**Goal:** Open the thesis (.docx) and see, for every number in its tables, whether it matches a saved result, differs from it, comes from data that has changed since, or has no source in the output list.

**Rules**
- The thesis file is only read. Nothing from it is stored, logged or sent anywhere.
- "No source found" is not "wrong", and the page says so. The page never writes that a thesis is correct.
- A number is compared only after its place is known. Equal digits alone (".45" is everywhere) prove nothing: such a number stays "no source found", with a hint where the same number stands.
- Tables first. The text was added later, by rules of its own (below).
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

Not included: PDF and .doc files, results of the person's own scripts, writing corrected numbers into a copy.

## The tables that the app wrote itself
A chapter of the app is the first thing a researcher tries here, and half of its numbers once had "no source": the check knew only the headings in a list of its own. It now also lays each table of the thesis over the tables that the app writes from the saved results (`ownTables.ts`, made by the same report as every file, in both languages, with the names and words of the person). A table is known by its headings, the names of its rows, its title and its numbers. So every number has its place, whatever the analysis, and a wrong one is called different there. How near a number must be to its result did not change.

- A wide table whose headings are 1, 2, 3 is read with the key under it.
- An empty name under a question means the same question, as the description of a sample is usually written.
- A number that names a row, such as model 1 or the answer 5, is a name and not a number to check.
- Another study can have the same rows and columns. Without its title, a table needs far more fitting numbers than others before a difference is claimed.

`thesisCheck.test.ts` writes a chapter from every kind of saved result in both languages and reads it again. `e2e/own_chapter.py` does it with the ready example through Word.

## What the text says
The same page also reads the sentences under the headings of the file (`thesisSentences.ts`): abstract, method, results, discussion and conclusion. Introductions, earlier studies, references, rows of tables and sentences with a citation say nothing about these results and are left out. Everything is decided by rules on this computer, and nothing is sent.

| What is compared | When it is a remark | When it is not decided |
|---|---|---|
| A decision on a hypothesis (`thesisVerdicts.ts`) | It is not the decision of the results chapter. If the results before the last change gave it, it is called old | The file never writes the number and the text of the hypothesis together; a part such as H1a; two decisions about one hypothesis; "not rejected" about a research hypothesis |
| The size of the sample | No result has this number of people, and the next two paragraphs do not lead from it to today's number | Pilot samples, populations, groups and shares are not read as samples |
| The tests that the method names (`plannedMethods.ts`) | A result answers the same question by another test, or no result uses it | - |
| A cause (`wideClaims.ts`) | The sentence says that one column causes the other, and the result is a relationship, a model or a comparison of groups. It is no doubt, aim, question or denial, and the method does not say that chance decided who came into which group | The method speaks of an experiment without saying how people came into its groups |
| A result for everybody (`wideClaims.ts`) | The sentence gives a result for all students, everyone or the whole country, and the method does not say that chance drew the sample from them | - |
| t, F, r, B, d and η² in a sentence | The number is one of an earlier result, or the same test (columns and degrees of freedom) has another number | No saved result gives it: it may come from another program |

Each remark names the heading, the sentence, the result it rests on and the reason. Nothing is changed in the file. A sentence that can be read in two ways stands in a list of its own. `thesisWording.test.ts` holds a thesis without a fault in each language, which gets no remark, the chapter that the app writes itself, which gets none either, and twenty planted faults, which are all found. `e2e/thesis_whole.py` does the same through the page.

Not included: the meaning of a sentence without a hypothesis or a number, p-values in sentences, alpha and means in sentences, footnotes, and changing the words of the thesis.

Which sentences about causes and about everybody are found, and which are not, is in `2026-12-28-claims-wider-than-the-study.md`.

## 2026-12-29: from a sentence back to its cell

Until now a number in a sentence that fitted a saved result was only counted. Now the page lists it with the result, the table, the row and the column that hold it, and the number as it stands there. "Save this check in Word" writes the remarks and this list into one file.

- **No guessing.** The list uses the same places that made the number count as fitting. A result that has the number in up to three cells names them all, and with more it names only the result. Where a sentence of the app has several numbers, the line that holds the most of them is named, because many lines have a p below .001. Two results with the same number are both listed.
- **A right number that is no evidence.** The number of a model that came to an impossible solution, or of a test that does not suit rows that go together, no longer counts as fitting. It is listed as "Right number, but no evidence", unless the thesis says so under the same heading. Averages, standard deviations and alpha describe the answers and stay as they were. A sound result with the same number makes it count.
- **One more Arabic form** is read against the direction and the significance of the result: "أثرت الثقة تأثيرًا سالبًا في الالتزام". The same form is read in the texts of the assistant, so a wrong direction there is marked as well.
- **Limits.** Tables put together from several results stay out, as before. Numbers in the tables of the thesis have their own list above. The words by which a thesis says that a number is no evidence are a fixed list, so another wording can still get the remark. A p of which the sentence gives only a limit, such as "p < .001", names a cell only when the sentence tells which line is meant; else the list names the result alone. The list asks for words about the result, its solution or its rows: "there was no evidence of a difference" and "the assumption of independence was met" do not count.
