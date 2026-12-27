//! What the app keeps of a column when a file is opened, and when its data are saved for SPSS and opened again.
//! The table in `docs/VERIFICATION-MATRIX.md` says the same in words.

use ambers::{Compression, Measure, MissingSpec, SpssMetadata, Value};
use arrow::array::{ArrayRef, Date32Array, Float64Array, StringArray};
use std::path::Path;
use std::sync::Arc;
use thesis_studio_core::dataset::{load_table_file, ColumnKind, ColumnSummary, Dataset};
use thesis_studio_core::prepare::prepare;
use thesis_studio_core::spss_file::{open_sav, save};

const NAMES: [&str; 8] = [
    "card", "code", "mood", "agree", "weight", "visit", "note", "gap",
];
/// Three of the cards differ in their last digit only.
const ROWS: [[&str; 8]; 4] = [
    [
        "4000000000000001",
        "0012",
        "often",
        "1",
        "61.5",
        "2026-03-01",
        "two\nlines",
        "7",
    ],
    [
        "40000000000000012",
        "0007",
        "never",
        "99",
        "58.25",
        "2026-03-02",
        "a, \"b\"",
        "",
    ],
    [
        "40000000000000013",
        "0130",
        "often",
        "5",
        "70",
        "2026-03-03",
        "x",
        "8",
    ],
    [
        "40000000000000015",
        "0002",
        "always",
        "2",
        "66.125",
        "2026-03-04",
        "y",
        "",
    ],
];

fn csv(path: &Path) {
    let cell = |c: &&str| format!("\"{}\"", c.replace('"', "\"\""));
    let line = |row: &[&str; 8]| row.iter().map(cell).collect::<Vec<_>>().join(",");
    let rows = std::iter::once(&NAMES).chain(&ROWS).map(line);
    std::fs::write(path, rows.collect::<Vec<_>>().join("\n")).unwrap();
}

/// Numbers as numbers, days as days, and the two codes as text, because Excel keeps 15 digits of a number.
fn excel(path: &Path) {
    let mut book = rust_xlsxwriter::Workbook::new();
    let day = rust_xlsxwriter::Format::new().set_num_format("yyyy-mm-dd");
    let sheet = book.add_worksheet();
    for (c, name) in NAMES.iter().enumerate() {
        sheet.write_string(0, c as u16, *name).unwrap();
    }
    for (r, row) in ROWS.iter().enumerate() {
        for (c, cell) in row.iter().enumerate() {
            let (r, c) = (r as u32 + 1, c as u16);
            match cell.parse::<f64>() {
                _ if NAMES[usize::from(c)] == "visit" => {
                    let date = rust_xlsxwriter::ExcelDateTime::parse_from_str(cell).unwrap();
                    sheet.write_datetime_with_format(r, c, &date, &day).unwrap();
                }
                Ok(number) if c > 1 => {
                    sheet.write_number(r, c, number).unwrap();
                }
                _ if cell.is_empty() => {}
                _ => {
                    sheet.write_string(r, c, *cell).unwrap();
                }
            }
        }
    }
    book.save(path).unwrap();
}

fn again(data: &Dataset) -> (Dataset, SpssMetadata) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("again.sav");
    save(data, &path).unwrap();
    let (_, meta) = ambers::read_sav(&path).unwrap();
    (open_sav(&path).unwrap(), meta)
}

fn facts(c: &ColumnSummary) -> String {
    let answers: Vec<_> = (c.answers.iter())
        .map(|a| (a.value, &a.text, a.count))
        .collect();
    format!(
        "{} {:?} {} {} {} {} {answers:?}",
        c.name, c.kind, c.valid, c.missing, c.distinct, c.categorical
    )
}

fn all_facts(data: &Dataset) -> Vec<String> {
    data.summary.columns.iter().map(facts).collect()
}

fn cells(data: &Dataset, column: &str) -> Vec<String> {
    let columns = &data.summary.columns;
    let i = columns.iter().position(|c| c.name == column).unwrap();
    data.summary.preview.iter().map(|r| r[i].clone()).collect()
}

#[test]
fn the_same_table_means_the_same_from_csv_excel_and_spss() {
    let dir = tempfile::tempdir().unwrap();
    let (text, book) = (dir.path().join("a.csv"), dir.path().join("a.xlsx"));
    csv(&text);
    excel(&book);
    let [text, book] = [&text, &book].map(|p| load_table_file(p, None, None, None).unwrap());
    assert_eq!(all_facts(&text), all_facts(&book));
    assert_eq!(text.summary.preview, book.summary.preview);

    let (back, _) = again(&text);
    assert_eq!(all_facts(&text), all_facts(&back));
    assert_eq!(text.summary.preview, back.summary.preview);

    // 99 is pointed out and stays an answer until the person says otherwise.
    let agree = &text.summary.columns[3];
    assert_eq!((agree.valid, &agree.suspect_codes[..]), (4, &[99.0][..]));
    // Lost on purpose, as in Excel and SPSS: a code of digits is a number, without the zeros before it.
    assert_eq!(cells(&text, "code"), ["12", "7", "130", "2"]);
}

/// Three of these numbers are one and the same once a computer calculates with them.
#[test]
fn very_long_numbers_stay_apart() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.csv");
    csv(&path);
    let data = load_table_file(&path, None, None, None).unwrap();
    let written: Vec<&str> = ROWS.iter().map(|r| r[0]).collect();
    let (back, _) = again(&data);
    for data in [&data, &back] {
        let card = &data.summary.columns[0];
        assert_eq!((card.kind, card.distinct), (ColumnKind::Text, 4));
        assert_eq!((card.stray_cells, card.stray_text.len()), (0, 0));
        assert_eq!(cells(data, "card"), written);
    }
}

/// 9 stands far from a scale of 1 to 5, and only one place behind a scale of 1 to 7.
#[test]
fn nine_is_pointed_out_on_a_longer_scale_too() {
    let codes = |answers: &[i32]| {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.csv");
        let rows: Vec<String> = answers.iter().map(i32::to_string).collect();
        std::fs::write(&path, format!("q\n{}\n", rows.join("\n"))).unwrap();
        let data = load_table_file(&path, None, None, None).unwrap();
        data.summary.columns[0].suspect_codes.clone()
    };
    assert_eq!(codes(&[1, 2, 3, 4, 5, 9]), [9.0]);
    assert_eq!(codes(&[7, 2, 3, 9, 5, 6, 1, 4, 9]), [9.0]);
    assert_eq!(codes(&[1, 2, 3, 4, 5, 6, 9]), [9.0]);
    assert_eq!(codes(&[1, 2, 3, 4, 8, 9]), [8.0, 9.0]);
    // A scale up to 9 or 10, amounts, and 8 alone stay as they are.
    for ordinary in [
        &[1, 2, 3, 4, 5, 6, 7, 8, 9][..],
        &[1, 2, 3, 4, 5, 6, 7, 9, 10],
        &[0, 1, 2, 3, 4, 5, 6, 9],
        &[1, 2, 4, 6, 7, 9],
        &[1, 2, 3, 4, 8],
    ] {
        assert!(codes(ordinary).is_empty(), "{ordinary:?}");
    }
}

/// What the person said about the answers is in the file for SPSS: codes for "no answer", the order of words.
#[test]
fn what_the_person_said_goes_into_the_spss_file() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.csv");
    csv(&path);
    let data = Arc::new(load_table_file(&path, None, None, None).unwrap());
    let said = serde_json::from_value(serde_json::json!({
        "missing": [{"column": "V4", "value": 99.0}],
        "codings": [{"columns": ["V3"], "answers": [{"text": "never", "value": 1}, {"text": "often", "value": 2}, {"text": "always", "value": 3}]}],
        "axes": [],
    }))
    .unwrap();
    let (back, meta) = again(&prepare(&data, &said).unwrap());
    assert_eq!(back.summary.columns[3].valid, 3);
    assert!(matches!(
        meta.variable_missing_values["agree"][..],
        [MissingSpec::Value(v)] if v == 99.0
    ));
    let mood = back.summary.columns.last().unwrap();
    let answers: Vec<_> = mood
        .answers
        .iter()
        .map(|a| (a.value, &a.text[..]))
        .collect();
    assert_eq!(answers, [(1.0, "never"), (2.0, "often"), (3.0, "always")]);
    assert!(matches!(
        meta.variable_measures[&mood.name],
        Measure::Ordinal
    ));
}

/// An SPSS file holds more than the app takes over. What is not kept is written down here, so that a change is seen.
#[test]
fn what_an_spss_file_says_and_the_app_does_not_keep() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("first.sav");
    let columns: [(&str, ArrayRef); 4] = [
        ("agree", Arc::new(Float64Array::from(vec![1.0, 99.0, 5.0]))),
        ("half", Arc::new(Float64Array::from(vec![1.0, 1.5, 2.0]))),
        (
            "day",
            Arc::new(Date32Array::from(vec![17_657, 17_658, 17_659])),
        ),
        ("town", Arc::new(StringArray::from(vec!["a", "b", "a"]))),
    ];
    let batch = arrow::record_batch::RecordBatch::try_from_iter(columns).unwrap();
    let mut meta = SpssMetadata::default();
    let name = |v: f64, t: &str| (Value::Numeric(v), t.to_string());
    let mut labels = |column: &str, named: Vec<(Value, String)>| {
        let named = named.into_iter().collect();
        meta.variable_value_labels.insert(column.into(), named);
    };
    labels(
        "agree",
        vec![name(1.0, "no"), name(5.0, "yes"), name(99.0, "refused")],
    );
    labels("half", vec![name(1.0, "one"), name(1.5, "one and a half")]);
    (meta.variable_missing_values).insert("agree".into(), vec![MissingSpec::Value(99.0)]);
    (meta.variable_measures).insert("agree".into(), Measure::Ordinal);
    ambers::write_sav(&path, &batch, &meta, Compression::Zlib, None).unwrap();

    let data = open_sav(&path).unwrap();
    // Kept: the names of the answers, and that 99 is no answer.
    assert_eq!(cells(&data, "agree"), ["no", "", "yes"]);
    // Not kept: the name of a number with decimals.
    assert_eq!(cells(&data, "half"), ["one", "1.5", "2"]);

    // Saved again, the cell with 99 is empty, a day is a text, and SPSS is not told the measure.
    let (_, meta) = again(&data);
    assert!(!meta.variable_missing_values.contains_key("agree"));
    assert!(matches!(meta.variable_measures["agree"], Measure::Unknown));
    assert!(meta.variable_formats["day"].starts_with('A'));
}
