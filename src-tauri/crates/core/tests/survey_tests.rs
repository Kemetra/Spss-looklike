//! Items of a test, preferences, a map of answers, a trend that changes, groups of people, and
//! published studies put together. Tests that need R are skipped without it. The numbers themselves are
//! compared with Python in `checks.json`.

use serde_json::{json, Value};
use std::path::PathBuf;
use thesis_studio_core::data_analysis::{
    run_analysis, DataAnalysisRequest, DataAnalysisResult, ResultTable,
};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::published::analyse_published;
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

fn run(
    data: &Dataset,
    mut parts: serde_json::Value,
    r: &std::path::Path,
) -> CoreResult<DataAnalysisResult> {
    parts["token"] = data.summary.token.clone().into();
    let request: DataAnalysisRequest = serde_json::from_value(parts).unwrap();
    run_analysis(data, &request, r)
}

fn code<T>(result: CoreResult<T>) -> (String, String) {
    match result.err().expect("expected an error") {
        CoreError::Data { code, detail } => (code, detail),
        other => panic!("not a data error: {other}"),
    }
}

fn table<'a>(result: &'a DataAnalysisResult, id: &str) -> &'a ResultTable {
    let found = result.tables.iter().find(|t| t.id == id);
    found.unwrap_or_else(|| panic!("no table {id}"))
}

fn cell(result: &DataAnalysisResult, id: &str, row: &str, col: &str) -> f64 {
    let t = table(result, id);
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    let r = t.rows.iter().find(|r| r.label.key == row);
    r.unwrap_or_else(|| panic!("no row {row} in {id}")).cells[c].unwrap()
}

fn names(result: &DataAnalysisResult, id: &str) -> Vec<String> {
    let rows = &table(result, id).rows;
    rows.iter().map(|r| r.label.names.join(" - ")).collect()
}

fn note(result: &DataAnalysisResult, code: &str) -> Option<String> {
    let found = result.notes.iter().find(|n| n.code == code)?;
    Some(
        found
            .detail
            .names
            .first()
            .unwrap_or(&found.detail.key)
            .clone(),
    )
}

fn near(a: f64, b: f64) {
    assert!((a - b).abs() <= 1e-9 * (1.0 + b.abs()), "{a} is not {b}");
}

/// Numbers that look random and are the same on every computer.
struct Noise(u32);
impl Noise {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(self.0 >> 8) / f64::from(1u32 << 24)
    }
}

#[test]
fn an_empty_answer_of_a_test_is_wrong_unless_the_person_says_otherwise() {
    let Some(r) = rscript() else { return };
    // The right answers are b, a, c and a. The last person left the third one empty.
    let data = open(
        "q1,q2,q3,q4\nb,a,c,a\nb,a,c,b\nb,a,a,b\nb,b,a,b\na,b,b,b\nc,b,b,a\nb,a,c,a\nb,a,,a\n",
    );
    let ask = |task: &str, right: serde_json::Value| {
        let parts = json!({"analysis": "test_items", "variables": ["V1", "V2", "V3", "V4"], "more": {"task": task, "right": right}});
        run(&data, parts, &r)
    };
    let right = json!([2.0, 1.0, 3.0, 1.0]);
    let result = ask("wrong", right.clone()).unwrap();
    assert_eq!(result.rows_used, 8);
    near(cell(&result, "test_items", "V1", "right_percent"), 75.0);
    near(cell(&result, "test_items", "V3", "right_percent"), 37.5);
    assert_eq!(note(&result, "empty_as_wrong").as_deref(), Some("1"));
    // Each right answer is named, because its code can mean another answer in another file.
    let right_ones = result.notes.iter().filter(|n| n.code == "right_answer");
    let right_ones: Vec<_> = right_ones.map(|n| n.detail.names.join("")).collect();
    assert_eq!(right_ones, ["b", "a", "c", "a"]);
    // Two kinds of answer only: right or wrong says it all, so the answers have no table.
    assert!(!names(&result, "test_answers")
        .iter()
        .any(|n| n.contains("q2")));
    let result = ask("left_out", right).unwrap();
    assert_eq!(result.rows_used, 7);
    assert_eq!(code(ask("wrong", json!([2.0, 1.0]))).0, "choose_right");
    assert!(ask("other", json!([2.0, 1.0, 3.0, 1.0])).is_err());
}

#[test]
fn preferences_know_the_direction_of_the_places_and_read_paired_questions_by_their_words() {
    let Some(r) = rscript() else { return };
    let data = open("tea,coffee,water\n1,2,3\n1,3,2\n2,1,3\n1,2,3\n3,1,2\n2,3,1\n1,2,3\n");
    let ask = |task: &str| {
        run(
            &data,
            json!({"analysis": "preferences", "variables": ["V1", "V2", "V3"], "more": {"task": task}}),
            &r,
        )
    };
    let first = ask("rank").unwrap();
    assert_eq!(names(&first, "worths")[0], "tea");
    near(cell(&first, "rank_summary", "V1", "first_n"), 4.0);
    // If the largest number is the best, the first place of tea is its 3.
    let last = ask("rank_last").unwrap();
    near(cell(&last, "rank_summary", "V1", "first_n"), 1.0);
    assert_eq!(names(&last, "worths")[2], "tea");

    // The same option has another code in each column: "bus" is 1 in the first and in the second,
    // and "car" is 2 in the first and 1 in the third.
    let pairs = open(
        "a,b,c\nbus,bus,car\nbus,bus,car\ncar,walk,walk\nbus,walk,car\ncar,bus,car\ncar,bus,walk\n",
    );
    let result = run(&pairs, json!({"analysis": "preferences", "variables": ["V1", "V2", "V3"], "more": {"task": "pairs"}}), &r).unwrap();
    assert_eq!(
        names(&result, "prefer_pairs"),
        ["bus - car", "bus - walk", "car - walk"]
    );
    let t = table(&result, "prefer_pairs");
    let first_n: Vec<_> = t.rows.iter().map(|row| row.cells[1].unwrap()).collect();
    assert_eq!(first_n, [3.0, 4.0, 4.0]);
    assert_eq!(names(&result, "worths").len(), 3);

    // Eight people who agree so much that the spread between them cannot carry a test of all options together.
    // Everything else is still there.
    let agree = open(
        "a,b,c,d,e,f\ncar,walk,bike,walk,bike,bike\nbus,bus,bus,car,car,walk\nbus,bus,bus,car,car,walk\nbus,bus,bus,walk,car,walk\n\
         bus,bus,bus,car,car,walk\nbus,bus,bus,car,car,walk\nbus,bus,bus,car,car,walk\nbus,bus,bike,car,car,walk\n",
    );
    let result = run(&agree, json!({"analysis": "preferences", "variables": ["V1", "V2", "V3", "V4", "V5", "V6"], "more": {"task": "pairs"}}), &r).unwrap();
    assert_eq!(names(&result, "worths").len(), 4);
    assert!(!result.tables.iter().any(|t| t.id == "prefer_test"));
    let three = open("a,b\nx,x\ny,y\nz,x\nx,y\n");
    let answer = run(
        &three,
        json!({"analysis": "preferences", "variables": ["V1"], "more": {"task": "pairs"}}),
        &r,
    );
    assert_eq!(code(answer), ("two_answers_needed".into(), "a".into()));
    let wrong = open("a,b\n1,2\n2,1\n7,1\n1,2\n");
    let answer = run(
        &wrong,
        json!({"analysis": "preferences", "variables": ["V1", "V2"], "more": {"task": "rank"}}),
        &r,
    );
    assert_eq!(code(answer), ("not_ranks".into(), "a".into()));
}

#[test]
fn a_map_has_the_chi_square_of_the_table_and_names_the_cells_that_stand_out() {
    let Some(r) = rscript() else { return };
    let mut text = "city,sport\n".to_string();
    for (city, counts) in [
        ("north", [30, 5, 10]),
        ("south", [8, 25, 12]),
        ("east", [10, 9, 22]),
    ] {
        for (sport, n) in ["run", "swim", "row"].iter().zip(counts) {
            text += &format!("{city},{sport}\n").repeat(n);
        }
    }
    let data = open(&text);
    let result = run(
        &data,
        json!({"analysis": "answer_map", "outcome": "V1", "group": "V2", "variables": []}),
        &r,
    )
    .unwrap();
    let plain = run(
        &data,
        json!({"analysis": "association", "outcome": "V1", "group": "V2", "variables": []}),
        &r,
    )
    .unwrap();
    near(
        cell(&result, "crossmap_test", "pearson", "chi2"),
        table(&plain, "chi_square").rows[0].cells[0].unwrap(),
    );
    // With three answers in each, two axes show everything.
    near(
        cell(&result, "crossmap_axes", "axis2", "cum_percent"),
        100.0,
    );
    assert!(names(&result, "crossmap_cells")
        .iter()
        .any(|n| n == "north - run"));
    let two = open("a,b\nx,p\ny,q\nx,r\ny,p\nx,q\ny,r\n");
    let answer = run(
        &two,
        json!({"analysis": "answer_map", "outcome": "V1", "group": "V2", "variables": []}),
        &r,
    );
    assert_eq!(code(answer), ("three_answers_needed".into(), "a".into()));
}

/// Two answers with the same shares leave one axis. The second holds nothing, so nobody has a part in it.
#[test]
fn an_axis_that_holds_nothing_has_no_parts() {
    let Some(r) = rscript() else { return };
    let mut text = "place,sport\n".to_string();
    for (place, counts) in [("x", [12, 4, 2]), ("y", [3, 6, 9]), ("z", [6, 12, 18])] {
        for (sport, n) in ["p", "q", "r"].iter().zip(counts) {
            text += &format!("{place},{sport}\n").repeat(n);
        }
    }
    let result = run(
        &open(&text),
        json!({"analysis": "answer_map", "outcome": "V1", "group": "V2", "variables": []}),
        &r,
    )
    .unwrap();
    for id in ["crossmap_rows", "crossmap_columns"] {
        let t = table(&result, id);
        let column = |key| t.columns.iter().position(|c| c.key == key).unwrap();
        let (first, second) = (column("part1"), column("part2"));
        assert_eq!(t.rows.len(), 3);
        for row in &t.rows {
            assert!(row.cells[first].is_some(), "{id}");
            assert_eq!(row.cells[second], None, "{id}");
        }
    }
}

#[test]
fn a_trend_needs_its_times_when_rows_are_left_out() {
    let Some(r) = rscript() else { return };
    let mut noise = Noise(5);
    let mut text = "month,visits\n".to_string();
    for i in 0..24 {
        let jump = if i >= 12 { 10.0 } else { 0.0 };
        let month = 202_301 + i % 12 + 100 * (i / 12);
        text += &format!(
            "{month},{:.2}\n",
            50.0 + 0.5 * f64::from(i) + jump + 2.0 * noise.next()
        );
    }
    let data = open(&text);
    let ask = |group: Option<&str>, number: f64, more: serde_json::Value| {
        let mut parts = json!({"analysis": "trend_change", "outcome": "V2", "group": group, "variables": [], "more": {"task": "none", "number": number}});
        for (k, v) in more.as_object().unwrap() {
            parts[k] = v.clone();
        }
        run(&data, parts, &r)
    };
    let by_time = ask(Some("V1"), 202_401.0, json!({})).unwrap();
    assert!((cell(&by_time, "trend_coefficients", "jump", "b") - 10.0).abs() < 2.0);
    assert!(cell(&by_time, "trend_coefficients", "jump", "p") < 0.001);
    assert!(note(&by_time, "months_read").is_some());
    // The rows are the periods in order, and the 13th is the first after the change.
    let by_row = ask(None, 13.0, json!({})).unwrap();
    near(
        cell(&by_row, "trend_coefficients", "jump", "b"),
        cell(&by_time, "trend_coefficients", "jump", "b"),
    );
    assert_eq!(
        code(ask(None, 13.0, json!({"leaveOut": [5]}))).0,
        "time_needed"
    );
    assert!(ask(Some("V1"), 202_401.0, json!({"leaveOut": [5]})).is_ok());
    assert_eq!(code(ask(None, 23.0, json!({}))).0, "few_periods");
}

#[test]
fn groups_of_people_are_checked_against_one_cloud() {
    let Some(r) = rscript() else { return };
    let mut noise = Noise(9);
    let (mut apart, mut cloud) = ("a,b,c\n".to_string(), "a,b,c\n".to_string());
    for i in 0..90 {
        let mut some = || noise.next() + noise.next() + noise.next();
        let (x, y, z) = (some(), some(), some());
        cloud += &format!("{x:.3},{y:.3},{z:.3}\n");
        let far = if i % 3 == 0 { 9.0 } else { 0.0 };
        apart += &format!("{:.3},{:.3},{z:.3}\n", x + far, y - far);
    }
    let ask = |data: &Dataset, count: Option<u32>| {
        run(
            data,
            json!({"analysis": "clusters", "variables": ["V1", "V2", "V3"], "further": {"count": count}}),
            &r,
        )
    };
    let result = ask(&open(&apart), None).unwrap();
    assert_eq!(note(&result, "clusters_suggested").as_deref(), Some("2"));
    near(cell(&result, "cluster_sizes", "cluster1", "n"), 60.0);
    near(cell(&result, "cluster_check", "real_groups", "p"), 0.01);
    let data = open(&cloud);
    let result = ask(&data, None).unwrap();
    assert!(cell(&result, "cluster_check", "real_groups", "p") > 0.05);
    assert_eq!(
        table(&ask(&data, Some(4)).unwrap(), "cluster_sizes")
            .rows
            .len(),
        4
    );
    assert!(ask(&data, Some(40)).is_err());
}

#[test]
fn published_studies_are_put_together_and_impossible_ones_are_named() {
    let Some(r) = rscript() else { return };
    let ask = |kind: &str, studies: serde_json::Value| {
        let request = json!({"source": "", "numbers": {"type": "studies", "measure": "Success", "kind": kind, "studies": studies}});
        analyse_published(&serde_json::from_value(request).unwrap(), &r)
    };
    let study = |name: &str, numbers: &[f64]| json!({"name": name, "numbers": numbers});
    let result = ask(
        "correlations",
        json!([
            study("Ali 2020", &[0.30, 100.0]),
            study("Mona 2021", &[0.30, 53.0])
        ]),
    )
    .unwrap();
    near(cell(&result, "meta_model", "random", "effect"), 0.30);
    near(
        cell(&result, "meta_studies", "study1", "weight"),
        100.0 * 97.0 / 147.0,
    );
    assert_eq!(names(&result, "meta_studies"), ["Ali 2020", "Mona 2021"]);
    assert_eq!(result.outcome.as_deref(), Some("Success"));
    let wrong = |kind: &str, numbers: &[f64]| {
        code(ask(kind, json!([study("A", numbers), study("B", numbers)])))
    };
    assert_eq!(
        wrong("correlations", &[1.2, 100.0]),
        ("published_number".into(), "A".into())
    );
    assert_eq!(
        wrong("events", &[12.0, 10.0, 1.0, 10.0]).0,
        "published_number"
    );
    assert_eq!(wrong("ratios", &[1.5, 1.8, 2.0]).0, "published_number");
    assert_eq!(wrong("means", &[1.0, 1.0, 10.0]).0, "published_number");
    assert_eq!(
        wrong("events", &[0.0, 10.0, 0.0, 10.0]),
        ("study_says_nothing".into(), "A".into())
    );
    assert_eq!(
        code(ask("ratios", json!([study("A", &[1.5, 1.2, 2.0])]))).0,
        "published_two_studies"
    );
}

/// Thirteen trials of a vaccine against tuberculosis (Colditz and others, 1994), the usual example of
/// books on this method. The expected numbers were calculated with the R package metafor.
#[test]
fn thirteen_trials_give_the_numbers_of_metafor() {
    let Some(r) = rscript() else { return };
    let study = |name: &str, numbers: &[f64]| json!({"name": name, "numbers": numbers});
    let studies = [
        study("Aronson 1948", &[4.0, 123.0, 11.0, 139.0]),
        study("Ferguson and Simes 1949", &[6.0, 306.0, 29.0, 303.0]),
        study("Rosenthal et al 1960", &[3.0, 231.0, 11.0, 220.0]),
        study("Hart and Sutherland 1977", &[62.0, 13598.0, 248.0, 12867.0]),
        study("Frimodt-Moller et al 1973", &[33.0, 5069.0, 47.0, 5808.0]),
        study("Stein and Aronson 1953", &[180.0, 1541.0, 372.0, 1451.0]),
        study("Vandiviere et al 1973", &[8.0, 2545.0, 10.0, 629.0]),
        study("TPT Madras 1980", &[505.0, 88391.0, 499.0, 88391.0]),
        study("Coetzee and Berjak 1968", &[29.0, 7499.0, 45.0, 7277.0]),
        study("Rosenthal et al 1961", &[17.0, 1716.0, 65.0, 1665.0]),
        study("Comstock et al 1974", &[186.0, 50634.0, 141.0, 27338.0]),
        study("Comstock and Webster 1969", &[5.0, 2498.0, 3.0, 2341.0]),
        study("Comstock et al 1976", &[27.0, 16913.0, 29.0, 17854.0]),
    ];
    let result = |kind: &str, studies: Value| {
        let request = json!({"source": "", "numbers": {"type": "studies", "measure": "Tuberculosis", "kind": kind, "studies": studies}});
        analyse_published(&serde_json::from_value(request).unwrap(), &r).unwrap()
    };
    let events = result("events", json!(studies));
    for (table, col, expected) in [
        ("meta_model", "effect", 0.474_649_913_1),
        ("meta_model", "ci_low", 0.315_998_066_0),
        ("meta_model", "ci_high", 0.712_955_439_3),
        ("meta_model", "p", 0.001_791_267_588),
        ("meta_common", "effect", 0.646_527_803_1),
        ("meta_spread", "tau", 0.581_181_593_9),
        ("meta_spread", "i2", 92.072_691_55),
        ("meta_spread", "q", 163.164_915_2),
        // The test of Peters and others (2006), calculated with NumPy.
        ("meta_small", "t", -1.362_476_199),
    ] {
        let row = &self::table(&events, table).rows[0].label.key;
        let got = cell(&events, table, row, col);
        assert!(
            (got - expected).abs() < 1e-5 * expected.abs(),
            "{table} {col}: {got} is not {expected}"
        );
    }
    assert_eq!(
        self::table(&events, "meta_small").rows[0].label.key,
        "peters"
    );

    // The same trials as a paper gives them, each with its odds ratio and interval. Now only the errors
    // are known, so it is the test of Egger, which metafor calculated.
    let ratios: Vec<Value> = studies
        .iter()
        .map(|s| {
            let n = |i: usize| s["numbers"][i].as_f64().unwrap();
            let (a, b, c, d) = (n(0), n(1) - n(0), n(2), n(3) - n(2));
            let effect = (a * d / b / c).ln();
            let half = 1.959_963_985 * (1.0 / a + 1.0 / b + 1.0 / c + 1.0 / d).sqrt();
            let numbers = [effect, effect - half, effect + half].map(f64::exp);
            study(s["name"].as_str().unwrap(), &numbers)
        })
        .collect();
    let ratios = result("ratios", json!(ratios));
    let t = cell(&ratios, "meta_small", "egger", "t");
    assert!((t + 1.506_950_697).abs() < 1e-5, "{t}");
}
