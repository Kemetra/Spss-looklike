//! What a chosen file really is, and where the table inside it begins. A file can carry the wrong
//! ending, come packed in a zip, have titles above the names of its columns, or have no names at all.

use crate::dataset::{file_name, is_missing, parse_number, Commas, Grid, MAX_FILE_BYTES};
use crate::error::{CoreError, CoreResult};
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::io::{Cursor, Read};
use std::path::Path;

/// How a table is read where the ordinary way does not fit. It is kept with the work; without it a file
/// is read as every version before read it, so that no earlier result can change.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Reading {
    /// The row with the names of the columns, as the spreadsheet counts. 0: the file has no names.
    /// `None`: the first row that has something in it.
    pub header: Option<usize>,
    /// 60,5 is sixty and a half.
    pub decimal_comma: bool,
    /// The file is new here, so the app looks for the row of the names itself. Never kept.
    #[serde(skip_serializing)]
    pub propose: bool,
}

/// What is inside a file, whatever its name says.
pub(crate) enum Content<'a> {
    Workbook(Cow<'a, [u8]>),
    Text(Cow<'a, [u8]>),
}

const OLE: &[u8] = &[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
const WORKBOOKS: [&str; 5] = ["xlsx", "xlsm", "xls", "xlsb", "ods"];
const TEXTS: [&str; 3] = ["csv", "txt", "tsv"];
/// Files that people try, and that hold no table.
const DOCUMENTS: [&str; 10] = [
    "pdf", "doc", "docx", "odt", "rtf", "ppt", "pptx", "pages", "jpg", "png",
];

pub(crate) fn content<'a>(extension: &str, bytes: &'a [u8]) -> CoreResult<Content<'a>> {
    look_inside(extension, Cow::Borrowed(bytes), true)
}

/// UTF-16 without the mark at its start: one byte of each pair is zero in plain letters, digits and line
/// ends, and always the same one. Together they are text and no other bytes.
pub(crate) fn unmarked_utf16(bytes: &[u8]) -> Option<&'static encoding_rs::Encoding> {
    let pairs = || bytes.chunks_exact(2).take(4096);
    let is_text = |unit: u16| unit >= 0x20 || matches!(unit, 9 | 10 | 13);
    let read = |unit: fn([u8; 2]) -> u16| pairs().all(|p| is_text(unit([p[0], p[1]])));
    match (pairs().any(|p| p[0] == 0), pairs().any(|p| p[1] == 0)) {
        (false, true) if read(u16::from_le_bytes) => Some(encoding_rs::UTF_16LE),
        (true, false) if read(u16::from_be_bytes) => Some(encoding_rs::UTF_16BE),
        _ => None,
    }
}

fn look_inside<'a>(extension: &str, bytes: Cow<'a, [u8]>, packed: bool) -> CoreResult<Content<'a>> {
    let refuse = |code: &str| Err(CoreError::data(code, extension));
    match extension {
        "numbers" => return refuse("numbers_file"),
        "zip" => {}
        e if DOCUMENTS.contains(&e) => return refuse("not_a_table"),
        e if WORKBOOKS.contains(&e) || TEXTS.contains(&e) => {}
        _ => return refuse("unsupported_file"),
    }
    if bytes.is_empty() {
        return refuse("file_empty");
    }
    if bytes.starts_with(b"%PDF") {
        return refuse("not_a_table");
    }
    if bytes.starts_with(b"PK\x03\x04") {
        return unpack(bytes, packed);
    }
    if bytes.starts_with(OLE) {
        let holds = |name: &str| {
            let name: Vec<u8> = name.encode_utf16().flat_map(u16::to_le_bytes).collect();
            bytes.windows(name.len()).any(|w| w == name)
        };
        // A workbook can have a Word document in one of its sheets.
        let workbook = holds("Workbook") || holds("Book");
        let document = holds("WordDocument") || holds("PowerPoint Document");
        return match () {
            _ if holds("EncryptedPackage") => refuse("file_password"),
            _ if document && !workbook => refuse("not_a_table"),
            _ => Ok(Content::Workbook(bytes)),
        };
    }
    let start = &bytes[..bytes.len().min(8192)];
    let marked = encoding_rs::Encoding::for_bom(start).map(|(e, _)| e);
    if marked.is_none() && start.contains(&0) && unmarked_utf16(start).is_none() {
        return refuse("file_damaged");
    }
    let words = String::from_utf8_lossy(start).to_lowercase();
    let words = words.trim_start_matches(['\u{feff}', ' ', '\r', '\n', '\t']);
    let page = [
        "<!doctype html",
        "<html",
        "<head",
        "<meta",
        "<table",
        "<style",
        "<?xml",
    ];
    if page.iter().any(|p| words.starts_with(p)) {
        return refuse("web_page");
    }
    // Programs also write a CSV file under the name of an Excel one.
    let one_word = !start.contains(&b',') && !start.contains(&b';') && !start.contains(&b'\t');
    match TEXTS.contains(&extension) || (extension != "zip" && !one_word) {
        true => Ok(Content::Text(bytes)),
        false => refuse("file_damaged"),
    }
}

/// Excel and OpenDocument files are zips too, so what is inside says what it is.
fn unpack(bytes: Cow<'_, [u8]>, packed: bool) -> CoreResult<Content<'_>> {
    let refuse = |code: &str| CoreError::data(code, "");
    let damaged = |e: zip::result::ZipError| match e.to_string().to_lowercase() {
        e if e.contains("password") => refuse("file_password"),
        _ => refuse("file_damaged"),
    };
    let mut archive = zip::ZipArchive::new(Cursor::new(&bytes[..])).map_err(damaged)?;
    let names: Vec<String> = archive.file_names().map(String::from).collect();
    // Some programs write `xl\\workbook.xml` or `XL/workbook.xml`, and Excel opens them.
    let inside = |start: &str| {
        let plain = |n: &String| n.replace('\\', "/").to_lowercase();
        names.iter().any(|n| plain(n).starts_with(start))
    };
    if inside("xl/") {
        return Ok(Content::Workbook(bytes));
    }
    if inside("index/") || inside("index.zip") {
        return Err(refuse("numbers_file"));
    }
    if inside("word/") || inside("ppt/") {
        return Err(refuse("not_a_table"));
    }
    if inside("content.xml") {
        let mut part = |name: &str| {
            let mut text = String::new();
            let read = archive.by_name(name).ok()?;
            read.take(1 << 20).read_to_string(&mut text).ok()?;
            Some(text)
        };
        let sheet = part("mimetype").is_none_or(|t| t.contains("spreadsheet"));
        let locked = part("META-INF/manifest.xml").is_some_and(|t| t.contains("encryption-data"));
        return match (sheet, locked) {
            (false, _) => Err(refuse("not_a_table")),
            (_, true) => Err(refuse("file_password")),
            _ => Ok(Content::Workbook(bytes)),
        };
    }
    let ending = |name: &str| crate::dataset::extension(Path::new(name));
    let tables = names.iter().filter(|n| {
        let ending = ending(n);
        let hidden = n.ends_with('/')
            || n.starts_with("__MACOSX")
            || file_name(Path::new(n)).starts_with('.');
        !hidden
            && [&WORKBOOKS[..], &TEXTS[..]]
                .concat()
                .contains(&ending.as_str())
    });
    let mut tables: Vec<&String> = tables.collect();
    // A note for the reader often lies beside the data, and so does a list of the questions.
    for beside in [&["txt"][..], &["txt", "xlsx", "xls", "ods"]] {
        let left: Vec<&String> = (tables.iter().copied())
            .filter(|n| !beside.contains(&ending(n).as_str()))
            .collect();
        if tables.len() > 1 && !left.is_empty() {
            tables = left;
        }
    }
    let ([name], true) = (&tables[..], packed) else {
        return Err(refuse("zip_without_table"));
    };
    let mut out = vec![];
    let read = archive.by_name(name).map_err(damaged)?;
    read.take(MAX_FILE_BYTES + 1)
        .read_to_end(&mut out)
        .map_err(|_| refuse("file_damaged"))?;
    if out.len() as u64 > MAX_FILE_BYTES {
        return Err(refuse("file_too_large"));
    }
    look_inside(&ending(name), Cow::Owned(out), false)
}

/// The names of the columns, and the rows under them.
pub(crate) struct Table {
    pub names: Vec<String>,
    pub rows: Grid,
    /// The row that holds the names, when it is not the one that is taken without a choice.
    pub header: Option<usize>,
}

fn filled(row: &[String]) -> usize {
    row.iter().filter(|c| !c.is_empty()).count()
}

/// Qualtrics writes a row for its own use under the questions.
fn is_import_row(row: &[String]) -> bool {
    let mut cells = row.iter().filter(|c| !c.is_empty()).peekable();
    cells.peek().is_some() && cells.all(|c| c.starts_with("{\"ImportId\""))
}

/// Takes the names from their row. What stands above them is not part of the table.
pub(crate) fn split(mut grid: Grid, header: Option<usize>) -> CoreResult<Table> {
    grid.retain(|(_, row)| filled(row) > 0);
    let empty = || CoreError::data("file_empty", "");
    let first = grid.first().ok_or_else(empty)?.0;
    let table = match header {
        Some(0) => Table {
            names: vec![],
            rows: grid,
            header: Some(0),
        },
        _ => {
            // In a newer version of the file the row can be empty, and the names one lower.
            let wanted = header.unwrap_or(first);
            let place = grid
                .iter()
                .position(|(n, _)| *n >= wanted)
                .ok_or_else(empty)?;
            let mut rows = grid.split_off(place);
            let (number, names) = rows.remove(0);
            let before = rows.len();
            if header.is_some() {
                while rows.first().is_some_and(|(_, r)| is_import_row(r)) {
                    rows.remove(0);
                }
            }
            let usual = number == first && rows.len() == before;
            Table {
                names,
                rows,
                header: (!usual).then_some(number),
            }
        }
    };
    match table.rows.is_empty() {
        true => Err(empty()),
        false => Ok(table),
    }
}

/// One of the first rows, for the person to say where the names are.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TopRow {
    pub number: usize,
    /// Its first words.
    pub cells: Vec<String>,
}

/// A column of numbers that are written with a comma, and one of them.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WithComma {
    pub column: String,
    pub example: String,
}

/// What the app noticed about the table. It decides nothing but the first proposal for the row of names.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Noticed {
    /// The first rows that have something in them. Empty for SPSS files, which name their columns.
    pub top: Vec<TopRow>,
    /// The row that the names were taken from; 0 for none.
    pub names_row: Option<usize>,
    /// The first row looks like the answers of a person.
    pub starts_with_person: bool,
    pub with_comma: Option<WithComma>,
    /// The last row looks like a sum or a mean of the others.
    pub total_row: Option<usize>,
}

/// A file that is looked at before it is used.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatasetLook {
    #[serde(flatten)]
    pub summary: crate::dataset::DatasetSummary,
    pub noticed: Noticed,
}

const TOP_ROWS: usize = 12;
const TOP_CELLS: usize = 4;
/// Rows that are looked at to learn what the table is like.
const LOOKED_AT: usize = 200;

/// The row that seems to hold the names, when titles or headings of groups stand above it.
pub(crate) fn names_below(grid: &Grid) -> Option<usize> {
    let rows: Vec<&(usize, Vec<String>)> = (grid.iter())
        .filter(|(_, r)| filled(r) > 0)
        .take(LOOKED_AT)
        .collect();
    // The questions stand between the short names and the row that Qualtrics needs itself.
    if rows.len() > 3 && is_import_row(&rows[2].1) {
        return Some(rows[1].0);
    }
    let mut widths: Vec<usize> = rows.iter().map(|(_, r)| filled(r)).collect();
    let first = *widths.first()?;
    widths.sort_unstable();
    let usual = widths[widths.len() / 2];
    if usual < 3 || first * 2 >= usual {
        return None;
    }
    let place = rows
        .iter()
        .take(TOP_ROWS)
        .position(|(_, r)| filled(r) * 5 >= usual * 4)?;
    let below = &rows[place + 1..];
    if below.is_empty() || !are_names(&rows[place].1, below) {
        return None;
    }
    Some(rows[place].0)
}

/// Names are words that do not come again under them. Answers are numbers, or come again.
fn are_names(row: &[String], below: &[&(usize, Vec<String>)]) -> bool {
    let cells = || row.iter().enumerate().filter(|(_, c)| !c.is_empty());
    let numbers = cells().filter(|(_, c)| is_number(c)).count();
    let again = cells()
        .filter(|(i, c)| below.iter().any(|(_, r)| r.get(*i) == Some(*c)))
        .count();
    numbers * 2 < filled(row) && again * 10 <= filled(row)
}

fn is_number(cell: &str) -> bool {
    parse_number(cell, Commas::No).is_some()
}

/// Whether the names seem to be missing, so that the first person would be taken for them.
fn starts_with_person(grid: &Grid) -> bool {
    let mut rows = grid.iter().filter(|(_, r)| filled(r) > 0).take(LOOKED_AT);
    let Some((_, first)) = rows.next() else {
        return false;
    };
    let below: Vec<&(usize, Vec<String>)> = rows.collect();
    if below.is_empty() || filled(first) < 2 {
        return false;
    }
    let numbers: Vec<f64> = (first.iter())
        .filter_map(|c| parse_number(c, Commas::No))
        .collect();
    // Questions can be named by their numbers: 1, 2, 3.
    if numbers.len() > 2 && numbers.windows(2).all(|w| w[1] - w[0] == 1.0) {
        return false;
    }
    let like_an_answer = |(i, cell): &(usize, &String)| {
        let mut answers = below
            .iter()
            .filter_map(|(_, r)| r.get(*i))
            .filter(|c| !is_missing(c))
            .peekable();
        if is_number(cell) {
            answers.peek().is_some() && answers.all(|c| is_number(c))
        } else {
            answers.any(|c| c == *cell)
        }
    };
    let cells = first.iter().enumerate().filter(|(_, c)| !c.is_empty());
    let alike = cells.filter(like_an_answer).count();
    alike >= 2 && alike * 2 >= filled(first)
}

/// The last row, when its first word says that it adds the others up.
fn total_row(rows: &Grid) -> Option<usize> {
    const WORDS: [&str; 12] = [
        "total",
        "sum",
        "mean",
        "average",
        "grand",
        "المجموع",
        "مجموع",
        "الإجمالي",
        "الاجمالي",
        "إجمالي",
        "المتوسط",
        "متوسط",
    ];
    let (number, row) = rows.last().filter(|_| rows.len() > 2)?;
    let first = row.iter().find(|c| !c.is_empty())?.to_lowercase();
    let word = first.split([' ', ':']).next()?;
    WORDS.contains(&word).then_some(*number)
}

/// A comma that cannot part the thousands, because other than three digits follow it.
fn is_decimal_comma(cell: &str) -> bool {
    let after = cell.split([',', '،']).nth(1).map(|a| a.chars().count());
    after.is_some_and(|n| n != 3) && parse_number(cell, Commas::Any).is_some()
}

/// The commas of one column. Where the person said that a comma is the point, it is one in the columns that
/// show it. "1,234" alone can be a thousand, and is left as it is written.
pub(crate) fn commas_of(cells: &[String], file: Commas, decimal_comma: bool) -> Commas {
    match decimal_comma && cells.iter().any(|c| is_decimal_comma(c)) {
        true => Commas::Any,
        false => file,
    }
}

/// A column in which every number is clear once a comma may stand for the point. A comma before three
/// digits can also part the thousands, so such numbers alone prove nothing.
fn with_comma(names: &[String], rows: &Grid) -> Option<WithComma> {
    let width = rows.iter().map(|(_, r)| r.len()).max().unwrap_or(0);
    (0..width).find_map(|i| {
        let mut example = None;
        for (_, row) in rows {
            let Some(cell) = row.get(i).filter(|c| !is_missing(c)) else {
                continue;
            };
            parse_number(cell, Commas::Any)?;
            if example.is_none() && is_decimal_comma(cell) {
                example = Some(cell.clone());
            }
        }
        Some(WithComma {
            column: names
                .get(i)
                .filter(|n| !n.is_empty())
                .cloned()
                .unwrap_or(format!("({})", i + 1)),
            example: example?,
        })
    })
}

/// `asks`: nobody has said yet what a comma means here.
pub(crate) fn notice(grid: &Grid, table: &Table, asks: bool) -> Noticed {
    let rows = || grid.iter().filter(|(_, r)| filled(r) > 0);
    let first = rows().next().map(|(n, _)| *n);
    let shown = |row: &[String]| -> Vec<String> {
        let cells = row.iter().filter(|c| !c.is_empty()).take(TOP_CELLS);
        cells.map(|c| c.chars().take(40).collect()).collect()
    };
    Noticed {
        top: rows()
            .take(TOP_ROWS)
            .map(|(number, row)| TopRow {
                number: *number,
                cells: shown(row),
            })
            .collect(),
        names_row: table.header.or(first),
        starts_with_person: table.header.is_none() && starts_with_person(grid),
        with_comma: asks
            .then(|| with_comma(&table.names, &table.rows))
            .flatten(),
        total_row: total_row(&table.rows),
    }
}
