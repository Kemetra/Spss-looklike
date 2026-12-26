# One workspace for a result, and output fit for print

The app calculates well and says honestly what a number means. What held it back was the way a result was laid out. This plan records what was found, the rules that every later piece follows, and the order of the work. R stays the only source of numbers.

## What was found

| Where | What a researcher met |
|---|---|
| List of analyses | 48 analyses in cards that did not fit a laptop screen. No favourites, and nothing said what an analysis needs before it was opened. |
| Choosing columns | The same columns stood in a tray, a menu, a list of boxes and a list of roles, one under the other. |
| Result | One long column. A structural model began with thirteen sentences, then fifteen tables, and its drawing came after the first screen. |
| Regression | Four tables and no drawing of the coefficients. |
| Models | Small still pictures. The numbers behind an arrow had to be looked for in a table. |
| Evidence | Checks of a result stood in tabs beside it with names that did not say that they are checks. |
| Colour | A p-value below .05 was green and one above it red, which reads as success and failure. |
| Files | Nothing showed what a file would hold before it was saved. The answers of single people were in the HTML page unless they were taken out. |
| Drawings | Pictures in dots only. No size on paper, and no lines that stay sharp. |

What was strong and stays: one `AnalysisReport` behind the screen and every file, the looks (SPSS, APA, thesis), the place of each table in parts and cards, the readable R code, the page for a browser, and the names of colours in `tokens.css`.

## The direction

Paper, ink and one instrument colour. White panes stand edge to edge with thin lines between them, without cards inside cards. Two things carry the character of the app: the model as one line (`Satisfaction ← Ease + Interaction`) and the estimate with its interval before its p-value.

Three working screens were built first, with made-up data, and compared with the earlier ones in Arabic and English at 1024, 1366 and 1920 pixels and with letters of 150%:

1. **List of analyses.** An index in three columns that fits one screen, with favourites, what was used lately, and a guide that says what an analysis needs, what it gives and what to keep in mind.
2. **Regression.** Four views of one result.
3. **Structural models (PLS-SEM and CB-SEM).** A drawing to look into.

## Rules for every result

- **Four views of the same report.** *Summary*: the answer, the few numbers that carry it, its drawing. *Scientific details*: every table and note. *Checks and evidence*: what to watch, the checks that can be made, who is in it, how it was calculated. *Publication*: the page as it will be saved. None of them calculates.
- **Letter for letter.** Key numbers and the numbers of a drawing are read from cells of the report's tables through `of` (the ids of a table, its rows and columns). `resultViews.test.tsx` holds this for every sample result in both languages.
- **No template, no loss.** An analysis without key numbers of its own shows who is in it and what its tests say, and has all four views.
- **Significance is not success.** A small p is bold. Green and red belong to usual guides only, always with a sign, and the guide is named. A line for which there is not enough evidence is dashed, a point is hollow, and the words say that this proves nothing.
- **Cautions travel.** What warns the reader stays in a file when the person leaves the sentences out.
- **People stay out.** A file holds no answers of single people, and no table about single people (`people` on a table) unless the person ticks that one. Only the full evidence as a page for a browser can hold them, after the person ticks that they may share them.
- **Presets.** *Publication*: main tables and drawings. *Scientific review*: with the detailed tables and all notes. *Full evidence*: everything.

## Rules for screens

- The choices stand beside the result. The line between them can be moved, the choices fold to a strip, and they fold by themselves when a small window has no room for the first result.
- "Result only" hides the menu and the choices. Esc brings them back.
- One list for columns, which can also be dragged to the outcome.
- Numbers stand in one width, from left to right, in both languages.

## Rules for drawings

- SVG with plain shapes and text, colours from the names in `tokens.css`, words in the colours of words.
- An estimate is drawn with its interval. No drawing has two scales on one side.
- A number never lies on an axis, an item, another number or an arrow that is not its own; `model/layout.test.ts` holds this.
- The kind of a drawing follows its table: estimates with intervals (forest), numbers of pairs (squares with shades and the number in each), parts of 100% (one bar for each row), middle and spread (boxes), and one number in two groups (two marks on a line).
- A drawing that only repeats another one or a table is on the screen and in the full evidence, and not in the chapter or the file for publication.
- The line of an average with its standard deviation, and the line from the lowest to the highest coefficient without one person, look like intervals, so their captions say that they are none.
- What is saved is what is seen, without what was chosen or faded: SVG with its letters inside, PDF, or PNG at 300 or 600 DPI, for a width in centimetres.
- In a file, a drawing is lines with the shapes of its letters, and the dots stay beside them for older programs. In a PDF its words stay words.
- A slide shows the drawing of a result with the sentence that says how to read it. Where the result has several tests, their table has the next slide. Averages and shares stay bars that can be changed in PowerPoint.
- An arrow in a model is the assumption of the researcher, and the drawing says so in words nearby.

## Order of the work

1. The three screens in the app itself, for all analyses.
2. Drawings of the other analyses, each saved as SVG and PNG with a size on paper.
3. Word, PDF, Excel, slides and the page for a browser with the same presets and drawings.
4. The other pages, the installed app on Windows, and a last look at every gate: numbers before and after, both languages, keyboard, sizes and old files.
