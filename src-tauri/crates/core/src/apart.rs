//! The same analysis for one group of the people at a time. Nothing stays divided afterwards: every run says
//! itself which people it is about, and the data as a whole stay as they are.

use crate::data_analysis::DataAnalysisRequest;
use crate::dataset::Dataset;
use crate::error::{CoreError, CoreResult};
use crate::prepare::{index, who_answered};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

/// More groups than this are places or people, and not kinds of people.
const MOST_GROUPS: usize = 20;

/// The people that one run looks at: those who gave this answer in this column.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OnlyGroup {
    /// Its key in a request, and its name in a result.
    pub column: String,
    /// The answer as the page shows it.
    pub text: String,
    /// How many groups were run one after another. It changes no number.
    #[serde(default)]
    pub groups: usize,
}

/// One group before anything is calculated.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GroupApart {
    pub text: String,
    pub people: usize,
    /// How many of them answered every column of the analysis.
    pub answered: usize,
}

/// The rows of the file with the people outside the group.
pub(crate) fn rows_outside(data: &Dataset, only: &OnlyGroup) -> CoreResult<Vec<usize>> {
    // One row holds two people then, and only one of the two rows of the file has the answer.
    if data.summary.joined.is_some() {
        return Err(CoreError::data("groups_of_pairs", ""));
    }
    let inside: BTreeSet<usize> = who_answered(data, index(data, &only.column)?, &only.text)
        .into_iter()
        .collect();
    if inside.is_empty() {
        return Err(CoreError::data("answer_unknown", &only.text));
    }
    let numbers = data.row_numbers.iter().enumerate();
    Ok(numbers
        .filter(|(row, _)| !inside.contains(row))
        .map(|(_, number)| *number)
        .collect())
}

/// The groups of a column in the order of its answers, and how many people the analysis would have in each.
pub fn groups_apart(
    data: &Dataset,
    req: &DataAnalysisRequest,
    column: &str,
) -> CoreResult<Vec<GroupApart>> {
    let i = index(data, column)?;
    let about = &data.summary.columns[i];
    if !data.is_categorical(i) {
        return Err(CoreError::data("not_categories", &about.name));
    }
    if about.answers.len() > MOST_GROUPS {
        return Err(CoreError::data("too_many_groups", &about.name));
    }
    let used: Vec<usize> = req.columns().filter_map(|key| data.index_of(key)).collect();
    let is_code = |i: usize, value: f64| {
        let mut codes = req.missing_codes.iter();
        codes.any(|m| m.value == value && data.index_of(&m.column) == Some(i))
    };
    let answered = |row: &usize| {
        let mut columns = used.iter();
        columns.all(|i| data.columns[*i].values[*row].is_some_and(|v| !is_code(*i, v)))
    };
    // A number that somebody said means no answer is no group.
    let groups = about.answers.iter().filter(|a| !is_code(i, a.value));
    // Earlier versions gave two numbers of SPSS one name, and a group is found by its name.
    let mut once = BTreeSet::new();
    let groups = groups.filter(|a| once.insert(&a.text));
    Ok(groups
        .map(|answer| {
            let who = who_answered(data, i, &answer.text);
            GroupApart {
                text: answer.text.clone(),
                people: who.len(),
                answered: who.iter().filter(|row| answered(row)).count(),
            }
        })
        .collect())
}
