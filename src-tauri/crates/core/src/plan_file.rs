//! Reads a research plan or a questionnaire (.docx) as lines in the order of the text. The file is
//! only read, and nothing from it is stored.

use crate::comments_file::{attribute, heading_level, part_names, reader, styles, Styles};
use crate::dataset::file_name;
use crate::error::{CoreError, CoreResult};
use crate::thesis_file::{is_on, letter_of, part_xml, unreadable, word_bytes, MAX_DEPTH};
use quick_xml::events::Event;
use serde::Serialize;
use std::path::Path;

/// A plan has a few hundred lines. A longer text is not one.
const MAX_LINES: usize = 20_000;
const MAX_CELLS: usize = 100_000;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PlanLine {
    /// The cells of a table row stand in one line with " | " between them.
    pub text: String,
    /// The level of a heading from 1; none for ordinary text.
    pub level: Option<u8>,
    /// Every letter is bold. Many people write their headings this way.
    pub bold: bool,
    pub table: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanFile {
    pub file_name: String,
    pub words: usize,
    pub lines: Vec<PlanLine>,
}

pub fn read(path: &Path) -> CoreResult<PlanFile> {
    let bytes = word_bytes(path)?;
    let part = |name: &str| part_xml(&bytes, name);
    let document =
        part("word/document.xml")?.ok_or_else(|| CoreError::data("thesis_unreadable", ""))?;
    let names = part_names(&part("word/_rels/document.xml.rels")?.unwrap_or_default())?;
    let place = names
        .get("styles")
        .map_or("word/styles.xml", String::as_str);
    let lines = lines(&document, &styles(&part(place)?.unwrap_or_default())?)?;
    Ok(PlanFile {
        file_name: file_name(path),
        words: lines
            .iter()
            .flat_map(|l| l.text.split_whitespace())
            .filter(|w| *w != "|")
            .count(),
        lines,
    })
}

#[derive(Default)]
struct Paragraph {
    text: String,
    level: Option<u8>,
    contents: bool,
    /// Whether a letter was written that is not bold.
    plain: bool,
}

fn lines(xml: &str, styles: &Styles) -> CoreResult<Vec<PlanLine>> {
    let mut reader = reader(xml);
    let mut lines: Vec<PlanLine> = Vec::new();
    // Text boxes put paragraphs inside paragraphs, and cells can hold tables.
    let mut paragraphs: Vec<Paragraph> = Vec::new();
    let mut rows: Vec<Vec<String>> = Vec::new();
    // Deleted text, and the second copy that Word keeps for older versions.
    let mut skipped = 0usize;
    let mut cells = 0usize;
    let (mut in_run, mut in_text, mut hidden, mut bold) = (false, false, false, false);
    loop {
        if paragraphs.len() > MAX_DEPTH || rows.len() > MAX_DEPTH {
            return Err(unreadable(()));
        }
        match reader.read_event().map_err(unreadable)? {
            Event::Start(e) => {
                let name = e.local_name();
                let name = name.as_ref();
                if matches!(name, "del" | "moveFrom" | "Fallback") || skipped > 0 {
                    skipped += 1;
                    continue;
                }
                match (name, paragraphs.last_mut()) {
                    ("p", _) => paragraphs.push(Paragraph::default()),
                    ("tr", _) => rows.push(Vec::new()),
                    ("tc", _) => {
                        cells += 1;
                        if cells > MAX_CELLS {
                            return Err(CoreError::data("thesis_too_large", ""));
                        }
                        if let Some(row) = rows.last_mut() {
                            row.push(String::new());
                        }
                    }
                    ("pStyle", Some(p)) => {
                        let style = attribute(&e, "val").unwrap_or_default();
                        p.level = p.level.or(styles.levels.get(&style).copied());
                        p.contents = styles.contents.contains(&style);
                    }
                    ("outlineLvl", Some(p)) => p.level = heading_level(&e),
                    ("r", _) => (in_run, hidden, bold) = (true, false, false),
                    ("vanish", _) => hidden = is_on(&e),
                    // Arabic letters follow the setting for complex scripts.
                    ("b" | "bCs", _) if in_run => bold |= is_on(&e),
                    ("t", _) => in_text = !hidden,
                    ("tab" | "br" | "cr", Some(p)) if in_run => p.text.push(' '),
                    ("noBreakHyphen", Some(p)) if !hidden => p.text.push('-'),
                    _ => {}
                }
            }
            Event::End(e) => {
                if skipped > 0 {
                    skipped -= 1;
                    continue;
                }
                match e.local_name().as_ref() {
                    "t" => in_text = false,
                    "r" => in_run = false,
                    "p" => {
                        let p = paragraphs.pop().unwrap_or_default();
                        let text = p.text.split_whitespace().collect::<Vec<_>>().join(" ");
                        if text.is_empty() || p.contents {
                            continue;
                        }
                        if let Some(cell) = rows.last_mut().and_then(|row| row.last_mut()) {
                            if !cell.is_empty() {
                                cell.push(' ');
                            }
                            cell.push_str(&text);
                            continue;
                        }
                        lines.push(PlanLine {
                            text,
                            level: p.level,
                            bold: !p.plain,
                            table: false,
                        });
                    }
                    "tr" => {
                        let cells: Vec<String> = rows
                            .pop()
                            .unwrap_or_default()
                            .into_iter()
                            .filter(|c| !c.is_empty())
                            .collect();
                        let text = cells.join(" | ");
                        if text.is_empty() {
                            continue;
                        }
                        // The row of a table inside a cell belongs to that cell.
                        if let Some(cell) = rows.last_mut().and_then(|row| row.last_mut()) {
                            if !cell.is_empty() {
                                cell.push(' ');
                            }
                            cell.push_str(&text);
                            continue;
                        }
                        lines.push(PlanLine {
                            text,
                            level: None,
                            bold: false,
                            table: true,
                        });
                    }
                    _ => {}
                }
                if lines.len() > MAX_LINES {
                    return Err(CoreError::data("thesis_too_large", ""));
                }
            }
            Event::Text(t) if in_text && skipped == 0 => {
                if let Some(p) = paragraphs.last_mut() {
                    let text = t.xml10_content();
                    p.plain |= !bold && !text.trim().is_empty();
                    p.text.push_str(&text);
                }
            }
            Event::GeneralRef(r) if in_text && skipped == 0 => {
                if let Some(p) = paragraphs.last_mut() {
                    p.text.extend(letter_of(&r)?);
                }
            }
            Event::Eof => return Ok(lines),
            _ => {}
        }
    }
}
