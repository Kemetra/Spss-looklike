use crate::models::{
    Artifact, PassportDiff, PassportFieldDiff, ReproducibilityPassport, RunRecord, RuntimeSnapshot,
    Workspace,
};
use crate::security::sha256_bytes;
use std::collections::BTreeMap;

fn compute_passport_sha256(p: &ReproducibilityPassport) -> String {
    let mut clone = p.clone();
    clone.passport_sha256 = String::new();
    let json = serde_json::to_string(&clone).unwrap_or_default();
    sha256_bytes(json.as_bytes())
}

/// Build an immutable ReproducibilityPassport from demonstrably known run/runtime metadata.
/// Explicitly lists unknown/missing fields instead of fabricating them.
#[allow(clippy::too_many_arguments)]
pub fn build_passport(
    workspace: &Workspace,
    run: &RunRecord,
    runtime: &RuntimeSnapshot,
    required_packages: &[&str],
    artifacts: &[Artifact],
    source_hashes: BTreeMap<String, String>,
    command_summary: String,
    origin: &str,
) -> ReproducibilityPassport {
    let mut unknown_fields = Vec::new();
    if runtime.r_version.is_none() {
        unknown_fields.push("r_version".into());
    }
    if runtime.blas_info.is_none() {
        unknown_fields.push("blas_lapack".into());
    }
    let mut relevant_packages = BTreeMap::new();
    for pkg in required_packages {
        if let Some(found) = runtime.packages.iter().find(|p| p.name == *pkg) {
            relevant_packages.insert(found.name.clone(), found.version.clone());
        } else {
            unknown_fields.push(format!("package:{pkg}"));
        }
    }
    let seed_rng = if origin == "imported_historical" {
        unknown_fields.push("seed_rng".into());
        None
    } else {
        Some("adapter_manifest_configured".into())
    };
    if run.output_dir_rel.is_none() {
        unknown_fields.push("output_dir_rel".into());
    }
    if source_hashes.is_empty() {
        unknown_fields.push("source_hashes".into());
    }

    let mut artifact_hashes = BTreeMap::new();
    for a in artifacts
        .iter()
        .filter(|a| a.run_id.as_deref() == Some(run.id.as_str()))
    {
        artifact_hashes.insert(a.relative_path.clone(), a.sha256.clone());
    }

    let mut p = ReproducibilityPassport {
        id: format!("pass:{}", run.id),
        workspace_id: workspace.id.clone(),
        run_id: run.id.clone(),
        schema_version: "1.0".into(),
        origin: origin.into(),
        adapter_id: workspace.adapter_id.clone(),
        adapter_version: run.adapter_version.clone(),
        analysis_id: run.analysis_id.clone(),
        r_version: runtime.r_version.clone(),
        os_arch: format!("{}/{}", runtime.host.os, runtime.host.arch),
        blas_lapack: runtime.blas_info.clone(),
        relevant_packages,
        seed_rng,
        command_summary,
        workers: run.workers,
        source_hashes,
        artifact_hashes,
        parent_checkpoint: run.resume_from_rel.clone(),
        started_at: run.started_at.clone(),
        sealed_at: run.finished_at.clone().or_else(|| {
            if origin == "imported_historical" {
                Some(chrono::Utc::now().to_rfc3339())
            } else {
                None
            }
        }),
        unknown_fields,
        renv_lock_sha256: None,
        locked_packages_count: None,
        passport_sha256: String::new(),
    };
    p.passport_sha256 = compute_passport_sha256(&p);
    p
}

/// Attach read-only renv.lock hash & count and recompute the sealed passport SHA256.
pub fn attach_renv_metadata(
    passport: &mut ReproducibilityPassport,
    renv_lock_sha256: Option<String>,
    locked_packages_count: Option<usize>,
) {
    passport.renv_lock_sha256 = renv_lock_sha256;
    passport.locked_packages_count = locked_packages_count;
    passport.passport_sha256 = compute_passport_sha256(passport);
}

/// Compare two reproducibility passports read-only.
pub fn compare_passports(
    left: &ReproducibilityPassport,
    right: &ReproducibilityPassport,
) -> PassportDiff {
    let mut diffs = Vec::new();
    let mut has_diff = false;
    let mut has_unknown = false;
    let mut incompatible = false;

    let mut push_field = |field: &str, l: Option<&str>, r: Option<&str>, critical: bool| {
        let lv = l.unwrap_or("UNKNOWN");
        let rv = r.unwrap_or("UNKNOWN");
        let cls = if l.is_none() || r.is_none() {
            has_unknown = true;
            "unknown"
        } else if lv == rv {
            "same"
        } else {
            has_diff = true;
            if critical {
                incompatible = true;
            }
            "different"
        };
        diffs.push(PassportFieldDiff {
            field: field.into(),
            left_value: lv.into(),
            right_value: rv.into(),
            classification: cls.into(),
        });
    };

    push_field(
        "adapter_id",
        Some(&left.adapter_id),
        Some(&right.adapter_id),
        true,
    );
    push_field(
        "analysis_id",
        Some(&left.analysis_id),
        Some(&right.analysis_id),
        true,
    );
    push_field(
        "adapter_version",
        Some(&left.adapter_version),
        Some(&right.adapter_version),
        false,
    );
    push_field(
        "r_version",
        left.r_version.as_deref(),
        right.r_version.as_deref(),
        false,
    );
    push_field(
        "renv_lock_sha256",
        left.renv_lock_sha256.as_deref(),
        right.renv_lock_sha256.as_deref(),
        false,
    );
    let lp = serde_json::to_string(&left.relevant_packages).unwrap_or_default();
    let rp = serde_json::to_string(&right.relevant_packages).unwrap_or_default();
    push_field("relevant_packages", Some(&lp), Some(&rp), false);
    push_field("os_arch", Some(&left.os_arch), Some(&right.os_arch), false);
    push_field(
        "blas_lapack",
        left.blas_lapack.as_deref(),
        right.blas_lapack.as_deref(),
        false,
    );
    push_field(
        "seed_rng",
        left.seed_rng.as_deref(),
        right.seed_rng.as_deref(),
        false,
    );
    push_field(
        "workers",
        Some(&left.workers.to_string()),
        Some(&right.workers.to_string()),
        false,
    );

    let ls = serde_json::to_string(&left.source_hashes).unwrap_or_default();
    let rs = serde_json::to_string(&right.source_hashes).unwrap_or_default();
    push_field("source_hashes", Some(&ls), Some(&rs), true);

    let overall = if incompatible {
        "incompatible"
    } else if has_unknown {
        "unknown_metadata"
    } else if has_diff {
        "documented_differences"
    } else {
        "same_spec_and_runtime"
    };

    PassportDiff {
        left_id: left.id.clone(),
        right_id: right.id.clone(),
        overall: overall.into(),
        diffs,
        caveat: "Matching hashes and runtime versions support reproducibility, but do NOT prove identical numeric results; verify numeric parity in Comparison Studio.".into(),
    }
}
