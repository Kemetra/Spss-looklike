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
    let twice = json!({"analysis": "repeated", "variables": ["V5", "V3"]});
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
        (twice.clone(), json!([]), "paired_test", 0, "diff", "p"),
        (with(&twice, "ranks"), json!([]), "wilcoxon", 0, "", "p"),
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

/// Two measurements of the same people: a way that also counts those with one of them, and the question of how many went
/// each way, which stands apart.
#[test]
fn two_measurements_are_tried_with_those_who_missed_one() {
    let Some(r) = rscript() else { return };
    let before = [12, 15, 11, 18, 14, 16, 13, 17, 10, 19, 15, 14];
    let change = [2, 3, -1, 4, 2, 0, 5, 1, 3, 2, 40, -2];
    let file = |gaps: usize| {
        let mut text = "before,after\n".to_string();
        for (i, (b, c)) in before.iter().zip(change).enumerate() {
            text += &if i < gaps {
                format!("{b},\n")
            } else {
                format!("{b},{}\n", b + c)
            };
        }
        load_built_in_csv("twice.csv", text.as_bytes()).unwrap()
    };
    let ask = |data: &Dataset, more: Value| {
        let mut parts = json!({"analysis": "shake", "variables": ["V2", "V1"],
            "shake": {"base": "repeated", "focal": [], "reason": "why"}});
        for (key, value) in more.as_object().unwrap() {
            parts[key] = value.clone();
        }
        run_analysis(data, &request(data, parts), &r)
    };
    let whole = ask(&file(0), json!({})).unwrap();
    let grid = [
        "paired|all",
        "signed|all",
        "paired|no_extreme",
        "signed|no_extreme",
    ];
    assert_eq!(rows(&whole, "shake"), grid);
    let note = |result: &DataAnalysisResult, code: &str| {
        let found = result.notes.iter().find(|n| n.code == code).unwrap();
        found.detail.clone()
    };
    assert_eq!(note(&whole, "compared").names, ["after", "before"]);
    assert_eq!(note(&whole, "far_no_extreme").key, "1");
    // Nine of the eleven who changed went up: 81.8%, and p = 2 * (1 + 11 + 55) / 2048.
    let share = |col| cell(&whole, "shake_beside", 0, col).unwrap();
    assert_eq!(
        (share("n"), (share("percent") * 11.0).round()),
        (11.0, 900.0)
    );
    assert!((share("p") - 134.0 / 2048.0).abs() < 1e-12);

    let some = file(3);
    let missed = ask(&some, json!({})).unwrap();
    let last = rows(&missed, "shake").len() - 1;
    assert_eq!(rows(&missed, "shake")[last], "paired|with_gaps");
    assert_eq!(
        (missed.rows_used, cell(&missed, "shake", last, "n")),
        (9, Some(12.0))
    );
    assert_eq!(note(&missed, "far_with_gaps").key, "3");
    let choices = rows(&missed, "shake_choices");
    assert_eq!(choices[choices.len() - 1], "with_gaps");
    // By ranks first, the order turns, and the way with everybody stays last.
    let ranks = ask(&some, json!({"ranks": true})).unwrap();
    assert_eq!(rows(&ranks, "shake")[0], "signed|all");
    assert_eq!(rows(&ranks, "shake")[last], "paired|with_gaps");
    // To one side, each way has half of its p where it leans to the side of the main one.
    let side = ask(&some, json!({"details": {"oneSided": true}})).unwrap();
    for i in [0, last] {
        let [one, two] = [&side, &missed].map(|x| cell(x, "shake", i, "p").unwrap());
        assert!((one * 2.0 - two).abs() < 1e-9 * two);
    }
    // The count of people asks about that side too: nine of eleven went up, and the average change is up as well.
    let one_side = cell(&side, "shake_beside", 0, "p").unwrap();
    let both = cell(&missed, "shake_beside", 0, "p").unwrap();
    assert!((one_side * 2.0 - both).abs() < 1e-12);
    // Sixteen are a little lower and four much higher: on average higher, and the count says nothing for that side.
    let mut text = "before,after\n".to_string();
    for i in 0..20 {
        let change = if i < 16 {
            -0.5 - f64::from(i) / 40.0
        } else {
            12.0 + f64::from(i) / 5.0
        };
        text += &format!("{},{}\n", 50 + i, f64::from(50 + i) + change);
    }
    let against = load_built_in_csv("against.csv", text.as_bytes()).unwrap();
    let against = ask(&against, json!({"details": {"oneSided": true}})).unwrap();
    assert!(cell(&against, "shake", 0, "estimate").unwrap() > 0.0);
    assert!(cell(&against, "shake_beside", 0, "p").unwrap() > 0.9);
    // People who differ two hundred times as much as they change: the errors by person are those of the paired test
    // where nobody is missing, and near them where three are.
    let mut text = "before,after\n".to_string();
    for i in 0..30 {
        let level = f64::from((i * 7919) % 30) * 25.0;
        let change = f64::from((i * 37) % 11) / 5.0 - 1.0;
        text += &if i < 3 {
            format!(",{level}\n")
        } else {
            format!("{level},{}\n", level + change)
        };
    }
    let wide = load_built_in_csv("wide.csv", text.as_bytes()).unwrap();
    let wide = ask(&wide, json!({})).unwrap();
    let last = rows(&wide, "shake").len() - 1;
    assert_eq!(rows(&wide, "shake")[last], "paired|with_gaps");
    for (column, limit) in [
        ("estimate", 0.01),
        ("ci_low", 0.02),
        ("ci_high", 0.02),
        ("p", 0.02),
    ] {
        let [a, b] = [0, last].map(|i| cell(&wide, "shake", i, column).unwrap());
        assert!((a - b).abs() < limit, "{column}: {a} {b}");
    }
    // Three measurements have no one difference.
    let data = people();
    let three = json!({"analysis": "shake", "variables": ["V3", "V4", "V5"], "shake": {"base": "repeated", "reason": "x"}});
    assert!(run_analysis(&data, &request(&data, three), &r).is_err());
}

/// An indirect relationship has no p: its interval decides. Its total and direct parts are other questions.
#[test]
fn an_indirect_relationship_is_tried_by_its_interval() {
    let Some(r) = rscript() else { return };
    let mut seed = 11u32;
    let mut next = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 8) / f64::from(1u32 << 24)
    };
    let mut text = "x,first,second,held,group,y\n".to_string();
    for i in 0..100 {
        let (x, held) = (next() * 10.0, next() * 10.0);
        let first = 0.6 * x + 5.0 * next();
        let second = 0.5 * first + 6.0 * next();
        let far = if i == 50 { 25.0 } else { 0.0 };
        let y = 0.5 * first + 0.02 * second + 0.3 * held + 5.0 * next() + far;
        text += &format!(
            "{x:.2},{first:.2},{second:.2},{held:.2},g{},{y:.2}\n",
            i % 3
        );
    }
    let data = load_built_in_csv("route.csv", text.as_bytes()).unwrap();
    let base = |more: Value| {
        let mut parts = json!({"analysis": "mediation", "outcome": "V6", "variables": ["V4", "V5"],
            "model": {"focal": "V1", "mediators": ["V2", "V3"], "serial": true}});
        for (key, value) in more.as_object().unwrap() {
            parts[key] = value.clone();
        }
        parts
    };
    let shaken = |more: Value, focal: Value, debated: Value| {
        let mut parts = base(more);
        parts["analysis"] = "shake".into();
        parts["shake"] =
            json!({"base": "mediation", "focal": focal, "debated": debated, "reason": "why"});
        run_analysis(&data, &request(&data, parts), &r)
    };
    let settings = [
        (json!({}), "percentile"),
        (json!({"details": {"corrected": true}}), "corrected"),
        (
            json!({"details": {"level": 90, "seed": 7}, "robust": true}),
            "percentile",
        ),
    ];
    let kinds = ["percentile", "corrected", "monte_carlo"];
    for (more, first) in &settings {
        let main = run_analysis(&data, &request(&data, base(more.clone())), &r).unwrap();
        // One route, the longest one, and all of them together stand in the main table as they stand here.
        for focal in [
            json!(["V1", "V2", "V6"]),
            json!(["V1", "V2", "V3", "V6"]),
            json!([]),
        ] {
            let result = shaken(more.clone(), focal.clone(), json!([])).unwrap();
            let route: Vec<&str> = focal
                .as_array()
                .unwrap()
                .iter()
                .map(|k| k.as_str().unwrap())
                .collect();
            let key = if route.is_empty() {
                "total_indirect".to_string()
            } else {
                route.join("|")
            };
            let row = rows(&main, "indirect")
                .iter()
                .position(|k| *k == key)
                .unwrap();
            assert_eq!(rows(&result, "shake")[0], format!("{first}|all"));
            for (own, its) in [
                ("estimate", "b"),
                ("ci_low", "boot_low"),
                ("ci_high", "boot_high"),
            ] {
                let [a, b] = [
                    cell(&result, "shake", 0, own),
                    cell(&main, "indirect", row, its),
                ]
                .map(Option::unwrap);
                assert!((a - b).abs() < 1e-10, "{key} {own}: {a} {b}");
            }
            // The kinds of interval are about one number, and no p is made up for it.
            let same = |i| cell(&result, "shake", i, "estimate");
            assert_eq!((same(0), same(1)), (same(1), same(2)));
            let columns: Vec<&str> = result.tables[0]
                .columns
                .iter()
                .map(|c| c.key.as_str())
                .collect();
            assert_eq!(columns, ["estimate", "ci_low", "ci_high", "n", "same"]);
            for (i, row) in ["total_effect", "direct_effect"].iter().enumerate() {
                assert_eq!(rows(&result, "shake_effects")[i], *row);
                for (own, its) in [("estimate", "b"), ("ci_low", "ci_low"), ("p", "p")] {
                    let [a, b] = [
                        cell(&result, "shake_effects", i, own),
                        cell(&main, "effects", i, its),
                    ]
                    .map(Option::unwrap);
                    assert!((a - b).abs() < 1e-10, "{row} {own}");
                }
            }
        }
    }
    // Every combination, in the fixed order.
    let all = shaken(json!({}), json!(["V1", "V2", "V6"]), json!(["V4", "V5"])).unwrap();
    let mut wanted = vec![];
    for set in ["", "|without|V4", "|without|V5", "|without|V4|V5"] {
        for people in ["all", "no_residual", "no_pull"] {
            wanted.extend(kinds.map(|kind| format!("{kind}|{people}{set}")));
        }
    }
    assert_eq!(rows(&all, "shake"), wanted);
    assert_eq!(all.shake.as_ref().unwrap().focal, ["x", "first", "y"]);
    // The same result: zero outside the interval, on the same side.
    let count =
        |i: usize| ["ci_low", "ci_high", "same"].map(|c| cell(&all, "shake", i, c).unwrap());
    for (i, name) in wanted.iter().enumerate() {
        let [low, high, same] = count(i);
        assert_eq!(same == 1.0, low > 0.0, "{name} {low} {high}");
    }
    // Nobody lost a sample here. Where one person alone makes up a group, many samples miss that person, and each way says so.
    let lost = |result: &DataAnalysisResult| -> Vec<(String, u32)> {
        let notes = result.notes.iter();
        notes
            .filter_map(|n| Some((n.code.strip_prefix("lost_in_")?, &n.detail.key)))
            .map(|(row, count)| (row.to_string(), count.parse().unwrap()))
            .collect()
    };
    assert!(lost(&all).is_empty());
    let alone = text.replace(",g0,", ",g1,").replacen(",g1,", ",g0,", 1);
    let alone = load_built_in_csv("alone.csv", alone.as_bytes()).unwrap();
    let ask = |more: Value| {
        let mut parts = base(json!({}));
        for (key, value) in more.as_object().unwrap() {
            parts[key] = value.clone();
        }
        run_analysis(&alone, &request(&alone, parts), &r).unwrap()
    };
    let main = ask(json!({}));
    let dropped = main.notes.iter().find(|n| n.code == "boot_dropped");
    let tried = ask(
        json!({"analysis": "shake", "shake": {"base": "mediation", "focal": [], "debated": ["V5"], "reason": "why"}}),
    );
    let counts = lost(&tried);
    assert!(dropped.is_some());
    assert_eq!(
        dropped.map(|n| n.detail.key.parse().unwrap()),
        counts.first().filter(|c| c.0 == "1").map(|c| c.1)
    );
    // Without that factor nothing is lost.
    let without = rows(&tried, "shake")
        .iter()
        .position(|k| k.contains("without"))
        .unwrap();
    assert!(counts
        .iter()
        .all(|c| c.0.parse::<usize>().unwrap() <= without));
    // Refused: a route that is not in the model, a factor that is not held, and a model with a moderator.
    for (focal, debated) in [
        (json!(["V1", "V4", "V6"]), json!([])),
        (json!(["V1", "V6"]), json!([])),
        (json!(["V2", "V3", "V6"]), json!([])),
        (json!([]), json!(["V2"])),
    ] {
        assert!(shaken(json!({}), focal, debated).is_err());
    }
    let moved = json!({"model": {"focal": "V1", "mediators": ["V2"], "moderator": "V3", "moderates": ["first"]}});
    assert!(shaken(moved, json!([]), json!([])).is_err());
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
