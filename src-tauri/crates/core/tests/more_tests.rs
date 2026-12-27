//! More ways to check reliability, groups before and after, factors in steps, relationships with
//! something held constant, a number that is known already, and questions with several answers. Tests
//! that need R are skipped without it. The numbers themselves are compared with Python in `checks.json`.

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

fn cell(result: &DataAnalysisResult, id: &str, row: &str, col: &str) -> f64 {
    let t = table(result, id);
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    let r = t.rows.iter().find(|r| r.label.key == row);
    r.unwrap().cells[c].unwrap()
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

/// A taught group that rises by about 8 and one that hardly moves, with an age and one unfinished row.
fn taught() -> Dataset {
    let mut noise = Noise(3);
    let mut text = "way,before,after,age,passed\n".to_string();
    for i in 0..60 {
        let own = 50.0 + 20.0 * noise.next();
        let rise = if i % 2 == 0 { 8.0 } else { 1.0 };
        let before = own + 4.0 * noise.next();
        let after = own + rise + 4.0 * noise.next();
        let age = 20.0 + 0.2 * own + 3.0 * noise.next();
        let way = if i % 2 == 0 { "new" } else { "usual" };
        let passed = if after > 60.0 { "yes" } else { "no" };
        text += &format!("{way},{before:.2},{after:.2},{age:.2},{passed}\n");
    }
    text += "new,55,,30,\n";
    open(&text)
}

#[test]
fn with_two_times_the_question_is_about_the_two_changes() {
    let Some(r) = rscript() else { return };
    let data = taught();
    let run = |parts| run_analysis(&data, &request(&data, parts), &r);
    let result =
        run(json!({"analysis": "mixed_design", "group": "V1", "variables": ["V2", "V3"]})).unwrap();
    assert_eq!((result.rows_used, result.rows_total), (60, 61));
    // The groups are equal in size, so the test is the t-test of the two changes, squared.
    let mut change = "way,change\n".to_string();
    let [ways, befores, afters] = [0, 1, 2].map(|c| &data.columns[c].values);
    for ((way, before), after) in ways.iter().zip(befores).zip(afters).take(60) {
        change += &format!("g{},{}\n", way.unwrap(), after.unwrap() - before.unwrap());
    }
    let change = open(&change);
    let ask =
        json!({"analysis": "compare_groups", "outcome": "V2", "group": "V1", "variables": []});
    let plain = run_analysis(&change, &request(&change, ask), &r).unwrap();
    let t = cell(&plain, "t_test", "equal", "t");
    near(cell(&result, "mixed_tests", "times_groups", "f"), t * t);
    near(
        cell(&result, "mixed_tests", "times_groups", "p"),
        cell(&plain, "t_test", "equal", "p"),
    );
    // The later time minus the earlier one.
    assert!(cell(&result, "mixed_changes", "V1=1|V2|V3", "diff") > 5.0);
    let none = |parts| code(run(parts)).0;
    assert_eq!(
        none(json!({"analysis": "mixed_design", "variables": ["V2", "V3"]})),
        "choose_columns"
    );
    assert_eq!(
        none(json!({"analysis": "mixed_design", "group": "V1", "variables": ["V2"]})),
        "choose_columns"
    );
}

#[test]
fn the_last_step_is_the_regression_with_all_the_factors() {
    let Some(r) = rscript() else { return };
    let data = taught();
    let run = |parts| run_analysis(&data, &request(&data, parts), &r);
    let ask = |steps: serde_json::Value| {
        run(
            json!({"analysis": "blocks", "outcome": "V3", "variables": ["V4", "V1", "V2"], "more": {"steps": steps}}),
        )
    };
    let result = ask(json!([1, 2, 1])).unwrap();
    let whole =
        run(json!({"analysis": "regression", "outcome": "V3", "variables": ["V4", "V1", "V2"]}))
            .unwrap();
    near(
        cell(&result, "block_steps", "step2", "r2"),
        table(&whole, "model").rows[0].cells[1].unwrap(),
    );
    near(
        cell(&result, "block_coefficients", "step2|V4", "b"),
        cell(&whole, "coefficients", "V4", "b"),
    );
    // One factor in the last step: its F is its t, squared.
    let t = cell(&result, "block_coefficients", "step2|V1|V1=2", "t");
    near(cell(&result, "block_steps", "step2", "f_change"), t * t);
    let sum = cell(&result, "block_steps", "step1", "r2_added")
        + cell(&result, "block_steps", "step2", "r2_added");
    near(sum, cell(&result, "block_steps", "step2", "r2"));
    for wrong in [
        json!([1, 1, 1]),
        json!([1, 3, 3]),
        json!([1, 2]),
        json!([]),
        json!([0, 1, 2]),
        json!([1, 6, 2]),
    ] {
        assert_eq!(code(ask(wrong)).0, "wrong_steps");
    }
}

#[test]
fn holding_a_column_constant_is_the_same_as_a_regression_with_it() {
    let Some(r) = rscript() else { return };
    let data = taught();
    let run = |parts| run_analysis(&data, &request(&data, parts), &r);
    let ask = |others: serde_json::Value, method: &str| {
        run(
            json!({"analysis": "partial", "variables": ["V2", "V3"], "further": {"others": others}, "method": method}),
        )
    };
    let result = ask(json!(["V4", "V1"]), "pearson").unwrap();
    let with =
        run(json!({"analysis": "regression", "outcome": "V3", "variables": ["V2", "V4", "V1"]}))
            .unwrap();
    near(
        cell(&result, "partial_pairs", "V2|V3", "p"),
        cell(&with, "coefficients", "V2", "p"),
    );
    let held: Vec<&str> = (result.notes.iter().filter(|n| n.code == "kept_alike"))
        .map(|n| n.detail.names[0].as_str())
        .collect();
    assert_eq!(held, ["age", "way"]);
    assert!(ask(json!(["V4"]), "spearman").is_ok());
    assert_eq!(code(ask(json!([]), "pearson")).0, "choose_columns");
    assert_eq!(code(ask(json!(["V2"]), "pearson")).0, "same_column_twice");
    // A copy of a column leaves nothing over once the column is held constant.
    let copy = open("a,b,c\n1,2,1\n2,1,2\n3,5,3\n4,3,4\n5,6,5\n6,4,6\n7,9,7\n8,7,8\n");
    let ask =
        json!({"analysis": "partial", "variables": ["V1", "V2"], "further": {"others": ["V3"]}});
    let wrong = code(run_analysis(&copy, &request(&copy, ask), &r));
    assert_eq!(wrong, ("explained_by_held".to_string(), "a".to_string()));
}

#[test]
fn a_known_number_must_be_one_that_can_be_true() {
    let Some(r) = rscript() else { return };
    let data = taught();
    let run = |parts| run_analysis(&data, &request(&data, parts), &r);
    let mean = |number: serde_json::Value| {
        run(
            json!({"analysis": "known_number", "variables": ["V2", "V3"], "more": {"task": "mean", "number": number}}),
        )
    };
    let result = mean(json!(-3.5)).unwrap();
    // Each column uses everybody who has a value in it.
    assert_eq!(cell(&result, "known_stats", "V2", "n"), 61.0);
    assert_eq!(cell(&result, "known_stats", "V3", "n"), 60.0);
    near(
        cell(&result, "known_tests", "V2", "diff"),
        cell(&result, "known_stats", "V2", "mean") + 3.5,
    );
    assert_eq!(code(mean(json!(null))).0, "wrong_number");
    let share = |number: f64, event: f64| {
        run(
            json!({"analysis": "known_number", "outcome": "V5", "event": event, "variables": [], "more": {"task": "share", "number": number}}),
        )
    };
    let both: f64 = [1.0, 2.0]
        .map(|e| {
            let result = share(40.0, e).unwrap();
            cell(&result, "known_share", &format!("V5={e}"), "n")
        })
        .iter()
        .sum();
    assert_eq!(both, 60.0);
    assert_eq!(code(share(100.0, 1.0)).0, "wrong_number");
    assert_eq!(code(share(40.0, 9.0)).0, "choose_event");
}

/// Phones and laptops by name, or empty; tablets by yes and no; and the same choices in one cell.
const DEVICES: &str = "way,phone,laptop,tablet,all\n\
    new,Phone,,yes,\"Phone; Tablet\"\n\
    new,Phone,Laptop,no,\"Phone;  Laptop\"\n\
    new,,Laptop,no,Laptop\n\
    usual,Phone,,no,Phone\n\
    usual,,,no,\n\
    ,Phone,Laptop,yes,\"Laptop; Phone; Tablet; Phone\"\n";

#[test]
fn choices_are_counted_the_same_in_columns_and_in_one_cell() {
    let Some(r) = rscript() else { return };
    let data = open(DEVICES);
    let run = |parts| run_analysis(&data, &request(&data, parts), &r);
    let ticks = |accepted: serde_json::Value| {
        run(
            json!({"analysis": "many_choices", "variables": ["V2", "V3", "V4"], "more": {"task": "ticks", "accepted": accepted}}),
        )
    };
    let apart = ticks(json!(["yes"])).unwrap();
    let list = run(json!({"analysis": "many_choices", "outcome": "V5", "variables": [], "more": {"task": "list"}})).unwrap();
    let counts = |x: &DataAnalysisResult| -> Vec<Option<f64>> {
        (table(x, "choice_counts").rows.iter())
            .map(|r| r.cells[0])
            .collect()
    };
    assert_eq!(counts(&apart), [4.0, 3.0, 2.0, 9.0].map(Some));
    assert_eq!(counts(&apart), counts(&list));
    assert_eq!((apart.rows_used, list.rows_used), (5, 5));
    let names: Vec<&str> = (table(&list, "choice_counts").rows.iter())
        .flat_map(|r| r.label.names.iter().map(String::as_str))
        .collect();
    assert_eq!(names, ["Phone", "Laptop", "Tablet"]);
    near(cell(&apart, "choice_counts", "V2", "people_percent"), 80.0);
    // Without the word for a tick, nobody has a tablet, and the others need no word.
    let fewer = ticks(json!([])).unwrap();
    assert_eq!(cell(&fewer, "choice_counts", "V4", "n"), 0.0);

    let grouped = run(json!({"analysis": "many_choices", "group": "V1", "variables": ["V2", "V3"], "more": {"task": "ticks"}})).unwrap();
    assert_eq!(cell(&grouped, "choice_groups", "V3", "count|V1=1"), 2.0);
    let left = grouped.notes.iter().find(|n| n.code == "no_group");
    assert_eq!(left.unwrap().detail.key, "1");
    let whole = run(
        json!({"analysis": "many_choices", "outcome": "V2", "variables": [], "more": {"task": "list"}}),
    );
    assert_eq!(
        code(whole),
        ("no_separator".to_string(), "phone".to_string())
    );
}

#[test]
fn a_column_for_each_choice_is_named_by_its_choice() {
    let Some(r) = rscript() else { return };
    let names = |x: &DataAnalysisResult, id: &str| {
        let rows = table(x, id).rows.iter();
        let mut all: Vec<String> = rows.flat_map(|r| r.label.names.clone()).collect();
        all.sort();
        all
    };
    let asked = |heads: &str| {
        let data = open(&format!(
            "sex,{heads}\nm,1,0,0\nm,1,1,0\nm,0,0,1\nf,1,1,1\nf,0,1,0\nf,0,1,1\n"
        ));
        let parts = json!({"analysis": "many_choices", "group": "V1", "variables": ["V2", "V3", "V4"], "more": {"task": "ticks", "accepted": ["1"]}});
        run_analysis(&data, &request(&data, parts), &r).unwrap()
    };
    for heads in [
        "Which do you use? [Phone],Which do you use? [Laptop],Which do you use? [Tablet]",
        "Which do you use?/Phone,Which do you use?/Laptop,Which do you use?/Tablet",
    ] {
        let x = asked(heads);
        assert_eq!(names(&x, "choice_counts"), ["Laptop", "Phone", "Tablet"]);
        assert_eq!(names(&x, "choice_tests"), ["Laptop", "Phone", "Tablet"]);
        assert_eq!(x.outcome.as_deref(), Some("Which do you use?"));
        // The whole names of the columns stay with the result.
        let of = x.notes.iter().find(|n| n.code == "choices_of").unwrap();
        assert_eq!(of.detail.names.join(","), heads);
        assert_eq!(cell(&x, "choice_counts", "V3", "n"), 4.0);
    }
    // Two questions, and names with no question, stay as they are.
    for heads in [
        "Before [Phone],After [Phone],After [Laptop]",
        "Phone,Laptop,Tablet",
    ] {
        let x = asked(heads);
        let mut whole: Vec<&str> = heads.split(',').map(str::trim).collect();
        whole.sort_unstable();
        assert_eq!(names(&x, "choice_counts"), whole);
        assert_eq!(x.outcome, None);
        assert!(x.notes.iter().all(|n| n.code != "choices_of"));
    }
}

#[test]
fn reliability_once_and_twice() {
    let Some(r) = rscript() else { return };
    let mut noise = Noise(9);
    let mut text = "a,b,c,d,again\n".to_string();
    for _ in 0..50 {
        let own = 5.0 * noise.next();
        let [a, b, c, d] = [(); 4].map(|()| (own + 2.0 * noise.next()).round());
        text += &format!("{a},{b},{c},{d},{}\n", a + b + c + d);
    }
    let data = open(&text);
    let run = |parts| run_analysis(&data, &request(&data, parts), &r);
    let four = json!(["V1", "V2", "V3", "V4"]);
    let once = run(json!({"analysis": "steadiness", "variables": four})).unwrap();
    let alpha = run(json!({"analysis": "reliability", "variables": four})).unwrap();
    let alpha = table(&alpha, "reliability").rows[0].cells[0].unwrap();
    near(cell(&once, "omega", "scale", "alpha"), alpha);
    near(cell(&once, "lambdas", "lambda3", "value"), alpha);
    // The same people drawn again give the same interval every time.
    let again = run(json!({"analysis": "steadiness", "variables": four})).unwrap();
    assert_eq!(
        cell(&once, "omega", "scale", "ci_low"),
        cell(&again, "omega", "scale", "ci_low")
    );
    let two = run(json!({"analysis": "steadiness", "variables": ["V1", "V2"]})).unwrap();
    assert!(two.notes.iter().any(|n| n.code == "omega_three_items"));
    let twice = |v: serde_json::Value| {
        run(json!({"analysis": "steadiness", "variables": v, "more": {"task": "twice"}}))
    };
    let kept = twice(json!(["V1", "V2"])).unwrap();
    assert!(cell(&kept, "twice", "V1|V2", "r") > 0.4);
    assert_eq!(code(twice(four)).0, "too_many_columns");
}

/// With three items the model of one axis has a solution that can be written down: what an item leaves
/// unexplained is 1 - r12 r13 / r23. The search used to give up on about one good scale in six.
#[test]
fn omega_of_three_items_is_found_and_is_the_exact_one() {
    let Some(r) = rscript() else { return };
    for seed in 1..=12 {
        let mut noise = Noise(seed);
        let mut rows = Vec::new();
        for _ in 0..150 {
            let own = 6.0 * noise.next();
            rows.push([3.0, 4.0, 5.0].map(|wide| own + wide * noise.next()));
        }
        let mut text = "a,b,c\n".to_string();
        for [a, b, c] in &rows {
            text += &format!("{a},{b},{c}\n");
        }
        let data = open(&text);
        let parts = json!({"analysis": "steadiness", "variables": ["V1", "V2", "V3"]});
        let result = run_analysis(&data, &request(&data, parts), &r).unwrap();

        let n = rows.len() as f64;
        let mean = [0, 1, 2].map(|i| rows.iter().map(|x| x[i]).sum::<f64>() / n);
        let shared = |i: usize, j: usize| {
            let products = rows.iter().map(|x| (x[i] - mean[i]) * (x[j] - mean[j]));
            products.sum::<f64>() / (n - 1.0)
        };
        let (ab, ac, bc) = (shared(0, 1), shared(0, 2), shared(1, 2));
        // The loading of each item in its own units.
        let common =
            ((ab * ac / bc).sqrt() + (ab * bc / ac).sqrt() + (ac * bc / ab).sqrt()).powi(2);
        let whole = shared(0, 0) + shared(1, 1) + shared(2, 2) + 2.0 * (ab + ac + bc);
        let omega = cell(&result, "omega", "scale", "omega");
        assert!(
            (omega - common / whole).abs() < 1e-6,
            "seed {seed}: {omega}"
        );
        // The interval needs nearly all of the repeated samples.
        assert!(cell(&result, "omega", "scale", "ci_low") < omega);
        assert!(!result.notes.iter().any(|n| n.code == "boot_dropped"));
    }
}

/// The same item twice leaves nothing to find, and the app says so instead of showing a number.
#[test]
fn omega_is_not_made_up_when_an_item_repeats_another() {
    let Some(r) = rscript() else { return };
    let mut noise = Noise(5);
    let mut text = "a,again,c,d\n".to_string();
    for _ in 0..40 {
        let own = 5.0 * noise.next();
        let [a, c, d] = [(); 3].map(|()| (own + 2.0 * noise.next()).round());
        text += &format!("{a},{a},{c},{d}\n");
    }
    let data = open(&text);
    let parts = json!({"analysis": "steadiness", "variables": ["V1", "V2", "V3", "V4"]});
    let result = run_analysis(&data, &request(&data, parts), &r).unwrap();
    assert!(result.notes.iter().any(|n| n.code == "omega_unavailable"));
    assert!(!result.tables.iter().any(|t| t.id == "omega"));
}
