//! Reads the tables and the paragraphs of a Word file (.docx) as text. The file is only read: it is
//! never changed, and nothing from it is stored. Numbers can be replaced in a new copy of it.

use crate::dataset::{extension, file_name, read_limited};
use crate::error::{CoreError, CoreResult};
use quick_xml::events::{BytesRef, BytesStart, Event};
use quick_xml::Reader;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::io::{Cursor, Read, Write};
use std::path::Path;

/// A thesis holds far less; a larger text is a damaged or hostile file.
const MAX_XML_BYTES: u64 = 200 * 1024 * 1024;
const MAX_CELLS: usize = 100_000;
/// Word itself allows 63 columns.
const MAX_COLUMNS: usize = 200;
/// Each letter keeps its place in the file, which takes many times its own room. A thesis of a thousand
/// pages has some three million.
const MAX_LETTERS: usize = 10_000_000;
const MAX_PARAGRAPHS: usize = 200_000;
/// With the empty ones, and those that lie inside others.
const MAX_TABLES: usize = 20_000;
const MAX_ROWS: usize = 200_000;
/// Paragraphs inside paragraphs, or rows inside rows.
pub(crate) const MAX_DEPTH: usize = 100;
const PARAGRAPHS_BEFORE: usize = 3;
const MAX_PARAGRAPH_CHARS: usize = 300;

/// Where a letter stands in the XML; the bytes from..to give this one letter.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Source {
    from: usize,
    to: usize,
    /// Inside a text element. A hyphen can also be an element of its own.
    in_text: bool,
}

/// A text that knows where its letters came from: one entry for each `char`.
#[derive(Debug, Clone, Default, PartialEq)]
struct Traced {
    text: String,
    sources: Vec<Option<Source>>,
}

impl Traced {
    fn push(&mut self, c: char, source: Option<Source>) {
        self.text.push(c);
        self.sources.push(source);
    }

    fn trimmed(&self) -> Traced {
        let text = self.text.trim();
        let start = self.text.chars().count() - self.text.trim_start().chars().count();
        Traced {
            text: text.to_string(),
            sources: self.sources[start..start + text.chars().count()].to_vec(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ThesisCell {
    /// Raised text is written after a `^`, so that a note mark is not read as a digit.
    pub text: String,
    pub column: usize,
    pub span: usize,
    /// Belongs to the cell above it.
    pub merged: bool,
    #[serde(skip)]
    sources: Vec<Option<Source>>,
}

/// A paragraph outside the tables.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
pub struct ThesisParagraph {
    pub text: String,
    #[serde(skip)]
    sources: Vec<Option<Source>>,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ThesisTable {
    /// Its place among all tables of the file, with the empty ones that are left out here.
    pub index: usize,
    /// The last paragraphs before the table, where its title usually is.
    pub before: Vec<String>,
    pub after: Option<String>,
    pub rows: Vec<Vec<ThesisCell>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThesisFile {
    pub file_name: String,
    /// Names these exact contents, so that a copy is never made from a file that changed since.
    pub sha256: String,
    pub tables: Vec<ThesisTable>,
    pub paragraphs: Vec<ThesisParagraph>,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq, Hash)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Place {
    Cell {
        table: usize,
        row: usize,
        cell: usize,
    },
    Paragraph {
        paragraph: usize,
    },
}

/// One number to replace. The places count UTF-16 units, as the screen does.
#[derive(Debug, Clone, Deserialize)]
pub struct ThesisEdit {
    pub place: Place,
    pub start: usize,
    pub end: usize,
    pub old: String,
    pub new: String,
}

/// The contents of a Word file, of the kind that can be read here.
pub(crate) fn word_bytes(path: &Path) -> CoreResult<Vec<u8>> {
    match extension(path).as_str() {
        "docx" | "docm" => read_limited(path),
        "doc" => Err(CoreError::data("thesis_old_word", "")),
        other => Err(CoreError::data("thesis_not_word", other)),
    }
}

pub fn read(path: &Path) -> CoreResult<ThesisFile> {
    let bytes = word_bytes(path)?;
    let (tables, paragraphs) = contents(&document_xml(&bytes)?)?;
    Ok(ThesisFile {
        file_name: file_name(path),
        sha256: hash(&bytes),
        tables,
        paragraphs,
    })
}

pub(crate) fn hash(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

pub(crate) fn unreadable<E>(_: E) -> CoreError {
    CoreError::data("thesis_unreadable", "")
}

/// A file with a password is not a zip archive, so it ends here as unreadable too.
fn document_xml(bytes: &[u8]) -> CoreResult<String> {
    part_xml(bytes, "word/document.xml")?.ok_or_else(|| CoreError::data("thesis_unreadable", ""))
}

/// One part of a Word file; none when the file has no such part.
pub(crate) fn part_xml(bytes: &[u8], name: &str) -> CoreResult<Option<String>> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).map_err(unreadable)?;
    let part = match archive.by_name(name) {
        Ok(part) => part,
        Err(zip::result::ZipError::FileNotFound) => return Ok(None),
        Err(e) => return Err(unreadable(e)),
    };
    let mut xml = Vec::new();
    part.take(MAX_XML_BYTES + 1)
        .read_to_end(&mut xml)
        .map_err(unreadable)?;
    if xml.len() as u64 > MAX_XML_BYTES {
        return Err(CoreError::data("thesis_too_large", ""));
    }
    String::from_utf8(xml).map(Some).map_err(unreadable)
}

/// A table that is still being read. Tables can stand inside cells of other tables.
struct OpenTable {
    index: usize,
    row: Vec<ThesisCell>,
    column: usize,
    cell: Option<ThesisCell>,
}

fn value(e: &BytesStart<'_>) -> Option<String> {
    e.attributes()
        .flatten()
        .find(|a| a.key.local_name().as_ref() == "val")
        .map(|a| a.value.to_string())
}

fn number(e: &BytesStart<'_>) -> usize {
    value(e)
        .and_then(|v| v.parse().ok())
        .unwrap_or(1)
        .min(MAX_COLUMNS)
}

pub(crate) fn is_on(e: &BytesStart<'_>) -> bool {
    !matches!(value(e).as_deref(), Some("0" | "false" | "off"))
}

fn shorten(text: &str) -> String {
    text.trim().chars().take(MAX_PARAGRAPH_CHARS).collect()
}

/// The letter that "&amp;" or "&#46;" stands for.
pub(crate) fn letter_of(r: &BytesRef<'_>) -> CoreResult<Option<char>> {
    Ok(match r.resolve_char_ref().map_err(unreadable)? {
        Some(c) => Some(c),
        None => match r.xml10_content().as_ref() {
            "lt" => Some('<'),
            "gt" => Some('>'),
            "amp" => Some('&'),
            "quot" => Some('"'),
            "apos" => Some('\''),
            _ => None,
        },
    })
}

type Contents = (Vec<ThesisTable>, Vec<ThesisParagraph>);

fn contents(xml: &str) -> CoreResult<Contents> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().expand_empty_elements = true;
    let mut done: Vec<ThesisTable> = Vec::new();
    let mut open: Vec<OpenTable> = Vec::new();
    // Text boxes put paragraphs inside paragraphs.
    let mut paragraphs: Vec<Traced> = Vec::new();
    let mut prose: Vec<ThesisParagraph> = Vec::new();
    let mut recent: Vec<String> = Vec::new();
    let mut without_after = 0;
    // Inside deleted text, or inside the second copy that Word keeps for older versions.
    let mut skipped = 0usize;
    let (mut in_text, mut raised, mut hidden) = (false, false, false);
    let (mut cells, mut rows, mut letters) = (0usize, 0usize, 0usize);
    let too_large = || CoreError::data("thesis_too_large", "");

    loop {
        if paragraphs.len() > MAX_DEPTH {
            return Err(unreadable(()));
        }
        if letters > MAX_LETTERS
            || prose.len() > MAX_PARAGRAPHS
            || done.len() > MAX_TABLES
            || rows > MAX_ROWS
        {
            return Err(too_large());
        }
        let from = reader.buffer_position() as usize;
        let event = reader.read_event().map_err(unreadable)?;
        let to = reader.buffer_position() as usize;
        match event {
            Event::Start(e) => {
                let name = e.local_name();
                let name = name.as_ref();
                if matches!(name, "del" | "moveFrom" | "Fallback") || skipped > 0 {
                    skipped += 1;
                    continue;
                }
                // Each of them writes one letter at most.
                letters += usize::from(matches!(name, "t" | "tab" | "br" | "cr" | "noBreakHyphen"));
                match name {
                    "p" => paragraphs.push(Traced::default()),
                    "r" => (raised, hidden) = (false, false),
                    "vertAlign" => raised = value(&e).as_deref() == Some("superscript"),
                    "vanish" => hidden = is_on(&e),
                    "t" => {
                        in_text = !hidden;
                        if raised && in_text {
                            if let Some(p) = paragraphs.last_mut() {
                                p.push('^', None);
                            }
                        }
                    }
                    "tab" | "br" | "cr" => {
                        if let Some(p) = paragraphs.last_mut() {
                            p.push(' ', None);
                        }
                    }
                    // Often the minus sign of a number.
                    "noBreakHyphen" if !hidden => {
                        if let Some(p) = paragraphs.last_mut() {
                            p.push(
                                '-',
                                Some(Source {
                                    from,
                                    to,
                                    in_text: false,
                                }),
                            );
                        }
                    }
                    "tbl" => {
                        open.push(OpenTable {
                            index: done.len(),
                            row: vec![],
                            column: 0,
                            cell: None,
                        });
                        done.push(ThesisTable {
                            index: done.len(),
                            before: recent.clone(),
                            ..Default::default()
                        });
                    }
                    _ => {
                        if let Some(table) = open.last_mut() {
                            match name {
                                "tr" => {
                                    rows += 1;
                                    (table.row, table.column) = (vec![], 0);
                                }
                                "gridBefore" => table.column += number(&e),
                                "tc" => {
                                    cells += 1;
                                    if cells > MAX_CELLS {
                                        return Err(too_large());
                                    }
                                    table.cell = Some(ThesisCell {
                                        column: table.column,
                                        span: 1,
                                        ..Default::default()
                                    });
                                }
                                "gridSpan" => {
                                    if let Some(cell) = &mut table.cell {
                                        cell.span = number(&e).max(1);
                                    }
                                }
                                "vMerge" => {
                                    if let Some(cell) = &mut table.cell {
                                        cell.merged = value(&e).as_deref() != Some("restart");
                                    }
                                }
                                _ => {}
                            }
                        }
                    }
                }
            }
            Event::End(e) => {
                if skipped > 0 {
                    skipped -= 1;
                    continue;
                }
                match e.local_name().as_ref() {
                    "t" => in_text = false,
                    "p" => {
                        let traced = paragraphs.pop().unwrap_or_default().trimmed();
                        let text = &traced.text;
                        if text.is_empty() {
                            continue;
                        }
                        if let Some(cell) = open.last_mut().and_then(|t| t.cell.as_mut()) {
                            if !cell.text.is_empty() {
                                cell.text.push('\n');
                                cell.sources.push(None);
                            }
                            cell.text.push_str(text);
                            cell.sources.extend(traced.sources);
                        } else if open.is_empty() {
                            for table in &mut done[without_after..] {
                                table.after = Some(shorten(text));
                            }
                            without_after = done.len();
                            recent.push(shorten(text));
                            if recent.len() > PARAGRAPHS_BEFORE {
                                recent.remove(0);
                            }
                            prose.push(ThesisParagraph {
                                text: traced.text,
                                sources: traced.sources,
                            });
                        }
                    }
                    "tc" => {
                        if let Some(table) = open.last_mut() {
                            if let Some(cell) = table.cell.take() {
                                table.column += cell.span;
                                table.row.push(cell);
                            }
                        }
                    }
                    "tr" => {
                        if let Some(table) = open.last_mut() {
                            done[table.index].rows.push(std::mem::take(&mut table.row));
                        }
                    }
                    "tbl" => {
                        open.pop();
                    }
                    _ => {}
                }
            }
            Event::Text(t) if in_text && skipped == 0 => {
                if let Some(p) = paragraphs.last_mut() {
                    let content = t.xml10_content();
                    letters += content.chars().count();
                    if letters > MAX_LETTERS {
                        return Err(too_large());
                    }
                    // Line ends may have been rewritten; then the places of the letters are not known.
                    let exact = xml.get(from..to) == Some(content.as_ref());
                    for (at, c) in content.char_indices() {
                        let source = exact.then(|| Source {
                            from: from + at,
                            to: from + at + c.len_utf8(),
                            in_text: true,
                        });
                        p.push(c, source);
                    }
                }
            }
            Event::GeneralRef(r) if in_text && skipped == 0 => {
                if let Some(p) = paragraphs.last_mut() {
                    if let Some(c) = letter_of(&r)? {
                        letters += 1;
                        let exact = xml.get(from..to).is_some_and(|x| x.starts_with('&'));
                        p.push(
                            c,
                            exact.then_some(Source {
                                from,
                                to,
                                in_text: true,
                            }),
                        );
                    }
                }
            }
            Event::Eof => break,
            _ => {}
        }
    }
    done.retain(|t| t.rows.iter().flatten().any(|c| !c.text.is_empty()));
    Ok((done, prose))
}

/// The text at a place, and where its letters stand in the XML.
fn at(contents: &Contents, place: Place) -> Option<(&str, &[Option<Source>])> {
    match place {
        Place::Cell { table, row, cell } => {
            let table = contents.0.iter().find(|t| t.index == table)?;
            let cell = table.rows.get(row)?.get(cell)?;
            Some((&cell.text, &cell.sources))
        }
        Place::Paragraph { paragraph } => {
            let p = contents.1.get(paragraph)?;
            Some((&p.text, &p.sources))
        }
    }
}

/// The number of the letter that starts at a UTF-16 place.
fn letter_at(text: &str, unit: usize) -> Option<usize> {
    let mut units = 0;
    for (i, c) in text.chars().chain(['\0']).enumerate() {
        if units == unit {
            return Some(i);
        }
        units += c.len_utf16();
    }
    None
}

/// Replaces numbers in the XML. The first letter of a number takes the new number, with its look;
/// the other letters go. Everything around them stays byte for byte as it was.
fn edited(xml: &str, contents: &Contents, edits: &[ThesisEdit]) -> Option<String> {
    let mut changes: BTreeMap<usize, (usize, String)> = BTreeMap::new();
    for edit in edits {
        let (text, sources) = at(contents, edit.place)?;
        let (start, end) = (letter_at(text, edit.start)?, letter_at(text, edit.end)?);
        if start >= end
            || !text
                .chars()
                .skip(start)
                .take(end - start)
                .eq(edit.old.chars())
        {
            return None;
        }
        let letters: Vec<Source> = sources[start..end].iter().copied().collect::<Option<_>>()?;
        let first = letters.iter().position(|l| l.in_text)?;
        for (i, letter) in letters.iter().enumerate() {
            let new = if i == first {
                crate::export_docs::xml_escape(&edit.new)
            } else {
                String::new()
            };
            if changes.insert(letter.from, (letter.to, new)).is_some() {
                return None;
            }
            // A space that comes to stand at the end of its text would be lost without this mark.
            if letter.in_text {
                let tag = xml[..letter.from].rfind('<')?;
                let close = tag + xml[tag..].find('>')?;
                if !xml[tag..close].contains("xml:space") {
                    changes.insert(close, (close, r#" xml:space="preserve""#.to_string()));
                }
            }
        }
    }
    let mut out = String::with_capacity(xml.len() + 64 * edits.len());
    let mut done = 0;
    for (from, (to, new)) in changes {
        out.push_str(xml.get(done..from)?);
        out.push_str(&new);
        done = to;
    }
    out.push_str(xml.get(done..)?);
    Some(out)
}

/// The same archive with another text; every other part is copied as it is.
fn with_document(bytes: &[u8], xml: &str) -> zip::result::ZipResult<Vec<u8>> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes))?;
    let mut out = zip::ZipWriter::new(Cursor::new(Vec::with_capacity(bytes.len())));
    for i in 0..archive.len() {
        let part = archive.by_index_raw(i)?;
        if part.name().is_ok_and(|n| n == "word/document.xml") {
            let options = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated)
                .last_modified_time(part.last_modified().unwrap_or_default());
            out.start_file("word/document.xml", options)?;
            out.write_all(xml.as_bytes())?;
        } else {
            out.raw_copy_file(part)?;
        }
    }
    Ok(out.finish()?.into_inner())
}

/// What a text must be after its edits.
fn expected(text: &str, edits: &[&ThesisEdit]) -> String {
    let mut units: Vec<u16> = text.encode_utf16().collect();
    let mut edits = edits.to_vec();
    edits.sort_by_key(|e| std::cmp::Reverse(e.start));
    for e in edits {
        units.splice(e.start..e.end, e.new.encode_utf16());
    }
    String::from_utf16_lossy(&units)
}

/// Whether the new file says what was asked for, and says everything else as before.
fn is_right(before: &Contents, after: &Contents, edits: &[ThesisEdit]) -> bool {
    let right = |place: Place, was: &str, is: &str| {
        let here: Vec<&ThesisEdit> = edits.iter().filter(|e| e.place == place).collect();
        if here.is_empty() {
            was == is
        } else {
            expected(was, &here) == is
        }
    };
    before.0.len() == after.0.len()
        && before.1.len() == after.1.len()
        && before.0.iter().zip(&after.0).all(|(a, b)| {
            a.rows.len() == b.rows.len()
                && a.rows.iter().zip(&b.rows).enumerate().all(|(row, (x, y))| {
                    x.len() == y.len()
                        && x.iter().zip(y).enumerate().all(|(cell, (x, y))| {
                            let table = a.index;
                            right(Place::Cell { table, row, cell }, &x.text, &y.text)
                        })
                })
        })
        && before
            .1
            .iter()
            .zip(&after.1)
            .enumerate()
            .all(|(paragraph, (x, y))| right(Place::Paragraph { paragraph }, &x.text, &y.text))
}

/// Writes a new Word file with these numbers replaced. The thesis itself is only read.
pub fn write_copy(
    source: &Path,
    dest: &Path,
    sha256: &str,
    edits: &[ThesisEdit],
) -> CoreResult<()> {
    if extension(source) != extension(dest) {
        return Err(CoreError::data("thesis_not_word", extension(dest)));
    }
    let same = match (source.canonicalize(), dest.canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => source == dest,
    };
    if same {
        return Err(CoreError::data("thesis_same_file", ""));
    }
    let bytes = read_limited(source)?;
    if hash(&bytes) != sha256 {
        return Err(CoreError::data("thesis_changed", ""));
    }
    let failed = || CoreError::data("thesis_copy_failed", "");
    let xml = document_xml(&bytes)?;
    let before = contents(&xml)?;
    let xml = edited(&xml, &before, edits).ok_or_else(failed)?;
    let copy = with_document(&bytes, &xml).map_err(|_| failed())?;
    // What is saved is read once more from its own bytes.
    if !is_right(&before, &contents(&document_xml(&copy)?)?, edits) {
        return Err(failed());
    }
    crate::output_file::replace(dest, &copy).map_err(|e| CoreError::not_saved("save_failed", e))
}
