//! Results as an Excel workbook: one sheet for each result. Numbers stay numbers, with all their
//! digits, and are formatted to look like the screen.

use crate::export_docs::{Plot, SimpleBlock, SimpleDoc, SimpleTable};
use crate::look::{Look, LookStyle, Place};
use rust_xlsxwriter::{
    Color, Format, FormatAlign, FormatBorder, Image, Workbook, Worksheet, XlsxError,
};

/// The Excel format under which a number looks like `text`, the way the screen shows it.
fn number_format(text: &str) -> String {
    // "< .001" is shown as it is; the cell still holds the exact value.
    if text.starts_with(['<', '>']) {
        return format!("\"{text}\"");
    }
    if text.contains(['e', 'E']) {
        return "0.0E+00".into();
    }
    let digits = text.trim_start_matches('-');
    let whole = if digits.starts_with('.') { "" } else { "0" };
    // What stands after the digits, such as % or the letter of a note, is shown as it is.
    let end = digits
        .find(|c: char| !c.is_ascii_digit() && c != '.')
        .unwrap_or(digits.len());
    let (digits, after) = digits.split_at(end);
    let after = match after {
        "" => String::new(),
        _ => format!("\"{}\"", after.replace('"', "")),
    };
    match digits.split_once('.') {
        Some((_, decimals)) => format!("{whole}.{}{after}", "0".repeat(decimals.len())),
        None => format!("0{after}"),
    }
}

/// Text that a cell can hold: Excel refuses more than 32,767 UTF-16 units, and signs that nobody sees.
pub(crate) fn cell_text(text: &str) -> String {
    let mut room = 32_767;
    text.chars()
        .filter(|c| !c.is_control() || matches!(c, '\n' | '\t'))
        .take_while(|c| {
            room -= c.len_utf16() as i32;
            room >= 0
        })
        .collect()
}

/// The number in front keeps names different. Excel refuses some signs and more than 31 letters.
fn sheet_name(index: usize, title: &str) -> String {
    let clean: String = title
        .chars()
        .map(|c| {
            if "[]:*?/\\".contains(c) || c.is_control() {
                ' '
            } else {
                c
            }
        })
        .collect();
    let words: Vec<_> = clean.split_whitespace().collect();
    let mut name = format!("{}. ", index + 1);
    let mut room = 31 - name.len();
    for c in words.join(" ").chars() {
        // Excel counts UTF-16 units.
        if c.len_utf16() > room {
            break;
        }
        room -= c.len_utf16();
        name.push(c);
    }
    name.trim_end_matches([' ', '\'']).to_string()
}

struct Formats<'a> {
    look: &'a Look,
    plain: Format,
    number: Format,
    table_title: Format,
    header: Format,
}

/// Writes a table from row `at`, and returns its last row.
fn put_table(
    sheet: &mut Worksheet,
    mut at: u32,
    table: &SimpleTable,
    formats: &Formats,
) -> Result<u32, XlsxError> {
    if !table.title.is_empty() {
        for line in table.title.split('\n') {
            sheet.write_string_with_format(at, 0, cell_text(line), &formats.table_title)?;
            at += 1;
        }
    }
    let place = |c: u16, row: Option<usize>| Place {
        head: row.is_none(),
        name: c == 0,
        first_row: row == Some(0),
        last_row: row.map_or(0, |r| r + 1) == table.rows.len(),
        last_column: usize::from(c) + 1 == table.headers.len(),
    };
    for (c, text) in (0u16..).zip(&table.headers) {
        let format = formats
            .look
            .excel_cell(formats.header.clone(), place(c, None));
        sheet.write_string_with_format(at, c, cell_text(text), &format)?;
    }
    for (r, row) in table.rows.iter().enumerate() {
        at += 1;
        for (c, text) in (0u16..).zip(row) {
            let styled = |base: &Format| formats.look.excel_cell(base.clone(), place(c, Some(r)));
            if text.is_empty() {
                if formats.look.style != LookStyle::App {
                    sheet.write_blank(at, c, &styled(&formats.plain))?;
                }
                continue;
            }
            // The first column holds the row's name, so the numbers start at the second.
            let number = usize::from(c)
                .checked_sub(1)
                .and_then(|i| table.numbers.get(r)?.get(i).copied().flatten());
            match number {
                Some(n) => {
                    let format = formats.number.clone().set_num_format(number_format(text));
                    sheet.write_number_with_format(at, c, n, &styled(&format))?
                }
                None => sheet.write_string_with_format(
                    at,
                    c,
                    cell_text(text),
                    &styled(&formats.plain),
                )?,
            };
        }
    }
    Ok(at)
}

/// Writes what a script showed, in its order, below row `at`, and returns the last row.
fn put_blocks(
    sheet: &mut Worksheet,
    mut at: u32,
    blocks: &[SimpleBlock],
    formats: &Formats,
) -> Result<u32, XlsxError> {
    /// The height of an ordinary row in pixels.
    const ROW: f64 = 20.0;
    let code = Format::new()
        .set_font_name("Courier New")
        .set_font_size(9)
        .set_align(FormatAlign::Left)
        .set_reading_direction(1);
    // R's own tables read from left to right in both languages.
    let left = Formats {
        look: formats.look,
        number: formats.number.clone(),
        plain: formats.plain.clone().set_reading_direction(1),
        table_title: formats.table_title.clone(),
        header: formats.header.clone().set_reading_direction(1),
    };
    for block in blocks {
        at += 2;
        match block {
            SimpleBlock::Text { text, .. } => {
                sheet.write_string_with_format(at, 0, cell_text(text), &formats.plain)?;
            }
            SimpleBlock::Heading { text, .. } => {
                sheet.write_string_with_format(at, 0, cell_text(text), &formats.table_title)?;
            }
            SimpleBlock::Table(table) if table.own => at = put_table(sheet, at, table, formats)?,
            SimpleBlock::Code { text } => {
                for (n, line) in (0u32..).zip(text.split('\n')) {
                    at += u32::from(n > 0);
                    sheet.write_string_with_format(at, 0, cell_text(line), &code)?;
                }
            }
            SimpleBlock::Table(table) => at = put_table(sheet, at, table, &left)?,
            SimpleBlock::Source { text } => {
                let text = text.replace('*', "");
                sheet.write_string_with_format(at, 0, cell_text(&text), &left.plain)?;
            }
            SimpleBlock::Bars(bars) => {
                sheet.write_string_with_format(at, 0, cell_text(&bars.caption), &formats.plain)?;
                for bar in &bars.bars {
                    at += 1;
                    sheet.write_string_with_format(at, 0, cell_text(&bar.name), &formats.plain)?;
                    sheet.write_number(at, 1, bar.value)?;
                }
            }
            SimpleBlock::Image { data, alt } => {
                if let Some(plot) = Plot::read(data) {
                    let (width, height) = plot.fit(640.0, 640.0);
                    let image = Image::new_from_buffer(&plot.png)?
                        .set_scale_to_size(width, height, false)
                        .set_alt_text(alt);
                    sheet.insert_image(at, 0, &image)?;
                    at += (height / ROW).ceil() as u32;
                }
            }
        }
    }
    Ok(at)
}

pub fn workbook(docs: &[SimpleDoc], look: &Look) -> Result<Vec<u8>, XlsxError> {
    let mut book = Workbook::new();
    for (index, doc) in docs.iter().enumerate() {
        let rtl = doc.locale.eq_ignore_ascii_case("ar");
        // Without it, Excel puts an English name before the Arabic text it stands beside.
        let mut plain = Format::new().set_reading_direction(if rtl { 2 } else { 0 });
        let mut number = Format::new();
        if look.style != LookStyle::App {
            plain = plain
                .set_font_name(look.font())
                .set_font_size(look.sizes().0);
            number = number.set_font_name(look.font());
        }
        // R writes from the left, and a sheet that starts at the right would cut its long lines off.
        let from_right = rtl && doc.blocks.is_empty();
        if rtl && !from_right {
            plain = plain.set_align(FormatAlign::Left);
        }
        let title = plain.clone().set_bold().set_font_size(14);
        let table_title = plain.clone().set_bold();
        let note = plain.clone().set_font_color(Color::RGB(0x52606D));
        let header = table_title
            .clone()
            .set_text_wrap()
            .set_align(FormatAlign::Bottom)
            .set_border_bottom(FormatBorder::Medium);
        let formats = Formats {
            look,
            number,
            plain,
            table_title,
            header,
        };

        let sheet = book.add_worksheet();
        sheet.set_name(sheet_name(index, &doc.title))?;
        sheet.set_right_to_left(from_right);
        sheet.set_column_width(0, 34)?;
        sheet.set_column_range_width(1, 12, 18)?;

        let mut at = 0;
        sheet.write_string_with_format(at, 0, cell_text(&doc.title), &title)?;
        for text in &doc.paragraphs {
            at += 1;
            sheet.write_string_with_format(at, 0, cell_text(text), &formats.plain)?;
        }
        for table in &doc.tables {
            at += 2;
            at = put_table(sheet, at, table, &formats)?;
        }
        at = put_blocks(sheet, at, &doc.blocks, &formats)?;
        at += 1;
        for text in &doc.footnotes {
            at += 1;
            sheet.write_string_with_format(at, 0, cell_text(text), &note)?;
        }
    }
    book.save_to_buffer()
}

#[cfg(test)]
mod tests {
    use super::number_format;

    #[test]
    fn a_number_looks_in_excel_as_it_does_on_the_screen() {
        for (text, format) in [
            ("1.250", "0.000"),
            ("-.05", ".00"),
            ("12", "0"),
            ("< .001", "\"< .001\""),
            ("40.0%", "0.0\"%\""),
            (".283ᵃ", ".000\"ᵃ\""),
            ("1.234E-005", "0.0E+00"),
        ] {
            assert_eq!(number_format(text), format, "{text}");
        }
    }
}
