//! The analyses that a thesis needs beside the common ones: their choices, checked and turned into the
//! arguments of the script. `data_analysis.rs` runs them like every other analysis.

use crate::data_analysis::{
    answers_of, is_left_out, known_column, numeric_column, AnalysisKind, CorrelationMethod,
    DataAnalysisRequest, ResultLabel, ResultTable, MOST_HIDDEN_GROUPS,
};
use crate::dataset::{ColumnKind, Dataset};
use crate::error::{CoreError, CoreResult};
use serde::{Deserialize, Serialize};

/// Choices that only some of these analyses have.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct More {
    /// Which form of the analysis; the words are listed in `tasks`.
    pub task: String,
    /// The number that is known already.
    pub number: Option<f64>,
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
}

/// The part of the population that one group makes up.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Share {
    pub column: String,
    pub value: f64,
    pub percent: f64,
}

pub const MOST_STEPS: usize = 5;
const MOST_TIMES: usize = 10;
const MOST_PARTS: usize = 40;
const MOST_ANSWERS: usize = 10;
const MOST_FACTORS: usize = 30;
const MOST_RAKED: usize = 6;
/// The most answers of a column that a map can show.
const MOST_PLACES: usize = 20;
const MOST_TEST_ITEMS: usize = 150;
const MOST_OPTIONS: usize = 12;
/// Every two of the most options, asked once.
const MOST_PAIRS: usize = 66;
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
        AnalysisKind::TestItems => &["wrong", "left_out"],
        AnalysisKind::Preferences => &["rank", "rank_last", "pairs"],
        AnalysisKind::TrendChange => &["none", "quarters", "months"],
        _ => &[],
    }
}

pub(crate) fn is_ours(kind: AnalysisKind) -> bool {
    matches!(
        kind,
        AnalysisKind::Steadiness
            | AnalysisKind::MixedDesign
            | AnalysisKind::Blocks
            | AnalysisKind::Partial
            | AnalysisKind::KnownNumber
            | AnalysisKind::ManyChoices
            | AnalysisKind::ManyAnswers
            | AnalysisKind::Counts
            | AnalysisKind::Waiting
            | AnalysisKind::Weighted
            | AnalysisKind::TestItems
            | AnalysisKind::Preferences
            | AnalysisKind::AnswerMap
            | AnalysisKind::TrendChange
            | AnalysisKind::Clusters
    )
}

/// The choices as they are kept with the result.
pub(crate) fn recorded(data: &Dataset, req: &DataAnalysisRequest) -> Option<More> {
    let named = |s: &Share| Share {
        column: (data.index_of(&s.column))
            .map_or_else(String::new, |i| data.result_name(i).to_string()),
        ..s.clone()
    };
    is_ours(req.analysis).then(|| More {
        shares: req.more.shares.iter().map(named).collect(),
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

    fn push_shares(&mut self) -> CoreResult<()> {
        let (more, columns) = (&self.req.more, &self.req.further.others);
        if columns.len() > MOST_RAKED {
            return Err(CoreError::data("too_many_columns", MOST_RAKED.to_string()));
        }
        self.push("rake", columns);
        for key in columns {
            let shares: Vec<&Share> = more.shares.iter().filter(|s| s.column == *key).collect();
            let mut codes: Vec<f64> = shares.iter().map(|s| s.value).collect();
            codes.sort_by(f64::total_cmp);
            let whole: f64 = shares.iter().map(|s| s.percent).sum();
            let positive = (shares.iter()).all(|s| s.percent.is_finite() && s.percent > 0.0);
            // Rounded percentages may miss 100 by a little.
            if !positive || (whole - 100.0).abs() > 1.0 || codes != self.codes(key)? {
                let name = &self.data.summary.columns[known_column(self.data, key)?].name;
                return Err(CoreError::data("wrong_shares", name));
            }
            let text = |f: fn(&Share) -> f64| -> Vec<String> {
                shares.iter().map(|s| f(s).to_string()).collect()
            };
            self.push(&format!("codes_{key}"), &text(|s| s.value));
            self.push(&format!("shares_{key}"), &text(|s| s.percent));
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
                asked.push_shares()?;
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
        _ => {}
    }
    Ok(asked.args)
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

/// R knows the choices of a list by their place; people know their names.
pub(crate) fn name_parts<'a>(
    data: &Dataset,
    req: &DataAnalysisRequest,
    tables: &'a mut [ResultTable],
    notes: impl Iterator<Item = &'a mut ResultLabel>,
) -> CoreResult<()> {
    if req.analysis != AnalysisKind::ManyChoices || req.more.task != "list" {
        return Ok(());
    }
    let parts = parts_of(data, req)?;
    let rows = (tables.iter_mut()).flat_map(|t| t.rows.iter_mut().map(|r| &mut r.label));
    for label in rows.chain(notes) {
        let place = (label.key.strip_prefix("part")).and_then(|n| n.parse::<usize>().ok());
        if let Some((name, _)) = place.and_then(|n| parts.get(n.checked_sub(1)?)) {
            label.names = vec![name.clone()];
        }
    }
    Ok(())
}
