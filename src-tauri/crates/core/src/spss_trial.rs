//! The same invented people in the app and in the person's own SPSS.
//!
//! The app writes one file of SPSS commands that carries the people inside it, so nothing has to be
//! found on the other computer. The person runs it, saves the output (.spv) and opens that file here.
//! Each number of ours is then looked for in the tables that SPSS made for the same question.
//!
//! `trial.json` holds the questions: the choices of the app, the commands of SPSS, and which numbers
//! to compare. The commands suit SPSS 20 and later, and use its additional modules where they need to.

use crate::error::{CoreError, CoreResult};
use crate::number_checks::{number_at, result_of, ExpectedValue, NumberCheck, TRIAL_PEOPLE};
use crate::spv_file::{self, NamedNumber, OutputPart, SpssOutput, SpssTable};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::path::Path;

const TRIAL: &str = include_str!("../../../resources/checks/trial.json");
/// Stands before the name of a question in the output, so that its tables are found again.
const MARK: &str = "TS-CHECK ";
const NO_ANSWER: &str = "-99";
/// SPSS keeps every digit, so numbers of the same calculation agree far beyond what is printed.
const WITHIN: f64 = 1e-6;

#[derive(Debug, Clone, Deserialize)]
struct Question {
    id: String,
    syntax: Vec<String>,
    values: Vec<Place>,
}

/// Where SPSS shows one of our numbers.
#[derive(Debug, Clone, Deserialize)]
struct Place {
    #[serde(flatten)]
    ours: ExpectedValue,
    /// The name of the table, then names around the cell.
    at: Vec<String>,
    /// How far apart two searches for the same best answer may stop, as a part of the number.
    #[serde(default = "within")]
    within: f64,
    /// The direction is a convention, so SPSS may show the number with the other sign.
    #[serde(default)]
    either: bool,
    /// What turns our number into theirs, such as 0.01 for a percentage.
    #[serde(default = "one")]
    scale: f64,
}

fn within() -> f64 {
    WITHIN
}
fn one() -> f64 {
    1.0
}

/// What the file of the person holds.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrialFile {
    pub file_name: String,
    pub spss_version: String,
    /// The questions that SPSS answered.
    pub answered: Vec<String>,
    /// The questions that it ran without showing a table, often because a module is missing.
    pub unanswered: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrialResult {
    pub values: Vec<TrialValue>,
    pub r_version: String,
    pub app_version: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct TrialValue {
    pub ours: Option<f64>,
    /// Theirs, or for an unclear one the nearest number in the tables of this question.
    pub spss: Option<f64>,
    pub verdict: Verdict,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Verdict {
    Agrees,
    Differs,
    /// Our number is in none of the tables, and the place where it belongs was not recognised.
    Unclear,
}

fn questions() -> CoreResult<Vec<Question>> {
    Ok(serde_json::from_str(TRIAL)?)
}

/// The commands for SPSS, with the invented people inside.
pub fn commands() -> CoreResult<String> {
    let mut lines = TRIAL_PEOPLE.lines();
    let names: Vec<&str> = lines.next().unwrap_or_default().split(',').collect();
    let rows: Vec<Vec<&str>> = lines.map(|l| l.split(',').collect()).collect();
    let columns = |wanted: &dyn Fn(usize) -> bool| -> String {
        let chosen: Vec<&str> = (0..names.len())
            .filter(|i| wanted(*i))
            .map(|i| names[i])
            .collect();
        let lines: Vec<String> = chosen.chunks(10).map(|c| c.join(" ")).collect();
        lines.join("\n  ")
    };
    let has_decimals = |i: usize| rows.iter().any(|r| r[i].contains('.'));
    let has_gaps = |i: usize| rows.iter().any(|r| r[i].is_empty());

    let mut out = String::new();
    // Plain English letters only: older versions of SPSS read this file in the character set of Windows.
    out.push_str(
        "* Thesis Studio: compare the numbers of the app with your own SPSS.\n\
         * All the people below are invented.\n\
         * 1. Start SPSS anew, with no other data open.\n\
         * 2. Open this file and choose Run, then All.\n\
         * 3. In the output window choose File, then Save As, and keep the type .spv.\n\
         * 4. Open that .spv file in Thesis Studio.\n\n\
         PRESERVE.\n\
         SET DECIMAL=DOT.\n\
         SET OLANG=ENGLISH.\n\
         SET TNUMBERS=VALUES TVARS=NAMES ONUMBERS=VALUES OVARS=NAMES.\n\n",
    );
    let _ = writeln!(
        out,
        "DATA LIST LIST (\",\") /\n  {}.\nBEGIN DATA",
        columns(&|_| true)
    );
    for row in &rows {
        let row: Vec<&str> = row
            .iter()
            .map(|v| if v.is_empty() { NO_ANSWER } else { v })
            .collect();
        out.push_str(&row.join(","));
        out.push('\n');
    }
    let _ = write!(
        out,
        "END DATA.\nMISSING VALUES {} ({NO_ANSWER}).\nFORMATS {} (F8.0).\nFORMATS {} (F8.2).\nEXECUTE.\n",
        columns(&has_gaps),
        columns(&|i| !has_decimals(i)),
        columns(&has_decimals),
    );
    for q in questions()? {
        let _ = write!(
            out,
            "\nECHO \"{MARK}{}\".\n{}\n",
            q.id,
            q.syntax.join("\n").trim_end()
        );
    }
    let _ = write!(out, "\nECHO \"{MARK}end\".\nRESTORE.\n");
    // SPSS runs on Windows, where Notepad and older versions expect these line ends.
    Ok(out.replace('\n', "\r\n"))
}

/// The tables of each question, by the marks between them.
fn sorted(output: &SpssOutput) -> BTreeMap<String, Vec<&SpssTable>> {
    let mut found: BTreeMap<String, Vec<&SpssTable>> = BTreeMap::new();
    let mut now: Option<String> = None;
    for part in &output.parts {
        match part {
            // SPSS shows the commands too, and joins those without output into one text.
            OutputPart::Text { text, .. } => {
                if let Some(at) = text.rfind(MARK) {
                    let id: String = text[at + MARK.len()..]
                        .chars()
                        .take_while(|c| c.is_ascii_alphanumeric() || *c == '_')
                        .collect();
                    found.entry(id.clone()).or_default();
                    now = Some(id);
                }
            }
            OutputPart::Table(t) if t.kind == "table" => {
                if let Some(id) = &now {
                    found.entry(id.clone()).or_default().push(t);
                }
            }
            _ => {}
        }
    }
    found
}

pub fn open(path: &Path) -> CoreResult<TrialFile> {
    let output = spv_file::read(path)?;
    let tables = sorted(&output);
    if tables.is_empty() {
        return Err(CoreError::data("trial_other_output", ""));
    }
    let (answered, unanswered) = questions()?
        .into_iter()
        .map(|q| q.id)
        .partition(|id| tables.get(id).is_some_and(|t| !t.is_empty()));
    Ok(TrialFile {
        file_name: output.file_name,
        spss_version: output.version,
        answered,
        unanswered,
    })
}

/// Runs one question in the app and compares it with the output of SPSS.
pub fn compare(path: &Path, id: &str, rscript: &Path) -> CoreResult<TrialResult> {
    let output = spv_file::read(path)?;
    let mut tables = sorted(&output);
    let tables = tables.remove(id).unwrap_or_default();
    let unknown = || CoreError::NotFound(format!("question '{id}'"));
    let question = questions()?
        .into_iter()
        .find(|q| q.id == id)
        .ok_or_else(unknown)?;
    let ours: Vec<NumberCheck> = serde_json::from_str(TRIAL)?;
    let check = ours.iter().find(|c| c.id == id).ok_or_else(unknown)?;
    let result = result_of(check, rscript)?;
    Ok(TrialResult {
        values: question
            .values
            .iter()
            .map(|p| judge(p, number_at(&result, &p.ours), &tables))
            .collect(),
        r_version: result.r_version,
        app_version: result.app_version,
    })
}

/// Letters and digits only, because versions differ in signs, spaces and capitals.
fn plain(name: &str) -> String {
    name.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn judge(place: &Place, ours: Option<f64>, tables: &[&SpssTable]) -> TrialValue {
    let Some(ours) = ours else {
        return TrialValue {
            ours: None,
            spss: None,
            verdict: Verdict::Unclear,
        };
    };
    let looked_for = ours * place.scale;
    let gap = |theirs: f64| {
        let same = (theirs - looked_for).abs();
        if place.either {
            same.min((theirs + looked_for).abs())
        } else {
            same
        }
    };
    let agrees = |theirs: f64| {
        // The added hair is for numbers next to zero.
        gap(theirs) <= place.within * theirs.abs().max(looked_for.abs()) + 1e-12
    };

    let (table, names) = place
        .at
        .split_first()
        .map_or(("", &[][..]), |(t, n)| (t, n));
    let (table, names) = (plain(table), names.iter().map(|n| plain(n)));
    let names: Vec<String> = names.collect();
    let is_there = |cell: &NamedNumber| {
        let around: Vec<String> = cell.names.iter().map(|n| plain(n)).collect();
        names.iter().all(|n| around.contains(n))
    };
    let there: Vec<f64> = tables
        .iter()
        .filter(|t| plain(&t.sub_type) == table || plain(&t.title).ends_with(&table))
        .flat_map(|t| &t.cells)
        .filter(|c| is_there(c))
        .map(|c| c.value)
        .collect();
    let all = || tables.iter().flat_map(|t| &t.cells).map(|c| c.value);

    // Two different numbers that share six digits are not a coincidence to expect, so an equal number
    // counts wherever it stands. Names of rows and columns can change between versions of SPSS.
    let equal = there.iter().copied().chain(all()).find(|v| agrees(*v));
    let (spss, verdict) = match (equal, &there[..]) {
        (Some(v), _) => (Some(v), Verdict::Agrees),
        (None, [only]) => (Some(*only), Verdict::Differs),
        _ => {
            let near = all().min_by(|a, b| gap(*a).total_cmp(&gap(*b)));
            (near, Verdict::Unclear)
        }
    };
    let turned = place.either && spss.is_some_and(|v| (v < 0.0) != (looked_for < 0.0));
    TrialValue {
        ours: Some(looked_for),
        // Shown with our sign, so that a convention does not look like a difference.
        spss: spss.map(|v| if turned { -v } else { v }),
        verdict,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runtime::find_rscript_executable;

    /// Every place exists in the app's own results, and a row that carries a name of the people's
    /// columns is the one that the place in SPSS names. The order of some tables follows the data.
    #[test]
    fn every_place_of_the_trial_is_the_row_it_names() {
        let Some(rscript) = find_rscript_executable(None) else {
            assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
            eprintln!("SKIPPED: R is not installed");
            return;
        };
        let checks: Vec<NumberCheck> = serde_json::from_str(TRIAL).unwrap();
        let places = questions().unwrap();
        assert_eq!(checks.len(), places.len());
        let pairs: Vec<_> = checks.iter().zip(&places).collect();
        std::thread::scope(|all| {
            for some in pairs.chunks(pairs.len().div_ceil(4)) {
                let rscript = &rscript;
                all.spawn(move || {
                    for (check, question) in some {
                        let result = result_of(check, rscript)
                            .unwrap_or_else(|e| panic!("{}: {e}", check.id));
                        for p in &question.values {
                            let at = format!("{}: {:?}", check.id, p.at);
                            let ours = number_at(&result, &p.ours);
                            assert!(ours.is_some_and(f64::is_finite), "{at}");
                            let row = &result
                                .tables
                                .iter()
                                .find(|t| t.id == p.ours.table)
                                .unwrap()
                                .rows[p.ours.row];
                            // These have names of their own in the commands.
                            if matches!(check.id.as_str(), "moderation" | "mediation") {
                                continue;
                            }
                            for name in &row.label.names {
                                let known = p.at.iter().any(|a| a.contains(name.as_str()));
                                assert!(
                                    known || UNNAMED.contains(&check.id.as_str()),
                                    "{at} {name}"
                                );
                            }
                        }
                    }
                });
            }
        });
    }
    /// SPSS numbers these rows, or shows only one of them.
    const UNNAMED: &[&str] = &[
        "paired",
        "known_mean",
        "known_share",
        "weighted",
        "three_times",
        "ordered",
    ];

    fn table(cells: &[(&[&str], f64)]) -> SpssTable {
        SpssTable {
            title: "الارتباطات".into(),
            sub_type: "Correlations".into(),
            kind: "table".into(),
            cells: (cells.iter())
                .map(|(names, value)| NamedNumber {
                    names: names.iter().map(|n| (*n).to_string()).collect(),
                    value: *value,
                })
                .collect(),
            ..Default::default()
        }
    }

    fn place(either: bool) -> Place {
        serde_json::from_value(serde_json::json!({
            "table": "t", "row": 0, "col": "c", "at": ["Correlations", "score", "hours", "Sig. (2-tailed)"], "either": either,
        }))
        .unwrap()
    }

    #[test]
    fn a_number_agrees_differs_or_stays_unclear() {
        let see = |cells: &[(&[&str], f64)], ours: f64, either| {
            let v = judge(&place(either), Some(ours), &[&table(cells)]);
            (v.verdict, v.spss)
        };
        let named: &[&str] = &["score", "hours", "Sig. (2-tailed)"];
        // The seventh digit is noise of the calculation; the fifth is not.
        assert_eq!(see(&[(named, 0.25)], 0.250_000_1, false).0, Verdict::Agrees);
        assert_eq!(
            see(&[(named, 0.25)], 0.250_01, false),
            (Verdict::Differs, Some(0.25))
        );
        // Another version of SPSS writes names in its own way.
        let written: &[&str] = &["SCORE", "hours", "Sig (2 tailed)"];
        assert_eq!(see(&[(written, 0.3)], 0.25, false).0, Verdict::Differs);
        // An equal number under an unknown name counts, and another number there is no difference yet.
        assert_eq!(
            see(&[(&["x"], 0.25), (&["y"], 0.9)], 0.25, false),
            (Verdict::Agrees, Some(0.25))
        );
        assert_eq!(
            see(&[(&["x"], 0.2), (&["y"], 0.9)], 0.25, false),
            (Verdict::Unclear, Some(0.2))
        );
        // Two numbers of the same name: neither is known to be the one.
        assert_eq!(
            see(&[(named, 0.2), (named, 0.9)], 0.25, false).0,
            Verdict::Unclear
        );
        assert_eq!(see(&[], 0.25, false), (Verdict::Unclear, None));
        // A direction that is only a convention is shown with our sign.
        assert_eq!(
            see(&[(named, -0.25)], 0.25, true),
            (Verdict::Agrees, Some(0.25))
        );
        assert_eq!(see(&[(named, -0.25)], 0.25, false).0, Verdict::Differs);
    }

    /// SPSS shows the commands in the output as well, so the mark can stand after other text.
    #[test]
    fn tables_belong_to_the_last_mark_before_them() {
        let text = |t: &str| OutputPart::Text {
            text: t.into(),
            log: true,
        };
        let output = SpssOutput {
            file_name: "a.spv".into(),
            version: String::new(),
            parts: vec![
                OutputPart::Table(table(&[])),
                text("ECHO \"TS-CHECK first\".\nTS-CHECK first"),
                OutputPart::Table(table(&[])),
                text("SOME COMMANDS."),
                OutputPart::Table(table(&[])),
                text("ECHO \"TS-CHECK second\".\nTS-CHECK second"),
            ],
        };
        let found = sorted(&output);
        assert_eq!(found["first"].len(), 2);
        assert!(found["second"].is_empty());
        assert_eq!(found.len(), 2);
    }
}
