//! The bootstrap interval of the intraclass correlation. Its numbers are held against a separate calculation by
//! `scripts/compare_with_r`; here are the rules around it. Tests that need R are skipped without it.

use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    if found.is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

fn run(data: &Dataset, r: &Path, mut parts: Value) -> DataAnalysisResult {
    parts["token"] = data.summary.token.clone().into();
    let request: DataAnalysisRequest = serde_json::from_value(parts).unwrap();
    run_analysis(data, &request, r).unwrap()
}

/// Marks of two raters, the first of them again, and the first plus one.
fn file(rows: u32) -> Dataset {
    let mut text = String::from("first,second,same,higher\n");
    for i in 0..rows {
        let (a, b) = (i * 7 % 11, i * 7 % 11 + i * 5 % 4);
        text += &format!("{a},{b},{a},{}\n", a + 1);
    }
    load_built_in_csv("marks.csv", text.as_bytes()).unwrap()
}

const ROWS: [&str; 4] = [
    "exact_single",
    "exact_average",
    "alike_single",
    "alike_average",
];

fn ends(result: &DataAnalysisResult, table: &str, columns: [&str; 2]) -> Vec<[Option<f64>; 2]> {
    let t = result.tables.iter().find(|t| t.id == table).unwrap();
    assert_eq!(
        t.rows
            .iter()
            .map(|r| r.label.key.as_str())
            .collect::<Vec<_>>(),
        ROWS
    );
    let at = columns.map(|c| t.columns.iter().position(|x| x.key == c).unwrap());
    t.rows.iter().map(|r| at.map(|i| r.cells[i])).collect()
}

fn said(result: &DataAnalysisResult, code: &str) -> Option<u32> {
    let note = result.notes.iter().find(|n| n.code == code)?;
    note.detail.key.parse().ok()
}

fn raters(columns: [&str; 2]) -> Value {
    json!({"analysis": "raters", "variables": columns, "rating": {"task": "amounts"}})
}

#[test]
fn the_bootstrap_interval_stands_beside_the_first_one() {
    let Some(r) = rscript() else { return };
    let data = file(60);
    let result = run(&data, &r, raters(["V1", "V2"]));
    let again = ends(&result, "icc", ["boot_low", "boot_high"]);
    let first = ends(&result, "icc", ["ci_low", "ci_high"]);
    let value = ends(&result, "icc", ["icc", "icc"]);
    for ((again, first), value) in again.iter().zip(&first).zip(&value) {
        let [low, high] = again.map(Option::unwrap);
        assert!(low < value[0].unwrap() && value[0].unwrap() < high);
        assert_ne!(again, first);
    }
    // The average of two raters follows from one rater by Spearman and Brown's formula, ends included.
    for one in [0, 2] {
        for end in [0, 1] {
            let (single, average) = (again[one][end].unwrap(), again[one + 1][end].unwrap());
            assert!((2.0 * single / (1.0 + single) - average).abs() < 1e-12);
        }
    }
    assert_eq!(said(&result, "boot_samples"), Some(5000));
    assert_eq!(said(&result, "boot_seed"), Some(20_251_225));
    assert_eq!(said(&result, "boot_dropped"), None);

    // The same people twice is the same question, and the same file gives the same numbers.
    let twice = run(
        &data,
        &r,
        json!({"analysis": "steadiness", "variables": ["V1", "V2"], "more": {"task": "twice"}}),
    );
    assert_eq!(ends(&twice, "twice_icc", ["boot_low", "boot_high"]), again);
}

#[test]
fn no_bootstrap_interval_without_disagreement() {
    let Some(r) = rscript() else { return };
    let result = run(&file(20), &r, raters(["V1", "V3"]));
    assert_eq!(
        ends(&result, "icc", ["boot_low", "boot_high"]),
        [[None, None]; 4]
    );
    // One rater always gives one more: the order is the same, the marks are not.
    let result = run(&file(20), &r, raters(["V1", "V4"]));
    let again = ends(&result, "icc", ["boot_low", "boot_high"]);
    assert!(again[0][0].unwrap() < again[0][1].unwrap());
    assert_eq!(again[2..], [[None, None]; 2]);
}

#[test]
fn samples_of_one_row_only_are_counted_as_lost() {
    let Some(r) = rscript() else { return };
    let result = run(&file(3), &r, raters(["V1", "V2"]));
    // One sample in nine draws the same of the three rows every time.
    assert!((450..660).contains(&said(&result, "boot_dropped").unwrap()));
}
