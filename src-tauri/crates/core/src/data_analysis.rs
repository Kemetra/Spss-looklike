//! Runs the built-in analyses on an opened data file. R computes every number; this module sends it
//! coded numbers only and puts the real column and group names back into the result.

use crate::dataset::{
    build_dataset, file_name, read_limited, ColumnKind, Dataset, SpssLabels, MAX_COLUMNS,
};
use crate::error::{CoreError, CoreResult};
use crate::prepare::{record_of, Origin, PreparationRecord};
use crate::runner::{spawn_rscript_with, terminate_verified_process_group};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const SCRIPT: &str = include_str!("../../../resources/r_bridge/analyze_data.R");
/// Mediation, moderation and questions about a regression, read by the script above.
const MODELS: &str = include_str!("../../../resources/r_bridge/models.R");
/// The cause map, which also uses the models.
const CAUSE_MAP: &str = include_str!("../../../resources/r_bridge/cause_map.R");
const RUN_PREFIX: &str = "thesis-studio-run-";
const TIME_LIMIT: Duration = Duration::from_secs(120);
/// Folders of the person's own scripts. They have no time limit, so they count as left behind later.
pub(crate) const SCRIPT_PREFIX: &str = "thesis-studio-script-";
const SCRIPT_LEFTOVER_AGE: Duration = Duration::from_secs(24 * 60 * 60);

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AnalysisKind {
    Descriptives,
    CompareGroups,
    Correlation,
    Regression,
    Reliability,
    /// The items of each chosen axis and the axes themselves. `variables` are score columns.
    ItemTable,
    /// Does a factor relate to the result through other columns? `variables` are held constant.
    Mediation,
    /// Does the relationship change with a third column? `variables` are held constant.
    Moderation,
    /// The effect of a factor according to a drawing of causes. `variables` are held constant.
    CauseMap,
    /// How different is the expected result at two values of one factor of a regression?
    Ask,
}

impl AnalysisKind {
    fn mode(self) -> &'static str {
        match self {
            Self::Descriptives => "descriptives",
            Self::CompareGroups => "compare_groups",
            Self::Correlation => "correlation",
            Self::Regression => "regression",
            Self::Reliability => "reliability",
            Self::ItemTable => "item_table",
            Self::Mediation => "mediation",
            Self::Moderation => "moderation",
            Self::CauseMap => "cause_map",
            Self::Ask => "ask",
        }
    }
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CorrelationMethod {
    #[default]
    Pearson,
    Spearman,
}

/// Columns are given by key (`V1`...).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataAnalysisRequest {
    pub token: String,
    pub analysis: AnalysisKind,
    /// The measured column of a group comparison or a regression.
    #[serde(default)]
    pub outcome: Option<String>,
    #[serde(default)]
    pub group: Option<String>,
    /// The chosen columns, or the predictors of a regression.
    #[serde(default)]
    pub variables: Vec<String>,
    #[serde(default)]
    pub method: CorrelationMethod,
    /// Correlation only: use the same people for every pair.
    #[serde(default)]
    pub complete_rows: bool,
    /// Regression, mediation and moderation: standard errors that allow uneven spread (HC3).
    #[serde(default)]
    pub robust: bool,
    /// Number columns whose values are codes of categories, not quantities.
    #[serde(default)]
    pub categories: Vec<String>,
    /// Values the person confirmed to mean "no answer".
    #[serde(default)]
    pub missing_codes: Vec<MissingCode>,
    /// Mediation and moderation only.
    #[serde(default)]
    pub model: Option<Model>,
    /// Cause map only.
    #[serde(default)]
    pub map: Option<CauseMap>,
    /// `Ask` only, beside the columns of the regression it is about.
    #[serde(default)]
    pub question: Option<Question>,
}

/// A drawing of what affects what. The screen reads it and decides what to hold constant; here it
/// is checked, calculated with and kept with the result. Numbers are places in `nodes`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct CauseMap {
    pub nodes: Vec<MapNode>,
    pub arrows: Vec<[usize; 2]>,
    pub focal: usize,
    pub outcome: usize,
    pub held: Vec<usize>,
    /// Causes that are not in the file, although they should be held constant.
    pub lacking: Vec<usize>,
    /// Pairs that the drawing says are unrelated once the columns after them are held constant.
    pub claims: Vec<Vec<usize>>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct MapNode {
    /// A column key in a request and its name in a result; the person's own words when `hidden`.
    pub name: String,
    pub hidden: bool,
    pub x: f64,
    pub y: f64,
}

const MAX_MAP_NODES: usize = 16;

impl CauseMap {
    fn columns(&self) -> impl Iterator<Item = &String> {
        self.nodes.iter().filter(|n| !n.hidden).map(|n| &n.name)
    }

    /// The key of a column on the map; an error for a hidden cause or a place that does not exist.
    fn column(&self, place: usize) -> CoreResult<&String> {
        match self.nodes.get(place) {
            Some(n) if !n.hidden => Ok(&n.name),
            _ => Err(CoreError::InvalidArgument(format!(
                "No column at place {place} of the map"
            ))),
        }
    }
}

/// Two values of one factor. A category is given by the numbers of its groups.
#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Question {
    pub factor: String,
    pub from: f64,
    pub to: f64,
    /// The smallest difference in the result that matters to the person.
    #[serde(default)]
    pub matters: Option<f64>,
}

/// The question as people read it.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NamedQuestion {
    pub factor: String,
    pub from: String,
    pub to: String,
    pub matters: Option<f64>,
    /// Groups rather than amounts.
    pub groups: bool,
    /// The other factors of the regression.
    pub others: Vec<String>,
}

/// What a question about a regression can use: the values that the people in it have.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Factor {
    pub key: String,
    pub name: String,
    /// Lowest value, first quartile, third quartile and highest value of an amount.
    pub range: Option<[f64; 4]>,
    pub groups: Vec<FactorGroup>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FactorGroup {
    pub value: f64,
    pub text: String,
}

/// The parts of a mediation or moderation model: column keys in a request, names in a result.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Model {
    pub focal: String,
    /// In their order when `serial`.
    pub mediators: Vec<String>,
    pub moderator: Option<String>,
    /// Each mediator may lead to the next one.
    pub serial: bool,
}

impl Model {
    fn columns(&self) -> impl Iterator<Item = &String> {
        std::iter::once(&self.focal)
            .chain(&self.mediators)
            .chain(&self.moderator)
    }
}

impl DataAnalysisRequest {
    /// Every column that takes part, except the items behind an axis score.
    fn columns(&self) -> impl Iterator<Item = &String> {
        (self
            .outcome
            .iter()
            .chain(&self.group)
            .chain(&self.variables))
        .chain(self.model.iter().flat_map(Model::columns))
        .chain(self.map.iter().flat_map(CauseMap::columns))
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MissingCode {
    pub column: String,
    pub value: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ResultLabel {
    pub key: String,
    /// Names from the person's file. Empty when `key` is a word that the screen translates.
    pub names: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultRow {
    pub label: ResultLabel,
    /// One entry per column of the table; `None` where the statistic does not apply.
    pub cells: Vec<Option<f64>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultTable {
    pub id: String,
    /// The column a frequency table is about.
    pub subject: Option<ResultLabel>,
    pub columns: Vec<ResultLabel>,
    pub rows: Vec<ResultRow>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultNote {
    pub code: String,
    /// The column or group it is about, or a plain number in `key`.
    pub detail: ResultLabel,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DataAnalysisResult {
    pub analysis: AnalysisKind,
    pub method: CorrelationMethod,
    pub outcome: Option<String>,
    pub group: Option<String>,
    pub model: Option<Model>,
    pub map: Option<CauseMap>,
    pub question: Option<NamedQuestion>,
    /// Regression only.
    pub factors: Vec<Factor>,
    pub tables: Vec<ResultTable>,
    pub notes: Vec<ResultNote>,
    pub complete_rows: bool,
    pub robust: bool,
    /// Values left out because the person said they mean "no answer".
    pub missing_codes: Vec<NamedCode>,
    /// How the prepared columns in this result were made.
    pub preparation: PreparationRecord,
    pub rows_used: usize,
    pub rows_total: usize,
    pub file_name: String,
    pub sheet: Option<String>,
    pub file_sha256: String,
    pub r_version: String,
    pub app_version: String,
    pub ran_at: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NamedCode {
    pub column: String,
    pub value: f64,
}

/// A folder for the files R needs, deleted when it goes out of scope.
pub(crate) struct WorkDir(pub(crate) PathBuf);

impl WorkDir {
    pub(crate) fn new(prefix: &str) -> CoreResult<Self> {
        let dir = std::env::temp_dir().join(format!("{prefix}{}", uuid::Uuid::new_v4()));
        fs::create_dir(&dir)?;
        let work = Self(dir);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&work.0, fs::Permissions::from_mode(0o700))?;
        }
        Ok(work)
    }
}

impl Drop for WorkDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Removes run folders that a crash left behind, since they hold numbers from someone's data.
pub fn remove_stale_run_folders() {
    let Ok(entries) = fs::read_dir(std::env::temp_dir()) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let limit = if name.starts_with(RUN_PREFIX) {
            5 * TIME_LIMIT
        } else if name.starts_with(SCRIPT_PREFIX) {
            SCRIPT_LEFTOVER_AGE
        } else {
            continue;
        };
        let old = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.elapsed().ok())
            .is_some_and(|age| age > limit);
        if old {
            let _ = fs::remove_dir_all(entry.path());
        }
    }
}

type RawRow = [String; 4];

fn run_script(rscript: &Path, work: &WorkDir, args: &[String]) -> CoreResult<Vec<RawRow>> {
    let dir = &work.0;
    // Relative to the run folder: R on Windows can fail on a path with a non-English user name.
    let script = Path::new("analyze_data.R");
    let log = dir.join("r.log");
    fs::write(dir.join(script), SCRIPT)?;
    fs::write(dir.join("models.R"), MODELS)?;
    fs::write(dir.join("cause_map.R"), CAUSE_MAP)?;
    let (mut child, start) = spawn_rscript_with(rscript, script, args, dir, &log, |cmd| {
        // The script needs nothing from the person's own R setup, and R must not depend on
        // home or temporary folders with non-English names.
        cmd.env("R_USER", dir)
            .env("TMPDIR", dir)
            .env_remove("R_LIBS")
            .env_remove("R_LIBS_USER")
            .env_remove("R_LIBS_SITE");
    })?;
    let deadline = Instant::now() + TIME_LIMIT;
    let status = loop {
        if let Some(status) = child.try_wait()? {
            break status;
        }
        if Instant::now() > deadline {
            let stopped = start.ok_or(()).and_then(|s| {
                terminate_verified_process_group(child.id(), s, None).map_err(|_| ())
            });
            if stopped.is_err() {
                let _ = child.kill();
            }
            let _ = child.wait();
            return Err(CoreError::data("r_timeout", ""));
        }
        std::thread::sleep(Duration::from_millis(40));
    };
    let result = dir.join("result.csv");
    if !status.success() || !result.is_file() {
        let log = fs::read(&log).unwrap_or_default();
        let log = String::from_utf8_lossy(&log);
        let tail: Vec<&str> = log.lines().rev().take(6).collect();
        return Err(CoreError::data(
            "r_failed",
            tail.into_iter().rev().collect::<Vec<_>>().join("\n"),
        ));
    }
    let mut rows = Vec::new();
    for record in csv::Reader::from_path(result)?.records() {
        let record = record?;
        let at = |i: usize| record.get(i).unwrap_or_default().to_string();
        rows.push([at(0), at(1), at(2), at(3)]);
    }
    Ok(rows)
}

/// Opens an SPSS file through R's own `foreign` package.
pub fn import_sav(path: &Path, rscript: &Path) -> CoreResult<Dataset> {
    let bytes = read_limited(path)?;
    let work = WorkDir::new(RUN_PREFIX)?;
    fs::write(work.0.join("input.sav"), &bytes)?;
    let raw = run_script(rscript, &work, &["import_sav".to_string()])?;
    if let Some([_, code, _, detail]) = raw.iter().find(|r| r[0] == "_error") {
        return Err(CoreError::data(code, detail.clone()));
    }

    let mut names = Vec::new();
    let mut labels = SpssLabels::default();
    let mut code = None;
    for [table, row, col, value] in &raw {
        let Some(i) = row.parse::<usize>().ok().and_then(|n| n.checked_sub(1)) else {
            continue;
        };
        if i >= MAX_COLUMNS {
            continue;
        }
        if names.len() <= i {
            names.resize(i + 1, String::new());
            labels.descriptions.resize(i + 1, None);
            labels.values.resize(i + 1, Default::default());
        }
        match (table.as_str(), col.as_str()) {
            ("_column", "name") => names[i] = value.clone(),
            ("_column", "description") => labels.descriptions[i] = Some(value.clone()),
            ("_label", "code") => {
                code = value
                    .trim()
                    .parse::<f64>()
                    .ok()
                    .filter(|c| c.fract() == 0.0);
            }
            ("_label", "text") => {
                if let Some(c) = code.take() {
                    labels.values[i].insert(c as i64, value.trim().to_string());
                }
            }
            _ => {}
        }
    }
    // SPSS numbers its rows from 1, without a row for the names.
    let mut grid = vec![(0, names)];
    for (i, record) in csv::Reader::from_path(work.0.join("imported.csv"))?
        .records()
        .enumerate()
    {
        grid.push((i + 1, record?.iter().map(str::to_string).collect()));
    }
    build_dataset(
        grid,
        file_name(path),
        crate::security::sha256_bytes(&bytes),
        false,
        labels,
    )
}

fn numeric_column(data: &Dataset, key: &str) -> CoreResult<usize> {
    let i = known_column(data, key)?;
    let col = &data.summary.columns[i];
    if col.kind != ColumnKind::Numeric {
        return Err(CoreError::data("not_numeric", &col.name));
    }
    Ok(i)
}

fn known_column(data: &Dataset, key: &str) -> CoreResult<usize> {
    data.index_of(key)
        .ok_or_else(|| CoreError::InvalidArgument(format!("Unknown column '{key}'")))
}

/// Checks the choices and returns the arguments for the script.
fn script_args(data: &Dataset, req: &DataAnalysisRequest) -> CoreResult<Vec<String>> {
    let mut variables: Vec<&String> = Vec::new();
    for v in &req.variables {
        if !variables.contains(&v) {
            variables.push(v);
        }
    }
    let mut args = vec![req.analysis.mode().to_string()];
    let mut push = |name: &str, keys: &[&String]| {
        if !keys.is_empty() {
            let keys: Vec<&str> = keys.iter().map(|k| k.as_str()).collect();
            args.push(format!("{name}={}", keys.join(",")));
        }
    };
    let chosen = |key: &Option<String>| {
        key.clone()
            .ok_or_else(|| CoreError::data("choose_columns", ""))
    };
    // Averaging the codes of a category (1 = Cairo, 2 = Giza) would mean nothing.
    let quantity = |key: &String| {
        let i = numeric_column(data, key)?;
        if req.categories.contains(key) {
            return Err(CoreError::data(
                "not_numeric",
                &data.summary.columns[i].name,
            ));
        }
        Ok(())
    };
    let at_least = |n: usize| {
        if variables.len() < n {
            return Err(CoreError::data("choose_columns", ""));
        }
        Ok(())
    };
    match req.analysis {
        AnalysisKind::Descriptives => {
            at_least(1)?;
            let mut numeric = Vec::new();
            let mut categorical = Vec::new();
            for v in &variables {
                let i = known_column(data, v)?;
                if data.summary.columns[i].kind == ColumnKind::Numeric
                    && !req.categories.contains(v)
                {
                    numeric.push(*v);
                }
                if data.is_categorical(i) || req.categories.contains(v) {
                    // Names and free text have a different value in almost every row.
                    if data.summary.columns[i].distinct > 200 {
                        return Err(CoreError::data(
                            "too_many_values",
                            &data.summary.columns[i].name,
                        ));
                    }
                    categorical.push(*v);
                }
            }
            push("numeric", &numeric);
            push("categorical", &categorical);
        }
        AnalysisKind::CompareGroups => {
            let outcome = chosen(&req.outcome)?;
            let group = chosen(&req.group)?;
            quantity(&outcome)?;
            known_column(data, &group)?;
            if outcome == group {
                return Err(CoreError::data("same_column_twice", ""));
            }
            push("outcome", &[&outcome]);
            push("group", &[&group]);
        }
        AnalysisKind::Correlation | AnalysisKind::Reliability => {
            at_least(2)?;
            if variables.len() > 60 {
                return Err(CoreError::data("too_many_columns", "60"));
            }
            for v in &variables {
                quantity(v)?;
            }
            push("variables", &variables);
            if req.analysis == AnalysisKind::Correlation {
                let method = match req.method {
                    CorrelationMethod::Pearson => "pearson",
                    CorrelationMethod::Spearman => "spearman",
                };
                push("method", &[&method.to_string()]);
                if req.complete_rows {
                    push("rows", &[&"complete".to_string()]);
                }
            }
        }
        AnalysisKind::Regression | AnalysisKind::Ask => {
            at_least(1)?;
            let outcome = chosen(&req.outcome)?;
            quantity(&outcome)?;
            if variables.contains(&&outcome) {
                return Err(CoreError::data("same_column_twice", ""));
            }
            let mut text = Vec::new();
            for v in &variables {
                if data.summary.columns[known_column(data, v)?].kind == ColumnKind::Text
                    || req.categories.contains(v)
                {
                    text.push(*v);
                }
            }
            push("outcome", &[&outcome]);
            push("predictors", &variables);
            push("categorical", &text);
            if req.robust {
                push("errors", &[&"hc3".to_string()]);
            }
            if req.analysis == AnalysisKind::Ask {
                let q = chosen_question(req)?;
                push("factor", &[&q.factor]);
                push("from", &[&q.from.to_string()]);
                push("to", &[&q.to.to_string()]);
            }
        }
        AnalysisKind::ItemTable => {
            at_least(1)?;
            if variables.len() > 30 {
                return Err(CoreError::data("too_many_columns", "30"));
            }
            push("axes", &variables);
            for v in &variables {
                let (items, min, max) = axis(data, v)?;
                let reversed: Vec<&String> =
                    items.iter().filter(|k| is_reversed(data, k)).collect();
                push(&format!("items_{v}"), &items.iter().collect::<Vec<_>>());
                push(&format!("reversed_{v}"), &reversed);
                push(&format!("range_{v}"), &[&min.to_string(), &max.to_string()]);
            }
        }
        AnalysisKind::Mediation | AnalysisKind::Moderation => {
            let outcome = chosen(&req.outcome)?;
            let model = chosen_model(req)?;
            quantity(&outcome)?;
            for v in &model.mediators {
                quantity(v)?;
            }
            let mut seen = vec![&outcome];
            let mut text = Vec::new();
            for v in model.columns().chain(variables.iter().copied()) {
                if seen.contains(&v) {
                    return Err(CoreError::data("same_column_twice", ""));
                }
                seen.push(v);
                if data.summary.columns[known_column(data, v)?].kind == ColumnKind::Text
                    || req.categories.contains(v)
                {
                    text.push(v);
                }
            }
            push("outcome", &[&outcome]);
            push("focal", &[&model.focal]);
            push("mediators", &model.mediators.iter().collect::<Vec<_>>());
            push("moderator", &model.moderator.iter().collect::<Vec<_>>());
            push("covariates", &variables);
            push("categorical", &text);
            if model.serial {
                push("order", &[&"serial".to_string()]);
            }
            if req.robust {
                push("errors", &[&"hc3".to_string()]);
            }
        }
        AnalysisKind::CauseMap => {
            let map = chosen_map(req)?;
            let outcome = map.column(map.outcome)?;
            quantity(outcome)?;
            let mut text = Vec::new();
            for v in map.columns() {
                if data.summary.columns[known_column(data, v)?].kind == ColumnKind::Text
                    || req.categories.contains(v)
                {
                    text.push(v);
                }
            }
            push("outcome", &[outcome]);
            push("focal", &[map.column(map.focal)?]);
            push("covariates", &variables);
            push("categorical", &text);
            for (i, claim) in map.claims.iter().enumerate() {
                let keys = claim.iter().map(|&place| map.column(place));
                push(&format!("check{i}"), &keys.collect::<CoreResult<Vec<_>>>()?);
            }
        }
    }
    Ok(args)
}

/// The question of a request, if the regression can answer it.
fn chosen_question(req: &DataAnalysisRequest) -> CoreResult<&Question> {
    req.question
        .as_ref()
        .filter(|q| {
            req.variables.contains(&q.factor)
                && q.from.is_finite()
                && q.to.is_finite()
                && q.from != q.to
                && q.matters.is_none_or(|m| m.is_finite() && m > 0.0)
        })
        .ok_or_else(|| CoreError::data("incomplete_question", ""))
}

/// Every indirect route is one more bootstrap interval, and mediators in sequence double the
/// routes each time.
const MAX_MEDIATORS: usize = 10;
const MAX_SERIAL_MEDIATORS: usize = 4;

/// The model of a request, if it has the parts that its analysis needs and no others.
fn chosen_model(req: &DataAnalysisRequest) -> CoreResult<&Model> {
    let incomplete = || CoreError::data("choose_columns", "");
    let model = req.model.as_ref().ok_or_else(incomplete)?;
    let mediation = req.analysis == AnalysisKind::Mediation;
    if model.focal.is_empty()
        || model.mediators.is_empty() == mediation
        || model.moderator.is_some() == mediation
    {
        return Err(incomplete());
    }
    let limit = if model.serial {
        MAX_SERIAL_MEDIATORS
    } else {
        MAX_MEDIATORS
    };
    if model.mediators.len() > limit {
        return Err(CoreError::data("too_many_columns", limit.to_string()));
    }
    if req.variables.len() > 30 {
        return Err(CoreError::data("too_many_columns", "30"));
    }
    Ok(model)
}

/// The map of a request, if its places exist and agree with the rest of the request.
fn chosen_map(req: &DataAnalysisRequest) -> CoreResult<&CauseMap> {
    let map = req
        .map
        .as_ref()
        .ok_or_else(|| CoreError::data("choose_columns", ""))?;
    if map.nodes.len() > MAX_MAP_NODES {
        return Err(CoreError::data(
            "too_many_columns",
            MAX_MAP_NODES.to_string(),
        ));
    }
    let columns: Vec<_> = map.columns().collect();
    let twice = (1..columns.len()).any(|i| columns[..i].contains(&columns[i]));
    if twice || map.focal == map.outcome {
        return Err(CoreError::data("same_column_twice", ""));
    }
    let held = map
        .held
        .iter()
        .map(|&place| map.column(place))
        .collect::<CoreResult<Vec<_>>>()?;
    let count = map.nodes.len();
    let fits = req.outcome.as_ref() == Some(map.column(map.outcome)?)
        && held.iter().copied().eq(&req.variables)
        && !map.held.contains(&map.focal)
        && !map.held.contains(&map.outcome)
        && map.arrows.iter().flatten().all(|&place| place < count)
        && (map.lacking.iter()).all(|&place| map.nodes.get(place).is_some_and(|n| n.hidden))
        && map.claims.len() <= count * count
        && map.claims.iter().all(|c| (2..=count).contains(&c.len()));
    if !fits {
        return Err(CoreError::InvalidArgument(
            "The map does not fit the request".into(),
        ));
    }
    Ok(map)
}

/// The averaged columns and the answer range behind a score column.
fn axis<'a>(data: &'a Dataset, key: &str) -> CoreResult<(&'a Vec<String>, i64, i64)> {
    match &data.summary.columns[known_column(data, key)?].origin {
        Some(Origin::Score {
            items, min, max, ..
        }) => Ok((items, *min, *max)),
        _ => Err(CoreError::data("choose_columns", "")),
    }
}

fn is_reversed(data: &Dataset, key: &str) -> bool {
    data.index_of(key).is_some_and(|i| {
        matches!(
            data.summary.columns[i].origin,
            Some(Origin::Reversed { .. })
        )
    })
}

fn write_numbers(data: &Dataset, req: &DataAnalysisRequest, path: &Path) -> CoreResult<()> {
    let mut writer = csv::Writer::from_path(path)?;
    let mut items: Vec<&String> = vec![];
    if req.analysis == AnalysisKind::ItemTable {
        for v in &req.variables {
            items.extend(axis(data, v)?.0);
        }
    }
    // R sees only what this analysis needs.
    let used: Vec<usize> = (0..data.columns.len())
        .filter(|i| {
            let key = &data.summary.columns[*i].key;
            req.columns().any(|k| k == key) || items.contains(&key)
        })
        .collect();
    writer.write_record(used.iter().map(|i| &data.summary.columns[*i].key))?;
    let left_out = |column: usize, value: f64| {
        req.missing_codes
            .iter()
            .any(|m| m.value == value && m.column == data.summary.columns[column].key)
    };
    // One row is read across several columns, so no single column can be iterated instead.
    #[allow(clippy::needless_range_loop)]
    for row in 0..data.summary.rows {
        writer.write_record(used.iter().map(|&i| match data.columns[i].values[row] {
            Some(v) if !left_out(i, v) => format!("{v}"),
            // A lone empty field would become a blank line, which R skips.
            _ => "NA".to_string(),
        }))?;
    }
    writer.flush()?;
    Ok(())
}

/// Resolves `V3`, `V3=2` and `V3=2|V3=1`. Any other word is left for the screen to translate.
fn resolve(data: &Dataset, reference: &str) -> ResultLabel {
    let mut names = Vec::new();
    for part in reference.split('|') {
        let (key, value) = match part.split_once('=') {
            Some((k, v)) => (k, v.parse::<f64>().ok()),
            None => (part, None),
        };
        if let Some(i) = data.index_of(key) {
            names.push(match value {
                Some(v) => data.value_text(i, v),
                None => data.result_name(i).to_string(),
            });
        }
    }
    ResultLabel {
        key: reference.to_string(),
        names,
    }
}

pub fn run_analysis(
    data: &Dataset,
    req: &DataAnalysisRequest,
    rscript: &Path,
) -> CoreResult<DataAnalysisResult> {
    if req.token != data.summary.token {
        return Err(CoreError::data("file_changed", ""));
    }
    let args = script_args(data, req)?;
    let work = WorkDir::new(RUN_PREFIX)?;
    write_numbers(data, req, &work.0.join("data.csv"))?;
    let raw = run_script(rscript, &work, &args)?;

    let used: Vec<String> = req.columns().cloned().collect();
    let (preparation, sources) = record_of(data, &used);
    // Values left out for this analysis only, and those left out for every analysis.
    let everywhere = data.preparation.missing.iter();
    let mut missing_codes: Vec<NamedCode> = vec![];
    for m in req
        .missing_codes
        .iter()
        .chain(everywhere.filter(|m| sources.contains(&m.column)))
    {
        let code = NamedCode {
            column: column_name(data, &m.column),
            value: m.value,
        };
        if !missing_codes.contains(&code) {
            missing_codes.push(code);
        }
    }

    let mut result = DataAnalysisResult {
        analysis: req.analysis,
        method: req.method,
        outcome: req.outcome.as_deref().map(|k| column_name(data, k)),
        group: req.group.as_deref().map(|k| column_name(data, k)),
        model: req.model.as_ref().map(|m| Model {
            focal: column_name(data, &m.focal),
            mediators: m.mediators.iter().map(|k| column_name(data, k)).collect(),
            moderator: m.moderator.as_deref().map(|k| column_name(data, k)),
            ..m.clone()
        }),
        map: req.map.as_ref().map(|m| CauseMap {
            nodes: (m.nodes.iter())
                .map(|n| MapNode {
                    name: if n.hidden {
                        n.name.clone()
                    } else {
                        column_name(data, &n.name)
                    },
                    ..n.clone()
                })
                .collect(),
            ..m.clone()
        }),
        question: (req.question.as_ref())
            .filter(|_| req.analysis == AnalysisKind::Ask)
            .map(|q| named_question(data, req, q)),
        factors: vec![],
        tables: vec![],
        notes: vec![],
        complete_rows: req.complete_rows,
        robust: req.robust
            && (req.model.is_some()
                || matches!(req.analysis, AnalysisKind::Regression | AnalysisKind::Ask)),
        missing_codes,
        preparation,
        rows_used: 0,
        rows_total: data.summary.rows,
        file_name: data.summary.file_name.clone(),
        sheet: data.summary.sheet.clone(),
        file_sha256: data.sha256.clone(),
        r_version: String::new(),
        app_version: env!("CARGO_PKG_VERSION").into(),
        ran_at: chrono::Utc::now().to_rfc3339(),
    };
    for [table, row, col, value] in raw {
        match table.as_str() {
            "_error" => {
                let detail = resolve(data, &value).names.join(" - ");
                return Err(CoreError::data(&row, detail));
            }
            "_note" => result.notes.push(ResultNote {
                code: row,
                detail: resolve(data, &value),
            }),
            "_seen" => add_seen(data, &mut result.factors, &row, &col, &value),
            "_n" => result.rows_used = value.parse().unwrap_or(0),
            "_r" => result.r_version = value,
            _ => add_cell(data, &mut result.tables, &table, &row, &col, &value),
        }
    }
    for table in &mut result.tables {
        for row in &mut table.rows {
            row.cells.resize(table.columns.len(), None);
        }
    }
    Ok(result)
}

fn column_name(data: &Dataset, key: &str) -> String {
    data.index_of(key)
        .map(|i| data.result_name(i).to_string())
        .unwrap_or_default()
}

fn named_question(data: &Dataset, req: &DataAnalysisRequest, q: &Question) -> NamedQuestion {
    let text = |value| {
        data.index_of(&q.factor)
            .map(|i| data.value_text(i, value))
            .unwrap_or_default()
    };
    NamedQuestion {
        factor: column_name(data, &q.factor),
        from: text(q.from),
        to: text(q.to),
        matters: q.matters,
        groups: req.categories.contains(&q.factor)
            || data
                .index_of(&q.factor)
                .is_some_and(|i| data.summary.columns[i].kind == ColumnKind::Text),
        others: (req.variables.iter())
            .filter(|v| **v != q.factor)
            .map(|v| column_name(data, v))
            .collect(),
    }
}

fn add_seen(data: &Dataset, factors: &mut Vec<Factor>, key: &str, col: &str, value: &str) {
    let (Some(i), Ok(value)) = (data.index_of(key), value.parse::<f64>()) else {
        return;
    };
    if factors.last().is_none_or(|f| f.key != key) {
        factors.push(Factor {
            key: key.to_string(),
            name: data.result_name(i).to_string(),
            range: None,
            groups: vec![],
        });
    }
    let factor = factors.last_mut().expect("just pushed");
    match ["min", "q1", "q3", "max"].iter().position(|c| *c == col) {
        Some(at) => factor.range.get_or_insert([value; 4])[at] = value,
        None => factor.groups.push(FactorGroup {
            value,
            text: data.value_text(i, value),
        }),
    }
}

fn add_cell(
    data: &Dataset,
    tables: &mut Vec<ResultTable>,
    table: &str,
    row: &str,
    col: &str,
    value: &str,
) {
    let t = match tables.iter().position(|t| {
        t.id == table
            || t.subject
                .as_ref()
                .is_some_and(|s| table == format!("{}:{}", t.id, s.key))
    }) {
        Some(i) => &mut tables[i],
        None => {
            let (id, subject) = match table.split_once(':') {
                Some((id, key)) => (id, Some(resolve(data, key))),
                None => (table, None),
            };
            tables.push(ResultTable {
                id: id.to_string(),
                subject,
                columns: vec![],
                rows: vec![],
            });
            tables.last_mut().expect("just pushed")
        }
    };
    let c = match t.columns.iter().position(|c| c.key == col) {
        Some(c) => c,
        None => {
            t.columns.push(resolve(data, col));
            t.columns.len() - 1
        }
    };
    let r = match t.rows.iter().position(|r| r.label.key == row) {
        Some(r) => r,
        None => {
            t.rows.push(ResultRow {
                label: resolve(data, row),
                cells: vec![],
            });
            t.rows.len() - 1
        }
    };
    let cells = &mut t.rows[r].cells;
    if cells.len() <= c {
        cells.resize(c + 1, None);
    }
    cells[c] = value.parse::<f64>().ok().filter(|v| v.is_finite());
}
