//! What each analysis needs and takes: one list in `resources/analyses/needs.json`. The page reads the
//! same file for its forms and for what the assistant may plan, so that no limit is written twice.

use crate::data_analysis::AnalysisKind;
use crate::error::{CoreError, CoreResult};
use serde::Deserialize;
use std::collections::HashMap;
use std::sync::LazyLock;

/// How an analysis takes the rows of a file.
#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Rows {
    /// Its tests and intervals need rows that have nothing to do with each other.
    Apart,
    /// It allows for rows that share the column in `group`.
    Shared,
    /// It counts or describes them. With groups it compares them, and then takes them for apart.
    Counted,
    /// Its own form says what a row is, such as a month or a case that was judged.
    Own,
}

/// What a limit is about.
#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Part {
    /// The list of columns that the analysis is about.
    Columns,
    /// Its second list of columns.
    Others,
    /// Both lists.
    Together,
    /// The steps in which factors enter a regression.
    Steps,
    /// Mediators side by side, and in a sequence.
    Mediators,
    Chain,
    /// The axes of a model, and its arrows that change with another axis.
    Axes,
    Moderations,
    /// The places of a drawing of causes.
    Places,
    /// The groups or factors that a theory speaks about.
    Claims,
    /// The kinds of people to look for.
    Kinds,
    /// The different answers of the result.
    Answers,
}

/// The least that is needed, and the most that is taken. Without a second number there is no most.
#[derive(Debug, Clone, Copy, Default, Deserialize, PartialEq, Eq)]
pub(crate) struct Limits(usize, Option<usize>);

impl Limits {
    pub(crate) fn hold(self, n: usize) -> bool {
        n >= self.0 && self.most_below(n).is_none()
    }

    /// The most, when there are more than that.
    pub(crate) fn most_below(self, n: usize) -> Option<usize> {
        self.1.filter(|most| n > *most)
    }

    /// The error that the page puts into words.
    pub(crate) fn check(self, n: usize) -> CoreResult<()> {
        if n < self.0 {
            return Err(CoreError::data("choose_columns", ""));
        }
        match self.most_below(n) {
            Some(most) => Err(CoreError::data("too_many_columns", most.to_string())),
            None => Ok(()),
        }
    }
}

type Takes = HashMap<Part, Limits>;

#[derive(Debug, Clone, Deserialize)]
struct Form {
    task: String,
    #[serde(default)]
    takes: Takes,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct Needs {
    pub(crate) rows: Rows,
    /// Its intervals can have another level than 95%.
    pub(crate) level: bool,
    #[serde(default)]
    takes: Takes,
    /// The first one is used when none is named.
    #[serde(default)]
    forms: Vec<Form>,
}

static REGISTER: LazyLock<HashMap<AnalysisKind, Needs>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../resources/analyses/needs.json"))
        .expect("the list of what analyses need")
});

pub(crate) fn needs(kind: AnalysisKind) -> &'static Needs {
    &REGISTER[&kind]
}

/// The form of an analysis that a request names, or the usual one. Empty when it has only one.
pub(crate) fn task_of(kind: AnalysisKind, asked: &str) -> CoreResult<&'static str> {
    let forms = &needs(kind).forms;
    match forms.iter().find(|f| f.task == asked) {
        Some(form) => Ok(&form.task),
        None if asked.is_empty() || forms.is_empty() => {
            Ok(forms.first().map_or("", |f| f.task.as_str()))
        }
        None => Err(CoreError::InvalidArgument(format!(
            "Unknown task '{asked}'"
        ))),
    }
}

/// How many of a part an analysis needs and takes, in one of its forms. No limit where the list names none.
pub(crate) fn takes(kind: AnalysisKind, part: Part, task: &str) -> Limits {
    let about = needs(kind);
    let form = about.forms.iter().find(|f| f.task == task);
    (form.and_then(|f| f.takes.get(&part)))
        .or_else(|| about.takes.get(&part))
        .copied()
        .unwrap_or_default()
}
