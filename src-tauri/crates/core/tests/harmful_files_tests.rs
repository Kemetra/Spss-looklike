//! Small files that are made to fill the memory or to keep the app busy for ever. Each reader has to
//! refuse them with a plain message, in little time and little memory. Every file is made here.

use std::alloc::{GlobalAlloc, Layout, System};
use std::io::{Cursor, Write};
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};
use thesis_studio_core::dataset::{load_table_file, look_at_table_file};
use thesis_studio_core::{
    answer_sheet, comments_file, output_file, plan_file, spss_file, spv_file, thesis_file,
};
use thesis_studio_core::{CoreError, CoreResult};
use zip::write::SimpleFileOptions;

/// Counts the memory in use. Past the last limit there is none left, which ends the test instead of the
/// computer that runs it.
struct Counted;
static NOW: AtomicUsize = AtomicUsize::new(0);
static MOST: AtomicUsize = AtomicUsize::new(0);
const LAST: usize = 6 << 30;

unsafe impl GlobalAlloc for Counted {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let now = NOW.fetch_add(layout.size(), Relaxed) + layout.size();
        MOST.fetch_max(now, Relaxed);
        match now > LAST {
            true => std::ptr::null_mut(),
            false => unsafe { System.alloc(layout) },
        }
    }
    unsafe fn dealloc(&self, at: *mut u8, layout: Layout) {
        NOW.fetch_sub(layout.size(), Relaxed);
        unsafe { System.dealloc(at, layout) }
    }
    unsafe fn realloc(&self, at: *mut u8, layout: Layout, size: usize) -> *mut u8 {
        let now = NOW.fetch_add(size, Relaxed) + size;
        MOST.fetch_max(now, Relaxed);
        NOW.fetch_sub(layout.size(), Relaxed);
        match now > LAST {
            true => std::ptr::null_mut(),
            false => unsafe { System.realloc(at, layout, size) },
        }
    }
}

#[global_allocator]
static COUNTED: Counted = Counted;
/// One test at a time, or the memory of two would be counted together: also that of making the files.
static ALONE: Mutex<()> = Mutex::new(());

fn alone() -> MutexGuard<'static, ()> {
    ALONE.lock().unwrap_or_else(|e| e.into_inner())
}

const MB: usize = 1 << 20;
/// Tests are built without the speed of the app, and the computers that run them are shared.
const LONGEST: Duration = Duration::from_secs(60);

/// Writes the file, reads it, and gives the code of the refusal.
fn refused<T>(
    name: &str,
    bytes: &[u8],
    memory: usize,
    read: impl FnOnce(&Path) -> CoreResult<T>,
) -> String {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(name);
    std::fs::write(&path, bytes).unwrap();
    let before = NOW.load(Relaxed);
    MOST.store(before, Relaxed);
    let start = Instant::now();
    let result = read(&path);
    let took = start.elapsed();
    let used = MOST.load(Relaxed) - before;
    eprintln!(
        "{name}: {} KB, {} MB of memory, {took:?}",
        bytes.len() / 1024,
        used / MB
    );
    let code = match result {
        Err(CoreError::Data { code, .. }) => code,
        Err(other) => panic!("{name}: {other}"),
        Ok(_) => panic!("{name} was opened"),
    };
    assert!(used <= memory, "{name}: {} MB", used / MB);
    assert!(took <= LONGEST, "{name}: {took:?}");
    code
}

/// Writes the file, which has to open, and says what it holds: rows and columns.
fn opens(name: &str, bytes: &[u8]) -> (usize, usize) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(name);
    std::fs::write(&path, bytes).unwrap();
    let start = Instant::now();
    let data = match name.ends_with("sav") {
        true => spss_file::open_sav(&path),
        false => load_table_file(&path, None, None, None),
    };
    let data = data.unwrap_or_else(|e| panic!("{name}: {e}"));
    eprintln!("{name}: opened, {:?}", start.elapsed());
    (data.summary.rows, data.columns.len())
}

fn table(path: &Path) -> CoreResult<()> {
    let new =
        serde_json::from_value(serde_json::json!({ "propose": true, "asWritten": true })).unwrap();
    look_at_table_file(path, None, None, Some(new)).map(|_| ())
}

fn packed(parts: &[(&str, &[u8])]) -> Vec<u8> {
    let mut zip = zip::ZipWriter::new(Cursor::new(vec![]));
    for (name, bytes) in parts {
        zip.start_file(*name, SimpleFileOptions::default()).unwrap();
        zip.write_all(bytes).unwrap();
    }
    zip.finish().unwrap().into_inner()
}

// ---- Excel ----

const ROOT: &str = r#"<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"#;

/// An Excel file whose sheets are all the same part.
fn excel(sheets: usize, rows: &str, more: &[(&str, &[u8])]) -> Vec<u8> {
    let named: String = (1..=sheets)
        .map(|n| format!(r#"<sheet name="S{n}" sheetId="{n}" r:id="rId1"/>"#))
        .collect();
    let book = format!(r#"<workbook xmlns:r="r"><sheets>{named}</sheets></workbook>"#);
    let links = r#"<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>"#;
    let sheet = format!("<worksheet><sheetData>{rows}</sheetData></worksheet>");
    let parts: [(&str, &[u8]); 4] = [
        ("_rels/.rels", ROOT.as_bytes()),
        ("xl/workbook.xml", book.as_bytes()),
        ("xl/_rels/workbook.xml.rels", links.as_bytes()),
        ("xl/worksheets/sheet1.xml", sheet.as_bytes()),
    ];
    packed(&[&parts[..], more].concat())
}

/// A table of three columns and three people, to stand beside what is harmful.
const TABLE: &str = r#"<row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c><c r="B1" t="inlineStr"><is><t>b</t></is></c></row><row r="2"><c r="A2"><v>1</v></c><c r="B2"><v>2</v></c></row><row r="3"><c r="A3"><v>3</v></c><c r="B3"><v>4</v></c></row>"#;

#[test]
fn two_excel_cells_far_apart_take_no_room() {
    let _alone = alone();
    let rows = format!(r#"{TABLE}<row r="99999"><c r="AAA99999"><v>1</v></c></row>"#);
    let code = refused("far.xlsx", &excel(1, &rows, &[]), 50 * MB, table);
    assert_eq!(code, "far_cell");
}

#[test]
fn one_long_excel_text_in_many_cells_is_refused() {
    let _alone = alone();
    let text = "a".repeat(32_000);
    let strings = format!("<sst><si><t>{text}</t></si></sst>");
    let rows: String = (1..=60_000)
        .map(|r| {
            format!(
                r#"<row r="{r}">{}</row>"#,
                r#"<c t="s"><v>0</v></c>"#.repeat(4)
            )
        })
        .collect();
    let book = excel(1, &rows, &[("xl/sharedStrings.xml", strings.as_bytes())]);
    let code = refused("again.xlsx", &book, 200 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
}

/// Blank space that is packed once and stands in the archive many times.
fn mostly_blank() -> Vec<u8> {
    let blank = vec![b' '; 100 * MB];
    let one = packed(&[("blank", &blank)]);
    let mut one = zip::ZipArchive::new(Cursor::new(one)).unwrap();
    let mut zip = zip::ZipWriter::new_append(Cursor::new(excel(1, TABLE, &[]))).unwrap();
    for n in 0..30 {
        let part = one.by_index_raw(0).unwrap();
        zip.raw_copy_file_rename(part, format!("xl/worksheets/more{n}.xml"))
            .unwrap();
    }
    zip.finish().unwrap().into_inner()
}

/// The same archive that says of each large part that it holds a single byte.
fn lying(mut zip: Vec<u8>) -> Vec<u8> {
    let places = |mark: &[u8]| -> Vec<usize> {
        (0..zip.len() - 4)
            .filter(|i| zip[*i..].starts_with(mark))
            .collect()
    };
    let (parts, list) = (places(b"PK\x03\x04"), places(b"PK\x01\x02"));
    for at in parts
        .iter()
        .map(|at| at + 22)
        .chain(list.iter().map(|at| at + 24))
    {
        let size = u32::from_le_bytes(zip[at..at + 4].try_into().unwrap());
        if size > MB as u32 {
            zip[at..at + 4].copy_from_slice(&1u32.to_le_bytes());
        }
    }
    zip
}

#[test]
fn an_excel_file_that_unpacks_to_gigabytes_is_refused() {
    let _alone = alone();
    let honest = mostly_blank();
    let code = refused("blank.xlsx", &honest, 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
    // The sheet itself, which says that it is short.
    let sheet = format!("{TABLE}{}", " ".repeat(200 * MB));
    let long = excel(1, &sheet, &[]);
    let code = refused("long.xlsx", &long, 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
    let code = refused("lying.xlsx", &lying(long), 50 * MB, table);
    assert_eq!(code, "sheet_unreadable");
}

#[test]
fn an_excel_file_with_millions_of_styles_is_refused() {
    let _alone = alone();
    let styles = format!(
        "<styleSheet><cellXfs>{}</cellXfs></styleSheet>",
        "<xf/>".repeat(10_000_000)
    );
    let book = excel(1, TABLE, &[("xl/styles.xml", styles.as_bytes())]);
    let code = refused("styles.xlsx", &book, 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
}

#[test]
fn thousands_of_excel_sheets_that_are_one_part_end_soon() {
    let _alone = alone();
    let rows = "<row/>".repeat(1_000_000);
    let book = excel(20_000, &rows, &[]);
    let code = refused("sheets.xlsx", &book, 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
}

#[test]
fn an_excel_file_cannot_grow_by_its_styles_dates_or_formulas() {
    let _alone = alone();
    // Each style gets its own copy of the form of a number.
    let styles = format!(
        r#"<styleSheet><numFmts><numFmt numFmtId="200" formatCode="{}"/></numFmts><cellXfs>{}</cellXfs></styleSheet>"#,
        "0".repeat(60_000),
        r#"<xf numFmtId="200"/>"#.repeat(1_000_000)
    );
    let book = excel(1, TABLE, &[("xl/styles.xml", styles.as_bytes())]);
    let code = refused("forms.xlsx", &book, 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
    let date = format!(r#"<c t="d"><v>{}</v></c>"#, "2".repeat(MB));
    let book = excel(1, &format!("{TABLE}<row>{}</row>", date.repeat(600)), &[]);
    let code = refused("dates.xlsx", &book, 1200 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
    let formulas = r#"<f t="array" ref="A1"/>"#.repeat(12_000_000);
    let rows = format!("{TABLE}<row><c>{formulas}</c></row>");
    let code = refused("ranges.xlsx", &excel(1, &rows, &[]), 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
    let rows = format!("{TABLE}<row>{}</row>", "<c/>".repeat(151_000_000));
    let code = refused("empty.xlsx", &excel(1, &rows, &[]), 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
}

/// A sheet whose name in the archive is written as the link writes it.
#[test]
fn a_sheet_with_signs_in_its_name_is_counted_too() {
    let _alone = alone();
    let links = r#"<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet&#49;.xml"/></Relationships>"#;
    let book = r#"<workbook xmlns:r="r"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>"#;
    let sheet = format!(
        "<worksheet><sheetData>{}{TABLE}</sheetData></worksheet>",
        " ".repeat(200 * MB)
    );
    let file = packed(&[
        ("_rels/.rels", ROOT.as_bytes()),
        ("xl/workbook.xml", book.as_bytes()),
        ("xl/_rels/workbook.xml.rels", links.as_bytes()),
        ("xl/worksheets/sheet&#49;.xml", sheet.as_bytes()),
    ]);
    let code = refused("literal.xlsx", &file, 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
}

/// The workbook can have any name, and a link can write it with signs.
#[test]
fn a_workbook_behind_a_link_in_signs_is_counted_too() {
    let _alone = alone();
    let root = ROOT.replace("workbook.xml", "b&#111;ok.xml");
    let sheets = r#"<sheet name="S" sheetId="1"/>"#.repeat(5_000_000);
    let book = format!("<workbook><sheets>{sheets}</sheets></workbook>");
    let file = packed(&[
        ("_rels/.rels", root.as_bytes()),
        ("xl/book.xml", book.as_bytes()),
    ]);
    let code = refused("signs.xlsx", &file, 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
}

#[test]
fn an_excel_file_with_a_large_picture_still_opens() {
    let _alone = alone();
    let picture = vec![0xFF; 65 * MB];
    let links = r#"<Relationships><Relationship Id="rId1" Type="image" Target="../media/image1.bmp"/></Relationships>"#;
    let more: [(&str, &[u8]); 2] = [
        ("xl/media/image1.bmp", &picture),
        ("xl/drawings/_rels/drawing1.xml.rels", links.as_bytes()),
    ];
    assert_eq!(opens("picture.xlsx", &excel(1, TABLE, &more)), (2, 2));
}

/// A record of an .xlsb file.
fn binary_record(kind: u16, body: &[u8]) -> Vec<u8> {
    let mut out = match kind {
        0..=0x7F => vec![kind as u8],
        _ => vec![kind as u8 | 0x80, (kind >> 7) as u8],
    };
    let mut left = body.len();
    while left > 127 {
        out.push(left as u8 | 0x80);
        left >>= 7;
    }
    out.push(left as u8);
    [&out[..], body].concat()
}

#[test]
fn a_formula_as_long_as_a_book_is_refused() {
    let _alone = alone();
    // The definition of a name, in an .xlsb file.
    let book = binary_record(0x27, &vec![0x03; 5 * MB]);
    let parts: [(&str, &[u8]); 2] = [("xl/workbook.bin", &book), ("xl/x.xml", b"")];
    let code = refused("name.xlsb", &packed(&parts), 50 * MB, table);
    assert_eq!(code, "file_damaged");
    // A long name, and many short formulas that show it.
    let wide = |text: &str| -> Vec<u8> {
        let units: Vec<u8> = text.encode_utf16().flat_map(u16::to_le_bytes).collect();
        [&((units.len() / 2) as u32).to_le_bytes()[..], &units].concat()
    };
    let name = |text: &str, formula: &[u8]| {
        let length = (formula.len() as u32).to_le_bytes();
        binary_record(0x27, &[&[0; 9][..], &wide(text), &length, formula].concat())
    };
    let shown = [
        &[0x23, 1, 0, 0, 0][..],
        &[0x23, 1, 0, 0, 0, 0x08].repeat(1_000),
    ]
    .concat();
    let names = [
        binary_record(0x90, &[]),
        name(&"a".repeat(40_000), &[0x1C, 0x2A]),
        name("b", &shown).repeat(200),
        binary_record(0x9D, &[]),
    ]
    .concat();
    let parts: [(&str, &[u8]); 2] = [("xl/workbook.bin", &names), ("xl/x.xml", b"")];
    let code = refused("names.xlsb", &packed(&parts), 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
}

#[test]
fn a_large_table_with_the_settings_of_a_printer_still_opens() {
    let _alone = alone();
    let people: String = (4..=200_001)
        .map(|r| {
            format!(r#"<row r="{r}"><c r="A{r}"><v>{r}</v></c><c r="B{r}"><v>4</v></c></row>"#)
        })
        .collect();
    // Read as records, these would be a formula of a megabyte.
    let printer = [binary_record(8, &[0; 10]), binary_record(8, &vec![0; MB])].concat();
    let settings = "xl/printerSettings/printerSettings1.bin";
    let file = excel(1, &format!("{TABLE}{people}"), &[(settings, &printer)]);
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("large.xlsx");
    std::fs::write(&path, file).unwrap();
    let data = load_table_file(&path, None, None, None).unwrap();
    assert_eq!((data.summary.rows, data.columns.len()), (200_000, 2));
}

fn open_document(rows: &str) -> Vec<u8> {
    let content = format!(
        r#"<office:document-content><office:body><office:spreadsheet><table:table table:name="Answers">{rows}</table:table></office:spreadsheet></office:body></office:document-content>"#
    );
    packed(&[
        (
            "mimetype",
            b"application/vnd.oasis.opendocument.spreadsheet",
        ),
        ("META-INF/manifest.xml", b"<manifest:manifest/>"),
        ("content.xml", content.as_bytes()),
    ])
}

#[test]
fn cells_that_an_open_document_repeats_are_counted() {
    let _alone = alone();
    let cell = |times: usize, text: &str| {
        format!(
            r#"<table:table-cell table:number-columns-repeated="{times}" office:value-type="string"><text:p>{text}</text:p></table:table-cell>"#
        )
    };
    let row = |times: usize, cells: String| {
        format!(
            r#"<table:table-row table:number-rows-repeated="{times}">{cells}</table:table-row>"#
        )
    };
    // As many full rows as Excel is wide.
    let wide = open_document(&row(1, cell(16_384, "1")).repeat(5_000));
    let code = refused("wide.ods", &wide, 50 * MB, table);
    assert_eq!(code, "too_many_cells");
    let long = open_document(&row(100_000, cell(10, &"a".repeat(30_000))));
    let code = refused("long.ods", &long, 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
    let far = [
        row(3, cell(3, "1")),
        row(90_000, "<table:table-cell/>".into()),
        row(
            1,
            format!(
                r#"<table:table-cell table:number-columns-repeated="1000"/>{}"#,
                cell(1, "1")
            ),
        ),
    ];
    let code = refused("far.ods", &open_document(&far.concat()), 50 * MB, table);
    assert_eq!(code, "far_cell");
    // Letters that are written as signs, and lines without a letter.
    for (name, letters) in [
        ("signs.ods", "&#1575;".repeat(30_000)),
        ("lines.ods", "<text:tab/>".repeat(30_000)),
    ] {
        let file = open_document(&row(100_000, cell(10, &letters)));
        let code = refused(name, &file, 50 * MB, table);
        assert_eq!(code, "file_unpacks_too_large");
    }
    // Cells and tables inside a cell, and a tag that says the same thing twice.
    let letters = "a".repeat(MB);
    let inner = format!(
        r#"<table:table-row><table:table-cell table:number-columns-repeated="900" office:value-type="string"><text:p>{letters}</text:p><table:table-cell/></table:table-cell></table:table-row>"#
    );
    let twice = format!(
        r#"<table:table-row><table:table-cell table:number-columns-repeated="900" office:value-type="float" office:value-type="string"><text:p>{letters}</text:p></table:table-cell></table:table-row>"#
    );
    let formula = format!(
        r#"<table:table-row><table:table-cell a="" a="" table:number-columns-repeated="900" table:formula="" table:formula="{letters}"/></table:table-row>"#
    );
    for (name, body) in [
        ("inner.ods", inner),
        ("twice.ods", twice),
        ("formula.ods", formula),
    ] {
        let code = refused(name, &open_document(&body), 50 * MB, table);
        assert_eq!(code, "file_unpacks_too_large");
    }
    let number = r#"<table:table-cell table:number-columns-repeated="16384" office:value="1"/>"#;
    let nested = row(1_000, number.into())
        + &row(
            1,
            r#"<table:table-cell><table:table table:name="b"/></table:table-cell>"#.into(),
        );
    let code = refused(
        "nested.ods",
        &open_document(&nested.repeat(900)),
        50 * MB,
        table,
    );
    assert_eq!(code, "too_many_cells");
    let tables = format!(
        "</table:table>{}<table:table>",
        r#"<table:table table:name="a"/>"#.repeat(1_000_000)
    );
    let named = format!(
        r#"</table:table><table:table table:name="{}"/><table:table>"#,
        "a".repeat(50 * MB)
    );
    let code = refused("named.ods", &open_document(&named), 300 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
    let rows = "<table:table-row/>".repeat(10_100_000);
    let note = "<text:p/>".repeat(10_000_000);
    let note = format!(
        r#"<table:table-row><table:table-cell office:value-type="string"><office:annotation>{note}</office:annotation></table:table-cell></table:table-row>"#
    );
    for (name, body) in [
        ("tables.ods", tables),
        ("rows.ods", rows),
        ("note.ods", note),
    ] {
        let code = refused(name, &open_document(&body), 80 * MB, table);
        assert_eq!(code, "file_unpacks_too_large");
    }
}

/// The frame of an Excel file from before 2007 around the records of a book.
fn old_excel(mut book: Vec<u8>) -> Vec<u8> {
    book.resize(book.len().max(4096).next_multiple_of(512), 0);
    let blocks = book.len() / 512;
    // The list of blocks holds itself, the list of names and the book.
    let lists = (1..).find(|n| n * 128 >= n + 1 + blocks).unwrap();
    assert!(lists <= 109);
    let (none, last, list) = (u32::MAX, 0xFFFF_FFFE_u32, 0xFFFF_FFFD_u32);
    let mut out = b"\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1".to_vec();
    out.extend([0; 16]);
    out.extend([0x3E, 0, 3, 0, 0xFE, 0xFF, 9, 0, 6, 0, 0, 0, 0, 0, 0, 0]);
    let mut words = vec![0, lists as u32, lists as u32, 0, 4096, last, 0, last, 0];
    words.extend(0..lists as u32);
    words.resize(118, none);
    words.extend(vec![list; lists]);
    words.push(last);
    let first = lists as u32 + 1;
    words.extend(first + 1..first + blocks as u32);
    words.push(last);
    words.resize(118 + 128 * lists, none);
    out.extend(words.iter().flat_map(|w| w.to_le_bytes()));
    let names = [
        ("Root Entry", 5, 1, last, 0),
        ("Workbook", 2, none, first, book.len() as u32),
        ("", 0, none, 0, 0),
        ("", 0, none, 0, 0),
    ];
    for (name, kind, child, first, size) in names {
        let mut entry: Vec<u8> = name.encode_utf16().flat_map(u16::to_le_bytes).collect();
        let length = if name.is_empty() { 0 } else { entry.len() + 2 };
        entry.resize(64, 0);
        entry.extend([length as u8, 0, kind, 1]);
        entry.extend([none, none, child].iter().flat_map(|w| w.to_le_bytes()));
        entry.resize(116, 0);
        entry.extend([first, size, 0].iter().flat_map(|w: &u32| w.to_le_bytes()));
        out.extend(entry);
    }
    out.extend(book);
    out
}

fn record(kind: u16, body: &[u8]) -> Vec<u8> {
    let head = [kind.to_le_bytes(), (body.len() as u16).to_le_bytes()].concat();
    [&head[..], body].concat()
}

/// An old Excel file with these records before its sheets, and one sheet that is listed `times` times.
fn old_book(before: &[u8], times: usize, sheet: &[u8]) -> Vec<u8> {
    old_book_of(0x0600, before, times, sheet)
}

fn old_book_of(version: u16, before: &[u8], times: usize, sheet: &[u8]) -> Vec<u8> {
    let version = version.to_le_bytes();
    let start = record(0x0809, &[version[0], version[1], 5, 0, 0, 0, 0, 0]);
    let end = record(0x000A, &[]);
    let at = start.len() + before.len() + times * 17 + end.len();
    let mut book = [&start[..], before].concat();
    for n in 0..times {
        let name = format!("{n:05}");
        let place = [
            &(at as u32).to_le_bytes()[..],
            &[0, 0, 5, 0],
            name.as_bytes(),
        ]
        .concat();
        assert_eq!(place.len(), 13);
        book.extend(record(0x0085, &place));
    }
    old_excel([&book[..], &end, &start, sheet, &end].concat())
}

#[test]
fn an_old_excel_file_cannot_grow_when_it_is_read() {
    let _alone = alone();
    // One long text, and many cells that show it.
    let text = [&8_000u16.to_le_bytes()[..], &[0], &vec![b'a'; 8_000]].concat();
    let strings = record(0x00FC, &[&[1, 0, 0, 0, 1, 0, 0, 0], &text[..]].concat());
    let cells: Vec<u8> = (0..250_000u32)
        .flat_map(|n| {
            let place = [(n / 200) as u16, (n % 200) as u16, 0, 0, 0];
            record(0x00FD, &place.map(u16::to_le_bytes).concat())
        })
        .collect();
    let code = refused("text.xls", &old_book(&strings, 1, &cells), 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
    // Texts that say they are longer than they are.
    let hollow = record(0x0207, &[0xFF, 0xFF, 0]).repeat(200_000);
    let code = refused("hollow.xls", &old_book(&[], 1, &hollow), 50 * MB, table);
    assert_eq!(code, "file_unpacks_too_large");
    let blank = record(0x0201, &[0; 6]).repeat(300_000);
    let code = refused("same.xls", &old_book(&[], 20_000, &blank), 50 * MB, table);
    assert_eq!(code, "file_damaged");
    let pieces = [
        record(0x00FC, &[0; 8]),
        record(0x003C, &[]).repeat(1_200_000),
    ]
    .concat();
    let code = refused("pieces.xls", &old_book(&pieces, 1, &[]), 50 * MB, table);
    assert_eq!(code, "file_damaged");
}

/// The formula that a range of cells shares, in every cell of a wide table.
#[test]
fn an_old_excel_file_is_measured_by_what_its_shared_formulas_become() {
    let _alone = alone();
    let head: Vec<u8> = (0..150u16)
        .flat_map(|c| {
            record(
                0x0204,
                &[0, 0, c as u8, 0, 0, 0, 1, 0, 0, b'a' + (c % 26) as u8],
            )
        })
        .collect();
    // The first columns have a long formula, and each of the others a short one of its own.
    let sheet = |long: &[u8], columns: u16| {
        let mut out = head.clone();
        for row in 1..=1_000u16 {
            for column in 0..150u16 {
                let place = [row, column, 0].map(u16::to_le_bytes).concat();
                let shared = [5, 0, 1, 1, 0, column as u8, 0];
                let body = [&place[..], &1f64.to_le_bytes(), &[0; 6], &shared].concat();
                out.extend(record(0x0006, &body));
                if row == 1 {
                    let own: &[u8] = if column < columns {
                        long
                    } else {
                        &[0x4C, 0xFF, 0xFF, 0xFF, 0xC0]
                    };
                    let length = (own.len() as u16).to_le_bytes();
                    let range = [1, 0, 0xE8, 3, column as u8, column as u8, 0, 0];
                    out.extend(record(0x04BC, &[&range[..], &length, own].concat()));
                }
            }
        }
        out
    };
    let part = [0x4C, 0xFF, 0xFF, 0xFF, 0xC0];
    let long = [&part[..], &[&part[..], &[0x03]].concat().repeat(500)].concat();
    let file = old_book(&[], 1, &sheet(&long, 1));
    assert_eq!(opens("shared.xls", &file), (1_000, 150));
    // All of them long, and made of the longest numbers.
    let number = [&[0x1F][..], &1e300f64.to_le_bytes()].concat();
    let long = [&number[..], &[&number[..], &[0x03]].concat().repeat(700)].concat();
    // A version that nobody wrote is read as the last one.
    for version in [0x0600, 0x0601, 0] {
        let file = old_book_of(version, &[], 1, &sheet(&long, 150));
        let code = refused("shared.xls", &file, 400 * MB, table);
        assert_eq!(code, "file_unpacks_too_large");
    }
}

// ---- Text ----

#[test]
fn a_text_file_with_one_endless_row_is_refused() {
    let _alone = alone();
    let commas = [&vec![b','; 20 * MB][..], b"\n1,2\n"].concat();
    let code = refused("commas.csv", &commas, 60 * MB, table);
    assert_eq!(code, "too_many_cells");
}

#[test]
fn a_hundred_thousand_notes_under_a_table_are_read_soon() {
    let _alone = alone();
    let people = "1,2,3,4\n".repeat(300);
    let dir = tempfile::tempdir().unwrap();
    // Notes, small rows with a gap before each, and sums.
    for (n, under) in ["*,,,\n", "\n1,,,\n", "sum,1,,\n"].into_iter().enumerate() {
        let path = dir.path().join(format!("notes{n}.csv"));
        let last = "1,2,3,4\n".repeat(n % 2);
        let text = format!("a,b,c,d\n{people}{}{last}", under.repeat(150_000));
        std::fs::write(&path, text).unwrap();
        let start = Instant::now();
        load_table_file(&path, None, None, None).unwrap();
        eprintln!("{n}: {:?}", start.elapsed());
        assert!(start.elapsed() <= LONGEST, "{n}: {:?}", start.elapsed());
    }
}

// ---- SPSS data ----

/// An SPSS file: its variables by their width in bytes, 0 for a number, then other records and the data.
fn sav(widths: &[usize], cases: i32, records: &[u8], data: &[u8]) -> Vec<u8> {
    let mut out = b"$FL2".to_vec();
    out.extend([b' '; 60]);
    for n in [2, -1, 1, 0, cases] {
        out.extend(i32::to_le_bytes(n));
    }
    out.extend(100f64.to_le_bytes());
    out.extend([b' '; 9 + 8 + 64 + 3]);
    for (i, width) in widths.iter().enumerate() {
        for part in 0..width.div_ceil(8).max(1) {
            let kind = if part == 0 { *width as i32 } else { -1 };
            let shown = if *width == 0 { 0x05_08_02 } else { 0x01_08_00 };
            for n in [2, kind, 0, 0, shown, shown] {
                out.extend(i32::to_le_bytes(n));
            }
            out.extend(format!("V{i:<7}").as_bytes());
        }
    }
    out.extend(records);
    out.extend([999, 0].map(i32::to_le_bytes).concat());
    out.extend(data);
    out
}

#[test]
fn an_spss_file_cannot_grow_when_it_is_read() {
    let _alone = alone();
    let open = |path: &Path| spss_file::open_sav(path).map(|_| ());
    // One set of names that belongs to every column.
    let (names, columns) = (60_000, 900);
    let mut set = [3, names].map(i32::to_le_bytes).concat();
    for n in 0..names {
        set.extend(f64::from(n).to_le_bytes());
        set.extend(b"\x07answers");
    }
    set.extend([4, columns].map(i32::to_le_bytes).concat());
    set.extend((1..=columns).flat_map(i32::to_le_bytes));
    let file = sav(&vec![0; columns as usize], 1, &set, &[]);
    let code = refused("names.sav", &file, 50 * MB, open);
    assert_eq!(code, "file_unpacks_too_large");
    // A question with several answers that names four million columns, none of which is there.
    let set = format!("$a=C1 a 1 a{}\n", " b".repeat(4_000_000));
    let set = [
        &[7, 19, 1, set.len() as i32].map(i32::to_le_bytes).concat()[..],
        set.as_bytes(),
    ]
    .concat();
    let mut file = sav(&vec![0; 90_000], 1, &set, &[]);
    let code = refused("sets.sav", &file, 50 * MB, open);
    assert_eq!(code, "file_unpacks_too_large");
    // The same as one piece of so many bytes, instead of so many pieces of one byte.
    let head = [7, 19, 1].map(i32::to_le_bytes).concat();
    let at = file.windows(12).position(|w| w == head).unwrap() + 8;
    file.copy_within(at + 4..at + 8, at);
    file[at + 4..at + 8].copy_from_slice(&1i32.to_le_bytes());
    let code = refused("piece.sav", &file, 50 * MB, open);
    assert_eq!(code, "file_unpacks_too_large");
    // One column, and rows of megabytes that belong to no column.
    let hidden: Vec<u8> = [2, -1, 0, 0, 0, 0, 0x2020_2020, 0x2020_2020]
        .map(i32::to_le_bytes)
        .concat()
        .repeat(400_000);
    let file = sav(&[0], 100_000, &hidden, &[0; 4_000]);
    let code = refused("hidden.sav", &file, 300 * MB, open);
    assert_eq!(code, "file_empty");
}

// ---- SPSS output ----

/// The pieces of a binary table, as `spv_file.rs` reads them.
fn counted(text: &[u8]) -> Vec<u8> {
    [&(text.len() as u32).to_le_bytes()[..], text].concat()
}

fn words(text: &[u8]) -> Vec<u8> {
    [
        &[3][..],
        &counted(text),
        &[0x58],
        &counted(b""),
        &counted(b""),
        &[0],
    ]
    .concat()
}

/// A text whose places are each filled with the one value.
fn template(text: &[u8], value: &[u8]) -> Vec<u8> {
    [
        &[0x58][..],
        &counted(text),
        &[1, 0, 0, 0, 0, 0, 0, 0],
        value,
    ]
    .concat()
}

fn output_table(title: &[u8], row: &[u8], rows: u32, columns: u32) -> Vec<u8> {
    output_with_notes(title, row, rows, columns, 0, &words(b"x"))
}

/// The same with empty footnotes, and this name on every row and column.
fn output_with_notes(
    title: &[u8],
    row: &[u8],
    rows: u32,
    columns: u32,
    notes: u32,
    leaf: &[u8],
) -> Vec<u8> {
    let four = |n: u32| n.to_le_bytes().to_vec();
    let area = [
        &[1, 0x31][..],
        &counted(b""),
        &[0; 17],
        &counted(b""),
        &counted(b""),
        &[0],
        &counted(b""),
        &counted(b""),
    ]
    .concat();
    let mut out = [
        &[1, 0, 1, 0, 0, 0][..],
        &[0; 33],
        title,
        &words(b""),
        &[0x31],
        &words(b""),
        &[0x58, 0x58],
        &four(notes),
        &[&words(b"")[..], &[0x58], &four(0)]
            .concat()
            .repeat(notes as usize),
    ]
    .concat();
    out.extend(area.repeat(8));
    // Borders, printing, settings, widths, language, and the sign of decimals.
    out.extend(
        [
            &four(0).repeat(4)[..],
            &counted(b"en_US.UTF-8"),
            &[0; 11],
            b".,",
            &four(0),
            &four(0),
        ]
        .concat(),
    );
    out.extend(four(2));
    for (name, n) in [(row, rows), (&words(b"c")[..], columns)] {
        out.extend([name, &[0; 13], &four(n)].concat());
        for i in 0..n {
            out.extend([leaf, &[0; 7], &four(i), &four(0)].concat());
        }
    }
    out.extend(
        [0, 1, 1, 0, 1, rows * columns]
            .map(u32::to_le_bytes)
            .concat(),
    );
    for i in 0..u64::from(rows * columns) {
        out.extend(
            [
                &i.to_le_bytes()[..],
                &[1, 0x58],
                &four(0x05_08_02),
                &1f64.to_le_bytes(),
            ]
            .concat(),
        );
    }
    out
}

fn output(shown: usize, table: &[u8]) -> Vec<u8> {
    let one = "<container><label>T</label><table commandName=\"A\"><tableStructure><dataPath>t.bin</dataPath></tableStructure></table></container>";
    let outline = format!(
        "<heading><label>Output</label>{}</heading>",
        one.repeat(shown)
    );
    packed(&[("outputViewer01.xml", outline.as_bytes()), ("t.bin", table)])
}

#[test]
fn an_spss_output_file_cannot_grow_when_it_is_read() {
    let _alone = alone();
    let plain = output(1, &output_table(&words(b"T"), &words(b"r"), 2, 2));
    let whole = spv_file::parse(&plain, "plain.spv").unwrap();
    assert!(matches!(&whole.parts[..], [spv_file::OutputPart::Table(t)] if t.rows.len() == 2));
    let open = |path: &Path| spv_file::read(path).map(|_| ());
    // Each text shows the one inside it ten times.
    let mut title = words(b"ha");
    for _ in 0..30 {
        title = template(b"^1^1^1^1^1^1^1^1^1^1", &title);
    }
    let laughs = output(1, &output_table(&title, &words(b"r"), 2, 2));
    let code = refused("laughs.spv", &laughs, 200 * MB, open);
    assert_eq!(code, "spv_too_large");
    // A long name that is kept beside every number.
    let long = output(
        1,
        &output_table(&words(b"T"), &words(&vec![b'r'; 100_000]), 400, 400),
    );
    let code = refused("name.spv", &long, 700 * MB, open);
    assert_eq!(code, "spv_too_large");
    // The mark of the last of many notes is thousands of letters long, and each name has a thousand of them.
    let mut marks = [&[3][..], &counted(b"x"), &[0x31], &1_000u32.to_le_bytes()].concat();
    marks.extend(64_999u16.to_le_bytes().repeat(1_000));
    marks.extend(0u32.to_le_bytes());
    marks.extend([0; 13]);
    marks.extend([&counted(b"")[..], &counted(b""), &[0]].concat());
    let notes = output(
        1,
        &output_with_notes(&words(b"T"), &words(b"r"), 1, 2_000, 65_000, &marks),
    );
    let code = refused("notes.spv", &notes, 700 * MB, open);
    assert_eq!(code, "spv_too_large");
    // One damaged part that is shown again and again.
    let again = output(100_000, &vec![0; 20 * MB]);
    let code = refused("again.spv", &again, 200 * MB, open);
    assert_eq!(code, "spv_too_large");
}

// ---- Word ----

fn word(body: &str) -> Vec<u8> {
    let text = format!(r#"<w:document xmlns:w="w"><w:body>{body}</w:body></w:document>"#);
    packed(&[("word/document.xml", text.as_bytes())])
}

#[test]
fn a_word_file_cannot_grow_when_it_is_read() {
    let _alone = alone();
    let thesis = |path: &Path| thesis_file::read(path).map(|_| ());
    let letters = word(&format!(
        "<w:p><w:r><w:t>{}</w:t></w:r></w:p>",
        "a".repeat(40 * MB)
    ));
    let code = refused("letters.docx", &letters, 700 * MB, thesis);
    assert_eq!(code, "thesis_too_large");
    let line = format!("<w:p><w:r><w:t>{}</w:t></w:r></w:p>", "a".repeat(300));
    let tables = word(&format!(
        "{}{}",
        line.repeat(3),
        "<w:tbl/>".repeat(2_000_000)
    ));
    let code = refused("tables.docx", &tables, 200 * MB, thesis);
    assert_eq!(code, "thesis_too_large");
    let nested = word(&"<w:p>".repeat(3_000_000));
    let code = refused("nested.docx", &nested, 200 * MB, thesis);
    assert_eq!(code, "thesis_unreadable");
    let code = refused("plan.docx", &nested, 200 * MB, |p| {
        plan_file::read(p).map(|_| ())
    });
    assert_eq!(code, "thesis_unreadable");
}

#[test]
fn thousands_of_comments_that_never_end_are_read_soon() {
    let _alone = alone();
    let numbered = |n: usize, before: &str, after: &str| -> String {
        (0..n)
            .map(|n| format!(r#"{before} w:id="{n}"{after}"#))
            .collect()
    };
    let starts = numbered(5_000, "<w:commentRangeStart", "/>");
    let text = "<w:p><w:r><w:t>a</w:t></w:r></w:p>".repeat(100_000);
    let file = |comments: usize| {
        let all = numbered(comments, "<w:comment", "></w:comment>");
        let document =
            format!(r#"<w:document xmlns:w="w"><w:body>{starts}{text}</w:body></w:document>"#);
        let comments = format!(r#"<w:comments xmlns:w="w">{all}</w:comments>"#);
        packed(&[
            ("word/document.xml", document.as_bytes()),
            ("word/comments.xml", comments.as_bytes()),
        ])
    };
    let many = refused("many.docx", &file(5_001), 50 * MB, |p| {
        comments_file::read(p).map(|_| ())
    });
    assert_eq!(many, "comments_too_many");
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("open.docx");
    std::fs::write(&path, file(5_000)).unwrap();
    let start = Instant::now();
    assert_eq!(comments_file::read(&path).unwrap().comments.len(), 5_000);
    eprintln!("open.docx: {:?}", start.elapsed());
    assert!(start.elapsed() <= LONGEST, "{:?}", start.elapsed());
}

// ---- Files of the app ----

#[test]
fn an_output_file_of_nothing_but_small_things_is_refused() {
    let _alone = alone();
    let small = r#"{"a":0},"#.repeat(6_000_000);
    let text = format!(r#"{{"format":"thesis-studio-output","v":1,"entries":[{small}0]}}"#);
    let code = refused("small.tsout", text.as_bytes(), 500 * MB, output_file::open);
    assert_eq!(code, "output_unreadable");
}

#[test]
fn a_file_of_meanings_of_nothing_but_small_things_is_refused() {
    let _alone = alone();
    let small = r#"{"a":0},"#.repeat(6_000_000);
    let text = format!(r#"{{"format":"thesis-studio-dictionary","v":1,"columns":[{small}0]}}"#);
    let code = refused("small.json", text.as_bytes(), 100 * MB, |p| {
        answer_sheet::open_dictionary(p).map(|_| ())
    });
    assert_eq!(code, "dictionary_unreadable");
}
