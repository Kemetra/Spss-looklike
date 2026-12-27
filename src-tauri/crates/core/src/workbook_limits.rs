//! What an Excel or OpenDocument file may grow to while it is read. These files are packed: a small one
//! can hold gigabytes of nothing, or one long text that a million cells show. `calamine` reads whatever a
//! file holds, so everything here is counted first, and a file that is past a limit is never handed over.
//!
//! The limits lie far above the largest table that the app opens (`dataset.rs`).

use crate::dataset::{fits, too_far_apart, MAX_CELLS};
use crate::error::{CoreError, CoreResult};
use calamine::{open_workbook_from_rs, Cell, Data, DataRef, Error, Range, Reader, Sheets};
use calamine::{Xls, XlsOptions, XlsxError};
use quick_xml::events::{BytesStart, Event};
use std::cell;
use std::collections::HashSet;
use std::io::{BufReader, Cursor, Read, Seek, SeekFrom};
use std::rc::Rc;
use std::time::{Duration, Instant};
use zip_of_calamine::{read::ZipFile, ZipArchive};

/// All parts of a file together, unpacked.
const MAX_UNPACKED: u64 = 2 << 30;
/// The texts of one table, a text counted once for each cell that shows it.
const MAX_TEXT: u64 = 500 << 20;
/// The list of all different texts of a workbook, and how many it may hold.
const MAX_STRINGS_PART: u64 = 512 << 20;
const MAX_STRINGS: usize = 10_000_000;
/// In the form of .xlsb a text can take seven bytes, and they are not counted one by one.
const MAX_BINARY_STRINGS_PART: u64 = 256 << 20;
/// Styles and lists of sheets. Each tag there becomes a record in memory.
const MAX_LIST_PART: u64 = 128 << 20;
const MAX_LIST_TAGS: u64 = 4_000_000;
/// Bytes without a new tag. The reader holds them all at once, and a cell of Excel has 32,767 letters.
const MAX_STRETCH: u64 = 64 << 20;
/// Cells of all sheets together, empty ones between others included, where a reader opens every sheet.
const MAX_OLD_CELLS: usize = 50_000_000;
const MAX_OPEN_DOCUMENT_CELLS: u64 = 25_000_000;
/// Formulas are only looked for to give a hint, so the search ends when it takes too long.
const LONGEST_SEARCH: Duration = Duration::from_secs(20);

pub(crate) fn grows() -> CoreError {
    CoreError::data("file_unpacks_too_large", "")
}

pub(crate) fn damaged() -> CoreError {
    CoreError::data("file_damaged", "")
}

fn unread(e: impl std::fmt::Display) -> CoreError {
    match e.to_string().to_lowercase() {
        e if e.contains("password") => CoreError::data("file_password", ""),
        e => CoreError::data("file_damaged", e),
    }
}

// ---- Opening ----

/// The bytes of a file, which can be read a few times over and no more. A small file can list one large
/// part as thousands of sheets.
pub(crate) struct Frugal<'a> {
    bytes: Cursor<&'a [u8]>,
    left: Rc<cell::Cell<u64>>,
}

impl Read for Frugal<'_> {
    fn read(&mut self, into: &mut [u8]) -> std::io::Result<usize> {
        let n = self.bytes.read(into)?;
        let left = self.left.get().checked_sub(n as u64);
        self.left.set(left.unwrap_or(0));
        match left {
            Some(_) => Ok(n),
            None => Err(std::io::Error::other("the file is read again and again")),
        }
    }
}

impl Seek for Frugal<'_> {
    fn seek(&mut self, to: SeekFrom) -> std::io::Result<u64> {
        self.bytes.seek(to)
    }
}

pub(crate) struct Book<'a> {
    sheets: Sheets<Frugal<'a>>,
    left: Rc<cell::Cell<u64>>,
}

impl<'a> std::ops::Deref for Book<'a> {
    type Target = Sheets<Frugal<'a>>;
    fn deref(&self) -> &Self::Target {
        &self.sheets
    }
}

/// Opens a workbook, whatever its kind, once it is known to stay small.
pub(crate) fn open(bytes: &[u8]) -> CoreResult<Book<'_>> {
    let left = Rc::new(cell::Cell::new(0));
    let again = || {
        left.set(4 * bytes.len() as u64 + (1 << 16));
        Frugal {
            bytes: Cursor::new(bytes),
            left: left.clone(),
        }
    };
    let sheets = if !bytes.starts_with(b"PK") {
        check_old(bytes)?;
        let mut options = XlsOptions::default();
        options.max_cells = MAX_OLD_CELLS;
        match Xls::new_with_options(again(), options) {
            Ok(book) => Sheets::Xls(book),
            Err(calamine::XlsError::CellLimitExceeded { .. }) => return Err(grows()),
            Err(e) => return Err(unread(e)),
        }
    } else {
        check_parts(bytes)?;
        if let Ok(book) = open_workbook_from_rs(again()) {
            Sheets::Xlsx(book)
        } else if let Ok(book) = open_workbook_from_rs(again()) {
            Sheets::Xlsb(book)
        } else {
            check_open_document(bytes)?;
            let book = open_workbook_from_rs(again());
            Sheets::Ods(book.map_err(|e: calamine::OdsError| unread(e))?)
        }
    };
    Ok(Book { sheets, left })
}

/// Why the cells of a sheet did not come.
pub(crate) enum NoCells {
    /// The reader could not make sense of the sheet.
    Unreadable,
    Refused(CoreError),
}

/// The cells of one sheet. Those of new files come one by one, so no room is made for the empty places
/// between two that stand far apart.
pub(crate) fn cells(book: &mut Book<'_>, name: &str) -> Result<Range<Data>, NoCells> {
    read_cells(&mut book.sheets, name).map_err(|e| match e {
        NoCells::Unreadable if book.left.get() == 0 => NoCells::Refused(damaged()),
        e => e,
    })
}

fn read_cells(book: &mut Sheets<Frugal<'_>>, name: &str) -> Result<Range<Data>, NoCells> {
    let empty = |e: &XlsxError| matches!(e, XlsxError::NotAWorksheet(_));
    let range = match book {
        Sheets::Xlsx(book) => match book.worksheet_cells_reader(name) {
            Ok(mut cells) => return gathered(name, || cells.next_cell()),
            Err(e) if empty(&e) => Ok(Range::default()),
            Err(e) => Err(Error::Xlsx(e)),
        },
        Sheets::Xlsb(book) => match book.worksheet_cells_reader(name) {
            Ok(mut cells) => return gathered(name, || cells.next_cell()),
            Err(e) => Err(Error::Xlsb(e)),
        },
        old => old.worksheet_range(name),
    };
    let range = range.map_err(|_| NoCells::Unreadable)?;
    if !fits(range.height(), range.width()) {
        let places = range.used_cells().map(|(r, c, _)| (r as u32, c as u32));
        return Err(NoCells::Refused(too_far_apart(places, name)));
    }
    Ok(range)
}

fn gathered<'a, E>(
    name: &str,
    mut next: impl FnMut() -> Result<Option<Cell<DataRef<'a>>>, E>,
) -> Result<Range<Data>, NoCells> {
    let mut cells: Vec<Cell<DataRef<'a>>> = vec![];
    let mut text = 0;
    while let Some(cell) = next().map_err(|_| NoCells::Unreadable)? {
        text += match cell.get_value() {
            DataRef::Empty => continue,
            DataRef::SharedString(s) => s.len() as u64,
            DataRef::String(s) => s.len() as u64,
            _ => 0,
        };
        if cells.len() == MAX_CELLS {
            return Err(NoCells::Refused(CoreError::data("too_many_cells", "")));
        }
        if text > MAX_TEXT {
            return Err(NoCells::Refused(grows()));
        }
        cells.push(cell);
    }
    let places = || cells.iter().map(Cell::get_position);
    let length = |of: fn((u32, u32)) -> u32| {
        let ends = places().map(of).min().zip(places().map(of).max());
        ends.map_or(0, |(first, last)| (last - first) as usize + 1)
    };
    if !fits(length(|p| p.0), length(|p| p.1)) {
        return Err(NoCells::Refused(too_far_apart(places(), name)));
    }
    let own = |c: Cell<DataRef<'a>>| Cell::new(c.get_position(), c.get_value().clone().into());
    Range::from_sparse(cells.into_iter().map(own).collect()).map_err(|_| NoCells::Unreadable)
}

/// The places in these columns that hold a formula. `None` when the file does not say, or not soon enough.
pub(crate) fn formulas(
    book: &mut Book<'_>,
    name: &str,
    columns: &HashSet<u32>,
) -> Option<HashSet<(u32, u32)>> {
    let start = Instant::now();
    let (mut found, mut text) = (HashSet::new(), 0);
    // Whether to go on.
    let mut add = |place: (u32, u32), length: usize| {
        if columns.contains(&place.1) {
            found.insert(place);
        }
        text += length as u64;
        found.len() <= MAX_CELLS && text <= MAX_TEXT && start.elapsed() < LONGEST_SEARCH
    };
    match &mut book.sheets {
        Sheets::Xlsx(book) => {
            let mut cells = book.worksheet_cells_reader(name).ok()?;
            while let Some(cell) = cells.next_formula().ok()? {
                let length = cell.get_value().len();
                let more = match length {
                    0 => start.elapsed() < LONGEST_SEARCH,
                    _ => add(cell.get_position(), length),
                };
                if !more {
                    return None;
                }
            }
        }
        // A formula that several cells share is empty here, but it is one.
        Sheets::Xlsb(book) => {
            let mut cells = book.worksheet_cells_reader(name).ok()?;
            while let Some(cell) = cells.next_formula().ok()? {
                if !add(cell.get_position(), cell.get_value().len()) {
                    return None;
                }
            }
        }
        old => {
            let range = old.worksheet_formula(name).ok()?;
            let (top, left) = range.start()?;
            for (row, column, _) in range.used_cells() {
                add((top + row as u32, left + column as u32), 0);
            }
        }
    }
    Some(found)
}

// ---- The parts of a packed file ----

/// What a part is to the reader, by the names that it looks for itself.
enum Role {
    /// The list of texts.
    Strings,
    /// Styles, names of sheets and links: read whole into lists.
    List,
    /// Cells, and what is not read at all.
    Other,
}

/// The last word of a path. Some programs write `xl\\workbook.xml` or `XL/workbook.xml`.
fn base(path: &str) -> String {
    let path = path.replace('\\', "/").to_ascii_lowercase();
    path.rsplit('/').next().unwrap_or_default().to_string()
}

fn role(base: &str, linked: &HashSet<String>) -> Role {
    match base {
        "sharedstrings.xml" | "sharedstrings.bin" => Role::Strings,
        "styles.xml" | "styles.bin" | "workbook.xml" | "workbook.bin" | "theme1.xml" => Role::List,
        _ if base.ends_with(".rels") || base.starts_with("externallink") => Role::List,
        _ if linked.contains(base) => Role::List,
        _ => Role::Other,
    }
}

/// One part of a packed file. `None` when it cannot be unpacked: the reader fails there too, if it needs it.
fn part_at<'a, 'b>(
    archive: &'a mut ZipArchive<Cursor<&'b [u8]>>,
    i: usize,
) -> CoreResult<Option<ZipFile<'a, Cursor<&'b [u8]>>>> {
    match archive.by_index(i).map_err(|e| (e.to_string(), unread(e))) {
        Ok(part) => Ok(Some(part)),
        Err((text, e)) if text.to_lowercase().contains("password") => Err(e),
        Err(_) => Ok(None),
    }
}

/// Unpacks every part once without keeping it. What an archive says about its sizes need not be true.
fn check_parts(bytes: &[u8]) -> CoreResult<()> {
    let mut archive = ZipArchive::new(Cursor::new(bytes)).map_err(unread)?;
    let mut said = 0u64;
    for i in 0..archive.len() {
        said = said.saturating_add(archive.by_index_raw(i).map_err(unread)?.size());
    }
    if said > MAX_UNPACKED {
        return Err(grows());
    }
    // The workbook can have any name, and so can the sheets of an .xlsb file. Links lead to them.
    let mut linked = HashSet::new();
    let mut binary = HashSet::from(["workbook.bin".to_string()]);
    for i in 0..archive.len() {
        let Some(part) = part_at(&mut archive, i)? else {
            continue;
        };
        let into = match base(&String::from_utf8_lossy(part.name_raw())).as_str() {
            ".rels" => &mut linked,
            "workbook.bin.rels" => &mut binary,
            _ => continue,
        };
        each_tag(part.take(MAX_LIST_PART), |e| {
            let target = e.try_get_attribute("Target").ok().flatten();
            into.extend(target.map(|t| base(&t.value)));
        });
    }
    let mut left = MAX_UNPACKED;
    for i in 0..archive.len() {
        let Some(part) = part_at(&mut archive, i)? else {
            continue;
        };
        let name = base(&String::from_utf8_lossy(part.name_raw()));
        let is_binary = name.ends_with(".bin");
        let role = role(&name, &linked);
        // A damaged part that nobody reads does no harm, and the reader notices the others itself.
        let (size, tags) = measured(part, left)?;
        left = left.checked_sub(size).ok_or_else(grows)?;
        let too_large = match role {
            Role::Strings if is_binary => size > MAX_BINARY_STRINGS_PART,
            Role::Strings => {
                size > MAX_STRINGS_PART
                    // Fewer bytes than this cannot hold too many.
                    || (size > 5 * MAX_STRINGS as u64 && {
                        let mut strings = 0;
                        let part = archive.by_index(i).map_err(unread)?;
                        each_tag(part, |e| {
                            strings += usize::from(e.local_name().as_ref() == "si");
                        });
                        strings > MAX_STRINGS
                    })
            }
            Role::List => size > MAX_LIST_PART || (!is_binary && tags > MAX_LIST_TAGS),
            Role::Other => false,
        };
        if too_large {
            return Err(grows());
        }
        // Settings of a printer end in .bin as well, but they are not made of records.
        if binary.contains(&name) {
            check_records(archive.by_index(i).map_err(unread)?)?;
        }
    }
    Ok(())
}

/// The bytes and the tags of one part. It ends early past `most` bytes.
fn measured(mut part: impl Read, most: u64) -> CoreResult<(u64, u64)> {
    let mut piece = vec![0; 1 << 16];
    let (mut size, mut tags, mut stretch) = (0, 0, 0);
    while let Ok(n @ 1..) = part.read(&mut piece) {
        let piece = &piece[..n];
        size += n as u64;
        tags += piece.iter().filter(|b| **b == b'<').count() as u64;
        stretch = match piece.iter().rposition(|b| *b == b'<') {
            Some(at) => (n - at) as u64,
            None => stretch + n as u64,
        };
        if stretch > MAX_STRETCH || size > most {
            return Err(grows());
        }
    }
    Ok((size, tags))
}

/// Formulas in a part of an .xlsb file. The reader writes them out letter by letter, and one that is as long
/// as a book would keep it busy for ever. Excel allows 16,384 bytes.
fn check_records(part: impl Read) -> CoreResult<()> {
    const MOST: u64 = 100_000;
    let mut part = BufReader::new(part);
    let mut byte = || {
        let mut one = [0];
        part.read_exact(&mut one).ok().map(|()| u64::from(one[0]))
    };
    let mut work = 0;
    loop {
        let Some(first) = byte() else { return Ok(()) };
        let second = if first & 0x80 != 0 {
            byte().unwrap_or(0)
        } else {
            0
        };
        let kind = (first & 0x7F) + ((second & 0x7F) << 7);
        let mut length = 0;
        for i in 0..4 {
            let Some(b) = byte() else { return Ok(()) };
            length += (b & 0x7F) << (7 * i);
            if b & 0x80 == 0 {
                break;
            }
        }
        let is_name = kind == 0x27;
        if is_name {
            work += length * length;
        }
        if (is_name || matches!(kind, 0x08..=0x0B | 0x1AA | 0x1AB)) && length > MOST
            || work > MOST * MOST
        {
            return Err(damaged());
        }
        for _ in 0..length {
            if byte().is_none() {
                return Ok(());
            }
        }
    }
}

/// A reader that goes through a text as `calamine` does.
fn xml<R: Read>(part: R) -> quick_xml::Reader<BufReader<R>> {
    let mut xml = quick_xml::Reader::from_reader(BufReader::new(part));
    let config = xml.config_mut();
    config.check_end_names = false;
    config.expand_empty_elements = true;
    xml
}

/// Every element that starts, until the text ends or cannot be read.
fn each_tag(part: impl Read, mut each: impl FnMut(&BytesStart<'_>)) {
    let (mut xml, mut held) = (xml(part), vec![]);
    loop {
        held.clear();
        match xml.read_event_into(&mut held) {
            Ok(Event::Start(e)) => each(&e),
            Ok(Event::Eof) | Err(_) => return,
            Ok(_) => {}
        }
    }
}

/// The rows that a sheet of an .xlsx file does not show.
pub(crate) fn hidden_rows(bytes: &[u8], sheet: &str) -> Option<Vec<usize>> {
    let mut archive = ZipArchive::new(Cursor::new(bytes)).ok()?;
    let own = |e: &BytesStart<'_>, key: &str| -> Option<String> {
        let attribute = e.try_get_attribute(key).ok()??;
        let text = quick_xml::escape::unescape(&attribute.value).ok()?;
        Some(text.into_owned())
    };
    let mut id = None;
    each_tag(archive.by_name("xl/workbook.xml").ok()?, |e| {
        if id.is_none() && e.local_name().as_ref() == "sheet" {
            let named = own(e, "name").as_deref() == Some(sheet);
            id = named.then(|| own(e, "r:id"));
        }
    });
    let id = id??;
    let mut target = None;
    each_tag(archive.by_name("xl/_rels/workbook.xml.rels").ok()?, |e| {
        let here = e.local_name().as_ref() == "Relationship";
        if target.is_none() && here && own(e, "Id").as_deref() == Some(&id) {
            target = Some(own(e, "Target"));
        }
    });
    let target = target??;
    let path = match target.strip_prefix('/') {
        Some(whole) => whole.to_string(),
        None => format!("xl/{target}"),
    };
    let (mut last, mut hidden) = (0usize, vec![]);
    each_tag(archive.by_name(&path).ok()?, |e| {
        if e.local_name().as_ref() != "row" {
            return;
        }
        // A row without a number follows the one before it.
        let number = own(e, "r").and_then(|r| r.parse().ok());
        last = number.unwrap_or(last.saturating_add(1));
        if matches!(own(e, "hidden").as_deref(), Some("1" | "true")) {
            hidden.push(last);
        }
    });
    Some(hidden)
}

// ---- OpenDocument ----

/// One table of an OpenDocument file. A row or a cell can say how often it is repeated, and the reader
/// writes all of them out.
#[derive(Default)]
struct Repeats {
    name: String,
    /// The row that comes next.
    row: u64,
    /// Rows from the first to the last with something in them, and the same for columns.
    rows: Option<(u64, u64)>,
    columns: Option<(u64, u64)>,
    /// Cells with something in them.
    filled: u64,
    /// Cells of the rows before these are repeated.
    written: u64,
}

fn check_open_document(bytes: &[u8]) -> CoreResult<()> {
    const ROWS: u64 = 1_048_576;
    const COLUMNS: u64 = 16_384;
    let mut archive = ZipArchive::new(Cursor::new(bytes)).map_err(unread)?;
    let content = archive.by_name("content.xml").map_err(unread)?;
    let (mut xml, mut held) = (xml(content), vec![]);
    let own = |e: &BytesStart<'_>, key: &str| -> Option<String> {
        let found = e.try_get_attribute(key).ok().flatten();
        found.map(|a| a.value.to_string())
    };
    let times = |e: &BytesStart<'_>, key: &str| own(e, key).and_then(|n| n.parse::<u64>().ok());
    let mut table = Repeats::default();
    let (mut cells, mut text, mut lists) = (0u64, 0u64, 0u64);
    // The open row: how often it stands there, its columns so far, and the empty ones after them.
    let (mut row_times, mut column, mut empty) = (1u64, 0u64, 0u64);
    // The open cell: how often it stands there, whether it is filled, and its letters.
    let mut open: Option<(u64, bool, u64)> = None;
    loop {
        held.clear();
        match xml.read_event_into(&mut held) {
            Ok(Event::Start(e)) => match e.name().as_ref() {
                "table:table" => {
                    table = Repeats {
                        name: own(&e, "table:name").unwrap_or_default(),
                        ..Repeats::default()
                    };
                }
                "table:table-row" => {
                    let wanted = times(&e, "table:number-rows-repeated").unwrap_or(1);
                    row_times = wanted.min(ROWS.saturating_sub(table.row));
                    (column, empty) = (0, 0);
                }
                "table:table-cell" | "table:covered-table-cell" => {
                    let wanted = times(&e, "table:number-columns-repeated").unwrap_or(1);
                    let (mut filled, mut letters) = (false, 0);
                    for a in e.attributes().flatten() {
                        match a.key.as_ref() {
                            "office:value" | "office:boolean-value" => filled = true,
                            "office:value-type" | "calcext:value-type" => {
                                filled |= matches!(&*a.value, "string" | "error");
                            }
                            "office:string-value"
                            | "office:date-value"
                            | "office:time-value"
                            | "table:formula" => {
                                filled = true;
                                letters += a.value.len() as u64;
                            }
                            _ => {}
                        }
                    }
                    open = Some((wanted, filled, letters));
                }
                "text:s" => {
                    if let Some((_, _, letters)) = &mut open {
                        *letters += times(&e, "text:c").unwrap_or(1).min(32_767);
                    }
                }
                "style:style" | "table:named-range" | "table:named-expression" => lists += 1,
                _ => {}
            },
            Ok(Event::Text(t)) => {
                if let Some((_, _, letters)) = &mut open {
                    *letters += t.len() as u64;
                }
            }
            Ok(Event::End(e)) => match e.name().as_ref() {
                "table:table-cell" | "table:covered-table-cell" => {
                    let Some((wanted, filled, letters)) = open.take() else {
                        continue;
                    };
                    column += empty.min(COLUMNS.saturating_sub(column));
                    let here = wanted.min(COLUMNS.saturating_sub(column));
                    empty = if filled { 0 } else { here };
                    if filled && here > 0 {
                        let (first, last) = table.columns.unwrap_or((column, 0));
                        table.columns = Some((first.min(column), last.max(column + here)));
                        table.filled += here.saturating_mul(row_times);
                        let (first, _) = table.rows.unwrap_or((table.row, 0));
                        table.rows = Some((first, table.row + row_times));
                        column += here;
                        text += letters
                            .saturating_mul(here)
                            .saturating_mul(row_times.max(1));
                    }
                }
                "table:table-row" => {
                    table.row += row_times;
                    table.written += column;
                }
                "table:table" => {
                    let length = |ends: Option<(u64, u64)>| ends.map_or(0, |(a, b)| b - a);
                    cells += table.written + length(table.rows) * length(table.columns);
                }
                _ => {}
            },
            // The reader says what is wrong with the file.
            Ok(Event::Eof) | Err(_) => return Ok(()),
            Ok(_) => {}
        }
        if text > MAX_TEXT || lists > MAX_LIST_TAGS {
            return Err(grows());
        }
        if table.filled > MAX_OPEN_DOCUMENT_CELLS {
            return Err(CoreError::data("too_many_cells", ""));
        }
        if cells + table.written > MAX_OPEN_DOCUMENT_CELLS {
            return Err(CoreError::data("far_cell", table.name));
        }
    }
}

// ---- Excel before 2007 ----

/// Pieces of one record. Excel writes 8 KB in each, so a file of 100 MB has room for some twelve thousand.
const MOST_PIECES: usize = 50_000;

/// One record of an old Excel file, with the pieces that continue it.
struct Record<'a> {
    kind: u16,
    pieces: Vec<&'a [u8]>,
}

fn number(bytes: &[u8], at: usize) -> Option<usize> {
    let two = bytes.get(at..at + 2)?;
    Some(usize::from(u16::from_le_bytes([two[0], two[1]])))
}

impl<'a> Record<'a> {
    /// Takes the next record off the front.
    fn next(stream: &mut &'a [u8]) -> Option<Self> {
        const CONTINUES: usize = 0x003C;
        let mut one = |wanted: Option<usize>| {
            let kind = number(stream, 0)?;
            if wanted.is_some_and(|w| w != kind) {
                return None;
            }
            let end = 4 + number(stream, 2)?;
            let body = stream.get(4..end)?;
            *stream = &stream[end..];
            Some((kind as u16, body))
        };
        let (kind, body) = one(None)?;
        let mut pieces = vec![body];
        while pieces.len() <= MOST_PIECES {
            let Some((_, body)) = one(Some(CONTINUES)) else {
                break;
            };
            pieces.push(body);
        }
        Some(Self { kind, pieces })
    }
}

/// The letters of each text in the list of texts. It ends where the reader would call the list damaged.
fn text_lengths(pieces: &[&[u8]]) -> Vec<u32> {
    let mut lengths = vec![];
    let mut later = pieces.iter().skip(1);
    let Some(mut now) = pieces[0].get(8..) else {
        return lengths;
    };
    let mut one = || -> Option<u32> {
        if now.is_empty() {
            now = later.next()?;
            if now.is_empty() {
                return Some(0);
            }
        }
        let letters = number(now, 0)?;
        let flags = *now.get(2)?;
        now = &now[3..];
        let mut after = 0;
        if flags & 8 != 0 {
            after += 4 * number(now, 0)?;
            now = &now[2..];
        }
        if flags & 4 != 0 {
            after += number(now, 0)? + (number(now, 2)? << 16);
            now = &now[4..];
        }
        let (mut left, mut wide) = (letters, flags & 1 != 0);
        loop {
            let size = if wide { 2 } else { 1 };
            let here = left.min(now.len() / size);
            now = &now[here * size..];
            left -= here;
            if left == 0 {
                break;
            }
            now = later.next()?;
            wide = now.first()? & 1 != 0;
            now = &now[1..];
        }
        // What follows the letters can go on in later pieces.
        while after > now.len() {
            after -= now.len();
            now = later.next()?;
        }
        now = &now[after..];
        Some(letters as u32)
    };
    while let Some(length) = one() {
        lengths.push(length);
    }
    lengths
}

/// These files are not packed, but a cell only says which text of a list it shows, and a sheet only where in
/// the file it begins.
fn check_old(bytes: &[u8]) -> CoreResult<()> {
    /// Letters of formulas, and letters moved while they are written.
    const MOST_FORMULAS: u64 = 1 << 30;
    const MOST_MOVES: u64 = 200_000_000_000;
    let mut file = cfb::CompoundFile::open(Cursor::new(bytes)).map_err(unread)?;
    let book = file.open_stream("Workbook");
    let mut book = book.or_else(|_| file.open_stream("Book")).map_err(unread)?;
    let mut stream = vec![];
    let most = bytes.len() as u64;
    let read = (&mut book).take(most + 1).read_to_end(&mut stream);
    if read.map_err(unread)? as u64 > most {
        return Err(damaged());
    }

    let (mut lengths, mut sheets, mut longest_name) = (vec![], vec![], 0);
    let mut rest = &stream[..];
    while let Some(record) = Record::next(&mut rest) {
        if record.pieces.len() > MOST_PIECES {
            return Err(damaged());
        }
        let body = record.pieces[0];
        match record.kind {
            0x00FC => lengths = text_lengths(&record.pieces),
            0x0085 => {
                sheets.extend(number(body, 0).zip(number(body, 2)));
                longest_name = longest_name.max(body.get(6).copied().unwrap_or(0));
            }
            0x0018 => longest_name = longest_name.max(body.get(3).copied().unwrap_or(0)),
            0x000A => break,
            _ => {}
        }
    }
    // What a byte of a formula can become: a place such as $A$1, or a name.
    let growth = 4 + u64::from(longest_name) / 5;
    let (mut read, mut text, mut formulas, mut moves) = (0, 0u64, 0u64, 0u64);
    for (low, high) in sheets {
        let mut rest = stream.get(low + (high << 16)..).unwrap_or_default();
        // Charts inside the sheet have records of their own.
        let (mut begun, mut inside) = (false, 0usize);
        let (mut sharing, mut shared) = (0u64, 0u64);
        while let Some(record) = Record::next(&mut rest) {
            read += record.pieces.iter().map(|p| 4 + p.len()).sum::<usize>();
            if read > 2 * stream.len() || record.pieces.len() > MOST_PIECES {
                return Err(damaged());
            }
            let body = record.pieces[0];
            match (record.kind, inside) {
                (0x0809, _) if begun => inside += 1,
                (0x0809, _) => begun = true,
                (0x000A, 0) => break,
                (0x000A, _) => inside -= 1,
                (_, 1..) => {}
                (0x00FD, _) => {
                    let which = number(body, 6).zip(number(body, 8));
                    let which = which.map(|(low, high)| low + (high << 16));
                    let length = which.and_then(|i| lengths.get(i)).copied();
                    text += u64::from(length.unwrap_or(0));
                }
                (0x0204 | 0x00D6, _) => text += number(body, 6).unwrap_or(0) as u64,
                (0x0207, _) => text += number(body, 0).unwrap_or(0) as u64,
                (0x0006, _) if body.get(22) == Some(&1) => sharing += 1,
                (0x0006, _) => {
                    let length = body.len().saturating_sub(20) as u64;
                    formulas += length * growth;
                    moves += length * length * growth;
                }
                (0x04BC | 0x0221, _) => shared = shared.max(body.len() as u64),
                _ => {}
            }
        }
        formulas = formulas.saturating_add(sharing * shared * growth);
        moves = moves.saturating_add(sharing * shared * shared * growth);
        // A letter takes two bytes in Arabic.
        if 2 * text > MAX_TEXT || formulas > MOST_FORMULAS || moves > MOST_MOVES {
            return Err(grows());
        }
    }
    Ok(())
}
