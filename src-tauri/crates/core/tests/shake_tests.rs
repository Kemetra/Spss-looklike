//! "Shake the result": the main analysis beside every other defensible choice. The numbers are
//! compared with Python in `checks.json`; here is what must hold for any data. Skipped without R.

use serde_json::{json, Value};
use std::path::PathBuf;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::CoreError;

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    if found.is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

/// Two groups, a factor that goes with the result, one that does not, and a few wild answers.
fn people() -> Dataset {
    let mut seed = 7u32;
    let mut next = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 8) / f64::from(1u32 << 24)
    };
    let mut text = "group,three,first,second,result\n".to_string();
    for i in 0..90 {
        let (a, b) = (next() * 10.0, next() * 10.0);
        let wild = if i % 30 == 4 { 60.0 } else { 0.0 };
        let y = a + 6.0 * next() + if i % 2 == 0 { 2.0 } else { 0.0 } + wild;
        text += &format!("g{},t{},{a:.2},{b:.2},{y:.2}\n", i % 2, i % 3);
    }
    load_built_in_csv("people.csv", text.as_bytes()).unwrap()
}

fn request(data: &Dataset, mut parts: Value) -> DataAnalysisRequest {
    parts["token"] = data.summary.token.clone().into();
    serde_json::from_value(parts).unwrap()
}

fn cell(result: &DataAnalysisResult, id: &str, row: usize, col: &str) -> Option<f64> {
    let t = result.tables.iter().find(|t| t.id == id).unwrap();
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows[row].cells[c]
}

fn rows<'a>(result: &'a DataAnalysisResult, id: &str) -> Vec<&'a str> {
    let t = result.tables.iter().find(|t| t.id == id).unwrap();
    t.rows.iter().map(|r| r.label.key.as_str()).collect()
}

/// The first way is the main analysis: the same numbers as the page showed before the rest.
#[test]
fn the_first_way_is_the_main_analysis() {
    let Some(r) = rscript() else { return };
    let data = people();
    let groups =
        json!({"analysis": "compare_groups", "outcome": "V5", "group": "V1", "variables": []});
    let three =
        json!({"analysis": "compare_groups", "outcome": "V5", "group": "V2", "variables": []});
    let pair = json!({"analysis": "correlation", "variables": ["V3", "V4", "V5"]});
    let model = json!({"analysis": "regression", "outcome": "V5", "variables": ["V1", "V3", "V4"]});
    let with = |main: &Value, key: &str| {
        let mut m = main.clone();
        m[key] = if key == "method" {
            "spearman".into()
        } else {
            true.into()
        };
        m
    };
    // The main analysis, what is tried, the main table, its row, and its number, interval and p.
    let cases = [
        (groups.clone(), json!([]), "t_test", 0, "diff", "p"),
        (
            with(&groups, "ranks"),
            json!([]),
            "mann_whitney",
            0,
            "",
            "p",
        ),
        (three.clone(), json!([]), "welch_anova", 0, "", "p"),
        (with(&three, "ranks"), json!([]), "kruskal", 0, "", "p"),
        (
            pair.clone(),
            json!(["V3", "V5"]),
            "correlation_pairs",
            1,
            "r",
            "p",
        ),
        (
            with(&pair, "method"),
            json!(["V3", "V5"]),
            "correlation_pairs",
            1,
            "r",
            "p",
        ),
        (model.clone(), json!(["V1=2"]), "coefficients", 1, "b", "p"),
        (
            with(&model, "robust"),
            json!(["V3"]),
            "coefficients",
            2,
            "b",
            "p",
        ),
    ];
    std::thread::scope(|s| {
        for (main, focal, table, row, number, p) in cases {
            let (data, r) = (&data, &r);
            s.spawn(move || {
                let before = run_analysis(data, &request(data, main.clone()), r).unwrap();
                let mut again = main.clone();
                again["analysis"] = "shake".into();
                again["shake"] = json!({"base": main["analysis"], "focal": focal, "reason": "why"});
                let shaken = run_analysis(data, &request(data, again), r).unwrap();
                let close = |a: Option<f64>, b: Option<f64>| {
                    let (a, b) = (a.unwrap(), b.unwrap());
                    assert!((a - b).abs() <= 1e-9 * b.abs(), "{main}: {a} and {b}");
                };
                close(cell(&shaken, "shake", 0, "p"), cell(&before, table, row, p));
                if !number.is_empty() {
                    for (ours, theirs) in [
                        ("estimate", number),
                        ("ci_low", "ci_low"),
                        ("ci_high", "ci_high"),
                    ] {
                        close(
                            cell(&shaken, "shake", 0, ours),
                            cell(&before, table, row, theirs),
                        );
                    }
                }
                assert_eq!(shaken.rows_used, before.rows_used);
                let ways = rows(&shaken, "shake").len();
                assert_eq!(cell(&shaken, "shake_choices", 0, "ways"), Some(ways as f64));
                assert_eq!(shaken.shake.unwrap().reason, "why");
            });
        }
    });
}

#[test]
fn every_way_is_shown_in_an_order_that_no_result_decides() {
    let Some(r) = rscript() else { return };
    let data = people();
    let ask = |focal: Value, debated: Value| {
        request(
            &data,
            json!({"analysis": "shake", "outcome": "V5", "variables": ["V1", "V3", "V4"],
            "shake": {"base": "regression", "focal": focal, "debated": debated, "reason": "Written in the plan"}}),
        )
    };
    let result = run_analysis(&data, &ask(json!(["V1=2"]), json!(["V4"])), &r).unwrap();
    let expected: Vec<String> = ["", "|without|V4"]
        .iter()
        .flat_map(|set| ["all", "no_residual", "no_pull"].map(|p| format!("{p}{set}")))
        .flat_map(|rest| ["usual", "hc3"].map(|e| format!("{e}|{rest}")))
        .collect();
    // Here both rules for far people leave out the same three, so they are one way.
    let left_out = |rule: &str| {
        let note = result.notes.iter().find(|n| n.code == rule).unwrap();
        note.detail.key.parse::<usize>().unwrap()
    };
    let same = left_out("far_no_residual") == left_out("far_no_pull");
    let expected: Vec<&String> = (expected.iter())
        .filter(|k| !same || !k.contains("no_pull"))
        .collect();
    assert_eq!(rows(&result, "shake"), expected);
    // A rule that leaves out nobody is not another way.
    let calm = load_built_in_csv(
        "calm.csv",
        b"x,y\n1,2\n2,2.5\n3,4\n4,3.5\n5,6\n6,5.5\n7,8\n8,7.5\n9,10\n10,9.5\n",
    )
    .unwrap();
    let parts = json!({"analysis": "shake", "outcome": "V2", "variables": ["V1"], "shake": {"base": "regression", "focal": ["V1"], "reason": "x"}});
    let calm = run_analysis(&calm, &request(&calm, parts), &r).unwrap();
    assert_eq!(rows(&calm, "shake"), ["usual|all", "hc3|all"]);
    let shake = result.shake.unwrap();
    assert_eq!(shake.focal, ["group", "g1"]);
    assert_eq!(shake.debated, ["second"]);
    let compared = result.notes.iter().find(|n| n.code == "compared").unwrap();
    assert_eq!(compared.detail.names, ["g1", "g0"]);

    // Nothing is tried before the reason is written, nor beside an analysis it does not fit.
    let code = |req: &DataAnalysisRequest| run_analysis(&data, req, &r).unwrap_err();
    let mut silent = ask(json!(["V3"]), json!([]));
    silent.shake.as_mut().unwrap().reason = "  ".into();
    assert!(matches!(code(&silent), CoreError::Data { code, .. } if code == "no_reason"));
    for wrong in [
        ask(json!([]), json!([])),
        ask(json!(["V5"]), json!([])),
        ask(json!(["V3"]), json!(["V3"])),
        ask(json!(["V3"]), json!(["V2"])),
        request(
            &data,
            json!({"analysis": "shake", "outcome": "V5", "variables": ["V3"], "shake": {"base": "ask", "reason": "x"}}),
        ),
        request(
            &data,
            json!({"analysis": "shake", "outcome": "V5", "variables": ["V3"]}),
        ),
    ] {
        code(&wrong);
    }
}

/// A way that has no p is neither the same result nor another one.
#[test]
fn a_way_without_a_p_is_no_other_result() {
    let Some(r) = rscript() else { return };
    let mut text = "place,first,result\n".to_string();
    for i in 0..24 {
        // One person alone in a place, so the robust errors have no answer.
        let place = if i == 23 { "far" } else { "near" };
        text += &format!("{place},{i},{}\n", f64::from(i) + f64::from(i * 7 % 5));
    }
    let data = load_built_in_csv("alone.csv", text.as_bytes()).unwrap();
    let parts = json!({"analysis": "shake", "outcome": "V3", "variables": ["V1", "V2"],
        "shake": {"base": "regression", "focal": ["V2"], "reason": "x"}});
    let result = run_analysis(&data, &request(&data, parts), &r).unwrap();
    assert_eq!(rows(&result, "shake"), ["usual|all", "hc3|all"]);
    assert!(cell(&result, "shake", 0, "p").unwrap() < 0.05);
    assert_eq!(cell(&result, "shake", 1, "p"), None);
    assert_eq!(cell(&result, "shake", 1, "same"), None);
    for (row, name) in [(0, "all_ways"), (2, "hc3")] {
        assert_eq!(rows(&result, "shake_choices")[row], name);
        let count = |col| cell(&result, "shake_choices", row, col);
        assert_eq!(count("other_result"), Some(0.0), "{name}");
        assert_eq!(count("not_calculated"), Some(1.0), "{name}");
    }
}
