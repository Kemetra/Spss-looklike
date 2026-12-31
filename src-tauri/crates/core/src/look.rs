//! The look the person chose for tables, in Word, Excel and PDF. It sets fonts, lines and colours, and
//! never touches a number.

use crate::export_docs::{w_line, xml_escape, SimpleTable};
use crate::table_shape::{has_two_rows, plain, sentences, shape, term_of, PAGE, SIDE};
use rust_xlsxwriter::{Color, Format, FormatAlign, FormatBorder};
use std::fmt::Write as _;

#[derive(Debug, Clone, Copy, Default, PartialEq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LookStyle {
    #[default]
    App,
    Spss,
    Apa,
    Thesis,
}

/// The font and the sizes, in points, count for the thesis look only.
#[derive(Debug, Clone, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Look {
    pub style: LookStyle,
    pub font: String,
    pub text_size: u8,
    pub table_size: u8,
}

/// Where a cell stands in its table.
#[derive(Clone, Copy)]
pub(crate) struct Place {
    pub column: usize,
    pub columns: usize,
    /// The row under the headings; none for a heading.
    pub row: Option<usize>,
    pub last_row: bool,
    /// A heading over the parts below it, and one of those parts.
    pub over: bool,
    pub part: bool,
}

/// A line around a cell, in eighths of a point.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct Line {
    pub size: u8,
    pub color: &'static str,
}

const BLACK: &str = "000000";
const GREY: &str = "E7E6E6";
/// The app's own colours, as in `tokens.css`.
pub(crate) const ACCENT: &str = "17294A";
pub(crate) const DEEP: &str = "0E1C36";
/// Bars that show a share: what was measured, on its own pale track.
pub(crate) const MARK: &str = "B23A12";
pub(crate) const MARK_SOFT: &str = "F3D9CD";
const HEAD: &str = "DAE3F0";
const BAND: &str = "F5F7FA";
const THIN: &str = "B9C6DA";
const NAMES: &str = "5C7092";

impl Look {
    /// The bar that shows a share and its track. Only the app's own look is navy and orange.
    pub(crate) fn share_bar(&self) -> (&'static str, &'static str) {
        match self.style {
            LookStyle::App => (MARK, MARK_SOFT),
            _ => ("00747D", "E3F1F1"),
        }
    }

    pub(crate) fn font(&self) -> String {
        let own: String = self
            .font
            .chars()
            .filter(|c| !c.is_control())
            .take(31)
            .collect();
        match self.style {
            // One font for Arabic and English, which every Windows has.
            LookStyle::App | LookStyle::Spss => "Arial".into(),
            LookStyle::Thesis if !own.trim().is_empty() => own.trim().into(),
            _ => "Times New Roman".into(),
        }
    }

    /// The sizes of the text and of the tables, in points.
    pub(crate) fn sizes(&self) -> (u8, u8) {
        match self.style {
            LookStyle::Thesis => (self.text_size.clamp(8, 24), self.table_size.clamp(8, 24)),
            LookStyle::App => (11, 10),
            LookStyle::Spss => (10, 9),
            _ => (12, 12),
        }
    }

    /// Whether the font is as wide as Arial. Times New Roman and the Arabic book fonts are not.
    pub(crate) fn wide(&self) -> bool {
        let font = self.font().to_lowercase();
        ["arial", "tahoma", "calibri", "segoe", "verdana"]
            .iter()
            .any(|f| font.contains(f))
    }

    /// The colours of headings and of titles of tables, and of small notes.
    pub(crate) fn inks(&self) -> (&'static str, &'static str) {
        match self.style {
            LookStyle::App => (DEEP, "2F3C54"),
            _ => (BLACK, BLACK),
        }
    }

    /// The paragraph styles of the Word file.
    pub(crate) fn word_styles(&self) -> String {
        let (text, table) = self.sizes();
        let font = xml_escape(&self.font());
        let (ink, note) = self.inks();
        let centred = self.titles_centred();
        let mut xml = format!(
            r#"<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:cs="{font}"/><w:sz w:val="{0}"/><w:szCs w:val="{0}"/></w:rPr></w:style>"#,
            u16::from(text) * 2
        );
        let mut style = |id: &str, name: &str, paragraph: &str, size: u8, letters: &str| {
            let _ = write!(
                xml,
                r#"<w:style w:type="paragraph" w:styleId="{id}"><w:name w:val="{name}"/><w:basedOn w:val="Normal"/><w:pPr>{paragraph}</w:pPr><w:rPr>{letters}<w:sz w:val="{0}"/><w:szCs w:val="{0}"/></w:rPr></w:style>"#,
                u16::from(size) * 2
            );
        };
        let bold = format!(r#"<w:b/><w:bCs/><w:color w:val="{ink}"/>"#);
        let (bold, note) = (bold.as_str(), format!(r#"<w:color w:val="{note}"/>"#));
        style(
            "Heading1",
            "heading 1",
            r#"<w:keepNext/><w:spacing w:before="240" w:after="120"/>"#,
            text + if self.style == LookStyle::App { 5 } else { 2 },
            bold,
        );
        for (id, name, size) in [
            ("Heading2", "heading 2", text + 1),
            ("Heading3", "heading 3", text),
        ] {
            let paragraph = r#"<w:keepNext/><w:spacing w:before="200" w:after="80"/>"#;
            style(id, name, paragraph, size, bold);
        }
        let small = r#"<w:spacing w:after="80" w:line="240" w:lineRule="auto"/>"#;
        style("Note", "Table Note", small, self.note_size(), &note);
        let source = format!(
            r#"<w:pBdr><w:top w:val="single" w:sz="4" w:space="6" w:color="{}"/></w:pBdr><w:spacing w:before="160" w:after="80" w:line="240" w:lineRule="auto"/>"#,
            if self.style == LookStyle::App {
                THIN
            } else {
                BLACK
            }
        );
        style("Source", "Source Line", &source, self.note_size(), &note);
        let answer = r#"<w:spacing w:after="120" w:line="300" w:lineRule="auto"/>"#;
        style("Answer", "Answer", answer, text + 1, "<w:b/><w:bCs/>");
        // Not a heading, or the list would hold its own name.
        let ink_of = format!(r#"<w:b/><w:bCs/><w:color w:val="{ink}"/>"#);
        style(
            "Contents",
            "Contents Title",
            r#"<w:spacing w:after="200"/>"#,
            text + 3,
            &ink_of,
        );
        style(
            "TOC1",
            "toc 1",
            r#"<w:spacing w:before="60" w:after="60"/>"#,
            text,
            "",
        );
        // The caption stays with its table. Word can make a list of tables from this name.
        let caption = format!(
            r#"<w:keepNext/><w:spacing w:before="240" w:after="100"/><w:jc w:val="{}"/>"#,
            if centred { "center" } else { "left" }
        );
        let title = format!(r#"<w:color w:val="{ink}"/>"#);
        style("TableTitle", "caption", &caption, text, &title);
        style(
            "Picture",
            "Picture",
            r#"<w:keepNext/><w:spacing w:before="60" w:after="60" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>"#,
            text,
            "",
        );
        for (id, align) in [("CellName", "left"), ("Cell", "center"), ("Head", "center")] {
            let paragraph = format!(
                r#"<w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/><w:jc w:val="{align}"/>"#
            );
            style(id, &format!("Table {id}"), &paragraph, table, "");
        }
        xml
    }

    /// The title of a table: its name, with its number above and its English name below where it
    /// has them. The lines stand close together.
    pub(crate) fn word_title(&self, title: &str, term: Option<&str>, rtl: bool) -> String {
        // Arabic letters have no italics.
        let slant = if rtl { "" } else { "<w:i/><w:iCs/>" };
        let bold = "<w:b/><w:bCs/>";
        let mut lines = match title.split_once('\n') {
            Some((number, name)) => vec![(number, bold.to_string()), (name, slant.to_string())],
            None => vec![(title, bold.to_string())],
        };
        if let Some(term) = term {
            lines.push((term, self.word_term()));
        }
        let last = lines.len() - 1;
        let near = |n: usize| match last {
            0 => String::new(),
            _ => format!(
                r#"<w:spacing w:before="{}" w:after="{}"/>"#,
                if n == 0 { 240 } else { 0 },
                if n == last { 100 } else { 0 }
            ),
        };
        (lines.iter().enumerate())
            .map(|(n, (text, letters))| w_line(text, "TableTitle", rtl, &near(n), letters))
            .collect()
    }

    /// The letters of an English name under an Arabic title.
    fn word_term(&self) -> String {
        let (size, color) = (u16::from(self.term_size()) * 2, self.inks().1);
        format!(r#"<w:color w:val="{color}"/><w:sz w:val="{size}"/><w:szCs w:val="{size}"/>"#)
    }

    pub(crate) fn term_size(&self) -> u8 {
        self.sizes().0.saturating_sub(1).max(8)
    }

    pub(crate) fn titles_centred(&self) -> bool {
        matches!(self.style, LookStyle::Spss | LookStyle::Thesis)
    }

    pub(crate) fn note_size(&self) -> u8 {
        let (text, table) = self.sizes();
        table.min(text).saturating_sub(1).max(8)
    }

    /// Numbers stand in the middle of their column, except in SPSS.
    pub(crate) fn numbers_centred(&self) -> bool {
        self.style != LookStyle::Spss
    }

    /// The line at one side of a column; side 0 is where the table starts.
    fn upright(&self, side: usize, columns: usize) -> Option<Line> {
        let line = |size, color| Some(Line { size, color });
        match self.style {
            LookStyle::App if side == 1 => line(8, NAMES),
            LookStyle::App => line(4, THIN),
            LookStyle::Spss if side <= 1 || side == columns => line(12, BLACK),
            LookStyle::Spss | LookStyle::Thesis => line(4, BLACK),
            LookStyle::Apa => None,
        }
    }

    /// The lines around a cell: top, start, bottom, end.
    pub(crate) fn lines(&self, at: Place) -> [Option<Line>; 4] {
        let line = |size, color| Some(Line { size, color });
        let (edge, under_head, inside, in_head) = match self.style {
            LookStyle::App => (
                line(8, ACCENT),
                line(12, ACCENT),
                line(4, THIN),
                line(4, THIN),
            ),
            LookStyle::Spss => (
                line(12, BLACK),
                line(12, BLACK),
                line(4, BLACK),
                line(4, BLACK),
            ),
            LookStyle::Thesis => (
                line(4, BLACK),
                line(4, BLACK),
                line(4, BLACK),
                line(4, BLACK),
            ),
            LookStyle::Apa => (line(12, BLACK), line(6, BLACK), None, line(4, BLACK)),
        };
        let top = match at.row {
            None if at.part => in_head,
            None => edge,
            Some(0) => under_head,
            Some(_) => inside,
        };
        let bottom = match at.row {
            None if at.over => in_head,
            _ if at.last_row => edge,
            None => under_head,
            Some(_) => inside,
        };
        [
            top,
            self.upright(at.column, at.columns),
            bottom,
            self.upright(at.column + 1, at.columns),
        ]
    }

    /// The colour behind a cell. Every second row is shaded in the app's own look.
    pub(crate) fn fill(&self, at: Place) -> Option<&'static str> {
        match (self.style, at.row) {
            (LookStyle::App, None) => Some(HEAD),
            (LookStyle::App, Some(row)) if row % 2 == 1 => Some(BAND),
            (LookStyle::Thesis, None) => Some(GREY),
            _ => None,
        }
    }

    pub(crate) fn heads_bold(&self) -> bool {
        matches!(self.style, LookStyle::App | LookStyle::Thesis)
    }

    /// `size`: of the letters, which get smaller where the columns need it.
    pub(crate) fn word_table(&self, table: &SimpleTable, size: f64, rtl: bool) -> String {
        let columns = table.headers.len();
        if columns == 0 {
            return String::new();
        }
        let usual = f64::from(self.sizes().1);
        let shape = shape(table, size, self.wide());
        let mut own = String::new();
        if shape.size < usual {
            let half = (shape.size * 2.0).round();
            own = format!(r#"<w:sz w:val="{half}"/><w:szCs w:val="{half}"/>"#);
        }
        let mut xml = format!(
            r#"<w:tbl><w:tblPr>{}<w:tblW w:w="{PAGE}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="{SIDE}" w:type="dxa"/><w:right w:w="{SIDE}" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>"#,
            if rtl { "<w:bidiVisual/>" } else { "" }
        );
        for width in &shape.widths {
            let _ = write!(xml, r#"<w:gridCol w:w="{width:.0}"/>"#);
        }
        xml.push_str("</w:tblGrid>");
        // A cell with its lines. `span`: how many columns it covers. `merge`: "restart" or "continue" downwards.
        let cell = |xml: &mut String, at: Place, span: usize, merge: &str, inside: &str| {
            let width: f64 = shape.widths.iter().skip(at.column).take(span).sum();
            let _ = write!(
                xml,
                r#"<w:tc><w:tcPr><w:tcW w:w="{width:.0}" w:type="dxa"/>"#
            );
            if span > 1 {
                let _ = write!(xml, r#"<w:gridSpan w:val="{span}"/>"#);
            }
            if !merge.is_empty() {
                let _ = write!(xml, r#"<w:vMerge w:val="{merge}"/>"#);
            }
            xml.push_str("<w:tcBorders>");
            let mut lines = self.lines(at);
            lines[3] = self.upright(at.column + span, columns);
            match merge {
                "restart" => lines[2] = None,
                "continue" => lines[0] = None,
                _ => {}
            }
            // In a table from the right, "left" is the side where the row starts. Checked in LibreOffice.
            for (side, line) in ["top", "left", "bottom", "right"].iter().zip(lines) {
                let _ = match line {
                    None => write!(xml, r#"<w:{side} w:val="nil"/>"#),
                    Some(Line { size, color }) => write!(
                        xml,
                        r#"<w:{side} w:val="single" w:sz="{size}" w:space="0" w:color="{color}"/>"#
                    ),
                };
            }
            xml.push_str("</w:tcBorders>");
            if let Some(fill) = self.fill(at) {
                let _ = write!(
                    xml,
                    r#"<w:shd w:val="clear" w:color="auto" w:fill="{fill}"/>"#
                );
            }
            let _ = write!(xml, r#"<w:vAlign w:val="center"/></w:tcPr>{inside}</w:tc>"#);
        };
        // A row is never cut in two, and the headings stand again on the next page.
        const START: &str = "<w:tr><w:trPr><w:cantSplit/>";
        let (mut letters, mut small) = (own.clone(), own.clone());
        if self.heads_bold() {
            letters = format!(r#"<w:b/><w:bCs/><w:color w:val="{}"/>{own}"#, self.inks().0);
            small = format!(r#"<w:color w:val="{}"/>{own}"#, self.inks().0);
        }
        let heading = |text: &str| w_line(text, "Head", rtl, "", &letters);
        for (over, cells) in head_rows(table) {
            let height = match has_two_rows(table) && !over {
                true => format!(
                    r#"<w:trHeight w:val="{:.0}" w:hRule="atLeast"/>"#,
                    shape.lower_heads(table)
                ),
                false => String::new(),
            };
            let _ = write!(xml, "{START}{height}<w:tblHeader/></w:trPr>");
            for head in cells {
                let at = Place {
                    column: head.column,
                    columns,
                    row: None,
                    last_row: table.rows.is_empty() && !over,
                    over: over && head.down == Down::No,
                    part: !over && head.down == Down::No && has_two_rows(table),
                };
                let (merge, text) = match head.down {
                    Down::No => ("", head.text),
                    Down::Starts => ("restart", head.text),
                    Down::Ends => ("continue", ""),
                };
                let words = match term_of(text) {
                    (name, None) => heading(&name),
                    (name, Some(term)) => {
                        let near = |before, after| {
                            format!(r#"<w:spacing w:before="{before}" w:after="{after}"/>"#)
                        };
                        w_line(&name, "Head", rtl, &near(40, 0), &letters)
                            + &w_line(&term, "Head", rtl, &near(0, 40), &small)
                    }
                };
                cell(&mut xml, at, head.span, merge, &words);
            }
            xml.push_str("</w:tr>");
        }
        let told = sentences(table);
        for (r, row) in table.rows.iter().enumerate() {
            let _ = write!(xml, "{START}</w:trPr>");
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
                let inside = match shape.after_number(r, column, text, self.numbers_centred()) {
                    // A number is read from the left in both languages, and its decimal point stands under the others.
                    Some(after) => w_line(
                        &plain(text),
                        "Cell",
                        false,
                        &format!(
                            r#"<w:bidi w:val="0"/><w:ind w:right="{after:.0}"/><w:jc w:val="right"/>"#
                        ),
                        &own,
                    ),
                    None if column == 0 => w_line(&shape.row_name(text), "CellName", rtl, "", &own),
                    None if told.get(column) == Some(&true) => {
                        w_line(text, "CellName", rtl, "", &own)
                    }
                    None => w_line(text, "Cell", rtl, "", &own),
                };
                cell(&mut xml, at, 1, "", &inside);
            }
            xml.push_str("</w:tr>");
        }
        xml.push_str("</w:tbl>");
        xml
    }

    /// The letters of a part of a heading in Excel.
    pub(crate) fn excel_letters(&self, bold: bool) -> Format {
        let format = Format::new()
            .set_font_name(self.font())
            .set_font_size(self.sizes().1)
            .set_font_color(excel_color(self.inks().0));
        if bold {
            format.set_bold()
        } else {
            format
        }
    }

    /// The Excel format of a cell, from the one its text has. `span`: how many columns it covers.
    pub(crate) fn excel_cell(&self, base: Format, at: Place, span: usize) -> Format {
        let style = |line: Option<Line>| match line {
            None => (FormatBorder::None, Color::Automatic),
            Some(Line { size, color }) => (
                if size <= 8 {
                    FormatBorder::Thin
                } else {
                    FormatBorder::Medium
                },
                excel_color(color),
            ),
        };
        let [top, _, bottom, _] = self.lines(at).map(style);
        // In a sheet from the right, "left" is the side where the row starts. Checked in LibreOffice.
        let left = style(self.upright(at.column, at.columns));
        let right = style(self.upright(at.column + span, at.columns));
        let mut format = base
            .set_border_top(top.0)
            .set_border_top_color(top.1)
            .set_border_left(left.0)
            .set_border_left_color(left.1)
            .set_border_bottom(bottom.0)
            .set_border_bottom_color(bottom.1)
            .set_border_right(right.0)
            .set_border_right_color(right.1)
            .set_font_size(self.sizes().1)
            .set_align(FormatAlign::VerticalCenter);
        if let Some(fill) = self.fill(at) {
            format = format.set_background_color(excel_color(fill));
        }
        if at.row.is_none() {
            format = format.set_align(FormatAlign::Center);
            if self.heads_bold() {
                format = format.set_bold().set_font_color(excel_color(self.inks().0));
            }
        }
        format
    }
}

pub(crate) fn excel_color(hex: &str) -> Color {
    Color::RGB(u32::from_str_radix(hex, 16).unwrap_or(0))
}

/// Whether a heading goes on into the row below.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum Down {
    No,
    Starts,
    Ends,
}

pub(crate) struct HeadCell<'a> {
    pub text: &'a str,
    pub column: usize,
    pub span: usize,
    pub down: Down,
}

/// The rows of headings, one or two. `true` marks the upper one of two.
pub(crate) fn head_rows(table: &SimpleTable) -> Vec<(bool, Vec<HeadCell<'_>>)> {
    let one = |column: usize, text, down| HeadCell {
        text,
        column,
        span: 1,
        down,
    };
    if !has_two_rows(table) {
        let cells = (table.headers.iter().enumerate())
            .map(|(c, text)| one(c, text, Down::No))
            .collect();
        return vec![(false, cells)];
    }
    let (mut upper, mut lower, mut column) = (Vec::new(), Vec::new(), 0);
    for head in &table.heads {
        if head.parts.is_empty() {
            upper.push(one(column, &head.text, Down::Starts));
            lower.push(one(column, &head.text, Down::Ends));
            column += 1;
            continue;
        }
        upper.push(HeadCell {
            text: &head.text,
            column,
            span: head.parts.len(),
            down: Down::No,
        });
        for part in &head.parts {
            lower.push(one(column, part, Down::No));
            column += 1;
        }
    }
    vec![(true, upper), (false, lower)]
}
