//! An axis that changes the strength of an arrow in PLS-SEM. Skipped without R. The numbers themselves are compared
//! with a second calculation on the answers of the people in `scripts/compare_with_r/reference_moderated.R`.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::error::CoreError;
use thesis_studio_core::runtime::find_rscript_executable;

/// 300 people who answer 9 questions with `steps` choices. The arrow from x to y grows with w, and not with `sex`.
fn answers(steps: u32) -> Dataset {
    let mut seed = 7_u32;
    let mut noise = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 16) / 65_536.0 - 0.5
    };
    let mut text = String::from("x1,x2,x3,w1,w2,w3,y1,y2,y3,sex\n");
    for i in 0..300 {
        let (x, w) = (2.0 * noise(), 2.0 * noise());
        let y = 0.4 * x + 0.1 * w + 1.1 * x * w + 0.5 * noise();
        for from in [x, w, y] {
            for _ in 0..3 {
                let share = ((from + 0.5 * noise()) / 2.2 + 0.5).clamp(0.0, 0.999);
                text += &format!("{},", (share * f64::from(steps)).floor() + 1.0);
            }
        }
        text += &format!("{}\n", i % 2 + 1);
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn model(change: impl Fn(&mut Value)) -> Value {
    let axis = |name: &str, letter: &str| {
        let items: Vec<String> = (1..=3).map(|n| format!("{letter}{n}")).collect();
        json!({ "name": name, "items": items })
    };
    let mut structure = json!({
        "constructs": [axis("Ease", "x"), axis("Support", "w"), axis("Loyalty", "y"), { "name": "Sex", "items": ["sex"] }],
        "paths": [[0, 2], [1, 2], [3, 2]],
        "moderations": [[0, 1, 2], [0, 3, 2]],
    });
    change(&mut structure);
    structure
}

fn run(
    data: &Dataset,
    mut structure: Value,
    group: Option<&str>,
) -> Option<Result<DataAnalysisResult, CoreError>> {
    let Some(r) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
        return None;
    };
    let key = |name: &str| {
        let column = data.summary.columns.iter().find(|c| c.name == name);
        column.unwrap().key.clone()
    };
    for c in structure["constructs"].as_array_mut().unwrap() {
        for item in c["items"].as_array_mut().unwrap() {
            *item = json!(key(item.as_str().unwrap()));
        }
    }
    let request: DataAnalysisRequest = serde_json::from_value(json!({
        "token": data.summary.token, "analysis": "pls", "variables": [], "structure": structure, "group": group.map(key),
    }))
    .unwrap();
    Some(run_analysis(data, &request, &r))
}

fn column(result: &DataAnalysisResult, id: &str, subject: Option<&str>, col: &str) -> Vec<f64> {
    let t = (result.tables.iter())
        .find(|t| t.id == id && t.subject.as_ref().map(|s| s.key.as_str()) == subject)
        .unwrap_or_else(|| panic!("{id} {subject:?}"));
    let at = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows.iter().map(|r| r.cells[at].unwrap()).collect()
}

#[test]
fn the_arrow_grows_with_its_moderator_for_every_number_of_answers() {
    for steps in [2, 3, 4, 5, 7] {
        let Some(result) = run(&answers(steps), model(|_| ()), None) else {
            return;
        };
        let result = result.unwrap();
        let p = column(&result, "pls_moderation", None, "p");
        assert!(p[0] < 0.001 && p[1] > 0.01, "{steps}: {p:?}");
        let product = column(&result, "pls_moderation", None, "b");
        // One standard deviation of the moderator adds the coefficient of the product to the arrow.
        let slopes = column(&result, "pls_slopes", Some("L1|L2|L3"), "b");
        let places = column(&result, "pls_slopes", Some("L1|L2|L3"), "w_value");
        let arrow = column(&result, "pls_paths", None, "b")[0];
        for (slope, place) in slopes.iter().zip(&places) {
            assert!((slope - arrow - place * product[0]).abs() < 1e-9, "{steps}");
        }
        assert!(slopes[2] > slopes[0]);
        // A question with two answers is shown at both of them.
        let of_two = (result.tables.iter())
            .find(|t| t.id == "pls_slopes" && t.subject.as_ref().unwrap().key == "L1|L4|L3")
            .unwrap();
        let rows: Vec<&str> = of_two
            .rows
            .iter()
            .map(|r| r.label.names[0].as_str())
            .collect();
        assert_eq!(rows, ["1", "2"]);
        assert!(result.notes.iter().any(|n| n.code == "predict_moderated"));
    }
}

#[test]
fn the_moderator_can_be_an_axis_made_of_axes() {
    let of_axes = model(|s| {
        s["constructs"][1]["items"] = json!(["w1", "w2"]);
        s["constructs"][3] = json!({ "name": "Other", "items": ["w3", "sex"] });
        s["constructs"]
            .as_array_mut()
            .unwrap()
            .push(json!({ "name": "Help", "items": [], "parts": [1, 3] }));
        s["paths"] = json!([[0, 2], [4, 2]]);
        s["moderations"] = json!([[0, 4, 2]]);
    });
    // The two items of the second part have next to no correlation, and in some samples none at all.
    let Some(result) = run(&answers(5), of_axes, None) else {
        return;
    };
    assert!(column(&result.unwrap(), "pls_moderation", None, "p")[0] < 0.01);
}

#[test]
fn an_interaction_that_no_one_can_show_is_refused() {
    // Three groups in two yes or no columns: a yes in both comes from nobody, or from the first `both` people.
    // In the samples one or two people hardly differ from themselves, so their spread would be far too small.
    for both in [0, 1, 2, 12] {
        let mut text = String::from("one,two,y1,y2\n");
        for i in 0..300 {
            let (one, two) = (
                u32::from(i % 3 == 0 || i < both),
                u32::from(i % 3 == 1 || i < both),
            );
            text += &format!(
                "{one},{two},{},{}\n",
                (i * 7 + i / 5) % 5 + one,
                (i * 7 + i / 3) % 5 + two
            );
        }
        let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
        let structure = json!({
            "constructs": [{"name": "One", "items": ["one"]}, {"name": "Two", "items": ["two"]}, {"name": "Y", "items": ["y1", "y2"]}],
            "paths": [[0, 2], [1, 2]], "moderations": [[0, 1, 2]],
        });
        let Some(result) = run(&data, structure, None) else {
            return;
        };
        match result {
            Err(e) => assert!(
                both < 12 && format!("{e:?}").contains("no_interaction"),
                "{both}: {e:?}"
            ),
            Ok(_) => assert_eq!(both, 12),
        }
    }
}

#[test]
fn moderators_that_make_no_sense_are_refused() {
    let data = answers(5);
    let wrong: [fn(&mut Value); 5] = [
        |s| s["paths"] = json!([[0, 2], [3, 2], [0, 1]]),
        |s| s["moderations"] = json!([[0, 0, 2]]),
        |s| s["moderations"] = json!([[0, 1, 2], [1, 0, 2]]),
        |s| s["moderations"] = json!([[0, 9, 2]]),
        |s| s["moderations"] = json!([[2, 1, 0]]),
    ];
    for change in wrong {
        let Some(result) = run(&data, model(change), None) else {
            return;
        };
        assert!(result.is_err());
    }
    let grouped = model(|s| {
        s["constructs"].as_array_mut().unwrap().pop();
        s["paths"] = json!([[0, 2], [1, 2]]);
        s["moderations"] = json!([[0, 1, 2]]);
    });
    let refused = run(&data, grouped, Some("sex")).unwrap().unwrap_err();
    assert!(format!("{refused:?}").contains("moderations_with_groups"));
}
