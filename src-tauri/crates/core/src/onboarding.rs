use crate::error::{CoreError, CoreResult};
use crate::models::{
    ManifestGenerationRequest, ManifestGenerationResult, OnboardingCandidateFile,
    OnboardingScanResult,
};
use crate::security::{
    canonicalize_within, is_sensitive_filename, sha256_file, validate_identifier, MAX_HASH_BYTES,
};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;
use walkdir::WalkDir;

const EXCLUDED_RAW_EXTS: &[&str] = &[
    ".csv", ".tsv", ".sav", ".dta", ".xlsx", ".xls", ".rds", ".rdata", ".parquet", ".feather",
    ".sqlite", ".db",
];
const EXCLUDED_BIN_EXTS: &[&str] = &[
    ".exe", ".dll", ".so", ".dylib", ".bat", ".cmd", ".ps1", ".sh", ".msi", ".zip",
];

fn has_ext(lower: &str, exts: &[&str]) -> bool {
    exts.iter().any(|e| lower.ends_with(e))
}

fn should_skip_dir(name: &str) -> bool {
    matches!(
        name,
        ".git" | "outputs" | "node_modules" | "target" | "library" | "cache"
    )
}

/// Read-only onboarding scan of a local folder.
/// Explicitly excludes raw datasets, RDS binaries, sensitive filenames, and executables from frozen hashes.
pub fn scan_directory_for_onboarding(root_path: &str) -> CoreResult<OnboardingScanResult> {
    let canon = fs::canonicalize(root_path)
        .map_err(|e| CoreError::NotFound(format!("Directory unavailable '{root_path}': {e}")))?;
    if !canon.is_dir() {
        return Err(CoreError::InvalidArgument(
            "Selected path is not a directory.".into(),
        ));
    }

    let has_existing_manifest = canon.join("manifest.json").is_file();
    let has_study_config = canon.join("study_config.json").is_file();
    let has_renv_lock = canon.join("renv.lock").is_file();
    let output_dir_count = canon
        .join("outputs")
        .read_dir()
        .map(|rd| rd.flatten().filter(|e| e.path().is_dir()).count())
        .unwrap_or(0);

    let mut candidate_files = Vec::new();
    let mut excluded_notes = Vec::new();
    let mut skipped_raw = 0usize;
    let mut skipped_bin = 0usize;
    let mut skipped_sens = 0usize;

    for entry in WalkDir::new(&canon)
        .max_depth(3)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            if e.file_type().is_dir() {
                let name = e.file_name().to_string_lossy();
                return !should_skip_dir(&name);
            }
            true
        })
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let Ok(canon_file) = fs::canonicalize(entry.path()) else {
            continue;
        };
        if !canon_file.starts_with(&canon) {
            continue;
        }
        let Ok(rel) = canon_file.strip_prefix(&canon) else {
            continue;
        };
        let rel_str = rel.to_string_lossy().replace('\\', "/");
        if rel_str == "manifest.json" {
            continue;
        }
        let lower = rel_str.to_ascii_lowercase();

        if is_sensitive_filename(&rel_str) {
            skipped_sens += 1;
            continue;
        }
        if has_ext(&lower, EXCLUDED_RAW_EXTS) {
            skipped_raw += 1;
            continue;
        }
        if has_ext(&lower, EXCLUDED_BIN_EXTS) {
            skipped_bin += 1;
            continue;
        }

        let category = if lower == "renv.lock" {
            Some("renv_lock")
        } else if lower == "study_config.json" {
            Some("config")
        } else if lower.starts_with("r/") && lower.ends_with(".r") {
            Some("r_script")
        } else if lower.starts_with("docs/")
            && (lower.ends_with(".md") || lower.ends_with(".txt") || lower.ends_with(".pdf"))
        {
            Some("document")
        } else {
            None
        };

        if let Some(cat) = category {
            if let Ok((sha256, size_bytes)) = sha256_file(&canon_file, MAX_HASH_BYTES) {
                candidate_files.push(OnboardingCandidateFile {
                    relative_path: rel_str,
                    size_bytes,
                    sha256,
                    category: cat.into(),
                    recommended: true,
                });
            }
        }
    }

    candidate_files.sort_by(|a, b| a.relative_path.cmp(&b.relative_path));

    if skipped_raw > 0 {
        excluded_notes.push(format!(
            "Excluded {skipped_raw} data/binary file(s) (.csv/.sav/.rds/etc.) from frozen manifest candidates."
        ));
    }
    if skipped_sens > 0 {
        excluded_notes.push(format!(
            "Excluded {skipped_sens} restricted/sensitive filename(s) automatically."
        ));
    }
    if skipped_bin > 0 {
        excluded_notes.push(format!(
            "Excluded {skipped_bin} executable/archive file(s) from frozen manifest candidates."
        ));
    }

    let suggested_adapter_id = if canon.join("R").join("run_parallel.R").is_file()
        && canon.join("R").join("config.R").is_file()
    {
        "thesis_v38"
    } else if canon.join("R").join("run_eduwell.R").is_file() {
        "eduwell_2026"
    } else {
        "custom_r_study"
    }
    .into();

    Ok(OnboardingScanResult {
        root_path: canon.display().to_string(),
        suggested_adapter_id,
        has_existing_manifest,
        has_study_config,
        has_renv_lock,
        output_dir_count,
        candidate_files,
        excluded_notes,
    })
}

/// Generate `manifest.json` (and optional starter `study_config.json`) without touching any R scripts or raw data.
pub fn generate_study_manifest(
    req: &ManifestGenerationRequest,
) -> CoreResult<ManifestGenerationResult> {
    validate_identifier(&req.study_id, "study_id")?;
    if !matches!(
        req.adapter_id.as_str(),
        "thesis_v38" | "eduwell_2026" | "custom_r_study"
    ) {
        return Err(CoreError::InvalidArgument(format!(
            "Unsupported adapter_id '{}'",
            req.adapter_id
        )));
    }
    if req.title.trim().is_empty() {
        return Err(CoreError::InvalidArgument(
            "Study title cannot be empty.".into(),
        ));
    }

    let canon = fs::canonicalize(&req.root_path).map_err(|e| {
        CoreError::NotFound(format!("Directory unavailable '{}': {e}", req.root_path))
    })?;
    if !canon.is_dir() {
        return Err(CoreError::InvalidArgument(
            "Target root path is not a directory.".into(),
        ));
    }

    let manifest_path = canon.join("manifest.json");
    if manifest_path.exists() && !req.overwrite {
        return Err(CoreError::GateBlocked(
            "manifest.json already exists. Enable overwrite explicitly to regenerate.".into(),
        ));
    }

    // Optional starter study_config.json for custom_r_study (only if missing).
    let mut study_config_path = None;
    let mut frozen_paths = req.frozen_relative_paths.clone();
    if req.create_starter_study_config && req.adapter_id == "custom_r_study" {
        let cfg_path = canon.join("study_config.json");
        if !cfg_path.exists() {
            let detected_script = frozen_paths
                .iter()
                .find(|p| p.starts_with("R/") && p.ends_with(".R") && !p.ends_with("config.R"))
                .cloned()
                .unwrap_or_else(|| "R/run_custom.R".into());
            let starter = serde_json::json!({
                "schema_version": "1.0",
                "approval_config_rel": "R/config.R",
                "plan_title": format!("{} Analysis Plan", req.title.trim()),
                "plan_source_ref": "study_config.json",
                "required_packages": [],
                "analyses": [
                    {
                        "id": "custom_smoke",
                        "stage_code": "STG-00",
                        "category": "operational_smoke",
                        "title": "Workspace Smoke Preflight",
                        "title_ar": "فحص جاهزية مساحة العمل",
                        "r_script_rel": detected_script,
                        "function_name": "run_smoke",
                        "is_smoke_test": true,
                        "default_workers": 1,
                        "max_workers": 1,
                        "description": "Starter smoke check generated by Thesis Studio Onboarding Wizard."
                    }
                ],
                "hypotheses": [],
                "constructs": [],
                "historical_dir_rules": [],
                "observed_counts": req.expected_counts
            });
            fs::write(&cfg_path, serde_json::to_string_pretty(&starter)? + "\n")?;
            study_config_path = Some(cfg_path.display().to_string());
            if !frozen_paths.iter().any(|p| p == "study_config.json") {
                frozen_paths.push("study_config.json".into());
            }
        }
    }

    let mut frozen_map = BTreeMap::new();
    for rel in &frozen_paths {
        let norm = rel.trim().replace('\\', "/");
        if norm.is_empty() || norm == "manifest.json" {
            continue;
        }
        let lower = norm.to_ascii_lowercase();
        if is_sensitive_filename(&norm) || has_ext(&lower, EXCLUDED_RAW_EXTS) {
            return Err(CoreError::GateBlocked(format!(
                "Refusing to freeze raw/sensitive file in manifest: '{norm}'"
            )));
        }
        let target = canonicalize_within(&canon, Path::new(&norm))?;
        let (sha, _) = sha256_file(&target, MAX_HASH_BYTES)?;
        frozen_map.insert(norm, sha);
    }

    if frozen_map.is_empty() {
        return Err(CoreError::InvalidArgument(
            "Select at least one script, config, renv.lock, or document file to hash.".into(),
        ));
    }

    let adapter_version = match req.adapter_id.as_str() {
        "custom_r_study" => "2.0.0",
        _ => "1.0.0",
    };

    let mut manifest_obj = serde_json::json!({
        "schema_version": "1.0",
        "adapter_id": req.adapter_id,
        "adapter_version": adapter_version,
        "study_id": req.study_id,
        "title": req.title.trim(),
        "synthetic_fixture": false,
        "frozen_files_sha256": frozen_map,
        "expected_counts": req.expected_counts,
    });
    if let Some(ar) = &req.title_ar {
        if !ar.trim().is_empty() {
            manifest_obj["title_ar"] = serde_json::Value::String(ar.trim().into());
        }
    }
    if let Some(frz) = &req.freeze_id {
        if !frz.trim().is_empty() {
            manifest_obj["freeze_id"] = serde_json::Value::String(frz.trim().into());
        }
    }
    if let Some(fw) = &req.fieldwork_window {
        if !fw.trim().is_empty() {
            manifest_obj["fieldwork_window"] = serde_json::Value::String(fw.trim().into());
        }
    }

    let preview_json = serde_json::to_string_pretty(&manifest_obj)? + "\n";
    fs::write(&manifest_path, &preview_json)?;
    let (manifest_sha256, _) = sha256_file(&manifest_path, MAX_HASH_BYTES)?;

    Ok(ManifestGenerationResult {
        manifest_path: manifest_path.display().to_string(),
        manifest_sha256,
        study_config_path,
        hashed_file_count: frozen_map.len(),
        preview_json,
    })
}
