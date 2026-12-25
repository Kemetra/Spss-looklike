//! What R knows about its own commands, so that the screen can offer any of them as a form.
//! Nothing here runs a command: the form becomes a script, and `r_jobs` runs that.

use crate::error::{CoreError, CoreResult};
use crate::r_jobs::{is_library_name, last_lines, run_r, Ending, Job, JobKind};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::time::Duration;

const DESCRIBE: &str = include_str!("../../../resources/r_bridge/describe_commands.R");
const TIME_LIMIT: Duration = Duration::from_secs(120);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Command {
    pub library: String,
    pub name: String,
    pub title: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OptionKind {
    /// It has no usual value.
    None,
    /// Its usual value is `NULL`: not used.
    Null,
    YesNo,
    Number,
    Text,
    /// Its usual value lists every choice, and R takes the first one.
    Choice,
    /// Its usual value is worked out by R code.
    Code,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CommandOption {
    pub name: String,
    pub kind: OptionKind,
    /// The usual value as R code, or as plain text for `Text`.
    pub usual: String,
    /// From the command's help page.
    pub about: String,
    /// The words it accepts: all of them for `Choice`, otherwise those that the help mentions.
    pub choices: Vec<String>,
}

/// One way to use a command. Many take either columns or a formula, with different options.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CommandForm {
    /// `only`, `columns` or `formula`.
    pub id: String,
    pub options: Vec<CommandOption>,
}

#[derive(Deserialize)]
struct FormRow {
    form: String,
    name: String,
    kind: String,
    default: String,
    about: String,
    choices: String,
}

/// Runs the helper in its own R, beside any script that is running. Returns the text of `output`,
/// or `None` when the helper found nothing.
fn ask_r(
    mode: &str,
    command: Option<(&str, &str)>,
    output: &str,
    rscript: &Path,
    library: &Path,
) -> CoreResult<Option<String>> {
    let job = Job::new(JobKind::Script, Some(TIME_LIMIT))?;
    let dir = &job.work.0;
    if let Some((library, name)) = command {
        fs::write(dir.join("command.txt"), format!("{library}\n{name}\n"))?;
    }
    let helper = ("describe_commands.R", DESCRIBE);
    let ending = run_r(&job, rscript, helper, &[mode.to_string()], library)?;
    if ending != (Ending::Exited { success: true }) {
        return Err(CoreError::data("r_failed", last_lines(&dir.join("r.log"))));
    }
    Ok(fs::read_to_string(dir.join(output)).ok())
}

pub fn list(rscript: &Path, library: &Path) -> CoreResult<Vec<Command>> {
    let text = ask_r("list", None, "list.csv", rscript, library)?.unwrap_or_default();
    let mut reader = csv::Reader::from_reader(text.as_bytes());
    Ok(reader.deserialize().collect::<Result<_, _>>()?)
}

pub fn forms(
    package: &str,
    name: &str,
    rscript: &Path,
    library: &Path,
) -> CoreResult<Vec<CommandForm>> {
    let missing = || CoreError::data("command_not_found", name);
    if !is_library_name(package) || name.is_empty() || name.contains(['\n', '\r']) {
        return Err(missing());
    }
    let text = ask_r("form", Some((package, name)), "form.csv", rscript, library)?;
    let text = text.ok_or_else(missing)?;
    let mut forms: Vec<CommandForm> = Vec::new();
    for row in csv::Reader::from_reader(text.as_bytes()).deserialize() {
        let row: FormRow = row?;
        if forms.last().is_none_or(|f| f.id != row.form) {
            forms.push(CommandForm {
                id: row.form,
                options: vec![],
            });
        }
        // A command without options still has a form, with one row that names none.
        if row.name.is_empty() {
            continue;
        }
        let option = CommandOption {
            name: row.name,
            kind: match row.kind.as_str() {
                "none" => OptionKind::None,
                "null" => OptionKind::Null,
                "yes_no" => OptionKind::YesNo,
                "number" => OptionKind::Number,
                "text" => OptionKind::Text,
                "choice" => OptionKind::Choice,
                _ => OptionKind::Code,
            },
            usual: row.default,
            about: row.about,
            choices: row
                .choices
                .lines()
                .filter(|c| !c.is_empty())
                .map(str::to_string)
                .collect(),
        };
        if let Some(form) = forms.last_mut() {
            form.options.push(option);
        }
    }
    Ok(forms)
}
