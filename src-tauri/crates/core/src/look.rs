//! The look the person chose for tables, in Word and Excel. It sets fonts, lines and colours, and
//! never touches a number. The app's own look is written by `export_docs` and `export_xlsx` themselves.

use crate::export_docs::{w_p, xml_escape};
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
    pub head: bool,
    pub name: bool,
    pub first_row: bool,
    pub last_row: bool,
    pub last_column: bool,
}

const BLACK: &str = "000000";
const GREY: &str = "E7E6E6";
/// Letters in a table of many columns, so that it fits the page.
const DENSE: u8 = 8;
const DENSE_FROM: usize = 8;

impl Look {
    pub(crate) fn font(&self) -> String {
        let own: String = self
            .font
            .chars()
            .filter(|c| !c.is_control())
            .take(31)
            .collect();
        match self.style {
            LookStyle::Spss => "Arial".into(),
            LookStyle::Thesis if !own.trim().is_empty() => own.trim().into(),
            _ => "Times New Roman".into(),
        }
    }

    /// The sizes of the text and of the tables, in points.
    pub(crate) fn sizes(&self) -> (u8, u8) {
        match self.style {
            LookStyle::Thesis => (self.text_size.clamp(8, 24), self.table_size.clamp(8, 24)),
            LookStyle::Spss => (10, 9),
            _ => (12, 12),
        }
    }

    /// The paragraph styles of the Word file.
    pub(crate) fn word_styles(&self) -> String {
        let (text, table) = self.sizes();
        let font = xml_escape(&self.font());
        let centred = self.style != LookStyle::Apa;
        let mut xml = format!(
            r#"<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="100" w:line="276" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:cs="{font}"/><w:sz w:val="{0}"/><w:szCs w:val="{0}"/></w:rPr></w:style>"#,
            u16::from(text) * 2
        );
        let mut style = |id: &str, name: &str, paragraph: &str, size: u8, letters: &str| {
            let _ = write!(
                xml,
                r#"<w:style w:type="paragraph" w:styleId="{id}"><w:name w:val="{name}"/><w:basedOn w:val="Normal"/><w:pPr>{paragraph}</w:pPr><w:rPr>{letters}<w:sz w:val="{0}"/><w:szCs w:val="{0}"/></w:rPr></w:style>"#,
                u16::from(size) * 2
            );
        };
        let bold = "<w:b/><w:bCs/>";
        style(
            "Heading1",
            "heading 1",
            r#"<w:keepNext/><w:spacing w:before="240" w:after="120"/>"#,
            text + 2,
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
        style(
            "Note",
            "Table Note",
            small,
            table.min(text).saturating_sub(1).max(8),
            "",
        );
        // The caption stays with its table. Word can make a list of tables from this name.
        let caption = format!(
            r#"<w:keepNext/><w:spacing w:before="200" w:after="80"/><w:jc w:val="{}"/>"#,
            if centred { "center" } else { "left" }
        );
        style("TableTitle", "caption", &caption, text, "");
        for (suffix, size) in [("", table), ("Dense", table.min(DENSE))] {
            let numbers = if self.style == LookStyle::Spss {
                "right"
            } else {
                "center"
            };
            for (id, align) in [("CellName", "left"), ("Cell", numbers), ("Head", "center")] {
                let paragraph = format!(
                    r#"<w:spacing w:before="20" w:after="20" w:line="240" w:lineRule="auto"/><w:jc w:val="{align}"/>"#
                );
                style(
                    &format!("{id}{suffix}"),
                    &format!("Table {id} {suffix}"),
                    &paragraph,
                    size,
                    "",
                );
            }
        }
        xml
    }

    /// The title of a table: one line, or its number and then its name.
    pub(crate) fn word_title(&self, title: &str, rtl: bool) -> String {
        match title.split_once('\n') {
            // Arabic letters have no italics.
            Some((number, name)) => {
                w_p(number, "TableTitle", rtl, false, true)
                    + &w_p(name, "TableTitle", rtl, !rtl, false)
            }
            None => w_p(title, "TableTitle", rtl, false, true),
        }
    }

    /// Lines around a cell in eighths of a point: top, start, bottom, end. Zero is no line.
    fn lines(&self, at: Place) -> [u8; 4] {
        match self.style {
            LookStyle::Spss => {
                let edge = |outer: bool| if outer { 12 } else { 4 };
                [
                    edge(at.head || at.first_row),
                    edge(at.name),
                    edge(at.head || at.last_row),
                    edge(at.name || at.last_column),
                ]
            }
            LookStyle::Thesis => [4; 4],
            _ => [
                if at.head { 12 } else { 0 },
                0,
                if at.last_row {
                    12
                } else if at.head {
                    6
                } else {
                    0
                },
                0,
            ],
        }
    }

    pub(crate) fn word_table(&self, headers: &[String], rows: &[Vec<String>], rtl: bool) -> String {
        if headers.is_empty() {
            return String::new();
        }
        let suffix = if headers.len() >= DENSE_FROM {
            "Dense"
        } else {
            ""
        };
        // The names of the rows need more room than numbers do.
        let first = 9026 * 2 / (headers.len() + 1);
        let first = first.min(3200);
        let other = (9026 - first) / (headers.len() - 1).max(1);
        let width = |i: usize| if i == 0 { first } else { other };
        let mut xml = format!(
            r#"<w:tbl><w:tblPr>{}<w:tblW w:w="5000" w:type="pct"/><w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>"#,
            if rtl { "<w:bidiVisual/>" } else { "" }
        );
        for i in 0..headers.len() {
            let _ = write!(xml, r#"<w:gridCol w:w="{}"/>"#, width(i));
        }
        xml.push_str("</w:tblGrid>");
        let mut row = |cells: &[String], head: bool, first_row: bool, last_row: bool| {
            // A row is never cut in two, and the headings stand again on the next page.
            xml.push_str("<w:tr><w:trPr><w:cantSplit/>");
            xml.push_str(if head {
                "<w:tblHeader/></w:trPr>"
            } else {
                "</w:trPr>"
            });
            for (i, text) in cells.iter().enumerate() {
                let at = Place {
                    head,
                    name: i == 0,
                    first_row,
                    last_row,
                    last_column: i + 1 == headers.len(),
                };
                let _ = write!(
                    xml,
                    r#"<w:tc><w:tcPr><w:tcW w:w="{}" w:type="dxa"/><w:tcBorders>"#,
                    width(i)
                );
                // In a table from the right, "left" is the side where the row starts. Checked in LibreOffice.
                for (side, size) in ["top", "left", "bottom", "right"]
                    .iter()
                    .zip(self.lines(at))
                {
                    let _ = match size {
                        0 => write!(xml, r#"<w:{side} w:val="nil"/>"#),
                        _ => write!(
                            xml,
                            r#"<w:{side} w:val="single" w:sz="{size}" w:space="0" w:color="{BLACK}"/>"#
                        ),
                    };
                }
                xml.push_str("</w:tcBorders>");
                let thesis_head = head && self.style == LookStyle::Thesis;
                if thesis_head {
                    let _ = write!(
                        xml,
                        r#"<w:shd w:val="clear" w:color="auto" w:fill="{GREY}"/>"#
                    );
                }
                let kind = match (head, i) {
                    (true, _) => "Head",
                    (_, 0) => "CellName",
                    _ => "Cell",
                };
                let _ = write!(
                    xml,
                    r#"<w:vAlign w:val="{}"/></w:tcPr>{}</w:tc>"#,
                    if head { "bottom" } else { "center" },
                    w_p(text, &format!("{kind}{suffix}"), rtl, false, thesis_head)
                );
            }
            xml.push_str("</w:tr>");
        };
        row(headers, true, false, rows.is_empty());
        for (i, cells) in rows.iter().enumerate() {
            row(cells, false, i == 0, i + 1 == rows.len());
        }
        xml.push_str("</w:tbl>");
        xml
    }

    /// The Excel format of a cell, from the one the app's own look gives it.
    pub(crate) fn excel_cell(&self, base: Format, at: Place) -> Format {
        if self.style == LookStyle::App {
            return base;
        }
        let line = |size: u8| match size {
            0 => FormatBorder::None,
            1..=8 => FormatBorder::Thin,
            _ => FormatBorder::Medium,
        };
        let [top, left, bottom, right] = self.lines(at).map(line);
        let mut format = base
            .set_border_color(Color::Black)
            .set_border_top(top)
            // In a sheet from the right, "left" is the side where the row starts. Checked in LibreOffice.
            .set_border_left(left)
            .set_border_bottom(bottom)
            .set_border_right(right)
            .set_font_size(self.sizes().1);
        if at.head {
            format = format.set_align(FormatAlign::Center);
            if self.style == LookStyle::Thesis {
                format = format.set_background_color(Color::RGB(0xE7E6E6));
            } else {
                format = format.unset_bold();
            }
        } else if !at.name {
            format = format.set_align(match self.style {
                LookStyle::Spss => FormatAlign::Right,
                _ => FormatAlign::Center,
            });
        }
        format
    }
}
