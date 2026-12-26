//! SPSS data files. Opening reads .sav and .zsav. Saving writes the open data: the columns of the
//! file, the prepared ones after them, and the names of the answers. Codes that the person marked as
//! "no answer" stay in the file, declared as missing, which is how SPSS keeps them.

use crate::dataset::{
    build_dataset, extension, file_name, order_kept, read_limited, ColumnKind, ColumnSummary,
    Dataset, SpssLabels, MAX_CELLS, MAX_COLUMNS, MAX_ROWS,
};
use crate::error::{CoreError, CoreResult};
use crate::output_file::replace;
use crate::prepare::Origin;
use crate::table_file::Reading;
use crate::written_numbers::Commas;
use ambers::{Compression, Measure, MissingSpec, SpssMetadata, Value};
use arrow::array::{Array, ArrayRef, AsArray, Float64Array, StringArray};
use arrow::datatypes::{DurationMicrosecondType, Float64Type};
use arrow::record_batch::RecordBatch;
use arrow::util::display::{ArrayFormatter, FormatOptions};
use encoding_rs::{WINDOWS_1252, WINDOWS_1256};
use std::collections::{BTreeMap, BTreeSet};
use std::io::Cursor;
use std::path::Path;
use std::sync::Arc;

/// Limits of SPSS: bytes in a name, in the label of a variable and of a value, and codes that can
/// be declared as missing.
const NAME_BYTES: usize = 64;
const LABEL_BYTES: usize = 255;
const VALUE_LABEL_BYTES: usize = 120;
const MISSING_CODES: usize = 3;
const TEXT_BYTES: usize = 32_767;
/// A longer heading is a question, which belongs in the label.
const NAME_LETTERS: usize = 32;
/// SPSS notes here whom a choice of cases left in.
const FILTER: &str = "filter_$";
const RESERVED: [&str; 13] = [
    "ALL", "AND", "BY", "EQ", "GE", "GT", "LE", "LT", "NE", "NOT", "OR", "TO", "WITH",
];

/// Reads a file that SPSS saved. Answers that it declares as missing come in as empty cells.
pub fn open_sav(path: &Path) -> CoreResult<Dataset> {
    open_sav_as(path, None)
}

/// The same in the way that is kept with the work, or in the way that suits a file that is new here.
pub fn open_sav_as(path: &Path, reading: Option<Reading>) -> CoreResult<Dataset> {
    let mut reading = reading.unwrap_or_default();
    let propose = std::mem::take(&mut reading.propose);
    let bytes = read_limited(path)?;
    let unreadable = || CoreError::data("sav_unreadable", "");
    // A damaged file must not close the app, whatever the reader makes of it.
    let read = std::panic::catch_unwind(|| read_sav(&bytes)).map_err(|_| unreadable())?;
    let Some((batch, meta)) = read.map_err(|_| unreadable())? else {
        return Err(CoreError::data("too_many_cells", ""));
    };

    let mut labels = SpssLabels::default();
    let mut names = Vec::new();
    let mut rows = vec![Vec::with_capacity(batch.num_columns()); batch.num_rows()];
    for (field, array) in batch.schema().fields().iter().zip(batch.columns()) {
        let name = field.name();
        let missing = meta.variable_missing_values.get(name);
        for (row, cell) in rows.iter_mut().zip(cells(array, missing)) {
            row.push(cell.ok_or_else(unreadable)?);
        }
        names.push(name.clone());
        let about = meta.variable_labels.get(name).map(|l| l.trim().to_string());
        labels.descriptions.push(about.filter(|l| !l.is_empty()));
        let mut answers = BTreeMap::new();
        let mut words = BTreeMap::new();
        for (value, text) in meta.variable_value_labels.get(name).into_iter().flatten() {
            let text = text.trim();
            match value {
                Value::Numeric(v) if v.fract() == 0.0 => {
                    answers.insert(*v as i64, text.to_string());
                }
                Value::String(code) if !text.is_empty() => {
                    words.insert(code.trim().to_string(), text.to_string());
                }
                _ => {}
            }
        }
        // A column of words has no codes to hang the labels on, so its answers are read by their labels.
        if !words.is_empty() {
            for cell in rows.iter_mut().filter_map(|row| row.last_mut()) {
                if let Some(label) = words.get(cell.as_str()) {
                    *cell = label.clone();
                }
            }
        }
        labels.values.push(answers);
    }
    let mut weight = meta.weight_variable;
    let old_letters = propose && {
        let words = labels.values.iter().flat_map(|v| v.values());
        let texts = names.iter().chain(labels.descriptions.iter().flatten());
        reads_as_arabic(texts.chain(words).chain(rows.iter().flatten()))
    };
    reading = Reading {
        arabic_letters: reading.arabic_letters || old_letters,
        label_names: reading.label_names,
        answer_order: reading.answer_order,
        ..Reading::default()
    };
    if reading.arabic_letters {
        let words = labels.values.iter_mut().flat_map(|v| v.values_mut());
        let texts = names
            .iter_mut()
            .chain(labels.descriptions.iter_mut().flatten());
        let cells = rows.iter_mut().flatten().chain(weight.as_mut());
        for text in texts.chain(words).chain(cells) {
            if let Some(arabic) = as_arabic(text) {
                *text = arabic;
            }
        }
    }
    // SPSS numbers its rows from 1, without a row for the names.
    let grid = std::iter::once(names).chain(rows).enumerate().collect();
    let sha256 = crate::security::sha256_bytes(&bytes);
    let table = crate::table_file::split(grid, None, false)?;
    let mut data = build_dataset(
        table,
        file_name(path),
        sha256,
        Commas::default(),
        labels,
        reading.answer_order,
    )?;
    reading.answer_order = order_kept(&data, reading.answer_order);
    // A weight of 1 for everybody changes nothing.
    data.summary.weighted_by = weight.filter(|weight| {
        let column = data.summary.columns.iter().position(|c| c.name == *weight);
        column.is_none_or(|i| data.columns[i].values.iter().any(|v| *v != Some(1.0)))
    });
    if reading.label_names {
        reading.label_names = call_by_question(&mut data.summary.columns);
        let weight = data.summary.weighted_by.as_deref();
        let about = (data.summary.columns.iter()).find(|c| Some(c.own_name()) == weight);
        if let Some(name) = about.map(|c| c.name.clone()) {
            data.summary.weighted_by = Some(name);
        }
    }
    data.summary.reading = Some(reading).filter(|r| *r != Reading::default());
    Ok(data)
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

/// `None` when the file holds more than the app can open.
fn read_sav(bytes: &[u8]) -> ambers::error::Result<Option<(RecordBatch, SpssMetadata)>> {
    let mut scanner = ambers::scan_sav_from_reader(Cursor::new(bytes), usize::MAX)?;
    let width = scanner.schema().fields().len();
    if width > MAX_COLUMNS {
        return Ok(None);
    }
    let most = MAX_ROWS.min(MAX_CELLS / width.max(1));
    scanner.limit(most + 1);
    let batch = scanner.collect_single()?;
    let meta = scanner.metadata().clone();
    Ok((batch.num_rows() <= most).then_some((batch, meta)))
}

/// The cells of one column as text; dates and times are written the way a person can read them.
fn cells<'a>(
    array: &'a ArrayRef,
    missing: Option<&'a Vec<MissingSpec>>,
) -> Box<dyn Iterator<Item = Option<String>> + 'a> {
    let specs = missing.map(Vec::as_slice).unwrap_or_default();
    if let Some(numbers) = array.as_primitive_opt::<Float64Type>() {
        let declared = |v: f64| {
            specs.iter().any(|m| match m {
                MissingSpec::Value(x) => *x == v,
                MissingSpec::Range { lo, hi } => (*lo..=*hi).contains(&v),
                MissingSpec::StringValue(_) => false,
            })
        };
        return Box::new(numbers.iter().map(move |v| {
            let v = v.filter(|v| v.is_finite() && !declared(*v));
            Some(v.map(|v| v.to_string()).unwrap_or_default())
        }));
    }
    if let Some(times) = array.as_primitive_opt::<DurationMicrosecondType>() {
        return Box::new(times.iter().map(|v| Some(v.map(clock).unwrap_or_default())));
    }
    let options = FormatOptions::new().with_timestamp_format(Some("%Y-%m-%d %H:%M:%S%.f"));
    let format = ArrayFormatter::try_new(array.as_ref(), &options).ok();
    Box::new((0..array.len()).map(move |i| {
        if array.is_null(i) {
            return Some(String::new());
        }
        let text = format.as_ref()?.value(i).try_to_string().ok()?;
        // A long text can end in the middle of a letter.
        let text = text.trim_end_matches('\u{fffd}').trim();
        let declared =
            |m: &MissingSpec| matches!(m, MissingSpec::StringValue(s) if s.trim() == text);
        Some(if specs.iter().any(declared) {
            String::new()
        } else {
            text.to_string()
        })
    }))
}

/// A length of time as SPSS shows it, such as 10:10:10.
fn clock(micros: i64) -> String {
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
            let base = own
                .then(|| as_name(c.own_name()))
                .flatten()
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

/// Codes that stand for "no answer" in a column of the file. SPSS holds three of them.
fn missing_codes(data: &Dataset, key: &str) -> Vec<f64> {
    let rules = data.preparation.missing.iter().filter(|m| m.column == key);
    rules.map(|m| m.value).take(MISSING_CODES).collect()
}

/// The column as the file has it, row by row as in `data`, with the codes for "no answer" still in
/// it. The mean of two people has no such code.
fn original(data: &Dataset, key: &str) -> Option<(Vec<f64>, Vec<Option<f64>>)> {
    let base = data.file()?;
    let in_place = || (0..base.summary.rows).map(|r| [r, r]).collect();
    let pairs = data.rows_in_base.clone().unwrap_or_else(in_place);
    if let Some(i) = base.index_of(key) {
        // One person, or one column for both people: the code stays only when it is the same for both.
        let joined = &data.summary.columns[data.index_of(key)?];
        let before = &base.columns[i].values;
        let same = |p: &[usize; 2]| before[p[0]].filter(|v| before[p[1]] == Some(*v));
        return joined
            .origin
            .is_none()
            .then(|| (missing_codes(data, key), pairs.iter().map(same).collect()));
    }
    let side = usize::from(key.ends_with('b'));
    let file_key = key.strip_suffix(['a', 'b'])?;
    let before = &base.columns[base.index_of(file_key)?].values;
    let own = pairs.iter().map(|p| before[p[side]]).collect();
    Some((missing_codes(data, file_key), own))
}

pub fn save(data: &Dataset, dest: &Path) -> CoreResult<()> {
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
    let bytes = sav(data).map_err(failed)?;
    replace(dest, &bytes).map_err(|e| failed(e.to_string()))
}

pub(crate) fn sav(data: &Dataset) -> Result<Vec<u8>, String> {
    let mut meta = SpssMetadata::default();
    let mut arrays: Vec<(String, ArrayRef)> = Vec::new();
    for (i, name) in names(data).into_iter().enumerate() {
        let (about, column) = (&data.summary.columns[i], &data.columns[i]);
        // A label has little room, and what is said of this column matters more than what it shares with others.
        let whole = |q: &String| format!("{q} [{}]", about.name);
        let asked = (about.question.as_ref().map(whole)).filter(|l| l.len() <= LABEL_BYTES);
        let label = about.description.clone().or(asked).or_else(|| {
            // The name of an item's number or reversed copy says which item it came from.
            (about.name != name).then(|| about.name.clone())
        });
        if let Some(label) = label {
            meta.variable_labels
                .insert(name.clone(), cut(&label, LABEL_BYTES).to_string());
        }

        let theme = matches!(about.origin, Some(Origin::Theme { .. }));
        if about.kind == ColumnKind::Text && !theme {
            let text = |v: &Option<f64>| {
                let text = v.and_then(|v| column.labels.get(&(v as i64)));
                text.map_or("", |t| cut(t, TEXT_BYTES))
            };
            let cells: Vec<&str> = column.values.iter().map(text).collect();
            let width = cells.iter().map(|t| t.len()).max().unwrap_or(0).max(1);
            meta.variable_formats
                .insert(name.clone(), format!("A{width}"));
            meta.variable_measures
                .insert(name.clone(), Measure::Nominal);
            arrays.push((name, Arc::new(StringArray::from(cells))));
            continue;
        }

        let (codes, before) = original(data, &about.key).unwrap_or_default();
        let values: Vec<Option<f64>> = if codes.is_empty() {
            column.values.clone()
        } else {
            (column.values.iter().zip(before))
                .map(|(now, before)| now.or(before.filter(|v| codes.contains(v))))
                .collect()
        };
        if !codes.is_empty() {
            let specs = codes.into_iter().map(MissingSpec::Value).collect();
            meta.variable_missing_values.insert(name.clone(), specs);
        }
        if !column.labels.is_empty() {
            let labels = column.labels.iter().map(|(v, t)| {
                let text = cut(t, VALUE_LABEL_BYTES).to_string();
                (Value::Numeric(*v as f64), text)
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
        meta.variable_formats.insert(
            name.clone(),
            format!("F{}.{decimals}", (digits + more).clamp(8, 40)),
        );
        let measure = match about.origin {
            Some(Origin::Coded { .. } | Origin::Reversed { .. }) => Measure::Ordinal,
            Some(Origin::Theme { .. }) => Measure::Nominal,
            // Whether 1 and 2 are groups or ranks is for the person to say.
            None if about.categorical => Measure::Unknown,
            _ => Measure::Scale,
        };
        meta.variable_measures.insert(name.clone(), measure);
        arrays.push((name, Arc::new(Float64Array::from(values))));
    }
    let batch = RecordBatch::try_from_iter(arrays).map_err(|e| e.to_string())?;
    let mut out = Cursor::new(Vec::new());
    ambers::write_sav_to_writer(&mut out, &batch, &meta, Compression::Bytecode, None)
        .map_err(|e| e.to_string())?;
    Ok(out.into_inner())
}
