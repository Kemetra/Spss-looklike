# Thesis Studio — Windows Desktop User & Launch Guide

> **Notice:** This V1 repository was built and verified on Linux (using synthetic fictional fixtures). Native Windows WebView2 execution, Job Object cancellation, R 4.6.2 invocation, real Thesis V38 bundle onboarding, and MSI/NSIS installer packaging remain explicitly marked **`NOT RUN`** until executed on a Windows machine.

## 1. Prerequisites on Windows 10/11
- **Existing R installation** (e.g., R 4.6.2) with your already-approved study packages installed. Thesis Studio **never** changes R or your own packages. Libraries you install on the **R scripts** page go to a separate folder of the app.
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
1. **Register local analysis root (or use the Manifest Wizard):** Open **Research → Register Local Folder** for an existing `manifest.json`, or click **Manifest Wizard** to scan a local folder read-only, automatically exclude raw/sensitive files (`.csv`, `.sav`, `.rds`), pick `thesis_v38`, `eduwell_2026`, or `custom_r_study` (Generic Adapter with `study_config.json`), and generate `manifest.json`.
2. **Audit R & `renv.lock` (read-only):** Open **Settings → R & `renv.lock` Environment Doctor**. Compare installed R and packages against your study's lockfile and copy the manual `renv::restore(prompt = TRUE)` / `install.packages(...)` commands to run yourself in R if needed — Thesis Studio never modifies R automatically.
3. **Review scientific gates & search evidence:** Use **Quick Evidence Search** on **Research** to jump straight to hypotheses, warnings (e.g., `Heywood`), runs, or artifacts (restricted CSV contents are never indexed). Open **Analysis & Monitor** to inspect gate checks (`Operational`, `Provenance`, `Academic Approval`, `Technical Admissibility`, `Interpretation Review`).
4. **Run only authorized workflows:** Inspect the read-only command preview (`Rscript --vanilla invoke_approved.R ...`), worker cap, and confirm explicitly. Closing the app window while an active job runs is blocked to protect process ownership.
5. **Inspect results, charts & compare:** Open **Results & Compare**. Filter artifacts and table rows read-only, toggle `Display: 4 decimals` vs `Full source precision`, inspect Diagnostic/Invariance/HTMT2/Forest/Fit/Sensitivity charts, and export publication-grade **SVG** or **PNG (3×)** images.
6. **Lineage graph, academic export & advisory explainer:** Open **Evidence & Reports** to explore the interactive 5-column **Visual Lineage Graph**, diff sealed Reproducibility Passports (including `renv.lock` SHA256), export **APA 7 `.docx` + Printable HTML5 (PDF) + Markdown + CSV** bundles (with an in-app **Printable Preview** modal), pack/import SHA256-verified `.zip` archives, or draft cautious EN/AR summaries in **Advisory Explainer** (offline default or opt-in `127.0.0.1` loopback-only local LLM; aggregate public outputs only).
7. **Arabic / English RTL:** Click `العربية (RTL)` / `English (LTR)` in the top bar at any time without duplicating screens or changing variable identifiers.

## 4. Onboarding Your Real Thesis V38 Workspace (Owner-Initiated Only)
1. Ensure you have your extracted local analysis root (with `R/config.R`, `R/run_parallel.R`, and timestamped `outputs/`).
2. Generate a read-only `manifest.json` either via **Research → Manifest Wizard** or from the command line:
   ```powershell
   python scripts/generate_manifest.py C:\Research\V38_Root --study-id thesis_v38_real --title "Thesis V38" --adapter thesis_v38
   ```
   (This hashes scripts, docs, and `renv.lock` read-only without modifying `R/config.R` or raw data.)
3. Launch Thesis Studio and register the root folder. Historical Stage 00–05, MD01, and MI01 outputs are imported read-only. Never rerun completed stages merely to populate dashboards.
4. Only launch MI01 continuation or Stage 06/07/08 after genuine external approvals are documented and verified.
