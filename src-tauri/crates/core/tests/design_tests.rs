//! How the rows of a file go together, and what that means for each analysis: a study of pairs, the same
//! people at two times, and people of one school. All files are made up. Tests that need R are skipped
//! without it.

use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Arc;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::design::told_of_rows;
use thesis_studio_core::prepare::prepare;
use thesis_studio_core::runtime::find_rscript_executable;

fn has_r() -> bool {
    let found = find_rscript_executable(None).is_some();
    if !found {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

fn rscript() -> PathBuf {
    find_rscript_executable(None).unwrap()
}

/// Numbers from 0 to 1 that are the same in every run.
fn chance() -> impl FnMut() -> f64 {
    let mut state = 77u32;
    move || {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(state >> 8) / f64::from(1u32 << 24)
    }
}

fn csv(names: &[&str], rows: impl Iterator<Item = Vec<f64>>) -> Dataset {
    let mut text = format!("{}\n", names.join(","));
    for row in rows {
        let cells: Vec<String> = row.iter().map(f64::to_string).collect();
        text += &format!("{}\n", cells.join(","));
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

/// 60 branches with a manager (1) and a deputy (2) each. V1 branch, V2 role, V3 to V8 answers from 1 to 5,
/// V9 age, V10 whether they stayed, V11 the size of the branch, which both give alike, V12 a code that only two
/// pairs of rows share, V13 the number of the row, V14 a code that four pairs share.
fn branches() -> Dataset {
    let mut chance = chance();
    let rows = (0..60).flat_map(|branch| {
        let mood = chance() * 2.0;
        let size = (chance() * 90.0).round() + 10.0;
        (1..=2)
            .map(|role| {
                let mut row = vec![f64::from(branch + 100), f64::from(role)];
                row.extend((0..6).map(|_| 1.0 + (mood + chance() * 2.0).round()));
                row.push(25.0 + (chance() * 35.0).round());
                row.push((chance() * 1.2).round());
                row.push(size);
                let number = f64::from(branch * 2 + role);
                let shared_by = |pairs: i32| {
                    if branch < pairs {
                        f64::from(501 + branch)
                    } else {
                        number
                    }
                };
                row.extend([shared_by(2), number, shared_by(4)]);
                row
            })
            .collect::<Vec<_>>()
    });
    let names = [
        "branch", "role", "a1", "a2", "a3", "b1", "b2", "b3", "age", "stayed", "size", "code",
        "row", "family",
    ];
    csv(&names, rows)
}

fn said(data: &Dataset, design: Value) -> Dataset {
    decided(data, json!({ "design": design }))
}

fn decided(data: &Dataset, preparation: Value) -> Dataset {
    let preparation = serde_json::from_value(preparation).unwrap();
    prepare(&Arc::new(data.clone()), &preparation).unwrap()
}

fn request(data: &Dataset, mut parts: Value) -> DataAnalysisRequest {
    parts["token"] = data.summary.token.clone().into();
    serde_json::from_value(parts).unwrap()
}

/// The codes about rows that go together, each with the columns that it names.
fn told(data: &Dataset, parts: Value) -> Vec<String> {
    (told_of_rows(data, &request(data, parts)).into_iter())
        .map(|(code, about)| format!("{code} {about}"))
        .collect()
}

fn run(data: &Dataset, parts: Value) -> DataAnalysisResult {
    run_analysis(data, &request(data, parts), &rscript()).unwrap()
}

/// Every analysis whose tests take a row for a person who has nothing to do with the others.
fn tests_of_rows() -> Vec<Value> {
    let axes = json!({ "constructs": [{ "name": "A", "items": ["V3", "V4", "V5"] }, { "name": "B", "items": ["V6", "V7", "V8"] }], "paths": [[0, 1]] });
    let model = json!({ "focal": "V3", "mediators": ["V4"] });
    let changed = json!({ "focal": "V3", "mediators": [], "moderator": "V4" });
    let mut all = vec![
        json!({ "analysis": "compare_groups", "outcome": "V3", "group": "V2" }),
        json!({ "analysis": "outcomes", "group": "V2", "variables": ["V3", "V4"] }),
        json!({ "analysis": "manova", "group": "V2", "variables": ["V3", "V4"] }),
        json!({ "analysis": "association", "outcome": "V10", "group": "V2" }),
        json!({ "analysis": "factorial", "outcome": "V3", "group": "V2", "second": "V10" }),
        json!({ "analysis": "many_choices", "group": "V2", "variables": ["V10"] }),
        json!({ "analysis": "mediation", "outcome": "V5", "model": model }),
        json!({ "analysis": "moderation", "outcome": "V5", "model": changed }),
        json!({ "analysis": "agreement", "outcome": "V5", "model": changed }),
        json!({ "analysis": "turning", "outcome": "V5", "model": { "focal": "V9", "mediators": [] } }),
        json!({ "analysis": "pls", "structure": axes }),
        json!({ "analysis": "sem", "structure": axes }),
        json!({ "analysis": "fairness", "group": "V2", "structure": axes }),
    ];
    for kind in [
        "correlation",
        "partial",
        "repeated",
        "growth",
        "known_number",
        "preferences",
        "weighted",
        "who_missing",
    ] {
        all.push(json!({ "analysis": kind, "variables": ["V3", "V4"] }));
    }
    for kind in [
        "regression",
        "blocks",
        "importance",
        "logistic",
        "many_answers",
        "counts",
        "waiting",
        "missing_answers",
        "theories",
        "cause_map",
        "must_have",
        "ask",
        "prediction",
        "checkup",
        "shake",
        "recipes",
    ] {
        all.push(json!({ "analysis": kind, "outcome": "V5", "variables": ["V3", "V9"] }));
    }
    for kind in ["clusters", "profiles", "steadiness"] {
        all.push(json!({ "analysis": kind, "variables": ["V3", "V4", "V5"] }));
    }
    for kind in ["mixed_design", "answer_map"] {
        all.push(
            json!({ "analysis": kind, "group": "V2", "outcome": "V10", "variables": ["V3", "V4"] }),
        );
    }
    // Two columns of one person each stand for the two people of a pair: what goes with V5 for one and with V10 for the other.
    all.push(json!({ "analysis": "pair_links", "outcome": "V5", "further": { "others": ["V10"] }, "variables": ["V3", "V4"] }));
    all
}

#[test]
fn every_analysis_that_takes_rows_for_independent_is_tried() {
    let needs: BTreeMap<String, Value> =
        serde_json::from_str(include_str!("../../../resources/analyses/needs.json")).unwrap();
    let tried: Vec<String> = (tests_of_rows().iter())
        .map(|r| r["analysis"].as_str().unwrap().to_string())
        .collect();
    for (kind, about) in needs {
        assert!(about["rows"] != "apart" || tried.contains(&kind), "{kind}");
    }
}

#[test]
fn a_study_of_pairs_is_told_in_every_analysis_that_takes_rows_for_independent() {
    let file = branches();
    let pairs = said(&file, json!({ "rows": "pairs", "unit": "V1" }));
    let apart = said(&file, json!({ "rows": "apart" }));
    for asked in tests_of_rows() {
        assert_eq!(
            told(&pairs, asked.clone()),
            ["rows_not_apart V1"],
            "{asked}"
        );
        assert!(told(&apart, asked.clone()).is_empty(), "{asked}");
        // Nobody has said anything: a sign, and no more than that.
        let sign = told(&file, asked.clone());
        assert!(
            sign == ["matched_rows V1"] || sign == ["rows_may_share V1"],
            "{asked}: {sign:?}"
        );
    }
}

/// The page reads results from before the answer by the same rules (`readToday.ts`), and is tested with this list.
/// After a change of the rules, `THESIS_STUDIO_WRITE_LISTS=1 cargo test --test design_tests` writes it again.
#[test]
fn the_page_and_the_engine_say_the_same_of_every_analysis() {
    let needs: BTreeMap<String, Value> =
        serde_json::from_str(include_str!("../../../resources/analyses/needs.json")).unwrap();
    let file = branches();
    let mut asked = tests_of_rows();
    asked.extend([
        json!({ "analysis": "nested", "outcome": "V5", "group": "V1", "variables": ["V3"] }),
        json!({ "analysis": "nested", "outcome": "V5", "group": "V9", "variables": ["V3"] }),
        json!({ "analysis": "many_choices", "variables": ["V10"] }),
        json!({ "analysis": "regression", "outcome": "V5", "variables": ["V3", "V11"] }),
        json!({ "analysis": "correlation", "variables": ["V11", "V3"] }),
        json!({ "analysis": "clusters", "variables": ["V3", "V4", "V11"] }),
        json!({ "analysis": "factorial", "outcome": "V3", "group": "V2", "second": "V1" }),
        json!({ "analysis": "moderation", "outcome": "V5", "model": { "focal": "V3", "mediators": [], "moderator": "V11" } }),
        json!({ "analysis": "compare_groups", "outcome": "V3", "group": "V2", "further": { "others": ["V11"] } }),
        json!({ "analysis": "pls", "structure": { "constructs": [{ "name": "A", "items": ["V3", "V11"] }, { "name": "B", "items": ["V6", "V7"] }], "paths": [[0, 1]] } }),
        json!({ "analysis": "cause_map", "outcome": "V5", "map": { "nodes": [{ "name": "V3", "hidden": false }, { "name": "V11", "hidden": false }], "arrows": [] } }),
    ]);
    for kind in needs.keys() {
        if !asked.iter().any(|a| a["analysis"] == **kind) {
            asked.push(json!({ "analysis": kind, "variables": ["V3", "V4"] }));
        }
    }
    let designs = [
        json!({ "rows": "apart", "unit": null }),
        json!({ "rows": "pairs", "unit": "V1" }),
        json!({ "rows": "times", "unit": "V1" }),
        json!({ "rows": "places", "unit": "V1" }),
        json!({ "rows": "pairs", "unit": "V12" }),
        json!({ "rows": "places", "unit": "V12" }),
        json!({ "rows": "pairs", "unit": "V14" }),
        json!({ "rows": "pairs", "unit": "V13" }),
        json!({ "rows": "pairs", "unit": null }),
        json!({ "rows": "places", "unit": null }),
    ];
    let files: Vec<Dataset> = designs.iter().map(|d| said(&file, d.clone())).collect();
    let list = json!({
        "columns": file.summary.columns.iter().map(|c| &c.name).collect::<Vec<_>>(),
        "rows": file.summary.rows,
        "designs": designs.iter().zip(&files).map(|(d, f)| json!({ "design": d, "found": f.summary.design })).collect::<Vec<_>>(),
        "asked": asked.iter().map(|a| json!({ "request": a, "told": files.iter().map(|f| told(f, a.clone())).collect::<Vec<_>>() })).collect::<Vec<_>>(),
    });
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/data/rows_told.json");
    if std::env::var_os("THESIS_STUDIO_WRITE_LISTS").is_some() {
        // One analysis on each line, so that a change can be read.
        let asked = list["asked"]
            .as_array()
            .unwrap()
            .iter()
            .map(Value::to_string);
        let mut text = format!(
            "{{\"columns\":{},\"rows\":{},\"designs\":{},\"asked\":[\n",
            list["columns"], list["rows"], list["designs"]
        );
        text += &asked.collect::<Vec<_>>().join(",\n");
        std::fs::write(&path, text + "\n]}\n").unwrap();
    }
    let kept: Value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
    assert_eq!(kept["designs"], list["designs"]);
    for (kept, now) in std::iter::zip(
        kept["asked"].as_array().unwrap(),
        list["asked"].as_array().unwrap(),
    ) {
        assert_eq!(kept, now);
    }
    assert_eq!(kept, list);
}

#[test]
fn an_analysis_that_allows_for_the_design_or_only_counts_goes_on() {
    let file = branches();
    let pairs = said(&file, json!({ "rows": "pairs", "unit": "V1" }));
    let inside = |place: &str| json!({ "analysis": "nested", "outcome": "V5", "group": place, "variables": ["V3"] });
    assert!(told(&pairs, inside("V1")).is_empty());
    // Another place does not allow for the pairs.
    assert_eq!(told(&pairs, inside("V9")), ["rows_not_apart V1"]);
    let describe = json!({ "analysis": "descriptives", "variables": ["V3"] });
    assert_eq!(told(&pairs, describe.clone()), ["rows_counted V1"]);
    assert!(told(&file, describe).is_empty());
    let judged = json!({ "analysis": "raters", "variables": ["V3", "V4"] });
    assert!(told(&pairs, judged).is_empty());
}

#[test]
fn what_is_said_of_chance_is_kept_and_changes_nothing() {
    let rows = json!({ "rows": "pairs", "unit": "V1" });
    let without = said(&branches(), rows.clone());
    let asked = json!({ "analysis": "compare_groups", "outcome": "V3", "group": "V2" });
    for chance in [
        json!({ "decided": true, "groups": ["V2", "V10"] }),
        json!({ "decided": true, "groups": null }),
        json!({ "decided": false, "groups": null }),
    ] {
        let mut design = rows.clone();
        design["chance"] = chance;
        let data = said(&branches(), design.clone());
        let kept = serde_json::to_value(&data.preparation).unwrap();
        assert_eq!(kept["design"], design);
        assert_eq!(data.summary.design, without.summary.design);
        assert_eq!(told(&data, asked.clone()), told(&without, asked.clone()));
    }
    // Where nobody said it, nothing is written down.
    let kept = serde_json::to_value(&without.preparation).unwrap();
    assert_eq!(kept["design"], rows);
}

#[test]
fn both_people_in_one_row_are_no_longer_two_rows() {
    let join = json!({ "unit": "V1", "role": "V2", "first": "1", "second": "2" });
    let data = decided(
        &branches(),
        json!({ "design": { "rows": "pairs", "unit": "V1" }, "joined": join }),
    );
    let change = json!({ "analysis": "repeated", "variables": ["V3a", "V3b"] });
    assert!(told(&data, change).is_empty());
    assert_eq!(data.summary.design.as_ref().unwrap().shared, 0);
}

#[test]
fn one_person_of_each_pair_stands_alone() {
    if !has_r() {
        return;
    }
    let pairs = said(&branches(), json!({ "rows": "pairs", "unit": "V1" }));
    let both = json!({ "analysis": "correlation", "variables": ["V3", "V6"] });
    let mut managers = both.clone();
    managers["only"] = json!({ "column": "V2", "text": "1", "groups": 1 });
    let codes = |parts: Value| -> Vec<String> {
        (run(&pairs, parts).notes.into_iter())
            .map(|n| n.code)
            .filter(|c| c.starts_with("rows_"))
            .collect()
    };
    assert_eq!(codes(both), ["rows_not_apart"]);
    assert!(codes(managers).is_empty());
}

/// 12 schools with 15 students each. V1 school, V2 to V4 answers, V5 the type of the school, V6 sex.
fn schools() -> Dataset {
    let mut chance = chance();
    let rows = (0..180).map(|i| {
        let school = i / 15;
        let mut row = vec![f64::from(school + 1)];
        row.extend((0..3).map(|_| 1.0 + (chance() * 4.0).round()));
        row.push(f64::from(1 + school % 2));
        row.push(f64::from(1 + i % 2));
        row
    });
    csv(&["school", "x", "y", "z", "type", "sex"], rows)
}

#[test]
fn what_is_the_same_in_a_whole_school_is_no_answer_of_its_students() {
    let file = schools();
    let places = said(&file, json!({ "rows": "places", "unit": "V1" }));
    let by = |group: &str| json!({ "analysis": "compare_groups", "outcome": "V2", "group": group });
    assert_eq!(told(&places, by("V6")), ["places_ignored V1"]);
    assert_eq!(
        told(&places, by("V5")),
        ["same_for_place V5", "places_ignored V1"]
    );
    // The schools themselves are compared, and then their students are the people inside each.
    assert!(told(&places, by("V1")).is_empty());
    let factors = json!({ "analysis": "regression", "outcome": "V2", "variables": ["V3", "V5"] });
    assert_eq!(
        told(&places, factors),
        ["same_for_place V5", "places_ignored V1"]
    );
    // The file alone does not show that a school is more than an answer, so the app says nothing by itself.
    assert!(told(&file, by("V5")).is_empty());
    assert_eq!(file.summary.design_sign, None);
}

#[test]
fn an_answer_that_few_people_gave_is_not_one_of_the_place() {
    let places = |file: &Dataset| said(file, json!({ "rows": "places", "unit": "V1" }));
    let by = json!({ "analysis": "compare_groups", "outcome": "V2", "group": "V3" });
    // `school` and `few`: which school a pupil goes to, and whether the pupil gave the rare answer.
    let file = |rows: u32, few: fn(u32) -> bool| {
        let mut chance = chance();
        let row = |i| {
            vec![
                f64::from(1 + i % 12),
                (chance() * 9.0).round(),
                f64::from(1 + u8::from(few(i))),
            ]
        };
        csv(&["school", "x", "few"], (0..rows).map(row))
    };
    // 3 of 180 and 18 of 1,000 pupils, spread over the schools.
    for data in [file(180, |i| i % 61 == 7), file(1000, |i| i % 56 == 3)] {
        assert_eq!(told(&places(&data), by.clone()), ["places_ignored V1"]);
    }
    // One school in twelve, where one pupil was typed in wrongly.
    let data = file(600, |i| i % 12 == 5 && i != 5);
    assert_eq!(
        told(&places(&data), by.clone()),
        ["same_for_place V3", "places_ignored V1"]
    );
    // Half of the schools: up to one pupil in fifty may be typed in wrongly, and no more.
    let data = file(600, |i| (i % 12 < 6) != (i % 50 == 7));
    assert_eq!(
        told(&places(&data), by.clone()),
        ["same_for_place V3", "places_ignored V1"]
    );
    let data = file(600, |i| (i % 12 < 6) != (i % 25 == 7));
    assert_eq!(told(&places(&data), by.clone()), ["places_ignored V1"]);
    // Two pupils of each school. With 9 schools that alone says too little.
    let two = |schools: u32| {
        let row = |i: u32| {
            let school = i / 2;
            vec![
                f64::from(1 + school),
                f64::from(i % 5),
                f64::from(1 + school % 2),
            ]
        };
        csv(&["school", "x", "type"], (0..schools * 2).map(row))
    };
    assert_eq!(told(&places(&two(9)), by.clone()), ["places_ignored V1"]);
    assert_eq!(
        told(&places(&two(12)), by),
        ["same_for_place V3", "places_ignored V1"]
    );
}

#[test]
fn a_code_with_two_rows_each_is_a_sign_without_a_role() {
    let mut chance = chance();
    let rows: Vec<Vec<f64>> = (0..120)
        .map(|i| {
            vec![
                f64::from(500 + i / 2),
                1.0 + (chance() * 4.0).round(),
                18.0 + (chance() * 40.0).round(),
            ]
        })
        .collect();
    let data = csv(&["family", "x", "age"], rows.into_iter());
    let sign = data.summary.design_sign.clone().unwrap();
    assert_eq!((sign.unit.as_str(), sign.role), ("V1", None));
    let ask = json!({ "analysis": "correlation", "variables": ["V2", "V3"] });
    assert_eq!(told(&data, ask), ["rows_may_share V1"]);
}

#[test]
fn a_file_shows_a_sign_and_never_an_answer() {
    let sign = branches().summary.design_sign.unwrap();
    assert_eq!(
        (sign.unit.as_str(), sign.role.as_deref()),
        ("V1", Some("V2"))
    );
    let data = said(&branches(), json!({ "rows": "apart" }));
    assert_eq!(
        (
            data.summary.design_sign,
            data.summary.design.unwrap().shared
        ),
        (None, 0)
    );
    // It still helps to put the pairs in one row, and is gone when that is done.
    let data = said(&branches(), json!({ "rows": "pairs", "unit": "V1" }));
    assert_eq!(
        data.summary.design_sign.unwrap().role.as_deref(),
        Some("V2")
    );
    // The same people at three times: no column tells two of them apart by itself.
    let mut chance = chance();
    let times = (0..120).map(|i| {
        vec![
            f64::from(i % 40),
            f64::from(1 + i / 40),
            (chance() * 9.0).round(),
        ]
    });
    let sign = csv(&["who", "time", "mark"], times)
        .summary
        .design_sign
        .unwrap();
    assert_eq!((sign.unit.as_str(), sign.role), ("V1", None));
}

#[test]
fn people_without_a_partner_give_no_sign() {
    // Ages, incomes, cities and 40 answers, in 60 made-up files.
    let mut chance = chance();
    for file in 0..60 {
        let people = 40 + file * 5;
        let names: Vec<String> = (0..45).map(|i| format!("c{i}")).collect();
        let names: Vec<&str> = names.iter().map(String::as_str).collect();
        let data = csv(
            &names,
            (0..people).map(|i| {
                let mut row = vec![f64::from(i), 18.0 + (chance() * 40.0).round()];
                row.push((chance() * f64::from(people) / 2.0).round());
                row.push((chance() * 12.0).round());
                row.push(1.0 + (chance() * 1.3).round());
                row.extend((0..40).map(|_| 1.0 + (chance() * 4.0).round()));
                row
            }),
        );
        assert_eq!(data.summary.design_sign, None, "file {file}");
    }
}

#[test]
fn an_answer_without_a_column_is_kept_and_told() {
    let pairs = said(&branches(), json!({ "rows": "pairs" }));
    let ask = json!({ "analysis": "correlation", "variables": ["V3", "V6"] });
    assert_eq!(told(&pairs, ask.clone()), ["rows_not_apart "]);
    // One group alone may be one person of each pair, which nobody can tell here.
    let mut managers = ask;
    managers["only"] = json!({ "column": "V2", "text": "1", "groups": 1 });
    assert_eq!(told(&pairs, managers), ["rows_may_share "]);
}

#[test]
fn a_few_rows_that_go_together_do_not_take_the_result_away() {
    let mut chance = chance();
    // Three of 150 people answered twice.
    let rows = (0..153).map(|i| {
        vec![
            f64::from(i % 150),
            (chance() * 9.0).round(),
            (chance() * 9.0).round(),
        ]
    });
    let data = said(
        &csv(&["who", "x", "y"], rows),
        json!({ "rows": "times", "unit": "V1" }),
    );
    let ask = json!({ "analysis": "correlation", "variables": ["V2", "V3"] });
    assert_eq!(told(&data, ask), ["rows_may_share V1"]);
}

#[test]
fn the_answer_changes_no_number_and_stands_in_the_result() {
    if !has_r() {
        return;
    }
    let file = branches();
    let pairs = said(&file, json!({ "rows": "pairs", "unit": "V1" }));
    let ask = json!({ "analysis": "regression", "outcome": "V5", "variables": ["V3", "V9"] });
    let (before, after) = (run(&file, ask.clone()), run(&pairs, ask));
    let numbers = |r: &DataAnalysisResult| serde_json::to_value(&r.tables).unwrap();
    assert_eq!(numbers(&before), numbers(&after));
    assert!(before.preparation.design.is_none());
    let design = serde_json::to_value(after.preparation.design).unwrap();
    assert_eq!(
        design,
        json!({ "rows": "pairs", "unit": "branch", "units": 60, "shared": 120 })
    );
}

#[test]
fn a_place_with_one_person_each_is_refused() {
    if !has_r() {
        return;
    }
    // Nothing can be said about people inside places when every place holds one of them.
    let data = csv(
        &["who", "x", "y"],
        (0..40).map(|i| vec![f64::from(i), f64::from(i % 7), f64::from((i * 3) % 11)]),
    );
    let ask = json!({ "analysis": "nested", "outcome": "V3", "group": "V1", "variables": ["V2"] });
    let error = run_analysis(&data, &request(&data, ask), &rscript()).unwrap_err();
    assert!(error.to_string().contains("one_per_place"), "{error}");
}
