//! Answers mended inside the app: words among numbers, one answer written in several ways, and answers put
//! together in a group. The expected numbers were worked out by hand.

use serde_json::{json, Value};
use std::sync::Arc;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest};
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

const DEGREES: &str = "المؤهل,الدرجة
ثانوي,10
بكالوريوس,12
ماجستير,15
دكتوراه,17
بكالوريوس,13
ماجستير,16
ثانوي,9
دكتوراه,18
بكالوريوس,11
ثانوي,8
";

fn group(texts: &[&str], to: &str) -> Value {
    json!({"type": "same", "column": "V1", "texts": texts, "to": to, "grouped": true})
}

fn pairs(all: &[(&str, usize)]) -> Vec<(String, usize)> {
    all.iter().map(|(t, n)| (t.to_string(), *n)).collect()
}

/// The same people, with the numbers and words of an SPSS file. 9 has no word.
fn coded() -> Arc<Dataset> {
    let mut text = DEGREES.to_string();
    for (word, code) in [
        ("ثانوي", "1"),
        ("بكالوريوس", "2"),
        ("ماجستير", "3"),
        ("دكتوراه", "4"),
    ] {
        text = text.replace(word, code);
    }
    let mut data = load_built_in_csv("f.csv", (text + "9,14\n").as_bytes()).unwrap();
    let words = ["ثانوي", "بكالوريوس", "ماجستير", "دكتوراه", "أخرى"];
    data.columns[0].labels = (1..).zip(words.map(String::from)).collect();
    data.summary.columns[0].labelled = true;
    Arc::new(prepare(&Arc::new(data), &Preparation::default()).unwrap())
}

#[test]
fn different_answers_become_a_group_with_a_name() {
    let file = open(DEGREES);
    let higher = group(&["ماجستير", "دكتوراه"], "دراسات عليا");
    let data = mended(&file, json!({"mends": [higher]})).unwrap();
    assert_eq!(
        answers(&data, "V1"),
        pairs(&[("بكالوريوس", 3), ("ثانوي", 3), ("دراسات عليا", 4)])
    );
    // A second group can hold the first one, and a group can keep the name of one of its answers.
    let all = json!({"mends": [higher, group(&["دراسات عليا", "بكالوريوس"], "بكالوريوس")]});
    assert_eq!(
        answers(&mended(&file, all).unwrap(), "V1"),
        pairs(&[("بكالوريوس", 7), ("ثانوي", 3)])
    );
    // Those who were left out by their own answer stay out.
    let out = json!([{"type": "answer", "column": "V1", "text": "دكتوراه"}]);
    let kept = mended(&file, json!({"mends": [higher], "excluded": out})).unwrap();
    assert_eq!(kept.summary.rows, 8);
    // Another answer never joins without a word about it.
    let taken = group(&["ماجستير", "دكتوراه"], "ثانوي");
    assert_eq!(
        code(mended(&file, json!({"mends": [taken]}))),
        ("mend_taken".into(), "المؤهل: ثانوي".into())
    );
    for wrong in [
        group(&["ماجستير"], "س"),
        group(&["ماجستير", "دكتوراه"], " "),
    ] {
        assert!(matches!(
            mended(&file, json!({"mends": [wrong]})),
            Err(CoreError::InvalidArgument(_))
        ));
    }
}

#[test]
fn the_person_gives_the_answers_their_order() {
    let file = open(DEGREES);
    let texts = |data: &Dataset| -> Vec<String> {
        let all = answers(data, "V1").into_iter();
        all.map(|(text, _)| text).collect()
    };
    assert_eq!(texts(&file), ["بكالوريوس", "ثانوي", "دكتوراه", "ماجستير"]);
    let order = |answers: &[&str]| json!({"orders": [{"column": "V1", "answers": answers}]});
    let own = ["ثانوي", "بكالوريوس", "ماجستير", "دكتوراه"];
    let data = mended(&file, order(&own)).unwrap();
    assert_eq!(texts(&data), own);
    assert_eq!(
        values(&data, "V1")[..4],
        [1, 2, 3, 4].map(|v| Some(v as f64))
    );
    // The same people still have the same answers.
    for text in own {
        let count = |d: &Dataset| answers(d, "V1").into_iter().find(|(t, _)| t == text);
        assert_eq!(count(&data), count(&file));
    }
    // An answer that came later stands after the others, and one that is gone stops nothing.
    let some = mended(&file, order(&["ماجستير", "دبلوم", "ثانوي"])).unwrap();
    assert_eq!(texts(&some), ["ماجستير", "ثانوي", "بكالوريوس", "دكتوراه"]);

    // Numbers have the order of numbers.
    let numbers = json!({"orders": [{"column": "V2", "answers": ["10"]}]});
    assert_eq!(code(mended(&file, numbers)).0, "not_words");
    // Nothing is written about it where there is nothing to say.
    let kept: Preparation = serde_json::from_value(json!({})).unwrap();
    assert!(!serde_json::to_string(&kept).unwrap().contains("orders"));
}

#[test]
fn the_numbers_of_an_spss_file_can_be_a_group_too() {
    let file = coded();
    let higher = group(&["ماجستير", "دكتوراه"], "دراسات عليا");
    let data = mended(&file, json!({"mends": [higher]})).unwrap();
    let about = &data.summary.columns[0];
    assert_eq!((about.kind, about.labelled), (ColumnKind::Numeric, true));
    assert_eq!(
        values(&data, "V1"),
        [1, 2, 3, 3, 2, 3, 1, 3, 2, 1, 9].map(|v| Some(v as f64)),
        "the other answers keep their numbers"
    );
    assert_eq!(
        answers(&data, "V1"),
        pairs(&[("ثانوي", 3), ("بكالوريوس", 3), ("دراسات عليا", 4), ("9", 1)])
    );
    let named = group(&["بكالوريوس", "ثانوي"], "بكالوريوس");
    let data = mended(
        &file,
        json!({"mends": [higher, named, group(&["دراسات عليا", "9"], "غير ذلك")]}),
    )
    .unwrap();
    assert_eq!(
        answers(&data, "V1"),
        pairs(&[("بكالوريوس", 6), ("غير ذلك", 5)])
    );
    // A number without words is no group, and words that nobody chose are no answer.
    let amount = json!({"type": "same", "column": "V2", "texts": ["10", "12"], "to": "قليل", "grouped": true});
    assert_eq!(
        code(mended(&file, json!({"mends": [amount]}))),
        ("not_words".into(), "الدرجة".into())
    );
    assert_eq!(
        code(mended(
            &file,
            json!({"mends": [group(&["أخرى", "دبلوم"], "س")]})
        ))
        .0,
        "mend_unknown"
    );
}

#[test]
fn the_r_code_puts_the_same_answers_together() {
    let Some(rscript) = find_rscript_executable(None) else {
        return;
    };
    let mends = json!([
        group(&["ماجستير", "دكتوراه"], "دراسات عليا"),
        group(&["دراسات عليا", "بكالوريوس"], "جامعي")
    ]);
    let ask: RCodeRequest = serde_json::from_value(json!({
        "path": null, "sheet": null, "encoding": null, "sha256": "", "sampleLocale": "ar", "locale": "ar",
        "request": {"token": "", "analysis": "compare_groups", "outcome": "V2", "group": "V1", "variables": [], "missingCodes": []},
        "preparation": {"mends": mends, "excluded": [{"type": "range", "column": "V2", "above": 17.5}]},
    }))
    .unwrap();
    for (file, line) in [
        (
            open(DEGREES),
            "%in% c(\"ماجستير\", \"دكتوراه\")] <- \"دراسات عليا\"",
        ),
        (coded(), "%in% c(4)] <- 3"),
    ] {
        let mut ask = ask.clone();
        if line.contains("c(4)") {
            let nobody = json!({"type": "answer", "column": "V1", "text": "9"});
            ask.preparation
                .excluded
                .push(serde_json::from_value(nobody).unwrap());
        }
        let (first, own) = scripts(&file, &ask, &rscript, false).unwrap();
        for script in [first.unwrap(), own.unwrap()] {
            assert_eq!(script.same, script.numbers, "{}", script.code);
            assert!(script.code.contains(line), "{}", script.code);
            let record = serde_json::to_value(&script.result.preparation.mended).unwrap();
            assert_eq!(
                record[0],
                json!({"type": "same", "column": "المؤهل", "texts": ["ماجستير", "دكتوراه"], "to": "دراسات عليا", "grouped": true})
            );
        }
    }
}

fn named(column: &str, all: &[(&str, f64)]) -> Value {
    let answers: Vec<Value> = (all.iter())
        .map(|(text, value)| json!({"text": text, "value": value}))
        .collect();
    json!({"type": "names", "column": column, "answers": answers})
}

/// Two groups that the file writes as 1 and 2, a score, and a column of amounts.
const CODED: &str = "sex,score,height\n1,10,1.5\n2,12,1.6\n1,11,1.7\n2,15,1.8\n1,9,1.55\n2,14,1.65\n1,12,1.75\n2,16,1.85\n3,9,1.9\n";

#[test]
fn numbers_get_names_and_stay_the_same_numbers() {
    let file = open(CODED);
    let sexes = named("V1", &[("Male", 1.0), (" Female ", 2.0)]);
    let data = mended(&file, json!({"mends": [sexes]})).unwrap();
    assert_eq!(values(&data, "V1"), values(&file, "V1"));
    let about = &data.summary.columns[0];
    assert_eq!((about.kind, about.labelled), (ColumnKind::Numeric, true));
    assert_eq!(
        answers(&data, "V1"),
        pairs(&[("Male", 4), ("Female", 4), ("3", 1)]),
        "a number without a name is shown as it is"
    );
    // A group can be made of them afterwards, and whoever was left out by the number stays out.
    let rest = json!({"type": "same", "column": "V1", "texts": ["Female", "3"], "to": "Others", "grouped": true});
    let data = mended(&file, json!({"mends": [sexes, rest]})).unwrap();
    assert_eq!(answers(&data, "V1"), pairs(&[("Male", 4), ("Others", 5)]));
    let out = json!([{"type": "answer", "column": "V1", "text": "1"}]);
    let data = mended(&file, json!({"mends": [sexes], "excluded": out})).unwrap();
    assert_eq!(data.summary.rows, 5);
}

#[test]
fn a_name_belongs_to_one_whole_number() {
    let file = open(CODED);
    let what = |m: Value| code(mended(&file, json!({"mends": [m]})));
    assert_eq!(
        what(named("V1", &[("A", 1.0), ("A", 2.0)])).0,
        "names_twice"
    );
    assert_eq!(what(named("V1", &[("3", 1.0)])).0, "names_twice");
    assert_eq!(
        what(named("V1", &[("2", 1.0), ("1", 2.0)])).0,
        "names_twice",
        "who was left out by the number 1 would come back in the place of the others"
    );
    assert_eq!(what(named("V1", &[("A", 7.0)])).0, "names_unknown");
    let words = open("sex,score\nm,1\nf,2\nm,3\n");
    assert_eq!(
        code(mended(
            &words,
            json!({"mends": [named("V1", &[("A", 1.0)])]})
        ))
        .0,
        "not_codes"
    );
    for wrong in [
        named("V3", &[("A", 1.5)]),
        named("V1", &[(" ", 1.0)]),
        named("V1", &[("A", 1.0), ("B", 1.0)]),
        json!({"type": "names", "column": "V1", "answers": [{"text": "A", "value": null}]}),
    ] {
        assert!(matches!(
            mended(&file, json!({"mends": [wrong]})),
            Err(CoreError::InvalidArgument(_))
        ));
    }
}

#[test]
fn the_same_comparison_has_the_same_numbers_with_names() {
    let Some(rscript) = find_rscript_executable(None) else {
        return;
    };
    let file = open(CODED);
    let run = |mends: Value| {
        let ask: RCodeRequest = serde_json::from_value(json!({
            "path": null, "sheet": null, "encoding": null, "sha256": "", "sampleLocale": "en", "locale": "en",
            "request": {"token": "", "analysis": "compare_groups", "outcome": "V2", "group": "V1", "variables": [], "missingCodes": []},
            "preparation": {"mends": mends, "excluded": [{"type": "answer", "column": "V1", "text": "3"}]},
        }))
        .unwrap();
        let (first, _) = scripts(&file, &ask, &rscript, false).unwrap();
        let script = first.unwrap();
        assert_eq!(script.same, script.numbers, "{}", script.code);
        script.result
    };
    let plain = run(json!([]));
    let names = run(json!([named("V1", &[("Male", 1.0), ("Female", 2.0)])]));
    let cells = |r: &thesis_studio_core::data_analysis::DataAnalysisResult| -> Vec<Value> {
        (r.tables.iter().flat_map(|t| &t.rows))
            .map(|row| serde_json::to_value(row).unwrap()["cells"].clone())
            .collect()
    };
    assert!(!cells(&plain).is_empty());
    assert_eq!(cells(&plain), cells(&names));
    assert!(serde_json::to_string(&names.tables)
        .unwrap()
        .contains("Female"));
}

/// Two columns that hold one question, asked twice or of two people.
const TWICE: &str =
    "before,after\n1,1\n1,1\n1,2\n2,2\n2,2\n2,1\n1,2\n2,2\n1,1\n1,2\n2,2\n1,2\n1,1\n2,1\n2,2\n";

#[test]
fn names_do_not_change_which_answers_of_two_columns_belong_together() {
    let Some(rscript) = find_rscript_executable(None) else {
        return;
    };
    let file = open(TWICE);
    let run = |mends: Value, kappa: bool| {
        let request = match kappa {
            true => {
                json!({"token": "", "analysis": "readers", "variables": ["V1"], "missingCodes": [], "further": {"split": false, "times": [], "others": ["V2"], "count": null}})
            }
            false => {
                json!({"token": "", "analysis": "association", "outcome": "V1", "group": "V2", "variables": [], "paired": true, "missingCodes": []})
            }
        };
        let result = if kappa {
            let data = mended(&file, json!({"mends": mends})).unwrap();
            let mut ask: DataAnalysisRequest = serde_json::from_value(request).unwrap();
            ask.token = data.summary.token.clone();
            run_analysis(&data, &ask, &rscript).unwrap()
        } else {
            let ask: RCodeRequest = serde_json::from_value(json!({
                "path": null, "sheet": null, "encoding": null, "sha256": "", "sampleLocale": "en", "locale": "en",
                "request": request, "preparation": {"mends": mends},
            }))
            .unwrap();
            let (first, _) = scripts(&file, &ask, &rscript, false).unwrap();
            let script = first.expect("code for this analysis");
            assert_eq!(script.same, script.numbers, "{}", script.code);
            script.result
        };
        (result.tables.iter().flat_map(|t| &t.rows))
            .map(|row| serde_json::to_value(row).unwrap()["cells"].clone())
            .collect::<Vec<_>>()
    };
    let words = |key: &str, one: &str, two: &str| named(key, &[(one, 1.0), (two, 2.0)]);
    for kappa in [true, false] {
        let plain = run(json!([]), kappa);
        assert!(!plain.is_empty());
        for mends in [
            json!([words("V1", "Yes", "No")]),
            json!([words("V2", "Yes", "No")]),
            json!([named("V1", &[("Yes", 1.0)])]),
            json!([words("V1", "Yes", "No"), words("V2", "Yes", "No")]),
            json!([words("V1", "Yes", "No"), words("V2", "Agree", "Disagree")]),
            json!([words("V1", "Yes", "No"), named("V2", &[("Yes", 1.0)])]),
            json!([words("V1", "Yes", "No"), words("V2", "Yes", "no")]),
            json!([words("V1", "Yes", "No"), words("V2", "Yes", "Not")]),
        ] {
            assert_eq!(run(mends.clone(), kappa), plain, "{mends}");
        }
    }
}

/// How two people who read the same agree: the kappa, and how many people count.
#[test]
fn names_say_which_answers_agree_only_where_one_name_has_two_numbers() {
    let Some(rscript) = find_rscript_executable(None) else {
        return;
    };
    let file = open(
        "first,second\n1,1\n1,1\n1,2\n2,2\n2,2\n2,1\n1,9\n9,2\n1,1\n9,9\n2,2\n1,2\n1,1\n2,1\n2,2\n",
    );
    let run = |mends: Value, left_out: bool| {
        let data = mended(&file, json!({"mends": mends})).unwrap();
        let codes = match left_out {
            true => json!([{"column": "V1", "value": 9}, {"column": "V2", "value": 9}]),
            false => json!([]),
        };
        let mut ask: DataAnalysisRequest = serde_json::from_value(json!({"token": "", "analysis": "readers", "variables": ["V1"], "missingCodes": codes, "further": {"split": false, "times": [], "others": ["V2"], "count": null}})).unwrap();
        ask.token = data.summary.token.clone();
        let result = run_analysis(&data, &ask, &rscript).unwrap();
        (result.tables.iter().flat_map(|t| &t.rows))
            .map(|row| serde_json::to_value(row).unwrap()["cells"].clone())
            .collect::<Vec<_>>()
    };
    let three = |key: &str, one: &str, two: &str, nine: &str| {
        named(key, &[(one, 1.0), (two, 2.0), (nine, 9.0)])
    };
    // The only name that both have belongs to a code that is left out, here at the same number.
    let plain = run(json!([]), true);
    let agreed = json!([
        three("V1", "yes", "no", "missing"),
        three("V2", "agree", "disagree", "missing")
    ]);
    assert_eq!(run(agreed, true), plain);
    // At another number: the 2 of the second column is called as the left out 9 of the first one.
    let odd = json!([
        three("V1", "yes", "no", "missing"),
        three("V2", "agree", "missing", "gone")
    ]);
    assert_eq!(run(odd, true), plain);
    // Names at other numbers decide, and no two answers of one column become one.
    let crossed = run(
        json!([named("V1", &[("yes", 1.0)]), named("V2", &[("yes", 2.0)])]),
        false,
    );
    let whole = run(json!([]), false);
    assert_ne!(crossed, whole);
    for rows in [&whole, &crossed] {
        assert_eq!(rows[0][0], json!(15.0), "{rows:?}");
    }
}
