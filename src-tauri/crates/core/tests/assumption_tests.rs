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
    const DOUBTS: [&str; 9] = [
        "one_person_group",
        "one_person_holds",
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

fn cell(result: &DataAnalysisResult, table: &str, row: &str, column: &str) -> f64 {
    let table = result.tables.iter().find(|t| t.id == table).unwrap();
    let at = table.columns.iter().position(|c| c.key == column).unwrap();
    let row = table.rows.iter().find(|r| r.label.key == row).unwrap();
    row.cells[at].unwrap()
}

fn slope(result: &DataAnalysisResult, table: &str, row: &str) -> f64 {
    let t = result.tables.iter().find(|t| t.id == table).unwrap();
    let b = t.columns.iter().position(|c| c.key == "b").unwrap();
    let r = t.rows.iter().find(|r| r.label.key == row).unwrap();
    r.cells[b].unwrap()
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
    assert_eq!(notes(&good, "looked_at"), ["bends", "person"]);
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
        // Usual in the factors, and far out in the result alone.
        assert_eq!(of(with(0.0, [-12.0, 2.0])), ["one_person_turns V2"]);
        // Far out, but on the line of the others.
        assert!(of(with(1.0, [7.0, 7.0])).is_empty());
    }
    let mut data = mediation();
    data["model"]["mediators"] = json!(["V3"]);
    let told = doubts(&run(&with(0.0, [9.0, 9.0]), &r, data));
    // The relationship with the result is one arrow, whether the mediator is held or not.
    assert_eq!(told, ["one_person_turns V1|V2"]);
}

/// The doubts about one person alone.
fn about_one(result: &DataAnalysisResult) -> Vec<String> {
    let all = doubts(result);
    (all.into_iter().filter(|d| d.starts_with("one_person"))).collect()
}

fn with_city(robust: bool) -> Value {
    json!({"analysis": "regression", "outcome": "V1", "variables": ["V2", "V3"], "categories": ["V2"], "robust": robust})
}

/// Whoever is alone in a group is the whole number of that group. Naming the group would tell their answer.
#[test]
fn a_group_of_one_person_is_told_without_naming_it() {
    let Some(r) = rscript() else { return };
    let with = |start: u32, small: usize| {
        file_from(start, "y,city,x", 90, |i, bell| {
            let city = if i >= 90 - small { 3 } else { 1 + i % 2 };
            vec![bell.next(), city as f64, bell.next()]
        })
    };
    let result = run(&with(7, 1), &r, with_city(false));
    assert_eq!(doubts(&result), ["one_person_group V2"]);
    let note = result.notes.iter().find(|n| n.code == "one_person_group");
    assert_eq!(note.unwrap().detail.names, ["city"]);
    // Everybody in a small group weighs much in its number. That alone makes nobody far out.
    for (start, small) in [(15, 2), (42, 3)] {
        for robust in [false, true] {
            let result = run(&with(start, small), &r, with_city(robust));
            assert!(doubts(&result).is_empty(), "{small}: {:?}", doubts(&result));
            assert!(notes(&result, "looked_at").contains(&"person".to_string()));
        }
    }
}

/// HC3 has no error for a group of one, and by chance hardly any for some groups of two. Somebody who is far out in a small group
/// is not blamed for that.
#[test]
fn errors_of_a_small_group_are_not_blamed_on_one_person() {
    let Some(r) = rscript() else { return };
    let of = |start: u32, small: usize| {
        let data = file_from(start, "y,city,x", 90, |i, bell| {
            let (e, x) = (bell.next(), bell.next());
            let city = if i >= 90 - small { 3 } else { 1 + i % 2 };
            match i {
                89 => vec![-2.0, 3.0, 4.5],
                _ => vec![0.25 * x + e, city as f64, x],
            }
        });
        about_one(&run(&data, &r, with_city(true)))
    };
    assert_eq!(of(3, 2), ["one_person_turns V2"]);
    assert!(of(5, 3).is_empty(), "{:?}", of(5, 3));
}

/// 40 people and a weak relationship: someone always weighs more than others, and p is often near .05.
#[test]
fn whoever_weighs_most_by_luck_is_not_blamed() {
    let Some(r) = rscript() else { return };
    let ask = json!({"analysis": "regression", "outcome": "V1", "variables": ["V2", "V3"]});
    for start in [80, 81, 85, 97] {
        let data = file_from(start, "y,x,z", 40, |_, bell| {
            let (x, z, e) = (bell.next(), bell.next(), bell.next());
            vec![0.35 * x + e, x, z]
        });
        let said = about_one(&run(&data, &r, ask.clone()));
        assert!(said.is_empty(), "{start}: {said:?}");
    }
}

/// With HC3 it is the HC3 error that has to turn, and not the usual one.
#[test]
fn one_person_is_judged_by_the_errors_that_were_asked_for() {
    let Some(r) = rscript() else { return };
    let mut said = Vec::new();
    for robust in [false, true] {
        let data = file_from(9, "y,x,z", 60, |i, bell| {
            let (x, z, e) = (bell.next(), bell.next(), bell.next());
            let (x, e) = if i == 59 { (5.0, 2.0 * e) } else { (x, e) };
            vec![0.3 * x + e, x, z]
        });
        let ask = json!({"analysis": "regression", "outcome": "V1", "variables": ["V2", "V3"], "robust": robust});
        said.push(doubts(&run(&data, &r, ask)));
    }
    assert_eq!(said, [vec!["one_person_turns V2".to_string()], vec![]]);
}

#[test]
fn a_moderation_and_a_question_warn_like_a_regression() {
    let Some(r) = rscript() else { return };
    let with = |bent: bool, far: bool| {
        file("y,x,w", 150, |i, bell| {
            let (x, w, e) = (bell.next(), bell.next(), bell.next());
            match i {
                149 if far => vec![9.0, 9.0, 0.0],
                _ => vec![if bent { x * x + e } else { e }, x, w],
            }
        })
    };
    let moderation = json!({"analysis": "moderation", "outcome": "V1", "variables": [],
        "model": {"focal": "V2", "mediators": [], "moderator": "V3", "serial": false}});
    let question = json!({"analysis": "ask", "outcome": "V1", "variables": ["V2", "V3"],
        "question": {"factor": "V2", "from": 0, "to": 1}});
    for parts in [moderation, question] {
        let of = |data: Dataset| doubts(&run(&data, &r, parts.clone()));
        assert!(of(with(false, false)).is_empty());
        // Around a line that should be a curve, the errors look uneven as well.
        let bent = of(with(true, false));
        assert!(bent.contains(&"bent_relation V2".to_string()), "{bent:?}");
        assert!(!bent.concat().contains("one_person"), "{bent:?}");
        assert_eq!(of(with(false, true)), ["one_person_turns V2"]);
    }
}

/// With the mediator held the errors are even. Without it, its uneven errors reach the result.
#[test]
fn the_whole_relationship_of_a_mediation_is_looked_at_too() {
    let Some(r) = rscript() else { return };
    let data = file("y,x,m", 200, |_, bell| {
        let (x, e) = (bell.next(), bell.next());
        let m = 0.5 * x + e * x.abs();
        vec![2.0 * m + 0.3 * x + bell.next(), x, m]
    });
    let both = ["uneven_arrow V3|V2", "uneven_arrow V1|V2"];
    assert_eq!(doubts(&run(&data, &r, mediation())), both);
    // Uneven with the mediator and without it: the arrow is named once.
    let data = file("y,x,m", 200, |_, bell| {
        let (x, e) = (bell.next(), bell.next());
        vec![e * x.abs(), x, 0.5 * x + bell.next()]
    });
    let said = doubts(&run(&data, &r, mediation()));
    assert_eq!(said, ["uneven_arrow V1|V2"]);
}

#[test]
fn a_mediation_that_changes_warns_once_for_each_arrow() {
    let Some(r) = rscript() else { return };
    let parts = json!({"analysis": "mediation", "outcome": "V1", "variables": [],
        "model": {"focal": "V2", "mediators": ["V3", "V4"], "moderator": "V5", "moderates": ["first"], "serial": false}});
    // The first mediator is bent by the factor, which goes together with what should change the arrow.
    let bent = file("y,x,m,k,w", 250, |_, bell| {
        let x = bell.next();
        let w = 0.8 * x + 0.6 * bell.next();
        let m = x * x + 0.7 * bell.next();
        let k = 0.4 * x + bell.next();
        vec![0.4 * m + 0.4 * k + bell.next(), x, m, k, w]
    });
    let said = doubts(&run(&bent, &r, parts.clone()));
    assert!(said.contains(&"curve_or_interaction V3|V2|V5".to_string()));
    assert!(said.contains(&"bent_arrow V3|V2".to_string()), "{said:?}");
    assert!(said.iter().all(|s| s.contains(" V3|")), "{said:?}");
    let mut once = said.clone();
    once.sort();
    once.dedup();
    assert_eq!(once.len(), said.len(), "{said:?}");
    let one = file("y,x,m,k,w", 250, |i, bell| {
        let (x, w) = (bell.next(), bell.next());
        let (m, k) = (0.5 * x + bell.next(), bell.next());
        let far = i == 249;
        let k = if far { 9.0 } else { k };
        vec![
            0.4 * m + bell.next(),
            if far { 9.0 } else { x },
            if far { 4.5 } else { m },
            k,
            w,
        ]
    });
    let said = doubts(&run(&one, &r, parts));
    assert!(said.contains(&"one_person_turns V4|V2".to_string()));
    assert!(said.iter().all(|s| s.contains(" V4|V2")), "{said:?}");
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
            assert_eq!(notes(&result, "looked_at"), ["bends", "person"], "{name}");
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

/// Everybody above the middle says yes and everybody below it no, but for one, who is not far out at all.
#[test]
fn one_person_between_the_model_and_no_answer_is_told() {
    let Some(r) = rscript() else { return };
    let with = |others: usize| {
        file("yes,x", 100, |i, _| {
            let x = (i as f64 - 49.5) / 25.0;
            let yes = x > 0.0 || (30..30 + others).contains(&i);
            vec![f64::from(u8::from(yes)), x]
        })
    };
    let ask = json!({"analysis": "logistic", "outcome": "V1", "event": 1, "variables": ["V2"]});
    let of = |others| doubts(&run(&with(others), &r, ask.clone()));
    assert_eq!(of(1), ["one_person_holds V2"]);
    assert!(of(4).is_empty(), "{:?}", of(4));
}

fn steps(task: &str, answers: usize) -> Value {
    let order: Vec<usize> = (1..=answers).collect();
    json!({"analysis": "many_answers", "outcome": "V1", "variables": ["V2"], "more": {"task": task, "order": order}})
}

/// The only one with the lowest answer stands where the curve is looked for. Without them there is no such answer.
#[test]
fn a_check_never_takes_the_result_away() {
    let Some(r) = rscript() else { return };
    let data = file("step,x", 80, |i, bell| {
        let x = bell.next();
        let at = 1.3 * (1.0 - x * x) + 1.5 * bell.next();
        let step = 2 + u8::from(at > -1.0) + u8::from(at > 1.0);
        if i == 79 {
            vec![1.0, 4.0]
        } else {
            vec![f64::from(step), x]
        }
    });
    let result = run(&data, &r, steps("ordered", 4));
    assert!(slope(&result, "ordered_coefficients", "V2").is_finite());
    let told = [
        notes(&result, "bent_relation"),
        notes(&result, "not_looked_at"),
    ]
    .concat();
    assert_eq!(told, ["bends"]);
}

/// Without the only one who gave some answer it is another model, and not a weaker one.
#[test]
fn the_only_one_with_an_answer_is_not_blamed_for_the_model() {
    let Some(r) = rscript() else { return };
    // Where this person stands: far out for the ordered answers, and among the others for the choices.
    for (task, at) in [("ordered", 3.0), ("unordered", 1.4)] {
        let data = file("step,x", 100, |i, bell| {
            let x = bell.next();
            let step = 1 + u8::from(0.6 * x + 1.8 * bell.next() > 0.0);
            if i == 99 {
                vec![3.0, at]
            } else {
                vec![f64::from(step), x]
            }
        });
        let result = run(&data, &r, steps(task, 3));
        assert!(doubts(&result).is_empty(), "{task}: {:?}", doubts(&result));
        assert!(notes(&result, "looked_at").contains(&"person".to_string()));
    }
}

/// A choice among three has two numbers for each factor, so its curve has two as well and has to be clearer.
#[test]
fn a_curve_of_choices_is_judged_by_all_its_numbers() {
    let Some(r) = rscript() else { return };
    for start in [1, 5, 19, 22] {
        let data = file_from(start, "step,x", 120, |_, bell| {
            let x = bell.next();
            let at = 0.3 * x * x - 0.3 + 1.8 * bell.next();
            let step = 1 + u8::from(at > -0.8) + u8::from(at > 0.8);
            vec![f64::from(step), x]
        });
        let said = doubts(&run(&data, &r, steps("unordered", 3)));
        assert!(said.is_empty(), "{start}: {said:?}");
    }
}

/// Counts of people who were watched for a different time. The time grows and bends with the factor, and the rate only
/// grows. The last person stands far out, with twice the count that is expected, which can be chance.
#[test]
fn counts_are_checked_with_the_time_they_were_counted_in() {
    let Some(r) = rscript() else { return };
    let data = file("times,x,months", 150, |i, bell| {
        let (x, e) = (bell.next(), bell.next());
        if i == 149 {
            return vec![36.0, 4.5, 1.0];
        }
        let months = (0.4 * x + 0.4 * x * x).exp();
        let rate = 3.0 * (0.4 * x + 0.3 * e).exp();
        vec![(rate * months).round(), x, months]
    });
    let ask = json!({"analysis": "counts", "outcome": "V1", "variables": ["V2"], "further": {"others": ["V3"]}});
    let result = run(&data, &r, ask);
    assert!(doubts(&result).is_empty(), "{:?}", doubts(&result));
    assert_eq!(notes(&result, "looked_at"), ["bends", "person"]);
}

/// One person far out makes neither a curve nor an uneven spread of everybody.
#[test]
fn one_person_far_out_is_not_taken_for_everybody() {
    let Some(r) = rscript() else { return };
    let ask = json!({"analysis": "regression", "outcome": "V1", "variables": ["V2"]});
    let with = |y: f64, x: f64| {
        file("y,x", 120, |i, bell| {
            let (a, e) = (bell.next(), bell.next());
            if i == 119 {
                vec![y, x]
            } else {
                vec![a + e, a]
            }
        })
    };
    for (y, x) in [(-9.0, 5.0), (30.0, 6.0)] {
        let said = doubts(&run(&with(y, x), &r, ask.clone()));
        assert!(!said.is_empty(), "{y}, {x}");
        assert!(
            said.iter().all(|s| s.starts_with("one_person_")),
            "{said:?}"
        );
    }
}

/// Two people share a group, or only one has any amount. Nobody is alone in a group, and still one of them holds a number.
#[test]
fn a_group_of_two_is_not_called_a_group_of_one() {
    let Some(r) = rscript() else { return };
    let two = file("y,x,city", 90, |i, bell| {
        let city = if i >= 88 { 3 } else { 1 + i % 2 };
        vec![bell.next(), bell.next(), city as f64]
    });
    let moderation = json!({"analysis": "moderation", "outcome": "V1", "variables": [], "categories": ["V3"],
        "model": {"focal": "V2", "mediators": [], "moderator": "V3", "serial": false}});
    assert_eq!(
        about_one(&run(&two, &r, moderation)),
        ["one_person_holds V3", "one_person_holds V2|V3"]
    );
    let amount = file("y,x,income", 90, |i, bell| {
        vec![bell.next(), bell.next(), if i == 89 { 50.0 } else { 0.0 }]
    });
    let regression = json!({"analysis": "regression", "outcome": "V1", "variables": ["V2", "V3"]});
    assert_eq!(
        about_one(&run(&amount, &r, regression)),
        ["one_person_holds V3"]
    );
}

/// Everybody in the small city but one gave the same answer. The other factor moves more without that one, but it is the
/// city that then has no number.
#[test]
fn the_factor_that_one_person_holds_is_the_right_one() {
    let Some(r) = rscript() else { return };
    let data = file_from(50, "yes,city,income", 60, |i, bell| {
        let (_, x, e) = (bell.next(), bell.next(), bell.next());
        let city = if i >= 55 { 3 } else { 1 + (i + 1) % 2 };
        vec![f64::from(u8::from(e > 0.0)), city as f64, x.exp()]
    });
    let ask = json!({"analysis": "logistic", "outcome": "V1", "event": 1, "variables": ["V2", "V3"], "categories": ["V2"]});
    assert_eq!(about_one(&run(&data, &r, ask)), ["one_person_holds V2"]);
}

/// The first factor is a group, so the term that changes its arrow has the group in its name too.
#[test]
fn a_changed_arrow_of_a_group_is_named_in_full() {
    let Some(r) = rscript() else { return };
    let data = file_from(1, "y,group,m,w", 200, |i, bell| {
        let (w, a, e) = (bell.next(), bell.next(), bell.next());
        let second = i % 2 == 0;
        let wide = if second { 1.2 * w.abs() } else { 0.0 };
        let m = 0.4 * w + a * (1.0 + wide);
        vec![0.4 * m + e, f64::from(1 + u8::from(second)), m, w]
    });
    let ask = json!({"analysis": "mediation", "outcome": "V1", "variables": [], "categories": ["V2"],
        "model": {"focal": "V2", "mediators": ["V3"], "moderator": "V4", "moderates": ["first"], "serial": false}});
    assert_eq!(doubts(&run(&data, &r, ask)), ["uneven_arrow V3|V2|V4"]);
}

/// The last person is not far out, but the others make their answer all but impossible.
#[test]
fn an_answer_that_hardly_comes_up_counts_too() {
    let Some(r) = rscript() else { return };
    let step = |at: f64| f64::from(1 + u8::from(at > -0.8) + u8::from(at > 0.8));
    let with = |start: u32, people: usize, last: [f64; 2], answer: &dyn Fn(f64, f64) -> f64| {
        file_from(start, "answer,x", people, |i, bell| {
            let (x, e) = (bell.next(), bell.next());
            if i + 1 == people {
                last.to_vec()
            } else {
                vec![answer(x, e), x]
            }
        })
    };
    let logistic =
        json!({"analysis": "logistic", "outcome": "V1", "event": 1, "variables": ["V2"]});
    let counts = json!({"analysis": "counts", "outcome": "V1", "variables": ["V2"], "further": {"others": []}});
    let yes = with(13, 100, [0.0, 2.4], &|x, e| {
        f64::from(u8::from(3.0 * x + 1.8 * e > 0.0))
    });
    let ordered = with(1, 40, [1.0, 2.3], &|x, e| step(3.0 * x + 1.8 * e));
    let choices = with(1, 100, [1.0, 2.4], &|x, e| step(4.0 * x + 1.8 * e));
    let times = with(1, 100, [150.0, 2.0], &|x, e| {
        (3.0 * (0.3 * x + 0.3 * e).exp()).round()
    });
    for (name, data, ask) in [
        ("logistic", yes, logistic),
        ("ordered", ordered, steps("ordered", 3)),
        ("unordered", choices, steps("unordered", 3)),
        ("counts", times, counts),
    ] {
        assert_eq!(
            about_one(&run(&data, &r, ask)),
            ["one_person_pulls V2"],
            "{name}"
        );
    }
}

/// Watched twenty times as long, with three times the count that this time explains. Without the time it would be sixty.
#[test]
fn a_long_time_makes_a_large_count_likely() {
    let Some(r) = rscript() else { return };
    for start in [2, 37] {
        let data = file_from(start, "times,x,months", 60, |i, bell| {
            let (x, e) = (bell.next(), bell.next());
            if i == 59 {
                return vec![(180.0 * 0.44f64.exp()).round(), 2.2, 20.0];
            }
            vec![(3.0 * (0.2 * x + 0.5 * e).exp()).round(), x, 1.0]
        });
        let ask = json!({"analysis": "counts", "outcome": "V1", "variables": ["V2"], "further": {"others": ["V3"]}});
        let said = doubts(&run(&data, &r, ask));
        assert!(said.is_empty(), "{start}: {said:?}");
    }
}

fn two_factors(
    start: u32,
    people: usize,
    last: Option<[f64; 2]>,
    y: impl Fn(f64, f64) -> f64,
) -> Dataset {
    file_from(start, "y,x,z", people, |i, bell| {
        let (x, z, e) = (bell.next(), bell.next(), bell.next());
        match last {
            Some([y, x]) if i + 1 == people => vec![y, x, z],
            _ => vec![y(x, e), x, z],
        }
    })
}

/// The second look leaves out whoever weighs most. It is only for somebody far out, because without one of them a
/// test that is just clear often is no longer clear.
#[test]
fn a_clear_result_is_not_doubted_where_nobody_is_far_out() {
    let Some(r) = rscript() else { return };
    let ask = json!({"analysis": "regression", "outcome": "V1", "variables": ["V2", "V3"]});
    for start in [9, 11] {
        let data = two_factors(start, 150, None, |x, e| 0.4 * x + e * (0.45 * x).exp());
        let said = doubts(&run(&data, &r, ask.clone()));
        assert_eq!(said, ["uneven_spread V2"], "{start}");
    }
    for start in [11, 12] {
        let data = two_factors(start, 60, None, |x, e| 0.4 * x + 0.3 * x * x + e);
        let said = doubts(&run(&data, &r, ask.clone()));
        assert_eq!(said, ["bent_relation V2"], "{start}");
    }
}

/// Just enough people to look, but not without the one who is far out.
#[test]
fn a_second_look_needs_enough_people_too() {
    let Some(r) = rscript() else { return };
    let ask = json!({"analysis": "regression", "outcome": "V1", "variables": ["V2", "V3"]});
    let missing = |data: Dataset| notes(&run(&data, &r, ask.clone()), "not_looked_at");
    let twenty = two_factors(3, 20, Some([6.0, 3.5]), |x, e| 0.4 * x + e * x.abs());
    assert_eq!(missing(twenty), ["spread", "bends"]);
    let more = two_factors(1, 21, Some([16.0, 4.0]), |x, e| 0.4 * x + e);
    assert_eq!(missing(more), ["bends"]);
}

/// Among 40 people somebody stands a little apart. That is no reason to call them far out.
#[test]
fn a_little_apart_is_not_far_out() {
    let Some(r) = rscript() else { return };
    let ask = json!({"analysis": "regression", "outcome": "V1", "variables": ["V2", "V3"]});
    for start in [112, 128] {
        let data = file_from(start, "y,x,z", 40, |i, bell| {
            let (x, z, e) = (bell.next(), bell.next(), bell.next());
            if i == 39 {
                vec![0.0, 3.2, 0.0]
            } else {
                vec![0.6 * x + e, x, z]
            }
        });
        let said = doubts(&run(&data, &r, ask.clone()));
        assert!(said.is_empty(), "{start}: {said:?}");
    }
}

/// A mediation looks for a curve in every arrow, so each has to be clearer. The whole relationship is no arrow: its curve
/// is that of the arrow to the mediator.
#[test]
fn curves_of_a_mediation_are_judged_together() {
    let Some(r) = rscript() else { return };
    let with = |start: u32, people: usize, bend: f64, b: f64| {
        file_from(start, "y,x,m", people, |_, bell| {
            let (x, a, e) = (bell.next(), bell.next(), bell.next());
            let m = 0.5 * x + bend * x * x + a;
            vec![b * m + e, x, m]
        })
    };
    for start in [6, 26] {
        let said = doubts(&run(&with(start, 60, 0.3, 0.4), &r, mediation()));
        assert!(said.is_empty(), "{start}: {said:?}");
    }
    let result = run(&with(1, 150, 0.6, 2.0), &r, mediation());
    assert_eq!(notes(&result, "bent_arrow"), ["V3|V2"]);
}

/// One person can pull a number in one equation and turn it in another. The result says the worse of the two.
#[test]
fn the_heaviest_warning_of_a_number_is_the_one_that_is_told() {
    let Some(r) = rscript() else { return };
    let data = file_from(20, "y,x,m", 60, |i, bell| {
        let (x, a, e) = (bell.next(), bell.next(), bell.next());
        if i == 59 {
            return vec![6.0, 5.0, 0.0];
        }
        let m = 0.6 * x + a;
        vec![0.8 * m + 0.3 * x + e, x, m]
    });
    assert_eq!(
        about_one(&run(&data, &r, mediation())),
        ["one_person_turns V1|V2"]
    );
}

/// Without the last person everybody in the small city gives the same answer. The amount comes first and has nothing to do
/// with it.
#[test]
fn every_model_of_answers_names_the_factor_that_one_person_holds() {
    let Some(r) = rscript() else { return };
    let with = |start: u32, people: usize, answer: &dyn Fn(usize, f64) -> f64| {
        file_from(start, "answer,income,city", people, |i, bell| {
            let (_, x, e) = (bell.next(), bell.next(), bell.next());
            let left = people - 1 - i;
            let city = if left < 5 { 3 } else { 1 + (i + 1) % 2 };
            vec![answer(left, e), x.exp(), city as f64]
        })
    };
    let step = |e: f64| f64::from(1 + u8::from(1.8 * e > -0.8) + u8::from(1.8 * e > 0.8));
    let yes = |start: u32| with(start, 60, &|_, e| f64::from(u8::from(e > 0.0)));
    let ordered = with(1, 80, &|left, e| match left {
        0 => 1.0,
        1..5 => 3.0,
        _ => step(e),
    });
    let choices = with(1, 80, &|left, e| match left {
        0 => 1.0,
        1 => 2.0,
        2..5 => 3.0,
        _ => step(e),
    });
    let times = with(1, 80, &|left, e| match left {
        0 => 3.0,
        1..5 => 0.0,
        _ => (3.0 * (0.4 * e).exp()).round(),
    });
    let two = |mut parts: Value| {
        parts["variables"] = json!(["V2", "V3"]);
        parts["categories"] = json!(["V3"]);
        parts
    };
    let logistic = json!({"analysis": "logistic", "outcome": "V1", "event": 1});
    let counts = json!({"analysis": "counts", "outcome": "V1", "further": {"others": []}});
    for (name, data, ask) in [
        ("logistic", yes(28), logistic.clone()),
        ("logistic", yes(40), logistic),
        ("ordered", ordered, steps("ordered", 3)),
        ("unordered", choices, steps("unordered", 3)),
        ("counts", times, counts),
    ] {
        let result = run(&data, &r, two(ask));
        assert_eq!(about_one(&result), ["one_person_holds V3"], "{name}");
        assert!(notes(&result, "looked_at").contains(&"person".to_string()));
    }
}

/// The group of a person is an answer of theirs, so it is not told here either.
#[test]
fn whoever_pulls_a_group_is_told_without_naming_it() {
    let Some(r) = rscript() else { return };
    let data = file_from(1, "y,city,x", 90, |i, bell| {
        let (e, x) = (bell.next(), bell.next());
        match i {
            89 => vec![25.0, 3.0, x],
            84.. => vec![3.0 + e, 3.0, x],
            _ => vec![e, (1 + (i + 1) % 2) as f64, x],
        }
    });
    let result = run(&data, &r, with_city(false));
    assert_eq!(about_one(&result), ["one_person_pulls V2"]);
}

/// Twenty people, one of them the only one with the third choice. Another person holds a number, and this one holds none.
#[test]
fn the_only_one_with_a_choice_holds_no_factor() {
    let Some(r) = rscript() else { return };
    let data = file_from(180, "choice,x,z", 20, |i, bell| {
        let (x, z, e) = (bell.next(), bell.next(), bell.next());
        if i == 19 {
            vec![3.0, 0.0, z]
        } else {
            vec![f64::from(1 + u8::from(2.0 * x + 1.8 * e > 0.0)), x, z]
        }
    });
    let mut ask = steps("unordered", 3);
    ask["variables"] = json!(["V2", "V3"]);
    assert_eq!(about_one(&run(&data, &r, ask)), ["one_person_holds V3"]);
}

/// The groups of one comparison: how many people each has.
fn in_groups(sizes: &[usize], mut answer: impl FnMut(usize, &mut Bell) -> f64) -> Dataset {
    let group: Vec<usize> = (sizes.iter().enumerate())
        .flat_map(|(g, n)| std::iter::repeat_n(g, *n))
        .collect();
    file("y,group", group.len(), |i, bell| {
        vec![answer(group[i], bell), group[i] as f64]
    })
}

#[test]
fn a_small_group_that_is_spread_more_widely_is_told() {
    let Some(r) = rscript() else { return };
    let ask =
        json!({"analysis": "compare_groups", "outcome": "V1", "group": "V2", "variables": []});
    let mut by_ranks = ask.clone();
    by_ranks["ranks"] = true.into();
    let wider = |sizes: &[usize], which: usize| {
        in_groups(sizes, |g, bell| {
            bell.next() * if g == which { 2.5 } else { 1.0 }
        })
    };
    let code = "uneven_by_group";
    for parts in [ask, by_ranks] {
        let told = |data: &Dataset| notes(&run(data, &r, parts.clone()), code);
        assert_eq!(told(&wider(&[15, 120], 0)), ["V1"]);
        assert_eq!(told(&wider(&[15, 60, 80], 0)), ["V1"]);
        // The usual tests find too little, and not too much, when the large group is the wide one.
        assert!(told(&wider(&[15, 120], 1)).is_empty());
        // With groups of one size they are right either way.
        assert!(told(&wider(&[60, 60], 0)).is_empty());
        assert!(told(&wider(&[15, 120], 9)).is_empty());
        // Eight people can seem to be spread more widely by chance, and nothing is said of that.
        let by_luck = file_from(2, "y,group", 68, |i, bell| {
            vec![bell.next(), f64::from(u8::from(i >= 8))]
        });
        assert!(told(&by_luck).is_empty());
    }
}

#[test]
fn a_small_group_of_leaning_answers_is_told() {
    let Some(r) = rscript() else { return };
    let ask =
        json!({"analysis": "compare_groups", "outcome": "V1", "group": "V2", "variables": []});
    let of = |data: Dataset| notes(&run(&data, &r, ask.clone()), "leaning_small_group");
    let told =
        |sizes: &[usize], shape: fn(f64) -> f64| of(in_groups(sizes, |_, bell| shape(bell.next())));
    assert_eq!(told(&[12, 150], f64::exp), ["V1"]);
    assert_eq!(told(&[150, 60, 12], f64::exp), ["V1"]);
    // Answers can lean to the low side as well, and less far than an income.
    assert_eq!(told(&[12, 150], |z| -z.exp()), ["V1"]);
    let a_little = |start: u32| {
        file_from(start, "y,group", 162, |i, bell| {
            vec![(0.5 * bell.next()).exp(), f64::from(u8::from(i >= 12))]
        })
    };
    assert_eq!(of(a_little(2)), ["V1"]);
    // Two groups of one size lean alike, and what leans cancels out in their difference.
    assert!(told(&[80, 80], f64::exp).is_empty());
    assert!(told(&[30, 60], f64::exp).is_empty());
    assert!(told(&[12, 150], |z| z).is_empty());
    // One person far out does not make the answers of everybody lean.
    let mut people = 0;
    let one_far = in_groups(&[12, 150], |_, bell| {
        people += 1;
        let answer = (3.0 + bell.next()).round().clamp(1.0, 5.0);
        if people == 162 {
            12.0
        } else {
            answer
        }
    });
    assert!(of(one_far).is_empty());
}

#[test]
fn a_correlation_tells_an_uneven_spread_from_a_curve() {
    let Some(r) = rscript() else { return };
    let data = file_from(1, "x,uneven,even,curve", 150, |_, bell| {
        let x = bell.next();
        let wide = (0.1 + 0.9 * x * x).sqrt();
        vec![
            x,
            wide * bell.next(),
            0.5 * x + bell.next(),
            x * x + bell.next(),
        ]
    });
    for method in ["pearson", "spearman", "kendall"] {
        let with = |other: &str| {
            let parts =
                json!({"analysis": "correlation", "variables": ["V1", other], "method": method});
            run(&data, &r, parts)
        };
        let uneven = with("V2");
        // By ranks it does less harm, and too little in this file to be named.
        let named = notes(&uneven, "uneven_pair");
        assert_eq!(named.len(), usize::from(method == "pearson"), "{method}");
        assert!(notes(&uneven, "bent_pair").is_empty(), "{method}");
        // By ranks one far value has no more weight than any other, so nobody is looked for.
        let looked = ["spread", "bends", "person"];
        let looked = &looked[..if method == "pearson" { 3 } else { 2 }];
        assert_eq!(notes(&uneven, "looked_at"), looked, "{method}");
        let even = with("V3");
        assert!(notes(&even, "uneven_pair").is_empty(), "{method}");
        assert!(notes(&even, "bent_pair").is_empty(), "{method}");
        // A curve is said once, and not as an uneven spread too.
        let curve = with("V4");
        assert_eq!(notes(&curve, "bent_pair"), ["V1|V4"], "{method}");
        assert!(notes(&curve, "uneven_pair").is_empty(), "{method}");
    }
    // Whichever of the two is named first. Only the second is spread unevenly around the first here.
    let fan = file_from(1, "x,y", 150, |_, bell| {
        let x = bell.next();
        vec![x, 2.0 * x + x * x / 1.5 * bell.next()]
    });
    for (pair, told) in [(["V1", "V2"], "V1|V2"), (["V2", "V1"], "V2|V1")] {
        let parts = json!({"analysis": "correlation", "variables": pair});
        assert_eq!(notes(&run(&fan, &r, parts), "uneven_pair"), [told]);
    }
    let few = file("x,y", 12, |_, bell| vec![bell.next(), bell.next()]);
    let parts = json!({"analysis": "correlation", "variables": ["V1", "V2"]});
    assert_eq!(
        notes(&run(&few, &r, parts), "not_looked_at"),
        ["spread", "bends"]
    );
}

/// One person can make a correlation, or hide one. The pair is named and the person never is.
#[test]
fn one_person_who_decides_a_correlation_is_told() {
    let Some(r) = rscript() else { return };
    let with = |real: f64, last: Option<[f64; 2]>| {
        file("x,y,z", 40, |i, bell| {
            let (x, e, z) = (bell.next(), bell.next(), bell.next());
            match last {
                Some([x, y]) if i == 39 => vec![x, y, z],
                _ => vec![x, real * x + e, z],
            }
        })
    };
    let ask = |method: &str| json!({"analysis": "correlation", "variables": ["V1", "V2", "V3"], "method": method});
    let of = |real, last, method| run(&with(real, last), &r, ask(method));
    let made = of(0.0, Some([8.0, 8.0]), "pearson");
    assert_eq!(about_one(&made), ["one_person_turns V1|V2"]);
    let told = made.notes.iter().find(|n| n.code == "one_person_turns");
    assert_eq!(told.unwrap().detail.names, ["x", "y"]);
    // Everybody stays in the number.
    assert_eq!(made.rows_used, 40);
    assert!(cell(&made, "correlation_pairs", "V1|V2", "p") < 0.001);
    let hidden = of(0.8, Some([6.0, -6.0]), "pearson");
    assert_eq!(about_one(&hidden), ["one_person_turns V1|V2"]);
    // Out in the way the others go: a little changes nothing, and far out makes the coefficient larger than that of the others.
    assert!(about_one(&of(0.8, Some([3.0, 2.4]), "pearson")).is_empty());
    let larger = of(0.8, Some([9.0, 7.2]), "pearson");
    assert_eq!(about_one(&larger), ["one_person_pulls V1|V2"]);
    assert!(about_one(&of(0.0, None, "pearson")).is_empty());
    for method in ["spearman", "kendall"] {
        assert!(about_one(&of(0.0, Some([8.0, 8.0]), method)).is_empty());
    }
}

/// A column in which all but one person say the same has no correlation without this person, whichever column comes first.
#[test]
fn a_correlation_that_one_person_holds_is_told_and_few_people_are_looked_at_too() {
    let Some(r) = rscript() else { return };
    let with = |people: usize| {
        file("x,y", people, |i, bell| {
            vec![f64::from(u8::from(i == 3)), bell.next()]
        })
    };
    let ask = |pair: [&str; 2]| json!({"analysis": "correlation", "variables": pair});
    for pair in [["V1", "V2"], ["V2", "V1"]] {
        let held = run(&with(12), &r, ask(pair));
        assert_eq!(
            about_one(&held),
            [format!("one_person_holds {}", pair.join("|"))]
        );
        assert_eq!(notes(&held, "looked_at"), ["person"]);
        assert_eq!(notes(&held, "not_looked_at"), ["spread", "bends"]);
    }
    let five = run(&with(5), &r, ask(["V1", "V2"]));
    assert!(about_one(&five).is_empty());
    assert_eq!(notes(&five, "not_looked_at"), ["spread", "bends", "person"]);
    // Two columns on one line: nobody moves anything, and rounding is no person.
    for step in [1.0, 3.67] {
        let line = file("x,y", 30, |i, _| {
            let x = (1 + i % 5) as f64;
            vec![x, step * x]
        });
        assert!(about_one(&run(&line, &r, ask(["V1", "V2"]))).is_empty());
    }
}

/// What is said has to be true of the numbers that are shown: the coefficient, and the p that the answer is read from.
#[test]
fn one_person_is_judged_by_the_numbers_of_the_table() {
    let Some(r) = rscript() else { return };
    // This person makes one slope steeper and the other flatter, and the coefficient stays: .9700 and .9704.
    let steps = [1.0, -1.0, 2.0, -2.0, 0.0];
    let slopes = file("x,y", 21, |i, _| match i {
        20 => vec![30.0, 38.0],
        _ => vec![(i + 1) as f64, (i + 1) as f64 + steps[i % 5]],
    });
    let pair = json!({"analysis": "correlation", "variables": ["V1", "V2"]});
    assert!(about_one(&run(&slopes, &r, pair.clone())).is_empty());
    // One person far out in two of the columns. How sure the answer is depends on how many pairs are in the table,
    // and on whether both sides are tested.
    let data = file_from(3, "a,b,c,d,e", 30, |i, bell| {
        let mut row: Vec<f64> = (0..5).map(|_| bell.next()).collect();
        if i == 29 {
            row[0] = 5.8;
            row[1] = 5.8;
        }
        row
    });
    let holm = |rows: &Dataset, parts: &Value| {
        let result = run(rows, &r, parts.clone());
        let table = result.tables.iter().find(|t| t.id == "correlation_pairs");
        let has = table.unwrap().columns.iter().any(|c| c.key == "p_holm");
        let p = cell(
            &result,
            "correlation_pairs",
            "V1|V2",
            if has { "p_holm" } else { "p" },
        );
        // No answer is 0, and a relationship is 1 or -1.
        let way = cell(&result, "correlation_pairs", "V1|V2", "r").signum();
        (
            if p < 0.05 { way } else { 0.0 },
            about_one(&result).contains(&"one_person_turns V1|V2".to_string()),
        )
    };
    let others = |rows: &Dataset| {
        let keep = rows
            .columns
            .iter()
            .map(|c| c.values.clone())
            .collect::<Vec<_>>();
        file("a,b,c,d,e", 29, |i, _| {
            keep.iter().map(|c| c[i].unwrap()).collect()
        })
    };
    let without = others(&data);
    let mut five = pair.clone();
    five["variables"] = json!(["V1", "V2", "V3", "V4", "V5"]);
    let mut one_side = pair.clone();
    one_side["details"] = json!({"oneSided": true});
    let mut told = vec![];
    for parts in [&pair, &five, &one_side] {
        let ((with, turns), (left, _)) = (holm(&data, parts), holm(&without, parts));
        assert_eq!(turns, with != left, "{parts}");
        told.push(turns);
    }
    // The pair alone turns, and among ten pairs its answer was open from the beginning.
    assert_eq!(told[..2], [true, false]);
    // Without this person, who goes the way of the others, the answer is clear to one side only.
    let mut sides = vec![];
    for start in 1..=30 {
        let made = |people: usize| {
            file_from(start, "a,b", people, |i, bell| {
                let x = bell.next();
                let y = 0.3 * x + bell.next();
                vec![if i == 29 { 6.0 } else { x }, if i == 29 { 6.0 } else { y }]
            })
        };
        let (data, without) = (made(30), made(29));
        let answers = [&pair, &one_side].map(|parts| {
            let ((with, turns), (left, _)) = (holm(&data, parts), holm(&without, parts));
            assert_eq!(turns, with != left, "{start} {parts}");
            left != 0.0
        });
        sides.push(answers);
        if answers == [false, true] {
            break;
        }
    }
    assert!(sides.contains(&[false, true]), "{sides:?}");
}

/// Close to a line a coefficient moves by many errors and still stays nearly the same number.
#[test]
fn a_correlation_that_hardly_moves_is_not_pulled() {
    let Some(r) = rscript() else { return };
    let near_a_line = file("x,y", 40, |i, bell| {
        let x = bell.next();
        vec![x, x + if i == 39 { 1.5 } else { 0.05 * bell.next() }]
    });
    let ask = json!({"analysis": "correlation", "variables": ["V1", "V2"]});
    let result = run(&near_a_line, &r, ask);
    assert!((0.9..0.99).contains(&cell(&result, "correlation_pairs", "V1|V2", "r")));
    assert!(about_one(&result).is_empty());
}

/// Clear both with and without one person, but in opposite directions.
#[test]
fn a_correlation_whose_sign_hangs_on_one_person_is_told() {
    let Some(r) = rscript() else { return };
    let falling = file("x,y", 40, |i, bell| {
        let x = bell.next();
        match i {
            39 => vec![15.0, 15.0],
            _ => vec![x, -0.8 * x + 0.5 * bell.next()],
        }
    });
    let ask = json!({"analysis": "correlation", "variables": ["V1", "V2"]});
    let result = run(&falling, &r, ask);
    assert!(cell(&result, "correlation_pairs", "V1|V2", "r") > 0.5);
    assert!(cell(&result, "correlation_pairs", "V1|V2", "p") < 0.001);
    let said = about_one(&result);
    assert!(
        said.contains(&"one_person_turns V1|V2".to_string()),
        "{said:?}"
    );
}

/// A code such as 999999999 in two columns leaves nothing of the other answers in a sum of squares.
#[test]
fn a_code_of_many_digits_does_not_blur_the_others() {
    let Some(r) = rscript() else { return };
    let mut turned = 0;
    // With sums alone the first pair was told wrongly in both of these files.
    for start in [4, 53] {
        let made = |people: usize| {
            file_from(start, "a,b,c,d", people, |i, bell| {
                let mood = bell.next();
                let mut row: Vec<f64> = [0.6, 0.5, 0.9, 0.9]
                    .iter()
                    .map(|load| {
                        (3.0 + load * mood + 0.7 * bell.next())
                            .round()
                            .clamp(1.0, 5.0)
                    })
                    .collect();
                if i == 29 {
                    row[0] = 999_999_999.0;
                    row[2] = 999_999_999.0;
                }
                row
            })
        };
        let ask = json!({"analysis": "correlation", "variables": ["V1", "V2", "V3", "V4"]});
        let (all, others) = (run(&made(30), &r, ask.clone()), run(&made(29), &r, ask));
        for pair in ["V1|V2", "V1|V3", "V1|V4", "V2|V3", "V3|V4"] {
            let clear =
                |of: &DataAnalysisResult| cell(of, "correlation_pairs", pair, "p_holm") < 0.05;
            if about_one(&all).contains(&format!("one_person_turns {pair}")) {
                assert_ne!(clear(&all), clear(&others), "{start} {pair}");
                turned += 1;
            }
        }
    }
    assert!(turned > 0);
}

/// Answers near the end of a scale are always a little uneven, and a table of correlations holds many pairs.
#[test]
fn an_uneven_pair_is_named_only_where_it_matters() {
    let Some(r) = rscript() else { return };
    let ask = json!({"analysis": "correlation", "variables": ["V1", "V2"]});
    let told = |data: &Dataset, parts: &Value| notes(&run(data, &r, parts.clone()), "uneven_pair");
    let answer = |z: f64| {
        1.0 + [-1.881, -1.405, -0.842, 0.0]
            .iter()
            .filter(|limit| z > **limit)
            .count() as f64
    };
    // Half of the people are very satisfied, and the two answers clearly go together.
    let satisfied = file_from(1, "a,b", 200, |_, bell| {
        let z = bell.next();
        vec![answer(z), answer(0.5 * z + 0.866 * bell.next())]
    });
    assert!(told(&satisfied, &ask).is_empty());
    // The error is less than half as large again, but p is below .05 only without it.
    let turned = file_from(21, "x,y", 150, |_, bell| {
        let x = bell.next();
        vec![x, (0.4 + 0.6 * x * x).sqrt() * bell.next()]
    });
    assert_eq!(told(&turned, &ask), ["V1|V2"]);
    // Among 28 pairs of columns some look uneven by chance.
    let many = file_from(1, "a,b,c,d,e,f,g,h", 60, |_, bell| {
        (0..8).map(|_| bell.next()).collect()
    });
    let all: Vec<String> = (1..=8).map(|i| format!("V{i}")).collect();
    assert!(told(&many, &json!({"analysis": "correlation", "variables": all})).is_empty());
}

/// An uneven spread throws the ends of a line about, and that must not be called a curve.
#[test]
fn an_uneven_spread_is_not_called_a_curve() {
    let Some(r) = rscript() else { return };
    let mut called = [0, 0];
    for start in 1..=20 {
        let data = file_from(start, "x,y", 100, |_, bell| {
            let x = bell.next();
            vec![x, x.abs() * bell.next()]
        });
        for (i, parts) in [
            json!({"analysis": "correlation", "variables": ["V1", "V2"]}),
            json!({"analysis": "regression", "outcome": "V2", "variables": ["V1"]}),
        ]
        .into_iter()
        .enumerate()
        {
            let result = run(&data, &r, parts);
            called[i] += notes(&result, ["bent_pair", "bent_relation"][i]).len();
        }
    }
    assert!(called.iter().all(|n| *n <= 4), "{called:?}");
}

#[test]
fn people_who_were_left_out_of_a_correlation_are_counted() {
    let Some(r) = rscript() else { return };
    let row = |bell: &mut Bell| (bell.next(), bell.next(), bell.next());
    let mut text = String::from("a,b,c\n");
    let mut bell = Bell(7);
    for i in 0..100 {
        let (a, b, c) = row(&mut bell);
        // A third did not answer the second question, and one person the third.
        let b = if i % 3 == 0 {
            String::new()
        } else {
            b.to_string()
        };
        let c = if i == 1 { String::new() } else { c.to_string() };
        text += &format!("{a},{b},{c}\n");
    }
    let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
    let with = |variables: Value| {
        run(
            &data,
            &r,
            json!({"analysis": "correlation", "variables": variables}),
        )
    };
    let two = with(json!(["V1", "V2"]));
    assert_eq!(notes(&two, "excluded_rows"), ["34"]);
    assert!(notes(&two, "pair_left_out").is_empty());
    assert!(notes(&with(json!(["V1", "V3"])), "pair_left_out").is_empty());
    let three = with(json!(["V1", "V2", "V3"]));
    assert_eq!(notes(&three, "pair_left_out"), ["V1|V2", "V2|V3"]);
}

#[test]
fn a_factor_that_matters_differently_in_each_place_is_told() {
    let Some(r) = rscript() else { return };
    let places = |start: u32, (places, people): (usize, usize), differ: f64, far: f64| {
        let (mut level, mut own) = (0.0, 0.0);
        file_from(start, "y,place,x,w", places * people, move |i, bell| {
            if i % people == 0 {
                (level, own) = (bell.next(), bell.next());
            }
            let (x, w) = (bell.next(), bell.next());
            let e = bell.next();
            let e = if far > 0.0 { (far * e).exp() } else { e };
            let y = 0.7 * level + (0.3 + differ * own) * x + 0.3 * w + e;
            vec![y, (i / people) as f64, x, w]
        })
    };
    let ask =
        json!({"analysis": "nested", "outcome": "V1", "group": "V2", "variables": ["V3", "V4"]});
    let told = |data: Dataset| notes(&run(&data, &r, ask.clone()), "changes_by_place");
    assert_eq!(told(places(7, (20, 15), 0.6, 0.0)), ["V3"]);
    assert!(told(places(7, (20, 15), 0.0, 0.0)).is_empty());
    // Places that seem to differ by chance: larger errors alone, and a few people far from the line, say nothing.
    assert!(told(places(3, (20, 15), 0.0, 0.0)).is_empty());
    assert!(told(places(17, (20, 15), 0.0, 1.5)).is_empty());
    // Many small places show that they differ, but by too little to matter for the error.
    assert!(told(places(10, (150, 6), 0.2, 0.0)).is_empty());
}

#[test]
fn errors_by_place_stand_beside_those_of_the_model() {
    let Some(r) = rscript() else { return };
    // A factor that matters differently in each place, one that belongs to whole places, and three groups of people.
    let places = |count: usize, differ: f64| {
        let (mut level, mut own) = (0.0, 0.0);
        file_from(7, "y,place,x,whole,group", count * 15, move |i, bell| {
            if i % 15 == 0 {
                (level, own) = (bell.next(), bell.next());
            }
            let (place, x) = (i / 15, bell.next());
            let y = 0.7 * level + (0.3 + differ * own) * x + bell.next();
            vec![
                y,
                place as f64,
                x,
                f64::from(place % 2 == 0),
                (i % 3) as f64,
            ]
        })
    };
    let ask = |factors: &[&str], by_place: bool| json!({"analysis": "nested", "outcome": "V1", "group": "V2", "variables": factors, "categories": ["V5"], "robust": by_place});
    let all = ["V3", "V4", "V5"];
    let data = places(20, 0.6);
    let usual = run(&data, &r, ask(&all, false));
    let both = run(&data, &r, ask(&all, true));
    assert!(!usual.robust && both.robust);
    // Nothing that was there changes, so an older version that does not know the new tables still reads true numbers.
    let (new, old): (Vec<_>, Vec<_>) = (both.tables.iter())
        .partition(|t| ["nested_by_place", "nested_place_tests"].contains(&t.id.as_str()));
    let said = |t: &[&_]| serde_json::to_value(t).unwrap();
    assert_eq!(said(&old), said(&usual.tables.iter().collect::<Vec<_>>()));
    assert_eq!(new.len(), 2);
    assert_eq!(notes(&both, "changes_by_place"), ["V3"]);
    let (model, place) = ("nested_coefficients", "nested_by_place");
    for row in ["constant", "V3", "V4", "V5=1", "V5=2"] {
        assert_eq!(cell(&both, model, row, "b"), cell(&both, place, row, "b"));
    }
    assert!(cell(&both, place, "V3", "se") > 1.5 * cell(&both, model, "V3", "se"));
    assert!(cell(&both, place, "V3", "df") < 20.0);
    assert!(notes(&both, "few_places_behind").is_empty());
    // The children of Potthoff and Roy (1964), by clubSandwich 0.5.10: coef_test(vcov = "CR2", test = "Satterthwaite").
    let children = include_bytes!("../../../resources/checks/potthoff_long.csv");
    let children = load_built_in_csv("children.csv", children).unwrap();
    let grown = run(
        &children,
        &r,
        json!({"analysis": "nested", "outcome": "V4", "group": "V1", "variables": ["V3", "V2"], "robust": true}),
    );
    let sex = (grown.tables.iter().find(|t| t.id == place).unwrap().rows)[2]
        .label
        .key
        .clone();
    for (row, se, df) in [
        ("V3", 0.071_253_270_8, 26.0),
        (sex.as_str(), 0.782_201_211_6, 21.653_465_3),
    ] {
        assert!((cell(&grown, place, row, "se") / se - 1.0).abs() < 1e-6);
        assert!((cell(&grown, place, row, "df") / df - 1.0).abs() < 1e-5);
    }
    // Three ages against the first, all at once: Wald_test(test = "HTZ") on the same model.
    let ages = run(
        &children,
        &r,
        json!({"analysis": "nested", "outcome": "V4", "group": "V1", "variables": ["V2", "V3"], "categories": ["V3"], "robust": true}),
    );
    for (column, by_club_sandwich) in [("f", 28.855_017_371_3), ("df1", 3.0), ("df2", 24.0)] {
        let ours = cell(&ages, "nested_place_tests", "V3", column);
        assert!(
            (ours / by_club_sandwich - 1.0).abs() < 1e-5,
            "{column} {ours}"
        );
    }
    assert!(notes(&ages, "few_places_whole").is_empty());
    // Six places are enough for each of five groups, and not for all of them at once.
    let groups = |count: usize| {
        let data = file_from(7, "y,place,group", count * 15, move |i, bell| {
            vec![bell.next(), (i / 15) as f64, (i % 5) as f64]
        });
        let ask = json!({"analysis": "nested", "outcome": "V1", "group": "V2", "variables": ["V3"], "categories": ["V3"], "robust": true});
        run(&data, &r, ask)
    };
    let six = groups(6);
    assert!(notes(&six, "few_places_behind").is_empty());
    assert_eq!(notes(&six, "few_places_whole"), ["V3"]);
    assert!(cell(&six, "nested_place_tests", "V3", "df2") < 4.0);
    assert!(notes(&groups(20), "few_places_whole").is_empty());
    // Five places: each number stands, with a word that it is not dependable.
    let few = run(&places(5, 0.0), &r, ask(&["V3", "V4"], true));
    assert_eq!(notes(&few, "few_places_behind"), ["V3", "V4"]);
    // One place alone is one of the groups: nothing says how far such places differ.
    // The column is named whichever of the two groups the others are compared with.
    let alone = file_from(7, "y,place,x,whole,rest", 8 * 15, |i, bell| {
        let first = f64::from(i < 15);
        vec![
            bell.next(),
            (i / 15) as f64,
            bell.next(),
            first,
            1.0 - first,
        ]
    });
    for (column, name) in [("V4", "whole"), ("V5", "rest")] {
        let mut request = ask(&["V3", column], true);
        request["categories"] = json!([column]);
        request["token"] = json!(alone.summary.token);
        let request: DataAnalysisRequest = serde_json::from_value(request).unwrap();
        let refused = run_analysis(&alone, &request, &r).unwrap_err().to_string();
        assert!(
            refused.contains("errors_by_place_unavailable") && refused.contains(name),
            "{refused}"
        );
    }
    // One group of three stands in one place, and disturbs the errors of the columns before it too. They are not named.
    let third = file_from(3, "y,place,first,second,kind", 8 * 15, |i, bell| {
        let (place, kind) = (i / 15, if i < 15 && i % 3 == 0 { 2 } else { i % 2 });
        vec![
            bell.next(),
            place as f64,
            bell.next() + 0.8 * f64::from(kind == 2),
            bell.next(),
            kind as f64,
        ]
    });
    let mut request = ask(&["V3", "V4", "V5"], true);
    request["token"] = json!(third.summary.token);
    let request: DataAnalysisRequest = serde_json::from_value(request).unwrap();
    let refused = run_analysis(&third, &request, &r).unwrap_err().to_string();
    assert!(
        refused.contains("errors_by_place_unavailable") && refused.contains("kind"),
        "{refused}"
    );
    // Without factors there is nothing to give such an error to.
    assert!(!run(&data, &r, ask(&[], true)).robust);
}

#[test]
fn people_in_places_need_something_left_to_compare_inside_them() {
    let Some(r) = rscript() else { return };
    // 60 people of whom only `pairs` times two share a place. Nothing goes with anything else.
    let people = |pairs: usize| {
        file("y,place,a,b,c", 60, |i, bell| {
            let places = 60 - pairs;
            let place = (i % places) as f64;
            vec![bell.next(), place, bell.next(), bell.next(), bell.next()]
        })
    };
    let ask = |data: &Dataset, factors: &[&str], split: bool| {
        let mut parts = json!({"token": data.summary.token, "analysis": "nested", "outcome": "V1", "group": "V2", "variables": factors});
        if split {
            parts["further"] = json!({ "split": true });
        }
        let request: DataAnalysisRequest = serde_json::from_value(parts).unwrap();
        run_analysis(data, &request, &r)
    };
    for split in [false, true] {
        let refused = ask(&people(3), &["V3", "V4", "V5"], split).unwrap_err();
        assert!(
            refused.to_string().contains("nothing_left_inside"),
            "{refused}"
        );
    }
    // A factor that is the same for everyone in a place takes nothing away inside the places, whatever rounding leaves of it.
    let whole = file("y,place,a,b,c", 14, |i, bell| {
        // One place has three people: a third is what rounding cannot write.
        let place = if i < 12 { i } else { 0 };
        let of_place = |k: usize| ((place * k) % 7) as f64 / 10.0 + 0.1;
        vec![
            bell.next(),
            place as f64,
            of_place(3),
            of_place(5),
            bell.next(),
        ]
    });
    ask(&whole, &["V3", "V4", "V5"], false).unwrap();
    let result = ask(&people(9), &["V3", "V4", "V5"], false).unwrap();
    let table = result
        .tables
        .iter()
        .find(|t| t.id == "nested_coefficients")
        .unwrap();
    let df = table.columns.iter().position(|c| c.key == "df").unwrap();
    assert!(table.rows.iter().all(|r| r.cells[df].unwrap() <= 60.0));
}

#[test]
fn an_interaction_at_the_end_of_a_scale_is_doubted() {
    let Some(r) = rscript() else { return };
    // Nobody can answer more than 5 or less than 1.
    let answers = |middle: f64, each: f64, both: f64| {
        file("y,x,w", 300, |_, bell| {
            let (x, w) = (bell.next(), bell.next());
            let y = middle + each * (x + w) + both * x * w + 0.7 * bell.next();
            vec![y.round().clamp(1.0, 5.0), x, w]
        })
    };
    let ask = json!({"analysis": "moderation", "outcome": "V1", "variables": [],
        "model": {"focal": "V2", "mediators": [], "moderator": "V3", "serial": false}});
    let told = |data: &Dataset| notes(&run(data, &r, ask.clone()), "end_of_scale");
    // The factors add up, and neither changes what the other does. Two thirds, two fifths or none stand at the end.
    assert_eq!(told(&answers(5.0, 1.0, 0.0)), ["V2|V3"]);
    assert_eq!(told(&answers(4.0, 1.0, 0.0)), ["V2|V3"]);
    assert_eq!(told(&answers(1.0, 1.0, 0.0)), ["V2|V3"]);
    assert!(told(&answers(3.0, 1.0, 0.0)).is_empty());
    // Without a clear interaction there is nothing to doubt.
    assert!(told(&answers(5.0, 0.15, 0.0)).is_empty());
    // A real interaction is not doubted, not even where two fifths have the highest answer.
    assert!(told(&answers(3.0, 1.0, 0.5)).is_empty());
    assert!(told(&answers(4.2, 0.6, -0.9)).is_empty());
    let crossing = file("y,x,w", 300, |i, bell| {
        let (x, w) = ((i % 2) as f64, (i / 2 % 2) as f64);
        let y = 4.0 + 1.2 * (2.0 * x - 1.0) * (2.0 * w - 1.0) + bell.next();
        vec![y.round().clamp(1.0, 5.0), x, w]
    });
    assert!(told(&crossing).is_empty());
    // Factors that multiply, as with income, are no matter of an end: nobody stands at one.
    let multiplied = file("y,x,w", 300, |_, bell| {
        let (x, w) = (bell.next(), bell.next());
        vec![(0.4 * (x + w) + 0.5 * bell.next()).exp(), x, w]
    });
    assert!(told(&multiplied).is_empty());
    // A fifth at the end is a common sight, and no reason for doubt yet.
    let fifth = file_from(25, "y,x,w", 300, |_, bell| {
        let (x, w) = (bell.next(), bell.next());
        vec![
            (3.3 + x + w + 0.7 * bell.next()).round().clamp(1.0, 5.0),
            x,
            w,
        ]
    });
    assert!(told(&fifth).is_empty());
    // Where a curve explains it as well, the curve is said and nothing else.
    let bent_at_the_end = file_from(11, "y,x,w,m", 400, |_, bell| {
        let x = bell.next();
        let w = 0.3 * x + 0.954 * bell.next();
        let m = 0.3 * x + bell.next();
        let z = (0.5 * x + 0.5 * w + bell.next()) / 1.285;
        let limits = [-0.126, -0.613, -1.103, -1.7];
        let answer = 1 + limits.iter().filter(|limit| z > **limit).count();
        vec![answer as f64, x, w, m]
    });
    let both = |result: DataAnalysisResult| {
        [
            notes(&result, "curve_or_interaction"),
            notes(&result, "end_of_scale"),
        ]
    };
    let [curve, end] = both(run(&bent_at_the_end, &r, ask.clone()));
    assert_eq!((curve, end), (vec!["V2|V3".to_string()], vec![]));
    // The same in a mediation with a moderator, where the result is reached with and without the mediator.
    let changed = json!({"analysis": "mediation", "outcome": "V1", "variables": [],
        "model": {"focal": "V2", "mediators": ["V4"], "moderator": "V3", "moderates": ["first", "direct"], "serial": false}});
    let with_mediator = |middle: f64, each: f64, both: f64| {
        file("y,x,w,m", 300, |_, bell| {
            let (x, w) = (bell.next(), bell.next());
            let m = 0.5 * x + bell.next();
            let y = middle + each * (x + w) + both * x * w + 0.3 * each * m + 0.7 * bell.next();
            vec![y.round().clamp(1.0, 5.0), x, w, m]
        })
    };
    let doubted = |middle: f64, each: f64, both: f64| {
        let data = with_mediator(middle, each, both);
        notes(&run(&data, &r, changed.clone()), "end_of_scale")
    };
    assert_eq!(doubted(5.0, 1.0, 0.0), ["V1|V2|V3"]);
    let [curve, end] = both(run(&bent_at_the_end, &r, changed.clone()));
    assert_eq!((curve, end), (vec!["V1|V2|V3".to_string()], vec![]));
    assert!(doubted(5.0, 0.15, 0.0).is_empty());
    assert!(doubted(3.0, 1.0, 0.5).is_empty());
}

/// Three axes with three items each, which go along with them by `loads`. `[together, first, second, rest]`: how far the
/// first two axes go together, how much each of them leads to the third one, and how much of that is left to others.
/// `uneven`: what is left to others grows with the first axis. `turned`: this item is asked the other way round.
struct Axes {
    start: u32,
    people: usize,
    loads: [f64; 3],
    arrows: [f64; 4],
    uneven: bool,
    turned: usize,
}
impl Axes {
    fn file(&self) -> Dataset {
        let [together, first, second, rest] = self.arrows;
        let names = "a1,a2,a3,b1,b2,b3,c1,c2,c3";
        file_from(self.start, names, self.people, |_, bell| {
            let (a, b, c) = (bell.next(), bell.next(), bell.next());
            let b = together * a + (1.0 - together * together).sqrt() * b;
            let spread = if self.uneven { a.abs() } else { 1.0 };
            let c = first * a + second * b + rest * spread * c;
            let mut cells = Vec::new();
            for axis in [a, b, c] {
                for load in self.loads {
                    cells.push(load * axis + (1.0 - load * load).sqrt() * bell.next());
                }
            }
            if self.turned > 0 {
                cells[self.turned - 1] *= -1.0;
            }
            cells
        })
    }
}
fn axes(start: u32, loads: [f64; 3], second: f64, turned: usize) -> Dataset {
    Axes {
        start,
        people: 150,
        loads,
        arrows: [0.3, 0.45, second, 0.85],
        uneven: false,
        turned,
    }
    .file()
}

fn pls(change: impl Fn(&mut Value)) -> Value {
    let axis = |name: &str, first: u8| {
        let items: Vec<String> = (first..first + 3).map(|i| format!("V{i}")).collect();
        json!({"name": name, "items": items})
    };
    let mut parts = json!({
        "analysis": "pls", "variables": [],
        "structure": {"constructs": [axis("A", 1), axis("B", 4), axis("C", 7)], "paths": [[0, 2], [1, 2]]},
    });
    change(&mut parts);
    parts
}

/// The arrow from B to C is not there. Its weights make it clear by chance (P = .045), and with plain averages it is not.
/// The arrow from A to C is there, and the errors of its weak items leave half of it. What the items are called, or which
/// way they were asked, changes neither.
#[test]
fn an_arrow_of_pls_that_rests_on_the_weights_or_has_no_dependable_size_is_pointed_out() {
    let Some(r) = rscript() else { return };
    for turned in [0, 5] {
        let result = run(&axes(170, [0.6, 0.5, 0.4], 0.0, turned), &r, pls(|_| {}));
        assert_eq!(notes(&result, "arrow_from_weights"), ["L3|L2"], "{turned}");
        assert_eq!(notes(&result, "arrow_size_unsure"), ["L3|L1"], "{turned}");
    }
}

/// Items of .9 lose little, and both arrows are there, also when an item is asked the other way round. An arrow that is not
/// clear needs no caution.
#[test]
fn clear_arrows_of_pls_between_good_items_get_no_caution() {
    let Some(r) = rscript() else { return };
    for (second, turned) in [(0.3, 0), (0.3, 2), (0.0, 0)] {
        let result = run(&axes(7, [0.9; 3], second, turned), &r, pls(|_| {}));
        for code in ["arrow_from_weights", "arrow_size_unsure"] {
            let named = notes(&result, code);
            assert!(named.is_empty(), "{code} {second} {turned}: {named:?}");
        }
    }
}

/// Two causes that nearly are the same (.8), and the second one leads to nothing. It is clear all the same, because the items
/// of the first one are weak and leave a part of its work to the second. The page says of both that the size is not
/// dependable, and not that this one is too small.
#[test]
fn an_arrow_of_pls_between_axes_with_errors_has_no_dependable_size() {
    let Some(r) = rscript() else { return };
    let named = |start, people, loads, arrows| {
        let model = Axes {
            start,
            people,
            loads,
            arrows,
            uneven: false,
            turned: 0,
        };
        let result = run(&model.file(), &r, pls(|_| {}));
        ["arrow_from_weights", "arrow_size_unsure"].map(|code| notes(&result, code))
    };
    let [_, close] = named(18, 150, [0.6, 0.5, 0.4], [0.8, 0.7, 0.0, 0.5]);
    assert_eq!(close, ["L3|L1", "L3|L2"]);
    // The errors leave .68 of the first arrow in one file, and .73 in the other. The limit lies at .70.
    let near = |start| named(start, 150, [0.7; 3], [0.3, 0.45, 0.3, 0.8]);
    assert!(near(36)[1].contains(&"L3|L1".to_string()));
    assert!(near(2)[1].is_empty());
    // The second arrow has P = .08, so nobody leans on it.
    let open = named(53, 100, [0.6, 0.5, 0.4], [0.3, 0.45, 0.2, 0.85]);
    assert!(!open.concat().contains(&"L3|L2".to_string()));
}

/// The plain averages are tested in the way that the person chose: on one side here, and with the interaction in the model.
/// Two axes of one item have no weights to choose, so an arrow between them cannot rest on any.
#[test]
fn an_arrow_of_pls_is_doubted_by_the_model_that_was_asked_for() {
    let Some(r) = rscript() else { return };
    let from_weights = |data: &Dataset, change: &dyn Fn(&mut Value)| {
        let result = run(data, &r, pls(change));
        notes(&result, "arrow_from_weights").contains(&"L3|L2".to_string())
    };
    let sided = axes(42, [0.8, 0.75, 0.7], 0.15, 0);
    assert!(from_weights(&sided, &|_| {}));
    let one_sided = |parts: &mut Value| parts["details"] = json!({"oneSided": true});
    assert!(!from_weights(&sided, &one_sided));
    let together = file_from(24, "a1,a2,a3,b1,b2,b3,c1,c2,c3", 120, |_, bell| {
        let (a, b, c) = (bell.next(), bell.next(), bell.next());
        let b = 0.3 * a + 0.91_f64.sqrt() * b;
        let c = 0.4 * a + 0.2 * b + 0.35 * a * b + 0.8 * c;
        let mut cells = Vec::new();
        for axis in [a, b, c] {
            for load in [0.8_f64, 0.75, 0.7] {
                cells.push(load * axis + (1.0 - load * load).sqrt() * bell.next());
            }
        }
        cells
    });
    let moderated = |parts: &mut Value| parts["structure"]["moderations"] = json!([[0, 1, 2]]);
    assert!(!from_weights(&together, &|_| {}));
    assert!(from_weights(&together, &moderated));
    let model = Axes {
        start: 91,
        people: 60,
        loads: [0.9; 3],
        arrows: [0.3, 0.28, 0.3, 0.85],
        uneven: false,
        turned: 0,
    };
    let single = |parts: &mut Value| {
        for (axis, item) in [(0, "V1"), (2, "V7")] {
            parts["structure"]["constructs"][axis]["items"] = json!([item]);
        }
    };
    let result = run(&model.file(), &r, pls(single));
    assert!(!notes(&result, "arrow_from_weights").contains(&"L3|L1".to_string()));
}

/// With 40 people and a spread that grows with the first axis, the errors of the plain averages allow for that as well.
#[test]
fn an_arrow_of_pls_is_doubted_with_errors_for_an_uneven_spread() {
    let Some(r) = rscript() else { return };
    let uneven = Axes {
        start: 8,
        people: 40,
        loads: [0.9; 3],
        arrows: [0.3, 0.4, 0.3, 0.8],
        uneven: true,
        turned: 0,
    };
    let result = run(&uneven.file(), &r, pls(|_| {}));
    assert_eq!(notes(&result, "arrow_from_weights"), ["L3|L1"]);
}

/// Items that make up their axis have no reliability, so nobody can say how much an arrow between two such axes loses. An
/// axis made of two weak axes counts by its first step too.
#[test]
fn cautions_of_pls_know_the_kind_of_an_axis() {
    let Some(r) = rscript() else { return };
    let weak = axes(170, [0.6, 0.5, 0.4], 0.0, 0);
    let made_up = run(
        &weak,
        &r,
        pls(|parts| {
            for i in 0..3 {
                parts["structure"]["constructs"][i]["formative"] = json!(true);
            }
        }),
    );
    for code in ["arrow_from_weights", "arrow_size_unsure"] {
        assert!(notes(&made_up, code).is_empty(), "{code}");
    }
    let made_of_axes = |parts: &mut Value| {
        let all = parts["structure"]["constructs"].as_array_mut().unwrap();
        all.push(json!({"name": "D", "items": [], "parts": [0, 1]}));
        parts["structure"]["paths"] = json!([[3, 2]]);
    };
    let above = run(&weak, &r, pls(made_of_axes));
    assert_eq!(notes(&above, "arrow_size_unsure"), ["L3|L4"]);
    // The weights of the first step can carry an arrow too, and its items can have a loading by chance.
    let of = |start, loads, arrows| {
        let model = Axes {
            start,
            people: 150,
            loads,
            arrows,
            uneven: false,
            turned: 0,
        };
        run(&model.file(), &r, pls(made_of_axes))
    };
    let first = of(729, [0.8, 0.75, 0.7], [0.3, 0.12, 0.08, 0.97]);
    assert_eq!(notes(&first, "arrow_from_weights"), ["L3|L4"]);
    let nothing = of(4, [0.6, 0.5, 0.4], [0.3, 0.0, 0.0, 1.0]);
    assert_eq!(notes(&nothing, "loading_unclear"), ["V6"]);
}

/// The third item of the first axis asks about something else, which leads to the third axis too. The others contradict it
/// by a little (-.07 and -.06), and yet it has a loading of .55. In a file where all items of an axis ask about it, one that
/// is asked the other way round is told apart from it.
#[test]
fn an_item_that_the_others_contradict_is_named() {
    let Some(r) = rscript() else { return };
    let of = |start: u32, turned: usize| {
        let data = file_from(start, "a1,a2,a3,b1,b2,b3,c1,c2,c3", 150, |_, bell| {
            let (a, b, other, c) = (bell.next(), bell.next(), bell.next(), bell.next());
            let b = 0.3 * a + 0.91_f64.sqrt() * b;
            let c = 0.45 * a + 0.45 * other + 0.7 * c;
            let mut cells = Vec::new();
            for (item, about) in [a, a, other, b, b, b, c, c, c].into_iter().enumerate() {
                let load = [0.8_f64, 0.75, 0.7][item % 3];
                cells.push(load * about + (1.0 - load * load).sqrt() * bell.next());
            }
            cells[turned] *= -1.0;
            cells
        });
        let result = run(&data, &r, pls(|_| {}));
        ["item_against", "negative_loading", "loading_unclear"].map(|code| notes(&result, code))
    };
    let named = |item: &str| vec![item.to_string()];
    // Turning an item of another axis round changes nothing for this one.
    assert_eq!(of(1, 4), [named("V3"), named("V5"), vec![]]);
    // Here the other two go along with the third one by a little.
    assert_eq!(of(2, 4), [vec![], named("V5"), vec![]]);
    // The odd item leads the axis with a loading of .99, and the two that belong together have .15 and .04. The odd one is
    // named all the same.
    let led = file_from(10, "a1,a2,a3,b1,b2,b3,c1,c2,c3", 150, |_, bell| {
        let (a, b, other, c) = (bell.next(), bell.next(), bell.next(), bell.next());
        let b = 0.3 * a + 0.91_f64.sqrt() * b;
        let c = 0.1 * a + 0.6 * other + 0.79 * c;
        let mut cells = Vec::new();
        for (item, about) in [a, a, other, b, b, b, c, c, c].into_iter().enumerate() {
            let load = [0.8_f64, 0.75, 0.7][item % 3];
            cells.push(load * about + (1.0 - load * load).sqrt() * bell.next());
        }
        cells
    });
    let result = run(&led, &r, pls(|_| {}));
    assert_eq!(notes(&result, "item_against"), ["V3"]);
    // Between two items nobody has the others behind them, so the one with the smaller loading is named.
    let two = |parts: &mut Value| {
        parts["structure"]["constructs"][0]["items"] = json!(["V3", "V1"]);
    };
    let result = run(&led, &r, pls(two));
    assert_eq!(notes(&result, "item_against"), ["V1"]);
}

/// The second axis leads to nothing, so its weights are chance. They give its third item a loading of -.15, although it goes
/// along with the other two. Nobody should reverse it. If it is asked the other way round, its loading looks right, and
/// then the others contradict it.
#[test]
fn a_loading_against_the_axis_that_is_only_chance_is_told_apart() {
    let Some(r) = rscript() else { return };
    let of = |start: u32, turned: usize| {
        let result = run(&axes(start, [0.6, 0.5, 0.4], 0.0, turned), &r, pls(|_| {}));
        ["item_against", "negative_loading", "loading_unclear"].map(|code| notes(&result, code))
    };
    let named = |item: &str| vec![item.to_string()];
    assert_eq!(of(1, 0), [vec![], vec![], named("V6")]);
    assert_eq!(of(1, 6), [named("V6"), vec![], vec![]]);
    // Here two of the three stand against the one that carries the axis.
    assert_eq!(of(13, 0)[2], ["V4", "V5"]);
}
