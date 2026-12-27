//! Every effect size has its 95% interval. What the packages of R say about them is compared by
//! `scripts/compare_with_r`; here an analysis is held against another one that asks the same question.
//! Tests that need R are skipped without it.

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

/// The numbers of one row, in the order of the columns that are asked for.
fn row<const N: usize>(
    result: &DataAnalysisResult,
    table: &str,
    row: &str,
    columns: [&str; N],
) -> [f64; N] {
    let t = result.tables.iter().find(|t| t.id == table).unwrap();
    let cells = &t.rows.iter().find(|r| r.label.key == row).unwrap().cells;
    columns.map(|c| {
        let at = t.columns.iter().position(|x| x.key == c).unwrap();
        cells[at].unwrap_or_else(|| panic!("{table} {row} {c} is empty"))
    })
}

fn same<const N: usize>(a: [f64; N], b: [f64; N]) {
    assert!(
        a.iter().zip(b).all(|(a, b)| (a - b).abs() < 1e-7),
        "{a:?} {b:?}"
    );
}

/// Group, first time, second time, third time, the change, and an answer with two values.
fn file() -> Dataset {
    let mut text = String::from("g,t1,t2,t3,change,yes\n");
    for i in 0..48_u32 {
        let (group, a) = (i % 2, i * 7 % 11);
        let b = a + i * 5 % 7 + 2 * group;
        let c = b + i * 3 % 5;
        text += &format!(
            "{group},{a},{b},{c},{},{}\n",
            f64::from(b) - f64::from(a),
            u32::from(i * 5 % 7 + 2 * group > 3)
        );
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

const SIZE: [&str; 3] = ["value", "ci_low", "ci_high"];
const BESIDE: [&str; 3] = ["partial_eta2", "effect_low", "effect_high"];

#[test]
fn two_times_and_two_groups_say_what_the_change_says() {
    let Some(r) = rscript() else { return };
    let data = file();
    let mixed = run(
        &data,
        &r,
        json!({"analysis": "mixed_design", "group": "V1", "variables": ["V2", "V3"]}),
    );
    let change = run(
        &data,
        &r,
        json!({"analysis": "compare_groups", "outcome": "V5", "group": "V1"}),
    );
    let gap = mixed.tables.iter().find(|t| t.id == "mixed_differences");
    let key = &gap.unwrap().rows[0].label.key;
    same(
        row(
            &mixed,
            "mixed_differences",
            key,
            ["d", "effect_low", "effect_high"],
        ),
        row(&change, "effect_size", "cohen_d", SIZE),
    );
    // One column of groups is the same test again.
    let factorial = run(
        &data,
        &r,
        json!({"analysis": "factorial", "outcome": "V5", "group": "V1", "second": "V6"}),
    );
    let [eta, low, high] = row(&factorial, "between_effects", "V1", BESIDE);
    assert!(0.0 <= low && low < eta && eta < high && high < 1.0);
    let [eta, low, high] = row(&mixed, "mixed_tests", "times_groups", BESIDE);
    assert!(0.0 < low && low < eta && eta < high && high < 1.0);
}

#[test]
fn every_effect_size_lies_inside_its_interval() {
    let Some(r) = rscript() else { return };
    let data = file();
    let asked = [
        (
            json!({"analysis": "compare_groups", "outcome": "V3", "group": "V1", "ranks": true}),
            "rank_biserial",
        ),
        (
            json!({"analysis": "association", "outcome": "V1", "group": "V6"}),
            "cramer_v",
        ),
        (
            json!({"analysis": "repeated", "variables": ["V2", "V3", "V4"]}),
            "partial_eta_squared",
        ),
        (
            json!({"analysis": "repeated", "variables": ["V2", "V3"], "ranks": true}),
            "matched_rank_biserial",
        ),
        (
            json!({"analysis": "repeated", "variables": ["V2", "V3", "V4"], "ranks": true}),
            "kendall_w",
        ),
    ];
    for (parts, name) in asked {
        let [value, low, high] = row(&run(&data, &r, parts), "effect_size", name, SIZE);
        assert!(
            -1.0 <= low && low <= value && value <= high && high <= 1.0 && low < high,
            "{name}: {value} [{low}, {high}]"
        );
    }
}

#[test]
fn groups_that_do_not_overlap_still_get_an_interval() {
    let Some(r) = rscript() else { return };
    let data =
        load_built_in_csv("data.csv", b"g,y\n1,1\n1,2\n1,3\n1,2\n2,4\n2,5\n2,6\n2,5\n").unwrap();
    let parts =
        json!({"analysis": "compare_groups", "outcome": "V2", "group": "V1", "ranks": true});
    let [value, low, high] = row(&run(&data, &r, parts), "effect_size", "rank_biserial", SIZE);
    assert_eq!((value, low), (-1.0, -1.0));
    assert!(-0.5 < high && high < 0.5, "{high}");
}

#[test]
fn groups_that_are_too_alike_do_not_look_like_proof() {
    let Some(r) = rscript() else { return };
    let mut text = String::from("a,b\n");
    for i in 0..40 {
        text += &format!("{},{}\n", i % 2, i / 2 % 2);
    }
    let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
    let result = run(
        &data,
        &r,
        json!({"analysis": "association", "outcome": "V1", "group": "V2"}),
    );
    let t = result
        .tables
        .iter()
        .find(|t| t.id == "effect_size")
        .unwrap();
    assert_eq!(t.rows[0].cells, [Some(0.0), None, None]);
}
