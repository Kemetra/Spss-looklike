//! Reads the comments of a Word file (.docx), the words they stand on, and where those are. The file
//! is only read.

use crate::dataset::file_name;
use crate::error::{CoreError, CoreResult};
use crate::thesis_file::{hash, is_on, letter_of, part_xml, unreadable, word_bytes, MAX_DEPTH};
use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::path::Path;

const MAX_COMMENTS: usize = 5_000;
/// Word keeps one line for each comment about its thread, and may keep those of comments that are gone.
const MAX_THREADS: usize = 20 * MAX_COMMENTS;
const MAX_COMMENT_CHARS: usize = 10_000;
/// The words around a comment are kept with it, so only as many as it takes to find the place.
const MAX_AROUND_CHARS: usize = 300;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CommentReply {
    pub author: String,
    pub date: Option<String>,
    pub text: String,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
pub struct WordComment {
    pub author: String,
    /// As Word writes it: the time on the writer's own clock.
    pub date: Option<String>,
    pub text: String,
    /// Marked as resolved in Word.
    pub resolved: bool,
    /// The words that the comment stands on.
    pub quote: String,
    /// The paragraph where it starts.
    pub passage: String,
    /// The last heading before it.
    pub heading: String,
    /// The table it stands in, counted as `ThesisTable::index` counts.
    pub table: Option<usize>,
    pub replies: Vec<CommentReply>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommentsFile {
    pub file_name: String,
    pub sha256: String,
    /// In the order of the text.
    pub comments: Vec<WordComment>,
    /// Whether text was added or deleted with "Track changes" on. Such changes are not comments.
    pub tracked_changes: bool,
}

pub fn read(path: &Path) -> CoreResult<CommentsFile> {
    let bytes = word_bytes(path)?;
    let part = |name: &str| part_xml(&bytes, name);
    let document =
        part("word/document.xml")?.ok_or_else(|| CoreError::data("thesis_unreadable", ""))?;
    let names = part_names(&part("word/_rels/document.xml.rels")?.unwrap_or_default())?;
    let named = |kind: &str, usual: &str| {
        part(names.get(kind).map_or(usual, String::as_str)).map(Option::unwrap_or_default)
    };
    let raw = raw_comments(&named("comments", "word/comments.xml")?)?;
    let threads = threads(&named("commentsExtended", "word/commentsExtended.xml")?)?;
    let headings = styles(&named("styles", "word/styles.xml")?)?.levels;
    let ids: HashSet<&str> = raw.iter().map(|c| c.id.as_str()).collect();
    let (places, tracked_changes) = places(&document, &headings, &ids)?;
    Ok(CommentsFile {
        file_name: file_name(path),
        sha256: hash(&bytes),
        comments: put_together(raw, &threads, places),
        tracked_changes,
    })
}

pub(crate) fn attribute(e: &BytesStart<'_>, name: &str) -> Option<String> {
    let found = e
        .attributes()
        .flatten()
        .find(|a| a.key.local_name().as_ref() == name)?;
    Some(match quick_xml::escape::unescape(&found.value) {
        Ok(text) => text.into_owned(),
        Err(_) => found.value.to_string(),
    })
}

pub(crate) fn reader(xml: &str) -> Reader<&[u8]> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().expand_empty_elements = true;
    reader
}

/// Calls `each` for every element that starts.
fn elements(xml: &str, mut each: impl FnMut(&str, &BytesStart<'_>)) -> CoreResult<()> {
    let mut reader = reader(xml);
    loop {
        match reader.read_event().map_err(unreadable)? {
            Event::Start(e) => each(e.local_name().as_ref(), &e),
            Event::Eof => return Ok(()),
            _ => {}
        }
    }
}

/// The parts that are read beside the document, by the last word of their kind.
pub(crate) fn part_names(rels: &str) -> CoreResult<HashMap<String, String>> {
    let mut names = HashMap::new();
    elements(rels, |name, e| {
        if name != "Relationship" || attribute(e, "TargetMode").as_deref() == Some("External") {
            return;
        }
        if let (Some(kind), Some(target)) = (attribute(e, "Type"), attribute(e, "Target")) {
            let kind = kind.rsplit('/').next().unwrap_or_default().to_string();
            if !["comments", "commentsExtended", "styles"].contains(&kind.as_str()) {
                return;
            }
            let path = match target.strip_prefix('/') {
                Some(whole) => whole.to_string(),
                None => format!("word/{target}"),
            };
            names.entry(kind).or_insert(path);
        }
    })?;
    Ok(names)
}

/// What the styles of a file say about its paragraphs, by the id of the style.
#[derive(Default)]
pub(crate) struct Styles {
    /// The level of a heading, from 1.
    pub levels: HashMap<String, u8>,
    /// The lines of a table of contents, which repeat the headings.
    pub contents: HashSet<String>,
}

/// Word in another language keeps "heading 1" as the name behind its own.
pub(crate) fn styles(xml: &str) -> CoreResult<Styles> {
    let mut styles = Styles::default();
    let mut style = String::new();
    elements(xml, |name, e| match name {
        "style" => style = attribute(e, "styleId").unwrap_or_default(),
        "name" => {
            let called = attribute(e, "val").unwrap_or_default().to_lowercase();
            if called.starts_with("toc ") {
                styles.contents.insert(style.clone());
            } else if let Some(level) = called.strip_prefix("heading ") {
                if !called.ends_with("char") {
                    styles
                        .levels
                        .insert(style.clone(), level.parse().unwrap_or(1));
                }
            }
        }
        "outlineLvl" => {
            if let Some(level) = heading_level(e) {
                styles.levels.insert(style.clone(), level);
            }
        }
        _ => {}
    })?;
    Ok(styles)
}

/// The level that a paragraph or a style is given, from 1. Word's number 9 stands for ordinary text.
pub(crate) fn heading_level(e: &BytesStart<'_>) -> Option<u8> {
    let level: u8 = attribute(e, "val")?.parse().ok()?;
    (level < 9).then_some(level + 1)
}

#[derive(Default)]
struct RawComment {
    id: String,
    author: String,
    date: Option<String>,
    text: String,
    /// Names the last paragraph; the threads refer to it.
    paragraph: Option<String>,
}

fn raw_comments(xml: &str) -> CoreResult<Vec<RawComment>> {
    let mut reader = reader(xml);
    let mut all: Vec<RawComment> = Vec::new();
    let mut open = false;
    let mut in_text = false;
    loop {
        match reader.read_event().map_err(unreadable)? {
            Event::Start(e) => match (e.local_name().as_ref(), all.last_mut()) {
                ("comment", _) => {
                    if all.len() == MAX_COMMENTS {
                        return Err(CoreError::data("comments_too_many", ""));
                    }
                    open = true;
                    all.push(RawComment {
                        id: attribute(&e, "id").unwrap_or_default(),
                        author: attribute(&e, "author").unwrap_or_default(),
                        date: attribute(&e, "date"),
                        ..Default::default()
                    });
                }
                ("p", Some(c)) if open => {
                    c.paragraph = attribute(&e, "paraId");
                    if !c.text.is_empty() {
                        c.text.push('\n');
                    }
                }
                ("t", _) => in_text = open,
                ("tab" | "br" | "cr", Some(c)) if open => c.text.push(' '),
                ("noBreakHyphen", Some(c)) if open => c.text.push('-'),
                _ => {}
            },
            Event::End(e) => match e.local_name().as_ref() {
                "comment" => open = false,
                "t" => in_text = false,
                _ => {}
            },
            Event::Text(t) if in_text => {
                if let Some(c) = all.last_mut() {
                    c.text.push_str(&t.xml10_content());
                }
            }
            Event::GeneralRef(r) if in_text => {
                if let Some(c) = all.last_mut() {
                    c.text.extend(letter_of(&r)?);
                }
            }
            Event::Eof => break,
            _ => {}
        }
    }
    for c in &mut all {
        c.text = shorten(&c.text, MAX_COMMENT_CHARS);
    }
    Ok(all)
}

struct Thread {
    parent: Option<String>,
    done: bool,
}

fn threads(xml: &str) -> CoreResult<HashMap<String, Thread>> {
    let mut threads = HashMap::new();
    elements(xml, |name, e| {
        if name != "commentEx" || threads.len() > MAX_THREADS {
            return;
        }
        if let Some(id) = attribute(e, "paraId") {
            let done = matches!(attribute(e, "done").as_deref(), Some("1" | "true" | "on"));
            let parent = attribute(e, "paraIdParent");
            threads.insert(id, Thread { parent, done });
        }
    })?;
    match threads.len() > MAX_THREADS {
        true => Err(CoreError::data("comments_too_many", "")),
        false => Ok(threads),
    }
}

#[derive(Debug, Clone, Default)]
struct PlaceOf {
    order: usize,
    quote: String,
    passage: String,
    heading: String,
    table: Option<usize>,
}

fn shorten(text: &str, most: usize) -> String {
    let text = text.trim();
    match text.char_indices().nth(most) {
        Some((end, _)) => format!("{}…", text[..end].trim_end()),
        None => text.to_string(),
    }
}

#[derive(Default)]
struct Paragraph {
    text: String,
    heading: bool,
}

/// Where each comment stands, by its number in the file, and whether changes were tracked. Marks of
/// comments that the file does not hold, `ids`, are passed over.
fn places(
    xml: &str,
    headings: &HashMap<String, u8>,
    ids: &HashSet<&str>,
) -> CoreResult<(BTreeMap<String, PlaceOf>, bool)> {
    let mut reader = reader(xml);
    let mut places: BTreeMap<String, PlaceOf> = BTreeMap::new();
    let mut tracked = false;
    // Text boxes put paragraphs inside paragraphs.
    let mut paragraphs: Vec<Paragraph> = Vec::new();
    let mut heading = String::new();
    // Comments whose words are being read, and those whose paragraph has not ended yet.
    let (mut open, mut starting) = (BTreeSet::<String>::new(), BTreeSet::<String>::new());
    let mut tables: Vec<usize> = Vec::new();
    let mut table_count = 0;
    // As in thesis_file.rs, which counts the same tables: deleted text, and the second copy that
    // Word keeps for older versions.
    let mut skipped = 0usize;
    let (mut in_text, mut hidden) = (false, false);

    let start = |places: &mut BTreeMap<String, PlaceOf>, id: &str, table: Option<usize>| {
        let order = places.len();
        places.entry(id.to_string()).or_insert(PlaceOf {
            order,
            table,
            ..Default::default()
        });
    };
    loop {
        if paragraphs.len() > MAX_DEPTH {
            return Err(unreadable(()));
        }
        match reader.read_event().map_err(unreadable)? {
            Event::Start(e) => {
                let name = e.local_name();
                let name = name.as_ref();
                tracked |= matches!(name, "ins" | "del" | "moveFrom" | "moveTo");
                // The marks of a comment on deleted words may stand among them.
                let id = attribute(&e, "id").filter(|id| ids.contains(id.as_str()));
                match (name, id) {
                    ("commentRangeStart", Some(id)) => {
                        start(&mut places, &id, tables.last().copied());
                        starting.insert(id.clone());
                        open.insert(id);
                    }
                    ("commentRangeEnd", Some(id)) => {
                        open.remove(&id);
                    }
                    ("commentReference", Some(id)) if !places.contains_key(&id) => {
                        start(&mut places, &id, tables.last().copied());
                        starting.insert(id);
                    }
                    _ => {}
                }
                if matches!(name, "del" | "moveFrom" | "Fallback") || skipped > 0 {
                    skipped += 1;
                    continue;
                }
                match name {
                    "p" => paragraphs.push(Paragraph::default()),
                    "pStyle" => {
                        if let Some(p) = paragraphs.last_mut() {
                            p.heading |=
                                attribute(&e, "val").is_some_and(|s| headings.contains_key(&s));
                        }
                    }
                    "outlineLvl" => {
                        if let Some(p) = paragraphs.last_mut() {
                            p.heading = heading_level(&e).is_some();
                        }
                    }
                    "r" => hidden = false,
                    "vanish" => hidden = is_on(&e),
                    "t" => in_text = !hidden,
                    "tab" | "br" | "cr" | "noBreakHyphen" => {
                        let c = if name == "noBreakHyphen" { '-' } else { ' ' };
                        write(&mut paragraphs, &mut places, &mut open, c);
                    }
                    "tbl" => {
                        tables.push(table_count);
                        table_count += 1;
                    }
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
                    "tbl" => {
                        tables.pop();
                    }
                    "p" => {
                        let p = paragraphs.pop().unwrap_or_default();
                        let text = shorten(&p.text, MAX_AROUND_CHARS);
                        if p.heading && !text.is_empty() {
                            heading.clone_from(&text);
                        }
                        for id in std::mem::take(&mut starting) {
                            if let Some(place) = places.get_mut(&id) {
                                place.passage.clone_from(&text);
                                place.heading.clone_from(&heading);
                            }
                        }
                        quote(&mut places, &mut open, ' ');
                    }
                    _ => {}
                }
            }
            Event::Text(t) if in_text && skipped == 0 => {
                for c in t.xml10_content().chars() {
                    write(&mut paragraphs, &mut places, &mut open, c);
                }
            }
            Event::GeneralRef(r) if in_text && skipped == 0 => {
                if let Some(c) = letter_of(&r)? {
                    write(&mut paragraphs, &mut places, &mut open, c);
                }
            }
            Event::Eof => break,
            _ => {}
        }
    }
    for place in places.values_mut() {
        place.quote = shorten(&place.quote, MAX_AROUND_CHARS);
    }
    Ok((places, tracked))
}

/// One letter of the text, for its paragraph and for the comments that stand on it.
fn write(
    paragraphs: &mut [Paragraph],
    places: &mut BTreeMap<String, PlaceOf>,
    open: &mut BTreeSet<String>,
    c: char,
) {
    if let Some(p) = paragraphs.last_mut() {
        p.text.push(c);
    }
    quote(places, open, c);
}

/// A comment on a whole chapter needs only its first words, and is closed once it has them. Four bytes
/// hold any letter.
fn quote(places: &mut BTreeMap<String, PlaceOf>, open: &mut BTreeSet<String>, c: char) {
    open.retain(|id| {
        places.get_mut(id).is_some_and(|place| {
            place.quote.push(c);
            place.quote.len() <= 4 * MAX_AROUND_CHARS
        })
    });
}

/// Replies go under the comment that their thread began with.
fn put_together(
    raw: Vec<RawComment>,
    threads: &HashMap<String, Thread>,
    mut places: BTreeMap<String, PlaceOf>,
) -> Vec<WordComment> {
    let by_paragraph: HashMap<&str, usize> = (raw.iter().enumerate())
        .filter_map(|(i, c)| Some((c.paragraph.as_deref()?, i)))
        .collect();
    let thread = |i: usize| threads.get(raw[i].paragraph.as_deref()?);
    let first_of = |i: usize| {
        let mut at = i;
        // A damaged file could send this round in a circle.
        for _ in 0..raw.len() {
            let parent = thread(at).and_then(|t| by_paragraph.get(t.parent.as_deref()?));
            match parent {
                Some(&parent) if parent != at => at = parent,
                _ => break,
            }
        }
        at
    };
    let firsts: Vec<usize> = (0..raw.len()).map(first_of).collect();
    let mut found: Vec<(usize, WordComment)> = Vec::new();
    for (i, c) in raw.iter().enumerate().filter(|(i, _)| firsts[*i] == *i) {
        let place = places.remove(&c.id).unwrap_or(PlaceOf {
            order: usize::MAX,
            ..Default::default()
        });
        let replies = (raw.iter().enumerate())
            .filter(|(j, _)| *j != i && firsts[*j] == i)
            .map(|(_, r)| CommentReply {
                author: r.author.clone(),
                date: r.date.clone(),
                text: r.text.clone(),
            })
            .collect();
        found.push((
            place.order,
            WordComment {
                author: c.author.clone(),
                date: c.date.clone(),
                text: c.text.clone(),
                resolved: thread(i).is_some_and(|t| t.done),
                quote: place.quote,
                passage: place.passage,
                heading: place.heading,
                table: place.table,
                replies,
            },
        ));
    }
    found.sort_by_key(|(order, _)| *order);
    found.into_iter().map(|(_, c)| c).collect()
}
