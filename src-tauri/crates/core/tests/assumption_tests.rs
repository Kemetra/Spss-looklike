//! What a test takes for granted, and whether the result says so when the answers do not keep to it.
//! Every warning has a file that needs it and one that does not. Tests that need R are skipped without it.

use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::data_check::check;
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    if found.is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

/// Numbers around zero, spread like a bell, that are the same in every run.
struct Bell(u32);
impl Bell {
    fn next(&mut self) -> f64 {
        let mut one = || {
            self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            f64::from(self.0 >> 8) / f64::from(1u32 << 24)
        };
        (0..12).map(|_| one()).sum::<f64>() - 6.0
    }
}

/// A file with the columns V1, V2 and so on.
fn file(names: &str, people: usize, row: impl FnMut(usize, &mut Bell) -> Vec<f64>) -> Dataset {
    file_from(7, names, people, row)
}

fn file_from(
    start: u32,
    names: &str,
    people: usize,
    mut row: impl FnMut(usize, &mut Bell) -> Vec<f64>,
) -> Dataset {
    let mut bell = Bell(start);
    let mut text = format!("{names}\n");
    for i in 0..people {
        let cells: Vec<String> = row(i, &mut bell).iter().map(f64::to_string).collect();
        text += &format!("{}\n", cells.join(","));
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn run(data: &Dataset, r: &Path, mut parts: Value) -> DataAnalysisResult {
    parts["token"] = data.summary.token.clone().into();
    let request: DataAnalysisRequest = serde_json::from_value(parts).unwrap();
    run_analysis(data, &request, r).unwrap()
}

fn notes(result: &DataAnalysisResult, code: &str) -> Vec<String> {
    (result.notes.iter())
        .filter(|n| n.code == code)
        .map(|n| n.detail.key.clone())
        .collect()
}

#[test]
fn a_regression_says_when_the_spread_is_uneven() {
    let Some(r) = rscript() else { return };
    let with = |uneven: bool| {
        file("y,x,z", 150, |_, bell| {
            let (x, z, e) = (bell.next(), bell.next(), bell.next());
            vec![if uneven { e * x.abs() } else { e }, x, z]
        })
    };
    let ask = json!({"analysis": "regression", "outcome": "V1", "variables": ["V2", "V3"]});
    let steps = json!({"analysis": "blocks", "outcome": "V1", "variables": ["V2", "V3"], "more": {"steps": [1, 2]}});
    let uneven = with(true);
    assert_eq!(
        notes(&run(&uneven, &r, ask.clone()), "uneven_spread"),
        ["V2"]
    );
    assert_eq!(
        notes(&run(&uneven, &r, steps.clone()), "uneven_spread"),
        ["V2"]
    );
    let mut robust = ask.clone();
    robust["robust"] = true.into();
    assert!(notes(&run(&uneven, &r, robust), "uneven_spread").is_empty());
    let even = with(false);
    for parts in [ask, steps] {
        let result = run(&even, &r, parts);
        assert!(notes(&result, "uneven_spread").is_empty());
        assert!(notes(&result, "bent_relation").is_empty());
    }
}

#[test]
fn a_bent_relationship_is_pointed_out() {
    let Some(r) = rscript() else { return };
    let data = file("x,bent,straight", 120, |_, bell| {
        let x = bell.next();
        vec![x, x * x + 0.5 * bell.next(), x + 0.5 * bell.next()]
    });
    for method in ["pearson", "spearman", "kendall"] {
        let pairs = |other: &str| {
            let parts =
                json!({"analysis": "correlation", "variables": ["V1", other], "method": method});
            notes(&run(&data, &r, parts), "bent_pair")
        };
        assert_eq!(pairs("V2"), ["V1|V2"], "{method}");
        assert!(pairs("V3").is_empty(), "{method}");
    }
    let regression = |outcome: &str| {
        let parts = json!({"analysis": "regression", "outcome": outcome, "variables": ["V1"]});
        notes(&run(&data, &r, parts), "bent_relation")
    };
    assert_eq!(regression("V2"), ["V1"]);
    assert!(regression("V3").is_empty());
}

/// A test at 5% misses the curve in about one file of twenty, so five files are asked.
#[test]
fn a_curve_that_looks_like_an_interaction_is_told_from_a_real_one() {
    let Some(r) = rscript() else { return };
    let ask = json!({"analysis": "moderation", "outcome": "V1", "variables": [],
        "model": {"focal": "V2", "mediators": [], "moderator": "V3", "serial": false}});
    let told = |real: bool| {
        let warned = (1..=5).filter(|skip| {
            let data = file("y,x,w", 200, |i, bell| {
                // Every file starts at another place in the same row of numbers.
                for _ in 0..if i == 0 { 1000 * skip } else { 0 } {
                    bell.next();
                }
                let x = bell.next();
                let w = 0.8 * x + 0.6 * bell.next();
                let what = if real { x * w } else { x * x };
                vec![what + 0.5 * bell.next(), x, w]
            });
            notes(&run(&data, &r, ask.clone()), "curve_or_interaction") == ["V2|V3"]
        });
        warned.count()
    };
    assert!(told(false) >= 4);
    assert_eq!(told(true), 0);
}

#[test]
fn groups_that_share_no_values_of_a_held_column_are_pointed_out() {
    let Some(r) = rscript() else { return };
    let with = |apart: f64| {
        file("y,group,age", 120, |i, bell| {
            let group = (i % 2) as f64;
            let age = 40.0 + 5.0 * (bell.next() + apart * group);
            vec![0.1 * age + bell.next(), group + 1.0, age]
        })
    };
    let ask = json!({"analysis": "factorial", "outcome": "V1", "group": "V2", "variables": ["V3"]});
    assert_eq!(
        notes(&run(&with(3.0), &r, ask.clone()), "groups_apart"),
        ["V3"]
    );
    assert!(notes(&run(&with(0.5), &r, ask), "groups_apart").is_empty());
}

/// Four of five people answered 4, so the middle half of the answers has no width.
fn with_a_slip(slip: f64) -> Dataset {
    file("answer,score", 100, |i, bell| {
        let answer = if i == 42 {
            slip
        } else if i % 5 == 0 {
            3.0 + (i % 3) as f64
        } else {
            4.0
        };
        vec![answer, 50.0 + 9.0 * bell.next()]
    })
}

#[test]
fn a_slip_of_the_hand_shows_where_most_answers_are_equal() {
    let far = |data: &Dataset| {
        let found = serde_json::to_value(check(data)).unwrap();
        found.to_string().contains("\"far\"")
    };
    assert!(far(&with_a_slip(44.0)));
    assert!(!far(&with_a_slip(5.0)));
    let Some(r) = rscript() else { return };
    let ask = json!({"analysis": "correlation", "variables": ["V1", "V2"], "method": "pearson"});
    assert_eq!(
        notes(&run(&with_a_slip(44.0), &r, ask.clone()), "far_value"),
        ["V1|V1=44"]
    );
    assert!(notes(&run(&with_a_slip(5.0), &r, ask), "far_value").is_empty());
}

/// Everything that a result says against its own model.
fn doubts(result: &DataAnalysisResult) -> Vec<String> {
    const DOUBTS: [&str; 7] = [
        "one_person_turns",
        "one_person_pulls",
        "uneven_spread",
        "uneven_arrow",
        "bent_relation",
        "bent_arrow",
        "curve_or_interaction",
    ];
    (result.notes.iter())
        .filter(|n| DOUBTS.contains(&n.code.as_str()))
        .map(|n| format!("{} {}", n.code, n.detail.key))
        .collect()
}

fn slope(result: &DataAnalysisResult, table: &str, row: &str) -> f64 {
    let t = result.tables.iter().find(|t| t.id == table).unwrap();
    let b = t.columns.iter().position(|c| c.key == "b").unwrap();
    let r = t.rows.iter().find(|r| r.label.key == row).unwrap();
    serde_json::to_value(&r.cells[b]).unwrap().as_f64().unwrap()
}

fn mediation() -> Value {
    json!({"analysis": "mediation", "outcome": "V1", "variables": [],
        "model": {"focal": "V2", "mediators": ["V3"], "moderator": null, "serial": false}})
}

#[test]
fn a_mediation_says_which_arrow_has_uneven_errors() {
    let Some(r) = rscript() else { return };
    // Whoever is far from the middle of the factor is guessed worse, in the arrow to the mediator alone.
    let with = |uneven: bool| {
        file("y,x,m", 200, |_, bell| {
            let (x, e) = (bell.next(), bell.next());
            let m = 0.5 * x + if uneven { e * x.abs() } else { e };
            vec![0.4 * m + 0.3 * x + bell.next(), x, m]
        })
    };
    let uneven = run(&with(true), &r, mediation());
    assert_eq!(doubts(&uneven), ["uneven_arrow V3|V2"]);
    assert_eq!(notes(&uneven, "looked_at"), ["spread", "bends", "person"]);
    let mut robust = mediation();
    robust["robust"] = true.into();
    let robust = run(&with(true), &r, robust);
    assert!(doubts(&robust).is_empty());
    // These errors need no even spread, so nothing is said about one.
    assert_eq!(notes(&robust, "looked_at"), ["bends", "person"]);
    assert!(doubts(&run(&with(false), &r, mediation())).is_empty());
}

#[test]
fn a_mediation_says_which_arrow_is_bent() {
    let Some(r) = rscript() else { return };
    let data = file("y,x,m", 200, |_, bell| {
        let x = bell.next();
        let m = 0.5 * x + 0.6 * x * x + bell.next();
        vec![0.5 * m + bell.next(), x, m]
    });
    let bent = notes(&run(&data, &r, mediation()), "bent_arrow");
    assert_eq!(bent, ["V3|V2"]);
}

/// 150 people whose chance grows with x, and in the second file the last of them stands far out on the wrong side.
fn yes_or_no(far: Option<f64>) -> Dataset {
    file("yes,x", 150, |i, bell| {
        let (x, e) = (bell.next(), 1.8 * bell.next());
        match far {
            Some(x) if i == 149 => vec![0.0, x],
            _ => vec![f64::from(u8::from(0.8 * x + e > 0.0)), x],
        }
    })
}

#[test]
fn a_logistic_regression_says_when_one_person_decides() {
    let Some(r) = rscript() else { return };
    let ask = json!({"analysis": "logistic", "outcome": "V1", "event": 1, "variables": ["V2"]});
    let good = run(&yes_or_no(None), &r, ask.clone());
    assert!(doubts(&good).is_empty());
    assert_eq!(notes(&good, "looked_at"), ["person", "bends"]);
    let pulled = run(&yes_or_no(Some(9.0)), &r, ask);
    let said = doubts(&pulled);
    assert_eq!(said.len(), 1, "{said:?}");
    assert!(said[0].starts_with("one_person_") && said[0].ends_with(" V2"));
    // The person stays, and the number is the one of everybody.
    assert_eq!(pulled.rows_used, 150);
    let b = |result| slope(result, "logit_coefficients", "V2");
    assert!(b(&pulled) < 0.6 * b(&good));
}

#[test]
fn one_person_who_turns_the_answer_is_told_from_one_who_only_pulls() {
    let Some(r) = rscript() else { return };
    // Nothing is there, until one person stands far out in both; or something is there and one person bends it down.
    let with = |real: f64, far: [f64; 2]| {
        file("y,x,z", 100, |i, bell| {
            let (x, z, e) = (bell.next(), bell.next(), bell.next());
            if i == 99 {
                vec![far[0], far[1], 0.0]
            } else {
                vec![real * x + e, x, z]
            }
        })
    };
    let ask = json!({"analysis": "regression", "outcome": "V1", "variables": ["V2", "V3"]});
    let steps = json!({"analysis": "blocks", "outcome": "V1", "variables": ["V2", "V3"], "more": {"steps": [1, 2]}});
    for parts in [ask, steps] {
        let of = |data: Dataset| doubts(&run(&data, &r, parts.clone()));
        assert_eq!(of(with(0.0, [9.0, 9.0])), ["one_person_turns V2"]);
        assert_eq!(of(with(1.0, [0.0, 7.0])), ["one_person_pulls V2"]);
        // Far out, but on the line of the others.
        assert!(of(with(1.0, [7.0, 7.0])).is_empty());
    }
    let mut data = mediation();
    data["model"]["mediators"] = json!(["V3"]);
    let told = doubts(&run(&with(0.0, [9.0, 9.0]), &r, data));
    // The relationship with the result is one arrow, whether the mediator is held or not.
    assert_eq!(told, ["one_person_turns V1|V2"]);
}

/// Whoever is alone in a group decides the number of that group.
#[test]
fn a_group_of_one_person_is_named() {
    let Some(r) = rscript() else { return };
    let data = file("y,city", 90, |i, bell| {
        let city = if i == 89 { 3 } else { 1 + i % 2 };
        vec![bell.next(), city as f64]
    });
    let ask = json!({"analysis": "regression", "outcome": "V1", "variables": ["V2"], "categories": ["V2"]});
    let result = run(&data, &r, ask);
    assert_eq!(notes(&result, "one_person_pulls"), ["V2|V2=3"]);
    let note = result.notes.iter().find(|n| n.code == "one_person_pulls");
    assert_eq!(note.unwrap().detail.names, ["city", "3"]);
}

/// The result as a yes or no, as one of three steps, as one of three choices and as a count.
fn four_models() -> [(&'static str, Value); 4] {
    let many = |task: &str| json!({"analysis": "many_answers", "outcome": "V2", "variables": ["V4"], "more": {"task": task, "order": [1, 2, 3]}});
    [
        (
            "logistic",
            json!({"analysis": "logistic", "outcome": "V1", "event": 1, "variables": ["V4"]}),
        ),
        ("ordered", many("ordered")),
        ("unordered", many("unordered")),
        (
            "counts",
            json!({"analysis": "counts", "outcome": "V3", "variables": ["V4"], "further": {"others": []}}),
        ),
    ]
}

/// `level(x)` is what x does to all four. The last person can stand anywhere.
fn four_results(start: u32, level: impl Fn(f64) -> f64, last: Option<[f64; 4]>) -> Dataset {
    file_from(start, "yes,step,times,x", 200, |i, bell| {
        let x = bell.next();
        let at = level(x) + 1.8 * bell.next();
        let step = 1 + u8::from(at > -0.8) + u8::from(at > 0.8);
        let times = (0.5 * level(x) + 1.0 + 0.4 * bell.next()).exp().round();
        match last {
            Some(cells) if i == 199 => cells.to_vec(),
            _ => vec![
                f64::from(u8::from(at > 0.0)),
                f64::from(step),
                times.min(60.0),
                x,
            ],
        }
    })
}

#[test]
fn the_models_of_answers_and_counts_warn_of_one_person_and_of_a_curve() {
    let Some(r) = rscript() else { return };
    let one = four_results(7, |x| 0.8 * x, Some([0.0, 1.0, 0.0, 20.0]));
    let bent = four_results(7, |x| 1.2 * x * x - 1.2, None);
    for (name, parts) in four_models() {
        let said = doubts(&run(&one, &r, parts.clone()));
        assert_eq!(said.len(), 1, "{name}: {said:?}");
        assert!(said[0].starts_with("one_person_"), "{name}: {said:?}");
        let said = notes(&run(&bent, &r, parts), "bent_relation");
        assert_eq!(said, ["V4"], "{name}");
    }
}

#[test]
fn good_answers_get_no_warning() {
    let Some(r) = rscript() else { return };
    for start in [7, 11, 2026] {
        let data = four_results(start, |x| 0.8 * x, None);
        for (name, parts) in four_models() {
            let result = run(&data, &r, parts);
            assert!(doubts(&result).is_empty(), "{name}, {start}");
            assert_eq!(notes(&result, "looked_at"), ["person", "bends"], "{name}");
        }
        let data = file_from(start, "y,x,m,w", 200, |_, bell| {
            let (x, w) = (bell.next(), bell.next());
            let m = 0.5 * x + 0.3 * x * w + bell.next();
            vec![0.4 * m + 0.3 * x + bell.next(), x, m, w]
        });
        let changing = json!({"analysis": "mediation", "outcome": "V1", "variables": [],
            "model": {"focal": "V2", "mediators": ["V3"], "moderator": "V4", "moderates": ["first"], "serial": false}});
        for parts in [mediation(), changing] {
            let result = run(&data, &r, parts);
            assert!(doubts(&result).is_empty(), "{start}: {:?}", doubts(&result));
        }
    }
}

#[test]
fn too_few_people_to_look_is_said_too() {
    let Some(r) = rscript() else { return };
    let data = file("yes,x", 18, |i, bell| {
        vec![f64::from(u8::from(i % 2 == 0)), bell.next()]
    });
    let ask = json!({"analysis": "logistic", "outcome": "V1", "event": 1, "variables": ["V2"]});
    let result = run(&data, &r, ask);
    assert_eq!(notes(&result, "looked_at"), ["person"]);
    assert_eq!(notes(&result, "not_looked_at"), ["bends"]);
}
