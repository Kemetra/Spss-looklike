//! What the columns of a file mean, on the way from the file into the data that are analysed and out again:
//! an item that is turned round, a number that means "no answer", and which of two people an answer is from.
//! The study is made up.

use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use thesis_studio_core::dataset::{load_built_in_csv, ColumnSummary, Dataset};
use thesis_studio_core::prepare::prepare;
use thesis_studio_core::r_code::r_code;
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::spss_file::{open_sav, save};

const ANSWERS: [&str; 5] = ["Never", "Rarely", "Sometimes", "Often", "Always"];

/// 12 families with a mother and a father: V1 family, V2 parent, V3 age (99: no answer), V4 city as a number
/// without a name, V5 to V7 three questions in words, the last of them against the others. Nobody says "Always"
/// to V5.
fn families() -> Dataset {
    let mut text =
        "family,parent,age,city,The house is calm,We eat together,We quarrel\n".to_string();
    for row in 0..24_usize {
        let (family, parent) = (row / 2 + 1, ["mother", "father"][row % 2]);
        let age = if row == 5 { 99 } else { 30 + (row * 7) % 13 };
        let calm = (row * 3) % 4;
        let together = (row * 5 + 1) % 5;
        let quarrel = (row * 2) % 5;
        text += &format!(
            "F{family},{parent},{age},{},{},{},{}\n",
            family % 3 + 1,
            ANSWERS[calm],
            ANSWERS[together],
            ANSWERS[quarrel]
        );
    }
    load_built_in_csv("families.csv", text.as_bytes()).unwrap()
}

/// What the person decided. `joined`: both parents of a family in one row.
fn decisions(joined: bool) -> Value {
    let numbers = ANSWERS.iter().zip(1..);
    let answers: Vec<Value> =
        (numbers.map(|(text, value)| json!({ "text": text, "value": value }))).collect();
    let pair = json!({ "unit": "V1", "role": "V2", "first": "mother", "second": "father" });
    json!({
        "design": { "rows": "pairs", "unit": "V1" },
        "meanings": [{ "column": "V3", "text": "Age of the parent", "unit": "years" }],
        "missing": [{ "column": "V3", "value": 99.0 }],
        "codings": [{ "columns": ["V5", "V6", "V7"], "answers": answers }],
        "axes": [{ "key": "S1", "name": "Calm home", "items": ["C5", "C6", "C7"], "reversed": ["C7"], "min": 1, "max": 5, "minAnswered": 0.6 }],
        "joined": if joined { pair } else { Value::Null },
        "words": { "coded": "number", "reversed": "reversed" },
    })
}

fn prepared(base: &Dataset, decisions: &Value) -> Dataset {
    let preparation = serde_json::from_value(decisions.clone()).unwrap();
    prepare(&Arc::new(base.clone()), &preparation).unwrap()
}

fn column<'a>(columns: &'a [ColumnSummary], key: &str) -> &'a ColumnSummary {
    columns.iter().find(|c| c.key == key).unwrap()
}

/// The same study as a file of SPSS that the app wrote, opened again.
fn as_spss() -> Dataset {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("families.sav");
    save(&prepared(&families(), &decisions(false)), &file).unwrap();
    open_sav(&file).unwrap()
}

#[test]
fn a_meaning_of_the_person_stands_with_the_column_and_changes_no_answer() {
    let base = families();
    let data = prepared(
        &base,
        &json!({ "meanings": [{ "column": "V3", "text": " Age of the parent ", "unit": "years" }, { "column": "V4", "text": "", "unit": "  " }] }),
    );
    let age = column(&data.summary.columns, "V3");
    assert_eq!(age.description.as_deref(), Some("Age of the parent"));
    assert_eq!(age.unit.as_deref(), Some("years"));
    let city = column(&data.summary.columns, "V4");
    assert_eq!((&city.description, &city.unit), (&None, &None));
    for (own, was) in data.columns.iter().zip(&base.columns) {
        assert_eq!(own.values, was.values);
    }
    // Work that is only a meaning is work, and an older version of the app reads it without that part.
    assert!(!data.preparation.is_empty());
    let kept = serde_json::to_value(&data.preparation).unwrap();
    assert_eq!(kept["meanings"][0]["unit"], "years");
    let without = serde_json::to_value(&base.preparation).unwrap();
    assert!(without.get("meanings").is_none());
    let unknown = serde_json::from_value(json!({ "meanings": [{ "column": "V90", "text": "x" }] }));
    assert!(prepare(&Arc::new(base), &unknown.unwrap()).is_err());
}

/// Without the people who gave one answer, the item that is turned round still names all five.
#[test]
fn an_item_that_is_turned_round_names_the_answers_that_nobody_gave() {
    let mut decided = decisions(false);
    decided["excluded"] = json!([{ "type": "answer", "column": "V7", "text": "Always" }]);
    let data = prepared(&families(), &decided);
    let turned = column(&data.summary.columns, "R7");
    assert_eq!((turned.answers.len(), turned.all_names.len()), (4, 5));
    assert_eq!(turned.all_names[0].text, "Always");
}

#[test]
fn a_row_of_two_people_still_knows_the_columns_that_each_of_them_answered() {
    let (apart, joined) = (
        prepared(&families(), &decisions(false)),
        prepared(&families(), &decisions(true)),
    );
    let before = &joined.summary.joined.as_ref().unwrap().before;
    let told = |columns: &[ColumnSummary]| serde_json::to_value(columns).unwrap();
    assert_eq!(told(before), told(&apart.summary.columns));
    // The column that says who somebody is has gone from the rows themselves.
    assert!(joined
        .summary
        .columns
        .iter()
        .all(|c| !c.key.starts_with("V2")));
    assert_eq!(column(before, "V2").name, "parent");
}

#[test]
fn a_file_for_spss_keeps_what_the_columns_mean() {
    let data = as_spss();
    let columns = &data.summary.columns;
    let find = |label: &str| {
        let of = |c: &&ColumnSummary| c.name == label || c.description.as_deref() == Some(label);
        columns.iter().find(of).unwrap_or_else(|| panic!("{label}"))
    };
    let names = |c: &ColumnSummary| -> Vec<(i64, String)> {
        c.all_names
            .iter()
            .map(|n| (n.value, n.text.clone()))
            .collect()
    };
    let all: Vec<(i64, String)> = (1..).zip(ANSWERS.map(String::from)).collect();
    // The answer that nobody gave is still one of the five.
    let calm = find("The house is calm (number)");
    assert!(calm.answers.iter().all(|a| a.text != "Always"));
    assert_eq!(names(calm), all);
    // Turned round, 5 is "Never".
    let turned: Vec<(i64, String)> = (1..)
        .zip(ANSWERS.iter().rev().map(|a| a.to_string()))
        .collect();
    assert_eq!(names(find("We quarrel (reversed)")), turned);
    let age = find("Age of the parent [years]");
    assert_eq!((age.valid, age.missing), (23, 1));
    assert_eq!(age.high, Some(42.0));
}

/// With both parents in one row, every column of the file for SPSS still says whose it is, also after the person wrote
/// what the column means, and also when the words are longer than a label of SPSS.
#[test]
fn a_file_for_spss_says_which_of_two_people_a_column_is_about() {
    let long = "عمر أحد الوالدين بالسنوات الكاملة ".repeat(12);
    for text in ["Age of the parent", long.trim()] {
        let mut decided = decisions(true);
        decided["meanings"][0]["text"] = json!(text);
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("families.sav");
        save(&prepared(&families(), &decided), &file).unwrap();
        let data = open_sav(&file).unwrap();
        let begins: String = text.chars().take(9).collect();
        let labels: Vec<&str> = (data.summary.columns.iter())
            .map(|c| c.description.as_deref().unwrap_or(&c.name))
            .filter(|l| l.starts_with(&begins))
            .collect();
        let ends = |end: &str| labels.iter().filter(|l| l.ends_with(end)).count();
        assert_eq!(
            (ends(" (mother) [years]"), ends(" (father) [years]")),
            (1, 1)
        );
        // The mean of both, how far apart they are, and in which direction.
        assert_eq!((labels.len(), ends(" [years]")), (5, 5), "{labels:?}");
        let different: std::collections::BTreeSet<&&str> = labels.iter().collect();
        assert_eq!(different.len(), 5, "{labels:?}");
    }
}

/// The pack of evidence makes its codebook from what the result had, not from the data as they are when it is saved.
#[test]
fn a_result_in_a_pack_comes_with_the_columns_that_each_person_answered() {
    let Some(rscript) = find_rscript_executable(None) else {
        return;
    };
    for (joined, variables) in [(false, ["V3", "S1"]), (true, ["V3a", "V3b"])] {
        let ask = serde_json::from_value(json!({
            "path": null, "sheet": null, "encoding": null, "sha256": "", "sampleLocale": "en",
            "preparation": decisions(joined), "locale": "en", "answers": false,
            "request": { "token": "", "analysis": "correlation", "variables": variables },
        }));
        let code = r_code(&Arc::new(families()), &ask.unwrap(), &rscript).unwrap();
        let told = |columns: &[ColumnSummary]| serde_json::to_value(columns).unwrap();
        let apart = prepared(&families(), &decisions(false));
        assert_eq!(
            told(&code.pack.unwrap().columns),
            told(&apart.summary.columns)
        );
    }
}

/// The columns of the study as the core tells them, before and after both parents stand in one row, and as they
/// come back from a file of SPSS. The pages make their codebook from the same list, in `codebook.test.ts`. After a
/// change, `THESIS_STUDIO_WRITE_LISTS=1 cargo test --test codebook_tests` writes it again.
#[test]
fn the_pages_test_their_codebook_on_what_the_core_says() {
    let case = |data: &Dataset, preparation: Value| {
        let summary = serde_json::to_value(&data.summary).unwrap();
        json!({ "columns": summary["columns"], "joined": summary["joined"], "preparation": preparation })
    };
    let given = json!({
        "apart": case(&prepared(&families(), &decisions(false)), decisions(false)),
        "joined": case(&prepared(&families(), &decisions(true)), decisions(true)),
        "spss": case(&as_spss(), json!({ "missing": [], "codings": [], "axes": [], "words": { "coded": "number", "reversed": "reversed" } })),
    });
    let file = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/data/codebook_study.json");
    if std::env::var_os("THESIS_STUDIO_WRITE_LISTS").is_some() {
        std::fs::write(&file, serde_json::to_string_pretty(&given).unwrap() + "\n").unwrap();
    }
    let kept: Value = serde_json::from_str(&std::fs::read_to_string(&file).unwrap()).unwrap();
    assert_eq!(given, kept);
}
