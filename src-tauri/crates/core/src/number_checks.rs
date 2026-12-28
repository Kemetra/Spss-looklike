//! Published examples whose answers are known, repeated with the app's own analyses.
//!
//! `checks.json` is the single source: the tests, the "How we checked the numbers" page and the
//! check that a person runs on their own computer all read it, so the page cannot claim a number
//! that is not tested.

use crate::data_analysis::{
    run_analysis, AnalysisKind, CauseMap, CorrelationMethod, DataAnalysisRequest,
    DataAnalysisResult, Details, Factoring, Further, MapNode, Model, Rating, Shake, Structure,
    Theory,
};
use crate::dataset::{load_built_in_csv, Dataset};
use crate::error::{CoreError, CoreResult};
use crate::more::{Belonging, More, Share};
use serde::{Deserialize, Serialize};
use std::path::Path;

const CHECKS: &str = include_str!("../../../resources/checks/checks.json");
/// The invented people of `spss_trial.rs`, made by `scripts/make_spss_trial.py`.
pub(crate) const TRIAL_PEOPLE: &str = include_str!("../../../resources/checks/trial.csv");
/// The council's limit for NIST certified values.
const NIST_TOLERANCE: f64 = 1e-8;

/// The fields of `checks.json` that the calculation needs. The rest is text for the page.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NumberCheck {
    pub id: String,
    pub source: CheckSource,
    file: String,
    analysis: AnalysisKind,
    #[serde(default)]
    method: CorrelationMethod,
    /// Column names of the example file.
    outcome: Option<String>,
    group: Option<String>,
    #[serde(default)]
    variables: Vec<String>,
    #[serde(default)]
    robust: bool,
    model: Option<Model>,
    structure: Option<Structure>,
    /// Their targets are column keys, because a group has no name of its own to look up.
    #[serde(default)]
    theories: Vec<Theory>,
    #[serde(default)]
    ranks: bool,
    #[serde(default)]
    scheffe: bool,
    #[serde(default)]
    paired: bool,
    map: Option<CauseMap>,
    shake: Option<Shake>,
    event: Option<f64>,
    second: Option<String>,
    factoring: Option<Factoring>,
    #[serde(default)]
    details: Details,
    rating: Option<Rating>,
    #[serde(default)]
    more: More,
    #[serde(default)]
    further: Further,
    pub values: Vec<ExpectedValue>,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CheckSource {
    /// Certified by NIST to 15 digits.
    Nist,
    /// Printed by SPSS, in a comparison published by the JASP team.
    Spss,
    /// Printed in the user's guide of IBM SPSS Amos.
    Amos,
    /// Printed by Stata, in the code companion of a textbook (Hernán and Robins). `weighed_again.csv` has three columns
    /// of the public NHEFS data of the United States, as they stand in the R package `causaldata`.
    Stata,
    /// Calculated by `scripts/reference_values.py`, which does not use R.
    Python,
    /// Not known beforehand: the person runs the same example in their own SPSS. See `spss_trial.rs`.
    Trial,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ExpectedValue {
    pub table: String,
    pub row: usize,
    pub col: String,
    /// Exactly as published, because the number of printed digits sets how closely it must match.
    /// Empty when the answer comes from the person's own SPSS.
    #[serde(default)]
    pub expected: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NumberCheckResult {
    pub values: Vec<CheckedValue>,
    pub r_version: String,
    pub app_version: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct CheckedValue {
    pub got: Option<f64>,
    pub ok: bool,
}

/// The fictional questionnaire. Its file name reaches every report, so it says what the data is.
pub fn sample_questionnaire(locale: &str) -> (&'static str, &'static [u8]) {
    if locale == "ar" {
        (
            "استبيان تجريبي (بيانات خيالية).csv",
            include_bytes!("../../../resources/sample/questionnaire_ar.csv"),
        )
    } else {
        (
            "Sample questionnaire (fictional data).csv",
            include_bytes!("../../../resources/sample/questionnaire_en.csv"),
        )
    }
}

fn example_file(name: &str) -> Option<&'static [u8]> {
    Some(match name {
        "norris" => include_bytes!("../../../resources/checks/norris.csv"),
        "longley" => include_bytes!("../../../resources/checks/longley.csv"),
        "sirstv" => include_bytes!("../../../resources/checks/sirstv.csv"),
        "hays_courses" => include_bytes!("../../../resources/checks/hays_courses.csv"),
        "hays_groups" => include_bytes!("../../../resources/checks/hays_groups.csv"),
        "hays_trials" => include_bytes!("../../../resources/checks/hays_trials.csv"),
        "hsb2" => include_bytes!("../../../resources/checks/hsb2.csv"),
        "two_readers" => include_bytes!("../../../resources/checks/two_readers.csv"),
        "two_schools" => include_bytes!("../../../resources/checks/two_schools.csv"),
        "potthoff_long" => include_bytes!("../../../resources/checks/potthoff_long.csv"),
        "potthoff_wide" => include_bytes!("../../../resources/checks/potthoff_wide.csv"),
        "gaps" => include_bytes!("../../../resources/checks/gaps.csv"),
        "wheaton" => include_bytes!("../../../resources/checks/wheaton.csv"),
        "hays_ranks" => include_bytes!("../../../resources/checks/hays_ranks.csv"),
        "hays_treatments" => include_bytes!("../../../resources/checks/hays_treatments.csv"),
        "hays_pairs" => include_bytes!("../../../resources/checks/hays_pairs.csv"),
        "hays_couples" => include_bytes!("../../../resources/checks/hays_couples.csv"),
        "hays_blocks" => include_bytes!("../../../resources/checks/hays_blocks.csv"),
        "hays_books" => include_bytes!("../../../resources/checks/hays_books.csv"),
        "ucla_repeated" => include_bytes!("../../../resources/checks/ucla_repeated.csv"),
        "pdx_recall" => include_bytes!("../../../resources/checks/pdx_recall.csv"),
        "two_coders" => include_bytes!("../../../resources/checks/two_coders.csv"),
        "four_judges" => include_bytes!("../../../resources/checks/four_judges.csv"),
        "freireich" => include_bytes!("../../../resources/checks/freireich.csv"),
        "absences" => include_bytes!("../../../resources/checks/absences.csv"),
        "test_answers" => include_bytes!("../../../resources/checks/test_answers.csv"),
        "drink_places" => include_bytes!("../../../resources/checks/drink_places.csv"),
        "training_results" => {
            include_bytes!("../../../resources/checks/training_results.csv")
        }
        "project_success" => include_bytes!("../../../resources/checks/project_success.csv"),
        "shop_choices" => include_bytes!("../../../resources/checks/shop_choices.csv"),
        "drink_pairs" => include_bytes!("../../../resources/checks/drink_pairs.csv"),
        "monthly_visits" => include_bytes!("../../../resources/checks/monthly_visits.csv"),
        "weighed_again" => include_bytes!("../../../resources/checks/weighed_again.csv"),
        "trial" => TRIAL_PEOPLE.as_bytes(),
        "sample" => sample_questionnaire("en").1,
        _ => return None,
    })
}

pub fn all() -> CoreResult<Vec<NumberCheck>> {
    Ok(serde_json::from_str(CHECKS)?)
}

/// Whether `got` agrees with the published text in every digit that was published.
pub fn agrees(source: CheckSource, expected: &str, got: f64) -> bool {
    let Ok(value) = expected.parse::<f64>() else {
        return false;
    };
    if source == CheckSource::Nist {
        return (got - value).abs() <= NIST_TOLERANCE * value.abs();
    }
    let decimals = expected.split_once('.').map_or(0, |(_, d)| d.len()) as i32;
    // Half a unit of the last printed digit, and a hair for the decimal-to-binary conversion.
    (got - value).abs() <= 0.5 * 10f64.powi(-decimals) + 1e-12
}

fn key(data: &Dataset, name: &str) -> CoreResult<String> {
    data.summary
        .columns
        .iter()
        .find(|c| c.name == name)
        .map(|c| c.key.clone())
        .ok_or_else(|| CoreError::NotFound(format!("column '{name}' of a check")))
}

pub fn run(id: &str, rscript: &Path) -> CoreResult<NumberCheckResult> {
    let check = all()?
        .into_iter()
        .find(|c| c.id == id)
        .ok_or_else(|| CoreError::NotFound(format!("check '{id}'")))?;
    let result = result_of(&check, rscript)?;
    let values = check
        .values
        .iter()
        .map(|v| {
            let got = number_at(&result, v);
            CheckedValue {
                got,
                ok: got.is_some_and(|g| agrees(check.source, &v.expected, g)),
            }
        })
        .collect();
    Ok(NumberCheckResult {
        values,
        r_version: result.r_version,
        app_version: result.app_version,
    })
}

pub(crate) fn result_of(check: &NumberCheck, rscript: &Path) -> CoreResult<DataAnalysisResult> {
    let bytes = example_file(&check.file)
        .ok_or_else(|| CoreError::NotFound(format!("example file '{}'", check.file)))?;
    let data = load_built_in_csv(&check.file, bytes)?;
    run_analysis(&data, &request_of(check, &data)?, rscript)
}

/// One number of a result, by the place that a check gives.
pub(crate) fn number_at(result: &DataAnalysisResult, v: &ExpectedValue) -> Option<f64> {
    let table = result.tables.iter().find(|t| t.id == v.table)?;
    let col = table.columns.iter().position(|c| c.key == v.col)?;
    *table.rows.get(v.row)?.cells.get(col)?
}

/// The choices of a check, with the keys of the columns in place of their names.
pub(crate) fn request_of(check: &NumberCheck, data: &Dataset) -> CoreResult<DataAnalysisRequest> {
    let one = |name: &Option<String>| name.as_deref().map(|n| key(data, n)).transpose();
    Ok(DataAnalysisRequest {
        token: data.summary.token.clone(),
        analysis: check.analysis,
        outcome: one(&check.outcome)?,
        group: one(&check.group)?,
        variables: check
            .variables
            .iter()
            .map(|v| key(data, v))
            .collect::<CoreResult<_>>()?,
        method: check.method,
        complete_rows: false,
        robust: check.robust,
        ranks: check.ranks,
        scheffe: check.scheffe,
        paired: check.paired,
        categories: vec![],
        missing_codes: vec![],
        model: match &check.model {
            Some(m) => Some(Model {
                focal: key(data, &m.focal)?,
                mediators: (m.mediators.iter().map(|n| key(data, n))).collect::<CoreResult<_>>()?,
                moderator: one(&m.moderator)?,
                ..m.clone()
            }),
            None => None,
        },
        structure: match check.structure.clone() {
            Some(mut s) => {
                for item in s.constructs.iter_mut().flat_map(|c| &mut c.items) {
                    *item = key(data, item)?;
                }
                for item in s.errors.iter_mut().flatten().chain(&mut s.released) {
                    *item = key(data, item)?;
                }
                Some(s)
            }
            None => None,
        },
        theories: check.theories.clone(),
        map: match &check.map {
            Some(m) => Some(CauseMap {
                nodes: (m.nodes.iter())
                    .map(|n| {
                        Ok(MapNode {
                            name: key(data, &n.name)?,
                            ..n.clone()
                        })
                    })
                    .collect::<CoreResult<_>>()?,
                ..m.clone()
            }),
            None => None,
        },
        question: None,
        shake: match &check.shake {
            Some(s) => {
                let keys = |names: &[String]| -> CoreResult<Vec<String>> {
                    names.iter().map(|n| key(data, n)).collect()
                };
                Some(Shake {
                    focal: keys(&s.focal)?,
                    debated: keys(&s.debated)?,
                    ..s.clone()
                })
            }
            None => None,
        },
        further: Further {
            others: (check.further.others.iter())
                .map(|v| key(data, v))
                .collect::<CoreResult<_>>()?,
            ..check.further.clone()
        },
        matters: None,
        event: check.event,
        second: one(&check.second)?,
        factoring: check.factoring,
        rating: check.rating.clone(),
        more: More {
            shares: (check.more.shares.iter())
                .map(|s| {
                    Ok(Share {
                        column: key(data, &s.column)?,
                        ..s.clone()
                    })
                })
                .collect::<CoreResult<_>>()?,
            sets: (check.more.sets.iter())
                .map(|s| {
                    Ok(Belonging {
                        column: key(data, &s.column)?,
                        ..s.clone()
                    })
                })
                .collect::<CoreResult<_>>()?,
            expected: (check.more.expected.iter())
                .map(|e| key(data, e))
                .collect::<CoreResult<_>>()?,
            ..check.more.clone()
        },
        leave_out: vec![],
        only: None,
        details: check.details,
    })
}
