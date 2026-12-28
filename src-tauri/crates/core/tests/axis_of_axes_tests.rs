//! An axis that is made of other axes, with the numbers of lavaan 0.6-17 (a factor of the second order)
//! and of plspm 0.6.0 (in two stages) on the same made-up answers. More files are compared by
//! scripts/compare_with_r. Tests that need R are skipped without it.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{
    run_analysis, DataAnalysisRequest, DataAnalysisResult, ResultTable,
};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::CoreResult;

fn has_r() -> bool {
    let found = find_rscript_executable(None).is_some();
    if !found {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

/// Three items for each of A, B, C and Y. A, B and C share something, and Y follows from it.
fn answers() -> Dataset {
    let mut state = 23u32;
    let mut chance = move || {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(state >> 8) / f64::from(1u32 << 24)
    };
    let mut text = String::from("a1,a2,a3,b1,b2,b3,c1,c2,c3,y1,y2,y3\n");
    for _ in 0..150 {
        let shared = chance();
        let axes = [0.6, 0.55, 0.65, 0.5].map(|share| share * shared + (1.0 - share) * chance());
        let row: Vec<String> = (0..12)
            .map(|i| {
                (100.0 * (0.6 * axes[i / 3] + 0.4 * chance()))
                    .round()
                    .to_string()
            })
            .collect();
        text += &format!("{}\n", row.join(","));
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

/// The same shape with more people and values like a bell, where a search that begins in the wrong place finds nothing.
/// `turned`: the axis whose answers run the other way.
fn like_a_bell(turned: Option<usize>) -> Dataset {
    let mut state = 23u32;
    let mut chance = move || {
        let mut sum = 0.0;
        for _ in 0..12 {
            state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            sum += f64::from(state >> 8) / f64::from(1u32 << 24);
        }
        sum - 6.0
    };
    let mut text = String::from("a1,a2,a3,b1,b2,b3,c1,c2,c3,y1,y2,y3\n");
    for _ in 0..300 {
        let shared = chance();
        let axes = [(0.8, 0.6), (0.7, 0.7), (0.75, 0.65), (0.5, 0.8)]
            .map(|(a, b)| a * shared + b * chance());
        let row: Vec<String> = (0..12)
            .map(|i| {
                let answer = 3.0 + (1.0 + (i % 3) as f64) * (0.8 * axes[i / 3] + 0.6 * chance());
                let is_turned = turned == Some(i / 3);
                format!("{:.3}", if is_turned { 20.0 - answer } else { answer })
            })
            .collect();
        text += &format!("{}\n", row.join(","));
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn axis(name: &str, first: usize) -> Value {
    let items: Vec<String> = (first..first + 3).map(|i| format!("V{i}")).collect();
    json!({ "name": name, "items": items })
}

fn made_of(name: &str, parts: &[usize]) -> Value {
    json!({ "name": name, "items": [], "parts": parts })
}

fn model(
    analysis: &str,
    constructs: &[Value],
    paths: &[[usize; 2]],
    group: Option<&str>,
) -> CoreResult<DataAnalysisResult> {
    model_of(&answers(), analysis, constructs, paths, group)
}

fn model_of(
    data: &Dataset,
    analysis: &str,
    constructs: &[Value],
    paths: &[[usize; 2]],
    group: Option<&str>,
) -> CoreResult<DataAnalysisResult> {
    let request: DataAnalysisRequest = serde_json::from_value(json!({
        "token": data.summary.token, "analysis": analysis, "variables": [], "group": group,
        "structure": { "constructs": constructs, "paths": paths },
    }))
    .unwrap();
    run_analysis(data, &request, &find_rscript_executable(None).unwrap())
}

fn ordered(constructs: &[Value], paths: &[[usize; 2]]) -> CoreResult<DataAnalysisResult> {
    let data = answers();
    let request: DataAnalysisRequest = serde_json::from_value(json!({
        "token": data.summary.token, "analysis": "sem", "variables": [], "details": { "ordered": true },
        "structure": { "constructs": constructs, "paths": paths },
    }))
    .unwrap();
    run_analysis(&data, &request, &find_rscript_executable(None).unwrap())
}

/// `sem_parts:L5` is the table of the axis L5.
fn table<'a>(result: &'a DataAnalysisResult, name: &str) -> Option<&'a ResultTable> {
    let (id, about) = name.split_once(':').unwrap_or((name, ""));
    (result.tables.iter())
        .find(|t| t.id == id && t.subject.as_ref().map_or("", |s| &s.key) == about)
}

fn cell(result: &DataAnalysisResult, name: &str, row: &str, col: &str) -> f64 {
    let t = table(result, name).unwrap_or_else(|| panic!("no {name}"));
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    let row = t.rows.iter().find(|r| r.label.key == row).unwrap();
    row.cells[c].unwrap_or(f64::NAN)
}

/// The first three axes, and the one that they make up.
fn whole() -> Vec<Value> {
    vec![
        axis("A", 1),
        axis("B", 4),
        axis("C", 7),
        axis("Y", 10),
        made_of("H", &[0, 1, 2]),
    ]
}

#[test]
fn an_axis_made_of_axes_has_the_numbers_of_lavaan() {
    if !has_r() {
        return;
    }
    let result = model("sem", &whole(), &[[4, 3]], None).unwrap();
    // lavaan searched on answers divided by 20, where its last digits stand still.
    let near = |table: &str, row: &str, col: &str, lavaan: f64| {
        let app = cell(&result, table, row, col);
        assert!(
            (app - lavaan).abs() < 1e-7 * lavaan.abs().max(1.0),
            "{table} {row} {col}: {app}, lavaan {lavaan}"
        );
    };
    near("sem_test", "model", "chi2", 66.609_610_0);
    near("sem_test", "model", "df", 50.0);
    // The three axes alone, every two of them correlated: what the axis above them explains.
    assert_eq!(cell(&result, "sem_measurement", "measurement", "df"), 48.0);
    for (part, b, se, z, loading) in [
        (
            "L2",
            0.922_848_518,
            0.174_605_028,
            0.922_848_518 / 0.174_605_028,
            0.782_213_930,
        ),
        (
            "L3",
            0.882_441_240,
            0.171_039_169,
            0.882_441_240 / 0.171_039_169,
            0.857_627_517,
        ),
    ] {
        for (col, lavaan) in [("b", b), ("se", se), ("z", z), ("beta", loading)] {
            near("sem_parts:L5", part, col, lavaan);
        }
    }
    // The first part gives the axis its unit, so it has no error.
    near("sem_parts:L5", "L1", "b", 1.0);
    near("sem_parts:L5", "L1", "beta", 0.775_136_739);
    assert!(cell(&result, "sem_parts:L5", "L1", "se").is_nan());
    for (col, lavaan) in [
        ("b", 1.047_805_777),
        ("se", 0.191_987_558),
        ("beta", 0.729_544_914),
    ] {
        near("sem_paths", "L5|L4", col, lavaan);
    }
    let loadings = [0.775_136_739f64, 0.782_213_930, 0.857_627_517];
    near(
        "sem_made",
        "L5",
        "ave",
        loadings.iter().map(|l| l * l).sum::<f64>() / 3.0,
    );
    // The axis has no items, so it has no table of items, and nothing is said of it that needs them.
    assert!(table(&result, "sem_loadings:L4").is_some());
    assert!(table(&result, "sem_loadings:L5").is_none());
    let quality = table(&result, "sem_quality").unwrap();
    assert_eq!(quality.rows.len(), 4);
    let own = &result.structure.as_ref().unwrap().constructs[4];
    assert_eq!(
        (own.items.len(), own.parts.as_slice()),
        (0, [0usize, 1, 2].as_slice())
    );
}

/// The model is the same one, whichever part runs the other way: only signs change.
#[test]
fn a_part_that_runs_the_other_way_changes_only_signs() {
    if !has_r() {
        return;
    }
    let straight = model_of(&like_a_bell(None), "sem", &whole(), &[[4, 3]], None).unwrap();
    for turned in 0..3 {
        let data = like_a_bell(Some(turned));
        let result = model_of(&data, "sem", &whole(), &[[4, 3]], None)
            .unwrap_or_else(|e| panic!("part {turned}: {e:?}"));
        let both = |table: &str, row: &str, col: &str| {
            let [a, b] = [&straight, &result].map(|r| cell(r, table, row, col));
            assert!((a.abs() - b.abs()).abs() < 1e-6, "{turned} {row}: {a}, {b}");
            b
        };
        both("sem_test", "model", "chi2");
        both("sem_paths", "L5|L4", "beta");
        for part in 0..3 {
            let b = both("sem_parts:L5", &format!("L{}", part + 1), "beta");
            // The first part gives the axis its direction.
            assert_eq!(
                b < 0.0,
                turned != 0 && part == turned || turned == 0 && part != 0
            );
        }
    }
}

#[test]
fn three_parts_and_nothing_else_fit_as_well_as_the_parts_alone_and_that_is_said() {
    if !has_r() {
        return;
    }
    let three = [
        axis("A", 1),
        axis("B", 4),
        axis("C", 7),
        made_of("H", &[0, 1, 2]),
    ];
    let result = model("sem", &three, &[], None).unwrap();
    assert_eq!(cell(&result, "sem_test", "model", "df"), 24.0);
    assert!(result.notes.iter().any(|n| n.code == "parts_not_tested"));
}

/// plspm ran twice: with A, B and C in the place of H, and with their scores as its items.
#[test]
fn pls_goes_through_two_stages_with_the_numbers_of_plspm() {
    if !has_r() {
        return;
    }
    for (makes_up, path, r2, table, column, parts) in [
        (
            false,
            0.570_162_048_2,
            0.325_084_761_2,
            "pls_loadings:L5",
            "loading",
            [0.800_455_559_4, 0.797_055_526_5, 0.827_281_842_7],
        ),
        (
            true,
            0.570_947_824_9,
            0.325_981_418_8,
            "pls_weights:L5",
            "weight_b",
            [0.320_701_911_6, 0.449_846_153_5, 0.462_867_797_3],
        ),
    ] {
        let mut constructs = whole();
        constructs[4]["formative"] = json!(makes_up);
        let result = model("pls", &constructs, &[[4, 3]], None).unwrap();
        let near = |table: &str, row: &str, col: &str, plspm: f64| {
            let app = cell(&result, table, row, col);
            assert!(
                (app - plspm).abs() < 1e-6,
                "{table} {row} {col}: {app}, plspm {plspm}"
            );
        };
        near("pls_paths", "L5|L4", "b", path);
        near("pls_r2", "L4", "r2", r2);
        for (part, plspm) in ["L1", "L2", "L3"].iter().zip(parts) {
            near(table, part, column, plspm);
        }
        // The items of a part have their loadings from the first stage, whatever H is.
        near("pls_loadings:L1", "V1", "loading", 0.833_542_642_9);
        // Every sample goes through both stages, so the parts have an interval too.
        assert!(cell(&result, table, "L1", "boot_se") > 0.0);
        // What needs the answers of new people, or two groups, is not worked out in two stages.
        assert!(result.tables.iter().all(|t| t.id != "pls_predict"));
    }
}

#[test]
fn models_that_cannot_be_answered_are_named_before_the_run() {
    if !has_r() {
        return;
    }
    let [a, b, y] = [axis("A", 1), axis("B", 4), axis("Y", 10)];
    let c = axis("C", 7);
    let refused = |result: CoreResult<DataAnalysisResult>, code: &str| {
        let error = result.unwrap_err().to_string();
        assert!(error.contains(code), "{error}, and not {code}");
    };
    let sem = |constructs: &[Value], paths: &[[usize; 2]]| model("sem", constructs, paths, None);
    let two = made_of("H", &[0, 1]);
    let wrong = "Invalid axis of axes";
    // Two parts have one covariance, which cannot give two loadings.
    refused(
        sem(&[a.clone(), b.clone(), two.clone()], &[]),
        "two_parts_alone",
    );
    // One part is no axis of axes, a part belongs to one axis only, and leaves its arrows to it.
    refused(sem(&[a.clone(), b.clone(), made_of("H", &[0])], &[]), wrong);
    let twice = [a.clone(), b.clone(), c, two.clone(), made_of("G", &[1, 2])];
    refused(sem(&twice, &[]), wrong);
    let four = [a.clone(), b.clone(), y, two];
    refused(sem(&four, &[[0, 2]]), wrong);
    refused(
        model("fairness", &four, &[], Some("V7")),
        "parts_with_groups",
    );
    // The answers as an order are another calculation, which does not know such an axis yet.
    refused(ordered(&four, &[[3, 2]]), "parts_with_order");
    // An older app does not know `parts`, and finds an axis without items.
    let empty = json!({ "name": "H", "items": [] });
    refused(sem(&[a, b, empty], &[]), "choose_columns");
}
