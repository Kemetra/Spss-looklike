# Thesis Studio — Adapter Authoring Guide

Thesis Studio isolates all study-specific rules behind the `StudyAdapter` trait in [`src-tauri/crates/core/src/adapters/mod.rs`](../src-tauri/crates/core/src/adapters/mod.rs). Core scheduling, security guards, SQLite metadata, gate evaluation, evidence scanning, lineage, passports, comparison reconciliation, archives, and deterministic reporting contain zero study-specific constants.

## Adding a New Trusted Local Study Adapter

1. **Create a new module** under `src-tauri/crates/core/src/adapters/<study_id>.rs` implementing `StudyAdapter`.
2. **Declare analyses carefully** (`AnalysisDefinition`):
   - Assign stable `id`, `stage_code`, `order_index`, `category` (catalog categories include `descriptive`, `reliability_icc`, `efa_cfa_invariance`, `regression`, `sem`, `comparative`, `multilevel`, `longitudinal`, `survival`).
   - Keep unsupported or unvalidated methods `disabled_permanent: true` with an honest `disabled_reason`. Never simulate valid results.
   - Set explicit `max_workers`, `required_packages`, `dependencies`, and `approval_flag`.
3. **Read approvals strictly read-only** (`read_approvals`):
   - Parse authoritative approval flags (e.g., `R/config.R`) without modifying the file or invoking `eval()`.
   - Return `"absent"`, `"false"`, or `"unknown"` whenever missing — gates fail closed.
4. **Update the static audited R bridge** (`src-tauri/resources/r_bridge/invoke_approved.R`):
   - Add an explicit `else if (entrypoint == "...")` branch calling only the approved R function with typed validated args.
   - Zero `eval(parse(...))`, zero shell commands, zero package installation.
5. **Register in `AdapterRegistry::new()`** (`adapters/mod.rs`).
6. **Add a clearly fictional synthetic fixture** under `fixtures/<study_id>_fictional/` with `synthetic_fixture: true` and real SHA256 hashes inside `manifest.json`.
7. **Prove generality:** Add an integration test verifying import, gate denial, optional smoke test, disabled unsupported methods, lineage traversal, archive export/import, and deterministic report generation.

## Scientific Safety Checklist
- [ ] Approved R script exists and is unchanged by the app.
- [ ] Scientific specification and assumptions reviewed externally by researcher/supervisor.
- [ ] Deterministic fictional fixture exists (zero real participant data in Git).
- [ ] No universal CFA/ICC/HTMT2/Holm cutoff bands hardcoded.
- [ ] Failed/inadmissible/`NOT_RUN` outputs preserved verbatim.
