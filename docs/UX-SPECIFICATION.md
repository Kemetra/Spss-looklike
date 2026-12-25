# Thesis Studio — UX Specification & Visual System

**Date:** 2026-12-24  
**Scope:** Unified desktop workflow, visual language, tokens, component/state contracts, bilingual EN/AR RTL rules, and visual/accessibility validation record.

## 1. Primary User Profile & Explicit Assumptions
- **Primary user:** Solo doctoral researcher or applied quantitative investigator with strong substantive/domain knowledge, limited desire to write or debug code, and strict requirements for auditability and scientific traceability.
- **Evidence basis:** No fabricated user interviews, surveys, or satisfaction scores. Flows are derived directly from the R3 master mandate and tested through deterministic task-based walkthroughs on fictional fixtures.
- **Core design constraint:** **One Unified Experience** — no separate "simple/expert," "AI," or "owner" modes. Essential evidence and safety gates stay immediately visible; detailed statistics, raw logs, and hashes appear through progressive disclosure.

## 2. Visual Direction: "The Teal Frame"
One coloured frame (section bar, study outline, status line) holds one white work surface. The researcher chose it from three drawn directions.

- The outline on the side lists the study's own path with one state icon per analysis, so the page itself never repeats status.
- A page opens with what the numbers say, then what is still needed, then the values. Hashes, commands, logs and file paths sit in closed disclosures.
- Sections are a heading and a hairline, not cards inside cards.
- There is no success green. Confirmed is a filled mark, anything awaiting review stays hollow, and estimates in figures follow the same rule.
- Page titles describe intervals ("2 intervals above zero"). They never say a hypothesis is supported or proved.

## 3. Information Architecture

| Section | Pages | Primary researcher job |
|---|---|---|
| **Study** | Start page, study summary, prepare a new folder | Open a study, see where it stands and the next step, search, read hypotheses and scales, check file integrity. |
| **Analyse my data** | One page, three steps: check, prepare, analyse | Look at an Excel, CSV or SPSS file and open it, or try the fictional sample; see what looks wrong in the data; turn answers into numbers and make the axes; choose an analysis and columns, read the result in words and tables, save it to Word; save the data with its prepared columns as an SPSS file. |
| **Output** | One page, with the list at the side | Every analysis that was run, in one list: open, rename, reorder or delete a result, add a note, save the list to a file and open it again. |
| **Check the numbers in my thesis** | One page, opened from Output | Open the thesis (.docx) and see which numbers in its tables match a saved result, differ, come from data that has changed, or have no source in the list. |
| **The supervisor's comments** | One page, opened from Output | Open the Word file with comments, or type remarks; write what was done about each; save the table of comments and replies. |
| **Earlier studies** | One page, opened from Output | Say what each earlier study found beside a saved result, see who agrees and who differs, save the table for the discussion. |
| **Analyses** | List, one page per analysis | See each state and what it waits for, read unmet conditions first, run with explicit confirmation, follow or cancel a run. |
| **Results** | Results, all files, compare two sources | Read the hypothesis figure and values, open any aggregate file, check two sources number by number. Restricted files stay hidden. |
| **Report** | Report, explain results, where results come from, backup or move | Preview and save the Word draft, get a plain explanation, trace a result, save or open a copy. |
| **Settings** | One page | Language, location of R, package check, supported study types. No package installation or gate overrides. |

**How we checked the numbers** opens from the status line on every page. It compares known answers (NIST, published SPSS output, a second calculation in Python) with the numbers this computer calculates, saves them to Word, and says what the comparison does not prove.

Rules for a result under **Analyse my data**: it never stands beside choices that did not produce it. After the first Run, a changed choice updates it by itself; until then the old numbers are dimmed and cannot be saved. A new kind of analysis, a new file or an AI suggestion waits for Run. Choices are saved automatically and offered at the next start; if the file changed, nothing runs until the person has checked them.

Rules for **Check the data** and **Prepare the questionnaire**: the app only points out and suggests. Nothing is deleted, reversed, filled in or turned into numbers until the person approves it, every step can be undone, and each result lists the steps behind it.

Rules for **Output**: Run adds an entry; an automatic update changes the entry it belongs to. Numbers are never edited. An entry whose data file has changed says so and keeps its numbers. The list is also kept in the app, so closing it loses nothing. Replacing a list that has unsaved changes asks first, and a deleted entry can be brought back. Opening an output file opens its data only when no other data or saved work is waiting, and never runs an analysis. Tables follow the order and names of SPSS, with the SPSS name beside the Arabic one; the row for equal variances comes first, and a footnote names the row that the sentence uses. The order never decides which test is reported. The whole list, or one entry, goes to Word or Excel as it is on the screen; in Excel each entry has a sheet, and numbers keep all their digits. Every run of an R script that showed something is an entry of its own, with the code that ran and the note that the app did not check its numbers. Opening it never runs it.

Rules for **Check the numbers in my thesis**: the Word file is only read, and nothing from it is kept. A number is called different only when its row and heading are recognised; everything else is "no source found", which the page never calls wrong. Only tables are read, and the page says so.

Rules for **The supervisor's comments**: the Word file is only read. A newer file adds comments and never changes a reply or a state. The app links a comment to a result by itself only when the numbers of the table come from it, and says so; words only lead to a suggestion. A comment without a reply is shown as such in the table.

Rules for **Earlier studies**: "no sufficient evidence" on both sides counts as agreement and is never called proof that there is nothing. Different answers are not called a real difference between two sizes unless R compared the sizes. When a result turns into one about other groups, nothing is judged until the person confirms. The app writes who agrees and who differs, never why.

The status line always shows whether the data is fictional, that files stay local, and whether R was found. A running analysis shows a banner on every page.

## 4. Researcher Journey Map (Happy + Unhappy Paths)

1. **Open & verify study:** Register directory or open fictional demo → read-only SHA256 manifest check → `Ready` / `Hold` / `Incomplete`. *(Unhappy: missing file, altered hash, missing R executable.)*
2. **Understand status & blocker:** View verified stage timeline & open blockers on Overview → click blocker → jump to Analysis gate explanation without reading R code. *(Unhappy: unreviewed Stage 05/MD01, missing `approval_stage06`, disabled future method.)*
3. **Launch & monitor:** Select permitted smoke job (`parallel_preflight` / `ew00_smoke`), confirm worker count & command preview → navigate to Research/Results while running (active job strip persists) → return to Monitor → inspect markers (`START`, `JOINT6`, `LSQ5`, `OP1`, `CHECKPOINT`), warning, measured host metrics, and generated output path. *(Unhappy: competing job blocked, nonzero exit, silent process, ambiguous output association, stale PID after reopen, confirmed cancel.)*
4. **Interpret & compare:** Open generated or historical result → toggle display rounding vs full stored precision → switch chart/table view → compare `seq vs par` (`DirectlyComparable`, 1e-8 check + drift detection), `R OLS vs SPSS 20` (`DirectlyComparable`), `R OLS vs HC3` and `R OLS vs SmartPLS` (`DescriptiveSideBySideDifferentEstimands`). *(Unhappy: failed CFA Heywood warning, NA cells, malformed CSV, missing metadata.)*
5. **Trace & export:** Click `H1` → Plan v1 → Analysis → Run → Artifact → Report (and reverse); inspect sealed Reproducibility Passport; add separate human annotation; preview/export deterministic Markdown/CSV report & aggregate `.zip` archive; relocate/import archive into a fresh folder. *(Unhappy: corrupted archive checksum rejected, Zip Slip rejected, raw source data unavailable marked honestly.)*
6. **Second study reuse:** Switch to `EduWell-2026` — identical unified shell and workflows with zero V38 hardcoded counts or screens.

## 5. Design Tokens (`src/styles/tokens.css`)
- **Frame:** `--frame: #00525A`, `--frame-ink: #E6F3F3`, `--frame-soft: #A9D0D2`
- **Surfaces:** `--surface-paper: #FFFFFF`, `--surface-subtle: #F1F6F6`, `--surface-hover: #E3F1F1`
- **Text:** `--text-primary: #10292C`, `--text-secondary: #3D5659`, `--text-muted: #51676A`
- **Lines:** `--border-subtle: #DBE4E5`, `--border-strong: #8BA3A6`, `--border-focus: #00747D` (white on the frame)
- **Accent:** `--accent: #00747D`, `--accent-hover: #00525A`, `--accent-soft: #E3F1F1`, `--accent-tint: #B5D9DA`
- **States (always with an icon and words):** warning `#674500` on `#FDF4DE`, error `#8F2F1C` on `#FBEEEA`, information `#00525A` on `#E3F1F1`; confirmed and finished use ordinary ink.
- **Type:** Alexandria (bundled, one family for Arabic and Latin), Cascadia Mono or Consolas for paths and commands, `tabular-nums` for numbers.
- **Shape:** radii 6, 9 and 14 px. Only dialogs cast a shadow.
- Charts repeat these colours in `src/components/charts/theme.ts`, because ECharts cannot read CSS variables.

## 6. Component & State Contract Map
| Component | Domain Contracts Consumed | Required States |
|---|---|---|
| `AppShell` | `WorkspaceOverview`, active `RunRecord`, locale | Start page and open study, study outline, running banner, status line, language switch on every page |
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

## 7. Bilingual EN/AR & RTL Rules
- The first launch is Arabic. The switch is in the top bar on every page and the choice is remembered.
- Interface copy lives in `src/i18n/en.ts` and `ar.ts`, or beside its element through `tx(english, arabic)`.
- The Rust core writes English. `tb()` turns its sentences into Arabic or plainer English (`src/i18n/backend.ts`); an unknown sentence shows as written, isolated left-to-right.
- Layout uses CSS logical properties (`margin-inline`, `padding-inline`, `border-inline-start`, `text-align: start`).
- Code identifiers, file paths, SHA256 hashes, R commands, numeric values, confidence intervals, and ECharts canvases stay explicitly `dir="ltr"` (`unicode-bidi: isolate`) so mixed Arabic/English text never reverses numbers or minus signs.
- Original academic source text and variable codes are preserved verbatim without translation or duplication.

### Text size, keyboard and screen readers
- Settings has four text sizes (100, 115, 130 and 150 %). All sizes in the styles are `rem`, so one number on the root scales them. From 130 % the top bar and the status bar may take more than one line.
- The first Tab stop is a link that skips to the page. When a button replaces its own part of the page, focus goes to the new heading (`Chooser.tsx`).
- Every picture made of bars writes its number beside the bar, and column headers of result tables carry `scope="col"`.

## 8. Visual & Usability Test Record
`e2e/verify_ui.py` drives the built interface on copies of the fictional studies. It covers the Arabic first launch, the remembered language, blocked gates, a full smoke run, restricted files, exports, keyboard navigation, and every section in both languages at 1366x840, 1920x1080, 1092x614 and 1024x680 without horizontal overflow.

`e2e/installed_app_smoke.cjs` opens the installed Windows app in CI and visits every section in both languages.
