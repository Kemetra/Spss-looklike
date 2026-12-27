//! Common-method bias: one factor behind all the items, and the overlap of the axes. Skipped without R. The
//! numbers are compared with a second calculation in `scripts/compare_with_r/reference_bias.R`.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::error::CoreError;
use thesis_studio_core::runtime::find_rscript_executable;

/// 300 people, three axes of four items with `steps` choices. `shared` is how much one way of answering
/// adds to every item. The last item of the third axis is worded the other way round.
fn answers(steps: u32, shared: f64) -> Dataset {
    let mut seed = 23_u32;
    let mut noise = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 16) / 65_536.0 - 0.5
    };
    let names: Vec<String> = (0..12)
        .map(|i| format!("{}{}", ["a", "b", "c"][i / 4], i % 4 + 1))
        .collect();
    let mut text = names.join(",") + ",same\n";
    for _ in 0..300 {
        let style = noise();
        let axes = [noise(), noise(), noise()];
        for i in 0..12 {
            let value = axes[i / 4] + shared * style + 0.6 * noise();
            let share = (value / (1.4 + shared) + 0.5).clamp(0.0, 0.999);
            let answer = (share * f64::from(steps)).floor() + 1.0;
            let answer = if i == 11 {
                f64::from(steps) + 1.0 - answer
            } else {
                answer
            };
            text += &format!("{answer},");
        }
        text += "3\n";
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn request(data: &Dataset, axes: &[(&str, &[&str])], more: &Value) -> DataAnalysisRequest {
    let key = |name: &str| {
        let column = data.summary.columns.iter().find(|c| c.name == name);
        column.unwrap().key.clone()
    };
    let constructs: Vec<Value> = axes
        .iter()
        .map(|(name, items)| json!({"name": name, "items": items.iter().map(|i| key(i)).collect::<Vec<_>>()}))
        .collect();
    let mut structure = json!({"constructs": constructs, "paths": []});
    for (k, v) in more.as_object().unwrap() {
        structure[k] = v.clone();
    }
    serde_json::from_value(json!({
        "token": data.summary.token, "analysis": "method_bias", "variables": [], "structure": structure,
    }))
    .unwrap()
}

const AXES: [(&str, &[&str]); 3] = [
    ("Ease", &["a1", "a2", "a3", "a4"]),
    ("Trust", &["b1", "b2", "b3", "b4"]),
    ("Use", &["c1", "c2", "c3", "c4"]),
];

fn run(data: &Dataset, req: &DataAnalysisRequest) -> Option<Result<DataAnalysisResult, CoreError>> {
    let Some(r) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        return None;
    };
    Some(run_analysis(data, req, &r))
}

fn cell(result: &DataAnalysisResult, table: &str, row: usize, column: &str) -> Option<f64> {
    let table = result.tables.iter().find(|t| t.id == table).unwrap();
    let at = table.columns.iter().position(|c| c.key == column).unwrap();
    table.rows[row].cells[at]
}

#[test]
fn a_shared_way_of_answering_shows_on_every_scale() {
    for steps in [2, 3, 4, 5, 7] {
        let (plain, pushed) = (answers(steps, 0.0), answers(steps, 1.5));
        let Some(usual) = run(&plain, &request(&plain, &AXES, &json!({}))) else {
            return;
        };
        let (usual, high) = (
            usual.unwrap(),
            run(&pushed, &request(&pushed, &AXES, &json!({})))
                .unwrap()
                .unwrap(),
        );
        let share = |r: &DataAnalysisResult| cell(r, "one_factor", 0, "percent").unwrap();
        assert!(
            share(&usual) < 40.0 && share(&high) > share(&usual) + 10.0,
            "{steps}"
        );
        assert!(cell(&high, "axis_overlap", 0, "vif") > cell(&usual, "axis_overlap", 0, "vif"));
        // Ease and Trust have nothing in common but the way of answering.
        let r = |x: &DataAnalysisResult| cell(x, "axis_bias", 0, "r").unwrap();
        assert!(r(&usual).abs() < 0.2 && r(&high) > 0.3, "{steps}");
        let needed = cell(&high, "axis_bias", 0, "needed").unwrap();
        // The smallest clear correlation of 300 people, with 297 degrees of freedom, is .1134566.
        assert!((needed - (r(&high) - 0.1134566) / (1.0 - 0.1134566)).abs() < 1e-6);
        // The item that is worded the other way round is named, on every scale.
        let turned: Vec<_> = usual
            .notes
            .iter()
            .filter(|n| n.code == "against_axis")
            .flat_map(|n| n.detail.names.clone())
            .collect();
        assert_eq!(turned, ["c4"], "{steps}");
        assert_eq!(usual.tables[1].rows[2].label.names, ["Use"]);
    }
}

#[test]
fn what_cannot_be_checked_is_refused() {
    let data = answers(5, 0.5);
    let refused = |axes: &[(&str, &[&str])], more: Value| match run_analysis(
        &data,
        &request(&data, axes, &more),
        std::path::Path::new("no-r"),
    ) {
        Err(e) => e.to_string(),
        Ok(_) => panic!("accepted"),
    };
    assert!(refused(&AXES[..1], json!({})).contains("choose_columns"));
    assert!(refused(&[("A", &["a1"]), ("B", &["b1"])], json!({})).contains("choose_columns"));
    assert!(refused(&AXES, json!({"paths": [[0, 1]]})).contains("choose_columns"));
    assert!(refused(&AXES, json!({"errors": [["V1", "V2"]]})).contains("Invalid pair"));
    let Some(same) = run(
        &data,
        &request(&data, &[("A", &["a1", "a2"]), ("B", &["same"])], &json!({})),
    ) else {
        return;
    };
    assert!(same.unwrap_err().to_string().contains("constant_column"));
}

#[test]
fn a_direction_is_named_only_where_the_answers_show_one() {
    let data = answers(5, 0.0);
    let codes = |axes: &[(&str, &[&str])]| {
        let result = run(&data, &request(&data, axes, &json!({})))?.unwrap();
        let of = |code: &str| -> Vec<String> {
            let notes = result.notes.iter().filter(|n| n.code == code);
            notes.flat_map(|n| n.detail.names.clone()).collect()
        };
        Some((of("against_axis"), of("split_axis")))
    };
    // One against one: neither is the reversed one, whatever their order.
    for pair in [["c3", "c4"], ["c4", "c3"]] {
        let Some(found) = codes(&[("Ease", AXES[0].1), ("Use", &pair)]) else {
            return;
        };
        assert_eq!(found, (vec![], vec!["Use".to_string()]));
    }
    // Items that have nothing to do with each other have no direction.
    let found = codes(&[
        ("Mixed", &["a1", "b1", "c1"]),
        ("Other", &["a2", "b2", "c4"]),
    ]);
    assert_eq!(found, Some((vec![], vec![])));
}

#[test]
fn very_few_people_are_the_reason_that_is_given() {
    let data = load_built_in_csv("data.csv", b"a1,b1,c1\n1,2,5\n2,4,3\n3,1,4\n4,5,1\n5,3,2\n");
    let data = data.unwrap();
    let axes: [(&str, &[&str]); 3] = [("A", &["a1"]), ("B", &["b1"]), ("C", &["c1"])];
    let Some(refused) = run(&data, &request(&data, &axes, &json!({}))) else {
        return;
    };
    assert!(refused.unwrap_err().to_string().contains("too_few_rows"));
}
