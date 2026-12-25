//! The agreement of judges, and one question asked of many results. Tests that need R are skipped
//! without it. The numbers themselves are compared with SPSS and Python in `checks.json`.

use serde_json::json;
use std::path::PathBuf;
use thesis_studio_core::data_analysis::{
    run_analysis, DataAnalysisRequest, DataAnalysisResult, ResultTable,
};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::{CoreError, CoreResult};

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    if found.is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

fn open(text: &str) -> Dataset {
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn request(data: &Dataset, mut parts: serde_json::Value) -> DataAnalysisRequest {
    parts["token"] = data.summary.token.clone().into();
    serde_json::from_value(parts).unwrap()
}

fn code<T>(result: CoreResult<T>) -> (String, String) {
    match result.err().expect("expected an error") {
        CoreError::Data { code, detail } => (code, detail),
        other => panic!("not a data error: {other}"),
    }
}

fn table<'a>(result: &'a DataAnalysisResult, id: &str) -> &'a ResultTable {
    result.tables.iter().find(|t| t.id == id).unwrap()
}

fn cell(result: &DataAnalysisResult, id: &str, row: &str, col: &str) -> Option<f64> {
    let t = table(result, id);
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows.iter().find(|r| r.label.key == row).unwrap().cells[c]
}

/// Numbers that look random and are the same on every computer.
struct Noise(u32);
impl Noise {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(self.0 >> 8) / f64::from(1u32 << 24)
    }
}

/// Two groups, an amount, and four results; the last one is the same for everybody.
fn school() -> Dataset {
    let mut noise = Noise(5);
    let mut text = "way,hours,reading,writing,maths,flat\n".to_string();
    for i in 0..80 {
        let new = i % 2 == 0;
        let hours = 10.0 * noise.next();
        let reading = 50.0 + if new { 9.0 } else { 0.0 } + 12.0 * noise.next();
        let writing = 40.0 + 2.0 * hours + 12.0 * noise.next();
        let maths = if i % 9 == 0 {
            String::new()
        } else {
            format!("{:.1}", 50.0 + 12.0 * noise.next())
        };
        let way = if new { "new" } else { "old" };
        text += &format!("{way},{hours:.1},{reading:.1},{writing:.1},{maths},7\n");
    }
    open(&text)
}

/// The first appearance decides the code of a word, so the same word has another code in each column.
const CODERS: &str = "one,two\nvisual,verbal\nverbal,verbal\nmixed,mixed\nvisual,visual\nverbal,verbal\n,mixed\nvisual,visual\nmixed,visual\nverbal,verbal\n";

#[test]
fn judges_agree_by_the_word_and_not_by_its_code() {
    let Some(r) = rscript() else { return };
    let data = open(CODERS);
    let ask = json!({"analysis": "raters", "variables": ["V1", "V2"], "rating": {"task": "names"}});
    let result = run_analysis(&data, &request(&data, ask), &r).unwrap();
    // Eight rows have both answers, and six of them match.
    assert_eq!(result.rows_used, 8);
    let same = cell(&result, "kappa", "plain", "agree_percent").unwrap();
    assert!((same - 75.0).abs() < 1e-9);
    // Rows are numbered as in the file, with its first line of names and its row without an answer.
    let rows: Vec<&str> = (table(&result, "disputed_rows").rows.iter())
        .map(|r| r.label.key.as_str())
        .collect();
    assert_eq!(rows, ["row2", "row9"]);
}

#[test]
fn experts_accept_by_the_chosen_words() {
    let Some(r) = rscript() else { return };
    let mut text = "a,b\n".to_string();
    for i in 0..8 {
        text += if i < 5 {
            "fits,fits\n"
        } else {
            "no,fits after a change\n"
        };
    }
    let data = open(&text);
    let ask = |accepted: serde_json::Value| {
        let parts = json!({"analysis": "raters", "variables": ["V1", "V2"], "rating": {"task": "experts", "accepted": accepted}});
        run_analysis(&data, &request(&data, parts), &r)
    };
    let result = ask(json!(["fits", "fits after a change"])).unwrap();
    assert_eq!(cell(&result, "content_items", "V1", "accepted"), Some(5.0));
    assert_eq!(cell(&result, "content_items", "V2", "accepted"), Some(8.0));
    // Seven of eight is the fewest that guessing gives at most 5 times in 100.
    assert_eq!(cell(&result, "content_items", "V1", "needed"), Some(7.0));
    assert_eq!(code(ask(json!([]))).0, "choose_accepted");
}

#[test]
fn each_row_has_the_numbers_of_that_comparison_alone() {
    let Some(r) = rscript() else { return };
    let data = school();
    let run = |parts| run_analysis(&data, &request(&data, parts), &r).unwrap();
    let all =
        run(json!({"analysis": "outcomes", "group": "V1", "variables": ["V3", "V4", "V5", "V6"]}));
    let skipped: Vec<&str> = (all.notes.iter().filter(|n| n.code == "skipped_outcome"))
        .map(|n| n.detail.key.as_str())
        .collect();
    assert_eq!(skipped, ["V6"]);
    let mut plain = vec![];
    for y in ["V3", "V4", "V5"] {
        let one = run(
            json!({"analysis": "compare_groups", "outcome": y, "group": "V1", "variables": []}),
        );
        for c in ["diff", "ci_low", "ci_high", "t", "df", "p"] {
            let (a, b) = (
                cell(&all, "outcome_tests", y, c),
                cell(&one, "t_test", "welch", c),
            );
            assert!((a.unwrap() - b.unwrap()).abs() < 1e-9, "{y} {c}");
        }
        plain.push(cell(&all, "outcome_tests", y, "p").unwrap());
    }
    // Holm: the smallest p-value is multiplied by the number of results that could be calculated.
    let least = plain.iter().copied().fold(1.0, f64::min);
    assert_eq!(least, plain[0]);
    let holm = cell(&all, "outcome_tests", "V3", "p_holm").unwrap();
    assert!((holm - 3.0 * least).abs() < 1e-12);

    let related =
        run(json!({"analysis": "outcomes", "group": "V2", "variables": ["V3", "V4", "V5"]}));
    let pairs = run(json!({"analysis": "correlation", "variables": ["V2", "V5"]}));
    let r = cell(&related, "outcome_relations", "V5", "r").unwrap();
    let row = &table(&pairs, "correlation_pairs").rows[0];
    let c = (table(&pairs, "correlation_pairs").columns.iter()).position(|c| c.key == "r");
    assert!((r - row.cells[c.unwrap()].unwrap()).abs() < 1e-9);
}

#[test]
fn choices_that_make_no_sense_are_refused() {
    let Some(r) = rscript() else { return };
    let data = school();
    let refused = |parts| code(run_analysis(&data, &request(&data, parts), &r)).0;
    let same = json!({"analysis": "outcomes", "group": "V2", "variables": ["V2", "V3"]});
    assert_eq!(refused(same), "same_column_twice");
    let one = json!({"analysis": "raters", "variables": ["V1"], "rating": {"task": "names"}});
    assert_eq!(refused(one), "choose_columns");
    let words =
        json!({"analysis": "raters", "variables": ["V1", "V2"], "rating": {"task": "ordered"}});
    assert_eq!(refused(words), "not_numeric");
    let alone = json!({"analysis": "outcomes", "group": "V1", "variables": ["V3"]});
    assert_eq!(refused(alone), "choose_columns");
}
