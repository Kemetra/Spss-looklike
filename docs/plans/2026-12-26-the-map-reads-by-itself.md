# The thesis map reads the plan by itself

The next stage of the [thesis map](2026-12-25-thesis-map.md). With the assistant off the map was nearly empty: it had the hypotheses, and the person chose the columns and the analysis of each one. Most people have no key for an AI service, so for them the way from the plan to the chapter began with a form for every hypothesis.

Now the app reads the hypotheses itself, by rules, on the computer. No model and no service takes part in it.

## What happens

1. The person gives the plan and the data, and the questionnaire if there is one, and presses "Draw the map". Nothing is sent.
2. The app finds the axes: first in the questionnaire and in the plan, then from the names of the columns.
3. It turns written answers whose order it knows into numbers, and makes the scores of the axes, as before.
4. It looks at the answers for items that run against their axis, and asks about each one.
5. It reads every hypothesis and proposes its analysis with a reason in words, such as "The hypothesis compares groups".
6. For a name without a column it says so and quotes the name. What it did understand waits in the form of that hypothesis.

Nothing runs before the approval, and the record in Output says that the app proposed the analyses and a person approved them.

## How a hypothesis is read

The sentence becomes a sketch: the words that build it, and the places of the columns. "There is a positive relationship between workload and burnout" is `RELATE BETWEEN #0 AND #1`. Rules over the sketch say what it asks for:

| The sentence speaks of | Analysis |
|---|---|
| a relationship | correlation; with a grouping column, a comparison of groups; with two of them, association |
| a difference, or "due to", "according to" | comparison of groups; a column of amounts gives a correlation |
| an effect on a score | regression; when every factor holds groups, comparisons |
| an effect on something with two answers | logistic regression |
| a mediator, an indirect effect, "through" | mediation |
| a moderator, or an effect that is stronger for some | moderation |
| an interaction of two factors | two-way analysis, or moderation when one is a score |
| before and after | the two measurements of the same people |
| a level | the table of the axis |

A column is found by its full name first, then by the usual names of the questions that open most questionnaires (gender, age, experience and others, in both languages), then by its answers ("male and female"), and last by a shorter name that only one column can have. Arabic words are compared without the letters joined to them. A place where two columns could be meant gets none.

## How the axes are found

- Headings above statements, in lines or in tables: "The first axis: …", "The second dimension: …". An axis with dimensions gives the dimensions and the whole, and each can be used in a hypothesis.
- Statements are matched with the names and the descriptions of the columns. Columns that only have numbers, such as Q1 to Q20, are matched by their order, and only when there are exactly as many statements as columns.
- Tables that set the codes of the columns beside names: "WB1 | Work balance | …" for every item, or "WB | Work balance | 4" for all of them. The names are read only below a head such as "Dimension", "Construct" or "البعد". With a column for the variable too, or under a heading such as "The dependent variable: …", the whole is an axis as well.
- Elsewhere the text says what the "JS" of JS1 to JS5 stands for.
- The questions about the person are never an axis, and neither are columns whose answers do not go up in steps.

An axis never takes a name that a column has already.

A file from an earlier study can hold scores that somebody calculated (`2026-12-26-old-spss-file.md`). These come first:

- A score becomes an axis with its own items, and those that the file has turned round are turned round here. It has the name that the questionnaire gives to the same items, also when one or two of them were left out of the score. A hypothesis finds it by that name and by the name in the file.
- The column of the file is no second answer beside its axis. Turned copies of items, and the choice of cases of SPSS, are never proposed.
- When the file has a turned copy of an item but the score was calculated without it, the map says so and asks.
- When 99 or another impossible answer is in a score, no axis is made of it. The first page of the map says so and leads to the page that asks what the number means. It also says when SPSS kept a choice of cases or a weight, because the map would count everybody.

## The items that run the other way

`directions.rs` compares the items of an axis over the people who answered both. The smaller side is asked about, when there are three items at least, ten people at least, and a clear link. Two equal sides say nothing. An item of a dimension and of the whole axis is asked about once, and the answer holds in both. The same look is taken when the assistant drew the map. The app never turns an item round without an answer.

## What it does not do

- It does not guess. A hypothesis in other words than the file gets no proposal; that is where the assistant helps.
- It does not test a hypothesis with another column than the one it names.
- A hypothesis that names no analysis and no column stays as it is, with "Choose".

## The parts

- `src/views/namesInText.ts`: finds columns in a sentence.
- `src/views/readHypothesis.ts`: what a hypothesis asks for.
- `src/views/axesInText.ts`: axes and their names in a questionnaire or a plan.
- `src/views/thesisMap.ts`: `drawMap` puts them together.
- `src-tauri/crates/core/src/directions.rs`: items that run against their axis.
