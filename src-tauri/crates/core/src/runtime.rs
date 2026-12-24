use crate::models::{HostTelemetry, RPackageInfo, RuntimeSnapshot};
use std::path::{Path, PathBuf};
use std::process::Command;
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

pub fn find_rscript_executable(configured: Option<&Path>) -> Option<PathBuf> {
    if let Some(p) = configured {
        if p.is_file() {
            return Some(p.to_path_buf());
        }
        return None;
    }
    // Check PATH without mutating it.
    let bin_name = if cfg!(windows) {
        "Rscript.exe"
    } else {
        "Rscript"
    };
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            let candidate = dir.join(bin_name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    // The Windows R installer does not add R to PATH.
    if cfg!(windows) {
        return ["ProgramFiles", "LOCALAPPDATA"]
            .iter()
            .filter_map(std::env::var_os)
            .map(PathBuf::from)
            .flat_map(|base| [base.join("R"), base.join("Programs").join("R")])
            .find_map(|dir| newest_installed_rscript(&dir));
    }
    None
}

/// Newest `R-x.y.z/bin/Rscript.exe` under a Windows R install folder.
fn newest_installed_rscript(r_dir: &Path) -> Option<PathBuf> {
    std::fs::read_dir(r_dir)
        .ok()?
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            let version = name
                .strip_prefix("R-")?
                .split('.')
                .map(|part| part.parse::<u32>().ok())
                .collect::<Option<Vec<_>>>()?;
            let rscript = entry.path().join("bin").join("Rscript.exe");
            rscript.is_file().then_some((version, rscript))
        })
        .max()
        .map(|(_, rscript)| rscript)
}

/// What the installed R says about itself. Asking takes R two start-ups, so callers may keep the answer.
#[derive(Debug, Clone, Default)]
pub struct RProbe {
    pub version: Option<String>,
    pub blas_info: Option<String>,
    pub lapack_info: Option<String>,
    pub packages: Vec<RPackageInfo>,
}

/// Rscript without the console window Windows would otherwise flash over the app.
fn quiet_command(program: &Path) -> Command {
    #[cfg_attr(not(windows), allow(unused_mut))]
    let mut cmd = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(windows_sys::Win32::System::Threading::CREATE_NO_WINDOW);
    }
    cmd
}

/// Read-only: asks Rscript for its version and installed packages. Never installs or modifies R.
pub fn probe_r(rscript: &Path) -> RProbe {
    let mut probe = RProbe::default();
    // Rscript --version writes to stderr on older R and stdout on newer R.
    if let Ok(out) = quiet_command(rscript).arg("--version").output() {
        let combined = format!(
            "{}{}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        );
        let line = combined.lines().next().unwrap_or("").trim();
        if !line.is_empty() {
            probe.version = Some(line.to_string());
        }
    }

    let pkg_expr = "ip <- installed.packages()[,c('Package','Version'),drop=FALSE]; cat(paste0(ip[,1],'=',ip[,2]), sep='\\n'); cat('__BLAS__=', extSoftVersion()[['BLAS']], '\\n', sep=''); cat('__LAPACK__=', La_library(), '\\n', sep='')";
    let Ok(out) = quiet_command(rscript)
        .args(["--vanilla", "-e", pkg_expr])
        .output()
    else {
        return probe;
    };
    if !out.status.success() {
        return probe;
    }
    for line in String::from_utf8_lossy(&out.stdout).lines() {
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

    RuntimeSnapshot {
        r_available: r_version.is_some(),
        rscript_path: Some(rscript.display().to_string()),
        r_version,
        blas_info,
        lapack_info,
        packages,
        missing_required_packages,
        detection_note: "Detected read-only via Rscript --version and installed.packages().".into(),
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

    #[test]
    fn picks_the_newest_complete_r_install() {
        let root = std::env::temp_dir().join(format!("thesis-studio-r-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        for version in ["R-4.6.2", "R-4.10.0", "R-devel"] {
            let bin = root.join(version).join("bin");
            std::fs::create_dir_all(&bin).unwrap();
            std::fs::write(bin.join("Rscript.exe"), "").unwrap();
        }
        // Uninstalled versions can leave an empty folder behind.
        std::fs::create_dir_all(root.join("R-5.0.0")).unwrap();

        let found = newest_installed_rscript(&root).unwrap();
        assert_eq!(found, root.join("R-4.10.0").join("bin").join("Rscript.exe"));
        assert!(newest_installed_rscript(&root.join("absent")).is_none());
        std::fs::remove_dir_all(&root).unwrap();
    }
}
