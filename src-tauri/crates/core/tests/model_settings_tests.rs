//! The settings behind a model: how sure its intervals are, their kind, the start of the drawing, the sides of
//! a test and the weighting. Without a choice every number stays what it was. Tests that need R are skipped without it.

use serde_json::{json, Value};
use std::path::PathBuf;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::CoreResult;

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    if found.is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

/// Nine items of three axes, each axis partly caused by the ones before it. Invented.
fn people() -> Dataset {
    let mut state = 23u32;
    let mut noise = || {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(state >> 8) / f64::from(1u32 << 24) - 0.5
    };
    let names: Vec<String> = (1..=9).map(|i| format!("item {i}")).collect();
    let mut text = names.join(",") + "\n";
    for _ in 0..90 {
        let first = 3.0 * noise();
        let second = 0.5 * first + 2.0 * noise();
        let third = 0.3 * first + 0.4 * second + 2.0 * noise();
        let row: Vec<String> = [first, second, third]
            .iter()
            .flat_map(|mood| [(); 3].map(|()| mood + 1.5 * noise()))
            .map(|v| format!("{v:.4}"))
            .collect();
        text += &(row.join(",") + "\n");
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn run(data: &Dataset, analysis: &str, details: &Value) -> CoreResult<DataAnalysisResult> {
    let axis = |name: &str, first: u8| {
        let items: Vec<String> = (first..first + 3).map(|i| format!("V{i}")).collect();
        json!({"name": name, "items": items})
    };
    let mut request = json!({"token": data.summary.token, "analysis": analysis, "variables": [], "details": details});
    match analysis {
        "mediation" => {
            request["outcome"] = json!("V7");
            request["model"] =
                json!({"focal": "V1", "mediators": ["V4"], "moderator": null, "serial": false});
        }
        "moderation" => {
            request["outcome"] = json!("V7");
            request["model"] =
                json!({"focal": "V1", "mediators": [], "moderator": "V4", "serial": false});
        }
        "descriptives" => request["variables"] = json!(["V1"]),
        // An axis made of the first two causes the third.
        "axes" => {
            request["analysis"] = json!("pls");
            request["structure"] = json!({"constructs": [axis("A", 1), axis("B", 4), axis("C", 7), {"name": "D", "items": [], "parts": [0, 1]}], "paths": [[3, 2]]});
        }
        _ => {
            request["structure"] = json!({"constructs": [axis("A", 1), axis("B", 4), axis("C", 7)], "paths": [[0, 1], [1, 2], [0, 2]]});
        }
    }
    let program = rscript().unwrap_or_else(|| "Rscript".into());
    run_analysis(data, &serde_json::from_value(request).unwrap(), &program)
}

fn cells(result: &DataAnalysisResult, id: &str, col: &str) -> Vec<f64> {
    let t = result.tables.iter().find(|t| t.id == id).unwrap();
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows.iter().filter_map(|r| r.cells[c]).collect()
}

const DRAWN: [(&str, &str, &str); 3] = [
    ("mediation", "indirect", "b"),
    ("pls", "pls_paths", "b"),
    ("sem", "sem_paths", "beta"),
];

#[test]
fn a_setting_that_cannot_be_is_refused() {
    let data = people();
    for wrong in [
        json!({"level": 80}),
        json!({"level": 100}),
        json!({"seed": 0}),
        json!({"seed": 3_000_000_000u32}),
    ] {
        assert!(run(&data, "mediation", &wrong).is_err(), "{wrong}");
    }
}

#[test]
fn a_result_keeps_only_the_settings_that_it_used() {
    if rscript().is_none() {
        return;
    }
    let data = people();
    let all =
        json!({"level": 90, "corrected": true, "seed": 5, "oneSided": true, "factorScheme": true});
    let kept = |analysis: &str, details: &Value| {
        serde_json::to_value(run(&data, analysis, details).unwrap()).unwrap()["details"].clone()
    };
    assert_eq!(kept("pls", &all), all);
    let drawn = json!({"level": 90, "corrected": true, "seed": 5});
    assert_eq!(kept("mediation", &all), drawn);
    assert_eq!(kept("sem", &all), drawn);
    assert_eq!(kept("moderation", &all), json!({"level": 90}));
    let nothing = kept("descriptives", &json!({}));
    assert_eq!(kept("descriptives", &all), nothing);
    assert_eq!(kept("mediation", &json!({"level": 95})), nothing);
}

#[test]
fn a_surer_interval_is_wider_and_holds_the_other() {
    if rscript().is_none() {
        return;
    }
    let data = people();
    let mut asked = DRAWN
        .map(|(a, t, b)| (a, t, b, "boot_low", "boot_high"))
        .to_vec();
    asked.push(("moderation", "coefficients", "b", "ci_low", "ci_high"));
    for (analysis, table, value, low, high) in asked {
        let [at90, at95, at99] = [json!({"level": 90}), json!({}), json!({"level": 99})]
            .map(|d| run(&data, analysis, &d).unwrap());
        assert_eq!(cells(&at90, table, value), cells(&at99, table, value));
        let ends = |r| (cells(r, table, low), cells(r, table, high));
        let (narrow, usual, wide) = (ends(&at90), ends(&at95), ends(&at99));
        assert!(!usual.0.is_empty());
        for i in 0..usual.0.len() {
            assert!(
                wide.0[i] < usual.0[i] && usual.0[i] < narrow.0[i],
                "{analysis}"
            );
            assert!(
                wide.1[i] > usual.1[i] && usual.1[i] > narrow.1[i],
                "{analysis}"
            );
        }
    }
}

#[test]
fn the_start_and_the_kind_move_the_ends_and_not_the_value() {
    if rscript().is_none() {
        return;
    }
    let data = people();
    for (analysis, table, value) in DRAWN {
        let [usual, named, other, corrected] = [
            json!({}),
            json!({"seed": 20_251_225}),
            json!({"seed": 7}),
            json!({"corrected": true}),
        ]
        .map(|d| run(&data, analysis, &d).unwrap());
        let low = |r| cells(r, table, "boot_low");
        let gap = |r| (low(&usual)[0] - low(r)[0]).abs();
        let width = cells(&usual, table, "boot_high")[0] - low(&usual)[0];
        assert_eq!(low(&usual), low(&named), "{analysis}");
        for changed in [&other, &corrected] {
            assert_eq!(cells(&usual, table, value), cells(changed, table, value));
            assert!(
                gap(changed) > 0.0 && gap(changed) < 0.15 * width,
                "{analysis}"
            );
        }
    }
}

#[test]
fn one_side_halves_p_and_takes_the_interval_of_90() {
    if rscript().is_none() {
        return;
    }
    let data = people();
    let [both, one, at90] = [json!({}), json!({"oneSided": true}), json!({"level": 90})]
        .map(|d| run(&data, "pls", &d).unwrap());
    for (p, half) in cells(&both, "pls_paths", "p")
        .iter()
        .zip(cells(&one, "pls_paths", "p"))
    {
        assert!((p / 2.0 - half).abs() <= 1e-12 * p);
    }
    for (a, b) in
        cells(&one, "pls_paths", "boot_low")
            .iter()
            .zip(cells(&at90, "pls_paths", "boot_low"))
    {
        assert!((a - b).abs() < 1e-12);
    }
}

/// The paths of plspm 0.5.2 for the same people, with `scheme = "path"` and `scheme = "factorial"`.
#[test]
fn both_ways_of_weighting_agree_with_plspm() {
    if rscript().is_none() {
        return;
    }
    let data = people();
    for (details, theirs) in [
        (json!({}), [0.253_452_333, 0.460_594_144, 0.586_899_830]),
        (
            json!({"factorScheme": true}),
            [0.253_469_563, 0.460_562_029, 0.586_899_507],
        ),
    ] {
        let mut ours = cells(&run(&data, "pls", &details).unwrap(), "pls_paths", "b");
        ours.sort_by(f64::total_cmp);
        assert!(
            ours.iter().zip(theirs).all(|(a, b)| (a - b).abs() < 1e-7),
            "{ours:?}"
        );
    }
}

/// The parts of an axis have tables of their own, which follow the same settings.
#[test]
fn the_parts_of_an_axis_follow_the_settings_too() {
    if rscript().is_none() {
        return;
    }
    let data = people();
    let [usual, wide, one, corrected] = [
        json!({}),
        json!({"level": 99}),
        json!({"oneSided": true}),
        json!({"corrected": true}),
    ]
    .map(|d| run(&data, "axes", &d).unwrap());
    for (id, axis) in [("pls_loadings", "L1"), ("pls_item_weights", "L2")] {
        let cells = |r: &DataAnalysisResult, col: &str| -> Vec<f64> {
            let t = (r.tables.iter())
                .find(|t| t.id == id && t.subject.as_ref().is_some_and(|s| s.key == axis))
                .unwrap();
            let c = t.columns.iter().position(|c| c.key == col).unwrap();
            t.rows.iter().filter_map(|r| r.cells[c]).collect()
        };
        let low = |r| cells(r, "boot_low")[0];
        assert!(low(&wide) < low(&usual) && low(&usual) < low(&one), "{id}");
        assert!(low(&corrected) != low(&usual), "{id}");
        let halves = cells(&usual, "p");
        for (a, b) in halves.iter().zip(cells(&one, "p")) {
            assert!((a / 2.0 - b).abs() <= 1e-12 * a, "{id}");
        }
    }
}
