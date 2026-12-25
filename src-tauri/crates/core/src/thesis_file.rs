//! Reads the tables of a Word file (.docx) as text cells. The file is only read: it is never
//! changed, and nothing from it is stored.

use crate::dataset::{extension, file_name, read_limited};
use crate::error::{CoreError, CoreResult};
use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;
use serde::Serialize;
use std::io::{Cursor, Read};
use std::path::Path;

/// A thesis holds far less; a larger text is a damaged or hostile file.
const MAX_XML_BYTES: u64 = 200 * 1024 * 1024;
const MAX_CELLS: usize = 100_000;
/// Word itself allows 63 columns.
const MAX_COLUMNS: usize = 200;
const PARAGRAPHS_BEFORE: usize = 3;
const MAX_PARAGRAPH_CHARS: usize = 300;

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ThesisCell {
    /// Raised text is written after a `^`, so that a note mark is not read as a digit.
    pub text: String,
    pub column: usize,
    pub span: usize,
    /// Belongs to the cell above it.
    pub merged: bool,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ThesisTable {
    /// The last paragraphs before the table, where its title usually is.
    pub before: Vec<String>,
    pub after: Option<String>,
    pub rows: Vec<Vec<ThesisCell>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThesisFile {
    pub file_name: String,
    pub tables: Vec<ThesisTable>,
}

pub fn read(path: &Path) -> CoreResult<ThesisFile> {
    match extension(path).as_str() {
        "docx" | "docm" => {}
        "doc" => return Err(CoreError::data("thesis_old_word", "")),
        other => return Err(CoreError::data("thesis_not_word", other)),
    }
    let xml = document_xml(&read_limited(path)?)?;
    Ok(ThesisFile {
        file_name: file_name(path),
        tables: tables(&xml)?,
    })
}

fn unreadable<E>(_: E) -> CoreError {
    CoreError::data("thesis_unreadable", "")
}

/// A file with a password is not a zip archive, so it ends here as unreadable too.
fn document_xml(bytes: &[u8]) -> CoreResult<String> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).map_err(unreadable)?;
    let part = archive.by_name("word/document.xml").map_err(unreadable)?;
    let mut xml = Vec::new();
    part.take(MAX_XML_BYTES + 1)
        .read_to_end(&mut xml)
        .map_err(unreadable)?;
    if xml.len() as u64 > MAX_XML_BYTES {
        return Err(CoreError::data("thesis_too_large", ""));
    }
    String::from_utf8(xml).map_err(unreadable)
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

fn is_on(e: &BytesStart<'_>) -> bool {
    !matches!(value(e).as_deref(), Some("0" | "false" | "off"))
}

fn shorten(text: &str) -> String {
    text.trim().chars().take(MAX_PARAGRAPH_CHARS).collect()
}

fn tables(xml: &str) -> CoreResult<Vec<ThesisTable>> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().expand_empty_elements = true;
    let mut done: Vec<ThesisTable> = Vec::new();
    let mut open: Vec<OpenTable> = Vec::new();
    // Text boxes put paragraphs inside paragraphs.
    let mut paragraphs: Vec<String> = Vec::new();
    let mut recent: Vec<String> = Vec::new();
    let mut without_after = 0;
    // Inside deleted text, or inside the second copy that Word keeps for older versions.
    let mut skipped = 0usize;
    let (mut in_text, mut raised, mut hidden) = (false, false, false);
    let mut cells = 0usize;

    loop {
        match reader.read_event().map_err(unreadable)? {
            Event::Start(e) => {
                let name = e.local_name();
                let name = name.as_ref();
                if matches!(name, "del" | "moveFrom" | "Fallback") || skipped > 0 {
                    skipped += 1;
                    continue;
                }
                match name {
                    "p" => paragraphs.push(String::new()),
                    "r" => (raised, hidden) = (false, false),
                    "vertAlign" => raised = value(&e).as_deref() == Some("superscript"),
                    "vanish" => hidden = is_on(&e),
                    "t" => {
                        in_text = !hidden;
                        if raised && in_text {
                            if let Some(p) = paragraphs.last_mut() {
                                p.push('^');
                            }
                        }
                    }
                    "tab" | "br" | "cr" => {
                        if let Some(p) = paragraphs.last_mut() {
                            p.push(' ');
                        }
                    }
                    // Often the minus sign of a number.
                    "noBreakHyphen" if !hidden => {
                        if let Some(p) = paragraphs.last_mut() {
                            p.push('-');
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
                            before: recent.clone(),
                            ..Default::default()
                        });
                    }
                    _ => {
                        if let Some(table) = open.last_mut() {
                            match name {
                                "tr" => (table.row, table.column) = (vec![], 0),
                                "gridBefore" => table.column += number(&e),
                                "tc" => {
                                    cells += 1;
                                    if cells > MAX_CELLS {
                                        return Err(CoreError::data("thesis_too_large", ""));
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
                        let text = paragraphs.pop().unwrap_or_default();
                        if text.trim().is_empty() {
                            continue;
                        }
                        if let Some(cell) = open.last_mut().and_then(|t| t.cell.as_mut()) {
                            if !cell.text.is_empty() {
                                cell.text.push('\n');
                            }
                            cell.text.push_str(text.trim());
                        } else if open.is_empty() {
                            for table in &mut done[without_after..] {
                                table.after = Some(shorten(&text));
                            }
                            without_after = done.len();
                            recent.push(shorten(&text));
                            if recent.len() > PARAGRAPHS_BEFORE {
                                recent.remove(0);
                            }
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
                    p.push_str(&t.xml10_content());
                }
            }
            Event::GeneralRef(r) if in_text && skipped == 0 => {
                if let Some(p) = paragraphs.last_mut() {
                    match r.resolve_char_ref().map_err(unreadable)? {
                        Some(c) => p.push(c),
                        None => p.push_str(match r.xml10_content().as_ref() {
                            "lt" => "<",
                            "gt" => ">",
                            "amp" => "&",
                            "quot" => "\"",
                            "apos" => "'",
                            _ => "",
                        }),
                    }
                }
            }
            Event::Eof => break,
            _ => {}
        }
    }
    done.retain(|t| t.rows.iter().flatten().any(|c| !c.text.is_empty()));
    Ok(done)
}
