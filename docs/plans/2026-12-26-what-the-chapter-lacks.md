# What the results chapter still needs

The third stage of the [thesis map](2026-12-25-thesis-map.md), after [requests](2026-12-26-thesis-map-requests.md). The map tested the hypotheses and nothing else, so its chapter had no description of the sample and no reliability, which every examiner asks for. When the items of an axis changed, its old reliability stayed in the chapter.

The app finds what is missing by itself. It needs no assistant, and nothing is sent.

## What it looks for

| Missing | How it is found | Who adds it |
|---|---|---|
| Who took part | No description in the chapter has a column that is no axis | The app |
| The level of each axis | An axis behind a result, without a mean in the chapter | The app |
| The reliability of each axis | No check in the chapter has the items that the axis has now | The app |
| A result | A hypothesis or a question without one | The person chooses, or asks the assistant |
| A direction | The words name one, and nobody confirmed it beside the result | The person |
| The reason for a change | The chapter tells of a change without its reason | The person |
| The interpretation | A result without the person's words after it | The person. The app never writes it. |

Which columns describe the sample: those that the hypotheses use, and others with 2 to 12 answers in words. A question that is answered as the items of an axis are is one of them that was left out, and is not a fact about people. A column of whole numbers counts only when somebody said what it holds: the person, its labels, or a comparison that uses it as groups. Nothing is asked for a description.

A result of other data, or one that was kept without its choices, is not judged: the app does not say that something is missing when it cannot know.

## Where it stands

- **The first map** has a lane "Before the hypotheses", on unless the person takes it off. It runs first, and the approval counts it.
- **The results** and **the results chapter** have a section with two halves: what the app can calculate, and what only the person can add.
- "Add to the chapter" opens the same page as a request: the list, the approval, the way back. Descriptions test nothing, so the page has no note on honesty, and the chapter tells nothing of them.
- When the items of an axis change, its reliability is made for the new items and takes the place of the old one. The way back restores the old one.

## The parts

- `src/views/chapterNeeds.ts`: finds what is missing. No page and no state.
- `src/components/ChapterNeeds.tsx`: the section on both pages.
- `src/views/mapChange.ts`: `renewed` in the effect of a change, for the reliability of an axis whose items change.
- `src/views/useMapChange.ts`: `complete`, `choose` and `explain`. A result that gave way is kept in `gone`, with its place, for the way back.
- `src/views/useThesisMap.ts`: `offered` and `before`, the lane of the first map.
