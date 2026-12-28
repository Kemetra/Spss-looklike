//! Runs one of the app's own R scripts in a folder of its own and reads what it leaves there, or
//! stops it with everything it started.

use crate::data_analysis::{PARTS, SCRIPT};
use crate::error::{CoreError, CoreResult};
use crate::runner::{end_what_it_left, spawn_rscript_with, terminate_verified_process_group};
use std::cell::RefCell;
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, ExitStatus};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use sysinfo::System;

pub(crate) const RUN_PREFIX: &str = "thesis-studio-run-";
pub(crate) const TIME_LIMIT: Duration = Duration::from_secs(120);
/// Every sample of a covariance model is a search of its own, so a large one takes longer.
pub(crate) const SEM_TIME_LIMIT: Duration = Duration::from_secs(300);
/// Folders of the person's own scripts. They have no time limit, so they count as left behind later.
pub(crate) const SCRIPT_PREFIX: &str = "thesis-studio-script-";
const SCRIPT_LEFTOVER_AGE: Duration = Duration::from_secs(24 * 60 * 60);

/// How long R has to end by itself after it was asked to.
const GRACE: Duration = Duration::from_secs(3);
/// A stop is only of use while its run goes on, so the oldest ones are forgotten.
const MOST_STOPS: usize = 64;

/// The runs that the person stopped, by the name the page gave them. One name can stand for several
/// runs in a row, and a stop can arrive before its run begins, so a name stays stopped.
#[derive(Clone, Default)]
pub(crate) struct Stops {
    asked: Arc<Mutex<VecDeque<String>>>,
    /// How many steps of its long work each run has done, and of how many. Only of those that say it.
    steps: Arc<Mutex<HashMap<String, (u32, u32)>>>,
}

thread_local! {
    /// The run that this thread works on, and where its stop is written.
    static CURRENT: RefCell<Option<(Stops, String)>> = const { RefCell::new(None) };
}

/// Forgets the run of this thread when it is over, however it ended.
struct Forget;

impl Drop for Forget {
    fn drop(&mut self) {
        if let Some((stops, run)) = CURRENT.take() {
            stops.steps().remove(&run);
        }
    }
}

impl Stops {
    pub(crate) fn ask(&self, run: &str) {
        let mut all = self.asked.lock().unwrap_or_else(|e| e.into_inner());
        if all.iter().any(|r| r == run) {
            return;
        }
        if all.len() == MOST_STOPS {
            all.pop_front();
        }
        all.push_back(run.to_string());
    }

    fn steps(&self) -> MutexGuard<'_, HashMap<String, (u32, u32)>> {
        self.steps.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub(crate) fn progress(&self, run: &str) -> Option<(u32, u32)> {
        self.steps().get(run).copied()
    }

    fn has(&self, run: &str) -> bool {
        let all = self.asked.lock().unwrap_or_else(|e| e.into_inner());
        all.iter().any(|r| r == run)
    }

    /// Does the work so that `ask` with the same name ends it. Whatever a stopped run still gave is dropped.
    pub(crate) fn during<T>(
        &self,
        run: Option<&str>,
        work: impl FnOnce() -> CoreResult<T>,
    ) -> CoreResult<T> {
        let Some(run) = run else { return work() };
        CURRENT.set(Some((self.clone(), run.to_string())));
        let _forget = Forget;
        let done = work();
        if self.has(run) {
            return Err(stopped());
        }
        done
    }
}

fn stopped() -> CoreError {
    CoreError::data("stopped", "")
}

/// Whether the person stopped the run that this thread works on.
fn is_stopped() -> bool {
    CURRENT.with_borrow(|now| now.as_ref().is_some_and(|(stops, run)| stops.has(run)))
}

/// "done all", with the line end of Linux or of Windows. R may be writing it at this moment: only a whole line counts.
fn whole_line(text: &str) -> Option<(u32, u32)> {
    let (done, all) = text.strip_suffix('\n')?.trim_end().split_once(' ')?;
    Some((done.parse().ok()?, all.parse().ok()?))
}

/// Takes over how far R has come, which share.R writes into the run folder.
fn read_progress(dir: &Path) {
    let Ok(text) = fs::read_to_string(dir.join("progress")) else {
        return;
    };
    let Some(steps) = whole_line(&text) else {
        return;
    };
    CURRENT.with_borrow(|now| {
        if let Some((stops, run)) = now {
            stops.steps().insert(run.clone(), steps);
        }
    });
}

/// Waits for R. Once `why` gives a reason to end it, R is ended with everything it started, and the
/// reason comes back with its status.
pub(crate) fn wait_for_r<T>(
    child: &mut Child,
    start: Option<u64>,
    mut why: impl FnMut() -> Option<T>,
) -> CoreResult<(ExitStatus, Option<T>)> {
    let mut asked: Option<(T, Instant)> = None;
    loop {
        if let Some(status) = child.try_wait()? {
            return Ok((status, asked.map(|(reason, _)| reason)));
        }
        match &asked {
            None => {
                if let Some(reason) = why() {
                    asked = Some((reason, Instant::now()));
                    let ended = start.is_some_and(|s| {
                        terminate_verified_process_group(child.id(), s, None).is_ok()
                    });
                    if !ended {
                        let _ = child.kill();
                    }
                }
            }
            Some((_, since)) if since.elapsed() > GRACE => {
                let _ = child.kill();
            }
            Some(_) => {}
        }
        std::thread::sleep(Duration::from_millis(40));
    }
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
        // On Windows a process that was ended a moment ago can still hold a file of the folder.
        for _ in 0..20 {
            if fs::remove_dir_all(&self.0).is_ok() || !self.0.exists() {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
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

/// More copies of R than this gain little, and each needs memory of its own.
const MOST_HELPERS: usize = 3;
/// What stays free for the other programs of the person.
const KEPT_FREE: u64 = 1 << 30;

/// How many copies of itself R may start to share long work, and how many MB all of them may take together.
/// See `share.R`, which starts fewer or none when the data is too large for that, and gives the same numbers
/// with any number of them.
fn room_for_helpers() -> [(&'static str, String); 2] {
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
    let mut computer = System::new();
    computer.refresh_memory();
    let (helpers, room) = helpers_for(cores, computer.available_memory());
    [
        ("THESIS_STUDIO_HELPERS", helpers.to_string()),
        ("THESIS_STUDIO_ROOM", room.to_string()),
    ]
}

fn helpers_for(cores: usize, free: u64) -> (usize, u64) {
    let room = free.saturating_sub(KEPT_FREE) >> 20;
    (cores.saturating_sub(1).min(MOST_HELPERS), room)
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
    if is_stopped() {
        return Err(stopped());
    }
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
            .envs(room_for_helpers())
            .env_remove("R_LIBS")
            .env_remove("R_LIBS_USER")
            .env_remove("R_LIBS_SITE");
    })?;
    let deadline = Instant::now() + limit;
    let mut looked = Instant::now();
    let done = wait_for_r(&mut child, start, || {
        if looked.elapsed() > Duration::from_millis(250) {
            looked = Instant::now();
            read_progress(dir);
        }
        if is_stopped() {
            Some(stopped())
        } else {
            (Instant::now() > deadline).then(|| CoreError::data("r_timeout", ""))
        }
    });
    // A copy that helped (share.R) can still be starting when the work is done, or the first R can have failed.
    end_what_it_left(&child);
    let (status, ended) = done?;
    if let Some(reason) = ended {
        return Err(reason);
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_small_computer_shares_no_work() {
        const GB: u64 = 1 << 30;
        assert_eq!(helpers_for(1, 16 * GB).0, 0);
        assert_eq!(helpers_for(2, 16 * GB).0, 1);
        assert_eq!(helpers_for(16, 16 * GB), (3, 15 * 1024));
        assert_eq!(helpers_for(8, GB).1, 0);
        assert_eq!(helpers_for(8, GB / 2).1, 0);
    }

    #[test]
    fn progress_is_read_with_the_line_ends_of_both_systems() {
        for (text, steps) in [
            ("5 10\n", Some((5, 10))),
            ("5 10\r\n", Some((5, 10))),
            ("5 1", None),
            ("5 10\r", None),
            ("5\n", None),
            ("", None),
        ] {
            assert_eq!(whole_line(text), steps, "{text:?}");
        }
    }

    #[test]
    fn nothing_that_r_started_outlives_the_run() {
        let Some(rscript) = crate::runtime::find_rscript_executable(None) else {
            assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
            eprintln!("SKIPPED: R is not installed");
            return;
        };
        let work = WorkDir::new(RUN_PREFIX).unwrap();
        let write = |name: &str, text: &str| fs::write(work.0.join(name), text).unwrap();
        write(
            "late.R",
            "writeLines(as.character(Sys.getpid()), \"late.tmp\")\n\
             file.rename(\"late.tmp\", \"late\")\nSys.sleep(60)",
        );
        write(
            "first.R",
            "system2(file.path(R.home(\"bin\"), \"Rscript\"), c(\"--vanilla\", \"late.R\"), wait = FALSE)\n\
             while (!file.exists(\"late\")) Sys.sleep(0.05)\nwriteLines(\"done\", \"result\")",
        );
        run_for_file(&rscript, &work, "first.R", &[], TIME_LIMIT, "result").unwrap();
        let late = fs::read_to_string(work.0.join("late")).unwrap();
        let late: u32 = late.trim().parse().unwrap();
        let deadline = Instant::now() + Duration::from_secs(5);
        while crate::runner::query_process_identity(late).is_some() {
            assert!(Instant::now() < deadline, "it still runs");
            std::thread::sleep(Duration::from_millis(50));
        }
    }
}
