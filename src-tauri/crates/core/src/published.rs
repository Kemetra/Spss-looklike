//! Checks and analyses of numbers that the person typed from the tables of a published study.
//! No data file is involved. R computes every number; the typed names never reach it.

use crate::analysis_run::{run_script, WorkDir, RUN_PREFIX, TIME_LIMIT};
use crate::data_analysis::{
    add_cell, fill_rows, AnalysisKind, CorrelationMethod, DataAnalysisResult, ResultLabel,
    ResultNote,
};
use crate::error::{CoreError, CoreResult};
use serde::Deserialize;
use std::path::Path;

const MAX_GROUPS: usize = 20;
const MAX_MEASURES: usize = 15;
const MAX_CHECKS: usize = 200;
const MAX_STUDIES: usize = 200;
/// Every two measures need a correlation, and every correlation has a spread of its own.
const MAX_MODEL_MEASURES: usize = 8;
const MAX_TABLES: usize = 60;
/// More people than any study has. Keeps typing errors away from the formulas.
const MAX_PEOPLE: f64 = 1e8;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishedRequest {
    /// Which study, in the person's words.
    #[serde(default)]
    pub source: String,
    /// The smallest difference that matters to the person.
    #[serde(default)]
    pub matters: Option<f64>,
    pub numbers: PublishedNumbers,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(
    rename_all = "snake_case",
    rename_all_fields = "camelCase",
    tag = "type"
)]
pub enum PublishedNumbers {
    /// The mean, standard deviation and size of each group.
    Groups {
        measure: String,
        groups: Vec<PublishedGroup>,
    },
    /// A correlation table, with the result as the last measure.
    Matrix {
        names: Vec<String>,
        /// Below the diagonal: the second measure with the first, the third with both, and so on.
        correlations: Vec<Vec<f64>>,
        /// All of them or none.
        #[serde(default)]
        sds: Vec<f64>,
        people: f64,
    },
    /// Printed results, one by one.
    Checks { checks: Vec<PublishedCheck> },
    /// The results of several studies, to be put together.
    Studies {
        measure: String,
        kind: StudyKind,
        studies: Vec<PublishedStudy>,
    },
    /// The correlation tables of several studies, and a model to test on all of them.
    Model {
        names: Vec<String>,
        tables: Vec<PublishedTable>,
        /// From and to, by the place of the measures counting from 0.
        arrows: Vec<[usize; 2]>,
    },
}

#[derive(Debug, Clone, Deserialize)]
pub struct PublishedTable {
    pub name: String,
    pub people: f64,
    /// Below the diagonal, as in `Matrix`. Empty where the study did not report it.
    pub correlations: Vec<Vec<Option<f64>>>,
}

/// What was taken from each study, and so what its `numbers` are.
#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum StudyKind {
    /// Mean, standard deviation and people of the first group, then of the second.
    Means,
    /// A correlation and its number of people.
    Correlations,
    /// How many had the event, of how many people, in each group.
    Events,
    /// A difference with its 95% interval.
    Differences,
    /// A ratio, such as an odds ratio, with its 95% interval.
    Ratios,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PublishedStudy {
    pub name: String,
    pub numbers: Vec<f64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PublishedGroup {
    pub name: String,
    pub mean: f64,
    pub sd: f64,
    pub people: f64,
}

/// `half` is half a unit of the last printed digit.
#[derive(Debug, Clone, Deserialize)]
pub struct Printed {
    pub value: f64,
    pub half: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(
    rename_all = "snake_case",
    rename_all_fields = "camelCase",
    tag = "type"
)]
pub enum PublishedCheck {
    /// A test statistic with the p-value beside it.
    Test {
        /// As people write it, such as "t(48) = 2.10, p = .04".
        text: String,
        statistic: Statistic,
        value: Printed,
        #[serde(default)]
        df1: Option<f64>,
        #[serde(default)]
        df2: Option<f64>,
        p: Printed,
        /// -1 for "p < .05", 1 for "p > .05", 0 for an exact one.
        relation: i8,
    },
    /// A mean of whole-number answers.
    Mean {
        text: String,
        value: Printed,
        people: f64,
        /// How many items were averaged.
        items: f64,
    },
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Statistic {
    T,
    F,
    R,
    ChiSquare,
    Z,
}

impl Statistic {
    fn code(self) -> f64 {
        match self {
            Self::T => 1.0,
            Self::F => 2.0,
            Self::R => 3.0,
            Self::ChiSquare => 4.0,
            Self::Z => 5.0,
        }
    }

    fn degrees(self) -> usize {
        match self {
            Self::F => 2,
            Self::Z => 0,
            Self::T | Self::R | Self::ChiSquare => 1,
        }
    }
}

fn wrong(what: &str) -> CoreError {
    CoreError::data("published_number", what.trim())
}

fn is_people(n: f64, least: f64) -> bool {
    n.is_finite() && n.fract() == 0.0 && (least..=MAX_PEOPLE).contains(&n)
}

fn check_names<'a>(names: impl Iterator<Item = &'a String>) -> CoreResult<Vec<String>> {
    let mut seen: Vec<String> = vec![];
    for name in names {
        let name = name.trim().to_string();
        if name.is_empty() {
            return Err(CoreError::data("published_name", ""));
        }
        if seen.contains(&name) {
            return Err(CoreError::data("published_same_name", name));
        }
        seen.push(name);
    }
    Ok(seen)
}

/// What R gets: the mode with its options, and the rows of `data.csv`. `None` is an empty cell.
struct Prepared {
    args: Vec<String>,
    rows: Vec<Vec<Option<f64>>>,
    names: Vec<String>,
}

fn prepare_groups(groups: &[PublishedGroup]) -> CoreResult<Prepared> {
    if groups.len() < 2 {
        return Err(CoreError::data("published_two_groups", ""));
    }
    if groups.len() > MAX_GROUPS {
        return Err(CoreError::data("too_many_columns", MAX_GROUPS.to_string()));
    }
    let names = check_names(groups.iter().map(|g| &g.name))?;
    let mut rows = vec![];
    for (i, g) in groups.iter().enumerate() {
        if !g.mean.is_finite() || !g.sd.is_finite() || g.sd < 0.0 || !is_people(g.people, 2.0) {
            return Err(wrong(&g.name));
        }
        rows.push([(i + 1) as f64, g.mean, g.sd, g.people].map(Some).to_vec());
    }
    Ok(Prepared {
        args: vec!["published_groups".into()],
        rows,
        names,
    })
}

fn prepare_matrix(
    names: &[String],
    correlations: &[Vec<f64>],
    sds: &[f64],
    people: f64,
) -> CoreResult<Prepared> {
    let names = check_names(names.iter())?;
    let k = names.len();
    if k < 2 {
        return Err(CoreError::data("choose_columns", ""));
    }
    if k > MAX_MEASURES {
        return Err(CoreError::data(
            "too_many_columns",
            MAX_MEASURES.to_string(),
        ));
    }
    let shaped = correlations.len() == k - 1
        && (correlations.iter().enumerate()).all(|(i, row)| row.len() == i + 1);
    if !shaped || !(sds.is_empty() || sds.len() == k) {
        return Err(CoreError::InvalidArgument("The table is incomplete".into()));
    }
    if !is_people(people, 3.0) {
        return Err(CoreError::data("too_few_rows", ""));
    }
    let mut rows = vec![vec![None; k]; k + 1];
    for i in 0..k {
        rows[i][i] = Some(1.0);
        for j in 0..i {
            let r = correlations[i - 1][j];
            // Exactly 1 would mean that one measure is another.
            if !r.is_finite() || r.abs() >= 1.0 {
                return Err(wrong(&format!("{} - {}", names[j], names[i])));
            }
            rows[i][j] = Some(r);
            rows[j][i] = Some(r);
        }
        if let Some(&sd) = sds.get(i) {
            if !sd.is_finite() || sd <= 0.0 {
                return Err(wrong(&names[i]));
            }
            rows[k][i] = Some(sd);
        }
    }
    Ok(Prepared {
        args: vec!["published_matrix".into(), format!("n={people}")],
        rows,
        names,
    })
}

fn prepare_checks(checks: &[PublishedCheck]) -> CoreResult<Prepared> {
    if checks.is_empty() {
        return Err(CoreError::data("published_nothing", ""));
    }
    if checks.len() > MAX_CHECKS {
        return Err(CoreError::data("too_many_columns", MAX_CHECKS.to_string()));
    }
    let printed = |p: &Printed| p.value.is_finite() && p.half.is_finite() && p.half >= 0.0;
    let mut rows = vec![];
    let mut names = vec![];
    for check in checks {
        let (text, row) = match check {
            PublishedCheck::Test {
                text,
                statistic,
                value,
                df1,
                df2,
                p,
                relation,
            } => {
                let needed = statistic.degrees();
                let given = [*df1, *df2];
                let degrees = given[..needed]
                    .iter()
                    .all(|d| d.is_some_and(|d| d.is_finite() && d > 0.0 && d <= MAX_PEOPLE));
                let possible = match statistic {
                    Statistic::F | Statistic::ChiSquare => value.value >= 0.0,
                    Statistic::R => value.value.abs() <= 1.0,
                    Statistic::T | Statistic::Z => true,
                };
                if !printed(value)
                    || !printed(p)
                    || !(0.0..=1.0).contains(&p.value)
                    || !degrees
                    || !possible
                    || !(-1..=1).contains(relation)
                {
                    return Err(wrong(text));
                }
                let row = vec![
                    Some(statistic.code()),
                    Some(value.value),
                    Some(value.half),
                    given[0].filter(|_| needed > 0),
                    given[1].filter(|_| needed > 1),
                    Some(p.value),
                    Some(p.half),
                    Some(f64::from(*relation)),
                    None,
                    None,
                ];
                (text, row)
            }
            PublishedCheck::Mean {
                text,
                value,
                people,
                items,
            } => {
                if !printed(value) || !is_people(*people, 1.0) || !is_people(*items, 1.0) {
                    return Err(wrong(text));
                }
                let mut row = vec![None; 10];
                row[0] = Some(6.0);
                row[1] = Some(value.value);
                row[2] = Some(value.half);
                row[8] = Some(*people);
                row[9] = Some(*items);
                (text, row)
            }
        };
        names.push(text.trim().to_string());
        rows.push(row);
    }
    Ok(Prepared {
        args: vec!["published_check".into()],
        rows,
        names,
    })
}

fn prepare_studies(kind: StudyKind, studies: &[PublishedStudy]) -> CoreResult<Prepared> {
    if studies.len() < 2 {
        return Err(CoreError::data("published_two_studies", ""));
    }
    if studies.len() > MAX_STUDIES {
        return Err(CoreError::data("too_many_columns", MAX_STUDIES.to_string()));
    }
    let names = check_names(studies.iter().map(|s| &s.name))?;
    let mut rows = vec![];
    for s in studies {
        let possible = s.numbers.iter().all(|n| n.is_finite())
            && match (kind, &s.numbers[..]) {
                (StudyKind::Means, [_, sd1, n1, _, sd2, n2]) => {
                    *sd1 >= 0.0 && *sd2 >= 0.0 && is_people(*n1, 2.0) && is_people(*n2, 2.0)
                }
                // The error of a correlation needs more than three people.
                (StudyKind::Correlations, [r, n]) => r.abs() < 1.0 && is_people(*n, 4.0),
                (StudyKind::Events, [a, n1, c, n2]) => {
                    [(*a, *n1), (*c, *n2)].iter().all(|(events, people)| {
                        is_people(*people, 1.0) && is_people(*events, 0.0) && events <= people
                    })
                }
                (StudyKind::Differences, [value, low, high]) => {
                    low < high && (low..=high).contains(&value)
                }
                (StudyKind::Ratios, [value, low, high]) => {
                    *low > 0.0 && low < high && (low..=high).contains(&value)
                }
                _ => false,
            };
        if !possible {
            return Err(wrong(&s.name));
        }
        rows.push(s.numbers.iter().copied().map(Some).collect());
    }
    let kind = match kind {
        StudyKind::Means => "means",
        StudyKind::Correlations => "correlations",
        StudyKind::Events => "events",
        StudyKind::Differences => "differences",
        StudyKind::Ratios => "ratios",
    };
    Ok(Prepared {
        args: vec!["published_studies".into(), format!("kind={kind}")],
        rows,
        names,
    })
}

fn prepare_model(
    names: &[String],
    tables: &[PublishedTable],
    arrows: &[[usize; 2]],
) -> CoreResult<Prepared> {
    let mut names = check_names(names.iter())?;
    let k = names.len();
    if k < 3 {
        return Err(CoreError::data("three_measures_needed", ""));
    }
    if k > MAX_MODEL_MEASURES {
        return Err(CoreError::data(
            "too_many_columns",
            MAX_MODEL_MEASURES.to_string(),
        ));
    }
    if tables.len() < 2 {
        return Err(CoreError::data("published_two_studies", ""));
    }
    if tables.len() > MAX_TABLES {
        return Err(CoreError::data("too_many_columns", MAX_TABLES.to_string()));
    }
    let studies = check_names(tables.iter().map(|t| &t.name))?;
    check_arrows(&names, arrows)?;
    let mut rows = vec![];
    for table in tables {
        let shaped = table.correlations.len() == k - 1
            && (table.correlations.iter().enumerate()).all(|(i, row)| row.len() == i + 1);
        if !shaped {
            return Err(CoreError::InvalidArgument("The table is incomplete".into()));
        }
        let mut row: Vec<Option<f64>> = table.correlations.concat();
        let possible = (row.iter().flatten()).all(|r| r.is_finite() && r.abs() < 1.0);
        if !possible || !is_people(table.people, 4.0) || row.iter().all(Option::is_none) {
            return Err(wrong(&table.name));
        }
        row.push(Some(table.people));
        rows.push(row);
    }
    let arrows: Vec<String> = (arrows.iter())
        .map(|[from, to]| format!("{}-{}", from + 1, to + 1))
        .collect();
    let args = vec![
        "published_model".into(),
        format!("measures={k}"),
        format!("arrows={}", arrows.join(",")),
    ];
    names.extend(studies);
    Ok(Prepared { args, rows, names })
}

/// Every measure takes part, and no arrow leads back to where it came from.
fn check_arrows(names: &[String], arrows: &[[usize; 2]]) -> CoreResult<()> {
    let k = names.len();
    if arrows.is_empty() {
        return Err(CoreError::data("arrows_needed", ""));
    }
    let known = |[from, to]: &[usize; 2]| *from < k && *to < k && from != to;
    let twice = (arrows.iter().enumerate()).any(|(i, a)| arrows[..i].contains(a));
    if twice || !arrows.iter().all(known) {
        return Err(CoreError::InvalidArgument("Unknown arrow".into()));
    }
    if let Some(alone) = (0..k).find(|i| !arrows.iter().any(|a| a.contains(i))) {
        return Err(CoreError::data("measure_without_arrow", &names[alone]));
    }
    let mut left: Vec<usize> = (0..k).collect();
    while !left.is_empty() {
        let waits = |j: &usize| arrows.iter().any(|[f, t]| t == j && left.contains(f));
        let next: Vec<usize> = left.iter().copied().filter(waits).collect();
        if next.len() == left.len() {
            return Err(CoreError::data("arrows_in_circle", &names[left[0]]));
        }
        left = next;
    }
    Ok(())
}

/// `V1=2` is the second group, `V2` the second measure and `check2` the second printed result.
fn resolve(kind: &PublishedNumbers, names: &[String], reference: &str) -> ResultLabel {
    let prefix = match kind {
        PublishedNumbers::Groups { .. } => "V1=",
        PublishedNumbers::Matrix { .. } => "V",
        PublishedNumbers::Checks { .. } => "check",
        PublishedNumbers::Studies { .. } => "study",
        // The names of the studies stand after those of the measures.
        PublishedNumbers::Model { .. } if reference.starts_with("study") => "study",
        PublishedNumbers::Model { .. } => "V",
    };
    let before = match kind {
        PublishedNumbers::Model { names, .. } if prefix == "study" => names.len(),
        _ => 0,
    };
    let found: Option<Vec<String>> = reference
        .split('|')
        .map(|part| {
            let place: usize = part.strip_prefix(prefix)?.parse().ok()?;
            names.get(before + place.checked_sub(1)?).cloned()
        })
        .collect();
    ResultLabel {
        key: reference.to_string(),
        names: found.unwrap_or_default(),
    }
}

pub fn analyse_published(req: &PublishedRequest, rscript: &Path) -> CoreResult<DataAnalysisResult> {
    if req.matters.is_some_and(|m| !m.is_finite() || m <= 0.0) {
        return Err(CoreError::InvalidArgument(
            "The smallest difference that matters must be above zero".into(),
        ));
    }
    let Prepared { args, rows, names } = match &req.numbers {
        PublishedNumbers::Groups { groups, .. } => prepare_groups(groups)?,
        PublishedNumbers::Matrix {
            names,
            correlations,
            sds,
            people,
        } => prepare_matrix(names, correlations, sds, *people)?,
        PublishedNumbers::Checks { checks } => prepare_checks(checks)?,
        PublishedNumbers::Studies { kind, studies, .. } => prepare_studies(*kind, studies)?,
        PublishedNumbers::Model {
            names,
            tables,
            arrows,
        } => prepare_model(names, tables, arrows)?,
    };
    let work = WorkDir::new(RUN_PREFIX)?;
    let mut writer = csv::Writer::from_path(work.0.join("data.csv"))?;
    writer.write_record((1..=rows[0].len()).map(|i| format!("V{i}")))?;
    for row in &rows {
        writer.write_record(
            row.iter()
                .map(|v| v.map_or("NA".to_string(), |v| v.to_string())),
        )?;
    }
    writer.flush()?;
    drop(writer);

    let outcome = match &req.numbers {
        PublishedNumbers::Groups { measure, .. } | PublishedNumbers::Studies { measure, .. } => {
            Some(measure.trim().to_string()).filter(|m| !m.is_empty())
        }
        PublishedNumbers::Matrix { .. } => names.last().cloned(),
        PublishedNumbers::Checks { .. } | PublishedNumbers::Model { .. } => None,
    };
    let mut result = DataAnalysisResult {
        analysis: AnalysisKind::Published,
        method: CorrelationMethod::Pearson,
        outcome,
        group: None,
        model: None,
        structure: None,
        theories: vec![],
        map: None,
        question: None,
        shake: None,
        further: Default::default(),
        matters: req.matters,
        second: None,
        factoring: None,
        rating: None,
        more: None,
        left_out: vec![],
        only: None,
        details: Default::default(),
        factors: vec![],
        tables: vec![],
        printout: vec![],
        notes: vec![],
        complete_rows: false,
        robust: false,
        missing_codes: vec![],
        preparation: Default::default(),
        rows_used: 0,
        rows_total: 0,
        file_name: req.source.trim().to_string(),
        sheet: None,
        file_sha256: String::new(),
        r_version: String::new(),
        app_version: env!("CARGO_PKG_VERSION").into(),
        engine: crate::data_analysis::ENGINE,
        ran_at: chrono::Utc::now().to_rfc3339(),
        said_by_one: vec![],
    };
    let label = |reference: &str| resolve(&req.numbers, &names, reference);
    for [table, row, col, value] in run_script(rscript, &work, &args, TIME_LIMIT)? {
        match table.as_str() {
            "_error" => return Err(CoreError::data(&row, label(&value).names.join(" - "))),
            "_note" => result.notes.push(ResultNote {
                code: row,
                detail: label(&value),
            }),
            "_n" => result.rows_used = value.parse().unwrap_or(0),
            "_r" => result.r_version = value,
            _ => add_cell(label, &mut result.tables, [&table, &row, &col, &value]),
        }
    }
    result.rows_total = result.rows_used;
    fill_rows(&mut result.tables);
    Ok(result)
}
