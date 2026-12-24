use crate::models::{HostTelemetry, RPackageInfo, RuntimeSnapshot};
use std::path::{Path, PathBuf};
use std::process::Command;
use sysinfo::System;

pub fn measure_host_telemetry() -> HostTelemetry {
    let mut sys = System::new_all();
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

fn find_rscript_executable(configured: Option<&Path>) -> Option<PathBuf> {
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
    None
}

/// Read-only detection of Rscript version and installed packages. Never installs or modifies R.
pub fn detect_r_runtime(
    configured_path: Option<&Path>,
    required_packages: &[&str],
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
            detection_note: "Rscript not found on PATH. Thesis Studio never installs or modifies R automatically; configure an existing R installation or use synthetic fixture smoke tests.".into(),
            measured_at,
            host,
        };
    };

    // Rscript --version writes to stderr on older R and stdout on newer R.
    let ver_out = Command::new(&rscript).arg("--version").output();
    let r_version = match ver_out {
        Ok(out) => {
            let combined = format!(
                "{}{}",
                String::from_utf8_lossy(&out.stdout),
                String::from_utf8_lossy(&out.stderr)
            );
            let line = combined.lines().next().unwrap_or("").trim().to_string();
            if line.is_empty() {
                None
            } else {
                Some(line)
            }
        }
        Err(_) => None,
    };

    let pkg_expr = "ip <- installed.packages()[,c('Package','Version'),drop=FALSE]; cat(paste0(ip[,1],'=',ip[,2]), sep='\\n'); cat('__BLAS__=', extSoftVersion()[['BLAS']], '\\n', sep=''); cat('__LAPACK__=', extSoftVersion()[['LAPACK']], '\\n', sep='')";
    let pkg_out = Command::new(&rscript)
        .args(["--vanilla", "-e", pkg_expr])
        .output();

    let mut packages = Vec::new();
    let mut blas_info = None;
    let mut lapack_info = None;

    if let Ok(out) = pkg_out {
        if out.status.success() {
            for line in String::from_utf8_lossy(&out.stdout).lines() {
                if let Some(v) = line.strip_prefix("__BLAS__=") {
                    if !v.trim().is_empty() {
                        blas_info = Some(v.trim().to_string());
                    }
                } else if let Some(v) = line.strip_prefix("__LAPACK__=") {
                    if !v.trim().is_empty() {
                        lapack_info = Some(v.trim().to_string());
                    }
                } else if let Some((name, ver)) = line.split_once('=') {
                    if !name.trim().is_empty() {
                        packages.push(RPackageInfo {
                            name: name.trim().to_string(),
                            version: ver.trim().to_string(),
                        });
                    }
                }
            }
        }
    }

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
