//! Answers mended inside the app: words among numbers, and one answer written in several ways. The
//! expected numbers were worked out by hand.

use serde_json::{json, Value};
use std::sync::Arc;
use thesis_studio_core::data_check::check;
use thesis_studio_core::dataset::{load_built_in_csv, ColumnKind, Dataset};
use thesis_studio_core::prepare::{prepare, Preparation};
use thesis_studio_core::r_code::{scripts, RCodeRequest};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::{CoreError, CoreResult};

const FILE: &str = "العمر,النوع,الدرجة
25,ذكر,\"1,200\"
30 سنة,أنثى,\"1,300\"
لا أعرف,أنثي,\"1,250\"
99,ذكر ,\"1,400\"
40,انثى,لم يحضر
35,ذكر,\"1,100\"
28,أنثى,\"1,150\"
31,ذكر,\"1,350\"
33,أنثى,\"1,500\"
29,ذكر,\"1,450\"
27,أنثى,\"1,050\"
";

fn open(text: &str) -> Arc<Dataset> {
    Arc::new(load_built_in_csv("f.csv", text.as_bytes()).unwrap())
}

fn mended(data: &Arc<Dataset>, preparation: Value) -> CoreResult<Dataset> {
    prepare(data, &serde_json::from_value(preparation).unwrap())
}

fn code(result: CoreResult<Dataset>) -> (String, String) {
    match result.expect_err("expected an error") {
        CoreError::Data { code, detail } => (code, detail),
        other => panic!("not a data error: {other}"),
    }
}

fn values(data: &Dataset, key: &str) -> Vec<Option<f64>> {
    data.columns[data.index_of(key).unwrap()].values.clone()
}

fn answers(data: &Dataset, key: &str) -> Vec<(String, usize)> {
    let column = &data.summary.columns[data.index_of(key).unwrap()];
    (column.answers.iter())
        .map(|a| (a.text.clone(), a.count))
        .collect()
}

fn ages() -> Value {
    json!({"type": "numbers", "column": "V1", "answers": [{"text": "30 سنة", "value": 30}, {"text": "لا أعرف", "value": null}]})
}

fn women() -> Value {
    json!({"type": "same", "column": "V2", "texts": ["أنثى", "أنثي", "انثى"], "to": "أنثى"})
}

#[test]
fn words_among_numbers_get_a_meaning_and_the_file_keeps_them() {
    let file = open(FILE);
    let about = &file.summary.columns[0];
    assert_eq!((about.kind, about.stray_cells), (ColumnKind::Text, 2));
    let words: Vec<_> = (about.stray_text.iter())
        .map(|s| (s.text.as_str(), s.count))
        .collect();
    assert_eq!(words, [("30 سنة", 1), ("لا أعرف", 1)]);

    let data = mended(
        &file,
        json!({"mends": [ages()], "missing": [{"column": "V1", "value": 99}]}),
    )
    .unwrap();
    let ages = [25, 30, 0, 0, 40, 35, 28, 31, 33, 29, 27].map(|v| (v > 0).then_some(v as f64));
    assert_eq!(values(&data, "V1"), ages);
    let about = &data.summary.columns[0];
    assert_eq!(
        (about.kind, about.valid, about.missing),
        (ColumnKind::Numeric, 9, 2)
    );
    assert_eq!((about.low, about.high), (Some(25.0), Some(40.0)));
    assert!(about.stray_text.is_empty() && about.stray_cells == 0);

    // The file itself is as it was, and taking the decision back brings its words back.
    assert_eq!(
        data.base.as_ref().unwrap().summary.columns[0].kind,
        ColumnKind::Text
    );
    let back = prepare(data.base.as_ref().unwrap(), &Preparation::default()).unwrap();
    assert_eq!(values(&back, "V1"), values(&file, "V1"));
    assert_eq!(back.summary.columns[0].stray_cells, 2);
}

#[test]
fn numbers_beside_words_are_read_as_in_the_rest_of_the_file() {
    let file = open(FILE);
    let absent =
        json!({"type": "numbers", "column": "V3", "answers": [{"text": "لم يحضر", "value": null}]});
    let data = mended(&file, json!({"mends": [absent]})).unwrap();
    assert_eq!(
        values(&data, "V3")[..5],
        [Some(1200.0), Some(1300.0), Some(1250.0), Some(1400.0), None]
    );
}

#[test]
fn a_number_beside_its_unit_is_proposed() {
    let numbers = |text: &str| -> Vec<Option<f64>> {
        let strays = open(text).summary.columns[0].stray_text.clone();
        strays.iter().map(|s| s.number).collect()
    };
    let all = "العمر,ب\n39 سنة,1\n٤١ عامًا,2\n28سنة,3\n30 سنة,4\n28.5 سنة,5\n";
    let expected = [28.5, 28.0, 30.0, 39.0, 41.0].map(Some);
    let mut found = numbers(all);
    found.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let mut wanted = expected;
    wanted.sort_by(|a, b| a.partial_cmp(b).unwrap());
    assert_eq!(found, wanted);
    // Among numbers too, and what says something else than a number waits for the person.
    let some =
        "العمر,ب\n25,1\n26,2\n27,3\n28,4\n29,5\n31,6\n32,7\n33,8\n30 سنة,9\n30 سنة فأكثر,10\n";
    assert_eq!(numbers(some), [Some(30.0), None]);
    // A year and a half against six months: one column with two units has no one number.
    let two = "المدة,ب\n2 سنة,1\n6 شهور,2\n3 سنوات,3\n8 شهور,4\n";
    assert_eq!(numbers(two), [None; 4]);
    // Ranges are answers in words.
    let ranges = "العمر,ب\nأقل من 30 سنة,1\n30 - 40 سنة,2\nأكثر من 40 سنة,3\n";
    assert!(numbers(ranges).is_empty());
    // The proposal alone changes nothing.
    assert_eq!(open(all).summary.columns[0].kind, ColumnKind::Text);
}

#[test]
fn a_word_without_a_decision_is_never_a_gap() {
    let file = open(FILE);
    let half =
        json!({"type": "numbers", "column": "V1", "answers": [{"text": "30 سنة", "value": 30}]});
    assert_eq!(
        code(mended(&file, json!({"mends": [half]}))),
        ("answer_without_number".into(), "لا أعرف".into())
    );
    let words = json!({"type": "numbers", "column": "V2", "answers": []});
    assert_eq!(
        code(mended(&file, json!({"mends": [words]}))).0,
        "not_numeric"
    );
    assert_eq!(
        code(mended(&file, json!({"mends": [ages(), ages()]}))).0,
        "not_words"
    );
}

#[test]
fn one_answer_in_several_ways_becomes_one_answer() {
    let file = open(FILE);
    let found = &check(&file).spellings;
    assert_eq!(found.len(), 1);
    assert_eq!(
        (&found[0].texts[..], &found[0].counts[..]),
        (
            &["أنثى", "أنثي", "انثى"].map(String::from)[..],
            &[4, 1, 1][..]
        )
    );
    let data = mended(&file, json!({"mends": [women()]})).unwrap();
    assert_eq!(
        answers(&data, "V2"),
        [("أنثى".to_string(), 6), ("ذكر".to_string(), 5)]
    );
    assert!(check(&data).spellings.is_empty());
    let labels = &data.columns[1].labels;
    assert_eq!(
        labels.keys().copied().collect::<Vec<_>>(),
        [1, 2],
        "as if the file had been written so"
    );

    // Later decisions are about the answers as they are now.
    let out = json!({"mends": [women()], "excluded": [{"type": "answer", "column": "V2", "text": "أنثى"}]});
    assert_eq!(mended(&file, out).unwrap().summary.rows, 5);
    let coding = json!([{"columns": ["V2"], "answers": [{"text": "أنثى", "value": 2}, {"text": "ذكر", "value": 1}]}]);
    let coded = mended(&file, json!({"mends": [women()], "codings": coding})).unwrap();
    assert_eq!(
        values(&coded, "C2")[..5],
        [1.0, 2.0, 2.0, 1.0, 2.0].map(Some)
    );
}

#[test]
fn a_sign_makes_another_answer() {
    let file = open("المستوى,عمل\nA+,Full time\nA,full-time\nA-,Part time\n+A,Part time\nB,None\n");
    let found = check(&file).spellings;
    let ways: Vec<_> = found
        .iter()
        .map(|s| (s.column.as_str(), s.texts.len()))
        .collect();
    assert_eq!(ways, [("V2", 2)]);
}

#[test]
fn marks_between_digits_make_another_answer() {
    let file = open(
        "الجرعة,الفئة,الهاتف\n1.5 mg,18-25,بيت\n15 mg,1825,بيت \n1/2 mg,18–25,عمل\n12 mg,18 25,عمل\n١٫٥ mg,25,لا\n",
    );
    let found = check(&file).spellings;
    let ways: Vec<_> = (found.iter())
        .map(|s| (s.column.as_str(), s.texts.join("|")))
        .collect();
    assert_eq!(
        ways,
        [
            ("V1", "1.5 mg|١٫٥ mg".to_string()),
            ("V2", "18-25|18–25".to_string())
        ]
    );
}

#[test]
fn a_number_and_a_word_like_it_are_not_one_answer() {
    let file = open("العمر\n25\n30\n30?\n40\n35\n28\n31\n22\n23\n24\n36\n37\n38\n39\n41\n42\n43\n44\n45\nnone\nNone\n29\n27\n26\n33\n");
    let about = &file.summary.columns[0];
    assert_eq!((about.kind, about.stray_cells), (ColumnKind::Text, 3));
    let found = &check(&file).spellings;
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].texts, ["None", "none"]);
    let join =
        |texts: [&str; 2]| json!({"type": "same", "column": "V1", "texts": texts, "to": texts[0]});
    assert_eq!(
        code(mended(&file, json!({"mends": [join(["30", "30?"])]}))),
        ("not_words".into(), "العمر".into())
    );
    // Two words can become one, and then get one meaning.
    let ages = json!({"type": "numbers", "column": "V1", "answers": [{"text": "30?", "value": 30}, {"text": "None", "value": null}]});
    let data = mended(&file, json!({"mends": [join(["None", "none"]), ages]})).unwrap();
    assert_eq!(
        values(&data, "V1")[..4],
        [25, 30, 30, 40].map(|v| Some(v as f64))
    );
    assert_eq!(data.summary.columns[0].valid, 23);
}

#[test]
fn people_stay_left_out_when_their_word_gets_a_meaning_later() {
    let file = open(FILE);
    let out = |mends: Value| {
        let answer = json!([{"type": "answer", "column": "V1", "text": "لا أعرف"}]);
        mended(&file, json!({"mends": mends, "excluded": answer})).unwrap()
    };
    let (before, after) = (out(json!([])), out(json!([ages()])));
    assert_eq!((before.summary.rows, after.summary.rows), (10, 10));
    assert_eq!(before.row_numbers, after.row_numbers);
    assert_eq!(after.summary.columns[0].kind, ColumnKind::Numeric);

    // A limit is about the numbers as they are now: 25, 28, 29 and 27, and not "30 سنة".
    let young = json!([{"type": "range", "column": "V1", "below": 30}]);
    let kept = mended(&file, json!({"mends": [ages()], "excluded": young})).unwrap();
    assert_eq!(kept.summary.rows, 7);
    assert_eq!(
        code(mended(&file, json!({"excluded": young}))).0,
        "not_numeric",
        "a column of words has no limits, and nobody comes back by mistake"
    );
}

#[test]
fn a_newer_file_without_one_of_the_ways_keeps_the_decision() {
    let newer = open(&FILE.replace("انثى", "أنثي").replace("أنثى", "أنثي"));
    let data = mended(&newer, json!({"mends": [women()]})).unwrap();
    assert_eq!(
        answers(&data, "V2"),
        [("أنثى".to_string(), 6), ("ذكر".to_string(), 5)]
    );
    let other = open("أ,النوع\n1,نعم\n2,لا\n");
    assert_eq!(
        code(mended(&other, json!({"mends": [women()]}))),
        ("mend_unknown".into(), "النوع: أنثى".into()),
        "names the decision that is not needed there, as the column can have several"
    );
}

#[test]
fn an_older_thesis_reads_and_saves_as_before() {
    let old: Preparation =
        serde_json::from_value(json!({"missing": [], "codings": [], "axes": []})).unwrap();
    assert!(old.mends.is_empty());
    assert!(!serde_json::to_string(&old).unwrap().contains("mends"));
}

#[test]
fn the_r_code_and_the_result_repeat_the_decisions() {
    let Some(rscript) = find_rscript_executable(None) else {
        return;
    };
    let file = open(FILE);
    let absent =
        json!({"type": "numbers", "column": "V3", "answers": [{"text": "لم يحضر", "value": null}]});
    let request = json!({"token": "", "analysis": "compare_groups", "outcome": "V3", "group": "V2", "variables": [], "missingCodes": []});
    let ask: RCodeRequest = serde_json::from_value(json!({
        "path": null, "sheet": null, "encoding": null, "sha256": "", "sampleLocale": "ar", "locale": "ar", "request": request,
        "preparation": {"mends": [ages(), women(), absent], "excluded": [
            {"type": "rows", "rows": [2]}, {"type": "answer", "column": "V1", "text": "لا أعرف"}, {"type": "range", "column": "V1", "above": 50},
        ]},
    }))
    .unwrap();
    let (first, own) = scripts(&file, &ask, &rscript, false).unwrap();
    for script in [first.unwrap(), own.unwrap()] {
        assert_eq!(script.same, script.numbers, "{}", script.code);
        assert!(
            script.code.contains("[file[[\"النوع\"]] %in%"),
            "{}",
            script.code
        );
        // The ages say who takes part, with their mended words. A word without a number goes by its row.
        assert!(script.code.contains("30 سنة"), "{}", script.code);
        assert!(
            script.code.contains("seq_len(nrow(file)) %in% c(3)"),
            "{}",
            script.code
        );
        let record = serde_json::to_value(&script.result.preparation.mended).unwrap();
        assert_eq!(
            record,
            json!([
                {"type": "numbers", "column": "العمر", "given": [{"text": "30 سنة", "value": 30.0}], "none": ["لا أعرف"], "cells": 1},
                {"type": "same", "column": "النوع", "texts": ["أنثي", "انثى"], "to": "أنثى"},
                {"type": "numbers", "column": "الدرجة", "given": [], "none": ["لم يحضر"], "cells": 1},
            ])
        );
    }
}
