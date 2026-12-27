//! The level of the intervals and the sides of the test in the usual analyses. The numbers are held against
//! formulas and against R's own functions, and the readable scripts have to give them again.
//! Tests that need R are skipped without it.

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

/// V1 to V3 are amounts, V4 has two groups, V5 three, V6 two answers that hang on V1. Invented.
fn people(n: u32) -> Dataset {
    let mut state = 31u32;
    let mut noise = || {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(state >> 8) / f64::from(1u32 << 24) - 0.5
    };
    let mut text = String::from("first,second,third,two,three,happened\n");
    for i in 0..n {
        let first = 4.0 * noise() + f64::from(i % 2) * 0.6;
        let second = 0.4 * first + 3.0 * noise() + 0.5;
        let third = 0.3 * second + 3.0 * noise();
        let happened = i32::from(first + 4.0 * noise() > 0.3);
        text += &format!(
            "{first:.1},{second:.1},{third:.1},g{},h{},{happened}\n",
            i % 2,
            i % 3
        );
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn run(data: &Dataset, mut request: Value, details: &Value) -> CoreResult<DataAnalysisResult> {
    request["token"] = data.summary.token.clone().into();
    request["details"] = details.clone();
    run_analysis(
        data,
        &serde_json::from_value(request).unwrap(),
        &rscript().unwrap(),
    )
}

fn cells(result: &DataAnalysisResult, id: &str, col: &str) -> Vec<f64> {
    let t = result.tables.iter().find(|t| t.id == id).unwrap();
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows.iter().filter_map(|r| r.cells[c]).collect()
}

fn groups(by: &str, ranks: bool) -> Value {
    json!({"analysis": "compare_groups", "outcome": "V1", "group": by, "variables": [], "ranks": ranks})
}

fn twice(columns: &[&str], ranks: bool) -> Value {
    json!({"analysis": "repeated", "variables": columns, "ranks": ranks})
}

fn related(method: &str) -> Value {
    json!({"analysis": "correlation", "variables": ["V1", "V2"], "method": method})
}

#[test]
fn every_interval_follows_the_level() {
    if rscript().is_none() {
        return;
    }
    let data = people(60);
    let all = ["V1", "V2", "V3"];
    for (request, tables) in [
        (
            groups("V4", false),
            &["t_test", "effect_size", "group_ranges"][..],
        ),
        (
            groups("V5", false),
            &["group_stats", "games_howell", "tukey"],
        ),
        (groups("V4", true), &["effect_size"]),
        (twice(&all[..2], false), &["paired_test", "effect_size"]),
        (twice(&all, false), &["repeated_pairs"]),
        (twice(&all[..2], true), &["effect_size"]),
        (related("pearson"), &["correlation_pairs"]),
        (related("spearman"), &["correlation_pairs"]),
        (related("kendall"), &["correlation_pairs"]),
        (
            json!({"analysis": "regression", "outcome": "V3", "variables": ["V1", "V2"]}),
            &["coefficients"],
        ),
        (
            json!({"analysis": "regression", "outcome": "V3", "variables": ["V1", "V2"], "robust": true}),
            &["coefficients"],
        ),
        (
            json!({"analysis": "reliability", "variables": all}),
            &["reliability"],
        ),
        (
            json!({"analysis": "logistic", "outcome": "V6", "event": 1, "variables": ["V1"]}),
            &["logit_coefficients"],
        ),
        (
            json!({"analysis": "factorial", "outcome": "V1", "group": "V4", "second": "V5", "variables": []}),
            &["adjusted_means"],
        ),
    ] {
        let [at90, at95, at99] = [json!({"level": 90}), json!({}), json!({"level": 99})]
            .map(|d| run(&data, request.clone(), &d).unwrap());
        for id in tables {
            let (low, high) = if *id == "logit_coefficients" {
                ("odds_low", "odds_high")
            } else {
                ("ci_low", "ci_high")
            };
            let ends = |r| (cells(r, id, low), cells(r, id, high));
            let (narrow, usual, wide) = (ends(&at90), ends(&at95), ends(&at99));
            assert!(!usual.0.is_empty(), "{id}");
            for i in 0..usual.0.len() {
                assert!(
                    wide.0[i] < usual.0[i] && usual.0[i] < narrow.0[i],
                    "{request} {id}"
                );
                assert!(
                    wide.1[i] > usual.1[i] && usual.1[i] > narrow.1[i],
                    "{request} {id}"
                );
            }
        }
    }
}

#[test]
fn one_side_halves_a_symmetric_test_and_leaves_5_percent_on_each_side() {
    if rscript().is_none() {
        return;
    }
    let data = people(60);
    for (request, id, p) in [
        (groups("V4", false), "t_test", "p"),
        (groups("V4", true), "mann_whitney", "p"),
        (twice(&["V1", "V2"], false), "paired_test", "p"),
        (twice(&["V1", "V2"], true), "wilcoxon", "p"),
        (related("pearson"), "correlation_pairs", "p"),
        (related("spearman"), "correlation_pairs", "p"),
        (related("kendall"), "correlation_pairs", "p"),
    ] {
        let [both, one, at90] = [json!({}), json!({"oneSided": true}), json!({"level": 90})]
            .map(|d| run(&data, request.clone(), &d).unwrap());
        for (a, b) in cells(&both, id, p).iter().zip(cells(&one, id, p)) {
            assert!((a / 2.0 - b).abs() <= 1e-12 * a, "{request}");
        }
        let effect = if id == "correlation_pairs" {
            id
        } else {
            "effect_size"
        };
        for (a, b) in cells(&one, effect, "ci_low")
            .iter()
            .zip(cells(&at90, effect, "ci_low"))
        {
            assert!((a - b).abs() < 1e-9, "{request}");
        }
        assert_eq!(
            serde_json::to_value(&one).unwrap()["details"],
            json!({"oneSided": true})
        );
    }
}

/// Six people without ties: the exact chances can be counted by hand.
#[test]
fn exact_tests_count_one_side() {
    if rscript().is_none() {
        return;
    }
    let data = load_built_in_csv("data.csv", b"y,g\n1,a\n2,a\n4,a\n3,b\n5,b\n6,b\n").unwrap();
    // Rank sum 7 of 3 from 6: 1 + 2 + 3 and 1 + 2 + 4 are as low, 2 of 20 ways.
    let request = json!({"analysis": "compare_groups", "outcome": "V1", "group": "V2", "variables": [], "ranks": true});
    for (details, chance) in [(json!({}), 0.2), (json!({"oneSided": true}), 0.1)] {
        let result = run(&data, request.clone(), &details).unwrap();
        assert!((cells(&result, "mann_whitney", "p_exact")[0] - chance).abs() < 1e-12);
    }
    // Five of six rise, and the one that falls moves least: 2 of the 64 ways are as far on that side.
    let moved = b"a,b\n1,0.5\n1,2\n1,3\n1,4\n1,5\n1,6\n";
    let data = load_built_in_csv("data.csv", moved).unwrap();
    for (details, chance) in [
        (json!({}), 4.0 / 64.0),
        (json!({"oneSided": true}), 2.0 / 64.0),
    ] {
        let result = run(&data, twice(&["V1", "V2"], true), &details).unwrap();
        assert!((cells(&result, "wilcoxon", "p_exact")[0] - chance).abs() < 1e-12);
        // The sign test: 1 of 6 or fewer, 7 of 64 ways.
        let sign = if chance > 0.04 { 14.0 } else { 7.0 } / 64.0;
        assert!((cells(&result, "sign_test", "p")[0] - sign).abs() < 1e-12);
    }
}

#[test]
fn one_side_needs_two_groups_or_times() {
    if rscript().is_none() {
        return;
    }
    let data = people(30);
    for request in [
        groups("V5", false),
        groups("V5", true),
        twice(&["V1", "V2", "V3"], false),
        twice(&["V1", "V2", "V3"], true),
    ] {
        match run(&data, request, &json!({"oneSided": true})) {
            Err(CoreError::Data { code, .. }) => assert_eq!(code, "one_side_needs_two"),
            other => panic!("{other:?}"),
        }
    }
}
