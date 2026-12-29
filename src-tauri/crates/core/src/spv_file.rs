//! Reads the output files of SPSS (.spv) without SPSS: titles, texts and tables, as they were saved.
//! The file is only read. Written from the public description of the format in the manual of PSPP.
//!
//! An .spv file is a zip archive. Small XML parts give the order of the output, and each table is a
//! binary part of its own. Charts are kept by SPSS as instructions, not as pictures, and tables of
//! versions before 20 have another form: both are listed as parts that cannot be shown.

use crate::dataset::{extension, file_name, read_limited};
use crate::error::{CoreError, CoreResult};
use encoding_rs::{Encoding, UTF_8, WINDOWS_1252};
use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;
use serde::Serialize;
use std::cell::Cell;
use std::collections::{BTreeMap, BTreeSet};
use std::io::{Cursor, Read};
use std::path::Path;
use std::rc::Rc;

/// One part of the archive; a larger one is damaged or hostile.
const MAX_PART_BYTES: u64 = 50 * 1024 * 1024;
const MAX_PARTS: usize = 50_000;
/// All parts that are read, each as often as the outline shows it.
const MAX_UNPACKED: u64 = 500 * 1024 * 1024;
/// Letters that are written for all tables. A text can show others inside it, and every number keeps the
/// names around it, so a small file can ask for any number of them.
const MAX_LETTERS: u64 = 500_000_000;
/// Values of one table, with those inside others, and the notes at one of them.
const MAX_VALUES: usize = 2_000_000;
const MAX_NOTES: usize = 1_000;
const MAX_DIMENSIONS: usize = 100;
const MAX_CELLS: usize = 200_000;
/// Rows times columns of one table on the screen, with its empty places.
const MAX_GRID: usize = 400_000;
const MAX_LAYERS: usize = 50;
const MAX_DEPTH: usize = 40;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SpssOutput {
    pub file_name: String,
    /// Such as "20.0"; empty when the file does not say.
    pub version: String,
    pub parts: Vec<OutputPart>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum OutputPart {
    /// The name of a command, such as Regression.
    Heading {
        text: String,
    },
    /// Commands that ran, or a text or title of the person.
    Text {
        text: String,
        log: bool,
    },
    Table(SpssTable),
    /// `what`: chart, old_table, model or damaged.
    Missing {
        what: &'static str,
        title: String,
    },
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SpssTable {
    pub title: String,
    /// Names that do not change with the language of SPSS.
    pub command: String,
    pub sub_type: String,
    /// table, note or warning.
    pub kind: String,
    /// Notes are saved with every command, but SPSS does not show them.
    pub hidden: bool,
    /// The first `label_columns` columns name the row.
    pub label_columns: usize,
    pub headers: Vec<String>,
    pub rows: Vec<Vec<String>>,
    /// The full number behind each cell after the labels.
    pub numbers: Vec<Vec<Option<f64>>>,
    pub footnotes: Vec<String>,
    /// Each number with every name around it, in both languages of the file.
    #[serde(skip)]
    pub cells: Vec<NamedNumber>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct NamedNumber {
    pub names: Vec<String>,
    pub value: f64,
}

pub fn read(path: &Path) -> CoreResult<SpssOutput> {
    match extension(path).as_str() {
        "spv" => {}
        "spo" => return Err(CoreError::data("spv_too_old", "")),
        other => return Err(CoreError::data("spv_wrong_kind", other)),
    }
    parse(&read_limited(path)?, &file_name(path))
}

fn unreadable<E>(_: E) -> CoreError {
    CoreError::data("spv_unreadable", "")
}

pub fn parse(bytes: &[u8], name: &str) -> CoreResult<SpssOutput> {
    // SPSS writes this word near the start of a file that has a password.
    if bytes
        .get(..64)
        .unwrap_or(bytes)
        .windows(9)
        .any(|w| w == b"ENCRYPTED")
    {
        return Err(CoreError::data("spv_password", ""));
    }
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).map_err(unreadable)?;
    if archive.len() > MAX_PARTS {
        return Err(CoreError::data("spv_too_large", ""));
    }
    let mut outlines: Vec<String> = archive
        .file_names()
        .flatten()
        .filter(|n| n.starts_with("outputViewer") && n.ends_with(".xml"))
        .map(String::from)
        .collect();
    outlines.sort();
    if outlines.is_empty() {
        return Err(unreadable(()));
    }
    let mut out = SpssOutput {
        file_name: name.into(),
        version: String::new(),
        parts: vec![],
    };
    let mut cells = 0;
    let mut unpacked = MAX_UNPACKED;
    let left = Rc::new(Cell::new(MAX_LETTERS));
    let too_large = || CoreError::data("spv_too_large", "");
    for outline in outlines {
        let xml = part(&mut archive, &outline, &mut unpacked)?;
        let xml = String::from_utf8(xml).map_err(unreadable)?;
        for found in read_outline(&xml, &mut out.version)? {
            let shown = match found {
                Found::Ready(p) => p,
                Found::Table { member, mut table } => {
                    let bytes = match part(&mut archive, &member, &mut unpacked) {
                        Err(_) if unpacked == 0 => return Err(too_large()),
                        read => read.unwrap_or_default(),
                    };
                    match light_table(&bytes, &left) {
                        Some(light) => {
                            cells += light.cells.len();
                            if cells > MAX_CELLS {
                                return Err(too_large());
                            }
                            let layers = light.layers();
                            for layer in 0..layers.min(MAX_LAYERS) {
                                let mut one = table.clone();
                                let filled = light.fill(&mut one, layer);
                                if left.get() == 0 {
                                    return Err(too_large());
                                }
                                if !filled {
                                    out.parts.push(missing("damaged", &table.title));
                                    break;
                                }
                                out.parts.push(OutputPart::Table(one));
                            }
                            continue;
                        }
                        None => missing("damaged", &std::mem::take(&mut table.title)),
                    }
                }
            };
            out.parts.push(shown);
        }
    }
    Ok(out)
}

fn missing(what: &'static str, title: &str) -> OutputPart {
    OutputPart::Missing {
        what,
        title: title.into(),
    }
}

/// `left`: bytes that may still be unpacked from the whole file.
fn part(
    archive: &mut zip::ZipArchive<Cursor<&[u8]>>,
    name: &str,
    left: &mut u64,
) -> CoreResult<Vec<u8>> {
    let entry = archive.by_name(name).map_err(unreadable)?;
    let mut bytes = Vec::new();
    entry
        .take(MAX_PART_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(unreadable)?;
    *left = left.saturating_sub(bytes.len() as u64);
    if bytes.len() as u64 > MAX_PART_BYTES || *left == 0 {
        return Err(CoreError::data("spv_too_large", ""));
    }
    Ok(bytes)
}

// ---- The outline ----

enum Found {
    Ready(OutputPart),
    Table { member: String, table: SpssTable },
}

fn attribute(e: &BytesStart<'_>, name: &str) -> String {
    e.attributes()
        .flatten()
        .find(|a| a.key.local_name().as_ref() == name)
        .and_then(|a| {
            quick_xml::escape::unescape(&a.value)
                .ok()
                .map(|v| v.into_owned())
        })
        .unwrap_or_default()
}

/// "210000" is version 21.0.
fn version_of(text: &str) -> String {
    let two = |from: usize| text.get(from..from + 2).and_then(|t| t.parse::<u32>().ok());
    two(0).map_or_else(String::new, |major| {
        format!("{major}.{}", two(2).unwrap_or(0))
    })
}

fn read_outline(xml: &str, version: &mut String) -> CoreResult<Vec<Found>> {
    let mut reader = Reader::from_str(xml.trim_start_matches('\u{feff}'));
    reader.config_mut().expand_empty_elements = true;
    let mut found = Vec::new();
    // The open elements, by local name.
    let mut open: Vec<String> = Vec::new();
    let mut text = String::new();
    // What the open container has given so far.
    let (mut label, mut member, mut old) = (String::new(), String::new(), false);
    let mut table: Option<SpssTable> = None;
    let mut hidden = false;
    let mut log = false;
    let mut ready: Option<OutputPart> = None;
    loop {
        match reader.read_event().map_err(unreadable)? {
            Event::Start(e) => {
                let name = e.local_name().as_ref().to_string();
                match name.as_str() {
                    "heading" if open.is_empty() => {
                        if version.is_empty() {
                            *version = version_of(&attribute(&e, "creator-version"));
                            // Version 20 calls itself 18 here, but it writes its folder too.
                            let folder = attribute(&e, "creator");
                            let last = folder.rsplit(['\\', '/']).next().unwrap_or("");
                            if last.len() == 2 && last.bytes().all(|b| b.is_ascii_digit()) {
                                *version = format!("{last}.0");
                            }
                        }
                    }
                    "container" => {
                        (label, member, old) = (String::new(), String::new(), false);
                        (table, ready) = (None, None);
                        hidden = attribute(&e, "visibility") == "hidden";
                    }
                    "table" => {
                        table = Some(SpssTable {
                            command: attribute(&e, "commandName"),
                            sub_type: attribute(&e, "subType"),
                            kind: attribute(&e, "type"),
                            hidden,
                            ..Default::default()
                        });
                    }
                    "text" if open.last().is_some_and(|p| p == "container") => {
                        log = attribute(&e, "type") == "log";
                    }
                    "graph" | "image" | "object" => ready = Some(missing("chart", "")),
                    "model" | "tree" => ready = Some(missing("model", "")),
                    _ => {}
                }
                if open.len() > MAX_DEPTH {
                    return Err(unreadable(()));
                }
                open.push(name);
                text.clear();
            }
            Event::Text(t) => text.push_str(&t),
            Event::CData(t) => text.push_str(&t),
            Event::GeneralRef(r) => text.push_str(&entity(&r)),
            Event::End(e) => {
                open.pop();
                let inside = open.last().map_or("", String::as_str);
                match e.local_name().as_ref() {
                    "label" if inside == "container" => label = text.trim().to_string(),
                    // The outermost heading is only called Output.
                    "label" if inside == "heading" && open.len() > 1 => {
                        found.push(Found::Ready(OutputPart::Heading {
                            text: text.trim().to_string(),
                        }));
                    }
                    // A command that showed nothing leaves no name behind.
                    "heading"
                        if matches!(
                            found.last(),
                            Some(Found::Ready(OutputPart::Heading { .. }))
                        ) =>
                    {
                        found.pop();
                    }
                    "html" => {
                        ready = Some(OutputPart::Text {
                            text: plain_text(&text),
                            log,
                        });
                    }
                    "dataPath" => member = text.trim().to_string(),
                    // Tables of older versions have a second part, in XML.
                    "path" if table.is_some() => old = true,
                    "container" => {
                        if let Some(mut table) = table.take() {
                            table.title.clone_from(&label);
                            found.push(if old || !member.ends_with(".bin") {
                                Found::Ready(missing("old_table", &label))
                            } else {
                                Found::Table {
                                    member: std::mem::take(&mut member),
                                    table,
                                }
                            });
                        } else {
                            match ready.take() {
                                Some(OutputPart::Missing { what, .. }) => {
                                    found.push(Found::Ready(missing(what, &label)));
                                }
                                Some(OutputPart::Text { text, .. }) if text.is_empty() => {}
                                Some(p) => found.push(Found::Ready(p)),
                                None => found.push(Found::Ready(missing("model", &label))),
                            }
                        }
                    }
                    _ => {}
                }
                text.clear();
            }
            Event::Eof => return Ok(found),
            _ => {}
        }
    }
}

fn entity(name: &str) -> String {
    quick_xml::escape::unescape(&format!("&{name};"))
        .map_or_else(|_| " ".into(), |t| t.into_owned())
}

/// The words of a small HTML page, line by line.
fn plain_text(html: &str) -> String {
    let mut out = String::new();
    let mut rest = html;
    while let Some(at) = rest.find('<') {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        let lower = rest.get(..6).unwrap_or(rest).to_ascii_lowercase();
        if let Some(name) = ["style", "head"]
            .into_iter()
            .find(|n| lower[1..].starts_with(n))
        {
            let end = format!("</{name}>");
            let mut places = rest.as_bytes().windows(end.len());
            match places.position(|w| w.eq_ignore_ascii_case(end.as_bytes())) {
                Some(to) => rest = &rest[to + end.len()..],
                None => rest = "",
            }
            continue;
        }
        if ["<br", "</p", "</div", "</li"]
            .iter()
            .any(|t| lower.starts_with(t))
        {
            out.push('\n');
        }
        rest = rest.find('>').map_or("", |to| &rest[to + 1..]);
    }
    out.push_str(rest);
    let out = out
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&")
        .replace('\u{a0}', " ")
        .replace('\r', "");
    let lines: Vec<&str> = out.lines().map(str::trim_end).collect();
    lines.join("\n").trim_matches('\n').to_string()
}

// ---- One table ----

/// Text whose encoding is known only after a later part of the table was read.
type Raw<'a> = &'a [u8];

#[derive(Debug, Clone)]
struct Value<'a> {
    kind: ValueKind<'a>,
    notes: Vec<usize>,
    subscripts: Vec<Raw<'a>>,
}

#[derive(Debug, Clone)]
enum ValueKind<'a> {
    Number {
        x: f64,
        format: u32,
        label: Raw<'a>,
        show: u8,
    },
    Words {
        local: Raw<'a>,
        id: Raw<'a>,
        english: Raw<'a>,
    },
    Letters {
        label: Raw<'a>,
        show: u8,
        text: Raw<'a>,
    },
    Variable {
        name: Raw<'a>,
        label: Raw<'a>,
        show: u8,
    },
    Template {
        text: Raw<'a>,
        args: Vec<Vec<Value<'a>>>,
    },
}

struct Bytes<'a> {
    left: &'a [u8],
    v3: bool,
    depth: usize,
    /// Values that were read.
    values: usize,
}

impl<'a> Bytes<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let (now, left) = self.left.split_at_checked(n)?;
        self.left = left;
        Some(now)
    }
    fn byte(&mut self) -> Option<u8> {
        self.take(1).map(|b| b[0])
    }
    fn int(&mut self) -> Option<u32> {
        Some(u32::from_le_bytes(self.take(4)?.try_into().ok()?))
    }
    fn long(&mut self) -> Option<u64> {
        Some(u64::from_le_bytes(self.take(8)?.try_into().ok()?))
    }
    fn number(&mut self) -> Option<f64> {
        Some(f64::from_le_bytes(self.take(8)?.try_into().ok()?))
    }
    fn text(&mut self) -> Option<Raw<'a>> {
        self.counted()
    }
    /// A length and that many bytes.
    fn counted(&mut self) -> Option<&'a [u8]> {
        let n = self.int()? as usize;
        self.take(n)
    }
    /// How many things follow. Each takes at least one byte, so a larger number is damage.
    fn count(&mut self) -> Option<usize> {
        let n = self.int()? as usize;
        (n <= self.left.len()).then_some(n)
    }
    fn skip_if(&mut self, b: u8) {
        if self.left.first() == Some(&b) {
            self.left = &self.left[1..];
        }
    }
    fn expect(&mut self, b: u8) -> Option<()> {
        (self.byte()? == b).then_some(())
    }

    fn value(&mut self) -> Option<Value<'a>> {
        self.depth += 1;
        self.values += 1;
        if self.depth > MAX_DEPTH || self.values > MAX_VALUES {
            return None;
        }
        while self.left.first() == Some(&0) {
            self.byte()?;
        }
        let first = *self.left.first()?;
        let mods;
        if first < 0x10 {
            self.byte()?;
        }
        let kind = match first {
            1 | 2 => {
                mods = self.mods()?;
                let (format, x) = (self.int()?, self.number()?);
                let (mut label, mut show) = (&[][..], 0);
                if first == 2 {
                    self.text()?;
                    label = self.text()?;
                    show = self.byte()?;
                }
                ValueKind::Number {
                    x,
                    format,
                    label,
                    show,
                }
            }
            3 | 6 => {
                let local = self.text()?;
                mods = self.mods()?;
                let (id, english) = (self.text()?, self.text()?);
                if first == 3 {
                    self.byte()?;
                }
                ValueKind::Words { local, id, english }
            }
            4 => {
                mods = self.mods()?;
                self.int()?;
                let label = self.text()?;
                self.text()?;
                let show = self.byte()?;
                ValueKind::Letters {
                    label,
                    show,
                    text: self.text()?,
                }
            }
            5 => {
                mods = self.mods()?;
                ValueKind::Variable {
                    name: self.text()?,
                    label: self.text()?,
                    show: self.byte()?,
                }
            }
            0x31 | 0x58 => {
                mods = self.mods()?;
                let text = self.text()?;
                let n = self.count()?;
                let mut args = Vec::new();
                for _ in 0..n {
                    let size = self.int()? as usize;
                    if size == 0 {
                        args.push(vec![self.value()?]);
                    } else {
                        self.int()?;
                        if size > self.left.len() {
                            return None;
                        }
                        args.push((0..size).map(|_| self.value()).collect::<Option<_>>()?);
                    }
                }
                ValueKind::Template { text, args }
            }
            _ => return None,
        };
        self.depth -= 1;
        Some(Value {
            kind,
            notes: mods.0,
            subscripts: mods.1,
        })
    }

    /// The marks of a value: its footnotes and small letters. Fonts and colours are passed over.
    fn mods(&mut self) -> Option<(Vec<usize>, Vec<Raw<'a>>)> {
        if self.byte()? == 0x58 {
            return Some((vec![], vec![]));
        }
        let n = self.count().filter(|n| *n <= MAX_NOTES)?;
        let notes = (0..n)
            .map(|_| {
                Some(usize::from(u16::from_le_bytes(
                    self.take(2)?.try_into().ok()?,
                )))
            })
            .collect::<Option<_>>()?;
        let n = self.count().filter(|n| *n <= MAX_NOTES)?;
        let subscripts = (0..n).map(|_| self.text()).collect::<Option<_>>()?;
        if self.v3 {
            self.counted()?;
        } else {
            self.expect(0)?;
            self.int()?;
            self.skip_if(0);
            self.skip_if(0);
            self.int()?;
            self.skip_if(0);
            self.skip_if(0);
        }
        Some((notes, subscripts))
    }
}

struct Dimension<'a> {
    name: Value<'a>,
    hide_name: bool,
    hide_all: bool,
    /// In the order of the file, which is the order on the screen.
    leaves: Vec<Leaf<'a>>,
    depth: usize,
}

struct Leaf<'a> {
    index: usize,
    /// From the outermost group to the category itself.
    names: Vec<Rc<Value<'a>>>,
}

struct Light<'a> {
    title: Value<'a>,
    caption: Option<Value<'a>>,
    footnotes: Vec<(Value<'a>, Option<Value<'a>>)>,
    dimensions: Vec<Dimension<'a>>,
    /// Places in `dimensions`, the innermost first.
    axes: [Vec<usize>; 3],
    cells: BTreeMap<u64, Value<'a>>,
    words: Words,
}

/// How the texts and numbers of this table are written.
struct Words {
    encoding: &'static Encoding,
    decimal: char,
    letters: bool,
    /// Below this, a number without a format of its own is written with an exponent.
    small: f64,
    /// Whether variables and values show their name (1), their label (2) or both (3).
    show_variables: u8,
    show_values: u8,
    /// Letters that may still be written.
    left: Rc<Cell<u64>>,
}

fn light_table<'a>(bytes: &'a [u8], left: &Rc<Cell<u64>>) -> Option<Light<'a>> {
    let mut b = Bytes {
        left: bytes,
        v3: false,
        depth: 0,
        values: 0,
    };
    b.expect(1)?;
    b.expect(0)?;
    b.v3 = match b.int()? {
        1 => false,
        3 => true,
        _ => return None,
    };
    b.take(5 + 4 + 16 + 8)?;

    let title = b.value()?;
    b.skip_if(1);
    b.value()?;
    b.skip_if(1);
    b.expect(0x31)?;
    b.value()?;
    b.skip_if(1);
    // The text of the corner.
    if b.byte()? == 0x31 {
        b.value()?;
    }
    let caption = match b.byte()? {
        0x31 => Some(b.value()?),
        _ => None,
    };

    let n = b.count()?;
    let mut footnotes = Vec::new();
    for _ in 0..n {
        let text = b.value()?;
        let marker = match b.byte()? {
            0x31 => Some(b.value()?),
            _ => None,
        };
        b.int()?;
        footnotes.push((text, marker));
    }

    b.skip_if(0);
    for _area in 0..8 {
        b.byte()?;
        b.expect(0x31)?;
        b.text()?;
        b.take(4 + 4 + 1 + 4 + 4)?;
        b.text()?;
        b.text()?;
        b.byte()?;
        b.text()?;
        b.text()?;
        if b.v3 {
            b.take(16)?;
        }
    }
    b.counted()?; // borders
    b.counted()?; // printing
    let settings = b.counted()?;
    // After the byte order, two numbers and three switches.
    let letters = !b.v3 || settings.get(4 + 4 + 4 + 2) != Some(&0);

    let n = b.count()?;
    b.take(n.checked_mul(4)?)?;
    let locale = b.text()?;
    b.take(4 + 3 + 4)?;
    let decimal = char::from(b.byte()?);
    b.byte()?;
    let n = b.count()?;
    for _ in 0..n {
        b.text()?;
    }
    let more = b.counted()?;
    let mut words = Words {
        encoding: encoding_of(locale),
        decimal: if decimal == ',' { ',' } else { '.' },
        letters,
        small: 0.0001,
        show_variables: 0,
        show_values: 0,
        left: left.clone(),
    };
    if b.v3 {
        let mut m = Bytes {
            left: more,
            v3: true,
            depth: 0,
            values: 0,
        };
        if let Some(x1) = m.counted() {
            let mut x1 = Bytes {
                left: x1,
                v3: true,
                depth: 0,
                values: 0,
            };
            let start = x1.take(6)?;
            (words.show_variables, words.show_values) = (start[4], start[5]);
        }
        if let Some((charset, small)) = m.counted().and_then(third_block) {
            if let Some(e) = Encoding::for_label(charset) {
                words.encoding = e;
            }
            words.small = small;
        }
    }

    let n = b.count().filter(|n| *n <= MAX_DIMENSIONS)?;
    let mut dimensions = Vec::new();
    for _ in 0..n {
        let name = b.value()?;
        b.take(6)?;
        let (hide_name, hide_all) = (b.byte()? != 0, b.byte()? != 0);
        b.take(5)?;
        let n = b.count()?;
        let mut leaves = Vec::new();
        for _ in 0..n {
            category(&mut b, &mut vec![], &mut leaves)?;
        }
        let depth = leaves.iter().map(|l| l.names.len()).max().unwrap_or(1);
        let mut seen = vec![false; leaves.len()];
        for l in &leaves {
            if std::mem::replace(seen.get_mut(l.index)?, true) {
                return None;
            }
        }
        dimensions.push(Dimension {
            name,
            hide_name,
            hide_all,
            leaves,
            depth,
        });
    }

    let counts = [b.count()?, b.count()?, b.count()?];
    let mut axes = [vec![], vec![], vec![]];
    let mut used = vec![false; dimensions.len()];
    for (axis, n) in axes.iter_mut().zip(counts) {
        for _ in 0..n {
            let d = b.int()? as usize;
            if std::mem::replace(used.get_mut(d)?, true) {
                return None;
            }
            axis.push(d);
        }
    }
    if used.contains(&false) {
        return None;
    }

    let n = b.count()?;
    if n > MAX_CELLS {
        return None;
    }
    let mut cells = BTreeMap::new();
    for _ in 0..n {
        let index = b.long()?;
        cells.insert(index, b.value()?);
    }
    Some(Light {
        title,
        caption,
        footnotes,
        dimensions,
        axes,
        cells,
        words,
    })
}

/// The character set and the smallest plain number, from the last block of the formats.
fn third_block(bytes: &[u8]) -> Option<(Raw<'_>, f64)> {
    let mut b = Bytes {
        left: bytes,
        v3: true,
        depth: 0,
        values: 0,
    };
    b.take(6)?;
    b.text()?;
    b.text()?;
    b.text()?;
    let charset = b.text()?;
    b.text()?;
    b.take(4 + 4 + 2)?;
    Some((charset, b.number()?))
}

/// "ar_EG.windows-1256" names its character set after the dot.
fn encoding_of(locale: Raw<'_>) -> &'static Encoding {
    let at = locale.iter().rposition(|c| *c == b'.');
    at.and_then(|at| Encoding::for_label(&locale[at + 1..]))
        .unwrap_or(WINDOWS_1252)
}

fn category<'a>(
    b: &mut Bytes<'a>,
    groups: &mut Vec<Rc<Value<'a>>>,
    leaves: &mut Vec<Leaf<'a>>,
) -> Option<()> {
    if groups.len() > MAX_DEPTH || leaves.len() > MAX_GRID {
        return None;
    }
    let name = Rc::new(b.value()?);
    let head = b.take(3)?;
    b.int()?;
    let index = b.int()?;
    let last = b.count()?;
    if index != u32::MAX {
        let mut names = groups.clone();
        names.push(name);
        leaves.push(Leaf {
            index: index as usize,
            names,
        });
        return Some(());
    }
    let merged = head[0] != 0;
    if !merged {
        groups.push(name);
    }
    for _ in 0..last {
        category(b, groups, leaves)?;
    }
    if !merged {
        groups.pop();
    }
    Some(())
}

impl Words {
    /// Notes that so many letters are written or read. False when there were too many, and then every text
    /// stays empty until `parse` refuses the file.
    fn may_write(&self, letters: usize) -> bool {
        let left = self.left.get().saturating_sub(letters as u64);
        self.left.set(left);
        left > 0
    }

    /// Files exist whose texts are in UTF-8 although they name another character set.
    fn read(&self, raw: Raw<'_>) -> String {
        if !self.may_write(raw.len()) {
            return String::new();
        }
        match UTF_8.decode_without_bom_handling_and_without_replacement(raw) {
            Some(t) => t.trim().to_string(),
            None => self
                .encoding
                .decode_without_bom_handling(raw)
                .0
                .trim()
                .to_string(),
        }
    }

    fn named(&self, name: String, label: Raw<'_>, show: u8) -> String {
        let label = self.read(label);
        match show {
            _ if label.is_empty() => name,
            1 => name,
            3 => format!("{name} {label}"),
            _ => label,
        }
    }

    fn show(&self, v: &Value<'_>) -> String {
        // The text itself takes room, also when it is empty.
        if !self.may_write(size_of::<String>()) {
            return String::new();
        }
        let pick = |own: u8, table: u8| if own == 0 { table } else { own };
        match &v.kind {
            ValueKind::Number {
                x,
                format,
                label,
                show,
            } => self.named(
                self.number(*x, *format),
                label,
                pick(*show, self.show_values),
            ),
            ValueKind::Words { local, .. } => self.read(local),
            ValueKind::Letters { label, show, text } => {
                self.named(self.read(text), label, pick(*show, self.show_values))
            }
            ValueKind::Variable { name, label, show } => {
                self.named(self.read(name), label, pick(*show, self.show_variables))
            }
            ValueKind::Template { text, args } => {
                self.expand(&self.read(text).chars().collect::<Vec<_>>(), args)
            }
        }
    }

    /// Every name that this value goes by, for finding it whatever the language is.
    fn all_names(&self, v: &Value<'_>) -> Vec<String> {
        let mut names = vec![self.show(v)];
        match &v.kind {
            ValueKind::Words { id, english, .. } => {
                names.extend([self.read(id), self.read(english)]);
            }
            ValueKind::Variable { name, label, .. } => {
                names.extend([self.read(name), self.read(label)]);
            }
            ValueKind::Number { x, format, .. } => names.push(self.number(*x, *format)),
            ValueKind::Letters { text, .. } => names.push(self.read(text)),
            ValueKind::Template { .. } => {}
        }
        names.retain(|n| !n.is_empty());
        names.dedup();
        names
    }

    /// `^1` stands for the first argument, and `[:^1:]1` repeats a text for each of its values.
    fn expand(&self, text: &[char], args: &[Vec<Value<'_>>]) -> String {
        let mut out = String::new();
        let mut i = 0;
        while i < text.len() && self.left.get() > 0 {
            match text[i] {
                '\\' if i + 1 < text.len() => {
                    out.push(if text[i + 1] == 'n' {
                        '\n'
                    } else {
                        text[i + 1]
                    });
                    i += 2;
                }
                '^' => {
                    let (n, next) = digits(text, i + 1);
                    if let Some(v) = n.checked_sub(1).and_then(|n| args.get(n)?.first()) {
                        let shown = self.show(v);
                        self.may_write(shown.len());
                        out.push_str(&shown);
                    }
                    i = next;
                }
                '[' => {
                    let (first, next) = until_colon(text, i + 1);
                    let (later, next) = until_colon(text, next);
                    let (n, next) = digits(text, next + 1);
                    let values = n.checked_sub(1).and_then(|n| args.get(n));
                    let mut left = values.map_or(&[][..], Vec::as_slice);
                    let mut first = (!first.is_empty()).then_some(first);
                    while !left.is_empty() && self.left.get() > 0 {
                        let form = first.take().unwrap_or(later);
                        let used = self.fill(form, left, &mut out);
                        left = &left[used.clamp(1, left.len())..];
                    }
                    i = next;
                }
                c => {
                    out.push(c);
                    i += 1;
                }
            }
        }
        out
    }

    /// Writes one round of a repeated text and says how many values it used.
    fn fill(&self, form: &[char], values: &[Value<'_>], out: &mut String) -> usize {
        let (mut i, mut used) = (0, 0);
        self.may_write(form.len() + 1);
        while i < form.len() && self.left.get() > 0 {
            match form[i] {
                '\\' if i + 1 < form.len() => {
                    out.push(if form[i + 1] == 'n' {
                        '\n'
                    } else {
                        form[i + 1]
                    });
                    i += 2;
                }
                '^' | '%' if form.get(i + 1).is_some_and(char::is_ascii_digit) => {
                    let (n, next) = digits(form, i + 1);
                    if let Some(v) = n.checked_sub(1).and_then(|n| values.get(n)) {
                        let shown = self.show(v);
                        self.may_write(shown.len());
                        out.push_str(&shown);
                    }
                    used = used.max(n);
                    i = next;
                }
                c => {
                    out.push(c);
                    i += 1;
                }
            }
        }
        used
    }

    /// A number as SPSS writes it: without the zero before the point, such as .050.
    fn number(&self, x: f64, format: u32) -> String {
        if x == -f64::MAX || !x.is_finite() {
            return ".".into();
        }
        let decimals = (format & 0xff).min(16) as usize;
        let kind = (format >> 16) & 0xff;
        if let Some(text) = moment(x, kind) {
            return text;
        }
        let sign = if x < 0.0 { "-" } else { "" };
        if kind == 17 || (kind == 40 && x != 0.0 && x.abs() < self.small) {
            let text = format!("{:.*e}", decimals.max(3), x.abs());
            let (digits, power) = text.split_once('e').unwrap_or((&text, "0"));
            let power: i32 = power.parse().unwrap_or(0);
            let plus = if power < 0 { '-' } else { '+' };
            let digits = digits.replace('.', &self.decimal.to_string());
            return format!("{sign}{digits}E{plus}{:03}", power.abs());
        }
        let mut text = format!("{:.*}", decimals, x.abs());
        let is_zero = text.bytes().all(|c| c == b'0' || c == b'.');
        if text.starts_with("0.") {
            text.remove(0);
        }
        let point = if kind == 32 { ',' } else { self.decimal };
        let text = text.replace('.', &point.to_string());
        let (before, after) = match kind {
            4 => ("$", ""),
            31 => ("", "%"),
            _ => ("", ""),
        };
        let sign = if is_zero { "" } else { sign };
        format!("{sign}{before}{text}{after}")
    }
}

/// Dates are seconds since 14 October 1582, and lengths of time are seconds.
fn moment(x: f64, kind: u32) -> Option<String> {
    let whole = x.floor() as i64;
    match kind {
        21 | 25 => {
            let sign = if x < 0.0 { "-" } else { "" };
            let (whole, rest) = (x.abs().floor() as i64, x.abs().fract());
            Some(format!(
                "{sign}{:02}:{:02}:{:05.2}",
                whole / 3600,
                whole / 60 % 60,
                (whole % 60) as f64 + rest
            ))
        }
        20 | 22..=24 | 28..=30 | 38 | 39 => {
            let start = chrono::NaiveDate::from_ymd_opt(1582, 10, 14)?.and_hms_opt(0, 0, 0)?;
            let at = start.checked_add_signed(chrono::Duration::try_seconds(whole)?)?;
            let form = if kind == 22 {
                "%d-%b-%Y %H:%M:%S"
            } else {
                "%d-%b-%Y"
            };
            Some(at.format(form).to_string())
        }
        _ => None,
    }
}

fn digits(text: &[char], from: usize) -> (usize, usize) {
    let mut to = from;
    let mut n = 0usize;
    while let Some(d) = text.get(to).and_then(|c| c.to_digit(10)) {
        n = n.saturating_mul(10).saturating_add(d as usize);
        to += 1;
    }
    (n, to)
}

/// The part up to the next colon that is not escaped, and the place after it.
fn until_colon(text: &[char], from: usize) -> (&[char], usize) {
    let from = from.min(text.len());
    let mut to = from;
    while to < text.len() && text[to] != ':' {
        to += if text[to] == '\\' { 2 } else { 1 };
    }
    let to = to.min(text.len());
    (&text[from..to], (to + 1).min(text.len()))
}

/// Small raised letters, as SPSS marks its notes.
fn raised(mark: &str) -> String {
    const SMALL: [char; 26] = [
        'ᵃ', 'ᵇ', 'ᶜ', 'ᵈ', 'ᵉ', 'ᶠ', 'ᵍ', 'ʰ', 'ⁱ', 'ʲ', 'ᵏ', 'ˡ', 'ᵐ', 'ⁿ', 'ᵒ', 'ᵖ', 'q', 'ʳ',
        'ˢ', 'ᵗ', 'ᵘ', 'ᵛ', 'ʷ', 'ˣ', 'ʸ', 'ᶻ',
    ];
    const DIGITS: [char; 10] = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];
    mark.chars()
        .map(|c| match c {
            'a'..='z' => SMALL[c as usize - 'a' as usize],
            '0'..='9' => DIGITS[c as usize - '0' as usize],
            c => c,
        })
        .collect()
}

/// a to z, then aa, bb and so on.
fn letter(n: usize) -> String {
    let c = char::from(b'a' + (n % 26) as u8);
    c.to_string().repeat(n / 26 + 1)
}

impl Light<'_> {
    fn size(&self, axis: usize) -> usize {
        self.axes[axis]
            .iter()
            .map(|d| self.dimensions[*d].leaves.len())
            .fold(1, usize::saturating_mul)
    }

    /// How many tables this one makes: one for each choice of its layers.
    fn layers(&self) -> usize {
        self.size(0).max(1)
    }

    /// The leaf of each dimension of an axis at one place, the outermost dimension first.
    fn place(&self, axis: usize, mut at: usize) -> Vec<(usize, usize)> {
        let mut out: Vec<(usize, usize)> = self.axes[axis]
            .iter()
            .map(|d| {
                let n = self.dimensions[*d].leaves.len().max(1);
                let leaf = at % n;
                at /= n;
                (*d, leaf)
            })
            .collect();
        out.reverse();
        out
    }

    fn mark(&self, n: usize) -> String {
        // The mark of note 60,000 has more than two thousand letters, and small raised ones take three bytes.
        if !self.words.may_write(size_of::<String>() + 3 * (n / 26 + 1)) {
            return String::new();
        }
        match self.footnotes.get(n).and_then(|f| f.1.as_ref()) {
            Some(own) => self.words.show(own),
            None if self.words.letters => letter(n),
            None => (n + 1).to_string(),
        }
    }

    fn marked(&self, v: &Value<'_>, used: &mut BTreeSet<usize>) -> String {
        let mut text = self.words.show(v);
        let mut marks: Vec<String> = v.subscripts.iter().map(|s| self.words.read(s)).collect();
        for n in &v.notes {
            if *n < self.footnotes.len() {
                marks.push(self.mark(*n));
                used.insert(*n);
            }
        }
        text.push_str(&raised(&marks.join(",")));
        text
    }

    /// Writes the table for one choice of the layers. False when it is too large to show.
    fn fill(&self, table: &mut SpssTable, layer: usize) -> bool {
        let (rows, columns) = (self.size(1), self.size(2));
        if rows.max(1).saturating_mul(columns.max(1)) > MAX_GRID || self.size(0) == 0 {
            return false;
        }
        let mut used = BTreeSet::new();
        table.title = self.marked(&self.title, &mut used);
        let layers = self.place(0, layer);
        for (d, leaf) in &layers {
            let d = &self.dimensions[*d];
            if let Some(l) = d.leaves.get(*leaf) {
                let names: Vec<String> = l.names.iter().map(|n| self.words.show(n)).collect();
                table.title = format!(
                    "{} ({}: {})",
                    table.title,
                    self.words.show(&d.name),
                    names.join(", ")
                );
            }
        }

        // The columns that name a row: one for each level of each dimension.
        let shown = |axis: usize| {
            self.axes[axis]
                .iter()
                .rev()
                .map(|d| &self.dimensions[*d])
                .filter(|d| !d.hide_all)
        };
        table.headers.clear();
        for d in shown(1) {
            for level in 0..d.depth {
                table.headers.push(if level == 0 && !d.hide_name {
                    self.marked(&d.name, &mut used)
                } else {
                    String::new()
                });
            }
        }
        if table.headers.is_empty() {
            table.headers.push(String::new());
        }
        table.label_columns = table.headers.len();
        for c in 0..columns {
            if self.words.left.get() == 0 {
                return false;
            }
            let mut names: Vec<String> = Vec::new();
            for (d, leaf) in self.place(2, c) {
                let d = &self.dimensions[d];
                if d.hide_all {
                    continue;
                }
                for (i, n) in d.leaves[leaf].names.iter().enumerate() {
                    let mut text = self.marked(n, &mut used);
                    if i == 0 && !d.hide_name {
                        text = format!("{}: {text}", self.words.show(&d.name));
                    }
                    if !text.is_empty() {
                        names.push(text);
                    }
                }
            }
            table.headers.push(names.join(" – "));
        }

        let every_name = |places: &[(usize, usize)]| -> Vec<String> {
            if self.words.left.get() == 0 {
                return vec![];
            }
            places
                .iter()
                .flat_map(|(d, leaf)| {
                    let d = &self.dimensions[*d];
                    (d.leaves[*leaf].names.iter())
                        .map(Rc::as_ref)
                        .chain([&d.name])
                        .flat_map(|n| self.words.all_names(n))
                })
                .collect()
        };
        let column_names: Vec<Vec<String>> = (0..columns)
            .map(|c| every_name(&self.place(2, c)))
            .collect();
        let layer_names = every_name(&layers);
        (table.rows, table.numbers, table.cells) = (vec![], vec![], vec![]);
        let mut before: Vec<String> = vec![];
        for r in 0..rows {
            // Every place takes its time, also an empty one.
            if !self.words.may_write((columns + 1) * size_of::<String>()) {
                return false;
            }
            let row_place = self.place(1, r);
            let mut labels = Vec::new();
            for (d, leaf) in &row_place {
                let d = &self.dimensions[*d];
                if d.hide_all {
                    continue;
                }
                let names = &d.leaves[*leaf].names;
                self.words.may_write(d.depth * size_of::<String>());
                for level in 0..d.depth {
                    labels.push(
                        names
                            .get(level)
                            .map_or_else(String::new, |n| self.marked(n, &mut used)),
                    );
                }
            }
            if labels.is_empty() {
                labels.push(String::new());
            }
            // A name that goes on from the row above is written once.
            let mut same = true;
            let mut cells: Vec<String> = labels
                .iter()
                .enumerate()
                .map(|(i, l)| {
                    same = same && i + 1 < labels.len() && before.get(i) == Some(l);
                    if same {
                        String::new()
                    } else {
                        l.clone()
                    }
                })
                .collect();
            let row_names = every_name(&row_place);
            let mut numbers = Vec::new();
            let mut full = false;
            for (c, names) in column_names.iter().enumerate() {
                let mut at = vec![0usize; self.dimensions.len()];
                for (d, leaf) in layers.iter().chain(&row_place).chain(&self.place(2, c)) {
                    at[*d] = self.dimensions[*d].leaves[*leaf].index;
                }
                let index = at.iter().zip(&self.dimensions).fold(0u64, |n, (i, d)| {
                    n.wrapping_mul(d.leaves.len() as u64)
                        .wrapping_add(*i as u64)
                });
                let value = self.cells.get(&index);
                full |= value.is_some();
                cells.push(value.map_or_else(String::new, |v| self.marked(v, &mut used)));
                let number = value.and_then(|v| match v.kind {
                    ValueKind::Number { x, .. } if x != -f64::MAX && x.is_finite() => Some(x),
                    _ => None,
                });
                if let Some(value) = number {
                    let around = [&row_names[..], names, &layer_names];
                    let letters = |n: &[String]| -> usize {
                        n.iter().map(|n| n.len() + size_of::<String>()).sum()
                    };
                    if !self.words.may_write(around.into_iter().map(letters).sum()) {
                        return false;
                    }
                    let names = around.concat();
                    table.cells.push(NamedNumber { names, value });
                }
                numbers.push(number);
            }
            // SPSS leaves out the rows that have nothing in them.
            if full {
                table.rows.push(cells);
                table.numbers.push(numbers);
                before = labels;
            }
        }
        // The same for columns.
        let labels = table.label_columns;
        let mut filled = vec![true; labels];
        filled.extend((labels..labels + columns).map(|at| {
            let mut cells = table.rows.iter().map(|r| &r[at]);
            cells.any(|c| !c.is_empty())
        }));
        fn keep<T>(row: &mut Vec<T>, wanted: &[bool]) {
            let mut wanted = wanted.iter();
            row.retain(|_| wanted.next() == Some(&true));
        }
        keep(&mut table.headers, &filled);
        table.rows.iter_mut().for_each(|r| keep(r, &filled));
        let numbers = &filled[labels..];
        table.numbers.iter_mut().for_each(|r| keep(r, numbers));
        if let Some(c) = &self.caption {
            table.footnotes = vec![self.marked(c, &mut used)];
        } else {
            table.footnotes.clear();
        }
        for n in used {
            let text = self.words.show(&self.footnotes[n].0);
            table.footnotes.push(format!("{}. {text}", self.mark(n)));
        }
        true
    }
}
