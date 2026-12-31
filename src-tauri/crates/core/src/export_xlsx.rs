//! Results as an Excel workbook: one sheet for each result. Numbers stay numbers, with all their
//! digits, and are formatted to look like the screen.

use crate::export_docs::{contents, Picture, Plot, SimpleBlock, SimpleDoc, SimpleTable};
use crate::look::{excel_color, head_rows, Down, Look, Place};
use crate::table_shape::{
    goes_on, has_two_rows, is_arabic, line_of, lowest_heads, only_counts, plain, sentences,
    term_of, way, width,
};
use rust_xlsxwriter::{
    Format, FormatAlign, FormatUnderline, Image, Workbook, Worksheet, XlsxError,
};

/// The Excel format under which a number looks like `text`, the way the screen shows it.
fn number_format(text: &str, value: f64) -> String {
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
    let shown = match digits.split_once('.') {
        Some((_, decimals)) => format!("{whole}.{}{after}", "0".repeat(decimals.len())),
        None => format!("0{after}"),
    };
    // A value just below zero has no sign on the screen. The second part is for such values, and Excel adds none there.
    if value < 0.0 && !text.starts_with('-') {
        return format!("{shown};{shown}");
    }
    shown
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
    numbered(&(index + 1).to_string(), title)
}

fn numbered(number: &str, title: &str) -> String {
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
    let mut name = format!("{number}. ");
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
    rtl: bool,
    /// How many columns the longest text covers.
    across: u16,
    plain: Format,
    number: Format,
    title: Format,
    note: Format,
}

impl Formats<'_> {
    fn text(&self, text: &str) -> String {
        cell_text(&line_of(self.rtl, text))
    }

    fn directed(&self, text: &str, format: Format) -> Format {
        directed(self.rtl, text, format)
    }
}

/// Excel takes the direction of an English cell from its first letter. A line that only begins with
/// an Arabic name has to be read from the left all the same: "البعدي minus القبلي".
fn directed(rtl: bool, text: &str, format: Format) -> Format {
    match !rtl && text.contains(is_arabic) && way(rtl, text) == "ltr" {
        true => format.set_reading_direction(1),
        false => format,
    }
}

/// The widths of the columns of one sheet, in letters.
struct Widths(Vec<f64>);

impl Widths {
    fn of<'a>(tables: impl Iterator<Item = &'a SimpleTable>) -> Widths {
        let mut widths = vec![26.0_f64];
        // In Excel's unit, one digit.
        let letters = |text: &str| width(&plain(text), true) / 0.556;
        for table in tables {
            let heads = lowest_heads(table);
            for (c, head) in heads.iter().enumerate() {
                let cells = table.rows.iter().filter_map(|r| r.get(c));
                let longest = cells.map(|t| letters(t)).fold(0.0, f64::max);
                let word = (head.split_whitespace().map(letters)).fold(0.0, f64::max);
                let wanted = longest.max(word * 1.1).max(letters(head) / 1.7) + 3.0;
                let (least, most) = if c == 0 { (26.0, 46.0) } else { (12.0, 34.0) };
                if widths.len() <= c {
                    widths.push(least);
                }
                widths[c] = widths[c].max(wanted.clamp(least, most));
            }
        }
        // Sentences need room beside a narrow table.
        while widths.iter().sum::<f64>() < 86.0 {
            widths.push(12.0);
        }
        Widths(widths)
    }

    fn room(&self, columns: u16) -> f64 {
        self.0.iter().take(usize::from(columns)).sum()
    }
}

/// The letters across a page on its side, in Excel's unit, and how much smaller a sheet may be printed.
const ACROSS: f64 = 141.0;
const SMALLEST: f64 = 0.7;
/// Of a table that goes on over several pages.
const PRINTED: f64 = 0.8;

/// Whether a page can hold a table only with letters too small to read. It then gets a sheet of its
/// own, whose pages all have its headings and the names of its rows.
fn is_wide(table: &SimpleTable) -> bool {
    Widths::of(std::iter::once(table)).0.iter().sum::<f64>() * SMALLEST > ACROSS
}

/// The wide tables of one result, which wait for their sheets. `true`: in the direction of the result.
struct Aside<'a> {
    result: usize,
    tables: Vec<(&'a SimpleTable, bool)>,
}

impl<'a> Aside<'a> {
    fn name(&self, n: usize) -> String {
        let title = self.tables[n].0.name().replace('\n', " ");
        let number = format!("{}-{}", self.result + 1, n + 1);
        numbered(&number, &plain(&title))
    }

    /// Writes a table, or the way to it where it gets a sheet of its own. Returns the last row.
    fn put(
        &mut self,
        sheet: &mut Worksheet,
        at: u32,
        table: &'a SimpleTable,
        own: bool,
        formats: &Formats,
        widths: &Widths,
    ) -> Result<u32, XlsxError> {
        if !is_wide(table) {
            return put_table(sheet, at, table, formats, widths);
        }
        self.tables.push((table, own));
        let name = self.name(self.tables.len() - 1);
        let mut at = at;
        for line in table.name().split('\n').filter(|l| !l.is_empty()) {
            put_text(sheet, at, line, &formats.title, formats, widths)?;
            at += 1;
        }
        let words = match formats.rtl {
            true => "جدول عريض، في ورقة وحده",
            false => "A wide table, on a sheet of its own",
        };
        let link = formats.plain.clone().set_underline(FormatUnderline::Single);
        let to = format!("internal:'{}'!A1", name.replace('\'', "''"));
        sheet.write_url_with_options(at, 0, to.as_str(), words, "", Some(&link))?;
        Ok(at)
    }
}

/// Excel allows 409 points for a row.
const HIGHEST: f64 = 400.0;

/// How many lines of a cell a text needs.
fn lines(text: &str, room: f64) -> f64 {
    text.split('\n')
        .map(|l| {
            (width(l, true) / 0.556 / (room - 2.0).max(4.0))
                .ceil()
                .max(1.0)
        })
        .sum()
}

/// A sentence over several columns, in a row as high as it needs.
fn put_text(
    sheet: &mut Worksheet,
    at: u32,
    text: &str,
    format: &Format,
    formats: &Formats,
    widths: &Widths,
) -> Result<(), XlsxError> {
    let format = format.clone().set_text_wrap().set_align(FormatAlign::Top);
    let format = formats.directed(text, format);
    sheet.merge_range(at, 0, at, formats.across, "", &format)?;
    sheet.write_string_with_format(at, 0, formats.text(text), &format)?;
    // Always set: a program that chooses the height itself moves the pictures under it.
    let high = lines(text, widths.room(formats.across + 1));
    let size = f64::from(formats.look.sizes().0);
    sheet.set_row_height(at, (high * size * 1.45 + 2.0).min(HIGHEST))?;
    Ok(())
}

/// The middle one of the numbers that have decimals; none has any where all are whole.
fn usual(mut ends: Vec<usize>) -> usize {
    ends.retain(|e| *e > 0);
    ends.sort_unstable();
    ends.get(ends.len() / 2).copied().unwrap_or(0)
}

/// Writes a table from row `at`, and returns its last row.
fn put_table(
    sheet: &mut Worksheet,
    mut at: u32,
    table: &SimpleTable,
    formats: &Formats,
    widths: &Widths,
) -> Result<u32, XlsxError> {
    let look = formats.look;
    if !table.title.is_empty() {
        for line in table.name().split('\n') {
            put_text(sheet, at, line, &formats.title, formats, widths)?;
            at += 1;
        }
        if let Some(term) = &table.term {
            put_text(sheet, at, term, &formats.note, formats, widths)?;
            at += 1;
        }
    }
    let size = f64::from(look.sizes().1);
    let columns = table.headers.len();
    let mut last = at;
    let start = at;
    for (n, (over, cells)) in (0u32..).zip(head_rows(table)) {
        at = start + n;
        last = at;
        let mut high = 1.0_f64;
        for head in cells {
            let place = Place {
                column: head.column,
                columns,
                row: None,
                last_row: table.rows.is_empty() && !over,
                over: over && head.down == Down::No,
                part: !over && head.down == Down::No && has_two_rows(table),
            };
            let base = formats.directed(head.text, formats.plain.clone().set_text_wrap());
            let format = look.excel_cell(base, place, head.span);
            let room: f64 = widths.0.iter().skip(head.column).take(head.span).sum();
            let room = room / 1.1;
            let (name, term) = term_of(head.text);
            let c = head.column as u16;
            let words = match &term {
                Some(term) => format!("{name}\n{term}"),
                None => name.clone(),
            };
            let text = formats.text(&words);
            // The English name under the Arabic one is not bold.
            let rich = |sheet: &mut Worksheet| -> Result<(), XlsxError> {
                if let Some(term) = &term {
                    let letters = |bold: bool| look.excel_letters(bold && look.heads_bold());
                    let (first, second) = (formats.text(&name) + "\n", formats.text(term));
                    let parts = [
                        (&letters(true), first.as_str()),
                        (&letters(false), second.as_str()),
                    ];
                    sheet.write_rich_string_with_format(at, c, &parts, &format)?;
                }
                Ok(())
            };
            let to = c + head.span as u16 - 1;
            match head.down {
                Down::Ends => continue,
                // The heading goes on into the row below.
                Down::Starts => {
                    sheet.merge_range(at, c, at + 1, c, &text, &format)?;
                    rich(sheet)?;
                    // Two lines fit in the two rows of headings.
                    continue;
                }
                Down::No if head.span > 1 => {
                    sheet.merge_range(at, c, at, to, &text, &format)?;
                }
                Down::No => {
                    sheet.write_string_with_format(at, c, text, &format)?;
                }
            }
            rich(sheet)?;
            high = high.max(lines(&words, room));
        }
        sheet.set_row_height(at, (high * size * 1.35 + 6.0).min(HIGHEST))?;
    }
    at = last;
    // How many letters stand after the point, so that the points stand under one another.
    let after = |text: &str| {
        let text = plain(text);
        text.find('.').map_or(0, |p| text[p..].chars().count())
    };
    let told = sentences(table);
    let counts = only_counts(table);
    for (r, row) in table.rows.iter().enumerate() {
        at += 1;
        let mut high = 1.0_f64;
        for (column, c) in (0..columns).zip(0u16..) {
            let text = row.get(column).map_or("", String::as_str);
            let place = Place {
                column,
                columns,
                row: Some(r),
                last_row: r + 1 == table.rows.len(),
                over: false,
                part: false,
            };
            let styled = |base: Format| look.excel_cell(base, place, 1);
            // The first column holds the row's name, so the numbers start at the second.
            let value = |r: usize| {
                let row = table.numbers.get(r)?;
                row.get(column.checked_sub(1)?).copied().flatten()
            };
            if text.is_empty() {
                sheet.write_blank(at, c, &styled(formats.plain.clone()))?;
                continue;
            }
            let Some(n) = value(r) else {
                let base = formats.directed(text, formats.plain.clone().set_text_wrap());
                let base = match column {
                    0 => base,
                    _ if told.get(column) == Some(&true) => base,
                    _ => base.set_align(FormatAlign::Center),
                };
                sheet.write_string_with_format(at, c, formats.text(text), &styled(base))?;
                high = high.max(lines(text, widths.0[column]));
                continue;
            };
            let others = table
                .rows
                .iter()
                .enumerate()
                .filter(|(i, _)| value(*i).is_some());
            let most = others.filter_map(|(_, row)| row.get(column).map(|t| after(t)));
            let most: Vec<usize> = most.collect();
            let longest = most.iter().max().copied().unwrap_or(0);
            // A row that only counts ends where most of the numbers over it end.
            let own = match counts[r] {
                true => usual(most),
                false => after(text),
            };
            let missing = longest - own;
            let mut shown = number_format(text, n);
            // "_0" leaves the room of one digit, and "_." that of the point.
            if missing > 0 && !shown.contains('E') {
                let point = if own == 0 { "_." } else { "" };
                shown.push_str(point);
                shown.push_str(&"_0".repeat(missing - point.len() / 2));
            }
            // Room at the right, as part of the number: programs do not agree on how far a cell
            // is indented in a sheet that starts at the right.
            if look.numbers_centred() {
                shown.push_str("_0_0");
            }
            let base = formats
                .number
                .clone()
                .set_num_format(shown)
                .set_align(FormatAlign::Right);
            sheet.write_number_with_format(at, c, n, &styled(base))?;
        }
        sheet.set_row_height(at, (high * size * 1.35 + 5.0).min(HIGHEST))?;
    }
    if !table.note.is_empty() {
        at += 1;
        put_text(sheet, at, &table.note, &formats.note, formats, widths)?;
    }
    Ok(at)
}

/// A wide table alone on its sheet. Its headings and the names of its rows stay in sight, and stand
/// on every page.
fn put_wide(
    sheet: &mut Worksheet,
    table: &SimpleTable,
    formats: &Formats,
    rtl: bool,
) -> Result<(), XlsxError> {
    let widths = Widths::of(std::iter::once(table));
    // The title keeps to the first page.
    let page = ACROSS / PRINTED;
    let mut across = 1;
    while across + 2 < widths.0.len().min(9) && widths.room(across as u16 + 2) <= page {
        across += 1;
    }
    let own = Formats {
        rtl,
        across: across as u16,
        // R's own tables read from left to right in both languages.
        plain: match formats.rtl == rtl {
            true => formats.plain.clone(),
            false => formats.plain.clone().set_reading_direction(1),
        },
        number: formats.number.clone(),
        title: formats.title.clone(),
        note: formats.note.clone(),
        ..*formats
    };
    sheet.set_right_to_left(rtl);
    sheet.set_screen_gridlines(false);
    sheet.set_paper_size(9);
    sheet.set_landscape();
    sheet.set_print_scale((PRINTED * 100.0) as u16);
    for (c, width) in (0u16..).zip(&widths.0) {
        sheet.set_column_width(c, *width)?;
    }
    put_table(sheet, 0, table, &own, &widths)?;
    let titles = match table.title.is_empty() {
        true => 0,
        false => table.name().split('\n').count() + usize::from(table.term.is_some()),
    } as u32;
    let rows = titles + head_rows(table).len() as u32;
    sheet.set_freeze_panes(rows, 1)?;
    sheet.set_repeat_rows(titles, rows - 1)?;
    sheet.set_repeat_columns(0, 0)?;
    // A page ends before "Trust: Pearson Correlation" and not between it and its "Sig." and "N".
    let on = goes_on(table);
    if on.contains(&true) {
        let size = f64::from(formats.look.sizes().1);
        let high = |r: usize| {
            let name = table.rows[r].first().map_or("", String::as_str);
            lines(name, widths.0[0]) * size * 1.35 + 5.0
        };
        // The page between its margins, without the title and the headings.
        let room = 487.0 / PRINTED - f64::from(rows) * size * 3.0;
        let (mut breaks, mut used, mut r) = (vec![], 0.0, 0);
        while r < on.len() {
            let next = r + 1 + on[r + 1..].iter().take_while(|o| **o).count();
            let more: f64 = (r..next).map(high).sum();
            if used > 0.0 && used + more > room {
                breaks.push(rows + r as u32);
                used = 0.0;
            }
            (used, r) = (used + more, next);
        }
        if !breaks.is_empty() {
            sheet.set_page_breaks(&breaks)?;
        }
    }
    Ok(())
}

/// The height of an ordinary row in pixels.
const ROW: f64 = 20.0;

/// Puts a picture at row `at`, and returns the row under it.
fn put_plot(sheet: &mut Worksheet, at: u32, plot: &Plot, alt: &str) -> Result<u32, XlsxError> {
    let (width, height) = plot.fit(680.0, 680.0);
    let image = Image::new_from_buffer(&plot.png)?
        .set_scale_to_size(width, height, false)
        .set_alt_text(alt);
    sheet.insert_image(at, 0, &image)?;
    Ok(at + (height / ROW).ceil() as u32)
}

fn put_picture(
    sheet: &mut Worksheet,
    mut at: u32,
    picture: &Picture,
    formats: &Formats,
    widths: &Widths,
) -> Result<u32, XlsxError> {
    let Some(plot) = Plot::of(picture) else {
        return Ok(at);
    };
    for line in picture.title.split('\n') {
        put_text(sheet, at, line, &formats.title, formats, widths)?;
        at += 1;
    }
    at = put_plot(sheet, at, &plot, &picture.title)?;
    for text in &picture.reading {
        at += 1;
        put_text(sheet, at, text, &formats.note, formats, widths)?;
    }
    Ok(at)
}

/// Writes what a script showed, in its order, below row `at`, and returns the last row.
fn put_blocks<'a>(
    sheet: &mut Worksheet,
    mut at: u32,
    blocks: &'a [SimpleBlock],
    formats: &Formats,
    widths: &Widths,
    aside: &mut Aside<'a>,
) -> Result<u32, XlsxError> {
    let code = Format::new()
        .set_font_name("Courier New")
        .set_font_size(9)
        .set_align(FormatAlign::Left)
        .set_reading_direction(1);
    // R's own tables read from left to right in both languages.
    let left = Formats {
        rtl: false,
        number: formats.number.clone(),
        plain: formats.plain.clone().set_reading_direction(1),
        title: formats.title.clone(),
        note: formats.note.clone(),
        ..*formats
    };
    for block in blocks {
        at += 2;
        match block {
            SimpleBlock::Text { text, .. } => {
                put_text(sheet, at, text, &formats.plain, formats, widths)?;
            }
            SimpleBlock::Heading { text, .. } => {
                put_text(sheet, at, text, &formats.title, formats, widths)?;
            }
            SimpleBlock::Table(table) if table.own => {
                at = aside.put(sheet, at, table, true, formats, widths)?;
            }
            SimpleBlock::Code { text } => {
                for (n, line) in (0u32..).zip(text.split('\n')) {
                    at += u32::from(n > 0);
                    sheet.write_string_with_format(at, 0, cell_text(line), &code)?;
                }
            }
            SimpleBlock::Table(table) => {
                at = aside.put(sheet, at, table, false, &left, widths)?;
            }
            SimpleBlock::Source { text } => {
                put_text(
                    sheet,
                    at,
                    &text.replace('*', ""),
                    &left.plain,
                    &left,
                    widths,
                )?;
            }
            SimpleBlock::Bars(bars) => {
                let format = formats.directed(&bars.caption, formats.plain.clone());
                sheet.write_string_with_format(at, 0, formats.text(&bars.caption), &format)?;
                for bar in &bars.bars {
                    at += 1;
                    let format = formats.directed(&bar.name, formats.plain.clone());
                    sheet.write_string_with_format(at, 0, formats.text(&bar.name), &format)?;
                    sheet.write_number(at, 1, bar.value)?;
                }
            }
            SimpleBlock::Picture(picture) => {
                at = put_picture(sheet, at, picture, formats, widths)?;
            }
            SimpleBlock::Image { data, alt } => {
                if let Some(plot) = Plot::read(data) {
                    at = put_plot(sheet, at, &plot, alt)?;
                }
            }
        }
    }
    Ok(at)
}

/// The first sheet: each result with its answer, and a link to its own sheet. The name of a sheet
/// has room for 31 letters only.
fn put_contents(
    sheet: &mut Worksheet,
    name: &str,
    docs: &[SimpleDoc],
    rtl: bool,
    look: &Look,
) -> Result<(), XlsxError> {
    const WIDE: (f64, f64) = (72.0, 80.0);
    let (size, _) = look.sizes();
    let (ink, _) = look.inks();
    let shown = |text: &str| cell_text(&line_of(rtl, text));
    let mut plain = (Format::new().set_font_name(look.font()).set_font_size(size))
        .set_reading_direction(if rtl { 2 } else { 0 })
        .set_align(FormatAlign::Top)
        .set_text_wrap();
    if rtl {
        plain = plain.set_align(FormatAlign::Right);
    }
    let title = (plain.clone().set_bold()).set_font_color(excel_color(ink));
    let link = plain.clone().set_font_color(excel_color(ink));
    let link = link.set_underline(FormatUnderline::Single);
    sheet.set_name(name)?;
    sheet.set_right_to_left(rtl);
    sheet.set_screen_gridlines(false);
    sheet.set_paper_size(9);
    sheet.set_landscape();
    sheet.set_print_fit_to_pages(1, 0);
    sheet.set_column_width(0, WIDE.0)?;
    sheet.set_column_width(1, WIDE.1)?;
    sheet.write_string_with_format(0, 0, name, &title.clone().set_font_size(size + 4))?;
    sheet.set_row_height(0, f64::from(size + 4) * 1.45 + 2.0)?;
    for ((n, doc), at) in docs.iter().enumerate().zip(1u32..) {
        let to = format!(
            "internal:'{}'!A1",
            sheet_name(n, &doc.title).replace('\'', "''")
        );
        let own = shown(&format!("{}. {}", n + 1, doc.title));
        let link = directed(rtl, &doc.title, link.clone());
        sheet.write_url_with_options(at, 0, to.as_str(), own, "", Some(&link))?;
        let answer = doc.paragraphs.first().filter(|_| doc.answer);
        let answer = answer.map_or("", String::as_str);
        let plain = directed(rtl, answer, plain.clone());
        sheet.write_string_with_format(at, 1, shown(answer), &plain)?;
        let high = lines(&doc.title, WIDE.0).max(lines(answer, WIDE.1));
        sheet.set_row_height(at, (high * f64::from(size) * 1.45 + 6.0).min(HIGHEST))?;
    }
    Ok(())
}

pub fn workbook(docs: &[SimpleDoc], look: &Look) -> Result<Vec<u8>, XlsxError> {
    let mut book = Workbook::new();
    if let Some((name, rtl)) = contents(docs) {
        put_contents(book.add_worksheet(), name, docs, rtl, look)?;
    }
    for (index, doc) in docs.iter().enumerate() {
        let rtl = doc.locale.eq_ignore_ascii_case("ar");
        // Without it, Excel puts an English name before the Arabic text it stands beside.
        let (size, _) = look.sizes();
        let font = Format::new().set_font_name(look.font()).set_font_size(size);
        let mut plain = font.clone().set_reading_direction(if rtl { 2 } else { 0 });
        // R writes from the left, and a sheet that starts at the right would cut its long lines off.
        let from_right = rtl
            && !doc
                .blocks
                .iter()
                .any(|b| matches!(b, SimpleBlock::Code { .. }));
        if rtl {
            plain = plain.set_align(FormatAlign::Right);
        }
        let (ink, small) = look.inks();
        let title = plain.clone().set_bold().set_font_color(excel_color(ink));
        let heading = title.clone().set_font_size(size + 4);
        let blocks = doc.blocks.iter().filter_map(|b| match b {
            SimpleBlock::Table(t) => Some(t),
            _ => None,
        });
        let widths = Widths::of(doc.tables.iter().chain(blocks).filter(|t| !is_wide(t)));
        let mut aside = Aside {
            result: index,
            tables: vec![],
        };
        let formats = Formats {
            look,
            rtl,
            across: (widths.0.len() as u16).clamp(2, 8) - 1,
            number: font,
            note: plain
                .clone()
                .set_font_size(look.note_size())
                .set_font_color(excel_color(small)),
            plain,
            title,
        };

        let sheet = book.add_worksheet();
        sheet.set_name(sheet_name(index, &doc.title))?;
        sheet.set_right_to_left(from_right);
        // The tables have lines of their own. On paper, no column is cut off.
        sheet.set_screen_gridlines(false);
        sheet.set_paper_size(9);
        sheet.set_print_fit_to_pages(1, 0);
        if widths.0.iter().sum::<f64>() > 120.0 {
            sheet.set_landscape();
        }
        for (c, width) in (0u16..).zip(&widths.0) {
            sheet.set_column_width(c, *width)?;
        }

        let mut at = 0;
        put_text(sheet, at, &doc.title, &heading, &formats, &widths)?;
        for (n, text) in doc.paragraphs.iter().enumerate() {
            at += 1;
            let strong = formats.plain.clone().set_bold();
            let format = if n == 0 && doc.answer {
                &strong
            } else {
                &formats.plain
            };
            put_text(sheet, at, text, format, &formats, &widths)?;
        }
        for picture in &doc.pictures {
            at += 2;
            at = put_picture(sheet, at, picture, &formats, &widths)?;
        }
        for table in &doc.tables {
            at += 2;
            at = aside.put(sheet, at, table, true, &formats, &widths)?;
        }
        at = put_blocks(sheet, at, &doc.blocks, &formats, &widths, &mut aside)?;
        at += 1;
        for text in &doc.footnotes {
            at += 1;
            put_text(sheet, at, text, &formats.note, &formats, &widths)?;
        }
        for (n, (table, own)) in aside.tables.iter().enumerate() {
            let sheet = book.add_worksheet();
            sheet.set_name(aside.name(n))?;
            put_wide(sheet, table, &formats, rtl && *own)?;
        }
    }
    book.save_to_buffer()
}

#[cfg(test)]
mod tests {
    use super::number_format;

    #[test]
    fn a_number_looks_in_excel_as_it_does_on_the_screen() {
        for (text, value, format) in [
            ("1.250", 1.25, "0.000"),
            ("-.05", -0.05, ".00"),
            ("0.000", -0.00002, "0.000;0.000"),
            ("12", 12.0, "0"),
            ("< .001", 0.0002, "\"< .001\""),
            ("40.0%", 40.0, "0.0\"%\""),
            (".283ᵃ", 0.283, ".000\"ᵃ\""),
            ("1.234E-005", 1.234e-5, "0.0E+00"),
        ] {
            assert_eq!(number_format(text, value), format, "{text}");
        }
    }
}
