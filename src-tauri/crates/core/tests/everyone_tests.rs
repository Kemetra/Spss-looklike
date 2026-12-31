//! Everybody who answered at least one item of the model counts (full information maximum likelihood, FIML). The numbers
//! are those of lavaan with `missing = "fiml"`, and nothing changes for a person who does not choose it.
//! Made-up answers only (`data/skipped_items.csv`: X leads to M, which leads to Y; about 5% of the answers of each item
//! are skipped). Skipped without R.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisResult, ResultTable};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;

const ANSWERS: &str = include_str!("data/skipped_items.csv");
const ARROWS: [[usize; 2]; 3] = [[0, 1], [1, 2], [0, 2]];

/// lavaan, `missing = "fiml"`: chi-square, its degrees of freedom, and the numbers estimated, the averages among them.
const TEST: [f64; 3] = [19.937_51, 24.0, 30.0];
const FIT: [(&str, f64); 6] = [
    ("cfi", 1.0),
    ("tli", 1.005_252),
    ("rmsea", 0.0),
    ("srmr", 0.024_702),
    ("nfi", 0.983_335),
    ("ifi", 1.003_465),
];
/// Estimate, S.E., C.R., and the standardised value with its error and its interval.
const COLUMNS: [&str; 7] = ["b", "se", "z", "beta", "std_se", "ci_low", "ci_high"];
const PATHS: [(&str, [f64; 7]); 3] = [
    (
        "L1|L2",
        [
            0.492_165, 0.066_717, 7.376_93, 0.481_347, 0.051_553, 0.380_306, 0.582_388,
        ],
    ),
    (
        "L2|L3",
        [
            0.378_761, 0.069_565, 5.444_72, 0.412_603, 0.067_652, 0.280_008, 0.545_199,
        ],
    ),
    (
        "L1|L3",
        [
            -0.022_753, 0.067_758, -0.335_79, -0.024_241, 0.072_227, -0.165_804, 0.117_322,
        ],
    ),
];
const ROUTE: [f64; 7] = [
    0.186_413, 0.041_630, 4.477_87, 0.198_605, 0.040_668, 0.118_898, 0.278_313,
];
/// The same arrows from the 246 people who answered every item: estimate and S.E., `likelihood = "wishart"`.
const WHOLE: [(&str, [f64; 2]); 2] = [
    ("L1|L2", [0.496_12, 0.087_70]),
    ("L2|L3", [0.308_80, 0.078_31]),
];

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

/// The answers with some of them changed: `change` gets the row, the column and the answer.
fn changed(change: impl Fn(usize, usize, &str) -> String) -> String {
    let (head, rows) = ANSWERS.split_once('\n').unwrap();
    let row = |(r, line): (usize, &str)| {
        let cells = line.trim_end().split(',').enumerate();
        let cells: Vec<String> = cells.map(|(c, v)| change(r, c, v)).collect();
        cells.join(",")
    };
    let rows: Vec<String> = rows.lines().enumerate().map(row).collect();
    format!("{head}\n{}\n", rows.join("\n"))
}

fn run(data: &Dataset, analysis: &str, details: &Value) -> Result<DataAnalysisResult, String> {
    run_paths(data, analysis, details, &ARROWS)
}

fn run_paths(
    data: &Dataset,
    analysis: &str,
    details: &Value,
    arrows: &[[usize; 2]],
) -> Result<DataAnalysisResult, String> {
    let axis = |i: usize| json!({ "name": (["X", "M", "Y"][i]), "items": (1..=3).map(|k| format!("V{}", 3 * i + k)).collect::<Vec<_>>() });
    let structure = json!({ "constructs": (0..3).map(axis).collect::<Vec<_>>(), "paths": arrows });
    let request = json!({ "token": data.summary.token, "analysis": analysis, "variables": [], "structure": structure, "details": details });
    let r = find_rscript_executable(None).unwrap_or_default();
    run_analysis(data, &serde_json::from_value(request).unwrap(), &r).map_err(|e| e.to_string())
}

fn everyone(data: &Dataset) -> Result<DataAnalysisResult, String> {
    run(data, "sem", &json!({ "everyone": true }))
}

fn table<'a>(result: &'a DataAnalysisResult, id: &str) -> &'a ResultTable {
    let mut found = result.tables.iter().chain(&result.printout);
    found
        .find(|t| t.id == id)
        .unwrap_or_else(|| panic!("no table {id}"))
}

fn cells(result: &DataAnalysisResult, id: &str, row: &str, columns: &[&str]) -> Vec<f64> {
    let t = table(result, id);
    let at = |c: &&str| t.columns.iter().position(|x| x.key == **c).unwrap();
    let r = t.rows.iter().find(|r| r.label.key == row);
    let r = r.unwrap_or_else(|| panic!("{id} has no {row}"));
    columns.iter().map(|c| r.cells[at(c)].unwrap()).collect()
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
fn the_numbers_are_those_of_lavaan() {
    if !has_r() {
        return;
    }
    let result = everyone(&file(ANSWERS)).unwrap();
    let test = cells(&result, "sem_test", "model", &["chi2", "df", "unknowns"]);
    close(&test, &TEST, 0.0001);
    for (row, value) in FIT {
        close(
            &cells(&result, "sem_fit", row, &["value"]),
            &[value],
            0.000_01,
        );
    }
    for (row, wanted) in PATHS {
        close(
            &cells(&result, "sem_paths", row, &COLUMNS),
            &wanted,
            0.000_02,
        );
    }
    close(
        &cells(&result, "sem_indirect", "L1|L2|L3", &COLUMNS),
        &ROUTE,
        0.000_02,
    );
    // Nothing that the other way needs repeated samples or whole rows for.
    for id in ["sem_normality", "sem_add_errors", "sem_loadings_robust"] {
        assert!(result
            .tables
            .iter()
            .chain(&result.printout)
            .all(|t| t.id != id));
    }
    assert!(noted(&result, "boot_samples").is_none());
}

#[test]
fn it_says_who_counts() {
    if !has_r() {
        return;
    }
    // Three people of the file answered none of these items.
    let none = changed(|r, _, v| if r < 3 { String::new() } else { v.into() });
    let named = none.replacen("x1", "who,x1", 1);
    let (head, rows) = named.split_once('\n').unwrap();
    let rows: Vec<String> = (rows.lines().enumerate())
        .map(|(i, line)| format!("{},{line}", i % 7))
        .collect();
    let data = file(&format!("{head}\n{}\n", rows.join("\n")));
    let axis = |i: usize| json!({ "name": (["X", "M", "Y"][i]), "items": (1..=3).map(|k| format!("V{}", 3 * i + k + 1)).collect::<Vec<_>>() });
    let structure = json!({ "constructs": (0..3).map(axis).collect::<Vec<_>>(), "paths": ARROWS });
    let request = json!({ "token": data.summary.token, "analysis": "sem", "variables": [], "structure": structure, "details": { "everyone": true } });
    let r = find_rscript_executable(None).unwrap();
    let result = run_analysis(&data, &serde_json::from_value(request).unwrap(), &r).unwrap();
    assert_eq!((result.rows_total, result.rows_used), (400, 397));
    assert_eq!(noted(&result, "nothing_answered"), Some("3"));
    let people = |row: &str| cells(&result, "sem_people", row, &["n"])[0];
    assert_eq!(people("everyone"), 397.0);
    assert_eq!(
        people("nothing_missing") + people("some_missing"),
        people("everyone")
    );
    assert!(result.details.everyone);
}

#[test]
fn nothing_changes_for_whoever_does_not_choose_it() {
    if !has_r() {
        return;
    }
    let data = file(ANSWERS);
    let usual = run(&data, "sem", &json!({ "seed": 7 })).unwrap();
    assert_eq!(usual.rows_used, 246);
    for (row, wanted) in WHOLE {
        close(
            &cells(&usual, "sem_paths", row, &["b", "se"]),
            &wanted,
            0.000_02,
        );
    }
    let saved = serde_json::to_value(&usual).unwrap();
    assert!(saved["details"].get("everyone").is_none());
    // Another analysis has no such choice, so it records none.
    let pls = run(&data, "pls", &json!({ "everyone": true })).unwrap();
    assert!(!pls.details.everyone);
}

#[test]
fn with_every_answer_there_it_differs_only_by_one_person() {
    if !has_r() {
        return;
    }
    // Whoever skipped an item gets another answer to it.
    let full = changed(|r, c, v| {
        if v.is_empty() {
            format!("{}", ((r * 7 + c * 3) % 5) as f64 / 2.0 - 1.0)
        } else {
            v.into()
        }
    });
    let data = file(&full);
    let (own, usual) = (
        everyone(&data).unwrap(),
        run(&data, "sem", &json!({})).unwrap(),
    );
    let chi = |r: &DataAnalysisResult| cells(r, "sem_test", "model", &["chi2"])[0];
    assert!((chi(&own) - chi(&usual) * 400.0 / 399.0).abs() < 0.000_01);
    for (row, _) in PATHS {
        let of = |r: &DataAnalysisResult| cells(r, "sem_paths", row, &["b", "beta"]);
        close(&of(&own), &of(&usual), 0.000_001);
    }
}

#[test]
fn it_refuses_what_cannot_be_calculated_and_says_why() {
    if !has_r() {
        return;
    }
    let refused = |text: &str| everyone(&file(text)).unwrap_err();
    // Nobody answered both the first item and the last one.
    let apart = changed(|r, c, v| {
        if (r % 2 == 0 && c == 0) || (r % 2 == 1 && c == 8) {
            String::new()
        } else {
            v.into()
        }
    });
    let said = refused(&apart);
    assert!(
        said.contains("never_together") && said.contains("x1 - y3"),
        "{said}"
    );
    // An item that is another one again.
    let twice = {
        let rows = ANSWERS.lines().map(|line| {
            let mut cells: Vec<&str> = line.trim_end().split(',').collect();
            if !line.starts_with('x') {
                cells[1] = cells[0];
            }
            cells.join(",")
        });
        rows.collect::<Vec<_>>().join("\n")
    };
    let said = refused(&twice);
    assert!(said.contains("overlapping_predictors"), "{said}");
    // The two ways do not go together, and neither takes the place of the other in silence.
    let both = json!({ "everyone": true, "ordered": true });
    assert!(run(&file(ANSWERS), "sem", &both).is_err());
}

#[test]
fn few_answers_together_are_named() {
    if !has_r() {
        return;
    }
    let rare = changed(|r, c, v| {
        if (r % 2 == 0 && r % 20 != 0 && c == 0) || (r % 2 == 1 && c == 8) {
            String::new()
        } else {
            v.into()
        }
    });
    let result = everyone(&file(&rare));
    match result {
        Ok(r) => assert!(
            noted(&r, "few_together").is_some_and(|k| k.starts_with("V1|V9|")),
            "{:?}",
            r.notes
        ),
        Err(e) => panic!("{e}"),
    }
}

/// lavaan joins two results that no arrow connects, unless it is told `auto.cov.y = FALSE`. The app does not, and says so.
#[test]
fn two_results_without_an_arrow_stay_apart() {
    if !has_r() {
        return;
    }
    let everyone = json!({ "everyone": true });
    let r = run_paths(&file(ANSWERS), "sem", &everyone, &[[0, 1], [0, 2]]).unwrap();
    let test = cells(&r, "sem_test", "model", &["chi2", "df"]);
    close(&test, &[51.865_58, 25.0], 0.000_1);
    close(&cells(&r, "sem_paths", "L1|L2", &["b"]), &[0.515], 0.000_6);
    close(&cells(&r, "sem_paths", "L1|L3", &["b"]), &[0.206], 0.000_6);
}

/// So many gaps that the best covariances have no solution, although no item repeats another and no pair is rare.
#[test]
fn too_many_gaps_blame_no_item() {
    if !has_r() {
        return;
    }
    let gaps = changed(|r, c, v| {
        if (r * (c + 3) + c * 5 + (r / 7) * 3) % 10 < 3 || (c == 4 && r % 4 != 0) {
            String::new()
        } else {
            v.into()
        }
    });
    let few: Vec<&str> = gaps.lines().take(41).collect();
    let said = everyone(&file(&few.join("\n"))).unwrap_err();
    assert!(said.contains("too_many_gaps|"), "{said}");
}

/// So few people answered every item that the best covariances make one item out of the others, although nobody's
/// answers do. Which way the search for them ends then hangs on the last digits, so the reason must not.
#[test]
fn covariances_that_alone_repeat_an_item_blame_nothing() {
    if !has_r() {
        return;
    }
    let gaps = changed(|r, c, v| {
        if (r + c * 9 + (r / 3) * c) % 10 < 1 {
            String::new()
        } else {
            v.into()
        }
    });
    let few: Vec<&str> = gaps.lines().take(21).collect();
    let said = everyone(&file(&few.join("\n"))).unwrap_err();
    assert!(said.contains("too_many_gaps|"), "{said}");
}

/// An item that repeats another is named also where the gaps are many.
#[test]
fn a_repeated_item_is_named_behind_many_gaps() {
    if !has_r() {
        return;
    }
    let file_of = |repeated: bool| {
        let mut lines: Vec<Vec<String>> = ANSWERS
            .lines()
            .take(141)
            .map(|l| l.split(',').map(String::from).collect())
            .collect();
        for (r, line) in lines.iter_mut().enumerate().skip(1) {
            if repeated {
                line[1] = line[0]
                    .parse::<f64>()
                    .map_or(String::new(), |v| (2.0 * v + 1.0).to_string());
            }
            for (c, cell) in line.iter_mut().enumerate() {
                if (r * 7919 + c * 104_729 + r * c * 31) % 97 < 30 {
                    cell.clear();
                }
            }
        }
        lines
            .iter()
            .map(|l| l.join(","))
            .collect::<Vec<_>>()
            .join("\n")
    };
    let said = everyone(&file(&file_of(true))).unwrap_err();
    assert!(said.contains("overlapping_predictors|"), "{said}");
    if let Err(said) = everyone(&file(&file_of(false))) {
        assert!(!said.contains("overlapping_predictors|"), "{said}");
    }
}
