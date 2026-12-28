//! An axis made of axes in PLS-SEM. Skipped without R. The numbers themselves are compared with a second
//! calculation on the answers of the people in `scripts/compare_with_r/reference_axes.R`.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::error::CoreError;
use thesis_studio_core::runtime::find_rscript_executable;

/// 120 people who answer 15 questions with `steps` choices. Three axes of three items share one cause.
fn answers(steps: u32) -> Dataset {
    let mut seed = 11_u32;
    let mut noise = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 16) / 65_536.0 - 0.5
    };
    let mut text = String::from("x1,x2,x3,a1,a2,a3,b1,b2,b3,c1,c2,c3,y1,y2,y3,sex\n");
    for i in 0..120 {
        let x = noise();
        let whole = x + noise();
        let axes = [whole + noise(), whole + noise(), whole + noise()];
        let y = whole + noise();
        for from in [x, axes[0], axes[1], axes[2], y] {
            for _ in 0..3 {
                let share = ((from + 0.8 * noise()) / 2.4 + 0.5).clamp(0.0, 0.999);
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
        "constructs": [axis("Ease", "x"), axis("Speed", "a"), axis("Care", "b"), axis("Trust", "c"),
            { "name": "Quality", "items": [], "parts": [1, 2, 3] }, axis("Loyalty", "y")],
        "paths": [[0, 4], [4, 5]],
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
        data.summary
            .columns
            .iter()
            .find(|c| c.name == name)
            .unwrap()
            .key
            .clone()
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

fn cell(result: &DataAnalysisResult, id: &str, subject: Option<&str>, row: &str, col: &str) -> f64 {
    let about = |t: &&thesis_studio_core::data_analysis::ResultTable| {
        t.id == id && t.subject.as_ref().map(|s| s.key.as_str()) == subject
    };
    let t = result
        .tables
        .iter()
        .find(about)
        .unwrap_or_else(|| panic!("{id} {subject:?}"));
    let at = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows.iter().find(|r| r.label.key == row).unwrap().cells[at].unwrap()
}

#[test]
fn the_axes_inside_are_its_items_for_every_number_of_answers() {
    for steps in [2, 3, 4, 5, 7] {
        let data = answers(steps);
        let Some(result) = run(&data, model(|_| ()), None) else {
            return;
        };
        let result = result.unwrap();
        // The inner axes are measured by their own items, and are the items of the axis around them.
        for part in ["L2", "L3", "L4"] {
            assert!(
                cell(&result, "pls_quality", None, part, "ave") > 0.3,
                "{steps}"
            );
            assert!(
                cell(&result, "pls_loadings", Some("L5"), part, "loading") > 0.5,
                "{steps}"
            );
        }
        let b = cell(&result, "pls_paths", None, "L1|L5", "b");
        let [low, high] =
            ["boot_low", "boot_high"].map(|c| cell(&result, "pls_paths", None, "L1|L5", c));
        assert!(
            low < b && b < high && low > 0.0,
            "{steps}: {low} {b} {high}"
        );
        // The level out of 100 goes by the answers, not by the scores that happened to come out.
        let ends = ["min", "max"].map(|c| cell(&result, "pls_importance", Some("L6"), "L5", c));
        assert!(
            (ends[0] - 1.0).abs() + (ends[1] - f64::from(steps)).abs() < 1e-9,
            "{ends:?}"
        );
        assert!(result
            .notes
            .iter()
            .any(|n| n.code == "predict_axes_of_axes"));
    }
}

#[test]
fn an_axis_can_be_made_up_of_its_axes() {
    let data = answers(5);
    let Some(result) = run(
        &data,
        model(|s| s["constructs"][4]["formative"] = json!(true)),
        None,
    ) else {
        return;
    };
    let result = result.unwrap();
    assert!(cell(&result, "pls_weights", Some("L5"), "L2", "vif") >= 1.0);
    let quality = result
        .tables
        .iter()
        .find(|t| t.id == "pls_quality")
        .unwrap();
    assert!(quality.rows.iter().all(|r| r.label.key != "L5"));
}

#[test]
fn models_that_make_no_sense_are_refused() {
    let data = answers(5);
    let wrong: [fn(&mut Value); 5] = [
        |s| s["constructs"][4]["parts"] = json!([1]),
        |s| s["constructs"][4]["parts"] = json!([1, 9]),
        |s| s["constructs"][4]["items"] = json!(["sex"]),
        |s| s["paths"] = json!([[0, 4], [4, 5], [1, 5]]),
        |s| s["constructs"][5] = json!({ "name": "Loyalty", "items": [], "parts": [1, 2] }),
    ];
    for change in wrong {
        let Some(result) = run(&data, model(change), None) else {
            return;
        };
        assert!(result.is_err());
    }
    assert!(run(&data, model(|_| ()), Some("sex")).unwrap().is_err());
}
