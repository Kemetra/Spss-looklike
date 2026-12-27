//! Runs one of the app's own R scripts in a folder of its own and reads what it leaves there.

use crate::data_analysis::{PARTS, SCRIPT};
use crate::error::{CoreError, CoreResult};
use crate::runner::{spawn_rscript_with, terminate_verified_process_group};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

pub(crate) const RUN_PREFIX: &str = "thesis-studio-run-";
pub(crate) const TIME_LIMIT: Duration = Duration::from_secs(120);
/// Every sample of a covariance model is a search of its own, so a large one takes longer.
pub(crate) const SEM_TIME_LIMIT: Duration = Duration::from_secs(300);
/// Folders of the person's own scripts. They have no time limit, so they count as left behind later.
pub(crate) const SCRIPT_PREFIX: &str = "thesis-studio-script-";
const SCRIPT_LEFTOVER_AGE: Duration = Duration::from_secs(24 * 60 * 60);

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
            5 * SEM_TIME_LIMIT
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

pub(crate) type RawRow = [String; 4];

pub(crate) fn run_script(
    rscript: &Path,
    work: &WorkDir,
    args: &[String],
    limit: Duration,
) -> CoreResult<Vec<RawRow>> {
    let dir = &work.0;
    fs::write(dir.join("analyze_data.R"), SCRIPT)?;
    for (name, part) in PARTS {
        fs::write(dir.join(name), part)?;
    }
    run_in_folder(rscript, work, "analyze_data.R", args, limit)
}

/// Runs a script that is already in the folder and reads the `result.csv` it leaves there. When the disk is
/// full, R cuts that file short and still ends as if all went well. A part of a result is never shown.
pub(crate) fn run_in_folder(
    rscript: &Path,
    work: &WorkDir,
    script: &str,
    args: &[String],
    limit: Duration,
) -> CoreResult<Vec<RawRow>> {
    let result = fs::read(run_for_file(
        rscript,
        work,
        script,
        args,
        limit,
        "result.csv",
    )?)?;
    let incomplete = || CoreError::data("r_incomplete", "");
    let mut rows = Vec::new();
    for record in csv::Reader::from_reader(&result[..]).records() {
        let record = record.map_err(|_| incomplete())?;
        let at = |i: usize| record.get(i).unwrap_or_default().to_string();
        rows.push([at(0), at(1), at(2), at(3)]);
    }
    // The version of R is always the last row, unless the script refused the choices.
    let ends = (rows.last()).is_some_and(|row: &RawRow| matches!(&*row[0], "_r" | "_error"));
    if !ends || !result.ends_with(b"\n") {
        return Err(incomplete());
    }
    Ok(rows)
}

/// Runs a script that is already in the folder and returns the file it had to write there.
pub(crate) fn run_for_file(
    rscript: &Path,
    work: &WorkDir,
    script: &str,
    args: &[String],
    limit: Duration,
    output: &str,
) -> CoreResult<PathBuf> {
    let dir = &work.0;
    // Relative to the run folder: R on Windows can fail on a path with a non-English user name.
    let script = Path::new(script);
    let log = dir.join("r.log");
    let (mut child, start) = spawn_rscript_with(rscript, script, args, dir, &log, |cmd| {
        // The script needs nothing from the person's own R setup, and R must not depend on
        // home or temporary folders with non-English names.
        // The run folder is the working folder, and a dot has no space: R does not start when the
        // path of its temporary folder has one.
        cmd.env("R_USER", dir)
            .env("TMPDIR", ".")
            .env_remove("R_LIBS")
            .env_remove("R_LIBS_USER")
            .env_remove("R_LIBS_SITE");
    })?;
    let deadline = Instant::now() + limit;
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
    let result = dir.join(output);
    if !status.success() || !result.is_file() {
        let log = fs::read(&log).unwrap_or_default();
        let log = String::from_utf8_lossy(&log);
        let tail: Vec<&str> = log.lines().rev().take(6).collect();
        return Err(CoreError::data(
            "r_failed",
            tail.into_iter().rev().collect::<Vec<_>>().join("\n"),
        ));
    }
    Ok(result)
}
