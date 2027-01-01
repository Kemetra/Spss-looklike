//! "R code": one analysis as an R script that runs without the app, with the data it needs beside it.
//!
//! The script reads the answers as they are in the person's file, repeats the preparation, runs the
//! analysis and compares every number with the app's. The app runs it first and counts the same
//! numbers itself. Common analyses have a script written to be read (`resources/r_code`); the others,
//! and a readable script that misses a number, carry the app's own functions.

use crate::analysis_run::{run_for_file, WorkDir, RUN_PREFIX, SEM_TIME_LIMIT};
use crate::data_analysis::{
    axis, is_left_out, is_reversed, is_total, run_analysis, script_args, AnalysisKind,
    DataAnalysisRequest, DataAnalysisResult, PARTS, SCRIPT,
};
use crate::dataset::{ColumnKind, ColumnSummary, Dataset};
use crate::error::{CoreError, CoreResult};
use crate::mend::{codes_of, Mend};
use crate::output_file::replace;
use crate::prepare::{prepare, who_answered, Exclusion, Origin, Preparation};
use crate::security::sha256_bytes;
use crate::themes::words_of;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

macro_rules! templates {
    ($($name:literal),* $(,)?) => {
        /// The files that can be read into a script, by name.
        const TEMPLATES: &[(&str, &str)] = &[
            $(($name, include_str!(concat!("../../../resources/r_code/", $name)))),*
        ];
    };
}
templates!(
    "start.R",
    "finish.R",
    "descriptives.R",
    "item_table.R",
    "compare_two.R",
    "compare_many.R",
    "compare_ranks_two.R",
    "compare_ranks_many.R",
    "correlation.R",
    "regression.R",
    "reliability.R",
    "repeated_two.R",
    "repeated_many.R",
    "repeated_ranks_two.R",
    "repeated_ranks_many.R",
    "association.R",
    "mcnemar.R",
    "mediation.R",
    "moderation.R",
    "ranks_start.part",
    "signed.part",
    "counts.part",
    "models.part",
    "fill_means.part",
);
/// The data in the script until it is saved under a name of its own.
const DATA_NAME: &str = "data.csv";
const CHECK: &str = include_str!("../../../resources/r_code/check_code.R");

/// One saved result: its data file, the preparation, and what R was asked.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RCodeRequest {
    /// `None` for the sample questionnaire.
    pub path: Option<String>,
    pub sheet: Option<String>,
    pub encoding: Option<String>,
    #[serde(default)]
    pub reading: Option<crate::table_file::Reading>,
    /// The language of the sample.
    pub sample_locale: String,
    /// The file must still be the one that gave the result, or another saving of the same table.
    pub sha256: String,
    #[serde(default)]
    pub contents: Option<String>,
    pub preparation: Preparation,
    pub request: DataAnalysisRequest,
    /// The language of the comments and headings.
    pub locale: String,
    /// For a pack of evidence: whether the answers of people may be in it. Missing for the code of one result.
    #[serde(default)]
    pub answers: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RCode {
    pub code: String,
    /// The app's numbers in this result, and how many of them the script gave when the app ran it.
    pub numbers: usize,
    pub same: usize,
    /// Written to be read; otherwise it carries the app's own functions.
    pub readable: bool,
    /// What the app calculates now, so that the screen can tell whether the saved result is older.
    pub result: DataAnalysisResult,
    #[serde(skip)]
    pub data: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pack: Option<Packed>,
}

/// What a pack of evidence says about the data of a script.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Packed {
    /// The data file that the script reads; missing when the answers stay out.
    pub data: Option<String>,
    pub data_sha256: String,
    /// Columns of free writing, such as names, whose words stand in the script itself.
    pub written: Vec<String>,
    /// All columns, with one person in each row, as this result had them.
    pub columns: Vec<ColumnSummary>,
}

/// Tables where a row tells what one row of the file holds. Their numbers stay out of a pack without
/// answers. `src/views/evidencePack.ts` has the same list for the tables of the pack, and a test
/// compares the two.
pub const ROW_TABLES: [&str; 10] = [
    "growth_up",
    "growth_down",
    "pulling_people",
    "signed_people",
    "disputed_rows",
    "trend_points",
    "must_steps",
    "must_cells",
    "waiting_curve",
    "group_dots",
];

/// How many people of a group gave each value. It is only drawn on the screen, so no script has it, with or without answers.
pub const DOTS: &str = "group_dots";

pub fn template(name: &str) -> Option<&'static str> {
    TEMPLATES
        .iter()
        .find(|(n, _)| *n == name)
        .map(|(_, text)| *text)
}

/// Writes the script, runs it, and counts the numbers that agree. The readable one comes first.
pub fn r_code(base: &Arc<Dataset>, ask: &RCodeRequest, rscript: &Path) -> CoreResult<RCode> {
    let (readable, own) = scripts(base, ask, rscript, true)?;
    // A readable script can fail on data that nobody thought of. The other one is still there.
    readable
        .filter(|r| r.same == r.numbers)
        .or(own)
        .ok_or_else(|| CoreError::data("r_failed", ""))
}

/// Both kinds of script: the one written to be read, if this analysis has one, and the one with the
/// app's own functions. With `stop_early` the second is left out when the first gives every number.
#[allow(clippy::type_complexity)]
pub fn scripts(
    base: &Arc<Dataset>,
    ask: &RCodeRequest,
    rscript: &Path,
    stop_early: bool,
) -> CoreResult<(Option<RCode>, Option<RCode>)> {
    // People left out of this run only are left out while the data is prepared.
    let mut ask = ask.clone();
    if !ask.request.leave_out.is_empty() {
        let rows = std::mem::take(&mut ask.request.leave_out);
        ask.preparation.excluded.push(Exclusion::Rows { rows });
    }
    if ask.request.analysis == AnalysisKind::AnswerSigns {
        ask.preparation.joined = None;
    }
    let data = prepare(base, &ask.preparation)?;
    ask.request.token = data.summary.token.clone();
    let result = run_analysis(&data, &ask.request, rscript)?;
    let writer = Writer::new(base, &data, &result, &ask)?;
    let checked = |analysis: String, readable: bool| {
        let code = writer.whole(&analysis);
        let (numbers, same) = run_code(rscript, &code, &writer.csv)?;
        let pack = ask.answers.map(|answers| Packed {
            data: answers.then(|| writer.csv.clone()),
            data_sha256: sha256_bytes(writer.csv.as_bytes()),
            written: writer.written_in(&code),
            columns: writer.people.summary.columns.clone(),
        });
        Ok::<_, CoreError>(RCode {
            pack,
            code,
            numbers,
            same,
            readable,
            result: result.clone(),
            data: writer.csv.clone(),
        })
    };
    let readable = match writer.readable()? {
        Some(analysis) => checked(analysis, true).ok(),
        None => None,
    };
    if stop_early && (readable.as_ref()).is_some_and(|r| r.same == r.numbers) {
        return Ok((readable, None));
    }
    let own = checked(writer.engine()?, false)?;
    Ok((readable, Some(own)))
}

fn run_code(rscript: &Path, code: &str, csv: &str) -> CoreResult<(usize, usize)> {
    let work = WorkDir::new(RUN_PREFIX)?;
    fs::write(work.0.join("code.R"), code)?;
    fs::write(work.0.join("check_code.R"), CHECK)?;
    fs::write(work.0.join(DATA_NAME), csv)?;
    let done = run_for_file(
        rscript,
        &work,
        "check_code.R",
        &[],
        SEM_TIME_LIMIT,
        "checked.txt",
    )?;
    let counts = fs::read_to_string(done)?;
    let mut counts = counts.lines().map(|l| l.trim().parse::<usize>());
    match (counts.next(), counts.next()) {
        (Some(Ok(all)), Some(Ok(same))) => Ok((all, same)),
        _ => Err(CoreError::data("r_failed", "")),
    }
}

impl RCode {
    /// Writes the script to `dest` and its data beside it. A file with other data is left alone.
    /// A script that missed a number is not handed over.
    pub fn save(&self, dest: &Path) -> CoreResult<PathBuf> {
        if self.same < self.numbers || self.numbers == 0 {
            return Err(CoreError::data("code_differs", ""));
        }
        let failed = |e: std::io::Error| CoreError::not_saved("code_save_failed", e);
        let stem = dest
            .file_stem()
            .map_or("analysis".into(), |s| s.to_string_lossy().into_owned());
        let names = (1..100).map(|copy| match copy {
            1 => format!("{stem}-data.csv"),
            _ => format!("{stem}-data-{copy}.csv"),
        });
        for name in names {
            let path = dest.with_file_name(&name);
            if path.exists() && fs::read(&path).map_err(failed)? != self.data.as_bytes() {
                continue;
            }
            let code = self
                .code
                .replacen(&read_from(DATA_NAME), &read_from(&name), 1);
            replace(&path, self.data.as_bytes()).map_err(failed)?;
            replace(dest, code.as_bytes()).map_err(failed)?;
            return Ok(path);
        }
        Err(CoreError::data("code_save_failed", ""))
    }
}

/// The line of the script that names its data.
fn read_from(name: &str) -> String {
    format!("data_file <- {}", text(name))
}

/// A string as R reads it.
fn text(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() => out.push(' '),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// The texts in a line of R, with their quotation marks.
fn quoted(line: &str) -> Vec<&str> {
    let mut found = vec![];
    let (mut start, mut escaped) = (None, false);
    for (i, c) in line.char_indices() {
        match (c, start) {
            _ if std::mem::take(&mut escaped) => {}
            ('\\', Some(_)) => escaped = true,
            ('"', None) => start = Some(i),
            ('"', Some(from)) => {
                found.push(&line[from..=i]);
                start = None;
            }
            _ => {}
        }
    }
    found
}

/// A note at the end of a line: names from the file must not end the comment.
fn comment(s: &str) -> String {
    let line: String = s.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut short: String = line.chars().take(90).collect();
    if short.len() < line.len() {
        short.push_str("...");
    }
    format!("  # {short}")
}

fn number(v: f64) -> String {
    let size = v.abs();
    if v == 0.0 || (1e-4..1e15).contains(&size) {
        format!("{v}")
    } else {
        format!("{v:e}")
    }
}

/// `c(...)`, broken into lines that stay short.
fn vector(items: impl IntoIterator<Item = String>) -> String {
    let mut out = String::from("c(");
    let mut width = 0;
    for (i, item) in items.into_iter().enumerate() {
        if i > 0 {
            out.push_str(", ");
        }
        width += item.chars().count() + 2;
        if width > 90 {
            out.truncate(out.trim_end().len());
            out.push_str("\n  ");
            width = item.chars().count() + 4;
        }
        out.push_str(&item);
    }
    out.push(')');
    out
}

fn numbers(values: impl IntoIterator<Item = f64>) -> String {
    vector(values.into_iter().map(number))
}

/// Texts with a number after each that was there before, as R needs different names.
fn unique(names: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut taken = BTreeSet::new();
    names
        .into_iter()
        .map(|name| {
            let mut own = name.clone();
            let mut copy = 2;
            while !taken.insert(own.clone()) {
                own = format!("{name} ({copy})");
                copy += 1;
            }
            own
        })
        .collect()
}

/// Whether a column or row of a result is named after the data (`V3=2`) and not by a plain word.
fn is_reference(key: &str) -> bool {
    !key.starts_with(|c: char| c.is_ascii_lowercase()) || key.contains(['|', '='])
}

struct Writer<'a> {
    /// The person's file as it is, and with the answers that the person mended.
    raw: &'a Dataset,
    base: &'a Dataset,
    data: &'a Dataset,
    /// The prepared people before two of them were joined into one row.
    people: Dataset,
    request: &'a DataAnalysisRequest,
    result: &'a DataAnalysisResult,
    ask: &'a RCodeRequest,
    /// The choices as the app's own script gets them.
    options: BTreeMap<String, Vec<String>>,
    mode: String,
    /// Names of the columns in the data file.
    names: Vec<String>,
    csv: String,
    /// The columns in it, by their place in the person's file.
    columns: BTreeSet<usize>,
    prepared: String,
}

impl<'a> Writer<'a> {
    fn new(
        base: &'a Dataset,
        data: &'a Dataset,
        result: &'a DataAnalysisResult,
        ask: &'a RCodeRequest,
    ) -> CoreResult<Self> {
        let request = &ask.request;
        let args = script_args(data, request)?;
        let options = (args[1..].iter())
            .filter_map(|a| a.split_once('='))
            .map(|(k, v)| (k.to_string(), v.split(',').map(String::from).collect()))
            .collect();
        let people = match &ask.preparation.joined {
            None => data.clone(),
            Some(_) => prepare(
                &Arc::new(base.clone()),
                &Preparation {
                    joined: None,
                    ..ask.preparation.clone()
                },
            )?,
        };
        let names = unique(
            (base.summary.columns.iter())
                .map(|c| c.name.split_whitespace().collect::<Vec<_>>().join(" ")),
        );
        let mut writer = Self {
            raw: base,
            base: data.file().unwrap_or(base),
            data,
            people,
            request,
            result,
            ask,
            options,
            mode: args[0].clone(),
            names,
            csv: String::new(),
            columns: BTreeSet::new(),
            prepared: String::new(),
        };
        let mut from_file = BTreeSet::new();
        writer.prepared = writer.preparation(&mut from_file)?;
        writer.csv = writer.data_file(&from_file)?;
        writer.columns = from_file;
        Ok(writer)
    }

    /// The columns where people wrote freely, such as names, when a word of theirs stands in the script.
    fn written_in(&self, code: &str) -> Vec<String> {
        // No text of the script goes on in the next line.
        let words: BTreeSet<&str> = code.lines().flat_map(quoted).collect();
        let about = &self.raw.summary.columns;
        (self.columns.iter())
            .filter(|&&i| {
                let c = &about[i];
                // Many different answers, or hardly two people with the same one.
                let free = c.answers.is_empty() || c.distinct * 2 > c.valid;
                let read = (self.ask.preparation.themes.iter()).any(|s| s.column == c.key);
                c.kind == ColumnKind::Text && (free || read)
            })
            .filter(|&&i| {
                let mut answers = self.raw.columns[i].labels.values();
                answers.any(|a| words.contains(text(a).as_str()))
            })
            .map(|&i| about[i].key.clone())
            .collect()
    }

    fn tr<'t>(&self, ar: &'t str, en: &'t str) -> &'t str {
        if self.ask.locale == "ar" {
            ar
        } else {
            en
        }
    }

    /// The columns of the person's file that the script reads, with everyone in their old place.
    fn data_file(&self, columns: &BTreeSet<usize>) -> CoreResult<String> {
        let mut out = csv::WriterBuilder::new()
            .quote_style(csv::QuoteStyle::NonNumeric)
            .from_writer(vec![]);
        out.write_record(columns.iter().map(|&i| &self.names[i]))?;
        for row in 0..self.base.summary.rows {
            out.write_record(columns.iter().map(|&i| {
                let column = &self.raw.columns[i];
                // Beside words, a number is written as the app read it: 1200 for "1,200".
                if let (ColumnKind::Numeric, Some(mixed)) = (
                    self.base.summary.columns[i].kind,
                    self.raw.mixed.get(&self.raw.summary.columns[i].key),
                ) {
                    if let Some(v) = mixed.numbers[row] {
                        return number(v);
                    }
                }
                match column.values[row] {
                    None => String::new(),
                    Some(v) if self.raw.summary.columns[i].kind == ColumnKind::Text => {
                        column.labels.get(&(v as i64)).cloned().unwrap_or_default()
                    }
                    Some(v) => number(v),
                }
            }))?;
        }
        let bytes = out.into_inner().map_err(|e| e.into_error())?;
        String::from_utf8(bytes).map_err(|e| CoreError::InvalidArgument(e.to_string()))
    }

    fn cells_of(&self, i: usize, used: &mut BTreeSet<usize>) -> String {
        used.insert(i);
        let cells = format!("file[[{}]]", text(&self.names[i]));
        match self.base.summary.columns[i].kind {
            ColumnKind::Text => cells,
            ColumnKind::Numeric => format!("as.numeric({cells})"),
        }
    }

    /// Whether each row of the file has this answer.
    fn has_answer(&self, i: usize, answer: &str, used: &mut BTreeSet<usize>) -> String {
        if who_answered(self.base, i, answer).is_empty() {
            // The word was mended before this line, so the people who wrote it go by their rows.
            let rows = who_answered(self.raw, i, answer).into_iter();
            return format!(
                "seq_len(nrow(file)) %in% {}",
                numbers(rows.map(|row| row as f64 + 1.0))
            );
        }
        let cells = self.cells_of(i, used);
        if self.base.summary.columns[i].kind == ColumnKind::Text {
            return format!("{cells} %in% {}", text(answer));
        }
        let mut values: Vec<f64> = (self.base.columns[i].values.iter().flatten().copied())
            .filter(|v| self.base.value_text(i, *v) == answer)
            .collect();
        values.sort_by(f64::total_cmp);
        values.dedup();
        format!("{cells} %in% {}", numbers(values))
    }

    /// The columns that the analysis reads, as the app's own script would get them.
    fn needed(&self) -> CoreResult<Vec<String>> {
        let mut keys: Vec<String> = vec![];
        let mut add = |key: &String| {
            if !keys.contains(key) {
                keys.push(key.clone());
            }
        };
        self.request.columns().for_each(&mut add);
        if self.request.analysis == AnalysisKind::ItemTable {
            for v in &self.request.variables {
                axis(self.data, v)?.0.iter().for_each(&mut add);
            }
        }
        Ok(keys)
    }

    /// From the file to the columns of the analysis: `data$V4`, `data$S1`...
    fn preparation(&self, used: &mut BTreeSet<usize>) -> CoreResult<String> {
        let mut out = String::new();
        let excluded = &self.ask.preparation.excluded;
        if !excluded.is_empty() {
            let mut rules = vec![];
            for rule in excluded {
                match rule {
                    Exclusion::Rows { rows } => {
                        let places = rows.iter().filter_map(|n| {
                            let place = self.base.row_numbers.binary_search(n).ok()?;
                            Some(place as f64 + 1.0)
                        });
                        rules.push(format!("seq_len(nrow(file)) %in% {}", numbers(places)));
                    }
                    Exclusion::Answer { column, text } => {
                        let i = self.base_index(column)?;
                        rules.push(self.has_answer(i, text, used));
                    }
                    Exclusion::Range {
                        column,
                        below,
                        above,
                    } => {
                        let i = self.base_index(column)?;
                        for (sign, limit) in [("<", below), (">", above)] {
                            if let Some(limit) = limit {
                                let cells = self.cells_of(i, used);
                                rules.push(format!("({cells} {sign} {limit}) %in% TRUE"));
                            }
                        }
                    }
                }
            }
            out += &format!(
                "# {}\nleft_out <- {}\nfile <- file[!left_out, , drop = FALSE]\n",
                self.tr(
                    "أشخاص استبعدتَهم من كل التحليلات",
                    "People you left out of every analysis"
                ),
                rules.join(" |\n  ")
            );
        }
        out += "data <- data.frame(row.names = seq_len(nrow(file)))\n";

        let needed = self.needed()?;
        let mut state = Steps {
            out,
            used,
            done: BTreeSet::new(),
            scales: vec![],
            averages: false,
        };
        if let Some(joined) = &self.ask.preparation.joined {
            self.join(joined, &needed, &mut state)?;
        } else {
            for key in &needed {
                self.column(key, &mut state)?;
            }
        }
        let mut out = state.out;
        let mut first = true;
        for m in &self.request.missing_codes {
            if !needed.contains(&m.column) {
                continue;
            }
            if std::mem::take(&mut first) {
                out += &format!(
                    "# {}\n",
                    self.tr(
                        "أرقام معناها «بدون إجابة» في هذا التحليل",
                        "Numbers that mean \"no answer\" in this analysis"
                    )
                );
            }
            let key = &m.column;
            out += &format!("data${key}[data${key} %in% {}] <- NA\n", number(m.value));
        }
        // The file still needs a column, so that its rows can be counted.
        if needed.is_empty() {
            used.insert(0);
            out += &format!(
                "data$row <- seq_len(nrow(data))  # {}\n",
                self.tr("عدد الأشخاص وحده", "The number of people alone")
            );
        }
        if let Some((column, at)) = crate::more::moments(self.data, self.request)? {
            let about = &self.data.summary.columns[column];
            let last = self.data.columns[column].labels.len();
            let seconds = (1..=last).map(|code| {
                let of_code = at.get(&(code as f64).to_bits());
                of_code.map_or("NA".to_string(), i64::to_string)
            });
            out += &format!(
                "# {}\ndata${key} <- {}[data${key}]\n",
                self.tr(
                    "لحظة كل تاريخ مكتوب، بالثواني منذ 1970",
                    "The moment of each written date, in seconds since 1970"
                ),
                vector(seconds),
                key = about.key
            );
        }
        Ok(self.mended(used) + &out)
    }

    /// The answers that the person mended, in the columns that the script reads.
    fn mended(&self, used: &BTreeSet<usize>) -> String {
        let mut out = String::new();
        let mut put = |name: &str, texts: Vec<String>, answer: String| {
            if texts.is_empty() {
                return;
            }
            if out.is_empty() {
                let what = self.tr(
                    "إجابات صحّحتَها أو جمعتَها في البرنامج، وملفك كما هو",
                    "Answers you mended or put together in the app; your file stays as it is",
                );
                out += &format!("# {what}\n");
            }
            let cells = format!("file[[{}]]", text(name));
            out += &format!(
                "{cells}[{cells} %in% {}] <- {answer}\n",
                vector(texts.into_iter())
            );
        };
        // The words of the numbers in an SPSS file, as they are after each decision.
        let mut labels = BTreeMap::new();
        for m in &self.ask.preparation.mends {
            let Some(i) = (self.base.index_of(m.column())).filter(|i| used.contains(i)) else {
                continue;
            };
            let name = &self.names[i];
            match m {
                Mend::Same { texts, to, .. }
                    if self.raw.summary.columns[i].kind == ColumnKind::Numeric =>
                {
                    let words = labels
                        .entry(i)
                        .or_insert_with(|| self.raw.columns[i].labels.clone());
                    let Some((codes, stays)) = codes_of(words, texts, to) else {
                        continue;
                    };
                    words.retain(|code, _| !codes.contains(code));
                    words.insert(stays, to.clone());
                    let others = codes.iter().filter(|c| **c != stays);
                    put(
                        name,
                        others.map(|c| c.to_string()).collect(),
                        stays.to_string(),
                    );
                }
                // The script goes on with the numbers. A group that is made later is found by these names.
                Mend::Names { answers, .. } => {
                    let words = labels
                        .entry(i)
                        .or_insert_with(|| self.raw.columns[i].labels.clone());
                    let named = answers
                        .iter()
                        .filter_map(|a| Some((a.value? as i64, a.text.trim())));
                    words.extend(named.map(|(code, text)| (code, text.to_string())));
                }
                Mend::Same { texts, to, .. } => {
                    let others = texts.iter().filter(|t| *t != to);
                    put(name, others.map(|t| text(t)).collect(), text(to));
                }
                Mend::Numbers { answers, .. } => {
                    let none = answers.iter().filter(|a| a.value.is_none());
                    put(name, none.map(|a| text(&a.text)).collect(), "NA".into());
                    for a in answers {
                        if let Some(v) = a.value {
                            put(name, vec![text(&a.text)], text(&number(v)));
                        }
                    }
                }
            }
        }
        out
    }

    fn base_index(&self, key: &str) -> CoreResult<usize> {
        self.base
            .index_of(key)
            .ok_or_else(|| CoreError::data("unknown_column", ""))
    }

    /// Adds the lines that make one column, after those it is made from.
    fn column(&self, key: &str, state: &mut Steps) -> CoreResult<()> {
        if !state.done.insert(key.to_string()) {
            return Ok(());
        }
        let i = (self.people.index_of(key)).ok_or_else(|| CoreError::data("unknown_column", ""))?;
        let about = &self.people.summary.columns[i];
        let note = comment(&about.name);
        match &about.origin {
            None => {
                let place = self.base_index(key)?;
                let cells = self.cells_of(place, state.used);
                if about.kind == ColumnKind::Text {
                    let levels = self.base.columns[place].labels.values().map(|t| text(t));
                    state.out +=
                        &format!("data${key} <- match({cells}, {}){note}\n", vector(levels));
                } else {
                    state.out += &format!("data${key} <- {cells}{note}\n");
                    let codes: Vec<f64> = (self.ask.preparation.missing.iter())
                        .filter(|m| m.column == key)
                        .map(|m| m.value)
                        .collect();
                    if !codes.is_empty() {
                        let what = self.tr("بدون إجابة", "No answer");
                        state.out += &format!(
                            "data${key}[data${key} %in% {}] <- NA  # {what}\n",
                            numbers(codes)
                        );
                    }
                }
            }
            Some(Origin::Coded { from, answers }) => {
                let place = self.base_index(from)?;
                let cells = self.cells_of(place, state.used);
                let known = state.scales.iter().position(|s| s == answers);
                let scale = known.unwrap_or_else(|| {
                    state.scales.push(answers.clone());
                    let pairs = answers.iter().map(|a| {
                        let value = a.value.map_or("NA".to_string(), |v| v.to_string());
                        format!("{} = {value}", text(&a.text))
                    });
                    state.out += &format!(
                        "# {}\nscale{} <- {}\n",
                        self.tr(
                            "الدرجة المعطاة لكل إجابة",
                            "The number given to each answer"
                        ),
                        state.scales.len(),
                        vector(pairs)
                    );
                    state.scales.len() - 1
                });
                state.out += &format!("data${key} <- unname(scale{}[{cells}]){note}\n", scale + 1);
            }
            Some(Origin::Reversed { from, min, max }) => {
                self.column(from, state)?;
                state.out += &format!("data${key} <- {} - data${from}{note}\n", min + max);
            }
            Some(Origin::Score {
                items,
                min_answered,
                ..
            }) => {
                for item in items {
                    self.column(item, state)?;
                }
                if !std::mem::replace(&mut state.averages, true) {
                    state.out += &format!(
                        "# {}\naverage_of <- function(items, at_least) {{\n  answered <- rowSums(!is.na(items))\n  ifelse(answered >= at_least, rowMeans(items, na.rm = TRUE), NA)\n}}\n",
                        self.tr(
                            "متوسط أسئلة المحور لمن أجاب عن عدد كافٍ منها",
                            "The mean of an axis, for people who answered enough of its questions"
                        )
                    );
                }
                let needed = ((min_answered * items.len() as f64 - 1e-9).ceil()).max(1.0);
                let keys = vector(items.iter().map(|k| text(k)));
                state.out +=
                    &format!("data${key} <- average_of(data[{keys}], at_least = {needed}){note}\n");
            }
            Some(Origin::Theme { from, second, .. }) => {
                let code = key.rsplit('x').next().and_then(|id| id.parse().ok());
                let set = (self.ask.preparation.themes.iter()).find(|s| s.column == *from);
                let (Some(code), Some(set)) = (code, set) else {
                    return Err(CoreError::data("unknown_column", ""));
                };
                let [read, mentioned] = words_of(self.base, set, *second, code)?;
                let place = self.base_index(from)?;
                let cells = self.cells_of(place, state.used);
                let reader = format!("read_{}", key.rsplit_once('x').map_or(key, |k| k.0));
                if state.done.insert(reader.clone()) {
                    let what = self.tr(
                        "الإجابات المكتوبة التي قُرئت",
                        "The written answers that were read",
                    );
                    let words = vector(read.iter().map(|t| text(t)));
                    state.out += &format!("# {what}\n{reader} <- {words}\n");
                }
                let what = self.tr("1 = ذُكر، 0 = لم يُذكر", "1 = mentioned, 0 = not mentioned");
                let words = vector(mentioned.iter().map(|t| text(t)));
                state.out += &format!(
                    "data${key} <- ifelse({cells} %in% {reader}, as.numeric({cells} %in% {words}), NA){note}  # {what}\n"
                );
            }
            // Made by joining, so never a column of one person.
            Some(Origin::Pair { .. } | Origin::Difference { .. }) => {
                return Err(CoreError::data("unknown_column", ""));
            }
        }
        Ok(())
    }

    /// Two people of a unit in one row.
    fn join(
        &self,
        joined: &crate::join::Join,
        needed: &[String],
        state: &mut Steps,
    ) -> CoreResult<()> {
        // `V3a` is `V3` of the first person.
        let own = |key: &str| {
            if self.people.index_of(key).is_some() {
                key.to_string()
            } else {
                key.trim_end_matches(['a', 'b', 'd', 'g']).to_string()
            }
        };
        for key in needed {
            self.column(&own(key), state)?;
        }
        let mut cells = |key: &str| -> CoreResult<String> {
            let i = self.base_index(key)?;
            if self.base.summary.columns[i].kind == ColumnKind::Text {
                return Ok(self.cells_of(i, state.used));
            }
            self.column(key, state)?;
            Ok(format!("data${key}"))
        };
        let unit = cells(&joined.unit)?;
        cells(&joined.role)?;
        let role = self.base_index(&joined.role)?;
        let is_first = self.has_answer(role, &joined.first, state.used);
        let is_second = self.has_answer(role, &joined.second, state.used);
        state.out += &format!(
            "# {}\nunit <- {unit}\nis_first <- !is.na(unit) & {is_first}\nis_second <- !is.na(unit) & {is_second}\n\
             once <- function(rows) rows[!duplicated(unit[rows]) & !duplicated(unit[rows], fromLast = TRUE)]\n\
             first_rows <- once(which(is_first))\n\
             second_rows <- once(which(is_second))\n\
             first_rows <- first_rows[unit[first_rows] %in% unit[second_rows]]\n\
             second_rows <- second_rows[match(unit[first_rows], unit[second_rows])]\n\
             in_order <- order(pmin(first_rows, second_rows))\n\
             first <- data[first_rows[in_order], , drop = FALSE]\n\
             second <- data[second_rows[in_order], , drop = FALSE]\n\
             data <- data.frame(row.names = seq_len(nrow(first)))\n",
            self.tr(
                "شخصان من نفس الوحدة في صف واحد: نأخذ من له واحد من كل نوع فقط",
                "Two people of a unit in one row: only units with exactly one of each"
            )
        );
        for key in needed {
            let i =
                (self.data.index_of(key)).ok_or_else(|| CoreError::data("unknown_column", ""))?;
            let about = &self.data.summary.columns[i];
            let from = own(key);
            let value = match &about.origin {
                Some(Origin::Pair { .. }) => format!("(first${from} + second${from}) / 2"),
                Some(Origin::Difference { absolute, .. }) if *absolute => {
                    format!("abs(first${from} - second${from})")
                }
                Some(Origin::Difference { .. }) => format!("first${from} - second${from}"),
                _ if *key != from && key.ends_with('b') => format!("second${from}"),
                _ => format!("first${from}"),
            };
            state.out += &format!("data${key} <- {value}{}\n", comment(&about.name));
        }
        Ok(())
    }

    /// The codes of a column that take part, with their words.
    fn answers(&self, key: &str) -> CoreResult<(usize, Vec<f64>)> {
        let i = (self.data.index_of(key)).ok_or_else(|| CoreError::data("unknown_column", ""))?;
        let mut codes: Vec<f64> = (self.data.columns[i].values.iter().flatten().copied())
            .filter(|v| !is_left_out(self.data, self.request, i, *v))
            .collect();
        codes.sort_by(f64::total_cmp);
        codes.dedup();
        Ok((i, codes))
    }

    fn factor(&self, key: &str, codes: &[f64]) -> CoreResult<String> {
        let (i, _) = self.answers(key)?;
        let words = unique(codes.iter().map(|c| self.data.value_text(i, *c)));
        Ok(format!(
            "factor(data${key}, levels = {}, labels = {})",
            numbers(codes.iter().copied()),
            vector(words.iter().map(|w| text(w)))
        ))
    }

    fn option(&self, name: &str) -> &[String] {
        self.options.get(name).map_or(&[], Vec::as_slice)
    }

    fn name_of(&self, key: &str) -> String {
        (self.data.index_of(key)).map_or_else(String::new, |i| self.data.result_name(i).into())
    }

    fn is_category(&self, key: &str) -> bool {
        self.request.categories.iter().any(|k| k == key)
            || self
                .data
                .index_of(key)
                .is_some_and(|i| self.data.summary.columns[i].kind == ColumnKind::Text)
    }

    /// `variable <- data$V3`, or its groups with their words.
    fn single(&self, variable: &str, key: &str, category: bool) -> CoreResult<String> {
        let note = comment(&self.name_of(key));
        let value = if category {
            self.factor(key, &self.answers(key)?.1)?
        } else {
            format!("data${key}")
        };
        Ok(if value.contains('\n') {
            format!("{}\n{variable} <- {value}\n", note.trim_start())
        } else {
            format!("{variable} <- {value}{note}\n")
        })
    }

    /// Several columns as one table with the names of the file.
    fn table(&self, variable: &str, keys: &[String], category: Option<bool>) -> CoreResult<String> {
        if keys.is_empty() {
            return Ok(format!(
                "{variable} <- data.frame(row.names = seq_len(nrow(data)))\n"
            ));
        }
        let mut out = format!(
            "{variable} <- data[{}]\n",
            vector(keys.iter().map(|k| text(k)))
        );
        for key in keys {
            if category.unwrap_or_else(|| self.is_category(key)) {
                let groups = self.factor(key, &self.answers(key)?.1)?;
                out += &format!("{variable}${key} <- {groups}\n");
            }
        }
        let names = unique(keys.iter().map(|k| self.name_of(k)));
        out += &format!(
            "names({variable}) <- {}\n",
            vector(names.iter().map(|n| text(n)))
        );
        Ok(out)
    }

    /// The script that was written to be read, if there is one for this analysis.
    fn readable(&self) -> CoreResult<Option<String>> {
        let has = |id: &str| self.result.tables.iter().any(|t| t.id == id);
        let outcome = self.option("outcome").first().cloned().unwrap_or_default();
        let group = self.option("group").first().cloned().unwrap_or_default();
        let flag =
            |name: &str, on: bool| format!("{name} <- {}\n", if on { "TRUE" } else { "FALSE" });
        let two = |many: bool, a: &'static str, b: &'static str| if many { b } else { a };
        let (columns, name) = match self.mode.as_str() {
            // Counting ideas in written answers has only the app's own steps.
            "descriptives" if has("theme_counts") => return Ok(None),
            "descriptives" => (
                self.table("amounts", self.option("numeric"), Some(false))?
                    + &self.table("categories", self.option("categorical"), Some(true))?
                    + &flag("with_shape", !self.option("shape").is_empty()),
                "descriptives.R",
            ),
            "compare_groups" => {
                let many = !has("t_test");
                let mut columns = self.single("outcome", &outcome, false)?
                    + &self.single("group", &group, true)?;
                if many {
                    columns += &flag("with_scheffe", has("scheffe"));
                }
                (columns, two(many, "compare_two.R", "compare_many.R"))
            }
            "compare_ranks" => (
                self.single("outcome", &outcome, false)? + &self.single("group", &group, true)?,
                two(
                    !has("mann_whitney"),
                    "compare_ranks_two.R",
                    "compare_ranks_many.R",
                ),
            ),
            "repeated" => (
                self.table("variables", self.option("variables"), Some(false))?,
                two(!has("paired_test"), "repeated_two.R", "repeated_many.R"),
            ),
            "repeated_ranks" => (
                self.table("variables", self.option("variables"), Some(false))?,
                two(
                    !has("wilcoxon"),
                    "repeated_ranks_two.R",
                    "repeated_ranks_many.R",
                ),
            ),
            "association" => (
                self.single("first", &outcome, true)? + &self.single("second", &group, true)?,
                "association.R",
            ),
            "mcnemar" => {
                let codes = |name: &str| -> Vec<f64> {
                    (self.option(name).iter())
                        .filter_map(|v| v.parse().ok())
                        .collect()
                };
                (
                    format!(
                        "first <- {}{}\nsecond <- {}{}\n",
                        self.factor(&outcome, &codes("first_codes"))?,
                        comment(&self.name_of(&outcome)),
                        self.factor(&group, &codes("second_codes"))?,
                        comment(&self.name_of(&group)),
                    ),
                    "mcnemar.R",
                )
            }
            "correlation" => (
                self.table("variables", self.option("variables"), Some(false))?
                    + &format!("method <- {}\n", text(&self.option("method").join("")))
                    + &flag("same_people", !self.option("rows").is_empty()),
                "correlation.R",
            ),
            "regression" => (
                self.single("outcome", &outcome, false)?
                    + &self.table("predictors", self.option("predictors"), None)?
                    + &flag("robust", !self.option("errors").is_empty())
                    + &if self.option("fill_means").is_empty() {
                        String::new()
                    } else {
                        self.expand(
                            template("fill_means.part").unwrap_or_default(),
                            &mut BTreeSet::new(),
                        )?
                    },
                "regression.R",
            ),
            "reliability" => (
                self.table("variables", self.option("variables"), Some(false))?,
                "reliability.R",
            ),
            "item_table" => (
                self.axes()?
                    + &format!(
                        "levels_wanted <- {}\n",
                        self.option("levels").first().map_or("NA", String::as_str)
                    ),
                "item_table.R",
            ),
            // Where a moderator changes the routes, the script carries the functions of the app.
            "mediation" if !self.option("moderator").is_empty() => return Ok(None),
            "mediation" | "moderation" => {
                let mediation = self.mode == "mediation";
                let focal = &self.option("focal")[0];
                let mut columns = self.single("outcome", &outcome, false)?
                    + &self.single("focal", focal, self.is_category(focal))?;
                if mediation {
                    columns += &self.table("mediators", self.option("mediators"), Some(false))?;
                } else {
                    let moderator = &self.option("moderator")[0];
                    columns += &self.single("moderator", moderator, self.is_category(moderator))?;
                    columns += &format!("moderator_name <- {}\n", text(&self.name_of(moderator)));
                }
                columns += &self.table("covariates", self.option("covariates"), None)?;
                columns += &format!(
                    "outcome_name <- {}\nfocal_name <- {}\n",
                    text(&self.name_of(&outcome)),
                    text(&self.name_of(focal))
                );
                if mediation {
                    let several = self.option("mediators").len() > 1;
                    columns += &flag("serial", !self.option("order").is_empty() && several);
                    columns += &flag("with_contrasts", !self.option("contrasts").is_empty());
                    columns += &format!(
                        "samples_wanted <- {}\n",
                        (self.option("samples").first()).map_or("5000", String::as_str)
                    );
                    columns += &format!(
                        "start <- {}\n",
                        (self.option("seed").first()).map_or("20251225", String::as_str)
                    );
                    columns += &flag("corrected", !self.option("corrected").is_empty());
                } else {
                    columns += &flag("around_mean", !self.option("around_mean").is_empty());
                }
                columns += &flag("robust", !self.option("errors").is_empty());
                (columns, two(!mediation, "mediation.R", "moderation.R"))
            }
            _ => return Ok(None),
        };
        let heading = self.tr("أعمدة هذا التحليل", "The columns of this analysis");
        let mut given = BTreeSet::from(["SIDES", "ENDS", "LEVEL"].map(String::from));
        let analysis = self.expand(template(name).unwrap_or_default(), &mut given)?;
        let certainty = self.certainty(&words(&analysis));
        Ok(Some(format!(
            "# {heading}\n{columns}{certainty}\n{}\n{analysis}",
            self.section(self.tr("التحليل", "The analysis"))
        )))
    }

    /// How sure the intervals are and to how many sides the tests look, as far as the script asks for it.
    fn certainty(&self, used: &[&str]) -> String {
        let one = !self.option("one_sided").is_empty();
        let level = self.option("ci_level").first().map(String::as_str);
        let (ends, share) = match (level, one) {
            (Some("0.9"), false) => ("0.05, 0.95", "0.9"),
            (Some("0.9"), true) => ("0.1, 0.9", "0.8"),
            (Some(_), false) => ("0.005, 0.995", "0.99"),
            (Some(_), true) => ("0.01, 0.99", "0.98"),
            (None, false) => ("0.025, 0.975", "0.95"),
            (None, true) => ("0.05, 0.95", "0.9"),
        };
        let mut out = String::new();
        if used.contains(&"SIDES") {
            let what = self.tr(
                "الاختبار من طرفين (2) أو من طرف واحد (1)",
                "Tests to both sides (2) or to one side (1)",
            );
            out += &format!("# {what}\nSIDES <- {}\n", if one { 1 } else { 2 });
        }
        let intervals = self.tr("مستوى فترات الثقة", "How sure the intervals are");
        for (name, value) in [("ENDS", format!("c({ends})")), ("LEVEL", share.to_string())] {
            if used.contains(&name) {
                out += &format!("# {intervals}\n{name} <- {value}\n");
            }
        }
        out
    }

    /// The axes of an item table: their items as they enter the score, and the score.
    fn axes(&self) -> CoreResult<String> {
        let mut out = String::from("axes <- list()\n");
        for (place, key) in self.option("axes").iter().enumerate() {
            let (items, min, max) = axis(self.data, key)?;
            let total = is_total(self.data, key);
            let mut fields = format!(
                "name = {}, low = {min}, high = {max}, total = {}, score = data${key}",
                text(&self.name_of(key)),
                if total { "TRUE" } else { "FALSE" },
            );
            if !total {
                out += &self.table("items", items, Some(false))?;
                let reversed = (items.iter()).map(|k| {
                    if is_reversed(self.data, k) {
                        "TRUE"
                    } else {
                        "FALSE"
                    }
                    .to_string()
                });
                fields += &format!(", items = items, reversed = {}", vector(reversed));
            }
            out += &format!("axes[[{}]] <- list({fields})\n", place + 1);
        }
        Ok(out)
    }

    /// Reads parts and helper functions into a template and keeps one language.
    fn expand(&self, source: &str, given: &mut BTreeSet<String>) -> CoreResult<String> {
        let mut out = String::new();
        for line in source.lines() {
            let start = line.trim_start();
            let indent = &line[..line.len() - start.len()];
            let block = if let Some(name) = start.strip_prefix("#include ") {
                self.expand(template(name.trim()).unwrap_or_default(), given)?
            } else if let Some(name) = start.strip_prefix("#use ") {
                Engine::read().with_helpers(name.trim(), given)?
            } else {
                out += &pick_language(line, self.ask.locale == "ar");
                out.push('\n');
                continue;
            };
            for line in block.lines() {
                if !line.is_empty() {
                    out += indent;
                }
                out += line;
                out.push('\n');
            }
        }
        Ok(out)
    }

    /// The app's own functions, with a table for each part of what they put out.
    fn engine(&self) -> CoreResult<String> {
        let engine = Engine::read();
        let main = engine
            .main(&self.mode)
            .ok_or_else(|| CoreError::InvalidArgument(format!("No function for {}", self.mode)))?;
        let mut out = format!(
            "# {}\n",
            self.tr("اختياراتك في هذا التحليل", "Your choices for this analysis")
        );
        if self.mode == "sem_everyone" {
            out += &format!(
                "# {}\n",
                self.tr(
                    "كل من أجاب عن فقرة واحدة على الأقل من النموذج داخل الحساب (FIML)، ولا يُستبعد أحد بسبب إجابة ناقصة",
                    "Everybody who answered at least one item of the model counts (FIML): nobody is left out for a missing answer"
                )
            );
        }
        out += &format!("mode <- {}\nopts <- list()\n", text(&self.mode));
        for (name, values) in &self.options {
            out += &format!(
                "opts[[{}]] <- {}\n",
                text(name),
                vector(values.iter().map(|v| text(v)))
            );
        }
        out += &format!(
            "# {}\nnamed <- {}\n",
            self.tr(
                "معنى كل رمز يظهر في النتائج",
                "What each code in the results stands for"
            ),
            vector(
                self.labels()
                    .iter()
                    .map(|(k, v)| format!("{} = {}", text(k), text(v)))
            )
        );
        out += &format!(
            "\n{}\n# {}\nfail <- function(code, ref = \"\") stop(code, \" \", ref)\n",
            self.section(self.tr("التحليل", "The analysis")),
            self.tr(
                "هذه دوال البرنامج نفسها، كما هي",
                "These are the app's own functions, as they are"
            )
        );
        let mut given = BTreeSet::from(["fail", "mode", "opts"].map(String::from));
        out += &engine.with_helpers(&main, &mut given)?;
        out += &format!(
            "\n{main}(data)\n\n# {}\n",
            self.tr("نعرض النتائج في جداول", "Show the results as tables")
        );
        out += ENGINE_TABLES;
        Ok(out)
    }

    /// Every code in the result that stands for a name in the data.
    fn labels(&self) -> BTreeMap<String, String> {
        let mut out = BTreeMap::new();
        if self.request.analysis == AnalysisKind::AnswerSigns {
            // The script counts the people it was given; the app shows their rows in the file.
            for (place, number) in self.data.row_numbers.iter().enumerate() {
                out.insert(format!("row{}", place + 1), format!("row {number}"));
            }
        }
        for table in &self.result.tables {
            let rows = table.rows.iter().map(|r| &r.label);
            for label in rows.chain(&table.columns).chain(&table.subject) {
                let parts: Vec<&str> = (label.key.split('|'))
                    .map(|p| p.strip_prefix('~').unwrap_or(p))
                    .filter(|p| is_reference(p))
                    .collect();
                if parts.len() == label.names.len() {
                    out.extend(
                        (parts.into_iter().map(String::from)).zip(label.names.iter().cloned()),
                    );
                }
            }
        }
        out
    }

    fn section(&self, title: &str) -> String {
        format!("# ---- {title} ----")
    }

    /// The app's numbers, each with its table, row and column.
    fn numbers(&self) -> String {
        let mut out = String::new();
        let mut seen: BTreeMap<&str, usize> = BTreeMap::new();
        let private = self.ask.answers == Some(false);
        for table in &self.result.tables {
            if table.id == DOTS || private && ROW_TABLES.contains(&table.id.as_str()) {
                continue;
            }
            let id = if table.subject.is_some() {
                let place = seen.entry(&table.id).or_default();
                *place += 1;
                format!("{}:{place}", table.id)
            } else {
                table.id.clone()
            };
            // Names from the data can repeat a word of the app, so such a table goes by position.
            let by_place = table.columns.iter().any(|c| is_reference(&c.key));
            for (r, row) in table.rows.iter().enumerate() {
                for (c, cell) in row.cells.iter().enumerate() {
                    let Some(v) = cell else { continue };
                    let column = if by_place {
                        (c + 1).to_string()
                    } else {
                        table.columns[c].key.clone()
                    };
                    out += &format!("{id},{},{column},{}\n", r + 1, number(*v));
                }
            }
        }
        out
    }

    fn whole(&self, analysis: &str) -> String {
        let arabic = self.ask.locale == "ar";
        // A file can be named after a person, and its contents say more surely which one it is.
        let file = match self.ask.answers {
            None => comment(&self.result.file_name),
            Some(_) => format!("SHA-256 {}", self.result.file_sha256),
        };
        let file = file.trim_start_matches([' ', '#']);
        let intro = [
            self.tr(
                "هذا الملف يعيد تحليلًا واحدًا من برنامج Thesis Studio على R وحده، بدون البرنامج.",
                "This file repeats one analysis of Thesis Studio with R alone, without the app.",
            ),
            self.tr(
                "ضعه مع ملف البيانات في نفس المجلد، ثم شغّله كله. لا يحتاج أي مكتبة إضافية.",
                "Keep it in the same folder as its data file and run all of it. It needs no extra packages.",
            ),
            self.tr(
                "في آخره يقارن كل رقم بالرقم الذي أظهره البرنامج.",
                "At the end it compares every number with the one the app showed.",
            ),
        ];
        let start = pick_language(template("start.R").unwrap_or_default(), arabic);
        let finish = pick_language(template("finish.R").unwrap_or_default(), arabic);
        let mut out = String::new();
        for line in intro {
            out += &format!("# {line}\n");
        }
        out += &format!(
            "# {}: {file}\n# Thesis Studio {}, R {}\n\n{start}\n",
            self.tr("البيانات", "Data"),
            self.result.app_version,
            self.result.r_version
        );
        out += &format!(
            "{}\n# {}\n{}\nif (!file.exists(data_file)) data_file <- file.choose()\n",
            self.section(self.tr("البيانات", "The data")),
            self.tr(
                "لو لم يجد R الملف، يفتح لك نافذة لتختاره",
                "If R does not find the file, a window opens to choose it"
            ),
            read_from(DATA_NAME),
        );
        out += "file <- read.csv(data_file, colClasses = \"character\", na.strings = \"\", check.names = FALSE, encoding = \"UTF-8\")\n";
        out += &format!(
            "{}\n{}\n\n{}\napp <- read.csv(text = \"table,row,column,value\n{}\", colClasses = c(\"character\", \"integer\", \"character\", \"numeric\"))\n{finish}",
            self.prepared,
            analysis.trim_end(),
            self.section(self.tr("المقارنة بأرقام البرنامج", "The app's numbers")),
            self.numbers()
        );
        out
    }
}

/// What is known while the lines of the preparation are written.
struct Steps<'u> {
    out: String,
    used: &'u mut BTreeSet<usize>,
    done: BTreeSet<String>,
    scales: Vec<Vec<crate::prepare::CodedAnswer>>,
    averages: bool,
}

const ENGINE_TABLES: &str = r#"out <- as.data.frame(do.call(rbind, out))
names(out) <- c("table", "row", "col", "value")
out <- out[!startsWith(out$table, "_"), ]
in_words <- function(refs) {
  vapply(strsplit(refs, "|", fixed = TRUE), function(parts) {
    bare <- sub("^~", "", parts)
    known <- bare %in% names(named)
    paste0(ifelse(startsWith(parts, "~"), "~", ""), ifelse(known, named[bare], bare), collapse = " - ")
  }, "")
}
place <- list()
for (id in unique(out$table)) {
  part <- out[out$table == id, ]
  rows <- unique(part$row)
  columns <- unique(part$col)
  numbers <- matrix(NA_real_, length(rows), length(columns), dimnames = list(in_words(rows), in_words(columns)))
  numbers[cbind(match(part$row, rows), match(part$col, columns))] <- as.numeric(part$value)
  title <- id
  if (grepl(":", id, fixed = TRUE)) {
    kind <- sub(":.*", "", id)
    place[[kind]] <- sum(place[[kind]], 1)
    title <- paste0(kind, ": ", in_words(sub("^[^:]*:", "", id)))
    id <- paste(kind, place[[kind]], sep = ":")
  }
  result(id, title, numbers)
}
"#;

/// Keeps one side of every `<<عربي|English>>`.
pub fn pick_language(source: &str, arabic: bool) -> String {
    let mut out = String::new();
    let mut rest = source;
    while let Some(start) = rest.find("<<") {
        // Only a mark with both languages; R itself also writes `<<-`.
        let mark = rest[start + 2..]
            .find(">>")
            .and_then(|end| rest[start + 2..start + 2 + end].split_once('|'))
            .filter(|(ar, _)| !ar.contains('\n') && !ar.starts_with('-'));
        let Some((ar, en)) = mark else {
            out += &rest[..start + 2];
            rest = &rest[start + 2..];
            continue;
        };
        out += &rest[..start];
        out += if arabic { ar } else { en };
        rest = &rest[start + 2 + ar.len() + 1 + en.len() + 2..];
    }
    out + rest
}

/// The functions and constants of the app's own R files.
struct Engine {
    /// In the order R reads them: the name, and the text with the comment above it.
    parts: Vec<(String, String)>,
}

impl Engine {
    fn read() -> Self {
        let mut parts = vec![];
        for source in std::iter::once(SCRIPT).chain(PARTS.iter().map(|p| p.1)) {
            let mut above: Vec<&str> = vec![];
            let mut open = false;
            for line in source.lines() {
                let continues = line.starts_with([' ', '}', ')']);
                if line.is_empty() {
                    above.clear();
                    if open {
                        // Kept only if the function goes on after it.
                        above.push(line);
                    }
                } else if continues && open {
                    let (_, text): &mut (String, String) =
                        parts.last_mut().expect("something is open");
                    for blank in above.drain(..) {
                        *text += blank;
                        text.push('\n');
                    }
                    *text += line;
                    text.push('\n');
                } else if line.starts_with('#') {
                    if open {
                        above.clear();
                    }
                    open = false;
                    above.push(line);
                } else if let Some(name) = defined(line) {
                    above.push(line);
                    let own: Vec<&str> = above.drain(..).filter(|l| !l.is_empty()).collect();
                    parts.push((name.to_string(), own.join("\n") + "\n"));
                    open = true;
                } else {
                    above.clear();
                    open = false;
                }
            }
        }
        // What the app's script reads from its folder and its arguments has no place elsewhere.
        parts.retain(|(name, _)| !["args", "mode", "opts", "data"].contains(&name.as_str()));
        Self { parts }
    }

    /// The function that the app's script calls for a mode: `  regression = regression(data),`.
    fn main(&self, mode: &str) -> Option<String> {
        SCRIPT.lines().find_map(|line| {
            let call = line.trim().strip_prefix(mode)?.strip_prefix(" = ")?;
            call.trim_end_matches(',')
                .strip_suffix("(data)")
                .map(String::from)
        })
    }

    /// A function with everything it leans on that is not in `given` yet.
    fn with_helpers(&self, name: &str, given: &mut BTreeSet<String>) -> CoreResult<String> {
        if !self.parts.iter().any(|(n, _)| n == name) {
            return Err(CoreError::InvalidArgument(format!("No function {name}")));
        }
        let mut wanted = BTreeSet::from([name]);
        let mut open = vec![name];
        while let Some(next) = open.pop() {
            for (_, text) in self.parts.iter().filter(|(n, _)| n == next) {
                for word in words(text) {
                    if self.parts.iter().any(|(n, _)| n == word)
                        && !given.contains(word)
                        && wanted.insert(word)
                    {
                        open.push(word);
                    }
                }
            }
        }
        let mut out = String::new();
        for (name, text) in &self.parts {
            if wanted.contains(name.as_str()) && given.insert(name.clone()) {
                out += text;
            }
        }
        Ok(out)
    }
}

fn defined(line: &str) -> Option<&str> {
    let (name, _) = line.split_once(" <- ")?;
    name.chars()
        .all(|c| c.is_ascii_alphanumeric() || "._".contains(c))
        .then_some(name)
}

/// The names in a piece of R code, without its comments and texts.
fn words(source: &str) -> Vec<&str> {
    let mut out = vec![];
    for line in source.lines().filter(|l| !l.trim_start().starts_with('#')) {
        for (i, part) in line.split('"').enumerate() {
            if i % 2 == 0 {
                out.extend(part.split(|c: char| !(c.is_ascii_alphanumeric() || "._".contains(c))));
            }
        }
    }
    out
}
