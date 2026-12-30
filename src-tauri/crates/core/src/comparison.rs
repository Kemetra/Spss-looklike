use crate::error::CoreResult;
use crate::evidence::parse_csv_evidence;
use crate::models::{
    Artifact, ComparabilityCategory, ComparisonResult, ComparisonRow, ComparisonSpec, ParsedTable,
};
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::Path;

fn load_external_meta(workspace_root: &Path, artifact_rel_path: &str) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    let rel = Path::new(artifact_rel_path);
    if let Some(parent) = rel.parent() {
        let meta_path = workspace_root.join(parent).join("external_metadata.json");
        if meta_path.is_file() {
            if let Ok(raw) = fs::read_to_string(meta_path) {
                if let Ok(serde_json::Value::Object(obj)) = serde_json::from_str(&raw) {
                    for (k, v) in obj {
                        let s = match v {
                            serde_json::Value::String(st) => st,
                            other => other.to_string(),
                        };
                        map.insert(k, s);
                    }
                }
            }
        }
    }
    map
}

fn col_idx(table: &ParsedTable, candidates: &[&str]) -> Option<usize> {
    for c in candidates {
        if let Some(idx) = table.headers.iter().position(|h| h.eq_ignore_ascii_case(c)) {
            return Some(idx);
        }
    }
    None
}

fn extract_table_meta(
    table: &ParsedTable,
    ext_meta: &BTreeMap<String, String>,
    se_filter: Option<&str>,
) -> BTreeMap<String, String> {
    let mut meta = BTreeMap::new();
    if let Some(sw) = ext_meta.get("source_software") {
        meta.insert("software".into(), sw.clone());
    } else {
        meta.insert("software".into(), "R (workspace artifact)".into());
    }
    let se_i = col_idx(table, &["se_type", "fit_type"]);
    let est_i = col_idx(table, &["estimator"]);
    let n_i = col_idx(
        table,
        &["n_obs", "n_pairs", "n_responses", "n_students", "n_people"],
    );
    let unit_i = col_idx(table, &["unit"]);
    let scale_i = col_idx(table, &["scale"]);
    let ci_i = col_idx(table, &["ci_level"]);

    let rows: Vec<&Vec<_>> = table
        .rows
        .iter()
        .filter(|r| match (se_filter, se_i) {
            (Some(f), Some(idx)) => r
                .get(idx)
                .map(|c| c.raw.trim().eq_ignore_ascii_case(f))
                .unwrap_or(false),
            _ => true,
        })
        .collect();

    let collect_unique = |idx_opt: Option<usize>| -> String {
        let Some(idx) = idx_opt else {
            return "UNKNOWN".into();
        };
        let mut vals: Vec<String> = rows
            .iter()
            .filter_map(|r| r.get(idx).map(|c| c.raw.trim().to_string()))
            .filter(|s| !s.is_empty())
            .collect();
        vals.sort();
        vals.dedup();
        if vals.is_empty() {
            "UNKNOWN".into()
        } else {
            vals.join(" | ")
        }
    };

    let pick_or_fallback = |col: Option<usize>, ext_key: &str| -> String {
        let from_csv = collect_unique(col);
        if from_csv != "UNKNOWN" {
            from_csv
        } else {
            ext_meta.get(ext_key).cloned().unwrap_or(from_csv)
        }
    };

    meta.insert("estimator".into(), pick_or_fallback(est_i, "estimand"));
    meta.insert("se_type".into(), collect_unique(se_i));
    meta.insert("n_obs".into(), pick_or_fallback(n_i, "n_obs"));
    meta.insert("unit".into(), pick_or_fallback(unit_i, "unit_of_analysis"));
    meta.insert("scale".into(), pick_or_fallback(scale_i, "scale"));
    meta.insert("ci_level".into(), pick_or_fallback(ci_i, "ci_level"));
    if let Some(uoa) = ext_meta.get("unit_of_analysis") {
        meta.insert("unit_of_analysis".into(), uoa.clone());
    }
    meta
}

#[derive(Clone)]
struct KeyedRow {
    term_label: String,
    est_raw: String,
    est_num: Option<f64>,
    est_na: bool,
    se_raw: String,
    se_num: Option<f64>,
    se_na: bool,
}

/// Reconcile two aggregate tabular artifacts read-only.
/// Comparability gate runs FIRST. Never calculates equivalence across different estimands/N/SE types.
pub fn reconcile_artifacts(
    workspace_root: &Path,
    spec: &ComparisonSpec,
    left: &Artifact,
    right: &Artifact,
) -> CoreResult<ComparisonResult> {
    let left_tbl = parse_csv_evidence(workspace_root, left, false)?;
    let right_tbl = parse_csv_evidence(workspace_root, right, false)?;

    let left_ext = load_external_meta(workspace_root, &left.relative_path);
    let right_ext = load_external_meta(workspace_root, &right.relative_path);

    let left_meta = extract_table_meta(&left_tbl, &left_ext, spec.left_se_filter.as_deref());
    let right_meta = extract_table_meta(&right_tbl, &right_ext, spec.right_se_filter.as_deref());

    let mut differences = Vec::new();
    let mut unknown_meta = false;
    for field in ["estimator", "se_type", "n_obs", "unit", "scale", "ci_level"] {
        let lv = left_meta
            .get(field)
            .map(|s| s.as_str())
            .unwrap_or("UNKNOWN");
        let rv = right_meta
            .get(field)
            .map(|s| s.as_str())
            .unwrap_or("UNKNOWN");
        if lv == "UNKNOWN" || rv == "UNKNOWN" {
            unknown_meta = true;
            differences.push(format!(
                "{field}: insufficient metadata (left={lv}, right={rv})"
            ));
        } else if lv != rv {
            differences.push(format!("{field}: left='{lv}' vs right='{rv}'"));
        }
    }

    let category = if differences
        .iter()
        .any(|d| !d.contains("insufficient metadata"))
    {
        ComparabilityCategory::DescriptiveSideBySideDifferentEstimands
    } else if unknown_meta {
        ComparabilityCategory::UnknownOrInsufficientMetadata
    } else {
        ComparabilityCategory::DirectlyComparable
    };

    let tol = spec.declared_tolerance.or_else(|| {
        right_ext
            .get("declared_tolerance")
            .or_else(|| left_ext.get("declared_tolerance"))
            .and_then(|s| s.parse::<f64>().ok())
    });

    // Build keyed maps strictly by (model_id, term_id, se_type) — never by row order!
    type KeyedRows = (
        HashMap<(String, String), Vec<KeyedRow>>,
        Vec<(String, String)>,
    );
    let build_map = |tbl: &ParsedTable, se_filter: Option<&str>| -> KeyedRows {
        let m_i = col_idx(tbl, &["model_id"]);
        let t_i = col_idx(tbl, &["term_id", "construct"]);
        let l_i = col_idx(tbl, &["term_label", "construct"]);
        let se_type_i = col_idx(tbl, &["se_type", "fit_type"]);
        let est_i = col_idx(tbl, &["estimate", "cfi"]);
        let se_i = col_idx(tbl, &["std_error"]);

        let mut map: HashMap<(String, String), Vec<KeyedRow>> = HashMap::new();
        let mut order = Vec::new();

        for row in &tbl.rows {
            if let (Some(f), Some(idx)) = (se_filter, se_type_i) {
                let actual = row.get(idx).map(|c| c.raw.trim()).unwrap_or("");
                if !actual.eq_ignore_ascii_case(f) {
                    continue;
                }
            }
            let model_id = m_i
                .and_then(|i| row.get(i))
                .map(|c| c.raw.trim().to_string())
                .unwrap_or_else(|| "DEFAULT".into());
            let term_id = t_i
                .and_then(|i| row.get(i))
                .map(|c| c.raw.trim().to_string())
                .unwrap_or_default();
            if term_id.is_empty() {
                continue;
            }
            let term_label = l_i
                .and_then(|i| row.get(i))
                .map(|c| c.raw.trim().to_string())
                .unwrap_or_else(|| term_id.clone());
            let (est_raw, est_num, est_na) = est_i
                .and_then(|i| row.get(i))
                .map(|c| (c.raw.clone(), c.numeric, c.is_na))
                .unwrap_or_else(|| ("".into(), None, true));
            let (se_raw, se_num, se_na) = se_i
                .and_then(|i| row.get(i))
                .map(|c| (c.raw.clone(), c.numeric, c.is_na))
                .unwrap_or_else(|| ("".into(), None, true));

            let key = (model_id, term_id);
            if !map.contains_key(&key) {
                order.push(key.clone());
            }
            map.entry(key).or_default().push(KeyedRow {
                term_label,
                est_raw,
                est_num,
                est_na,
                se_raw,
                se_num,
                se_na,
            });
        }
        (map, order)
    };

    let (lmap, lorder) = build_map(&left_tbl, spec.left_se_filter.as_deref());
    let (rmap, rorder) = build_map(&right_tbl, spec.right_se_filter.as_deref());

    let mut all_keys = lorder;
    for k in rorder {
        if !all_keys.contains(&k) {
            all_keys.push(k);
        }
    }

    let mut rows = Vec::new();
    let allow_numeric_diff = category == ComparabilityCategory::DirectlyComparable;

    for key in all_keys {
        let llist = lmap.get(&key);
        let rlist = rmap.get(&key);
        let is_dup =
            llist.map(|v| v.len()).unwrap_or(0) > 1 || rlist.map(|v| v.len()).unwrap_or(0) > 1;
        let lrow = llist.and_then(|v| v.first());
        let rrow = rlist.and_then(|v| v.first());
        let term_label = lrow
            .map(|x| x.term_label.clone())
            .or_else(|| rrow.map(|x| x.term_label.clone()))
            .unwrap_or_else(|| key.1.clone());

        // Estimate comparison row
        let (abs_diff, status) = match (is_dup, lrow, rrow) {
            (true, _, _) => (None, "duplicate_key".into()),
            (false, None, _) => (None, "missing_left".into()),
            (false, _, None) => (None, "missing_right".into()),
            (false, Some(l), Some(r)) => {
                if l.est_na || r.est_na {
                    (None, "na_value".into())
                } else if !allow_numeric_diff {
                    (None, "side_by_side_only".into())
                } else if let (Some(ln), Some(rn)) = (l.est_num, r.est_num) {
                    let d = (ln - rn).abs();
                    let st = if let Some(t) = tol {
                        if d <= t {
                            "within_tolerance"
                        } else {
                            "out_of_tolerance"
                        }
                    } else if d == 0.0 {
                        "within_tolerance"
                    } else {
                        "out_of_tolerance"
                    };
                    (Some(d), st.into())
                } else {
                    (None, "na_value".into())
                }
            }
        };

        rows.push(ComparisonRow {
            model_id: key.0.clone(),
            term_id: key.1.clone(),
            term_label: term_label.clone(),
            statistic_key: "estimate".into(),
            left_raw: lrow.map(|x| x.est_raw.clone()),
            right_raw: rrow.map(|x| x.est_raw.clone()),
            left_numeric: lrow.and_then(|x| x.est_num),
            right_numeric: rrow.and_then(|x| x.est_num),
            abs_diff,
            match_status: status,
        });

        // Standard error comparison row if present in either
        if lrow.is_some_and(|x| !x.se_raw.is_empty()) || rrow.is_some_and(|x| !x.se_raw.is_empty())
        {
            let (se_diff, se_status) = match (is_dup, lrow, rrow) {
                (true, _, _) => (None, "duplicate_key".into()),
                (false, None, _) => (None, "missing_left".into()),
                (false, _, None) => (None, "missing_right".into()),
                (false, Some(l), Some(r)) => {
                    if l.se_na || r.se_na {
                        (None, "na_value".into())
                    } else if !allow_numeric_diff {
                        (None, "side_by_side_only".into())
                    } else if let (Some(ln), Some(rn)) = (l.se_num, r.se_num) {
                        let d = (ln - rn).abs();
                        let st = if let Some(t) = tol {
                            if d <= t {
                                "within_tolerance"
                            } else {
                                "out_of_tolerance"
                            }
                        } else if d == 0.0 {
                            "within_tolerance"
                        } else {
                            "out_of_tolerance"
                        };
                        (Some(d), st.into())
                    } else {
                        (None, "na_value".into())
                    }
                }
            };
            rows.push(ComparisonRow {
                model_id: key.0,
                term_id: key.1,
                term_label,
                statistic_key: "std_error".into(),
                left_raw: lrow.map(|x| x.se_raw.clone()),
                right_raw: rrow.map(|x| x.se_raw.clone()),
                left_numeric: lrow.and_then(|x| x.se_num),
                right_numeric: rrow.and_then(|x| x.se_num),
                abs_diff: se_diff,
                match_status: se_status,
            });
        }
    }

    let mut limitations = vec![
        "Read-only reconciliation over stored precision strings; no models re-estimated.".into(),
        "No automatic winner selection by fit index, significance, or p-value.".into(),
    ];
    if !allow_numeric_diff {
        limitations.push(
            "Equivalence checks and percent differences intentionally suppressed because estimands, SE types, sample sizes, or metadata differ.".into(),
        );
    }

    Ok(ComparisonResult {
        id: format!("cmp:{}", &uuid::Uuid::new_v4().to_string()[..8]),
        workspace_id: spec.workspace_id.clone(),
        purpose: spec.purpose.clone(),
        category,
        declared_tolerance: if allow_numeric_diff { tol } else { None },
        left_source: left.relative_path.clone(),
        right_source: right.relative_path.clone(),
        left_sha256: left.sha256.clone(),
        right_sha256: right.sha256.clone(),
        left_meta,
        right_meta,
        metadata_differences: differences,
        rows,
        limitations,
        created_at: chrono::Utc::now().to_rfc3339(),
    })
}
