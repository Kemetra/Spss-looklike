# Thesis Studio — Acceptance Matrix (R3 Master Mandate)

*Status values: `PASS`, `FAIL`, `NOT RUN` (with explicit reason).*

## Section 8 Validation Areas (1–16)
| # | Validation Area | Expected Proof | Status | Evidence / Notes |
|---|---|---|---|---|
| 1 | Scientific integrity | SHA256 fixture unchanged before/after; absent/false/unknown approval blocks every analysis that needs one; exit 0 never unlocks gates | `PASS` | Rust `t01_scientific_integrity_gates_and_source_immutability`, `t15_reopen_persistence_and_altered_manifest_hold`; Playwright `main_model_blocked_no_bypass`, `smoke_job_completed_not_auto_verified`. |
| 2 | Command boundary | Reject arbitrary cmds, stage injection, traversal, symlink escape, invalid workers, foreign paths; handle Unicode/Arabic & spaces | `PASS` | Rust `t02_command_boundary_injection_traversal_symlink_and_unicode_paths` (Arabic + spaces dir, symlink escape, `..`, stage injection, worker bounds). Windows reparse points `NOT RUN`. |
| 3 | Job orchestration | Smoke completion, nonzero exit, partial artifacts, silent process, slow/partial logs, truncation, competing run, stale PID reopen, Unix cancel, ambiguous output | `PASS` | Rust `t03`, `t03b` (real Unix process-group cancel + PID reuse guard), `t09`, `t16` (real `/bin/sh` exit 2). Windows: `windows_cancel_tests.rs` `w01`, `w02` stop real R and its child processes in CI. |
| 4 | Resume / provenance | Incompatible checkpoint denied; compatible fixture accepted; prior history preserved | `PASS` | Rust `t04_resume_fingerprint_validation` (matching vs mutated `source_config_sha256`). |
| 5 | Result integrity | Malformed CSV, `NA` != `0`, extreme floats, Robust vs Scaled, OLS vs HC3, negative/inadmissible visible, precision preserved, restricted hidden | `PASS` | Rust `t05_and_t06`, Vitest `EvidenceTable`, Playwright `precision_toggle_and_na_preserved`, `inadmissible_model_visible`, `restricted_hidden_by_default`. |
| 6 | Privacy | No raw data in Git/SQLite/telemetry; default archive/report omits restricted files & absolute paths | `PASS` | `.gitignore`, Rust `t05_and_t06` (SQLite table check + restricted omission), `t14` (default archive scrubs root path and omits restricted files). |
| 7 | Generalization | `eduwell_fictional` works end-to-end with zero core changes and nothing of the first example in it | `PASS` | Rust `t07_generalization_second_study_eduwell_end_to_end`, Playwright `eduwell_second_adapter_isolated` & `eduwell_catalog_no_leak`. |
| 8 | Experience | Keyboard nav, focus return, empty/blocked/error states, high-DPI/scaling, responsive layouts | `PASS` | Vitest `ConfirmDialog`, Playwright `confirm_dialog_escape`, `keyboard_nav_tabs`, 0 horizontal overflow across `1366x840` EN/RTL, `1920x1080`, `1092x614` (125%), `1024x680` (min). |
| 9 | Performance | Bounded memory log tailing (5,000 lines), orchestration overhead measured separately from R compute | `PASS` | Rust `t09` & `t16`: 5,000 log lines bounded <=2,000 lines / <=512 KiB in <500ms. Playwright open overview ~1.1–1.8s; smoke workflow ~4.7s. |
| 10 | Packaging | Local Tauri Linux compile/check; Windows installer & uninstall check | `PASS` (GitHub Windows Server) / `NOT RUN` (a person's own computer) | Linux `cargo clippy` / `cargo test` / `preview_bridge` / `tauri` crate compile cleanly (`0` warnings). Windows: the NSIS installer is built, installed, used from Excel to Word, installed again and removed in `windows-installer.yml`. MSI is not built. What is left: [Windows guide, section 5](USER-GUIDE-WINDOWS.md#5-checked-on-windows-and-not-run). |
| 11 | Research knowledge & lineage | Forward & reverse links across 2 adapters; append-only plan revision v2; missing links visible | `PASS` | Rust `t07`, `t11_t12` (incl. `plan_revision` upstream & zero `H4` leak into the reverse trace of the main model), Playwright `bidirectional_lineage_verified`. |
| 12 | Passport & gate integrity | Sealed SHA256 passport, explicit unknowns, passport diff, historical limitations, UI cannot bypass backend gates | `PASS` | Rust `t03`, `t11_t12`, `t15`; Playwright `08_evidence_lineage_passport.png`. |
| 13 | Reconciliation | Exact parity, `1e-8` pass & drift detection, OLS vs HC3, different N, SmartPLS incompatible, unknown metadata, no winner picking | `PASS` | Rust `t13` (seq vs par drift on `SPACE`, R vs SPSS match + `RENTED_HOME` `missing_right`, OLS vs HC3, SmartPLS incompatible); Playwright `comparison_seq_par_drift_detected`, `comparison_smartpls_incompatible`. |
| 14 | Portability & report integrity | Export/import at relocated path, Zip Slip/tamper/collision/executable rejection, deterministic Markdown/CSV regeneration | `PASS` | Rust `t05_and_t06`, `t14`; Playwright `report_exported`, `archive_export_and_relocated_import`. |
| 15 | R3 UI/UX & visual intelligence | E5 proofs 1–7, rendered screenshots inspected, EN + AR RTL, chart/table parity | `PASS` | All 13 screenshots captured & visually inspected; 6 visual/lineage defects caught and fixed; 0 console errors. |
| 16 | Cross-lane integration | Single contracts across Lanes A/B/C, zero mock-only critical paths, max 3 lanes | `PASS` | Single `AppService` shared by Tauri commands and loopback `preview_bridge`. |

## Explicit `NOT RUN` Items (Environment Boundaries)
1. **OS scaling (125%, 150%) on Windows, and any launch on a person's own Windows 10/11 computer** — `NOT RUN`. The launch itself passes on GitHub's Windows Server, also where WebView2 was missing before the installation.
2. **The saved Word file in Microsoft Word itself, SmartScreen, antivirus programs, managed computers, Windows on ARM** — `NOT RUN`.
3. **R 4.0 to 4.2 on Windows, and R's own installer pages pressed by hand** — `NOT RUN`. The Windows journey uses the R that comes with the app, and the newest R when that one is damaged.
4. **Onboarding and historical import of a real thesis folder** — `NOT RUN` (owner-selected local root not attached; zero real thesis data accessed).

The full list of what was and was not checked on Windows: [Windows guide, section 5](USER-GUIDE-WINDOWS.md#5-checked-on-windows-and-not-run).

## E5 Mandatory UX Value Proofs (1–8)
| # | Proof | Status | Evidence |
|---|---|---|---|
| 1 | Open fictional study, see gate, next safe action, blocked run explanation, no false PASS | `PASS` | `01_research_overview_en.png`, `02_gate_blocked_main_model.png`, `main_model_blocked_no_bypass`. |
| 2 | Launch smoke job, navigate away (banner persists), return, inspect progress/warnings/artifact | `PASS` | `03_active_job_banner.png`, `04_monitor_smoke_complete.png`, `persistent_active_job_banner`. |
| 3 | Finding → evidence → hypothesis/plan/run & reverse; compare compatible + incompatible runs | `PASS` | `07_comparison_studio.png`, `08_evidence_lineage_passport.png`, `bidirectional_lineage_verified`. |
| 4 | Deterministic report preview + confidentiality-safe local archive export | `PASS` | `09_report_preview.png`, `report_exported`, `archive_export_and_relocated_import`. |
| 5 | Second distinct fictional study (`eduwell_fictional`) in unified UI | `PASS` | `11_eduwell_second_study.png`, `12_eduwell_catalog.png`. |
| 6 | Keyboard, focus, color-independent labels, contrast, mixed AR/EN RTL, 1366×840 / 1920×1080 / 125% / min window | `PASS` | `10_arabic_rtl_overview.png`, `keyboard_nav_tabs`, 0 overflow across all tested viewports. |
| 7 | Visual inspection of rendered fictional screenshots + defect fix loop | `PASS` | Inspected twice with `view_file`; fixed unquoted `ICC(2,1)`, DAG `H4` leak, narrow timeline/blocker layout, Execution History width, RTL bidi tokens, manifest column wrapping, and ForestPlot `0 (null ref)` placement. |
| 8 | Lean footprint check (no extra pages/libs without job-to-be-done) | `PASS` | 5 unified nav areas, Vanilla CSS, ECharts only, no graph DB or AI/cloud deps. |

## R2 Capability-Depth Matrix (F–J)
| Capability | V1 Lean Implementation | Demonstrated Value | Status | Deferred to V2+ |
|---|---|---|---|---|
| **F** Research Knowledge & Lineage | Append-only plan revisions, hypotheses, constructs, typed DAG forward/reverse links | Clean `plan_revision -> hypothesis -> analysis -> run -> artifact` traversal across 2 adapters; zero sibling hypothesis leak (`H4` isolated from the main model) | `PASS` | Rich document management |
| **G** Reproducibility Passport & Gates | Sealed JSON passport + SHA256, unknown fields, diff, 5-category fail-closed gates | Reopen persistence preserves past passports; altered `R/config.R` triggers `Hold` and blocks launch | `PASS` | Auto `renv` lock restoration |
| **H** Run Comparison & Reconciliation | Comparability gate first, `(model, term, stat)` stored-precision alignment, `1e-8` tolerance, external tables + Markdown export | Detects `0.0057` drift on `SPACE`, matches SPSS within `1e-8` (flagging `RENTED_HOME` `missing_right`), suppresses diff for HC3 & SmartPLS | `PASS` | Automated PDF/proprietary parsers |
| **I** Research Archive & Portability | Aggregate-default `.zip`, manifest SHA256, omissions, safe import & relocation | Rejects Zip Slip, executables, tampered SHA256, collisions; relocates cleanly marking `source_data_unavailable` | `PASS` | Encryption-at-rest, sync daemons |
| **J** Deterministic Report & Extensible Catalog | Deterministic Markdown/CSV + human annotations + `StudyAdapter` trait (`garden`, `eduwell`) | Identical `content_sha256` regeneration; restricted rows excluded; `eduwell` & `custom_r_study` run with zero core changes | `PASS` | Validation on a real thesis folder |

## V2.1 + V2.2 + V3 Capability Verification Matrix
| # | Capability Suite | Expected Proof | Status | Evidence / Notes |
|---|---|---|---|---|
| V2.1-1 | Academic APA 7 DOCX & Printable HTML5 + SVG/3× PNG Export | Deterministic `.docx` valid Zip/XML, Arabic `<w:bidi/>`, `NA` preserved, restricted excluded, `@media print` HTML, SVG/PNG chart export | `PASS` (Linux) | Rust `t17`, Vitest `ChartFrame`, Playwright `academic_bundle_docx_xml_valid` (`zipfile` + `ET.fromstring`) & `printable_preview_modal`. |
| V2.1-2 | Onboarding Manifest Wizard & Generic `custom_r_study` Adapter | Read-only scan excludes raw/sensitive data; refuses overwrite unless flagged; generates `manifest.json` + starter `study_config.json`; blocks gated custom analyses; rejects `../evil.R`; CLI `--help` passes | `PASS` (Linux) | Rust `t18`, `scripts/generate_manifest.py --help`, Playwright `manifest_wizard_scan_verified` & `custom_study_diagnostic_chart`, screenshot `17`. |
| V2.1-3 | Read-Only R & `renv.lock` Environment Doctor + CI Workflow | Parses `renv.lock`, detects locked R `4.6.2`, flags missing packages, prints copyable manual R commands (zero auto-install), seals `renv_lock_sha256` in passport, adds `ubuntu-latest` + `windows-latest` CI | `PASS` | Rust `t19`, Playwright `env_doctor_renv_verified`, screenshot `13`, `.github/workflows/ci.yml`. |
| V2.2-1 | Visual 5-Column Lineage Graph, Global Search, Table Filters & Extra Charts | Interactive ECharts swimlanes (`0..4`), RTL-aware, click focuses inspector; global search finds `Heywood` & never leaks `SYNTH_P0001`; `EvidenceTable` filter keeps `NA`; `DiagnosticOverviewChart` & `ComparisonSensitivityChart` render | `PASS` (Linux) | Rust `t20`, Vitest `EvidenceTable filtering`, Playwright screenshots `14`, `15`. |
| V3-1 | Advisory Aggregate-Only Explainer (EN/AR + Loopback-Only LLM) | Offline deterministic EN/AR drafts with SHA256 citations & scrubbed root path; saves draft as separate annotation; blocks `RestrictedConfidential` & non-loopback URLs (`https://example.com`) with `GateBlocked` | `PASS` (Linux) | Rust `t21`, Playwright `advisory_explainer_ar_verified`, screenshot `16`. |
