//! What a test takes for granted, and whether the result says so when the answers do not keep to it.
//! Every warning has a file that needs it and one that does not. Tests that need R are skipped without it.

use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::data_check::check;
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

/// Numbers around zero, spread like a bell, that are the same in every run.
struct Bell(u32);
impl Bell {
    fn next(&mut self) -> f64 {
        let mut one = || {
            self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            f64::from(self.0 >> 8) / f64::from(1u32 << 24)
        };
        (0..12).map(|_| one()).sum::<f64>() - 6.0
    }
}

/// A file with the columns V1, V2 and so on.
fn file(names: &str, people: usize, mut row: impl FnMut(usize, &mut Bell) -> Vec<f64>) -> Dataset {
    let mut bell = Bell(7);
    let mut text = format!("{names}\n");
    for i in 0..people {
        let cells: Vec<String> = row(i, &mut bell).iter().map(f64::to_string).collect();
        text += &format!("{}\n", cells.join(","));
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn run(data: &Dataset, r: &Path, mut parts: Value) -> DataAnalysisResult {
    parts["token"] = data.summary.token.clone().into();
    let request: DataAnalysisRequest = serde_json::from_value(parts).unwrap();
    run_analysis(data, &request, r).unwrap()
}

fn notes(result: &DataAnalysisResult, code: &str) -> Vec<String> {
    (result.notes.iter())
        .filter(|n| n.code == code)
        .map(|n| n.detail.key.clone())
        .collect()
}

#[test]
fn a_regression_says_when_the_spread_is_uneven() {
    let Some(r) = rscript() else { return };
    let with = |uneven: bool| {
        file("y,x,z", 150, |_, bell| {
            let (x, z, e) = (bell.next(), bell.next(), bell.next());
            vec![if uneven { e * x.abs() } else { e }, x, z]
        })
    };
    let ask = json!({"analysis": "regression", "outcome": "V1", "variables": ["V2", "V3"]});
    let steps = json!({"analysis": "blocks", "outcome": "V1", "variables": ["V2", "V3"], "more": {"steps": [1, 2]}});
    let uneven = with(true);
    assert_eq!(
        notes(&run(&uneven, &r, ask.clone()), "uneven_spread"),
        ["V2"]
    );
    assert_eq!(
        notes(&run(&uneven, &r, steps.clone()), "uneven_spread"),
        ["V2"]
    );
    let mut robust = ask.clone();
    robust["robust"] = true.into();
    assert!(notes(&run(&uneven, &r, robust), "uneven_spread").is_empty());
    let even = with(false);
    for parts in [ask, steps] {
        let result = run(&even, &r, parts);
        assert!(notes(&result, "uneven_spread").is_empty());
        assert!(notes(&result, "bent_relation").is_empty());
    }
}

#[test]
fn a_bent_relationship_is_pointed_out() {
    let Some(r) = rscript() else { return };
    let data = file("x,bent,straight", 120, |_, bell| {
        let x = bell.next();
        vec![x, x * x + 0.5 * bell.next(), x + 0.5 * bell.next()]
    });
    for method in ["pearson", "spearman", "kendall"] {
        let pairs = |other: &str| {
            let parts =
                json!({"analysis": "correlation", "variables": ["V1", other], "method": method});
            notes(&run(&data, &r, parts), "bent_pair")
        };
        assert_eq!(pairs("V2"), ["V1|V2"], "{method}");
        assert!(pairs("V3").is_empty(), "{method}");
    }
    let regression = |outcome: &str| {
        let parts = json!({"analysis": "regression", "outcome": outcome, "variables": ["V1"]});
        notes(&run(&data, &r, parts), "bent_relation")
    };
    assert_eq!(regression("V2"), ["V1"]);
    assert!(regression("V3").is_empty());
}

/// A test at 5% misses the curve in about one file of twenty, so five files are asked.
#[test]
fn a_curve_that_looks_like_an_interaction_is_told_from_a_real_one() {
    let Some(r) = rscript() else { return };
    let ask = json!({"analysis": "moderation", "outcome": "V1", "variables": [],
        "model": {"focal": "V2", "mediators": [], "moderator": "V3", "serial": false}});
    let told = |real: bool| {
        let warned = (1..=5).filter(|skip| {
            let data = file("y,x,w", 200, |i, bell| {
                // Every file starts at another place in the same row of numbers.
                for _ in 0..if i == 0 { 1000 * skip } else { 0 } {
                    bell.next();
                }
                let x = bell.next();
                let w = 0.8 * x + 0.6 * bell.next();
                let what = if real { x * w } else { x * x };
                vec![what + 0.5 * bell.next(), x, w]
            });
            notes(&run(&data, &r, ask.clone()), "curve_or_interaction") == ["V2|V3"]
        });
        warned.count()
    };
    assert!(told(false) >= 4);
    assert_eq!(told(true), 0);
}

#[test]
fn groups_that_share_no_values_of_a_held_column_are_pointed_out() {
    let Some(r) = rscript() else { return };
    let with = |apart: f64| {
        file("y,group,age", 120, |i, bell| {
            let group = (i % 2) as f64;
            let age = 40.0 + 5.0 * (bell.next() + apart * group);
            vec![0.1 * age + bell.next(), group + 1.0, age]
        })
    };
    let ask = json!({"analysis": "factorial", "outcome": "V1", "group": "V2", "variables": ["V3"]});
    assert_eq!(
        notes(&run(&with(3.0), &r, ask.clone()), "groups_apart"),
        ["V3"]
    );
    assert!(notes(&run(&with(0.5), &r, ask), "groups_apart").is_empty());
}

/// Four of five people answered 4, so the middle half of the answers has no width.
fn with_a_slip(slip: f64) -> Dataset {
    file("answer,score", 100, |i, bell| {
        let answer = if i == 42 {
            slip
        } else if i % 5 == 0 {
            3.0 + (i % 3) as f64
        } else {
            4.0
        };
        vec![answer, 50.0 + 9.0 * bell.next()]
    })
}

#[test]
fn a_slip_of_the_hand_shows_where_most_answers_are_equal() {
    let far = |data: &Dataset| {
        let found = serde_json::to_value(check(data)).unwrap();
        found.to_string().contains("\"far\"")
    };
    assert!(far(&with_a_slip(44.0)));
    assert!(!far(&with_a_slip(5.0)));
    let Some(r) = rscript() else { return };
    let ask = json!({"analysis": "correlation", "variables": ["V1", "V2"], "method": "pearson"});
    assert_eq!(
        notes(&run(&with_a_slip(44.0), &r, ask.clone()), "far_value"),
        ["V1|V1=44"]
    );
    assert!(notes(&run(&with_a_slip(5.0), &r, ask), "far_value").is_empty());
}
