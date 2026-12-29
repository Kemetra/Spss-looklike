//! Whether a relationship is stronger for one of the two people of a pair. Skipped without R. The numbers are compared with
//! `nlme::gls` in `scripts/compare_with_r/reference_files.R`.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::error::CoreError;
use thesis_studio_core::runtime::find_rscript_executable;

/// Pairs in one row. The result goes up by `steps` with each person's own answer, and hardly with that of the other.
/// The last columns repeat others: the first result, that result turned round, and the sum of two answers.
fn pairs(n: usize, steps: [f64; 2]) -> Dataset {
    pairs_in(n, steps, 1.0)
}

/// `unit`: the first person's answers are divided by it, and those of the second are multiplied.
fn pairs_in(n: usize, steps: [f64; 2], unit: f64) -> Dataset {
    let mut seed = 7_u32;
    let mut noise = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 16) / 65_536.0 - 0.5
    };
    let mut text = String::from("ya,yb,xa,xb,za,zb,same,turned,sum,one,words\n");
    for i in 0..n {
        let home = noise();
        let [xa, xb, za, zb] = [0; 4].map(|_| 3.0 + (4.0 * noise()).round());
        let ya = 10.0 + steps[0] * xa + 0.1 * xb + 2.0 * home + noise();
        let yb = 12.0 + steps[1] * xb + 0.1 * xa + 2.0 * home + 2.0 * noise();
        text += &format!(
            "{ya:.3},{yb:.3},{:e},{:e},{za},{zb},{ya:.3},{:.3},{},4,{}\n",
            xa / unit,
            xb * unit,
            30.0 - ya,
            xa + xb,
            ["p", "q"][i % 2],
        );
    }
    load_built_in_csv("pairs.csv", text.as_bytes()).unwrap()
}

fn run(data: &Dataset, more: &Value) -> Option<Result<DataAnalysisResult, CoreError>> {
    let Some(r) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        return None;
    };
    let mut request = json!({"token": data.summary.token, "analysis": "pair_links", "outcome": "V1", "further": {"others": ["V2"]}, "variables": ["V3", "V4"]});
    for (key, value) in more.as_object().unwrap() {
        request[key] = value.clone();
    }
    Some(run_analysis(
        data,
        &serde_json::from_value(request).unwrap(),
        &r,
    ))
}

fn cell(result: &DataAnalysisResult, table: &str, row: &str, column: &str) -> f64 {
    let table = result.tables.iter().find(|t| t.id == table).unwrap();
    let at = table.columns.iter().position(|c| c.key == column).unwrap();
    let row = table.rows.iter().find(|r| r.label.key == row).unwrap();
    row.cells[at].unwrap()
}

fn code(outcome: Result<DataAnalysisResult, CoreError>) -> (String, String) {
    match outcome.unwrap_err() {
        CoreError::Data { code, detail, .. } => (code, detail),
        other => panic!("{other:?}"),
    }
}

#[test]
fn a_real_difference_is_found_and_none_is_not() {
    let Some(apart) = run(&pairs(80, [1.5, 0.3]), &json!({})) else {
        return;
    };
    let apart = apart.unwrap();
    let own = |column| cell(&apart, "pair_differences", "own|V3|V4", column);
    assert!(own("p_holm") < 0.001);
    assert!((own("diff") - 1.2).abs() < 0.3);
    assert!(own("ci_low") < own("diff") && own("diff") < own("ci_high"));
    // Each person has a spread of their own, so the degrees of freedom lie between those of one model and of two.
    assert!(own("df") > 77.0 && own("df") <= 154.0);
    assert!(cell(&apart, "pair_differences", "other|V4|V3", "p_holm") > 0.05);

    let alike = run(&pairs(80, [0.8, 0.8]), &json!({})).unwrap().unwrap();
    assert!(cell(&alike, "pair_differences", "own|V3|V4", "p_holm") > 0.05);
}

/// The estimates are those of the two regressions that the plan for pairs asks for, so that no number there is contradicted.
#[test]
fn it_agrees_with_the_two_regressions() {
    let data = pairs(60, [1.0, 0.4]);
    let Some(both) = run(&data, &json!({"variables": ["V3", "V4", "V5", "V6"]})) else {
        return;
    };
    let both = both.unwrap();
    for (outcome, own, other) in [("V1", "V3", "V4"), ("V2", "V4", "V3")] {
        let alone = run(
            &data,
            &json!({"analysis": "regression", "outcome": outcome, "further": {}, "variables": ["V3", "V4", "V5", "V6"]}),
        );
        let alone = alone.unwrap().unwrap();
        for (whose, x) in [("own", own), ("other", other)] {
            for column in ["b", "se", "t", "p", "ci_low", "ci_high"] {
                let here = cell(
                    &both,
                    "pair_links",
                    &format!("{whose}|{outcome}|{x}"),
                    column,
                );
                let there = cell(&alone, "coefficients", x, column);
                assert!((here - there).abs() < 1e-9, "{outcome} {x} {column}");
            }
        }
    }
    assert_eq!(
        cell(&both, "pair_differences", "own|V3|V4", "diff"),
        cell(&both, "pair_links", "own|V1|V3", "b") - cell(&both, "pair_links", "own|V2|V4", "b")
    );
}

/// Whoever is called the first person changes the sign of a difference and nothing else.
#[test]
fn the_order_of_the_two_people_changes_the_sign_only() {
    let data = pairs(40, [1.0, 0.2]);
    let Some(one) = run(&data, &json!({})) else {
        return;
    };
    let turned = json!({"outcome": "V2", "further": {"others": ["V1"]}, "variables": ["V4", "V3"]});
    let (one, other) = (one.unwrap(), run(&data, &turned).unwrap().unwrap());
    for (column, sign) in [
        ("diff", -1.0),
        ("t", -1.0),
        ("se", 1.0),
        ("df", 1.0),
        ("p", 1.0),
    ] {
        let here = cell(&one, "pair_differences", "own|V3|V4", column);
        let there = cell(&other, "pair_differences", "own|V4|V3", column);
        assert!((here - sign * there).abs() < 1e-9, "{column}");
    }
}

#[test]
fn what_cannot_be_compared_is_refused() {
    let data = pairs(30, [1.0, 0.5]);
    if run(&data, &json!({})).is_none() {
        return;
    }
    let refused = |more: Value| code(run(&data, &more).unwrap());
    let is = |code: &str, detail: &str| (code.to_string(), detail.to_string());
    // The same result under another name, or turned round, has nothing left to compare.
    for (second, name) in [("V7", "same"), ("V8", "turned")] {
        let found = refused(json!({"further": {"others": [second]}}));
        assert_eq!(found, is("same_for_both", name));
    }
    // A factor of one person only.
    let odd = refused(json!({"variables": ["V3", "V4", "V5"]}));
    assert_eq!(odd.0, "choose_columns");
    assert_eq!(refused(json!({"further": {}})).0, "choose_columns");
    assert_eq!(
        refused(json!({"variables": ["V3", "V10"]})).0,
        "constant_column"
    );
    assert_eq!(
        refused(json!({"variables": ["V3", "V11"]})).0,
        "not_numeric"
    );
    // One answer follows from two others.
    let sum = json!({"variables": ["V3", "V4", "V5", "V9"]});
    assert!(run(&data, &sum).unwrap().is_err());
    // With one row more than the model needs, what is left of the two people always lies on one line. That says nothing about them.
    for (n, more) in [
        (3, json!({})),
        (4, json!({})),
        (6, json!({"variables": ["V3", "V4", "V5", "V6"]})),
    ] {
        let few = pairs(n, [1.0, 0.5]);
        assert_eq!(code(run(&few, &more).unwrap()).0, "too_few_rows", "{n}");
    }
}

/// Every number of a difference, from `nlme::gls` (estimates and errors) and from the second derivatives of its restricted
/// likelihood by `numDeriv` (degrees of freedom), for these thirty pairs.
#[test]
fn the_numbers_of_a_difference_are_those_of_one_model_of_both() {
    let four = json!({"variables": ["V3", "V4", "V5", "V6"]});
    let Some(both) = run(&pairs(30, [1.0, 0.6]), &four) else {
        return;
    };
    let both = both.unwrap();
    #[rustfmt::skip]
    let expected = [
        ("own|V3|V4", [0.409_744_542_6, 0.159_995_257_7, 34.550_200_67, 0.014_968_815_2, 0.059_875_260_9, 0.084_785_674_6]),
        ("own|V5|V6", [0.089_468_059_3, 0.152_713_053_6, 33.068_907_72, 0.561_948_920_2, 0.714_215_341_1, -0.221_204_391_5]),
        ("other|V4|V3", [0.158_648_910_4, 0.169_788_749_9, 31.967_221_35, 0.357_107_670_5, 0.714_215_341_1, -0.187_213_364_3]),
        ("other|V6|V5", [0.298_481_788_8, 0.150_975_343_0, 33.576_520_56, 0.056_297_668_5, 0.168_893_005_4, -0.008_479_623_8]),
    ];
    for (row, numbers) in expected {
        for (column, number) in ["diff", "se", "df", "p", "p_holm", "ci_low"]
            .iter()
            .zip(numbers)
        {
            let here = cell(&both, "pair_differences", row, column);
            assert!((here - number).abs() < 1e-7, "{row} {column}: {here}");
        }
    }
    let rest = [
        ("sd_first", 0.621_017_528_6),
        ("sd_second", 0.918_534_580_9),
        ("r", 0.705_551_152_2),
    ];
    for (column, number) in rest {
        let here = cell(&both, "pair_rest", "V1|V2", column);
        assert!((here - number).abs() < 1e-7, "{column}: {here}");
    }
    // The test of each model as a whole, from `summary(lm())`.
    for (outcome, f) in [("V1", 24.131_408_467), ("V2", 5.267_183_610_4)] {
        let here = cell(&both, "model_fit", outcome, "f");
        assert!((here - f).abs() < 1e-7 * f, "{outcome}: {here}");
    }
}

/// Answers in very small and very large units give the same tests.
#[test]
fn the_units_of_the_answers_do_not_matter() {
    let Some(plain) = run(&pairs(40, [1.0, 0.4]), &json!({})) else {
        return;
    };
    let plain = plain.unwrap();
    let far = run(&pairs_in(40, [1.0, 0.4], 1e8), &json!({})).unwrap();
    let far = far.unwrap();
    for (table, row, column) in [
        ("model_fit", "V1", "f"),
        ("model_fit", "V2", "p"),
        ("pair_links", "own|V1|V3", "t"),
        ("pair_links", "own|V2|V4", "p"),
    ] {
        let [a, b] = [&plain, &far].map(|r| cell(r, table, row, column));
        assert!((a - b).abs() < 1e-6 * a.abs(), "{table} {row} {column}");
    }
}
