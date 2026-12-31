//! Two mediators that stand side by side: what the arrows leave unexplained in the two may go together (M ~~ N).
//! The numbers are those of lavaan for the same file, and nothing changes for a model that does not ask for it.
//! Made-up answers only (`data/two_mediators.csv`: X leads to M and N, and both lead to Y). Skipped without R.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisResult, ResultTable};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;

const ANSWERS: &str = include_str!("data/two_mediators.csv");
const SIDE_BY_SIDE: [[usize; 2]; 4] = [[0, 1], [0, 2], [1, 3], [2, 3]];

/// lavaan, `likelihood = "wishart"`: chi-square and its degrees of freedom without the link and with it.
const APART: [f64; 2] = [74.5079, 50.0];
const JOINED: [f64; 2] = [30.5919, 49.0];
/// Its modification index for M ~~ N, the expected value, and the standardised one.
const OFFER: [f64; 3] = [43.3321, 0.17641, 0.51082];
/// Estimate, S.E. and standardised value of each arrow, with the link.
const ARROWS: [(&str, [f64; 3]); 4] = [
    ("L1|L2", [0.54879, 0.06716, 0.56026]),
    ("L1|L3", [0.45170, 0.06622, 0.46102]),
    ("L2|L4", [0.43708, 0.08271, 0.46817]),
    ("L3|L4", [0.19889, 0.07728, 0.21309]),
];
/// The link: covariance (with N - 1), and correlation.
const REST: [f64; 2] = [0.18037, 0.47312];
/// The same model for the answers in steps, `estimator = "WLSMV"`: the scaled test, and the link with its error and interval.
const ORDERED: [f64; 2] = [34.0688, 49.0];
const ORDERED_REST: [f64; 4] = [0.49147, 0.06705, 0.36005, 0.62289];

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

/// The answers as one of five steps.
fn in_steps() -> String {
    let (head, rows) = ANSWERS.split_once('\n').unwrap();
    let step = |v: &str| {
        let v: f64 = v.trim().parse().unwrap();
        let passed = [-1.0, -0.3, 0.3, 1.0].iter().filter(|c| v >= **c).count();
        (passed + 1).to_string()
    };
    let row = |line: &str| line.split(',').map(step).collect::<Vec<_>>().join(",");
    let rows: Vec<String> = rows.lines().map(row).collect();
    format!("{head}\n{}\n", rows.join("\n"))
}

fn run(
    data: &Dataset,
    analysis: &str,
    paths: &[[usize; 2]],
    rests: Value,
    details: Value,
) -> Result<DataAnalysisResult, String> {
    let axis = |i: usize| json!({ "name": (["X", "M", "N", "Y"][i]), "items": (1..=3).map(|k| format!("V{}", 3 * i + k)).collect::<Vec<_>>() });
    let mut structure =
        json!({ "constructs": (0..4).map(axis).collect::<Vec<_>>(), "paths": paths });
    if !rests.is_null() {
        structure["rests"] = rests;
    }
    let request = json!({ "token": data.summary.token, "analysis": analysis, "variables": [], "structure": structure, "details": details });
    let r = find_rscript_executable(None).unwrap_or_default();
    run_analysis(data, &serde_json::from_value(request).unwrap(), &r).map_err(|e| e.to_string())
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
    let data = file(ANSWERS);
    let usual = json!({});
    let apart = run(&data, "sem", &SIDE_BY_SIDE, Value::Null, usual.clone()).unwrap();
    close(
        &cells(&apart, "sem_test", "model", &["chi2", "df"]),
        &APART,
        0.001,
    );
    assert!(apart.tables.iter().all(|t| t.id != "sem_rests"));
    // The pair is offered beside the arrows. lavaan counts with N, and AMOS with N - 1.
    let offered = cells(&apart, "sem_add_rests", "L2|L3", &["mi", "change"]);
    close(&offered, &[OFFER[0] * 399.0 / 400.0, OFFER[1]], 0.001);
    let arrow = cells(&apart, "sem_add_paths", "L2|L3", &["mi"])[0];
    assert!((arrow - offered[0]).abs() < 0.001);
    close(
        &cells(&apart, "sem_all_rests", "L2|L3", &["change_std"]),
        &OFFER[2..],
        0.001,
    );

    let joined = run(&data, "sem", &SIDE_BY_SIDE, json!([[2, 1]]), usual).unwrap();
    close(
        &cells(&joined, "sem_test", "model", &["chi2", "df"]),
        &JOINED,
        0.001,
    );
    for (row, wanted) in ARROWS {
        close(
            &cells(&joined, "sem_paths", row, &["b", "se", "beta"]),
            &wanted,
            0.0005,
        );
    }
    let rest = table(&joined, "sem_rests");
    assert_eq!(rest.rows[0].label.names, ["M", "N"]);
    let found = cells(&joined, "sem_rests", "L2|L3", &["b", "r"]);
    close(&found, &[REST[0] * 399.0 / 400.0, REST[1]], 0.0005);
    let ends = cells(&joined, "sem_rests", "L2|L3", &["boot_low", "boot_high"]);
    assert!(ends[0] > 0.3 && ends[0] < found[1] && found[1] < ends[1] && ends[1] < 0.65);
    // What is in the model is not offered again.
    let offers = joined.tables.iter().chain(&joined.printout);
    assert!(offers
        .filter(|t| ["sem_add_rests", "sem_all_rests"].contains(&t.id.as_str()))
        .all(|t| t.rows.iter().all(|r| r.label.key != "L2|L3")));
    assert_eq!(joined.structure.unwrap().rests, [[2, 1]]);
}

#[test]
fn answers_that_are_an_order_have_the_same_link() {
    if !has_r() {
        return;
    }
    let data = file(&in_steps());
    let asked = json!({ "ordered": true });
    let joined = run(&data, "sem", &SIDE_BY_SIDE, json!([[1, 2]]), asked).unwrap();
    close(
        &cells(&joined, "sem_test", "model", &["chi2", "df"]),
        &ORDERED,
        0.01,
    );
    close(
        &cells(
            &joined,
            "sem_rests",
            "L2|L3",
            &["r", "std_se", "ci_low", "ci_high"],
        ),
        &ORDERED_REST,
        0.001,
    );
}

/// Only two axes that arrows lead to, with no way from one to the other, can stand side by side.
#[test]
fn only_axes_that_stand_side_by_side_can_be_linked() {
    let data = file(ANSWERS);
    let refused = |analysis: &str, paths: &[[usize; 2]], rests: Value| {
        run(&data, analysis, paths, rests, json!({}))
            .expect_err("refused")
            .contains("Invalid pair of unexplained parts")
    };
    let through = [[0, 1], [1, 2], [2, 3], [0, 3]];
    assert!(refused("sem", &SIDE_BY_SIDE, json!([[0, 1]])));
    assert!(refused("sem", &SIDE_BY_SIDE, json!([[1, 1]])));
    assert!(refused("sem", &SIDE_BY_SIDE, json!([[1, 3]])));
    assert!(refused("sem", &SIDE_BY_SIDE, json!([[1, 9]])));
    assert!(refused("sem", &SIDE_BY_SIDE, json!([[1, 2], [2, 1]])));
    assert!(refused("sem", &through, json!([[1, 3]])));
    assert!(refused("sem", &[], json!([[1, 2]])));
    assert!(refused("pls", &SIDE_BY_SIDE, json!([[1, 2]])));
}

/// 250 made-up people whose M is X and a little of its `own`: in some of the drawn samples nothing of M is left unexplained.
fn nothing_left(own: f64) -> String {
    let mut state = 41u32;
    let mut mood = || {
        let mut chance = || {
            state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            f64::from(state >> 8) / f64::from(1u32 << 24)
        };
        1.7 * (chance() + chance() + chance() + chance() - 2.0)
    };
    let mut text = String::from("x1,x2,x3,m1,m2,m3,n1,n2,n3,y1,y2,y3\n");
    for _ in 0..250 {
        let x = mood();
        let n = 0.4 * x + 0.9 * mood();
        let y = 0.4 * x + 0.3 * n + 0.7 * mood();
        let m = x + own * mood();
        // The items of X and of M have a little more in common than the two axes, which lifts R2 above 1.
        let more = [mood(), mood(), mood()];
        let mut row = Vec::new();
        for (a, axis) in [x, m, n, y].into_iter().enumerate() {
            for same in more {
                let shared = if a < 2 { 0.3 * same } else { 0.0 };
                row.push(format!("{:.3}", 0.7 * axis + shared + 0.6 * mood()));
            }
        }
        text += &(row.join(",") + "\n");
    }
    text
}

/// The interval of the link, and that of HTMT with the link in the model and without it.
fn ends_of(answers: &str) -> ([Option<f64>; 2], Vec<f64>, Vec<f64>) {
    let data = file(answers);
    let asked = |rests: Value| run(&data, "sem", &SIDE_BY_SIDE, rests, json!({ "seed": 5 }));
    let (with, without) = (asked(json!([[1, 2]])).unwrap(), asked(Value::Null).unwrap());
    let ends = |r: &DataAnalysisResult| cells(r, "htmt", "L1|L2", &["boot_low", "boot_high"]);
    assert!(with
        .notes
        .iter()
        .all(|n| n.code != "no_intervals" && n.code != "boot_dropped"));
    let own = table(&with, "sem_rests");
    let at = |c: &str| own.columns.iter().position(|x| x.key == c).unwrap();
    let link = ["boot_low", "boot_high"].map(|c| own.rows[0].cells[at(c)]);
    (link, ends(&with), ends(&without))
}

#[test]
fn a_link_that_has_no_value_in_a_sample_does_not_cost_the_other_numbers_that_sample() {
    if !has_r() {
        return;
    }
    // Missing in about half of the samples, and in 4%: fewer than one in twenty, but more than the 2.5% that an interval
    // leaves out at one end.
    for own in [0.0, 0.5] {
        let (link, with, without) = ends_of(&nothing_left(own));
        assert_eq!(link, [None, None]);
        // HTMT does not depend on the model at all, so its interval has to be the same.
        close(&with, &without, 0.01);
    }
}

/// Sixteen people, made up. From the usual first guess the model with the link ends where it fits worse than without it.
const FEW: &str = "V1,V2,V3,V4,V5,V6,V7,V8\n\
1,2,2,1,1,1,-1.7,-2.1\n\
4,3,4,5,5,3,1.88,-0.3\n\
5,4,4,1,1,4,-0.79,-0.1\n\
4,1,2,3,3,1,-0.25,0.2\n\
1,3,2,3,3,4,-0.72,-0.2\n\
3,2,3,3,3,5,-0.01,-1.3\n\
2,2,5,3,1,5,1.38,1.3\n\
3,5,1,3,4,3,1.05,-0.4\n\
1,1,1,1,2,2,-1.87,0.9\n\
5,5,5,4,5,4,0.57,-1.4\n\
3,3,5,2,3,3,0.97,2.5\n\
5,5,4,2,3,5,-1.25,1.2\n\
2,2,1,1,3,2,-0.98,-1.2\n\
5,4,1,3,1,2,-0.85,-1.4\n\
4,1,5,4,3,3,1.45,-0.4\n\
5,2,5,4,1,4,0.38,-0.2\n";

#[test]
fn the_search_with_the_link_also_starts_where_the_model_without_it_ends() {
    if !has_r() {
        return;
    }
    let axes = json!([
        { "name": "X", "items": ["V1", "V2", "V3"] }, { "name": "Y", "items": ["V4", "V5", "V6"] },
        { "name": "M", "items": ["V7"] }, { "name": "N", "items": ["V8"] }
    ]);
    let data = file(FEW);
    let fit = |rests: Value| {
        let request = json!({ "token": data.summary.token, "analysis": "sem", "variables": [], "details": {},
            "structure": { "constructs": axes, "paths": [[0, 2], [0, 3], [0, 1], [2, 1], [3, 1]], "rests": rests } });
        let r = find_rscript_executable(None).unwrap_or_default();
        run_analysis(&data, &serde_json::from_value(request).unwrap(), &r).unwrap()
    };
    let (apart, joined) = (fit(json!([])), fit(json!([[2, 3]])));
    let chi = |of: &DataAnalysisResult| cells(of, "sem_test", "model", &["chi2"])[0];
    assert!(chi(&joined) <= chi(&apart) + 1e-9);
    // lavaan, chi-square times 15 of 16.
    close(&[chi(&joined)], &[20.852993], 1e-5);
    close(
        &cells(&joined, "sem_rests", "L3|L4", &["b"]),
        &[-0.0032088],
        1e-6,
    );
}
