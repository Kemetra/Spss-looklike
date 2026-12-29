//! Files as people really have them: titles above the names, no names, another ending, packed in a zip.

use std::io::Write;
use thesis_studio_core::data_check::check;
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
    without_end: false,
    short_names: true,
    answer_order: thesis_studio_core::order::LATEST,
    arabic_letters: false,
    label_names: true,
    as_written: true,
    names_apart: false,
    turned: false,
    two_rows: false,
    propose: true,
});

/// What the work keeps of a new file that is read like this.
fn new_and(how: Reading) -> Option<Reading> {
    Some(Reading {
        as_written: true,
        ..how
    })
}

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
    assert_eq!(data.summary.reading, new_and(from_row(4).unwrap()));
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
        // Only the numbers of answers in words can be others.
        let reading = seen.summary.reading.unwrap_or_default();
        let answer_order = reading.answer_order;
        let ordinary = Reading {
            answer_order,
            ..Reading::default()
        };
        assert_eq!(Some(reading), new_and(ordinary));
        assert!(!noticed.starts_with_person, "{:?}", file.1);
        assert_eq!(noticed.with_comma, None);
        assert_eq!(noticed.below, []);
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
        decimal_comma: true,
        ..Reading::default()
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
fn sums_and_notes_under_the_table_are_not_people() {
    let end = "المجموع,115,14,\nالمتوسط,28.75,3.5,\n\nملحوظة: جُمعت الإجابات في مايو,,,\n";
    let file = file("a.csv", format!("{PEOPLE}{end}"));
    let (data, noticed) = look(&file);
    let rows: Vec<usize> = noticed.below.iter().map(|r| r.number).collect();
    assert_eq!((data.summary.rows, &rows[..]), (4, &[6, 7, 9][..]));
    assert_eq!(noticed.below[0].cells, ["المجموع", "115", "14"]);
    assert_eq!(data.summary.left_below, rows);
    // It stays so when the thesis opens again, and the person can say otherwise.
    let kept = data.summary.reading.unwrap();
    assert!(kept.without_end);
    let again = open(&file, Some(kept));
    assert_eq!((again.summary.rows, again.summary.left_below), (4, rows));
    let all = Some(Reading::default());
    let (all, noticed) = look_at_table_file(&file.1, None, None, all).unwrap();
    assert_eq!((all.summary.rows, noticed.below.len()), (7, 3));
    assert_eq!((all.summary.reading, all.below), (None, vec![6, 7, 9]));
}

#[test]
fn an_earlier_thesis_keeps_the_rows_that_it_counted() {
    let data = open(&file("a.csv", format!("{PEOPLE}المجموع,115,14,\n")), None);
    assert_eq!((data.summary.rows, data.summary.reading), (5, None));
    assert!(data.summary.left_below.is_empty());
    assert_eq!(check(&data).below, [6]);
}

#[test]
fn a_longer_version_of_a_file_loses_its_sums_and_no_person() {
    let first = file("a.csv", format!("{PEOPLE}المجموع,115,14,\n"));
    let kept = look(&first).0.summary.reading;
    let longer = file("a.csv", format!("{PEOPLE}سعاد,40,5,لا\nالمجموع,155,19,\n"));
    let data = open(&longer, kept);
    assert_eq!(
        (data.summary.rows, &data.summary.left_below[..]),
        (5, &[7][..])
    );
    // And one without any sums keeps everybody.
    let data = open(&file("a.csv", PEOPLE), kept);
    assert_eq!((data.summary.rows, data.summary.left_below.len()), (4, 0));
}

#[test]
fn sums_without_a_word_are_found_by_adding_up() {
    let people = "1,25,3\n2,31,4\n3,28,2\n4,40,5\n5,22,1\n";
    let last = |row: &str| {
        let text = format!("م,العمر,الدرجة\n{people}{row}\n");
        look(&file("a.csv", text)).0.summary.left_below
    };
    assert_eq!(last(",146,15"), [7]);
    assert_eq!(last(",29.2,3"), [7]);
    // A person whose answers are near the others.
    assert!(last("6,29,3").is_empty());
    assert!(last(",29,3").is_empty());
}

#[test]
fn people_at_the_end_of_a_table_stay() {
    let last = |row: &str| {
        let data = look(&file("a.csv", format!("{PEOPLE}{row}\n"))).0;
        (data.summary.rows, data.summary.left_below)
    };
    // Somebody who stopped early, somebody without answers but a name, and a name like a word of sums.
    for row in ["سعاد,,,", "سعاد عبد الرحمن,40,,", ",40,,", "عدد,31,4,نعم"] {
        assert_eq!(last(row), (5, vec![]), "{row}");
    }
    // "Average" is also an answer.
    let text = "المستوى,العمر,الدرجة\nمتوسط,25,3\nجيد,31,4\nجيد,28,2\nمتوسط,40,5\n";
    assert!(look(&file("a.csv", text)).0.summary.left_below.is_empty());
    // People after an empty row, as when two groups were typed one under the other.
    let two = format!("{PEOPLE},,,\nسعاد,40,5,لا\nكريم,35,2,نعم\n");
    assert_eq!(look(&file("a.csv", two)).0.summary.rows, 6);
}

#[test]
fn rows_that_excel_hides_are_named() {
    let mut book = rust_xlsxwriter::Workbook::new();
    book.add_worksheet().set_name("أ & ب").unwrap();
    let sheet = book.add_worksheet().set_name("الردود & غيرها").unwrap();
    for row in 0..8u32 {
        sheet.write(row, 0, format!("ش{row}")).unwrap();
        sheet.write(row, 1, row).unwrap();
        sheet.write(row, 2, 2 * row).unwrap();
    }
    for row in [2, 5] {
        sheet.set_row_hidden(row).unwrap();
    }
    let file = file("a.xlsx", book.save_to_buffer().unwrap());
    let data = open(&file, None);
    assert_eq!((data.summary.rows, &data.hidden[..]), (7, &[3, 6][..]));
    assert_eq!(check(&data).hidden, [3, 6]);
}

#[test]
fn a_cover_sheet_gives_way_to_the_table_in_a_new_file() {
    let mut book = rust_xlsxwriter::Workbook::new();
    let cover = book.add_worksheet().set_name("غلاف").unwrap();
    cover.write(0, 0, "استبيان الرضا الوظيفي").unwrap();
    cover.write(2, 0, "إعداد: الباحث").unwrap();
    let people = book.add_worksheet().set_name("الردود").unwrap();
    for row in 0..5u32 {
        people.write(row, 0, format!("ش{row}")).unwrap();
        people.write(row, 1, row).unwrap();
    }
    let file = file("a.xlsx", book.save_to_buffer().unwrap());
    let sheet_of = |data: Dataset| data.summary.sheet.unwrap();
    assert_eq!(sheet_of(look(&file).0), "الردود");
    // An earlier thesis without the name of a sheet reads what it read then.
    assert_eq!(sheet_of(open(&file, None)), "غلاف");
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
        let name = part.name().unwrap().replace('/', "\\");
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
        ("a.sps", b"COMPUTE A=1.".to_vec(), "spss_commands"),
        ("a.por", vec![1], "spss_portable"),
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

/// The answers of a column as "1 first, 2 second".
fn numbered(data: &Dataset, column: usize) -> String {
    let answers = data.summary.columns[column].answers.iter();
    let each: Vec<String> = answers.map(|a| format!("{} {}", a.value, a.text)).collect();
    each.join(", ")
}

#[test]
fn answers_of_a_new_file_stand_in_their_own_order() {
    let ages = file(
        "ages.csv",
        "Gender,Age\nMale,30 - 40\nFemale,More than 40\nMale,Less than 30\nMale,Other\n",
    );
    let (data, _) = look(&ages);
    assert_eq!(numbered(&data, 0), "1 Female, 2 Male");
    let own = "1 Less than 30, 2 30 - 40, 3 More than 40, 4 Other";
    assert_eq!(numbered(&data, 1), own);
    // It is kept, so that the same numbers come back.
    let kept = data.summary.reading.expect("this is no ordinary reading");
    // The first way that gives this order.
    assert_eq!(kept.answer_order, 1);
    assert_eq!(numbered(&open(&ages, Some(kept)), 1), own);

    // Work from before has numbers by the alphabet, in its choices and in its results.
    let before = open(&ages, None);
    assert_eq!(
        numbered(&before, 1),
        "1 30 - 40, 2 Less than 30, 3 More than 40, 4 Other"
    );
    assert_eq!(before.summary.contents, data.summary.contents);

    // Where no answers have an order, there is nothing to keep.
    let (plain, _) = look(&file("plain.csv", "Gender,City\nMale,Cairo\nFemale,Giza\n"));
    assert_eq!(plain.summary.reading, new_and(Reading::default()));
}

#[test]
fn a_group_stands_where_its_answers_stood() {
    use thesis_studio_core::prepare::prepare;
    let degrees = file(
        "degrees.csv",
        "المؤهل\nثانوي\nبكالوريوس\nماجستير\nدكتوراه\nثانوي\n",
    );
    let data = std::sync::Arc::new(look(&degrees).0);
    let own = "1 ثانوي, 2 بكالوريوس, 3 ماجستير, 4 دكتوراه";
    assert_eq!(numbered(&data, 0), own);
    let after = |texts: &[&str], to: &str| {
        let mend = serde_json::json!({"type": "same", "column": "V1", "texts": texts, "to": to, "grouped": true});
        let wanted = serde_json::from_value(serde_json::json!({"mends": [mend]})).unwrap();
        numbered(&prepare(&data, &wanted).unwrap(), 0)
    };
    let higher = after(&["ماجستير", "دكتوراه"], "دراسات عليا");
    assert_eq!(higher, "1 ثانوي, 2 بكالوريوس, 3 دراسات عليا");
    // "أهل العلم" says no level, and by the alphabet it would stand first.
    let named = after(&["ماجستير", "دكتوراه"], "أهل العلم");
    assert_eq!(named, "1 ثانوي, 2 بكالوريوس, 3 أهل العلم");
}

const GRID: &str = "Gender,Rate these [The site is clear],Rate these [I found my order],Rate these [Easy to pay]\nMale,1,2,3\nFemale,4,5,1\n";

#[test]
fn columns_under_one_question_are_called_by_what_they_say() {
    let form = file("form.csv", GRID);
    let (data, noticed) = look(&form);
    assert_eq!(noticed.under_one_question, 3);
    assert_eq!(
        names(&data),
        [
            "Gender",
            "The site is clear",
            "I found my order",
            "Easy to pay"
        ]
    );
    let questions: Vec<_> = (data.summary.columns.iter())
        .map(|c| c.question.as_deref())
        .collect();
    let rate = Some("Rate these");
    assert_eq!(questions, [None, rate, rate, rate]);
    // The way it was read is kept, and gives the same names again.
    let kept = data.summary.reading.expect("this is no ordinary reading");
    assert!(kept.short_names);
    assert_eq!(names(&open(&form, Some(kept))), names(&data));

    // Work from before, and a person who wants the names as they are, keep the whole names.
    let (whole, still) = look_at_table_file(&form.1, None, None, None).unwrap();
    assert_eq!(names(&whole)[1], "Rate these [The site is clear]");
    assert_eq!((still.under_one_question, whole.summary.reading), (3, None));
}

#[test]
fn a_name_stays_whole_where_the_short_one_says_too_little() {
    for (heads, why) in [
        ("Hours on [Facebook],Hours on [WhatsApp]", "single words"),
        ("Where [at home],Where [at work]", "no sentences"),
        ("Rate [The site is clear],Age", "one column alone"),
        (
            "Matters [The site is clear],Matters [It is easy to pay],True [The site is clear],True [It is easy to pay]",
            "the same words under two questions",
        ),
        ("The site is clear,Rate [The site is clear],Rate [It is easy to pay]", "a column has that name"),
        ("[The site is clear],[It is easy to pay]", "no question"),
    ] {
        let width = heads.split(',').count();
        let row = |n: usize| vec![n.to_string(); width].join(",");
        let form = file("form.csv", format!("{heads}\n{}\n{}\n", row(1), row(2)));
        let (data, noticed) = look(&form);
        assert_eq!(names(&data).join(","), heads, "{why}");
        let reading = new_and(Reading::default());
        assert_eq!((noticed.under_one_question, data.summary.reading), (0, reading), "{why}");
    }
}

/// Questions in rows and people in columns, as a person writes it who thinks of the questions first. The
/// questions can have numbers before them, and empty columns can stand before all that.
fn on_its_side(numbered: bool, empty: usize) -> Vec<u8> {
    let people = |cell: &dyn Fn(usize) -> String| (0..14).map(cell).collect::<Vec<_>>();
    let marks = |n: usize| people(&|i| (1 + i * n % 5).to_string());
    let rows = [
        ("", "نتائج الاستبيان", vec![]),
        ("م", "العبارة", people(&|i| format!("مبحوث {}", i + 1))),
        ("1", "العمر", people(&|i| (20 + i).to_string())),
        (
            "2",
            "النوع",
            people(&|i| ["ذكر", "أنثى"][i % 2].to_string()),
        ),
        ("", "القسم الثاني", vec![]),
        ("3", "أشعر بالرضا عن عملي", marks(2)),
        ("5", "راتبي مناسب لجهدي", marks(3)),
        ("6", "أفكر في ترك العمل", marks(4)),
    ];
    let rows = rows.iter().map(|(number, question, answers)| {
        let mut row = vec![""; empty];
        row.extend(numbered.then_some(*number));
        row.push(question);
        row.extend(answers.iter().map(String::as_str));
        row
    });
    let rows: Vec<Vec<&str>> = rows.collect();
    sheet(&rows.iter().map(Vec::as_slice).collect::<Vec<_>>())
}

#[test]
fn a_table_on_its_side_is_seen_and_turned_when_the_person_says_so() {
    let table = file("t.xlsx", on_its_side(false, 0));
    let (data, noticed) = look(&table);
    assert!(noticed.on_its_side);
    assert_eq!(data.summary.rows, 5 + 1);

    let turned = NEW.map(|reading| Reading {
        turned: true,
        ..reading
    });
    let (data, noticed) = look_at_table_file(&table.1, None, None, turned).unwrap();
    assert!(!noticed.on_its_side);
    assert!(data.summary.reading.as_ref().unwrap().turned);
    assert_eq!(data.summary.rows, 14);
    assert_eq!(
        names(&data),
        [
            "الشخص",
            "العمر",
            "النوع",
            "أشعر بالرضا عن عملي",
            "راتبي مناسب لجهدي",
            "أفكر في ترك العمل"
        ]
    );
    assert_eq!(data.summary.columns[1].kind, ColumnKind::Numeric);
    assert_eq!(data.summary.columns[2].kind, ColumnKind::Text);
    // The first person stands in column B, which is the second.
    assert_eq!((noticed.names_row, noticed.top[1].number), (Some(1), 2));
    assert_eq!(noticed.top[1].cells[0], "مبحوث 1");

    // The same people when the work is opened again.
    let again = open(&table, data.summary.reading);
    assert_eq!((names(&again), again.summary.rows), (names(&data), 14));
}

#[test]
fn numbers_before_the_questions_do_not_become_their_names() {
    let table = file("t.xlsx", on_its_side(true, 0));
    assert!(look(&table).1.on_its_side);
    let turned = NEW.map(|reading| Reading {
        turned: true,
        ..reading
    });
    let (data, noticed) = look_at_table_file(&table.1, None, None, turned).unwrap();
    assert_eq!(noticed.names_row, Some(2));
    assert_eq!((data.summary.rows, names(&data)[1]), (14, "العمر"));
    // Excel counts the empty columns too.
    let table = file("t.xlsx", on_its_side(true, 2));
    let (_, noticed) = look_at_table_file(&table.1, None, None, turned).unwrap();
    assert_eq!((noticed.names_row, noticed.top[1].number), (Some(4), 5));
}

#[test]
fn a_usual_table_is_not_said_to_stand_on_its_side() {
    let mut text = "الرقم,النوع,العمر,س1,س2,س3\n".to_string();
    (1..=20).for_each(|i| {
        text += &format!(
            "{i},{},{},{},{},3\n",
            ["ذكر", "أنثى"][i % 2],
            20 + i,
            1 + i % 5,
            1 + i % 4
        )
    });
    let table = file("t.csv", &text);
    assert!(!look(&table).1.on_its_side);
    assert!(!open(&table, None).summary.reading.is_some_and(|r| r.turned));
}

/// What the file holds of cells without a result: the column, the error, how many, and the first rows.
fn without_result(noticed: &Noticed) -> Vec<(&str, &str, usize, &[usize])> {
    let cells = noticed.without_result.iter();
    cells
        .map(|c| (c.column.as_str(), c.error.as_str(), c.cells, &c.rows[..]))
        .collect()
}

/// Answers of ten people, and a mean in each row. `results` is what Excel wrote for the means.
fn with_formulas(results: impl Fn(u32) -> &'static str) -> File {
    use rust_xlsxwriter::{Formula, Workbook};
    let mut book = Workbook::new();
    let sheet = book.add_worksheet();
    sheet.write_row(0, 0, ["age", "q1", "q2", "mean"]).unwrap();
    for r in 1..=10 {
        for c in 0..3 {
            sheet
                .write_number(r, c, f64::from(r + u32::from(c)))
                .unwrap();
        }
        let mean = Formula::new(format!("=AVERAGE(B{0}:C{0})", r + 1));
        sheet
            .write_formula(r, 3, mean.set_result(results(r)))
            .unwrap();
    }
    file("t.xlsx", book.save_to_buffer().unwrap())
}

#[test]
fn an_error_that_excel_wrote_is_named_with_its_rows() {
    let wrong = with_formulas(|r| if r % 2 == 0 { "#DIV/0!" } else { "2.5" });
    let (data, noticed) = look(&wrong);
    assert_eq!(
        without_result(&noticed),
        [("mean", "#DIV/0!", 5, &[3, 5, 7][..])]
    );
    assert_eq!(data.summary.columns[3].missing, 5);
    assert!(look(&with_formulas(|_| "2.5")).1.without_result.is_empty());
}

#[test]
fn formulas_that_nobody_calculated_are_told_from_empty_answers() {
    // A program that is not Excel writes the formula alone, or an empty value beside it.
    for nothing in ["", "<v></v>", "<v/>"] {
        let File(_dir, path) = with_formulas(|_| "2.5");
        let mut book = zip::ZipArchive::new(std::fs::File::open(path).unwrap()).unwrap();
        let mut parts = vec![];
        for i in 0..book.len() {
            let mut part = book.by_index(i).unwrap();
            let mut text = String::new();
            std::io::Read::read_to_string(&mut part, &mut text).unwrap();
            parts.push((
                part.name().unwrap().to_string(),
                text.replace("<v>2.5</v>", nothing).into_bytes(),
            ));
        }
        let parts: Vec<(&str, &[u8])> = parts.iter().map(|(n, b)| (n.as_str(), &b[..])).collect();
        let (data, noticed) = look(&file("t.xlsx", zip(&parts)));
        assert_eq!(without_result(&noticed), [("mean", "", 10, &[2, 3, 4][..])]);
        assert_eq!(data.summary.columns[3].valid, 0);
    }
    // A formula can give an empty text, as `=IF(A2="","",A2)` does.
    assert!(look(&with_formulas(|_| "")).1.without_result.is_empty());
}

#[test]
fn errors_go_with_their_column_when_the_table_is_turned() {
    use rust_xlsxwriter::{Formula, Workbook};
    let mut book = Workbook::new();
    let sheet = book.add_worksheet();
    sheet.write(0, 1, "Survey").unwrap();
    for (r, question) in ["Age", "Score"].iter().enumerate() {
        sheet.write(r as u32 + 1, 1, *question).unwrap();
        for c in 2..9 {
            sheet.write(r as u32 + 1, c, f64::from(c)).unwrap();
        }
    }
    let wrong = Formula::new("=1/0").set_result("#DIV/0!");
    sheet.write_formula(2, 4, wrong).unwrap();
    let table = file("t.xlsx", book.save_to_buffer().unwrap());
    let turned = NEW.map(|reading| Reading {
        turned: true,
        ..reading
    });
    let (_, noticed) = look_at_table_file(&table.1, None, None, turned).unwrap();
    assert_eq!(
        without_result(&noticed),
        [("Score", "#DIV/0!", 1, &[5][..])]
    );
}

fn about(data: &Dataset) -> Vec<(&str, Option<&str>)> {
    let columns = data.summary.columns.iter();
    columns
        .map(|c| (c.name.as_str(), c.question.as_deref()))
        .collect()
}

const TWO_ROWS: &str = "Respondent ID,Start Date,What is your gender?,How old are you?,How far do you agree?,,Which do you use?,,,Any comments?\n\
,,Response,Open-Ended Response,The library is quiet,The staff are helpful,Facebook,TikTok,Other (please specify),Open-Ended Response\n\
118001,03/01/2026 09:00:00 AM,Male,25,Agree,Neutral,Facebook,TikTok,,\n\
118002,03/01/2026 09:20:00 AM,Female,31,Agree,Agree,,TikTok,Snapchat,Good\n\
118003,03/01/2026 09:40:00 AM,Male,28,Neutral,Agree,Facebook,,,\n\
118004,03/01/2026 09:50:00 AM,Female,40,Agree,Neutral,Facebook,TikTok,,\n";

#[test]
fn a_question_and_what_its_columns_ask_can_stand_in_two_rows() {
    let form = file("a.csv", TWO_ROWS);
    let (data, noticed) = look(&form);
    let agree = Some("How far do you agree?");
    let expected = [
        ("Respondent ID", None),
        ("Start Date", None),
        ("What is your gender?", None),
        ("How old are you?", None),
        ("The library is quiet", agree),
        ("The staff are helpful", agree),
        ("Which do you use? [Facebook]", None),
        ("Which do you use? [TikTok]", None),
        ("Which do you use? [Other (please specify)]", None),
        ("Any comments?", None),
    ];
    assert_eq!(about(&data), expected);
    assert_eq!((data.summary.rows, data.row_numbers[0]), (4, 3));
    assert_eq!(data.summary.columns[3].kind, ColumnKind::Numeric);
    assert_eq!(noticed.names_row, Some(1));
    assert!(!noticed.starts_with_person);
    let reading = data.summary.reading.unwrap();
    assert!(reading.two_rows && reading.short_names);
    assert_eq!(reading.header, None);

    // It is kept with the work, and the person can say that the second row is somebody after all.
    let again = open(&form, data.summary.reading);
    assert_eq!(about(&again), expected);
    assert_eq!(again.summary.preview, data.summary.preview);
    let one = Some(Reading {
        two_rows: false,
        ..reading
    });
    assert_eq!(open(&form, one).summary.rows, 5);
    assert_eq!(open(&form, None).summary.rows, 5);
}

#[test]
fn a_heading_over_the_items_of_a_part_goes_with_their_names() {
    // The cells over the items of each part are merged, and those of the first columns downwards.
    let rows: &[&[&str]] = &[
        &["استبيان الرضا"],
        &[
            "م",
            "النوع",
            "العمر",
            "المحور الأول: الرضا",
            "",
            "",
            "المحور الثاني: الولاء",
            "",
        ],
        &["", "", "", "س1", "س2", "س3", "س4", "س5"],
        &["1", "ذكر", "25", "3", "4", "5", "2", "1"],
        &["2", "أنثى", "31", "4", "4", "3", "2", "5"],
        &["3", "ذكر", "28", "2", "3", "5", "1", "4"],
        &["4", "أنثى", "44", "2", "1", "5", "3", "4"],
    ];
    let (data, noticed) = look(&file("a.xlsx", sheet(rows)));
    let (first, second) = (Some("المحور الأول: الرضا"), Some("المحور الثاني: الولاء"));
    let expected = [
        ("م", None),
        ("النوع", None),
        ("العمر", None),
        ("س1", first),
        ("س2", first),
        ("س3", first),
        ("س4", second),
        ("س5", second),
    ];
    assert_eq!(about(&data), expected);
    assert_eq!((data.summary.rows, noticed.names_row), (4, Some(2)));

    // Each part counts its items from 1, so the heading has to stay in the name.
    let mut counted = rows.to_vec();
    counted[2] = &["", "", "", "1", "2", "3", "1", "2"];
    let (data, _) = look(&file("a.xlsx", sheet(&counted)));
    let last = [
        "المحور الأول: الرضا [3]",
        "المحور الثاني: الولاء [1]",
        "المحور الثاني: الولاء [2]",
    ];
    assert_eq!(names(&data)[5..], last);
    assert_eq!(data.summary.rows, 4);
}

#[test]
fn a_second_row_that_names_every_column_is_enough() {
    let text = "البيانات,,الرضا,,الولاء,\nالعمر,النوع,س1,س2,س3,س4\n25,ذكر,1,2,3,4\n31,أنثى,4,5,4,2\n40,ذكر,3,3,1,2\n";
    let (data, noticed) = look(&file("a.csv", text));
    assert_eq!(names(&data), ["العمر", "النوع", "س1", "س2", "س3", "س4"]);
    assert_eq!((data.summary.rows, noticed.names_row), (3, Some(2)));
}

#[test]
fn the_first_person_is_no_second_row_of_names() {
    let same = [
        // A column without a name.
        "الاسم,القسم,,الرأي\nمنى علي,مالي,نعم,المكان جيد\nعلي سعيد,فني,لا,لا شيء\nهدى سمير,مالي,نعم,شكرًا\nسعيد نور,فني,نعم,ممتاز\n",
        // Somebody who left the first questions empty, and wrote what nobody else wrote.
        "النوع,القسم,,الرأي\n,,أحيانًا,المكان جيد\nذكر,فني,لا,لا شيء\nأنثى,مالي,نعم,شكرًا\nذكر,فني,نعم,ممتاز\nذكر,فني,نعم,ممتاز\n",
        "الرقم,النوع,,الدرجة\n1,ذكر,أ,5\n2,أنثى,ب,4\n3,ذكر,أ,3\n4,ذكر,ب,3\n",
    ];
    for (i, text) in same.iter().enumerate() {
        let people = file("a.csv", text);
        let (data, noticed) = look(&people);
        assert_eq!(data.summary.rows, open(&people, None).summary.rows, "{i}");
        assert_eq!(noticed.names_row, Some(1));
        assert!(!data.summary.reading.unwrap_or_default().two_rows, "{i}");
    }
}
