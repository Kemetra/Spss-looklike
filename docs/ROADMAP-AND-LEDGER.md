# Thesis Studio — Roadmap, Value Guard & Implementation Ledger

**Branch:** `feat/thesis-studio-v1` (local only; zero commits/pushes made)  
**Global concurrency cap:** Maximum 3 logical lanes (Lane A: Execution & Scientific Integrity, Lane B: Research/Evidence/Reuse, Lane C: UI/UX & Visual Intelligence).

## Implementation Ledger

| Phase | Gate Focus | Status | Evidence / Notes |
|---|---|---|---|
| **P0** | Preflight, branch, apt libs, ADR/Threat/UX docs, Tauri 2 + React + Rust workspace, synthetic fixtures, design tokens & shell | `PASS` | Branch `feat/thesis-studio-v1`; `webkit2gtk-4.1 2.52.6` / `gtk+-3.0 3.24.41`; clean docs & fixtures with real SHA256 manifests. |
| **P1** | Complete vertical slice: workspace import/verify, gate eval, smoke runner, monitor/log tailer, CSV scanner, reopen recovery, integrated UI | `PASS` | Smoke run commits artifacts, sealed passport & final status atomically; reopen persistence verified (`t03`, `t15`). |
| **P2** | V38 realistic adapter (`R/config.R` read-only parse, statuses, disabled items, resume checks) + ECharts Visual Intelligence with table toggles | `PASS` | All V38 stages + disabled conditional entries registered; Forest Plot, Fit Profile, and Reliability charts with Table View toggles. |
| **P3** | Lean F–J capabilities: (F) Knowledge & lineage, (G) Reproducibility passports & diffs, (H) Comparison & reconciliation, (I) Portable archive, (J) Deterministic reports + `eduwell` second adapter | `PASS` | All 5 value proofs automated (`t07`, `t11_t12`, `t13`, `t14`) and exercised end-to-end in Playwright. |
| **P4** | Security/integrity/lifecycle/generalization Rust tests, Vitest UI tests, Playwright rendered E2E + screenshot inspection + visual fixes, final docs | `PASS` (Linux) / `NOT RUN` (Windows) | `cargo fmt/clippy/test` (13/13), `tsc/eslint/vitest` (5/5), `vite build`, Playwright E2E (16/16, 0 console errors, 0 overflow), visual defect loop completed. |
| **P5** | Controlled capability-depth review (planning only; requires owner approval before V2) | `DEFERRED` | Scoped V2/V3 backlog below. |

## Value & Complexity Guard

| Increment | User Problem | Reused Pieces | Value Evidence | Risk / Simplest Alternative |
|---|---|---|---|---|
| Shared `crates/core` + `preview_bridge` | Prove real desktop backend through headless browser inspection without duplicating mocks | Single `AppService` JSON interface | Zero mock divergence in Playwright (16/16 live E2E) | Kept as separate binary, excluded from Tauri runtime |
| Metadata-only SQLite | Persist studies, runs, links, passports without copying raw research data | `rusqlite 0.38` bundled | Reopen preserves links/history (`t15`) | No raw observations stored |
| Deterministic smoke runner (fixture-only) | Validate live execution, tailing, checkpoints & UI where R is absent | Same `JobManager` + `BoundedLogTailer` + `EvidenceScanner` | E2E smoke test passes honestly (`Process Exited` ≠ `Verified`) | Strictly restricted to `synthetic_fixture == true` + smoke entrypoints |
| Relational `evidence_links` DAG | Bidirectional hypothesis↔artifact lineage | SQLite tables + `ProvenanceLink` chip | Clean DAG direction isolates `H1–H3` from `H4` (`t11_t12`) | Avoided graph DB/layout engine |
| ECharts SVG with table toggle | Clear visual inspection of fit, coefficients/CI, and reliability | `ChartFrame` wrapper + `ParsedTable` | Source precision parity; zero threshold bands | Avoided bespoke SVG chart library |
| Deterministic Markdown/CSV reports & ZIP archives | Reproducible handoff without cloud sync | `sha2`, `zip 2.6`, `csv` crates | Checksum-verified relocation & tamper/Zip Slip rejection (`t14`) | Deferred DOCX/PDF/encryption to V2 |

## Scoped V2 / V3 Backlog (Requires Explicit Owner Approval)
1. **V2 — Native Windows CI & MSI/NSIS packaging validation** (Prerequisite: Windows runner + R 4.6.2; Low scientific risk; High operational value).
2. **V2 — Verified real Thesis V38 bundle read-only onboarding** (Prerequisite: owner-selected local analysis root + authorization; Low code risk, strict confidentiality controls).
3. **V2 — Editable academic report export (DOCX/PDF)** (Prerequisite: recurring need + tested template library preserving source IDs/qualifications).
4. **V2 — Opt-in reproducible R environment snapshot/lock (`renv` read-only audit)** (Never auto-installs or alters user installs).
5. **V2 — One additional validated study adapter** (e.g., multilevel/longitudinal R workflow with formal scientific spec & deterministic test fixture).
6. **V3 — Advisory, opt-in local/provider-neutral AI evidence explainer** (Strictly scoped to non-sensitive aggregate outputs; cannot launch runs, change hypotheses, or approve gates).
