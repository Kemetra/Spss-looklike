# What in the file would change the results, said before the map is drawn

A stage of the [thesis map](2026-12-25-thesis-map.md), after [the names that the file does not have](2026-12-26-names-the-file-does-not-have.md).

The map leads from the files to the chapter without passing My data. The checks of the answers stood on that page alone, so somebody who only used the map never saw them: 99 for "no answer" counted as an answer, a person who was entered twice counted as two, and the results were wrong without a word.

## On the first page

As soon as a data file is open, the app looks at it as My data does (`data_check.rs`) and lists what would change the results, with one press that settles each line:

| What was found | The press |
|---|---|
| rows under the table that look like a total or a note | leaves them out |
| rows that Excel hides | leaves them out |
| the same person twice: every cell alike, or the same e-mail address | keeps the first row |
| a code such as 99 that counts as an answer, in all its columns together | counts it as no answer |
| a number that no other item has, such as 44 | counts it as no answer |
| one answer in several spellings | makes them all the most usual one |
| rows with the same choices, words among numbers, several choices in one cell | opens the page with the answers, because only the person can decide |

- Five lines at most. The link below them leads to everything that was found, also the smaller matters: people who left much empty, small groups, values far from the others.
- Nothing is decided by itself, and nobody has to press anything. The file on the disk stays as it is.
- A line tells what was decided, and leads to the page where each decision can be taken back.
- Rows with the same choices are never taken out with one press here. Two people can agree in a short questionnaire.

## On the map

A person can draw without looking at the list. Then an axis could take an item with 99 among its answers:

- When the only stray value was above 10, the item was left out of its axis without a word.
- With 9 on a scale from 1 to 5, the axis got the range 1 to 10, and an item that runs the other way was turned round wrongly.
- When the assistant put such an item in an axis, the whole map failed.

Now an item with an answer that is none waits outside its axis, whoever drew the map: the questionnaire, the names of the columns, the assistant or the person. A note above the map names each of these questions with the number. One press counts the numbers as no answer and draws the map again, with the items in their axes. `misfitsOf` in `axesInText.ts` decides:

- a number that the file or the app knows as a code for "no answer";
- a number beyond every scale (11 or more), when it is as rare as a mistake;
- a number above the answers of all other items of the axis, or below zero, when it is as rare and there are two other items at least. On a scale from 1 to 7 whose top is used by one item alone the answers are not rare, so they stay.

An item that does not fit in one axis fits in no other, so an axis and its dimensions agree. An axis of which fewer than two items are left is not made, and its hypotheses say what they lack.

## The check itself

`data_check.rs` looks for the highest usual answer of the items and points at what is above it. When 99 was common it took 99 for the end of the scale and saw nothing else. Codes do not count for that now, so 44 is found beside 99.

## Checks

`e2e/thesis_map_findings.py` walks this way in Arabic and in English with an invented file that has all of these faults, and compares the correlation with its own calculation over the people who count.
