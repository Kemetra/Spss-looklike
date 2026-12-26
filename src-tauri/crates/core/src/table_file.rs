//! What a chosen file really is, and where the table inside it begins. A file can carry the wrong
//! ending, come packed in a zip, have titles above the names of its columns, or have no names at all.

use crate::dataset::{file_name, is_missing, Grid, NoResult, MAX_FILE_BYTES};
use crate::error::{CoreError, CoreResult};
use crate::table_heads;
use crate::written_numbers::{alone, shows_decimal_comma};
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet};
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
    /// Rows under the table, such as a sum or a note, are left out.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub without_end: bool,
    /// Columns that stand under one question are called by what is said of each: "Rate these [The site is
    /// clear]" is "The site is clear".
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub short_names: bool,
    /// Answers in words are numbered in the order that they have by themselves (`order.rs`), as the app
    /// with this number knew it. 0: by the alphabet.
    #[serde(skip_serializing_if = "is_alphabet")]
    pub answer_order: u8,
    /// Each question of the file stands in a row and each person in a column, so the table is turned round.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub turned: bool,
    /// The names stand in two rows, the first of which is `header`: a question, and under it what each of
    /// its columns asks.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub two_rows: bool,
    /// An SPSS file that does not say which letters it uses has Arabic ones.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub arabic_letters: bool,
    /// The columns of an SPSS file are called by their questions, and not `a1` or `sex`.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub label_names: bool,
    /// The file is new here, so the app looks for the first and the last row of the table itself. Never kept.
    #[serde(skip_serializing)]
    pub propose: bool,
}

fn is_alphabet(order: &u8) -> bool {
    *order == 0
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
    let pairs = || bytes.as_chunks::<2>().0.iter().take(4096);
    let is_text = |unit: u16| unit >= 0x20 || matches!(unit, 9 | 10 | 13);
    let read = |unit: fn([u8; 2]) -> u16| pairs().all(|&p| is_text(unit(p)));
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
        "sps" => return refuse("spss_commands"),
        "por" => return refuse("spss_portable"),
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
    /// Rows at the end that do not look like people. They are still among `rows`.
    pub below: usize,
}

pub(crate) fn filled(row: &[String]) -> usize {
    row.iter().filter(|c| !c.is_empty()).count()
}

/// Qualtrics writes a row for its own use under the questions.
fn is_import_row(row: &[String]) -> bool {
    let mut cells = row.iter().filter(|c| !c.is_empty()).peekable();
    cells.peek().is_some() && cells.all(|c| c.starts_with("{\"ImportId\""))
}

/// Takes the names from their row, or from two. What stands above them is not part of the table.
pub(crate) fn split(mut grid: Grid, header: Option<usize>, two_rows: bool) -> CoreResult<Table> {
    grid.retain(|(_, row)| filled(row) > 0);
    let empty = || CoreError::data("file_empty", "");
    let first = grid.first().ok_or_else(empty)?.0;
    let table = match header {
        Some(0) => Table {
            names: vec![],
            rows: grid,
            header: Some(0),
            below: 0,
        },
        _ => {
            // In a newer version of the file the row can be empty, and the names one lower.
            let wanted = header.unwrap_or(first);
            let place = grid
                .iter()
                .position(|(n, _)| *n >= wanted)
                .ok_or_else(empty)?;
            let mut rows = grid.split_off(place);
            let (number, mut names) = rows.remove(0);
            if two_rows && rows.len() > 1 {
                names = table_heads::joined(&names, &rows.remove(0).1);
            }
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
                below: 0,
            }
        }
    };
    match table.rows.is_empty() {
        true => Err(empty()),
        false => Ok(Table {
            below: rows_below(&table.rows),
            ..table
        }),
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
    /// The rows at the end that do not look like people, whether they are left out or not.
    pub below: Vec<TopRow>,
    /// How many columns stand under a question that they share, whether their names are short or not.
    pub under_one_question: usize,
    /// The questions seem to stand in the rows and the people in the columns.
    pub on_its_side: bool,
    pub without_result: Vec<WithoutResult>,
}

/// Cells of one column that hold a formula and no result. They count as empty.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WithoutResult {
    pub column: String,
    /// What Excel wrote instead, such as "#DIV/0!". Nothing when the formulas were never calculated.
    pub error: String,
    pub cells: usize,
    /// The first rows of them.
    pub rows: Vec<usize>,
}

/// The cells without a result among the people of the table, by column.
pub(crate) fn without_result(cells: &[NoResult], table: &Table) -> Vec<WithoutResult> {
    let people: BTreeSet<usize> = table.rows.iter().map(|(n, _)| *n).collect();
    let mut found: BTreeMap<(usize, &str), Vec<usize>> = BTreeMap::new();
    for cell in cells.iter().filter(|c| people.contains(&c.row)) {
        found
            .entry((cell.column, &cell.error))
            .or_default()
            .push(cell.row);
    }
    let about = |((column, error), mut rows): ((usize, &str), Vec<usize>)| {
        let name = table.names.get(column).map(|n| n.trim());
        let name = name.filter(|n| !n.is_empty()).map(String::from);
        rows.sort_unstable();
        let cells = rows.len();
        rows.truncate(FIRST_ROWS);
        WithoutResult {
            column: name.unwrap_or_else(|| format!("({})", column + 1)),
            error: error.to_string(),
            cells,
            rows,
        }
    };
    found.into_iter().map(about).collect()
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
const FIRST_ROWS: usize = 3;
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

pub(crate) fn is_number(cell: &str) -> bool {
    alone(cell).is_some()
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
    let numbers: Vec<f64> = (first.iter()).filter_map(|c| alone(c)).collect();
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

/// How many rows at the end are not people: sums and means of the others, notes, and a small table after
/// an empty row. A thesis keeps only that such rows are left out, and a newer version of its file is
/// looked at again. So a change here changes earlier results.
fn rows_below(rows: &Grid) -> usize {
    let mut widths: Vec<usize> = (rows.iter().take(LOOKED_AT))
        .map(|(_, r)| filled(r))
        .collect();
    widths.sort_unstable();
    let usual = widths.get(widths.len() / 2).copied().unwrap_or(0);
    let mut end = rows.len();
    if usual >= 4 {
        let gap = |i: &usize| rows[*i].0 > rows[*i - 1].0 + 1;
        let small = |i: &usize| rows[*i..].iter().all(|(_, r)| filled(r) * 2 <= usual);
        end = (rows.len().div_ceil(2)..rows.len())
            .filter(|i| *i > 0)
            .find(|i| gap(i) && small(i))
            .unwrap_or(end);
    }
    while end > 2 {
        let (above, row) = (&rows[..end - 1], &rows[end - 1].1);
        if !(sums_up(row, above) || (usual >= 3 && is_note(row, above))) {
            break;
        }
        end -= 1;
    }
    rows.len() - end
}

/// The columns of a form that stand under a question they share, as in "Rate these [The site is clear]": which
/// column it is, the question, and what is said of this column alone. Only where that says enough: "Facebook"
/// or "Monday" means nothing without its question, and two columns cannot have one name.
///
/// `codes`: Q1 or س1 says enough too.
pub(crate) fn short_names<'a>(
    names: impl Iterator<Item = &'a str>,
    codes: bool,
) -> Vec<(usize, String, String)> {
    let names: Vec<&str> = names.map(str::trim).collect();
    let parts = |name: &&'a str| {
        let (question, rest) = name.split_once('[')?;
        let item = rest.strip_suffix(']')?;
        Some((question.trim(), item.trim())).filter(|(q, i)| !q.is_empty() && !i.is_empty())
    };
    let mut grids: BTreeMap<&str, Vec<(usize, &str)>> = BTreeMap::new();
    for (i, name) in names.iter().enumerate() {
        if let Some((question, item)) = parts(name) {
            grids.entry(question).or_default().push((i, item));
        }
    }
    let words = |item: &str| item.split_whitespace().count();
    let code = |item: &str| codes && table_heads::is_code(item);
    grids.retain(|_, items| {
        let clear = |(_, item): &&(usize, &str)| words(item) > 2 || code(item);
        let enough = |(_, item): &(usize, &str)| words(item) > 1 || code(item);
        let sentences = items.iter().filter(clear).count();
        items.len() > 1 && sentences * 2 >= items.len() && items.iter().all(enough)
    });
    let mut called = names.clone();
    grids
        .values()
        .flatten()
        .for_each(|(i, item)| called[*i] = item);
    let once = |item: &str| called.iter().filter(|n| **n == item).count() == 1;
    let mut short: Vec<_> = (grids.into_iter())
        .filter(|(_, items)| items.iter().all(|(_, item)| once(item)))
        .flat_map(|(q, items)| {
            (items.into_iter()).map(move |(i, item)| (i, q.to_string(), item.to_string()))
        })
        .collect();
    short.sort();
    short
}

/// The sums, the means or other numbers about the rows above.
fn sums_up(row: &[String], above: &[(usize, Vec<String>)]) -> bool {
    const WORDS: [&str; 33] = [
        "total",
        "sum",
        "mean",
        "average",
        "avg",
        "grand",
        "count",
        "sd",
        "std",
        "stdev",
        "std.",
        "median",
        "min",
        "max",
        "المجموع",
        "مجموع",
        "الإجمالي",
        "الاجمالي",
        "إجمالي",
        "اجمالي",
        "المتوسط",
        "متوسط",
        "الوسط",
        "الانحراف",
        "انحراف",
        "العدد",
        "عدد",
        "الوسيط",
        "النسبة",
        "التباين",
        "أقل",
        "أعلى",
        "المعدل",
    ];
    let word_of = |cell: &str| {
        let cell = cell.to_lowercase();
        let word = cell.split([' ', ':', '=']).next().unwrap_or_default();
        WORDS.contains(&word).then(|| word.to_string())
    };
    let Some((place, first)) = row.iter().enumerate().find(|(_, c)| !c.is_empty()) else {
        return false;
    };
    // Another row of sums can stand above this one.
    let people: Vec<&Vec<String>> = (above.iter().map(|(_, r)| r))
        .filter(|r| (r.iter().find(|c| !c.is_empty())).is_none_or(|c| word_of(c).is_none()))
        .collect();
    let numbers_above = |i: usize| -> Option<Vec<f64>> {
        let cells = people.iter().filter_map(|r| r.get(i));
        let cells: Vec<&String> = cells.filter(|c| !is_missing(c)).collect();
        let numbers: Vec<f64> = cells.iter().filter_map(|c| alone(c)).collect();
        (numbers.len() > 1 && numbers.len() * 10 >= cells.len() * 8).then_some(numbers)
    };
    let whole = |numbers: &[f64]| numbers.iter().all(|v| v.fract() == 0.0);
    let labelled = word_of(first);
    if let Some(word) = &labelled {
        // "Average" is also an answer.
        let again = (above.iter().filter_map(|(_, r)| r.get(place)))
            .filter(|c| word_of(c).as_ref() == Some(word))
            .count();
        if again > 0 {
            return false;
        }
        if filled(row) == 1 {
            return true;
        }
    }
    // Each number with those of the people above it.
    let pairs = (row.iter().enumerate()).filter_map(|(i, c)| Some((alone(c)?, numbers_above(i)?)));
    if labelled.is_some() {
        let pairs: Vec<(f64, Vec<f64>)> = pairs.collect();
        let telling = pairs.iter().filter(|(v, above)| {
            let top = above.iter().copied().fold(f64::NEG_INFINITY, f64::max);
            *v > top || (v.fract() != 0.0 && whole(above)) || near(*v, mean(above))
        });
        return telling.count() * 2 > pairs.len();
    }
    // Without a word every number must be the sum, or the mean, of its column. The row of a person is
    // told from that by its first numbers, without reading the whole table for the others.
    if above.len() <= 4 {
        return false;
    }
    let (mut count, mut sums, mut means, mut between) = (0, true, true, false);
    for (v, above) in pairs {
        count += 1;
        sums &= near(v, above.iter().sum());
        means &= near(v, mean(&above));
        between |= v.fract() != 0.0 && whole(&above);
        if !sums && !means {
            return false;
        }
    }
    count > 1 && count == filled(row) && (sums || (between && means))
}

/// The rows that Excel does not show in this sheet, because of a filter or because somebody hid them.
/// Empty when the file does not say.
pub(crate) fn hidden_rows(bytes: &[u8], sheet: &str) -> Vec<usize> {
    find_hidden(bytes, sheet).unwrap_or_default()
}

fn find_hidden(bytes: &[u8], sheet: &str) -> Option<Vec<usize>> {
    use quick_xml::events::{BytesStart, Event};
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).ok()?;
    let mut part = |name: &str| {
        let mut text = String::new();
        let read = archive.by_name(name).ok()?;
        read.take(8 * MAX_FILE_BYTES)
            .read_to_string(&mut text)
            .ok()?;
        Some(text)
    };
    /// The wanted attributes of every element with this name.
    fn elements(xml: &str, name: &str, wanted: &[&str]) -> Vec<Vec<Option<String>>> {
        let mut reader = quick_xml::Reader::from_str(xml);
        let mut found = vec![];
        let read = |e: &BytesStart| -> Vec<Option<String>> {
            let value = |key: &&str| {
                let attribute = e.try_get_attribute(key).ok()??;
                let text = quick_xml::escape::unescape(&attribute.value).ok()?;
                Some(text.into_owned())
            };
            wanted.iter().map(value).collect()
        };
        loop {
            match reader.read_event() {
                Ok(Event::Start(e) | Event::Empty(e)) => {
                    if e.local_name().as_ref() == name {
                        found.push(read(&e));
                    }
                }
                Ok(Event::Eof) | Err(_) => return found,
                Ok(_) => {}
            }
        }
    }
    let book = elements(&part("xl/workbook.xml")?, "sheet", &["name", "r:id"]);
    let id = book.into_iter().find(|s| s[0].as_deref() == Some(sheet))?[1].clone();
    let links = part("xl/_rels/workbook.xml.rels")?;
    let links = elements(&links, "Relationship", &["Id", "Target"]);
    let target = links.into_iter().find(|l| l[0] == id)?[1].clone()?;
    let path = match target.strip_prefix('/') {
        Some(whole) => whole.to_string(),
        None => format!("xl/{target}"),
    };
    let sheet = part(&path)?;
    if !sheet.contains(" hidden=") {
        return Some(vec![]);
    }
    let mut last = 0;
    let rows = elements(&sheet, "row", &["r", "hidden"]);
    let rows = rows.into_iter().filter_map(|row| {
        // A row without a number follows the one before it.
        last = row[0]
            .as_ref()
            .and_then(|r| r.parse().ok())
            .unwrap_or(last + 1);
        matches!(row[1].as_deref(), Some("1" | "true")).then_some(last)
    });
    Some(rows.collect())
}

fn mean(numbers: &[f64]) -> f64 {
    numbers.iter().sum::<f64>() / numbers.len() as f64
}

/// Equal after rounding to two decimals, as people do.
fn near(a: f64, b: f64) -> bool {
    (a - b).abs() <= 0.005 + 1e-9 * b.abs()
}

/// One cell with a sentence, in a column of short answers.
fn is_note(row: &[String], above: &[(usize, Vec<String>)]) -> bool {
    const STARTS: [&str; 8] = [
        "*",
        "note",
        "source",
        "ملحوظة",
        "ملاحظة",
        "ملاحظات",
        "المصدر",
        "ملحوظه",
    ];
    let mut cells = row.iter().enumerate().filter(|(_, c)| !c.is_empty());
    let (Some((i, text)), None) = (cells.next(), cells.next()) else {
        return false;
    };
    let length = |c: &String| c.chars().count();
    let others = above.iter().filter_map(|(_, r)| r.get(i));
    let longest = others.map(length).max().unwrap_or(0);
    let start = text.to_lowercase();
    alone(text).is_none()
        && (STARTS.iter().any(|s| start.starts_with(s)) || length(text) > 20.max(2 * longest))
}

/// A column in which every number is clear once a comma may stand for the point. A comma before three
/// digits can also part the thousands, so such numbers alone prove nothing.
fn with_comma(names: &[String], rows: &Grid) -> Option<WithComma> {
    let width = rows.iter().map(|(_, r)| r.len()).max().unwrap_or(0);
    (0..width).find_map(|i| {
        // Most columns have no comma at all, and need no closer look.
        let mut cells = rows.iter().filter_map(|(_, row)| row.get(i));
        if !cells.any(|c| c.contains([',', '،'])) {
            return None;
        }
        let mut example = None;
        for (_, row) in rows {
            let Some(cell) = row.get(i).filter(|c| !is_missing(c)) else {
                continue;
            };
            if shows_decimal_comma(cell)? && example.is_none() {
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

/// The rows that `notice` needs of a grid. The table keeps the others.
pub(crate) fn first_rows(grid: &Grid) -> Grid {
    let rows = grid.iter().filter(|(_, r)| filled(r) > 0);
    rows.take(LOOKED_AT).cloned().collect()
}

/// `asks`: nobody has said yet what a comma means here.
pub(crate) fn notice(grid: &Grid, table: &Table, asks: bool, two_rows: bool) -> Noticed {
    let rows = || grid.iter().filter(|(_, r)| filled(r) > 0);
    let first = rows().next().map(|(n, _)| *n);
    let shown = |row: &[String]| -> Vec<String> {
        let cells = row.iter().filter(|c| !c.is_empty()).take(TOP_CELLS);
        let short = |c: &String| match c.char_indices().nth(40) {
            Some((end, _)) => format!("{}…", c[..end].trim_end()),
            None => c.clone(),
        };
        cells.map(short).collect()
    };
    let as_row = |(number, row): &(usize, Vec<String>)| TopRow {
        number: *number,
        cells: shown(row),
    };
    Noticed {
        top: rows().take(TOP_ROWS).map(as_row).collect(),
        names_row: table.header.or(first),
        starts_with_person: table.header.is_none() && !two_rows && starts_with_person(grid),
        with_comma: asks
            .then(|| with_comma(&table.names, &table.rows))
            .flatten(),
        below: (table.rows[table.rows.len() - table.below..].iter())
            .map(as_row)
            .collect(),
        under_one_question: 0,
        on_its_side: false,
        without_result: vec![],
    }
}
