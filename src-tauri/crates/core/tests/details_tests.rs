//! The small choices that most people leave alone: how many samples, words for a mean, where to look at
//! an interaction, routes against each other, the shape of the answers, and axes as SPSS finds them.
//! Tests that need R are skipped without it. The numbers are compared with SPSS and Python in `checks.json`.

use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use thesis_studio_core::data_analysis::{
    run_analysis, DataAnalysisRequest, DataAnalysisResult, ResultTable,
};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::prepare::prepare;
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

/// V1 to V12 are items of three axes with whole answers, V13 an amount, V14 the same answer for all.
fn people(n: u32) -> Dataset {
    let mut state = 11u32;
    let mut noise = || {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(state >> 8) / f64::from(1u32 << 24)
    };
    let names: Vec<String> = (1..=12).map(|i| format!("item {i}")).collect();
    let mut text = format!("{},amount,same\n", names.join(","));
    for _ in 0..n {
        let moods = [noise(), noise(), noise()];
        for i in 0..12 {
            text += &format!("{},", (1.0 + 3.0 * moods[i / 4] + 1.4 * noise()).round());
        }
        text += &format!("{:.3},4\n", 10.0 * moods[0] + 5.0 * noise());
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn request(data: &Dataset, mut parts: Value) -> DataAnalysisRequest {
    parts["token"] = data.summary.token.clone().into();
    serde_json::from_value(parts).unwrap()
}

fn run(data: &Dataset, parts: Value) -> CoreResult<DataAnalysisResult> {
    run_analysis(data, &request(data, parts), &rscript().unwrap())
}

fn find<'a>(result: &'a DataAnalysisResult, id: &str) -> Option<&'a ResultTable> {
    result.tables.iter().find(|t| t.id == id)
}

fn cells(result: &DataAnalysisResult, id: &str, col: &str) -> Vec<Option<f64>> {
    let t = find(result, id).unwrap_or_else(|| panic!("no table {id}"));
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows.iter().map(|r| r.cells[c]).collect()
}

fn noted(result: &DataAnalysisResult, code: &str) -> bool {
    result.notes.iter().any(|n| n.code == code)
}

fn mediation(details: Value) -> Value {
    json!({"analysis": "mediation", "outcome": "V13", "variables": [], "details": details,
        "model": {"focal": "V1", "mediators": ["V2", "V3"], "moderator": null, "serial": false}})
}

#[test]
fn a_choice_that_the_app_does_not_offer_is_refused() {
    let axis = json!({"key": "S1", "name": "axis", "items": ["V1", "V2"], "reversed": [], "min": 1, "max": 5, "minAnswered": 0.5});
    let axes = json!({"excluded": [], "missing": [], "codings": [], "axes": [axis], "words": {"coded": "c", "reversed": "r"}});
    let data = prepare(
        &Arc::new(people(40)),
        &serde_json::from_value(axes).unwrap(),
    )
    .unwrap();
    let refused = |parts: Value| {
        let nowhere = PathBuf::from("/no/such/program");
        match run_analysis(&data, &request(&data, parts), &nowhere) {
            Err(CoreError::InvalidArgument(why)) => why,
            other => panic!("not refused: {:?}", other.err()),
        }
    };
    assert_eq!(
        refused(mediation(json!({"samples": 100}))),
        "Unknown number of samples"
    );
    let table = json!({"analysis": "item_table", "variables": ["S1"], "details": {"levels": 4}});
    assert_eq!(refused(table), "Unknown number of levels");
    let held = json!({"analysis": "partial", "variables": ["V1", "V2"], "method": "kendall", "further": {"others": ["V3"]}});
    refused(held);
}

#[test]
fn a_result_records_only_the_choices_that_it_used() {
    if rscript().is_none() {
        return;
    }
    let data = people(60);
    let all = json!({"samples": 10_000, "levels": 3, "aroundMean": true, "contrasts": true, "shape": true});
    let described = json!({"analysis": "descriptives", "variables": ["V13"], "details": all});
    let result = serde_json::to_value(run(&data, described).unwrap()).unwrap();
    assert_eq!(result["details"], json!({"shape": true}));
    let usual = json!({"analysis": "descriptives", "variables": ["V13"]});
    let result = run(&data, usual).unwrap();
    assert!(find(&result, "shape").is_none() && find(&result, "normality").is_none());
}

#[test]
fn more_samples_move_the_interval_a_little_and_the_value_not_at_all() {
    if rscript().is_none() {
        return;
    }
    let data = people(80);
    let [usual, many] =
        [json!({}), json!({"samples": 10_000})].map(|d| run(&data, mediation(d)).unwrap());
    let drawn = |r: &DataAnalysisResult| {
        let note = r.notes.iter().find(|n| n.code == "boot_samples").unwrap();
        note.detail.key.clone()
    };
    assert_eq!(
        (drawn(&usual), drawn(&many)),
        ("5000".into(), "10000".into())
    );
    assert_eq!(
        cells(&usual, "indirect", "b"),
        cells(&many, "indirect", "b")
    );
    let ends = |r: &DataAnalysisResult| cells(r, "indirect", "boot_low")[0].unwrap();
    let spread = cells(&usual, "indirect", "boot_se")[0].unwrap();
    assert!(ends(&usual) != ends(&many));
    assert!((ends(&usual) - ends(&many)).abs() < 0.2 * spread);
}

#[test]
fn routes_stand_against_each_other() {
    if rscript().is_none() {
        return;
    }
    let data = people(80);
    let result = run(&data, mediation(json!({"contrasts": true}))).unwrap();
    let b = cells(&result, "indirect", "b");
    let gap = cells(&result, "route_contrasts", "b");
    assert_eq!(gap.len(), 1);
    assert!((gap[0].unwrap() - (b[0].unwrap() - b[1].unwrap())).abs() < 1e-12);
    // One route alone has nothing to stand against.
    let mut one = mediation(json!({"contrasts": true}));
    one["model"]["mediators"] = json!(["V2"]);
    assert!(find(&run(&data, one).unwrap(), "route_contrasts").is_none());
}

#[test]
fn a_moderator_is_looked_at_around_its_mean_but_never_beyond_the_people() {
    if rscript().is_none() {
        return;
    }
    let data = people(80);
    let ask = |moderator: &str| {
        json!({"analysis": "moderation", "outcome": "V13", "variables": [], "details": {"aroundMean": true},
            "model": {"focal": "V1", "mediators": [], "moderator": moderator, "serial": false}})
    };
    let result = run(&data, ask("V5")).unwrap();
    let keys: Vec<&str> = (find(&result, "conditional").unwrap().rows.iter())
        .map(|r| r.label.key.as_str())
        .collect();
    assert_eq!(keys, ["mean_less_sd", "at_mean", "mean_plus_sd"]);
    let at: Vec<f64> = (cells(&result, "conditional", "w_value").iter().flatten())
        .copied()
        .collect();
    assert!((at[1] - at[0] - (at[2] - at[1])).abs() < 1e-9);
    assert!(!noted(&result, "moderator_end"));
    // Most people give the highest answer, so the mean and one standard deviation is an answer that nobody gave.
    let mut text = String::from("x,w,y\n");
    for i in 0..60 {
        let w = if i % 6 == 0 { 1 + i / 6 % 4 } else { 5 };
        text += &format!("{},{w},{}\n", i % 7, (i * i) % 11 + i % 7);
    }
    let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
    let mut ask = ask("V2");
    ask["outcome"] = json!("V3");
    let result = run(&data, ask).unwrap();
    assert!(noted(&result, "moderator_end"));
    assert_eq!(cells(&result, "conditional", "w_value")[2], Some(5.0));
}

#[test]
fn the_shape_needs_people_who_differ() {
    if rscript().is_none() {
        return;
    }
    let data = people(30);
    let ask = json!({"analysis": "descriptives", "variables": ["V13", "V14"], "details": {"shape": true}});
    let result = run(&data, ask).unwrap();
    assert_eq!(find(&result, "shape").unwrap().rows.len(), 1);
    assert!(noted(&result, "no_shape"));
    let p = cells(&result, "normality", "ks_p")[0].unwrap();
    assert!((0.0..=0.2).contains(&p));
}

#[test]
fn every_eigenvalue_above_one_makes_an_axis_when_asked() {
    if rscript().is_none() {
        return;
    }
    let data = people(120);
    let items: Vec<String> = (1..=12).map(|i| format!("V{i}")).collect();
    let ask = |factoring: Value| {
        run(
            &data,
            json!({"analysis": "find_factors", "variables": items, "factoring": factoring}),
        )
        .unwrap()
    };
    let axes = |r: &DataAnalysisResult| find(r, "factor_loadings").unwrap().columns.len() - 1;
    let above = |r: &DataAnalysisResult| {
        (cells(r, "factor_variance", "eigenvalue").iter().flatten())
            .filter(|v| **v > 1.0)
            .count()
    };
    let spss = ask(
        json!({"rule": "eigenvalue", "extraction": "components", "rotation": "varimax", "hideBelow": 40}),
    );
    assert!(noted(&spss, "count_from_eigenvalue") && !noted(&spss, "count_from_parallel"));
    assert_eq!(axes(&spss), above(&spss));
    // Hidden loadings are only not shown: they stay in the result.
    assert!(cells(&spss, "factor_loadings", "factor1")
        .iter()
        .all(Option::is_some));
    // A typed number wins.
    let typed = ask(json!({"count": 2, "rule": "eigenvalue"}));
    assert_eq!(axes(&typed), 2);
    assert!(!noted(&typed, "count_from_eigenvalue"));
    // Two ways to let axes be related find the same axes in clear data.
    let [promax, oblimin] = ["promax", "oblimin"].map(|r| ask(json!({"count": 3, "rotation": r})));
    for col in ["factor1", "factor2", "factor3"] {
        for (a, b) in cells(&promax, "factor_loadings", col).iter().zip(cells(
            &oblimin,
            "factor_loadings",
            col,
        )) {
            assert!((a.unwrap() - b.unwrap()).abs() < 0.1);
        }
    }
    assert!(find(&oblimin, "factor_structure").is_some());
}

#[test]
fn kendall_agrees_with_counting_the_pairs() {
    if rscript().is_none() {
        return;
    }
    let data = people(50);
    let ask = json!({"analysis": "correlation", "variables": ["V1", "V2"], "method": "kendall"});
    let result = run(&data, ask).unwrap();
    let column =
        |c: usize| -> Vec<f64> { data.columns[c].values.iter().flatten().copied().collect() };
    let (x, y) = (column(0), column(1));
    let (mut s, mut in_x, mut in_y) = (0.0, 0.0, 0.0);
    for i in 0..x.len() {
        for j in 0..i {
            let sign = |d: f64| if d == 0.0 { 0.0 } else { d.signum() };
            let (a, b) = (sign(x[i] - x[j]), sign(y[i] - y[j]));
            s += a * b;
            in_x += a * a;
            in_y += b * b;
        }
    }
    let tau = cells(&result, "correlation_pairs", "r")[0].unwrap();
    assert!((tau - s / (in_x * in_y).sqrt()).abs() < 1e-12, "{tau}");
}
