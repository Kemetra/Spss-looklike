//! Words and numbers that have to stay right in awkward files: items that run both ways, two axes given as
//! one, a total beside its own parts, and answers without any spread. Tests that need R are skipped
//! without it.

use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use thesis_studio_core::data_analysis::{
    run_analysis, DataAnalysisRequest, DataAnalysisResult, ResultRow, ResultTable,
};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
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
    let mut state = 23u32;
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

fn run(data: &Dataset, mut parts: Value) -> DataAnalysisResult {
    parts["token"] = data.summary.token.clone().into();
    let request: DataAnalysisRequest = serde_json::from_value(parts).unwrap();
    run_analysis(data, &request, &rscript()).unwrap()
}

fn notes(result: &DataAnalysisResult, code: &str) -> Vec<String> {
    (result.notes.iter())
        .filter(|n| n.code == code)
        .map(|n| n.detail.key.clone())
        .collect()
}

fn table<'a>(result: &'a DataAnalysisResult, id: &str) -> &'a ResultTable {
    (result.tables.iter().find(|t| t.id == id)).unwrap_or_else(|| panic!("no table {id}"))
}

fn cell(result: &DataAnalysisResult, id: &str, row: &str, col: &str) -> Option<f64> {
    let t = table(result, id);
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows.iter().find(|r| r.label.key == row).unwrap().cells[c]
}

/// Eight items; the second person in `ways` says which mood and direction each of them has.
fn items(ways: [(usize, f64); 8]) -> Dataset {
    let mut chance = chance();
    let names = ["a", "b", "c", "d", "e", "f", "g", "h"];
    csv(
        &names,
        (0..200).map(|_| {
            let moods = [chance(), chance()];
            ways.map(|(mood, way)| {
                let answer = (1.0 + 2.6 * moods[mood] + 1.4 * chance()).round();
                if way < 0.0 {
                    6.0 - answer
                } else {
                    answer
                }
            })
            .to_vec()
        }),
    )
}

const ALL: [&str; 8] = ["V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8"];

#[test]
fn half_of_the_items_worded_in_reverse_are_named_and_the_others_are_not() {
    if !has_r() {
        return;
    }
    let ways = [1.0, 1.0, -1.0, 1.0, -1.0, -1.0, 1.0, -1.0].map(|w| (0, w));
    for analysis in ["reliability", "steadiness"] {
        let result = run(
            &items(ways),
            json!({ "analysis": analysis, "variables": ALL }),
        );
        assert_eq!(
            notes(&result, "reversed_item"),
            ["V3", "V5", "V6", "V8"],
            "{analysis}"
        );
        assert!(notes(&result, "weak_item").is_empty());
        assert!(notes(&result, "several_axes").is_empty());
    }
}

#[test]
fn two_axes_given_as_one_are_not_called_reversed_items() {
    if !has_r() {
        return;
    }
    let ways = [0, 0, 0, 0, 1, 1, 1, 1].map(|mood| (mood, 1.0));
    for analysis in ["reliability", "steadiness"] {
        let result = run(
            &items(ways),
            json!({ "analysis": analysis, "variables": ALL }),
        );
        assert_eq!(notes(&result, "several_axes"), ["2"], "{analysis}");
        assert!(notes(&result, "reversed_item").is_empty());
    }
}

#[test]
fn a_total_beside_its_own_parts_is_said() {
    if !has_r() {
        return;
    }
    let ways = [0, 0, 0, 0, 1, 1, 1, 1].map(|mood| (mood, 1.0));
    let axis = |key: &str, items: &[&str]| json!({ "key": key, "name": key, "items": items, "reversed": [], "min": 1, "max": 5, "minAnswered": 0.8 });
    let axes = json!([
        axis("S1", &ALL[..4]),
        axis("S2", &ALL[4..]),
        axis("S3", &["S1", "S2"]),
        axis("S4", &ALL[2..6]),
    ]);
    let preparation = serde_json::from_value(json!({ "axes": axes })).unwrap();
    let data = prepare(&Arc::new(items(ways)), &preparation).unwrap();
    let result = run(
        &data,
        json!({ "analysis": "correlation", "variables": ["S1", "S2", "S3", "S4"] }),
    );
    assert_eq!(notes(&result, "part_of_whole"), ["S1|S3", "S2|S3", "S4|S3"]);
    assert_eq!(notes(&result, "same_answers"), ["S1|S4", "S2|S4"]);
    let result = run(
        &data,
        json!({ "analysis": "regression", "outcome": "S3", "variables": ["S1", "V7"] }),
    );
    assert_eq!(notes(&result, "part_of_whole"), ["S1|S3", "V7|S3"]);
    let clean = run(
        &data,
        json!({ "analysis": "correlation", "variables": ["S1", "S2"] }),
    );
    assert!(notes(&clean, "part_of_whole").is_empty() && notes(&clean, "same_answers").is_empty());
}

#[test]
fn axes_that_are_related_are_not_lost_in_silence() {
    if !has_r() {
        return;
    }
    // Four axes of three items with much in common.
    let mut chance = chance();
    let names: Vec<String> = (1..=12).map(|i| format!("i{i}")).collect();
    let names: Vec<&str> = names.iter().map(String::as_str).collect();
    let data = csv(
        &names,
        (0..400).map(|_| {
            let all = chance();
            let own = [chance(), chance(), chance(), chance()];
            (0..12)
                .map(|i| (1.0 + 2.2 * all + 1.2 * own[i / 3] + 0.8 * chance()).round())
                .collect()
        }),
    );
    let variables: Vec<String> = (1..=12).map(|i| format!("V{i}")).collect();
    let result = run(
        &data,
        json!({ "analysis": "find_factors", "variables": variables, "factoring": { "rotation": "promax" } }),
    );
    let count = |code: &str| notes(&result, code)[0].parse::<usize>().unwrap();
    assert!(count("parallel_count") < count("related_count"));
    assert_eq!(count("related_count"), 4);
}

#[test]
fn the_change_of_groups_is_compared_without_assuming_equal_spread() {
    if !has_r() {
        return;
    }
    // Everybody starts at 0. A small group changes unevenly, a large one evenly.
    let small = [-9.0, 14.0, 2.0, 21.0, -4.0, 12.0];
    let large = (0..30).map(|i| 1.0 + f64::from(i % 5) * 0.2);
    let rows: Vec<Vec<f64>> = (small.iter().map(|x| vec![1.0, 0.0, *x]))
        .chain(large.map(|x| vec![2.0, 0.0, x]))
        .collect();
    let data = csv(&["group", "before", "after"], rows.into_iter());
    let change = |analysis: &str, more: Value| {
        let mut parts = json!({ "analysis": analysis, "group": "V1" });
        parts
            .as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        run(&data, parts)
    };
    let both = change("mixed_design", json!({ "variables": ["V2", "V3"] }));
    // Because of the zeros, the change is the last column, so this is the same question.
    let alone = change("compare_groups", json!({ "outcome": "V3" }));
    let row = "V2|V3|V1=1|V1=2";
    for (one, other) in [
        ("diff", "diff"),
        ("t", "t"),
        ("df", "df"),
        ("p", "p"),
        ("ci_low", "ci_low"),
    ] {
        let (a, b) = (
            cell(&both, "mixed_differences", row, one).unwrap(),
            cell(&alone, "t_test", "welch", other).unwrap(),
        );
        assert!((a - b).abs() < 1e-9, "{one}: {a} {b}");
    }
    let d = cell(&both, "mixed_differences", row, "d").unwrap();
    assert!((d - cell(&alone, "effect_size", "cohen_d", "value").unwrap()).abs() < 1e-9);
    let p = |row: &str| cell(&both, "mixed_tests", row, "p").unwrap();
    assert!(
        (p("times_groups_welch") - cell(&both, "mixed_differences", row, "p").unwrap()).abs()
            < 1e-9
    );
    assert!(p("times_groups") < p("times_groups_welch") / 2.0);
}

#[test]
fn large_effects_keep_their_interval_and_perfect_orders_their_chance() {
    if !has_r() {
        return;
    }
    let mut chance = chance();
    let rows = (0..384).map(|i| vec![3.0 + 0.8 * chance() + 0.8 * chance(), f64::from(i).exp2()]);
    let data = csv(&["agree", "other"], rows);
    let result = run(
        &data,
        json!({ "analysis": "known_number", "variables": ["V1"], "more": { "task": "mean", "number": 3 } }),
    );
    let t = |col: &str| cell(&result, "known_tests", "V1", col);
    let (low, d, high) = (
        t("effect_low").unwrap(),
        t("cohen_d").unwrap(),
        t("effect_high").unwrap(),
    );
    assert!(t("t").unwrap() > 40.0 && low < d && d < high && high - low < 0.5);

    let order = csv(
        &["a", "b"],
        (0..5).map(|i| vec![f64::from(i), f64::from(i).exp2()]),
    );
    for method in ["spearman", "kendall"] {
        let result = run(
            &order,
            json!({ "analysis": "correlation", "method": method, "variables": ["V1", "V2"] }),
        );
        let p = cell(&result, "correlation_pairs", "V1|V2", "p").unwrap();
        assert!((p - 2.0 / 120.0).abs() < 1e-12, "{method}: {p}");
    }
}

#[test]
fn one_table_has_the_same_answer_in_both_analyses_of_categories() {
    if !has_r() {
        return;
    }
    // Expected counts between 1 and 5: 2 of 18 against 8 of 20.
    let rows = [(1.0, 0.0, 2), (1.0, 1.0, 16), (2.0, 0.0, 8), (2.0, 1.0, 12)];
    let people = rows
        .into_iter()
        .flat_map(|(group, answer, n)| vec![vec![group, answer, 1.0]; n]);
    let data = csv(&["group", "answer", "seen"], people);
    let table = run(
        &data,
        json!({ "analysis": "association", "outcome": "V1", "group": "V2" }),
    );
    let choices = run(
        &data,
        json!({ "analysis": "many_choices", "group": "V1", "variables": ["V2", "V3"], "more": { "task": "ticks", "accepted": ["1"] } }),
    );
    let one = cell(&table, "chi_square", "n_minus_1", "p").unwrap();
    let other = cell(&choices, "choice_tests", "V2", "p_holm").unwrap();
    assert!((one - other).abs() < 1e-12 && one < 0.05);
}

#[test]
fn rows_that_go_together_are_not_called_independent_people() {
    if !has_r() {
        return;
    }
    // One manager (1) and one deputy (2) of each of 40 branches, and a deputy who is missing in two more.
    let mut chance = chance();
    let rows = (0..42).flat_map(|branch| {
        let level = (chance() * 3.0).round();
        let both = if branch < 40 { 2 } else { 1 };
        (1..=both)
            .map(|role| {
                vec![
                    f64::from(branch + 100),
                    f64::from(role),
                    level + (chance() * 2.0).round(),
                    (chance() * 40.0).round(),
                ]
            })
            .collect::<Vec<_>>()
    });
    let names = ["branch", "role", "freedom", "age"];
    let long = csv(&names, rows);
    let ask = |data: &Dataset| {
        let compare = json!({ "analysis": "compare_groups", "outcome": "V3", "group": "V2" });
        notes(&run(data, compare), "matched_rows")
    };
    assert_eq!(ask(&long), ["V1"]);
    // The branch is then a group of many people, and nobody has a partner.
    let ordinary = csv(
        &names,
        (0..80).map(|i| {
            vec![
                f64::from(i % 8),
                f64::from(1 + i % 2),
                f64::from(i % 5),
                f64::from(20 + i % 23),
            ]
        }),
    );
    assert!(ask(&ordinary).is_empty());
}

/// Which caution a comparison of the roles gives, and for which column. Every row is `[branch, role]`.
fn told_together(rows: Vec<[u32; 2]>) -> Vec<String> {
    let mut chance = chance();
    let data = csv(
        &["branch", "role", "freedom", "age"],
        rows.into_iter().map(|[branch, role]| {
            let freedom = (chance() * 9.0).round();
            vec![
                branch.into(),
                role.into(),
                freedom,
                (chance() * 40.0).round(),
            ]
        }),
    );
    let compare = json!({ "analysis": "compare_groups", "outcome": "V3", "group": "V2" });
    (run(&data, compare).notes.into_iter())
        .filter(|n| ["matched_rows", "one_and_many"].contains(&n.code.as_str()))
        .map(|n| format!("{} {}", n.code, n.detail.key))
        .collect()
}

#[test]
fn rows_of_one_branch_are_found_when_the_pairs_are_not_perfect() {
    if !has_r() {
        return;
    }
    let pairs = |n: u32| (0..n).flat_map(|b| [[b, 1], [b, 2]]);
    let alone = |from: u32, to: u32, role: u32| (from..to).map(move |b| [b, role]);
    // Every second deputy is missing: 40 managers and 20 deputies.
    let missing = pairs(20).chain(alone(20, 40, 1)).collect();
    assert_eq!(told_together(missing), ["matched_rows V1"]);
    // One of 40 branches sent its deputy twice.
    let twice: Vec<_> = pairs(40).chain([[7, 2]]).collect();
    assert_eq!(told_together(twice), ["matched_rows V1"]);
    // First all managers, then all deputies in the other direction.
    let turned = alone(0, 30, 1).chain(alone(0, 30, 2).rev()).collect();
    assert_eq!(told_together(turned), ["matched_rows V1"]);
    // Three people of each branch, each in another role.
    let three = (0..20).flat_map(|b| [[b, 3], [b, 1], [b, 2]]).collect();
    assert_eq!(told_together(three), ["matched_rows V1"]);
    // One manager and three employees are no pair, but they go together too.
    let team = (0..25)
        .flat_map(|b| [[b, 1], [b, 2], [b, 2], [b, 2]])
        .collect();
    assert_eq!(told_together(team), ["one_and_many V1"]);
}

#[test]
fn people_who_have_nothing_to_do_with_each_other_are_left_in_peace() {
    if !has_r() {
        return;
    }
    let mut chance = chance();
    let mut any = |n: u32| (chance() * f64::from(n)) as u32;
    // A class or a city with many people, a number for each person, and as many shops as people.
    for (people, units) in [(120, 6), (200, 25), (90, 90), (60, 40)] {
        let rows = (0..people).map(|_| [any(units), 1 + any(2)]).collect();
        assert!(told_together(rows).is_empty(), "{people} {units}");
    }
    let numbered = (0..90).map(|person| [person, 1 + any(3)]).collect();
    assert!(told_together(numbered).is_empty());
    // Two groups of schools: a school is in one of them only.
    let schools = (0..90).map(|i| [i / 3, 1 + (i / 3) % 2]).collect();
    assert!(told_together(schools).is_empty());
}

#[test]
fn a_model_of_axes_says_that_it_takes_answers_for_numbers() {
    if !has_r() {
        return;
    }
    let mut chance = chance();
    let rows = (0..120).map(|person: u32| {
        let mood = chance() * 2.0;
        // Both groups hold the same 60 people: 1 to 60 before, then again after.
        let mut row = vec![f64::from(person % 60), f64::from(1 + person / 60)];
        row.extend((0..6).map(|i| {
            let top = if i == 5 { 2.0 } else { 4.0 };
            1.0 + ((mood + chance() * 2.0) / 4.0 * top).round()
        }));
        row
    });
    let data = csv(&["who", "time", "a", "b", "c", "d", "e", "f"], rows);
    let axis = json!({ "constructs": [{ "name": "A", "items": ["V3", "V4", "V5", "V6", "V7", "V8"] }], "paths": [] });
    let model = run(&data, json!({ "analysis": "sem", "structure": axis }));
    assert_eq!(notes(&model, "answers_as_numbers"), ["3"]);
    let fair = run(
        &data,
        json!({ "analysis": "fairness", "group": "V2", "structure": axis }),
    );
    assert_eq!(notes(&fair, "answers_as_numbers"), ["3"]);
    assert_eq!(notes(&fair, "matched_rows"), ["V1"]);
}

/// Numbers around zero that are the same on every machine.
fn normal_from(seed: u32) -> impl FnMut() -> f64 {
    let mut state = seed;
    move || {
        let twelve = (0..12).map(|_| {
            state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            f64::from(state >> 8) / f64::from(1_u32 << 24)
        });
        twelve.sum::<f64>() - 6.0
    }
}

/// Two items for an axis, and none of them strong: the steps of the usual search do not come to rest here.
#[test]
fn a_weak_model_gets_its_answer_from_the_slower_search() {
    if !has_r() {
        return;
    }
    let mut normal = normal_from(17);
    let rows: Vec<Vec<f64>> = (0..200)
        .map(|_| {
            let shared = normal();
            let mut row = Vec::new();
            for items in [2, 2, 3] {
                let axis = 0.65 * shared + 0.76 * normal();
                for _ in 0..items {
                    row.push(((3.0 + 0.5 * axis + 0.87 * normal()) * 100.0).round() / 100.0);
                }
            }
            row
        })
        .collect();
    let data = csv(&["a", "b", "c", "d", "e", "f", "g"], rows.into_iter());
    let model = json!({ "constructs": [{ "name": "A", "items": ["V1", "V2"] }, { "name": "B", "items": ["V3", "V4"] },
        { "name": "C", "items": ["V5", "V6", "V7"] }], "paths": [] });
    let result = run(&data, json!({ "analysis": "sem", "structure": model }));
    // lavaan finds the same from five different starts and searches.
    let near = |found: Option<f64>, wanted: f64, by: f64| {
        assert!((found.unwrap() - wanted).abs() < by, "{found:?} {wanted}");
    };
    near(cell(&result, "sem_test", "model", "chi2"), 10.01416, 1e-5);
    near(cell(&result, "sem_loadings", "V1", "beta"), 0.698, 1e-3);
    near(cell(&result, "sem_loadings", "V2", "beta"), 0.291, 1e-3);
    // The printout tells which search it was, and shows no rounds of the one that found nothing.
    let printed = |id: &str| result.printout.iter().find(|t| t.id == id);
    let settings = printed("sem_settings").unwrap();
    assert!(settings.rows.iter().any(|row| row.label.key == "slowly"));
    assert!(printed("sem_rounds").is_none());
}

/// One arrow between two axes says the same as letting them go together. So the table that asks whether the axes are
/// apart has to show the arrow itself, also where the search from the first guess finds nothing for it.
#[test]
fn the_measures_alone_never_fit_worse_than_the_model() {
    if !has_r() {
        return;
    }
    let mut normal = normal_from(665);
    let rows: Vec<Vec<f64>> = (0..30)
        .map(|_| {
            let shared = normal();
            let axes = [
                0.9 * shared + 0.44 * normal(),
                0.9 * shared + 0.44 * normal(),
            ];
            let mut row = Vec::new();
            for axis in axes {
                for _ in 0..3 {
                    row.push(((3.0 + 0.5 * axis + 0.87 * normal()) * 100.0).round() / 100.0);
                }
            }
            row
        })
        .collect();
    let data = csv(&["a", "b", "c", "d", "e", "f"], rows.into_iter());
    let model = json!({ "constructs": [{ "name": "A", "items": ["V1", "V2", "V3"] }, { "name": "B", "items": ["V4", "V5", "V6"] }], "paths": [[0, 1]] });
    let result = run(&data, json!({ "analysis": "sem", "structure": model }));
    let arrow = cell(&result, "sem_paths", "L1|L2", "beta").unwrap();
    let together = cell(&result, "fornell_larcker", "L2", "L1").expect("the table is there");
    assert!(
        (arrow - 0.446).abs() < 1e-3 && (arrow - together).abs() < 1e-6,
        "{arrow} {together}"
    );
}

#[test]
fn a_question_that_was_copied_is_named() {
    if !has_r() {
        return;
    }
    let mut chance = chance();
    let people: Vec<Vec<f64>> = (0..60)
        .map(|_| {
            let mood = chance() * 3.0;
            let mut row: Vec<f64> = (0..3).map(|_| (mood + chance() * 2.0).round()).collect();
            row.push(row[0]);
            row
        })
        .collect();
    let data = csv(&["a", "b", "c", "again"], people.into_iter());
    let ask = |items: Value| {
        let alpha = run(
            &data,
            json!({ "analysis": "reliability", "variables": items }),
        );
        notes(&alpha, "twin_items")
    };
    assert_eq!(ask(json!(["V1", "V2", "V3", "V4"])), ["V1|V4"]);
    assert!(ask(json!(["V1", "V2", "V3"])).is_empty());
}

/// Three axes and one item from nine columns in the order of the model.
fn nine_items(rows: &str) -> DataAnalysisResult {
    let text = format!("a1,a2,a3,b1,b2,b3,c1,c2,y\n{rows}");
    let axis = |name: &str, items: &[&str]| json!({ "name": name, "items": items, "formative": name == "C" });
    run(
        &load_built_in_csv("data.csv", text.as_bytes()).unwrap(),
        json!({ "analysis": "pls", "variables": [], "structure": {
            "constructs": [axis("A", &["V1", "V2", "V3"]), axis("B", &["V4", "V5", "V6"]), axis("C", &["V7", "V8"]), axis("Y", &["V9"])],
            "paths": [[0, 1], [0, 3], [1, 3], [2, 3]] } }),
    )
}

/// The answers of so many people, who are in one of seven moods.
fn moody_answers(people: u32) -> String {
    let mut chance = chance();
    let mut answer = |mood: f64| ((mood + chance()) * 50.0).round().to_string();
    let rows = (0..people).map(|i| {
        let answers: Vec<String> = (0..9).map(|_| answer(f64::from(i % 7) / 7.0)).collect();
        answers.join(",")
    });
    rows.collect::<Vec<_>>().join("\n")
}

/// Nine people cannot fill the correlations of nine items: what is left of them is rounding, and the
/// logarithm of that stood in the table as a chi-square of some hundreds.
#[test]
fn a_model_with_fewer_people_than_it_needs_has_no_chi_square() {
    if !has_r() {
        return;
    }
    let nine = "4,3,5,3,4,3,-0.5,-0.5,10.0 3,4,4,3,4,3,-0.56,1.4,12.0 2,2,2,2,3,3,-0.33,-0.3,13.0 3,4,5,5,4,4,0.43,0.8,11.0 4,2,4,5,4,5,-0.32,-0.9,11.0 2,3,3,4,2,4,0.32,0.0,11.0 3,3,2,3,3,3,-1.98,-2.1,8.0 5,4,5,4,4,5,0.75,-0.8,11.0 1,2,4,2,4,4,-1.12,-1.0,12.0";
    let few = nine_items(&nine.replace(' ', "\n"));
    for row in ["d_g", "chi2", "nfi"] {
        for col in ["saturated", "estimated"] {
            assert_eq!(cell(&few, "pls_fit", row, col), None, "{row}");
        }
    }
    assert!(cell(&few, "pls_fit", "srmr", "saturated").is_some());
    let enough = nine_items(&moody_answers(40));
    assert!(cell(&enough, "pls_fit", "chi2", "saturated").is_some());
}

/// Fourteen people are enough for nine items, but most samples of them hold fewer than ten different ones.
/// d_G of such a sample was the logarithm of what rounding leaves, and its average and limits came from that.
#[test]
fn a_sample_with_fewer_people_than_items_lies_endlessly_far_away() {
    if !has_r() {
        return;
    }
    let by_chance = |result: &DataAnalysisResult, measure: &str| -> Vec<Option<f64>> {
        let found = (result.printout.iter())
            .find(|t| {
                t.id == "pls_fit_boot" && t.subject.as_ref().is_some_and(|s| s.key == measure)
            })
            .unwrap_or_else(|| panic!("no {measure}"));
        let cells = |row: &ResultRow| row.cells.clone();
        found.rows.iter().flat_map(cells).collect()
    };
    let few = nine_items(&moody_answers(14));
    assert!(by_chance(&few, "srmr").iter().all(Option::is_some));
    // The measure itself stays; only what the samples say of it is gone.
    for row in by_chance(&few, "d_g").chunks(4) {
        assert!(matches!(row, [Some(_), None, None, None]), "{row:?}");
    }
    let enough = nine_items(&moody_answers(60));
    assert!(by_chance(&enough, "d_g").iter().all(Option::is_some));
}
