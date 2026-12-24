# Thesis Studio

Local-first desktop research workspace (Tauri 2 + React 19 + TypeScript + Vanilla CSS + ECharts + Rust core + metadata-only SQLite) that orchestrates an existing R installation and previously approved statistical scripts.

> **Scientific Contract:** Thesis Studio is **not** a statistics engine, **not** an SPSS clone, and **not** a replacement for R. Your installed R runtime and validated scripts remain the sole source of truth for every calculation. All development, tests, and screenshots use **fictional synthetic fixtures only**.

## Quick Links
- [Architecture Decision Record (ADR-001)](docs/ADR-001-Architecture.md)
- [Threat Model](docs/THREAT-MODEL.md)
- [UX Specification & Visual System](docs/UX-SPECIFICATION.md)
- [Roadmap & Implementation Ledger](docs/ROADMAP-AND-LEDGER.md)
- [Acceptance Matrix & F–J Depth Matrix](docs/ACCEPTANCE-MATRIX.md)
- [Windows User & Launch Guide](docs/USER-GUIDE-WINDOWS.md)
- [Adapter Authoring Guide](docs/ADAPTER-AUTHORING-GUIDE.md)

## Structure
- `src-tauri/crates/core/` — Pure Rust domain core (`security`, `db`, `runtime`, `gates`, `runner`, `evidence`, `lineage`, `passport`, `comparison`, `archive`, `report`, `adapters/{v38,eduwell}`, `service`).
- `src-tauri/` — Tauri 2 desktop binary with minimal permissions (`core:default`, `dialog:allow-open`, `dialog:allow-save`), static audited `resources/r_bridge/invoke_approved.R`, and dev/E2E-only `src/bin/preview_bridge.rs`.
- `src/` — Unified 5-area bilingual (EN/AR RTL) React frontend with Archival Monograph design tokens and ECharts visual intelligence (with mandatory tabular toggles).
- `fixtures/v38_fictional/` & `fixtures/eduwell_fictional/` — Clearly fictional synthetic study fixtures with SHA256 manifests.
- `e2e/verify_ui.py` — Playwright E2E and visual screenshot inspection suite (runs against isolated sandbox copies).

## Quality Commands
```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
cargo fmt --all --manifest-path src-tauri/Cargo.toml -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --workspace --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --workspace
python3 e2e/verify_ui.py
```

## License
Apache License 2.0 (see [LICENSE](LICENSE)).
