//! Groups compared on several results at once. Skipped without R. The numbers are compared with a second calculation in
//! `scripts/compare_with_r/reference_manova.R`.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::error::CoreError;
use thesis_studio_core::runtime::find_rscript_executable;

/// The same people, where everyone in the first group gave the same answer to the first result.
fn one_answer_in_the_first_group() -> Dataset {
    let mut text = String::from("a,b,c,group\n");
    for i in 0..90 {
        let g = i % 3;
        let a = if g == 0 { 3 } else { 1 + (i * 7 + g) % 5 };
        text += &format!("{a},{},{},{g}x\n", 1 + (i * 11) % 5, 1 + (i * i) % 7);
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

/// People in three groups of these sizes, with three results of `steps` choices each. `apart` moves the first result
/// between the groups, and `wide` spreads the last group more.
fn answers(sizes: [usize; 3], steps: u32, apart: f64, wide: f64) -> Dataset {
    let mut seed = 41_u32;
    let mut noise = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 16) / 65_536.0 - 0.5
    };
    let mut text = String::from("a,b,c,group,half,age,total,quarter,kind\n");
    for (g, name) in ["x", "y", "z"].iter().enumerate() {
        for i in 0..sizes[g] {
            let person = noise();
            let spread = if g == 2 { wide } else { 1.0 };
            let marks: Vec<f64> = (0..3)
                .map(|j| {
                    let place = if j == 0 {
                        apart * (g as f64 - 1.0)
                    } else {
                        0.0
                    };
                    let value = place + spread * (0.5 * person + 0.6 * noise());
                    let share = (value / 1.4 + 0.5).clamp(0.0, 0.999);
                    (share * f64::from(steps)).floor() + 1.0
                })
                .collect();
            let half = ["m", "f"][i % 2];
            let age = 20 + ((i * 7 + g * 11) % 30);
            text += &format!(
                "{},{},{},{name},{half},{age},{},{},{g}\n",
                marks[0],
                marks[1],
                marks[2],
                marks.iter().sum::<f64>(),
                ["p", "q", "r", "s"][i % 4],
            );
        }
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn run(data: &Dataset, more: &Value) -> Option<Result<DataAnalysisResult, CoreError>> {
    let Some(r) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        return None;
    };
    let mut request = json!({"token": data.summary.token, "analysis": "manova", "variables": ["V1", "V2", "V3"], "group": "V4"});
    for (key, value) in more.as_object().unwrap() {
        request[key] = value.clone();
    }
    Some(run_analysis(
        data,
        &serde_json::from_value(request).unwrap(),
        &r,
    ))
}

fn cell(result: &DataAnalysisResult, table: &str, row: &str, column: &str) -> Option<f64> {
    let table = result.tables.iter().find(|t| t.id == table)?;
    let at = table.columns.iter().position(|c| c.key == column).unwrap();
    table.rows.iter().find(|r| r.label.key == row)?.cells[at]
}

fn code(outcome: Result<DataAnalysisResult, CoreError>) -> String {
    match outcome.unwrap_err() {
        CoreError::Data { code, .. } => code,
        other => panic!("{other:?}"),
    }
}

#[test]
fn groups_that_differ_are_found_on_every_scale() {
    for steps in [2, 3, 4, 5, 7] {
        let Some(alike) = run(&answers([60; 3], steps, 0.0, 1.0), &json!({})) else {
            return;
        };
        let alike = alike.unwrap();
        let apart = run(&answers([60; 3], steps, 0.3, 1.0), &json!({}))
            .unwrap()
            .unwrap();
        let p = |r: &DataAnalysisResult, test: &str| {
            cell(r, "manova_tests", &format!("V4|{test}"), "p").unwrap()
        };
        for test in ["pillai", "wilks", "hotelling", "roy", "welch"] {
            assert!(p(&apart, test) < 0.001, "{steps} {test}");
            assert!(test == "roy" || p(&alike, test) > 0.01, "{steps} {test}");
        }
        // Only the first result was moved, so it leads the mix, and its test alone is the clear one.
        let follow = |v: &str| cell(&apart, "manova_follow", &format!("V4|{v}"), "p_holm").unwrap();
        assert!(follow("V1") < 0.001 && follow("V2") > 0.01 && follow("V3") > 0.01);
        assert!(cell(&apart, "manova_structure", "function1|V1", "structure").unwrap() > 0.7);
        let place = |g: &str| {
            cell(
                &apart,
                "manova_centroids",
                &format!("function1|V4={g}"),
                "centroid",
            )
            .unwrap()
        };
        assert!(
            place("1") < place("2") && place("2") < place("3"),
            "{steps}"
        );
    }
}

#[test]
fn a_second_grouping_and_a_held_amount() {
    let data = answers([60; 3], 5, 0.3, 1.0);
    let Some(both) = run(&data, &json!({"further": {"others": ["V5", "V6"]}})) else {
        return;
    };
    let both = both.unwrap();
    for term in ["V6", "V4", "V5", "V4|V5"] {
        assert!(cell(&both, "manova_tests", &format!("{term}|pillai"), "p").is_some());
        assert!(cell(&both, "manova_tests", &format!("{term}|welch"), "p").is_none());
    }
    assert!(cell(&both, "manova_slopes", "V6", "p").is_some());
    assert!(!both.tables.iter().any(|t| t.id == "manova_functions"));
    // A column of numbers is an amount until the person says that it holds codes.
    let coded = json!({"further": {"others": ["V9", "V5"]}, "categories": ["V9"]});
    assert_eq!(code(run(&data, &coded).unwrap()), "one_more_grouping");
}

#[test]
fn unequal_spreads_are_named_and_tested() {
    let Some(uneven) = run(&answers([120, 60, 20], 7, 0.0, 0.3), &json!({})) else {
        return;
    };
    let uneven = uneven.unwrap();
    assert!(uneven.notes.iter().any(|n| n.code == "uneven_groups"));
    assert!(cell(&uneven, "manova_levene", "V1", "p_median").unwrap() < 0.05);
    assert!(cell(&uneven, "manova_tests", "V4|welch", "f").is_some());
    assert!(cell(&uneven, "manova_follow", "V4|V1", "p_welch_holm").is_some());
    let note = |sizes: [usize; 3]| {
        let result = run(&answers(sizes, 7, 0.0, 0.3), &json!({})).unwrap();
        let notes = result.unwrap().notes;
        notes.iter().any(|n| n.code == "uneven_groups")
    };
    // Unequal spreads are harmless only in groups of nearly the same size.
    assert!(note([75, 60, 60]) && !note([70, 60, 60]));
    // Too few people in a group for a test of all the results that lets every group have its own spreads. Each result
    // alone needs fewer.
    let few = run(&answers([60, 60, 9], 7, 0.0, 1.0), &json!({}))
        .unwrap()
        .unwrap();
    assert!(cell(&few, "manova_tests", "V4|pillai", "f").is_some());
    assert!(cell(&few, "manova_tests", "V4|welch", "f").is_none());
    assert!(cell(&few, "manova_follow", "V4|V1", "p_welch").is_some());
}

#[test]
fn a_result_without_spread_in_one_group_keeps_the_usual_test_only() {
    let Some(result) = run(&one_answer_in_the_first_group(), &json!({})) else {
        return;
    };
    let result = result.unwrap();
    let p = |v: &str, column: &str| cell(&result, "manova_follow", &format!("V4|{v}"), column);
    assert!(p("V1", "p").is_some() && p("V1", "p_welch").is_none());
    // All three are corrected together, the first by its usual test.
    assert!(p("V1", "p_welch_holm").unwrap() >= p("V1", "p").unwrap());
    for v in ["V2", "V3"] {
        assert!(p(v, "p_welch_holm").unwrap() >= p(v, "p_welch").unwrap());
    }
    assert!(cell(&result, "manova_tests", "V4|welch", "f").is_none());
}

#[test]
fn what_cannot_be_calculated_is_refused_by_name() {
    let data = answers([30; 3], 5, 0.2, 1.0);
    let Some(total) = run(&data, &json!({"variables": ["V1", "V2", "V3", "V7"]})) else {
        return;
    };
    assert_eq!(code(total), "results_overlap");
    let ask = |more: Value| code(run(&data, &more).unwrap());
    assert_eq!(
        ask(json!({"variables": ["V1", "V9"]})),
        "same_inside_groups"
    );
    assert_eq!(
        ask(json!({"further": {"others": ["V5", "V8"]}})),
        "one_more_grouping"
    );
    // The kind says the same as the group, and the age beside it is innocent, in whichever order they were chosen.
    for others in [["V6", "V9"], ["V9", "V6"]] {
        let Err(CoreError::Data { code, detail }) =
            run(&data, &json!({"further": {"others": others}})).unwrap()
        else {
            panic!("{others:?}")
        };
        assert_eq!(
            (code.as_str(), detail.as_str()),
            ("overlapping_predictors", "kind")
        );
    }
    assert!(run(&data, &json!({"variables": ["V1"]})).unwrap().is_err());
    assert!(run(&data, &json!({"group": null})).unwrap().is_err());
}
