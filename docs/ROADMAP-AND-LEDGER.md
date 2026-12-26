# Thesis Studio — Roadmap, Value Guard & Implementation Ledger

**Branch:** `main` (V1 merged at `e07d0a8`; V2.1 + V2.2 + V3 delivered via `feat/thesis-studio-v2-v3`)  
**Global concurrency cap:** Maximum 3 logical lanes (Lane A: Execution & Scientific Integrity, Lane B: Research/Evidence/Reuse, Lane C: UI/UX & Visual Intelligence).

## Implementation Ledger

| Phase | Gate Focus | Status | Evidence / Notes |
|---|---|---|---|
| **P0** | Preflight, branch, apt libs, ADR/Threat/UX docs, Tauri 2 + React + Rust workspace, synthetic fixtures, design tokens & shell | `PASS` | `webkit2gtk-4.1 2.52.6` / `gtk+-3.0 3.24.41`; clean docs & fixtures with real SHA256 manifests. |
| **P1** | Complete vertical slice: workspace import/verify, gate eval, smoke runner, monitor/log tailer, CSV scanner, reopen recovery, integrated UI | `PASS` | Smoke run commits artifacts, sealed passport & final status atomically; reopen persistence verified (`t03`, `t15`). |
| **P2** | V38 realistic adapter (`R/config.R` read-only parse, statuses, disabled items, resume checks) + ECharts Visual Intelligence with table toggles | `PASS` | All V38 stages + disabled conditional entries registered; Forest Plot, Fit Profile, and Reliability charts with Table View toggles. |
| **P3** | Lean F–J capabilities: (F) Knowledge & lineage, (G) Reproducibility passports & diffs, (H) Comparison & reconciliation, (I) Portable archive, (J) Deterministic reports + `eduwell` second adapter | `PASS` | All 5 value proofs automated (`t07`, `t11_t12`, `t13`, `t14`) and exercised end-to-end in Playwright. |
| **P4** | V1 security/integrity/lifecycle/generalization Rust tests, Vitest UI tests, Playwright rendered E2E + screenshot inspection + visual fixes, final docs | `PASS` (Linux) / `NOT RUN` (Windows) | Merged on `main` (`e07d0a8`). Windows since then: [Windows guide, section 5](USER-GUIDE-WINDOWS.md#5-checked-on-windows-and-not-run). |
| **V2.1** | Pure-Rust APA 7 `.docx` & printable HTML5 export, SVG/3× PNG chart export, Onboarding Manifest Wizard + `scripts/generate_manifest.py`, Generic `custom_r_study` adapter (`study_config.json`), read-only `renv.lock` Environment Doctor + passport sealing, Linux+Windows GitHub Actions CI | `PASS` (Linux) / `NOT RUN` (Windows) | Rust `t17`, `t18`, `t19` PASS; Vitest 7/7 PASS; Playwright XML validation & E2E checks PASS; screenshots `13`, `17` inspected. |
| **V2.2** | Interactive 5-column ECharts `LineageGraphChart` (RTL-aware), Global Evidence Search (excluding restricted CSV contents), `EvidenceTable` & artifact sidebar filters, `DiagnosticOverviewChart`, `ComparisonSensitivityChart` | `PASS` (Linux) | Rust `t20` PASS; Playwright checks & screenshots `14`, `15` inspected. |
| **V3** | Advisory, opt-in, aggregate-only Explainer (`deterministic_offline` EN/AR default + `127.0.0.1` loopback-only pure-Rust HTTP LLM mode); restricted/binary/external-host blocking; save draft as separate human annotation | `PASS` (Linux) | Rust `t21` PASS; Playwright AR draft & annotation save verified; screenshot `16` inspected. |
| **Quality round, 2026-12-26** | Numbers against other programs, interrupted work, four whole studies, files | `PASS` (Linux) / see the page for `NOT RUN` | [What was wrong, what holds it, what was measured](plans/2026-12-26-excellence-round.md); [verification matrix](VERIFICATION-MATRIX.md). |
| **R inside the installer, 2026-12-26** | One program to install: R 4.6.2 and the 17 suggested libraries come with the app | See section 5 of the guide for what is checked and what is `NOT RUN` | [Which R the app uses, and what comes with it](USER-GUIDE-WINDOWS.md#when-something-stops-you); list with fingerprints: `scripts/r_runtime.json`. |

## Value & Complexity Guard

| Increment | User Problem | Reused Pieces | Value Evidence | Risk / Simplest Alternative |
|---|---|---|---|---|
| Pure-Rust OpenXML `.docx` & HTML5 | Ready-to-edit APA 7 thesis deliverables without Word/LibreOffice/heavy crates | `zip 2.6` + `parse_csv_evidence` | Valid XML verified in Rust `t17` & Python `ET.fromstring`; deterministic `docx_sha256` | Minimal styled OpenXML; no external fonts/CDNs |
| `GenericStudyAdapter` (`custom_r_study`) | Onboard arbitrary future R studies without editing Rust code | Existing `StudyAdapter` trait + `invoke_approved.R` | `custom_study_fictional` runs end-to-end (`t18`) with zero core changes | Strictly validates `R/*.R` containment & identifier syntax |
| `renv.lock` Environment Doctor | Reproducibility without bundling multi-GB R libraries or risking auto-upgrades | `runtime.rs` + `ReproducibilityPassport` | Flags missing/mismatched versions & prints copyable manual R commands (`t19`) | Never executes package install automatically |
| 5-column ECharts `LineageGraph` & Search | Explore complex study relationships and locate warnings fast | Relational SQLite links + ECharts SVG | Clickable swimlanes (`t20`, screenshot `14`); restricted CSV rows never indexed | Avoided graph DB/external search engine |
| V3 Advisory Explainer | Draft cautious bilingual results text from aggregate evidence | `parse_csv_evidence` + `std::net::TcpStream` | Refuses restricted files & external URLs (`t21`); tags outputs advisory-only | Zero cloud SDKs; no gate/hypothesis mutations |

## Remaining External Validation (Requires the Owner's Computer & Authorization)
1. **A person's own Windows 10/11 computer**: SmartScreen, screen scaling, the saved file in Microsoft Word. The installer and the first journey pass on GitHub's Windows Server; see [Windows guide, section 5](USER-GUIDE-WINDOWS.md#5-checked-on-windows-and-not-run).
2. **`renv.lock` audit against the researcher's own R installation**.
3. **Verified real Thesis V38 bundle read-only onboarding** (owner-initiated local root using Manifest Wizard or `scripts/generate_manifest.py`, keeping raw data and restricted files untouched).
