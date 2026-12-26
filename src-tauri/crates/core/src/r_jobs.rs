//! The person's own R scripts, and the R libraries those scripts need. Both run in a separate R
//! process, one at a time, for as long as they need. Menu analyses are in `data_analysis` and
//! share nothing with these but the code that starts R.

use crate::data_analysis::{WorkDir, SCRIPT_PREFIX};
use crate::dataset::{extension, ColumnKind, Dataset};
use crate::error::{CoreError, CoreResult};
use crate::runner::{spawn_rscript_with, terminate_verified_process_group};
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const SCRIPT_RUNNER: &str = include_str!("../../../resources/r_bridge/run_user_script.R");
const LIBRARY_MANAGER: &str = include_str!("../../../resources/r_bridge/manage_libraries.R");
/// Where R itself downloads libraries from.
pub const CRAN: &str = "https://cloud.r-project.org";

const MAX_SCRIPT_BYTES: u64 = 1024 * 1024;
const MAX_LOG_BYTES: u64 = 20 * 1024 * 1024;
const MAX_TEXT_CHARS: usize = 60_000;
const MAX_BLOCKS: usize = 300;
const MAX_PLOTS: usize = 40;
const MAX_PLOT_BYTES: u64 = 5 * 1024 * 1024;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum JobKind {
    Script,
    Libraries,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LibraryAction {
    Install,
    Update,
}

/// One piece of a script's output, in the order R produced it.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(
    tag = "type",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum Block {
    Text {
        text: String,
        /// Characters left out of the middle of a very long text.
        left_out: usize,
    },
    Table {
        headers: Vec<String>,
        rows: Vec<Vec<String>>,
        total_rows: usize,
        total_columns: usize,
    },
    Plot {
        file: String,
        /// PNG, base64.
        image: String,
    },
    Error {
        line: Option<usize>,
        /// A library that is not installed, when that is the reason.
        missing_library: Option<String>,
        text: String,
    },
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ScriptStatus {
    Finished,
    Error,
    Stopped,
    TooMuchOutput,
    /// R itself ended without finishing the script.
    Crashed,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptResult {
    pub status: ScriptStatus,
    pub blocks: Vec<Block>,
    /// Output beyond the limits was not included.
    pub shortened: bool,
    /// Files that the script wrote to its own folder.
    pub files: Vec<String>,
    pub script_sha256: String,
    pub file_name: Option<String>,
    pub sheet: Option<String>,
    pub file_sha256: Option<String>,
    pub r_version: String,
    /// `name version` of every library the script used.
    pub libraries: Vec<String>,
    pub ran_at: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct LibraryChange {
    pub name: String,
    pub version: String,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryResult {
    pub installed: Vec<LibraryChange>,
    pub failed: Vec<String>,
    /// Names that CRAN does not have.
    pub unknown: Vec<String>,
    pub stopped: bool,
    /// The end of what R said, when something failed.
    pub log: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", content = "value", rename_all = "snake_case")]
pub enum Outcome {
    Script(ScriptResult),
    Libraries(LibraryResult),
    /// The same `data_error|code|detail` text that a failed command returns.
    Failed(String),
}

/// What the screen sees of the current or last job.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobView {
    pub id: String,
    pub kind: JobKind,
    pub seconds: u64,
    /// The last lines of a running job.
    pub output: String,
    /// `None` while it runs.
    pub outcome: Option<Outcome>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Library {
    pub name: String,
    pub version: String,
    /// In the app's own folder for libraries, where the person put it.
    pub own: bool,
    /// Part of the R that came with the app.
    pub with_app: bool,
}

pub(crate) struct Job {
    id: String,
    kind: JobKind,
    token: String,
    started: Instant,
    stop: AtomicBool,
    /// `None` for the person's own scripts, which may run for hours.
    limit: Option<Duration>,
    /// Kept until the next job, so that plots and files can still be saved.
    pub(crate) work: WorkDir,
    outcome: Mutex<Option<Outcome>>,
}

impl Job {
    pub(crate) fn new(kind: JobKind, limit: Option<Duration>) -> CoreResult<Self> {
        Ok(Self {
            id: uuid::Uuid::new_v4().to_string(),
            kind,
            token: uuid::Uuid::new_v4().simple().to_string(),
            started: Instant::now(),
            stop: AtomicBool::new(false),
            limit,
            work: WorkDir::new(SCRIPT_PREFIX)?,
            outcome: Mutex::new(None),
        })
    }
}

/// Holds at most one running job, and the result of the last one.
#[derive(Default)]
pub struct RJobs(Mutex<Option<Arc<Job>>>);

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

/// `4.6` out of `Rscript (R) version 4.6.2 (2026-10-31)`. Libraries built for one such version
/// do not work in another.
pub fn library_folder_name(version: &str) -> Option<String> {
    let number = version
        .split_whitespace()
        .find(|w| w.starts_with(|c: char| c.is_ascii_digit()) && w.contains('.'))?;
    let mut parts = number.split('.');
    Some(format!("{}.{}", parts.next()?, parts.next()?))
}

/// The libraries in the app's own folder.
pub fn own_libraries(folder: &Path) -> Vec<Library> {
    let Ok(entries) = fs::read_dir(folder) else {
        return vec![];
    };
    let mut found: Vec<Library> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            let description = fs::read(e.path().join("DESCRIPTION")).ok()?;
            let version = String::from_utf8_lossy(&description)
                .lines()
                .find_map(|l| l.strip_prefix("Version:"))?
                .trim()
                .to_string();
            (!name.starts_with("00LOCK")).then_some(Library {
                name,
                version,
                own: true,
                with_app: false,
            })
        })
        .collect();
    found.sort_by_key(|l| l.name.to_lowercase());
    found
}

pub(crate) fn is_library_name(name: &str) -> bool {
    name.len() >= 2
        && name.len() <= 100
        && name.starts_with(|c: char| c.is_ascii_alphabetic())
        && name.ends_with(|c: char| c.is_ascii_alphanumeric())
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '.')
}

/// Reads an `.R` file that the person chose.
pub fn read_script(path: &Path) -> CoreResult<String> {
    if !matches!(extension(path).as_str(), "r" | "txt") {
        return Err(CoreError::data("not_a_script", ""));
    }
    let meta = fs::metadata(path).map_err(|_| CoreError::data("file_not_found", ""))?;
    if meta.len() > MAX_SCRIPT_BYTES {
        return Err(CoreError::data("script_too_large", ""));
    }
    let bytes = fs::read(path).map_err(|_| CoreError::data("file_not_found", ""))?;
    // R on an older Arabic Windows saves scripts as Windows-1256.
    let text = match encoding_rs::Encoding::for_bom(&bytes) {
        Some((encoding, _)) => encoding.decode(&bytes).0.into_owned(),
        None => match String::from_utf8(bytes) {
            Ok(s) => s,
            Err(e) => encoding_rs::WINDOWS_1256
                .decode(e.as_bytes())
                .0
                .into_owned(),
        },
    };
    Ok(text.replace("\r\n", "\n"))
}

pub fn write_script(path: &Path, code: &str) -> CoreResult<()> {
    if extension(path) != "r" {
        return Err(CoreError::InvalidArgument(
            "The script name must end in .R".into(),
        ));
    }
    crate::output_file::replace(path, code.as_bytes())
        .map_err(|e| CoreError::data("script_not_saved", e.to_string()))
}

impl RJobs {
    fn begin(&self, kind: JobKind) -> CoreResult<Arc<Job>> {
        let mut current = lock(&self.0);
        if current.as_ref().is_some_and(|j| lock(&j.outcome).is_none()) {
            return Err(CoreError::data("r_busy", ""));
        }
        let job = Arc::new(Job::new(kind, None)?);
        *current = Some(job.clone());
        Ok(job)
    }

    fn spawn(
        &self,
        kind: JobKind,
        run: impl FnOnce(&Job) -> CoreResult<Outcome> + Send + 'static,
    ) -> CoreResult<()> {
        let job = self.begin(kind)?;
        std::thread::spawn(move || {
            // A panic must not leave the app busy for ever.
            let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| run(&job)))
                .unwrap_or_else(|_| Err(CoreError::data("r_failed", "")))
                .unwrap_or_else(|e| Outcome::Failed(e.to_string()));
            *lock(&job.outcome) = Some(outcome);
        });
        Ok(())
    }

    /// Starts a script on the open file, or without one.
    pub fn start_script(
        &self,
        code: String,
        data: Option<Arc<Dataset>>,
        rscript: PathBuf,
        library: PathBuf,
    ) -> CoreResult<()> {
        if code.trim().is_empty() {
            return Err(CoreError::data("empty_script", ""));
        }
        if code.len() as u64 > MAX_SCRIPT_BYTES {
            return Err(CoreError::data("script_too_large", ""));
        }
        self.spawn(JobKind::Script, move |job| {
            run_script(job, &code, data.as_deref(), &rscript, &library).map(Outcome::Script)
        })
    }

    /// Installs the named libraries, or updates the app's own ones and those of `names` that the
    /// person already has.
    pub fn start_libraries(
        &self,
        action: LibraryAction,
        names: Vec<String>,
        rscript: PathBuf,
        library: PathBuf,
        source: String,
    ) -> CoreResult<()> {
        if let Some(bad) = names.iter().find(|n| !is_library_name(n)) {
            return Err(CoreError::data("bad_library_name", bad));
        }
        if names.is_empty() {
            return Err(CoreError::data("bad_library_name", ""));
        }
        self.spawn(JobKind::Libraries, move |job| {
            manage_libraries(job, action, &names, &rscript, &library, &source)
                .map(Outcome::Libraries)
        })
    }

    pub fn view(&self) -> Option<JobView> {
        let job = lock(&self.0).clone()?;
        let outcome = lock(&job.outcome).clone();
        Some(JobView {
            id: job.id.clone(),
            kind: job.kind,
            seconds: job.started.elapsed().as_secs(),
            output: if outcome.is_none() {
                last_lines(&job.work.0.join("r.log"))
            } else {
                String::new()
            },
            outcome,
        })
    }

    /// Ends the running job, with every process it started. Returns once R is gone.
    pub fn stop(&self) {
        let Some(job) = lock(&self.0).clone() else {
            return;
        };
        job.stop.store(true, Ordering::Relaxed);
        let deadline = Instant::now() + Duration::from_secs(8);
        while lock(&job.outcome).is_none() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(20));
        }
    }

    /// Copies a plot or a file of the last script to a place the person chose.
    pub fn save_file(&self, name: &str, dest: &Path) -> CoreResult<()> {
        let gone = || CoreError::data("result_gone", "");
        let job = lock(&self.0).clone().ok_or_else(gone)?;
        let known = match &*lock(&job.outcome) {
            Some(Outcome::Script(r)) => {
                if r.files.iter().any(|f| f == name) {
                    Some("files")
                } else {
                    r.blocks
                        .iter()
                        .any(|b| matches!(b, Block::Plot { file, .. } if file == name))
                        .then_some("plots")
                }
            }
            _ => None,
        };
        let source = job.work.0.join(known.ok_or_else(gone)?).join(name);
        fs::read(source)
            .and_then(|bytes| crate::output_file::replace(dest, &bytes))
            .map_err(|e| CoreError::data("copy_failed", e.to_string()))
    }
}

/// The end of a log that is still being written, without the marker lines.
pub(crate) fn last_lines(log: &Path) -> String {
    const TAIL: u64 = 8 * 1024;
    let mut bytes = Vec::new();
    let read = fs::File::open(log).and_then(|mut f| {
        let size = f.metadata()?.len();
        f.seek(SeekFrom::Start(size.saturating_sub(TAIL)))?;
        f.take(TAIL).read_to_end(&mut bytes)
    });
    if read.is_err() {
        return String::new();
    }
    let text = String::from_utf8_lossy(&bytes);
    let lines: Vec<&str> = text.lines().filter(|l| !l.contains('\u{1}')).collect();
    lines[lines.len().saturating_sub(30)..].join("\n")
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Ending {
    Exited { success: bool },
    Stopped,
    TooMuchOutput,
}

/// Runs one of the app's own helper scripts and waits for it, for the person's stop, or for an
/// endless output.
pub(crate) fn run_r(
    job: &Job,
    rscript: &Path,
    helper: (&str, &str),
    args: &[String],
    library: &Path,
) -> CoreResult<Ending> {
    let dir = &job.work.0;
    fs::create_dir_all(library)?;
    // Names with Arabic letters reach R reliably in a file, but not as arguments on every Windows.
    fs::write(
        dir.join("library.txt"),
        format!("{}\n", library.display()).replace('\\', "/"),
    )?;
    fs::write(dir.join(helper.0), helper.1)?;
    let log = dir.join("r.log");
    let (mut child, start) =
        spawn_rscript_with(rscript, Path::new(helper.0), args, dir, &log, |cmd| {
            cmd.env("TMPDIR", dir);
            // Without a UTF-8 locale R prints Arabic letters as codes.
            #[cfg(unix)]
            {
                let utf8 = ["LC_ALL", "LC_CTYPE", "LANG"]
                    .iter()
                    .filter_map(|k| std::env::var(k).ok())
                    .find(|v| !v.is_empty())
                    .is_some_and(|v| v.to_lowercase().replace('-', "").contains("utf8"));
                if !utf8 {
                    cmd.env("LC_ALL", "C.UTF-8");
                }
            }
        })?;
    let mut ending = None;
    let mut asked_at = Instant::now();
    loop {
        if let Some(status) = child.try_wait()? {
            return Ok(ending.unwrap_or(Ending::Exited {
                success: status.success(),
            }));
        }
        if ending.is_none() {
            let too_long = job.limit.is_some_and(|l| job.started.elapsed() > l);
            if too_long || job.stop.load(Ordering::Relaxed) {
                ending = Some(Ending::Stopped);
            } else if fs::metadata(&log).is_ok_and(|m| m.len() > MAX_LOG_BYTES) {
                ending = Some(Ending::TooMuchOutput);
            }
            if ending.is_some() {
                asked_at = Instant::now();
                let ended = start
                    .is_some_and(|s| terminate_verified_process_group(child.id(), s, None).is_ok());
                if !ended {
                    let _ = child.kill();
                }
            }
        } else if asked_at.elapsed() > Duration::from_secs(3) {
            let _ = child.kill();
        }
        std::thread::sleep(Duration::from_millis(40));
    }
}

fn write_data(data: &Dataset, dir: &Path) -> CoreResult<()> {
    let summary = &data.summary;
    let mut writer = csv::Writer::from_path(dir.join("data.csv"))?;
    writer.write_record(summary.columns.iter().map(|c| &c.key))?;
    for row in 0..summary.rows {
        writer.write_record(data.columns.iter().map(|c| match c.values[row] {
            Some(v) => format!("{v}"),
            None => "NA".to_string(),
        }))?;
    }
    writer.flush()?;

    let mut columns = csv::Writer::from_path(dir.join("columns.csv"))?;
    let mut labels = csv::Writer::from_path(dir.join("labels.csv"))?;
    columns.write_record(["name", "kind", "description"])?;
    labels.write_record(["column", "code", "text"])?;
    for (i, (column, about)) in data.columns.iter().zip(&summary.columns).enumerate() {
        let kind = match about.kind {
            ColumnKind::Numeric => "numeric",
            ColumnKind::Text => "text",
        };
        // In a script `data$a1` is easier to write than a question.
        let code = (about.code.as_ref()).filter(|c| summary.columns.iter().all(|o| o.name != **c));
        let asked = code.map(|_| about.name.as_str());
        let said = asked.or(about.description.as_deref());
        columns.write_record([
            code.unwrap_or(&about.name),
            kind,
            said.or(about.question.as_deref()).unwrap_or_default(),
        ])?;
        for (code, text) in &column.labels {
            labels.write_record([&(i + 1).to_string(), &code.to_string(), text])?;
        }
    }
    columns.flush()?;
    labels.flush()?;
    Ok(())
}

fn run_script(
    job: &Job,
    code: &str,
    data: Option<&Dataset>,
    rscript: &Path,
    library: &Path,
) -> CoreResult<ScriptResult> {
    let dir = &job.work.0;
    fs::create_dir(dir.join("files"))?;
    fs::create_dir(dir.join("plots"))?;
    fs::write(dir.join("script.R"), code)?;
    if let Some(data) = data {
        write_data(data, dir)?;
    }
    let ran_at = chrono::Utc::now().to_rfc3339();
    let ending = run_r(
        job,
        rscript,
        ("run_user_script.R", SCRIPT_RUNNER),
        std::slice::from_ref(&job.token),
        library,
    );
    // R deletes these once it has read them; this covers an early stop.
    for name in ["data.csv", "columns.csv", "labels.csv"] {
        let _ = fs::remove_file(dir.join(name));
    }
    let ending = ending?;

    let log = fs::read(dir.join("r.log")).unwrap_or_default();
    let log = String::from_utf8_lossy(&log).replace("\r\n", "\n");
    let (blocks, shortened) = read_blocks(&log, &job.token, dir);
    let failed = blocks.iter().any(|b| matches!(b, Block::Error { .. }));
    let versions = fs::read_to_string(dir.join("versions.txt")).unwrap_or_default();
    let mut versions = versions.lines().map(str::to_string);
    Ok(ScriptResult {
        status: match ending {
            Ending::Stopped => ScriptStatus::Stopped,
            Ending::TooMuchOutput => ScriptStatus::TooMuchOutput,
            _ if failed => ScriptStatus::Error,
            Ending::Exited { success: true } => ScriptStatus::Finished,
            Ending::Exited { success: false } => ScriptStatus::Crashed,
        },
        blocks,
        shortened,
        files: files_in(&dir.join("files")),
        script_sha256: crate::security::sha256_bytes(code.as_bytes()),
        file_name: data.map(|d| d.summary.file_name.clone()),
        sheet: data.and_then(|d| d.summary.sheet.clone()),
        file_sha256: data.map(|d| d.sha256.clone()),
        r_version: versions.next().unwrap_or_default(),
        libraries: versions.collect(),
        ran_at,
    })
}

/// Names of the plain files in a folder, in order.
fn files_in(folder: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(folder)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
        .filter_map(|e| e.file_name().into_string().ok())
        .collect();
    names.sort();
    names.truncate(200);
    names
}

/// Cuts the log at the markers and fetches the table or plot that each one announces.
fn read_blocks(log: &str, token: &str, dir: &Path) -> (Vec<Block>, bool) {
    let mut blocks = Vec::new();
    let mut shortened = false;
    let mut shown = Vec::new();
    let opening = format!("\n\u{1}{token}:");
    let mut pieces = log.split(opening.as_str());
    push_text(&mut blocks, pieces.next().unwrap_or_default());
    for piece in pieces {
        let (marker, text) = piece.split_once("\u{1}\n").unwrap_or((piece, ""));
        let parts: Vec<&str> = marker.split(':').collect();
        let part = |i: usize| parts.get(i).copied().unwrap_or_default();
        if part(0) == "error" {
            blocks.push(Block::Error {
                line: part(1).parse().ok(),
                missing_library: Some(part(2))
                    .filter(|p| is_library_name(p))
                    .map(str::to_string),
                text: text.trim().to_string(),
            });
            continue;
        }
        if part(0) == "table" {
            shown.push(part(1).to_string());
            blocks.extend(read_table(dir, part(1), part(2), part(3)));
        } else if part(0) == "plot" {
            shown.push(part(1).to_string());
            blocks.extend(read_plot(dir, part(1)));
        }
        push_text(&mut blocks, text);
    }
    // A plot that was drawn in an unusual way, or announced while the script redirected its output.
    for name in files_in(&dir.join("plots")) {
        if !shown.contains(&name) {
            blocks.extend(read_plot(dir, &name));
        }
    }
    let mut plots = 0;
    blocks.retain(|b| {
        plots += usize::from(matches!(b, Block::Plot { .. }));
        let keep = !matches!(b, Block::Plot { .. }) || plots <= MAX_PLOTS;
        shortened |= !keep;
        keep
    });
    if blocks.len() > MAX_BLOCKS {
        // The error is always last, and is what the person needs most.
        let last = blocks.pop();
        blocks.truncate(MAX_BLOCKS - 1);
        blocks.extend(last);
        shortened = true;
    }
    (blocks, shortened)
}

fn push_text(blocks: &mut Vec<Block>, text: &str) {
    let text = text.trim_matches('\n').trim_end();
    if text.trim().is_empty() {
        return;
    }
    let count = text.chars().count();
    let (text, left_out) = if count > MAX_TEXT_CHARS {
        let half = MAX_TEXT_CHARS / 2;
        let start: String = text.chars().take(half).collect();
        let end: String = text.chars().skip(count - half).collect();
        (format!("{start}\n[...]\n{end}"), count - 2 * half)
    } else {
        (text.to_string(), 0)
    };
    blocks.push(Block::Text { text, left_out });
}

fn read_table(dir: &Path, name: &str, rows: &str, columns: &str) -> Option<Block> {
    let plain = name.starts_with("table-") && !name.contains(['/', '\\']);
    let mut reader = plain
        .then(|| csv::Reader::from_path(dir.join(name)).ok())
        .flatten()?;
    let record = |r: &csv::StringRecord| r.iter().map(str::to_string).collect::<Vec<_>>();
    Some(Block::Table {
        headers: record(reader.headers().ok()?),
        rows: reader.records().flatten().map(|r| record(&r)).collect(),
        total_rows: rows.parse().ok()?,
        total_columns: columns.parse().ok()?,
    })
}

fn read_plot(dir: &Path, name: &str) -> Option<Block> {
    if !name.starts_with("plot-") || name.contains(['/', '\\']) {
        return None;
    }
    let path = dir.join("plots").join(name);
    let size = fs::metadata(&path).ok()?.len();
    if size == 0 || size > MAX_PLOT_BYTES {
        return None;
    }
    Some(Block::Plot {
        file: name.to_string(),
        image: base64::engine::general_purpose::STANDARD.encode(fs::read(path).ok()?),
    })
}

fn manage_libraries(
    job: &Job,
    action: LibraryAction,
    names: &[String],
    rscript: &Path,
    library: &Path,
    source: &str,
) -> CoreResult<LibraryResult> {
    let dir = &job.work.0;
    fs::write(dir.join("packages.txt"), format!("{}\n", names.join("\n")))?;
    fs::write(dir.join("source.txt"), format!("{source}\n"))?;
    let mode = match action {
        LibraryAction::Install => "install",
        LibraryAction::Update => "update",
    };
    let ending = run_r(
        job,
        rscript,
        ("manage_libraries.R", LIBRARY_MANAGER),
        &[mode.to_string()],
        library,
    )?;
    let log = last_lines(&dir.join("r.log"));
    let mut result = LibraryResult {
        stopped: ending == Ending::Stopped,
        ..Default::default()
    };
    if result.stopped {
        return Ok(result);
    }
    let Ok(mut reader) = csv::Reader::from_path(dir.join("result.csv")) else {
        return Err(CoreError::data("r_failed", log));
    };
    for record in reader.records() {
        let record = record?;
        let at = |i: usize| record.get(i).unwrap_or_default().to_string();
        match at(0).as_str() {
            "no_connection" => return Err(CoreError::data("no_connection", "")),
            "installed" => result.installed.push(LibraryChange {
                name: at(1),
                version: at(2),
            }),
            "failed" => result.failed.push(at(1)),
            "unknown" => result.unknown.push(at(1)),
            _ => {}
        }
    }
    if !result.failed.is_empty() {
        result.log = log;
    }
    Ok(result)
}
