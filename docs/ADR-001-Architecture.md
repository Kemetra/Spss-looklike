# ADR-001: Thesis Studio V1 Architecture

**Status:** Accepted  
**Date:** 2026-12-24  
**Scope:** Local-first Windows desktop research workspace (V1 vertical slice through R3 P4)

## Context
Thesis Studio orchestrates an existing, researcher-installed R runtime and previously approved statistical scripts without becoming a statistical engine itself. It must preserve confidential research artifacts locally on disk, prevent arbitrary command execution, expose exact provenance and scientific gates, and remain reusable across unrelated studies beyond its first adapter (`thesis_v38`).

## Decision
1. **Desktop shell:** **Tauri 2** (`src-tauri/`) with a minimal capability set (`core:default`, `dialog:allow-open`, `dialog:allow-save` — **no** unrestricted `fs` or `shell` permissions). Zero web server, zero Electron runtime, zero Docker, zero cloud backend, and zero telemetry in V1.
2. **Presentation layer:** **React 19 + TypeScript + Vanilla CSS + ECharts + lucide-react**, bundled by Vite and managed with `pnpm`. Vanilla CSS with logical properties provides full EN/AR RTL layout control without framework bloat. ECharts renders accessible, data-backed visual intelligence plots with mandatory tabular alternatives.
3. **Shared pure Rust core:** `src-tauri/crates/core` implements all domain logic, security guards, SQLite metadata persistence, gate evaluation, adapter registry, process execution, bounded log tailing, CSV evidence parsing, lineage, reproducibility passports, comparison reconciliation, archive import/export, and deterministic reporting.
4. **Metadata-only SQLite:** `rusqlite` (`0.41`, `bundled` feature — explicitly avoiding `0.44`'s default `ffi-sqlite-wasm-rs` feature) stores **only** application metadata, workspace registrations, run pointers, approval references, lineage links, passports, annotations, and comparison records in the app data directory. Raw observations, RDS binaries, and full statistical output files stay read-only in the owner-selected workspace directory.
5. **Process execution boundary:**
   - `RealRscriptRunner` spawns `Rscript --vanilla <invoke_approved.R>` directly via `std::process::Command` with typed arguments and **zero shell interpolation**. On Windows it assigns children to a Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`) for verified process-tree ownership and cancellation; on Unix it spawns into a dedicated process group (`setpgid(0, 0)`).
   - `DeterministicSmokeRunner` exists strictly for `synthetic_fixture == true` workspaces and allowlisted smoke tests (`parallel_preflight`, `ew00_smoke`) so environments without R (such as this Linux CI/dev VM) can prove the full orchestration, log-tailing, artifact discovery, passport sealing, and UI workflows without inventing statistical results or unlocking inferential stages.
6. **Development/E2E preview bridge:** `src-tauri/crates/preview_bridge` is a separate crate (never bundled in the installer, linked into or started by the main Tauri executable) bound strictly to `127.0.0.1` that dispatches JSON requests to the exact same `AppService` methods used by Tauri commands. This ensures automated Playwright visual/E2E verification runs against the real React UI + real Rust core + real SQLite + real filesystem rather than a divergent mock layer.

## Layer Boundaries
```text
React Presentation (src/)
  -> Typed Gateway (src/api/client.ts)
    -> Tauri 2 Commands (src-tauri/src/lib.rs) [desktop]
       OR Dev Preview Bridge (src-tauri/crates/preview_bridge) [E2E only]
      -> AppService (src-tauri/crates/core/src/service.rs)
        -> AdapterRegistry (v38, eduwell) + GateEvaluator + JobManager
          -> RealRscriptRunner -> invoke_approved.R -> Rscript
          -> DeterministicSmokeRunner (synthetic fixture smoke ONLY)
        -> SqliteStore (metadata only) + Read-only EvidenceScanner
```

## Consequences & Trade-offs
- **Pros:** Lightweight Windows footprint, strong OS-level process/path boundary, single source of truth shared between desktop binary and E2E verification, zero R script mutations, trivial second-study reuse via `StudyAdapter` trait.
- **Cons / Known Environment Limits:** On Linux without R or Windows hardware, native Windows Job Object termination, R 4.6.2 invocation, real Thesis V38 bundle verification, and MSI/NSIS packaging remain explicitly recorded as `NOT RUN` until verified on the target Windows machine.

## Amendment, 2026-12-24: optional AI assistant
The app itself still has no cloud backend and no telemetry. At the owner's request, a person can turn on an AI assistant with their own key, which contacts the service they choose. It lives in `crates/ai`, which nothing in `crates/core` depends on, so every analysis works without a key or the internet. See the [design](superpowers/specs/2026-12-24-optional-ai-assistant-design.md) and threats T11 to T13.

## Amendment, 2026-12-25: the assistant's second wave, and the app inside Claude
The assistant can also plan several analyses, answer from saved results, check a chapter, question the person in the viva room and group written answers ([plan and rules](plans/2026-12-25-assistant-second-wave.md)). It still never calculates, and nothing runs before the person approves. What participants wrote is sent only to group written answers, after the person sees it and presses Send.

`crates/link` lets the Claude desktop app reach this one through an extension that the app itself writes. The switch is off at first. While it is on, the app listens on a random port of `127.0.0.1`. `core` and `ai` know nothing of it. See threat T16.

## Amendment, 2026-12-29: one way for every assistant app
The same server now serves any assistant app on this computer that starts MCP servers, not only Claude: it names no client in its texts, and Settings also gives the command for apps that take no extension file. There is still one server, no address on the internet and no tunnel. [The contract](ASSISTANT-CONTRACT.md) says what each client can rely on and what was tried. The names `claude-link.json`, `thesis-studio-claude-link` and `from: "claude"` stay, because installed extensions and saved work use them.
