# Thesis Studio — UX Specification & Visual System (R3 Lane C)

**Date:** 2026-12-24  
**Scope:** Unified desktop workflow, visual language, tokens, component/state contracts, bilingual EN/AR RTL rules, and visual/accessibility validation record.

## 1. Primary User Profile & Explicit Assumptions
- **Primary user:** Solo doctoral researcher or applied quantitative investigator with strong substantive/domain knowledge, limited desire to write or debug code, and strict requirements for auditability and scientific traceability.
- **Evidence basis:** No fabricated user interviews, surveys, or satisfaction scores. Flows are derived directly from the R3 master mandate and tested through deterministic task-based walkthroughs on fictional fixtures.
- **Core design constraint:** **One Unified Experience** — no separate "simple/expert," "AI," or "owner" modes. Essential evidence and safety gates stay immediately visible; detailed statistics, raw logs, and hashes appear through progressive disclosure.

## 2. Two Visual Directions Evaluated

| Criterion | Direction A: **Archival Monograph** (Selected) | Direction B: Dense Analytical Console |
|---|---|---|
| Palette & surface | Warm alabaster canvas (`#F7F6F2`), crisp white evidence sheets (`#FFFFFF`), ink charcoal (`#181D24`), scholarly slate-blue accent (`#1E4E79`), subtle stone borders (`#E2DFD7`). | Cool dark-gray slate chrome, multi-pane IDE splitter grid, high-contrast teal/neon highlights. |
| Reading ergonomics | High long-form reading comfort for hypotheses, SAP provenance, Arabic/English mixed text, and warning explanations. Calm, non-alarmist tone. | Fatiguing for prose-heavy academic documentation and RTL bilingual reading; mimics proprietary developer IDEs. |
| Evidence-first clarity | Generous breathing room, crisp hairline tables, `tabular-nums`, restrained semantic chips where color is never the sole indicator. | Encourages ornamental dashboards, cramped widgets, and excessive visual chrome. |
| Decision | **Selected** — best fits a serious doctoral research ledger and evidence monograph across 1366×768 and 1920×1080 Windows laptops. | Rejected — feels like a DevOps monitor or SPSS clone rather than an auditable research workspace. |

## 3. Information Architecture (5 Compact Areas Covering 10 Logical Experiences)

Persistent top **Workspace Header** shows active study title, adapter ID/version, freeze verification chip, runtime availability, EN/AR direction toggle, and (whenever a job is active) a persistent **Active Job Status Strip** visible from every screen.

| Nav Area | Logical Experiences Covered | Primary Researcher Job |
|---|---|---|
| **1. Research** | Research Library/Workspace, Research Overview, Research Knowledge | Register/open study roots, verify SHA256 freeze manifest, see verified stage status and open blockers, inspect hypotheses/constructs/plan revisions and forward lineage links. |
| **2. Analysis & Monitor** | Analysis Workspace, Live Execution | Browse approved catalog + disabled conditional methods, read exact blocking gate reasons, preview typed R command, launch permitted smoke/approved job with explicit confirmation, watch live progress/blocks/checkpoints/host CPU-RAM/logs, cancel safely or recover orphans. |
| **3. Results & Compare** | Results Explorer, Comparison Studio | Inspect aggregate CSV evidence tables (source precision vs display rounding, `NA` distinct from `0`, restricted files hidden), view context-aware ECharts visualizations with tabular toggle, inspect warnings/RDS attachments, reconcile two runs/external tables with comparability gate first. |
| **4. Evidence & Reports** | Evidence & Lineage, Report Composer | Traverse forward/reverse lineage (`Hypothesis ↔ Plan ↔ Analysis ↔ Run ↔ Artifact ↔ Report`), inspect immutable Reproducibility Passports & diffs, compose/export deterministic Markdown/CSV reports with human annotations, export/import portable SHA256-verified `.zip` archives. |
| **5. Settings** | Settings & Diagnostics | Inspect detected R/Rscript executable & package inventory (read-only), host CPU/RAM snapshot, adapter registry, and local display preferences (precision, locale). Zero package installation or gate overrides. |

## 4. Researcher Journey Map (Happy + Unhappy Paths)

1. **Open & verify study:** Register directory or open fictional demo → read-only SHA256 manifest check → `Ready` / `Hold` / `Incomplete`. *(Unhappy: missing file, altered hash, missing R executable.)*
2. **Understand status & blocker:** View verified stage timeline & open blockers on Overview → click blocker → jump to Analysis gate explanation without reading R code. *(Unhappy: unreviewed Stage 05/MD01, missing `approval_stage06`, disabled future method.)*
3. **Launch & monitor:** Select permitted smoke job (`parallel_preflight` / `ew00_smoke`), confirm worker count & command preview → navigate to Research/Results while running (active job strip persists) → return to Monitor → inspect markers (`START`, `JOINT6`, `LSQ5`, `OP1`, `CHECKPOINT`), warning, measured host metrics, and generated output path. *(Unhappy: competing job blocked, nonzero exit, silent process, ambiguous output association, stale PID after reopen, confirmed cancel.)*
4. **Interpret & compare:** Open generated or historical result → toggle display rounding vs full stored precision → switch chart/table view → compare `seq vs par` (`DirectlyComparable`, 1e-8 check + drift detection), `R OLS vs SPSS 20` (`DirectlyComparable`), `R OLS vs HC3` and `R OLS vs SmartPLS` (`DescriptiveSideBySideDifferentEstimands`). *(Unhappy: failed CFA Heywood warning, NA cells, malformed CSV, missing metadata.)*
5. **Trace & export:** Click `H1` → Plan v1 → Analysis → Run → Artifact → Report (and reverse); inspect sealed Reproducibility Passport; add separate human annotation; preview/export deterministic Markdown/CSV report & aggregate `.zip` archive; relocate/import archive into a fresh folder. *(Unhappy: corrupted archive checksum rejected, Zip Slip rejected, raw source data unavailable marked honestly.)*
6. **Second study reuse:** Switch to `EduWell-2026` — identical unified shell and workflows with zero V38 hardcoded counts or screens.

## 5. Design Tokens (`src/styles/tokens.css`)
- **Surfaces:** `--surface-canvas: #F7F6F2`, `--surface-paper: #FFFFFF`, `--surface-subtle: #F0EEE8`, `--surface-hover: #EAE6DC`, `--surface-ink-band: #181D24`
- **Text:** `--text-primary: #181D24`, `--text-secondary: #4B5563`, `--text-muted: #667085`, `--text-on-accent: #FFFFFF`
- **Borders:** `--border-subtle: #E2DFD7`, `--border-strong: #C8C3B8`, `--border-focus: #1E4E79`
- **Accent:** `--accent: #1E4E79`, `--accent-hover: #173E61`, `--accent-soft: #EBF2F8`
- **Semantic states (ALWAYS paired with text label + icon, never color alone):**
  - Ready / Verified / Within tolerance: `--state-ok-fg: #1F5E3B`, `--state-ok-bg: #EBF5EE`, `--state-ok-border: #B7DEC5`
  - Review required / Partial / Hold / Different estimands: `--state-warn-fg: #854D0E`, `--state-warn-bg: #FEF6E7`, `--state-warn-border: #F2D694`
  - Blocked / Failed / Inadmissible / Drift / Error: `--state-err-fg: #991B1B`, `--state-err-bg: #FDEEEE`, `--state-err-border: #F3BDBD`
  - Process running / Informational / Smoke: `--state-info-fg: #1E4E79`, `--state-info-bg: #EBF2F8`, `--state-info-border: #B8D2E8`
  - Not run / Unknown / Disabled / Missing: `--state-muted-fg: #475467`, `--state-muted-bg: #F2F4F7`, `--state-muted-border: #D0D5DD`
- **Typography:** `--font-sans` (`"Inter", "IBM Plex Sans Arabic", "Segoe UI", "Tahoma", system-ui, sans-serif`), `--font-mono` (`"JetBrains Mono", "Cascadia Mono", ui-monospace, monospace`), `font-variant-numeric: tabular-nums` on all numeric cells and metrics.
- **Spacing & Radii:** 4 px scale (`--sp-1: 4px` … `--sp-8: 32px`), restrained radii (`--r-sm: 4px`, `--r-md: 6px`, `--r-lg: 8px`), minimal elevation (`--shadow-sm` for popovers/dialogs only — hairline borders for paper sheets).

## 6. Component & State Contract Map
| Component | Domain Contracts Consumed | Required States |
|---|---|---|
| `AppShell` | `Workspace`, `RunRecord` (active), locale (`en`/`ar`) | Active/no workspace, persistent running banner, EN/AR RTL flip |
| `StatusBadge` | `ProcessStatus`, `ScientificStatus`, `GateStatus`, `ComparabilityCategory` | Never uses success green for merely finished process (`FinishedProcess` ≠ `Verified`) |
| `GateCard` | `GateEvaluation` | `pass`, `blocked`, `review_required`, `unknown`, `disabled`; shows blocker, timestamp, next action, human owner |
| `MetricCard` | Value, unit, `source`, `scope` | Actual N, `—` (unknown/NA, never `0`), host-wide vs per-job scope label |
| `StageTimeline` | `AnalysisCatalogItem[]`, `RunRecord[]` | `verified`, `review_required`, `inadmissible`, `not_run`, `blocked`, `disabled`, `running` |
| `EvidenceTable` | `ParsedTable` | Full precision vs display rounding, `NA` chip, malformed warning banner, horizontal scroll + sticky header, never sorts by p-value by default |
| `ChartFrame` | `ParsedTable` + chart spec | `dir="ltr"` isolation, title/estimator/N/warnings/source link, Chart ↔ Table view toggle, no universal fit bands |
| `LogViewer` | `LogSnapshot` | Empty, waiting for log, partial line, truncated notice, silent elapsed timer, escaped literal text, bounded height |
| `ConfirmDialog` | Title, irreversible warning, details, confirm callback | Keyboard focus trap, Escape cancel, focus return to opener, explicit acknowledgment checkbox for high-risk actions |
| `ProvenanceLink` | Entity kind (`hypothesis`, `plan`, `analysis`, `run`, `artifact`, `report`) + ID | Direct cross-section navigation preserving stable IDs |
| `EmptyState` | Loading / Empty / Error / Unknown / Restricted | Clear next safe action, never blank screen |

## 7. Bilingual EN/AR & RTL Rules
- Single unified codebase; language toggle switches `<html lang="en|ar" dir="ltr|rtl">`.
- Layout uses CSS logical properties (`margin-inline`, `padding-inline`, `border-inline-start`, `text-align: start`).
- Code identifiers, file paths, SHA256 hashes, R commands, numeric values, confidence intervals, and ECharts canvases stay explicitly `dir="ltr"` (`unicode-bidi: isolate`) so mixed Arabic/English text never reverses numbers or minus signs.
- Original academic source text and variable codes are preserved verbatim without translation or duplication.

## 8. Visual & Usability Test Record
*Verified 2026-12-24 via Playwright Chromium (`e2e/verify_ui.py`) against isolated sandbox copies of fictional synthetic fixtures.*
| Check | Target | Status |
|---|---|---|
| Rendered screenshots (EN + AR RTL + EduWell + charts + comparison + monitor + lineage + report) | Fictional fixtures only (`13` PNGs inspected via `view_file`) | `PASS` |
| Viewports `1366x840` EN/RTL, `1920x1080`, `1092x614` (125% scale), `1024x680` (min window) | Zero unwanted horizontal overflow/clipping (`scrollWidth <= clientWidth + 2`) | `PASS` |
| Keyboard-only Tab/Enter/Escape & modal focus return | Nav tabs operable by Enter; Escape closes `ConfirmDialog` | `PASS` |
| Color-independent status labels & contrast | Visible icon + text labels on `#F7F6F2` / `#FFFFFF` (`Process Exited` ≠ `Verified`) | `PASS` |
| Windows native WebView2 launch & OS scaling | Windows 10/11 | `NOT RUN` (Linux VM) |

**Visual & Data Defects Caught and Fixed During Inspection:**
1. Unquoted `ICC(2,1)` in `stage03` synthetic fixture CSV flagged `Malformed CSV` by strict parser — fixed by quoting `"ICC(2,1)"`.
2. `plan_revision` hub links caused reverse trace from `stage06_seq` to include sibling hypothesis `H4` (`mi01_resume`) — fixed DAG direction to `plan_revision -> defines -> hypothesis -> addressed_by -> analysis` (`t11_t12` + E2E assert).
3. Narrow `StageTimeline` title column and wrapping `Inspect Gate` button — widened left overview column (`.grid-overview: 1.35fr 1fr`) and added non-wrapping `.timeline-actions`.
4. `Execution History` table clipped `Scientific` and `Output` columns inside `split-analysis` — moved full-width below the split panel.
5. Mixed-bidi punctuation on Arabic RTL `Study ID` / `Freeze` / `Root` tokens — wrapped in `.ltr-isolate`; made artifact sidebar sticky & scrollable; shortened manifest SHA256 display to 10-char prefix so all columns fit cleanly.
6. `ForestPlotChart` `0 (null ref)` reference label collided with bottom x-axis `0` tick under inverted y-axis — moved label to `position: "start"` above the top plot edge.
