# Around the analysis

Eight parts that stand beside the statistics: choosing an analysis, the papers of a thesis that follow from saved results, two
versions of a data file, and a pass over large text, keyboard and screen reader. Everything works from fixed rules, without AI, and
no part calculates a statistic of its own.

## Where each part is

| Part | Place | Made from |
|---|---|---|
| Which analysis do I need? | "Analyse my data", above the list of analyses | answers to at most four questions |
| Method | "Papers of the thesis", opened from Output | what each saved result says was done |
| References | the same page | the tests behind the saved results, and `references.ts` |
| Definitions | the same page | the open data file with its preparation |
| Plain explanation | the same page | the findings of the chosen results |
| Defence slides | the same page | the chosen results, up to four |
| Two versions of the data | a page opened from Output | two files, and the columns behind each saved result |
| Text size, skip link, labels | Settings and every page | |

## Decisions

- **One page with five tabs** and one button in Output, instead of five buttons. The person chooses the results once for all tabs.
- **Question tree** (`chooser.ts`): a plain object of questions and answers. A leaf names the analysis, the choices that go with it,
  the reason, and what else to think of. It fills the first step of the form and never runs anything. A test walks through the whole
  tree: at most four questions, and every kind of analysis can be reached, so that a new kind cannot be forgotten.
- **Method paragraph**: sentences in the order of the work: file and people, exclusions, answers turned into numbers, reversed items,
  scores, each analysis in the order it was first made, the level, the program and version of R. Results from different preparations
  are described apart, never merged. It says only what a result records; what the app does not know stays a line in brackets to
  complete (how people were chosen, when).
- **References** (`references.ts`): written by hand, each looked up at Crossref (or at the publisher where it has no DOI) on
  2026-12-25. A test without a source here says so; the page never makes one up. A test fails when a named test has no entry.
- **Definitions**: one row for each question, with its axis, its answers and numbers, its range, and whether it is reversed. Written
  answers and columns with many different values are described by kind and range only, never by their contents. A column where nearly
  every value is different is never listed by its values.
- **Plain explanation**: only for results that can be said plainly without a loss of meaning. Others say what was asked and whether
  the data give a clear answer. No symbols, no p-values, no cause and effect. Pictures use counts and averages from the result.
- **Slides**: a real .pptx written by the app, five to eight slides: title, the study, one for each chosen result, what the results
  say, thanks. Text and tables can be edited in PowerPoint. The conclusions are the person's; a line in brackets marks their place.
- **Two versions**: rows are matched by a column that names each person when there is one, otherwise by their contents and order. A
  saved result is touched when a column it uses changed, or when people came or went. Shown cells are limited to a few for each
  column, and nothing is kept.
- **Text size** scales the whole page (100, 115, 130, 150 %), because sizes follow the root size.

## Checks

Unit tests over every sample result; the comparison of files against pandas; the .pptx opened with python-pptx and LibreOffice;
`e2e/around.py` in both languages; an axe-core pass over every page.
