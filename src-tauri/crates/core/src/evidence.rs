use crate::error::{CoreError, CoreResult};
use crate::models::{Artifact, ArtifactSensitivity, ParsedCell, ParsedTable};
use crate::security::{
    canonicalize_within, is_sensitive_filename, sha256_file, MAX_CSV_BYTES, MAX_HASH_BYTES,
};
use std::fs;
use std::path::Path;
use walkdir::WalkDir;

pub const MAX_PREVIEW_ROWS: usize = 500;

pub fn infer_schema_kind(rel_path: &str, headers: &[String]) -> String {
    let lower = rel_path.to_ascii_lowercase();
    let hdr_lower: Vec<String> = headers.iter().map(|h| h.to_ascii_lowercase()).collect();
    if lower.contains("cfa_fit") || lower.contains("fit_comparison") {
        "cfa_fit".into()
    } else if lower.contains("nested_steps") {
        "nested_steps".into()
    } else if lower.contains("invariance") || hdr_lower.contains(&"delta_cfi".to_string()) {
        "invariance".into()
    } else if lower.contains("diagnostic")
        || lower.contains("missing")
        || hdr_lower.contains(&"missing_pct".to_string())
        || hdr_lower.contains(&"pct_missing".to_string())
    {
        "diagnostics".into()
    } else if lower.contains("icc") {
        "icc".into()
    } else if lower.contains("reliability") {
        "reliability".into()
    } else if lower.contains("htmt2") {
        "htmt2".into()
    } else if hdr_lower.contains(&"estimate".to_string())
        && hdr_lower.contains(&"ci_lower".to_string())
    {
        "coefficients".into()
    } else if lower.contains("stage_status") {
        "stage_status".into()
    } else {
        "generic".into()
    }
}

pub fn parse_numeric_preserving_na(raw: &str) -> (Option<f64>, bool) {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.eq_ignore_ascii_case("na")
        || trimmed.eq_ignore_ascii_case("nan")
        || trimmed.eq_ignore_ascii_case("null")
        || trimmed == "."
    {
        return (None, true);
    }
    match trimmed.parse::<f64>() {
        Ok(v) if v.is_finite() => (Some(v), false),
        _ => (None, false),
    }
}

/// Strictly read-only CSV parser. Never converts NA into 0, preserves exact raw strings and full f64 precision.
pub fn parse_csv_evidence(
    workspace_root: &Path,
    artifact: &Artifact,
    include_restricted: bool,
) -> CoreResult<ParsedTable> {
    if artifact.sensitivity == ArtifactSensitivity::RestrictedConfidential && !include_restricted {
        return Err(CoreError::GateBlocked(
            "Restricted confidential artifact is hidden by default. Acknowledge confidentiality warning to view.".into(),
        ));
    }
    if artifact.artifact_type != "csv_table" {
        return Err(CoreError::UnsupportedFormat(format!(
            "Artifact type '{}' is not a tabular CSV file (RDS binaries are never deserialized in-app).",
            artifact.artifact_type
        )));
    }

    let canon = canonicalize_within(workspace_root, Path::new(&artifact.relative_path))?;
    let meta = fs::metadata(&canon)?;
    if meta.len() > MAX_CSV_BYTES {
        return Err(CoreError::FileTooLarge {
            path: artifact.relative_path.clone(),
            limit_bytes: MAX_CSV_BYTES,
        });
    }

    let content = fs::read_to_string(&canon)?;
    let mut rdr = csv::ReaderBuilder::new()
        .flexible(true)
        .trim(csv::Trim::None)
        .from_reader(content.as_bytes());

    let headers: Vec<String> = rdr.headers()?.iter().map(|s| s.to_string()).collect();
    let expected_cols = headers.len();
    let mut rows = Vec::new();
    let mut total_rows = 0usize;
    let mut malformed_rows = 0usize;
    let mut warnings = Vec::new();

    for rec_res in rdr.records() {
        total_rows += 1;
        match rec_res {
            Ok(rec) => {
                if rec.len() != expected_cols {
                    malformed_rows += 1;
                }
                if rows.len() < MAX_PREVIEW_ROWS {
                    let mut cells = Vec::with_capacity(expected_cols);
                    for i in 0..expected_cols {
                        let raw = rec.get(i).unwrap_or("").to_string();
                        let (numeric, is_na) = parse_numeric_preserving_na(&raw);
                        cells.push(ParsedCell {
                            raw,
                            numeric,
                            is_na,
                        });
                    }
                    rows.push(cells);
                }
            }
            Err(e) => {
                malformed_rows += 1;
                if warnings.len() < 10 {
                    warnings.push(format!("Row {total_rows} parse issue: {e}"));
                }
            }
        }
    }

    if malformed_rows > 0 {
        warnings.push(format!(
            "{malformed_rows} malformed or mismatched-column row(s) detected; raw file preserved unchanged."
        ));
    }
    if artifact.sensitivity == ArtifactSensitivity::RestrictedConfidential {
        warnings.push(
            "RESTRICTED ARTIFACT: Contains sensitive evidence about single people or places. Excluded from default reports and archives.".into(),
        );
    }

    let schema_kind = infer_schema_kind(&artifact.relative_path, &headers);
    let est_idx = headers
        .iter()
        .position(|h| h.eq_ignore_ascii_case("estimator"));
    let n_idx = headers.iter().position(|h| {
        let l = h.to_ascii_lowercase();
        l == "n_obs" || l == "n_pairs" || l == "n_responses" || l == "n_students" || l == "n_people"
    });
    let estimator_summary = est_idx.and_then(|idx| {
        let mut vals: Vec<String> = rows
            .iter()
            .filter_map(|r| r.get(idx).map(|c| c.raw.trim().to_string()))
            .filter(|s| !s.is_empty())
            .collect();
        vals.sort();
        vals.dedup();
        if vals.is_empty() {
            None
        } else {
            Some(vals.join(", "))
        }
    });
    let sample_n_summary = n_idx.and_then(|idx| {
        let mut vals: Vec<String> = rows
            .iter()
            .filter_map(|r| r.get(idx).map(|c| c.raw.trim().to_string()))
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("na"))
            .collect();
        vals.sort();
        vals.dedup();
        if vals.is_empty() {
            None
        } else {
            Some(vals.join(", "))
        }
    });

    Ok(ParsedTable {
        artifact_id: artifact.id.clone(),
        relative_path: artifact.relative_path.clone(),
        sha256: artifact.sha256.clone(),
        schema_kind,
        sensitivity: artifact.sensitivity.clone(),
        headers,
        rows,
        total_rows,
        truncated: total_rows > MAX_PREVIEW_ROWS,
        warnings,
        malformed_rows,
        source_run_id: artifact.run_id.clone(),
        estimator_summary,
        sample_n_summary,
    })
}

/// Scan only `<workspace>/outputs` and `<workspace>/docs` inside the canonical root.
/// Registers `.rds`/`.RData` strictly as metadata-only binary attachments (never deserialized).
pub fn scan_workspace_artifacts(
    workspace_id: &str,
    workspace_root: &Path,
    run_lookup: &dyn Fn(&str) -> Option<String>,
) -> CoreResult<Vec<Artifact>> {
    let canon_root = fs::canonicalize(workspace_root)?;
    let mut out = Vec::new();
    let now = chrono::Utc::now().to_rfc3339();

    for subdir in ["outputs", "docs"] {
        let dir = canon_root.join(subdir);
        if !dir.is_dir() {
            continue;
        }
        for entry in WalkDir::new(&dir).follow_links(false).into_iter().flatten() {
            if !entry.file_type().is_file() {
                continue;
            }
            let abs = entry.path();
            let Ok(canon_file) = fs::canonicalize(abs) else {
                continue;
            };
            if !canon_file.starts_with(&canon_root) {
                continue; // Refuse anything escaping root
            }
            let Ok(rel_path) = canon_file.strip_prefix(&canon_root) else {
                continue;
            };
            let rel_str = rel_path.to_string_lossy().replace('\\', "/");
            let lower = rel_str.to_ascii_lowercase();

            let (sha256, size_bytes) = match sha256_file(&canon_file, MAX_HASH_BYTES) {
                Ok(pair) => pair,
                Err(_) => {
                    out.push(Artifact {
                        id: format!(
                            "{workspace_id}:art:{}",
                            &crate::security::sha256_bytes(rel_str.as_bytes())[..12]
                        ),
                        workspace_id: workspace_id.into(),
                        run_id: run_lookup(&rel_str),
                        artifact_type: "skipped".into(),
                        relative_path: rel_str,
                        sha256: "skipped_oversize".into(),
                        size_bytes: fs::metadata(&canon_file).map(|m| m.len()).unwrap_or(0),
                        sensitivity: ArtifactSensitivity::MetadataOnlyBinary,
                        parser_status: "skipped_oversize".into(),
                        parser_note: Some("Exceeds safety hashing limit.".into()),
                        row_count: None,
                        schema_kind: None,
                        units_hint: None,
                        recorded_at: now.clone(),
                    });
                    continue;
                }
            };

            let sensitive = is_sensitive_filename(&rel_str);
            let (
                artifact_type,
                sensitivity,
                mut parser_status,
                mut parser_note,
                mut row_count,
                mut schema_kind,
            ) = if lower.ends_with(".csv") {
                (
                    "csv_table",
                    if sensitive {
                        ArtifactSensitivity::RestrictedConfidential
                    } else {
                        ArtifactSensitivity::AggregateNonSensitive
                    },
                    if sensitive {
                        "restricted_hidden"
                    } else {
                        "parsed"
                    },
                    if sensitive {
                        Some("Restricted artifact hidden by default; excluded from standard reports and archives.".into())
                    } else {
                        None
                    },
                    None,
                    None,
                )
            } else if lower.ends_with(".rds")
                || lower.ends_with(".rdata")
                || lower.ends_with(".rda")
            {
                (
                        "rds_attachment",
                        ArtifactSensitivity::MetadataOnlyBinary,
                        "metadata_only",
                        Some("R binary attachment recorded by SHA256 only; never deserialized inside Thesis Studio.".into()),
                        None,
                        None,
                    )
            } else if lower.ends_with(".dat") {
                (
                    "binary_checkpoint",
                    ArtifactSensitivity::MetadataOnlyBinary,
                    "metadata_only",
                    Some("Checkpoint binary placeholder recorded by SHA256 only.".into()),
                    None,
                    None,
                )
            } else if lower.ends_with(".log") {
                (
                    "log",
                    ArtifactSensitivity::AggregateNonSensitive,
                    "metadata_only",
                    None,
                    None,
                    None,
                )
            } else if lower.ends_with(".json") {
                (
                    "json_manifest",
                    ArtifactSensitivity::AggregateNonSensitive,
                    "metadata_only",
                    None,
                    None,
                    None,
                )
            } else if lower.ends_with(".md") || lower.ends_with(".txt") {
                (
                    "document",
                    ArtifactSensitivity::AggregateNonSensitive,
                    "metadata_only",
                    None,
                    None,
                    None,
                )
            } else {
                continue;
            };

            if artifact_type == "csv_table" && !sensitive && size_bytes <= MAX_CSV_BYTES {
                if let Ok(content) = fs::read_to_string(&canon_file) {
                    let mut rdr = csv::ReaderBuilder::new()
                        .flexible(true)
                        .from_reader(content.as_bytes());
                    if let Ok(hdrs) = rdr.headers() {
                        let hvec: Vec<String> = hdrs.iter().map(|s| s.to_string()).collect();
                        let expected = hvec.len();
                        schema_kind = Some(infer_schema_kind(&rel_str, &hvec));
                        let mut count = 0usize;
                        let mut bad = 0usize;
                        for r in rdr.records() {
                            count += 1;
                            match r {
                                Ok(rec) if rec.len() != expected => bad += 1,
                                Err(_) => bad += 1,
                                _ => {}
                            }
                        }
                        row_count = Some(count);
                        if bad > 0 {
                            parser_status = "malformed";
                            parser_note = Some(format!(
                                "{bad} malformed CSV row(s); original preserved byte-for-byte."
                            ));
                        }
                    } else {
                        parser_status = "malformed";
                        parser_note = Some("Could not read CSV header row.".into());
                    }
                }
            }

            let id_hash = crate::security::sha256_bytes(rel_str.as_bytes());
            out.push(Artifact {
                id: format!("{workspace_id}:art:{}", &id_hash[..12]),
                workspace_id: workspace_id.into(),
                run_id: run_lookup(&rel_str),
                artifact_type: artifact_type.into(),
                relative_path: rel_str,
                sha256,
                size_bytes,
                sensitivity,
                parser_status: parser_status.into(),
                parser_note,
                row_count,
                schema_kind,
                units_hint: None,
                recorded_at: now.clone(),
            });
        }
    }

    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::infer_schema_kind;

    #[test]
    fn a_table_is_known_by_its_name_or_its_columns() {
        for (path, header, kind) in [
            ("outputs/a/cfa_fit_summary.csv", "cfi", "cfa_fit"),
            ("outputs/a/models_fit_comparison.csv", "cfi", "cfa_fit"),
            ("outputs/a/nested_steps.csv", "delta_chisq", "nested_steps"),
            ("outputs/a/invariance_check.csv", "cfi", "invariance"),
            ("outputs/a/steps.csv", "Delta_CFI", "invariance"),
            ("outputs/a/answers.csv", "missing_pct", "diagnostics"),
            ("outputs/a/icc_retest.csv", "icc", "icc"),
            ("outputs/a/reliability.csv", "omega", "reliability"),
            ("outputs/a/htmt2_matrix.csv", "scale", "htmt2"),
            ("outputs/a/other.csv", "value", "generic"),
        ] {
            assert_eq!(infer_schema_kind(path, &[header.into()]), kind, "{path}");
        }
        let columns = ["estimate", "ci_lower"].map(String::from);
        assert_eq!(
            infer_schema_kind("outputs/a/x.csv", &columns),
            "coefficients"
        );
    }
}
