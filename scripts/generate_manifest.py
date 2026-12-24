#!/usr/bin/env python3
"""Standalone read-only SHA256 manifest generator for Thesis Studio workspaces.

Scans a local study folder without modifying R scripts, raw datasets, or outputs,
excludes raw data / sensitive filenames / binaries, computes SHA256 checksums,
and writes `manifest.json` (refuses overwrite unless `--force` is passed).
"""
import argparse
import hashlib
import json
import sys
from pathlib import Path

EXCLUDED_DIRS = {".git", "outputs", "node_modules", "target", "library", "cache"}
EXCLUDED_RAW_EXTS = {
    ".csv", ".tsv", ".sav", ".dta", ".xlsx", ".xls", ".rds", ".rdata",
    ".parquet", ".feather", ".sqlite", ".db",
}
EXCLUDED_BIN_EXTS = {".exe", ".dll", ".so", ".dylib", ".bat", ".cmd", ".ps1", ".sh", ".msi", ".zip"}
SENSITIVE_TOKENS = (
    "restricted", "influence", "branch_level", "case_level", "id_map",
    "raw_responses", "individual_", "cooks", "_cv_",
)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def is_sensitive(rel: str) -> bool:
    low = rel.lower()
    return any(tok in low for tok in SENSITIVE_TOKENS)


def detect_adapter(root: Path) -> str:
    if (root / "R" / "run_parallel.R").is_file() and (root / "R" / "config.R").is_file():
        return "thesis_v38"
    if (root / "R" / "run_eduwell.R").is_file():
        return "eduwell_2026"
    return "custom_r_study"


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Generate a read-only SHA256 manifest.json for a local Thesis Studio workspace."
    )
    parser.add_argument("root", help="Path to local study analysis root directory")
    parser.add_argument("--study-id", required=True, help="ASCII study identifier (e.g. my_thesis_v38)")
    parser.add_argument("--title", required=True, help="Human-readable study title")
    parser.add_argument("--title-ar", default=None, help="Optional Arabic study title")
    parser.add_argument(
        "--adapter",
        choices=["auto", "thesis_v38", "eduwell_2026", "custom_r_study"],
        default="auto",
        help="Study adapter ID (default: auto-detect)",
    )
    parser.add_argument("--freeze-id", default=None, help="Optional data freeze identifier")
    parser.add_argument("--force", action="store_true", help="Overwrite existing manifest.json")
    args = parser.parse_args()

    root = Path(args.root).resolve()
    if not root.is_dir():
        print(f"Error: directory does not exist: {root}", file=sys.stderr)
        return 1

    manifest_path = root / "manifest.json"
    if manifest_path.exists() and not args.force:
        print(f"Refusing to overwrite existing {manifest_path}. Pass --force to replace.", file=sys.stderr)
        return 2

    adapter_id = detect_adapter(root) if args.adapter == "auto" else args.adapter
    frozen = {}
    skipped_raw = 0
    skipped_sens = 0

    for p in sorted(root.rglob("*")):
        if not p.is_file():
            continue
        rel_parts = p.relative_to(root).parts
        if any(part in EXCLUDED_DIRS for part in rel_parts):
            continue
        if len(rel_parts) > 3:
            continue
        rel = "/".join(rel_parts)
        if rel == "manifest.json":
            continue
        low = rel.lower()
        if is_sensitive(rel):
            skipped_sens += 1
            continue
        if p.suffix.lower() in EXCLUDED_RAW_EXTS:
            skipped_raw += 1
            continue
        if p.suffix.lower() in EXCLUDED_BIN_EXTS:
            continue
        include = (
            low == "renv.lock"
            or low == "study_config.json"
            or (low.startswith("r/") and low.endswith(".r"))
            or (low.startswith("docs/") and p.suffix.lower() in {".md", ".txt", ".pdf"})
        )
        if include:
            frozen[rel] = sha256_file(p)

    if not frozen:
        print("Error: no candidate R scripts, docs, renv.lock, or study_config.json found.", file=sys.stderr)
        return 1

    manifest = {
        "schema_version": "1.0",
        "adapter_id": adapter_id,
        "adapter_version": "2.0.0" if adapter_id == "custom_r_study" else "1.0.0",
        "study_id": args.study_id,
        "title": args.title,
        "synthetic_fixture": False,
        "frozen_files_sha256": frozen,
        "expected_counts": {},
    }
    if args.title_ar:
        manifest["title_ar"] = args.title_ar
    if args.freeze_id:
        manifest["freeze_id"] = args.freeze_id

    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {manifest_path} ({len(frozen)} frozen files, adapter={adapter_id}).")
    if skipped_raw:
        print(f"Note: excluded {skipped_raw} raw/data/binary file(s).")
    if skipped_sens:
        print(f"Note: excluded {skipped_sens} sensitive filename(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
