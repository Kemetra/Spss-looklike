//! Files as people really have them: titles above the names, no names, another ending, packed in a zip.

use std::io::Write;
use thesis_studio_core::dataset::{load_table_file, look_at_table_file, ColumnKind, Dataset};
use thesis_studio_core::error::{CoreError, CoreResult};
use thesis_studio_core::table_file::{Noticed, Reading};

/// The folder goes with it.
struct File(#[allow(dead_code)] tempfile::TempDir, std::path::PathBuf);

fn file(name: &str, bytes: impl AsRef<[u8]>) -> File {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(name);
    std::fs::write(&path, bytes).unwrap();
    File(dir, path)
}

fn look(file: &File) -> (Dataset, Noticed) {
    look_at_table_file(&file.1, None, None, NEW).unwrap()
}

fn open(file: &File, reading: Option<Reading>) -> Dataset {
    load_table_file(&file.1, None, None, reading).unwrap()
}

fn from_row(header: usize) -> Option<Reading> {
    Some(Reading {
        header: Some(header),
        ..Reading::default()
    })
}

/// A file that the person has just chosen.
const NEW: Option<Reading> = Some(Reading {
    header: None,
    decimal_comma: false,
    propose: true,
});

fn names(data: &Dataset) -> Vec<&str> {
    let columns = data.summary.columns.iter();
    columns.map(|c| c.name.as_str()).collect()
}

fn error<T>(result: CoreResult<T>) -> String {
    match result.err().expect("expected an error") {
        CoreError::Data { code, .. } => code,
        other => panic!("not a data error: {other}"),
    }
}

fn refused(name: &str, bytes: impl AsRef<[u8]>) -> String {
    error(load_table_file(&file(name, bytes).1, None, None, None))
}

fn sheet(rows: &[&[&str]]) -> Vec<u8> {
    let mut book = rust_xlsxwriter::Workbook::new();
    let sheet = book.add_worksheet();
    for (r, row) in rows.iter().enumerate() {
        for (c, cell) in row.iter().enumerate().filter(|(_, c)| !c.is_empty()) {
            match cell.parse::<f64>() {
                Ok(n) => sheet.write_number(r as u32, c as u16, n).unwrap(),
                Err(_) => sheet.write_string(r as u32, c as u16, *cell).unwrap(),
            };
        }
    }
    book.add_worksheet().set_name("Empty").unwrap();
    book.save_to_buffer().unwrap()
}

fn zip(files: &[(&str, &[u8])]) -> Vec<u8> {
    let mut out = zip::ZipWriter::new(std::io::Cursor::new(vec![]));
    for (name, bytes) in files {
        let plain = zip::write::SimpleFileOptions::default();
        out.start_file(*name, plain).unwrap();
        out.write_all(bytes).unwrap();
    }
    out.finish().unwrap().into_inner()
}

const PEOPLE: &str =
    "العمر,النوع,الدرجة,القسم\n25,ذكر,3,مالي\n31,أنثى,4,إداري\n42,ذكر,5,مالي\n28,أنثى,2,فني\n";

#[test]
fn titles_above_the_table_are_not_the_names_of_its_columns() {
    let book = file(
        "a.xlsx",
        sheet(&[
            &["جامعة النيل - كلية التربية"],
            &["نتائج استبيان المعلمين", "", "", "2026"],
            &[],
            &["العمر", "النوع", "الدرجة", "سنوات الخبرة"],
            &["25", "ذكر", "3", "2"],
            &["31", "أنثى", "4", "7"],
            &["42", "ذكر", "5", "11"],
        ]),
    );
    let (data, noticed) = look(&book);
    assert_eq!(names(&data), ["العمر", "النوع", "الدرجة", "سنوات الخبرة"]);
    assert_eq!(data.summary.rows, 3);
    assert_eq!(data.row_numbers, [5, 6, 7]);
    assert_eq!(data.summary.reading, from_row(4));
    assert_eq!(noticed.names_row, Some(4));
    // The empty row is not one that the names could be in.
    let numbers: Vec<usize> = noticed.top.iter().map(|r| r.number).collect();
    assert_eq!(numbers, [1, 2, 4, 5, 6, 7]);
    assert_eq!(
        noticed.top[2].cells,
        ["العمر", "النوع", "الدرجة", "سنوات الخبرة"]
    );

    // Opened again with what was kept, it is the same. Without it, it is read as before.
    let again = open(&book, data.summary.reading);
    assert_eq!(again.summary.preview, data.summary.preview);
    let old = open(&book, None);
    assert_eq!(names(&old)[0], "جامعة النيل - كلية التربية");
    assert_eq!((old.summary.rows, old.summary.reading), (5, None));
    // The person can say that the first row is right after all.
    let first = look_at_table_file(&book.1, None, None, from_row(1))
        .unwrap()
        .0;
    assert_eq!(first.summary.preview, old.summary.preview);
    assert_eq!(first.summary.reading, None);
}

#[test]
fn headings_of_groups_above_the_names_are_left_out() {
    let text = "البيانات,,,المحور الأول,,\nالعمر,النوع,القسم,س1,س2,س3\n25,ذكر,مالي,1,2,3\n31,أنثى,فني,4,5,4\n40,ذكر,مالي,3,3,1\n";
    let (data, noticed) = look(&file("a.csv", text));
    assert_eq!(names(&data), ["العمر", "النوع", "القسم", "س1", "س2", "س3"]);
    assert_eq!((data.summary.rows, noticed.names_row), (3, Some(2)));
}

#[test]
fn an_ordinary_file_is_read_as_it_always_was() {
    let mut files = vec![
        file("a.csv", PEOPLE),
        // Few names over wide answers: the second row is a person, not the names.
        file("b.csv", "الاسم,,,,\nمنى,موافق,محايد,موافق,ذكر\nعلي,موافق,موافق,محايد,ذكر\nهدى,محايد,موافق,موافق,أنثى\n"),
        file("c.csv", "العمر,الدرجة\n25,3\n31,4\n"),
        // Questions named by their numbers, and years.
        file("d.csv", "1,2,3,4\n5,4,3,2\n1,2,3,4\n"),
        file("e.csv", "2019,2020,2021\n12,14,15\n9,8,10\n"),
        file("f.xlsx", sheet(&[&["a", "b", "c"], &["1", "2", "3"], &["", "", "3"]])),
    ];
    for file in files.drain(..) {
        let (seen, noticed) = look(&file);
        let old = open(&file, None);
        assert_eq!(names(&seen), names(&old), "{:?}", file.1);
        assert_eq!(seen.summary.preview, old.summary.preview);
        assert_eq!(seen.summary.reading, None);
        assert!(!noticed.starts_with_person, "{:?}", file.1);
        assert_eq!(noticed.with_comma, None);
        assert_eq!(noticed.total_row, None);
    }
}

#[test]
fn a_file_without_names_keeps_its_first_person_when_the_person_says_so() {
    let text = PEOPLE.split_once('\n').unwrap().1;
    let people = file("a.csv", text);
    let (data, noticed) = look(&people);
    // Only pointed out: the app does not decide it.
    assert!(noticed.starts_with_person);
    assert_eq!(data.summary.rows, 3);
    let (all, noticed) = look_at_table_file(&people.1, None, None, from_row(0)).unwrap();
    assert_eq!(names(&all), ["(1)", "(2)", "(3)", "(4)"]);
    assert_eq!((all.summary.rows, all.row_numbers[0]), (4, 1));
    assert_eq!(
        (noticed.names_row, noticed.starts_with_person),
        (Some(0), false)
    );
    assert_eq!(open(&people, all.summary.reading).summary.rows, 4);
}

#[test]
fn the_rows_that_qualtrics_adds_are_not_people() {
    let text = "Q1,Q2,Q3\nالعمر,النوع,الدرجة\n\"{\"\"ImportId\"\":\"\"QID1\"\"}\",\"{\"\"ImportId\"\":\"\"QID2\"\"}\",\"{\"\"ImportId\"\":\"\"QID3\"\"}\"\n25,ذكر,3\n31,أنثى,4\n";
    let file = file("a.csv", text);
    let (data, _) = look(&file);
    assert_eq!(names(&data), ["العمر", "النوع", "الدرجة"]);
    assert_eq!((data.summary.rows, data.row_numbers[0]), (2, 4));
    assert_eq!(data.summary.columns[0].kind, ColumnKind::Numeric);
    assert_eq!(open(&file, data.summary.reading).summary.rows, 2);
}

#[test]
fn numbers_with_a_comma_are_read_only_after_the_person_agrees() {
    let book = file(
        "a.xlsx",
        sheet(&[
            &["الاسم", "المعدل", "السكان", "اختيارات"],
            &["منى", "60,5", "1,234", "1,2,3"],
            &["علي", "71،25", "5,000", "2,3"],
            &["هدى", "80", "7,120", "1"],
        ]),
    );
    let (data, noticed) = look(&book);
    assert_eq!(data.summary.columns[1].kind, ColumnKind::Text);
    // Three digits after each comma: these are thousands, and the person is told how one was read.
    let people = [Some(1234.0), Some(5000.0), Some(7120.0)];
    assert_eq!(data.columns[2].values, people);
    let told = data.summary.columns[2].doubtful_number.as_ref().unwrap();
    assert_eq!((told.text.as_str(), told.value), ("1,234", 1234.0));
    let found = noticed.with_comma.unwrap();
    assert_eq!(
        (found.column.as_str(), found.example.as_str()),
        ("المعدل", "60,5")
    );
    let agreed = Some(Reading {
        header: None,
        decimal_comma: true,
        propose: false,
    });
    let data = open(&book, agreed);
    assert_eq!(
        data.columns[1].values,
        [Some(60.5), Some(71.25), Some(80.0)]
    );
    assert_eq!(data.summary.reading, agreed);
    // The people of a town do not become a thousand times fewer.
    assert_eq!(data.columns[2].values, people);
    // Two answers of one person are not a number.
    assert_eq!(data.summary.columns[3].kind, ColumnKind::Text);
    // A comma that parts the thousands proves nothing.
    let (_, noticed) = look(&file(
        "b.csv",
        "الاسم,السكان\nمنى,\"1,234\"\nعلي,\"5,000\"\n",
    ));
    assert_eq!(noticed.with_comma, None);
}

#[test]
fn a_last_row_that_adds_the_others_up_is_pointed_out() {
    let (data, noticed) = look(&file("a.csv", format!("{PEOPLE}المتوسط,,3.5,\n")));
    assert_eq!((data.summary.rows, noticed.total_row), (5, Some(6)));
}

#[test]
fn the_contents_say_what_a_file_is_and_not_its_name() {
    let book = sheet(&[&["a", "b"], &["1", "2"], &["3", "4"]]);
    let data = open(&file("a.csv", &book), None);
    assert_eq!((names(&data), data.summary.rows), (vec!["a", "b"], 2));
    assert_eq!(data.summary.sheets.len(), 2);
    let data = open(&file("a.xls", PEOPLE), None);
    assert_eq!(
        (data.summary.rows, data.summary.encoding.as_deref()),
        (4, Some("UTF-8"))
    );

    // Google Forms gives a zip with one CSV file in it.
    let packed = zip(&[
        ("استبيان.csv/", b""),
        ("استبيان.csv", PEOPLE.as_bytes()),
        ("__MACOSX/._a.csv", b"x"),
    ]);
    let data = open(&file("a.csv.zip", packed), None);
    assert_eq!(
        (data.summary.rows, data.summary.file_name.as_str()),
        (4, "a.csv.zip")
    );
    let data = open(&file("b.zip", zip(&[("in/all.xlsx", &book)])), None);
    assert_eq!(data.summary.rows, 2);
    // Other files often lie beside the answers.
    for beside in ["readme.txt", "questions.xlsx"] {
        let packed = zip(&[(beside, b"x"), ("answers.csv", PEOPLE.as_bytes())]);
        assert_eq!(open(&file("c.zip", packed), None).summary.rows, 4);
    }
}

#[test]
fn letters_of_two_bytes_need_no_mark() {
    let text = "الاسم,العمر\r\nمنى,31\r\nعلي,25\r\n";
    let little: Vec<u8> = text.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let big: Vec<u8> = text.encode_utf16().flat_map(u16::to_be_bytes).collect();
    for (bytes, encoding) in [(&little, "UTF-16LE"), (&big, "UTF-16BE")] {
        let data = open(&file("a.csv", bytes), None);
        assert_eq!(names(&data), ["الاسم", "العمر"]);
        assert_eq!(data.columns[1].values, [Some(31.0), Some(25.0)]);
        assert_eq!(data.summary.encoding.as_deref(), Some(encoding));
    }
    let told = load_table_file(&file("a.csv", &little).1, None, Some("UTF-16LE"), None);
    assert_eq!(told.unwrap().summary.rows, 2);
}

#[test]
fn workbooks_of_other_programs_open_too() {
    // The names of the parts with the other slash, as some programs of Windows write them.
    let book = sheet(&[&["a", "b"], &["1", "2"], &["3", "4"]]);
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(book)).unwrap();
    let mut out = zip::ZipWriter::new(std::io::Cursor::new(vec![]));
    for i in 0..archive.len() {
        let mut part = archive.by_index(i).unwrap();
        let name = part.name().replace('/', "\\");
        let options = zip::write::SimpleFileOptions::default();
        out.start_file(name, options).unwrap();
        std::io::copy(&mut part, &mut out).unwrap();
    }
    let book = out.finish().unwrap().into_inner();
    assert_eq!(open(&file("a.xlsx", book), None).summary.rows, 2);
}

#[test]
fn a_file_that_cannot_be_used_says_why() {
    let book = sheet(&[&["a", "b"], &["1", "2"]]);
    let ole = |name: &str| {
        let mut bytes = vec![0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, 0, 0];
        bytes.extend(name.encode_utf16().flat_map(u16::to_le_bytes));
        bytes.extend([0; 600]);
        bytes
    };
    for (name, bytes, code) in [
        ("a.xlsx", vec![], "file_empty"),
        ("a.xlsx", book[..book.len() / 2].to_vec(), "file_damaged"),
        ("a.xlsx", b"not excel".to_vec(), "file_damaged"),
        ("a.csv", vec![1, 0, 2, 0, 3], "file_damaged"),
        ("a.zip", b"nothing".to_vec(), "file_damaged"),
        ("a.xlsx", ole("EncryptedPackage"), "file_password"),
        ("a.xls", ole("WordDocument"), "not_a_table"),
        ("a.xls", ole("Workbook"), "file_damaged"),
        // Not turned away as a Word file: the workbook only holds one.
        ("a.xls", ole("Workbook WordDocument"), "file_damaged"),
        ("a.csv", b"%PDF-1.7".to_vec(), "not_a_table"),
        ("a.docx", vec![1], "not_a_table"),
        ("a.xlsx", zip(&[("word/document.xml", b"x")]), "not_a_table"),
        ("a.numbers", vec![1], "numbers_file"),
        (
            "a.zip",
            zip(&[("Index/Document.iwa", b"x")]),
            "numbers_file",
        ),
        (
            "a.xls",
            b"<html><table><tr><td>1</td></tr></table></html>".to_vec(),
            "web_page",
        ),
        ("a.csv", b"\n<!DOCTYPE html><html>".to_vec(), "web_page"),
        (
            "a.zip",
            zip(&[("a.csv", b"a,b\n1,2\n"), ("b.csv", b"a,b\n1,2\n")]),
            "zip_without_table",
        ),
        ("a.zip", zip(&[("b.zip", b"PK")]), "zip_without_table"),
        ("a.zip", zip(&[("photo.jpg", b"x")]), "zip_without_table"),
        ("a.mp3", vec![1], "unsupported_file"),
    ] {
        assert_eq!(refused(name, &bytes), code, "{name}");
    }
    let empty = load_table_file(&file("a.xlsx", &book).1, Some("Empty"), None, None);
    assert_eq!(error(empty), "sheet_empty");
}

#[test]
fn other_marks_between_the_columns_are_understood() {
    let told = open(
        &file("a.csv", "sep=;\r\nالعمر;الدرجة\r\n25;3,5\r\n31;4\r\n"),
        None,
    );
    assert_eq!(names(&told), ["العمر", "الدرجة"]);
    assert_eq!(told.columns[1].values, [Some(3.5), Some(4.0)]);
    // Excel counts the rows without its own note.
    assert_eq!(told.row_numbers, [2, 3]);
    let lines = open(&file("a.txt", "a|b|c\n1|2|3\n4|5|6\n"), None);
    assert_eq!(names(&lines), ["a", "b", "c"]);
}
