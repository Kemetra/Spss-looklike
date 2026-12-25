//! Results with two answers, two groupings together, axes behind items, and the check-up of a
//! regression. Tests that need R are skipped without it. The numbers themselves are compared with
//! SPSS and Python in `checks.json`.

use std::path::PathBuf;
use thesis_studio_core::data_analysis::{
    run_analysis, DataAnalysisRequest, DataAnalysisResult, ResultTable,
};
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

fn open(text: &str) -> Dataset {
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn request(data: &Dataset, mut parts: serde_json::Value) -> DataAnalysisRequest {
    parts["token"] = data.summary.token.clone().into();
    serde_json::from_value(parts).unwrap()
}

fn code<T>(result: CoreResult<T>) -> (String, String) {
    match result.err().expect("expected an error") {
        CoreError::Data { code, detail } => (code, detail),
        other => panic!("not a data error: {other}"),
    }
}

fn table<'a>(result: &'a DataAnalysisResult, id: &str) -> &'a ResultTable {
    result.tables.iter().find(|t| t.id == id).unwrap()
}

fn cell(result: &DataAnalysisResult, id: &str, row: &str, col: &str) -> Option<f64> {
    let t = table(result, id);
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows.iter().find(|r| r.label.key == row).unwrap().cells[c]
}

/// Numbers that look random and are the same on every computer.
struct Noise(u32);
impl Noise {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(self.0 >> 8) / f64::from(1u32 << 24)
    }
}

/// Hours raise the chance of passing; the place does nothing.
fn exam() -> Dataset {
    let mut noise = Noise(3);
    let mut text = "result,hours,place,score\n".to_string();
    for i in 0..200 {
        let hours = (noise.next() * 10.0).round();
        let passed = noise.next() < 1.0 / (1.0 + (3.0 - 0.6 * hours).exp());
        text += &format!(
            "{},{hours},{},{}\n",
            if passed { "pass" } else { "fail" },
            ["north", "south", "west"][i % 3],
            20.0 + 2.0 * hours + 5.0 * noise.next()
        );
    }
    open(&text)
}

#[test]
fn the_other_answer_turns_the_relationship_around() {
    let Some(r) = rscript() else { return };
    let data = exam();
    let ask = |event: f64| {
        let req = request(
            &data,
            serde_json::json!({"analysis": "logistic", "outcome": "V1", "event": event,
                "variables": ["V2", "V3"]}),
        );
        run_analysis(&data, &req, &r).unwrap()
    };
    let (fail, pass) = (ask(1.0), ask(2.0));
    let b = |res: &DataAnalysisResult| cell(res, "logit_coefficients", "V2", "b").unwrap();
    assert!(b(&pass) > 0.3, "{}", b(&pass));
    assert!((b(&pass) + b(&fail)).abs() < 1e-6);
    let event = pass.notes.iter().find(|n| n.code == "event").unwrap();
    assert_eq!(event.detail.names, ["pass"]);
    // A test for the three places together, then each against the first one.
    let rows: Vec<&str> = table(&pass, "logit_coefficients")
        .rows
        .iter()
        .map(|r| r.label.key.as_str())
        .collect();
    assert_eq!(rows, ["V2", "V3", "V3|V3=2", "V3|V3=3", "constant"]);
    assert_eq!(
        table(&pass, "logit_coefficients").rows[2].label.names,
        ["place", "south"]
    );
}

#[test]
fn a_result_that_a_factor_decides_alone_has_no_odds() {
    let Some(r) = rscript() else { return };
    let mut text = "y,x\n".to_string();
    for i in 0..40 {
        text += &format!("{},{}\n", if i < 20 { "no" } else { "yes" }, i);
    }
    let data = open(&text);
    let req = request(
        &data,
        serde_json::json!({"analysis": "logistic", "outcome": "V1", "event": 2, "variables": ["V2"]}),
    );
    assert_eq!(
        code(run_analysis(&data, &req, &r)),
        ("separated".into(), "x".into())
    );
}

#[test]
fn choices_that_cannot_be_calculated_are_refused_before_r_starts() {
    let data = exam();
    let refused = |parts: serde_json::Value| {
        code(run_analysis(&data, &request(&data, parts), "none".as_ref())).0
    };
    let json = |text: &str| serde_json::from_str::<serde_json::Value>(text).unwrap();
    for (parts, expected) in [
        (
            r#"{"analysis": "logistic", "outcome": "V1", "variables": ["V2"]}"#,
            "choose_event",
        ),
        (
            r#"{"analysis": "logistic", "outcome": "V1", "event": 7, "variables": ["V2"]}"#,
            "choose_event",
        ),
        (
            r#"{"analysis": "logistic", "outcome": "V1", "event": 1, "variables": ["V1"]}"#,
            "same_column_twice",
        ),
        (
            r#"{"analysis": "factorial", "outcome": "V4", "group": "V3"}"#,
            "choose_columns",
        ),
        (
            r#"{"analysis": "factorial", "outcome": "V4", "group": "V3", "second": "V3"}"#,
            "same_column_twice",
        ),
        (
            r#"{"analysis": "factorial", "outcome": "V4", "group": "V3", "variables": ["V1"]}"#,
            "not_numeric",
        ),
        (
            r#"{"analysis": "find_factors", "variables": ["V2", "V4"]}"#,
            "choose_columns",
        ),
    ] {
        assert_eq!(refused(json(parts)), expected, "{parts}");
    }
}

#[test]
fn groups_are_compared_with_a_column_held_constant() {
    let Some(r) = rscript() else { return };
    let data = exam();
    let req = request(
        &data,
        serde_json::json!({"analysis": "factorial", "outcome": "V4", "group": "V1", "second": "V3",
            "variables": ["V2"]}),
    );
    let res = run_analysis(&data, &req, &r).unwrap();
    assert_eq!(res.second.as_deref(), Some("place"));
    // Those who passed studied more, and hours alone make the score.
    assert!(cell(&res, "between_effects", "V2", "p").unwrap() < 0.001);
    assert!(cell(&res, "between_effects", "V1", "p").unwrap() > 0.01);
    assert!(table(&res, "between_effects")
        .rows
        .iter()
        .any(|r| r.label.names == ["result", "place"]));
}

#[test]
fn two_groups_that_nobody_shares_are_named() {
    let Some(r) = rscript() else { return };
    let mut text = "y,a,b\n".to_string();
    for i in 0..30 {
        let a = ["one", "two"][i % 2];
        let b = if a == "one" {
            "x"
        } else {
            ["x", "z"][i / 2 % 2]
        };
        text += &format!("{},{a},{b}\n", i * 7 % 11);
    }
    let data = open(&text);
    let req = request(
        &data,
        serde_json::json!({"analysis": "factorial", "outcome": "V1", "group": "V2", "second": "V3"}),
    );
    assert_eq!(
        code(run_analysis(&data, &req, &r)),
        ("empty_cell".into(), "one - z".into())
    );
}

/// Four items that follow one thing and four that follow another.
fn two_axes(strength: f64) -> Dataset {
    let mut noise = Noise(11);
    let mut text = (1..=8)
        .map(|i| format!("q{i}"))
        .collect::<Vec<_>>()
        .join(",")
        + "\n";
    for _ in 0..300 {
        let moods = [noise.next(), noise.next()];
        let row: Vec<String> = (0..8)
            .map(|i| {
                format!(
                    "{:.4}",
                    strength * moods[i / 4] + (1.0 - strength) * noise.next()
                )
            })
            .collect();
        text += &(row.join(",") + "\n");
    }
    open(&text)
}

fn items() -> Vec<String> {
    (1..=8).map(|i| format!("V{i}")).collect()
}

#[test]
fn two_axes_are_found_without_being_asked_for() {
    let Some(r) = rscript() else { return };
    let data = two_axes(0.6);
    let req = request(
        &data,
        serde_json::json!({"analysis": "find_factors", "variables": items(), "factoring": {}}),
    );
    let res = run_analysis(&data, &req, &r).unwrap();
    let loadings = table(&res, "factor_loadings");
    assert_eq!(loadings.columns.len(), 3, "two axes and the communality");
    let home = |i: usize| {
        let row = loadings
            .rows
            .iter()
            .find(|r| r.label.key == format!("V{i}"))
            .unwrap();
        row.cells[0].unwrap().abs() > row.cells[1].unwrap().abs()
    };
    assert!((2..=4).all(|i| home(i) == home(1)));
    assert!((5..=8).all(|i| home(i) != home(1)));
    assert!(res.notes.iter().any(|n| n.code == "count_from_parallel"));
}

#[test]
fn items_that_share_nothing_give_no_axes() {
    let Some(r) = rscript() else { return };
    let data = two_axes(0.0);
    let req = request(
        &data,
        serde_json::json!({"analysis": "find_factors", "variables": items()}),
    );
    let res = run_analysis(&data, &req, &r).unwrap();
    // Either too little is shared to look at all, or no axis is stronger than chance.
    let stopped = res.notes.iter().any(|n| n.code == "kmo_too_low");
    let none = res
        .notes
        .iter()
        .any(|n| n.code == "parallel_count" && n.detail.key == "0");
    assert!(stopped || none);
}

#[test]
fn an_item_that_repeats_another_is_named() {
    let Some(r) = rscript() else { return };
    let mut noise = Noise(5);
    let mut text = "a,b,c,sum\n".to_string();
    for _ in 0..60 {
        let [a, b, c] = [noise.next(), noise.next(), noise.next()].map(|v| (v * 9.0).round());
        text += &format!("{a},{b},{c},{}\n", a + b + c);
    }
    let data = open(&text);
    let req = request(
        &data,
        serde_json::json!({"analysis": "find_factors", "variables": ["V1", "V2", "V3", "V4"]}),
    );
    assert_eq!(code(run_analysis(&data, &req, &r)).0, "repeated_item");
}

/// No relationship, except for one person far away from everyone; an empty row stands before them.
fn one_person() -> Dataset {
    let mut noise = Noise(21);
    let mut text = "x,y\n".to_string();
    for _ in 0..30 {
        text += &format!("{:.3},{:.3}\n", noise.next(), noise.next());
    }
    text += ",\n8,8\n";
    open(&text)
}

#[test]
fn the_person_who_makes_the_relationship_is_found_by_the_row_of_the_file() {
    let Some(r) = rscript() else { return };
    let data = one_person();
    for robust in [false, true] {
        let req = request(
            &data,
            serde_json::json!({"analysis": "checkup", "outcome": "V2", "variables": ["V1"], "robust": robust}),
        );
        let res = run_analysis(&data, &req, &r).unwrap();
        assert_eq!(res.robust, robust);
        if !robust {
            assert_eq!(cell(&res, "without_one", "V1", "turning_people"), Some(1.0));
        }
        assert!(cell(&res, "without_one", "V1", "p_highest").unwrap() > 0.05);
        let first = &table(&res, "pulling_people").rows[0];
        assert_eq!(first.label.key, "row33", "the title is row 1");
        assert!(cell(&res, "people_counts", "strong_pull", "n").unwrap() >= 1.0);
    }
}
