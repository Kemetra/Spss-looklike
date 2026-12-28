//! SPSS files of earlier studies: their letters, and the codes that their labels explain.

use ambers::{Compression, SpssMetadata, Value};
use arrow::array::{ArrayRef, Float64Array, StringArray};
use std::path::Path;
use std::sync::Arc;
use thesis_studio_core::dataset::{Dataset, DatasetSummary};
use thesis_studio_core::prepare::{prepare, Axis, Preparation};
use thesis_studio_core::spss_file::{open_sav, open_sav_as, save};
use thesis_studio_core::table_file::Reading;

const NEW: Option<Reading> = Some(Reading {
    header: None,
    decimal_comma: false,
    without_end: false,
    short_names: false,
    arabic_letters: false,
    label_names: true,
    as_written: true,
    names_apart: true,
    answer_order: thesis_studio_core::order::LATEST,
    turned: false,
    two_rows: false,
    propose: true,
});

/// Two columns, one of numbers and one of words, with these texts in every place that can hold one.
fn write(path: &Path, label: &str, answers: &[(f64, &str)], words: [&str; 3]) {
    let codes: Vec<f64> = (0..3).map(|i| answers[i % answers.len()].0).collect();
    let columns: [(&str, ArrayRef); 2] = [
        ("q1", Arc::new(Float64Array::from(codes))),
        ("town", Arc::new(StringArray::from(words.to_vec()))),
    ];
    let batch = arrow::record_batch::RecordBatch::try_from_iter(columns).unwrap();
    let mut meta = SpssMetadata::default();
    meta.variable_labels.insert("q1".into(), label.into());
    let labels = answers
        .iter()
        .map(|(v, t)| (Value::Numeric(*v), t.to_string()));
    meta.variable_value_labels
        .insert("q1".into(), labels.collect());
    ambers::write_sav(path, &batch, &meta, Compression::Zlib, None).unwrap();
}

fn read(label: &str, answers: &[(f64, &str)], words: [&str; 3], how: Option<Reading>) -> Dataset {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("old.sav");
    write(&path, label, answers, words);
    open_sav_as(&path, how).unwrap()
}

fn texts(data: &DatasetSummary) -> (String, Vec<String>, Vec<String>) {
    let answers = |i: usize| {
        data.columns[i]
            .answers
            .iter()
            .map(|a| a.text.clone())
            .collect()
    };
    let about = &data.columns[0];
    let label = about.code.is_some().then_some(&about.name);
    let label = label.or(about.description.as_ref()).cloned();
    (label.unwrap_or_default(), answers(0), answers(1))
}

/// What a program shows that takes the letters of an old Arabic Windows for Western ones.
fn mistaken(text: &str) -> String {
    let (bytes, _, strange) = encoding_rs::WINDOWS_1256.encode(text);
    assert!(!strange);
    encoding_rs::WINDOWS_1252
        .decode_without_bom_handling(&bytes)
        .0
        .into_owned()
}

#[test]
fn old_arabic_letters_are_read_in_a_new_file_only() {
    let label = mistaken("النوع، ذكر أم أنثى؟");
    let answers = [(1.0, mistaken("ذكر")), (2.0, mistaken("أنثى"))];
    let answers = answers.each_ref().map(|(v, t)| (*v, t.as_str()));
    let words = [mistaken("القاهرة"), mistaken("طنطا"), "Paris".to_string()];
    let words = words.each_ref().map(String::as_str);
    assert_eq!(mistaken("النوع"), "ÇáäæÚ");

    let right = (
        "النوع، ذكر أم أنثى؟".to_string(),
        vec!["ذكر".to_string(), "أنثى".to_string()],
        vec![
            "Paris".to_string(),
            "القاهرة".to_string(),
            "طنطا".to_string(),
        ],
    );
    let new = read(&label, &answers, words, NEW).summary;
    assert_eq!(texts(&new), right);
    // The work keeps that, so the file is read the same way each time.
    let kept = new.reading.unwrap();
    assert!(kept.arabic_letters && kept.label_names && !kept.propose);
    let again = read(&label, &answers, words, Some(kept)).summary;
    assert_eq!(texts(&again), right);
    // Work from before this was possible has the names it was made with.
    let before = read(&label, &answers, words, None).summary;
    assert_eq!((texts(&before).0, before.reading), (label, None));
}

#[test]
fn letters_of_other_languages_stay() {
    let french = read(
        "Êtes-vous âgé ? (à préciser)",
        &[(1.0, "Très élevé"), (2.0, "Médiocre")],
        ["Évry", "Orléans", "Nîmes"],
        NEW,
    );
    let letters = |data: &Dataset| data.summary.reading.is_some_and(|r| r.arabic_letters);
    assert!(!letters(&french));
    assert_eq!(texts(&french.summary).0, "Êtes-vous âgé ? (à préciser)");
    // Russian of an old Windows is unreadable in the same way, and Arabic letters would not mend it.
    let (bytes, _, _) = encoding_rs::WINDOWS_1251.encode("Пол респондента и возраст");
    let russian = encoding_rs::WINDOWS_1252.decode(&bytes).0.into_owned();
    let data = read(&russian, &[(1.0, "a"), (2.0, "b")], ["x", "y", "z"], NEW);
    assert_eq!((texts(&data.summary).0, letters(&data)), (russian, false));
    let arabic = read(
        "النوع",
        &[(1.0, "ذكر"), (2.0, "أنثى")],
        ["أ", "ب", "ت"],
        NEW,
    );
    assert!(!letters(&arabic));
}

#[test]
fn a_code_that_is_named_as_no_answer_is_pointed_out() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("old.sav");
    let words = ["a", "b", "c"];
    write(
        &path,
        "q",
        &[(1.0, "نعم"), (2.0, "لا"), (3.0, "لم يجب")],
        words,
    );
    let codes = |path: &Path| {
        open_sav(path).unwrap().summary.columns[0]
            .suspect_codes
            .clone()
    };
    assert_eq!(codes(&path), [3.0]);
    write(
        &path,
        "q",
        &[(1.0, "yes"), (2.0, "no"), (3.0, "No answer.")],
        words,
    );
    assert_eq!(codes(&path), [3.0]);
    // "I do not know" is an answer.
    write(
        &path,
        "q",
        &[(1.0, "نعم"), (2.0, "لا"), (3.0, "لا أعرف")],
        words,
    );
    assert!(codes(&path).is_empty());
}

#[test]
fn words_stand_in_their_own_order_in_a_new_file_only() {
    let words = ["دكتوراه", "بكالوريوس", "ماجستير"];
    let answers = [(1.0, "نعم"), (2.0, "لا")];
    let new = read("المؤهل", &answers, words, NEW).summary;
    let ordered = ["بكالوريوس", "ماجستير", "دكتوراه"];
    assert_eq!(texts(&new).2, ordered);
    let kept = new.reading.unwrap();
    // The first way that gives this order.
    assert_eq!(kept.answer_order, 1);
    let again = read("المؤهل", &answers, words, Some(kept)).summary;
    assert_eq!(texts(&again).2, ordered);
    // Earlier results were made with the numbers of the alphabet.
    let before = read("المؤهل", &answers, words, None).summary;
    assert_eq!(texts(&before).2, ["بكالوريوس", "دكتوراه", "ماجستير"]);
}

/// Answers to four items, with a mean that the file calls by the name of the axis.
fn survey(path: &Path) {
    let item = |shift: usize| -> ArrayRef {
        let answers = (0..40).map(|i| ((i * (shift + 3) + i / 7) % 5 + 1) as f64);
        Arc::new(Float64Array::from(answers.collect::<Vec<_>>()))
    };
    let items = [item(0), item(1), item(3), item(4)];
    let numbers = |i: usize, row: usize| {
        let column = items[i].as_any().downcast_ref::<Float64Array>().unwrap();
        column.value(row)
    };
    let mean = (0..40).map(|row| (0..4).map(|i| numbers(i, row)).sum::<f64>() / 4.0);
    let mean: ArrayRef = Arc::new(Float64Array::from(mean.collect::<Vec<_>>()));
    let weight: ArrayRef = Arc::new(Float64Array::from_iter_values((0..40).map(|i| {
        if i % 2 == 0 {
            0.8
        } else {
            1.2
        }
    })));
    let left_in: ArrayRef = Arc::new(Float64Array::from_iter_values(
        (0..40).map(|i| f64::from(i % 4 > 0)),
    ));
    let [a, b, c, d] = items.clone();
    let columns = [
        ("a1", a),
        ("a2", b),
        ("a3", c),
        ("a4", d),
        ("A", mean),
        ("w", weight),
        ("filter_$", left_in),
    ];
    let batch = arrow::record_batch::RecordBatch::try_from_iter(columns).unwrap();
    let mut meta = SpssMetadata::default();
    for (name, label) in [
        ("a1", "أحب عملي"),
        ("a2", "راتبي مناسب"),
        ("a3", "راتبي مناسب"),
        ("A", "الرضا الوظيفي"),
        ("w", "وزن العينة"),
        ("filter_$", "sex = 1 (FILTER)"),
    ] {
        meta.variable_labels.insert(name.into(), label.into());
    }
    meta.weight_variable = Some("w".into());
    ambers::write_sav(path, &batch, &meta, Compression::Zlib, None).unwrap();
}

fn names(data: &DatasetSummary) -> Vec<(&str, Option<&str>)> {
    let columns = data.columns.iter();
    columns
        .map(|c| (c.name.as_str(), c.code.as_deref()))
        .collect()
}

#[test]
fn questions_stand_as_names_and_the_file_keeps_its_own() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("old.sav");
    survey(&path);
    let data = Arc::new(open_sav_as(&path, NEW).unwrap());
    let called = [
        ("أحب عملي", Some("a1")),
        ("راتبي مناسب", Some("a2")),
        // The same question again would make one name of two columns.
        ("a3", None),
        ("a4", None),
        ("الرضا الوظيفي", Some("A")),
        ("وزن العينة", Some("w")),
        ("filter_$", None),
    ];
    assert_eq!(names(&data.summary), called);
    assert_eq!(
        data.summary.columns[2].description.as_deref(),
        Some("راتبي مناسب")
    );
    assert_eq!(data.summary.weighted_by.as_deref(), Some("وزن العينة"));
    let score = &data.summary.found.scores[0];
    assert_eq!((score.column.as_str(), score.items.len()), ("V5", 4));

    // An axis with the name of the score takes that name, and the column of the file goes back to its own.
    let axis = Axis {
        key: "S1".into(),
        name: "الرضا الوظيفي".into(),
        items: score.items.clone(),
        reversed: vec![],
        min: 1,
        max: 5,
        min_answered: 0.8,
    };
    let preparation = Preparation {
        axes: vec![axis],
        ..Preparation::default()
    };
    let made = prepare(&data, &preparation).unwrap();
    let last = made.columns.len() - 1;
    assert_eq!(names(&made.summary)[last], ("الرضا الوظيفي", None));
    assert_eq!(names(&made.summary)[4], ("A", None));
    assert_eq!(made.columns[last].values, made.columns[4].values);

    // What is saved for SPSS has its short names and its questions again.
    let saved = dir.path().join("new.sav");
    save(&made, &saved).unwrap();
    let again = open_sav(&saved).unwrap().summary;
    let short: Vec<_> = again
        .columns
        .iter()
        .take(6)
        .map(|c| c.name.as_str())
        .collect();
    assert_eq!(short, ["a1", "a2", "a3", "a4", "A", "w"]);
    assert_eq!(again.columns[0].description.as_deref(), Some("أحب عملي"));
}
