//! Sample sizes against published ones, and a rehearsal against the power that theory gives.

use serde_json::{json, Value};
use std::path::PathBuf;
use thesis_studio_core::error::CoreResult;
use thesis_studio_core::planning::{rehearse, sample_size, PlanResult};
use thesis_studio_core::runtime::find_rscript_executable;

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    assert!(
        found.is_some() || std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none(),
        "R is required here but was not found"
    );
    found
}

fn plan(r: &std::path::Path, extra: Value) -> CoreResult<PlanResult> {
    let mut plan = json!({ "alpha": 0.05, "power": 0.8 });
    for (k, v) in extra.as_object().unwrap() {
        plan[k] = v.clone();
    }
    sample_size(&serde_json::from_value(plan).unwrap(), r)
}

fn code(result: CoreResult<PlanResult>) -> String {
    result.unwrap_err().to_string()
}

#[test]
fn sizes_are_the_published_ones() {
    let Some(r) = rscript() else { return };
    // G*Power 3.1 gives the same numbers; Cohen (1992), table 2, rounds a few of them by hand.
    let cases = [
        (json!({ "question": "two_groups" }), [788., 128., 52.]),
        (json!({ "question": "paired" }), [199., 34., 15.]),
        (
            json!({ "question": "many_groups", "groups": 3 }),
            [969., 159., 66.],
        ),
        (json!({ "question": "relationship" }), [782., 84., 29.]),
        (
            json!({ "question": "regression", "predictors": 3 }),
            [550., 77., 36.],
        ),
        (
            json!({ "question": "categories", "rows": 2, "cols": 2 }),
            [785., 88., 32.],
        ),
    ];
    for (question, expected) in cases {
        let result = plan(&r, question.clone()).unwrap();
        for (row, n) in ["small", "medium", "large"].iter().zip(expected) {
            assert_eq!(
                result.value("needed", row, "n"),
                Some(n),
                "{question} {row}"
            );
        }
    }
}

#[test]
fn a_population_needs_a_known_number_of_answers() {
    let Some(r) = rscript() else { return };
    let of = |extra: Value| plan(&r, extra).unwrap();
    let everyone = of(json!({ "question": "describe", "usable": 0.8 }));
    assert_eq!(everyone.value("needed", "usual", "n"), Some(385.));
    assert_eq!(everyone.value("needed", "usual", "invite"), Some(482.));
    // Never more invitations than there are people.
    let small = of(json!({ "question": "describe", "population": 500, "usable": 0.2 }));
    assert_eq!(small.value("needed", "usual", "n"), Some(218.));
    assert_eq!(small.value("needed", "usual", "invite"), Some(500.));
    assert!(code(plan(
        &r,
        json!({ "question": "describe", "population": 50, "available": 60 })
    ))
    .contains("more_than_population"));
}

#[test]
fn the_people_at_hand_and_the_effect_they_can_show_agree() {
    let Some(r) = rscript() else { return };
    let given = plan(
        &r,
        json!({ "question": "two_groups", "share": 0.3, "available": 120 }),
    )
    .unwrap();
    let seen = given.value("available", "available", "effect").unwrap();
    let back = plan(
        &r,
        json!({ "question": "two_groups", "share": 0.3, "effect": seen }),
    )
    .unwrap();
    assert_eq!(back.value("needed", "own", "n"), Some(120.));
    assert!(
        code(plan(&r, json!({ "question": "two_groups", "effect": 9 }))).contains("plan_number")
    );
}

fn study(tests: Value, people: u32) -> Value {
    json!({
        "people": people, "seed": 11,
        "axes": [
            { "items": 1, "points": 5, "alpha": 0.8 }, { "items": 1, "points": 5, "alpha": 0.8 },
            { "items": 1, "points": 5, "alpha": 0.8 }, { "items": 10, "points": 5, "alpha": 0.8 },
        ],
        "groups": [[0.5, 0.5]],
        "tests": tests,
    })
}

#[test]
fn a_rehearsal_finds_a_truth_as_often_as_theory_says() {
    let Some(r) = rscript() else { return };
    let tests = json!([
        { "type": "pair", "first": 0, "second": 1, "size": 0.3 },
        { "type": "groups", "axis": 2, "group": 0, "size": -0.5 },
        { "type": "pair", "first": 0, "second": 2, "size": 0.0 },
        { "type": "pair", "first": 3, "second": 1, "size": 0.0 },
    ]);
    let result = rehearse(&serde_json::from_value(study(tests, 100)).unwrap(), &r).unwrap();
    let found = |row: &str| result.value("tests", row, "found").unwrap();
    // Exact power at 100 people: 86.5% for r = .3 and 69.7% for d = .5. 1000 repeats stay within 5.
    assert!((found("1") - 86.5).abs() < 5., "{}", found("1"));
    assert!((found("2") - 69.7).abs() < 5., "{}", found("2"));
    assert!(result.value("tests", "2", "mean").unwrap() < -0.4);
    for nothing in ["3", "4"] {
        assert!((found(nothing) - 5.).abs() < 3., "{}", found(nothing));
    }
    let alpha = result.value("alpha", "4", "typical").unwrap();
    assert!((alpha - 0.8).abs() < 0.03, "{alpha}");
    // More people never leave a clear relationship harder to find.
    assert!(result.value("size:200", "1", "found") > result.value("size:50", "1", "found"));
}

#[test]
fn a_rehearsal_refuses_truths_that_cannot_all_hold() {
    let Some(r) = rscript() else { return };
    let run = |tests: Value, people: u32| {
        code(rehearse(
            &serde_json::from_value(study(tests, people)).unwrap(),
            &r,
        ))
    };
    let clash = json!([
        { "type": "pair", "first": 0, "second": 1, "size": 0.9 },
        { "type": "pair", "first": 1, "second": 2, "size": 0.9 },
        { "type": "pair", "first": 0, "second": 2, "size": -0.9 },
    ]);
    assert!(run(clash, 100).contains("truths_clash"));
    let circle = json!([
        { "type": "factors", "outcome": 0, "factors": [1], "sizes": [0.3] },
        { "type": "factors", "outcome": 1, "factors": [0], "sizes": [0.3] },
    ]);
    assert!(run(circle, 100).contains("truths_circle"));
    let strong =
        json!([{ "type": "factors", "outcome": 0, "factors": [1, 2], "sizes": [0.8, 0.8] }]);
    assert!(run(strong, 100).contains("truths_too_strong"));
    let twice = json!([{ "type": "factors", "outcome": 0, "factors": [0], "sizes": [0.3] }]);
    assert!(run(twice, 100).contains("same_column_twice"));
    assert!(run(json!([]), 100).contains("plan_number"));
}
