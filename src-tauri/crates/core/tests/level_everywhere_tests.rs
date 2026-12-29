//! Every analysis with intervals lets the person set their level. A higher level gives a wider interval
//! around the same estimate, and no test moves with it. Tests that need R are skipped without it.

use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisResult};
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

/// V1 to V3 are amounts, V4 has two groups, V5 three, V6 to V8 are answers from 1 to 5, V9 is a count,
/// V10 a time, V11 whether it happened, V12 a weight. Invented.
fn people() -> Dataset {
    people_with(|_| false)
}

/// The same people, with no answer in V2 where `gone` says so.
fn people_with(gone: fn(u32) -> bool) -> Dataset {
    let mut state = 77u32;
    let mut noise = || {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(state >> 8) / f64::from(1u32 << 24) - 0.5
    };
    let mut text = String::from("a,b,c,two,three,q1,q2,q3,count,time,seen,weight\n");
    for i in 0..90 {
        let a = 4.0 * noise() + f64::from(i % 2) * 0.6;
        let b = 0.4 * a + 3.0 * noise() + 0.5;
        let c = 0.3 * b + 3.0 * noise();
        let b = if gone(i) {
            String::new()
        } else {
            format!("{b:.1}")
        };
        text += &format!("{a:.1},{b},{c:.1},g{},h{}", i % 2, i % 3);
        for _ in 0..3 {
            text += &format!(
                ",{}",
                (3.0 + 0.8 * a + 2.0 * noise()).round().clamp(1.0, 5.0)
            );
        }
        let count = (2.0 + 0.5 * a + 3.0 * noise()).round().max(0.0);
        let time = 10.0 + 15.0 * (noise() + 0.5) - a;
        let seen = i32::from(noise() < 0.25);
        text += &format!(",{count},{time:.1},{seen},{:.1}\n", 1.0 + noise());
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn at_level(rscript: &Path, data: &Dataset, request: &Value, level: u32) -> DataAnalysisResult {
    let mut request = request.clone();
    request["token"] = data.summary.token.clone().into();
    if level != 95 {
        request["details"] = json!({ "level": level });
    }
    run_analysis(
        data,
        &serde_json::from_value(request.clone()).unwrap(),
        rscript,
    )
    .unwrap_or_else(|e| panic!("{request}: {e:?}"))
}

fn is_low(key: &str) -> bool {
    key == "low" || key.ends_with("_low") || key == "low_percent"
}

fn is_high(key: &str) -> bool {
    key == "high" || key.ends_with("_high") || key == "high_percent"
}

/// The intervals follow the level, and every other number stays. Gives how many ends moved.
fn follows(rscript: &Path, data: &Dataset, request: &Value, stays: &[&str]) -> usize {
    let [at90, at95, at99] = [90, 95, 99].map(|l| at_level(rscript, data, request, l));
    let mut moved = 0;
    for (t, usual) in at95.tables.iter().enumerate() {
        for (r, row) in usual.rows.iter().enumerate() {
            for (c, column) in usual.columns.iter().enumerate() {
                let narrow = at90.tables[t].rows[r].cells[c];
                let wide = at99.tables[t].rows[r].cells[c];
                let place = format!("{} {} {}: {request}", usual.id, r, column.key);
                let end =
                    !stays.contains(&column.key.as_str()) && !stays.contains(&usual.id.as_str());
                match (narrow, row.cells[c], wide) {
                    (Some(n), Some(u), Some(w)) if end && is_low(&column.key) => {
                        assert!(w <= u && u <= n, "{place}");
                        moved += usize::from(w < n);
                    }
                    (Some(n), Some(u), Some(w)) if end && is_high(&column.key) => {
                        assert!(w >= u && u >= n, "{place}");
                        moved += usize::from(w > n);
                    }
                    (n, u, w) => assert!(n == u && u == w, "{place}: {n:?} {u:?} {w:?}"),
                }
            }
        }
    }
    moved
}

#[test]
fn a_higher_level_widens_the_intervals_and_moves_nothing_else() {
    let Some(rscript) = rscript() else { return };
    let data = people();
    for request in [
        json!({"analysis": "mixed_design", "group": "V5", "variables": ["V1", "V2", "V3"]}),
        json!({"analysis": "partial", "variables": ["V1", "V2"], "method": "pearson", "further": {"others": ["V3"]}}),
        json!({"analysis": "pair_links", "outcome": "V1", "variables": ["V3", "V6"], "further": {"others": ["V2"]}}),
        json!({"analysis": "blocks", "outcome": "V3", "variables": ["V1", "V2"], "more": {"steps": [1, 2]}}),
        json!({"analysis": "known_number", "variables": ["V1"], "more": {"task": "mean", "number": 0.5}}),
        json!({"analysis": "many_answers", "outcome": "V6", "variables": ["V1"], "more": {"task": "ordered", "order": [1, 2, 3, 4, 5]}}),
        json!({"analysis": "counts", "outcome": "V9", "variables": ["V1"]}),
        json!({"analysis": "waiting", "outcome": "V10", "group": "V4", "event": 1, "variables": ["V1"], "further": {"others": ["V11"]}}),
        json!({"analysis": "weighted", "variables": ["V1"], "group": "V5", "more": {"task": "column"}, "further": {"others": ["V12"]}}),
        json!({"analysis": "who_missing", "variables": ["V1", "V2"], "group": "V3", "more": {"task": "late"}}),
        json!({"analysis": "outcomes", "group": "V4", "variables": ["V1", "V2", "V3"]}),
        json!({"analysis": "manova", "variables": ["V1", "V2", "V3"], "group": "V5"}),
        json!({"analysis": "steadiness", "variables": ["V6", "V7", "V8"], "more": {"task": "once"}}),
        json!({"analysis": "agreement", "outcome": "V3", "variables": [], "model": {"focal": "V1", "moderator": "V2"}}),
        json!({"analysis": "turning", "outcome": "V3", "variables": ["V2"], "model": {"focal": "V1"}}),
    ] {
        // The ends of the picture's lines and the longest wait are no intervals.
        let stays = ["lines", "highest_count"];
        assert!(follows(&rscript, &data, &request, &stays) > 0, "{request}");
    }
}

#[test]
fn filled_in_answers_follow_the_level_too() {
    let Some(rscript) = rscript() else { return };
    let data = people_with(|i| i % 9 == 4);
    let request =
        json!({"analysis": "missing_answers", "outcome": "V3", "variables": ["V1", "V2"]});
    // Both ends of three rows, filled in and left out.
    assert_eq!(follows(&rscript, &data, &request, &[]), 12);
}

/// The interval of a mean from the formula, at the level that was asked for.
#[test]
fn the_interval_is_that_of_the_level() {
    let Some(rscript) = rscript() else { return };
    let data = load_built_in_csv("data.csv", b"x\n2\n4\n4\n5\n7\n8\n").unwrap();
    let request = json!({"analysis": "known_number", "variables": ["V1"], "more": {"task": "mean", "number": 0}});
    // Mean 5, variance 24 / 5, and t with 5 degrees of freedom.
    for (level, t) in [
        (90, 2.015_048_373),
        (95, 2.570_581_836),
        (99, 4.032_142_984),
    ] {
        let result = at_level(&rscript, &data, &request, level);
        let half = t * (24.0_f64 / 5.0 / 6.0).sqrt();
        let found = result.tables.iter().any(|t| {
            let at = |key| t.columns.iter().position(|c| c.key == key);
            at("ci_low").zip(at("ci_high")).is_some_and(|(low, high)| {
                let cells = &t.rows[0].cells;
                (cells[low].unwrap() - 5.0 + half).abs() < 1e-6
                    && (cells[high].unwrap() - 5.0 - half).abs() < 1e-6
            })
        });
        assert!(found, "{level}: {:?}", result.tables);
    }
}

/// Analyses without intervals, and those whose rule is made for 95%, take no level.
#[test]
fn a_level_is_left_out_where_nothing_would_follow_it() {
    let Some(rscript) = rscript() else { return };
    let data = people();
    let request = json!({"analysis": "descriptives", "variables": ["V1"]});
    let result = at_level(&rscript, &data, &request, 99);
    let told = serde_json::to_value(&result).unwrap();
    assert!(
        told["details"].get("level").is_none(),
        "{}",
        told["details"]
    );
}
