# The thesis map

One journey from the research plan to the results chapter. The person gives the plan (Word) and the data file. The app draws one row for each hypothesis: the words of the plan, the columns behind it, the analysis, and later the result and its paragraph in the chapter. One approval runs everything.

It comes in two stages. This is the first; the second adds requests in the person's own words from any page, and a supervisor's comment that becomes a list of changes to approve.

## Why

The [assistant](2026-12-25-assistant-second-wave.md) helps on several pages, and the person has to know which page to go to and what to type. Researchers already have a document that says what they want to know: the plan. Reading it is the work that a language model is good at. Calculating is not, so R does that, and the app checks everything in between.

## What stays true

- The assistant reads and proposes. R calculates. The app checks.
- Rows of the data file are never sent.
- Nothing is sent before the person presses Send, and the page shows all of it first.
- Nothing runs, and no axis is made, before the person approves the map.
- With the assistant off, the map still works: the app finds the hypotheses in the plan itself, and the person chooses the analysis of each one.
- It writes no discussion chapter and never changes a test because of its result.

One rule changes: parts of the research plan can now be sent. Only the sections that are ticked, and only after they were shown.

## Ways that were considered

| | For | Against |
|---|---|---|
| A chat beside every page | Familiar; small to build | The person still has to know what to ask. Nothing stays on the page. |
| A guide with steps (plan, columns, analyses, results) | Each step is small | Six approvals for one thesis, and the whole is never seen at once. |
| **One map** (chosen) | The whole thesis on one page; one approval; the same page shows the results | A new page, and one long request to the service |

## The journey

1. **Start.** Three places: the plan, the data, and the questionnaire if the columns have short names such as `Q1`. A box says what goes to the service and what stays. The plan can also be pasted.
2. **Map.** A row for each hypothesis. Questions that only the person can answer stand above it: is this item the reverse of the others, did each person answer once, are these numbers amounts or codes. A row can get another analysis or other columns, or leave the map.
3. **Approve.** The time, the hypotheses and the planned analyses go to Output as a text before the first result exists. The axes are made, R runs the analyses one after another, and each result is linked to its hypothesis in the results chapter.
4. **Results.** Each hypothesis with its answer. Beside it, its part of the chapter. A number in it opens its way back: the hypothesis and its section in the plan, the columns and axes, the analysis in R, the table and the code.

## The parts

- `crates/core/src/plan_file.rs` reads a Word file as lines in the order of the text, with the level of each heading and with the rows of tables. The file is only read.
- `src/views/planText.ts` finds the sections (aims, hypotheses, questions, variables, tools) by their headings, in both languages, also when a heading is only a short bold line. In a whole thesis, hypotheses such as "H1a." stand one by one between the paragraphs, so they are gathered into one section that keeps the heading of each. The sections of the results and the summary in the other language are not ticked.
- `Task::Map` in `crates/ai` is one request: the ticked sections as numbered paragraphs, the questionnaire, the columns and the analyses. The reply names hypotheses, axes and steps.
- `AppService::try_preparation` answers what the data would look like with the new axes, without changing the open data.
- `src/views/thesisMap.ts` turns the reply into a plan that fits the form, and `runSteps` in `useDataAnalysis.ts` runs it as it runs every other plan.
- The map after the run is drawn from the chapter and the saved results, so it is the same tomorrow and it also shows hypotheses that were typed by hand.

## What the app checks in the reply

| The reply says | The app |
|---|---|
| A hypothesis | Looks its words up in the paragraph. Words that are not there leave the map and are counted. The text that is kept is the text of the plan. |
| An axis | Each item must be a column whose answers are numbers, or words with a known order. An axis with fewer than two such items is not made, and the page says why. |
| An item that runs the other way | Asks the person. It is reversed only after a yes. |
| An analysis with its columns | Must fit the form that a person fills in. Otherwise the row has no analysis yet. |
| Nothing about a sentence in the section of the hypotheses | Lists the sentence under the map, with a button that adds it. |

A direction in a hypothesis ("positive", "عكسية") is read by the app from its words, so a clear result in the opposite direction is not counted as support. Where the words leave a doubt ("a positive effect on reducing anxiety"), the person says the direction in the chapter, and there is no decision before that (`statedDirection.ts`).

## Not checked yet

The quality of the reading with a real service. The tests use a server that stands in for it. The part that the app does alone, finding the sections and the hypotheses, was tried on a whole thesis of 47,000 words.
