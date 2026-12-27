//! The mean of a column in the place of its missing answers, for the analyses that let a person choose it: the
//! same numbers as from a file that holds those means already. Tests that need R are skipped without it.

use serde_json::{json, Value};
use std::path::PathBuf;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::CoreResult;

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    if found.is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

const PEOPLE: usize = 80;

/// Six answers that go together in threes, and two groups. Invented. Every person left something out of the
/// columns in `gaps` where the pair says so; the last person answered nothing. With `filled`, the means stand
/// there, and the last person is not in the file.
fn people(filled: bool) -> Dataset {
    let mut seed = 5u32;
    let mut next = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 8) / f64::from(1u32 << 24)
    };
    let mut rows: Vec<Vec<Option<f64>>> = (0..PEOPLE)
        .map(|_| {
            let (a, b) = (next() * 4.0, next() * 4.0);
            let mut one = |from: f64| Some((from + 2.0 * next()).round());
            let mut row: Vec<_> = (0..3).map(|_| one(a)).collect();
            row.extend((0..3).map(|_| one(0.6 * a + 0.4 * b)));
            row
        })
        .collect();
    for (row, column) in [(3, 0), (9, 0), (9, 4), (20, 1), (31, 5), (32, 5), (40, 3)] {
        rows[row][column] = None;
    }
    if filled {
        for c in 0..6 {
            let given: Vec<f64> = rows.iter().filter_map(|r| r[c]).collect();
            #[allow(clippy::cast_precision_loss)]
            let mean = given.iter().sum::<f64>() / given.len() as f64;
            for r in &mut rows {
                r[c] = r[c].or(Some(mean));
            }
        }
    } else {
        rows.push(vec![None; 6]);
    }
    let mut text = "a1,a2,a3,b1,b2,b3,group\n".to_string();
    for (i, row) in rows.iter().enumerate() {
        for v in row {
            text += &v.map_or(String::new(), |v| v.to_string());
            text.push(',');
        }
        text += &format!("g{}\n", i % 2);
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

fn structure() -> Value {
    json!({
        "constructs": [{"name": "A", "items": ["V1", "V2", "V3"]}, {"name": "B", "items": ["V4", "V5", "V6"]}],
        "paths": [[0, 1]],
    })
}

fn note<'a>(result: &'a DataAnalysisResult, code: &str) -> Option<&'a str> {
    (result.notes.iter().find(|n| n.code == code))
        .map(|n| n.detail.names.first().unwrap_or(&n.detail.key).as_str())
}

/// Every number of two results, up to the rounding of the means in the file.
fn same_numbers(a: &DataAnalysisResult, b: &DataAnalysisResult) {
    let ids = |r: &DataAnalysisResult| r.tables.iter().map(|t| t.id.clone()).collect::<Vec<_>>();
    assert_eq!(ids(a), ids(b));
    for (x, y) in a.tables.iter().zip(&b.tables) {
        assert_eq!(x.rows.len(), y.rows.len(), "{}", x.id);
        for (p, q) in x.rows.iter().zip(&y.rows) {
            for (v, w) in p.cells.iter().zip(&q.cells) {
                let near = match (v, w) {
                    (Some(v), Some(w)) => (v - w).abs() <= 1e-8 * v.abs().max(1.0) || v == w,
                    (None, None) => true,
                    _ => false,
                };
                assert!(near, "{} {}: {v:?} {w:?}", x.id, p.label.key);
            }
        }
    }
}

#[test]
fn a_mean_in_the_place_of_a_missing_answer() {
    if rscript().is_none() {
        return;
    }
    let (gaps, whole) = (people(false), people(true));
    for request in [
        json!({"analysis": "regression", "outcome": "V4", "variables": ["V1", "V2", "V7"]}),
        json!({"analysis": "find_factors", "variables": ["V1", "V2", "V3", "V4", "V5", "V6"], "factoring": {}}),
        json!({"analysis": "pls", "variables": [], "structure": structure()}),
    ] {
        let mut asked = request.clone();
        asked["details"] = json!({"fillMeans": true});
        let found = run(&gaps, asked).unwrap();
        assert_eq!(found.rows_used, 80);
        assert!(found.details.fill_means);
        same_numbers(&found, &run(&whole, request.clone()).unwrap());
        // It says how many, and never fills anything without being asked.
        let few = request["analysis"] == "regression";
        assert_eq!(
            note(&found, "means_filled"),
            Some(if few { "4" } else { "7" })
        );
        assert_eq!(note(&found, "many_filled"), None);
        assert_eq!(note(&found, "excluded_rows"), Some("1"));
        let usual = run(&gaps, request).unwrap();
        assert_eq!(usual.rows_used, if few { 76 } else { 74 });
        assert_eq!(note(&usual, "means_filled"), None);
    }
}

/// Six gaps in 40 answers are too many, a group is never filled, and an analysis without this choice does not keep it.
#[test]
fn what_a_mean_cannot_do() {
    if rscript().is_none() {
        return;
    }
    let mut text = "x,y,kind\n".to_string();
    for i in 0..40 {
        let x = if i % 7 == 0 {
            String::new()
        } else {
            (i % 5).to_string()
        };
        let kind = ["one", "two", ""][usize::from(i % 2 == 1) + usize::from(i == 39)];
        text += &format!("{x},{}.{},{kind}\n", i % 5 + i % 3, i % 9);
    }
    let data = load_built_in_csv("many.csv", text.as_bytes()).unwrap();
    let mut request = json!({"analysis": "regression", "outcome": "V2", "variables": ["V1", "V3"], "details": {"fillMeans": true}});
    let found = run(&data, request.clone()).unwrap();
    assert_eq!(found.rows_used, 39);
    assert_eq!(note(&found, "means_filled"), Some("6"));
    assert_eq!(note(&found, "many_filled"), Some("x"));
    request["analysis"] = "shake".into();
    request["shake"] =
        json!({"base": "regression", "focal": ["V1"], "reason": "Written in the plan"});
    assert_eq!(run(&data, request).unwrap().rows_used, 39);
    let other = json!({"analysis": "correlation", "variables": ["V1", "V2"], "details": {"fillMeans": true}});
    let other = run(&data, other).unwrap();
    assert!(!other.details.fill_means);
    assert_eq!(note(&other, "means_filled"), None);
}

/// What is asked about a regression is about its own people and their filled answers.
#[test]
fn the_questions_after_a_regression_are_about_the_same_people() {
    if rscript().is_none() {
        return;
    }
    let (gaps, whole) = (people(false), people(true));
    for (kind, question) in [
        ("checkup", Value::Null),
        ("ask", json!({"factor": "V1", "from": 1, "to": 3})),
        ("prediction", Value::Null),
    ] {
        let mut request = json!({"analysis": kind, "outcome": "V4", "variables": ["V1", "V2", "V7"], "question": question});
        let expected = run(&whole, request.clone()).unwrap();
        request["details"] = json!({"fillMeans": true});
        let found = run(&gaps, request).unwrap();
        assert_eq!(found.rows_used, 80, "{kind}");
        assert_eq!(note(&found, "means_filled"), Some("4"));
        same_numbers(&found, &expected);
    }
}

/// The mean of a yes and no would look like a third answer.
#[test]
fn two_answers_stay_two_answers() {
    if rscript().is_none() {
        return;
    }
    let mut text = "yes,x\n".to_string();
    for i in 0..60 {
        let yes = if i == 7 {
            String::new()
        } else {
            (i * 7 % 5 % 2).to_string()
        };
        text += &format!("{yes},{}\n", i * 11 % 13);
    }
    let data = load_built_in_csv("yes.csv", text.as_bytes()).unwrap();
    let request = |kind: &str| json!({"analysis": kind, "outcome": "V1", "variables": ["V2"], "details": {"fillMeans": true}});
    let found = run(&data, request("regression")).unwrap();
    assert!(note(&found, "two_answers_only").is_some());
    for kind in ["checkup", "prediction"] {
        let refused = format!("{:?}", run(&data, request(kind)).unwrap_err());
        assert!(refused.contains("result_with_two_values"), "{refused}");
    }
}
