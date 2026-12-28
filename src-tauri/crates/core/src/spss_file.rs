//! SPSS data files. Opening reads .sav and .zsav. Saving writes the open data: the columns of the
//! file, the prepared ones after them, and the names of the answers. Codes that the person marked as
//! "no answer" stay in the file, declared as missing, which is how SPSS keeps them. What an SPSS file says
//! and the app has no use for, such as the kind of measurement, goes into the new file as it was.

use crate::as_written::{Change, What};
use crate::dataset::{
    build_dataset, extension, file_name, is_missing, is_no_number, order_kept, read_limited,
    without_marks, ColumnKind, ColumnSummary, Dataset, NoAnswer, SpssLabels, MAX_CELLS,
    MAX_COLUMNS, MAX_ROWS,
};
use crate::error::{CoreError, CoreResult};
use crate::mend::Mend;
use crate::output_file::replace;
use crate::prepare::Origin;
use crate::responses::latin_digits;
use crate::table_file::Reading;
use crate::written_numbers::Commas;
use ambers::constants::{
    FormatType, SpssFormat, TemporalKind, SPSS_EPOCH_OFFSET_DAYS, SPSS_EPOCH_OFFSET_SECONDS,
};
use ambers::{Compression, Measure, MissingSpec, SpssMetadata, Value};
use arrow::array::{Array, ArrayRef, AsArray, Float64Array, StringArray};
use arrow::datatypes::Float64Type;
use arrow::record_batch::RecordBatch;
use chrono::{DateTime, NaiveDate, NaiveDateTime, NaiveTime};
use encoding_rs::{WINDOWS_1252, WINDOWS_1256};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::io::Cursor;
use std::panic::AssertUnwindSafe;
use std::path::Path;
use std::sync::Arc;
use std::time::{Duration, Instant};

/// Limits of SPSS: bytes in a name, in the label of a variable and of a value, and codes that can
/// be declared as missing.
const NAME_BYTES: usize = 64;
const LABEL_BYTES: usize = 255;
const VALUE_LABEL_BYTES: usize = 120;
const MISSING_CODES: usize = 3;
/// Bytes of a text that can be declared as missing, of the label of the file, and of a line of its notes.
const MISSING_BYTES: usize = 8;
const FILE_LABEL_BYTES: usize = 64;
const NOTE_BYTES: usize = 80;
const TEXT_BYTES: usize = 32_767;
/// A longer heading is a question, which belongs in the label.
const NAME_LETTERS: usize = 32;
/// SPSS notes here whom a choice of cases left in.
const FILTER: &str = "filter_$";
const RESERVED: [&str; 13] = [
    "ALL", "AND", "BY", "EQ", "GE", "GT", "LE", "LT", "NE", "NOT", "OR", "TO", "WITH",
];

/// What an SPSS file says of its columns, for the file that is saved from it.
#[derive(Debug)]
pub struct FromSpss {
    meta: SpssMetadata,
    /// Its texts have to be read with Arabic letters.
    arabic: bool,
    /// Codes keep the spaces before them.
    as_written: bool,
    /// By the key of the column.
    columns: BTreeMap<String, Own>,
}

#[derive(Debug)]
struct Own {
    /// Its name in `meta`, and as the app reads it.
    name: String,
    called: String,
    /// The code behind each answer in words. Empty for numbers, and where an answer has two of them.
    codes: BTreeMap<String, String>,
    /// The number behind each answer whose name has its number beside it here, and the name in the file.
    apart: BTreeMap<i64, (String, String)>,
    /// Rows whose cell counts as empty although the file has something there, in their order.
    hidden: Vec<(usize, String)>,
    times: Option<Times>,
}

/// A column of days or times. SPSS holds them as seconds: those since 14 October 1582, or those that something
/// took.
#[derive(Debug)]
struct Times {
    seconds: Float64Array,
    /// How SPSS shows them, as the file writes it.
    shown: i32,
}

impl FromSpss {
    fn text(&self, text: &str) -> String {
        let arabic = self.arabic.then(|| as_arabic(text)).flatten();
        arabic.unwrap_or_else(|| text.to_string())
    }

    fn code(&self, code: &str) -> String {
        self.text(plain(code, self.as_written))
    }
}

/// SPSS fills a text up with spaces at its end. Those before it can tell two codes apart, which earlier versions
/// passed over.
fn plain(code: &str, as_written: bool) -> &str {
    match as_written {
        true => code.trim_end(),
        false => code.trim(),
    }
}

/// Reads a file that SPSS saved. Answers that it declares as missing come in as empty cells.
pub fn open_sav(path: &Path) -> CoreResult<Dataset> {
    open_sav_as(path, None)
}

/// The same in the way that is kept with the work, or in the way that suits a file that is new here.
pub fn open_sav_as(path: &Path, reading: Option<Reading>) -> CoreResult<Dataset> {
    let mut reading = reading.unwrap_or_default();
    let propose = std::mem::take(&mut reading.propose);
    let mut bytes = read_limited(path)?;
    let sha256 = crate::security::sha256_bytes(&bytes);
    let unreadable = || CoreError::data("sav_unreadable", "");
    // A damaged file must not close the app, whatever the reader makes of it.
    let read = AssertUnwindSafe(|| read_sav(&mut bytes));
    let read = std::panic::catch_unwind(read).map_err(|_| unreadable())?;
    let read = read.map_err(|_| unreadable())?;
    let (batch, meta, shown) = read.map_err(|e| CoreError::data(e, ""))?;

    let mut labels = SpssLabels::default();
    let mut names = Vec::new();
    let mut rows = vec![Vec::with_capacity(batch.num_columns()); batch.num_rows()];
    let mut text = 0;
    let mut changes = vec![];
    let mut columns = vec![];
    let is_number = |a: &&ArrayRef| a.as_primitive_opt::<Float64Type>().is_some();
    let all_known = batch.columns().iter().filter(is_number).count() == shown.len();
    let mut shown = shown.into_iter().filter(|_| all_known);
    for (field, array) in batch.schema().fields().iter().zip(batch.columns()) {
        let name = field.name();
        let format = meta.format(name).and_then(SpssFormat::from_string);
        let numbers = array.as_primitive_opt::<Float64Type>();
        let shown = numbers.and_then(|_| shown.next());
        let kind = format
            .as_ref()
            .and_then(|f| f.format_type.temporal_kind())
            .filter(|_| numbers.is_some());
        let mut note = |what, example: String, cells| {
            changes.push(Change {
                what,
                column: name.clone(),
                example,
                cells,
            })
        };
        let missing = meta.variable_missing_values.get(name);
        let mut own = Own {
            name: name.clone(),
            called: name.clone(),
            codes: BTreeMap::new(),
            apart: BTreeMap::new(),
            hidden: vec![],
            times: kind
                .and(numbers.zip(format))
                .map(|(seconds, format)| Times {
                    seconds: seconds.clone(),
                    shown: shown.unwrap_or(format.to_packed()),
                }),
        };
        if let (Some(kind), Some(numbers), false) = (kind, numbers, reading.as_written) {
            let numbers = numbers.iter().flatten().filter(|v| v.is_finite());
            let other = |v: &f64| {
                let before = day_before(kind, *v);
                before.is_none() || before != time_text(kind, *v)
            };
            let mut others = numbers.filter(other);
            if let Some(first) = others.next() {
                let example = day_before(kind, first).unwrap_or_else(|| first.to_string());
                note(What::OldTimes, example, 1 + others.count());
            }
        }
        // Words such as "NA", which count as empty cells too.
        let mut unsaid = vec![];
        let cells = cells(array, missing, kind, reading.as_written).ok_or_else(unreadable)?;
        for (number, (row, cell)) in rows.iter_mut().zip(cells).enumerate() {
            row.push(match cell {
                Cell::Said(cell) => {
                    let said = cell.trim();
                    if !said.is_empty() && (is_missing(said) || is_no_number(said)) {
                        unsaid.push((number, cell.clone()));
                    }
                    text += cell.len();
                    cell
                }
                Cell::Missing(code) => {
                    text += code.len();
                    own.hidden.push((number, code));
                    String::new()
                }
            });
        }
        if !own.hidden.is_empty() {
            let codes: BTreeSet<&str> = own.hidden.iter().map(|(_, c)| c.as_str()).collect();
            let codes: Vec<&str> = codes.into_iter().take(MISSING_CODES).collect();
            note(What::Missing, codes.join(", "), own.hidden.len());
        }
        names.push(name.clone());
        let about = meta.variable_labels.get(name).map(|l| l.trim().to_string());
        labels.descriptions.push(about.filter(|l| !l.is_empty()));
        let mut answers = BTreeMap::new();
        let mut words = BTreeMap::new();
        let mut decimals = vec![];
        for (value, text) in meta.variable_value_labels.get(name).into_iter().flatten() {
            let text = text.trim();
            match value {
                Value::Numeric(v) if v.fract() == 0.0 => {
                    answers.insert(*v as i64, text.to_string());
                }
                Value::Numeric(v) => decimals.push(format!("{v} = {text}")),
                Value::String(code) if !text.is_empty() => {
                    let code = plain(code, reading.as_written);
                    // For a column of such codes that is read as numbers.
                    if let Some(number) = code.trim().parse().ok().filter(|_| reading.as_written) {
                        answers.insert(number, text.to_string());
                    }
                    words.insert(code.to_string(), text.to_string());
                }
                _ => {}
            }
        }
        if let Some(first) = decimals.first() {
            note(What::Decimals, first.clone(), decimals.len());
        }
        if numbers.is_some() && kind.is_none() {
            // Nobody has a code that counts as no answer, so it shares its name with nobody.
            let specs = missing.map(Vec::as_slice).unwrap_or_default();
            let named = answers
                .iter()
                .filter(|(code, text)| !text.is_empty() && !is_declared(specs, **code as f64));
            let mut apart: BTreeMap<String, String> =
                named.map(|(c, t)| (c.to_string(), t.clone())).collect();
            let cells = || rows.iter().filter_map(|row| row.last());
            let same = tell_apart(&mut apart, cells().map(String::as_str));
            let given: BTreeSet<&String> = cells().filter(|c| same.contains(*c)).collect();
            let count = cells().filter(|c| same.contains(*c)).count();
            if reading.names_apart {
                // A name without letters says less than the number.
                answers.retain(|_, text| !text.is_empty());
                for (code, text) in &mut answers {
                    let shown = apart.remove(&code.to_string());
                    if let Some(shown) = shown.filter(|shown| shown != text) {
                        let before = std::mem::replace(text, shown.clone());
                        own.apart.insert(*code, (shown, before));
                    }
                }
            }
            let of = |code: &&String| answers.get(&code.parse().ok()?).cloned();
            match given.first().and_then(of) {
                Some(first) if reading.names_apart => note(What::SameName, first, count),
                Some(first) if given.len() > 1 => note(What::OneName, first, count),
                _ => {}
            }
        }
        let mut named = false;
        // An empty text can have a name such as "Not asked". Declared as missing, it is no answer.
        let mut none_is_missing = false;
        if reading.as_written && numbers.is_none() {
            // The codes that have a name, or that mean no answer.
            let declared = missing.into_iter().flatten().filter_map(|m| match m {
                MissingSpec::StringValue(code) => Some(plain(code, true)),
                _ => None,
            });
            let declared: Vec<&str> = declared.collect();
            none_is_missing = declared.contains(&"");
            let codes: BTreeSet<&str> = words.keys().map(String::as_str).chain(declared).collect();
            // A space before a text counts only where the text is such a code with it or without it.
            for cell in rows.iter_mut().filter_map(|row| row.last_mut()) {
                let short = cell.trim();
                let is_code = || codes.contains(short) || codes.contains(cell.as_str());
                if cell.starts_with(' ') && !is_code() {
                    *cell = short.to_string();
                }
            }
            let cells = rows.iter().filter_map(|row| row.last());
            named = share_a_number(&codes, cells.map(String::as_str));
        }
        // A column of words has no codes to hang the labels on, so its answers are read by their labels.
        if !words.is_empty() {
            let cells = || rows.iter().filter_map(|row| row.last());
            let mut apart = words.clone();
            let same = tell_apart(&mut apart, cells().map(String::as_str));
            if let Some(first) = same.first().filter(|_| reading.as_written) {
                words = apart;
                let cells = cells().filter(|c| same.contains(*c)).count();
                note(What::SameName, words[first].clone(), cells);
            } else if !same.is_empty() {
                let name = |code: &String| without_marks(words.get(code).unwrap_or(code));
                let codes: BTreeSet<&String> = cells().filter(|c| !c.is_empty()).collect();
                let mut once = BTreeSet::new();
                let twice = codes
                    .into_iter()
                    .map(name)
                    .filter(|n| !once.insert(n.clone()));
                let twice: BTreeSet<String> = twice.collect();
                if let Some(first) = twice.first() {
                    let cells = cells().filter(|c| twice.contains(&name(c))).count();
                    note(What::OneAnswer, first.clone(), cells);
                }
            }
            for (number, cell) in (rows.iter_mut().filter_map(|row| row.last_mut())).enumerate() {
                // A code that counts as empty is no empty text.
                let is_code = || {
                    own.hidden
                        .binary_search_by_key(&number, |(n, _)| *n)
                        .is_ok()
                };
                if cell.is_empty() && reading.as_written && (none_is_missing || is_code()) {
                    continue;
                }
                if let Some(label) = words.get(cell.as_str()) {
                    text += label.len();
                    if text > MAX_TEXT_BYTES {
                        return Err(CoreError::data("file_unpacks_too_large", ""));
                    }
                    let code = std::mem::replace(cell, label.clone());
                    named |= reading.as_written && *label != code.trim();
                    if is_missing(label) {
                        unsaid.push((number, code));
                    }
                }
            }
            if same.is_empty() || reading.as_written {
                own.codes = words.into_iter().map(|(code, name)| (name, code)).collect();
            }
        }
        if text > MAX_TEXT_BYTES {
            return Err(CoreError::data("file_unpacks_too_large", ""));
        }
        labels.named.push(named);
        labels.values.push(answers);
        own.hidden.append(&mut unsaid);
        own.hidden.sort();
        own.hidden.dedup_by_key(|(number, _)| *number);
        columns.push(own);
    }
    let mut weight = meta.weight_variable.clone();
    let old_letters = propose && {
        let words = labels.values.iter().flat_map(|v| v.values());
        let texts = names.iter().chain(labels.descriptions.iter().flatten());
        reads_as_arabic(texts.chain(words).chain(rows.iter().flatten()))
    };
    reading = Reading {
        arabic_letters: reading.arabic_letters || old_letters,
        label_names: reading.label_names,
        answer_order: reading.answer_order,
        as_written: reading.as_written,
        names_apart: reading.names_apart,
        ..Reading::default()
    };
    if reading.arabic_letters {
        let words = labels.values.iter_mut().flat_map(|v| v.values_mut());
        let texts = names
            .iter_mut()
            .chain(labels.descriptions.iter_mut().flatten());
        let cells = rows.iter_mut().flatten().chain(weight.as_mut());
        let changes = (changes.iter_mut()).flat_map(|c| [&mut c.column, &mut c.example]);
        for text in texts.chain(words).chain(cells).chain(changes) {
            if let Some(arabic) = as_arabic(text) {
                *text = arabic;
            }
        }
    }
    let mut spss = FromSpss {
        meta,
        arabic: reading.arabic_letters,
        as_written: reading.as_written,
        columns: BTreeMap::new(),
    };
    for (i, mut own) in columns.into_iter().enumerate() {
        own.called = names[i].clone();
        let codes = own.codes.iter();
        // The answers as they stand in the table, without the marks that only tell the direction.
        let codes = codes.map(|(t, c)| (without_marks(&spss.text(t)), spss.text(c)));
        own.codes = codes.collect();
        for (_, code) in &mut own.hidden {
            *code = spss.text(code);
        }
        for (shown, before) in own.apart.values_mut() {
            (*shown, *before) = (spss.text(shown), spss.text(before));
        }
        spss.columns.insert(format!("V{}", i + 1), own);
    }
    // SPSS numbers its rows from 1, without a row for the names.
    let grid = std::iter::once(names).chain(rows).enumerate().collect();
    let table = crate::table_file::split(grid, None, false)?;
    let mut data = build_dataset(
        table,
        file_name(path),
        sha256,
        Commas::default(),
        labels,
        reading,
    )?;
    changes.append(&mut data.summary.changes);
    reading.answer_order = order_kept(&data, reading.answer_order);
    // Text that holds only numbers was read as numbers.
    for (i, field) in batch.schema().fields().iter().enumerate() {
        let format = spss.meta.format(field.name()).unwrap_or_default();
        let about = &mut data.summary.columns[i];
        about.no_answer = no_answer(&spss, field.name(), about.kind);
        let told = |c: &Change| c.what == What::Numbers && c.column == about.name;
        let is_numbers = about.kind == ColumnKind::Numeric && about.valid > 0;
        if is_text(format) && is_numbers && !changes.iter().any(told) {
            let first = data.columns[i].values.iter().flatten().next();
            changes.push(Change {
                what: What::Numbers,
                column: about.name.clone(),
                example: first.map(f64::to_string).unwrap_or_default(),
                cells: about.valid,
            });
        }
    }
    data.spss = Some(Arc::new(spss));
    // A weight of 1 for everybody changes nothing.
    data.summary.weighted_by = weight.filter(|weight| {
        let column = data.summary.columns.iter().position(|c| c.name == *weight);
        column.is_none_or(|i| data.columns[i].values.iter().any(|v| *v != Some(1.0)))
    });
    if reading.label_names {
        reading.label_names = call_by_question(&mut data.summary.columns);
        let columns = &data.summary.columns;
        let called = |name: &str| (columns.iter()).find(|c| c.own_name() == name);
        let weight = data.summary.weighted_by.as_mut();
        for name in changes.iter_mut().map(|c| &mut c.column).chain(weight) {
            if let Some(about) = called(name) {
                *name = about.name.clone();
            }
        }
    }
    data.summary.reading = Some(reading).filter(|r| *r != Reading::default());
    data.summary.changes = changes;
    Ok(data)
}

fn is_text(format: &str) -> bool {
    format.starts_with('A') && !format.starts_with("ADATE")
}

/// Whether one of these codes and another text, such as 09 and 9, would be one number.
fn share_a_number<'a>(codes: &BTreeSet<&'a str>, mut cells: impl Iterator<Item = &'a str>) -> bool {
    let number = |text: &str| {
        let number = latin_digits(text).trim().parse::<f64>().ok();
        number.filter(|n| n.is_finite())
    };
    let numbers = codes
        .iter()
        .filter_map(|c| Some((number(c)?.to_bits(), *c)));
    let found: BTreeMap<u64, &str> = numbers.clone().collect();
    found.len() < numbers.count()
        || cells.any(|cell| {
            let code = number(cell).and_then(|n| found.get(&n.to_bits()));
            code.is_some_and(|code| *code != cell)
        })
}

/// Two codes with one name, such as N and S for "Other", are two answers. The code stands beside such a
/// name then. Gives these codes back.
fn tell_apart<'a>(
    words: &mut BTreeMap<String, String>,
    cells: impl Iterator<Item = &'a str>,
) -> BTreeSet<String> {
    // An answer without a name is shown as its code, and that can be the name of another one.
    let mut bare: BTreeSet<&str> = cells.collect();
    bare.retain(|c| !c.is_empty() && !words.contains_key(*c));
    let mut same = BTreeSet::new();
    // "Other (N)" can be the name of a third code, so once is not always enough.
    for _ in 0..3 {
        let mut times: BTreeMap<String, usize> = BTreeMap::new();
        for name in words
            .values()
            .map(String::as_str)
            .chain(bare.iter().copied())
        {
            *times.entry(without_marks(name)).or_default() += 1;
        }
        for (code, name) in words.iter_mut() {
            if times[&without_marks(name)] > 1 {
                *name = format!("{name} ({code})");
                same.insert(code.clone());
            }
        }
    }
    same
}

/// Results say what was asked, and not `a1`. The name of the file stays beside it. Of two columns with one
/// question the first is called by it, so that every name still means one column.
fn call_by_question(columns: &mut [ColumnSummary]) -> bool {
    let mut taken: BTreeSet<String> = columns.iter().map(|c| c.name.clone()).collect();
    let mut any = false;
    for about in columns.iter_mut().filter(|c| c.name != FILTER) {
        let Some(question) = &about.description else {
            continue;
        };
        let question = question.split_whitespace().collect::<Vec<_>>().join(" ");
        if taken.insert(question.clone()) {
            about.code = Some(std::mem::replace(&mut about.name, question));
            about.description = None;
            any = true;
        }
    }
    any
}

/// The text as an old Arabic Windows wrote it, when it was read with Western letters: "ÇáäæÚ" is "النوع".
/// Both sets have 256 signs, so nothing is lost on the way. `None` when nothing changes.
fn as_arabic(text: &str) -> Option<String> {
    if text.is_ascii() {
        return None;
    }
    let (bytes, _, strange) = WINDOWS_1252.encode(text);
    let (arabic, _) = WINDOWS_1256.decode_without_bom_handling(&bytes);
    (!strange && arabic != text).then(|| arabic.into_owned())
}

/// Files that do not say which letters they use are read with Western ones. No language written with those
/// has words of accented letters alone, and those of another alphabet do not all turn into Arabic letters.
fn reads_as_arabic<'a>(texts: impl Iterator<Item = &'a String>) -> bool {
    let is_arabic = |c: char| matches!(c, '\u{621}'..='\u{6d3}');
    let (mut arabic, mut other) = (0usize, 0usize);
    for text in texts.filter(|t| !t.is_ascii()) {
        let words = text.split(|c: char| !(c.is_ascii_alphabetic() || c >= '\u{c0}'));
        for word in words.filter(|w| !w.is_ascii()) {
            match as_arabic(word) {
                Some(w) if w.chars().all(is_arabic) => {
                    arabic += usize::from(w.chars().nth(2).is_some());
                }
                _ => other += 1,
            }
        }
    }
    arabic > 4 * other
}

/// Names of answers, once for each column that has them. A long list of towns or professions has some
/// thousands.
const MAX_ANSWER_NAMES: u64 = 2_000_000;
/// Bytes of one row that are unpacked together, and of all rows. Text is as wide in there as the widest
/// answer may be.
const BATCH_BYTES: usize = 64 << 20;
const MAX_ROW_BYTES: u64 = 24 << 30;
const LONGEST_READING: Duration = Duration::from_secs(240);
/// What is kept of the rows in memory, and the texts of all cells.
const MAX_KEPT_BYTES: usize = 1 << 30;
const MAX_TEXT_BYTES: usize = 500 << 20;

/// A few bytes at a place of an SPSS file, in the order that the file says it uses.
struct Places<'a> {
    bytes: &'a [u8],
    at: usize,
    turned: bool,
}

impl Places<'_> {
    fn take<const N: usize>(&mut self) -> Option<[u8; N]> {
        let mut taken: [u8; N] = *self.bytes.get(self.at..)?.first_chunk()?;
        self.at += N;
        if self.turned {
            taken.reverse();
        }
        Some(taken)
    }

    fn number(&mut self) -> Option<i32> {
        self.take().map(i32::from_le_bytes)
    }

    fn long(&mut self) -> Option<i64> {
        self.take().map(i64::from_le_bytes)
    }

    fn count(&mut self) -> Option<usize> {
        self.number()?.try_into().ok()
    }

    fn skip(&mut self, bytes: usize) -> Option<()> {
        self.at = self.at.checked_add(bytes)?;
        (self.at <= self.bytes.len()).then_some(())
    }
}

/// What the first part of an SPSS file says of the rest, and where it says it.
struct Shape {
    /// The bytes that a row takes once it is unpacked.
    row_bytes: usize,
    turned: bool,
    /// For each column of numbers the place that tells how SPSS shows it, and what stands there.
    shown: Vec<(usize, i32)>,
    /// Where the first part ends.
    end: usize,
}

/// `None` for a file that breaks off, and a code for one that the reader would grow with: it gives each column
/// a copy of the names of its answers, and it makes room for a packed block as the file asks.
fn shape(bytes: &[u8]) -> Option<Result<Shape, &'static str>> {
    const TOO_LARGE: Option<Result<Shape, &str>> = Some(Err("file_unpacks_too_large"));
    /// Each record of a column can make the reader look at all others.
    const MOST_STEPS: u64 = 10_000_000_000;
    /// The same for each name in a question with several answers.
    const MOST_LOOKS: u64 = 2_000_000_000;
    const ZLIB: i32 = 2;
    let mut file = Places {
        bytes,
        at: 64,
        turned: false,
    };
    file.turned = !matches!(file.number()?, 2 | 3);
    file.skip(4)?;
    let zlib = file.number()? == ZLIB;
    file.at = 176;
    let (mut records, mut columns, mut names, mut sets) = (0u64, 0u64, 0u64, 0u64);
    let mut shown = vec![];
    let end = loop {
        let begin = file.at;
        match file.number()? {
            2 => {
                let (width, labelled, missing) = (file.number()?, file.number()?, file.number()?);
                let (place, print) = (file.at, file.number()?);
                if width == 0 {
                    shown.push((place, print));
                }
                file.skip(12)?;
                if labelled == 1 {
                    let label = file.count()?;
                    file.skip(label.checked_next_multiple_of(4)?)?;
                }
                file.skip(8 * missing.unsigned_abs() as usize)?;
                records += 1;
                columns += u64::from(width >= 0);
            }
            3 => {
                let count = file.count()?;
                for _ in 0..count {
                    file.skip(8)?;
                    let [length] = file.take()?;
                    file.skip((usize::from(length) + 1).next_multiple_of(8) - 1)?;
                }
                (file.number()? == 4).then_some(())?;
                let shown = file.count()?;
                file.skip(shown.checked_mul(4)?)?;
                names = names.saturating_add(count as u64 * shown as u64);
            }
            6 => {
                let lines = file.count()?;
                file.skip(lines.checked_mul(80)?)?;
            }
            7 => {
                let kind = file.number()?;
                let (size, count) = (file.number()?, file.number()?);
                if matches!(kind, 7 | 19) {
                    // A name and the space after it.
                    sets += u64::from(size.unsigned_abs()) * u64::from(count.unsigned_abs()) / 2;
                }
                // The reader does not ask how long these are.
                file.skip(match kind {
                    3 => 32,
                    4 => 24,
                    11 if count % 3 == 0 => 4 * usize::try_from(count).ok()?,
                    11 => 4 * (usize::try_from(count).ok()? / 2 * 2),
                    _ => usize::try_from(size.checked_mul(count)?).ok()?,
                })?;
            }
            999 => break begin,
            _ => return None,
        }
    };
    file.number()?;
    if names > MAX_ANSWER_NAMES
        || records.saturating_mul(columns) > MOST_STEPS
        || sets.saturating_mul(columns) > MOST_LOOKS
    {
        return TOO_LARGE;
    }
    if zlib {
        file.long()?;
        file.at = file.long()?.try_into().ok()?;
        file.skip(16)?;
        file.number()?;
        let mut all = 0;
        for _ in 0..file.count()? {
            file.skip(16)?;
            let size = file.count()?;
            file.number()?;
            all += size as u64;
            if size > BATCH_BYTES || all > MAX_ROW_BYTES {
                return TOO_LARGE;
            }
        }
    }
    Some(Ok(Shape {
        row_bytes: 8 * records.max(1) as usize,
        turned: file.turned,
        shown,
        end,
    }))
}

fn kind_shown(shown: i32) -> Option<TemporalKind> {
    SpssFormat::from_packed(shown)?.format_type.temporal_kind()
}

/// The rows of a file with the way that each column of numbers is shown, or the code that says why it is more
/// than the app can open. Days and times come as the seconds that the file holds.
type Read = Result<(RecordBatch, SpssMetadata, Vec<i32>), &'static str>;

fn read_sav(bytes: &mut [u8]) -> ambers::error::Result<Read> {
    let start = Instant::now();
    let shape =
        shape(bytes).ok_or_else(|| ambers::error::SpssError::InvalidDictionary(String::new()))?;
    let shape = match shape {
        Ok(shape) => shape,
        Err(code) => return Ok(Err(code)),
    };
    let row_bytes = shape.row_bytes;
    // The reader would make days of the seconds, and drop the time of the day or go to the day after. It leaves
    // them alone in a column of plain numbers.
    let times = || (shape.shown.iter()).filter(|(_, shown)| kind_shown(*shown).is_some());
    let mut meta = None;
    if times().next().is_some() {
        let scanner = ambers::scan_sav_from_reader(Cursor::new(&*bytes), usize::MAX)?;
        meta = Some(scanner.metadata().clone());
    }
    for (place, _) in times() {
        show(bytes, *place, shape.turned, PLAIN);
    }
    let mut scanner = ambers::scan_sav_from_reader(Cursor::new(&*bytes), usize::MAX)?;
    let schema = Arc::new(scanner.schema());
    let width = schema.fields().len();
    if width > MAX_COLUMNS {
        return Ok(Err("too_many_cells"));
    }
    let most = MAX_ROWS.min(MAX_CELLS / width.max(1));
    // The reader makes room for a thousand rows at least, however wide they are, so it gets a few at a time.
    let few = (BATCH_BYTES / row_bytes).max(1);
    let (mut batches, mut rows, mut kept) = (vec![], 0, 0);
    loop {
        scanner.limit((rows + few).min(most + 1));
        let Some(batch) = scanner.next_batch()? else {
            break;
        };
        rows += batch.num_rows();
        kept += batch.get_array_memory_size();
        let unpacked = rows as u64 * row_bytes as u64;
        if rows > most {
            return Ok(Err("too_many_cells"));
        }
        let too_long = start.elapsed() > LONGEST_READING;
        if kept > MAX_KEPT_BYTES || unpacked > MAX_ROW_BYTES || too_long {
            return Ok(Err("file_unpacks_too_large"));
        }
        batches.push(batch);
    }
    let batch = arrow::compute::concat_batches(&schema, &batches)?;
    let meta = meta.unwrap_or_else(|| scanner.metadata().clone());
    let shown = shape.shown.into_iter().map(|(_, shown)| shown).collect();
    Ok(Ok((batch, meta, shown)))
}

/// How SPSS shows a number with two decimals, as a file writes it.
const PLAIN: i32 = ((FormatType::F as i32) << 16) | (8 << 8) | 2;

fn show(bytes: &mut [u8], place: usize, turned: bool, shown: i32) {
    let written = match turned {
        true => shown.to_be_bytes(),
        false => shown.to_le_bytes(),
    };
    bytes[place..place + 4].copy_from_slice(&written);
}

enum Cell {
    Said(String),
    /// The file declares this answer as missing.
    Missing(String),
}

/// The cells of one column as text; days and times are written the way a person can read them.
fn cells<'a>(
    array: &'a ArrayRef,
    missing: Option<&'a Vec<MissingSpec>>,
    time: Option<TemporalKind>,
    as_written: bool,
) -> Option<Box<dyn Iterator<Item = Cell> + 'a>> {
    let specs = missing.map(Vec::as_slice).unwrap_or_default();
    if let Some(numbers) = array.as_primitive_opt::<Float64Type>() {
        return Some(Box::new(numbers.iter().map(move |v| {
            let Some(v) = v.filter(|v| v.is_finite()) else {
                return Cell::Said(String::new());
            };
            match time {
                Some(kind) if !as_written => Cell::Said(day_before(kind, v).unwrap_or_default()),
                _ if is_declared(specs, v) => Cell::Missing(v.to_string()),
                // A number such as 99 among days is a code.
                Some(kind) => Cell::Said(time_text(kind, v).unwrap_or_else(|| v.to_string())),
                None => Cell::Said(v.to_string()),
            }
        })));
    }
    let texts = array.as_string_view_opt()?;
    Some(Box::new(texts.iter().map(move |text| {
        // A long text can end in the middle of a letter.
        let text = text.unwrap_or_default().trim_end_matches('\u{fffd}');
        let text = plain(text, as_written);
        let declared = |m: &MissingSpec| matches!(m, MissingSpec::StringValue(s) if plain(s, as_written) == text);
        match !text.is_empty() && specs.iter().any(declared) {
            true => Cell::Missing(text.to_string()),
            false => Cell::Said(text.to_string()),
        }
    })))
}

const DAY: f64 = 86_400.0;
/// SPSS writes "and all lower ones" and "and all higher ones" as the last numbers that there are.
const NO_END: f64 = 1e300;
const MOMENT: &str = "%Y-%m-%d %H:%M:%S%.f";
const MINUTE: &str = "%Y-%m-%d %H:%M";

/// What the file declares as no answer in this column, as the cells were read.
fn no_answer(spss: &FromSpss, name: &str, read_as: ColumnKind) -> Vec<NoAnswer> {
    let format = spss.meta.format(name).and_then(SpssFormat::from_string);
    let time = format.and_then(|f| f.format_type.temporal_kind());
    let specs = spss.meta.variable_missing_values.get(name);
    // Work from before was done with such days as answers.
    let counts = time.is_none() || spss.as_written;
    let shown = |v: f64| time.and_then(|kind| time_text(kind, v));
    let end = |v: &f64| (v.abs() < NO_END).then(|| shown(*v).unwrap_or_else(|| v.to_string()));
    let labels = || spss.meta.value_labels(name).into_iter().flatten();
    let named = |is_it: &dyn Fn(&Value) -> bool| {
        let label = labels().find(|(value, _)| is_it(value));
        label.map(|(_, text)| spss.text(text.trim()))
    };
    let specs = specs.into_iter().flatten().filter(|_| counts);
    let told = specs.filter_map(|spec| match spec {
        MissingSpec::Value(v) if time.is_none() => v.is_finite().then_some(NoAnswer::Number(*v)),
        MissingSpec::Value(v) => Some(NoAnswer::Text {
            text: end(v)?,
            name: named(&|value| matches!(value, Value::Numeric(x) if x == v)),
        }),
        MissingSpec::Range { lo, hi } => (lo <= hi).then(|| NoAnswer::Between {
            from: end(lo),
            to: end(hi),
        }),
        MissingSpec::StringValue(code) => {
            let code = plain(code, spss.as_written);
            // "NaN" can be read as a number, and is none.
            let number = code.trim().parse().ok().filter(|n: &f64| n.is_finite());
            match number.filter(|_| read_as == ColumnKind::Numeric) {
                Some(number) => Some(NoAnswer::Number(number)),
                None => (!code.is_empty()).then(|| NoAnswer::Text {
                    text: spss.text(code),
                    name: named(&|value| {
                        matches!(value, Value::String(x) if plain(x, spss.as_written) == code)
                    }),
                }),
            }
        }
    });
    told.collect()
}

/// A day or a time as a person writes it. A time that SPSS hides behind a day stands beside it. `None` for a
/// number that is none.
fn time_text(kind: TemporalKind, seconds: f64) -> Option<String> {
    /// The first day of the year 10000, and the longest time that can be counted in millionths of a second.
    const LAST: f64 = 265_621_680_000.0;
    const LONGEST: f64 = 9e12;
    if kind == TemporalKind::Duration {
        let micros = (seconds * 1e6).round() as i64;
        return (seconds.abs() <= LONGEST).then(|| clock(micros));
    }
    if !(DAY..LAST).contains(&seconds) {
        return None;
    }
    // A number has room for about two millionths of a second beside a day of our time.
    let micros = ((seconds - SPSS_EPOCH_OFFSET_SECONDS) * 1e5).round() as i64 * 10;
    let moment = DateTime::from_timestamp_micros(micros)?.naive_utc();
    let only_day = kind == TemporalKind::Date && moment.time() == NaiveTime::MIN;
    let how = if only_day { "%Y-%m-%d" } else { MOMENT };
    Some(moment.format(how).to_string())
}

/// The same as earlier versions read it, for the work that was done with them. They cut off what was
/// left of a day, which before 1970 leads to the day after.
fn day_before(kind: TemporalKind, seconds: f64) -> Option<String> {
    let micros = |from: f64| (seconds - from) * 1e6;
    match kind {
        TemporalKind::Date => {
            let days = seconds / DAY - SPSS_EPOCH_OFFSET_DAYS as f64;
            let days = (-719_162.0..=2_932_896.0).contains(&days).then_some(days)?;
            let day = NaiveDate::from_num_days_from_ce_opt(719_163 + days as i32)?;
            Some(day.to_string())
        }
        TemporalKind::Timestamp => {
            let micros = micros(SPSS_EPOCH_OFFSET_SECONDS);
            let years = -62_135_596_800_000_000.0..=253_402_300_799_999_999.0;
            let micros = years.contains(&micros).then_some(micros as i64)?;
            let moment = DateTime::from_timestamp_micros(micros)?.naive_utc();
            Some(moment.format(MOMENT).to_string())
        }
        TemporalKind::Duration => {
            let micros = micros(0.0);
            (micros.abs() <= 9e18).then(|| clock(micros as i64))
        }
    }
}

fn is_declared(specs: &[MissingSpec], v: f64) -> bool {
    specs.iter().any(|m| match m {
        MissingSpec::Value(x) => *x == v,
        MissingSpec::Range { lo, hi } => (*lo..=*hi).contains(&v),
        MissingSpec::StringValue(_) => false,
    })
}

/// A length of time as SPSS shows it, such as 10:10:10.
pub(crate) fn clock(micros: i64) -> String {
    let (sign, micros) = (if micros < 0 { "-" } else { "" }, micros.unsigned_abs());
    let seconds = micros / 1_000_000;
    let (h, m, s) = (seconds / 3600, seconds / 60 % 60, seconds % 60);
    let part = format!(".{:06}", micros % 1_000_000);
    format!(
        "{sign}{h:02}:{m:02}:{s:02}{}",
        part.trim_end_matches('0').trim_end_matches('.')
    )
}

fn cut(text: &str, bytes: usize) -> &str {
    let mut end = text.len().min(bytes);
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    &text[..end]
}

/// The heading as a name that SPSS accepts; `None` when only little of it would be left.
fn as_name(heading: &str) -> Option<String> {
    let heading = heading.trim();
    if heading.chars().count() > NAME_LETTERS {
        return None;
    }
    let mut name = String::new();
    for c in heading.chars() {
        if c.is_alphanumeric() || (c == '.' && !name.is_empty()) {
            name.push(c);
        } else if !name.is_empty() && !name.ends_with('_') {
            name.push('_');
        }
    }
    let name = cut(name.trim_end_matches(['.', '_']), NAME_BYTES - 4);
    if !name.chars().next()?.is_alphabetic() {
        return None;
    }
    let reserved = RESERVED.contains(&name.to_uppercase().as_str());
    Some(format!("{name}{}", if reserved { "_" } else { "" }))
}

/// One name for each column. SPSS takes `Q1` and `q1` for the same name.
fn names(data: &Dataset) -> Vec<String> {
    let mut used = BTreeSet::new();
    let columns = &data.summary.columns;
    columns
        .iter()
        .map(|c| {
            // Columns that the app made from one item keep its key, as in C4 for V4.
            // So do means of two people, except for scores.
            let own = match &c.origin {
                None | Some(Origin::Score { .. }) => true,
                Some(Origin::Pair { items, .. }) => !items.is_empty(),
                Some(Origin::Difference { .. }) => true,
                _ => false,
            };
            // A name that SPSS gave is one that it accepts, as long as it did not grow with other letters.
            let before = data.spss.as_ref().and_then(|s| s.columns.get(&c.key));
            let before = before.filter(|b| c.origin.is_none() && b.called == c.own_name());
            let before = before.map(|b| b.called.clone());
            let base = (before.filter(|name| name.len() <= NAME_BYTES))
                .or_else(|| own.then(|| as_name(c.own_name())).flatten())
                .unwrap_or_else(|| c.key.clone());
            let mut name = base.clone();
            let mut copy = 2;
            while !used.insert(name.to_uppercase()) {
                name = format!("{base}_{copy}");
                copy += 1;
            }
            name
        })
        .collect()
}

/// The codes that a column declares as missing: those of its file, and those that the person marked. SPSS
/// holds three of them, or a range and one more. Gives back whether all had room.
fn missing_specs(before: Vec<MissingSpec>, marked: &[f64]) -> (Vec<MissingSpec>, bool) {
    let mut specs = before;
    let mut fit = true;
    for code in marked.iter().copied() {
        if is_declared(&specs, code) {
            continue;
        }
        let ranges = specs.iter().any(|s| matches!(s, MissingSpec::Range { .. }));
        let room = if ranges { 2 } else { MISSING_CODES };
        if specs.len() < room {
            specs.push(MissingSpec::Value(code));
        } else {
            fit = false;
        }
    }
    (specs, fit)
}

/// Where the answers of a column come from: its key in the file, and for each row the rows behind it. The
/// same row stands there twice unless one column is for two people.
fn in_file(data: &Dataset, about: &ColumnSummary) -> Option<(String, Vec<[usize; 2]>)> {
    let base = data.file().unwrap_or(data);
    let in_place = || (0..base.summary.rows).map(|r| [r, r]).collect();
    let pairs = data.rows_in_base.clone().unwrap_or_else(in_place);
    if base.index_of(&about.key).is_some() {
        return about.origin.is_none().then(|| (about.key.clone(), pairs));
    }
    let side = usize::from(about.key.ends_with('b'));
    let key = about.key.strip_suffix(['a', 'b'])?;
    base.index_of(key)?;
    let own = pairs.iter().map(|p| [p[side]; 2]).collect();
    Some((key.to_string(), own))
}

/// What the file has behind a cell. Of a column for two people it stays only when both have it.
fn of_both<T: PartialEq>(rows: [usize; 2], code: impl Fn(usize) -> Option<T>) -> Option<T> {
    let first = code(rows[0])?;
    (rows[0] == rows[1] || code(rows[1]).as_ref() == Some(&first)).then_some(first)
}

/// Days and times in seconds, as SPSS holds them, when every filled cell is one. Each has to come back as it
/// was, so that no text is lost. `before`: how the file showed them.
fn seconds(cells: &[&str], before: Option<&str>) -> Option<(Vec<Option<f64>>, i32)> {
    let first_day = NaiveDate::from_ymd_opt(1582, 10, 14)?;
    let day = |cell: &str| {
        let day = NaiveDate::parse_from_str(cell, "%Y-%m-%d").ok()?;
        let same = day > first_day && day.format("%Y-%m-%d").to_string() == cell;
        same.then(|| (day - first_day).num_seconds() as f64)
    };
    let moment = |cell: &str| {
        let moment = NaiveDateTime::parse_from_str(cell, MOMENT).ok()?;
        let since = moment - first_day.and_hms_opt(0, 0, 0)?;
        let whole = cell.trim_end_matches('0');
        let written = moment.format(MOMENT).to_string();
        let same = moment.date() > first_day && written.trim_end_matches('0') == whole;
        same.then(|| since.num_microseconds())
            .flatten()
            .map(|m| m as f64 / 1e6)
    };
    // Many programs leave the seconds out.
    let minute = |cell: &str| {
        let moment = NaiveDateTime::parse_from_str(cell, MINUTE).ok()?;
        let since = moment - first_day.and_hms_opt(0, 0, 0)?;
        let same = moment.date() > first_day && moment.format(MINUTE).to_string() == cell;
        same.then(|| since.num_seconds() as f64)
    };
    let time = |cell: &str| {
        let (negative, plain) = match cell.strip_prefix('-') {
            Some(rest) => (true, rest),
            None => (false, cell),
        };
        let mut parts = plain.split(':');
        let (h, m) = (
            parts.next()?.parse::<i64>().ok()?,
            parts.next()?.parse::<i64>().ok()?,
        );
        let s: f64 = parts.next()?.parse().ok()?;
        if !(0..60).contains(&m) || !(0.0..60.0).contains(&s) {
            return None;
        }
        let rest = m * 60_000_000 + (s * 1e6).round() as i64;
        let micros = h.checked_mul(3_600_000_000)?.checked_add(rest)?;
        let micros = if negative { -micros } else { micros };
        let same = parts.next().is_none() && clock(micros) == cell;
        same.then_some(micros as f64 / 1e6)
    };
    let all = |read: &dyn Fn(&str) -> Option<f64>| -> Option<Vec<Option<f64>>> {
        let numbers = cells.iter().map(|c| match c.is_empty() {
            true => Some(None),
            false => read(c).map(Some),
        });
        numbers.collect()
    };
    let shows = |kinds: &[&str]| {
        let kind = |f: &&str| kinds.contains(&f.trim_end_matches(|c: char| !c.is_alphabetic()));
        before.filter(kind).map(str::to_string)
    };
    // SPSS shows parts of a second only when the format says so.
    let parts = cells.iter().filter_map(|c| c.split_once('.'));
    let parts = parts.map(|(_, part)| part.len()).max().unwrap_or(0);
    let shown = |name: &str, width: usize| match parts {
        0 => format!("{name}{width}"),
        _ => format!("{name}{}.{parts}", width + 1 + parts),
    };
    const DAYS: [&str; 8] = [
        "DATE", "ADATE", "EDATE", "SDATE", "JDATE", "MOYR", "QYR", "WKYR",
    ];
    let (found, format) = if let Some(days) = all(&day) {
        (days, shows(&DAYS).unwrap_or("SDATE10".into()))
    } else if let Some(moments) = all(&|c| moment(c).or_else(|| day(c))) {
        let format = shows(&["DATETIME", "YMDHMS"]).filter(|_| parts == 0);
        (moments, format.unwrap_or(shown("DATETIME", 20)))
    } else if let Some(minutes) = all(&|c| minute(c).or_else(|| day(c))) {
        (minutes, "DATETIME17".into())
    } else {
        let times = all(&time)?;
        let longest = cells.iter().filter_map(|c| c.split('.').next());
        let longest = longest.map(str::len).max().unwrap_or(0).max(8);
        let format = shows(&["TIME", "DTIME", "MTIME"]).filter(|_| parts == 0);
        (times, format.unwrap_or(shown("TIME", longest)))
    };
    Some((found, SpssFormat::from_string(&format)?.to_packed()))
}

fn is_time(format: &str) -> bool {
    let kind = SpssFormat::from_string(format).and_then(|f| f.format_type.temporal_kind());
    kind.is_some()
}

/// What the new file could not take, by the names of the columns.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SpssSaved {
    /// Their questions were too long, and were cut.
    pub questions: Vec<String>,
    /// The same for the names of their answers, and for the answers themselves.
    pub answers: Vec<String>,
    pub texts: Vec<String>,
    /// They have more codes for "no answer" than SPSS can declare, or longer ones, so some of these are empty
    /// cells now.
    pub missing: Vec<String>,
    /// The codes of their answers, the names of these, or what was declared as "no answer" are not all in the new
    /// file, because the app reads the column in another way, or the person mended it.
    pub left: Vec<String>,
    /// Questions with several answers whose columns are not all there any more.
    pub sets: Vec<String>,
    /// SPSS counts people by this column as soon as it opens the file, as it did in the file before.
    pub weighted_by: Option<String>,
    /// The file before did that by this column, and the new one does not: two people share a row now, or the
    /// person changed the column.
    pub weight_left: Option<String>,
}

pub fn save(data: &Dataset, dest: &Path) -> CoreResult<SpssSaved> {
    if extension(dest) != "sav" {
        return Err(CoreError::InvalidArgument(
            "The file name must end in .sav".into(),
        ));
    }
    // The person's own file is never changed, also when it is an SPSS file.
    if std::fs::read(dest).is_ok_and(|b| crate::security::sha256_bytes(&b) == data.sha256) {
        return Err(CoreError::data("save_over_source", ""));
    }
    let failed = |e: String| CoreError::data("data_save_failed", e);
    let (bytes, saved) = sav(data).map_err(failed)?;
    replace(dest, &bytes).map_err(|e| CoreError::not_saved("data_save_failed", e))?;
    Ok(saved)
}

/// Which of two people a column of a row of both is about, as its name ends: ` (mother)`.
fn who<'a>(data: &Dataset, about: &'a ColumnSummary) -> &'a str {
    let one = data.summary.joined.is_some() && about.key.ends_with(['a', 'b', 'd', 'g']);
    (about.name.rfind(" (").filter(|_| one)).map_or("", |at| &about.name[at..])
}

/// A label has room for 255 bytes. When the text is longer, its end stays: who it is about, and the unit.
/// Gives back too whether all of it had room.
fn label_with(text: &str, who: &str, ending: &str) -> (String, bool) {
    let body = text.strip_suffix(who).unwrap_or(text);
    let label = match LABEL_BYTES.checked_sub(ending.len()) {
        Some(room) if room > LABEL_BYTES / 2 => format!("{}{ending}", cut(body, room)),
        _ => cut(text, LABEL_BYTES).to_string(),
    };
    let fits = label.len() == body.len() + ending.len();
    (label, fits)
}

pub(crate) fn sav(data: &Dataset) -> Result<(Vec<u8>, SpssSaved), String> {
    let mut meta = SpssMetadata::default();
    let mut saved = SpssSaved::default();
    let mut arrays: Vec<(String, ArrayRef)> = Vec::new();
    let mut added = Added::default();
    /// Cuts the text, and notes the column in which that was needed.
    fn short<'a>(text: &'a str, bytes: usize, column: &str, cuts: &mut Vec<String>) -> &'a str {
        let short = cut(text, bytes);
        if short.len() < text.len() && cuts.last().is_none_or(|c| c != column) {
            cuts.push(column.to_string());
        }
        short
    }
    let spss = data.spss.as_deref();
    let names = names(data);
    let is_mended = |key: &str| {
        (data.preparation.mends.iter()).any(|m| match m {
            Mend::Numbers { column, .. } | Mend::Same { column, .. } => column == key,
        })
    };
    let mut befores = Vec::with_capacity(names.len());
    // By the name in the file before: the name in the new one.
    let mut still: BTreeMap<&str, &str> = BTreeMap::new();
    for (i, name) in names.iter().enumerate() {
        let (about, column) = (&data.summary.columns[i], &data.columns[i]);
        // A label has little room, and what is said of this column matters more than what it shares with others.
        let whole = |q: &String| format!("{q} [{}]", about.name);
        let asked = (about.question.as_ref().map(whole)).filter(|l| l.len() <= LABEL_BYTES);
        let label = about.description.clone().or(asked).or_else(|| {
            // The name of an item's number or reversed copy says which item it came from.
            (about.name != *name).then(|| about.name.clone())
        });
        let unit = about.unit.as_ref();
        let label = label.or(unit.map(|_| about.name.clone()));
        if let Some(label) = label {
            // A grid already says it with the name of its item.
            let who = Some(who(data, about)).filter(|w| label.ends_with(w) || !label.contains(w));
            let who = who.unwrap_or("");
            let ending = unit.map_or(who.to_string(), |u| format!("{who} [{u}]"));
            let (label, fits) = label_with(&label, who, &ending);
            if !fits {
                saved.questions.push(about.name.clone());
            }
            meta.variable_labels.insert(name.clone(), label);
        }

        let place = in_file(data, about);
        let key = place.as_ref().map(|(key, _)| key.as_str());
        let mended = key.is_some_and(is_mended);
        let own = (key.zip(spss)).and_then(|(key, s)| Some((s, s.columns.get(key)?)));
        befores.push(own);
        let format = own.and_then(|(s, own)| s.meta.format(&own.name));
        let was_text = format.is_some_and(is_text);
        if let Some((s, own)) = own {
            if about.origin.is_none() && data.summary.joined.is_none() && !mended {
                still.insert(&own.name, name);
            }
            if let Some(measure) = s.meta.measure(&own.name) {
                meta.variable_measures.insert(name.clone(), measure);
            }
            if let Some(alignment) = s.meta.variable_alignments.get(&own.name) {
                meta.variable_alignments.insert(name.clone(), *alignment);
            }
            if let Some(width) = s.meta.variable_display_widths.get(&own.name) {
                meta.variable_display_widths.insert(name.clone(), *width);
            }
            if let Some(role) = s.meta.role(&own.name) {
                meta.variable_roles.insert(name.clone(), role);
            }
            if let Some(attributes) = s.meta.attributes(&own.name) {
                let mut attributes = attributes.clone();
                (attributes.values_mut().flatten()).for_each(|text| *text = s.text(text));
                meta.variable_attributes.insert(name.clone(), attributes);
            }
        }
        let base = data.file().unwrap_or(data);
        // The rows of the file whose cell is empty here and not there.
        let hidden = |row: usize| {
            let number = base.row_numbers[row].checked_sub(1)?;
            let (_, own) = own?;
            let at = own.hidden.binary_search_by_key(&number, |(n, _)| *n).ok()?;
            Some(own.hidden[at].1.as_str())
        };
        let hidden_number = |row: usize| hidden(row)?.trim().parse::<f64>().ok();
        let rows = place.as_ref().map(|(_, rows)| rows.as_slice());
        let declared: &[MissingSpec] = own
            .and_then(|(s, own)| s.meta.variable_missing_values.get(&own.name))
            .map_or(&[], Vec::as_slice);
        // Of a column of numbers: the codes for "no answer" that go into the new file, and whether all do.
        let marked = (data.preparation.missing.iter()).filter(|m| Some(m.column.as_str()) == key);
        let marked = marked.filter(|_| about.kind == ColumnKind::Numeric);
        let marked: Vec<f64> = marked.map(|m| m.value).collect();
        let before = declared.iter().filter_map(|m| match m {
            MissingSpec::StringValue(code) => code.trim().parse().ok().map(MissingSpec::Value),
            number => Some(number.clone()),
        });
        let before: Vec<MissingSpec> = before.collect();
        let all = before.len() == declared.len();
        let (specs, fit) = missing_specs(before, &marked);
        let is_code = |code: &f64| is_declared(&specs, *code);
        // The names of the answers of a column of numbers as the file has them.
        let named = |wanted: &dyn Fn(f64) -> bool| -> Vec<(f64, String)> {
            let labels = own.and_then(|(s, own)| s.meta.value_labels(&own.name));
            let named = labels.into_iter().flatten().filter_map(|(value, text)| {
                let Value::Numeric(v) = value else {
                    return None;
                };
                let text = own?.0.text(text.trim());
                wanted(*v).then_some((*v, text))
            });
            named.collect()
        };

        let theme = matches!(about.origin, Some(Origin::Theme { .. }));
        let is_text_here = about.kind == ColumnKind::Text && !theme;
        let mut cells: Vec<&str> = vec![];
        if is_text_here {
            let text = |v: &Option<f64>| {
                let text = v.and_then(|v| column.labels.get(&(v as i64)));
                text.map_or("", String::as_str)
            };
            cells = column.values.iter().map(text).collect();
        }
        // Days and times go back as the seconds that the file holds.
        let times = own.and_then(|(_, own)| own.times.as_ref());
        let mut in_seconds = None;
        if let Some(times) = times.filter(|_| !mended) {
            let raw = |row: usize| {
                let at = base.row_numbers[row].checked_sub(1)?;
                let there = at < times.seconds.len() && times.seconds.is_valid(at);
                there.then(|| times.seconds.value(at))
            };
            let mut found: Vec<Option<f64>> = vec![];
            for (i, rows) in rows.unwrap_or_default().iter().enumerate() {
                found.push(match column.values[i] {
                    // A code without room for its declaration would count as an answer.
                    None => of_both(*rows, raw).filter(|v| is_code(v) || !marked.contains(v)),
                    // Two people can share a day and have other times behind it.
                    Some(number) => of_both(*rows, raw).or_else(|| match cells.get(i) {
                        Some(cell) => seconds(&[cell], None)?.0[0],
                        None => Some(number),
                    }),
                });
            }
            in_seconds = Some((found, times.shown));
        } else if is_text_here && !cells.iter().all(|c| c.is_empty()) && !was_text {
            in_seconds = seconds(&cells, format).map(|(mut found, format)| {
                for (number, rows) in found.iter_mut().zip(rows.unwrap_or_default()) {
                    *number = number.or_else(|| of_both(*rows, hidden_number).filter(is_code));
                }
                (found, format)
            });
        }
        if let Some((found, shown)) = in_seconds {
            added.shown.push((arrays.len(), shown));
            let width = u32::from(shown.to_be_bytes()[2]);
            (meta.variable_display_widths.entry(name.clone())).or_insert(width);
            if !fit {
                saved.missing.push(about.name.clone());
            }
            if !specs.is_empty() {
                meta.variable_missing_values.insert(name.clone(), specs);
            }
            let labels = named(&|_| true).into_iter().map(|(v, t)| {
                let text = short(&t, VALUE_LABEL_BYTES, &about.name, &mut saved.answers);
                (Value::Numeric(v), text.to_string())
            });
            let labels: Vec<_> = labels.collect();
            if !labels.is_empty() {
                (meta.variable_value_labels).insert(name.clone(), labels.into_iter().collect());
            }
            arrays.push((name.clone(), Arc::new(Float64Array::from(found))));
            continue;
        }

        // A column of numbers without a single answer looks like one of words here.
        let without_answers = format.is_some() && !was_text && cells.iter().all(|c| c.is_empty());
        if is_text_here && !without_answers {
            // The codes that stand behind the words, and those that count as no answer.
            let mut width = 1;
            let mut missing_texts = vec![];
            if let Some((s, own)) = own.filter(|_| was_text && !mended) {
                let codes = declared.iter().filter_map(|m| match m {
                    MissingSpec::StringValue(code) => Some(s.code(code)),
                    _ => None,
                });
                let (fit, long): (Vec<_>, Vec<_>) = codes.partition(|c| c.len() <= MISSING_BYTES);
                for (cell, rows) in cells.iter_mut().zip(rows.unwrap_or_default()) {
                    // Without its declaration a code would count as an answer.
                    let code = of_both(*rows, hidden).map(|c| match long.iter().any(|l| l == c) {
                        true => "",
                        false => c,
                    });
                    let named = || own.codes.get(*cell).map_or(*cell, String::as_str);
                    *cell = code.unwrap_or_else(named);
                }
                if !long.is_empty() {
                    saved.missing.push(about.name.clone());
                }
                if !fit.is_empty() {
                    missing_texts = fit;
                }
                let labels = s.meta.value_labels(&own.name).into_iter().flatten();
                let labels: Vec<(Value, String)> = labels
                    .filter_map(|(code, text)| match code {
                        Value::String(code) if !own.codes.is_empty() => {
                            Some((Value::String(s.code(code)), s.text(text.trim())))
                        }
                        _ => None,
                    })
                    .collect();
                let codes = labels.iter().filter_map(|(code, _)| match code {
                    Value::String(code) => Some(code.len()),
                    Value::Numeric(_) => None,
                });
                let before = format.and_then(|f| f[1..].parse().ok()).unwrap_or(1);
                width = codes.max().unwrap_or(1).max(before);
                if !labels.is_empty() {
                    let labels = labels.into_iter().map(|(code, text)| {
                        let text = short(&text, VALUE_LABEL_BYTES, &about.name, &mut saved.answers);
                        (code, text.to_string())
                    });
                    meta.variable_value_labels
                        .insert(name.clone(), labels.collect());
                }
            } else if !declared.is_empty() {
                saved.left.push(about.name.clone());
            }
            for cell in &mut cells {
                *cell = short(cell, TEXT_BYTES, &about.name, &mut saved.texts);
            }
            let width = cells.iter().map(|t| t.len()).max().unwrap_or(0).max(width);
            meta.variable_formats
                .insert(name.clone(), format!("A{width}"));
            if width > MISSING_BYTES && !missing_texts.is_empty() {
                added.missing.push((name.clone(), missing_texts));
            } else if !missing_texts.is_empty() {
                let texts = missing_texts.into_iter().map(MissingSpec::StringValue);
                (meta.variable_missing_values).insert(name.clone(), texts.collect());
            }
            if own.is_none() {
                meta.variable_measures
                    .insert(name.clone(), Measure::Nominal);
            }
            arrays.push((name.clone(), Arc::new(StringArray::from(cells))));
            continue;
        }

        if !fit {
            saved.missing.push(about.name.clone());
        } else if !all || (was_text && column.values.iter().flatten().any(is_code)) {
            // Also when an answer became the number of a missing code, as 9 and 09.
            saved.left.push(about.name.clone());
        }
        let mut values = column.values.clone();
        if let Some(rows) = rows.filter(|_| !specs.is_empty()) {
            let in_base = key.and_then(|key| base.index_of(key));
            let code = |row: usize| {
                let seen = in_base.and_then(|i| base.columns[i].values[row]);
                seen.or_else(|| hidden_number(row)).filter(is_code)
            };
            for (value, rows) in values.iter_mut().zip(rows) {
                *value = value.or_else(|| of_both(*rows, code));
            }
        }
        if !specs.is_empty() {
            meta.variable_missing_values.insert(name.clone(), specs);
        }
        let labels = match without_answers {
            true => named(&|_| true),
            false => {
                let decimals = match mended {
                    true => vec![],
                    false => named(&|v| v.fract() != 0.0),
                };
                // The number beside a name is of the app, and not of the file.
                let in_file = |v: &i64, t: &String| {
                    let apart = own.and_then(|(_, own)| own.apart.get(v));
                    let (_, before) = apart.filter(|(shown, _)| shown == t)?;
                    Some(before.clone())
                };
                let labels = column.labels.iter();
                let labels = labels.map(|(v, t)| (*v as f64, in_file(v, t).unwrap_or(t.clone())));
                labels.chain(decimals).collect()
            }
        };
        if !labels.is_empty() {
            let labels = labels.into_iter().map(|(v, t)| {
                let text = short(&t, VALUE_LABEL_BYTES, &about.name, &mut saved.answers);
                (Value::Numeric(v), text.to_string())
            });
            meta.variable_value_labels
                .insert(name.clone(), labels.collect());
        }
        let whole = values.iter().flatten().all(|v| v.fract() == 0.0);
        let digits = values
            .iter()
            .flatten()
            .map(|v| format!("{:.0}", v.abs()).len())
            .max()
            .unwrap_or(1);
        // Only how SPSS shows the numbers; all their digits are in the file.
        let (more, decimals) = if whole { (1, 0) } else { (4, 2) };
        let format = match format.filter(|f| !was_text && !is_time(f)) {
            Some(before) => before.to_string(),
            None => format!("F{}.{decimals}", (digits + more).clamp(8, 40)),
        };
        meta.variable_formats.insert(name.clone(), format);
        let measure = match about.origin {
            Some(Origin::Coded { .. } | Origin::Reversed { .. }) => Measure::Ordinal,
            Some(Origin::Theme { .. }) => Measure::Nominal,
            // Whether 1 and 2 are groups or ranks is for the person to say.
            None if about.categorical => Measure::Unknown,
            _ => Measure::Scale,
        };
        if own.is_none() {
            meta.variable_measures.insert(name.clone(), measure);
        }
        arrays.push((name.clone(), Arc::new(Float64Array::from(values))));
    }
    for ((about, name), before) in data.summary.columns.iter().zip(&names).zip(befores) {
        let all = before.is_none_or(|(s, own)| has_names(s, own, &meta, name));
        if !all && !saved.left.contains(&about.name) {
            saved.left.push(about.name.clone());
        }
    }
    if let Some(s) = spss {
        about_file(s, &still, &mut meta, &mut saved);
        // A weight of 1 for everybody makes no difference.
        saved.weighted_by = (meta.weight_variable.as_ref())
            .filter(|_| data.summary.weighted_by.is_some())
            .and_then(|weight| names.iter().position(|n| n == weight))
            .map(|i| data.summary.columns[i].name.clone());
        let left = data.summary.weighted_by.clone();
        saved.weight_left = left.filter(|_| saved.weighted_by.is_none());
    }
    let batch = RecordBatch::try_from_iter(arrays).map_err(|e| e.to_string())?;
    let write = || {
        let mut out = Cursor::new(Vec::new());
        ambers::write_sav_to_writer(&mut out, &batch, &meta, Compression::Bytecode, None)
            .map_err(|e| e.to_string())?;
        Ok(out.into_inner())
    };
    // What an unusual file says of its columns must not close the app either.
    let bytes = std::panic::catch_unwind(AssertUnwindSafe(write));
    let bytes: Result<Vec<u8>, String> = bytes.unwrap_or_else(|_| Err("writer".into()));
    let numbers: Vec<bool> = (batch.columns().iter())
        .map(|a| a.as_primitive_opt::<Float64Type>().is_some())
        .collect();
    let bytes = added.put_into(bytes?, &numbers).ok_or("writer")?;
    Ok((bytes, saved))
}

/// What the writer of SPSS files leaves out or writes in another way.
#[derive(Default)]
struct Added {
    /// The place of a column of days or times, and how SPSS shows it. The writer would count its seconds again.
    shown: Vec<(usize, i32)>,
    /// Codes for "no answer" of a column with long texts. The writer gives such a column its short name there,
    /// and other programs look for the long one.
    missing: Vec<(String, Vec<String>)>,
}

impl Added {
    /// `numbers`: which columns of the file hold numbers.
    fn put_into(self, mut bytes: Vec<u8>, numbers: &[bool]) -> Option<Vec<u8>> {
        const LONG_TEXTS: i32 = 22;
        if self.shown.is_empty() && self.missing.is_empty() {
            return Some(bytes);
        }
        let shape = shape(&bytes)?.ok()?;
        for (column, shown) in self.shown {
            let place = numbers[..column].iter().filter(|n| **n).count();
            let (place, _) = *shape.shown.get(place)?;
            // The same for what is shown and for what is written.
            show(&mut bytes, place, shape.turned, shown);
            show(&mut bytes, place + 4, shape.turned, shown);
        }
        if !self.missing.is_empty() {
            let count = |n: usize| (n as i32).to_le_bytes();
            let mut about = vec![];
            for (name, codes) in self.missing {
                about.extend(count(name.len()));
                about.extend(name.as_bytes());
                about.push(codes.len() as u8);
                about.extend(count(MISSING_BYTES));
                for code in codes {
                    let mut wide = [b' '; MISSING_BYTES];
                    wide[..code.len()].copy_from_slice(code.as_bytes());
                    about.extend(wide);
                }
            }
            let head = [7, LONG_TEXTS, 1, about.len() as i32].map(i32::to_le_bytes);
            let record = head.concat().into_iter().chain(about);
            bytes.splice(shape.end..shape.end, record);
        }
        Some(bytes)
    }
}

/// Whether the names that the file before had for the codes of a column are all in the new file.
fn has_names(before: &FromSpss, own: &Own, meta: &SpssMetadata, name: &str) -> bool {
    let now = meta.value_labels(name);
    let names = before.meta.value_labels(&own.name).into_iter().flatten();
    let mut names = names.filter(|(_, text)| !text.trim().is_empty());
    names.all(|(code, text)| {
        let code = match code {
            Value::String(code) => Value::String(before.code(code)),
            number => number.clone(),
        };
        // A text that is read as a number.
        let number = || match &code {
            Value::String(code) => Some(Value::Numeric(code.trim().parse().ok()?)),
            Value::Numeric(_) => None,
        };
        let now = now.and_then(|now| now.get(&code).or_else(|| now.get(&number()?)));
        now.is_some_and(|now| before.text(text.trim()).starts_with(now.as_str()))
    })
}

/// What the file before said about all of its columns together. `still`: their names now.
fn about_file(
    before: &FromSpss,
    still: &BTreeMap<&str, &str>,
    meta: &mut SpssMetadata,
    saved: &mut SpssSaved,
) {
    let was = &before.meta;
    meta.file_label = cut(&before.text(&was.file_label), FILE_LABEL_BYTES).to_string();
    for line in &was.notes {
        // The same letters can take more room now.
        let line = before.text(line);
        let mut rest = line.as_str();
        loop {
            let part = cut(rest, NOTE_BYTES);
            meta.notes.push(part.to_string());
            rest = &rest[part.len()..];
            if rest.is_empty() {
                break;
            }
        }
    }
    let weight = was.weight_variable.as_deref();
    meta.weight_variable = weight.and_then(|w| still.get(w)).map(|w| w.to_string());
    for (key, set) in &was.mr_sets {
        let columns = set.variables.iter().map(|v| still.get(v.as_str()));
        let columns: Option<Vec<String>> = columns.map(|v| v.map(|v| v.to_string())).collect();
        let mut set = set.clone();
        set.label = before.text(&set.label);
        match columns {
            Some(columns) => {
                set.variables = columns;
                meta.mr_sets.insert(key.clone(), set);
            }
            None => saved.sets.push(set.name),
        }
    }
}
