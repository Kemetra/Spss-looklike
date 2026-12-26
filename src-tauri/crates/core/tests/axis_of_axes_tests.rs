//! An axis that is made of other axes (a factor of the second order), with the numbers of lavaan 0.6-17
//! on the same made-up answers. More files are compared by scripts/compare_with_r. Tests that need R are
//! skipped without it.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{
    run_analysis, DataAnalysisRequest, DataAnalysisResult, ResultTable,
};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::CoreResult;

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
) -> Option<CoreResult<DataAnalysisResult>> {
    let Some(r) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
        return None;
    };
    let data = answers();
    let request: DataAnalysisRequest = serde_json::from_value(json!({
        "token": data.summary.token, "analysis": analysis, "variables": [],
        "structure": { "constructs": constructs, "paths": paths },
    }))
    .unwrap();
    Some(run_analysis(&data, &request, &r))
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
    let Some(result) = model("sem", &whole(), &[[4, 3]]) else {
        return;
    };
    let result = result.unwrap();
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

#[test]
fn three_parts_and_nothing_else_fit_as_well_as_the_parts_alone_and_that_is_said() {
    let three = [
        axis("A", 1),
        axis("B", 4),
        axis("C", 7),
        made_of("H", &[0, 1, 2]),
    ];
    let Some(result) = model("sem", &three, &[]) else {
        return;
    };
    let result = result.unwrap();
    assert_eq!(cell(&result, "sem_test", "model", "df"), 24.0);
    assert!(result.notes.iter().any(|n| n.code == "parts_not_tested"));
}

#[test]
fn models_that_cannot_be_answered_are_named_before_the_run() {
    let [a, b, y] = [axis("A", 1), axis("B", 4), axis("Y", 10)];
    let c = axis("C", 7);
    let refused = |analysis: &str, constructs: &[Value], paths: &[[usize; 2]], code: &str| {
        let Some(result) = model(analysis, constructs, paths) else {
            return;
        };
        let error = result.unwrap_err().to_string();
        assert!(error.contains(code), "{error}, and not {code}");
    };
    let two = made_of("H", &[0, 1]);
    refused(
        "sem",
        &[a.clone(), b.clone(), two.clone()],
        &[],
        "two_parts_alone",
    );
    refused(
        "sem",
        &[a.clone(), b.clone(), made_of("H", &[0])],
        &[],
        "two_parts_needed",
    );
    refused(
        "sem",
        &[
            a.clone(),
            b.clone(),
            c.clone(),
            two.clone(),
            made_of("G", &[1, 2]),
        ],
        &[],
        "part_taken",
    );
    refused(
        "sem",
        &[a.clone(), b.clone(), y.clone(), two.clone()],
        &[[0, 2]],
        "part_with_arrow",
    );
    refused(
        "pls",
        &[a.clone(), b.clone(), y.clone(), two.clone()],
        &[[3, 2]],
        "parts_in_sem_only",
    );
    // An older app does not know `parts`, and finds an axis without items.
    refused(
        "sem",
        &[a, b, json!({ "name": "H", "items": [] })],
        &[],
        "choose_columns",
    );
}
