//! Collects the responses of an open questionnaire: each new export is compared with the file of all
//! responses, and what is new goes to its end. The answers are only ever in the person's own files.
//! The rules are in `docs/plans/2026-12-25-responses.md`.

use crate::dataset::{extension, file_name, read_cells, read_limited, Cells, Times};
use crate::error::{CoreError, CoreResult};
use crate::security::sha256_bytes;
use chrono::{DateTime, NaiveDate, NaiveDateTime};
use rust_xlsxwriter::{Format, Workbook, XlsxError};
use serde::{Deserialize, Serialize};
use std::cmp::Reverse;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;

/// Answers that two rows of one moment share when they are one response that was edited.
const ALIKE: f64 = 0.6;
/// The same for rows of different moments.
const VERY_ALIKE: f64 = 0.8;
/// An export with this share of the earlier responses is taken to hold all that still exist.
const WHOLE: f64 = 0.8;
/// Fewer responses than this say nothing about whether an export is whole.
const FEW: usize = 5;
/// Shorter questionnaires are easily answered alike by two people.
const ANSWERS_TO_KNOW: usize = 5;
/// Above this many comparisons of cells, edited responses are not looked for by likeness.
const MOST_WORK: usize = 200_000_000;
const MOST_LISTED: usize = 30;
const MOST_EXAMPLES: usize = 5;
const MOST_GROUPS: usize = 12;
/// Clocks differ by quarter hours, and by a little more than a day at most.
const QUARTER: i64 = 15 * 60;
const MOST_SHIFT: i64 = 26 * 60 * 60;

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Person {
    /// The column with e-mail addresses, when there is one.
    Auto,
    Nobody,
    Column {
        name: String,
    },
    /// Two rows with the same answers are one person.
    Answers,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Keep {
    First,
    Last,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Edited {
    Old,
    New,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Addition {
    /// The file of all responses.
    pub path: String,
    /// Whether this export starts that file.
    pub start: bool,
    pub file: String,
    pub sheet: Option<String>,
    pub person: Person,
    pub keep: Keep,
    pub edited: Edited,
}

/// The files that the person saw before agreeing.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Look {
    /// `None` when the file of all responses is only being started.
    pub base: Option<String>,
    pub file: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EditedCell {
    pub row: usize,
    pub column: String,
    pub before: String,
    pub after: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Renamed {
    pub from: String,
    pub to: String,
}

/// What an export brings. Rows are counted as the spreadsheet counts them.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Added {
    pub look: Look,
    pub file_name: String,
    pub sheet: Option<String>,
    pub sheets: Vec<String>,
    pub file_rows: usize,
    pub before: usize,
    pub after: usize,
    /// Responses of the export that were in the file already, the edited ones among them.
    pub known: usize,
    /// Rows of the export that say the same as another one of the same moment.
    pub repeated: usize,
    pub edited: usize,
    pub edited_cells: Vec<EditedCell>,
    /// Responses that are no longer in an export that should have them.
    pub gone: usize,
    pub gone_rows: Vec<usize>,
    /// Other responses of a person whose response is kept.
    pub same_person: usize,
    /// Rows with exactly the answers of an earlier one that both stay.
    pub twins: usize,
    pub time_column: Option<String>,
    /// How far the clock of the export was from that of the file.
    pub clock_minutes: i64,
    pub person_column: Option<String>,
    pub person_columns: Vec<String>,
    pub columns_added: Vec<String>,
    pub columns_missing: Vec<String>,
    pub columns_renamed: Vec<Renamed>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Followed {
    /// The file of all responses as it is now.
    pub sha256: String,
    pub added: Added,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Counted {
    pub text: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub file_name: String,
    pub sha256: String,
    pub rows: usize,
    /// People who left more than half of the questions empty.
    pub half_empty: usize,
    /// Each day with responses, as `2026-12-25`, oldest first.
    pub days: Vec<Counted>,
    pub group_columns: Vec<String>,
    /// The answers of the chosen column, the most frequent first. Empty text: no answer.
    pub groups: Vec<Counted>,
}

pub(crate) struct Table {
    file_name: String,
    sha256: String,
    pub(crate) sheet: Option<String>,
    pub(crate) sheets: Vec<String>,
    pub(crate) names: Vec<String>,
    /// Every row is as long as `names`.
    pub(crate) rows: Vec<Vec<String>>,
    pub(crate) numbers: Vec<usize>,
}

/// One spacing for texts that come from different kinds of files.
pub(crate) fn tidy(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub(crate) fn read_table(path: &Path, sheet: Option<&str>) -> CoreResult<Table> {
    Ok(look_at_table(path, sheet, false)?.0)
}

/// What a cell cannot say by itself when a table is read.
pub(crate) struct Silent {
    /// Rows and columns of formulas that no program calculated, or that failed.
    pub(crate) no_result: Vec<(usize, String)>,
    /// Rows where merged cells begin. Only the first cell of them has the value.
    pub(crate) merged: Vec<usize>,
}

/// `looking`: also for formulas without a result, which takes as long as reading the values.
pub(crate) fn look_at_table(
    path: &Path,
    sheet: Option<&str>,
    looking: bool,
) -> CoreResult<(Table, Silent)> {
    let bytes = read_limited(path)?;
    let Cells {
        mut grid,
        sheet,
        sheets,
        no_result,
        merged,
        ..
    } = read_cells(
        &extension(path),
        &bytes,
        sheet,
        None,
        false,
        looking,
        Times::WithTime,
    )?;
    // What an Excel file cannot hold is dropped now, or the same answer would look different later.
    for (_, row) in &mut grid {
        for cell in row {
            *cell = crate::export_xlsx::cell_text(cell).trim().to_string();
        }
    }
    grid.retain(|(_, row)| row.iter().any(|c| !c.is_empty()));
    if grid.len() < 2 {
        return Err(CoreError::data("file_empty", ""));
    }
    let (_, header) = grid.remove(0);
    let width = grid
        .iter()
        .map(|(_, r)| r.len())
        .max()
        .unwrap_or(0)
        .max(header.len());
    let (mut names, mut places, mut used) = (vec![], vec![], HashSet::new());
    for i in 0..width {
        let heading = header.get(i).map(|h| tidy(h)).unwrap_or_default();
        let empty = |(_, r): &(usize, Vec<String>)| r.get(i).is_none_or(|c| c.is_empty());
        if heading.is_empty() && grid.iter().all(empty) {
            continue;
        }
        // The same names as in Analyse my data.
        let base = match heading.is_empty() {
            true => format!("({})", i + 1),
            false => heading,
        };
        let mut name = base.clone();
        let mut copy = 2;
        while !used.insert(name.clone()) {
            name = format!("{base} ({copy})");
            copy += 1;
        }
        names.push(name);
        places.push(i);
    }
    let first = grid[0].0;
    let silent = Silent {
        no_result: (no_result.iter())
            .filter(|c| c.row >= first)
            .filter_map(|c| {
                let at = places.iter().position(|p| *p == c.column)?;
                Some((c.row, names[at].clone()))
            })
            .collect(),
        merged: (merged.iter())
            .filter(|[_, _, last, _]| *last as usize + 1 >= first)
            .map(|[top, ..]| *top as usize + 1)
            .collect(),
    };
    let (numbers, rows) = grid
        .into_iter()
        .map(|(number, row)| {
            let cells = places.iter().map(|i| row.get(*i).cloned());
            (number, cells.map(Option::unwrap_or_default).collect())
        })
        .unzip();
    let table = Table {
        file_name: file_name(path),
        sha256: sha256_bytes(&bytes),
        sheet,
        sheets,
        names,
        rows,
        numbers,
    };
    Ok((table, silent))
}

/// The file of all responses. Writing would lose other sheets, so there must be none.
pub(crate) fn read_base(path: &Path) -> CoreResult<Table> {
    let table = read_table(path, None)?;
    if table.sheets.len() > 1 {
        return Err(CoreError::data("responses_other_sheets", ""));
    }
    Ok(table)
}

// Times

pub(crate) fn latin_digits(text: &str) -> String {
    text.chars()
        .filter(|c| {
            !matches!(c, '\u{200e}' | '\u{200f}' | '\u{061c}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
        .map(|c| match c {
            '٠'..='٩' => char::from(b'0' + (c as u32 - '٠' as u32) as u8),
            '۰'..='۹' => char::from(b'0' + (c as u32 - '۰' as u32) as u8),
            other => other,
        })
        .collect()
}

/// A date as it is written, with the seconds since midnight when it has a time.
#[derive(Clone, Copy)]
struct Written {
    parts: [u32; 3],
    /// Whether the year comes last, so that day and month cannot be told apart.
    year_last: bool,
    seconds: Option<i64>,
}

fn read_written(text: &str) -> Option<Written> {
    let text = latin_digits(text).to_lowercase().replace([',', '،'], " ");
    let numbers = |token: &str, signs: &[char]| -> Option<Vec<u32>> {
        token.split(signs).map(|n| n.parse().ok()).collect()
    };
    // 2026-12-25T13:02:03
    let bytes = text.as_bytes();
    let text = match text.find('t') {
        Some(at) if at > 0 && bytes[at - 1].is_ascii_digit() => text.replacen('t', " ", 1),
        _ => text.clone(),
    };
    let mut tokens = text.split_whitespace();
    let date = numbers(tokens.next()?, &['/', '-', '.'])?;
    let [a, b, c] = date[..] else { return None };
    let year_last = c >= 1000;
    if !year_last && a < 1000 {
        return None;
    }
    let mut seconds = None;
    for token in tokens {
        let clock = token.trim_end_matches(|c: char| !c.is_ascii_digit());
        if seconds.is_none()
            && clock.contains(':')
            && clock.starts_with(|c: char| c.is_ascii_digit())
        {
            let clock_only = clock.split(['.', '+']).next()?;
            let time = numbers(clock_only, &[':'])?;
            let (h, m, s) = match time[..] {
                [h, m] => (h, m, 0),
                [h, m, s] => (h, m, s),
                _ => return None,
            };
            if h > 23 || m > 59 || s > 60 {
                return None;
            }
            seconds = Some(i64::from(h * 3600 + m * 60 + s));
        }
        // The half of the day stands after the time or is joined to it.
        let half = token.trim_start_matches(|c: char| c.is_ascii_digit() || c == ':');
        seconds = seconds.map(|s| match half {
            "pm" | "p.m." | "م" | "مساءً" | "مساء" if s < 12 * 3600 => s + 12 * 3600,
            "am" | "a.m." | "ص" | "صباحًا" | "صباحا" if s >= 12 * 3600 => s - 12 * 3600,
            _ => s,
        });
    }
    Some(Written {
        parts: [a, b, c],
        year_last,
        seconds,
    })
}

fn moment(w: Written, day_first: Option<bool>) -> Option<i64> {
    let [a, b, c] = w.parts;
    let (year, month, day) = match (w.year_last, day_first) {
        (false, _) => (a, b, c),
        (true, Some(true)) => (c, b, a),
        (true, Some(false)) => (c, a, b),
        (true, None) => return None,
    };
    let date = NaiveDate::from_ymd_opt(year as i32, month, day)?;
    Some(date.and_hms_opt(0, 0, 0)?.and_utc().timestamp() + w.seconds?)
}

/// The orders in which the dates of one file can be read, as "the day comes first". A number above 12
/// is a day.
fn orders(all: &[Written]) -> Vec<Option<bool>> {
    let above = |place: usize| all.iter().any(|w| w.year_last && w.parts[place] > 12);
    match (above(0), above(1)) {
        _ if !all.iter().any(|w| w.year_last) => vec![None],
        (false, false) => vec![Some(true), Some(false)],
        (true, true) => vec![None],
        (first, _) => vec![Some(first)],
    }
}

/// Whether the day comes before the month, from the dates of one file alone. When no number settles
/// it, the rows do: they stand in the order of time, rising or falling, in one reading only.
fn day_first(all: &[Written]) -> Option<bool> {
    if let [only] = orders(all)[..] {
        return only;
    }
    let breaks = |day_first| {
        let moments: Vec<_> = all.iter().map(|w| moment(*w, Some(day_first))).collect();
        let back = moments.windows(2).filter(|w| w[0] > w[1]).count();
        let on = moments.windows(2).filter(|w| w[0] < w[1]).count();
        back.min(on)
    };
    let (days, months) = (breaks(true), breaks(false));
    let sorted = days.min(months) * 10 <= all.len();
    (days != months && sorted).then_some(days < months)
}

/// The moments of the written dates of one column.
#[derive(Debug, PartialEq)]
pub(crate) enum Moments {
    /// In seconds, and `None` for a cell that holds no date, such as "unknown".
    Read(Vec<Option<i64>>),
    /// Nothing tells the day from the month, but the dates follow each other in the same order either way.
    OrderOnly(Vec<Option<i64>>),
    /// Nothing tells the day from the month, and the order hangs on it.
    DayOrMonth,
    /// No column of dates.
    NoDates,
}

/// Fewer cells without a date than one in this many are cells where somebody wrote something else.
const OTHER_WORDS: usize = 10;

/// The moment behind each written date. A date without a time is the start of its day. Unlike the rows of
/// a form, the rows of any file can stand in another order than that of time, so only a number above 12
/// tells the day from the month.
pub(crate) fn moments_of(texts: &[String]) -> Moments {
    let all: Vec<Option<Written>> = (texts.iter())
        .map(|t| {
            let w = read_written(t)?;
            let day = Written {
                seconds: w.seconds.or(Some(0)),
                ..w
            };
            // The 31st of February is no date in any reading.
            [None, Some(true), Some(false)]
                .into_iter()
                .any(|order| moment(day, order).is_some())
                .then_some(day)
        })
        .collect();
    let read = |order| -> Vec<Option<i64>> { (all.iter()).map(|w| moment((*w)?, order)).collect() };
    let few_words = |moments: &[Option<i64>]| {
        let words = moments.iter().filter(|m| m.is_none()).count();
        words < moments.len() && words * OTHER_WORDS <= moments.len()
    };
    let written: Vec<Written> = all.iter().flatten().copied().collect();
    if written.is_empty() || (all.len() - written.len()) * OTHER_WORDS > all.len() {
        return Moments::NoDates;
    }
    if let [order] = orders(&written)[..] {
        let moments = read(order);
        return if few_words(&moments) {
            Moments::Read(moments)
        } else {
            // Some have the day first and others the month.
            Moments::DayOrMonth
        };
    }
    let (days, months) = (read(Some(true)), read(Some(false)));
    let mut both: Vec<_> = days.iter().flatten().zip(months.iter().flatten()).collect();
    both.sort();
    both.dedup();
    if both.windows(2).all(|w| w[0].0 < w[1].0 && w[0].1 < w[1].1) {
        Moments::OrderOnly(days)
    } else {
        Moments::DayOrMonth
    }
}

/// The start of a day that is written as 2026-03-07.
pub(crate) fn start_of(day: &str) -> Option<i64> {
    let date = NaiveDate::parse_from_str(day, "%Y-%m-%d").ok()?;
    Some(date.and_hms_opt(0, 0, 0)?.and_utc().timestamp())
}

fn time_text(moment: i64) -> String {
    let time: Option<NaiveDateTime> = DateTime::from_timestamp(moment, 0).map(|t| t.naive_utc());
    time.map_or(String::new(), |t| t.format("%Y-%m-%d %H:%M:%S").to_string())
}

const TIME_NAMES: [&str; 8] = [
    "timestamp",
    "طابع زمني",
    "الطابع الزمني",
    "completion time",
    "وقت الاكتمال",
    "وقت الإكمال",
    "submitted at",
    "submitdate",
];

impl Table {
    fn written(&self, column: usize) -> Vec<Written> {
        self.rows
            .iter()
            .filter_map(|r| read_written(&r[column]))
            .collect()
    }
    pub(crate) fn filled(&self, column: usize) -> usize {
        self.rows.iter().filter(|r| !r[column].is_empty()).count()
    }
    /// Columns that say when something was sent, for nearly everyone.
    fn clocks(&self) -> Vec<usize> {
        (0..self.names.len())
            .filter(|c| {
                let timed = self
                    .written(*c)
                    .iter()
                    .filter(|w| w.seconds.is_some())
                    .count();
                timed > 0 && timed * 10 >= self.filled(*c) * 9
            })
            .collect()
    }
    fn time_column(&self) -> Option<usize> {
        let clocks = self.clocks();
        TIME_NAMES
            .iter()
            .find_map(|n| clocks.iter().find(|c| self.names[**c].to_lowercase() == *n))
            .or(clocks.first())
            .copied()
    }
    pub(crate) fn distinct(&self, column: usize) -> usize {
        self.rows
            .iter()
            .map(|r| person_text(&r[column]))
            .filter(|t| !t.is_empty())
            .collect::<HashSet<_>>()
            .len()
    }
    /// A column that nearly names each person.
    fn can_name(&self, column: usize) -> bool {
        let filled = self.filled(column);
        filled * 2 >= self.rows.len() && self.distinct(column) * 2 > filled
    }
    pub(crate) fn email_column(&self) -> Option<usize> {
        (0..self.names.len()).find(|c| {
            let filled = self.filled(*c);
            let mails = |r: &&Vec<String>| r[*c].contains('@') && !r[*c].contains(' ');
            filled > 0
                && self.rows.iter().filter(mails).count() * 10 >= filled * 8
                && self.can_name(*c)
        })
    }
    /// Columns that the form itself fills in.
    pub(crate) fn of_the_form(&self) -> HashSet<usize> {
        let ids = ["id", "المعرف", "المعرّف", "response id"];
        let named = |c: &usize| ids.contains(&self.names[*c].to_lowercase().as_str());
        let mut all: HashSet<usize> = self.clocks().into_iter().collect();
        all.extend((0..self.names.len()).filter(named));
        all
    }
}

pub(crate) fn person_text(text: &str) -> String {
    latin_digits(&tidy(text)).to_lowercase()
}

// Comparing

/// One of the two files, with what the comparing needs.
#[derive(Clone)]
struct Side {
    moments: Vec<Option<i64>>,
    /// The shared columns, in the same order on both sides, tidied.
    shared: Vec<Vec<String>>,
}

impl Side {
    fn of(table: &Table, columns: &[usize], time: Option<usize>, day_first: Option<bool>) -> Self {
        let moments = (table.rows.iter())
            .map(|r| time.and_then(|t| moment(read_written(&r[t])?, day_first)))
            .collect();
        let shared = (table.rows.iter())
            .map(|r| columns.iter().map(|c| tidy(&r[*c])).collect())
            .collect();
        Side { moments, shared }
    }
}

fn likeness(a: &[String], b: &[String]) -> f64 {
    let some = a
        .iter()
        .zip(b)
        .filter(|(x, y)| !(x.is_empty() && y.is_empty()));
    let (mut same, mut all) = (0u32, 0u32);
    for (x, y) in some {
        all += 1;
        same += u32::from(x == y);
    }
    if all == 0 {
        0.0
    } else {
        f64::from(same) / f64::from(all)
    }
}

struct Matching {
    /// For each row of the export: its row in the file.
    pairs: Vec<Option<usize>>,
    /// Rows of the export that repeat another one.
    repeated: HashSet<usize>,
}

impl Matching {
    fn taken(&self) -> HashSet<usize> {
        self.pairs.iter().flatten().copied().collect()
    }
}

/// Rows of one moment. `timeless`: what is written instead of a time that could not be read.
fn match_rows(
    old: &Side,
    new: &Side,
    new_rows: &[Vec<String>],
    timeless: [&[String]; 2],
) -> Matching {
    let mut by_moment: HashMap<i64, Vec<usize>> = HashMap::new();
    let mut by_contents: HashMap<(&str, &[String]), Vec<usize>> = HashMap::new();
    for (row, time) in old.moments.iter().enumerate() {
        match time {
            Some(t) => by_moment.entry(*t).or_default().push(row),
            None => by_contents
                .entry((&timeless[0][row], &old.shared[row]))
                .or_default()
                .push(row),
        }
    }
    // The first of several rows with the same contents is taken first.
    by_contents.values_mut().for_each(|rows| rows.reverse());

    let mut found = Matching {
        pairs: vec![None; new.moments.len()],
        repeated: HashSet::new(),
    };
    let mut taken = HashSet::new();
    let mut seen = HashSet::new();
    let mut left = vec![];
    for (n, time) in new.moments.iter().enumerate() {
        let Some(t) = *time else {
            let place = by_contents.get_mut(&(timeless[1][n].as_str(), &new.shared[n][..]));
            found.pairs[n] = place.and_then(Vec::pop);
            continue;
        };
        if !seen.insert((t, &new_rows[n])) {
            found.repeated.insert(n);
            continue;
        }
        let same = [t, t - 1, t + 1]
            .iter()
            .filter_map(|t| by_moment.get(t))
            .flatten()
            .find(|o| !taken.contains(*o) && old.shared[**o] == new.shared[n]);
        match same {
            Some(o) => {
                taken.insert(*o);
                found.pairs[n] = Some(*o);
            }
            None => left.push((n, t)),
        }
    }
    let mut close = vec![];
    for (n, t) in left {
        for (away, t) in [(0, t), (1, t - 1), (1, t + 1)] {
            for o in by_moment.get(&t).into_iter().flatten() {
                let like = likeness(&old.shared[*o], &new.shared[n]);
                if !taken.contains(o) && like >= ALIKE {
                    close.push((like, away, *o, n));
                }
            }
        }
    }
    pair_closest(close, &mut found);
    found
}

fn pair_closest(mut close: Vec<(f64, i64, usize, usize)>, found: &mut Matching) {
    close.sort_by(|a, b| {
        b.0.total_cmp(&a.0)
            .then((a.1, a.2, a.3).cmp(&(b.1, b.2, b.3)))
    });
    let mut taken = found.taken();
    for (_, _, o, n) in close {
        if found.pairs[n].is_none() && taken.insert(o) {
            found.pairs[n] = Some(o);
        }
    }
}

/// How far the clock of the export is ahead, when equal answers show it.
fn clock_shift(old: &Side, new: &Side) -> Option<i64> {
    fn once(side: &Side) -> HashMap<&[String], Option<i64>> {
        let mut all: HashMap<&[String], Option<i64>> = HashMap::new();
        for (answers, time) in side.shared.iter().zip(&side.moments) {
            // Answers that several people gave say nothing.
            all.entry(answers)
                .and_modify(|t| *t = None)
                .or_insert(*time);
        }
        all
    }
    let olds = once(old);
    let mut shifts: BTreeMap<i64, usize> = BTreeMap::new();
    let mut twins = 0;
    for (answers, time) in once(new) {
        let (Some(n), Some(Some(o))) = (time, olds.get(answers)) else {
            continue;
        };
        twins += 1;
        let quarters = ((n - o) as f64 / QUARTER as f64).round() as i64 * QUARTER;
        if (n - o - quarters).abs() <= 1 && quarters.abs() <= MOST_SHIFT {
            *shifts.entry(quarters).or_default() += 1;
        }
    }
    let (shift, count) = shifts.into_iter().max_by_key(|(_, count)| *count)?;
    (shift != 0 && count >= 3 && count * 10 >= twins * 8).then_some(shift)
}

struct Compared {
    before: Side,
    now: Side,
    found: Matching,
    /// How far the clock of the export was ahead, in seconds.
    clock: i64,
}

/// Compares the rows of both files. A date such as 6/5/2026 is read in both ways, and the way that
/// finds more of the earlier responses is right. A time that stays unclear is left as it was written.
fn compare(
    old: &Table,
    new: &Table,
    columns: [&[usize]; 2],
    times: [Option<usize>; 2],
) -> Compared {
    let written = |t: &Table, c: Option<usize>| c.map_or(vec![], |c| t.written(c));
    let dates = [written(old, times[0]), written(new, times[1])];
    let texts = |t: &Table, c: Option<usize>| -> Vec<String> {
        (t.rows.iter())
            .map(|r| c.map_or(String::new(), |c| tidy(&r[c])))
            .collect()
    };
    let timeless = [texts(old, times[0]), texts(new, times[1])];
    let matching = |before: &Side, now: &Side| {
        match_rows(before, now, &new.rows, [&timeless[0], &timeless[1]])
    };

    let mut readings: Vec<([Option<bool>; 2], Compared)> = vec![];
    for a in orders(&dates[0]) {
        for b in orders(&dates[1]) {
            let before = Side::of(old, columns[0], times[0], a);
            let mut now = Side::of(new, columns[1], times[1], b);
            let mut found = matching(&before, &now);
            let mut clock = 0;
            if found.pairs.iter().all(Option::is_none) {
                if let Some(shift) = clock_shift(&before, &now) {
                    clock = shift;
                    now.moments.iter_mut().flatten().for_each(|t| *t -= shift);
                    found = matching(&before, &now);
                }
            }
            let all = Compared {
                before,
                now,
                found,
                clock,
            };
            readings.push(([a, b], all));
        }
    }
    let most = (readings.iter())
        .map(|(_, c)| c.found.taken().len())
        .max()
        .unwrap_or(0);
    readings.retain(|(_, c)| c.found.taken().len() == most);

    // Several readings may find the same. Then each file alone may still say it, or else the other.
    let guesses = [day_first(&dates[0]), day_first(&dates[1])];
    for (side, guess) in [guesses[0], guesses[1], guesses[1], guesses[0]]
        .into_iter()
        .enumerate()
        .map(|(n, guess)| (n % 2, guess))
    {
        if guess.is_some() && readings.iter().any(|(r, _)| r[side] == guess) {
            readings.retain(|(r, _)| r[side] == guess);
        }
    }
    let unclear = [0, 1].map(|side| readings.iter().any(|(r, _)| r[side] != readings[0].0[side]));
    let (_, mut best) = readings.swap_remove(0);
    if most == 0 {
        if let Some(found) = match_by_contents(&best, &new.rows) {
            best.found = found;
        }
    }
    for (side, unclear) in [&mut best.before, &mut best.now].into_iter().zip(unclear) {
        if unclear {
            side.moments.fill(None);
        }
    }
    best
}

/// For times that never agree, as when one file leaves out the seconds: nearly every earlier response
/// is there with the same answers, and the answers differ from person to person.
fn match_by_contents(sides: &Compared, new_rows: &[Vec<String>]) -> Option<Matching> {
    let without = |side: &Side| Side {
        moments: vec![None; side.moments.len()],
        shared: side.shared.clone(),
    };
    let (before, now) = (without(&sides.before), without(&sides.now));
    let rows = before.shared.len();
    let none = [
        vec![String::new(); rows],
        vec![String::new(); new_rows.len()],
    ];
    let found = match_rows(&before, &now, new_rows, [&none[0], &none[1]]);
    let taken = found.taken();
    let different: HashSet<_> = taken.iter().map(|o| &before.shared[*o]).collect();
    (rows >= FEW && different.len() as f64 >= WHOLE * rows as f64).then_some(found)
}

struct Merged {
    table: Table,
    added: Added,
}

fn merge(base: Option<Table>, new: Table, how: &Addition) -> CoreResult<Merged> {
    let look = Look {
        base: base.as_ref().map(|b| b.sha256.clone()),
        file: new.sha256.clone(),
    };
    let start = base.is_none();
    let mut old = base.unwrap_or_else(|| Table {
        file_name: String::new(),
        sha256: String::new(),
        sheet: None,
        sheets: vec![],
        names: new.names.clone(),
        rows: vec![],
        numbers: vec![],
    });

    // Columns
    let new_time = new.time_column();
    let old_time = if start { new_time } else { old.time_column() };
    let mut partner: Vec<Option<usize>> = (new.names.iter())
        .map(|name| old.names.iter().position(|o| o == name))
        .collect();
    // The form names these two in the language of the person who downloads.
    let (old_mail, new_mail) = (old.email_column(), new.email_column());
    for (o, n) in [(old_time, new_time), (old_mail, new_mail)] {
        if let (Some(o), Some(n)) = (o, n) {
            if partner[n].is_none() && !partner.contains(&Some(o)) {
                partner[n] = Some(o);
            }
        }
    }
    let timed = matches!((old_time, new_time), (Some(o), Some(n)) if partner[n] == Some(o));
    let (from, to): (Vec<usize>, Vec<usize>) = (partner.iter().enumerate())
        .filter_map(|(n, o)| o.map(|o| (o, n)))
        .filter(|(_, n)| !(timed && Some(*n) == new_time))
        .unzip();
    if from.is_empty() {
        return Err(CoreError::data("responses_other_form", ""));
    }

    // Rows
    let (old_time, new_time) = (old_time.filter(|_| timed), new_time.filter(|_| timed));
    let Compared {
        before,
        now,
        mut found,
        clock,
    } = compare(&old, &new, [&from, &to], [old_time, new_time]);
    let there = found.taken().len();
    let whole = old.rows.len() >= FEW && there as f64 >= WHOLE * old.rows.len() as f64;
    if whole {
        find_edited(&old, &new, [&from, &to], [&before, &now], &mut found);
    }
    let pairs: Vec<(usize, usize)> = (found.pairs.iter().enumerate())
        .filter_map(|(n, o)| o.map(|o| (o, n)))
        .collect();

    // A question under another name has the same answers in every response that both files hold.
    let mut columns_renamed = vec![];
    if !start {
        let alone: Vec<usize> = (0..new.names.len())
            .filter(|n| partner[*n].is_none())
            .collect();
        for o in (0..old.names.len())
            .filter(|o| !partner.contains(&Some(*o)))
            .collect::<Vec<_>>()
        {
            let answers: HashSet<String> = pairs.iter().map(|p| tidy(&old.rows[p.0][o])).collect();
            let same = |n: &&usize| {
                (pairs.iter()).all(|p| tidy(&old.rows[p.0][o]) == tidy(&new.rows[p.1][**n]))
            };
            let mut twins = alone.iter().filter(|n| partner[**n].is_none()).filter(same);
            let (Some(n), None) = (twins.next(), twins.next()) else {
                continue;
            };
            if answers.len() > 1 {
                columns_renamed.push(Renamed {
                    from: old.names[o].clone(),
                    to: new.names[*n].clone(),
                });
                partner[*n] = Some(o);
            }
        }
    }
    let columns_missing = match new.rows.len() {
        0 => vec![],
        _ => (0..old.names.len())
            .filter(|o| !partner.contains(&Some(*o)))
            .map(|o| old.names[o].clone())
            .collect(),
    };
    let fresh: Vec<usize> = (0..new.names.len())
        .filter(|n| partner[*n].is_none())
        .collect();
    let columns_added: Vec<String> = fresh.iter().map(|n| new.names[*n].clone()).collect();
    for n in &fresh {
        partner[*n] = Some(old.names.len());
        old.names.push(new.names[*n].clone());
    }
    let place: Vec<usize> = partner.into_iter().flatten().collect();

    // The file with the new rows at its end
    let width = old.names.len();
    let mut moments = before.moments;
    let old_rows = old.rows.len();
    for (row, time) in old.rows.iter_mut().zip(&moments) {
        row.resize(width, String::new());
        if let (Some(c), Some(t)) = (old_time, time) {
            row[c] = time_text(*t);
        }
    }
    let (mut edited, mut edited_cells) = (0, vec![]);
    let gone: Vec<usize> = match whole {
        true => {
            let taken = found.taken();
            (0..old_rows).filter(|o| !taken.contains(o)).collect()
        }
        false => vec![],
    };
    for (n, row) in new.rows.iter().enumerate() {
        if found.repeated.contains(&n) {
            continue;
        }
        let cell = |c: usize| match now.moments[n] {
            Some(t) if new_time == Some(c) => time_text(t),
            _ => row[c].clone(),
        };
        let Some(o) = found.pairs[n] else {
            let mut whole_row = vec![String::new(); width];
            place
                .iter()
                .enumerate()
                .for_each(|(c, p)| whole_row[*p] = cell(c));
            old.rows.push(whole_row);
            moments.push(now.moments[n]);
            continue;
        };
        for c in &fresh {
            old.rows[o][place[*c]] = cell(*c);
        }
        if before.shared[o] == now.shared[n] {
            continue;
        }
        edited += 1;
        for (c, p) in place.iter().enumerate() {
            let (was, is) = (old.rows[o][*p].clone(), cell(c));
            if Some(c) == new_time || tidy(&was) == tidy(&is) {
                continue;
            }
            if edited_cells.len() < MOST_EXAMPLES {
                edited_cells.push(EditedCell {
                    row: old.numbers[o],
                    column: old.names[*p].clone(),
                    before: was,
                    after: is.clone(),
                });
            }
            if how.edited == Edited::New {
                old.rows[o][*p] = is;
            }
        }
        if how.edited == Edited::New && now.moments[n].is_some() {
            moments[o] = now.moments[n];
            if let (Some(p), Some(c)) = (old_time, new_time) {
                old.rows[o][p] = cell(c);
            }
        }
    }

    // One response for each person
    let person = match &how.person {
        Person::Auto => old.email_column(),
        Person::Column { name } => Some(
            (old.names.iter().position(|n| n == name))
                .ok_or_else(|| CoreError::data("responses_no_column", name))?,
        ),
        Person::Nobody | Person::Answers => None,
    };
    let form = old.of_the_form();
    let mail = old.email_column();
    let questions: Vec<usize> = (0..width)
        .filter(|c| !form.contains(c) && Some(*c) != mail && Some(*c) != person)
        .collect();
    let answers = |row: &Vec<String>| -> Option<String> {
        let all: Vec<String> = questions.iter().map(|c| tidy(&row[*c])).collect();
        let given = all.iter().filter(|a| !a.is_empty()).count();
        (given >= ANSWERS_TO_KNOW).then(|| all.join("\u{1f}"))
    };
    let who = |row: &Vec<String>| match person {
        Some(c) => Some(person_text(&row[c])).filter(|t| !t.is_empty()),
        None if matches!(how.person, Person::Answers) => answers(row),
        None => None,
    };
    let mut people: HashMap<String, Vec<usize>> = HashMap::new();
    for (r, row) in old.rows.iter().enumerate() {
        if let Some(who) = who(row) {
            people.entry(who).or_default().push(r);
        }
    }
    let mut drop: HashSet<usize> = HashSet::new();
    for rows in people.values().filter(|rows| rows.len() > 1) {
        let known = rows.iter().all(|r| moments[*r].is_some());
        let when = |r: &&usize| (if known { moments[**r] } else { None }, **r);
        let kept = match how.keep {
            // Without times, the export itself does not say which one came last.
            Keep::Last if known => rows.iter().max_by_key(when),
            _ => rows.iter().min_by_key(when),
        };
        // The kept response stands where the person stood first, so other rows keep their numbers.
        if let Some(kept) = kept {
            old.rows.swap(rows[0], *kept);
        }
        drop.extend(&rows[1..]);
    }
    let mut at = 0;
    old.rows.retain(|_| {
        at += 1;
        !drop.contains(&(at - 1))
    });
    let mut seen = HashSet::new();
    let twins = (old.rows.iter().filter_map(answers))
        .filter(|a| !seen.insert(a.clone()))
        .count();

    let mut person_columns: Vec<usize> = (0..width)
        .filter(|c| !form.contains(c) && old.can_name(*c))
        .collect();
    person_columns.extend(person.filter(|p| !person_columns.contains(p)));
    person_columns.sort_by_key(|c| (Reverse(Some(*c) == mail), *c));
    let name = |c: usize| old.names[c].clone();
    let added = Added {
        look,
        file_name: new.file_name,
        sheet: new.sheet,
        sheets: new.sheets,
        file_rows: new.rows.len(),
        before: old_rows,
        after: old.rows.len(),
        known: pairs.len(),
        repeated: found.repeated.len(),
        edited,
        edited_cells,
        gone: gone.len(),
        gone_rows: (gone.iter().take(MOST_LISTED))
            .map(|o| old.numbers[*o])
            .collect(),
        same_person: drop.len(),
        twins,
        time_column: old_time.map(name),
        clock_minutes: clock / 60,
        person_column: person.map(name),
        person_columns: person_columns.into_iter().map(name).collect(),
        columns_added: if start { vec![] } else { columns_added },
        columns_missing,
        columns_renamed,
    };
    Ok(Merged { table: old, added })
}

/// A form writes the time of an edit over the first one. So a response that is gone from a whole export
/// belongs to a new one of the same person, or with nearly the same answers.
fn find_edited(
    old: &Table,
    new: &Table,
    columns: [&[usize]; 2],
    [before, now]: [&Side; 2],
    found: &mut Matching,
) {
    let taken = found.taken();
    let gone: Vec<usize> = (0..old.rows.len()).filter(|o| !taken.contains(o)).collect();
    let come: Vec<usize> = (0..new.rows.len())
        .filter(|n| found.pairs[*n].is_none() && !found.repeated.contains(n))
        .collect();
    let mail = old.email_column();
    let mail = mail.and_then(|o| Some((o, columns[1][columns[0].iter().position(|c| *c == o)?])));
    let work = gone.len() * come.len() * columns[0].len();
    let mut close = vec![];
    for o in &gone {
        for n in &come {
            let one = mail.is_some_and(|(a, b)| {
                let who = person_text(&old.rows[*o][a]);
                !who.is_empty() && who == person_text(&new.rows[*n][b])
            });
            let other = mail
                .is_some_and(|(a, b)| !old.rows[*o][a].is_empty() && !new.rows[*n][b].is_empty());
            if one {
                close.push((1.0, 0, *o, *n));
            } else if !other && work <= MOST_WORK {
                let like = likeness(&before.shared[*o], &now.shared[*n]);
                if like >= VERY_ALIKE {
                    close.push((like, 1, *o, *n));
                }
            }
        }
    }
    pair_closest(close, found);
}

// Files

/// Whether Excel would show the number exactly as it was written.
fn as_number(text: &str) -> Option<f64> {
    let value: f64 = text.parse().ok()?;
    (value.is_finite() && text.len() <= 15 && format!("{value}") == text).then_some(value)
}

fn workbook(table: &Table) -> Result<Vec<u8>, XlsxError> {
    let mut book = Workbook::new();
    let sheet = book.add_worksheet();
    sheet.set_name("Responses")?;
    let arabic = |c: char| ('\u{0600}'..='\u{06ff}').contains(&c);
    sheet.set_right_to_left(table.names.iter().any(|n| n.contains(arabic)));
    sheet.set_freeze_panes(1, 0)?;
    let bold = Format::new().set_bold();
    for (c, name) in (0u16..).zip(&table.names) {
        sheet.write_string_with_format(0, c, name, &bold)?;
    }
    for (r, row) in (1u32..).zip(&table.rows) {
        for (c, cell) in (0u16..).zip(row) {
            match as_number(cell) {
                Some(value) => sheet.write_number(r, c, value)?,
                None if cell.is_empty() => continue,
                None => sheet.write_string(r, c, cell)?,
            };
        }
    }
    book.save_to_buffer()
}

fn compute(how: &Addition) -> CoreResult<Merged> {
    let (path, file) = (Path::new(&how.path), Path::new(&how.file));
    let real = |p: &Path| p.canonicalize().ok();
    if path == file || real(path).is_some_and(|p| Some(p) == real(file)) {
        return Err(CoreError::data("responses_same_file", ""));
    }
    let base = match how.start {
        true => None,
        false => Some(read_base(path)?),
    };
    merge(base, read_table(file, how.sheet.as_deref())?, how)
}

pub fn preview(how: &Addition) -> CoreResult<Added> {
    Ok(compute(how)?.added)
}

pub fn add(how: &Addition, seen: &Look) -> CoreResult<Followed> {
    let path = Path::new(&how.path);
    if extension(path) != "xlsx" {
        return Err(CoreError::InvalidArgument(
            "The file name must end in .xlsx".into(),
        ));
    }
    let Merged { table, added } = compute(how)?;
    if added.look != *seen {
        return Err(CoreError::data("responses_changed", ""));
    }
    let bytes =
        workbook(&table).map_err(|e| CoreError::data("responses_save_failed", e.to_string()))?;
    crate::output_file::replace(path, &bytes)
        .map_err(|e| CoreError::not_saved("responses_save_failed", e))?;
    Ok(Followed {
        sha256: sha256_bytes(&bytes),
        added,
    })
}

pub fn progress(path: &Path, group: Option<&str>) -> CoreResult<Progress> {
    let table = read_base(path)?;
    let form = table.of_the_form();
    let questions: Vec<usize> = (0..table.names.len())
        .filter(|c| !form.contains(c))
        .collect();
    let empty = |r: &Vec<String>| questions.iter().filter(|c| r[**c].is_empty()).count();
    let mut days: BTreeMap<String, usize> = BTreeMap::new();
    if let Some(time) = table.time_column() {
        let order = day_first(&table.written(time));
        for row in &table.rows {
            if let Some(t) = read_written(&row[time]).and_then(|w| moment(w, order)) {
                *days.entry(time_text(t)[..10].to_string()).or_default() += 1;
            }
        }
    }
    let group_columns: Vec<String> = questions
        .iter()
        .filter(|c| (2..=MOST_GROUPS).contains(&table.distinct(**c)))
        .map(|c| table.names[*c].clone())
        .collect();
    let mut groups: Vec<Counted> = vec![];
    if let Some(c) = group.and_then(|g| {
        let known = group_columns.iter().any(|n| n == g);
        table.names.iter().position(|n| n == g).filter(|_| known)
    }) {
        let mut counts: BTreeMap<String, usize> = BTreeMap::new();
        for row in &table.rows {
            *counts.entry(tidy(&row[c])).or_default() += 1;
        }
        groups = counts
            .into_iter()
            .map(|(text, count)| Counted { text, count })
            .collect();
        groups.sort_by_key(|g| (g.text.is_empty(), Reverse(g.count)));
    }
    Ok(Progress {
        file_name: table.file_name,
        sha256: table.sha256,
        rows: table.rows.len(),
        half_empty: (table.rows.iter())
            .filter(|r| empty(r) * 2 > questions.len())
            .count(),
        days: days
            .into_iter()
            .map(|(text, count)| Counted { text, count })
            .collect(),
        group_columns,
        groups,
    })
}
