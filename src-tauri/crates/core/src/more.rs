//! The analyses that a thesis needs beside the common ones: their choices, checked and turned into the
//! arguments of the script. `data_analysis.rs` runs them like every other analysis.

use crate::data_analysis::{
    answers_of, is_left_out, known_column, numeric_column, AnalysisKind, CorrelationMethod,
    DataAnalysisRequest, ResultLabel, ResultTable, MOST_HIDDEN_GROUPS,
};
use crate::dataset::{ColumnKind, Dataset};
use crate::error::{CoreError, CoreResult};
use crate::responses::{moments_of, start_of, Moments};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};

/// Choices that only some of these analyses have.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct More {
    /// Which form of the analysis; the words are listed in `tasks`.
    pub task: String,
    /// The number that is known already.
    pub number: Option<f64>,
    /// Who is missing: the day on which late answers begin, as 2026-03-07, where the times are written dates.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub day: Option<String>,
    /// A regression in steps: the step of each factor, counting from 1.
    pub steps: Vec<usize>,
    /// The answers, as people read them, that mean "chosen".
    pub accepted: Vec<String>,
    /// The codes of the answers from the lowest to the highest. Without an order, the answer that the
    /// others are compared with comes first.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub order: Vec<f64>,
    /// What the population looks like. In a result, the columns and groups are names.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub shares: Vec<Share>,
    /// A test: the code of the right answer of each item, in the order of `variables`.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub right: Vec<f64>,
    /// Recipes: who belongs to the set of each column. In a result, the columns are names.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub sets: Vec<Belonging>,
    /// Recipes: the factors whose presence the person expects to help.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub expected: Vec<String>,
    /// Recipes: how often a combination must lead to the result, from 0 to 1.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cut: Option<f64>,
    /// Recipes: the fewest people that make a combination count.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub least: Option<usize>,
}

/// Who belongs to the set of a column, such as "high satisfaction".
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Belonging {
    pub column: String,
    /// A quantity: fully outside, neither in nor out, fully inside.
    pub marks: Vec<f64>,
    /// A category: the code of the answer that belongs to the set.
    pub member: Option<f64>,
}

/// The part of the population that one group makes up.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Share {
    pub column: String,
    pub value: f64,
    pub percent: f64,
    /// Groups that have nobody in the file, taken together. `value` then says nothing.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub nobody: bool,
}

pub const MOST_STEPS: usize = 5;
const MOST_TIMES: usize = 10;
/// Results that are compared between groups at once, and columns held constant or read beside the groups.
const MOST_RESULTS: usize = 10;
const MOST_BESIDE: usize = 5;
const MOST_PARTS: usize = 40;
const MOST_ANSWERS: usize = 10;
const MOST_FACTORS: usize = 30;
const MOST_RAKED: usize = 6;
/// Columns in which missing or late people are compared with the others, and those that they left empty.
const MOST_COMPARED: usize = 40;
const MOST_EMPTY: usize = 60;
/// The most answers of a column that a map can show.
const MOST_PLACES: usize = 20;
const MOST_TEST_ITEMS: usize = 150;
const MOST_OPTIONS: usize = 12;
/// Every two of the most options, asked once.
const MOST_PAIRS: usize = 66;
const MOST_NEEDED: usize = 10;
/// Each condition doubles the combinations that people must fill.
const MOST_CONDITIONS: usize = 7;
const MOST_CHOICE_QUESTIONS: usize = 30;
const MOST_CHOICE_OPTIONS: usize = 6;
const MOST_CHOICE_PARTS: usize = 8;
/// Windows takes about 32 000 characters on a command line.
const LONGEST_ARGUMENTS: usize = 24_000;
/// What can stand between the choices of one cell. The first one that appears is the one used.
const SEPARATORS: [&[char]; 4] = [&[';', '؛'], &['|'], &['\n'], &[',', '،']];

/// The forms of an analysis. The first is used when none is named.
fn tasks(kind: AnalysisKind) -> &'static [&'static str] {
    match kind {
        AnalysisKind::Steadiness => &["once", "twice"],
        AnalysisKind::KnownNumber => &["mean", "share"],
        AnalysisKind::ManyChoices => &["ticks", "list"],
        AnalysisKind::ManyAnswers => &["ordered", "unordered"],
        AnalysisKind::Weighted => &["shares", "column"],
        AnalysisKind::WhoMissing => &["left", "late", "asked", "population"],
        AnalysisKind::TestItems => &["wrong", "left_out"],
        AnalysisKind::Preferences => &["rank", "rank_last", "pairs"],
        AnalysisKind::TrendChange => &["none", "quarters", "months"],
        AnalysisKind::MustHave | AnalysisKind::Recipes => &["high", "low"],
        AnalysisKind::Choices => &["titles", "rows"],
        _ => &[],
    }
}

pub(crate) fn is_ours(kind: AnalysisKind) -> bool {
    matches!(
        kind,
        AnalysisKind::Steadiness
            | AnalysisKind::MixedDesign
            | AnalysisKind::Manova
            | AnalysisKind::Blocks
            | AnalysisKind::Partial
            | AnalysisKind::KnownNumber
            | AnalysisKind::ManyChoices
            | AnalysisKind::ManyAnswers
            | AnalysisKind::Counts
            | AnalysisKind::Waiting
            | AnalysisKind::Weighted
            | AnalysisKind::WhoMissing
            | AnalysisKind::TestItems
            | AnalysisKind::Preferences
            | AnalysisKind::AnswerMap
            | AnalysisKind::TrendChange
            | AnalysisKind::Clusters
            | AnalysisKind::MustHave
            | AnalysisKind::Recipes
            | AnalysisKind::Choices
    )
}

/// The choices as they are kept with the result.
pub(crate) fn recorded(data: &Dataset, req: &DataAnalysisRequest) -> Option<More> {
    let name = |key: &String| {
        (data.index_of(key)).map_or_else(String::new, |i| data.result_name(i).to_string())
    };
    let named = |s: &Share| Share {
        column: name(&s.column),
        ..s.clone()
    };
    let belonging = |s: &Belonging| Belonging {
        column: name(&s.column),
        ..s.clone()
    };
    is_ours(req.analysis).then(|| More {
        shares: req.more.shares.iter().map(named).collect(),
        sets: req.more.sets.iter().map(belonging).collect(),
        expected: req.more.expected.iter().map(name).collect(),
        ..req.more.clone()
    })
}

/// The request with its data, and the arguments made from it.
struct Asked<'a> {
    data: &'a Dataset,
    req: &'a DataAnalysisRequest,
    args: Vec<String>,
}

impl Asked<'_> {
    fn push<S: AsRef<str>>(&mut self, name: &str, values: &[S]) {
        if !values.is_empty() {
            let values: Vec<&str> = values.iter().map(AsRef::as_ref).collect();
            self.args.push(format!("{name}={}", values.join(",")));
        }
    }

    fn is_category(&self, key: &String) -> CoreResult<bool> {
        let column = &self.data.summary.columns[known_column(self.data, key)?];
        Ok(column.kind == ColumnKind::Text || self.req.categories.contains(key))
    }

    fn name_of(&self, key: &str) -> CoreResult<&str> {
        Ok(&self.data.summary.columns[known_column(self.data, key)?].name)
    }

    fn quantity(&self, key: &String) -> CoreResult<()> {
        let i = numeric_column(self.data, key)?;
        if self.req.categories.contains(key) {
            let name = &self.data.summary.columns[i].name;
            return Err(CoreError::data("not_numeric", name));
        }
        Ok(())
    }

    fn push_categories<'k>(&mut self, keys: impl Iterator<Item = &'k String>) -> CoreResult<()> {
        let mut categories = vec![];
        for k in keys {
            if self.is_category(k)? {
                categories.push(k);
            }
        }
        self.push("categorical", &categories);
        Ok(())
    }

    /// The answer of a column that the question is about.
    fn push_event(&mut self, key: &str) -> CoreResult<()> {
        let place = known_column(self.data, key)?;
        let event = (self.req.event)
            .filter(|e| self.data.columns[place].values.contains(&Some(*e)))
            .filter(|e| !is_left_out(self.data, self.req, place, *e))
            .ok_or_else(|| CoreError::data("choose_event", ""))?;
        self.push("event", &[event.to_string()]);
        Ok(())
    }

    /// The codes that people gave in a column, in order.
    fn codes(&self, key: &str) -> CoreResult<Vec<f64>> {
        let i = known_column(self.data, key)?;
        let mut codes: Vec<f64> = (self.data.columns[i].values.iter().flatten().copied())
            .filter(|v| !is_left_out(self.data, self.req, i, *v))
            .collect();
        codes.sort_by(f64::total_cmp);
        codes.dedup();
        Ok(codes)
    }

    fn push_order(&mut self, key: &str) -> CoreResult<()> {
        let codes = self.codes(key)?;
        if codes.len() > MOST_ANSWERS {
            return Err(CoreError::data(
                "too_many_answers",
                MOST_ANSWERS.to_string(),
            ));
        }
        let order = &self.req.more.order;
        let mut sorted = order.clone();
        sorted.sort_by(f64::total_cmp);
        // Every answer has one place.
        if sorted != codes {
            return Err(CoreError::data("wrong_order", ""));
        }
        let order: Vec<String> = order.iter().map(f64::to_string).collect();
        self.push("order", &order);
        Ok(())
    }

    /// Who belongs to the set of a column.
    fn push_set(&mut self, key: &String) -> CoreResult<()> {
        let set = self.req.more.sets.iter().find(|s| s.column == *key);
        let name = self.name_of(key)?;
        if self.is_category(key)? {
            let codes = self.codes(key)?;
            let member = (set.and_then(|s| s.member))
                .filter(|m| codes.contains(m))
                .ok_or_else(|| CoreError::data("choose_member", name))?;
            self.push(&format!("is_{key}"), &[member.to_string()]);
            return Ok(());
        }
        let marks: &[f64] = set.map_or(&[], |s| &s.marks);
        let ordered = matches!(marks, [out, middle, inside]
            if marks.iter().all(|m| m.is_finite())
                && ((out < middle && middle < inside) || (out > middle && middle > inside)));
        if !ordered {
            return Err(CoreError::data("wrong_marks", name));
        }
        let marks: Vec<String> = marks.iter().map(f64::to_string).collect();
        self.push(&format!("marks_{key}"), &marks);
        Ok(())
    }

    /// What is known of each group: its percentage of the population, or how many of it were asked.
    /// Only a question about who is missing knows of groups that have nobody in the file.
    fn push_shares(&mut self, counted: bool, with_nobody: bool) -> CoreResult<()> {
        let (more, columns) = (&self.req.more, &self.req.further.others);
        if columns.len() > MOST_RAKED {
            return Err(CoreError::data("too_many_columns", MOST_RAKED.to_string()));
        }
        self.push("rake", columns);
        for key in columns {
            let own = more.shares.iter().filter(|s| s.column == *key);
            let (nobody, shares): (Vec<&Share>, Vec<&Share>) = own.partition(|s| s.nobody);
            let mut codes: Vec<f64> = shares.iter().map(|s| s.value).collect();
            codes.sort_by(f64::total_cmp);
            let mut numbers: Vec<f64> = shares.iter().map(|s| s.percent).collect();
            numbers.extend(nobody.iter().map(|s| s.percent));
            let whole: f64 = numbers.iter().sum();
            let positive = numbers.iter().all(|n| n.is_finite() && *n > 0.0);
            // Rounded percentages may miss 100 by a little. People come in whole numbers.
            let adds_up = match counted {
                true => numbers.iter().all(|n| n.fract() == 0.0),
                false => (whole - 100.0).abs() <= 1.0,
            };
            let known = with_nobody && nobody.len() <= 1 || nobody.is_empty();
            if !positive || !adds_up || !known || codes != self.codes(key)? {
                let code = match counted {
                    true => "wrong_asked",
                    false => "wrong_shares",
                };
                let name = &self.data.summary.columns[known_column(self.data, key)?].name;
                return Err(CoreError::data(code, name));
            }
            let codes: Vec<String> = shares.iter().map(|s| s.value.to_string()).collect();
            let numbers: Vec<String> = numbers.iter().map(f64::to_string).collect();
            self.push(&format!("codes_{key}"), &codes);
            self.push(&format!("shares_{key}"), &numbers);
        }
        Ok(())
    }
}

fn chosen(key: &Option<String>) -> CoreResult<&String> {
    key.as_ref()
        .ok_or_else(|| CoreError::data("choose_columns", ""))
}

pub(crate) fn script_args(data: &Dataset, req: &DataAnalysisRequest) -> CoreResult<Vec<String>> {
    let more = &req.more;
    let vars = &req.variables;
    let others = &req.further.others;
    let mut seen: Vec<&String> = vec![];
    // A column can shape the weights and be described as well.
    let weighted = req.analysis == AnalysisKind::Weighted;
    for key in req.columns() {
        known_column(data, key)?;
        if seen.contains(&key) && !(weighted && others.contains(key)) {
            return Err(CoreError::data("same_column_twice", ""));
        }
        seen.push(key);
    }
    let count = |least: usize, most: usize| match vars.len() {
        n if n < least => Err(CoreError::data("choose_columns", "")),
        n if n > most => Err(CoreError::data("too_many_columns", most.to_string())),
        _ => Ok(()),
    };
    let mut asked = Asked {
        data,
        req,
        args: vec![req.analysis.mode().to_string()],
    };
    let task = match tasks(req.analysis) {
        [] => "",
        [first, ..] if more.task.is_empty() => first,
        known => known
            .iter()
            .find(|t| **t == more.task)
            .ok_or_else(|| CoreError::InvalidArgument(format!("Unknown task '{}'", more.task)))?,
    };
    if !task.is_empty() {
        asked.push("task", &[task]);
    }
    match req.analysis {
        AnalysisKind::Steadiness => {
            if task == "once" {
                count(2, 60)?;
            } else {
                count(2, 2)?;
            }
            for v in vars {
                asked.quantity(v)?;
            }
            asked.push("variables", vars);
        }
        AnalysisKind::MixedDesign => {
            count(2, MOST_TIMES)?;
            for v in vars {
                asked.quantity(v)?;
            }
            asked.push("group", &[chosen(&req.group)?]);
            asked.push("variables", vars);
        }
        AnalysisKind::Manova => {
            count(2, MOST_RESULTS)?;
            if others.len() > MOST_BESIDE {
                return Err(CoreError::data("too_many_columns", MOST_BESIDE.to_string()));
            }
            for v in vars {
                asked.quantity(v)?;
            }
            asked.push("group", &[chosen(&req.group)?]);
            asked.push("variables", vars);
            // One category beside the groups is a second way to group the people. The rest is held constant.
            let mut second: Vec<&String> = vec![];
            let mut held: Vec<&String> = vec![];
            for key in others {
                let place = if asked.is_category(key)? {
                    &mut second
                } else {
                    &mut held
                };
                place.push(key);
            }
            if second.len() > 1 {
                return Err(CoreError::data("one_more_grouping", ""));
            }
            asked.push("second", &second);
            asked.push("covariates", &held);
        }
        AnalysisKind::Blocks => {
            count(2, 30)?;
            let outcome = chosen(&req.outcome)?;
            asked.quantity(outcome)?;
            let last = more.steps.iter().copied().max().unwrap_or(0);
            // Every step adds something, and there is more than one of them.
            let whole = !more.steps.contains(&0) && (1..=last).all(|s| more.steps.contains(&s));
            if more.steps.len() != vars.len() || !(2..=MOST_STEPS).contains(&last) || !whole {
                return Err(CoreError::data("wrong_steps", ""));
            }
            asked.push("outcome", &[outcome]);
            asked.push("predictors", vars);
            let steps: Vec<String> = more.steps.iter().map(usize::to_string).collect();
            asked.push("steps", &steps);
            if req.robust {
                asked.push("errors", &["hc3"]);
            }
            asked.push_categories(vars.iter())?;
        }
        AnalysisKind::Partial => {
            count(2, 20)?;
            if others.is_empty() {
                return Err(CoreError::data("choose_columns", ""));
            }
            if others.len() > 20 {
                return Err(CoreError::data("too_many_columns", "20"));
            }
            for v in vars {
                asked.quantity(v)?;
            }
            asked.push("variables", vars);
            asked.push("covariates", others);
            asked.push_categories(others.iter())?;
            let method = match req.method {
                CorrelationMethod::Pearson => "pearson",
                CorrelationMethod::Spearman => "spearman",
                CorrelationMethod::Kendall => {
                    return Err(CoreError::InvalidArgument(
                        "Held constant only for amounts and ranks".into(),
                    ))
                }
            };
            asked.push("method", &[method]);
        }
        AnalysisKind::KnownNumber => {
            let share = task == "share";
            let fits = |n: &f64| n.is_finite() && (!share || (*n > 0.0 && *n < 100.0));
            let number =
                (more.number.filter(fits)).ok_or_else(|| CoreError::data("wrong_number", ""))?;
            asked.push("number", &[number.to_string()]);
            if share {
                let outcome = chosen(&req.outcome)?;
                asked.push("outcome", &[outcome]);
                asked.push_event(outcome)?;
            } else {
                count(1, 60)?;
                for v in vars {
                    asked.quantity(v)?;
                }
                asked.push("variables", vars);
            }
        }
        AnalysisKind::ManyChoices => {
            asked.push("group", &req.group.iter().collect::<Vec<_>>());
            if task == "list" {
                asked.push("outcome", &[chosen(&req.outcome)?]);
                for (i, (_, codes)) in parts_of(data, req)?.into_iter().enumerate() {
                    let codes: Vec<String> = codes.iter().map(f64::to_string).collect();
                    asked.push(&format!("part{}", i + 1), &codes);
                }
                if asked.args.iter().map(String::len).sum::<usize>() > LONGEST_ARGUMENTS {
                    return Err(CoreError::data("too_many_parts", ""));
                }
            } else {
                count(2, MOST_PARTS)?;
                asked.push("variables", vars);
                for (key, codes) in ticks(data, req)? {
                    let codes: Vec<String> = codes.iter().map(f64::to_string).collect();
                    asked.push(&format!("accept_{key}"), &codes);
                }
            }
        }
        AnalysisKind::ManyAnswers => {
            count(1, MOST_FACTORS)?;
            let outcome = chosen(&req.outcome)?;
            asked.push("outcome", &[outcome]);
            asked.push_order(outcome)?;
            asked.push("predictors", vars);
            asked.push_categories(vars.iter())?;
        }
        AnalysisKind::Counts => {
            count(1, MOST_FACTORS)?;
            let outcome = chosen(&req.outcome)?;
            asked.quantity(outcome)?;
            asked.push("outcome", &[outcome]);
            asked.push("predictors", vars);
            asked.push_categories(vars.iter())?;
            if let Some(exposure) = others.first() {
                asked.quantity(exposure)?;
                asked.push("exposure", &[exposure]);
            }
        }
        AnalysisKind::Waiting => {
            count(0, MOST_FACTORS)?;
            let outcome = chosen(&req.outcome)?;
            asked.quantity(outcome)?;
            let [status] = &others[..] else {
                return Err(CoreError::data("choose_columns", ""));
            };
            asked.push("outcome", &[outcome]);
            asked.push("status", &[status]);
            asked.push_event(status)?;
            asked.push("group", &req.group.iter().collect::<Vec<_>>());
            asked.push("predictors", vars);
            let mut categories: Vec<&String> = req.group.iter().collect();
            for v in vars {
                if asked.is_category(v)? {
                    categories.push(v);
                }
            }
            asked.push("categorical", &categories);
        }
        AnalysisKind::Weighted => {
            count(1, 60)?;
            if others.is_empty() {
                return Err(CoreError::data("choose_columns", ""));
            }
            if task == "column" {
                asked.quantity(&others[0])?;
                asked.push("weight", &[&others[0]]);
            } else {
                asked.push_shares(false, false)?;
            }
            let (mut amounts, mut categories) = (vec![], vec![]);
            for v in vars {
                if asked.is_category(v)? {
                    categories.push(v);
                } else {
                    amounts.push(v);
                }
            }
            asked.push("numeric", &amounts);
            asked.push("category", &categories);
            asked.push("group", &req.group.iter().collect::<Vec<_>>());
        }
        AnalysisKind::WhoMissing if matches!(task, "asked" | "population") => {
            if task == "asked" {
                let total = more.number;
                if total.is_some_and(|n| !(n.is_finite() && n >= 1.0 && n.fract() == 0.0)) {
                    return Err(CoreError::data("wrong_asked", ""));
                }
                if total.is_none() && others.is_empty() {
                    return Err(CoreError::data("wrong_asked", ""));
                }
                asked.push(
                    "number",
                    &total.iter().map(f64::to_string).collect::<Vec<_>>(),
                );
            } else if others.is_empty() {
                return Err(CoreError::data("choose_columns", ""));
            }
            asked.push_shares(task == "asked", true)?;
        }
        AnalysisKind::WhoMissing => {
            count(1, MOST_COMPARED)?;
            asked.push("variables", vars);
            asked.push_categories(vars.iter())?;
            if task == "left" {
                if others.is_empty() {
                    return Err(CoreError::data("choose_columns", ""));
                }
                if others.len() > MOST_EMPTY {
                    return Err(CoreError::data("too_many_columns", MOST_EMPTY.to_string()));
                }
                asked.push("empty", others);
            } else {
                if let Some(time) = &req.group {
                    known_column(data, time)?;
                    asked.push("group", &[time]);
                    let written = moments(data, req)?.is_some();
                    let number = more.number.filter(|n| n.is_finite());
                    // A limit that does not suit the column would be dropped, while the page still names it.
                    let first = match (&more.day, number) {
                        (Some(day), None) if written => {
                            let start = start_of(day);
                            let start = start.ok_or_else(|| CoreError::data("wrong_day", day))?;
                            Some(start.to_string())
                        }
                        (None, number) if !written => number.map(|n| n.to_string()),
                        (None, None) => None,
                        (Some(day), _) => return Err(CoreError::data("wrong_day", day)),
                        (None, Some(n)) => return Err(CoreError::data("wrong_day", n.to_string())),
                    };
                    if let Some(first) = first {
                        asked.push("number", &[first]);
                    }
                }
            }
        }
        AnalysisKind::TestItems => {
            count(2, MOST_TEST_ITEMS)?;
            if more.right.len() != vars.len() || !more.right.iter().all(|r| r.is_finite()) {
                return Err(CoreError::data("choose_right", ""));
            }
            asked.push("variables", vars);
            asked.push("empty", &[task]);
            for (v, right) in vars.iter().zip(&more.right) {
                asked.push(&format!("right_{v}"), &[right.to_string()]);
            }
        }
        AnalysisKind::Preferences => {
            if task == "pairs" {
                count(1, MOST_PAIRS)?;
                push_pairs(&mut asked)?;
            } else {
                count(2, MOST_OPTIONS)?;
                for v in vars {
                    asked.quantity(v)?;
                }
                asked.args.retain(|a| !a.starts_with("task="));
                asked.push("task", &["rank"]);
                asked.push("best", &[if task == "rank" { "first" } else { "last" }]);
            }
            asked.push("variables", vars);
        }
        AnalysisKind::AnswerMap => {
            for (name, key) in [("outcome", &req.outcome), ("group", &req.group)] {
                let key = chosen(key)?;
                if answers_of(data, req, key)?.len() > MOST_PLACES {
                    return Err(CoreError::data("too_many_groups", asked.name_of(key)?));
                }
                asked.push(name, &[key]);
            }
        }
        AnalysisKind::TrendChange => {
            let outcome = chosen(&req.outcome)?;
            asked.quantity(outcome)?;
            asked.push("outcome", &[outcome]);
            if let Some(time) = &req.group {
                numeric_column(data, time)?;
                asked.push("group", &[time]);
            } else if !(data.summary.excluded.is_none() && req.leave_out.is_empty()) {
                // Without a time column the rows are the periods, and a missing row would move the rest.
                return Err(CoreError::data("time_needed", ""));
            }
            let number = (more.number.filter(|n| n.is_finite()))
                .ok_or_else(|| CoreError::data("wrong_period", ""))?;
            asked.push("number", &[number.to_string()]);
        }
        AnalysisKind::Clusters => {
            count(2, 30)?;
            for v in vars {
                asked.quantity(v)?;
            }
            asked.push("variables", vars);
            if let Some(count) = req.further.count {
                if !(2..=MOST_HIDDEN_GROUPS).contains(&count) {
                    return Err(CoreError::InvalidArgument(
                        "Unknown number of groups".into(),
                    ));
                }
                asked.push("count", &[count.to_string()]);
            }
        }
        AnalysisKind::MustHave => {
            count(1, MOST_NEEDED)?;
            let outcome = chosen(&req.outcome)?;
            for v in std::iter::once(outcome).chain(vars) {
                asked.quantity(v)?;
            }
            asked.push("outcome", &[outcome]);
            asked.push("predictors", vars);
        }
        AnalysisKind::Recipes => {
            count(2, MOST_CONDITIONS)?;
            let outcome = chosen(&req.outcome)?;
            asked.push("outcome", &[outcome]);
            asked.push("variables", vars);
            for key in std::iter::once(outcome).chain(vars) {
                asked.push_set(key)?;
            }
            if more.expected.iter().any(|e| !vars.contains(e)) {
                return Err(CoreError::InvalidArgument("Unknown expectation".into()));
            }
            asked.push("expected", &more.expected);
            // Below one half, a combination would lead away from the result more often than to it.
            let cut = more.cut.unwrap_or(0.8);
            if !(0.5..=1.0).contains(&cut) {
                return Err(CoreError::data("wrong_cut", ""));
            }
            asked.push("cut", &[cut.to_string()]);
            asked.push("least", &[more.least.unwrap_or(1).max(1).to_string()]);
        }
        AnalysisKind::Choices if task == "rows" => {
            count(1, MOST_CHOICE_PARTS)?;
            let picked = chosen(&req.outcome)?;
            let [question] = &others[..] else {
                return Err(CoreError::data("choose_columns", ""));
            };
            asked.push("person", &[chosen(&req.group)?]);
            asked.push("question", &[question]);
            asked.push("chosen", &[picked]);
            asked.push_event(picked)?;
            asked.push("variables", vars);
        }
        AnalysisKind::Choices => {
            count(1, MOST_CHOICE_QUESTIONS)?;
            push_design(&mut asked)?;
        }
        _ => {}
    }
    Ok(asked.args)
}

/// The column that says when each person answered, when it holds written dates, and the moment behind
/// each of its codes. R sees numbers only, and the codes of texts say nothing about their order in time.
/// `None` for a column of numbers, and an error where the texts are no dates.
pub(crate) fn moments(
    data: &Dataset,
    req: &DataAnalysisRequest,
) -> CoreResult<Option<(usize, HashMap<u64, i64>)>> {
    if req.analysis != AnalysisKind::WhoMissing || req.more.task != "late" {
        return Ok(None);
    }
    let Some(column) = req.group.as_ref().and_then(|g| data.index_of(g)) else {
        return Ok(None);
    };
    let about = &data.summary.columns[column];
    if about.kind != ColumnKind::Text {
        return Ok(None);
    }
    let codes: Vec<f64> = (data.columns[column].values.iter().flatten().copied())
        .filter(|v| !is_left_out(data, req, column, *v))
        .collect();
    let texts: Vec<String> = codes.iter().map(|v| data.value_text(column, *v)).collect();
    let read = match moments_of(&texts) {
        Moments::Read(read) => read,
        // The later half is the same either way. A day to begin at is not.
        Moments::OrderOnly(read) if req.more.day.is_none() => read,
        Moments::OrderOnly(_) | Moments::DayOrMonth => {
            return Err(CoreError::data("day_or_month", about.name.clone()));
        }
        Moments::NoDates => return Err(CoreError::data("no_time", about.name.clone())),
    };
    let at = (codes.iter().map(|v| v.to_bits()).zip(read)).filter_map(|(v, at)| Some((v, at?)));
    Ok(Some((column, at.collect())))
}

/// The options of every question as its title describes them: the place of each level in the list of
/// its part, or a zero for "none of these", and the code of the answer that picks each option.
fn push_design(asked: &mut Asked) -> CoreResult<()> {
    let design = Design::read(asked.data, asked.req)?;
    asked.push("questions", &asked.req.variables);
    asked.push("parts", &[design.parts.len().to_string()]);
    for (v, options) in asked.req.variables.iter().zip(&design.questions) {
        let levels: Vec<String> = (options.iter())
            .map(|o| match &o.levels[..] {
                [] => "0".to_string(),
                levels => (levels.iter().map(usize::to_string).collect::<Vec<_>>()).join("."),
            })
            .collect();
        asked.push(&format!("design_{v}"), &levels);
        let answers = answers_of(asked.data, asked.req, v)?;
        let mut codes = vec!["NA".to_string(); options.len()];
        for (code, text) in answers {
            if let Some(i) = options.iter().position(|o| o.is_said_by(&text)) {
                // Two spellings of one answer would need two codes for one option.
                if codes[i] != "NA" {
                    return Err(CoreError::data("two_words_one_choice", asked.name_of(v)?));
                }
                codes[i] = code.to_string();
            }
        }
        if codes.iter().all(|c| c == "NA") {
            return Err(CoreError::data("answers_name_no_choice", asked.name_of(v)?));
        }
        asked.push(&format!("answers_{v}"), &codes);
    }
    Ok(())
}

struct ChoiceOption {
    /// The letter or word that people pick.
    name: String,
    text: String,
    /// The place of the level of each part, counting from 1. Empty for "none of these".
    levels: Vec<usize>,
}

impl ChoiceOption {
    fn is_said_by(&self, answer: &str) -> bool {
        let answer = tidy(answer).to_lowercase();
        let name = self.name.to_lowercase();
        let before = answer.split(':').next().unwrap_or_default();
        // "A", "Option A", "A: price = 100 ..." or the description alone.
        let last = before.split(' ').next_back().unwrap_or_default();
        last == name || answer == self.text.to_lowercase()
    }
}

/// A choice experiment as the titles of its questions tell it, such as
/// `A: price = 100; delivery = one day | B: price = 150; delivery = same day | C: none`.
struct Design {
    parts: Vec<(String, Vec<String>)>,
    questions: Vec<Vec<ChoiceOption>>,
}

fn tidy(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// A question that was asked twice got a number behind its title when the file was opened: "... speed = fast (2)". An
/// option that is really called "fast (2)" is only taken for a copy when the same title without it is there too.
fn title_as_written<'a>(data: &Dataset, name: &'a str) -> &'a str {
    let numbered = (name.strip_suffix(')')).and_then(|n| n.rsplit_once(" ("));
    match numbered {
        Some((first, copy))
            if copy.parse::<usize>().is_ok_and(|c| c > 1)
                && data.summary.columns.iter().any(|c| c.name == first) =>
        {
            first
        }
        _ => name,
    }
}

impl Design {
    fn read(data: &Dataset, req: &DataAnalysisRequest) -> CoreResult<Self> {
        // First the words, because the levels get their places only when all of them are known.
        type Said = (String, String, Vec<(String, String)>);
        let mut said: Vec<Vec<Said>> = vec![];
        let mut parts: Vec<(String, Vec<String>)> = vec![];
        for v in &req.variables {
            let title = title_as_written(data, &data.summary.columns[known_column(data, v)?].name);
            let mut options: Vec<Said> = vec![];
            for option in title.split('|') {
                let head = &option[..option.find('=').unwrap_or(option.len())];
                let Some(colon) = head.rfind(':') else {
                    return Err(CoreError::data("no_design", title));
                };
                let name = tidy(&option[..colon]);
                let name = name.split(' ').next_back().unwrap_or_default().to_string();
                let text = tidy(&option[colon + 1..]);
                let mut levels = vec![];
                for piece in text.split([';', '؛']).filter(|_| text.contains('=')) {
                    if piece.trim().is_empty() {
                        continue;
                    }
                    let Some((part, level)) = piece.split_once('=') else {
                        return Err(CoreError::data("no_design", title));
                    };
                    levels.push((tidy(part), tidy(level)));
                }
                if name.is_empty() || options.iter().any(|o| o.0 == name) {
                    return Err(CoreError::data("no_design", title));
                }
                options.push((name, text, levels));
            }
            if !(2..=MOST_CHOICE_OPTIONS).contains(&options.len()) {
                return Err(CoreError::data("no_design", title));
            }
            for (_, _, levels) in options.iter().filter(|o| !o.2.is_empty()) {
                if parts.is_empty() {
                    parts = levels.iter().map(|(p, _)| (p.clone(), vec![])).collect();
                }
                let known = parts
                    .iter()
                    .all(|(p, _)| levels.iter().any(|(q, _)| p == q));
                if !known || parts.len() != levels.len() {
                    return Err(CoreError::data("choice_parts_differ", title));
                }
                for (part, level) in levels {
                    for (name, all) in &mut parts {
                        if name == part && !all.contains(level) {
                            all.push(level.clone());
                        }
                    }
                }
            }
            said.push(options);
        }
        if parts.is_empty() {
            return Err(CoreError::data("no_design", ""));
        }
        if parts.len() > MOST_CHOICE_PARTS {
            return Err(CoreError::data(
                "too_many_columns",
                MOST_CHOICE_PARTS.to_string(),
            ));
        }
        for (_, levels) in &mut parts {
            // Prices and times read best from the lowest to the highest.
            if levels.iter().all(|l| amount(l).is_some()) {
                levels.sort_by(|a, b| amount(a).partial_cmp(&amount(b)).expect("numbers"));
            }
        }
        let place = |(name, levels): &(String, Vec<String>), given: &[(String, String)]| {
            let level = given.iter().find(|(p, _)| p == name).map(|(_, l)| l);
            1 + (levels.iter().position(|l| Some(l) == level)).expect("collected above")
        };
        let questions = (said.into_iter())
            .map(|options| {
                (options.into_iter())
                    .map(|(name, text, given)| ChoiceOption {
                        name,
                        text,
                        levels: match given.is_empty() {
                            true => vec![],
                            false => parts.iter().map(|p| place(p, &given)).collect(),
                        },
                    })
                    .collect()
            })
            .collect();
        Ok(Self { parts, questions })
    }

    /// `A2` is the second part and `A2|A2=3` the same with its third level.
    fn names(&self, reference: &str) -> Option<Vec<String>> {
        let at = |n: &str| n.parse::<usize>().ok()?.checked_sub(1);
        (reference.split('|'))
            .map(|piece| {
                let (part, level) = match piece.split_once('=') {
                    Some((part, level)) => (part, Some(level)),
                    None => (piece, None),
                };
                let (name, levels) = self.parts.get(at(part.strip_prefix('A')?)?)?;
                match level {
                    Some(level) => levels.get(at(level)?).cloned(),
                    None => Some(name.clone()),
                }
            })
            .collect()
    }
}

/// The number that a level starts with, such as 100 in "100 pounds".
fn amount(level: &str) -> Option<f64> {
    let digit = |c: char| match c {
        '٠'..='٩' => char::from_digit(c as u32 - '٠' as u32, 10),
        '٫' => Some('.'),
        '٬' | ',' => None,
        c => Some(c),
    };
    let text: String = (level.chars())
        .take_while(|c| c.is_numeric() || ".,٫٬-".contains(*c))
        .filter_map(digit)
        .collect();
    text.parse().ok()
}

/// Questions that put two options against each other. The same option can have another code in each
/// column, so R gets its place in the list of all options.
fn push_pairs(asked: &mut Asked) -> CoreResult<()> {
    let mut options: Vec<(String, String)> = vec![];
    for v in &asked.req.variables {
        let answers = answers_of(asked.data, asked.req, v)?;
        if answers.len() != 2 {
            return Err(CoreError::data("two_answers_needed", asked.name_of(v)?));
        }
        let (mut codes, mut places) = (vec![], vec![]);
        for (code, text) in answers {
            let known = options.iter().position(|(t, _)| *t == text);
            let place = known.unwrap_or_else(|| {
                options.push((text, format!("{v}:{code}")));
                options.len() - 1
            });
            codes.push(code.to_string());
            places.push((place + 1).to_string());
        }
        asked.push(&format!("codes_{v}"), &codes);
        asked.push(&format!("place_{v}"), &places);
    }
    if options.len() > MOST_OPTIONS {
        return Err(CoreError::data(
            "too_many_options",
            MOST_OPTIONS.to_string(),
        ));
    }
    let levels: Vec<&String> = options.iter().map(|(_, r)| r).collect();
    asked.push("levels", &levels);
    Ok(())
}

/// The codes that mean "chosen" in each column. Some forms write the name of the choice and leave the
/// rest empty, so a column with one answer that no other column has is chosen wherever it is filled.
fn ticks(data: &Dataset, req: &DataAnalysisRequest) -> CoreResult<Vec<(String, Vec<f64>)>> {
    let mut all = vec![];
    for v in &req.variables {
        all.push((v.clone(), answers_of(data, req, v)?));
    }
    let shared = |text: &String| {
        (all.iter())
            .filter(|(_, a)| a.iter().any(|(_, t)| t == text))
            .count()
            > 1
    };
    let mut out = vec![];
    for (key, answers) in &all {
        let codes: Vec<f64> = match &answers[..] {
            [(code, text)] if !shared(text) && !req.more.accepted.contains(text) => vec![*code],
            _ => (answers.iter())
                .filter(|(_, text)| req.more.accepted.contains(text))
                .map(|(code, _)| *code)
                .collect(),
        };
        out.push((key.clone(), codes));
    }
    if out.iter().all(|(_, codes)| codes.is_empty()) {
        return Err(CoreError::data("choose_ticks", ""));
    }
    Ok(out)
}

/// Whether the cells of a column hold several choices from one list, as when people ticked all that apply.
/// `answers`: each text with the people who have it. In free sentences with commas few parts come again.
pub(crate) fn holds_choices(answers: &[(&str, usize)]) -> bool {
    let holds = |text: &str| SEPARATORS.iter().position(|s| text.contains(*s));
    let Some(separator) = answers.iter().filter_map(|(t, _)| holds(t)).min() else {
        return false;
    };
    let separator = SEPARATORS[separator];
    let people = |wanted: &dyn Fn(&str) -> bool| -> usize {
        let these = answers.iter().filter(|(t, _)| wanted(t));
        these.map(|(_, count)| count).sum()
    };
    let several = people(&|t| t.split(separator).filter(|p| !p.trim().is_empty()).count() > 1);
    let mut parts: BTreeMap<&str, usize> = BTreeMap::new();
    for (text, count) in answers {
        for part in text.split(separator).map(str::trim) {
            *parts.entry(part).or_default() += count;
        }
    }
    parts.remove("");
    let named: usize = parts.values().sum();
    several >= 2
        && several * 10 >= people(&|_| true)
        && (2..=MOST_PARTS).contains(&parts.len())
        && named >= 3 * parts.len()
}

/// The choices written in one column, such as "Phone; Laptop", in the order they first appear, with the
/// codes of the cells that name them.
fn parts_of(data: &Dataset, req: &DataAnalysisRequest) -> CoreResult<Vec<(String, Vec<f64>)>> {
    let i = known_column(data, chosen(&req.outcome)?)?;
    let name = &data.summary.columns[i].name;
    let mut codes: Vec<f64> = (data.columns[i].values.iter().flatten().copied())
        .filter(|v| !is_left_out(data, req, i, *v))
        .collect();
    codes.sort_by(f64::total_cmp);
    codes.dedup();
    let cells: Vec<(f64, String)> = (codes.into_iter())
        .map(|c| (c, data.value_text(i, c)))
        .collect();
    let separator = (SEPARATORS.iter())
        .find(|s| cells.iter().any(|(_, text)| text.contains(**s)))
        .ok_or_else(|| CoreError::data("no_separator", name))?;
    let mut parts: Vec<(String, Vec<f64>)> = vec![];
    for (code, text) in &cells {
        for part in text.split(*separator) {
            let part = part.split_whitespace().collect::<Vec<_>>().join(" ");
            if part.is_empty() {
                continue;
            }
            match parts.iter_mut().find(|(p, _)| *p == part) {
                Some((_, codes)) if codes.contains(code) => {}
                Some((_, codes)) => codes.push(*code),
                None => parts.push((part, vec![*code])),
            }
        }
        if parts.len() > MOST_PARTS {
            return Err(CoreError::data("too_many_parts", MOST_PARTS.to_string()));
        }
    }
    Ok(parts)
}

/// What an error of a choice experiment speaks about, when its design stands in the titles.
pub(crate) fn part_names(
    data: &Dataset,
    req: &DataAnalysisRequest,
    key: &str,
) -> Option<Vec<String>> {
    let ours = req.analysis == AnalysisKind::Choices && req.more.task != "rows";
    ours.then(|| Design::read(data, req).ok()?.names(key))?
}

/// "Which do you use? [Phone]" and "Which do you use?/Phone", as survey programs name the column of a choice.
fn question_and_choice(name: &str) -> Option<(&str, &str)> {
    let name = name.trim();
    let (question, choice) = match name.strip_suffix(']') {
        Some(open) => open.rsplit_once('[')?,
        None => name.rsplit_once('/')?,
    };
    let (question, choice) = (question.trim(), choice.trim());
    (!question.is_empty() && !choice.is_empty()).then_some((question, choice))
}

/// The question that all these columns are choices of, and what each column calls its choice.
pub(crate) fn shared_question(
    data: &Dataset,
    keys: &[String],
) -> Option<(String, Vec<(String, String)>)> {
    let mut question = None;
    let mut choices: Vec<(String, String)> = Vec::new();
    for key in keys {
        let column = data.summary.columns.iter().find(|c| c.key == *key)?;
        let (asked, choice) = question_and_choice(&column.name)?;
        let known = question.get_or_insert_with(|| asked.to_string());
        if known != asked || choices.iter().any(|(_, c)| c == choice) {
            return None;
        }
        choices.push((key.clone(), choice.to_string()));
    }
    question.filter(|_| choices.len() > 1).map(|q| (q, choices))
}

/// R knows the choices of a list by their place; people know their names.
pub(crate) fn name_parts<'a>(
    data: &Dataset,
    req: &DataAnalysisRequest,
    tables: &'a mut [ResultTable],
    notes: impl Iterator<Item = &'a mut ResultLabel>,
) -> CoreResult<()> {
    let rows = (tables.iter_mut()).flat_map(|t| t.rows.iter_mut().map(|r| &mut r.label));
    if req.analysis == AnalysisKind::Choices && req.more.task != "rows" {
        let design = Design::read(data, req)?;
        for label in rows.chain(notes) {
            if let Some(names) = design.names(&label.key) {
                label.names = names;
            }
        }
        return Ok(());
    }
    if req.analysis != AnalysisKind::ManyChoices {
        return Ok(());
    }
    if req.more.task == "ticks" {
        let choices = shared_question(data, &req.variables).map_or(vec![], |(_, c)| c);
        for label in rows.chain(notes) {
            if let Some((_, choice)) = choices.iter().find(|(key, _)| *key == label.key) {
                label.names = vec![choice.clone()];
            }
        }
        return Ok(());
    }
    let parts = parts_of(data, req)?;
    for label in rows.chain(notes) {
        let place = (label.key.strip_prefix("part")).and_then(|n| n.parse::<usize>().ok());
        if let Some((name, _)) = place.and_then(|n| parts.get(n.checked_sub(1)?)) {
            label.names = vec![name.clone()];
        }
    }
    Ok(())
}
