//! Reading the tables of a thesis. Every document here is invented.

use std::io::Write;
use std::path::PathBuf;
use thesis_studio_core::thesis_file::{read, write_copy, Place, ThesisEdit, ThesisFile};
use thesis_studio_core::CoreError;
use zip::write::SimpleFileOptions;

fn file(name: &str, body: &str) -> (tempfile::TempDir, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(name);
    let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
    zip.start_file("word/document.xml", SimpleFileOptions::default())
        .unwrap();
    write!(
        zip,
        r#"<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="w" xmlns:mc="mc"><w:body>{body}</w:body></w:document>"#
    )
    .unwrap();
    zip.finish().unwrap();
    (dir, path)
}

fn open(body: &str) -> ThesisFile {
    let (_dir, path) = file("رسالة.docx", body);
    let before = std::fs::read(&path).unwrap();
    let thesis = read(&path).unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), before);
    thesis
}

fn code(path: &std::path::Path) -> String {
    match read(path).unwrap_err() {
        CoreError::Data { code, .. } => code,
        other => panic!("not a data error: {other}"),
    }
}

fn p(text: &str) -> String {
    format!("<w:p><w:r><w:t>{text}</w:t></w:r></w:p>")
}
fn tc(text: &str) -> String {
    format!("<w:tc>{}</w:tc>", p(text))
}
fn texts(thesis: &ThesisFile, table: usize) -> Vec<Vec<&str>> {
    thesis.tables[table]
        .rows
        .iter()
        .map(|r| r.iter().map(|c| c.text.as_str()).collect())
        .collect()
}

#[test]
fn reads_cells_with_the_title_before_and_the_line_after() {
    let thesis = open(&format!(
        "{}{}{}<w:tbl><w:tr>{}{}</w:tr><w:tr>{}{}</w:tr></w:tbl><w:p/>{}{}",
        p("مقدمة"),
        p("جدول (1) المتوسطات"),
        "<w:p/>",
        tc("المحور"),
        tc("المتوسط"),
        tc("الرضا &amp; القبول"),
        tc("&lt; &#46;001"),
        p("المصدر: إعداد الباحث"),
        p("كلام آخر"),
    ));
    assert_eq!(thesis.file_name, "رسالة.docx");
    assert_eq!(
        texts(&thesis, 0),
        [["المحور", "المتوسط"], ["الرضا & القبول", "< .001"]]
    );
    assert_eq!(thesis.tables[0].before, ["مقدمة", "جدول (1) المتوسطات"]);
    assert_eq!(
        thesis.tables[0].after.as_deref(),
        Some("المصدر: إعداد الباحث")
    );
}

#[test]
fn keeps_the_place_of_merged_cells() {
    let thesis = open(&format!(
        "<w:tbl><w:tr><w:trPr><w:gridBefore w:val=\"1\"/></w:trPr><w:tc><w:tcPr><w:gridSpan w:val=\"2\"/></w:tcPr>{}</w:tc>{}</w:tr>\
         <w:tr><w:tc><w:tcPr><w:vMerge w:val=\"restart\"/></w:tcPr>{}</w:tc>{}</w:tr>\
         <w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc>{}</w:tr></w:tbl>",
        p("ذكور"), tc("ت"), p("الرضا"), tc("3.41"), tc("3.52"),
    ));
    let place = |r: usize, c: usize| {
        let cell = &thesis.tables[0].rows[r][c];
        (cell.column, cell.span, cell.merged)
    };
    assert_eq!(place(0, 0), (1, 2, false));
    assert_eq!(place(0, 1), (3, 1, false));
    assert_eq!(place(1, 0), (0, 1, false));
    assert_eq!(place(2, 0), (0, 1, true));
    assert_eq!(place(2, 1), (1, 1, false));
}

#[test]
fn takes_the_text_that_the_reader_of_the_thesis_sees() {
    let cell = r#"<w:tc><w:p>
        <w:del><w:r><w:delText>3.40</w:delText></w:r></w:del>
        <w:moveFrom><w:r><w:t>9.99</w:t></w:r></w:moveFrom>
        <w:ins><w:r><w:t>3.</w:t></w:r></w:ins><w:r><w:t>41</w:t></w:r>
        <w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>1</w:t></w:r>
        <w:r><w:rPr><w:vanish/></w:rPr><w:t>secret</w:t></w:r>
        <w:r><w:instrText>PAGE 7</w:instrText></w:r>
        <mc:AlternateContent><mc:Choice><w:r><w:t> a</w:t></w:r></mc:Choice><mc:Fallback><w:r><w:t> b</w:t></w:r></mc:Fallback></mc:AlternateContent>
        </w:p><w:p><w:r><w:noBreakHyphen/><w:t>x</w:t></w:r></w:p></w:tc>"#;
    let thesis = open(&format!("<w:tbl><w:tr>{cell}</w:tr></w:tbl>"));
    assert_eq!(texts(&thesis, 0), [["3.41^1 a\n-x"]]);
}

#[test]
fn reads_a_table_inside_a_cell_as_its_own_table() {
    let thesis = open(&format!(
        "{}<w:tbl><w:tr><w:tc>{}<w:tbl><w:tr>{}</w:tr></w:tbl>{}</w:tc>{}</w:tr></w:tbl><w:tbl><w:tr><w:tc><w:p/></w:tc></w:tr></w:tbl>",
        p("عنوان"), p("قبل"), tc("5.5"), p("بعد"), tc("جار"),
    ));
    assert_eq!(texts(&thesis, 0), [["قبل\nبعد", "جار"]]);
    assert_eq!(texts(&thesis, 1), [["5.5"]]);
    assert_eq!(thesis.tables[1].before, ["عنوان"]);
    assert_eq!(thesis.tables.len(), 2);
}

#[test]
fn says_why_a_file_cannot_be_read() {
    let dir = tempfile::tempdir().unwrap();
    let at = |name: &str| dir.path().join(name);
    assert_eq!(code(&at("none.docx")), "file_not_found");
    assert_eq!(code(&at("old.doc")), "thesis_old_word");
    assert_eq!(code(&at("thesis.pdf")), "thesis_not_word");
    std::fs::write(at("locked.docx"), b"not a zip").unwrap();
    assert_eq!(code(&at("locked.docx")), "thesis_unreadable");
    let (_dir, broken) = file("broken.docx", "<w:tbl></w:p>");
    assert_eq!(code(&broken), "thesis_unreadable");
}

fn change(place: Place, text: &str, old: &str, new: &str) -> ThesisEdit {
    let at = text.find(old).unwrap();
    let start = text[..at].encode_utf16().count();
    ThesisEdit {
        place,
        start,
        end: start + old.encode_utf16().count(),
        old: old.into(),
        new: new.into(),
    }
}
fn document(path: &std::path::Path) -> String {
    let mut zip = zip::ZipArchive::new(std::fs::File::open(path).unwrap()).unwrap();
    std::io::read_to_string(zip.by_name("word/document.xml").unwrap()).unwrap()
}
fn error(result: Result<(), CoreError>) -> String {
    match result.unwrap_err() {
        CoreError::Data { code, .. } => code,
        other => panic!("not a data error: {other}"),
    }
}

#[test]
fn a_copy_has_the_new_numbers_and_the_thesis_stays_as_it_was() {
    // The second number is cut over three runs, with a hyphen of its own for the minus sign.
    let cut = r#"<w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:noBreakHyphen/><w:t>0.4</w:t></w:r><w:r><w:t>5 (0.1)</w:t></w:r></w:p></w:tc>"#;
    let body = format!(
        "{}<w:tbl><w:tr><w:tc><w:p/></w:tc></w:tr></w:tbl><w:tbl><w:tr>{}{}{cut}{}</w:tr></w:tbl>",
        p("😀 كان المتوسط 3.41 في البداية"),
        tc("الرضا"),
        tc("3.41"),
        tc("&lt; .001"),
    );
    let (dir, path) = file("رسالة.docx", &body);
    // Another part of the file, which must come through as it is.
    let mut zip = zip::ZipWriter::new_append(
        std::fs::File::options()
            .read(true)
            .write(true)
            .open(&path)
            .unwrap(),
    )
    .unwrap();
    zip.start_file("word/media/a.bin", SimpleFileOptions::default())
        .unwrap();
    zip.write_all(&[7; 5000]).unwrap();
    zip.finish().unwrap();

    let before = std::fs::read(&path).unwrap();
    let thesis = read(&path).unwrap();
    // The empty table is not shown, and the places still count it.
    assert_eq!((thesis.tables.len(), thesis.tables[0].index), (1, 1));
    let cell = |cell| Place::Cell {
        table: 1,
        row: 0,
        cell,
    };
    let of = |i: usize| thesis.tables[0].rows[0][i].text.as_str();
    assert_eq!(of(2), "-0.45 (0.1)");
    let prose = Place::Paragraph { paragraph: 0 };
    let edits = [
        change(cell(1), of(1), "3.41", "3.52"),
        change(cell(2), of(2), "-0.45", "-0.51"),
        change(cell(2), of(2), "0.1)", "0.2)"),
        change(cell(3), of(3), "< .001", ".012"),
        change(prose, &thesis.paragraphs[0].text, "3.41", "3.52"),
    ];
    let dest = dir.path().join("نسخة.docx");
    write_copy(&path, &dest, &thesis.sha256, &edits).unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), before);
    let copy = read(&dest).unwrap();
    assert_eq!(texts(&copy, 0), [["الرضا", "3.52", "-0.51 (0.2)", ".012"]]);
    assert_eq!(copy.paragraphs[0].text, "😀 كان المتوسط 3.52 في البداية");
    // The number keeps its bold letters, and the space after it is kept.
    let xml = document(&dest);
    assert!(xml.contains(r#"<w:rPr><w:b/></w:rPr><w:t xml:space="preserve">-0.51</w:t>"#));
    assert!(
        xml.contains(r#"<w:t xml:space="preserve"> (0.2)</w:t>"#),
        "{xml}"
    );
    let mut zip = zip::ZipArchive::new(std::fs::File::open(&dest).unwrap()).unwrap();
    assert_eq!(zip.by_name("word/media/a.bin").unwrap().size(), 5000);

    // Without edits, the text is the same byte for byte.
    let same = dir.path().join("same.docx");
    write_copy(&path, &same, &thesis.sha256, &[]).unwrap();
    assert_eq!(document(&same), document(&path));
}

#[test]
fn a_copy_is_refused_when_it_could_be_wrong() {
    let (dir, path) = file(
        "رسالة.docx",
        &format!("<w:tbl><w:tr>{}</w:tr></w:tbl>", tc("3.41")),
    );
    let sha = read(&path).unwrap().sha256;
    let dest = dir.path().join("copy.docx");
    let place = Place::Cell {
        table: 0,
        row: 0,
        cell: 0,
    };
    let good = change(place, "3.41", "3.41", "3.52");
    let before = std::fs::read(&path).unwrap();
    assert_eq!(
        error(write_copy(&path, &path, &sha, std::slice::from_ref(&good))),
        "thesis_same_file"
    );
    let round = dir.path().join(".").join("رسالة.docx");
    assert_eq!(
        error(write_copy(&path, &round, &sha, std::slice::from_ref(&good))),
        "thesis_same_file"
    );
    assert_eq!(
        error(write_copy(
            &path,
            &dest,
            "other",
            std::slice::from_ref(&good)
        )),
        "thesis_changed"
    );
    assert_eq!(
        error(write_copy(&path, &dir.path().join("copy.pdf"), &sha, &[])),
        "thesis_not_word"
    );
    let wrong = ThesisEdit {
        old: "3.42".into(),
        ..good.clone()
    };
    let outside = ThesisEdit {
        place: Place::Cell {
            table: 0,
            row: 4,
            cell: 0,
        },
        ..good.clone()
    };
    let beyond = ThesisEdit {
        end: 9,
        ..good.clone()
    };
    for bad in [
        vec![wrong],
        vec![outside],
        vec![beyond],
        vec![good.clone(), good],
    ] {
        assert_eq!(
            error(write_copy(&path, &dest, &sha, &bad)),
            "thesis_copy_failed"
        );
    }
    assert!(!dest.exists());
    assert_eq!(std::fs::read(&path).unwrap(), before);
}
