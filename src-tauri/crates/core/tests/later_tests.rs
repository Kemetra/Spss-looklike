//! Results with three answers or more, counts, the time until something happens, and weighted samples.
//! Tests that need R are skipped without it. The numbers themselves are compared with SPSS and Python in
//! `checks.json`.

use serde_json::json;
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
    if parts.get("variables").is_none() {
        parts["variables"] = json!([]);
    }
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
    let r = t.rows.iter().find(|r| r.label.key == row);
    r.unwrap().cells[c]
}

fn value(result: &DataAnalysisResult, id: &str, row: &str, col: &str) -> f64 {
    cell(result, id, row, col).unwrap()
}

fn has_note(result: &DataAnalysisResult, code: &str) -> bool {
    result.notes.iter().any(|n| n.code == code)
}

fn near(a: f64, b: f64) {
    assert!((a - b).abs() <= 1e-7 * (1.0 + b.abs()), "{a} is not {b}");
}

/// Numbers that look random and are the same on every computer.
struct Noise(u32);
impl Noise {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(self.0 >> 8) / f64::from(1u32 << 24)
    }
}

/// V1 level (codes: high 1, low 2, middle 3), V2 drive, V3 way, V4 absences, V5 weeks, V6 stopped,
/// V7 all the same.
fn people() -> Dataset {
    let mut noise = Noise(5);
    let mut text = "level,drive,way,absences,weeks,stopped,same\n".to_string();
    for i in 0..120 {
        let drive = 10.0 * noise.next();
        let shown = drive + 6.0 * (noise.next() - 0.5) * 2.0;
        let level = match shown {
            s if s < 3.0 => "low",
            s if s < 7.0 => "middle",
            _ => "high",
        };
        let way = if i % 2 == 0 { "new" } else { "usual" };
        let absences = ((12.0 - drive) * noise.next() * noise.next()).floor();
        let weeks = 1.0 + (20.0 * noise.next()).floor();
        let stopped = if noise.next() < 0.6 { "yes" } else { "no" };
        text += &format!("{level},{drive:.2},{way},{absences},{weeks},{stopped},1\n");
    }
    open(&text)
}

#[test]
fn turning_the_order_round_turns_the_relationship_round() {
    let Some(r) = rscript() else { return };
    let data = people();
    let ask = |task: &str, order: serde_json::Value| {
        let parts = json!({"analysis": "many_answers", "outcome": "V1", "variables": ["V2", "V3"], "more": {"task": task, "order": order}});
        run_analysis(&data, &request(&data, parts), &r)
    };
    let up = ask("ordered", json!([2, 3, 1])).unwrap();
    let down = ask("ordered", json!([1, 3, 2])).unwrap();
    let b = |result, col| value(result, "ordered_coefficients", "V2", col);
    assert!(b(&up, "b") > 0.0);
    near(b(&up, "b"), -b(&down, "b"));
    near(b(&up, "se"), b(&down, "se"));
    let limit = |result, row| value(result, "answer_limits", row, "b");
    near(limit(&up, "V1=2|V1=3"), -limit(&down, "V1=3|V1=2"));
    // Everybody gives one of the answers.
    let chances = &table(&up, "answer_chances").rows[0].cells;
    near(chances[1..].iter().flatten().sum(), 100.0);

    // Without an order, the answer compared with changes the numbers but not the model.
    let one = ask("unordered", json!([2, 1, 3])).unwrap();
    let two = ask("unordered", json!([1, 2, 3])).unwrap();
    let u = |result, row| value(result, "unordered_coefficients", row, "b");
    near(u(&one, "V1=1|V2"), -u(&two, "V1=2|V2"));
    let chi2 = |result| value(result, "answer_model", "model", "chi2");
    near(chi2(&one), chi2(&two));

    for wrong in [
        json!([1, 2]),
        json!([1, 2, 2]),
        json!([1, 2, 3, 4]),
        json!([]),
    ] {
        assert_eq!(code(ask("ordered", wrong)).0, "wrong_order");
    }
}

#[test]
fn a_result_needs_three_answers_and_an_answer_that_nothing_foretells() {
    let Some(r) = rscript() else { return };
    let data = people();
    let two = json!({"analysis": "many_answers", "outcome": "V3", "variables": ["V2"], "more": {"task": "ordered", "order": [1, 2]}});
    let two = run_analysis(&data, &request(&data, two), &r);
    assert_eq!(
        code(two),
        ("few_answers_left".to_string(), "way".to_string())
    );
    let mut text = "level,x\n".to_string();
    for i in 0..60 {
        text += &format!("{},{}\n", ["a", "b", "c"][i / 20], i);
    }
    let data = open(&text);
    let ask = json!({"analysis": "many_answers", "outcome": "V1", "variables": ["V2"], "more": {"task": "ordered", "order": [1, 2, 3]}});
    let told = code(run_analysis(&data, &request(&data, ask), &r));
    assert_eq!(told.1, "x");
}

#[test]
fn a_count_grows_with_the_time_it_was_counted_in() {
    let Some(r) = rscript() else { return };
    let data = people();
    let ask = |outcome: &str, vars: serde_json::Value, others: serde_json::Value| {
        let parts = json!({"analysis": "counts", "outcome": outcome, "variables": vars, "further": {"others": others}});
        run_analysis(&data, &request(&data, parts), &r)
    };
    let plain = ask("V4", json!(["V3"]), json!([])).unwrap();
    // With one factor of two groups, the expected counts are the averages of the groups.
    let absences = &data.columns[3].values;
    let mean = |start: usize| {
        let its: Vec<f64> = absences
            .iter()
            .skip(start)
            .step_by(2)
            .flatten()
            .copied()
            .collect();
        its.iter().sum::<f64>() / its.len() as f64
    };
    near(value(&plain, "count_scenes", "V3|V3=1", "count"), mean(0));
    near(value(&plain, "count_scenes", "V3|V3=2", "count"), mean(1));
    near(
        value(&plain, "count_coefficients", "V3|V3=2", "rate_ratio"),
        mean(1) / mean(0),
    );
    let timed = ask("V4", json!(["V3"]), json!(["V5"])).unwrap();
    assert!(
        (value(&timed, "count_fit", "poisson", "minus2ll")
            - value(&plain, "count_fit", "poisson", "minus2ll"))
        .abs()
            > 1.0
    );
    assert_eq!(code(ask("V2", json!(["V3"]), json!([]))).0, "not_counts");
    assert_eq!(
        code(ask("V7", json!(["V3"]), json!([]))).0,
        "constant_column"
    );
    assert_eq!(
        code(ask("V5", json!(["V3"]), json!(["V4"]))).0,
        "exposure_not_positive"
    );
}

#[test]
fn those_who_are_still_waiting_count_until_they_were_last_seen() {
    let Some(r) = rscript() else { return };
    // Six people by hand: 5/6 after 1, then 5/6 * 3/4 after 3, then nothing left after 6.
    let few = open("time,seen\n1,yes\n2,no\n3,yes\n4,no\n5,no\n6,yes\n");
    let ask = |data: &Dataset, parts| run_analysis(data, &request(data, parts), &r);
    let base =
        json!({"analysis": "waiting", "outcome": "V1", "event": 2, "further": {"others": ["V2"]}});
    let result = ask(&few, base.clone()).unwrap();
    let curve = table(&result, "waiting_curve");
    let left: Vec<f64> = curve.rows.iter().map(|r| r.cells[1].unwrap()).collect();
    assert_eq!(left.len(), 3);
    near(left[0], 100.0 * 5.0 / 6.0);
    near(left[1], 100.0 * 5.0 / 6.0 * 0.75);
    near(left[2], 0.0);
    near(value(&result, "waiting_people", "total", "median"), 6.0);
    assert_eq!(value(&result, "waiting_people", "total", "not_yet"), 3.0);

    // Only the order of the times counts, so a very late one is no warning. A very far value of a factor is.
    let far = |time: i32, age: i32| {
        let row = |i: i32| match i {
            30 => format!("{time},yes,{age}\n"),
            _ => format!(
                "{i},{},{}\n",
                ["yes", "no"][(i % 2) as usize],
                20 + i * 7 % 13
            ),
        };
        open(&("time,seen,age\n".to_string() + &(1..=30).map(row).collect::<String>()))
    };
    let with_age = json!({"analysis": "waiting", "outcome": "V1", "event": 2, "variables": ["V3"], "further": {"others": ["V2"]}});
    let [usual, late, old] =
        [far(30, 25), far(9000, 25), far(30, 900)].map(|d| ask(&d, with_age.clone()).unwrap());
    assert!(!has_note(&late, "far_value") && has_note(&old, "far_value"));
    for (id, row, col) in [
        ("waiting_people", "total", "median"),
        ("cox_coefficients", "V3", "p"),
    ] {
        assert_eq!(
            value(&usual, id, row, col),
            value(&late, id, row, col),
            "{id}"
        );
    }

    let data = people();
    let grouped = |vars: serde_json::Value| json!({"analysis": "waiting", "outcome": "V5", "group": "V3", "event": 2, "variables": vars, "further": {"others": ["V6"]}});
    let result = ask(&data, grouped(json!(["V2"]))).unwrap();
    assert!(has_note(&result, "tied_times"));
    assert_eq!(table(&result, "cox_coefficients").rows.len(), 2);

    // Everyone in one group and nobody in the other: the shares stay, Cox's ratio has no end.
    let mut text = "time,seen,way\n".to_string();
    for i in 1..=30 {
        text += &format!("{i},yes,a\n{i},no,b\n");
    }
    let one_sided = open(&text);
    let result = ask(
        &one_sided,
        json!({"analysis": "waiting", "outcome": "V1", "group": "V3", "event": 2, "further": {"others": ["V2"]}}),
    )
    .unwrap();
    assert!(has_note(&result, "no_cox"));
    assert!(value(&result, "logrank", "logrank", "p") < 0.001);

    let mut wrong = base.clone();
    wrong["event"] = json!(3);
    assert_eq!(code(ask(&few, wrong)).0, "choose_event");
    let mut wrong = base;
    wrong["further"] = json!({"others": []});
    assert_eq!(code(ask(&few, wrong)).0, "choose_columns");
}

#[test]
fn weights_bring_the_sample_to_the_shares_of_the_population() {
    let Some(r) = rscript() else { return };
    let data = people();
    let share = |column: &str, value: f64, percent: f64| json!({"column": column, "value": value, "percent": percent});
    let ask = |shares: Vec<serde_json::Value>, others: serde_json::Value| {
        let parts = json!({"analysis": "weighted", "variables": ["V2", "V3"], "group": "V6", "more": {"task": "shares", "shares": shares}, "further": {"others": others}});
        run_analysis(&data, &request(&data, parts), &r)
    };
    let both = vec![
        share("V3", 1.0, 30.0),
        share("V3", 2.0, 70.0),
        share("V1", 1.0, 20.0),
        share("V1", 2.0, 30.0),
        share("V1", 3.0, 50.0),
    ];
    let result = ask(both, json!(["V3", "V1"])).unwrap();
    near(
        value(&result, "weighted_shares", "V3=1", "weighted_percent"),
        30.0,
    );
    // The result keeps the names, not the keys of this file.
    let shares = &result.more.as_ref().unwrap().shares;
    assert_eq!(
        (shares[0].column.as_str(), shares[2].column.as_str()),
        ("way", "level")
    );

    // With the shares of the sample itself nothing changes.
    let same = ask(
        vec![share("V3", 1.0, 50.0), share("V3", 2.0, 50.0)],
        json!(["V3"]),
    )
    .unwrap();
    near(
        value(&same, "weight_summary", "weights", "design_effect"),
        1.0,
    );
    near(
        value(&same, "weighted_means", "V2", "weighted_mean"),
        value(&same, "weighted_means", "V2", "plain_mean"),
    );

    for wrong in [
        vec![share("V3", 1.0, 50.0)],
        vec![share("V3", 1.0, 50.0), share("V3", 2.0, 40.0)],
        vec![share("V3", 1.0, 100.0), share("V3", 2.0, 0.0)],
    ] {
        assert_eq!(
            code(ask(wrong, json!(["V3"]))),
            ("wrong_shares".to_string(), "way".to_string())
        );
    }
    let by_column = |weight: &str| {
        let parts = json!({"analysis": "weighted", "variables": ["V2"], "more": {"task": "column"}, "further": {"others": [weight]}});
        run_analysis(&data, &request(&data, parts), &r)
    };
    assert!(
        value(
            &by_column("V5").unwrap(),
            "weight_summary",
            "weights",
            "design_effect"
        ) > 1.0
    );
    // Its people with a weight of zero do not count.
    assert!(value(&by_column("V4").unwrap(), "weight_summary", "weights", "n") < 100.0);
}
