//! Solutions whose numbers cannot be right together: what the app says of them is what lavaan 0.6-17 says of the same made-up
//! answers (scripts/compare_with_r/impossible.R writes them and many more, and impossible.py compares). Skipped without R.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest};
use thesis_studio_core::dataset::load_built_in_csv;
use thesis_studio_core::runtime::find_rscript_executable;

fn has_r() -> bool {
    let found = find_rscript_executable(None).is_some();
    if !found {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

/// Three axes A, B and C with three items each.
fn axes() -> Vec<Value> {
    ["A", "B", "C"]
        .iter()
        .enumerate()
        .map(|(i, name)| {
            let items: Vec<String> = (1..=3).map(|k| format!("V{}", 3 * i + k)).collect();
            json!({ "name": name, "items": items })
        })
        .collect()
}

/// The notes about what is impossible, each with what it is about.
fn said(file: &str, mut request: Value) -> Vec<String> {
    let data = load_built_in_csv("data.csv", file.as_bytes()).unwrap();
    request["variables"] = json!([]);
    request["token"] = json!(data.summary.token);
    let request: DataAnalysisRequest = serde_json::from_value(request).unwrap();
    let r = find_rscript_executable(None).unwrap();
    run_analysis(&data, &request, &r)
        .unwrap()
        .notes
        .iter()
        .filter(|n| {
            n.code.contains("impossible")
                || ["negative_variance", "constructs_not_apart"].contains(&n.code.as_str())
        })
        .map(|n| {
            format!(
                "{}|{}",
                n.code,
                if n.detail.names.is_empty() {
                    n.detail.key.clone()
                } else {
                    n.detail.names.join("|")
                }
            )
        })
        .collect()
}

fn model(paths: &[[usize; 2]], errors: &[[&str; 2]]) -> Value {
    json!({ "analysis": "sem", "structure": { "constructs": axes(), "paths": paths, "errors": errors } })
}

const NONE: [&str; 0] = [];
const AXES: &str = include_str!("data/impossible/axes.csv");
const ERRORS: &str = include_str!("data/impossible/errors.csv");
const NEAR: &str = include_str!("data/impossible/near.csv");

#[test]
fn axes_that_cannot_go_together_like_this_are_noticed() {
    if !has_r() {
        return;
    }
    assert_eq!(said(AXES, model(&[], &[])), ["axes_impossible_together|"]);
    // The model with arrows has a sound solution of its own. Only the table of the axes comes from the other one.
    assert_eq!(
        said(AXES, model(&[[0, 1], [1, 2]], &[])),
        ["measures_impossible|"]
    );
}

#[test]
fn errors_that_cannot_go_together_like_this_are_noticed() {
    if !has_r() {
        return;
    }
    let tied = [["V1", "V4"], ["V4", "V7"], ["V1", "V7"]];
    // No two of them reach 1: the three correlations are .54, .15 and -.79.
    assert_eq!(
        said(ERRORS, model(&[], &tied)),
        ["errors_impossible_together|V4|V7"]
    );
}

/// The smallest eigenvalue of the axes is .0013: sound, and lavaan warns of nothing.
#[test]
fn a_sound_solution_near_the_border_gets_no_warning() {
    if !has_r() {
        return;
    }
    assert_eq!(said(NEAR, model(&[], &[])), NONE);
    let mut constructs = axes();
    constructs.push(json!({ "name": "G", "items": [], "parts": [0, 1, 2] }));
    let whole = json!({ "analysis": "sem", "structure": { "constructs": constructs, "paths": [], "errors": [] } });
    // One axis above the three has another solution, and that one is impossible.
    assert!(!said(NEAR, whole).is_empty());
}

#[test]
fn every_step_of_a_comparison_of_groups_is_looked_at() {
    if !has_r() {
        return;
    }
    let fair = json!({ "analysis": "fairness", "group": "V10", "structure": { "constructs": axes(), "paths": [] } });
    // The first two steps are sound. The averages come from the third.
    let third = said(include_str!("data/impossible/third_step.csv"), fair.clone());
    assert!(
        third.contains(&"impossible_step|intercepts".to_string()),
        "{third:?}"
    );
    assert!(
        !third
            .iter()
            .any(|n| n.ends_with("|pattern") || n.ends_with("|loadings")),
        "{third:?}"
    );
    assert_eq!(
        third
            .iter()
            .filter(|n| !n.starts_with("impossible_step"))
            .count(),
        1,
        "{third:?}"
    );
    // Only the step that the averages do not need.
    assert_eq!(
        said(include_str!("data/impossible/fourth_step.csv"), fair),
        ["impossible_step|errors"]
    );
}
