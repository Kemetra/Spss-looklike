//! Results as one page for a browser: a menu at the side, a card for each subject, tabs, drawings,
//! light and dark, and print. Everything is inside the file: it asks the network for nothing, and
//! its rules forbid it to. Every text of a result is escaped, so nothing in it is read as code.

use crate::export_docs::{
    html_escape, Mark, Picture, Plot, SimpleBlock, SimpleDoc, SimpleTable, Spot, Tone,
};
use crate::table_shape::{
    chapter_numbers, goes_on, has_two_rows, numbers_apart, on_pages, plain, term_of, unbroken, way,
    with_marks, Head,
};
use base64::Engine;
use sha2::{Digest, Sha256};
use std::fmt::Write as _;

const CSS: &str = include_str!("../../../resources/web_report/report.css");
const JS: &str = include_str!("../../../resources/web_report/report.js");
/// IBM Plex Sans Arabic, under the SIL Open Font License: the font, its weight and its letters.
const FONTS: [(&[u8], u16, &str); 4] = [
    (
        include_bytes!("../../../resources/web_report/plex-arabic-400.woff2"),
        400,
        ARABIC,
    ),
    (
        include_bytes!("../../../resources/web_report/plex-arabic-600.woff2"),
        600,
        ARABIC,
    ),
    (
        include_bytes!("../../../resources/web_report/plex-latin-400.woff2"),
        400,
        LATIN,
    ),
    (
        include_bytes!("../../../resources/web_report/plex-latin-600.woff2"),
        600,
        LATIN,
    ),
];
const ARABIC: &str = "U+0600-06FF,U+0750-077F,U+0870-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC";
const LATIN: &str = "U+0000-00FF,U+2000-200B,U+2010-206F,U+2190-2193,U+2212,U+2215";

fn base64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

/// A text without the signs that a page may not hold.
fn text(raw: &str) -> String {
    let clean: String = raw
        .chars()
        .filter(|c| !c.is_control() || "\n\t".contains(*c))
        .collect();
    html_escape(&clean)
}

/// What stands on the page in its direction. After Arabic letters, "18-25" is marked, or it would be
/// drawn as "25-18".
fn directed(rtl: bool, sign: &str, name: &str) -> String {
    let way = way(rtl, name);
    let shown = match way {
        "rtl" => text(&with_marks(name)),
        _ => placed(name),
    };
    format!("<bdi dir=\"{way}\">{sign}{shown}</bdi>")
}

fn name_html(rtl: bool, name: &str) -> String {
    directed(rtl, "", name)
}

/// A sentence, with "p = .002" in one piece.
fn sentence(raw: &str) -> String {
    placed(&unbroken(raw))
}

/// A line of either language with its numbers in their order: after Arabic letters, "18-25" would be
/// drawn as "25-18". The text itself has no marks, so a copy of it is what the file has.
fn placed(raw: &str) -> String {
    let parts = numbers_apart(raw);
    // After an Arabic word the brackets of "(4-14)" stand apart from its number.
    let bracketed = |i: usize| {
        let near = |i: Option<usize>| i.and_then(|i| parts.get(i)).map_or("", |p| &p.text);
        near(i.checked_sub(1)).ends_with('(')
            && near(Some(i + 1)).starts_with(')')
            && matches!(
                chapter_numbers(&format!("({})", parts[i].text))[..],
                [(_, true)]
            )
    };
    let left = |i: usize| match bracketed(i) {
        true => "<span dir=\"ltr\" class=\"table-number\">",
        false => "<span dir=\"ltr\">",
    };
    (parts.iter().enumerate())
        .map(|(i, part)| match (part.turned, part.behind) {
            (false, _) => (chapter_numbers(&part.text).into_iter())
                .map(|(piece, number)| match number {
                    true => format!("<span class=\"table-number\">{}</span>", text(piece)),
                    false => text(piece),
                })
                .collect(),
            (_, false) => format!("{}{}</span>", left(i), text(&part.text)),
            _ => format!(
                "{}{}</span><span class=\"from-right\"></span>",
                left(i),
                text(&part.text)
            ),
        })
        .collect()
}

/// The same with marks, for the name of a tab, which the page writes itself.
fn placed_name(raw: &str) -> String {
    (numbers_apart(raw).iter())
        .map(|part| match part.turned {
            true => text(&format!("\u{2066}{}\u{2069}\u{200f}", part.text)),
            false => text(&part.text),
        })
        .collect()
}

/// A fixed word of the page.
fn tr(rtl: bool, en: &'static str, ar: &'static str) -> &'static str {
    if rtl {
        ar
    } else {
        en
    }
}

/// What the script writes on its buttons.
fn words(rtl: bool) -> String {
    let all = serde_json::json!({
        "menu": tr(rtl, "Contents", "المحتويات"),
        "dark": tr(rtl, "Dark", "ألوان داكنة"),
        "light": tr(rtl, "Light", "ألوان فاتحة"),
        "print": tr(rtl, "Print", "طباعة"),
        "copy": tr(rtl, "Copy table", "نسخ الجدول"),
        "copied": tr(rtl, "Copied", "تم النسخ"),
        "notCopied": tr(rtl, "Could not copy", "تعذر النسخ"),
        "save": tr(rtl, "Save drawing", "حفظ الرسم"),
        "rows": tr(rtl, "Find a row", "ابحث عن صف"),
        "search": tr(rtl, "Search the report", "ابحث في التقرير"),
        "nothing": tr(rtl, "Nothing found", "لا توجد نتائج"),
    });
    all.to_string()
}

/// A tab of a card: its name, and what stands in it.
struct Pane<'a> {
    tab: String,
    parts: Vec<Part<'a>>,
}
enum Part<'a> {
    /// Tables of the same kind about different things stand in one table, each under its own name.
    Tables(Vec<&'a SimpleTable>),
    Picture(&'a Picture),
    Html(String),
}
struct Card<'a> {
    part: String,
    name: String,
    /// Its English name.
    term: Option<String>,
    panes: Vec<Pane<'a>>,
}

impl<'a> Card<'a> {
    fn of_html(part: &str, name: &str, html: String) -> Card<'a> {
        Card {
            part: part.into(),
            name: name.into(),
            term: None,
            panes: vec![Pane {
                tab: String::new(),
                parts: vec![Part::Html(html)],
            }],
        }
    }
}

/// A line of a source, where the part between two asterisks is in italics.
fn source(line: &str) -> String {
    let parts: Vec<String> = line.split('*').map(text).collect();
    let line = match parts.len() % 2 {
        1 => (parts.iter().enumerate())
            .map(|(i, p)| match i % 2 {
                1 => format!("<i>{p}</i>"),
                _ => p.clone(),
            })
            .collect(),
        _ => text(line),
    };
    format!("<p class=\"source\" dir=\"ltr\">{line}</p>")
}

/// The sentences that say what was found.
fn answer_card<'a>(doc: &SimpleDoc, part: &str, name: &str) -> Option<Card<'a>> {
    let html: String = (doc.paragraphs.iter().enumerate())
        .map(|(i, p)| {
            let class = match i == 0 && doc.answer {
                true => " class=\"lead\"",
                false => "",
            };
            format!("<p{class}>{}</p>", sentence(p))
        })
        .collect();
    (!html.is_empty()).then(|| Card::of_html(part, name, html))
}

/// Everything of one result in cards, in the order of reading.
fn cards(doc: &SimpleDoc) -> Vec<Card<'_>> {
    let rtl = doc.locale == "ar";
    let answer = tr(rtl, "The answer", "النتيجة");
    let mut all: Vec<Card> = Vec::new();
    if doc.explained.is_none() {
        all.extend(answer_card(doc, answer, tr(rtl, "In short", "الخلاصة")));
    }

    // Drawings without a place follow the sentences, and tables without one come last.
    let mut entries: Vec<(Spot, Part)> = Vec::new();
    let spot = |part: &str, card: String, at: i64| Spot {
        part: part.into(),
        card,
        term: None,
        tab: String::new(),
        at,
    };
    for picture in &doc.pictures {
        let place = (picture.place.clone())
            .unwrap_or_else(|| spot(answer, last_line(&picture.title).into(), -1));
        entries.push((place, Part::Picture(picture)));
    }
    for table in &doc.tables {
        let tables = tr(rtl, "The tables", "الجداول");
        let place = (table.place.clone()).unwrap_or_else(|| spot(tables, table.name(), i64::MAX));
        entries.push((place, Part::Tables(vec![table])));
    }
    entries.sort_by_key(|e| e.0.at);
    let first = all.len();
    for (place, entry) in entries {
        let Spot {
            part,
            card: name,
            term,
            tab,
            ..
        } = place;
        let at = match (all[first..].iter()).position(|c| c.part == part && c.name == name) {
            Some(at) => first + at,
            None => {
                // A part that has begun goes on where it stands.
                let after = all.iter().rposition(|c| c.part == part);
                let at = after.map_or(all.len(), |i| i + 1).max(first);
                let card = Card {
                    part,
                    name,
                    term,
                    panes: Vec::new(),
                };
                all.insert(at, card);
                at
            }
        };
        let panes = &mut all[at].panes;
        let pane = match panes.iter().position(|p| p.tab == tab) {
            Some(i) => &mut panes[i],
            None => {
                panes.push(Pane {
                    tab,
                    parts: Vec::new(),
                });
                panes.last_mut().expect("just added")
            }
        };
        match (pane.parts.last_mut(), entry) {
            (Some(Part::Tables(list)), Part::Tables(new))
                if new[0].about.is_some()
                    && list[0].about.is_some()
                    && list[0].headers == new[0].headers
                    && shared_name(list[0]) == shared_name(new[0]) =>
            {
                list.extend(new);
            }
            (_, entry) => pane.parts.push(entry),
        }
    }
    for card in &mut all[first..] {
        // A card with one table says its English name too.
        if let ([Pane { parts, .. }], None) = (card.panes.as_slice(), &card.term) {
            if let [Part::Tables(tables)] = parts.as_slice() {
                if shared_name(tables[0]) == card.name {
                    card.term = tables[0].term.clone();
                }
            }
        }
        // What stands under the tabs comes after them.
        card.panes.sort_by_key(|p| p.tab.is_empty());
    }
    all.extend(block_cards(doc));

    let mut end = tr(rtl, "How it was calculated", "طريقة الحساب").to_string();
    if let Some(place) = &doc.explained {
        all.extend(answer_card(doc, &place.part, &place.card));
        end.clone_from(&place.part);
    }
    let notes: String = (doc.footnotes.iter().enumerate())
        .map(|(i, note)| {
            let class = match doc.is_source(i) {
                true => "note source",
                false => "note",
            };
            format!("<p class=\"{class}\">{}</p>", sentence(note))
        })
        .collect();
    if !notes.is_empty() {
        let name = tr(rtl, "Notes and method", "ملاحظات وطريقة الحساب");
        all.push(Card::of_html(&end, name, notes));
    }
    if !doc.sources.is_empty() {
        let name = tr(rtl, "How to cite", "مراجع تُكتب مع هذه النتيجة");
        let mut card = Card::of_html(&end, name, doc.sources.iter().map(|s| source(s)).collect());
        card.term = rtl.then(|| "How to cite".into());
        all.push(card);
    }
    all
}

/// The parts of a chapter, or what a script showed. Each main heading begins a card.
fn block_cards(doc: &SimpleDoc) -> Vec<Card<'_>> {
    let rtl = doc.locale == "ar";
    let mut all: Vec<Card> = Vec::new();
    let part = tr(rtl, "The content", "المحتوى");
    for block in &doc.blocks {
        if let SimpleBlock::Heading { level: 0..=2, text } = block {
            all.push(Card {
                part: part.into(),
                name: text.clone(),
                term: None,
                panes: Vec::new(),
            });
            continue;
        }
        if all.is_empty() {
            all.push(Card {
                part: part.into(),
                name: tr(rtl, "The output", "المخرجات").into(),
                term: None,
                panes: Vec::new(),
            });
        }
        let card = all.last_mut().expect("just added");
        if card.panes.is_empty() {
            card.panes.push(Pane {
                tab: String::new(),
                parts: Vec::new(),
            });
        }
        card.panes[0].parts.push(match block {
            SimpleBlock::Table(table) => Part::Tables(vec![table]),
            SimpleBlock::Picture(picture) => Part::Picture(picture),
            other => Part::Html(block_html(other, rtl)),
        });
    }
    all.retain(|c| !c.panes.is_empty());
    all
}

fn block_html(block: &SimpleBlock, rtl: bool) -> String {
    match block {
        SimpleBlock::Text { text: t, tone } => {
            let class = match tone {
                Tone::Plain => "",
                Tone::Strong => " class=\"strong\"",
                Tone::Note => " class=\"note\"",
            };
            format!("<p{class}>{}</p>", sentence(t))
        }
        SimpleBlock::Heading { text: t, .. } => format!("<h4 class=\"name\">{}</h4>", placed(t)),
        SimpleBlock::Code { text: t } => format!("<pre dir=\"ltr\">{}</pre>", text(t)),
        SimpleBlock::Image { data, alt } => match Plot::read(data) {
            Some(plot) => drawing(
                &format!("png;base64,{data}"),
                plot.width.min(900.0),
                alt,
                None,
                &[],
            ),
            None => String::new(),
        },
        SimpleBlock::Source { text: t } => source(t),
        SimpleBlock::Bars(bars) => {
            let mut out = format!(
                "<figure><figcaption>{}</figcaption><ul class=\"bars\">",
                placed(&bars.caption)
            );
            for bar in &bars.bars {
                let share = if bars.max > 0.0 {
                    (100.0 * bar.value / bars.max).clamp(0.0, 100.0)
                } else {
                    0.0
                };
                let _ = write!(
                    out,
                    "<li>{}<span><i style=\"width:{share:.2}%\"></i></span><bdi dir=\"ltr\">{}</bdi></li>",
                    name_html(rtl, &bar.name),
                    text(&bar.text)
                );
            }
            out + "</ul></figure>"
        }
        SimpleBlock::Table(_) | SimpleBlock::Picture(_) => String::new(),
    }
}

/// A title may have its number in a line of its own.
fn last_line(title: &str) -> &str {
    title.rsplit('\n').next().unwrap_or(title)
}

/// The lines of a drawing where there are any, and its dots otherwise.
fn picture_data(picture: &Picture, plot: &Plot) -> String {
    match &plot.lines {
        Some(lines) => format!("svg+xml;base64,{}", base64(lines.as_bytes())),
        None => format!("png;base64,{}", picture.data),
    }
}

fn drawing(
    source: &str,
    width: f64,
    name: &str,
    caption: Option<&str>,
    reading: &[String],
) -> String {
    let mut out = String::from("<figure class=\"drawing\">");
    if let Some(caption) = caption {
        let _ = write!(
            out,
            "<figcaption>{}</figcaption>",
            placed(&caption.replace('\n', ": "))
        );
    }
    let _ = write!(
        out,
        "<div class=\"paper\"><img src=\"data:image/{source}\" width=\"{width:.0}\" alt=\"{}\"></div>",
        text(last_line(name))
    );
    for line in reading {
        let _ = write!(out, "<p class=\"reading\">{}</p>", sentence(line));
    }
    out + "</figure>"
}

/// The name that a table shares with the others of its kind.
fn shared_name(table: &SimpleTable) -> String {
    let name = table.name();
    match &table.about {
        Some(about) => name
            .strip_suffix(&format!(": {about}"))
            .unwrap_or(&name)
            .into(),
        None => name,
    }
}

fn head_cell(head: &str, more: &str) -> String {
    let (name, term) = term_of(head);
    let term = term.map_or(String::new(), |t| {
        format!("<small dir=\"ltr\">{}</small>", text(&t))
    });
    format!("<th scope=\"col\"{more}>{}{term}</th>", placed(&name))
}

fn is_number(cell: &str) -> bool {
    !cell.contains(char::is_alphabetic) && cell.contains(|c: char| c.is_ascii_digit())
}

/// Columns that hold numbers, so that the heading stands over them.
fn number_columns(tables: &[&SimpleTable], columns: usize) -> Vec<bool> {
    (0..columns)
        .map(|c| {
            let cells = || {
                tables
                    .iter()
                    .flat_map(|t| &t.rows)
                    .filter_map(move |r| r.get(c))
                    .filter(|x| !x.is_empty())
            };
            c > 0
                && cells().next().is_some()
                && cells().filter(|x| is_number(&plain(x))).count() * 2 > cells().count()
        })
        .collect()
}

/// The size of the letters of a table on paper, as in report.css.
const ON_PAPER: f64 = 9.0;

/// `caption`: no title where the card has said it already.
fn table_html(tables: &[&SimpleTable], caption: Option<&str>, inside: bool, rtl: bool) -> String {
    let sheets = sheets_html(tables, inside, rtl);
    drawn_table(tables, caption, inside, rtl, &On::Screen(sheets))
}

/// The screen scrolls to the last column of a wide table. Paper cannot, and would end in the middle
/// of the table: it gets the table in parts under one another. Nothing where a page has room.
fn sheets_html(tables: &[&SimpleTable], inside: bool, rtl: bool) -> String {
    // A table of everybody's answers has small letters of its own.
    if tables.iter().any(|t| t.grid) {
        return String::new();
    }
    let parts: Vec<_> = (tables.iter())
        .map(|t| on_pages(t, ON_PAPER, true, rtl).0)
        .collect();
    if parts.iter().all(|p| p.len() < 2) {
        return String::new();
    }
    let mut out = String::from("<div class=\"sheets\">");
    for (table, parts) in tables.iter().zip(parts) {
        for (n, mut part) in parts.into_iter().enumerate() {
            let caption = match (n, &table.about) {
                (0, about) => about.clone().filter(|_| tables.len() > 1),
                _ => Some(part.name()),
            };
            // What explains the table stands under all of it.
            (part.note, part.legend) = Default::default();
            let caption = caption.as_deref();
            out.push_str(&drawn_table(&[&part], caption, inside, rtl, &On::Paper));
        }
    }
    out + "</div>"
}

/// Where a table is drawn.
enum On {
    /// With what paper gets in its place, if it is too wide for a page.
    Screen(String),
    Paper,
}

fn drawn_table(
    tables: &[&SimpleTable],
    caption: Option<&str>,
    inside: bool,
    rtl: bool,
    on: &On,
) -> String {
    // For the script of the page, a part for paper is neither a second figure nor a place to scroll.
    let (figure, name, scroll, sheets) = match on {
        On::Screen(sheets) => ("figure", "figcaption", "scroll", sheets.as_str()),
        On::Paper => ("div", "p", "sheet", ""),
    };
    let first = tables[0];
    let numbers = number_columns(tables, first.headers.len());
    let class = |c: usize| {
        if numbers.get(c) == Some(&true) {
            " class=\"n\""
        } else {
            ""
        }
    };
    let rows: usize = tables.iter().map(|t| t.rows.len()).sum();
    // On paper, a table that fits in half a page is not cut in two.
    let wide = if sheets.is_empty() { "" } else { " data-wide" };
    let whole = if rows <= 14 && sheets.is_empty() {
        " class=\"whole\""
    } else {
        ""
    };
    let mut out = format!("<{figure}{whole}{wide}>");
    if let Some(caption) = caption.filter(|c| !c.is_empty()) {
        let term = first.term.as_deref().map_or(String::new(), |t| {
            format!("<span class=\"term\" dir=\"ltr\">{}</span>", text(t))
        });
        let _ = write!(
            out,
            "<{name}>{}{term}</{name}>",
            placed(&caption.replace('\n', ": "))
        );
    }
    // R's own tables, and those of an SPSS file, are read from the left.
    let left = if inside && !first.own {
        " class=\"r\" dir=\"ltr\""
    } else if first.grid {
        " class=\"grid\""
    } else {
        ""
    };
    let reach = match on {
        On::Screen(_) => " tabindex=\"0\"",
        On::Paper => "",
    };
    let long = if rows > 30 { " long" } else { "" };
    let _ = write!(
        out,
        "<div class=\"{scroll}{long}\"{reach}><table{left}><thead><tr>"
    );
    if has_two_rows(first) {
        let mut below = String::new();
        let mut c = 0;
        for Head { text: head, parts } in &first.heads {
            if parts.is_empty() {
                out.push_str(&head_cell(head, &format!(" rowspan=\"2\"{}", class(c))));
                c += 1;
                continue;
            }
            let _ = write!(
                out,
                "<th scope=\"colgroup\" colspan=\"{}\">{}</th>",
                parts.len(),
                placed(head)
            );
            for part in parts {
                below.push_str(&head_cell(part, class(c)));
                c += 1;
            }
        }
        let _ = write!(out, "</tr><tr>{below}");
    } else {
        for (c, head) in first.headers.iter().enumerate() {
            out.push_str(&head_cell(head, class(c)));
        }
    }
    out.push_str("</tr></thead>");
    for table in tables {
        out.push_str("<tbody>");
        if tables.len() > 1 {
            let about = table.about.as_deref().unwrap_or_default();
            let _ = write!(
                out,
                "<tr class=\"group\"><th scope=\"rowgroup\" colspan=\"{}\">{}</th></tr>",
                first.headers.len(),
                name_html(rtl, about)
            );
        }
        let on = goes_on(table);
        for (r, row) in table.rows.iter().enumerate() {
            out.push_str(if on[r] { "<tr class=\"on\">" } else { "<tr>" });
            for (c, cell) in row.iter().enumerate() {
                if c == 0 {
                    let _ = write!(out, "<th scope=\"row\">{}</th>", name_html(rtl, cell));
                    continue;
                }
                // Thousands of answers: the style of the whole table says what each cell would.
                if table.grid {
                    let _ = write!(out, "<td>{}</td>", placed(cell));
                    continue;
                }
                let (mark, sign) = match table
                    .marks
                    .get(r)
                    .and_then(|m| m.get(c - 1))
                    .copied()
                    .flatten()
                {
                    Some(Mark::Clear) => ("clear", ""),
                    Some(Mark::Good) => ("good", ""),
                    Some(Mark::Unclear) => ("out", ""),
                    Some(Mark::Low) => ("out", "▾ "),
                    Some(Mark::High) => ("out", "▴ "),
                    None => ("", ""),
                };
                let classes = [
                    if numbers.get(c) == Some(&true) {
                        "n"
                    } else {
                        ""
                    },
                    mark,
                ]
                .join(" ");
                let classes = match classes.trim() {
                    "" => String::new(),
                    all => format!(" class=\"{all}\""),
                };
                let _ = write!(out, "<td{classes}>{}</td>", directed(rtl, sign, cell));
            }
            out.push_str("</tr>");
        }
        out.push_str("</tbody>");
    }
    out.push_str("</table></div>");
    out.push_str(sheets);
    // Tables that stand together may have different things to explain.
    let mut said: Vec<&str> = Vec::new();
    for legend in tables
        .iter()
        .map(|t| t.legend.as_str())
        .filter(|l| !l.is_empty())
    {
        if !said.contains(&legend) {
            said.push(legend);
        }
    }
    if let Some(longest) = said.iter().max_by_key(|l| l.chars().count()) {
        let _ = write!(out, "<p class=\"legend\">{}</p>", sentence(longest));
    }
    let mut noted: Vec<&str> = Vec::new();
    for table in tables {
        if !table.note.is_empty() && !noted.contains(&table.note.as_str()) {
            noted.push(&table.note);
            let _ = write!(out, "<p class=\"legend\">{}</p>", sentence(&table.note));
        }
    }
    out + "</" + figure + ">"
}

/// `tabs`: how many tabs its card has.
fn pane_html(pane: &Pane, id: &str, tabs: usize, inside: bool, rtl: bool) -> String {
    let below = tabs > 0 && pane.tab.is_empty();
    let mut out = match below {
        true => "<div class=\"below\">".into(),
        false => format!(
            "<div class=\"pane\" id=\"{id}\" data-tab=\"{}\">",
            placed_name(&pane.tab)
        ),
    };
    if tabs > 1 && !below {
        let _ = write!(out, "<h4 class=\"pane-title\">{}</h4>", placed(&pane.tab));
    }
    // What is said under several drawings that stand side by side is said once, under all of them.
    let read = |p: &Picture| p.reading.join(" ");
    let mut shared: Vec<String> = Vec::new();
    if below {
        let all: Vec<String> = (pane.parts.iter())
            .filter_map(|part| match part {
                Part::Picture(p) if !p.reading.is_empty() => Some(read(p)),
                _ => None,
            })
            .collect();
        for line in &all {
            if !shared.contains(line) && all.iter().filter(|l| *l == line).count() > 1 {
                shared.push(line.clone());
            }
        }
    }
    for part in &pane.parts {
        // One table or drawing under a tab is named by the tab, and one in a card by the card.
        let named =
            |name: &str| (pane.parts.len() > 1 || inside || below).then(|| name.to_string());
        match part {
            Part::Html(html) => out.push_str(html),
            Part::Tables(tables) => {
                let name = if tables.len() > 1 {
                    shared_name(tables[0])
                } else {
                    tables[0].name()
                };
                out.push_str(&table_html(tables, named(&name).as_deref(), inside, rtl));
            }
            // A drawing that cannot be read is left out, as in the other files.
            Part::Picture(p) => {
                if let Some(plot) = Plot::of(p) {
                    let reading = match shared.contains(&read(p)) {
                        true => &[][..],
                        false => &p.reading,
                    };
                    out.push_str(&drawing(
                        &picture_data(p, &plot),
                        plot.width,
                        &p.title,
                        named(&p.title).as_deref(),
                        reading,
                    ));
                }
            }
        }
    }
    for line in &shared {
        let _ = write!(out, "<p class=\"reading for-all\">{}</p>", sentence(line));
    }
    out + "</div>"
}

/// The mark of the app beside its name, drawn in the page itself.
fn logo(rtl: bool, place: &str) -> String {
    let line = tr(
        rtl,
        "Statistics for your thesis",
        "تحليل إحصائي للرسائل العلمية",
    );
    format!(
        "<div class=\"logo {place}\"><svg viewBox=\"0 0 48 48\" aria-hidden=\"true\"><rect width=\"48\" height=\"48\" rx=\"13\"/><path d=\"M14 34v-8M24 34V14M34 34V21\"/></svg><p><span dir=\"ltr\">Thesis <b>Studio</b></span><small>{line}</small></p></div>"
    )
}

/// The name of a result, what it is about, its facts, and the way to its sources.
/// `cite`: the card that holds them.
fn heading(doc: &SimpleDoc, level: &str, cite: Option<usize>) -> String {
    let rtl = doc.locale == "ar";
    let (name, about) = match &doc.heading {
        Some(h) => (&h.name, h.about.as_str()),
        None => (&doc.title, ""),
    };
    let mut out = format!("<{level}>{}</{level}>", placed(name));
    if !about.is_empty() {
        let _ = write!(
            out,
            "<p class=\"about\">{} {}</p>",
            tr(rtl, "Report on", "تقرير عن"),
            name_html(rtl, about)
        );
    }
    if let Some(card) = cite {
        let _ = write!(
            out,
            "<p class=\"cite\"><a href=\"#c{card}\">{}</a></p>",
            tr(rtl, "How to cite this result", "مراجع تُكتب مع هذه النتيجة")
        );
    }
    out + &facts(&doc.facts, rtl)
}

fn facts(list: &[(String, String)], rtl: bool) -> String {
    let all: String = (list.iter())
        .map(|(name, value)| {
            format!(
                "<div><dt>{}</dt><dd>{}</dd></div>",
                placed(name),
                name_html(rtl, value)
            )
        })
        .collect();
    match all.is_empty() {
        true => all,
        false => format!("<dl class=\"facts\">{all}</dl>"),
    }
}

/// One page with all the results. `name`: what the file is called, for a page of several results.
pub fn page(docs: &[SimpleDoc], name: &str) -> String {
    let rtl = docs.first().is_some_and(|d| d.locale == "ar");
    let one = docs.len() == 1;
    let title = match docs {
        [doc] => doc.title.as_str(),
        _ => name,
    };
    let (mut menu, mut body, mut top) = (String::new(), String::new(), String::new());
    let mut count = 0;
    for (d, doc) in docs.iter().enumerate() {
        let cards = cards(doc);
        // The sources stand in the last card.
        let cite = (!doc.sources.is_empty()).then(|| count + cards.len());
        let (lang, dir) = if doc.locale == "ar" {
            ("ar", "rtl")
        } else {
            ("en", "ltr")
        };
        let _ = write!(
            body,
            "<section class=\"result\" lang=\"{lang}\" dir=\"{dir}\">"
        );
        if one {
            top = heading(doc, "h1", cite);
        } else {
            let _ = write!(body, "<header>{}</header>", heading(doc, "h2", cite));
            let open = if d == 0 { " open" } else { "" };
            // Results of one title are told apart by their first fact, which is the data file.
            let twin = docs.iter().filter(|other| other.title == doc.title).count() > 1;
            let file = doc
                .facts
                .first()
                .filter(|_| twin)
                .map_or(String::new(), |(_, file)| {
                    format!("<small>{}</small>", name_html(dir == "rtl", file))
                });
            let _ = write!(
                menu,
                "<details{open}><summary>{}{file}</summary><div>",
                name_html(dir == "rtl", &doc.title)
            );
        }
        let mut part = "";
        for (c, card) in cards.iter().enumerate() {
            count += 1;
            if card.part != part {
                if !part.is_empty() {
                    menu.push_str("</ul>");
                }
                part = &card.part;
                let _ = write!(menu, "<p class=\"part\">{}</p><ul>", placed(part));
                let level = if one { "h2" } else { "h3" };
                // A first part of one card says the same as its card, right under the title.
                let alone = c == 0 && cards.get(1).is_none_or(|next| next.part != card.part);
                let unseen = if alone { " unseen" } else { "" };
                let _ = write!(
                    body,
                    "<{level} class=\"part-title{unseen}\">{}</{level}>",
                    placed(part)
                );
            }
            let _ = write!(
                menu,
                "<li><a href=\"#c{count}\">{}</a></li>",
                name_html(dir == "rtl", &card.name)
            );
            let _ = write!(
                body,
                "<section class=\"card\" id=\"c{count}\"><h3>{}",
                placed(&card.name)
            );
            if let Some(term) = &card.term {
                let _ = write!(
                    body,
                    "<span class=\"term\" dir=\"ltr\">{}</span>",
                    text(term)
                );
            }
            body.push_str("</h3>");
            let inside = !doc.blocks.is_empty()
                && card.part == tr(doc.locale == "ar", "The content", "المحتوى");
            let tabs = card.panes.iter().filter(|p| !p.tab.is_empty()).count();
            for (p, pane) in card.panes.iter().enumerate() {
                body.push_str(&pane_html(
                    pane,
                    &format!("c{count}-{p}"),
                    tabs,
                    inside,
                    dir == "rtl",
                ));
            }
            body.push_str("</section>");
        }
        if !cards.is_empty() {
            menu.push_str("</ul>");
        }
        if !one {
            menu.push_str("</div></details>");
        }
        body.push_str("</section>");
    }
    let fonts: String = (FONTS.iter())
        .map(|(font, weight, letters)| {
            format!(
                "@font-face{{font-family:Report;font-weight:{weight};font-display:swap;src:url(data:font/woff2;base64,{}) format(\"woff2\");unicode-range:{letters}}}\n",
                base64(font)
            )
        })
        .collect();
    if !one {
        let all = (
            tr(rtl, "Results", "عدد النتائج").into(),
            docs.len().to_string(),
        );
        top = format!("<h1>{}</h1>{}", placed(title), facts(&[all], rtl));
    }
    let (lang, dir) = if rtl { ("ar", "rtl") } else { ("en", "ltr") };
    // A browser reads every end of line as one sign, and the sum in the rules has to be of what it reads.
    let script = JS.replace("\r\n", "\n");
    format!(
        r##"<!DOCTYPE html>
<html lang="{lang}" dir="{dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'sha256-{hash}'; base-uri 'none'; form-action 'none'">
<meta name="generator" content="Thesis Studio">
<title>{title}</title>
<style>
{fonts}{CSS}</style>
</head>
<body>
<a class="skip" href="#report">{skip}</a>
<aside class="menu" aria-label="{contents}">{logo}<nav aria-label="{contents}">{menu}</nav></aside>
<main id="report">
{small_logo}
<header class="top"><div>{top}</div><div class="tools"></div></header>
{body}
</main>
<script type="application/json" id="words">{words}</script>
<script>{script}</script>
</body>
</html>
"##,
        hash = base64(&Sha256::digest(script.as_bytes())),
        title = text(title),
        skip = tr(rtl, "Go to the report", "انتقل إلى التقرير"),
        contents = tr(rtl, "Contents", "المحتويات"),
        words = words(rtl),
        logo = logo(rtl, "at-menu"),
        // On paper and on a phone there is no menu to hold it.
        small_logo = logo(rtl, "at-top"),
    )
}
