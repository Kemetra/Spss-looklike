//! The other ways of an analysis keep the level of its intervals and the side of its test, and opinions
//! of experts, which have no interval, keep no level. Tests that need R are skipped without it.

use serde_json::{json, Value};
use std::path::PathBuf;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::{CoreError, CoreResult};

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    if found.is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

/// Two groups, three groups, a factor that goes with the result and one that does not. Invented.
fn people() -> Dataset {
    let mut seed = 11u32;
    let mut next = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 8) / f64::from(1u32 << 24)
    };
    let mut text = "two,three,first,second,result\n".to_string();
    for i in 0..60 {
        let (a, b) = (next() * 10.0, next() * 10.0);
        let y = 0.3 * a + 6.0 * next() + if i % 2 == 0 { 1.0 } else { 0.0 };
        text += &format!("g{},t{},{a:.2},{b:.2},{y:.2}\n", i % 2, i % 3);
    }
    load_built_in_csv("people.csv", text.as_bytes()).unwrap()
}

fn run(data: &Dataset, mut request: Value) -> CoreResult<DataAnalysisResult> {
    request["token"] = data.summary.token.clone().into();
    run_analysis(
        data,
        &serde_json::from_value(request).unwrap(),
        &rscript().unwrap(),
    )
}

fn shaken(main: &Value, focal: &Value) -> Value {
    let mut again = main.clone();
    again["analysis"] = "shake".into();
    again["shake"] =
        json!({"base": main["analysis"], "focal": focal, "reason": "Written in the plan"});
    again
}

fn cell(result: &DataAnalysisResult, id: &str, row: &str, col: &str) -> f64 {
    let t = result.tables.iter().find(|t| t.id == id).unwrap();
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    let found = t.rows.iter().find(|r| r.label.key == row);
    found.and_then(|r| r.cells[c]).unwrap()
}

#[test]
fn the_first_way_has_the_settings_of_the_main_analysis() {
    if rscript().is_none() {
        return;
    }
    let data = people();
    let groups =
        json!({"analysis": "compare_groups", "outcome": "V5", "group": "V1", "variables": []});
    let mut ranks = groups.clone();
    ranks["ranks"] = true.into();
    let pair = json!({"analysis": "correlation", "variables": ["V3", "V5"]});
    let mut order = pair.clone();
    order["method"] = "spearman".into();
    let model = json!({"analysis": "regression", "outcome": "V5", "variables": ["V3", "V4"]});
    let one = json!({"oneSided": true});
    let both = json!({"oneSided": true, "level": 99});
    let level = json!({"level": 90});
    let two = json!(["V3", "V5"]);
    // The main analysis, what is tried, its settings, and where its number, interval and p stand.
    let cases = [
        (&groups, json!([]), &one, "t_test", "welch", "welch|all"),
        (&groups, json!([]), &both, "t_test", "welch", "welch|all"),
        (&groups, json!([]), &level, "t_test", "welch", "welch|all"),
        (&ranks, json!([]), &one, "mann_whitney", "", "ranks|all"),
        (
            &pair,
            two.clone(),
            &both,
            "correlation_pairs",
            "V3|V5",
            "pearson|all",
        ),
        (
            &order,
            two,
            &one,
            "correlation_pairs",
            "V3|V5",
            "spearman|all",
        ),
        (
            &model,
            json!(["V3"]),
            &level,
            "coefficients",
            "V3",
            "usual|all",
        ),
    ];
    for (main, focal, details, table, row, way) in cases {
        let mut main = main.clone();
        main["details"] = details.clone();
        let before = run(&data, main.clone()).unwrap();
        let after = run(&data, shaken(&main, &focal)).unwrap();
        assert_eq!(serde_json::to_value(after.details).unwrap(), *details);
        let columns: &[&str] = if row.is_empty() {
            &["p"]
        } else {
            &["p", "ci_low", "ci_high"]
        };
        let first = before.tables.iter().find(|t| t.id == table).unwrap();
        let row = if row.is_empty() {
            &first.rows[0].label.key
        } else {
            row
        };
        for col in columns {
            let (a, b) = (
                cell(&after, "shake", way, col),
                cell(&before, table, row, col),
            );
            assert!(
                (a - b).abs() <= 1e-9 * b.abs(),
                "{main}, {col}: {a} and {b}"
            );
        }
    }
}

/// With one wild answer the averages and the ranks point to different sides, and the ranks may not
/// become a result for the side that the main analysis did not ask about.
#[test]
fn every_way_asks_about_the_same_side() {
    if rscript().is_none() {
        return;
    }
    let a = [1.0, 2.1, 3.2, 4.3, 5.4, 6.5, 60.0];
    let b = [3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0];
    let mut text = "group,result\n".to_string();
    for (g, values) in [("a", a), ("b", b)] {
        for v in values {
            text += &format!("{g},{v}\n");
        }
    }
    let data = load_built_in_csv("few.csv", text.as_bytes()).unwrap();
    let main = json!({"analysis": "compare_groups", "outcome": "V2", "group": "V1", "variables": [], "details": {"oneSided": true}});
    let result = run(&data, shaken(&main, &json!([]))).unwrap();
    assert!(cell(&result, "shake", "welch|all", "estimate") > 0.0);
    assert!(cell(&result, "shake", "welch|all", "p") < 0.5);

    // How often 7 of the 14 people have ranks at least as high as those of the first group.
    let all: Vec<f64> = a.iter().chain(&b).copied().collect();
    let rank = |v: f64| all.iter().filter(|x| **x <= v).count();
    let seen: usize = a.iter().map(|v| rank(*v)).sum();
    let picks: Vec<usize> = (0..1u32 << 14)
        .filter(|m| m.count_ones() == 7)
        .map(|m| (0..14).filter(|i| m >> i & 1 == 1).map(|i| i + 1).sum())
        .collect();
    let high = picks.iter().filter(|s| **s >= seen).count() as f64 / picks.len() as f64;
    assert!(high > 0.5);
    let p = cell(&result, "shake", "ranks|all", "p");
    assert!((p - high).abs() < 1e-12, "{p} and {high}");
}

#[test]
fn one_side_needs_two_groups_here_too() {
    if rscript().is_none() {
        return;
    }
    let data = people();
    let main = json!({"analysis": "compare_groups", "outcome": "V5", "group": "V2", "variables": [], "details": {"oneSided": true}});
    let refused = run(&data, shaken(&main, &json!([])));
    assert!(matches!(refused, Err(CoreError::Data { code, .. }) if code == "one_side_needs_two"));
}

#[test]
fn opinions_of_experts_have_no_level() {
    if rscript().is_none() {
        return;
    }
    let mut text = "clear,fits\n".to_string();
    for i in 0..8 {
        text += &format!("{},{}\n", 1 + i % 2, 1 + i % 3);
    }
    let data = load_built_in_csv("experts.csv", text.as_bytes()).unwrap();
    let ask = |rating: Value| json!({"analysis": "raters", "variables": ["V1", "V2"], "rating": rating, "details": {"level": 99}});
    let experts = run(&data, ask(json!({"task": "experts", "accepted": ["1"]}))).unwrap();
    assert_eq!(experts.details.level, None);
    let names = run(&data, ask(json!({"task": "names"}))).unwrap();
    assert_eq!(names.details.level, Some(99));
}
