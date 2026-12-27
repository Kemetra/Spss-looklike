//! Mediation whose strength changes with a moderator. Skipped without R. The numbers themselves are compared
//! with a second calculation on the answers of the people in `scripts/compare_with_r/reference_mediated.R`.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::error::CoreError;
use thesis_studio_core::runtime::find_rscript_executable;

/// 300 people whose averages come from three items with `steps` choices. x leads to m more where w is high, and m to y
/// for everybody. The groups of `sex` and `city` say nothing.
fn answers(steps: u32) -> Dataset {
    let mut seed = 11_u32;
    let mut noise = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 16) / 65_536.0 - 0.5
    };
    let mut text = String::from("x,w,m,n,y,sex,city\n");
    for i in 0..300 {
        let (x, w) = (2.0 * noise(), 2.0 * noise());
        let m = 0.4 * x + 0.8 * x * w + 0.5 * noise();
        let y = 0.7 * m + 0.1 * x + 0.5 * noise();
        for from in [x, w, m, noise(), y] {
            let mut sum = 0.0;
            for _ in 0..3 {
                let share = ((from + 0.5 * noise()) / 2.2 + 0.5).clamp(0.0, 0.999);
                sum += (share * f64::from(steps)).floor() + 1.0;
            }
            text += &format!("{},", sum / 3.0);
        }
        text += &format!("{},{}\n", ["f", "g"][i % 2], ["a", "b", "c"][i % 3]);
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn request(
    data: &Dataset,
    mediators: &[&str],
    by: &str,
    moderates: &Value,
    more: &Value,
) -> DataAnalysisRequest {
    let key = |name: &str| {
        let column = data.summary.columns.iter().find(|c| c.name == name);
        column.unwrap().key.clone()
    };
    let mediators: Vec<String> = mediators.iter().map(|m| key(m)).collect();
    let mut request = json!({
        "token": data.summary.token, "analysis": "mediation", "outcome": key("y"), "variables": [],
        "model": { "focal": key("x"), "mediators": mediators, "moderator": key(by), "moderates": moderates },
    });
    for (k, v) in more.as_object().unwrap() {
        request[k] = v.clone();
    }
    serde_json::from_value(request).unwrap()
}

fn run(data: &Dataset, req: &DataAnalysisRequest) -> Option<Result<DataAnalysisResult, CoreError>> {
    let Some(r) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
        return None;
    };
    Some(run_analysis(data, req, &r))
}

fn rows<'a>(r: &'a DataAnalysisResult, id: &str) -> Vec<(&'a str, Vec<Option<f64>>)> {
    let tables = r.tables.iter().filter(|t| t.id == id);
    tables
        .flat_map(|t| &t.rows)
        .map(|row| (row.label.key.as_str(), row.cells.clone()))
        .collect()
}

#[test]
fn the_index_finds_a_change_on_scales_of_any_length() {
    for steps in [2, 3, 4, 5, 7] {
        let data = answers(steps);
        let req = request(&data, &["m"], "w", &json!(["first"]), &json!({}));
        let Some(result) = run(&data, &req) else {
            return;
        };
        let result = result.unwrap();
        // b, boot_se, boot_low, boot_high
        let index = rows(&result, "mediation_index");
        assert_eq!(index.len(), 1);
        assert!(index[0].1[2].unwrap() > 0.0, "{steps}: {index:?}");
        let through = rows(&result, "conditional_indirect");
        assert!(through.len() >= 2, "{steps}");
        // w_value first; the indirect relationship is a straight line in it, with the index as its slope.
        let (low, high) = (&through[0].1, &through[through.len() - 1].1);
        let slope = (high[1].unwrap() - low[1].unwrap()) / (high[0].unwrap() - low[0].unwrap());
        assert!((slope - index[0].1[0].unwrap()).abs() < 1e-9);
        // The direct relationship does not change here, so it is one number.
        assert_eq!(rows(&result, "effects").len(), 1);
        assert!(rows(&result, "conditional").is_empty());
    }
}

#[test]
fn both_arrows_and_the_direct_one_can_change() {
    let data = answers(5);
    let all = json!(["first", "last", "direct"]);
    let req = request(
        &data,
        &["m", "n"],
        "w",
        &all,
        &json!({ "details": { "aroundMean": true } }),
    );
    let Some(result) = run(&data, &req) else {
        return;
    };
    let result = result.unwrap();
    // A curve in a quantity has no single index.
    assert!(rows(&result, "mediation_index").is_empty());
    assert_eq!(rows(&result, "indirect_change").len(), 2);
    assert_eq!(rows(&result, "interaction").len(), 5);
    let places: Vec<&str> = rows(&result, "conditional").iter().map(|r| r.0).collect();
    assert_eq!(places, ["mean_less_sd", "at_mean", "mean_plus_sd"]);
    assert!(rows(&result, "effects").is_empty());

    // Between two groups the index is the difference of the two.
    let req = request(&data, &["m"], "sex", &json!(["first", "last"]), &json!({}));
    let result = run(&data, &req).unwrap().unwrap();
    let through = rows(&result, "conditional_indirect");
    let index = rows(&result, "mediation_index")[0].1.clone();
    assert_eq!(through.len(), 2);
    assert!(
        (through[1].1[1].unwrap() - through[0].1[1].unwrap() - index[0].unwrap()).abs() < 1e-12
    );
    assert!(index[2].unwrap() < 0.0 && index[3].unwrap() > 0.0);
}

#[test]
fn what_cannot_be_asked_is_refused() {
    let data = answers(5);
    let first = json!(["first"]);
    let three = request(&data, &["m"], "city", &first, &json!({}));
    let Some(refused) = run(&data, &three) else {
        return;
    };
    assert!(format!("{:?}", refused.unwrap_err()).contains("two_categories_only"));
    for (mediators, moderates) in [
        (&["m"][..], json!(["direct"])),
        (&["m"], json!([])),
        (&["m"], json!(["first", "first"])),
    ] {
        let req = request(&data, mediators, "w", &moderates, &json!({}));
        assert!(run(&data, &req).unwrap().is_err(), "{moderates}");
    }
    let mut serial = request(&data, &["m", "n"], "w", &first, &json!({}));
    serial.model.as_mut().unwrap().serial = true;
    assert!(run(&data, &serial).unwrap().is_err());
    let mut alone = request(&data, &["m"], "w", &first, &json!({}));
    alone.model.as_mut().unwrap().moderator = None;
    assert!(run(&data, &alone).unwrap().is_err());
}

/// The same answers, with the moderator changed row by row.
fn with_moderator(value: impl Fn(usize, bool) -> &'static str) -> Dataset {
    let mut seed = 5_u32;
    let mut noise = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 16) / 65_536.0 - 0.5
    };
    let mut text = String::from("x,w,m,y\n");
    for i in 0..200 {
        let high = i % 2 == 1;
        let w = value(i, high);
        let x = f64::from(u8::from(high));
        let m = 0.8 * x + 0.5 * x * w.parse::<f64>().unwrap() + noise();
        let y = 0.7 * m + noise();
        text += &format!("{x},{w},{m:.4},{y:.4}\n");
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

#[test]
fn a_change_that_rests_on_a_few_people_is_refused() {
    // Three people carry the change, and many samples lose them.
    let data = with_moderator(|i, high| {
        if high && i < 6 {
            "1"
        } else {
            ["0", "1"][(i / 2 + 1) % 2 * usize::from(!high)]
        }
    });
    let req = request(&data, &["m"], "w", &json!(["first"]), &json!({}));
    let Some(refused) = run(&data, &req) else {
        return;
    };
    assert!(format!("{:?}", refused.unwrap_err()).contains("no_interaction"));
}

#[test]
fn only_the_products_of_the_model_have_to_exist() {
    // Nobody with the higher factor has the higher moderator. That matters only where the first arrow changes.
    let data = with_moderator(|i, high| if high || i % 4 == 0 { "0" } else { "1" });
    let last = request(&data, &["m"], "w", &json!(["last"]), &json!({}));
    let Some(result) = run(&data, &last) else {
        return;
    };
    let index = rows(&result.unwrap(), "mediation_index")[0].1.clone();
    assert!(index.iter().all(|v| v.is_some_and(f64::is_finite)));
    let first = request(&data, &["m"], "w", &json!(["first"]), &json!({}));
    assert!(run(&data, &first).unwrap().is_err());
}

#[test]
fn a_moderator_with_one_usual_value_still_has_an_index() {
    let data = with_moderator(|i, _| match i {
        0..=9 => "3",
        10..=19 => "5",
        _ => "1",
    });
    let one = request(&data, &["m"], "w", &json!(["first"]), &json!({}));
    let Some(result) = run(&data, &one) else {
        return;
    };
    let result = result.unwrap();
    assert_eq!(rows(&result, "conditional_indirect").len(), 1);
    assert!(rows(&result, "mediation_index")[0].1[2].unwrap() > 0.0);
    // Two arrows make a curve, which needs a second place.
    let both = request(&data, &["m"], "w", &json!(["first", "last"]), &json!({}));
    let result = run(&data, &both).unwrap().unwrap();
    assert!(rows(&result, "indirect_change").is_empty());
    assert!(result.notes.iter().any(|n| n.code == "one_place"));
}
