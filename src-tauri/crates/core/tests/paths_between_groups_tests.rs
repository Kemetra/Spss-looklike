//! Does an arrow of the covariance model differ between groups? The numbers are those of lavaan's test of the difference
//! after equal loadings (`group.equal = "loadings"`), and the model of everybody stays what it was.
//! Made-up answers only (`data/two_places.csv`: X leads to M strongly in the village and hardly in the city; five people gave
//! no place). Skipped without R.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisResult, ResultTable};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;

const ANSWERS: &str = include_str!("data/two_places.csv");
/// Chi-square, degrees of freedom, p, CFI, RMSEA and SRMR of lavaan.
const STEP: [&str; 6] = ["chi2", "df", "p", "cfi", "rmsea", "srmr"];

fn has_r() -> bool {
    let found = find_rscript_executable(None).is_some();
    if !found {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

fn file(text: &str) -> Dataset {
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

/// The answers with some of the rows: `keep` gets the row and its cells.
fn some(keep: impl Fn(usize, &[&str]) -> bool) -> String {
    let (head, rows) = ANSWERS.split_once('\n').unwrap();
    let kept = rows.lines().enumerate().filter(|(r, line)| {
        let cells: Vec<&str> = line.trim_end().split(',').collect();
        keep(*r, &cells)
    });
    let kept: Vec<&str> = kept.map(|(_, line)| line).collect();
    format!("{head}\n{}\n", kept.join("\n"))
}

fn asked(data: &Dataset, arrows: Value, more: Value) -> Result<DataAnalysisResult, String> {
    let axis = |i: usize| json!({ "name": (["X", "M", "Y"][i]), "items": (1..=3).map(|k| format!("V{}", 3 * i + k)).collect::<Vec<_>>() });
    let structure = json!({ "constructs": (0..3).map(axis).collect::<Vec<_>>(), "paths": arrows });
    let mut request = json!({ "token": data.summary.token, "analysis": "sem", "variables": [], "structure": structure });
    for (key, value) in more.as_object().unwrap() {
        request[key] = value.clone();
    }
    let r = find_rscript_executable(None).unwrap_or_default();
    run_analysis(data, &serde_json::from_value(request).unwrap(), &r).map_err(|e| e.to_string())
}

fn compared(data: &Dataset, group: &str) -> Result<DataAnalysisResult, String> {
    let arrows = json!([[0, 1], [1, 2], [0, 2]]);
    asked(data, arrows, json!({ "group": group }))
}

fn table<'a>(result: &'a DataAnalysisResult, id: &str) -> Option<&'a ResultTable> {
    result.tables.iter().find(|t| t.id == id)
}

fn cells(t: &ResultTable, row: &str, columns: &[&str]) -> Vec<f64> {
    let at = |c: &&str| {
        let place = t.columns.iter().position(|x| x.key == **c);
        place.unwrap_or_else(|| panic!("{} has no column {c}", t.id))
    };
    let r = t.rows.iter().find(|r| r.label.key == row);
    let r = r.unwrap_or_else(|| panic!("{} has no {row}", t.id));
    let one = |c| r.cells[at(c)].unwrap_or_else(|| panic!("{}: {row} has no {c}", t.id));
    columns.iter().map(one).collect()
}

fn noted<'a>(result: &'a DataAnalysisResult, code: &str) -> Option<&'a str> {
    (result.notes.iter().find(|n| n.code == code)).map(|n| n.detail.key.as_str())
}

fn close(found: &[f64], wanted: &[f64], by: f64) {
    assert_eq!(found.len(), wanted.len());
    for (f, w) in found.iter().zip(wanted) {
        assert!((f - w).abs() < by, "{found:?} and not {wanted:?}");
    }
}

#[test]
fn two_groups_as_in_lavaan() {
    if !has_r() {
        return;
    }
    let result = compared(&file(ANSWERS), "V10").unwrap();
    let steps = table(&result, "sem_group_steps").unwrap();
    let wanted = [
        (
            "pattern",
            [43.580_188, 48.0, 0.654_350, 1.0, 0.0, 0.028_682],
        ),
        (
            "loadings",
            [47.201_988, 54.0, 0.732_007, 1.0, 0.0, 0.034_162],
        ),
    ];
    for (step, numbers) in wanted {
        close(&cells(steps, step, &STEP), &numbers, 0.000_01);
    }
    let changes = table(&result, "sem_group_changes").unwrap();
    close(
        &cells(changes, "loadings", &["chi2", "df"]),
        &[3.621_800, 6.0],
        0.000_01,
    );
    close(
        &cells(changes, "paths", &["chi2", "df", "p"]),
        &[31.929_593, 3.0, 5.4154e-7],
        0.000_1,
    );

    let sizes = table(&result, "sem_group_sizes").unwrap();
    close(&cells(sizes, "V10=1", &["n"]), &[198.0], 0.1);
    close(&cells(sizes, "V10=2", &["n"]), &[197.0], 0.1);
    assert_eq!(noted(&result, "without_group"), Some("5"));

    // The size in each group, the difference with its interval, and the test.
    let paths = table(&result, "sem_group_paths").unwrap();
    let columns = ["V10=1", "V10=2", "diff", "ci_low", "ci_high"];
    let tested = ["chi2", "df", "p", "p_holm"];
    for (arrow, sizes, test) in [
        (
            "L1|L2",
            [0.077, 0.708, 0.632, 0.400, 0.863],
            [30.484_495, 1.0, 3.3655e-8, 1.009_64e-7],
        ),
        (
            "L2|L3",
            [0.405, 0.361, -0.044, -0.324, 0.236],
            [0.096_279, 1.0, 0.756_342, 0.852_997],
        ),
        (
            "L1|L3",
            [0.158, 0.264, 0.105, -0.153, 0.364],
            [0.632_340, 1.0, 0.426_498, 0.852_997],
        ),
    ] {
        close(&cells(paths, arrow, &columns), &sizes, 0.000_6);
        close(&cells(paths, arrow, &tested), &test, 0.000_1);
    }
    let village = result.tables.iter().find(|t| {
        t.id == "sem_group_arrows" && t.subject.as_ref().is_some_and(|s| s.key == "V10=2")
    });
    let found = cells(village.unwrap(), "L1|L2", &["b", "se", "z", "beta"]);
    close(&found, &[0.708, 0.093, 7.596, 0.634], 0.000_6);
}

#[test]
fn three_groups_have_one_test_for_each_arrow() {
    if !has_r() {
        return;
    }
    let result = compared(&file(ANSWERS), "V11").unwrap();
    let steps = table(&result, "sem_group_steps").unwrap();
    let loadings = [93.942_652, 84.0, 0.214_842, 0.991_858, 0.029_795, 0.048_034];
    close(&cells(steps, "loadings", &STEP), &loadings, 0.000_01);
    let paths = table(&result, "sem_group_paths").unwrap();
    for (arrow, test) in [
        ("L1|L2", [1.840_134, 2.0, 0.398_492]),
        ("L2|L3", [0.334_657, 2.0, 0.845_922]),
        ("L1|L3", [1.022_313, 2.0, 0.599_801]),
    ] {
        close(&cells(paths, arrow, &["chi2", "df", "p"]), &test, 0.000_01);
    }
    assert!(paths.columns.iter().all(|c| c.key != "diff"));
    assert_eq!(noted(&result, "without_group"), None);
}

#[test]
fn the_model_of_everybody_stays_as_it_was() {
    if !has_r() {
        return;
    }
    let data = file(ANSWERS);
    let arrows = json!([[0, 1], [1, 2], [0, 2]]);
    let alone = asked(&data, arrows, json!({})).unwrap();
    let with = compared(&data, "V10").unwrap();
    assert_eq!((alone.rows_used, with.rows_used), (400, 400));
    let own = |t: &&ResultTable| !t.id.starts_with("sem_group_");
    let text = |r: &DataAnalysisResult| {
        let tables: Vec<_> = r.tables.iter().filter(own).chain(&r.printout).collect();
        serde_json::to_string(&tables).unwrap()
    };
    assert!(
        text(&alone) == text(&with),
        "a number of the whole model changed"
    );
    assert!(alone.tables.iter().all(|t| own(&t)));
}

#[test]
fn one_arrow_needs_no_holm_and_no_test_of_all_together() {
    if !has_r() {
        return;
    }
    let result = asked(&file(ANSWERS), json!([[0, 1]]), json!({ "group": "V10" })).unwrap();
    let paths = table(&result, "sem_group_paths").unwrap();
    assert!(paths.columns.iter().all(|c| c.key != "p_holm"));
    let changes = table(&result, "sem_group_changes").unwrap();
    assert_eq!(changes.rows.len(), 1);
}

#[test]
fn what_cannot_be_compared_is_refused_with_its_reason() {
    let arrows = json!([[0, 1], [1, 2]]);
    let data = file(ANSWERS);
    for (arrows, more, reason) in [
        (json!([]), json!({ "group": "V10" }), "groups_need_arrows"),
        (
            arrows.clone(),
            json!({ "group": "V10", "details": { "ordered": true } }),
            "groups_with_order",
        ),
        (
            arrows.clone(),
            json!({ "group": "V10", "details": { "everyone": true } }),
            "groups_with_everyone",
        ),
        (
            arrows.clone(),
            json!({ "group": "V1" }),
            "same_column_twice",
        ),
    ] {
        let said = asked(&data, arrows, more).unwrap_err();
        assert!(said.contains(reason), "{said}");
    }
    if !has_r() {
        return;
    }
    let small = file(&some(|r, c| c[9] != "Village" || r > 390));
    let said = compared(&small, "V10").unwrap_err();
    assert!(
        said.contains("model_group_too_small") && said.contains("Village"),
        "{said}"
    );
    // A group in which nobody answered one of the items does not drop out in silence.
    let (head, rows) = ANSWERS.split_once('\n').unwrap();
    let unanswered: String = rows
        .lines()
        .map(|line| match line.split_once(',') {
            Some((_, rest)) if line.contains("Village") => format!(",{rest}\n"),
            _ => format!("{line}\n"),
        })
        .collect();
    let said = compared(&file(&format!("{head}\n{unanswered}")), "V10").unwrap_err();
    assert!(
        said.contains("nobody_whole_in_group") && said.contains("Village"),
        "{said}"
    );
    let one = file(&some(|_, c| c[9] == "City"));
    let said = compared(&one, "V10").unwrap_err();
    assert!(said.contains("one_group_only"), "{said}");
}

/// The answers with some items turned round (as `-v`) for the people that `who` picks by the row and its cells.
fn turned(items: &[usize], who: impl Fn(usize, &[String]) -> bool) -> String {
    let (head, rows) = ANSWERS.split_once('\n').unwrap();
    let rows = rows.lines().enumerate().map(|(r, line)| {
        let mut cells: Vec<String> = line.trim_end().split(',').map(String::from).collect();
        if who(r, &cells) {
            for &item in items {
                if let Ok(v) = cells[item].parse::<f64>() {
                    cells[item] = (-v).to_string();
                }
            }
        }
        format!("{}\n", cells.join(","))
    });
    format!("{head}\n{}", rows.collect::<String>())
}

fn details<'a>(result: &'a DataAnalysisResult, code: &str) -> Vec<&'a str> {
    let of = result.notes.iter().filter(|n| n.code == code);
    of.map(|n| n.detail.key.as_str()).collect()
}

/// An item that runs the other way in one group. With equal loadings the lowest point then has a variance below zero in that
/// group, so there is nothing to compare: the item and the group are named, and no test is shown.
#[test]
fn an_item_that_runs_the_other_way_in_one_group_stops_the_comparison() {
    if !has_r() {
        return;
    }
    let plain = compared(&file(ANSWERS), "V10").unwrap();
    assert!(details(&plain, "item_turned_in_group").is_empty());
    assert!(details(&plain, "item_unclear_in_group").is_empty());
    for (items, place, said) in [
        (vec![0], "City", vec!["L1|V1|V10=1"]),
        (vec![4], "Village", vec!["L2|V5|V10=2"]),
        (vec![3, 8], "City", vec!["L2|V4|V10=1", "L3|V9|V10=1"]),
    ] {
        let result = compared(&file(&turned(&items, |_, c| c[9] == place)), "V10").unwrap();
        assert_eq!(details(&result, "item_turned_in_group"), said);
        let names = &(result.notes.iter())
            .find(|n| n.code == "item_turned_in_group")
            .unwrap()
            .detail
            .names;
        assert_eq!(names.last().unwrap(), place);
        assert!(table(&result, "sem_group_sizes").is_some());
        for id in [
            "sem_group_steps",
            "sem_group_changes",
            "sem_group_paths",
            "sem_group_arrows",
        ] {
            assert!(table(&result, id).is_none(), "{id}");
        }
    }
    // Turned in every group alike: the groups do not differ in it, so they are compared.
    let result = compared(&file(&turned(&[1], |_, _| true)), "V10").unwrap();
    assert!(details(&result, "item_turned_in_group").is_empty());
    assert!(table(&result, "sem_group_paths").is_some());
}

/// Directions are compared between groups and never counted inside one: an item that is worded in the negative for everybody is
/// not blamed, and beside it nobody can say in which group another one is turned.
#[test]
fn an_item_worded_the_other_way_for_everybody_is_not_blamed() {
    if !has_r() {
        return;
    }
    let (head, rows) = ANSWERS.split_once('\n').unwrap();
    let rows = rows.lines().map(|line| {
        let mut cells: Vec<String> = line.trim_end().split(',').map(String::from).collect();
        for (item, there) in [(0, true), (1, cells[9] == "City")] {
            if let (true, Ok(v)) = (there, cells[item].parse::<f64>()) {
                cells[item] = (-v).to_string();
            }
        }
        format!("{}\n", cells.join(","))
    });
    let result = compared(
        &file(&format!("{head}\n{}", rows.collect::<String>())),
        "V10",
    )
    .unwrap();
    assert_eq!(details(&result, "item_two_ways"), ["L1|V2|V10=1|V10=2"]);
    assert!(details(&result, "item_turned_in_group").is_empty());
    assert!(table(&result, "sem_group_paths").is_none());
}

/// Another item turned in each of two groups, beside a third group in which none is. These two groups alone would blame the
/// innocent third item; what the third group shows explains them, so only the two turned items are named.
#[test]
fn another_item_in_each_of_two_groups_blames_no_innocent_item() {
    if !has_r() {
        return;
    }
    let (head, rows) = ANSWERS.split_once('\n').unwrap();
    let rows = rows.lines().enumerate().map(|(r, line)| {
        let mut cells: Vec<String> = line.trim_end().split(',').map(String::from).collect();
        cells[9] = ["A", "B", "C"][r % 3].into();
        // A turns the first item, B the second and C none.
        if let (true, Ok(v)) = (r % 3 < 2, cells[r % 3].parse::<f64>()) {
            cells[r % 3] = (-v).to_string();
        }
        format!("{}\n", cells.join(","))
    });
    let data = file(&format!("{head}\n{}", rows.collect::<String>()));
    let result = compared(&data, "V10").unwrap();
    let mut named = details(&result, "item_turned_in_group");
    named.sort_unstable();
    assert_eq!(named, ["L1|V1|V10=1", "L1|V2|V10=2"]);
    assert!(details(&result, "item_two_ways").is_empty());
    assert!(details(&result, "axis_two_ways").is_empty());
}

/// Of two items that run against each other nobody can say which one is turned, so the axis is named and not an item.
#[test]
fn an_axis_of_two_items_is_named_and_no_item_is_blamed() {
    if !has_r() {
        return;
    }
    let data = file(&turned(&[1], |_, c| c[9] == "City"));
    let axis = |i: usize, items: &[&str]| json!({ "name": (["X", "M"][i]), "items": items });
    let structure = json!({ "constructs": [axis(0, &["V1", "V2"]), axis(1, &["V4", "V5", "V6"])], "paths": [[0, 1]] });
    let request = json!({ "token": data.summary.token, "analysis": "sem", "variables": [], "structure": structure, "group": "V10" });
    let r = find_rscript_executable(None).unwrap();
    let result = run_analysis(&data, &serde_json::from_value(request).unwrap(), &r).unwrap();
    assert_eq!(details(&result, "axis_two_ways"), ["L1|V10=1|V10=2"]);
    assert!(details(&result, "item_turned_in_group").is_empty());
    assert!(table(&result, "sem_group_paths").is_none());
}

/// A whole axis turned round in one group: its items still go together, and the same model holds with the other sign, so every
/// step costs what it cost before.
#[test]
fn a_whole_axis_that_runs_the_other_way_changes_no_step() {
    if !has_r() {
        return;
    }
    let data = file(&turned(&[3, 4, 5], |_, c| c[9] == "City"));
    let result = compared(&data, "V10").unwrap();
    assert!(details(&result, "item_turned_in_group").is_empty());
    let steps = table(&result, "sem_group_steps").unwrap();
    for (step, wanted) in [
        ("pattern", [43.580_19, 48.0]),
        ("loadings", [47.201_99, 54.0]),
    ] {
        close(&cells(steps, step, &["chi2", "df"]), &wanted, 1e-3);
    }
}

/// Eighteen people of the city, in whom one item runs the other way: too few to be sure, so the numbers stay and the item is
/// named. The solution of everybody is no start for that group; its own numbers are. The first step does not know which way an
/// item runs, so it costs the same as with the item as it was. The second is the lowest point of a search from many places.
#[test]
fn a_small_group_far_from_everybody_is_compared_with_a_caution() {
    if !has_r() {
        return;
    }
    let few = |text: &str| {
        let mut city = 0;
        let kept: Vec<&str> = (text.lines())
            .filter(|line| {
                city += usize::from(line.contains("City"));
                !line.contains("City") || city <= 18
            })
            .collect();
        file(&format!("{}\n", kept.join("\n")))
    };
    let as_it_was = compared(&few(ANSWERS), "V10").unwrap();
    let result = compared(&few(&turned(&[3], |_, c| c[9] == "City")), "V10").unwrap();
    assert_eq!(noted(&result, "groups_unsolved"), None);
    assert_eq!(details(&result, "item_unclear_in_group"), ["L2|V4|V10=1"]);
    assert!(details(&result, "item_turned_in_group").is_empty());
    assert!(table(&result, "sem_group_paths").is_some());
    let step =
        |r: &DataAnalysisResult, row| cells(table(r, "sem_group_steps").unwrap(), row, &["chi2"]);
    close(
        &step(&result, "pattern"),
        &step(&as_it_was, "pattern"),
        1e-3,
    );
    close(&step(&result, "loadings"), &[67.372], 1e-2);
}
