//! From a study to the empty sheet for its answers, before anyone has answered: a table with a column for each
//! question, a list of what every column means, for people and for programs, and a look at the filled sheet that
//! names whatever does not fit. Nothing is mended here, and no column is taken for another one without a word.

use crate::dataset::{
    extension, file_name, is_missing, read_cells, read_limited, without_marks, Cells, Times,
};
use crate::error::{CoreError, CoreResult};
use crate::responses::{look_at_table, tidy, Table};
use rust_xlsxwriter::{DataValidation, Format, Workbook, XlsxError};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::Path;

pub const FORMAT: &str = "thesis-studio-dictionary";
const VERSION: u64 = 1;
const MAX_COLUMNS: usize = 1000;
const MAX_ROWS: usize = 20_000;
/// Excel keeps a list of answers in a cell only up to here.
const MAX_LIST: usize = 255;
/// Rows below the ones that are written get the same lists.
const ROOM: u32 = 2000;
const MAX_LISTED: usize = 30;
/// A cell of Excel holds no longer text, so no name or answer can be longer.
const MAX_TEXT: usize = 32_767;
/// Objects and values of a dictionary with the most columns and a scale of eleven answers for each.
const MAX_PARTS: usize = 100_000;

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Holds {
    /// Names of the study for a person, a pair and a place. They are read as words, so 007 stays 007.
    Person,
    Pair,
    Place,
    /// Which of the two people of a pair answered.
    Role,
    Group,
    Item,
}

impl Holds {
    /// What the app or the researcher writes before anybody answers.
    fn is_code(self) -> bool {
        !matches!(self, Holds::Group | Holds::Item)
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct Answer {
    /// The number that may stand for the answer.
    #[serde(default)]
    pub value: Option<i64>,
    #[serde(default)]
    pub text: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Meaning {
    pub name: String,
    pub holds: Holds,
    #[serde(default)]
    pub answers: Vec<Answer>,
}

/// What the app reads of a dictionary. The rest, such as the scale of an item, is for whoever opens the file.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Dictionary {
    format: String,
    v: u64,
    columns: Vec<Meaning>,
    /// The number that is written when somebody gave no answer.
    #[serde(default)]
    no_answer: Option<i64>,
}

fn read_dictionary(raw: &Value) -> CoreResult<Dictionary> {
    let unreadable = || CoreError::data("dictionary_unreadable", "");
    if raw["format"] != FORMAT {
        return Err(unreadable());
    }
    if raw["v"].as_u64().is_some_and(|v| v > VERSION) {
        return Err(CoreError::data("dictionary_newer", ""));
    }
    let read: Dictionary = serde_json::from_value(raw.clone()).map_err(|_| unreadable())?;
    let plain = |text: &str| tidy(&without_marks(text));
    let names: HashSet<String> = read.columns.iter().map(|c| plain(&c.name)).collect();
    let one = |holds| read.columns.iter().filter(|c| c.holds == holds).count() <= 1;
    let pairs = |holds| read.columns.iter().any(|c| c.holds == holds);
    let roles_fit = (read.columns.iter())
        .filter(|c| c.holds == Holds::Role)
        .all(|c| c.answers.len() == 2 && plain(&c.answers[0].text) != plain(&c.answers[1].text));
    let answers = || read.columns.iter().flat_map(|c| &c.answers);
    let short = |text: &str| text.chars().count() <= MAX_TEXT;
    let texts_fit =
        read.columns.iter().all(|c| short(&c.name)) && answers().all(|a| short(&a.text));
    // A number cannot be an answer and say that there is none.
    let code_is_free =
        read.no_answer.is_none() || answers().all(|a| written_number(a) != read.no_answer);
    let is_whole = read.format == FORMAT
        && read.v == VERSION
        && (1..=MAX_COLUMNS).contains(&read.columns.len())
        && names.len() == read.columns.len()
        && !names.contains("")
        && [Holds::Person, Holds::Pair, Holds::Role, Holds::Place].map(one) == [true; 4]
        && pairs(Holds::Pair) == pairs(Holds::Role)
        && roles_fit
        && texts_fit
        && code_is_free;
    is_whole.then_some(read).ok_or_else(unreadable)
}

/// The number that stands for an answer: its own, or the one that its words are.
fn written_number(answer: &Answer) -> Option<i64> {
    answer.value.or_else(|| whole_number(&tidy(&answer.text)))
}

/// The dictionary of a study as somebody saved it.
pub fn open_dictionary(path: &Path) -> CoreResult<Value> {
    let bytes = read_limited(path)?;
    let unreadable = |_| CoreError::data("dictionary_unreadable", "");
    let bytes = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&bytes);
    if !crate::output_file::has_at_most(bytes, MAX_PARTS, MAX_PARTS) {
        return Err(CoreError::data("dictionary_unreadable", ""));
    }
    let raw: Value = serde_json::from_slice(bytes).map_err(unreadable)?;
    read_dictionary(&raw)?;
    Ok(raw)
}

/// Everything that the page wants in the files. It writes the words, because it knows both languages.
#[derive(Debug, Clone, Deserialize)]
pub struct Sheet {
    pub dictionary: Value,
    /// Names of the two sheets.
    pub titles: [String; 2],
    pub rtl: bool,
    /// Rows that are filled already, such as the names of the pairs. Shorter than the list of columns.
    pub rows: Vec<Vec<String>>,
    /// The meaning of every column for a reader. The first row holds the headings.
    pub meanings: Vec<Vec<String>>,
}

/// The number for no answer belongs to questions with a list. Where people write a number of their own, such as
/// their age, it could be a true answer.
fn takes_code(column: &Meaning) -> bool {
    !column.holds.is_code() && !column.answers.is_empty()
}

/// What people can write in a column of the sheet: numbers where the answers have them.
fn choices(column: &Meaning, no_answer: Option<i64>) -> Vec<String> {
    let written = |a: &Answer| a.value.map_or_else(|| a.text.clone(), |v| v.to_string());
    let code = no_answer.filter(|_| takes_code(column));
    let all = column.answers.iter().map(written);
    all.chain(code.map(|c| c.to_string())).collect()
}

fn workbook(sheet: &Sheet, dictionary: &Dictionary) -> Result<Vec<u8>, XlsxError> {
    let mut book = Workbook::new();
    let bold = Format::new().set_bold().set_text_wrap();
    // 49 is the format of Excel itself for text.
    let as_text = Format::new().set_num_format_index(49);
    let answers = book.add_worksheet();
    answers.set_name(&sheet.titles[0])?;
    answers.set_right_to_left(sheet.rtl);
    answers.set_freeze_panes(1, 0)?;
    let last = (sheet.rows.len() as u32).max(ROOM);
    for (c, column) in (0u16..).zip(&dictionary.columns) {
        let is_name = matches!(column.holds, Holds::Person | Holds::Pair | Holds::Place);
        answers.set_column_width(c, if is_name { 14 } else { 20 })?;
        if is_name {
            answers.set_column_format(c, &as_text)?;
        }
        answers.write_string_with_format(0, c, &column.name, &bold)?;
        let list = choices(column, dictionary.no_answer);
        // A comma parts the answers of such a list, and a longer list is refused by Excel.
        let length = list.iter().map(|t| t.chars().count() + 1).sum::<usize>();
        let fits = length <= MAX_LIST && !list.iter().any(|t| t.contains([',', '"']));
        if !list.is_empty() && fits {
            let rule = DataValidation::new().allow_list_strings(&list)?;
            answers.add_data_validation(1, c, last, c, &rule)?;
        }
    }
    for (r, row) in (1u32..).zip(&sheet.rows) {
        for (c, cell) in (0u16..).zip(row).filter(|(_, cell)| !cell.is_empty()) {
            answers.write_string_with_format(r, c, cell, &as_text)?;
        }
    }
    let meanings = book.add_worksheet();
    meanings.set_name(&sheet.titles[1])?;
    meanings.set_right_to_left(sheet.rtl);
    meanings.set_freeze_panes(1, 0)?;
    let wrap = Format::new().set_text_wrap();
    for (r, row) in (0u32..).zip(&sheet.meanings) {
        for (c, cell) in (0u16..).zip(row) {
            let look = if r == 0 { &bold } else { &wrap };
            meanings.write_string_with_format(r, c, cell, look)?;
            if r == 0 {
                meanings.set_column_width(c, if c == 0 { 44 } else { 24 })?;
            }
        }
    }
    book.save_to_buffer()
}

/// Writes the empty sheet as .xlsx or .csv, or what its columns mean as .json, by the ending of `dest`.
pub fn save(dest: &Path, sheet: &Sheet) -> CoreResult<()> {
    let dictionary = read_dictionary(&sheet.dictionary)?;
    let width = dictionary.columns.len();
    if sheet.rows.len() > MAX_ROWS || sheet.rows.iter().any(|r| r.len() > width) {
        return Err(CoreError::InvalidArgument("Too many rows".into()));
    }
    let failed = |e: String| CoreError::data("sheet_save_failed", e);
    let bytes = match extension(dest).as_str() {
        "xlsx" => workbook(sheet, &dictionary).map_err(|e| failed(e.to_string()))?,
        "csv" => {
            // Excel only sees the letters of other languages with this mark at the start.
            let mut out = csv::Writer::from_writer(b"\xef\xbb\xbf".to_vec());
            out.write_record(dictionary.columns.iter().map(|c| &c.name))?;
            for row in &sheet.rows {
                let empty = String::new();
                out.write_record((0..width).map(|i| row.get(i).unwrap_or(&empty)))?;
            }
            out.into_inner().map_err(|e| failed(e.to_string()))?
        }
        "json" => serde_json::to_vec_pretty(&sheet.dictionary)?,
        _ => {
            return Err(CoreError::InvalidArgument(
                "The file name must end in .xlsx, .csv or .json".into(),
            ))
        }
    };
    crate::output_file::spare_data(dest)?;
    if extension(dest) != "json" && holds_answers(dest, &dictionary, &sheet.meanings) {
        return Err(CoreError::data("sheet_has_answers", ""));
    }
    crate::output_file::replace(dest, &bytes)
        .map_err(|e| CoreError::not_saved("sheet_save_failed", e))
}

/// Whether an empty sheet could take the place of answers. The save window only asks whether to replace a file.
/// A file that cannot be read, such as one with a password, may hold them.
fn holds_answers(dest: &Path, dictionary: &Dictionary, meanings: &[Vec<String>]) -> bool {
    let headings: Vec<String> = (meanings.first())
        .map(|row| row.iter().map(|c| tidy(&without_marks(c))).collect())
        .unwrap_or_default();
    if !dest.is_file() || dest.metadata().is_ok_and(|m| m.len() == 0) {
        return false;
    }
    let is_empty = |e: &CoreError| matches!(e, CoreError::Data { code, .. } if code == "file_empty" || code == "sheet_empty");
    let first = match read_page(dest, None) {
        Ok(first) => first,
        Err(e) => return !is_empty(&e),
    };
    let names: HashSet<String> = (first.grid.iter())
        .find(|(_, row)| row.iter().any(|c| !c.trim().is_empty()))
        .map(|(_, row)| row.iter().map(|c| tidy(&without_marks(c))).collect())
        .unwrap_or_default();
    let others = first
        .sheets
        .iter()
        .filter(|s| Some(*s) != first.sheet.as_ref());
    has_answers(&first, dictionary)
        || others
            .clone()
            .any(|name| match read_page(dest, Some(name)) {
                Ok(page) => !explains(&page, &names, &headings) && has_answers(&page, dictionary),
                Err(e) => !is_empty(&e),
            })
}

fn read_page(path: &Path, sheet: Option<&str>) -> CoreResult<Cells> {
    let bytes = read_limited(path)?;
    let times = Times::WithTime;
    read_cells(&extension(path), &bytes, sheet, None, false, false, times)
}

/// The filled rows of a page, in plain words.
fn filled_rows(page: &Cells) -> Vec<Vec<String>> {
    let plain = |row: &Vec<String>| row.iter().map(|c| tidy(&without_marks(c))).collect();
    let rows = page.grid.iter().map(|(_, row)| plain(row));
    rows.filter(|row: &Vec<String>| row.iter().any(|c| !c.is_empty()))
        .collect()
}

/// The page of the app that explains the columns: it has the headings that the app writes and nothing beside them, and
/// its first column only has the names of the columns of the first page.
fn explains(page: &Cells, names: &HashSet<String>, headings: &[String]) -> bool {
    let rows = filled_rows(page);
    let Some((first, rows)) = rows.split_first() else {
        return false;
    };
    let wide = |row: &[String]| row.iter().rposition(|c| !c.is_empty()).map_or(0, |i| i + 1);
    !headings.is_empty()
        && first[..wide(first)].iter().eq(headings)
        && (rows.iter())
            .all(|r| wide(r) <= headings.len() && r.first().is_some_and(|c| names.contains(c)))
}

/// The reader calls the second column of a name "name (2)". This gives the name of the first one.
fn first_copy(name: &str) -> Option<&str> {
    let (first, copy) = name.strip_suffix(')')?.rsplit_once(" (")?;
    copy.parse::<usize>().is_ok_and(|n| n > 1).then_some(first)
}

/// Whether a page has more under its first row than codes.
fn has_answers(page: &Cells, dictionary: &Dictionary) -> bool {
    let rows = filled_rows(page);
    let Some((heading, rows)) = rows.split_first() else {
        return false;
    };
    let is_code = |c: usize| {
        let name = heading.get(c).map(String::as_str).unwrap_or_default();
        (dictionary.columns.iter())
            .any(|m| m.holds.is_code() && tidy(&without_marks(&m.name)) == name)
    };
    rows.iter().any(|row| {
        let mut cells = row.iter().enumerate();
        cells.any(|(c, cell)| !is_missing(cell) && !is_own_code(cell) && !is_code(c))
    })
}

/// A code as the app counts them, such as S001 or P012. Its column can have had another name.
fn is_own_code(text: &str) -> bool {
    let digits = text.strip_prefix(['S', 'P']).unwrap_or_default();
    digits.len() >= 3 && digits.bytes().all(|b| b.is_ascii_digit())
}

/// An answer or a name of the filled sheet, and the rows where it stands, counted as the spreadsheet counts.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Found {
    pub text: String,
    /// The first ones only; `count` counts all.
    pub rows: Vec<usize>,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ColumnCheck {
    pub name: String,
    /// Among the rows with answers.
    pub empty: usize,
    /// Cells with the number that means no answer.
    pub no_answer: usize,
    /// What the study does not know as an answer to this question.
    pub unknown: Vec<Found>,
    pub unknown_total: usize,
    /// Unknown answers that differ from one of the study only in capital letters: as written, and as the study has it.
    pub spelled: Vec<[String; 2]>,
    /// Some people have the number and others the words, so the column would be read as words.
    pub mixed: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum PairProblem {
    /// Only one of the two people answered.
    Half,
    /// One of the two roles stands there more than once.
    Twice,
    /// Somebody of the pair has no role, or one that the study does not know.
    NoRole,
    /// The two people stand in two places.
    TwoPlaces,
}

/// The pairs with one kind of problem.
#[derive(Debug, Clone, Serialize)]
pub struct PairCheck {
    pub problem: PairProblem,
    /// `pairs` lists the first ones only.
    pub total: usize,
    pub pairs: Vec<Found>,
}

/// How a filled sheet compares with the study that it was made for.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SheetCheck {
    pub file_name: String,
    pub sheet: Option<String>,
    pub sheets: Vec<String>,
    /// Rows with an answer to at least one question, and rows that only have their codes.
    pub rows: usize,
    pub waiting: usize,
    /// Whether the file has no column of the study at all, as when a title stands above the names of the columns.
    pub is_other: bool,
    /// Columns of the study that the file does not have, and columns of the file that the study does not know.
    pub missing: Vec<String>,
    pub extra: Vec<String>,
    /// Columns of the study that stand in the file more than once. Only the first one was looked at.
    pub doubled: Vec<String>,
    /// Columns with something to say about, in the order of the study.
    pub columns: Vec<ColumnCheck>,
    /// One name of a person in several rows. Two people of a pair have names of their own.
    pub people_twice: Vec<Found>,
    pub people_twice_total: usize,
    pub people_unnamed: Vec<usize>,
    /// `None` when the study has no pairs, or the file lacks one of the two columns.
    pub pairs: Option<usize>,
    pub pair_problems: Vec<PairCheck>,
    pub pairs_unnamed: Vec<usize>,
    pub places_unnamed: Vec<usize>,
    /// Columns with formulas that have no result, and how many there are.
    pub no_result: Vec<String>,
    pub no_result_total: usize,
    /// Rows where merged cells begin.
    pub merged: Vec<usize>,
    /// Names that differ only in spaces, capital letters, the kind of digits or zeros in front, by column.
    pub alike: Vec<Alike>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Alike {
    pub column: String,
    pub names: Vec<String>,
}

fn western(text: &str) -> String {
    let digit = |c: char| match c {
        '\u{0660}'..='\u{0669}' => (b'0' + (c as u32 - 0x0660) as u8) as char,
        '\u{06f0}'..='\u{06f9}' => (b'0' + (c as u32 - 0x06f0) as u8) as char,
        _ => c,
    };
    text.chars().map(digit).collect()
}

fn whole_number(text: &str) -> Option<i64> {
    let value: f64 = western(text).parse().ok()?;
    (value.fract() == 0. && value.abs() < 1e15).then_some(value as i64)
}

/// The same for names that a person would take for one another: P1 and p-01, but not 1-1 and 11.
pub(crate) fn loosely(name: &str) -> String {
    let mut out = String::new();
    let mut parted = false;
    for c in western(name).to_lowercase().chars() {
        if !c.is_alphanumeric() {
            parted = true;
            continue;
        }
        let after_digit = out.ends_with(|b: char| b.is_ascii_digit());
        if c.is_ascii_digit() && after_digit && parted {
            out.push(' ');
        } else if c.is_ascii_digit() && ends_in_lone_zero(&out) {
            // A zero in front of other digits says nothing.
            out.pop();
        }
        parted = false;
        out.push(c);
    }
    out
}

fn ends_in_lone_zero(text: &str) -> bool {
    let mut back = text.chars().rev();
    back.next() == Some('0') && back.next().is_none_or(|c| !c.is_ascii_digit())
}

struct Filled {
    table: Table,
}

impl Filled {
    fn place(&self, name: &str) -> Option<usize> {
        let name = tidy(&without_marks(name));
        (self.table.names.iter()).position(|n| tidy(&without_marks(n)) == name)
    }

    /// Which rows have an answer to a question of the study. When one of the questions is not in the file, a column that
    /// the study does not know can hold its answers; otherwise it is the researcher's own, such as the class.
    fn answered(&self, study: &Dictionary) -> Vec<bool> {
        let places = |codes: bool| -> Vec<Option<usize>> {
            let of = study.columns.iter().filter(|c| c.holds.is_code() == codes);
            of.map(|c| self.place(&c.name)).collect()
        };
        let (codes, questions) = (places(true), places(false));
        let any_other = questions.contains(&None);
        // The answers can stand in the second of two columns with one name.
        let is_copy = |i: usize| {
            let first = first_copy(&self.table.names[i]).and_then(|n| self.place(n));
            first.is_some() && questions.contains(&first)
        };
        let copies: Vec<bool> = (0..self.table.names.len()).map(is_copy).collect();
        let counts = |i: usize| {
            let is_question = questions.contains(&Some(i)) || copies.get(i) == Some(&true);
            is_question || any_other && !codes.contains(&Some(i))
        };
        let has_answer = |row: &Vec<String>| {
            let mut cells = row.iter().enumerate();
            cells.any(|(i, cell)| counts(i) && !is_missing(&tidy(&without_marks(cell))))
        };
        self.table.rows.iter().map(has_answer).collect()
    }

    /// Leaves out the rows without any answer, and says how many there were.
    fn leave_waiting(&mut self, study: &Dictionary) -> usize {
        let mut answered = self.answered(study).into_iter();
        let mut keep = answered.clone();
        let before = self.table.rows.len();
        self.table.rows.retain(|_| answered.next() == Some(true));
        self.table.numbers.retain(|_| keep.next() == Some(true));
        before - self.table.rows.len()
    }

    /// The cells of a column with the number of their row. An empty one is `None`.
    fn cells(&self, place: usize) -> impl Iterator<Item = (usize, Option<String>)> + '_ {
        self.table
            .rows
            .iter()
            .zip(&self.table.numbers)
            .map(move |(row, number)| {
                let text = tidy(&without_marks(&row[place]));
                (*number, (!is_missing(&text)).then_some(text))
            })
    }
}

/// Texts in the order in which they come, each with its rows.
#[derive(Default)]
struct Places {
    order: Vec<String>,
    rows: BTreeMap<String, Vec<usize>>,
}

impl Places {
    fn add(&mut self, text: String, row: usize) {
        let rows = self.rows.entry(text.clone()).or_default();
        if rows.is_empty() {
            self.order.push(text);
        }
        rows.push(row);
    }

    fn found(&self, keep: impl Fn(&[usize]) -> bool) -> (Vec<Found>, usize) {
        let all: Vec<&String> = (self.order.iter())
            .filter(|t| keep(&self.rows[*t]))
            .collect();
        let listed = all.iter().take(MAX_LISTED).map(|t| Found {
            text: t.to_string(),
            rows: self.rows[*t].iter().copied().take(MAX_LISTED).collect(),
            count: self.rows[*t].len(),
        });
        (listed.collect(), all.len())
    }

    fn alike(&self, column: &str) -> Vec<Alike> {
        let mut groups: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for name in &self.order {
            groups.entry(loosely(name)).or_default().push(name.clone());
        }
        let several = groups.into_values().filter(|names| names.len() > 1);
        several
            .take(MAX_LISTED)
            .map(|names| Alike {
                column: column.to_string(),
                names,
            })
            .collect()
    }
}

fn same_letters(a: &str, b: &str) -> bool {
    tidy(a).to_lowercase() == tidy(b).to_lowercase()
}

fn check_answers(filled: &Filled, column: &Meaning, no_answer: Option<i64>) -> Option<ColumnCheck> {
    let place = filled.place(&column.name)?;
    let (mut empty, mut coded, mut numbers, mut words) = (0, 0, 0, 0);
    let mut unknown = Places::default();
    let code = no_answer.filter(|_| takes_code(column));
    for (row, cell) in filled.cells(place) {
        let Some(text) = cell else {
            empty += 1;
            continue;
        };
        let number = whole_number(&text);
        if number.is_some() && number == code {
            coded += 1;
        } else if (column.answers.iter()).any(|a| a.value.is_some() && a.value == number) {
            numbers += 1;
        } else if (column.answers.iter()).any(|a| !a.text.is_empty() && tidy(&a.text) == text) {
            words += 1;
        } else if !column.answers.is_empty() {
            unknown.add(text, row);
        }
    }
    let spelled = (unknown.order.iter())
        .filter_map(|text| {
            let same = |a: &&Answer| same_letters(&a.text, text);
            Some([text.clone(), tidy(&column.answers.iter().find(same)?.text)])
        })
        .take(MAX_LISTED)
        .collect();
    let (unknown, unknown_total) = unknown.found(|_| true);
    Some(ColumnCheck {
        name: column.name.clone(),
        empty,
        no_answer: coded,
        unknown,
        unknown_total,
        spelled,
        mixed: numbers > 0 && words > 0,
    })
}

/// Compares a filled sheet with its study. The file is only read, and nothing in it is changed.
pub fn check(path: &Path, sheet: Option<&str>, dictionary: &Value) -> CoreResult<SheetCheck> {
    let study = read_dictionary(dictionary)?;
    let (table, silent) = match look_at_table(path, sheet, true) {
        // A page with one line, such as a cover, is no table. The first one that is a table is taken.
        Err(e) if sheet.is_none() => {
            let pages = read_page(path, None).map(|p| p.sheets).unwrap_or_default();
            let mut tables = pages.iter().map(|p| look_at_table(path, Some(p), true));
            tables.find_map(Result::ok).ok_or(e)?
        }
        read => read?,
    };
    let mut filled = Filled { table };
    let waiting = filled.leave_waiting(&study);
    if !filled.table.rows.is_empty() {
        // An empty sheet that is saved later must not take the place of these answers.
        crate::output_file::protect(path);
    }
    let known: HashSet<String> = (study.columns.iter())
        .map(|c| tidy(&without_marks(&c.name)))
        .collect();
    let missing: Vec<String> = (study.columns.iter())
        .filter(|c| filled.place(&c.name).is_none())
        .map(|c| c.name.clone())
        .collect();
    let first_of = |name: &str| {
        let first = first_copy(name)?;
        known
            .contains(&tidy(&without_marks(first)))
            .then(|| first.to_string())
    };
    let (mut extra, mut doubled) = (vec![], vec![]);
    for name in &filled.table.names {
        if known.contains(&tidy(&without_marks(name))) {
            continue;
        }
        match first_of(name) {
            Some(first) if doubled.contains(&first) => {}
            Some(first) => doubled.push(first),
            None => extra.push(name.clone()),
        }
    }
    let asked = (study.columns.iter()).filter(|c| !c.holds.is_code() || c.holds == Holds::Role);
    let columns = asked
        .filter_map(|c| check_answers(&filled, c, study.no_answer))
        .filter(|c| c.empty + c.no_answer + c.unknown_total > 0 || c.mixed)
        .collect();
    let of = |holds| study.columns.iter().find(|c| c.holds == holds);
    let mut alike = vec![];

    let mut names_of = |holds| {
        let column: &Meaning = of(holds)?;
        let place = filled.place(&column.name)?;
        let (mut names, mut unnamed) = (Places::default(), vec![]);
        for (row, cell) in filled.cells(place) {
            match cell {
                Some(name) => names.add(name, row),
                None => unnamed.push(row),
            }
        }
        alike.extend(names.alike(&column.name));
        Some((names, unnamed))
    };
    let people = names_of(Holds::Person);
    let pairs = names_of(Holds::Pair);
    let places = names_of(Holds::Place);

    let (people_twice, people_twice_total) = people
        .as_ref()
        .map_or((vec![], 0), |(names, _)| names.found(|rows| rows.len() > 1));
    let role = of(Holds::Role).and_then(|c| Some((c, filled.place(&c.name)?)));
    let mut problems: Vec<PairCheck> = vec![];
    let mut counted = None;
    let mut pairs_unnamed = vec![];
    if let (Some((names, unnamed)), Some((column, place))) = (pairs, role) {
        let roles: BTreeMap<usize, Option<usize>> = (filled.cells(place))
            .map(|(row, cell)| {
                let is = |a: &Answer, text: &str| {
                    same_letters(&a.text, text)
                        || (a.value.is_some() && a.value == whole_number(text))
                };
                let at = cell.and_then(|t| column.answers.iter().position(|a| is(a, &t)));
                (row, at)
            })
            .collect();
        counted = Some(names.order.len());
        let mut place_of: BTreeMap<usize, &String> = BTreeMap::new();
        for (place, rows) in places.iter().flat_map(|(names, _)| &names.rows) {
            place_of.extend(rows.iter().map(|row| (*row, place)));
        }
        for name in &names.order {
            let rows = &names.rows[name];
            let count = |role| rows.iter().filter(|r| roles[r] == role).count();
            let (none, first, second) = (count(None), count(Some(0)), count(Some(1)));
            let problem = match (none, first, second) {
                (0, 1, 1) => match (place_of.get(&rows[0]), place_of.get(&rows[1])) {
                    (Some(a), Some(b)) if a != b => PairProblem::TwoPlaces,
                    _ => continue,
                },
                (0, ..=1, ..=1) => PairProblem::Half,
                (0, ..) => PairProblem::Twice,
                _ => PairProblem::NoRole,
            };
            let at = (problems.iter().position(|p| p.problem == problem)).unwrap_or_else(|| {
                problems.push(PairCheck {
                    problem,
                    total: 0,
                    pairs: vec![],
                });
                problems.len() - 1
            });
            problems[at].total += 1;
            if problems[at].pairs.len() < MAX_LISTED {
                problems[at].pairs.push(Found {
                    text: name.clone(),
                    rows: rows.iter().copied().take(MAX_LISTED).collect(),
                    count: rows.len(),
                });
            }
        }
        pairs_unnamed = unnamed;
    }
    let mut no_result: Vec<String> = vec![];
    for (_, column) in &silent.no_result {
        if !no_result.contains(column) {
            no_result.push(column.clone());
        }
    }
    let Table {
        sheet,
        sheets,
        rows,
        ..
    } = &filled.table;
    Ok(SheetCheck {
        file_name: file_name(path),
        sheet: sheet.clone(),
        sheets: sheets.clone(),
        rows: rows.len(),
        waiting,
        is_other: missing.len() == study.columns.len(),
        missing,
        extra,
        doubled,
        columns,
        people_twice,
        people_twice_total,
        people_unnamed: people.map(|(_, unnamed)| unnamed).unwrap_or_default(),
        pairs: counted,
        pair_problems: problems,
        pairs_unnamed,
        places_unnamed: places.map(|(_, unnamed)| unnamed).unwrap_or_default(),
        no_result,
        no_result_total: silent.no_result.len(),
        merged: BTreeSet::from_iter(silent.merged).into_iter().collect(),
        alike,
    })
}
