//! What a moderator adds to PLS-SEM follows the settings of the model. Skipped without R.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;

/// 200 people with two items for each of three axes. The arrow from x to y grows a little with w. Invented.
fn answers() -> Dataset {
    let mut seed = 5_u32;
    let mut noise = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 16) / 65_536.0 - 0.5
    };
    let mut text = String::from("x1,x2,w1,w2,y1,y2\n");
    for _ in 0..200 {
        let (x, w) = (2.0 * noise(), 2.0 * noise());
        let y = 0.4 * x + 0.1 * w + 0.4 * x * w + 1.5 * noise();
        let row: Vec<String> = [x, x, w, w, y, y]
            .iter()
            .map(|v| format!("{:.2}", v + 0.8 * noise()))
            .collect();
        text += &format!("{}\n", row.join(","));
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn run(data: &Dataset, details: Value) -> Option<DataAnalysisResult> {
    let Some(r) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
        return None;
    };
    let request: DataAnalysisRequest = serde_json::from_value(json!({
        "token": data.summary.token, "analysis": "pls", "variables": [], "details": details,
        "structure": {
            "constructs": [
                {"name": "Ease", "items": ["V1", "V2"]},
                {"name": "Support", "items": ["V3", "V4"]},
                {"name": "Loyalty", "items": ["V5", "V6"]},
            ],
            "paths": [[0, 2], [1, 2]],
            "moderations": [[0, 1, 2]],
        },
    }))
    .unwrap();
    Some(run_analysis(data, &request, &r).unwrap())
}

fn column(result: &DataAnalysisResult, id: &str, col: &str) -> Vec<f64> {
    let t = result.tables.iter().find(|t| t.id == id).unwrap();
    let at = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows.iter().filter_map(|r| r.cells[at]).collect()
}

fn close(ours: &[f64], theirs: &[f64], what: &str) {
    assert_eq!(ours.len(), theirs.len(), "{what}");
    for (a, b) in ours.iter().zip(theirs) {
        assert!((a - b).abs() <= 1e-12, "{what}: {a} and {b}");
    }
}

const TABLES: [&str; 3] = ["pls_moderation", "pls_slopes", "htmt"];

#[test]
fn the_product_its_slopes_and_htmt_follow_the_settings() {
    let data = answers();
    let Some(usual) = run(&data, json!({})) else {
        return;
    };
    let surer = run(&data, json!({"level": 99})).unwrap();
    let one = run(&data, json!({"oneSided": true})).unwrap();
    let ninety = run(&data, json!({"level": 90})).unwrap();
    let corrected = run(&data, json!({"corrected": true})).unwrap();
    for id in TABLES {
        let of = |r: &DataAnalysisResult, col: &str| column(r, id, col);
        assert!(!of(&usual, "boot_low").is_empty());
        for (wide, narrow) in [(&surer, &usual), (&usual, &ninety)] {
            let (low, high) = (of(wide, "boot_low"), of(wide, "boot_high"));
            for (i, inside) in of(narrow, "boot_low").iter().enumerate() {
                assert!(low[i] < *inside, "{id}");
            }
            for (i, inside) in of(narrow, "boot_high").iter().enumerate() {
                assert!(high[i] > *inside, "{id}");
            }
        }
        // To one side 5% are left out at each end, as at 90%.
        close(&of(&one, "boot_low"), &of(&ninety, "boot_low"), id);
        assert_ne!(of(&corrected, "boot_low"), of(&usual, "boot_low"), "{id}");
        assert_eq!(of(&corrected, "boot_se"), of(&usual, "boot_se"), "{id}");
    }
    for id in ["pls_moderation", "pls_slopes"] {
        for (half, whole) in (column(&one, id, "p").iter()).zip(column(&usual, id, "p")) {
            assert!((2.0 * half - whole).abs() <= 1e-9 * whole, "{id}");
        }
    }
    // The corrected ends of the product are those that the table of the samples shows beside the others.
    close(
        &column(&corrected, "pls_moderation", "boot_low"),
        &column(&usual, "pls_moderation_boot", "bc_low"),
        "bc_low",
    );
}

#[test]
fn a_mediation_that_changes_follows_the_settings() {
    let Some(r) = find_rscript_executable(None) else {
        return;
    };
    let data = answers();
    let run = |details: Value, moderates: Value| {
        let request: DataAnalysisRequest = serde_json::from_value(json!({
            "token": data.summary.token, "analysis": "mediation", "outcome": "V5", "variables": [], "details": details,
            "model": { "focal": "V1", "mediators": ["V6"], "moderator": "V3", "moderates": moderates },
        }))
        .unwrap();
        run_analysis(&data, &request, &r).unwrap()
    };
    for (moderates, change) in [
        (json!(["first"]), "mediation_index"),
        (json!(["first", "last"]), "indirect_change"),
    ] {
        let run = |details| run(details, moderates.clone());
        let usual = run(json!({}));
        let surer = run(json!({"level": 99}));
        let corrected = run(json!({"corrected": true}));
        let again = run(json!({"seed": 7}));
        for id in ["conditional_indirect", change] {
            let of = |r: &DataAnalysisResult, col: &str| column(r, id, col);
            for (i, low) in of(&usual, "boot_low").iter().enumerate() {
                assert!(of(&surer, "boot_low")[i] < *low, "{id}");
                assert!(
                    of(&surer, "boot_high")[i] > of(&usual, "boot_high")[i],
                    "{id}"
                );
            }
            for other in [&surer, &corrected, &again] {
                assert_eq!(of(other, "b"), of(&usual, "b"), "{id}");
                assert_ne!(of(other, "boot_low"), of(&usual, "boot_low"), "{id}");
            }
        }
    }
}
