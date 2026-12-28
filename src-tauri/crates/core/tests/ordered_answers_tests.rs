//! The covariance model for answers that are an order (WLSMV): its numbers beside those of lavaan 0.7-4, what it refuses
//! and why, and that nothing changes for a person who does not choose it. `scripts/compare_with_r` compares every number
//! on eight more files. Made-up data only. Skipped without R.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{
    run_analysis, DataAnalysisResult, ResultLabel, ResultTable,
};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;

fn has_r() -> bool {
    let found = find_rscript_executable(None).is_some();
    if !found {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

const EVEN: [f64; 4] = [-0.8, -0.3, 0.3, 0.8];
const LEANING: [f64; 4] = [-1.6, -1.1, -0.6, -0.1];

/// Nine items of three axes, A before B before C. A feeling turns into the next answer at each of the `cuts`.
fn answers(people: usize, cuts: &[f64]) -> Vec<Vec<f64>> {
    let mut state = 23u32;
    let mut mood = || {
        let mut chance = || {
            state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            f64::from(state >> 8) / f64::from(1u32 << 24)
        };
        chance() + chance() + chance() + chance() - 2.0
    };
    let mut person = || {
        let a = mood();
        let b = 0.5 * a + mood();
        let c = 0.3 * a + 0.4 * b + mood();
        let mut row = Vec::new();
        for axis in [a, b, c] {
            for _ in 0..3 {
                let felt = axis + 0.9 * mood();
                row.push(cuts.iter().fold(1.0, |n, cut| n + f64::from(felt > *cut)));
            }
        }
        row
    };
    (0..people).map(|_| person()).collect()
}

fn file(rows: &[Vec<f64>]) -> Dataset {
    let line = |cells: Vec<String>| cells.join(",") + "\n";
    let mut text = line((1..=rows[0].len()).map(|i| format!("i{i}")).collect());
    for row in rows {
        // An answer that is not a number stands for an empty one.
        let cell = |v: &f64| {
            if v.is_nan() {
                String::new()
            } else {
                v.to_string()
            }
        };
        text += &line(row.iter().map(cell).collect());
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

/// The same answers, but one item belongs to other people: everybody gets that of the person `by` places further on.
fn exchanged(rows: &[Vec<f64>], item: usize, by: usize) -> Vec<Vec<f64>> {
    let mut other = rows.to_vec();
    for (i, row) in other.iter_mut().enumerate() {
        row[item - 1] = rows[(i + by) % rows.len()][item - 1];
    }
    other
}

/// The model of `axes`, given as the numbers of their items.
fn model(axes: &[&[usize]], paths: &[[usize; 2]], errors: &[[usize; 2]]) -> Value {
    let key = |i: &usize| format!("V{i}");
    let axis = |(name, items): (&str, &&[usize])| json!({ "name": name, "items": items.iter().map(key).collect::<Vec<_>>() });
    let constructs: Vec<Value> = ["A", "B", "C"].into_iter().zip(axes).map(axis).collect();
    json!({
        "constructs": constructs,
        "paths": paths,
        "errors": errors.iter().map(|pair| pair.each_ref().map(key)).collect::<Vec<_>>(),
    })
}

const THREE: [&[usize]; 3] = [&[1, 2, 3], &[4, 5, 6], &[7, 8, 9]];

fn ask(
    data: &Dataset,
    analysis: &str,
    structure: &Value,
    details: &Value,
) -> Result<DataAnalysisResult, String> {
    let request = json!({ "token": data.summary.token, "analysis": analysis, "variables": [], "structure": structure, "details": details });
    let program = find_rscript_executable(None).unwrap();
    run_analysis(data, &serde_json::from_value(request).unwrap(), &program)
        .map_err(|e| e.to_string())
}

fn ordered(data: &Dataset, structure: &Value) -> Result<DataAnalysisResult, String> {
    ask(data, "sem", structure, &json!({ "ordered": true }))
}

/// The names of a person's columns and axes, or the word of the app where there are none.
fn said(label: &ResultLabel) -> String {
    if label.names.is_empty() {
        label.key.clone()
    } else {
        label.names.join("|")
    }
}

/// `id` may name the axis that a table is about, as in `sem_loadings:A`.
fn cell(result: &DataAnalysisResult, id: &str, row: &str, col: &str) -> f64 {
    let about = |t: &ResultTable| {
        t.subject
            .as_ref()
            .map_or(t.id.clone(), |s| format!("{}:{}", t.id, said(s)))
    };
    let t = result.tables.iter().find(|t| about(t) == id);
    let t = t.unwrap_or_else(|| panic!("no table {id}"));
    let c = t.columns.iter().position(|c| said(c) == col).unwrap();
    let r = t.rows.iter().find(|r| said(&r.label) == row);
    r.unwrap_or_else(|| panic!("{id} has no {row}")).cells[c].unwrap()
}

fn notes(result: &DataAnalysisResult) -> Vec<String> {
    let notes = result.notes.iter();
    notes
        .map(|n| format!("{}|{}", n.code, said(&n.detail)))
        .collect()
}

#[test]
fn the_numbers_are_those_of_lavaan() {
    if !has_r() {
        return;
    }
    let data = file(&answers(260, &EVEN));
    let all = ordered(&data, &model(&THREE, &[[0, 1], [0, 2], [1, 2]], &[[1, 4]])).unwrap();
    // sem("A =~ i1 + i2 + i3 ... B ~ ab*A ... i1 ~~ i4 ... q := ab*bc", d, ordered = TRUE, estimator = "WLSMV",
    // auto.cov.lv.x = TRUE, auto.cov.y = FALSE) of lavaan 0.7-4, standardizedSolution() and fitMeasures().
    for (table, row, values) in [
        (
            "sem_loadings:A",
            "i1",
            [0.854_027_1, 0.050_864_8, 0.754_333_9, 0.953_720_3],
        ),
        (
            "sem_loadings:C",
            "i8",
            [0.726_646_2, 0.050_091_3, 0.628_469_0, 0.824_823_3],
        ),
        (
            "sem_paths",
            "A|B",
            [0.500_935_7, 0.063_681_3, 0.376_122_7, 0.625_748_7],
        ),
        (
            "sem_paths",
            "A|C",
            [0.210_669_1, 0.083_248_0, 0.047_506_0, 0.373_832_3],
        ),
        (
            "sem_paths",
            "B|C",
            [0.397_930_4, 0.079_703_3, 0.241_714_7, 0.554_146_0],
        ),
        (
            "sem_indirect",
            "A|B|C",
            [0.199_337_5, 0.046_663_1, 0.107_879_6, 0.290_795_5],
        ),
        (
            "sem_errors",
            "i1|i4",
            [-0.197_250_9, 0.232_007_6, -0.651_977_4, 0.257_475_6],
        ),
    ] {
        let value = if table == "sem_errors" { "r" } else { "beta" };
        for (col, lavaan) in [value, "std_se", "ci_low", "ci_high"]
            .into_iter()
            .zip(values)
        {
            let app = cell(&all, table, row, col);
            assert!(
                (app - lavaan).abs() < 2e-5,
                "{table} {row} {col}: {app} {lavaan}"
            );
        }
    }
    for (table, row, col, lavaan) in [
        ("sem_paths", "A|B", "b", 0.526_239_2),
        ("sem_paths", "A|B", "se", 0.075_209_4),
        ("sem_paths", "A|C", "p", 0.013_806_9),
        ("sem_test", "model", "chi2", 26.243_753_1),
        ("sem_test", "model", "df", 23.0),
        ("sem_test", "model", "p", 0.289_494_5),
        ("sem_test", "model", "unknowns", 49.0),
        ("sem_fit", "cfi", "value", 0.997_770_6),
        ("sem_fit", "tli", "value", 0.996_510_5),
        ("sem_fit", "rmsea", "value", 0.023_335_1),
        ("sem_fit", "rmsea", "ci_high", 0.058_122_4),
        ("sem_fit", "srmr", "value", 0.034_268_5),
        // "usrmr" of lavResiduals(), which lets the interval begin below zero.
        ("sem_fit", "usrmr", "value", 0.013_184_0),
        ("sem_fit", "usrmr", "ci_low", 0.0),
        ("sem_fit", "usrmr", "ci_high", 0.030_660_5),
        ("sem_r2", "B", "r2", 0.250_936_6),
        ("sem_r2", "C", "r2", 0.286_718_6),
    ] {
        let app = cell(&all, table, row, col);
        assert!(
            (app - lavaan).abs() < 5e-5,
            "{table} {row} {col}: {app} {lavaan}"
        );
    }
    assert_eq!(notes(&all), [""; 0]);
    // compRelSEM(..., ord.scale = TRUE, obs.var = FALSE) of semTools 0.5-10, for the measures alone.
    let measures = ordered(&data, &model(&THREE, &[], &[])).unwrap();
    for (axis, semtools) in [("A", 0.766_413_6), ("B", 0.835_946_7), ("C", 0.791_020_4)] {
        let app = cell(&measures, "sem_quality", axis, "rho_sum");
        assert!((app - semtools).abs() < 1e-5, "{axis}: {app} {semtools}");
    }
}

/// One axis of four items has two degrees of freedom. The interval of the unbiased SRMR rests on an approximation that breaks
/// down there: for some files it would end far above 1, and for others it would have hardly any width.
#[test]
fn a_very_small_model_gets_no_interval_that_means_nothing() {
    if !has_r() {
        return;
    }
    let mut left_out = 0;
    for people in [150, 200, 250, 300, 350, 400] {
        let data = file(&answers(people, &EVEN));
        let small = ordered(&data, &model(&[&[1, 2, 3, 4]], &[], &[])).unwrap();
        let fit = small.tables.iter().find(|t| t.id == "sem_fit").unwrap();
        let row = fit.rows.iter().find(|r| r.label.key == "usrmr").unwrap();
        assert!(row.cells[0].unwrap() < 0.2);
        assert_eq!(row.cells[1].is_some(), row.cells[2].is_some());
        match row.cells[2] {
            Some(high) => assert!((0.01..0.3).contains(&high), "{people}: {high}"),
            None => left_out += 1,
        }
    }
    assert!(left_out > 0);
}

#[test]
fn only_the_order_of_the_answers_counts() {
    if !has_r() {
        return;
    }
    let rows = answers(300, &EVEN);
    let axes = model(&THREE, &[[0, 1], [1, 2]], &[]);
    let first = ordered(&file(&rows), &axes).unwrap();
    // The same people, whose answers are written as 0, 1, 5, 6 and 20, and three people who left one item empty.
    let mut other: Vec<Vec<f64>> = rows.clone();
    for v in other.iter_mut().flatten() {
        *v = [0.0, 1.0, 5.0, 6.0, 20.0][*v as usize - 1];
    }
    for i in [2, 4, 7] {
        let mut row = other[i].clone();
        row[i] = f64::NAN;
        other.push(row);
    }
    let second = ordered(&file(&other), &axes).unwrap();
    for (table, row, col) in [
        ("sem_paths", "A|B", "beta"),
        ("sem_paths", "B|C", "std_se"),
        ("sem_loadings:B", "i5", "beta"),
        ("sem_test", "model", "chi2"),
        ("sem_test", "model", "n"),
        ("sem_quality", "A", "rho_c"),
    ] {
        let [a, b] = [&first, &second].map(|r| cell(r, table, row, col));
        assert!((a - b).abs() < 1e-9, "{table} {row} {col}: {a} {b}");
    }
    // The sum of the answers does depend on how they are written.
    let [a, b] = [&first, &second].map(|r| cell(r, "sem_quality", "A", "rho_sum"));
    assert!((a - b).abs() > 0.001, "{a} {b}");
}

#[test]
fn it_is_a_choice_and_never_the_default() {
    if !has_r() {
        return;
    }
    let data = file(&answers(300, &EVEN));
    let axes = model(&THREE, &[[0, 1], [1, 2]], &[]);
    let of = |analysis: &str, details: Value| ask(&data, analysis, &axes, &details).unwrap();
    let [plain, off] = [json!({}), json!({ "ordered": false })].map(|d| of("sem", d));
    assert_eq!(
        serde_json::to_value(&plain.tables).unwrap(),
        serde_json::to_value(&off.tables).unwrap()
    );
    assert!(notes(&plain).contains(&"answers_as_numbers|5".to_string()));
    let kept = |r: &DataAnalysisResult| serde_json::to_value(r).unwrap()["details"].clone();
    assert_eq!(kept(&plain), kept(&off));
    // Its errors come from a formula, so nothing that belongs to drawn samples stays with the result.
    let chosen = of(
        "sem",
        json!({ "ordered": true, "level": 90, "corrected": true, "seed": 5 }),
    );
    assert_eq!(kept(&chosen), json!({ "ordered": true, "level": 90 }));
    assert_eq!(notes(&chosen), [""; 0]);
    let wider = of("sem", json!({ "ordered": true, "level": 99 }));
    let ends = |r| ["ci_low", "ci_high"].map(|c| cell(r, "sem_paths", "A|B", c));
    let ([low, high], [lower, higher]) = (ends(&chosen), ends(&wider));
    assert!(lower < low && low < high && high < higher);
    assert_eq!(
        cell(&chosen, "sem_paths", "A|B", "beta"),
        cell(&wider, "sem_paths", "A|B", "beta")
    );
    // The other models of axes have no such way.
    assert_eq!(
        kept(&of("pls", json!({ "ordered": true }))),
        kept(&of("pls", json!({})))
    );
}

#[test]
fn each_file_that_cannot_be_calculated_is_refused_with_its_reason() {
    if !has_r() {
        return;
    }
    let rows = answers(300, &EVEN);
    let with = |change: &dyn Fn(usize, &mut Vec<f64>)| {
        let mut rows = rows.clone();
        rows.iter_mut()
            .enumerate()
            .for_each(|(i, row)| change(i, row));
        file(&rows)
    };
    let usual = with(&|_, _| ());
    let why = |data: &Dataset, structure: &Value| ordered(data, structure).unwrap_err();
    let all = model(&THREE, &[], &[]);
    let one = model(&THREE[..1], &[], &[]);
    for (reason, error) in [
        (
            "constant_column|i2",
            why(&with(&|_, row| row[1] = 3.0), &all),
        ),
        // Eleven different answers are amounts and not an order.
        (
            "not_ordered_answers|i3",
            why(&with(&|i, row| row[2] = (i % 11) as f64), &all),
        ),
        // The same item twice: the correlation behind them gets better all the way to 1.
        (
            "no_correlation|i1 - i2",
            why(&with(&|_, row| row[1] = row[0]), &all),
        ),
        // Whoever chose the rare answer to one item chose the lowest answer to the other.
        (
            "no_correlation|i1 - i2",
            why(
                &with(&|i, row| {
                    row[1] = if i < 4 { 2.0 } else { 1.0 };
                    if i < 4 {
                        row[0] = 1.0
                    }
                }),
                &all,
            ),
        ),
        (
            "axis_of_one_item|B",
            why(&usual, &model(&[&[1, 2, 3], &[4]], &[], &[])),
        ),
        (
            "too_many_unknowns|4/3",
            why(&usual, &model(&THREE[..1], &[], &[[1, 2]])),
        ),
        (
            "not_identified",
            why(&usual, &model(&[&[1, 2, 3, 4]], &[], &[[1, 2], [3, 4]])),
        ),
        // An item that has nothing to do with the two others leaves nothing that the three have in common.
        ("no_solution", why(&file(&exchanged(&rows, 2, 1)), &one)),
        // Two such items, and the axis would need a spread below nothing to go with the next one.
        (
            "axis_without_variance|A",
            why(
                &file(&exchanged(&exchanged(&rows, 2, 17), 3, 120)),
                &model(&THREE[..2], &[[0, 1]], &[]),
            ),
        ),
        ("too_few_rows", why(&file(&rows[..3]), &one)),
    ] {
        assert!(
            error.contains(&format!("data_error|{reason}")),
            "{reason}: {error}"
        );
    }
}

#[test]
fn a_doubtful_result_says_so() {
    if !has_r() {
        return;
    }
    let of =
        |rows: &[Vec<f64>], structure: &Value| notes(&ordered(&file(rows), structure).unwrap());
    let all = model(&THREE, &[], &[]);
    assert_eq!(of(&answers(300, &EVEN), &all), [""; 0]);
    assert_eq!(of(&answers(150, &EVEN), &all), ["few_people_for_model|200"]);
    // Between 200 and 400 people the links between axes are less sure than they look when answers lean.
    assert_eq!(of(&answers(300, &LEANING), &all), ["narrow_links|400"]);
    assert_eq!(
        of(&answers(300, &LEANING), &model(&THREE[..1], &[], &[])),
        ["nothing_to_test|"]
    );
    assert_eq!(of(&answers(400, &LEANING), &all), [""; 0]);
    // The same answers written so far apart that their numbers do not lean. Only their order counts.
    let mut far = answers(300, &LEANING);
    for v in far.iter_mut().flatten() {
        *v = [1.0, 2.0, 3.0, 4.0, 40.0][*v as usize - 1];
    }
    assert_eq!(of(&far, &all), ["narrow_links|400"]);
    // An item that says the opposite.
    let mut turned = answers(300, &EVEN);
    turned.iter_mut().for_each(|row| row[4] = 6.0 - row[4]);
    assert_eq!(of(&turned, &all), ["negative_loading|i5"]);
    // Two items that are nearly unrelated: the third would have to say more about the axis than its own answers hold, and
    // the interval of its loading is as wide as a loading can be.
    assert_eq!(
        of(
            &exchanged(&answers(300, &EVEN), 2, 4),
            &model(&THREE[..1], &[], &[])
        ),
        [
            "negative_variance|i3",
            "nothing_to_test|",
            "loading_unknown|i3"
        ]
    );
    // One item of A, B and C each on both axes, so that the two are the same.
    let same = model(&[&[1, 4, 7], &[2, 5, 8]], &[], &[]);
    assert_eq!(
        of(&answers(300, &EVEN), &same),
        ["constructs_not_apart|A|B"]
    );
    // Each two axes can go together like this, but not all three at once.
    let mixed = model(&[&[5, 2, 4], &[7, 8, 6], &[3, 1, 9]], &[], &[]);
    assert_eq!(
        of(&answers(300, &EVEN), &mixed),
        ["axes_impossible_together|"]
    );
}

#[test]
fn a_first_item_that_hardly_belongs_to_its_axis_changes_nothing() {
    if !has_r() {
        return;
    }
    // The loading of the first item is about a thousandth, and everything that is not standardised is in its unit.
    // `against`: the solution says that the item goes against the two others, so the next one gives the unit and the
    // axis keeps its direction. With 400 people only the model of the measures alone says so.
    let weak = |people, by| exchanged(&answers(people, &EVEN), 1, by);
    // Everybody twice, with opposite answers to the first item: it has nothing to do with the others at all. With 260
    // people rounding leaves its loading a little above nothing.
    let once = answers(260, &EVEN);
    let mut nothing = once.clone();
    nothing.iter_mut().for_each(|row| row[0] = 6.0 - row[0]);
    nothing.extend(once);
    for (name, rows, against) in [
        ("28", weak(300, 28), true),
        ("222", weak(300, 222), false),
        ("24", weak(400, 24), false),
        ("nothing", nothing, true),
    ] {
        let data = file(&rows);
        let [first, last] = [[1, 2, 3], [2, 3, 1]].map(|a| {
            let axes: [&[usize]; 3] = [&a, THREE[1], THREE[2]];
            ordered(&data, &model(&axes, &[[0, 1], [1, 2]], &[])).unwrap()
        });
        let same = |table: &str, row: &str, cols: &[&str]| {
            for col in cols {
                let [a, b] = [&first, &last].map(|r| cell(r, table, row, col));
                assert!((a - b).abs() < 1e-6, "{name} {table} {row} {col}: {a} {b}");
            }
        };
        for (table, row) in [
            ("sem_loadings:A", "i1"),
            ("sem_loadings:A", "i2"),
            ("sem_paths", "A|B"),
            ("sem_indirect", "A|B|C"),
        ] {
            same(table, row, &["beta", "std_se", "ci_low", "ci_high"]);
        }
        same("fornell_larcker", "B", &["A"]);
        same("fornell_larcker", "C", &["A"]);
        assert!(cell(&first, "sem_paths", "A|B", "beta") > 0.0);
        assert!(cell(&first, "fornell_larcker", "B", "A") > 0.0);
        let changed: Vec<_> = notes(&first)
            .into_iter()
            .filter(|n| n.starts_with("other_first_item"))
            .collect();
        let expected: &[&str] = if against {
            &["other_first_item|A|i1|i2"]
        } else {
            &[]
        };
        assert_eq!(changed, expected, "{name}");
    }
}

#[test]
fn an_axis_of_two_items_is_solved_in_either_order() {
    if !has_r() {
        return;
    }
    // Neither of two items goes better with the other. From the weaker one, i2, the search finds nothing here.
    let data = file(&answers(260, &EVEN));
    for pair in [[2, 7], [7, 2]] {
        let axes: [&[usize]; 2] = [&pair, THREE[1]];
        let result = ordered(&data, &model(&axes, &[[0, 1]], &[])).unwrap();
        // As above, of lavaan 0.7-4.
        for (table, row, values) in [
            (
                "sem_loadings:A",
                "i2",
                [0.341_817_6, 0.085_863_1, 0.173_529_0, 0.510_106_2],
            ),
            (
                "sem_loadings:A",
                "i7",
                [0.500_875_6, 0.107_943_4, 0.289_310_5, 0.712_440_8],
            ),
            (
                "sem_paths",
                "A|B",
                [0.790_442_4, 0.152_889_5, 0.490_784_5, 1.090_100_4],
            ),
        ] {
            for (col, lavaan) in ["beta", "std_se", "ci_low", "ci_high"]
                .into_iter()
                .zip(values)
            {
                let app = cell(&result, table, row, col);
                assert!(
                    (app - lavaan).abs() < 2e-5,
                    "{pair:?} {table} {row} {col}: {app} {lavaan}"
                );
            }
        }
    }
}

#[test]
fn a_turned_item_does_not_turn_its_axis() {
    if !has_r() {
        return;
    }
    let axes = model(&THREE, &[[0, 1], [1, 2]], &[]);
    let rows = answers(300, &EVEN);
    let usual = ordered(&file(&rows), &axes).unwrap();
    // Each item of A in its turn, so that the strongest one, which gives the unit behind the scenes, is among them.
    for item in 1..=3 {
        let mut turned = rows.clone();
        turned
            .iter_mut()
            .for_each(|row| row[item - 1] = 6.0 - row[item - 1]);
        let result = ordered(&file(&turned), &axes).unwrap();
        for (table, row, col) in [
            ("sem_paths", "A|B", "beta"),
            ("sem_indirect", "A|B|C", "ci_low"),
            ("fornell_larcker", "B", "A"),
            ("fornell_larcker", "C", "A"),
        ] {
            let [a, b] = [&usual, &result].map(|r| cell(r, table, row, col));
            assert!((a - b).abs() < 1e-6, "i{item} {table} {row}: {a} {b}");
        }
        assert!(notes(&result).contains(&format!("negative_loading|i{item}")));
    }
}
