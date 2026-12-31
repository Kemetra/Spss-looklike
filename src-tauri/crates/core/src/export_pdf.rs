//! Results as a PDF, with the tables, drawings and look of the Word file. The pages are described in
//! Typst's language and set by its library, inside the app. Every text is passed as a quoted
//! string, so nothing in a result is read as a command.

use crate::export_docs::{
    contents, Bars, Picture, Plot, SimpleBlock, SimpleDoc, SimpleTable, Tone,
};
use crate::look::{head_rows, Down, Line, Look, LookStyle, Place};
use crate::table_shape::{
    goes_on, has_two_rows, line_of, on_pages, plain, sentences, shape, term_of, unbroken, SIDE,
};
use std::fmt::Write as _;
use std::sync::OnceLock;
use typst::diag::{FileError, FileResult};
use typst::foundations::{Bytes, Datetime, Duration};
use typst::syntax::{FileId, Source};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};
use typst_kit::fonts::FontStore;
use typst_layout::PagedDocument;

/// The fonts of the computer. Reading their names takes a moment, so it is done once.
fn fonts() -> &'static FontStore {
    static FONTS: OnceLock<FontStore> = OnceLock::new();
    FONTS.get_or_init(|| {
        let mut store = FontStore::new();
        // The letters of the drawings go first: a computer may have another version of them.
        for letters in crate::drawing::LETTERS {
            store.extend(Font::iter(Bytes::new(letters)).map(|f| {
                let mut info = f.info().clone();
                // The heavier ones call themselves "Medm" and "SmBld" in their short name.
                info.family = crate::drawing::OWN.into();
                (f, info)
            }));
        }
        store.extend(typst_kit::fonts::system());
        store
    })
}

/// All that the pages may use: their own text, their pictures, and the fonts. No file, no network.
struct Pages {
    library: LazyHash<Library>,
    source: Source,
    pictures: Vec<Bytes>,
}

impl World for Pages {
    fn library(&self) -> &LazyHash<Library> {
        &self.library
    }
    fn book(&self) -> &LazyHash<FontBook> {
        fonts().book()
    }
    fn main(&self) -> FileId {
        self.source.id()
    }
    fn source(&self, id: FileId) -> FileResult<Source> {
        match id == self.source.id() {
            true => Ok(self.source.clone()),
            false => Err(FileError::AccessDenied),
        }
    }
    fn file(&self, id: FileId) -> FileResult<Bytes> {
        let name = id.vpath().get_without_slash();
        (name.strip_suffix(".png").or(name.strip_suffix(".svg")))
            .and_then(|n| self.pictures.get(n.parse::<usize>().ok()?).cloned())
            .ok_or(FileError::AccessDenied)
    }
    fn font(&self, index: usize) -> Option<Font> {
        fonts().font(index)
    }
    fn today(&self, _: Option<Duration>) -> Option<Datetime> {
        None
    }
}

/// A text as a string of Typst's language.
fn quoted(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\t' => out.push_str("    "),
            c if c.is_control() => {}
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// A text in the direction of its line.
fn words(text: &str, rtl: bool) -> String {
    quoted(&line_of(rtl, text))
}

struct Writer<'a> {
    look: &'a Look,
    code: String,
    pictures: Vec<Bytes>,
}

impl Writer<'_> {
    fn paragraph(&mut self, text: &str, rtl: bool, letters: &str) {
        let text = words(&unbroken(text), rtl);
        let _ = writeln!(self.code, "#par(text({letters}{text}))");
    }

    fn note(&mut self, text: &str, rtl: bool) {
        let letters = format!(
            "size: {}pt, fill: rgb(\"#{}\"), ",
            self.look.note_size(),
            self.look.inks().1
        );
        self.paragraph(text, rtl, &letters);
    }

    fn heading(&mut self, level: u8, text: &str, rtl: bool) {
        let _ = writeln!(self.code, "#heading(level: {level}, {})", words(text, rtl));
    }

    /// The title over a table or a drawing: one line, or its number and then its name.
    fn title(&self, title: &str, term: Option<&str>, rtl: bool) -> String {
        if title.is_empty() {
            return String::new();
        }
        let ink = self.look.inks().0;
        let line = |text: &str, more: &str| {
            let text = words(text, rtl);
            format!("text(fill: rgb(\"#{ink}\"), {more}{text})")
        };
        let mut lines = match title.split_once('\n') {
            // Arabic letters have no italics.
            Some((number, name)) => {
                let italic = if rtl { "" } else { "style: \"italic\", " };
                line(number, "weight: \"bold\", ") + " + linebreak() + " + &line(name, italic)
            }
            None => line(title, "weight: \"bold\", "),
        };
        if let Some(term) = term {
            let (size, color) = (self.look.term_size(), self.look.inks().1);
            let _ = write!(
                lines,
                " + linebreak() + text(size: {size}pt, fill: rgb(\"#{color}\"), {})",
                words(term, rtl)
            );
        }
        let place = if self.look.titles_centred() {
            "center"
        } else {
            "start"
        };
        format!(
            "block(above: 0pt, below: 7pt, sticky: true, width: 100%, align({place}, {lines}))\n"
        )
    }

    /// Adds content that stays on one page when `whole`, with the note after it when `noted`.
    fn block(&mut self, inside: &str, whole: bool, noted: bool) {
        let _ = writeln!(
            self.code,
            "#block(above: 18pt, below: 12pt, breakable: {}, sticky: {}, width: 100%, {{\n{inside}}})",
            !whole,
            whole && noted
        );
    }

    fn table(&mut self, table: &SimpleTable, rtl: bool) {
        let usual = f64::from(self.look.sizes().1);
        let (parts, size) = on_pages(table, usual, self.look.wide(), rtl);
        for part in &parts {
            self.part(part, size, rtl);
        }
    }

    /// A table, or a part of one that is too wide for a page.
    fn part(&mut self, table: &SimpleTable, size: f64, rtl: bool) {
        let columns = table.headers.len();
        if columns == 0 {
            return;
        }
        let look = self.look;
        let shape = shape(table, size, look.wide());
        // A short table stays on one page, and so does a row. A taller one goes on to the next page:
        // Typst would leave out what does not fit, without a word. A page has room for 698 points.
        let heights = shape.heights(table);
        let whole = table.rows.len() <= 15 && heights.iter().sum::<f64>() <= 480.0;
        let cell = |at: Place, span: usize, down: usize, align: &str, inside: &str| {
            let mut lines = look.lines(at);
            let last = Place {
                column: at.column + span - 1,
                ..at
            };
            lines[3] = look.lines(last)[3];
            if down > 1 {
                // This heading reaches down to the rows.
                lines[2] = look.lines(Place { over: false, ..at })[2];
            }
            let line = |line: Option<Line>| match line {
                None => "none".to_string(),
                Some(Line { size, color }) => {
                    format!("{}pt + rgb(\"#{color}\")", f64::from(size) / 8.0)
                }
            };
            let [top, start, bottom, end] = lines.map(line);
            // To Typst, "left" is the side where the row starts, in a table from the right too.
            let cut = heights[at.row.map_or(0, |r| r + 1)] > 300.0;
            let fill = (look.fill(at)).map_or("none".into(), |f| format!("rgb(\"#{f}\")"));
            format!(
                "table.cell(colspan: {span}, rowspan: {down}, breakable: {cut}, fill: {fill}, align: {align} + horizon, stroke: (top: {top}, bottom: {bottom}, left: {start}, right: {end}), {inside}),\n"
            )
        };
        let widths: Vec<_> = (shape.widths.iter())
            .map(|w| format!("{:.2}pt", w / 20.0))
            .collect();
        let mut widths = widths;
        // Typst keeps rows together where one cell stands beside all of them: an empty column holds these.
        let on = match whole {
            true => vec![],
            false => goes_on(table),
        };
        // Together only where a page surely holds them: Typst leaves out the rest without a word.
        let mut on = on;
        let mut from = 0;
        while from < on.len() {
            let rows = 1 + on[from + 1..].iter().take_while(|o| **o).count();
            // The headings stand over them again on each page.
            let high = heights[from + 1..=from + rows].iter().sum::<f64>();
            if high > 300.0 || heights[0] + high > 480.0 {
                on[from..from + rows].fill(false);
            }
            from += rows;
        }
        let held = on.contains(&true);
        if held {
            widths.push("0pt".into());
        }
        let hold = |rows: usize| match (held, rows) {
            (false, _) => String::new(),
            (true, 1) => "table.cell(inset: 0pt, stroke: none, []),\n".into(),
            (true, _) => format!(
                "table.cell(rowspan: {rows}, breakable: false, inset: 0pt, stroke: none, []),\n"
            ),
        };
        let mut code = self.title(&table.name(), table.term.as_deref(), rtl);
        let _ = write!(
            code,
            "set text(size: {}pt)\ntable(columns: ({},), inset: (x: {}pt, y: 5pt),\ntable.header(repeat: {},\n",
            shape.size,
            widths.join(", "),
            SIDE / 20.0,
            // Headings that fill a page themselves would leave no room for any row.
            heights[0] <= 480.0,
        );
        let letters = match look.heads_bold() {
            true => format!("weight: \"bold\", fill: rgb(\"#{}\"), ", look.inks().0),
            false => String::new(),
        };
        for (over, cells) in head_rows(table) {
            for head in cells.iter().filter(|h| h.down != Down::Ends) {
                let two = has_two_rows(table);
                let at = Place {
                    column: head.column,
                    columns,
                    row: None,
                    last_row: table.rows.is_empty() && (!over || head.down == Down::Starts),
                    over: over && head.down == Down::No,
                    part: two && !over,
                };
                let down = if head.down == Down::Starts { 2 } else { 1 };
                let (name, term) = term_of(head.text);
                let mut inside = format!("text({letters}{})", words(&name, rtl));
                if let Some(term) = term {
                    let ink = match look.heads_bold() {
                        true => format!("fill: rgb(\"#{}\"), ", look.inks().0),
                        false => String::new(),
                    };
                    let _ = write!(inside, " + linebreak() + text({ink}{})", words(&term, rtl));
                }
                code.push_str(&cell(at, head.span, down, "center", &inside));
            }
            code.push_str(&hold(1));
        }
        code.push_str("),\n");
        let told = sentences(table);
        for (r, row) in table.rows.iter().enumerate() {
            for column in 0..columns {
                let text = row.get(column).map_or("", String::as_str);
                let at = Place {
                    column,
                    columns,
                    row: Some(r),
                    last_row: r + 1 == table.rows.len(),
                    over: false,
                    part: false,
                };
                let number = shape.after_number(r, column, text, look.numbers_centred());
                let (align, inside) = match number {
                    Some(after) => (
                        "right",
                        format!(
                            "pad(right: {:.2}pt, text(dir: ltr, {}))",
                            after / 20.0,
                            quoted(&plain(text))
                        ),
                    ),
                    None if column == 0 => (
                        "start",
                        format!("text({})", words(&shape.row_name(text), rtl)),
                    ),
                    None if told.get(column) == Some(&true) => {
                        ("start", format!("text({})", words(text, rtl)))
                    }
                    None => ("center", format!("text({})", words(text, rtl))),
                };
                code.push_str(&cell(at, 1, 1, align, &inside));
            }
            if held && !on[r] {
                code.push_str(&hold(1 + on[r + 1..].iter().take_while(|o| **o).count()));
            }
        }
        code.push_str(")\n");
        self.block(&code, whole, !table.note.is_empty());
        if !table.note.is_empty() {
            self.note(&table.note, rtl);
        }
    }

    /// `drawn`: the picture as an SVG with its words, which stay words in the file.
    fn picture(
        &mut self,
        plot: Plot,
        drawn: Option<&str>,
        title: &str,
        reading: &[String],
        rtl: bool,
    ) {
        // Points: the page between its margins, with room for a title.
        let (width, height) = plot.fit(451.0 / 0.75, 640.0 / 0.75);
        let mut code = self.title(title, None, rtl);
        let _ = writeln!(
            code,
            "align(center, image(\"{}.{}\", width: {:.2}pt, height: {:.2}pt, alt: {}))",
            self.pictures.len(),
            if drawn.is_some() { "svg" } else { "png" },
            width * 0.75,
            height * 0.75,
            quoted(&title.replace('\n', " "))
        );
        self.pictures.push(match drawn {
            Some(svg) => Bytes::from_string(svg.to_string()),
            None => Bytes::new(plot.png),
        });
        self.block(&code, true, !reading.is_empty());
        for text in reading {
            self.note(text, rtl);
        }
    }

    fn own_picture(&mut self, picture: &Picture, rtl: bool) {
        if let Some(plot) = Plot::of(picture) {
            // Only where every word of it has letters.
            let drawn = plot.lines.is_some().then_some(picture.svg.as_deref());
            self.picture(plot, drawn.flatten(), &picture.title, &picture.reading, rtl);
        }
    }

    fn bars(&mut self, bars: &Bars, rtl: bool) {
        self.note(&bars.caption, rtl);
        let (bar_colour, track) = self.look.share_bar();
        let mut code = String::from(
            "grid(columns: (28%, 1fr, 16%), column-gutter: 6pt, row-gutter: 6pt, align: start + horizon,\n",
        );
        for bar in &bars.bars {
            let part = (bar.value / bars.max).clamp(0.0, 1.0) * 100.0;
            let _ = writeln!(
                code,
                "text({}), block(width: 100%, height: 14pt, fill: rgb(\"#{track}\"), align(start, block(width: {part:.2}%, height: 14pt, fill: rgb(\"#{bar_colour}\")))), text({}),",
                words(&bar.name, rtl),
                words(&bar.text, rtl)
            );
        }
        code.push_str(")\n");
        self.block(&code, false, false);
    }

    fn code_lines(&mut self, text: &str) {
        let _ = writeln!(
            self.code,
            "#block(width: 100%, align(left, text(dir: ltr, size: 8pt, font: (\"Courier New\", \"Liberation Mono\"), raw({}))))",
            quoted(text)
        );
    }

    fn doc(&mut self, doc: &SimpleDoc) {
        let rtl = doc.locale.eq_ignore_ascii_case("ar");
        let _ = writeln!(
            self.code,
            "#set text(lang: \"{}\", dir: {})",
            if rtl { "ar" } else { "en" },
            if rtl { "rtl" } else { "ltr" }
        );
        self.heading(1, &doc.title, rtl);
        for (n, text) in doc.paragraphs.iter().enumerate() {
            let letters = match n == 0 && doc.answer {
                true => format!("weight: \"bold\", size: {}pt, ", self.look.sizes().0 + 1),
                false => String::new(),
            };
            self.paragraph(text, rtl, &letters);
        }
        for picture in &doc.pictures {
            self.own_picture(picture, rtl);
        }
        for table in &doc.tables {
            self.table(table, rtl);
        }
        for block in &doc.blocks {
            match block {
                SimpleBlock::Text { text, tone } => match tone {
                    Tone::Plain => self.paragraph(text, rtl, ""),
                    Tone::Strong => self.paragraph(text, rtl, "weight: \"bold\", "),
                    Tone::Note => self.note(text, rtl),
                },
                SimpleBlock::Heading { level, text } => {
                    self.heading((*level).clamp(2, 3), text, rtl)
                }
                SimpleBlock::Table(table) => {
                    // R's own tables read from left to right in both languages.
                    let own = rtl && table.own;
                    if rtl && !own {
                        self.code.push_str("#set text(dir: ltr)\n");
                    }
                    self.table(table, own);
                    if rtl && !own {
                        self.code.push_str("#set text(dir: rtl)\n");
                    }
                }
                SimpleBlock::Code { text } => self.code_lines(text),
                SimpleBlock::Source { text } => {
                    let parts: Vec<_> = (text.split('*').enumerate())
                        .map(|(i, part)| match i % 2 {
                            1 => format!("text(style: \"italic\", {})", words(part, false)),
                            _ => format!("text({})", words(part, false)),
                        })
                        .collect();
                    let _ = writeln!(
                        self.code,
                        "#block(width: 100%, align(left, text(lang: \"en\", dir: ltr, par(hanging-indent: 36pt, {}))))",
                        parts.join(" + ")
                    );
                }
                SimpleBlock::Bars(bars) if bars.max > 0.0 => self.bars(bars, rtl),
                SimpleBlock::Bars(_) => {}
                SimpleBlock::Picture(picture) => self.own_picture(picture, rtl),
                SimpleBlock::Image { data, alt } => {
                    if let Some(plot) = Plot::read(data) {
                        self.picture(plot, None, "", &[], rtl);
                        let _ = alt;
                    }
                }
            }
        }
        for (n, text) in doc.footnotes.iter().enumerate() {
            if n == 0 {
                self.code.push_str("#v(10pt, weak: true)\n");
            }
            if doc.is_source(n) {
                // The line and its words stay on one page.
                let rule = match self.look.style {
                    LookStyle::App => "B9C6DA",
                    _ => "C9D8D9",
                };
                let _ = writeln!(
                    self.code,
                    "#block(breakable: false, width: 100%, above: 14pt)[#line(length: 100%, stroke: 0.5pt + rgb(\"#{rule}\"))"
                );
                self.note(text, rtl);
                self.code.push_str("]\n");
                continue;
            }
            self.note(text, rtl);
        }
    }
}

fn said(errors: typst::ecow::EcoVec<typst::diag::SourceDiagnostic>) -> String {
    let all: Vec<_> = errors.iter().map(|e| e.message.to_string()).collect();
    format!("PDF: {}", all.join("; "))
}

pub fn pdf(docs: &[SimpleDoc], look: &Look) -> Result<Vec<u8>, String> {
    typst_pdf::pdf(&set(docs, look)?, &Default::default()).map_err(said)
}

/// How many pages it fills, for a person who has not saved it yet.
pub fn pages(docs: &[SimpleDoc], look: &Look) -> Result<usize, String> {
    Ok(set(docs, look)?.pages().len())
}

/// One drawing alone, on a page of its own size. None where a word of it could not be written.
pub fn drawing_pdf(svg: &str, title: &str) -> Option<Result<Vec<u8>, String>> {
    let (width, height) = crate::drawing::points(svg)?;
    let name = quoted(title);
    let code = format!(
        "#set document(title: {name})\n#set page(width: {width:.3}pt, height: {height:.3}pt, margin: 0pt)\n#image(\"0.svg\", width: 100%, height: 100%, alt: {name})"
    );
    let pages = compiled(code, vec![Bytes::from_string(svg.to_string())]);
    Some(pages.and_then(|p| typst_pdf::pdf(&p, &Default::default()).map_err(said)))
}

fn compiled(code: String, pictures: Vec<Bytes>) -> Result<PagedDocument, String> {
    let pages = Pages {
        library: LazyHash::new(Library::default()),
        source: Source::detached(code),
        pictures,
    };
    typst::compile::<PagedDocument>(&pages).output.map_err(said)
}

/// Sets the pages.
fn set(docs: &[SimpleDoc], look: &Look) -> Result<PagedDocument, String> {
    let (size, _) = look.sizes();
    let (ink, _) = look.inks();
    let title = docs.first().map_or("", |d| d.title.as_str());
    // The chosen font, then those that have Arabic on Windows and on Linux.
    let font = quoted(&look.font());
    let others = match look.wide() {
        true => "\"Arial\", \"Liberation Sans\", \"Noto Sans Arabic\", \"IBM Plex Sans Arabic\"",
        false => "\"Times New Roman\", \"Liberation Serif\", \"Noto Naskh Arabic\", \"IBM Plex Sans Arabic\"",
    };
    let top = f64::from(size)
        + if look.style == LookStyle::App {
            5.0
        } else {
            2.0
        };
    let mut writer = Writer {
        look,
        code: format!(
            "#set document(title: {})
#set page(paper: \"a4\", margin: 72pt, numbering: \"1\")
#set text(font: ({font}, {others}), size: {size}pt, hyphenate: false)
#set par(leading: 0.8em, spacing: 1.05em)
#show heading: it => block(above: 24pt, below: 16pt, sticky: true, text(fill: rgb(\"#{ink}\"), size: if it.level == 1 {{ {top}pt }} else if it.level == 2 {{ {}pt }} else {{ {size}pt }}, weight: \"bold\", it.body))
",
            quoted(title),
            f64::from(size) + 1.0,
        ),
        pictures: Vec::new(),
    };
    if let Some((name, rtl)) = contents(docs) {
        let dir = if rtl { "rtl" } else { "ltr" };
        let _ = writeln!(
            writer.code,
            "#[#set text(dir: {dir})\n#set par(leading: 0.8em, spacing: 1.2em)\n#heading(level: 1, outlined: false, bookmarked: false, {})\n#outline(title: none, depth: 1)]\n#pagebreak()",
            words(name, rtl)
        );
    }
    for doc in docs {
        writer.doc(doc);
    }
    compiled(writer.code, writer.pictures)
}

#[cfg(test)]
mod tests {
    use super::*;
    use typst::layout::{Frame, FrameItem};

    /// The words that stand inside the page.
    fn words_in(frame: &Frame, top: f64, height: f64, out: &mut String) {
        for (at, item) in frame.items() {
            let y = top + at.y.to_pt();
            match item {
                FrameItem::Group(g) => words_in(&g.frame, y + g.transform.ty.to_pt(), height, out),
                FrameItem::Text(t) if y < height => {
                    out.push_str(&t.text);
                    out.push(' ');
                }
                _ => {}
            }
        }
    }

    /// The letters of each line in the order in which they are drawn, from left to right.
    fn drawn(frame: &Frame, x: f64, y: f64, out: &mut Vec<(i64, i64, String)>) {
        for (at, item) in frame.items() {
            let (x, y) = (x + at.x.to_pt(), y + at.y.to_pt());
            match item {
                FrameItem::Group(g) => {
                    let (tx, ty) = (g.transform.tx.to_pt(), g.transform.ty.to_pt());
                    drawn(&g.frame, x + tx, y + ty, out);
                }
                FrameItem::Text(t) => {
                    let letters = t.glyphs.iter().map(|g| &t.text[g.range()]);
                    out.push(((y * 10.0) as i64, (x * 10.0) as i64, letters.collect()));
                }
                _ => {}
            }
        }
    }

    #[test]
    fn numbers_beside_arabic_names_are_drawn_in_their_order() {
        for locale in ["en", "ar"] {
            let names = [
                "العمر 18-25",
                "العمر 26–35",
                "الفترة [0.066, 0.934]",
                "التغير -0.5",
            ];
            let doc: SimpleDoc = serde_json::from_value(serde_json::json!({
                "locale": locale, "title": names[2], "footnotes": [],
                "paragraphs": [format!("“{}” / “{}”", names[0], names[2])],
                "tables": [{"title": names[1], "headers": ["", names[2]],
                    "rows": names.map(|n| [n, "1"])}],
            }))
            .unwrap();
            let look = serde_json::from_value(serde_json::json!({
                "style": "app", "font": "Arial", "textSize": 12, "tableSize": 10,
            }))
            .unwrap();
            let document = set(&[doc], &look).unwrap();
            let mut lines = Vec::new();
            for page in document.pages() {
                drawn(&page.frame, 0.0, 0.0, &mut lines);
            }
            lines.sort();
            let mut text = String::new();
            for (_, _, letters) in lines {
                text.extend(letters.chars().filter(|c| c.is_ascii() || *c == '–'));
            }
            for (number, times) in [
                ("18-25", 2),
                ("26–35", 2),
                ("[0.066, 0.934]", 4),
                ("-0.5", 1),
            ] {
                assert!(
                    text.matches(number).count() >= times,
                    "{locale} {number}: {text}"
                );
            }
            for turned in ["25-18", "35–26", "0.5-", "]0.934"] {
                assert!(!text.contains(turned), "{locale} {turned}: {text}");
            }
        }
    }

    /// Word and browsers end a line at the hyphen of "(4-14)" and need to be told. Typst does not, so the
    /// number has no sign of its own here, which a search in the file would stumble over.
    #[test]
    fn no_line_ends_inside_the_number_of_a_table() {
        let look: Look = serde_json::from_value(serde_json::json!({
            "style": "app", "font": "Arial", "textSize": 12, "tableSize": 10,
        }))
        .unwrap();
        for (locale, filler, before, number) in [
            ("en", "a", "Table ", "4-14"),
            ("en", "a", "see ", "(4-14)"),
            ("ar", "س", "جدول ", "\u{200e}(4-14)\u{200e}"),
        ] {
            // Somewhere among these the room ends at the hyphen.
            let paragraphs: Vec<_> = (40..110)
                .map(|n| {
                    format!(
                        "{} {before}{number} {filler}",
                        format!("{filler} ").repeat(n)
                    )
                })
                .collect();
            let doc: SimpleDoc = serde_json::from_value(serde_json::json!({
                "locale": locale, "title": "t", "paragraphs": paragraphs, "tables": [], "footnotes": [],
            }))
            .unwrap();
            let mut whole = 0;
            for page in set(&[doc], &look).unwrap().pages() {
                let mut pieces = Vec::new();
                drawn(&page.frame, 0.0, 0.0, &mut pieces);
                let mut lines = std::collections::BTreeMap::<i64, String>::new();
                pieces.sort();
                for (y, _, letters) in pieces {
                    lines.entry(y).or_default().push_str(&letters);
                }
                for line in lines.values() {
                    let ascii: String = line.chars().filter(char::is_ascii).collect();
                    assert_eq!(
                        ascii.contains("4-"),
                        ascii.contains("4-14"),
                        "{locale}: {line}"
                    );
                    whole += usize::from(ascii.contains("4-14"));
                }
            }
            assert_eq!(whole, 70, "{locale} {number}");
        }
    }

    /// The words of each page.
    fn read(rows: serde_json::Value, style: &str) -> Vec<String> {
        let doc = serde_json::from_value(serde_json::json!({
            "locale": "ar", "title": "t", "paragraphs": [], "footnotes": [],
            "tables": [{"title": "ردود", "headers": ["", "التعليق", "الرد"], "rows": rows}],
        }))
        .unwrap();
        let look =
            serde_json::json!({"style": style, "font": "Arial", "textSize": 16, "tableSize": 16});
        let document = set(&[doc], &serde_json::from_value(look).unwrap()).unwrap();
        let page = |p: &typst_layout::Page| {
            let mut out = String::new();
            words_in(&p.frame, 0.0, p.frame.height().to_pt(), &mut out);
            out
        };
        document.pages().iter().map(page).collect()
    }

    #[test]
    fn a_tall_table_and_a_tall_cell_go_on_over_pages_to_their_last_word() {
        let long = |n: usize| "كلمة طويلة ".repeat(n);
        for style in ["app", "thesis"] {
            let rows: Vec<_> = (0..12)
                .map(|r| [format!("{r}"), long(60), format!("{} end{r}", long(60))])
                .collect();
            let text = read(serde_json::json!(rows), style).join(" ");
            for r in 0..12 {
                assert!(text.contains(&format!("end{r}")), "{style}: row {r}");
            }
            let one = serde_json::json!([["1", "a", format!("{} last1", long(750))]]);
            let text = read(one, style).join(" ");
            assert!(text.contains("last1"), "{style}");
        }
        // A short one stays on one page.
        let rows: Vec<_> = (0..14)
            .map(|r| [r.to_string(), "1".into(), "2".into()])
            .collect();
        assert_eq!(read(serde_json::json!(rows), "app").len(), 1);
    }

    #[test]
    fn rows_that_stay_together_lose_nothing() {
        let long = |n: usize| "كلمة طويلة ".repeat(n);
        for style in ["app", "spss", "apa", "thesis"] {
            // Six rows of long text under one name are taller than a page.
            let mut rows = vec![["Theme A: first".to_string(), long(120) + "end0", "1".into()]];
            rows.extend(
                (1..6).map(|r| [format!("p{r}"), format!("{} end{r}", long(120)), "1".into()]),
            );
            let text = read(serde_json::json!(rows), style).join(" ");
            assert!((0..6).all(|r| text.contains(&format!("end{r}"))), "{style}");
            // So is a group of numbers with a very long name; and a long row stands beside a group.
            let name = format!("Theme B: {} end0", long(700));
            let mut rows = vec![[name, "0.111".into(), "1".into()]];
            rows.push(["Sig.".into(), "0.222".into(), "2".into()]);
            rows.push(["c: r".into(), "0.333".into(), "3".into()]);
            rows.push(["N".into(), "0.444".into(), "4".into()]);
            rows.push(["d: said".into(), long(700) + " last", "0.555".into()]);
            let text = read(serde_json::json!(rows), style).join(" ");
            for word in ["end0", "0.111", "0.222", "0.333", "0.444", "0.555", "last"] {
                assert!(text.contains(word), "{style}: {word}");
            }
        }
    }

    #[test]
    fn long_headings_do_not_push_rows_off_the_page() {
        for style in ["app", "spss"] {
            for words in [40, 55, 90] {
                let head = "it is so ".repeat(words);
                let headers: Vec<&str> = std::iter::once("").chain([head.as_str(); 9]).collect();
                let rows: Vec<Vec<String>> = (0..24)
                    .map(|r| {
                        let name = match r % 6 {
                            0 => format!("Trust in the management {r}: r"),
                            _ => format!("row{r}"),
                        };
                        std::iter::once(name)
                            .chain((0..9).map(|c| format!("0.{}", 100 + r * 9 + c)))
                            .collect()
                    })
                    .collect();
                let doc = serde_json::json!({
                    "locale": "en", "title": "t", "paragraphs": [], "footnotes": [],
                    "tables": [{"title": "T", "headers": headers, "rows": rows}],
                });
                let look = serde_json::json!({"style": style, "font": "Arial", "textSize": 12, "tableSize": 10});
                let docs = [serde_json::from_value(doc).unwrap()];
                let document = set(&docs, &serde_json::from_value(look).unwrap()).unwrap();
                let mut text = String::new();
                for page in document.pages() {
                    words_in(&page.frame, 0.0, page.frame.height().to_pt(), &mut text);
                }
                for n in 100..100 + 24 * 9 {
                    assert!(text.contains(&format!("0.{n}")), "{style} {words}: 0.{n}");
                }
            }
        }
    }

    #[test]
    fn a_wide_table_has_every_number_once() {
        for style in ["app", "spss", "apa", "thesis"] {
            let number = |r: usize, c: usize| format!("0.{:03}", 100 + r * 20 + c);
            let rows: Vec<Vec<String>> = (0..20)
                .flat_map(|r| {
                    let row = |name: String, cell: &dyn Fn(usize) -> String| {
                        std::iter::once(name).chain((0..20).map(cell)).collect()
                    };
                    let r_row: Vec<String> = row(format!("Question {r}: r"), &|c| number(r, c));
                    [r_row, row("N".into(), &|_| "400".into())]
                })
                .collect();
            let headers: Vec<String> = std::iter::once(String::new())
                .chain((0..20).map(|c| format!("Question {c}")))
                .collect();
            let doc = serde_json::json!({
                "locale": "en", "title": "t", "paragraphs": [], "footnotes": [],
                "tables": [{"title": "Correlations", "headers": headers, "rows": rows}],
            });
            let look = serde_json::json!({"style": style, "font": "Arial", "textSize": 12, "tableSize": 10});
            let docs = [serde_json::from_value(doc).unwrap()];
            let document = set(&docs, &serde_json::from_value(look).unwrap()).unwrap();
            let mut text = String::new();
            for page in document.pages() {
                words_in(&page.frame, 0.0, page.frame.height().to_pt(), &mut text);
            }
            for (r, c) in (0..20).flat_map(|r| (0..20).map(move |c| (r, c))) {
                assert_eq!(text.matches(&number(r, c)).count(), 1, "{style} {r} {c}");
            }
        }
    }
}
