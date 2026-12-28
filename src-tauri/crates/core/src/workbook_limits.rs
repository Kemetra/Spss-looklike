//! What an Excel or OpenDocument file may grow to while it is read. These files are packed: a small one
//! can hold gigabytes of nothing, or one long text that a million cells show. `calamine` reads whatever a
//! file holds, so what is known to grow is counted first, and a file that is past a limit is not handed over.
//! What nobody thought of is left to the time that a file may take, which `Frugal` watches. That
//! ends work without end, but it is no limit to the memory.
//!
//! The limits lie above the largest table that the app opens (`dataset.rs`). Within them a file that is
//! made for it can still take some gigabytes and a minute or two.

use crate::dataset::{fits, too_far_apart, Region, MAX_CELLS};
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
/// Tags of one sheet. A cell with a formula has six, and five million cells are the most that the app opens.
const MAX_SHEET_TAGS: u64 = 150_000_000;
/// Formulas of a sheet that hold for a range. The reader keeps them all, also those without a letter.
const MAX_RANGE_FORMULAS: u64 = 10_000_000;
/// Bytes without a new tag. The reader holds them all at once, and a cell of Excel has 32,767 letters.
const MAX_STRETCH: u64 = 64 << 20;
/// Cells of all sheets together, empty ones between others included, where a reader opens every sheet.
const MAX_OLD_CELLS: usize = 50_000_000;
const MAX_OPEN_DOCUMENT_CELLS: u64 = 25_000_000;
const MAX_OPEN_DOCUMENT_ROWS: u64 = 10_000_000;
/// Formulas are only looked for to give a hint, so the search ends when it takes too long.
const LONGEST_SEARCH: Duration = Duration::from_secs(20);
/// All reading of one workbook together. A slow computer needs a minute for the largest table.
const LONGEST_READING: Duration = Duration::from_secs(240);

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

/// The bytes of a file, which can be read a few times over and no more, and not for ever. A small file can
/// list one large part as thousands of sheets.
pub(crate) struct Frugal<'a> {
    bytes: Cursor<&'a [u8]>,
    left: Rc<cell::Cell<u64>>,
    start: Instant,
}

impl Read for Frugal<'_> {
    fn read(&mut self, into: &mut [u8]) -> std::io::Result<usize> {
        let n = self.bytes.read(into)?;
        let left = self.left.get().checked_sub(n as u64);
        let left = left.filter(|_| self.start.elapsed() < LONGEST_READING);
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
    let start = Instant::now();
    // The reader ended because the file is read too often or for too long.
    let spent = |e: CoreError| if left.get() == 0 { grows() } else { e };
    let again = || {
        left.set(4 * bytes.len() as u64 + (1 << 16));
        Frugal {
            bytes: Cursor::new(bytes),
            left: left.clone(),
            start,
        }
    };
    let sheets = if !bytes.starts_with(b"PK") {
        check_old(bytes)?;
        let mut options = XlsOptions::default();
        options.max_cells = MAX_OLD_CELLS;
        match Xls::new_with_options(again(), options) {
            Ok(book) => Sheets::Xls(book),
            Err(calamine::XlsError::CellLimitExceeded { .. }) => return Err(grows()),
            Err(e) => return Err(spent(unread(e))),
        }
    } else {
        check_parts(bytes)?;
        if let Ok(book) = open_workbook_from_rs(again()) {
            Sheets::Xlsx(book)
        } else if left.get() == 0 {
            return Err(grows());
        } else if let Ok(book) = open_workbook_from_rs(again()) {
            Sheets::Xlsb(book)
        } else {
            check_open_document(bytes)?;
            let book = open_workbook_from_rs(again());
            Sheets::Ods(book.map_err(|e: calamine::OdsError| spent(unread(e)))?)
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
        NoCells::Unreadable if book.left.get() == 0 => NoCells::Refused(grows()),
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
            DataRef::String(s) | DataRef::DateTimeIso(s) | DataRef::DurationIso(s) => {
                s.len() as u64
            }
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
#[derive(Clone, Copy, PartialEq)]
enum Role {
    /// The list of texts.
    Strings,
    /// Styles, names of sheets and links: read whole into lists.
    List,
    /// Cells.
    Sheet,
    /// Pictures, data models and whatever else the reader leaves alone.
    Unread,
}

/// The last word of a path. Some programs write `xl\\workbook.xml` or `XL/workbook.xml`.
fn base(path: &str) -> String {
    let path = path.replace('\\', "/").to_ascii_lowercase();
    path.rsplit('/').next().unwrap_or_default().to_string()
}

fn role(base: &str, linked: &HashSet<String>, sheets: &HashSet<String>) -> Role {
    match base {
        "sharedstrings.xml" | "sharedstrings.bin" => Role::Strings,
        "styles.xml" | "styles.bin" | "workbook.xml" | "workbook.bin" | "theme1.xml" => Role::List,
        "manifest.xml" | "[content_types].xml" => Role::List,
        _ if base.ends_with(".rels") || base.starts_with("externallink") => Role::List,
        _ if linked.contains(base) => Role::List,
        "content.xml" => Role::Sheet,
        _ if sheets.contains(base) => Role::Sheet,
        _ => Role::Unread,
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
    let mut left = MAX_UNPACKED;
    let mut parts = vec![];
    for i in 0..archive.len() {
        // A damaged part that nobody reads does no harm, and the reader notices the others itself.
        let Some(part) = part_at(&mut archive, i)? else {
            continue;
        };
        let name = base(&String::from_utf8_lossy(part.name_raw()));
        let about = measured(part, left);
        left = left.checked_sub(about.size).ok_or_else(grows)?;
        parts.push((i, name, about));
    }
    // The workbook can have any name, and so can its sheets. Links lead to them.
    let mut linked = HashSet::from(["workbook.xml".to_string(), "workbook.bin".to_string()]);
    let mut sheets = HashSet::new();
    // The parts of an .xlsb file that are made of records with formulas or names in them.
    let mut binary = HashSet::from(["workbook.bin".to_string()]);
    let is_root = |name: &str| name == ".rels";
    for root in [true, false] {
        for (i, name, _) in parts.iter().filter(|(_, name, _)| is_root(name) == root) {
            let Some(of) = name.strip_suffix(".rels") else {
                continue;
            };
            if !root && !linked.contains(of) {
                continue;
            }
            let part = archive.by_index(*i).map_err(unread)?;
            each_tag(part.take(MAX_LIST_PART), |e| {
                for (_, value) in pairs(e).filter(|(key, _)| *key == "Target") {
                    // The reader takes some links as they are written, and others by what their signs mean.
                    for target in plain(value).into_iter().chain([value.to_string()]) {
                        // It goes by the folder as well.
                        let folder = target.split('/').next().unwrap_or_default();
                        let is_read = folder.ends_with("sheets") || folder == "externalLinks";
                        if of == "workbook.bin" && is_read {
                            binary.insert(base(&target));
                        }
                        let into = if root { &mut linked } else { &mut sheets };
                        into.insert(base(&target));
                    }
                }
            });
        }
    }
    let mut names = Names::default();
    for (i, name, about) in &parts {
        let is_binary = name.ends_with(".bin");
        let role = role(name, &linked, &sheets);
        let too_large = match role {
            Role::Strings if is_binary => about.size > MAX_BINARY_STRINGS_PART,
            Role::Strings => {
                about.size > MAX_STRINGS_PART
                    // Fewer bytes than this cannot hold too many.
                    || (about.size > 5 * MAX_STRINGS as u64 && {
                        let mut strings = 0;
                        each_tag(archive.by_index(*i).map_err(unread)?, |e| {
                            strings += usize::from(e.local_name().as_ref() == "si");
                        });
                        strings > MAX_STRINGS
                    })
            }
            Role::List => about.size > MAX_LIST_PART || (!is_binary && about.tags > MAX_LIST_TAGS),
            Role::Sheet if is_binary => false,
            Role::Sheet => about.tags > MAX_SHEET_TAGS || about.ranges > MAX_RANGE_FORMULAS,
            Role::Unread => false,
        };
        let long = role != Role::Unread && !is_binary && about.stretch > MAX_STRETCH;
        if too_large || long {
            return Err(grows());
        }
        if name == "styles.xml" {
            check_styles(archive.by_index(*i).map_err(unread)?)?;
        }
        if binary.contains(name) {
            names.add(archive.by_index(*i).map_err(unread)?)?;
        }
    }
    names.check()
}

/// What one part holds.
#[derive(Default)]
struct Measured {
    size: u64,
    tags: u64,
    /// The most bytes without a new tag.
    stretch: u64,
    /// Places that say of a formula that it is shared or belongs to a range.
    ranges: u64,
}

/// Counts one part. It ends early past `most` bytes.
fn measured(mut part: impl Read, most: u64) -> Measured {
    let mut piece = vec![0; 1 << 16];
    let (mut about, mut stretch) = (Measured::default(), 0);
    while let Ok(n @ 1..) = part.read(&mut piece) {
        let piece = &piece[..n];
        about.size += n as u64;
        about.tags += memchr::memchr_iter(b'<', piece).count() as u64;
        for word in [&b"array"[..], b"shared"] {
            let after = memchr::memmem::find_iter(piece, word).map(|at| piece.get(at + word.len()));
            about.ranges += after.filter(|c| matches!(c, Some(b'"' | b'\''))).count() as u64;
        }
        stretch = match memchr::memrchr(b'<', piece) {
            Some(at) => (n - at) as u64,
            None => stretch + n as u64,
        };
        about.stretch = about.stretch.max(stretch);
        if about.size > most {
            break;
        }
    }
    about
}

/// The reader gives each style of a cell its own copy of the name of a font and of the form of a number.
fn check_styles(part: impl Read) -> CoreResult<()> {
    let (mut longest, mut styles) = (0, 0u64);
    each_tag(part, |e| {
        styles += u64::from(e.local_name().as_ref() == "xf");
        longest = pairs(e)
            .map(|(_, value)| value.len() as u64)
            .fold(longest, u64::max);
    });
    match longest.saturating_mul(styles) > MAX_TEXT {
        true => Err(grows()),
        false => Ok(()),
    }
}

/// Names and formulas in the parts of an .xlsb file. The reader writes the formula of each name out when it
/// opens the file, with the names of sheets and of other names in it.
#[derive(Default)]
struct Names {
    /// Letters of the longest name.
    longest: u64,
    /// Bytes of the formulas, and places that become the name of a sheet.
    formulas: u64,
    places: u64,
    /// The length of each formula times itself: its letters are moved for each sign in it.
    moves: u64,
}

impl Names {
    fn add(&mut self, part: impl Read) -> CoreResult<()> {
        /// Bytes of one formula, with the text that it gave. Excel allows 16,384, and 32,767 letters.
        const MOST: u64 = 100_000;
        let mut part = BufReader::new(part);
        let byte = |part: &mut BufReader<_>| {
            let mut one = [0];
            Read::read_exact(part, &mut one)
                .ok()
                .map(|()| u64::from(one[0]))
        };
        let mut body = vec![];
        while let Some(first) = byte(&mut part) {
            let more = first & 0x80 != 0;
            let second = if more {
                byte(&mut part).unwrap_or(0)
            } else {
                0
            };
            let kind = (first & 0x7F) + ((second & 0x7F) << 7);
            let mut length = 0;
            for i in 0..4 {
                let Some(b) = byte(&mut part) else {
                    return Ok(());
                };
                length += (b & 0x7F) << (7 * i);
                if b & 0x80 == 0 {
                    break;
                }
            }
            match kind {
                // Formulas of cells and of ranges, a sheet, a name, and the sheets of another file.
                0x08..=0x0B | 0x1AA | 0x1AB if length > MOST => return Err(damaged()),
                0x9C | 0x27 if length > MOST => return Err(damaged()),
                0x16A => self.places += length / 12,
                _ => {}
            }
            if !matches!(kind, 0x9C | 0x27 | 0x167) {
                let skipped = std::io::copy(&mut (&mut part).take(length), &mut std::io::sink());
                if skipped.ok() != Some(length) {
                    return Ok(());
                }
                continue;
            }
            body.clear();
            let read = (&mut part).take(length).read_to_end(&mut body);
            if read.ok() != Some(length as usize) {
                return Ok(());
            }
            let count = |at: usize| -> u64 {
                let four = body.get(at..).and_then(|b| b.first_chunk());
                four.map_or(0, |four| u64::from(u32::from_le_bytes(*four)))
            };
            match kind {
                // The letters stand after a link, which is short.
                0x9C => self.longest = self.longest.max(length / 2),
                0x27 => {
                    self.longest = self.longest.max(count(9));
                    // The formula comes after the name, and its length before it.
                    let formula = count(13 + 2 * count(9) as usize).min(length);
                    self.formulas += formula;
                    self.moves += formula * formula;
                }
                _ => {
                    let mut at = 4;
                    while at + 4 <= body.len() {
                        self.longest = self.longest.max(count(at));
                        at = at.saturating_add(4 + 2 * count(at) as usize);
                    }
                }
            }
        }
        Ok(())
    }

    fn check(&self) -> CoreResult<()> {
        const MOST_MOVES: u64 = 400_000_000_000;
        // A letter takes up to three bytes. A place takes five bytes at least, and a number of nine bytes can
        // have three hundred digits.
        let name = self.longest.saturating_mul(3);
        let growth = 35 + name / 5;
        let text =
            (self.formulas.saturating_mul(growth)).saturating_add(self.places.saturating_mul(name));
        match text > MAX_TEXT || self.moves.saturating_mul(growth) > MOST_MOVES {
            true => Err(grows()),
            false => Ok(()),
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

/// The keys and values of a tag, cut as `calamine` cuts them: also a key that stands there twice. It gives
/// the file up at a tag that does not go on like this.
fn pairs<'a>(e: &'a BytesStart<'_>) -> impl Iterator<Item = (&'a str, &'a str)> {
    let mut rest = e.attributes_raw();
    std::iter::from_fn(move || {
        let (key, after) = rest.split_once('=')?;
        let after = after.trim_ascii_start();
        let quote = after.chars().next().filter(|c| matches!(c, '"' | '\''))?;
        let (value, after) = after[1..].split_once(quote).unwrap_or((&after[1..], ""));
        rest = after;
        Some((key.trim_ascii(), value))
    })
}

fn plain(value: &str) -> Option<String> {
    let text = quick_xml::escape::unescape(value).ok()?;
    Some(text.into_owned())
}

/// What a tag says under this key.
fn own(e: &BytesStart<'_>, key: &str) -> Option<String> {
    plain(pairs(e).find(|(k, _)| *k == key)?.1)
}

/// Merged cells that are kept of a sheet. Only the person who looks at the file hears of them.
const MOST_MERGED: usize = 100_000;

/// How a sheet of an .xlsx file is laid out.
#[derive(Default)]
pub(crate) struct Layout {
    /// The rows that it does not show.
    pub hidden: Vec<usize>,
    pub merged: Vec<Region>,
}

/// "B7": its row and its column, counted from 0.
fn place_of(cell: &str) -> Option<(u32, u32)> {
    let digits = cell.find(|c: char| c.is_ascii_digit())?;
    let (letters, row) = cell.split_at(digits);
    let column = letters.bytes().try_fold(0u32, |so_far, b| {
        let letter = b.is_ascii_uppercase().then(|| u32::from(b - b'A') + 1)?;
        so_far.checked_mul(26)?.checked_add(letter)
    })?;
    let row: u32 = row.parse().ok()?;
    Some((row.checked_sub(1)?, column.checked_sub(1)?))
}

fn region_of(cells: &str) -> Option<Region> {
    let (first, last) = cells.split_once(':')?;
    let ((top, left), (bottom, right)) = (place_of(first)?, place_of(last)?);
    Some([top, left, bottom, right])
}

/// The merged cells of a sheet of an old Excel file. The other readers do not say them here.
pub(crate) fn merged_cells(book: &Book<'_>, sheet: &str) -> Vec<Region> {
    let Sheets::Xls(old) = &**book else {
        return vec![];
    };
    let merged = old.merge_cells_by_sheet_name(sheet).unwrap_or_default();
    let ends = merged.iter().take(MOST_MERGED);
    ends.map(|m| [m.start.0, m.start.1, m.end.0, m.end.1])
        .collect()
}

/// The hidden rows and the merged cells of a sheet of an .xlsx file.
pub(crate) fn layout(bytes: &[u8], sheet: &str) -> Option<Layout> {
    let mut archive = ZipArchive::new(Cursor::new(bytes)).ok()?;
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
    let (mut last, mut found) = (0usize, Layout::default());
    each_tag(archive.by_name(&path).ok()?, |e| {
        match e.local_name().as_ref() {
            "row" => {}
            "mergeCell" if found.merged.len() < MOST_MERGED => {
                let region = own(e, "ref").and_then(|cells| region_of(&cells));
                return found.merged.extend(region);
            }
            _ => return,
        }
        // A row without a number follows the one before it.
        let number = own(e, "r").and_then(|r| r.parse().ok());
        last = number.unwrap_or(last.saturating_add(1));
        if matches!(own(e, "hidden").as_deref(), Some("1" | "true")) {
            found.hidden.push(last);
        }
    });
    Some(found)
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

/// Where the reader stands in the text of an OpenDocument file. What stands where it does not look, such as a
/// table inside a cell, is nothing to it.
enum Place {
    Outside,
    Table,
    Row,
    /// A cell that is known by its text. It ends with the first end of any cell.
    Text(OpenCell),
    /// A cell that says what it holds. It ends where it was begun: the ends that are still to come.
    Value(OpenCell, String, u64),
}

/// How often a cell stands there, whether something is in it, and its letters.
struct OpenCell {
    times: u64,
    filled: bool,
    letters: u64,
}

/// A cell that begins, by the rules of the reader: the first value counts, and the last formula.
fn cell_of(e: &BytesStart<'_>) -> Place {
    let times = own(e, "table:number-columns-repeated").and_then(|n| n.parse().ok());
    let (mut value, mut formula) = (None, 0);
    let (mut is_text, mut is_error, mut is_blank) = (false, false, false);
    for (key, text) in pairs(e) {
        let length = text.len() as u64;
        match key {
            "office:value" | "office:boolean-value" if value.is_none() => value = Some(0),
            "office:string-value" | "office:date-value" | "office:time-value"
                if value.is_none() =>
            {
                value = Some(length);
                is_blank = key == "office:string-value" && length == 0;
            }
            "office:value-type" => {
                if value.is_none() {
                    is_text = text == "string";
                }
                is_error |= text == "error";
            }
            "calcext:value-type" => is_error |= text == "error",
            "table:formula" => formula = length,
            _ => {}
        }
    }
    let by_text = (value.is_none() && is_text) || (is_error && is_blank);
    let cell = OpenCell {
        times: times.unwrap_or(1),
        filled: by_text || value.is_some() || formula > 0,
        letters: value.unwrap_or(0) + formula,
    };
    match by_text {
        true => Place::Text(cell),
        false => Place::Value(cell, e.name().as_ref().to_string(), 1),
    }
}

fn check_open_document(bytes: &[u8]) -> CoreResult<()> {
    const ROWS: u64 = 1_048_576;
    const COLUMNS: u64 = 16_384;
    /// A table takes as much room as so many styles, also an empty one.
    const TABLE: u64 = 100;
    let mut archive = ZipArchive::new(Cursor::new(bytes)).map_err(unread)?;
    let content = archive.by_name("content.xml").map_err(unread)?;
    let (mut xml, mut held) = (xml(content), vec![]);
    let times = |e: &BytesStart<'_>, key: &str| own(e, key).and_then(|n| n.parse::<u64>().ok());
    let is_cell = |name: &str| matches!(name, "table:table-cell" | "table:covered-table-cell");
    let mut table = Repeats::default();
    let (mut cells, mut text, mut lists, mut lines) = (0u64, 0u64, 0u64, 0u64);
    // The bytes of the open note at a cell. The reader leaves it out, but not before it holds all of it.
    let mut note: Option<u64> = None;
    // The open row: how often it stands there, its columns so far, and the empty ones after them.
    let (mut row_times, mut column, mut empty) = (1u64, 0u64, 0u64);
    let mut place = Place::Outside;
    loop {
        held.clear();
        let event = xml.read_event_into(&mut held);
        if let Some(bytes) = &mut note {
            match event {
                Ok(Event::End(e)) if e.name().as_ref() == "office:annotation" => note = None,
                Ok(Event::Eof) | Err(_) => return Ok(()),
                Ok(_) => *bytes += held.len() as u64,
            }
            if note > Some(MAX_STRETCH) {
                return Err(grows());
            }
            continue;
        }
        let mut closed = None;
        match event {
            Ok(Event::Start(e)) => match (&mut place, e.name().as_ref()) {
                (Place::Outside, "table:table") => {
                    // The reader passes over a table without a name, but not over one inside it.
                    if let Some(name) = own(&e, "table:name") {
                        // The reader keeps some copies of the name.
                        lists += TABLE + name.len() as u64 / 10;
                        place = Place::Table;
                        table = Repeats {
                            name,
                            ..Repeats::default()
                        };
                    }
                }
                (
                    Place::Outside,
                    "style:style" | "table:named-range" | "table:named-expression",
                ) => {
                    lists += 1;
                }
                (Place::Table, "table:table-row") => {
                    let wanted = times(&e, "table:number-rows-repeated").unwrap_or(1);
                    row_times = wanted.min(ROWS.saturating_sub(table.row));
                    (column, empty) = (0, 0);
                    lines += 1;
                    place = Place::Row;
                }
                (Place::Row, name) if is_cell(name) => place = cell_of(&e),
                (Place::Text(_), "office:annotation") => note = Some(0),
                (Place::Text(cell), "text:s") => {
                    cell.letters += times(&e, "text:c").unwrap_or(1).min(32_767);
                }
                (Place::Text(cell), "text:p" | "text:tab" | "text:line-break") => cell.letters += 1,
                (Place::Value(_, own, ends), name) if own == name => *ends += 1,
                _ => {}
            },
            Ok(Event::Text(t)) => {
                if let Place::Text(cell) = &mut place {
                    cell.letters += t.len() as u64;
                }
            }
            // A letter that is written as a number, or a sign such as `&amp;`.
            Ok(Event::GeneralRef(_)) => {
                if let Place::Text(cell) = &mut place {
                    cell.letters += 4;
                }
            }
            Ok(Event::End(e)) => match (&mut place, e.name().as_ref()) {
                (Place::Text(_), name) if is_cell(name) => {
                    closed = Some(std::mem::replace(&mut place, Place::Row));
                }
                (Place::Value(_, own, ends), name) if own == name => {
                    *ends -= 1;
                    if *ends == 0 {
                        closed = Some(std::mem::replace(&mut place, Place::Row));
                    }
                }
                (Place::Row, "table:table-row") => {
                    table.row += row_times;
                    table.written += column;
                    place = Place::Table;
                }
                (Place::Table, "table:table") => {
                    let length = |ends: Option<(u64, u64)>| ends.map_or(0, |(a, b)| b - a);
                    cells += table.written + length(table.rows) * length(table.columns);
                    table.written = 0;
                    place = Place::Outside;
                }
                _ => {}
            },
            // The reader says what is wrong with the file.
            Ok(Event::Eof) | Err(_) => return Ok(()),
            Ok(_) => {}
        }
        if let Some(Place::Text(cell) | Place::Value(cell, ..)) = closed {
            column += empty.min(COLUMNS.saturating_sub(column));
            let here = cell.times.min(COLUMNS.saturating_sub(column));
            empty = if cell.filled { 0 } else { here };
            if cell.filled && here > 0 {
                let (first, last) = table.columns.unwrap_or((column, 0));
                table.columns = Some((first.min(column), last.max(column + here)));
                table.filled += here.saturating_mul(row_times);
                let (first, _) = table.rows.unwrap_or((table.row, 0));
                table.rows = Some((first, table.row + row_times));
                column += here;
                text += (cell.letters)
                    .saturating_mul(here)
                    .saturating_mul(row_times.max(1));
            }
        }
        if text > MAX_TEXT || lists > MAX_LIST_TAGS || lines > MAX_OPEN_DOCUMENT_ROWS {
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

/// What a formula of an old Excel file becomes: its letters, and those that are moved while it is written.
/// It goes from sign to sign as the reader does, and ends where the reader gives up.
fn written(tokens: &[u8], longest_name: u64, is_new: bool) -> (u64, u64) {
    let (mut at, mut text, mut steps) = (0, 0u64, 0u64);
    while let Some(&sign) = tokens.get(at) {
        at += 1;
        steps += 1;
        let next = |n: usize| tokens.get(at + n).copied().map_or(0, usize::from);
        // Signs stand there three times, for a place, a value and a list.
        let kind = if sign >= 0x40 {
            0x20 | (sign & 0x1F)
        } else {
            sign
        };
        let place = if is_new { 4 } else { 3 };
        let (size, letters) = match kind {
            0x01 => (4, 0),
            0x03..=0x16 => (0, 5),
            0x17 if is_new => (2 + (1 + (next(1) & 1)) * next(0), 3 * next(0) + 2),
            0x17 => (1 + next(0), 3 * next(0) + 2),
            0x18 => (5, 0),
            0x19 => match next(0) {
                0x04 => (3 + 2 * (next(1) + (next(2) << 8) + 1), 0),
                0x40 | 0x41 => {
                    steps += next(2) as u64;
                    (3, next(2))
                }
                _ => (3, 5),
            },
            0x1C => (1, 13),
            0x1D => (1, 5),
            0x1E => (2, 5),
            0x1F => (8, 330),
            0x20 => (7, 10),
            0x21 => (2, 40),
            0x22 => (3, 40),
            0x23 => (4, 5),
            0x24 | 0x2A | 0x2C => (place, 10),
            0x25 | 0x2B | 0x2D => (2 * place, 21),
            0x26..=0x28 => (6, 0),
            0x29 => (2, 0),
            0x39 => (6, 10),
            0x3A | 0x3C => (6, 11),
            0x3B | 0x3D => (10, 22),
            _ => break,
        };
        at += size;
        text += letters as u64;
        if matches!(kind, 0x23 | 0x3A..=0x3D) {
            text += longest_name;
        }
    }
    (text, text.saturating_mul(steps))
}

/// The first and the last row of a range, and what its formula becomes in one cell.
type Shown = (usize, usize, (u64, u64));

/// Formulas of one sheet that hold for a range, as the reader looks for them: the last one that begins in
/// the column above a cell, or else any of the very wide ones.
#[derive(Default)]
struct Shared {
    /// By column.
    ranges: Vec<Vec<Shown>>,
    wide: usize,
    most_of_wide: (u64, u64),
    cells: Vec<(usize, usize)>,
}

impl Shared {
    /// Notes a range, and gives the places in the reader's list that it takes.
    fn add(&mut self, body: &[u8], becomes: (u64, u64)) -> u64 {
        const WIDE: usize = 64;
        let [Some(first), Some(last), Some(columns)] = [0, 2, 4].map(|at| number(body, at)) else {
            return 0;
        };
        let (left, right) = (columns & 0xFF, columns >> 8);
        if right.saturating_sub(left) >= WIDE {
            self.wide += 1;
            let most = &mut self.most_of_wide;
            *most = (most.0.max(becomes.0), most.1.max(becomes.1));
            return 1;
        }
        self.ranges.resize_with(256, Vec::new);
        for column in self.ranges.iter_mut().take(right + 1).skip(left) {
            column.push((first, last, becomes));
        }
        (right + 1).saturating_sub(left) as u64
    }

    /// What all cells become together, and how often the reader looks at a wide range for one.
    fn all(mut self) -> (u64, u64, u64) {
        self.ranges.iter_mut().for_each(|r| r.sort_unstable());
        let (mut text, mut moves) = (0u64, 0u64);
        for (row, column) in &self.cells {
            let ranges = self.ranges.get(*column).map_or(&[][..], Vec::as_slice);
            let above = ranges.partition_point(|(first, ..)| first <= row);
            let own = above.checked_sub(1).map(|i| ranges[i]);
            let own = own
                .filter(|(_, last, _)| row <= last)
                .map(|(.., becomes)| becomes);
            let becomes = own.unwrap_or(self.most_of_wide);
            text = text.saturating_add(becomes.0);
            moves = moves.saturating_add(becomes.1);
        }
        (text, moves, (self.cells.len() * self.wide) as u64)
    }
}

/// These files are not packed, but a cell only says which text of a list it shows, and a sheet only where in
/// the file it begins.
fn check_old(bytes: &[u8]) -> CoreResult<()> {
    /// Letters of formulas, and letters moved while they are written.
    const MOST_FORMULAS: u64 = 3 << 29;
    const MOST_MOVES: u64 = 400_000_000_000;
    /// Ranges with a formula of their own, once for each column, and how often a wide one is looked at.
    const MOST_RANGES: u64 = 4_000_000;
    const MOST_LOOKS: u64 = 100_000_000_000;
    let mut file = cfb::CompoundFile::open(Cursor::new(bytes)).map_err(unread)?;
    let book = file.open_stream("Workbook");
    let mut book = book.or_else(|_| file.open_stream("Book")).map_err(unread)?;
    let mut stream = vec![];
    let most = bytes.len() as u64;
    let read = (&mut book).take(most + 1).read_to_end(&mut stream);
    if read.map_err(unread)? as u64 > most {
        return Err(damaged());
    }

    let (mut lengths, mut sheets, mut longest_name) = (vec![], vec![], 0u8);
    let mut is_new = true;
    let mut rest = &stream[..];
    while let Some(record) = Record::next(&mut rest) {
        if record.pieces.len() > MOST_PIECES {
            return Err(damaged());
        }
        let body = record.pieces[0];
        match record.kind {
            // An unknown version is read as the last one.
            0x0809 => {
                is_new = match number(body, 0) {
                    Some(0) => number(body, 2) != Some(0x1000),
                    version => !matches!(version, Some(2 | 7 | 0x200 | 0x300 | 0x400 | 0x500)),
                }
            }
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
    // A letter takes up to three bytes.
    let longest_name = 3 * u64::from(longest_name);
    let becomes = |body: &[u8], at: usize| {
        let length = number(body, at).unwrap_or(0);
        let tokens = body.get(at + 2..).unwrap_or_default();
        written(&tokens[..length.min(tokens.len())], longest_name, is_new)
    };
    let (mut read, mut text, mut formulas, mut moves) = (0, 0u64, 0u64, 0u64);
    let (mut ranges, mut looks) = (0, 0u64);
    for (low, high) in sheets {
        let mut rest = stream.get(low + (high << 16)..).unwrap_or_default();
        // Charts inside the sheet have records of their own.
        let (mut begun, mut inside) = (false, 0usize);
        let mut shared = Shared::default();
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
                (0x0006, _) if body.get(22) == Some(&1) => {
                    shared.cells.extend(number(body, 0).zip(number(body, 2)));
                }
                (0x0006, _) => {
                    let (letters, moved) = becomes(body, 20);
                    formulas = formulas.saturating_add(letters);
                    moves = moves.saturating_add(moved);
                }
                (0x04BC, _) => ranges += shared.add(body, becomes(body, 8)),
                (0x0221, _) => ranges += shared.add(body, becomes(body, 12)),
                _ => {}
            }
            if ranges > MOST_RANGES {
                return Err(grows());
            }
        }
        let (letters, moved, looked) = shared.all();
        formulas = formulas.saturating_add(letters);
        moves = moves.saturating_add(moved);
        looks = looks.saturating_add(looked);
        // A letter takes two bytes in Arabic.
        let formulas = formulas > MOST_FORMULAS || moves > MOST_MOVES || looks > MOST_LOOKS;
        if 2 * text > MAX_TEXT || formulas {
            return Err(grows());
        }
    }
    Ok(())
}
