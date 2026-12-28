//! What a file holds comes in as it is, or the app says what is different. The files in `data/files` are made
//! up, and other programs wrote them: PSPP the SPSS file, LibreOffice the two others.

use arrow::array::{AsArray, StringArray};
use arrow::datatypes::Float64Type;
use arrow::record_batch::RecordBatch;
use serde_json::{json, Value as Json};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use thesis_studio_core::as_written::{Change, What};
use thesis_studio_core::dataset::{
    load_table_file, look_at_table_file, ColumnKind, ColumnSummary, Dataset,
};
use thesis_studio_core::mend::MendRecord;
use thesis_studio_core::prepare::{prepare, Preparation};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::spss_file::{open_sav, open_sav_as, save, SpssSaved};
use thesis_studio_core::table_file::Reading;

fn kept(name: &str) -> PathBuf {
    let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/data/files");
    Path::new(folder).join(name)
}

/// How the pages ask for a file that is new.
fn new() -> Option<Reading> {
    let new = json!({ "header": null, "decimalComma": false, "answerOrder": 2, "asWritten": true, "namesApart": true, "propose": true });
    Some(serde_json::from_value(new).unwrap())
}

type Seen = (Dataset, Vec<Change>);

fn look(path: &Path) -> Seen {
    let data = match path.extension().is_some_and(|e| e == "sav") {
        true => open_sav_as(path, new()).unwrap(),
        false => look_at_table_file(path, None, None, new()).unwrap().0,
    };
    let changes = data.summary.changes.clone();
    (data, changes)
}

/// The same text, as a new file and as every version before read it.
fn csv(text: &str) -> (Seen, Dataset) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("answers.csv");
    std::fs::write(&path, text).unwrap();
    (
        look(&path),
        load_table_file(&path, None, None, None).unwrap(),
    )
}

fn place(data: &Dataset, name: &str) -> usize {
    let mut names = data.summary.columns.iter().map(ColumnSummary::own_name);
    names
        .position(|n| n == name)
        .unwrap_or_else(|| panic!("no column {name}"))
}

fn about<'a>(data: &'a Dataset, name: &str) -> &'a ColumnSummary {
    &data.summary.columns[place(data, name)]
}

fn cells(data: &Dataset, name: &str) -> Vec<String> {
    let i = place(data, name);
    let values = data.columns[i].values.iter();
    let text = |v: &Option<f64>| v.map(|v| data.value_text(i, v)).unwrap_or_default();
    values.map(text).collect()
}

fn values(data: &Dataset, name: &str) -> Vec<Option<f64>> {
    data.columns[place(data, name)].values.clone()
}

fn told<'a>(changes: &'a [Change], column: &str) -> Vec<(What, &'a str, usize)> {
    let of = changes.iter().filter(|c| c.column == column);
    of.map(|c| (c.what, c.example.as_str(), c.cells)).collect()
}

fn saved(data: &Dataset) -> (tempfile::TempDir, PathBuf, SpssSaved) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("new.sav");
    let said = save(data, &path).unwrap();
    (dir, path, said)
}

fn prepared(data: Dataset, how: Json) -> Dataset {
    let how: Preparation = serde_json::from_value(how).unwrap();
    prepare(&Arc::new(data), &how).unwrap()
}

// ---- Codes and numbers

#[test]
fn codes_keep_their_zeros_and_their_last_digits() {
    let text = "id,card,room,mark\n001,298010112345678901,1E2,5\n002,298010112345678902,2E3,10\n010,298010112345678903,12,0\n";
    let ((data, changes), before) = csv(text);
    assert_eq!(cells(&data, "id"), ["001", "002", "010"]);
    let card = [
        "298010112345678901",
        "298010112345678902",
        "298010112345678903",
    ];
    assert_eq!(cells(&data, "card"), card);
    assert_eq!(cells(&data, "room"), ["1E2", "2E3", "12"]);
    assert_eq!(told(&changes, "id"), [(What::Codes, "001", 3)]);
    assert_eq!(told(&changes, "card"), [(What::Codes, card[0], 3)]);
    assert_eq!(told(&changes, "room"), [(What::Codes, "1E2", 3)]);
    assert_eq!(about(&data, "id").codes.as_deref(), Some("001"));
    // An amount beside them is a number as ever, and nothing is said about it.
    assert_eq!(values(&data, "mark"), [Some(5.0), Some(10.0), Some(0.0)]);
    assert_eq!(
        (
            about(&data, "mark").codes.as_ref(),
            told(&changes, "mark").len()
        ),
        (None, 0)
    );

    // The work keeps how the file was read, so it is read like that again.
    let reading = data.summary.reading.unwrap();
    assert!(reading.as_written && !reading.propose);
    assert_eq!(serde_json::to_value(reading).unwrap()["asWritten"], true);

    // Work from earlier versions has its numbers, and says nothing new about them.
    assert_eq!(values(&before, "id"), [Some(1.0), Some(2.0), Some(10.0)]);
    assert_eq!(
        values(&before, "room"),
        [Some(100.0), Some(2000.0), Some(12.0)]
    );
    assert_eq!(before.summary.reading, None);
}

#[test]
fn a_file_without_codes_is_read_as_ever() {
    let ((data, changes), before) = csv("age,mean,town\n34,3.5,Cairo\n41,0.25,Giza\n");
    assert_eq!(changes, []);
    // The newer file of the same study can have some, so the way of reading stays with the work.
    assert!(data.summary.reading.is_some_and(|r| r.as_written));
    let same = |a: &Dataset, b: &Dataset| {
        let columns = |d: &Dataset| serde_json::to_value(&d.summary.columns).unwrap();
        assert_eq!(columns(a), columns(b));
    };
    same(&data, &before);
}

#[test]
fn a_zero_before_an_amount_makes_no_code_of_it() {
    // Two digits, as some forms write an age or an answer.
    let ((data, changes), _) = csv("age,score\n05,007\n12,15\n9,140\n30,22\n");
    assert_eq!(values(&data, "age"), [5.0, 12.0, 9.0, 30.0].map(Some));
    assert_eq!(told(&changes, "age"), [(What::Zeros, "05", 1)]);
    // One of four, and they are not of one length.
    assert_eq!(values(&data, "score"), [7.0, 15.0, 140.0, 22.0].map(Some));
    assert_eq!(told(&changes, "score"), [(What::Zeros, "007", 1)]);
    // Decimals and signs are never codes. The zeros before them are told all the same.
    let ((data, changes), _) = csv("rate,change,long\n0.5,-007,001\n0012.50,-010,2.5\n");
    assert_eq!(values(&data, "rate"), [Some(0.5), Some(12.5)]);
    assert_eq!(values(&data, "change"), [Some(-7.0), Some(-10.0)]);
    assert_eq!(values(&data, "long"), [Some(1.0), Some(2.5)]);
    assert_eq!(told(&changes, "rate"), [(What::Zeros, "0012.50", 1)]);
    assert_eq!(told(&changes, "change"), [(What::Zeros, "-007", 2)]);
    assert_eq!(told(&changes, "long"), [(What::Zeros, "001", 1)]);
}

#[test]
fn one_cell_that_is_no_code_changes_none_of_the_others() {
    let long = "298010112345678901";
    let text = format!(
        "id,phone,code,card,mark\n0101,+201001234567,001,{long},100\n-99,01001234567,002.0,-99,095\n1203,01101234567,003,{long},-99\n1304,01201234567,004,{long},088\n"
    );
    let ((data, changes), before) = csv(&text);
    assert_eq!(cells(&data, "id"), ["0101", "-99", "1203", "1304"]);
    assert_eq!(cells(&data, "phone")[..2], ["+201001234567", "01001234567"]);
    assert_eq!(cells(&data, "code"), ["001", "002.0", "003", "004"]);
    assert_eq!(cells(&data, "card"), [long, "-99", long, long]);
    for name in ["id", "phone", "code", "card"] {
        let told = told(&changes, name);
        assert_eq!((told.len(), told[0].0), (1, What::Codes), "{name}");
        assert_eq!(about(&before, name).kind, ColumnKind::Numeric);
    }
    // Two kinds of answers with a sign are amounts, and so are those with decimals.
    let text = format!("a,b\n0101,{long}\n-99,0.5\n-5,-{long}\n1304,7\n1405,8\n");
    let ((data, changes), _) = csv(&text);
    assert_eq!(values(&data, "a")[..2], [Some(101.0), Some(-99.0)]);
    assert_eq!(told(&changes, "a"), [(What::Zeros, "0101", 1)]);
    assert_eq!(told(&changes, "b"), [(What::Digits, long, 2)]);
}

#[test]
fn digits_that_are_gone_are_told() {
    // Excel had cut these before it wrote the file.
    let ((data, changes), _) = csv("card,n\n2.98E+13,1\n2.99E+13,2\n");
    assert_eq!(about(&data, "card").kind, ColumnKind::Numeric);
    assert_eq!(told(&changes, "card"), [(What::Shortened, "2.98E+13", 2)]);
    // One long number among amounts makes no code of the column.
    let ((data, changes), _) = csv("n,m\n12345678901234567,1\n5,2\n12,3\n7,4\n150,5\n");
    assert_eq!(about(&data, "n").kind, ColumnKind::Numeric);
    assert_eq!(
        told(&changes, "n"),
        [(What::Digits, "12345678901234567", 1)]
    );
    // Many digits that a number does hold are nothing to tell.
    let ((_, changes), _) = csv("n,m\n12345678901234500,1\n5,2\n12,3\n7,4\n");
    assert_eq!(changes, []);
}

#[test]
fn arabic_digits_are_codes_too() {
    let ((data, changes), _) = csv("رقم,س\n٠٠١,1\n٠٠٢,2\n٠١٠,3\n");
    assert_eq!(cells(&data, "رقم"), ["٠٠١", "٠٠٢", "٠١٠"]);
    assert_eq!(told(&changes, "رقم"), [(What::Codes, "٠٠١", 3)]);
}

#[test]
fn a_word_that_counts_as_empty_is_told() {
    let ((data, changes), _) = csv("country,n\nEG,1\nNA,2\nSD,3\nNA,4\n");
    assert_eq!(cells(&data, "country"), ["EG", "", "SD", ""]);
    assert_eq!(told(&changes, "country"), [(What::Empty, "NA", 2)]);
    // The same among numbers and codes, where more words say it.
    let ((data, changes), _) = csv("age,id,n\n34,001,1\nnull,NA,2\n41,003,3\nNA,n/a,4\n");
    assert_eq!(values(&data, "age"), [Some(34.0), None, Some(41.0), None]);
    assert_eq!(told(&changes, "age"), [(What::Empty, "null", 2)]);
    assert_eq!(cells(&data, "id"), ["001", "", "003", ""]);
    let id = [(What::Codes, "001", 2), (What::Empty, "NA", 2)];
    assert_eq!(told(&changes, "id"), id);
}

#[test]
fn codes_become_numbers_when_the_person_says_so() {
    let ((data, _), _) = csv("mark,n\n007,1\n012,2\n,3\n140,4\n");
    assert_eq!(cells(&data, "mark"), ["007", "012", "", "140"]);
    let mend = json!({ "mends": [{ "type": "numbers", "column": "V1", "answers": [] }] });
    let data = prepared(data, mend);
    assert_eq!(
        values(&data, "mark"),
        [Some(7.0), Some(12.0), None, Some(140.0)]
    );
    assert_eq!(about(&data, "mark").codes, None);
    let MendRecord::Numbers {
        given, none, cells, ..
    } = &data.mended.as_ref().unwrap().done[0].1
    else {
        panic!("another record");
    };
    assert_eq!((given.len(), none.len(), *cells), (0, 0, 0));
    // SPSS gets the numbers then, and the codes otherwise.
    let (_dir, path, _) = saved(&data);
    assert_eq!(
        values(&open_sav(&path).unwrap(), "mark"),
        values(&data, "mark")
    );
}

// ---- Tables of a spreadsheet

#[test]
fn a_table_is_the_same_from_each_kind_of_file() {
    for name in ["tables.xlsx", "tables.xls", "tables.ods"] {
        let (data, changes) = look(&kept(name));
        let is = |column: &str, right: &[&str]| assert_eq!(cells(&data, column), right, "{name}");
        is("كود", &["001", "002", "003", "004", "005", "006"]);
        is(
            "phone",
            &[0, 1, 2, 3, 4, 5]
                .map(|i| format!("0100123456{i}"))
                .each_ref()
                .map(String::as_str),
        );
        is(
            "card",
            &[0, 1, 2, 3, 4, 5]
                .map(|i| format!("62100000000000000{i}"))
                .each_ref()
                .map(String::as_str),
        );
        is(
            "start",
            &[
                "2024-03-25 10:30:15",
                "2024-03-26 11:30:15",
                "2024-03-27 12:30:15",
                "2024-03-28 13:30:15",
                "2024-03-29 14:30:15",
                "2024-03-30 15:30:15",
            ],
        );
        is(
            "day",
            &[
                "2024-03-25",
                "2024-03-26",
                "2024-03-27",
                "2024-03-28",
                "2024-03-29",
                "2024-03-30",
            ],
        );
        is(
            "clock",
            &[
                "10:30:15", "11:30:15", "12:30:15", "13:30:15", "14:30:15", "15:30:15",
            ],
        );
        is(
            "agreed",
            &["TRUE", "FALSE", "TRUE", "FALSE", "TRUE", "FALSE"],
        );
        is("group", &["A", "", "", "B", "", ""]);
        is("country", &["مصر", "", "السودان", "مصر", "", "ليبيا"]);
        assert_eq!(values(&data, "rate")[0], Some(0.3), "{name}");
        assert_eq!(values(&data, "share")[0], Some(0.355), "{name}");
        assert_eq!(values(&data, "paid")[5], Some(17.5), "{name}");
        assert_eq!(
            told(&changes, "country"),
            [(What::Empty, "NA", 2)],
            "{name}"
        );
        assert_eq!(told(&changes, "كود"), [(What::Codes, "001", 6)], "{name}");
        // Thousandths of a second, as an experiment writes them.
        assert_eq!(cells(&data, "reaction")[0], "00:00:01.234", "{name}");
        assert_eq!(told(&changes, "reaction"), [], "{name}");

        // OpenDocument has no numbers for lengths of time, and its merged cells are not seen yet.
        if name == "tables.ods" {
            assert_eq!(cells(&data, "spent")[1], "30:11:00");
            assert_eq!(cells(&data, "late")[0], "-02:00:00");
            assert_eq!(
                (told(&changes, "spent"), told(&changes, "group")),
                (vec![], vec![])
            );
        } else {
            assert_eq!(
                values(&data, "spent")[1].map(|d| (d * 86_400.0).round()),
                Some(30.0 * 3600.0 + 660.0)
            );
            let days = |column: &str| told(&changes, column);
            assert_eq!(days("spent"), [(What::Days, "01:10:00", 6)], "{name}");
            assert_eq!(days("late"), [(What::Days, "-02:00:00", 6)], "{name}");
            assert_eq!(
                told(&changes, "group"),
                [(What::Merged, "K2:K4", 4)],
                "{name}"
            );
        }
        // Read again as the work keeps it, everything is the same.
        let again = load_table_file(&kept(name), None, None, data.summary.reading).unwrap();
        let columns = |d: &Dataset| serde_json::to_value(&d.summary.columns).unwrap();
        assert_eq!(columns(&again), columns(&data), "{name}");
    }
}

#[test]
fn every_digit_of_a_number_is_kept() {
    let numbers = [
        0.1 + 0.2,
        1e-12,
        123_456_789.123_456_78,
        1.0 / 3.0,
        2f64.powi(53),
    ];
    let mut book = rust_xlsxwriter::Workbook::new();
    let sheet = book.add_worksheet();
    sheet.write_string(0, 0, "n").unwrap();
    let mut text = "n\n".to_string();
    for (row, n) in (1..).zip(numbers) {
        sheet.write_number(row, 0, n).unwrap();
        text += &format!("{n}\n");
    }
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("numbers.xlsx");
    book.save(&path).unwrap();
    for data in [look(&path).0, csv(&text).0 .0] {
        assert_eq!(values(&data, "n"), numbers.map(Some));
        let (_dir, path, _) = saved(&data);
        assert_eq!(values(&look(&path).0, "n"), numbers.map(Some));
    }
}

#[test]
fn work_from_before_reads_its_table_as_it_did() {
    let data = load_table_file(&kept("tables.xlsx"), None, None, None).unwrap();
    assert_eq!(
        values(&data, "كود"),
        [1.0, 2.0, 3.0, 4.0, 5.0, 6.0].map(Some)
    );
    assert_eq!(cells(&data, "start")[0], "2024-03-25");
    // What that leaves out is told.
    let left = told(&data.summary.changes, "start");
    assert_eq!(left, [(What::OldTimes, "2024-03-25", 6)]);
    assert_eq!(told(&data.summary.changes, "day"), []);
    assert!(data.summary.columns.iter().all(|c| c.codes.is_none()));
    assert_eq!(data.summary.reading, None);
}

#[test]
fn a_table_goes_to_spss_as_it_stands() {
    let (data, _) = look(&kept("tables.xlsx"));
    let (_dir, path, said) = saved(&data);
    assert_eq!(said, SpssSaved::default());
    let (again, _) = look(&path);
    for about in &data.summary.columns {
        let name = &about.name;
        assert_eq!(cells(&again, name), cells(&data, name), "{name}");
        assert_eq!(values(&again, name).len(), 6);
    }
    // Days and times are days and times of SPSS, and codes are text.
    let (_, meta) = ambers::read_sav(&path).unwrap();
    let format = |name: &str| meta.format(name).unwrap().to_string();
    assert_eq!(
        ["كود", "start", "day", "clock"].map(format),
        ["A3", "DATETIME20", "SDATE10", "TIME8"]
    );
}

// ---- SPSS files

/// How a file writes these ways to show a time or a number: the kind, the width and the decimals.
const fn shown(kind: i32, width: i32, decimals: i32) -> i32 {
    kind << 16 | width << 8 | decimals
}
const DATE11: i32 = shown(20, 11, 0);
const DATETIME23: i32 = shown(22, 23, 2);
const TIME11: i32 = shown(21, 11, 2);
const MOYR8: i32 = shown(28, 8, 0);

fn replaced(bytes: &[u8], from: &[u8], to: &[u8]) -> Vec<u8> {
    let (mut made, mut at) = (vec![], 0);
    while at < bytes.len() {
        let here = bytes[at..].starts_with(from);
        made.extend_from_slice(if here { to } else { &bytes[at..=at] });
        at += if here { from.len() } else { 1 };
    }
    made
}

/// A file of SPSS with these columns. `times`: the seconds of a column, and how it is shown.
fn spss(
    path: &Path,
    columns: Vec<(&str, arrow::array::ArrayRef)>,
    times: &[(&str, i32)],
    meta: ambers::SpssMetadata,
) {
    let mut meta = meta;
    for (i, (name, _)) in times.iter().enumerate() {
        meta.variable_formats
            .insert(name.to_string(), format!("F39.{i}"));
    }
    let batch = RecordBatch::try_from_iter(columns).unwrap();
    ambers::write_sav(path, &batch, &meta, ambers::Compression::None, None).unwrap();
    let mut bytes = std::fs::read(path).unwrap();
    for (i, (_, time)) in (0..).zip(times) {
        let plain = shown(5, 39, i).to_le_bytes();
        bytes = replaced(&bytes, &plain, &time.to_le_bytes());
    }
    std::fs::write(path, bytes).unwrap();
}

/// The numbers of a column of times as the file holds them.
fn seconds(path: &Path, name: &str) -> Vec<Option<f64>> {
    let mut bytes = std::fs::read(path).unwrap();
    for time in [DATE11, DATETIME23, TIME11, MOYR8] {
        let plain = shown(5, 39, 2).to_le_bytes();
        bytes = replaced(&bytes, &time.to_le_bytes(), &plain);
    }
    let mut scanner = ambers::scan_sav_from_reader(std::io::Cursor::new(bytes), 1000).unwrap();
    let batch = scanner.next_batch().unwrap().unwrap();
    let column = batch.column_by_name(name).unwrap();
    let numbers = column.as_primitive::<arrow::datatypes::Float64Type>();
    numbers.iter().collect()
}

fn numbers(values: &[Option<f64>]) -> arrow::array::ArrayRef {
    Arc::new(arrow::array::Float64Array::from(values.to_vec()))
}

fn words(values: &[&str]) -> arrow::array::ArrayRef {
    Arc::new(StringArray::from(values.to_vec()))
}

/// 1 and 2 are both called "A", as somebody wrote who changed the codes of the answers.
fn numbers_with_one_name(path: &Path, names: &[(f64, &str)], missing: Option<f64>) {
    let group: Vec<f64> = (0..60).map(|i| f64::from(i % 3 + 1)).collect();
    let score: Vec<f64> = (0..60).map(|i| f64::from(i % 3 + 2 + i % 4)).collect();
    let columns: [(&str, arrow::array::ArrayRef); 2] = [
        ("grp", Arc::new(arrow::array::Float64Array::from(group))),
        ("y", Arc::new(arrow::array::Float64Array::from(score))),
    ];
    let batch = RecordBatch::try_from_iter(columns).unwrap();
    let mut meta = ambers::SpssMetadata::default();
    let labels = (names.iter()).map(|(v, t)| (ambers::Value::Numeric(*v), t.to_string()));
    meta.variable_value_labels
        .insert("grp".into(), labels.collect());
    if let Some(code) = missing {
        let codes = vec![ambers::MissingSpec::Value(code)];
        meta.variable_missing_values.insert("grp".into(), codes);
    }
    ambers::write_sav(path, &batch, &meta, ambers::Compression::Bytecode, None).unwrap();
}

/// The groups of the first column, for an analysis of the second one.
fn groups(data: &Dataset) -> Vec<(String, usize)> {
    let ask = json!({ "token": "", "analysis": "descriptives", "variables": ["V2"], "outcome": null, "group": null, "categories": [], "missingCodes": [] });
    let ask = serde_json::from_value(ask).unwrap();
    let found = thesis_studio_core::apart::groups_apart(data, &ask, "V1").unwrap();
    found.into_iter().map(|g| (g.text, g.people)).collect()
}

const AAB: [(f64, &str); 3] = [(1.0, "A"), (2.0, "A"), (3.0, "B")];

#[test]
fn two_numbers_with_one_name_stay_two_answers() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("twins.sav");
    numbers_with_one_name(&path, &AAB, None);
    let (data, changes) = look(&path);
    assert_eq!(told(&changes, "grp"), [(What::SameName, "A (1)", 40)]);
    let said = |t: &str, n: usize| (t.to_string(), n);
    assert_eq!(
        groups(&data),
        [said("A (1)", 20), said("A (2)", 20), said("B", 20)]
    );
    // Only the people with this one are left out.
    let left = json!({ "excluded": [{ "type": "answer", "column": "V1", "text": "A (1)" }] });
    let left = prepared(data.clone(), left);
    assert_eq!(groups(&left), [said("A (2)", 20), said("B", 20)]);
    assert_eq!(
        values(&left, "grp")[..4],
        [Some(2.0), Some(3.0), Some(2.0), Some(3.0)]
    );

    // SPSS gets back the names that it had.
    let (_dir, new, said) = saved(&data);
    assert_eq!(said, SpssSaved::default());
    let labels = |path: &Path| {
        let (_, meta) = ambers::read_sav(path).unwrap();
        meta.value_labels("grp").cloned()
    };
    assert_eq!(labels(&new), labels(&path));
}

#[test]
fn work_that_names_two_numbers_at_once_goes_on_as_it_was() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("twins.sav");
    numbers_with_one_name(&path, &AAB, None);
    let kept: Reading =
        serde_json::from_value(json!({ "header": null, "asWritten": true })).unwrap();
    for reading in [Some(kept), None] {
        let data = open_sav_as(&path, reading).unwrap();
        // The page says that the two cannot be told apart.
        let changes = data.summary.changes.clone();
        assert_eq!(told(&changes, "grp"), [(What::OneName, "A", 40)]);
        // Two groups with one name would be the same people twice.
        assert_eq!(groups(&data), [("A".into(), 40), ("B".into(), 20)]);
        let left = json!({ "excluded": [{ "type": "answer", "column": "V1", "text": "A" }] });
        assert_eq!(groups(&prepared(data, left)), [("B".to_string(), 20)]);
    }
    // In the new way the old name means nobody, and that is said instead of guessed.
    let left = json!({ "excluded": [{ "type": "answer", "column": "V1", "text": "A" }] });
    let left: Preparation = serde_json::from_value(left).unwrap();
    assert!(prepare(&Arc::new(look(&path).0), &left).is_err());
}

#[test]
fn only_names_that_two_answers_share_get_a_number() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("twins.sav");
    let shown = |names: &[(f64, &str)], missing| {
        numbers_with_one_name(&path, names, missing);
        let (data, _) = look(&path);
        let answers = &data.summary.columns[0].answers;
        let texts: Vec<String> = answers.iter().map(|a| a.text.clone()).collect();
        (texts, data.summary.columns[0].suspect_codes.clone())
    };
    // The number 3 without a name is shown as 3, which is the name of 1 here.
    let (texts, _) = shown(&[(1.0, "3"), (2.0, "B")], None);
    assert_eq!(texts, ["3 (1)", "B", "3"]);
    // Nobody has a code that SPSS declares as missing.
    let (texts, _) = shown(&AAB, Some(2.0));
    assert_eq!(texts, ["A", "B"]);
    // A name without letters would be the same for both.
    let (texts, _) = shown(&[(1.0, " "), (2.0, " "), (3.0, "B")], None);
    assert_eq!(texts, ["1", "2", "B"]);
    // Two ways to say "no answer" are still pointed out.
    let (texts, codes) = shown(
        &[(1.0, "Yes"), (2.0, "No answer"), (3.0, "No answer")],
        None,
    );
    assert_eq!(texts, ["Yes", "No answer (2)", "No answer (3)"]);
    assert_eq!(codes, [2.0, 3.0]);
}

/// Texts of a column as the file holds them.
fn texts(batch: &RecordBatch, name: &str) -> Vec<String> {
    let array = batch.column_by_name(name).unwrap();
    let array = arrow::compute::cast(array, &arrow::datatypes::DataType::Utf8).unwrap();
    let text = |t: Option<&str>| t.unwrap_or_default().trim_end().to_string();
    array.as_string::<i32>().iter().map(text).collect()
}

#[test]
fn an_spss_file_says_what_is_read_in_another_way() {
    let (data, changes) = look(&kept("study.sav"));
    assert_eq!(
        cells(&data, "id"),
        ["007", "07", "7", "0010", "0011", "0012"]
    );
    assert_eq!(
        cells(&data, "region"),
        ["Other (N)", "Other (S)", "East", "Other (N)", "West", ""]
    );
    assert_eq!(cells(&data, "spent")[..2], ["01:10:10", "30:10:10"]);
    assert_eq!(cells(&data, "start")[0], "2024-03-25 10:30:15");
    assert_eq!(cells(&data, "birth")[0], "1990-03-25");
    assert_eq!(cells(&data, "sex")[..2], ["ذكر", "أنثى"]);
    assert_eq!(told(&changes, "id"), [(What::Codes, "007", 6)]);
    assert_eq!(told(&changes, "age"), [(What::Missing, "999", 1)]);
    assert_eq!(told(&changes, "q1"), [(What::Missing, "-1", 1)]);
    assert_eq!(told(&changes, "q2"), [(What::Missing, "97, 98, 99", 3)]);
    assert_eq!(told(&changes, "half"), [(What::Decimals, "1.5 = منخفض", 2)]);
    assert_eq!(
        told(&changes, "region"),
        [(What::Missing, "X", 1), (What::SameName, "Other (N)", 3)]
    );
    assert_eq!(data.summary.weighted_by.as_deref(), Some("w"));

    // Work from before this has one answer "Other", and an id without its zeros.
    let before = open_sav(&kept("study.sav")).unwrap();
    assert_eq!(
        cells(&before, "region"),
        ["Other", "Other", "East", "Other", "West", ""]
    );
    assert_eq!(cells(&before, "id"), ["7", "7", "7", "10", "11", "12"]);
    assert_eq!(before.summary.reading, None);
}

#[test]
fn an_spss_file_comes_back_whole() {
    let source = kept("study.sav");
    let (old, was) = ambers::read_sav(&source).unwrap();
    for reading in [None, new()] {
        let data = open_sav_as(&source, reading).unwrap();
        let (_dir, path, said) = saved(&data);
        // An older reading put two codes in one answer.
        let left = reading.is_none().then(|| "region".to_string());
        let right = SpssSaved {
            weighted_by: Some("w".into()),
            left: left.into_iter().collect(),
            ..SpssSaved::default()
        };
        assert_eq!(said, right);
        let (now, meta) = ambers::read_sav(&path).unwrap();
        assert_eq!(meta.variable_names, was.variable_names);
        assert_eq!(meta.variable_labels, was.variable_labels);
        assert_eq!(meta.variable_measures, was.variable_measures);
        let missing = |m: &ambers::SpssMetadata| format!("{:?}", m.variable_missing_values);
        assert_eq!(missing(&meta), missing(&was));
        assert_eq!(meta.variable_alignments, was.variable_alignments);
        assert_eq!(meta.variable_display_widths, was.variable_display_widths);
        assert_eq!(meta.variable_roles, was.variable_roles);
        assert_eq!(meta.variable_attributes, was.variable_attributes);
        assert_eq!(meta.weight_variable, was.weight_variable);
        assert_eq!(meta.file_label, was.file_label);
        assert_eq!(meta.notes, was.notes);
        assert_eq!(format!("{:?}", meta.mr_sets), format!("{:?}", was.mr_sets));
        let earlier = reading.is_none();
        for name in &was.variable_names {
            // The words are then all there is, and the zeros of the numbers are gone.
            if earlier && ["region", "id"].contains(&name.as_str()) {
                continue;
            }
            assert_eq!(texts(&now, name), texts(&old, name), "{name}");
            assert_eq!(meta.format(name), was.format(name), "{name}");
            let labels = |m: &ambers::SpssMetadata| {
                let labels = m.value_labels(name).into_iter().flatten();
                let mut labels: Vec<String> = labels.map(|(v, t)| format!("{v:?} {t}")).collect();
                labels.sort();
                labels
            };
            assert_eq!(labels(&meta), labels(&was), "{name}");
        }
    }
}

#[test]
fn r_reads_the_same_from_both_spss_files() {
    let Some(r) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
        return;
    };
    let (data, _) = look(&kept("study.sav"));
    let (_dir, path, _) = saved(&data);
    let script = "r <- function(p) suppressWarnings(foreign::read.spss(p, use.missings = FALSE, reencode = 'UTF-8')); \
        f <- lapply(commandArgs(TRUE), r); about <- function(x) attributes(x)[c('variable.labels', 'missings')]; \
        plain <- function(x) lapply(x, function(c) if (is.factor(c)) as.character(c) else { attributes(c) <- NULL; c }); \
        cat(length(f[[1]]), identical(about(f[[1]]), about(f[[2]])), identical(plain(f[[1]]), plain(f[[2]])), as.character(f[[2]]$sex[2]), f[[2]]$q2[3])";
    let out = Command::new(r)
        .args(["--vanilla", "-e", script])
        .args([&kept("study.sav"), &path])
        .output()
        .unwrap();
    let error = String::from_utf8_lossy(&out.stderr);
    assert!(out.status.success(), "{error}");
    let said = String::from_utf8_lossy(&out.stdout).into_owned();
    assert_eq!(said, "22 TRUE TRUE أنثى 3");
}

#[test]
fn prepared_data_keeps_the_codes_behind_its_empty_cells() {
    let (data, _) = look(&kept("study.sav"));
    let key = |name: &str| data.summary.columns[place(&data, name)].key.clone();
    let how = json!({
        "excluded": [{ "type": "rows", "rows": [2] }],
        // One more code for "no answer", beside a range that has room for it, and one beside a full declaration.
        "missing": [{ "column": key("age"), "value": 28 }, { "column": key("q2"), "value": 1 }],
    });
    let data = prepared(data, how);
    let (_dir, path, said) = saved(&data);
    assert_eq!(said.missing, Vec::<String>::new());
    let (now, meta) = ambers::read_sav(&path).unwrap();
    // The person in row 2 is out, and everybody else has the own codes.
    assert_eq!(texts(&now, "id"), ["007", "7", "0010", "0011", "0012"]);
    assert_eq!(
        texts(&now, "age"),
        ["34.0", "999.0", "55.0", "28.0", "30.0"]
    );
    assert_eq!(texts(&now, "q2"), ["99.0", "3.0", "2.0", "1.0", "97.0"]);
    assert_eq!(texts(&now, "region"), ["N", "E", "N", "W", "X"]);
    assert_eq!(meta.variable_missing_values["age"].len(), 2);
    assert_eq!(meta.variable_missing_values["q2"].len(), 2);
    // Read again, the same cells are empty.
    let (again, _) = look(&path);
    assert_eq!(cells(&again, "age"), ["34", "", "55", "", "30"]);
    assert_eq!(cells(&again, "q2"), ["", "3", "2", "", ""]);
}

#[test]
fn what_spss_has_no_room_for_is_told() {
    let question = "ما مدى موافقتك على هذه العبارة؟ ".repeat(12);
    let essay = "كلمة ".repeat(8000);
    let text = format!("{question},essay,q\n1,{essay},5\n2,short,96\n1,x,97\n2,y,98\n1,z,99\n");
    let ((data, _), _) = csv(&text);
    let codes = [96, 97, 98, 99].map(|v| json!({ "column": "V3", "value": v }));
    let data = prepared(data, json!({ "missing": codes }));
    let (_dir, path, said) = saved(&data);
    assert_eq!(said.questions, [question.trim()]);
    assert_eq!(
        (said.texts, said.missing),
        (vec!["essay".to_string()], vec!["q".to_string()])
    );
    let (again, _) = look(&path);
    // What was cut is a whole number of letters, and the fourth code is an empty cell.
    assert!(question.starts_with(about(&again, "V1").description.as_deref().unwrap()));
    assert!(essay.starts_with(&cells(&again, "essay")[0]));
    assert_eq!(cells(&again, "q"), ["5", "", "", "", ""]);
}

#[test]
fn times_that_are_no_times_stay_text() {
    let odd = "when,length,late\n2024-02-30,10:99:00,99999999999999999:00:00\n2024-02-28,10:30:00,1:153722867280912931:00\n";
    let ((data, _), _) = csv(odd);
    let (_dir, path, _) = saved(&data);
    let (now, meta) = ambers::read_sav(&path).unwrap();
    for name in ["when", "length", "late"] {
        assert!(meta.format(name).unwrap().starts_with('A'), "{name}");
        assert_eq!(texts(&now, name), cells(&data, name), "{name}");
    }
}

#[test]
fn an_unusual_spss_file_does_not_stop_the_saving() {
    // Names and answers at the edges: a name that is taken, one with 64 bytes, a code of 10 letters, an empty column.
    let long = "ن".repeat(32);
    let column = |cells: [&str; 3]| -> arrow::array::ArrayRef {
        Arc::new(StringArray::from(cells.to_vec()))
    };
    let columns = [
        (long.as_str(), column(["a", "b", "c"])),
        ("town", column(["0123456789", "0123456788", ""])),
        ("nothing", column(["", "", ""])),
        ("country", column(["NA", "EG", "n/a"])),
        ("id", column(["001", "n/a", "NA"])),
    ];
    let batch = RecordBatch::try_from_iter(columns).unwrap();
    let mut meta = ambers::SpssMetadata::default();
    let code = |c: &str| ambers::Value::String(c.into());
    let labels = [
        (code("0123456789"), "Cairo".to_string()),
        (code("0123456788"), "Giza".to_string()),
    ];
    meta.variable_value_labels
        .insert("town".into(), labels.into_iter().collect());
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("edge.sav");
    ambers::write_sav(&path, &batch, &meta, ambers::Compression::None, None).unwrap();
    let (data, _) = look(&path);
    assert_eq!(cells(&data, "town"), ["Cairo", "Giza", ""]);
    assert_eq!(cells(&data, "country"), ["", "EG", "n/a"]);
    assert_eq!(cells(&data, "id"), ["001", "", ""]);
    let (_dir, path, said) = saved(&data);
    assert_eq!(said, SpssSaved::default());
    let (now, meta) = ambers::read_sav(&path).unwrap();
    let names = [long.as_str(), "town", "nothing", "country", "id"];
    assert_eq!(meta.variable_names, names);
    // Words that count as empty cells here stay in the file.
    assert_eq!(texts(&now, "country"), ["NA", "EG", "n/a"]);
    assert_eq!(texts(&now, "id"), ["001", "n/a", "NA"]);
    assert_eq!(texts(&now, "town"), ["0123456789", "0123456788", ""]);
    assert_eq!(meta.value_labels("town").unwrap().len(), 2);
}

#[test]
fn merged_cells_named_backwards_do_no_harm() {
    let sheet = r#"<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c></row><row r="2"><c r="A2"><v>1</v></c></row><row r="3"><c r="A3"><v>2</v></c></row></sheetData><mergeCells><mergeCell ref="B3:A1"/><mergeCell ref="A2:XFD1048576"/><mergeCell ref="A0:A2"/><mergeCell ref="ZZZZZZZZ1:A2"/><mergeCell ref="A2"/></mergeCells></worksheet>"#;
    let book = r#"<workbook xmlns:r="r"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>"#;
    let link = |to: &str, kind: &str| {
        format!(
            r#"<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/{kind}" Target="{to}"/></Relationships>"#
        )
    };
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("merged.xlsx");
    let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
    for (name, text) in [
        ("_rels/.rels", link("xl/workbook.xml", "officeDocument")),
        ("xl/workbook.xml", book.to_string()),
        (
            "xl/_rels/workbook.xml.rels",
            link("worksheets/sheet1.xml", "worksheet"),
        ),
        ("xl/worksheets/sheet1.xml", sheet.to_string()),
    ] {
        let plain = zip::write::SimpleFileOptions::default();
        zip.start_file(name, plain).unwrap();
        std::io::Write::write_all(&mut zip, text.as_bytes()).unwrap();
    }
    zip.finish().unwrap();
    let (data, changes) = look(&path);
    assert_eq!(values(&data, "a"), [Some(1.0), Some(2.0)]);
    // Of the whole sheet only the cells of the table count.
    assert_eq!(told(&changes, "a"), [(What::Merged, "A2:XFD1048576", 1)]);
}

/// Seconds from the first day of SPSS to this one.
fn day(year: i32, month: u32, day: u32) -> f64 {
    let day = chrono::NaiveDate::from_ymd_opt(year, month, day).unwrap();
    let first = chrono::NaiveDate::from_ymd_opt(1582, 10, 14).unwrap();
    (day - first).num_seconds() as f64
}

/// Days and times of every kind, with what SPSS does not show of them.
fn times(path: &Path) -> Vec<(&'static str, i32, Vec<Option<f64>>)> {
    let half_past_ten = 37_800.0;
    let born = [
        Some(day(1965, 3, 25) + half_past_ten),
        Some(day(1990, 3, 25)),
        Some(99.0),
        None,
        Some(day(2001, 1, 31) + 0.25),
    ];
    let month = [
        Some(day(1960, 5, 1)),
        Some(day(1960, 5, 17) + 1.0),
        Some(0.0),
        Some(1e15),
        Some(-5.5),
    ];
    let began = [
        Some(day(2024, 3, 1) + half_past_ten + 0.2),
        Some(day(2024, 3, 2)),
        Some(day(1950, 1, 1) + 1.0 / 3.0),
        Some(98.0),
        None,
    ];
    let took = [
        Some(4.35),
        Some(-61.0),
        Some(0.1 + 0.2),
        None,
        Some(360_000.0),
    ];
    let columns = vec![
        ("born", DATE11, born.to_vec()),
        ("month", MOYR8, month.to_vec()),
        ("began", DATETIME23, began.to_vec()),
        ("took", TIME11, took.to_vec()),
    ];
    let mut meta = ambers::SpssMetadata::default();
    let missing = ambers::MissingSpec::Value;
    (meta.variable_missing_values).insert("born".into(), vec![missing(99.0)]);
    let range = ambers::MissingSpec::Range { lo: 97.0, hi: 98.0 };
    (meta.variable_missing_values).insert("began".into(), vec![range]);
    let refused = [(ambers::Value::Numeric(99.0), "Refused".to_string())];
    (meta.variable_value_labels).insert("born".into(), refused.into_iter().collect());
    let arrays = columns.iter().map(|(n, _, v)| (*n, numbers(v))).collect();
    let shown: Vec<(&str, i32)> = columns.iter().map(|(n, s, _)| (*n, *s)).collect();
    spss(path, arrays, &shown, meta);
    columns
}

#[test]
fn days_and_times_of_spss_are_shown_whole_and_saved_as_they_were() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("times.sav");
    let columns = times(&path);
    let (data, changes) = look(&path);
    let born = ["1965-03-25 10:30:00", "1990-03-25", "", ""];
    assert_eq!(cells(&data, "born")[..4], born);
    assert_eq!(cells(&data, "born")[4], "2001-01-31 00:00:00.250");
    // A number that is no day is shown as it is.
    let month = [
        "1960-05-01",
        "1960-05-17 00:00:01",
        "0",
        "1000000000000000",
        "-5.5",
    ];
    assert_eq!(cells(&data, "month"), month);
    let began = [
        "2024-03-01 10:30:00.200",
        "2024-03-02 00:00:00",
        "1950-01-01 00:00:00.333330",
        "",
        "",
    ];
    assert_eq!(cells(&data, "began"), began);
    let took = ["00:00:04.35", "-00:01:01", "00:00:00.3", "", "100:00:00"];
    assert_eq!(cells(&data, "took"), took);
    assert_eq!(told(&changes, "born"), [(What::Missing, "99", 1)]);
    assert_eq!(told(&changes, "began"), [(What::Missing, "98", 1)]);

    // Work from before this has the days that it was made with, also the wrong ones.
    let before = open_sav(&path).unwrap();
    let born = ["1965-03-26", "1990-03-25", "1582-10-15", "", "2001-01-31"];
    assert_eq!(cells(&before, "born"), born);
    assert_eq!(cells(&before, "month")[3], "");
    assert_eq!(cells(&before, "took")[0], "00:00:04.35");

    // Either way the new file has what stood in the old one, to the last digit.
    for data in [&data, &before] {
        let (_dir, new, said) = saved(data);
        assert_eq!(said, SpssSaved::default());
        let bytes = std::fs::read(&new).unwrap();
        for (name, shown, right) in &columns {
            assert_eq!(&seconds(&new, name), right, "{name}");
            // Once for what SPSS shows, and once for what it writes.
            let twice = [shown.to_le_bytes(), shown.to_le_bytes()].concat();
            assert!(bytes.windows(8).any(|w| w == twice), "{name}");
        }
        let (_, was) = ambers::read_sav(&path).unwrap();
        let (_, meta) = ambers::read_sav(&new).unwrap();
        let missing = |m: &ambers::SpssMetadata| format!("{:?}", m.variable_missing_values);
        assert_eq!(missing(&meta), missing(&was));
        assert_eq!(meta.variable_value_labels, was.variable_value_labels);
    }
}

#[test]
fn a_column_without_answers_keeps_its_codes_and_their_names() {
    let columns = vec![
        ("asked", numbers(&[Some(8.0), Some(9.0), None])),
        ("empty", numbers(&[None; 3])),
        ("n", numbers(&[Some(1.0), Some(2.0), Some(3.0)])),
    ];
    let mut meta = ambers::SpssMetadata::default();
    let missing = [8.0, 9.0].map(ambers::MissingSpec::Value);
    (meta.variable_missing_values).insert("asked".into(), missing.to_vec());
    let named = [(8.0, "Refused"), (9.0, "Not asked"), (1.5, "Low")];
    let named = named.map(|(v, t)| (ambers::Value::Numeric(v), t.to_string()));
    for name in ["asked", "empty"] {
        (meta.variable_value_labels).insert(name.into(), named.clone().into_iter().collect());
        (meta.variable_formats).insert(name.into(), "F5.1".into());
    }
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("empty.sav");
    spss(&path, columns, &[], meta);
    let (old, was) = ambers::read_sav(&path).unwrap();
    for data in [look(&path).0, open_sav(&path).unwrap()] {
        assert_eq!(cells(&data, "asked"), ["", "", ""]);
        let (_dir, new, said) = saved(&data);
        assert_eq!(said, SpssSaved::default());
        let (now, meta) = ambers::read_sav(&new).unwrap();
        for name in ["asked", "empty", "n"] {
            assert_eq!(texts(&now, name), texts(&old, name), "{name}");
            assert_eq!(meta.format(name), was.format(name), "{name}");
        }
        assert_eq!(meta.variable_value_labels, was.variable_value_labels);
        let missing = |m: &ambers::SpssMetadata| format!("{:?}", m.variable_missing_values);
        assert_eq!(missing(&meta), missing(&was));
    }
}

/// Texts with codes for "no answer", one of them wider than eight letters, and a name for the blank one.
fn answers_in_letters(path: &Path) {
    let columns = vec![
        (
            "town_of_birth",
            words(&["Alexandria", "XX", "", "Cairo", "NA"]),
        ),
        ("why", words(&["a", "X", "", "b", "X"])),
        ("n", numbers(&[1.0, 2.0, 3.0, 4.0, 5.0].map(Some))),
    ];
    let mut meta = ambers::SpssMetadata::default();
    let text = |t: &str| ambers::MissingSpec::StringValue(t.into());
    (meta.variable_missing_values).insert("town_of_birth".into(), vec![text("XX"), text("YY")]);
    (meta.variable_missing_values).insert("why".into(), vec![text("X")]);
    for (name, format) in [("town_of_birth", "A10"), ("why", "A1")] {
        (meta.variable_formats).insert(name.into(), format.into());
    }
    let named = [("", "Not asked"), ("a", "Alone"), ("X", "Refused")];
    let named = named.map(|(v, t)| (ambers::Value::String(v.into()), t.to_string()));
    (meta.variable_value_labels).insert("why".into(), named.into_iter().collect());
    spss(path, columns, &[], meta);
}

#[test]
fn codes_for_no_answer_stay_beside_texts_of_any_length() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("letters.sav");
    answers_in_letters(&path);
    let (data, changes) = look(&path);
    assert_eq!(
        cells(&data, "town_of_birth"),
        ["Alexandria", "", "", "Cairo", ""]
    );
    // An empty text has a name in this file. The code of somebody who refused has not become that.
    assert_eq!(cells(&data, "why"), ["Alone", "", "Not asked", "b", ""]);
    assert_eq!(told(&changes, "why"), [(What::Missing, "X", 2)]);
    let before = open_sav(&path).unwrap();
    assert_eq!(cells(&before, "why")[1], "Not asked");
    for data in [&data, &before] {
        let (_dir, new, said) = saved(data);
        assert_eq!(said, SpssSaved::default());
        let (now, meta) = ambers::read_sav(&new).unwrap();
        let towns = ["Alexandria", "XX", "", "Cairo", "NA"];
        assert_eq!(texts(&now, "town_of_birth"), towns);
        assert_eq!(texts(&now, "why"), ["a", "X", "", "b", "X"]);
        assert_eq!(meta.variable_missing_values["town_of_birth"].len(), 2);
        assert_eq!(meta.variable_missing_values["why"].len(), 1);
        // PSPP and the readers of R and Python look for the whole name of the column in this place.
        let mut record = [7, 22, 1, 4 + 13 + 1 + 4 + 16]
            .map(i32::to_le_bytes)
            .concat();
        record.extend(13i32.to_le_bytes());
        record.extend(b"town_of_birth\x02\x08\0\0\0XX      YY      ");
        let bytes = std::fs::read(&new).unwrap();
        let at = bytes
            .windows(8)
            .position(|w| w == [7, 0, 0, 0, 22, 0, 0, 0]);
        assert_eq!(bytes[at.unwrap()..][..record.len()], record);
    }
}

#[test]
fn an_old_arabic_code_that_grows_too_long_is_an_empty_cell_and_told() {
    // "غير مبين" has eight letters. It takes eight bytes in an old file and fifteen in a new one.
    let old = |text: &str| encoding_rs::WINDOWS_1256.encode(text).0.into_owned();
    let towns = ["AAAAAAAA", "BBBBBBBB", "AAAAAAAA", "", "CCCCCCCC"];
    let ages = [31.0, 25.0, 40.0].map(Some);
    let columns = vec![
        ("town", words(&towns)),
        ("age", numbers(&[&ages[..], &[None, Some(52.0)]].concat())),
    ];
    let mut meta = ambers::SpssMetadata::default();
    let missing = ["BBBBBBBB", "DD"].map(|t| ambers::MissingSpec::StringValue(t.into()));
    (meta.variable_missing_values).insert("town".into(), missing.to_vec());
    let named = [("AAAAAAAA", "EEEEEEEE")];
    let named = named.map(|(v, t)| (ambers::Value::String(v.into()), t.to_string()));
    (meta.variable_value_labels).insert("town".into(), named.into_iter().collect());
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("old.sav");
    spss(&path, columns, &[], meta);
    let mut bytes = std::fs::read(&path).unwrap();
    for (mark, text) in [
        ("AAAAAAAA", "القاهره"),
        ("BBBBBBBB", "غير مبين"),
        ("CCCCCCCC", "الجيزة"),
        ("EEEEEEEE", "العاصمه"),
    ] {
        let mut text = old(text);
        text.resize(8, b' ');
        bytes = replaced(&bytes, mark.as_bytes(), &text);
    }
    // The letters that the file says it has: Western ones.
    bytes = replaced(&bytes, b"UTF-8", b"ascii");
    std::fs::write(&path, bytes).unwrap();

    let (data, _) = look(&path);
    assert!(data.summary.reading.unwrap().arabic_letters);
    assert_eq!(cells(&data, "town"), ["العاصمه", "", "العاصمه", "الجيزة"]);
    let (_dir, new, said) = saved(&data);
    // The row without an answer is left out, and the others keep what is theirs.
    assert_eq!(cells(&data, "age"), ["31", "25", "40", "52"]);
    // Its declaration has no room in the new file, and without one it would count as an answer.
    assert_eq!(said.missing, ["town"]);
    let (now, meta) = ambers::read_sav(&new).unwrap();
    assert_eq!(texts(&now, "town"), ["القاهره", "", "القاهره", "الجيزة"]);
    assert_eq!(meta.variable_missing_values["town"].len(), 1);
    let labels = meta.value_labels("town").unwrap();
    assert_eq!(labels.values().collect::<Vec<_>>(), ["العاصمه"]);
}

#[test]
fn two_people_in_a_row_keep_their_own_codes() {
    let columns = vec![
        ("family", numbers(&[1.0, 1.0, 2.0, 2.0, 3.0, 3.0].map(Some))),
        ("who", words(&["h", "w", "h", "w", "h", "w"])),
        (
            "age",
            numbers(&[40.0, 98.0, 99.0, 38.0, 99.0, 99.0].map(Some)),
        ),
        (
            "born",
            numbers(&[
                Some(day(1980, 1, 1) + 5.0),
                Some(97.0),
                None,
                Some(day(1981, 2, 3)),
                Some(97.0),
                Some(98.0),
            ]),
        ),
        ("town", words(&["Cairo", "X", "Y", "Giza", "X", "Y"])),
        ("w", numbers(&[1.5, 1.5, 0.5, 0.5, 1.0, 1.0].map(Some))),
    ];
    let mut meta = ambers::SpssMetadata::default();
    let missing = |codes: [f64; 2]| codes.map(ambers::MissingSpec::Value).to_vec();
    (meta.variable_missing_values).insert("age".into(), missing([98.0, 99.0]));
    (meta.variable_missing_values).insert("born".into(), missing([97.0, 98.0]));
    let texts_missing = ["X", "Y"].map(|t| ambers::MissingSpec::StringValue(t.into()));
    (meta.variable_missing_values).insert("town".into(), texts_missing.to_vec());
    meta.weight_variable = Some("w".into());
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("couples.sav");
    spss(&path, columns, &[("born", DATE11)], meta);
    let (data, _) = look(&path);
    assert_eq!(data.summary.weighted_by.as_deref(), Some("w"));
    let how = json!({ "joined": { "unit": "V1", "role": "V2", "first": "h", "second": "w" } });
    let data = prepared(data, how);
    let (_dir, new, said) = saved(&data);
    // SPSS counted families by the weight of each person before. No column is that weight now.
    assert_eq!(
        (said.weighted_by, said.weight_left.as_deref()),
        (None, Some("w"))
    );
    let (now, meta) = ambers::read_sav(&new).unwrap();
    let place = |key: &str| {
        let columns = &data.summary.columns;
        columns.iter().position(|c| c.key == key).unwrap()
    };
    let name = |key: &str| meta.variable_names[place(key)].clone();
    assert_eq!(texts(&now, &name("V3a")), ["40.0", "99.0", "99.0"]);
    assert_eq!(texts(&now, &name("V3b")), ["98.0", "38.0", "99.0"]);
    assert_eq!(texts(&now, &name("V5a")), ["Cairo", "Y", "X"]);
    assert_eq!(texts(&now, &name("V5b")), ["X", "Giza", "Y"]);
    let first = [Some(day(1980, 1, 1) + 5.0), None, Some(97.0)];
    assert_eq!(seconds(&new, &name("V4a")), first);
    let second = [Some(97.0), Some(day(1981, 2, 3)), Some(98.0)];
    assert_eq!(seconds(&new, &name("V4b")), second);
    for key in ["V3a", "V3b", "V4a", "V4b", "V5a", "V5b"] {
        assert_eq!(meta.variable_missing_values[&name(key)].len(), 2, "{key}");
    }
}

#[test]
fn a_table_on_its_side_says_what_changed_too() {
    use rust_xlsxwriter::{ExcelDateTime, Format, Workbook};
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("side.xlsx");
    let mut book = Workbook::new();
    let sheet = book.add_worksheet();
    let plain = Format::new();
    let time = Format::new().set_num_format("[h]:mm:ss");
    sheet.merge_range(0, 1, 0, 6, "My study", &plain).unwrap();
    let rows = [
        ["", "Question", "P1", "P2", "P3", "P4"],
        ["", "Your town", "Cairo", "", "", "Giza"],
        ["", "Your code", "001", "002", "003", "NA"],
    ];
    for (r, row) in (1..).zip(&rows) {
        for (c, text) in (0..).zip(row).filter(|(_, t)| !t.is_empty()) {
            sheet.write_string(r, c, *text).unwrap();
        }
    }
    sheet.merge_range(2, 2, 2, 4, "Cairo", &plain).unwrap();
    sheet.write_string(4, 1, "Time taken").unwrap();
    for c in 2..6 {
        let took = ExcelDateTime::from_hms(12, 0, 0).unwrap();
        sheet
            .write_datetime_with_format(4, c, &took, &time)
            .unwrap();
    }
    book.save(&path).unwrap();
    let mut how = new().unwrap();
    how.turned = true;
    let data = look_at_table_file(&path, None, None, Some(how)).unwrap().0;
    let changes = &data.summary.changes;
    assert_eq!(cells(&data, "Your town"), ["Cairo", "", "", "Giza"]);
    assert_eq!(told(changes, "Your town"), [(What::Merged, "C3:E3", 2)]);
    let code = [(What::Codes, "001", 3), (What::Empty, "NA", 1)];
    assert_eq!(told(changes, "Your code"), code);
    assert_eq!(told(changes, "Time taken"), [(What::Days, "12:00:00", 4)]);
    assert_eq!(changes.len(), 4);
}

#[test]
fn numbers_that_another_program_shortened_are_told() {
    let told_of = |text: &str| csv(&format!("n,m\n{text},1\n12,2\n7,3\n")).0 .1;
    for text in [
        "2.98E+13",
        "2.98010112345679E+017",
        "2.98010112345679e+17",
        "-2.98010112345679E+17",
        "1.7841400000000124e+16",
    ] {
        let changes = told_of(text);
        assert_eq!(told(&changes, "n"), [(What::Shortened, text, 1)]);
    }
    // R and Python write every digit that a number has, and these have no more.
    for text in ["1e+10", "2.5e+20", "1.5E-05", "4.111111111111117e+15"] {
        assert_eq!(told_of(text), [], "{text}");
    }
    // "1E2" can be a room. Among numbers it is one of them.
    let changes = told_of("1E2");
    assert_eq!(told(&changes, "n"), [(What::Numbers, "1E2 = 100", 1)]);
}

#[test]
fn what_excel_cannot_hold_is_told_and_empty_cells_are_not() {
    use rust_xlsxwriter::{Format, Workbook};
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("answers.xlsx");
    let mut book = Workbook::new();
    let sheet = book.add_worksheet();
    let names = ["card", "whole", "large", "city", "city", "none"];
    for (c, name) in (0..).zip(names) {
        sheet.write_string(0, c, name).unwrap();
    }
    for r in 1..5 {
        let more = f64::from(r);
        // Excel writes zeros after the fifteenth digit. Sixteen digits still fit, and 2.5E+20 has two.
        let card: f64 = format!("29801011234567{r}000").parse().unwrap();
        sheet.write_number(r, 0, card).unwrap();
        // One of these ends in a zero, and it is a digit like the others.
        let whole = 4_111_111_111_111_117.0 + more;
        sheet.write_number(r, 1, whole).unwrap();
        sheet.write_number(r, 2, 2.5e20 * more).unwrap();
        // Sixteen digits that Excel cut, with one that a person typed again as text.
        let typed: f64 = format!("31740512345600{r}0").parse().unwrap();
        match r {
            4 => sheet.write_string(r, 11, "3174051234560037").unwrap(),
            _ => sheet.write_number(r, 11, typed).unwrap(),
        };
    }
    sheet.write_string(0, 11, "typed").unwrap();
    // A mean below the people can have more digits, and says nothing of theirs.
    sheet.write_string(5, 0, "Mean").unwrap();
    sheet.write_number(5, 11, 3_174_051_234_561_283.5).unwrap();
    let plain = Format::new();
    sheet.merge_range(1, 3, 4, 3, "Cairo", &plain).unwrap();
    sheet.merge_range(1, 4, 2, 4, "Giza", &plain).unwrap();
    // Merged and empty: beside the table, and in a column of it.
    sheet.merge_range(1, 5, 4, 5, "", &plain).unwrap();
    sheet.merge_range(1, 7, 4, 9, "", &plain).unwrap();
    book.save(&path).unwrap();
    let (_, changes) = look(&path);
    let digits = (What::Digits, "298010112345671000", 4);
    assert_eq!(told(&changes, "card"), [digits]);
    let digits = (What::Digits, "3174051234560010", 3);
    assert_eq!(told(&changes, "typed"), [digits]);
    // Of two columns with one name each has its own.
    assert_eq!(told(&changes, "city"), [(What::Merged, "D2:D5", 3)]);
    assert_eq!(told(&changes, "city (2)"), [(What::Merged, "E2:E3", 1)]);
    assert_eq!(changes.len(), 4);
}

/// Four columns of codes in letters: numbers, names that are numbers, codes with a space before them, and two
/// codes with one name.
fn codes_in_letters(path: &Path) {
    let columns = vec![
        ("ans", words(&["1", "2", "3", "9", "2"])),
        ("year", words(&["a", "b", "a", "c", "b"])),
        ("rank", words(&[" 1", "1", " 2", "2", "10"])),
        ("area", words(&["N", "S", "E", "N", "S"])),
    ];
    let mut meta = ambers::SpssMetadata::default();
    let named = [
        ("ans", vec![("9", "Refused")]),
        ("year", vec![("a", "2019"), ("b", "2020"), ("c", "2021")]),
        ("rank", vec![(" 1", "One"), ("1", "Uno"), (" 2", "Two")]),
        ("area", vec![("N", "Other"), ("S", "Other"), ("E", "East")]),
    ];
    for (column, names) in named {
        meta.variable_formats.insert(column.into(), "A2".into());
        let names = names.into_iter();
        let names = names.map(|(v, t)| (ambers::Value::String(v.into()), t.to_string()));
        (meta.variable_value_labels).insert(column.into(), names.collect());
    }
    let refused = vec![ambers::MissingSpec::StringValue("9".into())];
    (meta.variable_missing_values).insert("ans".into(), refused);
    spss(path, columns, &[], meta);
}

#[test]
fn names_of_codes_in_letters_come_back() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("codes.sav");
    codes_in_letters(&path);
    let (data, changes) = look(&path);
    assert_eq!(
        values(&data, "ans")[..4],
        [Some(1.0), Some(2.0), Some(3.0), None]
    );
    // These are answers with a name. The person can still say that they are numbers.
    assert_eq!(
        cells(&data, "year"),
        ["2019", "2020", "2019", "2021", "2020"]
    );
    assert_eq!(about(&data, "year").kind, ColumnKind::Text);
    assert!(about(&data, "year").codes.is_some());
    assert_eq!(told(&changes, "year"), []);
    assert_eq!(cells(&data, "rank"), ["One", "Uno", "Two", "2", "10"]);

    let (_dir, new, said) = saved(&data);
    assert_eq!(said, SpssSaved::default());
    let (old, was) = ambers::read_sav(&path).unwrap();
    let (now, meta) = ambers::read_sav(&new).unwrap();
    let text = |b: &RecordBatch, name: &str| b.column_by_name(name).unwrap().to_data();
    for name in ["year", "rank", "area"] {
        assert_eq!(text(&now, name), text(&old, name), "{name}");
        assert_eq!(meta.value_labels(name), was.value_labels(name), "{name}");
    }
    let refused = meta.value_labels("ans").unwrap();
    assert_eq!(refused[&ambers::Value::Numeric(9.0)], "Refused");
}

#[test]
fn names_that_do_not_come_back_are_told() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("codes.sav");
    codes_in_letters(&path);
    // As earlier versions read it.
    let data = open_sav(&path).unwrap();
    let changes = &data.summary.changes;
    assert_eq!(told(changes, "area"), [(What::OneAnswer, "Other", 4)]);
    let (_dir, _, said) = saved(&data);
    assert_eq!(said.left, ["ans", "year", "rank", "area"]);
    assert_eq!(said.missing, [""; 0]);

    // The same when the person mended the answers, whatever SPSS has room for.
    let (data, _) = look(&kept("study.sav"));
    let key = about(&data, "region").key.clone();
    let mend = json!({ "type": "same", "column": key, "texts": ["East", "West"], "to": "East" });
    let data = prepared(data, json!({ "mends": [mend] }));
    let (_dir, _, said) = saved(&data);
    assert_eq!((said.left, said.missing), (vec!["region".into()], vec![]));
}

/// An SPSS file with this column, opened, and the column in the file that is saved again.
fn there_and_back(
    cells: &[&str],
    names: &[(&str, &str)],
    missing: &str,
) -> (Dataset, Vec<Change>, Vec<String>, SpssSaved) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("codes.sav");
    let mut meta = ambers::SpssMetadata::default();
    meta.variable_formats.insert("q".into(), "A6".into());
    let names = names.iter();
    let names = names.map(|(v, t)| (ambers::Value::String((*v).into()), t.to_string()));
    (meta.variable_value_labels).insert("q".into(), names.collect());
    let missing = vec![ambers::MissingSpec::StringValue(missing.into())];
    meta.variable_missing_values.insert("q".into(), missing);
    let person: Vec<_> = (1..)
        .map(|n| Some(f64::from(n)))
        .take(cells.len())
        .collect();
    let columns = vec![("person", numbers(&person)), ("q", words(cells))];
    spss(&path, columns, &[], meta);
    let (data, changes) = look(&path);
    let (_dir, new, said) = saved(&data);
    let (now, _) = ambers::read_sav(&new).unwrap();
    let column = now.column_by_name("q").unwrap();
    let back = match column.as_primitive_opt::<Float64Type>() {
        Some(numbers) => numbers.iter().map(|n| n.unwrap().to_string()).collect(),
        None => texts(&now, "q"),
    };
    (data, changes, back, said)
}

#[test]
fn a_space_before_a_code_changes_no_answer() {
    // Codes that stand at the right, with one for "no answer" among them.
    let cells_of_file = [" 1", " 2", " 9", " 3", " 9", "10"];
    let (data, _, back, said) = there_and_back(&cells_of_file, &[], " 9");
    assert_eq!(about(&data, "q").kind, ColumnKind::Numeric);
    assert_eq!(values(&data, "q")[2..4], [None, Some(3.0)]);
    assert_eq!(back, ["1", "2", "9", "3", "9", "10"]);
    assert_eq!(said, SpssSaved::default());

    // SPSS counts 9 as an answer when only " 9" is none, and the other way round.
    for (here, missing) in [("9", " 9"), (" 9", "9"), ("9", "09"), ("٩", "9")] {
        let (data, _, back, said) = there_and_back(&["1", here, "3"], &[], missing);
        assert_eq!(cells(&data, "q"), ["1", here, "3"], "{missing:?}");
        assert_eq!(about(&data, "q").kind, ColumnKind::Text, "{missing:?}");
        assert_eq!(back, ["1", here, "3"], "{missing:?}");
        assert_eq!(said, SpssSaved::default());
    }

    // A person who wrote the name of an answer did not choose its code.
    let names = [("C", "Cairo"), ("A", "Aswan")];
    let (data, changes, back, _) = there_and_back(&["C", " Cairo", "A", " Giza"], &names, "X");
    assert_eq!(cells(&data, "q"), ["Cairo (C)", "Cairo", "Aswan", "Giza"]);
    assert_eq!(told(&changes, "q"), [(What::SameName, "Cairo (C)", 1)]);
    assert_eq!(back, ["C", "Cairo", "A", "Giza"]);

    // Not even when the name that the app would give is taken.
    let names = [("N", "Other"), ("S", "Other"), ("X", "Other (N)")];
    let (data, _, back, _) = there_and_back(&["N", "S", "X"], &names, "Y");
    let shown = ["Other (N) (N)", "Other (S)", "Other (N) (X)"];
    assert_eq!(cells(&data, "q"), shown);
    assert_eq!(back, ["N", "S", "X"]);
}

#[test]
fn two_codes_that_would_be_one_number_stay_codes() {
    let names = [("09", "Refused")];
    let (data, _, back, said) = there_and_back(&["1", "9", "09", "2"], &names, "09");
    assert_eq!(cells(&data, "q"), ["1", "9", "", "2"]);
    assert_eq!(back, ["1", "9", "09", "2"]);
    assert_eq!(said, SpssSaved::default());
    // The person can say that they are numbers. Then 9 is an answer here and none in the new file.
    let (data, ..) = there_and_back(&["1", "9", "09", "2"], &[], "09");
    let key = about(&data, "q").key.clone();
    let mend = json!({ "type": "numbers", "column": key, "answers": [] });
    let data = prepared(data, json!({ "mends": [mend] }));
    assert_eq!(values(&data, "q")[1], Some(9.0));
    assert_eq!(saved(&data).2.left, ["q"]);
    // Without such a pair a name stays with its code.
    let (data, _, back, _) = there_and_back(&["1", "7", "09", "2"], &names, "X");
    assert_eq!(cells(&data, "q"), ["1", "7", "Refused", "2"]);
    assert_eq!(back, ["1", "7", "09", "2"]);
}

#[test]
fn an_empty_text_that_is_declared_as_missing_is_no_answer() {
    let names = [("", "Not asked"), ("1", "Yes")];
    let (data, _, back, said) = there_and_back(&["1", "", "2", ""], &names, "");
    assert_eq!(cells(&data, "q"), ["Yes", "", "2", ""]);
    assert_eq!(back, ["1", "", "2", ""]);
    assert_eq!(said, SpssSaved::default());
    // Not declared, it is one.
    let (data, ..) = there_and_back(&["1", "", "2", ""], &names, "X");
    assert_eq!(cells(&data, "q"), ["Yes", "Not asked", "2", "Not asked"]);
}

#[test]
fn a_midnight_of_libreoffice_is_the_day_that_begins() {
    let content = |cells: &[&str]| -> String {
        let rows = cells.iter().map(|iso| {
            let kind = r#"office:value-type="date""#;
            format!(r#"<table:table-row><table:table-cell {kind} office:date-value="{iso}"><text:p>x</text:p></table:table-cell></table:table-row>"#)
        });
        let head = r#"<table:table-row><table:table-cell office:value-type="string"><text:p>when</text:p></table:table-cell></table:table-row>"#;
        let office = "urn:oasis:names:tc:opendocument:xmlns";
        format!(
            r#"<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="{office}:office:1.0" xmlns:table="{office}:table:1.0" xmlns:text="{office}:text:1.0"><office:body><office:spreadsheet><table:table table:name="A">{head}{}</table:table></office:spreadsheet></office:body></office:document-content>"#,
            rows.collect::<String>()
        )
    };
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("series.ods");
    let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
    let plain = zip::write::SimpleFileOptions::default();
    zip.start_file("mimetype", plain).unwrap();
    let kind = b"application/vnd.oasis.opendocument.spreadsheet";
    zip.write_all(kind).unwrap();
    zip.start_file("META-INF/manifest.xml", plain).unwrap();
    zip.write_all(br#"<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>"#)
        .unwrap();
    zip.start_file("content.xml", plain).unwrap();
    let times = [
        "2024-02-28T23:00:00",
        "2024-02-28T23:59:59.999999623",
        "2024-02-29T23:59:59.999999623",
        "2024-12-31T23:59:59.9994",
    ];
    zip.write_all(content(&times).as_bytes()).unwrap();
    zip.finish().unwrap();
    let (data, _) = look(&path);
    let shown = [
        "2024-02-28 23:00:00",
        "2024-02-29",
        "2024-03-01",
        "2024-12-31 23:59:59.999",
    ];
    assert_eq!(cells(&data, "when"), shown);
}

#[test]
fn a_weight_of_one_for_everybody_is_no_weight() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("weight.sav");
    let columns = vec![
        ("w", numbers(&[Some(1.0); 3])),
        ("age", numbers(&[31.0, 25.0, 40.0].map(Some))),
    ];
    let meta = ambers::SpssMetadata {
        weight_variable: Some("w".into()),
        ..Default::default()
    };
    spss(&path, columns, &[], meta);
    let (_dir, new, said) = saved(&look(&path).0);
    assert_eq!(said, SpssSaved::default());
    let (_, meta) = ambers::read_sav(&new).unwrap();
    assert_eq!(meta.weight_variable.as_deref(), Some("w"));
}

#[test]
fn a_time_without_seconds_is_one_for_spss() {
    let text = "when,day\n2024-03-25 10:30,2024-03-25\n2024-03-26 09:05,2024-03-26\n";
    let ((data, _), _) = csv(text);
    let (_dir, path, _) = saved(&data);
    let (_, meta) = ambers::read_sav(&path).unwrap();
    assert_eq!(meta.format("when"), Some("DATETIME17"));
    assert_eq!(cells(&look(&path).0, "when")[1], "2024-03-26 09:05:00");
}

/// A cell that the file declares as no answer is empty here, so the column says which codes these were.
#[test]
fn a_column_says_what_its_file_declares_as_no_answer() {
    let dir = tempfile::tempdir().unwrap();
    let told = |data: &Dataset, name: &str| json!(about(data, name).no_answer);
    let path = dir.path().join("numbers.sav");
    let ages = numbers(&[Some(31.0), Some(99.0), Some(98.5), Some(27.0)]);
    let columns = vec![
        ("age", ages.clone()),
        ("low", ages.clone()),
        ("high", ages.clone()),
        ("none", ages),
        ("as_text", words(&["1", "2", "9", "1"])),
        ("letters", words(&["1", "2", "NaN", "1"])),
    ];
    let mut meta = ambers::SpssMetadata::default();
    let [lowest, highest] = [
        ambers::constants::LOWEST_BITS,
        ambers::constants::HIGHEST_BITS,
    ];
    let range = |lo: f64, hi: f64| ambers::MissingSpec::Range { lo, hi };
    let one = ambers::MissingSpec::Value;
    let declared = [
        ("age", vec![range(97.0, 98.5), one(99.0)]),
        ("low", vec![range(f64::from_bits(lowest), 20.0)]),
        ("high", vec![range(97.0, f64::from_bits(highest))]),
        (
            "as_text",
            vec![ambers::MissingSpec::StringValue("9".into())],
        ),
        (
            "letters",
            ["NaN", "inf"]
                .map(|t| ambers::MissingSpec::StringValue(t.into()))
                .to_vec(),
        ),
        ("none", vec![one(f64::NAN)]),
    ];
    (meta.variable_missing_values).extend(declared.map(|(name, specs)| (name.into(), specs)));
    (meta.variable_formats).insert("as_text".into(), "A1".into());
    (meta.variable_formats).insert("letters".into(), "A3".into());
    spss(&path, columns, &[], meta);
    let (data, _) = look(&path);
    let both = json!([{ "from": "97", "to": "98.5" }, 99.0]);
    assert_eq!(told(&data, "age"), both);
    assert_eq!(told(&data, "low"), json!([{ "from": null, "to": "20" }]));
    assert_eq!(told(&data, "high"), json!([{ "from": "97", "to": null }]));
    assert_eq!(told(&data, "none"), json!([]));
    assert_eq!(told(&data, "as_text"), json!([9.0]));
    // These read like numbers, and the page could not be told of such ones.
    let letters = json!([{ "text": "NaN", "name": null }, { "text": "inf", "name": null }]);
    assert_eq!(about(&data, "letters").kind, ColumnKind::Numeric);
    assert_eq!(told(&data, "letters"), letters);
    // The file that is saved from it says the same.
    let again = dir.path().join("again.sav");
    save(&data, &again).unwrap();
    let (data, _) = look(&again);
    assert_eq!(told(&data, "age"), both);
    assert_eq!(told(&data, "as_text"), json!([9.0]));

    let path = dir.path().join("letters.sav");
    answers_in_letters(&path);
    let (data, _) = look(&path);
    let refused = json!([{ "text": "X", "name": "Refused" }]);
    assert_eq!(told(&data, "why"), refused);
    let two = json!([{ "text": "XX", "name": null }, { "text": "YY", "name": null }]);
    assert_eq!(told(&data, "town_of_birth"), two);

    let path = dir.path().join("times.sav");
    times(&path);
    let refused = json!([{ "text": "99", "name": "Refused" }]);
    assert_eq!(told(&look(&path).0, "born"), refused);
    // Earlier versions counted such days as answers, and work from then still does.
    assert_eq!(told(&open_sav(&path).unwrap(), "born"), json!([]));
}
