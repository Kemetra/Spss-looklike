//! The same analysis for one group at a time has to give what a file with only that group gives, to the last
//! digit. Tests that need R are skipped without it.

use serde_json::{json, Value};
use std::path::PathBuf;
use thesis_studio_core::apart::groups_apart;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::error::CoreResult;
use thesis_studio_core::prepare::prepare;
use thesis_studio_core::r_code::{scripts, RCodeRequest};
use thesis_studio_core::runtime::find_rscript_executable;

const PLACES: [&str; 3] = ["harbour", "hill", "market"];

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    if found.is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

/// Made-up visitors of three places: 90, 70 and 6 of them, with six questions, an age, a shift and gaps.
fn visitors(only: Option<&str>) -> Dataset {
    let mut state = 41u32;
    let mut chance = move || {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(state >> 8) / f64::from(1u32 << 24)
    };
    let mut text = "place,shift,age,q1,q2,q3,q4,q5,q6,rare\n".to_string();
    for row in 0..166 {
        let place = PLACES[match row {
            0..6 => 2,
            _ if row % 16 < 9 => 0,
            _ => 1,
        }];
        let (calm, quick) = (chance(), chance());
        let mut item =
            |mood: f64| (1.0 + 4.0 * (0.6 * mood + 0.4 * chance())).round().min(5.0) as u8;
        let items = [calm, calm, calm, 0.5 * calm + 0.5 * quick, quick, quick].map(&mut item);
        let gap = |i: usize| (row * 7 + i * 13).is_multiple_of(41);
        let items: Vec<String> = (items.iter().enumerate())
            .map(|(i, v)| if gap(i) { String::new() } else { v.to_string() })
            .collect();
        let shift = if chance() < 0.5 { "early" } else { "late" };
        let age = 18 + (40.0 * chance()) as u8;
        // Only the first place has both answers.
        let rare = if place == PLACES[0] && row % 3 == 0 {
            "yes"
        } else {
            "no"
        };
        if only.is_none_or(|wanted| wanted == place) {
            text += &format!("{place},{shift},{age},{},{rare}\n", items.join(","));
        }
    }
    load_built_in_csv("visitors.csv", text.as_bytes()).unwrap()
}

fn request(data: &Dataset, mut parts: Value) -> DataAnalysisRequest {
    parts["token"] = data.summary.token.clone().into();
    serde_json::from_value(parts).unwrap()
}

fn run(data: &Dataset, parts: &Value, r: &std::path::Path) -> CoreResult<DataAnalysisResult> {
    run_analysis(data, &request(data, parts.clone()), r)
}

fn of(parts: &Value, place: &str) -> Value {
    let mut one = parts.clone();
    one["only"] = json!({"column": "V1", "text": place, "groups": 2});
    one
}

#[test]
fn every_group_has_the_numbers_of_a_file_that_holds_it_alone() {
    let Some(r) = rscript() else { return };
    let whole = visitors(None);
    let axes = json!({"constructs": [
        {"name": "Calm", "items": ["V4", "V5", "V6"]}, {"name": "Quick", "items": ["V7", "V8", "V9"]}],
        "paths": [[0, 1]]});
    let analyses = [
        json!({"analysis": "descriptives", "variables": ["V3", "V2"]}),
        json!({"analysis": "compare_groups", "outcome": "V3", "group": "V2"}),
        json!({"analysis": "association", "outcome": "V2", "group": "V4", "categories": ["V4"]}),
        json!({"analysis": "correlation", "variables": ["V3", "V4", "V5"]}),
        json!({"analysis": "regression", "outcome": "V4", "variables": ["V3", "V5", "V2"], "robust": true}),
        json!({"analysis": "reliability", "variables": ["V4", "V5", "V6"]}),
        json!({"analysis": "repeated", "variables": ["V4", "V5", "V6"], "ranks": true}),
        json!({"analysis": "mediation", "outcome": "V8", "model": {"focal": "V3", "mediators": ["V4"], "serial": false}}),
        json!({"analysis": "sem", "structure": axes}),
        json!({"analysis": "pls", "structure": axes}),
    ];
    for parts in analyses {
        // The models of axes draw thousands of samples, so one group has to do.
        let few = usize::from(parts.get("structure").is_some());
        for place in &PLACES[few..2] {
            let apart = run(&whole, &of(&parts, place), &r).unwrap();
            let alone = run(&visitors(Some(place)), &parts, &r).unwrap();
            let name = format!("{} of {place}", parts["analysis"]);
            let numbers =
                |x: &DataAnalysisResult| serde_json::to_value((&x.tables, &x.notes)).unwrap();
            assert_eq!(numbers(&apart), numbers(&alone), "{name}");
            assert_eq!(
                (apart.rows_used, apart.rows_total),
                (alone.rows_used, alone.rows_total)
            );
            let about = apart.only.expect("the result says whom it is about");
            assert_eq!(
                (about.column.as_str(), about.text.as_str(), about.groups),
                ("place", *place, 2)
            );
            assert!(alone.only.is_none());
            // The rows of everybody else, as the file counts them.
            assert_eq!(apart.left_out.len(), 166 - apart.rows_total);
        }
    }
    // The data stay whole.
    let everyone = run(
        &whole,
        &json!({"analysis": "descriptives", "variables": ["V3"]}),
        &r,
    )
    .unwrap();
    assert_eq!(everyone.rows_total, 166);
}

#[test]
fn a_group_goes_with_what_the_person_decided_before() {
    let Some(r) = rscript() else { return };
    let decided = |data: &Dataset| {
        let base = std::sync::Arc::new(data.clone());
        let preparation = serde_json::from_value(json!({
            "missing": [{"column": "V4", "value": 1.0}], "codings": [],
            "axes": [{"key": "S1", "name": "Calm", "items": ["V4", "V5", "V6"], "reversed": ["V6"], "min": 1, "max": 5, "minAnswered": 2}],
            "words": {"coded": "number", "reversed": "reversed"},
            "excluded": [{"type": "range", "column": "V3", "below": 21.0, "above": null}]}));
        prepare(&base, &preparation.unwrap()).unwrap()
    };
    let parts = json!({"analysis": "correlation", "variables": ["V3", "S1"]});
    let whole = decided(&visitors(None));
    let apart = run(&whole, &of(&parts, PLACES[1]), &r).unwrap();
    let alone = run(&decided(&visitors(Some(PLACES[1]))), &parts, &r).unwrap();
    assert_eq!(
        serde_json::to_value(&apart.tables).unwrap(),
        serde_json::to_value(&alone.tables).unwrap()
    );
    // Who was left out of every analysis is told as before, and the other groups are not counted among them.
    assert_eq!(
        apart.preparation.excluded.unwrap().total,
        whole.summary.excluded.unwrap().total
    );
}

#[test]
fn the_groups_are_shown_before_anything_is_calculated() {
    let data = visitors(None);
    let wanted = json!({"analysis": "correlation", "variables": ["V4", "V5"]});
    let groups = groups_apart(&data, &request(&data, wanted.clone()), "V1").unwrap();
    let told: Vec<_> = groups.iter().map(|g| (g.text.as_str(), g.people)).collect();
    assert_eq!(told, [("harbour", 90), ("hill", 70), ("market", 6)]);
    let gaps = |place: &str| {
        let alone = visitors(Some(place));
        let both = alone.columns[3].values.iter().zip(&alone.columns[4].values);
        both.filter(|(a, b)| a.is_none() || b.is_none()).count()
    };
    for group in &groups {
        assert_eq!(
            group.answered,
            group.people - gaps(&group.text),
            "{group:?}"
        );
    }
    assert!(groups[0].answered < groups[0].people);
    // An answer that means "no answer" is no group.
    let coded = json!({"analysis": "correlation", "variables": ["V5", "V6"],
        "missingCodes": [{"column": "V4", "value": 3.0}]});
    let groups = groups_apart(&data, &request(&data, coded), "V4").unwrap();
    assert!(groups.iter().all(|g| g.text != "3"));
    assert!(groups_apart(&data, &request(&data, wanted), "V3").is_err());
}

#[test]
fn a_group_that_cannot_be_analysed_is_refused() {
    let Some(r) = rscript() else { return };
    let data = visitors(None);
    let parts = json!({"analysis": "descriptives", "variables": ["V3"]});
    let error = run(&data, &of(&parts, "valley"), &r).unwrap_err();
    assert!(
        error.to_string().contains("answer_unknown|valley"),
        "{error}"
    );
    // Nobody at the hill gave the second answer: R names what is missing, and nothing is guessed.
    let parts = json!({"analysis": "compare_groups", "outcome": "V3", "group": "V10"});
    assert!(run(&data, &of(&parts, PLACES[0]), &r).is_ok());
    let error = run(&data, &of(&parts, PLACES[1]), &r).unwrap_err();
    assert!(error.to_string().contains("need_two_groups"), "{error}");
}

/// The page asks for the R code with the rows of everybody else beside the group.
#[test]
fn the_r_code_of_a_group_result_gives_its_numbers() {
    let Some(r) = rscript() else { return };
    let data = std::sync::Arc::new(visitors(None));
    for parts in [
        json!({"analysis": "correlation", "variables": ["V3", "V4", "V5"]}),
        json!({"analysis": "reliability", "variables": ["V4", "V5", "V6"]}),
    ] {
        let wanted = of(&parts, PLACES[1]);
        let result = run(&data, &wanted, &r).unwrap();
        let mut asked = request(&data, wanted);
        asked.leave_out = result.left_out.clone();
        let ask = RCodeRequest {
            path: None,
            sheet: None,
            encoding: None,
            reading: None,
            sample_locale: "en".into(),
            sha256: data.summary.sha256.clone(),
            contents: None,
            preparation: serde_json::from_value(json!({"missing": [], "codings": [], "axes": [], "words": {"coded": "number", "reversed": "reversed"}})).unwrap(),
            request: asked,
            locale: "en".into(),
            answers: None,
        };
        let (readable, own) = scripts(&data, &ask, &r, false).unwrap();
        for code in [readable.unwrap(), own.unwrap()] {
            assert_eq!((code.same, code.numbers > 0), (code.numbers, true));
            assert_eq!(
                serde_json::to_value(&code.result.tables).unwrap(),
                serde_json::to_value(&result.tables).unwrap()
            );
        }
    }
}
