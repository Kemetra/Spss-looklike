# Thesis Studio — UX Specification & Visual System

**Date:** 2026-12-24  
**Scope:** Unified desktop workflow, visual language, tokens, component/state contracts, bilingual EN/AR RTL rules, and visual/accessibility validation record.

## 1. Primary User Profile & Explicit Assumptions
- **Primary user:** Solo doctoral researcher or applied quantitative investigator with strong substantive/domain knowledge, limited desire to write or debug code, and strict requirements for auditability and scientific traceability.
- **Evidence basis:** No fabricated user interviews, surveys, or satisfaction scores. Flows are derived directly from the R3 master mandate and tested through deterministic task-based walkthroughs on fictional fixtures.
- **Core design constraint:** **One Unified Experience** — no separate "simple/expert," "AI," or "owner" modes. Essential evidence and safety gates stay immediately visible; detailed statistics, raw logs, and hashes appear through progressive disclosure.

## 2. Visual Direction: a light canvas with white cards
A white menu and bar stand around a light canvas, and the work is on white cards. Teal is kept for what matters: the main button of a page, the chosen entry and the one strong band on Start. (Until 2026-12-25 the menu and the bar were dark teal.)

- For a study in a folder, the outline beside the page lists the study's own path with one state icon per analysis, so the page itself never repeats status.
- A page opens with what the numbers say, then what is still needed, then the values. Hashes, commands, logs and file paths sit in closed disclosures.
- A section (`.sheet`) is one card. A section inside another is a heading and a hairline, never a card inside a card.
- A page has one filled button, `btn btn-primary`, for its main step. Other buttons are white with a thin border, `btn`. A way back is a quiet button above the title. Buttons without words carry a name and a `title`.
- Tabs of a page and switches of a view are one kind of control: a grey track with the chosen one in white.
- Lists, ticks, dots and the arrows of folded parts are drawn by the app, and by Windows itself in its high contrast mode.
- Movement is short (at most 180 ms), says what changed, and stops when Windows asks for less movement.
- There is no success green, and no colour for a small or a large p: a p below .05 is bold and nothing more. Green and red belong to usual guides, with a sign and the name of the guide. Confirmed is a filled mark, anything awaiting review stays hollow, and estimates in figures follow the same rule.
- Page titles describe intervals ("2 intervals above zero"). They never say a hypothesis is supported or proved.

## 3. Information Architecture

The menu follows the order of the work. Its names are the `data-menu` values that the browser scripts use.

| Menu | Pages | Primary researcher job |
|---|---|---|
| **Start** (`home`) | One page | Continue the saved work or open a file; go back to an earlier thesis, copy it or take it out of the list; see the thesis map and the five steps with what is ready in each. |
| **Thesis map** (`map`) | The files, the map, the results beside the chapter | Give the research plan (Word) and the data; see each hypothesis with its columns and its analysis; approve once and have all of them run; read each result beside its part of the chapter, and press any number to see where it came from; ask for a change in words, see all that it touches, and go back to before it. |
| **Plan** (`plan`) | Scales, sample size, rehearsal, choice questions, following responses | Prepare the study before it is sent out, and watch the answers arrive. |
| **My data** (`data`) | Check, prepare, go back in time | Open an Excel, CSV or SPSS file or the fictional sample; see what looks wrong; turn answers into numbers and make the axes; make a copy of the data to try another way; go from one data file of the thesis to another; save the prepared data as an SPSS file. |
| **Analysis** (`analyse`) | The list of all analyses, then one work page per analysis | Find an analysis by group, by name in either language, among the favourites or among those used lately; read what it needs before opening it; choose the columns at the side and read the result beside them. |
| **Output** (`outputs`) | One page with the list beside it; comparing two versions of the data | Every analysis that was run: open, rename, reorder or delete a result, add a note, put the list or one result in Word, Excel, PDF or one report page (HTML, with or without the answers of each person), choose the look of the tables. |
| **Thesis** (`writing`) | One list in three groups, each tool on its own page | **Write:** results chapter, papers of the thesis, earlier studies, names and words. **Check:** numbers in the thesis, the supervisor's comments. **Defend:** viva questions, slides. |
| **R scripts** (`scripts`) | One page | Write and run a script, install R libraries, make a screen for a command. |
| **Study in a folder** (`study`) | Summary, analyses, results, report, each with its study outline | The gated studies: see each state and what it waits for, run with explicit confirmation, read results, save the report. |
| **How we checked the numbers** (`checks`) | One page | See below. |
| **Settings** (`settings`) | One page | Language, text size and theme; what the open thesis has of its own (look, decimals, stars, what its new analyses begin with, language of its files); the level that never changes and where R is; the optional AI; the app inside Claude; my settings in a file, and the way back to the original ones. |

The menu folds to its icons for a wider page, and the app remembers it; each icon then says its name when it is pointed at. The bar above has the **File** menu, the name of the open thesis with what is saved of it, the open data file, the box that finds any page, analysis or saved result (Ctrl K), and the language switch, on every page.

Rules for the **list of analyses**: every analysis has one place in `src/views/catalogue.ts`, with a short name and search words in both languages; one without a place does not compile. The whole list is one screen on an ordinary laptop. Rare choices of an analysis are folded under "More choices", which says so when one of them is in use.

**How we checked the numbers** opens from the menu on every page. It compares known answers (NIST, published SPSS output, a second calculation in Python) with the numbers this computer calculates, saves them to Word, and says what the comparison does not prove.

Rules for **the four views of a result**: a result is one report in four views (`ResultWorkspace.tsx`), and none of them calculates. **Summary** has the answer, the few numbers that carry it and its drawing. **Scientific details** has every table and note with a list of them beside it. **Checks and evidence** has what to watch, the checks that can be made, who is in the result and how it was calculated. **Publication** shows the page as it will be saved, with what goes in it (`publication.ts`). Key numbers (`presentation.ts`) are read from cells of the tables, letter for letter; an analysis without key numbers of its own still has all four views. The app remembers whether a person begins with the summary or with the tables. A warning never leaves a file when the sentences are left out. The answers of single people, and tables about single people such as those who pull a regression most, are in a file only after the person asks for them by name. A file that leaves such a table out says so in its notes. On the page these tables have no number, so that every other table has the same number on the page and in the file.

Rules for **the drawing of a model** (`components/model`): it shows the relationships, the measurement or both, with the numbers that the person chose on the arrows, and everything that is known about the arrow or axis that was pressed. A relationship without enough evidence is dashed and never missing. The drawing can be moved, made larger, put on the whole window and used with the keyboard. What is saved is what is seen, as SVG or as PNG with 300 or 600 DPI. Numbers never lie on each other, on an axis or on an arrow that is not their own (`layout.test.ts`).

Rules for the **thesis map**: it is the way through the other pages, and never a second place for the same work: the columns it makes are on My data, its results in Output, its hypotheses in the results chapter. Reading a plan sends nothing. The person ticks the sections that may be sent, sees who gets them and what stays, and presses Send; the answers of people are never sent. A hypothesis stands on the map in the plan's own words, and one that is not in the plan is left out and counted. A step that does not fit the file is dropped, never repaired. A hypothesis without a column says what the file lacks and is not tested with another column. What only the person knows (an item to turn round, whether everybody answered once) is asked once for the whole map, before the approval, and nothing is filled in for them. The approval writes the plan with its time into Output before the first result. Everything works without the assistant too: the app takes the hypotheses from the plan, and the person chooses the columns and the analyses. The drawings of results show the value with its 95% interval, never a bar that starts above zero. A number in the text can be pressed when a table of that hypothesis has the same number; the others stay plain text.

Rules for **a request**: it is written in the box under the results, or in **Ask for a change** in the top bar of any page, and a comment of the supervisor can be handed over with one button. Nothing is sent and nothing changes when it is written: the page first says what is sent and to whom, and then shows everything that would change, each line with its own **Edit** and **Take out**. Changes are of four kinds only: people who are left out (or come back), items of a scale, a new hypothesis or analysis, and another analysis of a hypothesis. What the request asks beyond them stands in its own words under "No change was found". The numbers of people in the preview are counted by the app from the file, never by the assistant. An answer in words that the file does not have is asked about before the approval. A change after the first results is written in the results chapter with its time and the person's own reason, or a line to fill in, and a hypothesis that came after them is marked as one. Results from before a change stay in Output, the last change can be taken back with the same numbers as before, and where the answer of a hypothesis became another one, the page shows the earlier answer beside it. Without the assistant the person chooses the same changes by hand on the same page.

Rules for a result under **Analysis**: it never stands beside choices that did not produce it. After the first Run, a changed choice updates it by itself; until then the old numbers are dimmed and cannot be saved. A new kind of analysis, a new file or a step opened from a proposed plan waits for Run. While Run cannot be pressed, the first missing choice is named beside it. A plan runs only after **Approve**, puts each result in Output, and never changes the result on the page. Choices are saved automatically, at the latest two seconds after a change and once more before the window closes, and offered at the next start; if the file changed, nothing runs until the person has checked them.

Rules for **Check the data** and **Prepare the questionnaire**: the app only points out and suggests. Nothing is deleted, reversed, filled in or turned into numbers until the person approves it, every step can be undone, and each result lists the steps behind it.

Rules for **Output**: Run adds an entry, and what was asked for with Run is never replaced by a result about other columns. An automatic update changes the entry on the page only when another option of the same question was chosen, or when a table of separate columns got more of them; otherwise it adds one. The same choices again on the same data add nothing. Numbers are never edited. An entry whose data file has changed says so and keeps its numbers. The list is also kept in the app, so closing it loses nothing. When it cannot be kept, every page says so until it can. An entry that this version cannot read stays in the file and is counted on the page. Replacing a list that has unsaved changes asks first, and a deleted entry can be brought back. Opening an output file opens its data only when no other data or saved work is waiting, and never runs an analysis. Tables follow the order and names of SPSS, with the SPSS name beside the Arabic one; the row for equal variances comes first, and a footnote names the row that the sentence uses. The order never decides which test is reported. The whole list, or one entry, goes to Word, Excel or PDF as it is on the screen, with its drawings and how to read them; in Excel each entry has a sheet, and numbers keep all their digits. An entry opens at its name, with the answer first, then the main numbers and the drawing (a model can be looked into here too), then the other sentences, the warnings and every table. What only a careful reader asks for is folded under "More details"; it goes to the report page and to Excel, and not to the files that are handed in. Every run of an R script that showed something is an entry of its own, with the code that ran and the note that the app did not check its numbers. Opening it never runs it.

Rules for **menus**: File holds everything about the thesis as a file, and a button elsewhere does the same through the same code. A menu keeps an entry that cannot be used now and says why under its name; it never hides it. The rare actions on one thing (a result, a thesis in the list) are in its "⋯", and the same list opens with the right mouse button. The browser's own list is closed everywhere but in fields and on marked text, because its "Refresh" and "Save as" know nothing of the thesis. The file of a thesis is called a thesis, never a project, workspace or output file.

Rules for **moving between theses**: a thesis is one `.tsout` file with its results, chapter, names, words, look and the place of its data, never the rows. Going to another one saves the changes of the open one in its own file first; without a file yet, or when its place is gone, the person is asked, and another place is offered. Results, words, preparation, choices and the place of the data all count as changes. An empty list comes from a new thesis, never from emptying the open one. A file that cannot be read leaves the open thesis as it is. When the data file has moved, the results still open and the page asks where it is. **Save as** goes on in the new file; **Make a copy** writes the file of a thesis a second time and stays where the person is; the open thesis has to be saved first, because the copy is made of its file. Taking a thesis out of the list never touches its file. Nothing moves while an analysis runs.

Rules for **opening a file**: a file is shown before it is used, and nothing in it is changed. `table_file.rs` tells what a file is by what is in it and not by its name, so an Excel file called `.csv` opens, and a file that holds no table (PDF, Word, a web page, Numbers, one with a password, a damaged one) gets one sentence that says what to do. A zip with one table in it opens as that table. For a new file the app looks for the row of the names below titles, group headings and the extra rows of a survey tool, says where it found them, and offers another row or none (`FileNotes.tsx`, above the first rows). What could change numbers is a question and never happens by itself: names that look like somebody's answers, and numbers written with a comma. One question at a time, and the names come first. A row of totals at the end is pointed out. How the file was read is saved with it (`reading`), so it opens the same way every time; without one it is read by the rule from before there was a choice, so older results do not move, except where a number with a thousands mark (1,200 or 1.200) was read wrongly before. Such a number is read by what the rest of the file shows, and the column says so where a doubt is left. Another sheet opens at once unless there is something to decide, and sheets of a file that were only opened do not stay in the list. When the data of a thesis are not in their place, the app looks beside the file of the thesis for the same name with exactly the same contents, and says so.

Rules for **the data files of a thesis**: each data file has one entry (`src/views/dataShelf.ts`) with its own preparation and choices, and so has each copy of it. A copy is inside the thesis only; it is never a second file on the computer, and the file of the person never changes. The list is on the page **My data** (`DataFiles.tsx`) once there is more than one entry. What is open goes back to its entry before anything else opens, so coming back finds it as it was. A result carries the name of the copy that it came from, on the page and in every saved file, and a run on a copy never changes a result of its original. Taking an entry out keeps its results, and can be undone. The fictional sample never stands in the list. The saved thesis holds all entries (`data`), never the rows; with more than one, its version is 2, and an older app says that it needs a newer one instead of dropping them. Data on another computer of a network (`\\server`) are not opened by themselves when this computer never used that place: the page shows the place, and the person decides.

Rules for **What do I do now?**: at most three steps under a result, from `src/views/nextSteps.ts`; a new kind of analysis does not compile without its rule. A step reads, checks or writes. None suggests another test because a difference was not found; there the first step is to keep the result as it is.

Rules for **dragging**: it is always a second way. Files go onto the window from outside (`useFileDrop.ts`), and columns from the row of names onto a place marked `data-drop` (`ColumnTray.tsx`, with pointer events, because on Windows the window keeps the dragging of the browser for files). A place takes exactly what its list takes.

Rules for **settings**: a choice about how results look belongs to one thesis. It is saved in the file of the thesis, a changed one is a change to save, and a new thesis begins with a copy of the choices for new ones, so changing one thesis never changes another (`src/look.ts`). Two choices are what a new analysis of the thesis begins with: the words for the mean and the number of resamples. They fill in its form, where they can be changed, and never touch a result that is there. A setting never changes a calculation without running it again. Numbers can have two digits, but not where that would show zero for a value that is not zero, or move a value across its usual guide; a p-value always has three. Stars stand beside the p-value and never in its place, and a table with stars says what they mean. The settings file (`.tsset`, `src/settingsFile.ts`) holds the language, the text size, the theme and the choices for new theses, never a key, a place on the computer or a word of the work; opening one shows what would change first.

Rules for **colours and themes**: every colour has a name in `src/styles/tokens.css`, once for the light theme and once for the dark one, and no other style file or component types a colour, except the printed looks in `looks.css` (`theme.test.ts` checks this, and that the names can be read on what they stand on). The dark theme is `data-theme="dark"` on the page and no media rule, because saved drawings take the styles of the app with them. It is for the screen only: everything saved is the same in both themes, and what looks like paper stays white (`.on-paper`: the looks of SPSS, APA and the thesis, samples, slides, charts for saving). A drawing whose words say "the darker, the higher" keeps its scale. The theme is light until the person chooses dark or "as in Windows" (`src/theme.ts`).

Rules for **How this was calculated**: the fold under every result of the app names the level, the intervals that its tables have, the people used, the file with its fingerprint, the day and the programs (`how` in `analysisReport.ts`). Saved files keep the same line as a footnote. Notes that a reader needs beside the numbers stay in sight, and so does the name of the copy of the data, when a result comes from one.

Rules for **two languages**: the language of the files is a choice apart from the screen. `thesisWords.ts` replaces whole names before a report is built and the supervisor's words after it, so numbers and decisions are the same in both. A new page shows a result with `useReport` and saves with `useThesisFiles`. The app translates nothing by itself and counts what has no translation yet.

Rules for **Check the numbers in my thesis**: the Word file is only read, and nothing from it is kept. A number is called different only when its row and heading are recognised; everything else is "no source found", which the page never calls wrong. Only tables are read, and the page says so.

Rules for **The supervisor's comments**: the Word file is only read. A newer file adds comments and never changes a reply or a state. The app links a comment to a result by itself only when the numbers of the table come from it, and says so; words only lead to a suggestion. A comment without a reply is shown as such in the table.

Rules for **Earlier studies**: "no sufficient evidence" on both sides counts as agreement and is never called proof that there is nothing. Different answers are not called a real difference between two sizes unless R compared the sizes. When a result turns into one about other groups, nothing is judged until the person confirms. The app writes who agrees and who differs, never why.

The foot of the menu always says that files stay local and whether R was found. Fictional data says so on its own pages. A running analysis shows a banner on every page.

## 4. Researcher Journey Map (Happy + Unhappy Paths)

1. **Open & verify study:** Register directory or open fictional demo → read-only SHA256 manifest check → `Ready` / `Hold` / `Incomplete`. *(Unhappy: missing file, altered hash, missing R executable.)*
2. **Understand status & blocker:** View verified stage timeline & open blockers on Overview → click blocker → jump to Analysis gate explanation without reading R code. *(Unhappy: unreviewed Stage 05/MD01, missing `approval_stage06`, disabled future method.)*
3. **Launch & monitor:** Select permitted smoke job (`parallel_preflight` / `ew00_smoke`), confirm worker count & command preview → navigate to Research/Results while running (active job strip persists) → return to Monitor → inspect markers (`START`, `JOINT6`, `LSQ5`, `OP1`, `CHECKPOINT`), warning, measured host metrics, and generated output path. *(Unhappy: competing job blocked, nonzero exit, silent process, ambiguous output association, stale PID after reopen, confirmed cancel.)*
4. **Interpret & compare:** Open generated or historical result → toggle display rounding vs full stored precision → switch chart/table view → compare `seq vs par` (`DirectlyComparable`, 1e-8 check + drift detection), `R OLS vs SPSS 20` (`DirectlyComparable`), `R OLS vs HC3` and `R OLS vs SmartPLS` (`DescriptiveSideBySideDifferentEstimands`). *(Unhappy: failed CFA Heywood warning, NA cells, malformed CSV, missing metadata.)*
5. **Trace & export:** Click `H1` → Plan v1 → Analysis → Run → Artifact → Report (and reverse); inspect sealed Reproducibility Passport; add separate human annotation; preview/export deterministic Markdown/CSV report & aggregate `.zip` archive; relocate/import archive into a fresh folder. *(Unhappy: corrupted archive checksum rejected, Zip Slip rejected, raw source data unavailable marked honestly.)*
6. **Second study reuse:** Switch to `EduWell-2026` — identical unified shell and workflows with zero V38 hardcoded counts or screens.

## 5. Design Tokens (`src/styles/tokens.css`)
- **Menu and bar:** `--shell` and its ink, line, hover and field colours; nothing else sets their colours
- **Teal ink:** `--frame: #00525A`
- **Surfaces:** `--surface-canvas: #F3F7F7`, `--surface-paper: #FFFFFF`, `--surface-subtle: #F1F6F6`, `--surface-hover: #E3F1F1`
- **Text:** `--text-primary: #10292C`, `--text-secondary: #3D5659`, `--text-muted: #51676A`
- **Lines:** `--border-subtle: #DFE8E8`, `--border-button: #C5D4D5`, `--border-strong: #6F8A8D` (fields), `--border-focus: #00747D` (white on the band of Start)
- **Accent:** `--accent: #00747D`, `--accent-hover: #00525A`, `--accent-soft: #E3F1F1`, `--accent-tint: #B5D9DA`
- **States (always with an icon and words):** warning `#674500` on `#FDF4DE`, error `#8F2F1C` on `#FBEEEA`, information `#00525A` on `#E3F1F1`; confirmed and finished use ordinary ink.
- **Type:** Alexandria (bundled, one family for Arabic and Latin), Cascadia Mono or Consolas for paths and commands, `tabular-nums` for numbers.
- **Shape:** radii 7, 10 and 16 px. Shadows rise with the layer: `--shadow-control`, `--shadow-card`, `--shadow-lift` (a card under the pointer), `--shadow-list` (menus), `--shadow-dialog`.
- Charts repeat these colours in `src/components/charts/theme.ts`, because ECharts cannot read CSS variables.

## 6. Component & State Contract Map
| Component | Domain Contracts Consumed | Required States |
|---|---|---|
| `AppShell` | `WorkspaceOverview`, active `RunRecord`, locale | Menu, open file, study outline, running banner, language switch on every page |
| `FileMenu` | `useTheses`, recent theses, `useExport` | Nothing yet, not saved in a file, saved, changed, saving, running analysis; an entry that waits says why |
| `ActionMenu` | `Act`, `Entry` | Closed, open under its button or at the pointer, entry that cannot be used with its reason, entry that deletes; works with the keyboard alone |
| `ThesisList` | Recent theses | Open thesis marked, others with their "⋯", empty list not shown |
| `FindBox` | Pages, analyses, saved results | Closed, found in groups, nothing found; works with the keyboard alone |
| `StatusBadge` | `ProcessStatus`, `ScientificStatus`, `GateStatus`, `ComparabilityCategory` | Never uses success green for merely finished process (`FinishedProcess` ≠ `Verified`) |
| `GateCard` | `GateEvaluation` | `pass`, `blocked`, `review_required`, `unknown`, `disabled`; shows blocker, timestamp, next action, human owner |
| `MetricCard` | Value, unit, `source`, `scope` | Actual N, `—` (unknown/NA, never `0`), host-wide vs per-job scope label |
| `StudyTrack`, `NextStep` | `outline.ts` stages | One current stage; locked stages say what they wait for |
| `HypothesisFigure` | Coefficient `ParsedTable`, constructs, hypotheses | File order, robust band with conventional line, hollow until confirmed, terms without an estimate named |
| `Disclosure` | Title, hint | Closed by default; content mounts when opened |
| `EvidenceTable` | `ParsedTable` | Full precision vs display rounding, `NA` chip, malformed warning banner, horizontal scroll + sticky header, never sorts by p-value by default |
| `ChartFrame` | `ParsedTable` + chart spec | `dir="ltr"` isolation, title/estimator/N/warnings/source link, Chart ↔ Table view toggle, no universal fit bands |
| `LogViewer` | `LogSnapshot` | Empty, waiting for log, partial line, truncated notice, silent elapsed timer, escaped literal text, bounded height |
| `ConfirmDialog` | Title, irreversible warning, details, confirm callback | Keyboard focus trap, Escape cancel, focus return to opener, explicit acknowledgment checkbox for high-risk actions |
| `ProvenanceLink` | Entity kind (`hypothesis`, `plan`, `analysis`, `run`, `artifact`, `report`) + ID | Direct cross-section navigation preserving stable IDs |
| `EmptyState` | Loading / Empty / Error / Unknown / Restricted | Clear next safe action, never blank screen |

### Result tables and drawings
- The app's own look has thin lines between all rows and columns, shaded headings, and every second row shaded. The first column, which names the row, is set off by a stronger line and stays in sight when a wide table slides. SPSS, APA and thesis looks keep their own rules.
- Two headings that say the same thing twice, such as the ends of an interval, share one heading above both (`sharedHeadings`).
- A lowest, middle or highest answer is written without ".000" when its whole column is made of whole numbers.
- Every drawing is one SVG made with `Chart.tsx`: the names of its lines, sides and values are inside it. `figureWords.ts` writes its title and the "How to read it" sentences, which never say more than the test does. A new kind of drawing needs both.
- `tableFigures.ts` draws tables: one line in its list of plans says which columns of a table hold the estimate, its interval and its p-value. Every number and its text is a cell of a table (`tableFigures.test.ts`). A drawing that only repeats another one or a table has `again`, and stays out of the results chapter and of the *Publication* file.
- A drawing gives way to its table where it would mislead or could not be read: more than about 30 rows, amounts of very different size on one scale, or two slopes without evidence of a turn.
- Every drawing on the screen has two buttons (`Titled` in `ReportFigures.tsx`). *See it larger* opens it in the whole window: + and −, 0 for all of it, Ctrl with the wheel, dragging, Esc. *Save the drawing* asks for the width on paper (8.5, 16 or 24 cm), says how small the smallest letters will be, and writes PNG at 300 or 600 DPI, SVG or PDF. A saved drawing is the light one, whatever the theme is, and holds plain shapes, letters and colours that other programs read: no `foreignObject`, no names of colours (`pictureFile.ts`).
- In files a drawing is lines and stays sharp at any size. `drawPicture.tsx` gives each drawing twice: dots, and an SVG with its words (`linesOf`). The Rust side (`drawing.rs`) turns the letters into shapes for Word, PowerPoint and the page for a browser, because programs differ in their fonts and in how they set Arabic; a PDF keeps the words, so they can be searched and read aloud. Word and PowerPoint also hold the dots, for older versions. Excel holds dots at three times the size. A drawing with a letter that no font of the computer has goes in as dots.
- The letters of drawings travel with the app (`src-tauri/resources/drawing_fonts`), so a file looks the same whatever is installed.
- Names in a drawing are measured and broken by `Words.tsx`, which also sets their direction from their own letters.

### Text of a result
- IBM Plex Sans Arabic (`--font-read`) is for what is read: sentences, drawings, tables and notes. Alexandria is for the interface and page titles.
- Sizes: answer 1.125 rem, explanation 1.0625, title of a drawing or table 1, English name and cells 0.875, headings and notes 0.8125. No others.
- More space before a title (32 px) than between it and its table (8 px). Lines stay near 80 letters and are never justified.
- Order: answer, explanation, drawing, how to read it, tables, notes, and last the line that says where the numbers come from.
- The first sentence stands out as the answer, unless it is only the first line of a list (`isAnswer`).
- An English name stands on a line of its own without brackets; the brackets stay in the text for screen readers and copying (`.bracket`).
- p stands inside its sentence, before the full stop. A bracket of numbers is one left-to-right piece that never breaks (`setText`).

## 7. Bilingual EN/AR & RTL Rules
- The first launch is Arabic. The switch is in the top bar on every page and the choice is remembered.
- Interface copy lives in `src/i18n/en.ts` and `ar.ts`, or beside its element through `tx(english, arabic)`.
- The Rust core writes English. `tb()` turns its sentences into Arabic or plainer English (`src/i18n/backend.ts`); an unknown sentence shows as written, isolated left-to-right.
- Layout uses CSS logical properties (`margin-inline`, `padding-inline`, `border-inline-start`, `text-align: start`).
- Code identifiers, file paths, SHA256 hashes, R commands, numeric values, confidence intervals, and ECharts canvases stay explicitly `dir="ltr"` (`unicode-bidi: isolate`) so mixed Arabic/English text never reverses numbers or minus signs.
- Original academic source text and variable codes are preserved verbatim without translation or duplication.

### Text size, keyboard and screen readers
- Settings has four text sizes (100, 115, 130 and 150 %). All sizes in the styles are `rem`, so one number on the root scales them. From 130 % the top bar may take two lines, and the menu scrolls on its own.
- The first Tab stop is a link that skips to the page. When a button replaces its own part of the page, focus goes to the new heading (`Chooser.tsx`).
- Keys: Ctrl+N new thesis, Ctrl+O open, Ctrl+S save, Ctrl+Shift+S save as, Ctrl+K find. In Output, F2 renames the open result and Alt+↑ or Alt+↓ moves it. They go by the place of the key, so they work while the keyboard writes Arabic. Ctrl+S on the R scripts page saves the script. F5, Ctrl+R and Ctrl+P do nothing, because they would load the screen again or print its buttons.
- In a menu the arrows, Home, End, the first letter, Enter, Escape and Tab work as in Windows, and focus goes back to the button.
- Every picture made of bars writes its number beside the bar, and column headers of result tables carry `scope="col"`.

## 8. Visual & Usability Test Record
`e2e/verify_ui.py` drives the built interface on copies of the fictional studies. It covers the Arabic first launch, the remembered language, blocked gates, a full smoke run, restricted files, exports, keyboard navigation, and every section in both languages at 1366x840, 1920x1080, 1092x614 and 1024x680 without horizontal overflow.

`e2e/thesis_map.py` goes from an invented plan and invented answers to the saved chapter, with a pretend assistant and without one, in both languages, at 1366 and 1024 pixels and with the largest text.

`e2e/drawings.py` enlarges a drawing with the keyboard, saves it in every kind of file in both languages, compares its numbers with the tables, and checks that both themes save the same picture.

`e2e/installed_app_smoke.cjs` opens the installed Windows app in CI and visits every section in both languages.
