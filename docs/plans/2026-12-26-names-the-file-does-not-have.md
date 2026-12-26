# The names that the file does not have

A stage of the [thesis map](2026-12-25-thesis-map.md), after [the map reads the plan by itself](2026-12-26-the-map-reads-by-itself.md).

A plan speaks of "study pressure", and the file has `x1_1`, `x1_2` and `x1_3`, or whole statements, or a column called GPA. No rule can know that these are one thing. The person knows, and until now had to say it again in the form of every hypothesis, and to make the axis on another page first.

## What happens

Above the map stands one list: every name that the app read in the hypotheses and did not find in the file, once, with the number of hypotheses that speak of it. For each name the person chooses one of these:

- **An axis or a column.** The columns that share a telling word with the name stand first. An axis that had only a code ("x1", "SAT", "Item", or the short name of a score that nobody described in an SPSS file) takes the name of the plan, so that the tables and the chapter speak as the plan does. Every other axis or column keeps its own name.
- **Several items together.** From one question to another, and then without those that do not belong. They become an axis with the name of the plan. Questions with answers of different kinds cannot be put together.
- **The file does not have it.** The hypothesis says so on the map and in the chapter, and is not tested with something else.

After each answer the app reads the waiting hypotheses again. Items of the new axis that run the other way are asked about as before; an item that is in two axes has one answer for both.

## Rules

- Nothing has to be answered. A hypothesis that still misses a name stays on the map without an analysis.
- A hypothesis whose analysis the person chose is not read again, and asks for no name.
- An answer can be changed until the approval. The axis that was made for the name goes, unless another name or a chosen analysis rests on it.
- When the data are prepared in another way and the map is drawn again, the answers stay for the columns that are still there.
- A name that two columns have is asked about too, and the choice of the person wins over both.
- In an SPSS file from an earlier study, turned copies of items, scores whose axis is on the map already and the choice of cases are not offered.
- The record in Output says what measures each name, because the reader of the results needs to know it.

## Better reading of names

Names are found more exactly, because each of them is now a question to the person:

- "ضغط العمل وجودة النوم" and "التحصيل الدراسي بدخل الأسرة" are two names each, also without "ال" after the joined letter. Words that begin with "و" themselves are listed.
- "صراع الدور" and "وضوح الدور" are names, and not a sentence about a role.
- "Study pressure" and "positive thinking" keep their first word.

## The parts

- `src/views/mapNames.ts`: the names to ask about, and the map after an answer.
- `src/views/NameQuestions.tsx`: the list on the page.
- `src/views/namesInText.ts`: a column can carry names that the person gave it.
- `src/views/thesisMap.ts`: `drafting` and `askTurns` are shared by the first drawing and by an answer.
