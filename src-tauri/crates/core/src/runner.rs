use crate::adapters::StudyAdapter;
use crate::error::{CoreError, CoreResult};
use crate::models::{LogSnapshot, ProcessStatus, RunRecord, ScientificStatus};
use std::collections::{BTreeMap, VecDeque};
use std::ffi::OsStr;
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use sysinfo::{Pid, ProcessesToUpdate, System};

pub const MAX_LOG_LINES: usize = 2000;
pub const MAX_LOG_BYTES: usize = 512 * 1024; // 512 KiB bounded ring buffer

/// Bounded incremental log reader handling partial lines, truncation/rotation, no-log-yet, and silence duration.
#[derive(Debug)]
pub struct BoundedLogTailer {
    offset: u64,
    lines: VecDeque<String>,
    total_bytes_retained: usize,
    truncated: bool,
    partial_buf: String,
    last_growth: Instant,
}

impl Default for BoundedLogTailer {
    fn default() -> Self {
        Self::new()
    }
}

impl BoundedLogTailer {
    pub fn new() -> Self {
        Self {
            offset: 0,
            lines: VecDeque::new(),
            total_bytes_retained: 0,
            truncated: false,
            partial_buf: String::new(),
            last_growth: Instant::now(),
        }
    }

    pub fn poll_file(&mut self, path: &Path, adapter: Option<&dyn StudyAdapter>) -> LogSnapshot {
        let mut status_markers = Vec::new();
        let mut warnings = Vec::new();
        let mut note = None;
        let mut file_len = 0u64;

        if !path.is_file() {
            note = Some("Waiting for log file creation...".into());
        } else if let Ok(meta) = fs::metadata(path) {
            file_len = meta.len();
            // Handle log truncation or rotation cleanly.
            if file_len < self.offset {
                self.offset = 0;
                self.lines.clear();
                self.total_bytes_retained = 0;
                self.partial_buf.clear();
                self.truncated = true;
                note = Some(
                    "Log file truncated or rotated; restarted bounded read from offset 0.".into(),
                );
            }
            if file_len > self.offset {
                if let Ok(mut f) = File::open(path) {
                    if f.seek(SeekFrom::Start(self.offset)).is_ok() {
                        let to_read = (file_len - self.offset).min(128 * 1024) as usize;
                        let mut buf = vec![0u8; to_read];
                        if let Ok(n) = f.read(&mut buf) {
                            self.offset += n as u64;
                            self.last_growth = Instant::now();
                            let chunk = String::from_utf8_lossy(&buf[..n]);
                            self.ingest_chunk(&chunk);
                        }
                    }
                }
            }
        }

        for line in &self.lines {
            if line.contains("WARNING") || line.contains("ERROR") || line.contains("FAILED") {
                warnings.push(line.clone());
            }
            if let Some(ad) = adapter {
                let (m, _, _) = ad.parse_log_markers(line);
                if let Some(mk) = m {
                    if !status_markers.contains(&mk) {
                        status_markers.push(mk);
                    }
                }
            }
        }

        LogSnapshot {
            run_id: String::new(),
            log_path_rel: None,
            lines: self.lines.iter().cloned().collect(),
            total_bytes: file_len,
            truncated: self.truncated,
            has_partial_line: !self.partial_buf.is_empty(),
            silent_seconds: self.last_growth.elapsed().as_secs(),
            status_markers,
            warnings,
            note,
        }
    }

    pub fn ingest_chunk(&mut self, chunk: &str) {
        self.partial_buf.push_str(chunk);
        while let Some(pos) = self.partial_buf.find('\n') {
            let mut line: String = self.partial_buf.drain(..=pos).collect();
            if line.ends_with('\n') {
                line.pop();
            }
            if line.ends_with('\r') {
                line.pop();
            }
            self.push_line(line);
        }
    }

    fn push_line(&mut self, line: String) {
        let len = line.len();
        self.lines.push_back(line);
        self.total_bytes_retained += len;
        while self.lines.len() > MAX_LOG_LINES || self.total_bytes_retained > MAX_LOG_BYTES {
            if let Some(old) = self.lines.pop_front() {
                self.total_bytes_retained = self.total_bytes_retained.saturating_sub(old.len());
                self.truncated = true;
            } else {
                break;
            }
        }
    }

    pub fn line_count(&self) -> usize {
        self.lines.len()
    }

    pub fn retained_bytes(&self) -> usize {
        self.total_bytes_retained
    }

    pub fn is_truncated(&self) -> bool {
        self.truncated
    }

    pub fn has_partial(&self) -> bool {
        !self.partial_buf.is_empty()
    }
}

/// Progress and status markers found in a complete log file.
#[derive(Debug, Default)]
pub struct LogSummary {
    pub block_progress: BTreeMap<String, String>,
    pub checkpoint_count: Option<u32>,
    pub checkpoint_total: Option<u32>,
    pub status_markers: Vec<String>,
}

/// Read a finished log line by line and collect its adapter markers.
pub fn summarize_log(path: &Path, adapter: &dyn StudyAdapter) -> LogSummary {
    let mut summary = LogSummary::default();
    let Ok(file) = File::open(path) else {
        return summary;
    };
    let mut reader = BufReader::new(file);
    let mut raw = Vec::new();
    while matches!(reader.read_until(b'\n', &mut raw), Ok(n) if n > 0) {
        let (marker, block, checkpoint) =
            adapter.parse_log_markers(String::from_utf8_lossy(&raw).trim_end());
        if let Some(marker) = marker {
            if !summary.status_markers.contains(&marker) {
                summary.status_markers.push(marker);
            }
        }
        if let Some((name, status)) = block {
            summary.block_progress.insert(name, status);
        }
        if let Some((count, total)) = checkpoint {
            summary.checkpoint_count = Some(count);
            summary.checkpoint_total = Some(total);
        }
        raw.clear();
    }
    summary
}

/// Read current process identity (`start_time`, `exe_path`) if PID is live.
pub fn query_process_identity(pid: u32) -> Option<(u64, String)> {
    let mut sys = System::new();
    let spid = Pid::from_u32(pid);
    sys.refresh_processes(ProcessesToUpdate::Some(&[spid]), true);
    let proc_info = sys.process(spid)?;
    let exe = proc_info
        .exe()
        .map(|p| p.display().to_string())
        .unwrap_or_default();
    Some((proc_info.start_time(), exe))
}

/// Verify PID still belongs to the exact process launched by Thesis Studio (guards against PID reuse).
pub fn verify_process_identity(pid: u32, expected_start: u64, expected_exe: Option<&str>) -> bool {
    let Some((actual_start, actual_exe)) = query_process_identity(pid) else {
        return false;
    };
    // Allow +/- 2s clock jitter across OS reporting APIs.
    if actual_start.abs_diff(expected_start) > 2 {
        return false;
    }
    if let Some(exp) = expected_exe {
        if !exp.is_empty() && !actual_exe.is_empty() {
            let exp_name = Path::new(exp).file_name().unwrap_or_default();
            let act_name = Path::new(&actual_exe).file_name().unwrap_or_default();
            if exp_name != act_name && !is_rscript_successor(exp_name, act_name) {
                return false;
            }
        }
    }
    true
}

/// On Unix `Rscript` replaces itself (same PID and start time) with the `R` shell wrapper and
/// then the `R` binary, so a live job launched as `Rscript` legitimately reports those names.
fn is_rscript_successor(expected: &OsStr, actual: &OsStr) -> bool {
    expected == "Rscript"
        && ["R", "sh", "bash", "dash"]
            .iter()
            .any(|name| actual == *name)
}

/// Snapshot existing subdirectory names inside `<workspace>/outputs`.
pub fn snapshot_output_dirs(workspace_root: &Path) -> Vec<String> {
    let out_dir = workspace_root.join("outputs");
    let Ok(rd) = fs::read_dir(out_dir) else {
        return Vec::new();
    };
    let mut names: Vec<String> = rd
        .flatten()
        .filter(|e| e.path().is_dir())
        .map(|e| e.file_name().to_string_lossy().to_string())
        .collect();
    names.sort();
    names
}

/// Associate newly created output directories safely (never guesses when multiple appear).
pub fn associate_output_dir(
    before: &[String],
    after: &[String],
    expected_rel: Option<&str>,
) -> (Option<String>, String) {
    if let Some(exp) = expected_rel {
        return (Some(exp.to_string()), "exact".into());
    }
    let created: Vec<&String> = after.iter().filter(|d| !before.contains(d)).collect();
    match created.len() {
        0 => (None, "none".into()),
        1 => (Some(format!("outputs/{}", created[0])), "exact".into()),
        _ => (None, "ambiguous".into()),
    }
}

/// Terminate an owned process group (Unix) or Job Object handle (Windows) ONLY after identity verification.
#[cfg(unix)]
pub fn terminate_verified_process_group(
    pid: u32,
    expected_start: u64,
    expected_exe: Option<&str>,
) -> CoreResult<()> {
    if !verify_process_identity(pid, expected_start, expected_exe) {
        return Err(CoreError::ProcessControl(format!(
            "Refusing to terminate PID {pid}: identity mismatch or process already exited (PID reuse guard)."
        )));
    }
    let pgid = pid as i32;
    let rc = unsafe { libc::kill(-pgid, libc::SIGTERM) };
    if rc != 0 {
        let rc2 = unsafe { libc::kill(pgid, libc::SIGTERM) };
        if rc2 != 0 {
            return Err(CoreError::ProcessControl(format!(
                "Failed to signal process group {pid}: {}",
                std::io::Error::last_os_error()
            )));
        }
    }
    Ok(())
}

#[cfg(windows)]
pub fn terminate_verified_process_group(
    pid: u32,
    expected_start: u64,
    expected_exe: Option<&str>,
) -> CoreResult<()> {
    if !verify_process_identity(pid, expected_start, expected_exe) {
        return Err(CoreError::ProcessControl(format!(
            "Refusing to terminate PID {pid}: identity mismatch or process already exited."
        )));
    }
    unsafe {
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::Threading::{
            OpenProcess, TerminateProcess, PROCESS_TERMINATE,
        };
        let handle = OpenProcess(PROCESS_TERMINATE, 0, pid);
        if handle.is_null() {
            return Err(CoreError::ProcessControl(format!(
                "OpenProcess failed for PID {pid}"
            )));
        }
        let ok = TerminateProcess(handle, 1);
        CloseHandle(handle);
        if ok == 0 {
            return Err(CoreError::ProcessControl(format!(
                "TerminateProcess failed for PID {pid}"
            )));
        }
    }
    Ok(())
}

#[derive(Clone)]
pub struct ActiveCancelFlag {
    pub cancelled: Arc<Mutex<bool>>,
}

/// Spawns a real OS Rscript subprocess directly (no shell interpolation).
pub fn spawn_rscript_direct(
    rscript_path: &Path,
    bridge_script: &Path,
    bridge_args: &[String],
    working_dir: &Path,
    log_path: &Path,
) -> CoreResult<(std::process::Child, Option<u64>)> {
    if let Some(parent) = log_path.parent() {
        fs::create_dir_all(parent)?;
    }
    let log_out = OpenOptions::new()
        .create(true)
        .append(true)
        .open(log_path)?;
    let log_err = log_out.try_clone()?;

    let mut cmd = Command::new(rscript_path);
    cmd.arg("--vanilla")
        .arg(bridge_script)
        .args(bridge_args)
        .current_dir(working_dir)
        .stdout(log_out)
        .stderr(log_err);

    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        unsafe {
            cmd.pre_exec(|| {
                libc::setpgid(0, 0);
                Ok(())
            });
        }
    }

    let child = cmd.spawn().map_err(|e| {
        CoreError::ProcessControl(format!("Failed to launch {}: {e}", rscript_path.display()))
    })?;
    let pid = child.id();

    #[cfg(windows)]
    attach_windows_job_object(&child);

    let start_time = query_process_identity(pid).map(|(start, _)| start);

    Ok((child, start_time))
}

#[cfg(windows)]
fn attach_windows_job_object(child: &std::process::Child) {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            return;
        }
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        let _ = SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const _,
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        );
        let _ = AssignProcessToJobObject(job, child.as_raw_handle() as _);
        // Intentionally leak job handle for process lifetime so child tree dies if parent exits abruptly.
    }
}

/// Deterministic fixture-only smoke runner.
/// Emits real incremental log lines and writes real CSV outputs inside a new timestamped folder.
/// NEVER runs inferential analysis.
#[allow(clippy::too_many_arguments)]
pub fn run_smoke_fixture_thread(
    run_id: String,
    workspace_root: PathBuf,
    output_dir_rel: String,
    log_lines: Vec<String>,
    output_files: Vec<(String, String)>,
    cancel_flag: ActiveCancelFlag,
    step_delay: Duration,
    on_update: impl Fn(
            ProcessStatus,
            ScientificStatus,
            BTreeMap<String, String>,
            Option<u32>,
            Option<u32>,
            Vec<String>,
            Vec<String>,
            Option<i32>,
        ) + Send
        + 'static,
) {
    std::thread::spawn(move || {
        let out_abs = workspace_root.join(&output_dir_rel);
        let _ = fs::create_dir_all(&out_abs);
        let log_abs = out_abs.join("run.log");
        let mut blocks = BTreeMap::new();
        let mut cp_cur = None;
        let mut cp_tot = None;
        let mut markers = Vec::new();
        let mut warnings = Vec::new();

        on_update(
            ProcessStatus::Running,
            ScientificStatus::Unknown,
            blocks.clone(),
            cp_cur,
            cp_tot,
            markers.clone(),
            warnings.clone(),
            None,
        );

        let mut file = match OpenOptions::new().create(true).append(true).open(&log_abs) {
            Ok(f) => f,
            Err(e) => {
                warnings.push(format!("Failed to open smoke log: {e}"));
                on_update(
                    ProcessStatus::Error,
                    ScientificStatus::Unknown,
                    blocks,
                    cp_cur,
                    cp_tot,
                    markers,
                    warnings,
                    Some(1),
                );
                return;
            }
        };

        for raw in log_lines {
            if *cancel_flag
                .cancelled
                .lock()
                .unwrap_or_else(|e| e.into_inner())
            {
                let ts = chrono::Utc::now().to_rfc3339();
                let _ = writeln!(file, "{ts} CANCELLED run_id={run_id}");
                let _ = file.flush();
                warnings.push("Smoke job cancelled by explicit user confirmation.".into());
                on_update(
                    ProcessStatus::Cancelled,
                    ScientificStatus::NotRun,
                    blocks,
                    cp_cur,
                    cp_tot,
                    markers,
                    warnings,
                    Some(130),
                );
                return;
            }
            let ts = chrono::Utc::now().to_rfc3339();
            let line = format!("{ts} {raw}");
            let _ = writeln!(file, "{line}");
            let _ = file.flush();

            for known in [
                "START",
                "ADMISSIBLE_REVIEW_REQUIRED",
                "FAILED_OR_TECHNICAL_REVIEW",
                "NOT_RUN",
                "CHECKPOINT",
                "COMPLETED_STAGE",
            ] {
                if raw.contains(known) && !markers.contains(&known.to_string()) {
                    markers.push(known.to_string());
                }
            }
            if raw.contains("WARNING") {
                warnings.push(line.clone());
            }
            if raw.contains("BLOCK ") {
                let parts: Vec<&str> = raw.split_whitespace().collect();
                if parts.len() >= 2 {
                    let st = raw
                        .split("status=")
                        .nth(1)
                        .and_then(|s| s.split_whitespace().next())
                        .unwrap_or("OK");
                    blocks.insert(parts[1].to_string(), st.to_string());
                }
            }
            if let Some(after) = raw.split("count=").nth(1) {
                let tok = after.split_whitespace().next().unwrap_or("");
                if let Some((c, t)) = tok.split_once('/') {
                    if let (Ok(cv), Ok(tv)) = (c.parse::<u32>(), t.parse::<u32>()) {
                        cp_cur = Some(cv);
                        cp_tot = Some(tv);
                    }
                }
            }

            on_update(
                ProcessStatus::Running,
                ScientificStatus::Unknown,
                blocks.clone(),
                cp_cur,
                cp_tot,
                markers.clone(),
                warnings.clone(),
                None,
            );
            std::thread::sleep(step_delay);
        }

        // Write deterministic synthetic CSV output files
        for (fname, content) in output_files {
            let p = out_abs.join(fname);
            let _ = fs::write(p, content);
        }

        // Notice: Process finishes cleanly (exit code 0), scientific status is ReviewRequired (never auto-Verified!).
        on_update(
            ProcessStatus::FinishedProcess,
            ScientificStatus::ReviewRequired,
            blocks,
            cp_cur,
            cp_tot,
            markers,
            warnings,
            Some(0),
        );
    });
}

/// Reconcile any DB runs stuck in Queued/Starting/Running after app restart.
/// Never claims a run is still active unless PID + start_time + executable match.
pub fn recover_orphaned_run(run: &mut RunRecord) -> bool {
    if !matches!(
        run.process_status,
        ProcessStatus::Queued | ProcessStatus::Starting | ProcessStatus::Running
    ) {
        return false;
    }

    if let (Some(pid), Some(start)) = (run.pid, run.process_start_time) {
        if verify_process_identity(pid, start, run.executable_path.as_deref()) {
            // Still alive and verified.
            return false;
        }
        run.process_status = ProcessStatus::Interrupted;
        run.scientific_status = ScientificStatus::Unknown;
        run.warnings.push(
            "App reopened: recorded PID is no longer live or failed identity verification (PID reuse guard). Output requires review.".into(),
        );
    } else {
        run.process_status = ProcessStatus::UnknownRecoveryRequired;
        run.scientific_status = ScientificStatus::Unknown;
        run.warnings.push(
            "App reopened: prior job lacked verifiable OS process identity (e.g., fixture smoke thread). Marked unknown/recovery required.".into(),
        );
    }
    run.finished_at = Some(chrono::Utc::now().to_rfc3339());
    true
}
