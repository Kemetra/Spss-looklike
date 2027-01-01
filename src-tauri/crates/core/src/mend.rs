//! What the person says about single answers: words among the numbers of a column, one answer that was
//! written in several ways, and answers that are put together in one group. The file stays as it is; its
//! columns are read with these decisions, before anything else is decided about them.

use crate::dataset::{ColumnKind, Dataset};
use crate::error::{CoreError, CoreResult};
use crate::order::{in_order, numbered};
use crate::written_numbers::with_unit;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

/// Different words that are listed for one column.
const MAX_STRAYS: usize = 40;
/// The same where the app can propose every number, so that nobody has to go through them.
const MAX_WITH_UNIT: usize = 500;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case", tag = "type")]
pub enum Mend {
    /// The words in a column of numbers, and what each of them means. The column becomes numbers.
    Numbers { column: String, answers: Vec<Meant> },
    /// All of `texts` are the answer `to`.
    Same {
        column: String,
        texts: Vec<String>,
        to: String,
        /// They are different answers in one group, and `to` is its name.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        grouped: bool,
    },
    /// What the numbers of a column stand for, such as 1 = Male. The numbers stay as they are.
    Names { column: String, answers: Vec<Meant> },
}

impl Mend {
    pub fn column(&self) -> &str {
        match self {
            Mend::Numbers { column, .. }
            | Mend::Same { column, .. }
            | Mend::Names { column, .. } => column,
        }
    }
}

/// The order that the person gave the answers of a column, from the first to the last.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AnswerOrder {
    pub column: String,
    pub answers: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Meant {
    pub text: String,
    /// `None`: no answer.
    pub value: Option<f64>,
}

/// The numbers in a column that had to be read as words because of a few cells.
#[derive(Debug, Clone)]
pub struct Mixed {
    pub numbers: Vec<Option<f64>>,
    pub doubtful: Option<crate::written_numbers::DoubtfulNumber>,
}

/// A text among numbers, and how many cells have it.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Stray {
    pub text: String,
    pub count: usize,
    /// The number in it, such as 35 in "35 years", when the whole column has one unit. A proposal.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub number: Option<f64>,
}

/// The file with the person's decisions about its answers.
#[derive(Debug)]
pub struct Mended {
    pub file: Dataset,
    /// The column and what was done in it, for the note under each result.
    pub done: Vec<(String, MendRecord)>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "snake_case", tag = "type")]
pub enum MendRecord {
    Numbers {
        column: String,
        /// Words that stand for a number.
        given: Vec<Meant>,
        /// Words that count as no answer, and the cells that have them.
        none: Vec<String>,
        cells: usize,
    },
    Same {
        column: String,
        /// For a group: every answer in it. Otherwise the ways that are not `to`.
        texts: Vec<String>,
        to: String,
        #[serde(skip_serializing_if = "std::ops::Not::not")]
        grouped: bool,
    },
    Names {
        column: String,
        given: Vec<Meant>,
    },
}

impl Dataset {
    /// The file as the analyses read it: with the mended answers, if there are any.
    pub fn file(&self) -> Option<&Dataset> {
        let mended = self.mended.as_ref().map(|m| &m.file);
        mended.or(self.base.as_deref())
    }

    /// Texts of a column that are its numbers, such as 30 beside "30?". They are not ways to write a word.
    pub(crate) fn number_texts(&self, key: &str) -> BTreeSet<String> {
        let (Some(i), Some(mixed)) = (self.index_of(key), self.mixed.get(key)) else {
            return BTreeSet::new();
        };
        if self.summary.columns[i].kind != ColumnKind::Text {
            return BTreeSet::new();
        }
        (self.columns[i].values.iter().zip(&mixed.numbers))
            .filter_map(|(value, number)| value.filter(|_| number.is_some()))
            .map(|code| self.value_text(i, code))
            .collect()
    }

    /// Lists the words in a column of numbers, those that come most often first.
    pub(crate) fn note_strays(&mut self, i: usize) {
        let Some(mixed) = self.mixed.get(&self.summary.columns[i].key) else {
            return;
        };
        let mut counts: BTreeMap<i64, usize> = BTreeMap::new();
        for (value, number) in self.columns[i].values.iter().zip(&mixed.numbers) {
            if let (Some(code), None) = (value, number) {
                *counts.entry(*code as i64).or_default() += 1;
            }
        }
        let labels = &self.columns[i].labels;
        let mut strays: Vec<Stray> = (counts.into_iter())
            .map(|(code, count)| Stray {
                text: labels.get(&code).cloned().unwrap_or_default(),
                count,
                number: None,
            })
            .collect();
        let numbers: Vec<_> = strays.iter().map(|s| with_unit(&s.text)).collect();
        let units: BTreeSet<usize> = numbers.iter().flatten().map(|(_, unit)| *unit).collect();
        if units.len() == 1 {
            for (stray, number) in strays.iter_mut().zip(numbers) {
                stray.number = number.map(|(number, _)| number);
            }
        }
        strays.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.text.cmp(&b.text)));
        let column = &mut self.summary.columns[i];
        column.stray_cells = strays.iter().map(|s| s.count).sum();
        strays.truncate(match strays.iter().all(|s| s.number.is_some()) {
            true => MAX_WITH_UNIT,
            false => MAX_STRAYS,
        });
        column.stray_text = strays;
    }
}

/// Reads the file with the person's decisions. `None` when there are none.
pub(crate) fn mend(
    base: &Dataset,
    mends: &[Mend],
    orders: &[AnswerOrder],
) -> CoreResult<Option<Arc<Mended>>> {
    if mends.is_empty() && orders.is_empty() {
        return Ok(None);
    }
    let (mut file, mut done) = (base.clone(), vec![]);
    for m in mends {
        done.push(match m {
            Mend::Numbers { column, answers } => {
                (column.clone(), as_numbers(&mut file, column, answers)?)
            }
            Mend::Same {
                column,
                texts,
                to,
                grouped: false,
            } => (column.clone(), as_one(&mut file, column, texts, to)?),
            Mend::Same {
                column, texts, to, ..
            } => (column.clone(), as_group(&mut file, column, texts, to)?),
            Mend::Names { column, answers } => {
                (column.clone(), with_names(&mut file, column, answers)?)
            }
        });
    }
    for order in orders {
        put_in_order(&mut file, order)?;
    }
    file.refresh();
    Ok(Some(Arc::new(Mended { file, done })))
}

/// Numbers the answers of a column as the person ordered them. Answers that the person did not see, such as
/// those of a newer file, stand after the others.
fn put_in_order(file: &mut Dataset, order: &AnswerOrder) -> CoreResult<()> {
    let i = words_of(file, &order.column)?;
    let column = &mut file.columns[i];
    let place = |text: &String| order.answers.iter().position(|t| t == text);
    let mut answers: Vec<(i64, String)> = std::mem::take(&mut column.labels).into_iter().collect();
    answers.sort_by_key(|(code, text)| (place(text).unwrap_or(usize::MAX), *code));
    let codes: BTreeMap<i64, i64> = (answers.iter().map(|(code, _)| *code)).zip(1..).collect();
    for value in column.values.iter_mut().flatten() {
        *value = codes[&(*value as i64)] as f64;
    }
    column.labels = (1..)
        .zip(answers.into_iter().map(|(_, text)| text))
        .collect();
    Ok(())
}

fn words_of(file: &Dataset, key: &str) -> CoreResult<usize> {
    let i = crate::prepare::index(file, key)?;
    match file.summary.columns[i].kind {
        ColumnKind::Text => Ok(i),
        ColumnKind::Numeric => Err(CoreError::data("not_words", &file.summary.columns[i].name)),
    }
}

fn as_numbers(file: &mut Dataset, key: &str, answers: &[Meant]) -> CoreResult<MendRecord> {
    let i = words_of(file, key)?;
    let name = file.summary.columns[i].name.clone();
    let Some(mixed) = file.mixed.get(key).cloned() else {
        return Err(CoreError::data("not_numeric", name));
    };
    if answers
        .iter()
        .any(|a| a.value.is_some_and(|v| !v.is_finite()))
    {
        return Err(CoreError::InvalidArgument("Not a number".into()));
    }
    let meant: BTreeMap<&str, Option<f64>> =
        answers.iter().map(|a| (a.text.as_str(), a.value)).collect();
    let (mut given, mut none, mut cells) = (vec![], vec![], 0);
    let mut values = mixed.numbers.clone();
    for (code, value) in values.iter_mut().zip(&file.columns[i].values) {
        // A number of the file, or an empty cell.
        let (None, Some(word)) = (&code, value) else {
            continue;
        };
        let text = file.value_text(i, *word);
        // Every word needs a decision; a forgotten one must not turn into a gap.
        let Some(number) = meant.get(text.as_str()) else {
            return Err(CoreError::data("answer_without_number", text));
        };
        *code = *number;
        match number {
            Some(value) => {
                let about = Meant {
                    text,
                    value: Some(*value),
                };
                if !given.contains(&about) {
                    given.push(about);
                }
            }
            None => {
                cells += 1;
                if !none.contains(&text) {
                    none.push(text);
                }
            }
        }
    }
    let about = &mut file.summary.columns[i];
    about.kind = ColumnKind::Numeric;
    about.stray_text = vec![];
    about.stray_cells = 0;
    about.codes = None;
    about.doubtful_number = mixed.doubtful.clone();
    file.columns[i].values = values;
    file.columns[i].labels.clear();
    Ok(MendRecord::Numbers {
        column: name,
        given,
        none,
        cells,
    })
}

/// Gives the numbers of a column their words, as an SPSS file does. No number changes.
fn with_names(file: &mut Dataset, key: &str, answers: &[Meant]) -> CoreResult<MendRecord> {
    let i = crate::prepare::index(file, key)?;
    let name = file.summary.columns[i].name.clone();
    if file.summary.columns[i].kind != ColumnKind::Numeric {
        return Err(CoreError::data("not_codes", name));
    }
    let mut codes: BTreeMap<i64, String> = BTreeMap::new();
    for Meant { text, value } in answers {
        // Beyond this, a whole number has no exact place among the decimals.
        let whole = value.filter(|v| v.fract() == 0.0 && v.abs() < 9e15);
        let (Some(code), false) = (whole, text.trim().is_empty()) else {
            return Err(CoreError::InvalidArgument(
                "A name belongs to a whole number".into(),
            ));
        };
        if codes.insert(code as i64, text.trim().to_string()).is_some() {
            return Err(CoreError::InvalidArgument("One number, two names".into()));
        }
    }
    let column = &mut file.columns[i];
    let present = |v: &f64| v.fract() == 0.0 && codes.contains_key(&(*v as i64));
    if !column.values.iter().flatten().any(present) {
        return Err(CoreError::data("names_unknown", name));
    }
    column
        .labels
        .extend(codes.iter().map(|(c, t)| (*c, t.clone())));
    let about = &mut file.summary.columns[i];
    (about.labelled, about.named) = (true, true);
    // "2" as the name of 1 would be read as the other group.
    let others: BTreeSet<String> = (file.columns[i].values.iter().flatten())
        .map(|v| v.to_string())
        .collect();
    if let Some((code, text)) =
        (codes.iter()).find(|(c, t)| others.contains(*t) && c.to_string() != **t)
    {
        return Err(CoreError::data(
            "names_twice",
            format!("{name}: {code} = {text}"),
        ));
    }
    // Two numbers with one name would look like one group, and be two.
    let mut shown: BTreeMap<String, f64> = BTreeMap::new();
    let listed = file.columns[i].labels.keys().map(|c| *c as f64);
    for value in listed.chain(file.columns[i].values.iter().flatten().copied()) {
        let text = file.value_text(i, value);
        if shown
            .insert(text.clone(), value)
            .is_some_and(|v| v != value)
        {
            return Err(CoreError::data("names_twice", format!("{name}: {text}")));
        }
    }
    Ok(MendRecord::Names {
        column: name,
        given: (codes.into_iter())
            .map(|(code, text)| Meant {
                text,
                value: Some(code as f64),
            })
            .collect(),
    })
}

fn as_one(file: &mut Dataset, key: &str, texts: &[String], to: &str) -> CoreResult<MendRecord> {
    let i = words_of(file, key)?;
    if !texts.iter().any(|t| t == to) {
        return Err(CoreError::InvalidArgument(
            "The answer must be one of its ways".into(),
        ));
    }
    join_words(file, i, texts, to)?;
    let others = texts.iter().filter(|t| *t != to);
    Ok(MendRecord::Same {
        column: file.summary.columns[i].name.clone(),
        texts: others.cloned().collect(),
        to: to.to_string(),
        grouped: false,
    })
}

/// Different answers in one group. The numbers of an SPSS file that stand for words can be put together too.
fn as_group(file: &mut Dataset, key: &str, texts: &[String], to: &str) -> CoreResult<MendRecord> {
    let i = crate::prepare::index(file, key)?;
    let about = &file.summary.columns[i];
    let (name, words) = (about.name.clone(), about.kind == ColumnKind::Text);
    if !words && !about.labelled {
        return Err(CoreError::data("not_words", name));
    }
    if to.trim().is_empty() || texts.len() < 2 {
        return Err(CoreError::InvalidArgument(
            "A group has a name and more than one answer".into(),
        ));
    }
    // A name that others gave as their answer would take them in without a word about it.
    let given = file.columns[i].values.iter().flatten();
    let taken = |v: &f64| file.value_text(i, *v) == to;
    if !texts.iter().any(|t| t == to) && given.into_iter().any(taken) {
        return Err(CoreError::data("mend_taken", format!("{name}: {to}")));
    }
    if words {
        join_words(file, i, texts, to)?;
    } else {
        let column = &mut file.columns[i];
        let (codes, stays) = codes_of(&column.labels, texts, to).unwrap_or_default();
        let inside = |v: f64| v.fract() == 0.0 && codes.contains(&(v as i64));
        if !column.values.iter().flatten().any(|v| inside(*v)) {
            return Err(CoreError::data("mend_unknown", format!("{name}: {to}")));
        }
        for value in column.values.iter_mut().flatten().filter(|v| inside(**v)) {
            *value = stays as f64;
        }
        column.labels.retain(|code, _| !codes.contains(code));
        column.labels.insert(stays, to.to_string());
        file.summary.columns[i].named = false;
    }
    Ok(MendRecord::Same {
        column: name,
        texts: texts.to_vec(),
        to: to.to_string(),
        grouped: true,
    })
}

/// The numbers behind some answers of a column whose numbers stand for words, and the one that the group keeps.
pub(crate) fn codes_of(
    labels: &BTreeMap<i64, String>,
    texts: &[String],
    to: &str,
) -> Option<(BTreeSet<i64>, i64)> {
    let named = labels.iter().filter(|(_, t)| texts.contains(t));
    let mut codes: BTreeSet<i64> = named.map(|(code, _)| *code).collect();
    // An answer without a word is shown as its number.
    let bare = texts.iter().filter_map(|t| t.parse().ok());
    codes.extend(bare.filter(|code| !labels.contains_key(code)));
    let is_name = |code: &&i64| match labels.get(code) {
        Some(text) => text == to,
        None => code.to_string() == to,
    };
    let stays = *codes.iter().find(is_name).or(codes.first())?;
    Some((codes, stays))
}

fn join_words(file: &mut Dataset, i: usize, texts: &[String], to: &str) -> CoreResult<()> {
    let name = file.summary.columns[i].name.clone();
    // Beside numbers, such as 30 and "30?", a word gets its number and does not become one of them here.
    let numbers = file.number_texts(&file.summary.columns[i].key);
    if texts.iter().any(|t| numbers.contains(t)) {
        return Err(CoreError::data("not_words", name));
    }
    let way = (file.summary.reading.as_ref()).map_or(0, |r| r.answer_order);
    let column = &mut file.columns[i];
    if !column.labels.values().any(|t| texts.contains(t)) {
        return Err(CoreError::data("mend_unknown", format!("{name}: {to}")));
    }
    // A newer version of the file can lack one of the ways, but then the others still belong together.
    let now = |text: &String| match texts.contains(text) {
        true => to.to_string(),
        false => text.clone(),
    };
    // The codes of words are 1, 2, 3 in the order of the words, as when a file is opened.
    let words: BTreeSet<String> = column.labels.values().map(now).collect();
    let words: BTreeSet<&str> = words.iter().map(String::as_str).collect();
    let mut codes = numbered(&words, way);
    if way > 0 && in_order(&words, way).is_none() {
        // A name that says no place, such as "young", stands where the first of its answers stood.
        let mut placed: Vec<String> = vec![];
        for text in column.labels.values().map(now) {
            if !placed.contains(&text) {
                placed.push(text);
            }
        }
        codes = placed.into_iter().zip(1..).collect();
    }
    for value in column.values.iter_mut().flatten() {
        *value = codes[&now(&column.labels[&(*value as i64)])] as f64;
    }
    column.labels = codes.into_iter().map(|(t, c)| (c, t)).collect();
    file.note_strays(i);
    Ok(())
}
