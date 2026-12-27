//! What a file holds and a table of numbers and words cannot: the zeros of the code 007, the last digits of
//! a long number, the time beside a date, the answers that SPSS declares as missing. The app keeps what it
//! can (`Reading::as_written`) and says the rest in `Noticed::changes`, so that nothing changes without a word.

use crate::dataset::{Length, Region};
use crate::table_file::Table;
use calamine::Data;
use serde::Serialize;
use std::collections::BTreeMap;

/// Something that is read in another way than it stands in the file.
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum What {
    /// Codes such as 007 stay words, because a number would lose their zeros or their last digits.
    Codes,
    /// Some cells begin with a zero, such as 05, and count as the number 5.
    Zeros,
    /// Some numbers have more digits than a number can hold, so their last digits changed.
    Digits,
    /// Excel wrote 2.98E+13 for a long number, so its last digits are not in the file.
    Shortened,
    /// A word such as "NA" counts as an empty cell.
    Empty,
    /// Excel holds a length of time, which is read as a number of days.
    Days,
    /// Of cells that were merged only the first has the value.
    Merged,
    /// Codes that an SPSS file declares as missing count as empty cells.
    Missing,
    /// Two codes of an SPSS file have the same name, so the code stands beside it.
    SameName,
    /// Names of answers such as 1.5, which the app shows as numbers.
    Decimals,
    /// Text of an SPSS file that holds only numbers is read as numbers.
    Numbers,
}

/// One column in which it happened.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Change {
    pub what: What,
    pub column: String,
    pub example: String,
    pub cells: usize,
}

/// A number holds so many digits, whatever they are.
const SAFE_DIGITS: usize = 15;
/// Among shorter cells "05" is only a way to write 5.
const CODE_LETTERS: usize = 3;

fn is_digits(cell: &str) -> bool {
    !cell.is_empty()
        && cell
            .chars()
            .all(|c| c.is_ascii_digit() || is_arabic_digit(c))
}

fn is_arabic_digit(c: char) -> bool {
    matches!(c, '٠'..='٩' | '۰'..='۹')
}

fn begins_with_zero(cell: &str) -> bool {
    cell.starts_with(['0', '٠', '۰'])
}

/// "1E2" names a group or a room. A program that shortens a number writes a sign: 1E+02.
fn looks_shortened(cell: &str) -> bool {
    let digits = |part: &str| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit());
    cell.split_once(['E', 'e'])
        .is_some_and(|(a, b)| digits(a) && digits(b))
}

/// Whether the number has other digits than the cell. Zeros before them do not count.
fn loses_digits(cell: &str, number: f64) -> bool {
    if cell.chars().count() <= SAFE_DIGITS {
        return false;
    }
    let plain: String = crate::responses::latin_digits(cell);
    let plain = plain.trim_start_matches('0');
    format!("{number}") != plain && !plain.is_empty()
}

/// What numbers would do to a column whose filled cells are all numbers.
pub(crate) struct Digits {
    /// Its cells are codes and not amounts, so it stays a column of words.
    pub codes: bool,
    pub changes: Vec<(What, String, usize)>,
}

/// `cells` and the number that each of them is read as. `keep`: codes stay codes. Earlier versions made
/// numbers of them.
pub(crate) fn digits(cells: &[String], numbers: &[Option<f64>], keep: bool) -> Digits {
    let filled = || {
        let pairs = cells.iter().zip(numbers);
        pairs.filter_map(|(c, n)| Some((c.as_str(), (*n)?)))
    };
    let count = |what: What, is: &dyn Fn(&str, f64) -> bool| {
        let mut found = filled().filter(|(c, n)| is(c, *n));
        let first = found.next()?.0.to_string();
        Some((what, first, 1 + found.count()))
    };
    let by_excel = count(What::Shortened, &|c, _| is_cut_by_excel(c));
    let whole = filled().all(|(c, _)| is_digits(c) || looks_shortened(c));
    if !whole {
        return Digits {
            codes: false,
            changes: by_excel.into_iter().collect(),
        };
    }
    let longest = filled().map(|(c, _)| c.chars().count()).max();
    let long_enough = longest.is_some_and(|l| l >= CODE_LETTERS);
    let has_zero = |c: &str| begins_with_zero(c) && c.chars().count() > 1;
    let is_code =
        |c: &str, n: f64| (long_enough && has_zero(c)) || looks_shortened(c) || loses_digits(c, n);
    let (mut all, mut like_codes, mut even, mut length) = (0, 0, true, None);
    for (cell, number) in filled() {
        let letters = cell.chars().count();
        all += 1;
        like_codes += usize::from(is_code(cell, number));
        even &= *length.get_or_insert(letters) == letters;
    }
    if keep && like_codes > 0 && (even || like_codes * 2 >= all) {
        let example = filled().find(|(c, n)| is_code(c, *n));
        let example = example.map(|(c, _)| c.to_string()).unwrap_or_default();
        return Digits {
            codes: true,
            changes: vec![(What::Codes, example, all)],
        };
    }
    let zeros = count(What::Zeros, &|c, _| has_zero(c));
    let digits = count(What::Digits, &loses_digits);
    Digits {
        codes: false,
        changes: zeros.into_iter().chain(digits).collect(),
    }
}

/// 2.98E+13: at most six digits of a longer number. Excel writes numbers of less than eleven digits in full.
fn is_cut_by_excel(cell: &str) -> bool {
    let Some((digits, power)) = cell.split_once("E+") else {
        return false;
    };
    let digits = digits.trim_start_matches('-').replace('.', "");
    (1..=6).contains(&digits.len())
        && digits.bytes().all(|b| b.is_ascii_digit())
        && power.parse::<usize>().is_ok_and(|p| p >= 10)
}

/// Words that count as an empty cell, such as "NA".
pub(crate) fn words_for_empty(
    cells: &[String],
    is_empty: impl Fn(&str) -> bool,
) -> Option<(What, String, usize)> {
    let mut found = cells.iter().filter(|c| c.len() > 1 && is_empty(c));
    let first = found.next()?.clone();
    Some((What::Empty, first, 1 + found.count()))
}

/// The places of the people whose cells were merged with the one above or beside them, by column.
pub(crate) fn merged(regions: &[Region], first_column: usize, table: &Table) -> Vec<Change> {
    let mut found: BTreeMap<usize, (String, usize)> = BTreeMap::new();
    for [top, left, bottom, right] in regions {
        let place = |row: u32| table.rows.partition_point(|(n, _)| *n <= row as usize);
        // A damaged file can name the last cell first.
        let people = place(bottom.saturating_add(1)).saturating_sub(place(*top));
        let Some(column) = (*left as usize).checked_sub(first_column) else {
            continue;
        };
        // The first cell has the value, unless it stands above the people.
        let begins = place(top.saturating_add(1)) - place(*top);
        let empty = people * (right.saturating_sub(*left) as usize + 1);
        let empty = empty.saturating_sub(begins);
        if empty > 0 {
            let cells = |row: u32, column: u32| format!("{}{}", letters(column), row + 1);
            let example = format!("{}:{}", cells(*top, *left), cells(*bottom, *right));
            found.entry(column).or_insert((example, 0)).1 += empty;
        }
    }
    let about = |(column, (example, cells))| Change {
        what: What::Merged,
        column: table.name_of(column),
        example,
        cells,
    };
    found.into_iter().map(about).collect()
}

/// How a spreadsheet calls a column: 0 is A, 26 is AA.
fn letters(column: u32) -> String {
    let last = char::from(b'A' + (column % 26) as u8);
    match column / 26 {
        0 => last.to_string(),
        before => format!("{}{last}", letters(before - 1)),
    }
}

/// The columns of the people that hold lengths of time.
pub(crate) fn lengths(lengths: &[Length], table: &Table) -> Vec<Change> {
    let mut found: BTreeMap<usize, (String, usize)> = BTreeMap::new();
    for (row, column, days) in lengths {
        if table.rows.binary_search_by_key(row, |(n, _)| *n).is_ok() {
            let seconds = (days * 86_400.0).round() as i64;
            let example = || crate::spss_file::clock(seconds.saturating_mul(1_000_000));
            found.entry(*column).or_insert_with(|| (example(), 0)).1 += 1;
        }
    }
    let about = |(column, (example, cells))| Change {
        what: What::Days,
        column: table.name_of(column),
        example,
        cells,
    };
    found.into_iter().map(about).collect()
}

/// The time of the day, or the length of time, that an OpenDocument file writes as PT10H30M00S.
fn clock(iso: &str) -> Option<String> {
    let (hours, rest) = iso.strip_prefix("PT")?.split_once('H')?;
    let (minutes, rest) = rest.split_once('M')?;
    let seconds = rest.strip_suffix('S')?.split(['.', ',']).next()?;
    let number = |text: &str| text.parse::<u32>().ok();
    let (h, m, s) = (number(hours)?, number(minutes)?, number(seconds)?);
    Some(format!("{h:02}:{m:02}:{s:02}"))
}

/// 2024-03-01T10:30:15 as a person writes it. At midnight only the day is left.
fn moment(iso: &str) -> Option<String> {
    let (day, time) = iso.split_once('T')?;
    let time = time.split(['.', ',', 'Z', '+']).next()?;
    let time = if time.len() == 5 {
        format!("{time}:00")
    } else {
        time.to_string()
    };
    let fits = time.len() == 8 && time.split(':').all(|p| p.parse::<u8>().is_ok());
    fits.then(|| match time.as_str() {
        "00:00:00" => day.to_string(),
        _ => format!("{day} {time}"),
    })
}

/// The text of a cell that holds a day or a time, with everything that the file says. `None` for the others.
pub(crate) fn time_text(cell: &Data) -> Option<String> {
    match cell {
        Data::DateTime(_) => Some(crate::dataset::cell_text_with_time(cell)),
        Data::DateTimeIso(iso) => moment(iso),
        Data::DurationIso(iso) => clock(iso),
        _ => None,
    }
}
