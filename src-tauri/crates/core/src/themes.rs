//! Codes for written answers. A person reads each answer and says what it mentions; the app never
//! decides. Each code becomes a column with "mentioned" and "not mentioned".

use crate::dataset::{Column, ColumnKind, Dataset};
use crate::error::{CoreError, CoreResult};
use crate::prepare::{add_column, index, number_of, Origin, Words};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// The saved decisions of one column must stay small enough to be kept with each result.
const MAX_ANSWERS: usize = 5_000;
const MAX_CODES: usize = 60;
const MAX_NAME: usize = 120;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct ThemeSet {
    /// A text column of the file.
    pub column: String,
    pub codes: Vec<Theme>,
    /// The codes of each answer that was read, by the id of the answer. An empty list means that
    /// none of them fits; an answer that is not here has not been read. The words of the answers
    /// are not kept, because results and their files may be passed on.
    pub answers: BTreeMap<String, Vec<u32>>,
    /// The same for a second person, who read some or all of the answers.
    pub second: BTreeMap<String, Vec<u32>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Theme {
    pub id: u32,
    pub name: String,
}

/// The written answers of one column, for the person to read.
#[derive(Debug, Clone, Serialize)]
pub struct WrittenAnswers {
    pub answers: Vec<WrittenAnswer>,
    pub blank: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct WrittenAnswer {
    pub id: String,
    pub text: String,
    pub count: usize,
    /// The first row of the file with this answer.
    pub row: usize,
}

/// Stands for the words of an answer. The same words always have the same id.
fn id_of(text: &str) -> String {
    crate::security::sha256_bytes(text.as_bytes())[..12].to_string()
}

fn written_column(data: &Dataset, key: &str) -> CoreResult<usize> {
    let i = index(data, key)?;
    let about = &data.summary.columns[i];
    if about.kind != ColumnKind::Text || about.origin.is_some() {
        return Err(CoreError::data("not_written", &about.name));
    }
    Ok(i)
}

/// The answers in the order of the file.
pub fn written_answers(data: &Dataset, key: &str) -> CoreResult<WrittenAnswers> {
    let i = written_column(data, key)?;
    let column = &data.columns[i];
    let mut place: BTreeMap<i64, usize> = BTreeMap::new();
    let mut answers: Vec<WrittenAnswer> = Vec::new();
    let mut blank = 0;
    for (row, value) in column.values.iter().enumerate() {
        let Some(value) = value else {
            blank += 1;
            continue;
        };
        if let Some(known) = place.get(&(*value as i64)) {
            answers[*known].count += 1;
            continue;
        }
        if answers.len() == MAX_ANSWERS {
            return Err(CoreError::data("too_many_answers", MAX_ANSWERS.to_string()));
        }
        place.insert(*value as i64, answers.len());
        let text = data.value_text(i, *value);
        answers.push(WrittenAnswer {
            id: id_of(&text),
            text,
            count: 1,
            row: data.row_numbers[row],
        });
    }
    Ok(WrittenAnswers { answers, blank })
}

/// The words of the answers that a reader has read, and of those that mention one code.
pub(crate) fn words_of(
    data: &Dataset,
    set: &ThemeSet,
    second: bool,
    code: u32,
) -> CoreResult<[Vec<String>; 2]> {
    let reading = if second { &set.second } else { &set.answers };
    let mut words = [vec![], vec![]];
    for text in data.columns[index(data, &set.column)?].labels.values() {
        if let Some(codes) = reading.get(&id_of(text)) {
            words[0].push(text.clone());
            if codes.contains(&code) {
                words[1].push(text.clone());
            }
        }
    }
    Ok(words)
}

/// Adds a column for each code: `T4x1` for the first code of `V4`, and `U4x1` for the second reader.
pub fn add_themes(data: &mut Dataset, set: &ThemeSet, words: &Words) -> CoreResult<()> {
    let i = written_column(data, &set.column)?;
    let question = data.summary.columns[i].name.clone();
    let number = number_of(&set.column, 'V')
        .ok_or_else(|| CoreError::data("unknown_column", ""))?
        .to_string();
    let ids: BTreeSet<u32> = set.codes.iter().map(|c| c.id).collect();
    let names: BTreeSet<&str> = set.codes.iter().map(|c| c.name.trim()).collect();
    let given = [&set.answers, &set.second];
    if set.codes.len() > MAX_CODES
        || ids.len() < set.codes.len()
        || names.len() < set.codes.len()
        || (names.iter()).any(|n| n.is_empty() || n.chars().count() > MAX_NAME)
        || (given.iter().flat_map(|g| g.values().flatten())).any(|id| !ids.contains(id))
    {
        return Err(CoreError::data("theme_codes", question));
    }
    if set.codes.is_empty() {
        return Ok(());
    }
    if data
        .index_of(&format!("T{number}x{}", set.codes[0].id))
        .is_some()
    {
        return Err(CoreError::data("coded_twice", question));
    }

    let ids: BTreeMap<i64, String> = (data.columns[i].labels.iter())
        .map(|(code, text)| (*code, id_of(text)))
        .collect();
    let labels = BTreeMap::from([
        (0, words.not_mentioned.clone()),
        (1, words.mentioned.clone()),
    ]);
    for (second, reading) in given.into_iter().enumerate() {
        let second = second == 1;
        if second && reading.is_empty() {
            continue;
        }
        // For each person: nothing without an answer, and the codes only once the answer was read.
        let decided: Vec<Option<Option<&Vec<u32>>>> = (data.columns[i].values.iter())
            .map(|v| v.map(|v| ids.get(&(v as i64)).and_then(|id| reading.get(id))))
            .collect();
        let read = decided.iter().flatten().flatten().count();
        let unread = decided.iter().flatten().count() - read;
        for code in &set.codes {
            let values = (decided.iter())
                .map(|d| (*d)?.map(|codes| f64::from(u8::from(codes.contains(&code.id)))))
                .collect();
            let name = code.name.trim();
            let (letter, name) = if second {
                ('U', format!("{name} ({})", words.second_reader))
            } else {
                ('T', name.to_string())
            };
            let origin = Origin::Theme {
                from: set.column.clone(),
                second,
                read,
                unread,
            };
            let column = Column {
                values,
                labels: labels.clone(),
            };
            let key = format!("{letter}{number}x{}", code.id);
            add_column(data, key, &name, column, origin);
            if let Some(about) = data.summary.columns.last_mut() {
                // Two answers without an amount, which every analysis reads as a category.
                about.kind = ColumnKind::Text;
                about.description = Some(question.clone());
            }
        }
    }
    Ok(())
}
