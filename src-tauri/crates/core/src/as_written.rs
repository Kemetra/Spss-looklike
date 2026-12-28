//! What a file holds and a table of numbers and words cannot: the zeros of the code 007, the last digits of
//! a long number, the time beside a date, the answers that SPSS declares as missing. The app keeps what it
//! can (`Reading::as_written`) and says the rest in `DatasetSummary::changes`, so that nothing changes without a
//! word.

use crate::dataset::{cell_text, cell_text_with_time, Odd, Region};
use crate::table_file::Table;
use calamine::Data;
use chrono::NaiveDate;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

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
    /// Text that holds only numbers is read as numbers: text of an SPSS file, and 1E2.
    Numbers,
    /// Two codes with one name are one answer, as earlier versions read them.
    OneAnswer,
    /// Two numbers with one name, as earlier versions read them: two answers that nobody can tell apart.
    OneName,
    /// Days and times as earlier versions read them, such as a day without the time beside it.
    OldTimes,
}

/// One column in which it happened.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Change {
    pub what: What,
    pub column: String,
    pub example: String,
    pub cells: usize,
}

/// A number holds 15 digits, whatever they are.
const SAFE_BELOW: f64 = 1e15;
/// Among shorter cells "05" is only a way to write 5.
const CODE_LETTERS: usize = 3;

fn is_digit(c: char) -> bool {
    matches!(c, '0'..='9' | '٠'..='٩' | '۰'..='۹')
}

fn is_digits(cell: &str) -> bool {
    !cell.is_empty() && cell.chars().all(is_digit)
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

/// The telephone number +201001234567. A number has no plus.
fn is_phone(cell: &str) -> bool {
    const LETTERS: usize = 7;
    let rest = cell.strip_prefix('+').filter(|rest| is_digits(rest));
    rest.is_some_and(|rest| rest.chars().count() >= LETTERS)
}

/// 05, and also -05 and 05.5. A number shows no such zero.
fn has_zero(cell: &str) -> bool {
    let plain = cell.trim_start_matches(['-', '+', '\u{2212}']);
    begins_with_zero(plain) && plain.chars().nth(1).is_some_and(is_digit)
}

/// Whether the number has other digits before the point than the cell. Zeros before them do not count.
fn loses_digits(cell: &str, number: f64) -> bool {
    if number.abs() < SAFE_BELOW || cell.contains(['E', 'e']) {
        return false;
    }
    let plain = crate::responses::latin_digits(cell);
    let plain: String = plain.chars().filter(char::is_ascii_digit).collect();
    let now = format!("{}", number.abs().trunc());
    !plain.trim_start_matches('0').starts_with(&now)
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
    let as_it_stands = |(c, n): (&str, f64)| {
        let shortened = is_shortened(c) || looks_shortened(c);
        !(shortened || has_zero(c) || is_phone(c) || loses_digits(c, n))
    };
    // Nearly every column, and a large file has millions of cells.
    if filled().all(as_it_stands) {
        return Digits {
            codes: false,
            changes: vec![],
        };
    }
    let shortened = count(What::Shortened, &|c, _| is_shortened(c));
    let plain = || filled().filter(|(c, _)| is_digits(c));
    let longest = plain().map(|(c, _)| c.chars().count()).max();
    let long_enough = longest.is_some_and(|l| l >= CODE_LETTERS);
    let is_code = |c: &str, n: f64| {
        let of_digits = is_digits(c) && ((long_enough && has_zero(c)) || loses_digits(c, n));
        of_digits || looks_shortened(c) || is_phone(c)
    };
    let (mut all, mut like_codes, mut even, mut length) = (0, 0, true, None);
    // An answer that is no code, such as -99 for "no answer".
    let mut others = BTreeSet::new();
    for (cell, number) in filled() {
        all += 1;
        like_codes += usize::from(is_code(cell, number));
        if is_digits(cell) {
            let letters = cell.chars().count();
            even &= *length.get_or_insert(letters) == letters;
        } else if !is_code(cell, number) {
            others.insert(cell);
        }
    }
    let one_negative = || others.len() <= 1 && others.iter().all(|c| c.starts_with('-'));
    let measured = || filled().any(|(_, n)| n.fract() != 0.0);
    let codes = keep
        && like_codes > 0
        && (like_codes * 2 >= all || (even && one_negative()))
        && !measured();
    let mut changes: Vec<_> = shortened.into_iter().collect();
    if codes {
        let example = filled().find(|(c, n)| is_code(c, *n));
        let example = example.map(|(c, _)| c.to_string()).unwrap_or_default();
        changes.insert(0, (What::Codes, example, all));
    } else {
        changes.extend(count(What::Zeros, &|c, _| has_zero(c)));
        changes.extend(count(What::Digits, &loses_digits));
        if let Some((cell, number)) = filled().find(|(c, _)| looks_shortened(c)) {
            let cells = filled().filter(|(c, _)| looks_shortened(c)).count();
            changes.push((What::Numbers, format!("{cell} = {number}"), cells));
        }
    }
    Digits { codes, changes }
}

/// Digits that every program writes when a number has them.
const ALL_DIGITS: usize = 15;

/// 2.98E+13: at most six digits of a longer number. Excel writes numbers of less than eleven digits in full.
/// LibreOffice, R and others write fifteen digits or more, and shorten only a number that is longer still.
fn is_shortened(cell: &str) -> bool {
    let by_excel = cell.contains("E+");
    let Some((digits, power)) = cell.split_once("E+").or_else(|| cell.split_once("e+")) else {
        return false;
    };
    let digits = digits.trim_start_matches('-').replace('.', "");
    let Some(power) = power.parse::<usize>().ok().filter(|_| is_digits(&digits)) else {
        return false;
    };
    let is_longer = power >= digits.len() || cell.parse::<f64>().is_ok_and(|n| n.abs() >= INEXACT);
    (digits.len() >= ALL_DIGITS && is_longer) || (by_excel && power >= 10 && digits.len() <= 6)
}

/// From this whole number on, 2 to the power of 53, the next one can have the same digits here.
const INEXACT: f64 = 9_007_199_254_740_992.0;

/// Whether a number has more than 15 digits, and not only zeros after the fourteenth.
fn is_long(number: f64) -> bool {
    number.abs() >= SAFE_BELOW && digits_of(number) >= ALL_DIGITS
}

/// The digits of a number without the zeros at the end.
fn digits_of(number: f64) -> usize {
    let written = format!("{:e}", number.abs());
    let digits = written.split('e').next().unwrap_or_default();
    digits.len() - usize::from(digits.contains('.'))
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

/// Something about a column of the table: its place, what is read in another way, an example, and the cells.
pub(crate) type Noted = (usize, What, String, usize);

/// The places of the people whose cells were merged with the one above or beside them, by column. In a table
/// that was turned round, `turned` has the column that each row of the file became.
pub(crate) fn merged(
    regions: &[Region],
    first_column: usize,
    turned: Option<&BTreeMap<usize, usize>>,
    table: &Table,
) -> Vec<Noted> {
    let width = table.rows.iter().map(|(_, r)| r.len()).max().unwrap_or(0);
    let mut found: BTreeMap<usize, (String, usize)> = BTreeMap::new();
    let place = |row: u32| table.rows.partition_point(|(n, _)| *n <= row as usize);
    for [top, left, bottom, right] in regions {
        // The people and the columns that the region covers. A damaged file can name the last cell first.
        let (first, last, columns) = match turned {
            None => {
                let columns = *left as usize..*right as usize + 1;
                let from = columns.start.checked_sub(first_column);
                let end = columns.end.saturating_sub(first_column);
                (top, bottom, from.map(|from| from..end.min(width)))
            }
            Some(turned) => {
                let rows = *top as usize + 1..(*bottom as usize + 2).max(*top as usize + 1);
                let mut columns = turned.range(rows).map(|(_, column)| *column);
                let from = columns.next();
                let last = columns.next_back().or(from).unwrap_or_default();
                (left, right, from.map(|from| from..last + 1))
            }
        };
        let Some(columns) = columns.filter(|c| !c.is_empty()) else {
            continue;
        };
        let (above, end) = (place(*first), place(last.saturating_add(1)));
        // The first cell has the value, unless it stands above the people.
        let value = place(first.saturating_add(1)) > above;
        let is_empty =
            |row: &(usize, Vec<String>)| row.1.get(columns.start).is_none_or(String::is_empty);
        if value && is_empty(&table.rows[above]) {
            continue;
        }
        let empty = end.saturating_sub(above) * columns.len();
        let empty = empty.saturating_sub(usize::from(value));
        if empty > 0 {
            let cells = |row: u32, column: u32| format!("{}{}", letters(column), row + 1);
            let example = format!("{}:{}", cells(*top, *left), cells(*bottom, *right));
            found.entry(columns.start).or_insert((example, 0)).1 += empty;
        }
    }
    let about = |(column, (example, cells))| (column, What::Merged, example, cells);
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

/// What is read in another way of a cell that Excel holds as a number.
pub(crate) fn odd(cell: &Data, whole_times: bool) -> Option<(What, f64)> {
    match cell {
        Data::DateTime(d) if !d.is_datetime() => Some((What::Days, d.as_f64())),
        Data::DateTime(d) => {
            let left = !whole_times && time_text(cell)? != cell_text(cell);
            left.then(|| (What::OldTimes, d.as_f64()))
        }
        Data::Float(number) => is_long(*number).then_some((What::Digits, *number)),
        _ => None,
    }
}

/// These cells by the columns of the people.
pub(crate) fn odd_cells(cells: &[Odd], table: &Table) -> Vec<Noted> {
    let mut found: BTreeMap<(usize, What), (String, usize)> = BTreeMap::new();
    let person = |row: &usize| table.rows.binary_search_by_key(row, |(n, _)| *n).ok();
    // Excel holds 15 digits of a number and writes zeros for the others. Where one person's number has a sixteenth
    // digit, another program wrote the column, and a zero at the end is a digit like the others.
    let is_exact = |what: &What, n: f64| *what == What::Digits && n.abs() < INEXACT;
    let whole = cells.iter().filter(|(row, _, what, n)| {
        let is_whole = n.fract() == 0.0 && digits_of(*n) > ALL_DIGITS;
        is_exact(what, *n) && is_whole && person(row).is_some()
    });
    let whole: BTreeSet<usize> = whole.map(|(_, column, ..)| *column).collect();
    for (row, column, what, number) in cells {
        if is_exact(what, *number) && whole.contains(column) {
            continue;
        }
        if let Some(at) = person(row) {
            let example = || match what {
                What::Days => {
                    let seconds = (number * 86_400.0).round() as i64;
                    crate::spss_file::clock(seconds.saturating_mul(1_000_000))
                }
                _ => table.rows[at].1.get(*column).cloned().unwrap_or_default(),
            };
            let entry = found.entry((*column, *what));
            entry.or_insert_with(|| (example(), 0)).1 += 1;
        }
    }
    let about = |((column, what), (example, cells))| (column, what, example, cells);
    found.into_iter().map(about).collect()
}

/// The time of the day, or the length of time, that an OpenDocument file writes as PT10H30M00.5S.
fn clock(iso: &str) -> Option<String> {
    let (sign, iso) = match iso.strip_prefix('-') {
        Some(rest) => (-1, rest),
        None => (1, iso),
    };
    let (hours, rest) = iso.strip_prefix("PT")?.split_once('H')?;
    let (minutes, rest) = rest.split_once('M')?;
    let seconds = rest.strip_suffix('S')?.replace(',', ".");
    let number = |text: &str| text.parse::<u32>().ok().map(i64::from);
    let (h, m, s) = (
        number(hours)?,
        number(minutes)?,
        seconds.parse::<f64>().ok()?,
    );
    // Excel holds thousandths of a second, and all kinds of files say the same here.
    let parts = (0.0..=60.0)
        .contains(&s)
        .then(|| (s * 1000.0).round() as i64)?;
    let micros = ((h * 60 + m) * 60_000 + parts) * 1000;
    Some(crate::spss_file::clock(sign * micros))
}

/// 2024-03-01T10:30:15 as a person writes it. At midnight only the day is left. LibreOffice writes many a midnight
/// as 23:59:59.999999 of the day before.
fn moment(iso: &str) -> Option<String> {
    let (day, time) = iso.split_once('T')?;
    let time = time.split(['Z', '+']).next()?;
    let (hours, rest) = time.split_once(':')?;
    let (minutes, seconds) = rest.split_once(':').unwrap_or((rest, "0"));
    match clock(&format!("PT{hours}H{minutes}M{seconds}S"))?.as_str() {
        "00:00:00" => Some(day.to_string()),
        "24:00:00" => Some(day.parse::<NaiveDate>().ok()?.succ_opt()?.to_string()),
        time => Some(format!("{day} {time}")),
    }
}

/// The text of a cell that holds a day or a time, with everything that the file says. `None` for the others.
pub(crate) fn time_text(cell: &Data) -> Option<String> {
    match cell {
        Data::DateTime(d) => Some(match d.to_ymd_hms_milli() {
            (.., 0) => cell_text_with_time(cell),
            _ if !d.is_datetime() => cell_text(cell),
            (year, month, day, h, m, s, milli) => {
                let time = format!("{h:02}:{m:02}:{s:02}.{milli:03}");
                let time = time.trim_end_matches('0');
                match d.as_f64() < 1.0 {
                    true => time.to_string(),
                    false => format!("{year:04}-{month:02}-{day:02} {time}"),
                }
            }
        }),
        Data::DateTimeIso(iso) => moment(iso),
        Data::DurationIso(iso) => clock(iso),
        _ => None,
    }
}
