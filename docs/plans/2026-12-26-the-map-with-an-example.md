# The thesis map with a ready example

The eleventh stage of the [thesis map](2026-12-25-thesis-map.md). The map shows what it can do only to somebody who has a plan, a questionnaire and answers at hand. A person who opens the app for the first time sees three empty cards. And whoever has an assistant key had to try it on the plan of the own thesis.

One press on the first page of the map opens an invented study with all three, and the person goes the whole way: the list of what would change the results, the map, the approval, the results, the chapter.

## What the example is

- The answers are the app's own made-up questionnaire of 120 students (`resources/sample`), in the language of the page.
- The plan and the questionnaire are texts of the app in that language. They take the same way as a file: the same readers, the same cards, the same preview before Send. No part of the map knows that it is an example, so the example shows what the app really does, and a fault of the readers shows in it too.
- The plan is written to meet what the map can do: a relationship, two factors with one outcome, a difference between groups, a method that the map adds, and one that no hypothesis uses. The answers hold a 99 in the ages and an item that runs against its axis.

## Where it is offered

On the first page of the map, below the three cards, when no plan is chosen, no data are open and the thesis has no results. So an example never lands among real work.

## What says that it is an example

- The cards have the names "Example plan", "Example questionnaire" and the name of the sample file.
- One line on every page of the map, as long as the sample is open: the answers are made up, and one press begins the own thesis. It takes the way of "New thesis" in the File menu, which asks before anything is lost.

## With an assistant

With a key the example goes the same way: the person sees what would be sent, and it is invented from the first word to the last. So the key can be tried before the own plan is sent.

## Parts

- `src/i18n/mapExample.ts`: the plan and the questionnaire in both languages.
- `useThesisMap`: `takeExample` reads both as files are read.
- `src/views/MapStart.tsx`: the offer. `src/views/ThesisMapView.tsx`: the line.

## What the example showed at once

The Arabic questionnaire was not understood. The file writes "سهولة 1: " before each statement, and a statement of three words was then too short to be recognised. The English one is longer and was. `axesInText.ts` now also compares the statement without the code before it ("Ease 3: ", "Q3. ", "SAT_3 - "), which many files have.

## How it is tested

The page tests press the offer and look when it is there. `e2e/thesis_map_example.py` presses the button in Arabic and in English, goes to the chapter, compares its numbers with its own calculation from the sample file, and begins a new thesis from there.
