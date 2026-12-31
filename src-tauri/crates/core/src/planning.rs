//! Planning a study before anyone has answered: how many people it needs, and a rehearsal on
//! invented answers. R invents the answers, uses them and forgets them; only summaries come back,
//! so invented rows cannot be saved, exported or opened as data.

use crate::analysis_run::{run_in_folder, RawRow, WorkDir, RUN_PREFIX, SEM_TIME_LIMIT, TIME_LIMIT};
use crate::error::{CoreError, CoreResult};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fmt::Write;
use std::fs;
use std::path::Path;
use std::time::Duration;

const SCRIPT: &str = include_str!("../../../resources/r_bridge/planning.R");
/// Enough for hundreds of scales.
pub const MAX_SAVED_BYTES: usize = 4 * 1024 * 1024;
const MAX_PEOPLE: u32 = 5000;
/// More designs than this do not fit side by side.
const MAX_DESIGNS: usize = 4;

/// What the app keeps for the person in its own database.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Saved {
    Scales,
    Rehearsal,
    ChoiceQuestions,
    /// What the empty sheet for the answers holds.
    AnswerSheet,
    /// Where the files of responses are, and what was added to them when. No answers.
    Responses,
}

impl Saved {
    pub fn key(self) -> &'static str {
        match self {
            Self::Scales => "scale_library",
            Self::Rehearsal => "study_rehearsal",
            Self::ChoiceQuestions => "choice_questions",
            Self::AnswerSheet => "answer_sheet",
            Self::Responses => "followed_responses",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Question {
    Describe,
    TwoGroups,
    Paired,
    GroupsTwice,
    ManyGroups,
    Relationship,
    Regression,
    Categories,
}

impl Question {
    fn mode(self) -> &'static str {
        match self {
            Self::Describe => "describe",
            Self::TwoGroups => "two_groups",
            Self::Paired => "paired",
            Self::GroupsTwice => "groups_twice",
            Self::ManyGroups => "many_groups",
            Self::Relationship => "relationship",
            Self::Regression => "regression",
            Self::Categories => "categories",
        }
    }
}

/// Fields that a question does not use are left out by the screen.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SamplePlan {
    pub question: Question,
    pub alpha: f64,
    pub power: f64,
    /// The size a person expects, in the unit that theses report: d, eta squared, r, R squared or Cramér's V.
    pub effect: Option<f64>,
    /// The part of the people in the smaller of two groups.
    pub share: Option<f64>,
    /// The correlation of the two scores of one person, before and after.
    pub alike: Option<f64>,
    /// The last scores are compared with the first ones as a covariate, instead of the changes.
    #[serde(default)]
    pub covariate: bool,
    pub groups: Option<u32>,
    pub predictors: Option<u32>,
    /// One factor of a regression instead of all of them together.
    #[serde(default)]
    pub single: bool,
    pub rows: Option<u32>,
    pub cols: Option<u32>,
    pub population: Option<u32>,
    pub margin: Option<f64>,
    /// The part of the people who will give a usable reply.
    pub usable: Option<f64>,
    /// People that can be reached at most.
    pub available: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RehearsalPlan {
    pub people: u32,
    pub seed: u32,
    pub axes: Vec<PlannedAxis>,
    /// The part of the people in each category.
    pub groups: Vec<Vec<f64>>,
    pub tests: Vec<PlannedTest>,
    /// Ways to collect that are compared with one another. Without any, `people` is tried beside other numbers.
    #[serde(default)]
    pub designs: Vec<PlannedDesign>,
}

/// One way to collect the answers.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlannedDesign {
    /// Everybody who is asked, in all places together.
    pub people: u32,
    /// Classes or branches of equal size. None: nobody belongs together.
    pub places: Option<u32>,
    /// How alike people of one place answer (ICC of the scores).
    pub alike: f64,
    /// The part of the people who leave or never answer.
    pub leave: f64,
    /// The part of the single answers that stay empty.
    pub missing: f64,
    /// The reliability of every scale, when it differs from the one of the axes.
    pub alpha: Option<f64>,
    /// The questions that divide whole places and not the people inside them.
    #[serde(default)]
    pub whole: Vec<usize>,
}

/// One item stands for a measured number, such as a grade.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlannedAxis {
    pub items: u32,
    pub points: u32,
    pub alpha: f64,
}

/// A hypothesis with the truth that the person supposes. Places count from 0.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "snake_case", tag = "type")]
pub enum PlannedTest {
    /// `size` is r.
    Pair {
        first: usize,
        second: usize,
        size: f64,
    },
    /// `size` is d for two groups, last minus first, and eta squared for more.
    Groups {
        axis: usize,
        group: usize,
        size: f64,
    },
    /// `sizes` are standardised coefficients, one for each factor.
    Factors {
        outcome: usize,
        factors: Vec<usize>,
        sizes: Vec<f64>,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanResult {
    pub rows: Vec<PlanRow>,
    pub r_version: String,
    pub app_version: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PlanRow {
    pub table: String,
    pub row: String,
    pub values: BTreeMap<String, Option<f64>>,
}

impl PlanResult {
    pub fn value(&self, table: &str, row: &str, name: &str) -> Option<f64> {
        let found = self.rows.iter().find(|r| r.table == table && r.row == row);
        *found?.values.get(name)?
    }
}

fn bad(field: &str) -> CoreError {
    CoreError::data("plan_number", field)
}

fn within(field: &str, value: f64, low: f64, high: f64) -> CoreResult<f64> {
    if value >= low && value <= high {
        Ok(value)
    } else {
        Err(bad(field))
    }
}

fn designs_file(plan: &RehearsalPlan) -> CoreResult<String> {
    let mut text = String::from("people,places,alike,leave,missing,alpha,whole\n");
    for d in &plan.designs {
        let even = d
            .places
            .is_none_or(|p| (5..=1000).contains(&p) && d.people % p == 0 && d.people / p >= 2);
        if !(10..=MAX_PEOPLE).contains(&d.people) || !even {
            return Err(bad("designs"));
        }
        if d.whole.iter().any(|g| *g >= plan.groups.len()) {
            return Err(bad("designs"));
        }
        let or_empty = |x: Option<String>| x.unwrap_or_default();
        let whole: Vec<String> = d.whole.iter().map(|g| (g + 1).to_string()).collect();
        let _ = writeln!(
            text,
            "{},{},{},{},{},{},{}",
            d.people,
            or_empty(d.places.map(|p| p.to_string())),
            within("alike", d.alike, 0.0, 0.5)?,
            within("leave", d.leave, 0.0, 0.9)?,
            within("missing", d.missing, 0.0, 0.5)?,
            or_empty(match d.alpha {
                Some(alpha) => Some(within("alpha_expected", alpha, 0.3, 0.97)?.to_string()),
                None => None,
            }),
            whole.join(" ")
        );
    }
    Ok(text)
}

pub fn sample_size(plan: &SamplePlan, rscript: &Path) -> CoreResult<PlanResult> {
    let mut args = vec!["sample_size".to_string()];
    let mut add = |name: &str, value: String| args.push(format!("{name}={value}"));
    add("question", plan.question.mode().into());
    add(
        "alpha",
        within("alpha", plan.alpha, 0.001, 0.2)?.to_string(),
    );
    add("power", within("power", plan.power, 0.5, 0.99)?.to_string());
    let largest = match plan.question {
        Question::TwoGroups | Question::Paired | Question::GroupsTwice => 5.0,
        _ => 0.95,
    };
    let limits = [
        ("effect", plan.effect, 0.01, largest),
        ("share", plan.share, 0.05, 0.5),
        ("alike", plan.alike, 0.0, 0.95),
        ("groups", plan.groups.map(f64::from), 3.0, 20.0),
        ("predictors", plan.predictors.map(f64::from), 1.0, 50.0),
        ("rows", plan.rows.map(f64::from), 2.0, 20.0),
        ("cols", plan.cols.map(f64::from), 2.0, 20.0),
        ("population", plan.population.map(f64::from), 2.0, 4e9),
        ("margin", plan.margin, 0.005, 0.3),
        ("usable", plan.usable, 0.05, 1.0),
        ("available", plan.available.map(f64::from), 2.0, 1e6),
    ];
    for (name, value, low, high) in limits {
        if let Some(value) = value {
            add(name, within(name, value, low, high)?.to_string());
        }
    }
    if plan.single {
        add("single", "yes".into());
    }
    if plan.covariate {
        add("covariate", "yes".into());
    }
    run(rscript, &[], &args, TIME_LIMIT)
}

pub fn rehearse(plan: &RehearsalPlan, rscript: &Path) -> CoreResult<PlanResult> {
    if plan.people < 10 || plan.people > MAX_PEOPLE {
        return Err(bad("people"));
    }
    if plan.axes.is_empty() || plan.axes.len() > 20 || plan.groups.len() > 10 {
        return Err(bad("axes"));
    }
    if plan.tests.is_empty() || plan.tests.len() > 30 {
        return Err(bad("tests"));
    }
    if plan.designs.len() > MAX_DESIGNS {
        return Err(bad("designs"));
    }
    let mut axes = String::from("items,points,alpha\n");
    for a in &plan.axes {
        if !(1..=80).contains(&a.items) || !(2..=11).contains(&a.points) {
            return Err(bad("axes"));
        }
        let alpha = within("alpha_expected", a.alpha, 0.3, 0.97)?;
        let _ = writeln!(axes, "{},{},{alpha}", a.items, a.points);
    }
    let mut groups = String::from("group,share\n");
    for (i, shares) in plan.groups.iter().enumerate() {
        let sum: f64 = shares.iter().sum();
        if !(2..=20).contains(&shares.len()) || (sum - 1.0).abs() > 1e-6 {
            return Err(bad("groups"));
        }
        for share in shares {
            let _ = writeln!(
                groups,
                "{},{}",
                i + 1,
                within("groups", *share, 0.001, 1.0)?
            );
        }
    }
    let axis = |i: usize| match i < plan.axes.len() {
        true => Ok(i + 1),
        false => Err(bad("tests")),
    };
    let mut tests = String::from("test,kind,outcome,other,size\n");
    for (i, test) in plan.tests.iter().enumerate() {
        let id = i + 1;
        match test {
            PlannedTest::Pair {
                first,
                second,
                size,
            } => {
                if first == second {
                    return Err(CoreError::data("same_column_twice", ""));
                }
                let size = within("tests", *size, -0.95, 0.95)?;
                let _ = writeln!(
                    tests,
                    "{id},pair,{},{},{size}",
                    axis(*first)?,
                    axis(*second)?
                );
            }
            PlannedTest::Groups {
                axis: a,
                group,
                size,
            } => {
                let shares = plan.groups.get(*group).ok_or_else(|| bad("tests"))?;
                let most = if shares.len() == 2 { 5.0 } else { 0.9 };
                let size = within("tests", *size, -most, most)?;
                let _ = writeln!(tests, "{id},groups,{},{},{size}", axis(*a)?, group + 1);
            }
            PlannedTest::Factors {
                outcome,
                factors,
                sizes,
            } => {
                let mut all = factors.clone();
                all.push(*outcome);
                all.sort_unstable();
                all.dedup();
                if all.len() != factors.len() + 1 {
                    return Err(CoreError::data("same_column_twice", ""));
                }
                if factors.is_empty() || factors.len() != sizes.len() {
                    return Err(bad("tests"));
                }
                for (f, size) in factors.iter().zip(sizes) {
                    let size = within("tests", *size, -0.95, 0.95)?;
                    let _ = writeln!(
                        tests,
                        "{id},factor,{},{},{size}",
                        axis(*outcome)?,
                        axis(*f)?
                    );
                }
            }
        }
    }
    let args = [
        "rehearsal".to_string(),
        format!("n={}", plan.people),
        format!("seed={}", plan.seed & 0x7fff_ffff),
    ];
    let mut files = vec![
        ("axes.csv", axes),
        ("groups.csv", groups),
        ("tests.csv", tests),
    ];
    if plan.designs.is_empty() {
        return run(rscript, &files, &args, TIME_LIMIT);
    }
    files.push(("designs.csv", designs_file(plan)?));
    run(rscript, &files, &args, SEM_TIME_LIMIT)
}

fn run(
    rscript: &Path,
    files: &[(&str, String)],
    args: &[String],
    limit: Duration,
) -> CoreResult<PlanResult> {
    let work = WorkDir::new(RUN_PREFIX)?;
    fs::write(work.0.join("planning.R"), SCRIPT)?;
    for (name, text) in files {
        fs::write(work.0.join(name), text)?;
    }
    read(run_in_folder(rscript, &work, "planning.R", args, limit)?)
}

fn read(raw: Vec<RawRow>) -> CoreResult<PlanResult> {
    let mut result = PlanResult {
        rows: vec![],
        r_version: String::new(),
        app_version: env!("CARGO_PKG_VERSION").into(),
    };
    for [table, row, name, value] in raw {
        match table.as_str() {
            "_error" => return Err(CoreError::data(&row, value)),
            "_r" => result.r_version = value,
            _ => {
                let number = value.parse().ok();
                match result.rows.last_mut() {
                    Some(last) if last.table == table && last.row == row => {
                        last.values.insert(name, number);
                    }
                    _ => result.rows.push(PlanRow {
                        table,
                        row,
                        values: BTreeMap::from([(name, number)]),
                    }),
                }
            }
        }
    }
    Ok(result)
}
