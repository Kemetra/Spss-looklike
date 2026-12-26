use crate::models::{HostTelemetry, RPackageInfo, RProblem, RuntimeSnapshot};
use crate::runner::{spawn_contained, terminate_verified_process_group};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc::{channel, Receiver};
use std::time::{Duration, Instant};
use sysinfo::System;

pub fn measure_host_telemetry() -> HostTelemetry {
    // Memory and processors only: listing every process takes Windows much longer.
    let mut sys = System::new();
    sys.refresh_memory();
    sys.refresh_cpu_usage();
    let total_mib = sys.total_memory() / (1024 * 1024);
    let used_mib = sys.used_memory() / (1024 * 1024);
    let available_mib = sys.available_memory() / (1024 * 1024);
    let physical = sys.physical_core_count().unwrap_or(1).max(1);
    let logical = sys.cpus().len().max(physical);
    let cpu_pct = sys.global_cpu_usage();

    let pressure = if available_mib < 2048 {
        "high"
    } else if available_mib < 4096 {
        "elevated"
    } else {
        "normal"
    };

    HostTelemetry {
        scope: "host_system".into(),
        os: std::env::consts::OS.into(),
        arch: std::env::consts::ARCH.into(),
        physical_cores: physical,
        logical_threads: logical,
        total_memory_mib: total_mib,
        used_memory_mib: used_mib,
        available_memory_mib: available_mib,
        cpu_usage_percent: cpu_pct,
        measured_at: chrono::Utc::now().to_rfc3339(),
        memory_pressure: pressure.into(),
    }
}

/// Conservative worker recommendation honoring adapter cap, physical cores, and available RAM.
pub fn recommend_workers(default_workers: u32, max_workers: u32, host: &HostTelemetry) -> u32 {
    let core_cap = (host.physical_cores as u32).max(1);
    let mem_cap = match host.memory_pressure.as_str() {
        "high" => 1,
        "elevated" => 2,
        _ => max_workers,
    };
    default_workers
        .min(max_workers)
        .min(core_cap)
        .min(mem_cap)
        .max(1)
}

/// The oldest R that the app's own scripts are written for. Before 4.0, R read text columns differently.
const OLDEST_R: u32 = 4;

const RSCRIPT: &str = if cfg!(windows) {
    "Rscript.exe"
} else {
    "Rscript"
};

pub fn find_rscript_executable(configured: Option<&Path>) -> Option<PathBuf> {
    if let Some(p) = configured {
        return rscript_at(p);
    }
    // The Windows installer of R does not add it to PATH, and what is on PATH may be an old one.
    #[cfg(windows)]
    if let Some(found) = newest(&windows_r::homes()) {
        return Some(found);
    }
    // Check PATH without mutating it.
    std::env::split_paths(&std::env::var_os("PATH")?)
        .map(|dir| dir.join(RSCRIPT))
        .find(|candidate| candidate.is_file())
}

/// The Rscript that a person means by a path: the file itself, another program of the same R such as
/// Rgui.exe, the folder of one R, or the folder that holds several.
pub fn rscript_at(path: &Path) -> Option<PathBuf> {
    if path.is_file() {
        let is_rscript = path
            .file_stem()
            .is_some_and(|n| n.eq_ignore_ascii_case("Rscript"));
        let program_of_r = path.file_stem().is_some_and(|n| {
            ["R", "Rgui", "Rterm"]
                .iter()
                .any(|p| n.eq_ignore_ascii_case(p))
        });
        return match path.parent() {
            _ if is_rscript => Some(path.to_path_buf()),
            Some(dir) if program_of_r => rscript_in(dir),
            _ => None,
        };
    }
    rscript_in(path).or_else(|| newest(&r_homes_in(path)))
}

fn rscript_in(dir: &Path) -> Option<PathBuf> {
    [dir.join("bin"), dir.to_path_buf()]
        .into_iter()
        .map(|d| d.join(RSCRIPT))
        .find(|p| p.is_file())
}

/// The folders named like `R-4.6.2` in one folder.
fn r_homes_in(dir: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|home| version_of_home(home).is_some())
        .collect()
}

/// `[4, 6, 2]` out of `R-4.6.2` or `R-4.6.2patched`.
fn version_of_home(home: &Path) -> Option<Vec<u32>> {
    let name = home.file_name()?.to_str()?;
    first_version(name.strip_prefix("R-")?)
}

/// The first number with points in a text, such as `4.6.2` in `Rscript (R) version 4.6.2 (2026-10-31)`.
fn first_version(text: &str) -> Option<Vec<u32>> {
    text.split(|c: char| !(c.is_ascii_digit() || c == '.'))
        .find(|part| part.contains('.') && part.starts_with(|c: char| c.is_ascii_digit()))?
        .split('.')
        .filter(|n| !n.is_empty())
        .map(|n| n.parse().ok())
        .collect()
}

/// The Rscript of the newest R among these folders. A folder without a version in its name comes last.
fn newest(homes: &[PathBuf]) -> Option<PathBuf> {
    homes
        .iter()
        .filter(|home| !being_installed(home))
        .filter_map(|home| Some((version_of_home(home), rscript_in(home)?)))
        .max()
        .map(|(_, rscript)| rscript)
}

/// Whether an installer is still writing this R. Starting R then would lock files that the installer
/// needs. The installer writes `unins000.dat` last; an R that came another way has no such file.
fn being_installed(home: &Path) -> bool {
    const LONGEST_INSTALL: std::time::Duration = std::time::Duration::from_secs(300);
    !home.join("unins000.dat").exists()
        && home
            .metadata()
            .and_then(|m| m.created())
            .ok()
            .and_then(|made| made.elapsed().ok())
            .is_some_and(|age| cfg!(windows) && age < LONGEST_INSTALL)
}

/// Where R can be on Windows: the usual folders, and the places that its installer wrote in the registry.
#[cfg(windows)]
mod windows_r {
    use std::path::PathBuf;
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER,
        HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY, RRF_RT_REG_SZ,
    };

    pub fn homes() -> Vec<PathBuf> {
        let folder = |variable: &str, rest: &str| {
            std::env::var_os(variable).map(|base| PathBuf::from(base).join(rest))
        };
        let mut found: Vec<PathBuf> = [
            folder("ProgramFiles", "R"),
            folder("ProgramW6432", "R"),
            folder("LOCALAPPDATA", r"Programs\R"),
            folder("USERPROFILE", r"Documents\R"),
            Some(PathBuf::from(r"C:\R")),
        ]
        .into_iter()
        .flatten()
        .flat_map(|dir| super::r_homes_in(&dir))
        .collect();
        for root in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
            for name in [r"Software\R-core\R", r"Software\R-core\R64"] {
                for view in [KEY_WOW64_64KEY, KEY_WOW64_32KEY] {
                    found.extend(registered(root, name, view));
                }
            }
        }
        found
    }

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain([0]).collect()
    }

    /// The `InstallPath` of the key itself and of the key of each version under it.
    fn registered(root: HKEY, name: &str, view: u32) -> Vec<PathBuf> {
        let mut key: HKEY = std::ptr::null_mut();
        // SAFETY: every pointer is to a live local, and the key is closed below.
        if unsafe { RegOpenKeyExW(root, wide(name).as_ptr(), 0, KEY_READ | view, &mut key) } != 0 {
            return vec![];
        }
        let mut found: Vec<PathBuf> = install_path(key, "").into_iter().collect();
        for index in 0.. {
            let mut version = [0u16; 256];
            let mut length = version.len() as u32;
            // SAFETY: `length` is the size of `version`, and the unused outputs may be null.
            let status = unsafe {
                RegEnumKeyExW(
                    key,
                    index,
                    version.as_mut_ptr(),
                    &mut length,
                    std::ptr::null(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                )
            };
            if status != 0 {
                break;
            }
            found.extend(install_path(
                key,
                &String::from_utf16_lossy(&version[..length as usize]),
            ));
        }
        // SAFETY: `key` was opened above.
        unsafe { RegCloseKey(key) };
        found
    }

    fn install_path(key: HKEY, sub: &str) -> Option<PathBuf> {
        let mut text = [0u16; 1024];
        let mut bytes = std::mem::size_of_val(&text) as u32;
        // SAFETY: `bytes` is the size of `text`; the call ends the text with a zero.
        let status = unsafe {
            RegGetValueW(
                key,
                wide(sub).as_ptr(),
                wide("InstallPath").as_ptr(),
                RRF_RT_REG_SZ,
                std::ptr::null_mut(),
                text.as_mut_ptr().cast(),
                &mut bytes,
            )
        };
        let end = text.iter().position(|c| *c == 0)?;
        (status == 0 && end > 0).then(|| PathBuf::from(String::from_utf16_lossy(&text[..end])))
    }
}

/// What the installed R says about itself. Asking takes R two start-ups, so callers may keep the answer.
#[derive(Debug, Clone, Default)]
pub struct RProbe {
    pub version: Option<String>,
    pub blas_info: Option<String>,
    pub lapack_info: Option<String>,
    pub packages: Vec<RPackageInfo>,
}

/// Long enough for the first start of R on a slow computer, with an antivirus program reading along.
const LONGEST_ANSWER: Duration = Duration::from_secs(90);

/// What R writes when it is started with these arguments, and whether it ended well. `None` when it does
/// not start, or has not answered in time: then it is stopped, with every process it started.
fn ask(rscript: &Path, args: &[&str], limit: Duration) -> Option<(bool, Vec<u8>, Vec<u8>)> {
    let mut cmd = Command::new(rscript);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let (mut child, start) = spawn_contained(cmd).ok()?;
    // Read while it runs: a program waits when nobody takes what it writes.
    fn read(from: Option<impl Read + Send + 'static>) -> Option<Receiver<Vec<u8>>> {
        let (send, receive) = channel();
        let mut from = from?;
        std::thread::spawn(move || {
            let mut bytes = Vec::new();
            let _ = from.read_to_end(&mut bytes);
            let _ = send.send(bytes);
        });
        Some(receive)
    }
    let (out, err) = (read(child.stdout.take())?, read(child.stderr.take())?);
    let deadline = Instant::now() + limit;
    let rest = || deadline.saturating_duration_since(Instant::now());
    let answer = (out.recv_timeout(rest()).ok()).zip(err.recv_timeout(rest()).ok());
    while answer.is_some() && !rest().is_zero() {
        match child.try_wait() {
            Ok(None) => std::thread::sleep(Duration::from_millis(5)),
            Ok(Some(status)) => {
                let (out, err) = answer?;
                return Some((status.success(), out, err));
            }
            Err(_) => break,
        }
    }
    let stopped =
        start.is_some_and(|s| terminate_verified_process_group(child.id(), s, None).is_ok());
    if !stopped {
        let _ = child.kill();
    }
    // It may take a moment to go, and nobody has to wait for that.
    std::thread::spawn(move || child.wait());
    None
}

fn ask_version(rscript: &Path, limit: Duration) -> Option<String> {
    let (_, out, err) = ask(rscript, &["--version"], limit)?;
    // Rscript --version writes to stderr on older R and stdout on newer R.
    version_line(&format!(
        "{}\n{}",
        String::from_utf8_lossy(&out),
        String::from_utf8_lossy(&err)
    ))
}

/// The line that names the version. A warning can stand before it.
fn version_line(text: &str) -> Option<String> {
    text.lines()
        .map(str::trim)
        .find(|line| first_version(line).is_some())
        .map(str::to_string)
}

/// Read-only: asks Rscript for its version and installed packages. Never installs or modifies R.
pub fn probe_r(rscript: &Path) -> RProbe {
    probe_r_within(rscript, LONGEST_ANSWER)
}

/// As `probe_r`, with another limit for each answer.
pub fn probe_r_within(rscript: &Path, limit: Duration) -> RProbe {
    let asked = Instant::now();
    // One failed start on a busy computer must not read as "R is missing", so ask twice.
    let version = ask_version(rscript, limit);
    if version.is_none() && asked.elapsed() >= limit {
        return RProbe::default();
    }
    let mut probe = RProbe {
        version: version.or_else(|| ask_version(rscript, limit)),
        ..RProbe::default()
    };

    let pkg_expr = "ip <- installed.packages()[,c('Package','Version'),drop=FALSE]; cat(paste0(ip[,1],'=',ip[,2]), sep='\\n'); cat('__BLAS__=', extSoftVersion()[['BLAS']], '\\n', sep=''); cat('__LAPACK__=', La_library(), '\\n', sep='')";
    let Some((true, out, _)) = ask(rscript, &["--vanilla", "-e", pkg_expr], limit) else {
        return probe;
    };
    for line in String::from_utf8_lossy(&out).lines() {
        if let Some(v) = line.strip_prefix("__BLAS__=") {
            if !v.trim().is_empty() {
                probe.blas_info = Some(v.trim().to_string());
            }
        } else if let Some(v) = line.strip_prefix("__LAPACK__=") {
            if !v.trim().is_empty() {
                probe.lapack_info = Some(v.trim().to_string());
            }
        } else if let Some((name, ver)) = line.split_once('=') {
            if !name.trim().is_empty() {
                probe.packages.push(RPackageInfo {
                    name: name.trim().to_string(),
                    version: ver.trim().to_string(),
                });
            }
        }
    }
    probe
}

/// The state of R on this computer, using `probe` to question the Rscript that was found.
pub fn detect_r_runtime(
    configured_path: Option<&Path>,
    required_packages: &[&str],
    probe: impl FnOnce(&Path) -> RProbe,
) -> RuntimeSnapshot {
    let host = measure_host_telemetry();
    let measured_at = chrono::Utc::now().to_rfc3339();
    let Some(rscript) = find_rscript_executable(configured_path) else {
        return RuntimeSnapshot {
            r_available: false,
            r_problem: Some(RProblem::Missing),
            rscript_path: configured_path.map(|p| p.display().to_string()),
            r_version: None,
            blas_info: None,
            lapack_info: None,
            packages: vec![],
            missing_required_packages: required_packages.iter().map(|s| (*s).to_string()).collect(),
            detection_note: "Rscript not found. Thesis Studio never installs or modifies R automatically; configure an existing R installation or use synthetic fixture smoke tests.".into(),
            measured_at,
            host,
        };
    };

    let RProbe {
        version: r_version,
        blas_info,
        lapack_info,
        packages,
    } = probe(&rscript);

    let missing_required_packages: Vec<String> = required_packages
        .iter()
        .filter(|req| !packages.iter().any(|p| p.name == **req))
        .map(|s| (*s).to_string())
        .collect();

    // Rscript.exe tells its version even when the R behind it cannot start, so the libraries count too.
    let r_problem = if r_version.is_none() || packages.is_empty() {
        Some(RProblem::Broken)
    } else {
        r_version
            .as_deref()
            .and_then(first_version)
            .is_some_and(|v| v[0] < OLDEST_R)
            .then_some(RProblem::TooOld)
    };

    RuntimeSnapshot {
        r_available: r_problem.is_none(),
        r_problem,
        rscript_path: Some(rscript.display().to_string()),
        r_version,
        blas_info,
        lapack_info,
        packages,
        missing_required_packages,
        detection_note: match r_problem {
            None => "Detected read-only via Rscript --version and installed.packages().",
            Some(RProblem::TooOld) => "This R is too old. The app needs R 4.0 or newer.",
            Some(_) => "R was found, but it did not start.",
        }
        .into(),
        measured_at,
        host,
    }
}

pub type RenvLockParsed = (
    String,
    String,
    Option<String>,
    std::collections::BTreeMap<String, (String, String)>,
);

/// Read-only parser for `renv.lock`. Never executes R or modifies packages.
pub fn read_renv_lock(root: &Path) -> Option<RenvLockParsed> {
    let lock_path = crate::security::canonicalize_within(root, Path::new("renv.lock")).ok()?;
    let (sha, _) =
        crate::security::sha256_file(&lock_path, crate::security::MAX_HASH_BYTES).ok()?;
    let raw = std::fs::read_to_string(&lock_path).ok()?;
    let val: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let locked_r_version = val
        .get("R")
        .and_then(|r| r.get("Version"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let mut pkgs = std::collections::BTreeMap::new();
    if let Some(obj) = val.get("Packages").and_then(|p| p.as_object()) {
        for (name, info) in obj {
            let ver = info
                .get("Version")
                .and_then(|v| v.as_str())
                .unwrap_or("unknown")
                .to_string();
            let src = info
                .get("Source")
                .and_then(|v| v.as_str())
                .unwrap_or("renv.lock")
                .to_string();
            pkgs.insert(name.clone(), (ver, src));
        }
    }
    Some(("renv.lock".into(), sha, locked_r_version, pkgs))
}

/// Compare installed R/packages read-only against adapter requirements and optional `renv.lock`.
/// Generates reviewable setup commands without ever auto-installing or modifying R.
pub fn audit_workspace_environment(
    workspace_id: &str,
    root: &Path,
    required_packages: &[String],
    runtime: &RuntimeSnapshot,
) -> crate::models::EnvironmentAuditReport {
    use crate::models::{EnvironmentAuditReport, PackageAuditItem};
    let audited_at = chrono::Utc::now().to_rfc3339();
    let renv_parsed = read_renv_lock(root);
    let (renv_lock_path, renv_lock_sha256, r_version_locked, locked_pkgs) = match renv_parsed {
        Some((p, s, rv, m)) => (Some(p), Some(s), rv, m),
        None => (None, None, None, std::collections::BTreeMap::new()),
    };

    let mut targets: std::collections::BTreeMap<String, (Option<String>, String)> =
        std::collections::BTreeMap::new();
    for (name, (ver, src)) in &locked_pkgs {
        targets.insert(
            name.clone(),
            (Some(ver.clone()), format!("renv.lock ({src})")),
        );
    }
    for req in required_packages {
        targets
            .entry(req.clone())
            .or_insert_with(|| (None, "adapter_required".into()));
    }

    let mut packages = Vec::new();
    let mut matched_count = 0usize;
    let mut mismatch_count = 0usize;
    let mut missing_count = 0usize;
    let mut missing_names = Vec::new();

    for (name, (req_ver, source)) in targets {
        let inst = runtime
            .packages
            .iter()
            .find(|p| p.name == name)
            .map(|p| p.version.clone());
        let status = match (&req_ver, &inst) {
            (_, None) => {
                missing_count += 1;
                missing_names.push(name.clone());
                "missing"
            }
            (Some(rv), Some(iv)) if rv != iv => {
                mismatch_count += 1;
                "version_mismatch"
            }
            _ => {
                matched_count += 1;
                "match"
            }
        };
        packages.push(PackageAuditItem {
            name,
            required_version: req_ver,
            installed_version: inst,
            source,
            status: status.into(),
        });
    }

    let r_version_status = if !runtime.r_available {
        "r_not_detected"
    } else if let Some(ref locked) = r_version_locked {
        let inst_str = runtime.r_version.as_deref().unwrap_or("");
        if inst_str.contains(locked.as_str()) {
            "match"
        } else {
            "mismatch"
        }
    } else {
        "no_lockfile"
    }
    .into();

    let mut suggested_r_commands = Vec::new();
    if renv_lock_path.is_some() && (missing_count > 0 || mismatch_count > 0) {
        suggested_r_commands.push(
            "# Option A: Restore exact locked versions from renv.lock (run manually in R):".into(),
        );
        suggested_r_commands.push("renv::restore(prompt = TRUE)".into());
    }
    if !missing_names.is_empty() {
        let quoted: Vec<String> = missing_names.iter().map(|n| format!("\"{n}\"")).collect();
        suggested_r_commands.push(
            "# Option B: Install missing packages manually from CRAN (review versions first):"
                .into(),
        );
        suggested_r_commands.push(format!("install.packages(c({}))", quoted.join(", ")));
    }
    if suggested_r_commands.is_empty() && !runtime.r_available {
        suggested_r_commands.push("# Install your approved R runtime (e.g., R 4.6.2) externally, then re-scan in Settings.".into());
    }

    EnvironmentAuditReport {
        workspace_id: workspace_id.into(),
        r_available: runtime.r_available,
        r_version_installed: runtime.r_version.clone(),
        r_version_locked,
        r_version_status,
        renv_lock_path,
        renv_lock_sha256,
        packages,
        matched_count,
        mismatch_count,
        missing_count,
        suggested_r_commands,
        safety_notice: "Read-only audit. Thesis Studio never auto-installs or modifies R packages; review and run commands manually in your R console if desired.".into(),
        audited_at,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r_home(home: &Path) -> PathBuf {
        let bin = home.join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        std::fs::write(bin.join(RSCRIPT), "").unwrap();
        std::fs::write(bin.join("Rgui.exe"), "").unwrap();
        // The installer writes this last.
        std::fs::write(home.join("unins000.dat"), "").unwrap();
        bin.join(RSCRIPT)
    }

    #[test]
    fn reads_the_version_of_r_after_a_warning() {
        let line = "Rscript (R) version 4.6.2 (2026-10-31)";
        assert_eq!(version_line(line).as_deref(), Some(line));
        let warned = format!("\nWARNING: ignoring environment value of R_HOME\n{line}\n");
        assert_eq!(version_line(&warned).as_deref(), Some(line));
        assert_eq!(version_line("R could not start\n"), None);
    }

    #[test]
    fn picks_the_newest_complete_r_install() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("برامج R");
        for version in ["R-4.6.2", "R-4.10.0patched", "R-devel"] {
            r_home(&root.join(version));
        }
        // Uninstalled versions can leave an empty folder behind.
        std::fs::create_dir_all(root.join("R-5.0.0")).unwrap();
        // A folder that only the registry knows can have any name.
        let named = tmp.path().join("my own R");
        r_home(&named);

        let newest_one = root.join("R-4.10.0patched").join("bin").join(RSCRIPT);
        let mut homes = r_homes_in(&root);
        homes.push(named.clone());
        assert_eq!(newest(&homes), Some(newest_one.clone()));
        assert_eq!(newest(std::slice::from_ref(&named)), rscript_in(&named));
        assert!(newest(&r_homes_in(&root.join("absent"))).is_none());

        // Whatever the person points at, the same R is found.
        let home = root.join("R-4.6.2");
        let rscript = home.join("bin").join(RSCRIPT);
        for chosen in [
            home.clone(),
            home.join("bin"),
            rscript.clone(),
            home.join("bin").join("Rgui.exe"),
        ] {
            assert_eq!(
                rscript_at(&chosen),
                Some(rscript.clone()),
                "{}",
                chosen.display()
            );
        }
        assert_eq!(rscript_at(&root), Some(newest_one));
        assert_eq!(rscript_at(&home.join("unins000.dat")), None);
        assert_eq!(rscript_at(&root.join("absent")), None);
    }

    #[cfg(windows)]
    #[test]
    fn leaves_an_r_alone_while_it_is_being_installed() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().join("R-4.6.2");
        let rscript = r_home(&home);
        std::fs::remove_file(home.join("unins000.dat")).unwrap();
        assert_eq!(newest(std::slice::from_ref(&home)), None);
        std::fs::write(home.join("unins000.dat"), "").unwrap();
        assert_eq!(newest(&[home]), Some(rscript));
    }

    #[test]
    fn says_why_r_cannot_be_used() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().join("R-4.6.2");
        r_home(&home);
        let look = |version: Option<&str>, starts: bool| {
            let probe = RProbe {
                version: version.map(String::from),
                packages: if starts {
                    vec![RPackageInfo {
                        name: "stats".into(),
                        version: "4".into(),
                    }]
                } else {
                    vec![]
                },
                ..RProbe::default()
            };
            detect_r_runtime(Some(&home), &[], |_| probe).r_problem
        };
        assert_eq!(
            look(Some("Rscript (R) version 4.6.2 (2026-10-31)"), true),
            None
        );
        assert_eq!(
            look(
                Some("R scripting front-end version 3.6.3 (2020-02-29)"),
                true
            ),
            Some(RProblem::TooOld)
        );
        // Rscript.exe answers although the R behind it does not start.
        assert_eq!(
            look(Some("Rscript (R) version 4.6.2 (2026-10-31)"), false),
            Some(RProblem::Broken)
        );
        assert_eq!(look(None, false), Some(RProblem::Broken));
        let absent = detect_r_runtime(Some(&tmp.path().join("absent")), &[], |_| {
            unreachable!("there is nothing to ask")
        });
        assert_eq!(absent.r_problem, Some(RProblem::Missing));
        assert!(!absent.r_available);
    }
}
