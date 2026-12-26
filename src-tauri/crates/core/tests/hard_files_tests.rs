//! Files that look ordinary and lead an analysis astray: thousands marks, large codes, a total beside
//! its parts, a group without any spread, a first item that belongs nowhere. Tests that need R are
//! skipped without it.

use serde_json::{json, Value};
use std::path::PathBuf;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, ColumnKind, Dataset};
use thesis_studio_core::error::CoreError;
use thesis_studio_core::runtime::find_rscript_executable;

fn has_r() -> bool {
    let found = find_rscript_executable(None).is_some();
    if !found {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

/// Numbers from 0 to 1 that are the same in every run.
fn chance(mut state: u32) -> impl FnMut() -> f64 {
    move || {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(state >> 8) / f64::from(1u32 << 24)
    }
}

fn open(text: &str) -> Dataset {
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn csv(names: &[&str], rows: impl Iterator<Item = Vec<f64>>) -> Dataset {
    let mut text = format!("{}\n", names.join(","));
    for row in rows {
        let cells: Vec<String> = row.iter().map(f64::to_string).collect();
        text += &format!("{}\n", cells.join(","));
    }
    open(&text)
}

fn ask(data: &Dataset, mut parts: Value) -> Result<DataAnalysisResult, (String, String)> {
    parts["token"] = data.summary.token.clone().into();
    let request: DataAnalysisRequest = serde_json::from_value(parts).unwrap();
    let rscript: PathBuf = find_rscript_executable(None).unwrap();
    run_analysis(data, &request, &rscript).map_err(|e| match e {
        CoreError::Data { code, detail } => (code, detail),
        other => panic!("{other}"),
    })
}

fn notes(result: &DataAnalysisResult, code: &str) -> Vec<String> {
    (result.notes.iter())
        .filter(|n| n.code == code)
        .map(|n| n.detail.key.clone())
        .collect()
}

fn cell(result: &DataAnalysisResult, id: &str, row: &str, col: &str) -> f64 {
    let t = (result.tables.iter().find(|t| t.id == id)).unwrap_or_else(|| panic!("no table {id}"));
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows.iter().find(|r| r.label.key == row).unwrap().cells[c].unwrap()
}

#[test]
fn thousands_marks_are_read_or_pointed_out() {
    let range = |text: &str, i: usize| {
        let data = open(text);
        let c = &data.summary.columns[i];
        assert_eq!(c.kind, ColumnKind::Numeric, "{text}");
        let doubt = c.doubtful_number.clone().map(|d| (d.text, d.value));
        (c.low.unwrap(), c.high.unwrap(), doubt)
    };
    let sure = |low, high| (low, high, None);
    let told = |low, high, text: &str, value| (low, high, Some((text.to_string(), value)));
    // Excel in Egypt: ";" between the columns, "." before the decimals.
    let egypt = "income;mean\n950;3.5\n1,200;4.25\n2,300;2\n";
    assert_eq!(range(egypt, 0), sure(950.0, 2300.0));
    let europe = "income;mean\n950;3,5\n1.200;4,25\n2.300;2\n";
    assert_eq!(range(europe, 0), sure(950.0, 2300.0));
    assert_eq!(range(europe, 1), sure(2.0, 4.25));
    // Only the numbers around it show what the mark means, so the person is told.
    let alone = "income;sex\n950;1\n1,200;2\n2,300;1\n";
    assert_eq!(range(alone, 0), told(950.0, 2300.0, "1,200", 1200.0));
    let thirds = "mean;sex\n3;1\n3,333;2\n4,667;1\n";
    assert_eq!(range(thirds, 0), told(3.0, 4.667, "3,333", 3.333));
    let quoted = "income,sex\n950,1\n\"1,200\",2\n";
    assert_eq!(range(quoted, 0), told(950.0, 1200.0, "1,200", 1200.0));
    assert_eq!(range("a,b\n1.234,1\n2.5,2\n", 0), sure(1.234, 2.5));
}

#[test]
fn words_that_look_the_same_are_one_answer() {
    let data = open("sex,age\nذكر,20\n\u{200f}ذكر\u{200f},n/a\nأنثى,\u{200e}30\n");
    let [sex, age] = &data.summary.columns[..] else {
        panic!()
    };
    assert_eq!(sex.distinct, 2);
    assert_eq!(
        (age.kind, age.valid, age.missing),
        (ColumnKind::Numeric, 2, 1)
    );
    // Among words it may be an answer of its own, and a dash may be a zero.
    let data = open("a,b\nna,-\nyes,3\nno,4\n");
    assert_eq!(data.summary.columns[0].distinct, 3);
    assert_eq!(data.summary.columns[1].kind, ColumnKind::Text);
}

#[test]
fn large_codes_give_the_same_answer_as_small_ones() {
    if !has_r() {
        return;
    }
    let differences = [[1.0, 2.0, 3.0], [50_000.0, 100_000.0, 150_000.0]].map(|codes| {
        let mut chance = chance(5);
        let rows = (0..90).map(|i| {
            let age = 20.0 + (30.0 * chance()).round();
            let y = [0.0, 5.0, 9.0][i % 3] + 0.1 * age + chance();
            vec![codes[i % 3], age, y]
        });
        let data = csv(&["income", "age", "y"], rows);
        [(0, 1), (1, 2)].map(|(from, to)| {
            let question = json!({ "factor": "V1", "from": codes[from], "to": codes[to] });
            let parts = json!({ "analysis": "ask", "outcome": "V3", "variables": ["V1", "V2"], "categories": ["V1"], "question": question });
            cell(&ask(&data, parts).unwrap(), "answer", "difference", "diff")
        })
    });
    for (small, large) in differences[0].iter().zip(differences[1]) {
        assert!((small - large).abs() < 1e-9 && *small > 3.0);
    }
}

#[test]
fn a_total_is_not_explained_by_its_own_parts() {
    if !has_r() {
        return;
    }
    let mut chance = chance(7);
    let rows: Vec<Vec<f64>> = (0..60)
        .map(|_| {
            let parts = [0; 3].map(|_| (100.0 * chance()).round() / 30.0);
            let mean = parts.iter().sum::<f64>() / 3.0;
            let rounded = (mean * 1000.0).round() / 1000.0;
            [&parts[..], &[parts.iter().sum(), rounded]].concat()
        })
        .collect();
    let data = csv(&["a", "b", "c", "total", "mean"], rows.into_iter());
    let explain = |outcome: &str, robust: bool| {
        let parts = json!({ "analysis": "regression", "outcome": outcome, "variables": ["V1", "V2", "V3"], "robust": robust });
        ask(&data, parts)
    };
    for robust in [false, true] {
        assert_eq!(explain("V4", robust).unwrap_err().0, "perfect_fit");
        assert_eq!(
            notes(&explain("V5", robust).unwrap(), "nearly_exact"),
            ["V5"]
        );
    }
}

#[test]
fn a_group_without_spread_stops_errors_that_come_from_the_people() {
    if !has_r() {
        return;
    }
    for still in [1.0, 2.0, 3.0] {
        let mut chance = chance(11);
        let rows = (0..60).map(|i| {
            let group = f64::from(i % 3 + 1);
            let x = 50.0 + 20.0 * chance();
            let y = 0.5 * group * x + 6.0 * chance();
            vec![x, group, if group == still { 50.0 } else { y }]
        });
        let data = csv(&["x", "group", "y"], rows);
        let compare = |robust: bool| {
            let parts = json!({ "analysis": "moderation", "outcome": "V3", "model": { "focal": "V1", "moderator": "V2" }, "categories": ["V2"], "robust": robust });
            ask(&data, parts)
        };
        assert_eq!(compare(true).unwrap_err().0, "robust_unavailable");
        assert!(compare(false).is_ok());
    }
}

/// Three axes in a row with four items each. The first item belongs to none of them.
fn a_first_item_that_belongs_nowhere() -> Dataset {
    let mut chance = chance(17);
    let names: Vec<String> = (1..=12).map(|i| format!("q{i}")).collect();
    let names: Vec<&str> = names.iter().map(String::as_str).collect();
    let rows = (0..100).map(|_| {
        let a = chance();
        let b = 0.5 * a + 0.5 * chance();
        let c = 0.5 * b + 0.5 * chance();
        let answers = (0..12).map(|i| {
            let mood = [a, b, c][i / 4];
            let own = chance();
            let answer = if i == 0 {
                1.0 + 4.0 * own
            } else {
                1.0 + 2.6 * mood + 1.4 * own
            };
            (answer + 0.5).floor()
        });
        answers.collect()
    });
    csv(&names, rows)
}

#[test]
fn a_model_is_found_whichever_item_comes_first() {
    if !has_r() {
        return;
    }
    let data = a_first_item_that_belongs_nowhere();
    let fit = |first: [&str; 4]| {
        let axes = json!([
            { "name": "A", "items": first },
            { "name": "B", "items": ["V5", "V6", "V7", "V8"] },
            { "name": "C", "items": ["V9", "V10", "V11", "V12"] },
        ]);
        let structure = json!({ "constructs": axes, "paths": [[0, 1], [1, 2]], "errors": [] });
        ask(&data, json!({ "analysis": "sem", "structure": structure })).unwrap()
    };
    let (weak, strong) = (fit(["V1", "V2", "V3", "V4"]), fit(["V2", "V1", "V3", "V4"]));
    for col in ["chi2", "df", "p"] {
        let [a, b] = [&weak, &strong].map(|r| cell(r, "sem_test", "model", col));
        assert!((a - b).abs() < 1e-6, "{col}: {a} {b}");
    }
    for row in ["L1|L2", "L2|L3"] {
        let [a, b] = [&weak, &strong].map(|r| cell(r, "sem_paths", row, "beta").abs());
        assert!((a - b).abs() < 1e-5, "{row}: {a} {b}");
    }
    // The arrow that was left out is tested against the measures alone.
    let measures = cell(&weak, "sem_measurement", "measurement", "df");
    assert_eq!(measures + 1.0, cell(&weak, "sem_test", "model", "df"));
}

#[test]
fn people_with_a_weight_of_zero_are_left_out_and_counted() {
    if !has_r() {
        return;
    }
    let weights = [0.0, 1.0, 2.0, 1.0, 0.0, 3.0, 1.0, 2.0];
    let row = |i: usize| vec![(i * i % 7) as f64, weights[i]];
    let weigh = |data: &Dataset| {
        ask(
            data,
            json!({ "analysis": "weighted", "variables": ["V1"], "more": { "task": "column" }, "further": { "others": ["V2"] } }),
        )
    };
    let all = weigh(&csv(&["x", "w"], (0..8).map(row))).unwrap();
    let kept = weigh(&csv(
        &["x", "w"],
        (0..8).filter(|i| weights[*i] > 0.0).map(row),
    ))
    .unwrap();
    assert_eq!(notes(&all, "zero_weights"), ["2"]);
    for col in ["n", "weighted_mean", "se"] {
        assert_eq!(
            cell(&all, "weighted_means", "V1", col),
            cell(&kept, "weighted_means", "V1", col)
        );
    }
    let below = csv(
        &["x", "w"],
        (0..8).map(|i| vec![i as f64, weights[i] - 1.0]),
    );
    assert_eq!(weigh(&below).unwrap_err().0, "weight_not_positive");
}

#[test]
fn the_search_for_hidden_groups_ends_when_more_groups_only_get_worse() {
    if !has_r() {
        return;
    }
    let mut chance = chance(3);
    let rows = (0..240).map(|i| {
        let middle = if i % 3 == 0 { 6.0 } else { 2.0 };
        let mut bell = || (0..12).map(|_| chance()).sum::<f64>() - 6.0;
        (0..4).map(|_| middle + bell()).collect()
    });
    let result = ask(
        &csv(&["a", "b", "c", "d"], rows),
        json!({ "analysis": "profiles", "variables": ["V1", "V2", "V3", "V4"] }),
    )
    .unwrap();
    assert_eq!(notes(&result, "lowest_bic"), ["2"]);
    assert_eq!(notes(&result, "profiles_stopped"), ["4"]);
    assert_eq!(cell(&result, "profile_sizes", "group2", "n"), 80.0);
    assert!(cell(&result, "profile_test", "one_fewer", "p") < 0.05);
}
