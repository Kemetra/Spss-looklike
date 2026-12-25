//! Two people about one thing, the share of each factor, turning points, careless answers, runs
//! without some people, and numbers of a published study. Tests that need R are skipped without it.
//! The numbers themselves are compared with Python in `checks.json`.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use thesis_studio_core::data_analysis::{
    run_analysis, DataAnalysisRequest, DataAnalysisResult, ResultTable,
};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::prepare::{prepare, Preparation};
use thesis_studio_core::published::{analyse_published, PublishedRequest};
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
    fn answer(&mut self, options: u32) -> u32 {
        1 + (self.next() * f64::from(options)) as u32
    }
}

/// The result is best where both people say the same.
fn two_people() -> Dataset {
    let mut noise = Noise(7);
    let mut text = "one,two,other,result\n".to_string();
    for _ in 0..200 {
        let (a, b) = (noise.answer(7), noise.answer(7));
        let gap = f64::from(a) - f64::from(b);
        let result = 20.0 - 0.5 * gap * gap + noise.next();
        text += &format!("{a},{b},{},{result}\n", noise.answer(9));
    }
    open(&text)
}

#[test]
fn agreement_between_two_people_is_told_from_a_difference() {
    let Some(r) = rscript() else { return };
    let data = two_people();
    let req = request(
        &data,
        serde_json::json!({"analysis": "agreement", "outcome": "V4", "variables": ["V3"],
            "model": {"focal": "V1", "moderator": "V2"}, "robust": true}),
    );
    let res = run_analysis(&data, &req, &r).unwrap();
    // -0.5 (a - b)^2 along a = -b is -2 a^2.
    let curve = cell(&res, "agreement_lines", "differ_curve", "b").unwrap();
    assert!((curve + 2.0).abs() < 0.05, "{curve}");
    assert!(cell(&res, "agreement_lines", "differ_curve", "p").unwrap() < 0.001);
    assert!(cell(&res, "agreement_lines", "agree_slope", "p").unwrap() > 0.01);
    assert!(res.robust);
    assert_eq!(table(&res, "surface").rows.len(), 49);
    assert_eq!(res.model.unwrap().moderator.as_deref(), Some("two"));
}

#[test]
fn agreement_needs_two_different_amounts() {
    let data = two_people();
    let run = |model: serde_json::Value| {
        let req = request(
            &data,
            serde_json::json!({"analysis": "agreement", "outcome": "V4", "model": model}),
        );
        code(run_analysis(&data, &req, "none".as_ref())).0
    };
    assert_eq!(run(serde_json::json!({"focal": "V1"})), "choose_columns");
    assert_eq!(
        run(serde_json::json!({"focal": "V1", "moderator": "V1"})),
        "same_column_twice"
    );
}

#[test]
fn two_scores_with_different_ranges_are_not_compared() {
    let data = open("a,b,c,d,y\n1,2,1,7,3\n2,3,4,6,4\n5,4,7,1,5\n");
    let axis = |key: &str, items: [&str; 2], max: i64| {
        serde_json::json!({"key": key, "name": key, "items": items, "reversed": [],
            "min": 1, "max": max, "minAnswered": 0.5})
    };
    let decisions: Preparation = serde_json::from_value(serde_json::json!({
        "axes": [axis("S1", ["V1", "V2"], 5), axis("S2", ["V3", "V4"], 7)]
    }))
    .unwrap();
    let data = prepare(&Arc::new(data), &decisions).unwrap();
    let req = request(
        &data,
        serde_json::json!({"analysis": "agreement", "outcome": "V5",
            "model": {"focal": "S1", "moderator": "S2"}}),
    );
    let refused = code(run_analysis(&data, &req, "none".as_ref()));
    assert_eq!(refused.0, "different_scales");
}

#[test]
fn shares_of_the_factors_add_up_to_what_all_explain() {
    let Some(r) = rscript() else { return };
    let mut noise = Noise(3);
    let mut text = "x1,x2,place,y\n".to_string();
    for _ in 0..150 {
        let (a, b, g) = (noise.answer(9), noise.answer(9), noise.answer(3));
        let y = f64::from(3 * a + b) + 8.0 * noise.next();
        text += &format!(
            "{a},{b},{},{y}\n",
            ["north", "south", "west"][g as usize - 1]
        );
    }
    let data = open(&text);
    let ask = |variables: &[&str]| {
        let parts =
            serde_json::json!({"analysis": "importance", "outcome": "V4", "variables": variables});
        run_analysis(&data, &request(&data, parts), &r)
    };
    let res = ask(&["V3", "V2", "V1"]).unwrap();
    let t = table(&res, "importance");
    let order: Vec<&str> = t.rows.iter().map(|r| r.label.key.as_str()).collect();
    assert_eq!((order[0], order[3]), ("V1", "together"));
    let sum: f64 = t.rows[..3].iter().map(|r| r.cells[0].unwrap()).sum();
    assert!((sum - t.rows[3].cells[0].unwrap()).abs() < 1e-9);
    assert_eq!(cell(&res, "importance", "V1", "leads_percent"), Some(100.0));
    assert_eq!(code(ask(&["V1"])).0, "choose_columns");
}

#[test]
fn a_turning_point_is_found_where_the_line_bends() {
    let Some(r) = rscript() else { return };
    let mut noise = Noise(11);
    let mut text = "hours,gain\n".to_string();
    for _ in 0..150 {
        let x = 20.0 * noise.next();
        text += &format!("{x},{}\n", 2.0 * x.min(8.0) + 2.0 * noise.next());
    }
    let data = open(&text);
    let parts = serde_json::json!({"analysis": "turning", "outcome": "V2", "robust": true,
        "model": {"focal": "V1"}});
    let res = run_analysis(&data, &request(&data, parts), &r).unwrap();
    let at = |col| cell(&res, "turning_point", "V1", col).unwrap();
    assert!((at("value") - 8.0).abs() < 0.5 && at("p") < 0.01);
    assert!(at("ci_low") <= 8.0 && at("ci_high") >= 8.0);
    assert!((cell(&res, "turning_slopes", "before_turn", "b").unwrap() - 2.0).abs() < 0.15);
    assert!(cell(&res, "turning_slopes", "after_turn", "p").unwrap() > 0.01);
    // This method has no HC3 errors, so the result must not claim them.
    assert!(!res.robust);
}

/// Forty people, two per family, who answer ten questions. The person in file row 4 gives one
/// answer to all. The fifth question is the opposite of the others.
fn questionnaire() -> Arc<Dataset> {
    let mut noise = Noise(5);
    let mut text = "family,who,out".to_string();
    for i in 1..=10 {
        text += &format!(",q{i}");
    }
    text += "\n";
    for person in 0..80 {
        let who = ["Mother", "Father"][person % 2];
        text += &format!("f{},{who},{}", person / 2, noise.answer(20));
        let mood = noise.answer(3);
        for i in 1..=10 {
            let answer = if person == 2 {
                5
            } else if i == 5 {
                6 - mood - noise.answer(3) + 1
            } else {
                mood + noise.answer(3) - 1
            };
            text += &format!(",{answer}");
        }
        text += "\n";
    }
    Arc::new(open(&text))
}

fn questionnaire_axis(joined: bool) -> Preparation {
    let items: Vec<String> = (4..=13).map(|i| format!("V{i}")).collect();
    let mut decisions = serde_json::json!({"axes": [{"key": "S1", "name": "Care", "items": items,
        "reversed": ["V8"], "min": 1, "max": 5, "minAnswered": 0.5}]});
    if joined {
        decisions["joined"] =
            serde_json::json!({"unit": "V1", "role": "V2", "first": "Mother", "second": "Father"});
    }
    serde_json::from_value(decisions).unwrap()
}

#[test]
fn signs_of_not_reading_name_the_rows_of_the_file() {
    let Some(r) = rscript() else { return };
    let items: Vec<String> = (4..=13).map(|i| format!("V{i}")).collect();
    for joined in [false, true] {
        let data = prepare(&questionnaire(), &questionnaire_axis(joined)).unwrap();
        let parts = serde_json::json!({"analysis": "answer_signs", "variables": items});
        let res = run_analysis(&data, &request(&data, parts), &r).unwrap();
        // The header is row 1, so the third person is in row 4, also when two people share a row.
        assert_eq!(res.rows_used, 80);
        assert_eq!(cell(&res, "signed_people", "row4", "longest"), Some(10.0));
        assert_eq!(cell(&res, "signed_people", "row4", "same"), Some(1.0));
        assert_eq!(cell(&res, "signed_people", "row4", "against"), Some(1.0));
    }
    let data = questionnaire();
    let parts = serde_json::json!({"analysis": "answer_signs", "variables": &items[..7]});
    let few = run_analysis(&data, &request(&data, parts), "none".as_ref());
    assert_eq!(code(few).0, "choose_columns");
}

#[test]
fn one_run_can_do_without_some_people() {
    let Some(r) = rscript() else { return };
    let base = questionnaire();
    for joined in [false, true] {
        let data = prepare(&base, &questionnaire_axis(joined)).unwrap();
        let run = |leave_out: &[usize]| {
            let parts = serde_json::json!({"analysis": "descriptives", "variables": ["S1"], "leaveOut": leave_out});
            run_analysis(&data, &request(&data, parts), &r)
        };
        let (all, fewer) = (run(&[]).unwrap(), run(&[4, 4]).unwrap());
        // Without one person, the whole pair goes.
        assert_eq!(all.rows_used - fewer.rows_used, 1);
        assert_eq!(fewer.left_out, [4]);
        assert!(fewer.preparation.excluded.is_none());
        assert_ne!(
            cell(&all, "descriptives", "S1", "mean"),
            cell(&fewer, "descriptives", "S1", "mean")
        );
        assert_eq!(code(run(&[4000])).0, "row_unknown");
        assert!(data.summary.excluded.is_none());
    }
    // It also works on a file without any preparation, and the open data stays whole.
    let parts =
        serde_json::json!({"analysis": "descriptives", "variables": ["V3"], "leaveOut": [2, 3]});
    let res = run_analysis(&base, &request(&base, parts), &r).unwrap();
    assert_eq!((res.rows_used, base.summary.rows), (78, 80));
}

#[test]
fn the_smallest_difference_that_matters_is_kept_and_must_be_above_zero() {
    let Some(r) = rscript() else { return };
    let data = two_people();
    let run = |matters: f64| {
        let parts = serde_json::json!({"analysis": "correlation", "variables": ["V1", "V2"], "matters": matters});
        run_analysis(&data, &request(&data, parts), &r)
    };
    assert_eq!(run(0.2).unwrap().matters, Some(0.2));
    assert!(run(0.0).is_err());
}

fn published(numbers: serde_json::Value, r: &Path) -> CoreResult<DataAnalysisResult> {
    let req: PublishedRequest =
        serde_json::from_value(serde_json::json!({"source": " Study ", "numbers": numbers}))
            .unwrap();
    analyse_published(&req, r)
}

#[test]
fn published_groups_give_the_test_of_the_raw_answers() {
    let Some(r) = rscript() else { return };
    // R's sleep data: t(17.776) = -1.8608, p = .07939.
    let group = |name: &str, mean: f64, sd: f64| serde_json::json!({"name": name, "mean": mean, "sd": sd, "people": 10});
    let groups = [
        group("First", 0.75, 1.789_010),
        group("Second", 2.33, 2.002_249),
    ];
    let res = published(
        serde_json::json!({"type": "groups", "measure": "sleep", "groups": groups}),
        &r,
    )
    .unwrap();
    assert!((cell(&res, "t_test", "welch", "t").unwrap() + 1.8608).abs() < 1e-4);
    assert!((cell(&res, "t_test", "welch", "p").unwrap() - 0.07939).abs() < 1e-5);
    assert_eq!(table(&res, "group_stats").rows[1].label.names, ["Second"]);
    assert_eq!((res.rows_used, res.file_name.as_str()), (20, "Study"));

    let twice = [group("A", 1.0, 1.0), group(" A", 2.0, 1.0)];
    let refused = published(
        serde_json::json!({"type": "groups", "measure": "", "groups": twice}),
        &r,
    );
    assert_eq!(code(refused), ("published_same_name".into(), "A".into()));
    let flat = [group("A", 1.0, 0.0), group("B", 2.0, 0.0)];
    let refused = published(
        serde_json::json!({"type": "groups", "measure": "", "groups": flat}),
        &r,
    );
    assert_eq!(code(refused).0, "no_spread");
}

#[test]
fn a_published_correlation_table_gives_its_regression() {
    let Some(r) = rscript() else { return };
    let matrix = |rows: serde_json::Value, sds: serde_json::Value| {
        published(
            serde_json::json!({"type": "matrix", "names": ["a", "b", "y"], "correlations": rows,
                "sds": sds, "people": 100}),
            &r,
        )
    };
    let res = matrix(
        serde_json::json!([[0.5], [0.4, 0.6]]),
        serde_json::json!([2.0, 1.0, 3.0]),
    )
    .unwrap();
    // Beta of a: (.4 - .5 * .6) / (1 - .25); of b: (.6 - .5 * .4) / (1 - .25).
    let beta = |k| cell(&res, "published_slopes", k, "beta").unwrap();
    assert!((beta("V1") - 0.1 / 0.75).abs() < 1e-12 && (beta("V2") - 0.4 / 0.75).abs() < 1e-12);
    assert!((cell(&res, "published_slopes", "V2", "b").unwrap() - 1.6).abs() < 1e-12);
    assert_eq!(res.outcome.as_deref(), Some("y"));
    let none = matrix(
        serde_json::json!([[0.5], [0.4, 0.6]]),
        serde_json::json!([]),
    )
    .unwrap();
    assert_eq!(cell(&none, "published_slopes", "V1", "b"), None);
    let impossible = matrix(
        serde_json::json!([[0.9], [0.9, -0.9]]),
        serde_json::json!([]),
    );
    assert_eq!(code(impossible).0, "impossible_table");
    let beyond = matrix(
        serde_json::json!([[0.5], [0.4, 1.0]]),
        serde_json::json!([]),
    );
    assert_eq!(code(beyond), ("published_number".into(), "b - y".into()));
}

#[test]
fn printed_results_are_checked_with_room_for_rounding() {
    let Some(r) = rscript() else { return };
    let test = |t: f64, p: f64, relation: i8| {
        serde_json::json!({"type": "test", "text": format!("t = {t}"), "statistic": "t",
            "value": {"value": t, "half": 0.005}, "df1": 48.0, "p": {"value": p, "half": 0.005}, "relation": relation})
    };
    let mean = |value: f64, people: u32| {
        serde_json::json!({"type": "mean", "text": "mean", "value": {"value": value, "half": 0.005},
            "people": people, "items": 1})
    };
    let checks = [
        test(2.10, 0.04, 0),  // p = .041
        test(1.20, 0.04, 0),  // p = .236, and it was called clear
        test(1.75, 0.04, 0),  // half of .087
        test(2.10, 0.05, -1), // p < .05
        mean(3.45, 20),       // 69 / 20
        mean(3.47, 20),       // between 69 / 20 and 70 / 20
        mean(3.47, 200),      // any two digits are possible
    ];
    let res = published(serde_json::json!({"type": "checks", "checks": checks}), &r).unwrap();
    let verdict = |t, i: usize| cell(&res, t, &format!("check{i}"), "verdict").unwrap();
    let tests: Vec<f64> = (1..=4).map(|i| verdict("published_tests", i)).collect();
    assert_eq!(tests, [1.0, 0.0, 3.0, 1.0]);
    assert_eq!(
        cell(&res, "published_tests", "check2", "changes"),
        Some(1.0)
    );
    let means: Vec<f64> = (5..=7).map(|i| verdict("published_means", i)).collect();
    assert_eq!(means, [1.0, 0.0, 2.0]);
    let odd = serde_json::json!({"type": "test", "text": "F(1) = 3", "statistic": "f",
        "value": {"value": 3.0, "half": 0.5}, "df1": 1.0, "p": {"value": 0.1, "half": 0.05}, "relation": 0});
    let refused = published(serde_json::json!({"type": "checks", "checks": [odd]}), &r);
    assert_eq!(
        code(refused),
        ("published_number".into(), "F(1) = 3".into())
    );
}
