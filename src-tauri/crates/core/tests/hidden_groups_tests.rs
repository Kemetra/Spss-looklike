//! Hidden groups in answers from 1 to 5, where many splits are nearly as good as the best one. Tests that
//! need R are skipped without it.

use serde_json::json;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest};
use thesis_studio_core::dataset::load_built_in_csv;
use thesis_studio_core::runtime::find_rscript_executable;

/// Three groups of forty people who answer four questions.
fn answers(mut state: u32) -> Vec<String> {
    let mut chance = || {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(state >> 8) / f64::from(1u32 << 24)
    };
    let person = |i: usize| {
        let group = i % 3;
        let cells = [0, 1, 2, 3].map(|question| {
            let turn = if group > 0 { question } else { 0 };
            let middle = [2.0, 3.0, 4.0][(group + turn) % 3];
            let bell = (0..12).map(|_| chance()).sum::<f64>() - 6.0;
            (middle + bell + 0.5).floor().clamp(1.0, 5.0).to_string()
        });
        cells.join(",")
    };
    (0..120).map(person).collect()
}

/// The likelihood of three groups, as the app finds it.
fn found(rows: &[String]) -> f64 {
    let r = find_rscript_executable(None).unwrap();
    let text = format!("a,b,c,d\n{}\n", rows.join("\n"));
    let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
    let request: DataAnalysisRequest = serde_json::from_value(json!({
        "token": data.summary.token,
        "analysis": "profiles",
        "variables": ["V1", "V2", "V3", "V4"],
        "further": {"count": 3, "others": []},
    }))
    .unwrap();
    let result = run_analysis(&data, &request, &r).unwrap();
    let fit = result
        .tables
        .iter()
        .find(|t| t.id == "profile_fit")
        .unwrap();
    let column = (fit.columns.iter().position(|c| c.key == "loglik")).unwrap();
    let row = (fit.rows.iter().find(|r| r.label.key == "groups3")).unwrap();
    row.cells[column].unwrap()
}

/// The search used to stop at -690.43, and at -688.55 when the same people stood in the opposite order.
#[test]
fn the_best_split_is_found_in_any_order_of_the_people() {
    if find_rscript_executable(None).is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
        return;
    }
    let mut rows = answers(40);
    let one = found(&rows);
    rows.reverse();
    let other = found(&rows);
    assert!((one + 688.5398).abs() < 1e-3, "{one}");
    assert!((other - one).abs() < 1e-3, "{one} and {other}");
}
