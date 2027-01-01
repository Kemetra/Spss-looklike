//! Questionnaire preparation: the person's decisions about the answers, replayed on an opened file.
//! The file's own columns stay; converted, reversed and averaged answers become new columns after
//! them. Only values the person marked as "no answer" are left out of the original columns.

use crate::data_analysis::MissingCode;
use crate::dataset::{Column, ColumnKind, ColumnSummary, Dataset};
use crate::design::{columns_of_places, record_of_design, sign_of, Design, DesignRecord, Rows};
use crate::error::{CoreError, CoreResult};
use crate::join::{join, Join};
use crate::mend::{mend, AnswerOrder, Mend, MendRecord};
use crate::themes::{add_themes, ThemeSet};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::Arc;

/// More answer options than this is not a rating scale.
const MAX_OPTIONS: i64 = 11;

/// Holds column keys and the person's own words and numbers, but no rows.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Preparation {
    /// Decisions about single answers, applied first.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub mends: Vec<Mend>,
    /// The order of the answers of a column, where the person gave another one.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub orders: Vec<AnswerOrder>,
    /// Whole people whom the person leaves out, before anything is calculated.
    pub excluded: Vec<Exclusion>,
    pub missing: Vec<MissingCode>,
    pub codings: Vec<Coding>,
    /// Codes that the person gave to written answers while reading them.
    pub themes: Vec<ThemeSet>,
    pub axes: Vec<Axis>,
    /// Applied last, so that both people have their own scores.
    pub joined: Option<Join>,
    /// What the rows have to do with each other. It changes no value.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub design: Option<Design>,
    /// What columns of the file mean, where the person wrote it. It changes no value.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub meanings: Vec<Meaning>,
    pub words: Words,
}

/// What a column of the file asks or measures, and what its numbers are counted in, in the person's words.
/// An empty one was not said.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Meaning {
    pub column: String,
    pub text: String,
    pub unit: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case", tag = "type")]
pub enum Exclusion {
    /// Rows as the spreadsheet counts them. They fit only the file they were chosen in.
    Rows { rows: Vec<usize> },
    /// Everyone who gave this answer in a column of the file.
    Answer { column: String, text: String },
    /// Everyone under `below` or over `above` in a column of numbers.
    Range {
        column: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        below: Option<f64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        above: Option<f64>,
    },
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Side {
    Below,
    Above,
}

/// Whom the person left out, for the screen and for the note under each result.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ExcludedPeople {
    pub total: usize,
    pub rows: Vec<usize>,
    pub answers: Vec<ExcludedAnswer>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ExcludedAnswer {
    pub column: String,
    /// The answer, or the limit when `side` is set.
    pub text: String,
    pub count: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub side: Option<Side>,
}

/// What is added to the name of a new column, in the person's language.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Words {
    pub coded: String,
    pub reversed: String,
    /// First person minus second, and the size of that without its direction.
    pub difference: String,
    pub distance: String,
    /// The two values of a code of a written answer, and the second person who read it.
    pub mentioned: String,
    pub not_mentioned: String,
    pub second_reader: String,
}

impl Default for Words {
    fn default() -> Self {
        Self {
            coded: "number".into(),
            reversed: "reversed".into(),
            difference: "difference".into(),
            distance: "size of the difference".into(),
            mentioned: "mentioned".into(),
            not_mentioned: "not mentioned".into(),
            second_reader: "second reader".into(),
        }
    }
}

/// Numbers for the answers of one or more text columns. `V4` gives the new column `C4`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Coding {
    pub columns: Vec<String>,
    pub answers: Vec<CodedAnswer>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CodedAnswer {
    pub text: String,
    /// `None` means that this answer counts as no answer, such as "I don't know".
    pub value: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Axis {
    /// `S1`, `S2`...: also the key of the score column.
    pub key: String,
    pub name: String,
    /// Columns of the file (`V4`) or their numbers (`C4`). A total has the scores of axes (`S1`) instead.
    pub items: Vec<String>,
    /// Those of `items` that are worded in reverse.
    pub reversed: Vec<String>,
    /// Lowest and highest answer the questionnaire offers. A total takes them from its axes.
    pub min: i64,
    pub max: i64,
    /// Share of the items a person must have answered to get a score.
    pub min_answered: f64,
}

/// How the app made a column.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(
    rename_all = "snake_case",
    rename_all_fields = "camelCase",
    tag = "type"
)]
pub enum Origin {
    Coded {
        from: String,
        answers: Vec<CodedAnswer>,
    },
    /// Whether a written answer mentions one thing, as a person decided who read it.
    Theme {
        from: String,
        second: bool,
        read: usize,
        unread: usize,
    },
    Reversed {
        from: String,
        min: i64,
        max: i64,
    },
    Score {
        /// The columns that were averaged, so `R4` instead of `V4` for a reversed item.
        items: Vec<String>,
        min: i64,
        max: i64,
        min_answered: f64,
        /// The average of axis scores, so that every axis counts the same.
        total: bool,
        /// Scores based on some of the items, and people with too few answers for a score.
        partial: usize,
        unscored: usize,
    },
    /// The mean of the two people of a unit; missing unless both have a value.
    Pair {
        from: [String; 2],
        /// For a score: the items behind it, also as means of the two people.
        items: Vec<String>,
    },
    /// The first person of a unit minus the second; `absolute` drops the direction.
    Difference {
        from: [String; 2],
        absolute: bool,
    },
}

impl Axis {
    fn is_total(&self) -> bool {
        self.items.iter().any(|k| number_of(k, 'S').is_some())
    }
}

/// The scores behind a total, and the answer range they share.
fn parts_of_total(data: &Dataset, axis: &Axis) -> CoreResult<(Vec<usize>, i64, i64)> {
    let refuse = |code: &str| Err(CoreError::data(code, axis.name.trim()));
    if !axis.reversed.is_empty() {
        return refuse("axis_items");
    }
    let mut range = None;
    let mut parts = vec![];
    for key in &axis.items {
        let i = index(data, key)?;
        let Some(Origin::Score {
            min,
            max,
            total: false,
            ..
        }) = data.summary.columns[i].origin
        else {
            return refuse("axis_items");
        };
        if *range.get_or_insert((min, max)) != (min, max) {
            return refuse("total_ranges");
        }
        parts.push(i);
    }
    let (min, max) = range.unwrap_or((axis.min, axis.max));
    Ok((parts, min, max))
}

impl Preparation {
    pub fn is_empty(&self) -> bool {
        self.mends.is_empty()
            && self.orders.is_empty()
            && self.excluded.is_empty()
            && self.missing.is_empty()
            && self.codings.is_empty()
            && self.themes.is_empty()
            && self.axes.is_empty()
            && self.joined.is_none()
            && self.design.is_none()
            && self.meanings.is_empty()
    }
}

/// The number part of `V4`, if the key is that kind of key.
pub(crate) fn number_of(key: &str, kind: char) -> Option<&str> {
    key.strip_prefix(kind)
        .filter(|n| !n.is_empty() && n.len() < 7 && n.bytes().all(|b| b.is_ascii_digit()))
}

pub(crate) fn index(data: &Dataset, key: &str) -> CoreResult<usize> {
    data.index_of(key)
        .ok_or_else(|| CoreError::data("unknown_column", ""))
}

/// The rows of the people who gave this answer.
pub(crate) fn who_answered(data: &Dataset, i: usize, text: &str) -> Vec<usize> {
    let gave = |v: &Option<f64>| v.is_some_and(|v| data.value_text(i, v) == text);
    let rows = data.columns[i].values.iter().enumerate();
    rows.filter(|(_, v)| gave(v)).map(|(row, _)| row).collect()
}

/// Takes out the people whom the person chose to leave out. `raw` is the file without mended answers.
fn leave_out(
    data: &mut Dataset,
    base: &Dataset,
    raw: &Dataset,
    preparation: &Preparation,
) -> CoreResult<()> {
    let rules = &preparation.excluded;
    if rules.is_empty() {
        return Ok(());
    }
    let mut out = vec![false; base.summary.rows];
    let (mut numbers, mut answers) = (std::collections::BTreeSet::new(), vec![]);
    for rule in rules {
        match rule {
            Exclusion::Rows { rows } => {
                if rows.is_empty() {
                    return Err(CoreError::data("row_unknown", ""));
                }
                for number in rows {
                    let row = base.row_numbers.binary_search(number);
                    let row =
                        row.map_err(|_| CoreError::data("row_unknown", number.to_string()))?;
                    out[row] = true;
                    numbers.insert(*number);
                }
            }
            Exclusion::Answer { column, text } => {
                let i = index(base, column)?;
                let mut who = who_answered(base, i, text);
                if who.is_empty() {
                    // A word that got a number or no answer since: these people are still meant.
                    who = who_answered(raw, i, text);
                }
                if who.is_empty() {
                    return Err(CoreError::data("answer_unknown", text));
                }
                who.iter().for_each(|row| out[*row] = true);
                answers.push(ExcludedAnswer {
                    column: base.summary.columns[i].name.clone(),
                    text: text.clone(),
                    count: who.len(),
                    side: None,
                });
            }
            Exclusion::Range {
                column,
                below,
                above,
            } => {
                let i = index(base, column)?;
                let about = &base.summary.columns[i];
                if about.kind != ColumnKind::Numeric {
                    return Err(CoreError::data("not_numeric", &about.name));
                }
                let is_none = |v| {
                    let mut rules = preparation.missing.iter();
                    rules.any(|m| m.column == *column && m.value == v)
                };
                for (side, limit) in [(Side::Below, below), (Side::Above, above)] {
                    let Some(limit) = limit else { continue };
                    let past = |v: f64| match side {
                        Side::Below => v < *limit,
                        Side::Above => v > *limit,
                    };
                    let mut count = 0;
                    for (row, value) in base.columns[i].values.iter().enumerate() {
                        // A number that means no answer is no amount, however far out it lies.
                        if value.is_some_and(|v| past(v) && !is_none(v)) {
                            out[row] = true;
                            count += 1;
                        }
                    }
                    // Nobody past the limit is no mistake: the rule holds for answers that come later too.
                    answers.push(ExcludedAnswer {
                        column: about.name.clone(),
                        text: limit.to_string(),
                        count,
                        side: Some(side),
                    });
                }
            }
        }
    }
    let kept: Vec<usize> = (0..out.len()).filter(|r| !out[*r]).collect();
    if kept.is_empty() {
        return Err(CoreError::data("nobody_left", ""));
    }
    for column in &mut data.columns {
        column.values = kept.iter().map(|r| column.values[*r]).collect();
    }
    data.row_numbers = kept.iter().map(|r| base.row_numbers[*r]).collect();
    data.summary.rows = kept.len();
    data.summary.excluded = Some(ExcludedPeople {
        total: out.len() - kept.len(),
        rows: numbers.into_iter().collect(),
        answers,
    });
    data.rows_in_base = Some(kept.into_iter().map(|r| [r, r]).collect());
    // Later steps ask how many people have a value, so the counts must be right already.
    data.refresh();
    Ok(())
}

/// Replays the decisions on the file as it was opened.
pub fn prepare(base: &Arc<Dataset>, preparation: &Preparation) -> CoreResult<Dataset> {
    let mended = mend(base, &preparation.mends, &preparation.orders)?;
    // Every later decision is about the answers as they are now.
    let file = mended.as_ref().map_or(&**base, |m| &m.file);
    let mut data = Dataset::clone(file);
    data.summary.token = uuid::Uuid::new_v4().to_string();
    data.base = Some(base.clone());
    data.mended = mended.clone();
    data.preparation = preparation.clone();
    leave_out(&mut data, file, base, preparation)?;
    let base = file;
    for meaning in &preparation.meanings {
        let i = index(base, &meaning.column)?;
        let said = |text: &str| Some(text.trim().to_string()).filter(|t| !t.is_empty());
        let about = &mut data.summary.columns[i];
        about.unit = said(&meaning.unit);
        about.description = said(&meaning.text).or(about.description.take());
    }
    for rule in &preparation.missing {
        let i = index(base, &rule.column)?;
        if data.summary.columns[i].kind != ColumnKind::Numeric {
            return Err(CoreError::data(
                "not_numeric",
                &data.summary.columns[i].name,
            ));
        }
        for v in &mut data.columns[i].values {
            if *v == Some(rule.value) {
                *v = None;
            }
        }
    }
    for coding in &preparation.codings {
        for key in &coding.columns {
            add_coded(&mut data, key, coding, &preparation.words)?;
        }
    }
    for set in &preparation.themes {
        add_themes(&mut data, set, &preparation.words)?;
    }
    // An axis that was made later can still be part of an earlier total.
    let (totals, axes): (Vec<&Axis>, Vec<&Axis>) =
        preparation.axes.iter().partition(|a| a.is_total());
    for axis in axes.into_iter().chain(totals) {
        add_axis(&mut data, axis, &preparation.words)?;
    }
    data.refresh();
    let mut data = match &preparation.joined {
        Some(wanted) => join(&data, wanted, &preparation.words)?,
        None => data,
    };
    data.look_at_design();
    Ok(data)
}

impl Dataset {
    /// What the person said about the rows, or what the file shows of it.
    pub(crate) fn look_at_design(&mut self) {
        self.summary.design = record_of_design(self).map(|design| DesignRecord {
            same: columns_of_places(self),
            ..design
        });
        // Somebody who said that rows go together is still helped by the column that tells the two people apart.
        let apart = |d: &Design| d.rows == Rows::Apart;
        let open =
            !self.preparation.design.as_ref().is_some_and(apart) && self.summary.joined.is_none();
        self.summary.design_sign = open.then(|| sign_of(self)).flatten();
    }
}

pub(crate) fn add_column(
    data: &mut Dataset,
    key: String,
    name: &str,
    column: Column,
    origin: Origin,
) {
    let taken = |n: &str| data.summary.columns.iter().any(|c| c.name == n);
    let mut unique = name.to_string();
    let mut copy = 2;
    while taken(&unique) {
        unique = format!("{name} ({copy})");
        copy += 1;
    }
    data.summary.columns.push(ColumnSummary {
        key,
        name: unique,
        description: None,
        question: None,
        code: None,
        kind: ColumnKind::Numeric,
        valid: 0,
        missing: 0,
        distinct: 0,
        stray_text: vec![],
        stray_cells: 0,
        doubtful_number: None,
        categorical: false,
        labelled: !column.labels.is_empty(),
        named: false,
        suspect_codes: vec![],
        low: None,
        high: None,
        usual: None,
        answers: vec![],
        all_names: vec![],
        no_answer: vec![],
        unit: None,
        origin: Some(origin),
        about_reply: false,
        codes: None,
    });
    data.columns.push(column);
}

fn add_coded(data: &mut Dataset, key: &str, coding: &Coding, words: &Words) -> CoreResult<()> {
    let i = index(data, key)?;
    let name = data.summary.columns[i].name.clone();
    let number = number_of(key, 'V').ok_or_else(|| CoreError::data("unknown_column", ""))?;
    let new_key = format!("C{number}");
    if data.summary.columns[i].kind != ColumnKind::Text || data.index_of(&new_key).is_some() {
        return Err(CoreError::data("coded_twice", name));
    }
    let numbers: BTreeMap<&str, Option<i64>> = coding
        .answers
        .iter()
        .map(|a| (a.text.as_str(), a.value))
        .collect();
    // Every text of the column needs a decision; a forgotten one must not turn into a gap.
    let mut by_code = BTreeMap::new();
    let given: std::collections::BTreeSet<i64> =
        (data.columns[i].values.iter().flatten().map(|v| *v as i64)).collect();
    for (code, text) in &data.columns[i].labels {
        // Only people who were left out gave this answer.
        if !given.contains(code) {
            continue;
        }
        let Some(value) = numbers.get(text.as_str()) else {
            return Err(CoreError::data("answer_without_number", text));
        };
        by_code.insert(*code, *value);
    }
    let values: Vec<Option<f64>> = data.columns[i]
        .values
        .iter()
        .map(|v| v.and_then(|v| by_code[&(v as i64)]).map(|n| n as f64))
        .collect();
    if values.iter().all(Option::is_none) {
        return Err(CoreError::data("no_values", name));
    }
    let mut labels: BTreeMap<i64, String> = BTreeMap::new();
    for answer in &coding.answers {
        let Some(value) = answer.value else { continue };
        labels
            .entry(value)
            .and_modify(|t| *t = format!("{t} / {}", answer.text))
            .or_insert_with(|| answer.text.clone());
    }
    let origin = Origin::Coded {
        from: key.to_string(),
        answers: coding.answers.clone(),
    };
    let new_name = format!("{name} ({})", words.coded);
    add_column(data, new_key, &new_name, Column { values, labels }, origin);
    Ok(())
}

/// The item as it enters the average: itself, or a new column with its answers turned round.
fn add_reversed(data: &mut Dataset, i: usize, axis: &Axis, words: &Words) -> CoreResult<usize> {
    let from = data.summary.columns[i].key.clone();
    let origin = Origin::Reversed {
        from: from.clone(),
        min: axis.min,
        max: axis.max,
    };
    let number = number_of(&from, 'V')
        .or_else(|| number_of(&from, 'C'))
        .ok_or_else(|| CoreError::data("unknown_column", ""))?;
    let key = format!("R{number}");
    if let Some(known) = data.index_of(&key) {
        // An item can belong to an axis and to the whole questionnaire.
        return if data.summary.columns[known].origin == Some(origin) {
            Ok(known)
        } else {
            Err(CoreError::data(
                "reversed_differently",
                &data.summary.columns[i].name,
            ))
        };
    }
    let sum = axis.min + axis.max;
    let column = Column {
        values: data.columns[i]
            .values
            .iter()
            .map(|v| v.map(|v| sum as f64 - v))
            .collect(),
        labels: data.columns[i]
            .labels
            .iter()
            .map(|(v, t)| (sum - v, t.clone()))
            .collect(),
    };
    let source = match &data.summary.columns[i].origin {
        Some(Origin::Coded { from, .. }) => index(data, from)?,
        _ => i,
    };
    let name = format!("{} ({})", data.summary.columns[source].name, words.reversed);
    add_column(data, key, &name, column, origin);
    Ok(data.columns.len() - 1)
}

/// A score that an SPSS file has already can carry the name that the person gives to its axis. The axis is
/// the one to read about, so the column goes back to the name in the file.
fn make_room(data: &mut Dataset, name: &str) {
    let columns = &mut data.summary.columns;
    let same = columns.iter().position(|c| c.name == name);
    let Some((i, code)) = same.and_then(|i| Some((i, columns[i].code.clone()?))) else {
        return;
    };
    if columns.iter().all(|c| c.name != code) {
        columns[i].go_by_code();
    }
}

fn add_axis(data: &mut Dataset, axis: &Axis, words: &Words) -> CoreResult<()> {
    let name = axis.name.trim();
    make_room(data, name);
    if name.is_empty()
        || number_of(&axis.key, 'S').is_none()
        || data.index_of(&axis.key).is_some()
        || data.summary.columns.iter().any(|c| c.name == name)
    {
        return Err(CoreError::data("axis_name", name));
    }
    let total = axis.is_total();
    if total {
        // Its range is that of its axes, checked below.
    } else if axis.min >= axis.max
        || axis.min.unsigned_abs() > 100
        || axis.max.unsigned_abs() > 100
        || axis.max - axis.min >= MAX_OPTIONS
    {
        return Err(CoreError::data("axis_range", name));
    }
    let mut keys: Vec<&String> = axis.items.iter().collect();
    keys.sort();
    keys.dedup();
    if keys.len() < 2 || keys.len() != axis.items.len() {
        return Err(CoreError::data("axis_items", name));
    }
    let (mut items, min, max) = if total {
        parts_of_total(data, axis)?
    } else {
        (vec![], axis.min, axis.max)
    };
    for key in axis.items.iter().filter(|_| !total) {
        let mut i = index(data, key)?;
        let col = &data.summary.columns[i];
        if col.kind != ColumnKind::Numeric
            || !matches!(col.origin, None | Some(Origin::Coded { .. }))
        {
            return Err(CoreError::data("not_numeric", &col.name));
        }
        let offered = |v: &f64| v.fract() == 0.0 && (axis.min as f64..=axis.max as f64).contains(v);
        if let Some(row) = data.columns[i]
            .values
            .iter()
            .position(|v| v.is_some_and(|v| !offered(&v)))
        {
            let value = data.columns[i].values[row].unwrap_or_default();
            let detail = format!("{} = {value} ({})", col.name, data.row_numbers[row]);
            return Err(CoreError::data("outside_scale", detail));
        }
        if axis.reversed.contains(key) {
            i = add_reversed(data, i, axis, words)?;
        }
        items.push(i);
    }

    let share = if axis.min_answered.is_finite() {
        axis.min_answered.clamp(0.0, 1.0)
    } else {
        1.0
    };
    // 0.8 * 5 must ask for 4 answers, not for 5 because of the last binary digit.
    let needed = ((share * items.len() as f64 - 1e-9).ceil() as usize).max(1);
    let (mut partial, mut unscored) = (0, 0);
    let values = (0..data.summary.rows)
        .map(|row| {
            let answers: Vec<f64> = items
                .iter()
                .filter_map(|i| data.columns[*i].values[row])
                .collect();
            if answers.len() < needed {
                unscored += 1;
                return None;
            }
            partial += usize::from(answers.len() < items.len());
            Some(answers.iter().sum::<f64>() / answers.len() as f64)
        })
        .collect::<Vec<_>>();
    if values.iter().all(Option::is_none) {
        return Err(CoreError::data("no_values", name));
    }
    let origin = Origin::Score {
        items: items
            .iter()
            .map(|i| data.summary.columns[*i].key.clone())
            .collect(),
        min,
        max,
        min_answered: share,
        total,
        partial,
        unscored,
    };
    let column = Column {
        values,
        labels: BTreeMap::new(),
    };
    add_column(data, axis.key.clone(), name, column, origin);
    Ok(())
}

/// What stands behind the prepared columns of one result, with the names of the file.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparationRecord {
    pub codings: Vec<Vec<CodedAnswer>>,
    pub themes: Vec<ThemeRecord>,
    pub reversed: Vec<ReversedRecord>,
    pub scores: Vec<ScoreRecord>,
    pub joined: Option<JoinedRecord>,
    pub excluded: Option<ExcludedPeople>,
    pub differences: Vec<DifferenceRecord>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub mended: Vec<MendRecord>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub design: Option<DesignRecord>,
}

/// Codes of one question that take part in a result.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ThemeRecord {
    pub question: String,
    pub second: bool,
    pub read: usize,
    pub unread: usize,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct DifferenceRecord {
    pub name: String,
    pub absolute: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinedRecord {
    pub unit: String,
    pub roles: [String; 2],
    pub units: usize,
    pub left_out: usize,
    pub other_rows: usize,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ReversedRecord {
    pub name: String,
    pub min: i64,
    pub max: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoreRecord {
    pub name: String,
    pub items: usize,
    pub min: i64,
    pub max: i64,
    pub min_answered: f64,
    pub total: bool,
    pub partial: usize,
    pub unscored: usize,
}

/// The record for these columns, and the keys of all columns they were made from.
pub fn record_of(data: &Dataset, keys: &[String]) -> (PreparationRecord, Vec<String>) {
    let mut record = PreparationRecord {
        joined: data.summary.joined.as_ref().map(|j| JoinedRecord {
            unit: j.unit.clone(),
            roles: j.roles.clone(),
            units: j.units,
            left_out: j.left_out_total,
            other_rows: j.other_rows,
        }),
        excluded: data.summary.excluded.clone(),
        design: record_of_design(data),
        ..Default::default()
    };
    let mut seen: Vec<String> = Vec::new();
    let mut open: std::collections::VecDeque<String> = keys.iter().cloned().collect();
    while let Some(key) = open.pop_front() {
        if seen.contains(&key) {
            continue;
        }
        if let Some(i) = data.index_of(&key) {
            let col = &data.summary.columns[i];
            match &col.origin {
                None => {}
                Some(Origin::Pair { from, .. }) => open.extend(from.iter().cloned()),
                Some(Origin::Difference { from, absolute }) => {
                    record.differences.push(DifferenceRecord {
                        name: col.name.clone(),
                        absolute: *absolute,
                    });
                    open.extend(from.iter().cloned());
                }
                Some(Origin::Coded { from, answers }) => {
                    if !record.codings.contains(answers) {
                        record.codings.push(answers.clone());
                    }
                    open.push_back(from.clone());
                }
                Some(Origin::Theme {
                    from,
                    second,
                    read,
                    unread,
                }) => {
                    let about = ThemeRecord {
                        question: data
                            .index_of(from)
                            .map_or(String::new(), |i| data.summary.columns[i].name.clone()),
                        second: *second,
                        read: *read,
                        unread: *unread,
                    };
                    if !record.themes.contains(&about) {
                        record.themes.push(about);
                    }
                }
                Some(Origin::Reversed { from, min, max }) => {
                    record.reversed.push(ReversedRecord {
                        name: col.name.clone(),
                        min: *min,
                        max: *max,
                    });
                    open.push_back(from.clone());
                }
                Some(Origin::Score {
                    items,
                    min,
                    max,
                    min_answered,
                    total,
                    partial,
                    unscored,
                }) => {
                    record.scores.push(ScoreRecord {
                        name: col.name.clone(),
                        items: items.len(),
                        min: *min,
                        max: *max,
                        min_answered: *min_answered,
                        total: *total,
                        partial: *partial,
                        unscored: *unscored,
                    });
                    open.extend(items.iter().cloned());
                }
            }
        }
        seen.push(key);
    }
    let done = data.mended.iter().flat_map(|m| &m.done);
    // With two people in a row, the column `V3` became `V3a` and `V3b`.
    // Columns that say who takes part matter to every result.
    let joined = (data.preparation.joined.iter()).flat_map(|j| [&j.unit, &j.role]);
    let chose = |c: &String| {
        data.preparation.excluded.iter().any(|e| match e {
            Exclusion::Answer { column, .. } | Exclusion::Range { column, .. } => column == c,
            Exclusion::Rows { .. } => false,
        }) || joined.clone().any(|k| k == c)
    };
    let used = |c: &String| chose(c) || (seen.iter()).any(|k| k.trim_end_matches(['a', 'b']) == c);
    record.mended = (done.filter(|(c, _)| used(c)).map(|(_, m)| m.clone())).collect();
    (record, seen)
}
