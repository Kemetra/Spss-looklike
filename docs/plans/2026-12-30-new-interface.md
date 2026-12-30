# The new interface: what is there, what changes, and what must stay

**Baseline:** `262cffe` (2026-12-30). Everything here was tried with invented data only.

The owner gave five pictures of how the app should look: a warm off-white ground, a light bar on top, an outline of the study at the side, one deep teal, bold plain titles, thin lines and much room. The pictures show the direction. They are not a list of functions, and their numbers, names and states are invented.

## The rule for every step

The look and the arrangement may change. No page, action, shortcut, search target, saved file, number, warning or word about uncertainty may be lost, and nothing that is calculated or saved changes. `e2e/every_place.py` holds this: it walks 114 places in both languages (every entry of the menu without and with data, the tabs, the four views of a result, the menus, the tools of the thesis, the pages of a study, and 20 names in the search box) and compares the 1,746 things that can be pressed or filled in there, and the titles, with the list written on the baseline. It finds a name that is missing from a page that it walks to, one that is there less often, and one that cannot be used any more. It does not press everything, so a button that is there and does nothing is found by the other browser scripts or not at all; the same is true of shortcuts and of dialogs that open only after an error.

## What there is, and where it goes

| Entry of the outline (`data-menu`) | Pages (`NavSection`) | View | Picture |
|---|---|---|---|
| Start `home` | `home` | `HomeView` | 1 |
| Thesis map `map` | `map`, `ask` | `ThesisMapView`, `AskResultsView` | none |
| Plan `plan` | `plan` | `PlanView` | none |
| My data `data` | `data` | `DataAnalysisView` | none; the brief asks for a clear table with an inspector |
| Analysis `analyse` | `data` with the analysis open | `DataAnalysisView`, `ResultWorkspace`, `ModelEditor`, `ModelExplorer` | 2 (model), 3 (results) |
| Output `outputs` | `outputs`, `versions` | `OutputsView` | 5 |
| Thesis `writing` | `writing`, `chapter`, `thesis`, `words`, `comments`, `reporting`, `papers`, `prior`, `viva` | `ChapterView` and one view for each | 4 |
| R scripts, Study in a folder, How we checked the numbers, Settings | `scripts`; `research`, `analysis`, `results`, `evidence`; `checks`; `settings` | one view for each | none |

## Where the app leaves the pictures on purpose

| In the pictures | In the app, and why |
|---|---|
| A feather as the logo | The hoopoe stays. It is the mark of the app |
| Six stages, some with a tick for "done" | The app has seven stages and four quiet entries. How far a stage is comes from the work itself and is written on Start; a tick beside a page nobody checked would claim too much |
| Invented projects, results, dates and progress | Nothing of them is taken over |
| Green for a hypothesis that holds | No colour says that a result is good. The words and the interval do |
| Teal lines in charts | Drawings have an ink of their own, so that a line is not taken for a button, and so that a file looks the same as before |

## The foundation (first pull request)

- **Colours in three blocks** (`tokens.css`): paper, the light screen (`data-app-screen`, only on the page of the app) and the dark screen. Saved drawings are made on a page without `data-app-screen`, so they keep the colours of paper.
- **The ink of drawings** (`--draw…`) apart from the colour of buttons. On paper it is the same value as before, also in the printed looks.
- **The outline** (`AppShell.tsx`, `frame.css`) in place of the second row, with the same entries in the same order. It folds to its signs, lies over the page in a small window, and lists the sister pages of the Thesis stage while one is open.
- **Room is measured where it is needed** (`room.ts`): two panes ask how wide the work area is, not the window.
- Titles of pages in the plain letters of the app; the serif stays for questions and answers.

## The pages after it

Each piece owns its files and waits for the foundation. The shell, `tokens.css`, `frame.css`, `areas.css`, `base.css` and `components.css` belong to nobody in between; a change there is a pull request of its own.

| Piece | Pages | Files |
|---|---|---|
| 1 | Start, My data | `HomeView`, `home.css`, the data pages, `columns.css`, `joined.css`, `measurements.css`, `questionnaire.css` |
| 2 | Model, results, evidence, figures | `ResultWorkspace`, `components/model`, `result.css`, `explorer.css`, `model-editor.css`, `diagram.css`, `detail-figures.css`, `figure-tools.css`, `workspace.css`, `question.css`, `catalogue.css`, `data-analysis.css` |
| 3 | Chapter, thesis pages, output, saving | `ChapterView`, `OutputsView` and the thesis pages, `chapter.css`, `thesis.css`, `outputs.css`, `papers.css`, `viva.css`, `words.css`, `reporting.css`, `saved-files.css` |

Then the map, Plan, the scripts, the study pages, the checks and the settings, and a run of everything.

**What became of it.**
- Piece 1 (#258) and piece 3 (#257) changed styles and a few views. Piece 2 (#256) puts the drawing of a model first, with its axes beside it.
- The other screens took the frame, the colours and the outline from the foundation. Their page tabs are now words with a line under the open one, as in a result; switches inside a page keep their track. On the map a hypothesis that the data support is no longer written in the teal of the app.
- All 112 browser scripts passed on the joined version, before the last small repairs; the four that these touch passed again after them. 28 saved files are those of the version before, apart from times.
- Closing a look at a column while it is still counted no longer moves the page at the next choice.

## Not tried

A person who did not build the app, a screen reader, a real Windows computer with its own scaling, Microsoft Office, and an ordinary laptop. The largest letters that the app offers are 150 percent.
