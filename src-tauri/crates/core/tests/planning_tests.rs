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
fn two_groups_measured_twice_need_what_their_design_says() {
    let Some(r) = rscript() else { return };
    let of = |extra: Value| {
        let mut plan_of = json!({ "question": "groups_twice", "effect": 0.5 });
        for (k, v) in extra.as_object().unwrap() {
            plan_of[k] = v.clone();
        }
        plan(&r, plan_of).unwrap()
    };
    // In R, power.t.test(delta = 0.5, sd = sqrt(2 * (1 - r)), power = 0.8) gives 88.88 and 51.21 in each group.
    for (alike, each) in [(0.3, 89.), (0.6, 52.)] {
        let result = of(json!({ "alike": alike }));
        assert_eq!(result.value("needed", "own", "smaller"), Some(each));
        assert_eq!(result.value("needed", "own", "n"), Some(2. * each));
    }
    // With the first scores as a covariate the spread is sqrt(1 - r^2), and never more people are needed.
    let covariate = of(json!({ "alike": 0.6, "covariate": true }));
    assert_eq!(covariate.value("needed", "own", "smaller"), Some(42.));
    // Scores that have nothing to do with one another: the first ones help nobody, and the changes cost twice the people.
    let without = plan(&r, json!({ "question": "two_groups" })).unwrap();
    let nothing = of(json!({ "alike": 0.0, "covariate": true }));
    assert_eq!(
        nothing.value("needed", "medium", "n"),
        without.value("needed", "medium", "n")
    );
    assert_eq!(
        of(json!({ "alike": 0.0 })).value("needed", "own", "smaller"),
        Some(127.)
    );
    // The effect that these people can show needs these people.
    let seen = of(json!({ "alike": 0.6, "share": 0.3, "available": 120 }))
        .value("available", "available", "effect")
        .unwrap();
    let back = of(json!({ "alike": 0.6, "share": 0.3, "effect": seen }));
    assert_eq!(back.value("needed", "own", "n"), Some(120.));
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

/// Relationships that nobody supposed take what value they must, so they refuse no study.
#[test]
fn a_rehearsal_takes_every_study_whose_truths_can_all_hold() {
    let Some(r) = rscript() else { return };
    let run = |tests: Vec<Value>, people: u32| {
        let mut plan = study(json!(tests), people);
        plan["axes"] = json!(vec![json!({ "items": 1, "points": 5, "alpha": 0.8 }); 8]);
        rehearse(&serde_json::from_value(plan).unwrap(), &r).unwrap()
    };
    let pair = |first: u32, second: u32, size: f64| json!({ "type": "pair", "first": first, "second": second, "size": size });
    let near = |result: &PlanResult, test: usize, exact: f64| {
        let found = result.value("tests", &test.to_string(), "found").unwrap();
        assert!((found - exact).abs() < 5., "{test}: {found}");
    };
    // One axis with four strong relationships: the four others cannot be unrelated.
    let star = run((1..=4).map(|i| pair(0, i, 0.5)).collect(), 30);
    (1..=4).for_each(|test| near(&star, test, 82.6));
    // Eight results of one group.
    let group = |axis| json!({ "type": "groups", "axis": axis, "group": 0, "size": 0.8 });
    let results = run((0..8).map(group).collect(), 60);
    (1..=8).for_each(|test| near(&results, test, 86.2));
    // A ring, which takes many rounds until everything fits.
    let ring = [
        (0, 1, -0.5),
        (0, 2, -0.5),
        (0, 3, 0.3),
        (1, 2, -0.3),
        (1, 3, 0.3),
    ];
    let ring = run(ring.map(|(a, b, size)| pair(a, b, size)).to_vec(), 100);
    (3..=5).for_each(|test| near(&ring, test, 86.5));
}

/// Everybody one by one, unless the design says otherwise.
fn compared(designs: Vec<Value>, seed: u32) -> Value {
    let tests = json!([
        { "type": "groups", "axis": 0, "group": 0, "size": 0.5 },
        { "type": "pair", "first": 3, "second": 1, "size": 0.3 },
        { "type": "groups", "axis": 2, "group": 0, "size": 0.0 },
    ]);
    let mut plan = study(tests, 100);
    plan["seed"] = json!(seed);
    let full = |d: Value| {
        let mut all = json!({ "people": 200, "places": null, "alike": 0.0, "leave": 0.0, "missing": 0.0, "alpha": null, "whole": [] });
        for (k, v) in d.as_object().unwrap() {
            all[k] = v.clone();
        }
        all
    };
    plan["designs"] = designs.into_iter().map(full).collect();
    plan
}

fn compare(r: &std::path::Path, designs: Vec<Value>, seed: u32) -> CoreResult<PlanResult> {
    rehearse(&serde_json::from_value(compared(designs, seed)).unwrap(), r)
}

#[test]
fn designs_find_a_truth_as_often_as_theory_says() {
    let Some(r) = rscript() else { return };
    let classes = |places: u32| json!({ "places": places, "alike": 0.1, "whole": [0] });
    let result = compare(
        &r,
        vec![
            classes(20),
            classes(10),
            json!({}),
            json!({ "people": 120, "leave": 0.3 }),
        ],
        5,
    )
    .unwrap();
    let of = |design: usize, test: usize, name: &str| of(&result, design, test, name);
    // Exact power from the noncentral t distribution (scripts/design_comparison.R): a t test of the averages
    // of the classes, a usual t test, and its average over how many are left.
    for (design, exact) in [(1, 68.0), (2, 44.7), (3, 94.0), (4, 61.7)] {
        let (found, error) = (of(design, 1, "found"), of(design, 1, "found_error"));
        assert!((found - exact).abs() < 1.7 * error, "{design}: {found}");
        assert!(error > 0.5 && error < 3.5, "{design}: {error}");
        // Nothing is there, so about 5% are false alarms.
        assert!((of(design, 3, "found") - 5.).abs() < 3., "{design}");
    }
    assert!((of(4, 1, "n") - 84.).abs() < 1.);
    assert_eq!(result.value("design_change:1:2", "1", "clear"), Some(1.));
    assert_eq!(result.value("design_change:1:2", "3", "clear"), Some(0.));
    let change = result.value("design_change:1:2", "1", "change").unwrap();
    assert!((change - (of(2, 1, "found") - of(1, 1, "found"))).abs() < 1e-9);
}

#[test]
fn a_design_keeps_its_numbers_whatever_stands_beside_it() {
    let Some(r) = rscript() else { return };
    let first = json!({ "places": 20, "alike": 0.05, "leave": 0.1, "missing": 0.05 });
    let with = |second: Value, seed: u32| compare(&r, vec![first.clone(), second], seed).unwrap();
    let rows = |result: &PlanResult, table: &str| -> Vec<_> {
        let of = |t: &&thesis_studio_core::planning::PlanRow| t.table == table;
        result.rows.iter().filter(of).cloned().collect()
    };
    let one = with(json!({ "alpha": 0.5 }), 9);
    assert_eq!(one.rows, with(json!({ "alpha": 0.5 }), 9).rows);
    let other = with(json!({ "people": 60 }), 9);
    assert_eq!(rows(&one, "design:1").len(), 3);
    assert_eq!(rows(&one, "design:1"), rows(&other, "design:1"));
    assert_ne!(rows(&one, "design:2"), rows(&other, "design:2"));
    assert_ne!(
        rows(&one, "design:1"),
        rows(&with(json!({}), 10), "design:1")
    );
    // Reliability is the one that was asked for, and empty answers cost people.
    let alpha = one.value("design_alpha:2", "4", "typical").unwrap();
    assert!((alpha - 0.5).abs() < 0.04, "{alpha}");
    assert!(one.value("design:1", "2", "n") < one.value("design:1", "1", "n"));
}

#[test]
fn five_places_are_enough_for_factors_that_differ_inside_them() {
    let Some(r) = rscript() else { return };
    let mut plan = compared(vec![json!({ "places": 5, "alike": 0.1 })], 3);
    plan["tests"] = json!([
        { "type": "factors", "outcome": 0, "factors": [1, 2, 3], "sizes": [0.3, 0.2, 0.2] },
        { "type": "groups", "axis": 0, "group": 0, "size": 0.5 },
    ]);
    let result = rehearse(&serde_json::from_value(plan).unwrap(), &r).unwrap();
    for row in ["1", "2", "3", "4"] {
        assert_eq!(result.value("design:1", row, "failed"), Some(0.), "{row}");
        assert!(
            result.value("design:1", row, "found").unwrap() > 50.,
            "{row}"
        );
    }
}

/// Designs beside each other with hypotheses and groups of their own.
fn designs_of(groups: Value, tests: Value, designs: Vec<Value>) -> CoreResult<PlanResult> {
    let mut plan = compared(designs, 5);
    plan["groups"] = groups;
    plan["tests"] = tests;
    rehearse(
        &serde_json::from_value(plan).unwrap(),
        &rscript().expect("R"),
    )
}

fn of(result: &PlanResult, design: usize, test: usize, name: &str) -> f64 {
    let table = format!("design:{design}");
    result.value(&table, &test.to_string(), name).unwrap()
}

#[test]
fn a_group_of_whole_places_does_not_turn_a_relationship_around() {
    if rscript().is_none() {
        return;
    }
    let both = |d: f64, r: f64| {
        json!([
            { "type": "groups", "axis": 0, "group": 0, "size": d },
            { "type": "groups", "axis": 1, "group": 0, "size": d },
            { "type": "pair", "first": 0, "second": 1, "size": r },
        ])
    };
    let half = json!([[0.5, 0.5]]);
    let classes = |people: u32, alike: f64| json!({ "people": people, "places": people / 10, "alike": alike, "whole": [0] });
    // The two axes have nothing to do with each other over all, so about 5% are false alarms.
    let inside = json!({ "places": 20, "alike": 0.1 });
    let nothing = designs_of(
        half.clone(),
        both(0.5, 0.0),
        vec![inside, classes(200, 0.1), classes(600, 0.1)],
    )
    .unwrap();
    for design in 1..=3 {
        let found = of(&nothing, design, 3, "found");
        assert!((found - 5.).abs() < 2.8, "{design}: {found}");
    }
    let strong = designs_of(half.clone(), both(0.8, 0.3), vec![classes(200, 0.1)]).unwrap();
    let middle = (of(&strong, 1, 3, "low") + of(&strong, 1, 3, "high")) / 2.;
    assert!((middle - 0.3).abs() < 0.02, "{middle}");
    // Averages that rise and fall together cannot be unrelated when nothing else tells the places apart.
    for (d, r, alike) in [(0.8, 0.0, 0.1), (0.5, 0.3, 0.0)] {
        let result = designs_of(
            half.clone(),
            both(d, r),
            vec![json!({}), classes(200, alike)],
        );
        assert!(code(result).contains("clash_in_places|2"));
    }
    // Three results of one program: nobody supposed how they go together, so nothing can clash. A chain
    // of two hypotheses leaves the third relationship open too.
    let result = |axis: u32| json!({ "type": "groups", "axis": axis, "group": 0, "size": 0.5 });
    let pair = |second: u32| json!({ "type": "pair", "first": 1, "second": second, "size": 0.0 });
    let alone = json!([result(0), result(1), result(2)]);
    let chain = json!([result(0), result(1), result(2), pair(0), pair(2)]);
    for (tests, alike) in [(alone, 0.02), (chain, 0.08)] {
        let count = tests.as_array().unwrap().len();
        let result = designs_of(half.clone(), tests, vec![classes(200, alike)]).unwrap();
        for test in 1..=3 {
            assert!(of(&result, 1, test, "found") > 65.);
        }
        for test in 4..=count {
            assert!((of(&result, 1, test, "found") - 5.).abs() < 2.8);
        }
    }
    // So alike inside a place that a difference between its people has no room.
    let inside = json!({ "places": 20, "alike": 0.45, "alpha": 0.5 });
    let mut plan = compared(vec![inside], 5);
    plan["tests"] = both(0.8, 0.0);
    plan["axes"] = json!([{ "items": 8, "points": 5, "alpha": 0.8 }, { "items": 8, "points": 5, "alpha": 0.8 }]);
    let result = rehearse(&serde_json::from_value(plan).unwrap(), &rscript().unwrap());
    assert!(code(result).contains("clash_inside|1"));
}

#[test]
fn every_part_of_the_model_of_places_is_there() {
    if rscript().is_none() {
        return;
    }
    // Exact power of an F test of the averages of the places (noncentral F with 2 and 6 degrees of freedom).
    let three = designs_of(
        json!([[1. / 3., 1. / 3., 1. / 3.]]),
        json!([{ "type": "groups", "axis": 0, "group": 0, "size": -0.14 }]),
        vec![json!({ "people": 180, "places": 9, "alike": 0.1, "whole": [0] })],
    )
    .unwrap();
    assert!((of(&three, 1, 1, "found") - 58.4).abs() < 5.);

    // The score, and not only the axis, shows the ICC: power of a t test of the averages with an ICC of .30.
    let score = designs_of(
        json!([[0.5, 0.5]]),
        json!([{ "type": "groups", "axis": 3, "group": 0, "size": 0.8 }]),
        vec![json!({ "places": 10, "alike": 0.3, "alpha": 0.5, "whole": [0] })],
    )
    .unwrap();
    let found = of(&score, 1, 1, "found");
    assert!((found - 27.6).abs() < 5., "{found}");

    // Few large places: whoever takes these people for independent finds something far too often.
    // Many small ones: half of what is known about the relationship lies between them.
    let pairs = designs_of(
        json!([[0.5, 0.5]]),
        json!([
            { "type": "pair", "first": 0, "second": 1, "size": 0.3 },
            { "type": "pair", "first": 0, "second": 2, "size": 0.0 },
            { "type": "factors", "outcome": 3, "factors": [0, 2], "sizes": [0.3, 0.0] },
            { "type": "groups", "axis": 2, "group": 0, "size": 0.5 },
        ]),
        vec![
            json!({ "people": 400, "places": 10, "alike": 0.4 }),
            json!({ "people": 200, "places": 100, "alike": 0.5 }),
        ],
    )
    .unwrap();
    for design in 1..=2 {
        for nothing in [2, 4] {
            let found = of(&pairs, design, nothing, "found");
            assert!((found - 5.).abs() < 2.8, "{design}: {found}");
        }
        // Cohen's d counts in the whole spread, between the places and inside them.
        let d = (of(&pairs, design, 5, "low") + of(&pairs, design, 5, "high")) / 2.;
        assert!((d - 0.5).abs() < 0.05, "{design}: {d}");
        let (low, high) = (of(&pairs, design, 1, "low"), of(&pairs, design, 1, "high"));
        assert!(((low + high) / 2. - 0.3).abs() < 0.02, "{low} {high}");
        // The error of the ends of a normal curve with this width, after 1,000 rehearsals.
        let error = of(&pairs, design, 1, "ends_error") / (high - low);
        assert!((0.02..0.08).contains(&error), "{error}");
    }
}

#[test]
fn what_is_lost_on_the_way_is_counted() {
    if rscript().is_none() {
        return;
    }
    let pair = |second: u32, size: f64| json!([{ "type": "pair", "first": 0, "second": second, "size": size }]);
    let half = json!([[0.5, 0.5]]);
    // A score needs 8 of the 10 items: 93.0% of people have them, and 90% the measured number.
    let empty = vec![json!({ "missing": 0.1 })];
    let result = designs_of(half.clone(), pair(3, 0.3), empty).unwrap();
    assert!((of(&result, 1, 1, "n") - 200. * 0.9298 * 0.9).abs() < 1.);
    // A place that lost everybody leaves too few for the test, which then found nothing.
    let few = json!({ "people": 20, "places": 5, "alike": 0.1, "missing": 0.3 });
    let result = designs_of(half.clone(), pair(1, 0.9), vec![few]).unwrap();
    let (found, failed) = (of(&result, 1, 1, "found"), of(&result, 1, 1, "failed"));
    assert!(failed > 20. && found > 40., "{failed} {found}");
    assert!(found + failed <= 100.01, "{failed} {found}");
    // The ends come from the rehearsals with a test alone, here about 150 of 1,000, so they are far less sure.
    // When hardly any is left, nothing is said about where most of them end.
    let empty = |people: u32| vec![json!({ "missing": 0.5, "people": people })];
    let result = designs_of(half.clone(), pair(3, 0.3), empty(75)).unwrap();
    assert!(of(&result, 1, 1, "ends_error") > 0.08);
    let result = designs_of(half, pair(3, 0.3), empty(60)).unwrap();
    assert!(of(&result, 1, 1, "failed") > 90.);
    assert_eq!(result.value("design:1", "1", "low"), None);
}

#[test]
fn a_design_that_cannot_be_rehearsed_is_refused() {
    let Some(r) = rscript() else { return };
    let refused = |design: Value| code(compare(&r, vec![json!({}), design], 1));
    let places = |more: Value| {
        let mut all = json!({ "places": 20, "alike": 0.1 });
        for (k, v) in more.as_object().unwrap() {
            all[k] = v.clone();
        }
        refused(all)
    };
    for wrong in [
        places(json!({ "places": 4 })),
        places(json!({ "places": 30 })),
        places(json!({ "places": 200 })),
        places(json!({ "alike": 0.6 })),
        places(json!({ "whole": [3] })),
        refused(json!({ "leave": 1.0 })),
        refused(json!({ "people": 6000 })),
        code(compare(&r, vec![json!({}); 5], 1)),
    ] {
        assert!(wrong.contains("plan_number"), "{wrong}");
    }
    assert!(refused(json!({ "people": 12, "leave": 0.8 })).contains("few_in_design"));
    // The first design is refused with the same words as the others.
    let mut few = compared(vec![json!({ "people": 12, "leave": 0.8 }), json!({})], 1);
    few["people"] = json!(12);
    let result = rehearse(&serde_json::from_value(few).unwrap(), &r);
    assert!(code(result).contains("few_in_design"));
    assert!(places(json!({ "alike": 0.4, "alpha": 0.35 })).contains("too_alike"));
    // Two groups of whole places need two places each.
    let mut plan = compared(vec![json!({ "places": 5, "alike": 0.1, "whole": [0] })], 1);
    plan["groups"] = json!([[0.9, 0.1]]);
    let result = rehearse(&serde_json::from_value(plan).unwrap(), &r);
    assert!(code(result).contains("few_in_design"));
}
