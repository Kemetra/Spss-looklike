//! Results as an Excel workbook: one sheet for each result. Numbers stay numbers, with all their
//! digits, and are formatted to look like the screen.

use crate::export_docs::SimpleDoc;
use rust_xlsxwriter::{Color, Format, FormatAlign, FormatBorder, Workbook, XlsxError};

/// The Excel format under which a number looks like `text`, the way the screen shows it.
fn number_format(text: &str) -> String {
    // "< .001" is shown as it is; the cell still holds the exact value.
    if text.starts_with(['<', '>']) {
        return format!("\"{text}\"");
    }
    let digits = text.trim_start_matches('-');
    let whole = if digits.starts_with('.') { "" } else { "0" };
    match digits.split_once('.') {
        Some((_, decimals)) => format!("{whole}.{}", "0".repeat(decimals.len())),
        None => "0".into(),
    }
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

pub fn workbook(docs: &[SimpleDoc]) -> Result<Vec<u8>, XlsxError> {
    let mut book = Workbook::new();
    for (index, doc) in docs.iter().enumerate() {
        let rtl = doc.locale.eq_ignore_ascii_case("ar");
        // Without it, Excel puts an English name before the Arabic text it stands beside.
        let plain = Format::new().set_reading_direction(if rtl { 2 } else { 0 });
        let title = plain.clone().set_bold().set_font_size(14);
        let table_title = plain.clone().set_bold();
        let note = plain.clone().set_font_color(Color::RGB(0x52606D));
        let header = table_title
            .clone()
            .set_text_wrap()
            .set_align(FormatAlign::Bottom)
            .set_border_bottom(FormatBorder::Medium);

        let sheet = book.add_worksheet();
        sheet.set_name(sheet_name(index, &doc.title))?;
        sheet.set_right_to_left(rtl);
        sheet.set_column_width(0, 34)?;
        sheet.set_column_range_width(1, 12, 18)?;

        let mut at = 0;
        sheet.write_string_with_format(at, 0, &doc.title, &title)?;
        for text in &doc.paragraphs {
            at += 1;
            sheet.write_string_with_format(at, 0, text, &plain)?;
        }
        for table in &doc.tables {
            at += 2;
            sheet.write_string_with_format(at, 0, &table.title, &table_title)?;
            at += 1;
            for (c, text) in (0u16..).zip(&table.headers) {
                sheet.write_string_with_format(at, c, text, &header)?;
            }
            for (r, row) in table.rows.iter().enumerate() {
                at += 1;
                for (c, text) in (0u16..).zip(row).filter(|(_, text)| !text.is_empty()) {
                    // The first column holds the row's name, so the numbers start at the second.
                    let number = usize::from(c)
                        .checked_sub(1)
                        .and_then(|i| table.numbers.get(r)?.get(i).copied().flatten());
                    match number {
                        Some(n) => {
                            let format = Format::new().set_num_format(number_format(text));
                            sheet.write_number_with_format(at, c, n, &format)?
                        }
                        None => sheet.write_string_with_format(at, c, text, &plain)?,
                    };
                }
            }
        }
        at += 1;
        for text in &doc.footnotes {
            at += 1;
            sheet.write_string_with_format(at, 0, text, &note)?;
        }
    }
    book.save_to_buffer()
}
