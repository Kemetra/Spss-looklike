//! HTMT2 where geometric means are delicate. Skipped without R. The numbers themselves are compared with
//! Python in `checks.json` and with semTools in `scripts/compare_with_r`.

use serde_json::json;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::load_built_in_csv;
use thesis_studio_core::runtime::find_rscript_executable;

/// Forty people. `a1` and `a2` have no correlation at all, and `a3` goes with both.
fn answers() -> String {
    let mut text = String::from("a1,a2,a3,a4,b1,b2,b3\n");
    let mut seed = 7_u32;
    let mut noise = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 16) / 65_536.0 - 0.5
    };
    for i in 0..40 {
        let (a1, a2) = (f64::from(i % 2), f64::from(i / 2 % 2));
        let a3 = a1 + a2 + noise();
        let a4 = a3 + a1 + noise();
        let b = a3 + 2.0 * noise();
        let (b1, b2, b3) = (b + noise(), b + noise(), b + 2.0 * noise());
        text += &format!("{a1},{a2},{a3:.3},{a4:.3},{b1:.3},{b2:.3},{b3:.3}\n");
    }
    text
}

fn run(analysis: &str, first: &[&str]) -> Option<DataAnalysisResult> {
    let Some(r) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
        return None;
    };
    let data = load_built_in_csv("data.csv", answers().as_bytes()).unwrap();
    let keys = |names: &[&str]| -> Vec<String> {
        let of = |n: &&str| data.summary.columns.iter().find(|c| c.name == **n);
        names.iter().map(|n| of(n).unwrap().key.clone()).collect()
    };
    let request: DataAnalysisRequest = serde_json::from_value(json!({
        "token": data.summary.token, "analysis": analysis, "variables": [],
        "structure": { "constructs": [
            { "name": "A", "items": keys(first) },
            { "name": "B", "items": keys(&["b1", "b2", "b3"]) },
        ], "paths": [[0, 1]] },
    }))
    .unwrap();
    Some(run_analysis(&data, &request, &r).unwrap())
}

fn cell(result: &DataAnalysisResult, id: &str, col: &str) -> Option<f64> {
    let t = result.tables.iter().find(|t| t.id == id).unwrap();
    t.rows[0].cells[t.columns.iter().position(|c| c.key == col).unwrap()]
}

#[test]
fn both_kinds_of_model_give_the_same_htmt2() {
    let Some(pls) = run("pls", &["a1", "a3", "a4"]) else {
        return;
    };
    let sem = run("sem", &["a1", "a3", "a4"]).unwrap();
    let of = |r, col| cell(r, "htmt2", col).unwrap();
    assert!((of(&pls, "htmt2") - of(&sem, "htmt2")).abs() < 1e-9);
    for result in [&pls, &sem] {
        let [low, value, high] = ["boot_low", "htmt2", "boot_high"].map(|c| of(result, c));
        assert!(low < value && value < high, "{low} {value} {high}");
    }
}

#[test]
fn items_of_an_axis_without_any_correlation_leave_htmt2_out_and_nothing_else() {
    let Some(result) = run("pls", &["a1", "a2", "a3"]) else {
        return;
    };
    for col in ["htmt2", "boot_se", "boot_low", "boot_high"] {
        assert_eq!(cell(&result, "htmt2", col), None, "{col}");
    }
    for col in ["htmt", "boot_low", "boot_high"] {
        assert!(cell(&result, "htmt", col).is_some(), "{col}");
    }
}
