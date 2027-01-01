# Thesis Studio

A local-first desktop app for statistics in research: Tauri 2, React 19 with TypeScript, a Rust core, and R for every calculation. Interface in Arabic (right to left) and English.

This page holds only what every session needs. Do not copy the pages below into it; link to them.

## Read first

- [docs/THESIS-STUDIO-AGENT-HANDOFF.md](docs/THESIS-STUDIO-AGENT-HANDOFF.md): where things stand and what is next. **Before changing code, read its section 5**: what else must change with the part you touch.
- [docs/ROADMAP-AND-LEDGER.md](docs/ROADMAP-AND-LEDGER.md): the state and evidence of each item. It is long, so search for the row you need. Where pages differ, the ledger and the code are right.
- [README.md](README.md), "Structure": which files hold which feature. `docs/plans/` holds the reasons and limits of each.
- [docs/UX-SPECIFICATION.md](docs/UX-SPECIFICATION.md), before work on a screen.

## Where things are

- `src/`: the pages. `src/api/client.ts` is their only way to the engine.
- `src-tauri/crates/core/`: the engine in Rust. `src-tauri/resources/r_bridge/`: the R scripts that calculate.
- `src-tauri/crates/ai/` and `src-tauri/crates/link/`: the optional assistant. `core` never depends on them.
- `e2e/`: browser scripts. They reach the real engine through `src-tauri/crates/preview_bridge/`.

## Rules that must hold

- **The repository is public.** Made-up data only. No real answers, names of people, thesis text, private paths or keys, in code, tests, pictures, commits or pull requests.
- **R calculates.** No statistics in TypeScript or Rust, and no number made by an assistant.
- **No number changes in silence.** If a change can alter an existing result, raise `ENGINE` in both `src-tauri/crates/core/src/data_analysis.rs` and `src/views/engineRules.ts`, and add a row to `CHANGED_BY` in the second. Defaults stay as they are.
- **Old saved work still opens.** Never edit or make again the files in `src-tauri/crates/core/tests/data/saved`.
- The app works fully without an assistant and without the internet. The assistant stays off until a person turns it on, and never gets rows of data.
- Every text a person sees exists in English and Arabic (`src/i18n/`, or `tx(english, arabic)` beside its element). Use logical CSS properties, such as `margin-inline`.
- Never widen a tolerance, or skip or weaken a test, to pass.
- Say what was not tried (`NOT RUN`). A pretend service or a made-up file is not a real test.

## Commands

Use pnpm, not npm. Most Rust tests and browser scripts need R. Where R is not found, those Rust tests pass without running; `THESIS_STUDIO_REQUIRE_R=1` makes them fail instead.

```bash
pnpm install --frozen-lockfile
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm vitest run src/keep.test.ts                       # one file of tests

cargo fmt --all --manifest-path src-tauri/Cargo.toml -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --workspace --all-targets -- -D warnings
THESIS_STUDIO_REQUIRE_R=1 cargo test --manifest-path src-tauri/Cargo.toml --workspace
THESIS_STUDIO_REQUIRE_R=1 cargo test --manifest-path src-tauri/Cargo.toml -p thesis-studio-core --test prepare_tests   # one file of tests

cargo build --manifest-path src-tauri/Cargo.toml -p preview_bridge   # before browser scripts, and again after any change to Rust or R
python3 e2e/run_all.py --small                         # the few of a pull request
python3 e2e/run_all.py viva looks                      # scripts by name
python3 scripts/compare_with_r/compare.py quick WORK   # after a change to numbers; WORK is a folder for its files
```

- Cargo needs a `dist/` folder: run `pnpm build` or `mkdir -p dist` first.
- On a small disk, set `CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_INCREMENTAL=0`.
- Packages for a Linux container: section 7 of the handoff page, and for `--workspace` also the `apt.sh` line in `.github/workflows/ci.yml`. Known trouble in the checks: section 8.

## Changes

- Work on a branch from the newest `main`, and open a pull request. Never push to `main`.
- Three answers are required: `CI passed`, `Numbers and pages passed` and `Windows installer passed`. Never go around them.
- Somebody who did not write the change reviews it before it is merged, by trying it and not only by reading.
- What the owner has decided, and what only the owner can decide: sections 5 and 6 of the handoff page.
- A new folder or kind of file needs a rule in `.github/scripts/what_to_check.py`, or it asks for every check.
- When an item changes, update its row in the ledger, and the handoff page where it is affected, in the same pull request.
