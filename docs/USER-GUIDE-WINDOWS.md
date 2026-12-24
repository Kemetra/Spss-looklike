# Thesis Studio — Windows Desktop User & Launch Guide

> **Notice:** This V1 repository was built and verified on Linux (using synthetic fictional fixtures). Native Windows WebView2 execution, Job Object cancellation, R 4.6.2 invocation, real Thesis V38 bundle onboarding, and MSI/NSIS installer packaging remain explicitly marked **`NOT RUN`** until executed on a Windows machine.

## 1. Prerequisites on Windows 10/11
- **Existing R installation** (e.g., R 4.6.2) with your already-approved study packages installed. Thesis Studio **never** installs, updates, or removes R or its packages.
- **Rust toolchain** (MSVC target), **Node.js 20+**, **pnpm**, and **WebView2 Runtime** (preinstalled on modern Windows 10/11).

## 2. Launching Locally in Development or Building Installer
```powershell
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm tauri dev     # Launch desktop app locally
# Optional local package (no code signing / no publishing):
pnpm tauri build
```
Uninstalling or resetting Thesis Studio metadata **never** deletes your research workspace directory. Metadata lives separately in your OS app data directory (`thesis_studio_metadata.sqlite`).

## 3. Daily Research Workflow
1. **Register local analysis root:** Open **Research → Register Local Folder**, select the authorized study directory containing `manifest.json` (never arbitrary parent folders). Thesis Studio verifies SHA256 hashes read-only and marks the study `Ready`, `Hold`, or `Incomplete`.
2. **Review scientific gates:** Open **Analysis & Monitor**. Every blocked analysis explains which gate failed (`Operational`, `Provenance`, `Academic Approval`, `Technical Admissibility`, or `Interpretation Review`), the blocking source, owner, and next safe action. You cannot bypass gates from the UI.
3. **Run only authorized workflows:** Inspect the read-only command preview (`Rscript --vanilla invoke_approved.R ...`), worker cap (conservative recommendation based on physical cores and available RAM), and confirm explicitly. One study job runs at a time. Closing the app window while an active job runs is blocked to protect process ownership.
4. **Monitor & recover safely:** The **Active Job Status Strip** stays visible across every tab. Check process status separately from scientific status — process exit `0` enters `Review Required`, never automatic `Verified`. Cancellation requires confirmation and verifies PID identity via Windows Job Object / process start time. After unexpected shutdown, reopen checks PID identity and flags dead/reused processes as `Interrupted` or `Recovery Required`.
5. **Inspect results & compare:** Open **Results & Compare**. Toggle `Display: 4 decimals` vs `Full source precision`. `NA` values are preserved (never zero). Restricted branch-level/influence/CV artifacts are hidden by default. Use **Comparison Studio** to check comparability FIRST before inspecting numerical diffs (`1e-8` parity tolerance for compatible OLS specs; side-by-side only for HC3 or SmartPLS composite estimates).
6. **Trace lineage, export reports & archives:** Open **Evidence & Reports** to traverse `Hypothesis ↔ Plan ↔ Analysis ↔ Run ↔ Artifact`, diff immutable Reproducibility Passports, export deterministic Markdown/CSV summaries (preserving warnings and `NOT_RUN` outcomes), or pack/import SHA256-verified `.zip` evidence bundles.
7. **Arabic / English RTL:** Click `العربية (RTL)` / `English (LTR)` in the top bar at any time without duplicating screens or changing variable identifiers.

## 4. Onboarding Your Real Thesis V38 Workspace (Owner-Initiated Only)
1. Ensure you have your extracted local analysis root (with `R/config.R`, `R/run_parallel.R`, and timestamped `outputs/`).
2. Add a read-only `manifest.json` referencing `adapter_id: "thesis_v38"` and the SHA256 digests of your frozen scripts/documents (never modify `R/config.R` through the app).
3. Launch Thesis Studio and register the root folder. Historical Stage 00–05, MD01, and MI01 outputs are imported read-only. Never rerun completed stages merely to populate dashboards.
4. Only launch MI01 continuation or Stage 06/07/08 after genuine external approvals are documented and verified.
