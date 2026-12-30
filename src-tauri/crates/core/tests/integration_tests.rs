use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
#[cfg(unix)]
use std::process::Command;
use std::time::{Duration, Instant};
use tempfile::tempdir;
use thesis_studio_core::archive;
use thesis_studio_core::models::{
    ComparabilityCategory, ComparisonSpec, ProcessStatus, RunRecord, RunRequest, ScientificStatus,
    WorkspaceHealth,
};
use thesis_studio_core::runner::{associate_output_dir, BoundedLogTailer};
#[cfg(unix)]
use thesis_studio_core::runner::{query_process_identity, terminate_verified_process_group};
use thesis_studio_core::security::{canonicalize_within, sha256_file, MAX_HASH_BYTES};
use thesis_studio_core::AppService;
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

fn copy_dir_all(src: &Path, dst: &Path) {
    fs::create_dir_all(dst).unwrap();
    for entry in fs::read_dir(src).unwrap().flatten() {
        let ty = entry.file_type().unwrap();
        let target = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_all(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), &target).unwrap();
        }
    }
}

fn fixture_root(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../..")
        .join("fixtures")
        .join(name)
}

/// Smoke tests cover the built-in fixture runner, which is only used when R is absent.
fn use_smoke_runner(svc: &AppService) {
    svc.set_rscript_path(Some("/nonexistent/Rscript".into()))
        .unwrap();
}

fn snapshot_hashes(root: &Path, rels: &[&str]) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    for r in rels {
        let (sha, _) = sha256_file(&root.join(r), MAX_HASH_BYTES).unwrap();
        map.insert((*r).to_string(), sha);
    }
    map
}

#[test]
fn t01_scientific_integrity_gates_and_source_immutability() {
    let tmp = tempdir().unwrap();
    let ws_dir = tmp.path().join("garden_copy");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    let tracked = [
        "R/config.R",
        "R/run_garden.R",
        "docs/Garden_Plan_v1.md",
        "docs/Garden_Freeze_Record.md",
        "manifest.json",
    ];
    let before = snapshot_hashes(&ws_dir, &tracked);

    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();
    assert_eq!(ov.workspace.health, WorkspaceHealth::Ready);
    // Fictional fixture counts must come from metadata, NOT from the program.
    assert_eq!(
        ov.workspace.observed_counts.get("retest_people"),
        Some(&140)
    );
    assert_eq!(
        ov.workspace.observed_counts.get("invited_people"),
        Some(&2400)
    );

    // Everything with an approval MUST be blocked when approval flags are FALSE.
    for blocked_id in ["gd_main", "gd_main_resume", "gd_season", "gd_resample"] {
        let item = ov
            .catalog
            .iter()
            .find(|c| c.definition.id == blocked_id)
            .unwrap();
        assert!(!item.gate.can_launch, "{blocked_id} must be blocked");
        let err = svc.launch_run(RunRequest {
            workspace_id: ov.workspace.id.clone(),
            analysis_id: blocked_id.into(),
            workers: 2,
            resume_from: None,
            purpose: "Unauthorized attempt".into(),
            confirmed: true,
            exploratory_ack: None,
        });
        assert!(err.is_err(), "Launching {blocked_id} must fail closed");
    }

    // Disabled conditional methods remain disabled.
    for dis in [
        "gd_imputation",
        "gd_diary",
        "gd_pls",
        "gd_forecast",
        "gd_factors",
    ] {
        let item = ov.catalog.iter().find(|c| c.definition.id == dis).unwrap();
        assert!(item.definition.disabled_permanent);
        assert!(!item.gate.can_launch);
    }

    // Unconfirmed smoke launch MUST be refused even when gate passes.
    assert!(svc
        .launch_run(RunRequest {
            workspace_id: ov.workspace.id.clone(),
            analysis_id: "garden_ready".into(),
            workers: 2,
            resume_from: None,
            purpose: "Missing confirmation".into(),
            confirmed: false,
            exploratory_ack: None,
        })
        .is_err());

    // Source files byte-identical after import + rejected launches + report generation.
    let _ = svc.generate_report(&ov.workspace.id, "draft").unwrap();
    let after = snapshot_hashes(&ws_dir, &tracked);
    assert_eq!(
        before, after,
        "Frozen source files must remain byte-for-byte unchanged"
    );
}

#[test]
fn t02_command_boundary_injection_traversal_symlink_and_unicode_paths() {
    let tmp = tempdir().unwrap();
    let ws_dir = tmp.path().join("دراسة بحثية space test");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    let outside = tmp.path().join("secret_outside.txt");
    fs::write(&outside, "top-secret").unwrap();

    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(&outside, ws_dir.join("escape_link.txt")).unwrap();
        let res = canonicalize_within(&ws_dir, Path::new("escape_link.txt"));
        assert!(res.is_err(), "Symlink escape must be rejected");
    }

    assert!(canonicalize_within(&ws_dir, Path::new("../secret_outside.txt")).is_err());
    assert!(canonicalize_within(&ws_dir, &outside).is_err());

    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();
    assert_eq!(ov.workspace.health, WorkspaceHealth::Ready);

    // Stage injection & invalid workers rejected.
    assert!(svc
        .preview_command(&ov.workspace.id, "06; system('id')", 1, None)
        .is_err());
    assert!(svc
        .preview_command(&ov.workspace.id, "garden_ready", 0, None)
        .is_err());
    assert!(svc
        .preview_command(&ov.workspace.id, "garden_ready", 99, None)
        .is_err());
    assert!(svc
        .preview_command(
            &ov.workspace.id,
            "gd_resample",
            2,
            Some("../../secret_outside.txt")
        )
        .is_err());
}

#[test]
fn t03_smoke_job_lifecycle_competing_run_and_orphan_recovery() {
    let tmp = tempdir().unwrap();
    let ws_dir = tmp.path().join("garden_smoke");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    let mut svc = AppService::open_in_memory(None).unwrap();
    svc.set_smoke_step_delay(Duration::from_millis(25));
    use_smoke_runner(&svc);
    let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();

    let run = svc
        .launch_run(RunRequest {
            workspace_id: ov.workspace.id.clone(),
            analysis_id: "garden_ready".into(),
            workers: 3,
            resume_from: None,
            purpose: "Automated smoke proof".into(),
            confirmed: true,
            exploratory_ack: None,
        })
        .unwrap();

    // Competing run denied immediately while active.
    let competing = svc.launch_run(RunRequest {
        workspace_id: ov.workspace.id.clone(),
        analysis_id: "garden_ready".into(),
        workers: 1,
        resume_from: None,
        purpose: "Should fail competing".into(),
        confirmed: true,
        exploratory_ack: None,
    });
    assert!(competing.is_err(), "Competing active job must be blocked");

    // Wait for deterministic smoke completion.
    let deadline = Instant::now() + Duration::from_secs(10);
    while Instant::now() < deadline {
        if svc.active_run().unwrap().is_none() {
            break;
        }
        std::thread::sleep(Duration::from_millis(30));
    }
    let ov_after = svc.get_workspace_overview(&ov.workspace.id).unwrap();
    let done = ov_after.runs.iter().find(|r| r.id == run.id).unwrap();
    assert_eq!(done.process_status, ProcessStatus::FinishedProcess);
    // Process exit 0 NEVER promotes to Verified!
    assert_eq!(done.scientific_status, ScientificStatus::ReviewRequired);
    assert!(done.status_markers.contains(&"COMPLETED_STAGE".to_string()));
    assert!(done.checkpoint_count == Some(3) && done.checkpoint_total == Some(3));
    assert!(ov_after
        .artifacts
        .iter()
        .any(|a| a.relative_path.ends_with("garden_smoke_summary.csv")));

    let logs = svc.get_run_logs(&run.id).unwrap();
    assert!(logs.lines.iter().any(|l| l.contains("KNOWHOW")));
    assert!(logs.lines.iter().any(|l| l.contains("SHARING")));
    assert!(logs.lines.iter().any(|l| l.contains("CALM")));

    // Output association stays ambiguous if multiple new dirs appear.
    let (assoc, state) =
        associate_output_dir(&["a".into()], &["a".into(), "b".into(), "c".into()], None);
    assert!(assoc.is_none());
    assert_eq!(state, "ambiguous");

    // Stale/fake PID orphan recovery marks UnknownRecoveryRequired / Interrupted.
    let fake_orphan = RunRecord {
        id: "run:stale_pid".into(),
        workspace_id: ov.workspace.id.clone(),
        analysis_id: "gd_main".into(),
        adapter_version: "1.0.0".into(),
        origin: "launched".into(),
        process_status: ProcessStatus::Running,
        scientific_status: ScientificStatus::Unknown,
        runner_mode: "rscript".into(),
        workers: 2,
        pid: Some(999_999),
        process_start_time: Some(100),
        executable_path: Some("Rscript".into()),
        output_dir_rel: None,
        output_association: "none".into(),
        log_path_rel: None,
        exit_code: None,
        started_at: "2026-12-01T00:00:00Z".into(),
        finished_at: None,
        elapsed_ms: None,
        purpose: "Simulate crash".into(),
        block_progress: BTreeMap::new(),
        checkpoint_count: None,
        checkpoint_total: None,
        status_markers: vec![],
        warnings: vec![],
        parent_run_id: None,
        resume_from_rel: None,
        cancellation_supported: false,
        cancellation_note: "".into(),
        error_message: None,
    };
    svc.insert_run_for_test(&fake_orphan).unwrap();
    let recovered = svc.recover_all_orphaned_runs().unwrap();
    assert_eq!(recovered.len(), 1);
    assert_eq!(recovered[0].process_status, ProcessStatus::Interrupted);
}

#[cfg(unix)]
#[test]
fn t03b_unix_verified_process_group_cancellation_and_pid_guard() {
    use std::os::unix::process::CommandExt;
    let mut cmd = Command::new("sleep");
    cmd.arg("30");
    unsafe {
        cmd.pre_exec(|| {
            libc::setpgid(0, 0);
            Ok(())
        });
    }
    let mut child = cmd.spawn().unwrap();
    let pid = child.id();
    let (start, exe) = query_process_identity(pid).unwrap();

    // Wrong start_time must refuse cancellation (PID reuse protection).
    assert!(terminate_verified_process_group(pid, start + 9999, Some(&exe)).is_err());

    // Valid identity terminates only that process group.
    terminate_verified_process_group(pid, start, Some(&exe)).unwrap();
    let status = child.wait().unwrap();
    assert!(!status.success());
}

#[test]
fn t04_resume_fingerprint_validation() {
    let tmp = tempdir().unwrap();
    let ws_dir = tmp.path().join("garden_resume");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();

    // Compatible checkpoint manifest passes Provenance check (even though approval stays blocked).
    let prev_ok = svc
        .preview_command(
            &ov.workspace.id,
            "gd_resample",
            3,
            Some("outputs/20260609_180000_resample_partial"),
        )
        .unwrap();
    let prov_ok = prev_ok
        .gate
        .checks
        .iter()
        .find(|c| format!("{:?}", c.category) == "Provenance")
        .unwrap();
    assert_eq!(format!("{:?}", prov_ok.status), "Pass");
    assert!(
        !prev_ok.can_launch,
        "Approval gate still blocks the repeated samples"
    );

    // Mutate checkpoint source_config_sha256 -> Provenance MUST fail closed!
    let cp_path = ws_dir.join("outputs/20260609_180000_resample_partial/checkpoint_manifest.json");
    let raw = fs::read_to_string(&cp_path).unwrap();
    let mut json: serde_json::Value = serde_json::from_str(&raw).unwrap();
    json["source_config_sha256"] = serde_json::json!("deadbeef00000000");
    fs::write(&cp_path, serde_json::to_string_pretty(&json).unwrap()).unwrap();

    let prev_bad = svc
        .preview_command(
            &ov.workspace.id,
            "gd_resample",
            3,
            Some("outputs/20260609_180000_resample_partial"),
        )
        .unwrap();
    let prov_bad = prev_bad
        .gate
        .checks
        .iter()
        .find(|c| format!("{:?}", c.category) == "Provenance")
        .unwrap();
    assert_eq!(format!("{:?}", prov_bad.status), "Blocked");
}

#[test]
fn t05_and_t06_result_integrity_restricted_hidden_rds_metadata_only_and_sqlite_privacy() {
    let tmp = tempdir().unwrap();
    let ws_dir = tmp.path().join("garden_results");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    // Add malformed CSV and dummy .rds attachment inside outputs
    let bad_dir = ws_dir.join("outputs/20261209_090000_bad_csv");
    fs::create_dir_all(&bad_dir).unwrap();
    fs::write(bad_dir.join("malformed.csv"), "a,b,c\n1,2\n3,NA,4\n").unwrap();
    fs::write(
        bad_dir.join("model_dummy.rds"),
        b"NOT_DESERIALIZED_BINARY_RDS",
    )
    .unwrap();

    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();

    // RDS registered strictly as metadata_only (never parsed).
    let rds = ov
        .artifacts
        .iter()
        .find(|a| a.relative_path.ends_with(".rds"))
        .unwrap();
    assert_eq!(rds.artifact_type, "rds_attachment");
    assert_eq!(rds.parser_status, "metadata_only");
    assert!(svc.read_artifact_table(&rds.id, true).is_err());

    // Restricted artifact about single people blocked by default.
    let sens = ov
        .artifacts
        .iter()
        .find(|a| a.relative_path.contains("RESTRICTED"))
        .unwrap();
    assert!(svc.read_artifact_table(&sens.id, false).is_err());

    // Malformed CSV detected while preserving NA != 0.
    let bad = ov
        .artifacts
        .iter()
        .find(|a| a.relative_path.ends_with("malformed.csv"))
        .unwrap();
    let tbl = svc.read_artifact_table(&bad.id, false).unwrap();
    assert_eq!(tbl.malformed_rows, 1);
    assert!(tbl.rows[1][1].is_na);
    assert!(tbl.rows[1][1].numeric.is_none());

    // SQLite stores metadata tables only (zero raw observation tables).
    let tables = svc.db_table_names().unwrap();
    assert!(!tables
        .iter()
        .any(|t| t.contains("raw") || t.contains("observation") || t.contains("person")));

    // Report excludes restricted confidential rows.
    let rpt = svc.generate_report(&ov.workspace.id, "draft").unwrap();
    assert!(!rpt.markdown.contains("SYNTH_P0001"));
    assert!(rpt.markdown.contains("RESTRICTED_ARTIFACT_EXCLUDED"));
    // Deterministic regeneration matches content_sha256 identically.
    let rpt2 = svc.generate_report(&ov.workspace.id, "draft").unwrap();
    assert_eq!(rpt.content_sha256, rpt2.content_sha256);
}

#[test]
fn t07_generalization_second_study_eduwell_end_to_end() {
    let tmp = tempdir().unwrap();
    let ew_dir = tmp.path().join("eduwell_copy");
    copy_dir_all(&fixture_root("eduwell_fictional"), &ew_dir);

    let mut svc = AppService::open_in_memory(None).unwrap();
    svc.set_smoke_step_delay(Duration::from_millis(10));
    use_smoke_runner(&svc);
    let ov = svc.register_workspace(ew_dir.to_str().unwrap()).unwrap();
    assert_eq!(ov.workspace.adapter_id, "eduwell_2026");
    assert_eq!(ov.workspace.health, WorkspaceHealth::Ready);
    assert_eq!(
        ov.workspace.observed_counts.get("participating_students"),
        Some(&1240)
    );

    // Unsupported multilevel method stays disabled.
    let ml = ov
        .catalog
        .iter()
        .find(|c| c.definition.id == "ew03_multilevel")
        .unwrap();
    assert!(ml.definition.disabled_permanent);
    assert!(!ml.gate.can_launch);

    // Lineage works on EduWell EW-H1 without constants of the first study.
    let h1 = ov.hypotheses.iter().find(|h| h.code == "EW-H1").unwrap();
    let trace = svc
        .get_lineage(&ov.workspace.id, "hypothesis", &h1.id)
        .unwrap();
    assert!(trace
        .downstream
        .iter()
        .any(|n| n.entity_id == "ew02_regression"));

    // Run EduWell smoke check end-to-end.
    let run = svc
        .launch_run(RunRequest {
            workspace_id: ov.workspace.id.clone(),
            analysis_id: "ew00_smoke".into(),
            workers: 1,
            resume_from: None,
            purpose: "EduWell generality smoke".into(),
            confirmed: true,
            exploratory_ack: None,
        })
        .unwrap();
    let deadline = Instant::now() + Duration::from_secs(5);
    while Instant::now() < deadline && svc.active_run().unwrap().is_some() {
        std::thread::sleep(Duration::from_millis(20));
    }
    let ov2 = svc.get_workspace_overview(&ov.workspace.id).unwrap();
    assert!(ov2
        .artifacts
        .iter()
        .any(|a| a.relative_path.ends_with("eduwell_smoke_check.csv")));
    assert!(ov2
        .runs
        .iter()
        .any(|r| r.id == run.id && r.scientific_status == ScientificStatus::ReviewRequired));
}

#[test]
fn t09_bounded_log_tailer_and_truncation_handling() {
    let tmp = tempdir().unwrap();
    let log_file = tmp.path().join("big.log");
    let mut f = File::create(&log_file).unwrap();
    for i in 0..5000 {
        writeln!(f, "2026-12-24T00:00:00Z line={i} CHECKPOINT count=1/1").unwrap();
    }
    write!(f, "partial_without_newline").unwrap();
    f.flush().unwrap();

    let mut tailer = BoundedLogTailer::new();
    // Poll repeatedly to consume entire file in bounded chunks.
    for _ in 0..10 {
        let _ = tailer.poll_file(&log_file, None);
    }
    assert!(
        tailer.line_count() <= 2000,
        "Tailer must bound line retention"
    );
    assert!(
        tailer.retained_bytes() <= 512 * 1024,
        "Tailer must bound byte retention"
    );
    assert!(tailer.is_truncated());
    assert!(tailer.has_partial());

    // Simulate log truncation/rotation.
    fs::write(&log_file, "rotated line\n").unwrap();
    let snap = tailer.poll_file(&log_file, None);
    assert!(snap.lines.contains(&"rotated line".to_string()));
}

#[test]
fn t11_t12_lineage_append_only_revision_and_passport_diff() {
    let tmp = tempdir().unwrap();
    let ws_dir = tmp.path().join("garden_lin");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();

    let h1 = ov.hypotheses.iter().find(|h| h.code == "H1").unwrap();
    let fwd = svc
        .get_lineage(&ov.workspace.id, "hypothesis", &h1.id)
        .unwrap();
    assert!(fwd.downstream.iter().any(|n| n.entity_id == "gd_main"));
    assert!(fwd
        .upstream
        .iter()
        .any(|n| n.entity_type == "plan_revision"));

    // Reverse trace from a gd_main artifact reaches H1-H3 and plan_revision, never H4 (gd_scales).
    let s06_art = ov
        .artifacts
        .iter()
        .find(|a| a.relative_path.contains("_main_seq") && a.artifact_type == "csv_table")
        .unwrap();
    let rev = svc
        .get_lineage(&ov.workspace.id, "artifact", &s06_art.id)
        .unwrap();
    assert!(rev.upstream.iter().any(|n| n.entity_type == "run"));
    assert!(rev
        .upstream
        .iter()
        .any(|n| n.entity_type == "hypothesis" && n.label == "H1"));
    assert!(rev
        .upstream
        .iter()
        .any(|n| n.entity_type == "plan_revision"));
    assert!(
        !rev.upstream.iter().any(|n| n.label == "H4"),
        "H4 (gd_scales) must NOT leak into the reverse lineage"
    );

    // Append-only plan revision v2 does NOT mutate v1 links.
    let rev2 = svc
        .add_plan_revision(
            &ov.workspace.id,
            "v2.0",
            "Amendment after the factor models",
            "Appended revision",
        )
        .unwrap();
    let ov2 = svc.get_workspace_overview(&ov.workspace.id).unwrap();
    assert_eq!(ov2.plan_revisions.len(), 2);
    assert_eq!(rev2.supersedes_id, Some(ov.plan_revisions[0].id.clone()));

    // Passport diff classifies same vs different vs unknown honestly.
    let diff = svc
        .diff_passports(&ov.workspace.id, &ov.passports[0].id, &ov.passports[1].id)
        .unwrap();
    assert_eq!(diff.overall, "incompatible");
    assert!(diff
        .caveat
        .contains("do NOT prove identical numeric results"));
}

#[test]
fn t13_reconciliation_parity_drift_hc3_and_smartpls_incompatible() {
    let tmp = tempdir().unwrap();
    let ws_dir = tmp.path().join("garden_cmp");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();

    let find = |needle: &str| {
        ov.artifacts
            .iter()
            .find(|a| a.relative_path.contains(needle) && a.artifact_type == "csv_table")
            .unwrap()
            .id
            .clone()
    };

    let seq = find("_main_seq");
    let par = find("_main_par");
    let spss = find("spss_ols");
    let pls = find("smartpls_path");

    // 1. Seq vs Par: DirectlyComparable; 4 pass within 1e-8, SPACE intentionally drifts by 0.0057!
    let c_par = svc
        .run_comparison(ComparisonSpec {
            workspace_id: ov.workspace.id.clone(),
            purpose: "Seq vs Par".into(),
            left_artifact_id: seq.clone(),
            right_artifact_id: par,
            declared_tolerance: Some(1e-8),
            left_se_filter: Some("conventional_OLS".into()),
            right_se_filter: Some("conventional_OLS".into()),
        })
        .unwrap();
    assert_eq!(c_par.category, ComparabilityCategory::DirectlyComparable);
    let space_row = c_par
        .rows
        .iter()
        .find(|r| r.term_id == "SPACE" && r.statistic_key == "estimate")
        .unwrap();
    assert_eq!(space_row.match_status, "out_of_tolerance");
    let hours_row = c_par
        .rows
        .iter()
        .find(|r| r.term_id == "HOURS" && r.statistic_key == "estimate")
        .unwrap();
    assert_eq!(hours_row.match_status, "within_tolerance");

    // 2. R OLS vs SPSS OLS: all 5 terms match within 1e-8.
    let c_spss = svc
        .run_comparison(ComparisonSpec {
            workspace_id: ov.workspace.id.clone(),
            purpose: "R vs SPSS".into(),
            left_artifact_id: seq.clone(),
            right_artifact_id: spss,
            declared_tolerance: Some(1e-8),
            left_se_filter: Some("conventional_OLS".into()),
            right_se_filter: Some("conventional_OLS".into()),
        })
        .unwrap();
    assert_eq!(c_spss.category, ComparabilityCategory::DirectlyComparable);
    for term in ["HOURS", "KNOWHOW", "SHARING", "SPACE", "HOURS_X_KNOWHOW"] {
        let r = c_spss
            .rows
            .iter()
            .find(|row| row.term_id == term && row.statistic_key == "estimate")
            .unwrap();
        assert_eq!(
            r.match_status, "within_tolerance",
            "{term} should match within 1e-8"
        );
    }
    let ctrl = c_spss
        .rows
        .iter()
        .find(|row| row.term_id == "RENTED_HOME" && row.statistic_key == "estimate")
        .unwrap();
    assert_eq!(ctrl.match_status, "missing_right");

    // 3. R conventional OLS vs HC3: MUST NOT be directly comparable!
    let c_hc3 = svc
        .run_comparison(ComparisonSpec {
            workspace_id: ov.workspace.id.clone(),
            purpose: "OLS vs HC3".into(),
            left_artifact_id: seq.clone(),
            right_artifact_id: seq.clone(),
            declared_tolerance: Some(1e-8),
            left_se_filter: Some("conventional_OLS".into()),
            right_se_filter: Some("HC3".into()),
        })
        .unwrap();
    assert_eq!(
        c_hc3.category,
        ComparabilityCategory::DescriptiveSideBySideDifferentEstimands
    );
    assert!(c_hc3.rows.iter().all(|r| r.abs_diff.is_none()));

    // 4. R OLS vs SmartPLS (different estimand + N): MUST be side-by-side only!
    let c_pls = svc
        .run_comparison(ComparisonSpec {
            workspace_id: ov.workspace.id.clone(),
            purpose: "OLS vs SmartPLS".into(),
            left_artifact_id: seq,
            right_artifact_id: pls,
            declared_tolerance: Some(1e-8),
            left_se_filter: Some("conventional_OLS".into()),
            right_se_filter: Some("bootstrap_BCA".into()),
        })
        .unwrap();
    assert_eq!(
        c_pls.category,
        ComparabilityCategory::DescriptiveSideBySideDifferentEstimands
    );
}

#[test]
fn t14_archive_export_import_tamper_zipslip_executable_and_collision_rejection() {
    let tmp = tempdir().unwrap();
    let ws_dir = tmp.path().join("garden_arch");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();

    // Private export without acknowledgment blocked.
    let priv_zip = tmp.path().join("priv.zip");
    assert!(svc
        .export_archive(&ov.workspace.id, priv_zip.to_str().unwrap(), true, false)
        .is_err());

    // Default aggregate export omits restricted files & local absolute root_path.
    let zip_path = tmp.path().join("bundle.zip");
    let manifest = svc
        .export_archive(&ov.workspace.id, zip_path.to_str().unwrap(), false, false)
        .unwrap();
    assert_eq!(manifest.confidentiality, "aggregate_non_sensitive");
    assert!(!manifest.files.keys().any(|k| k.contains("RESTRICTED")));
    assert!(manifest.omissions.iter().any(|o| o.contains("RESTRICTED")));

    // A backup that cannot be put in place leaves what is there alone, and no draft of its own.
    let taken = tmp.path().join("taken.zip");
    fs::create_dir_all(taken.join("kept")).unwrap();
    let names = || {
        let mut names: Vec<_> = fs::read_dir(tmp.path())
            .unwrap()
            .map(|f| f.unwrap().file_name())
            .collect();
        names.sort();
        names
    };
    let before = names();
    assert!(svc
        .export_archive(&ov.workspace.id, taken.to_str().unwrap(), false, false)
        .is_err());
    assert!(taken.join("kept").is_dir());
    assert_eq!(names(), before);

    // Relocated import succeeds & verifies all SHA256s.
    let import_dir = tmp.path().join("relocated_import");
    let imp = archive::import_archive(&zip_path, &import_dir).unwrap();
    assert_eq!(imp.files_verified, manifest.files.len());
    assert_eq!(imp.source_data_status, "source_data_unavailable");

    // Collision refused on non-empty target directory.
    assert!(archive::import_archive(&zip_path, &import_dir).is_err());

    // Zip Slip traversal rejected.
    let slip_zip = tmp.path().join("slip.zip");
    {
        let f = File::create(&slip_zip).unwrap();
        let mut zw = ZipWriter::new(f);
        zw.start_file("../evil.txt", SimpleFileOptions::default())
            .unwrap();
        zw.write_all(b"evil").unwrap();
        zw.finish().unwrap();
    }
    assert!(archive::import_archive(&slip_zip, &tmp.path().join("slip_out")).is_err());

    // Executable script rejected.
    let exe_zip = tmp.path().join("exe.zip");
    {
        let f = File::create(&exe_zip).unwrap();
        let mut zw = ZipWriter::new(f);
        zw.start_file("archive_manifest.json", SimpleFileOptions::default())
            .unwrap();
        zw.write_all(b"{}").unwrap();
        zw.start_file("malicious.R", SimpleFileOptions::default())
            .unwrap();
        zw.write_all(b"system('id')").unwrap();
        zw.finish().unwrap();
    }
    assert!(archive::import_archive(&exe_zip, &tmp.path().join("exe_out")).is_err());

    // Tampered checksum rejected.
    let bad_zip = tmp.path().join("tampered.zip");
    {
        let f = File::create(&bad_zip).unwrap();
        let mut zw = ZipWriter::new(f);
        let m = serde_json::json!({
            "schemaVersion": "1.0",
            "exportId": "exp:bad",
            "workspaceId": "ws:1",
            "studyId": "s",
            "adapterId": "garden_2026",
            "adapterVersion": "1.0.0",
            "confidentiality": "aggregate_non_sensitive",
            "createdAt": "2026-12-24T00:00:00Z",
            "includesRawData": false,
            "includesExecutableScripts": false,
            "files": { "metadata/workspace.json": "0000000000000000000000000000000000000000000000000000000000000000" },
            "omissions": [],
            "sourceDependencies": []
        });
        zw.start_file("archive_manifest.json", SimpleFileOptions::default())
            .unwrap();
        zw.write_all(m.to_string().as_bytes()).unwrap();
        zw.start_file("metadata/workspace.json", SimpleFileOptions::default())
            .unwrap();
        zw.write_all(b"tampered!").unwrap();
        zw.finish().unwrap();
    }
    assert!(archive::import_archive(&bad_zip, &tmp.path().join("tampered_out")).is_err());
}

#[test]
fn t15_reopen_persistence_and_altered_manifest_hold() {
    let tmp = tempdir().unwrap();
    let db_path = tmp.path().join("persist_meta.sqlite");
    let ws_dir = tmp.path().join("garden_persist");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    let ws_id;
    let pass_count_before;
    let run_id;
    {
        let mut svc = AppService::open(&db_path, None).unwrap();
        svc.set_smoke_step_delay(Duration::from_millis(15));
        use_smoke_runner(&svc);
        let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();
        ws_id = ov.workspace.id.clone();
        let run = svc
            .launch_run(RunRequest {
                workspace_id: ws_id.clone(),
                analysis_id: "garden_ready".into(),
                workers: 2,
                resume_from: None,
                purpose: "Persistence check".into(),
                confirmed: true,
                exploratory_ack: None,
            })
            .unwrap();
        run_id = run.id.clone();
        let deadline = Instant::now() + Duration::from_secs(10);
        while Instant::now() < deadline && svc.active_run().unwrap().is_some() {
            std::thread::sleep(Duration::from_millis(20));
        }
        let ov_after = svc.get_workspace_overview(&ws_id).unwrap();
        pass_count_before = ov_after.passports.len();
    }

    // Reopen from on-disk SQLite and verify state survives unchanged without overwriting passports.
    {
        let svc2 = AppService::open(&db_path, None).unwrap();
        let ov2 = svc2.get_workspace_overview(&ws_id).unwrap();
        assert_eq!(ov2.workspace.health, WorkspaceHealth::Ready);
        assert!(ov2.runs.iter().any(|r| r.id == run_id));
        assert_eq!(ov2.passports.len(), pass_count_before);
        assert!(ov2
            .artifacts
            .iter()
            .any(|a| a.relative_path.ends_with("garden_smoke_summary.csv")));
        let h1 = ov2.hypotheses.iter().find(|h| h.code == "H1").unwrap();
        let trace = svc2.get_lineage(&ws_id, "hypothesis", &h1.id).unwrap();
        assert!(trace.downstream.iter().any(|n| n.entity_id == "gd_main"));

        // Mutate R/config.R -> Provenance gate MUST enter HOLD and block even smoke run.
        let cfg = ws_dir.join("R/config.R");
        let mut content = fs::read_to_string(&cfg).unwrap();
        content.push_str("\n# unauthorized mutation test\n");
        fs::write(&cfg, content).unwrap();

        let ov_hold = svc2.get_workspace_overview(&ws_id).unwrap();
        assert_eq!(ov_hold.workspace.health, WorkspaceHealth::Hold);
        let smoke = ov_hold
            .catalog
            .iter()
            .find(|c| c.definition.id == "garden_ready")
            .unwrap();
        assert!(
            !smoke.gate.can_launch,
            "Altered manifest must block even smoke tests"
        );
    }
}

#[test]
fn t16_real_subprocess_nonzero_exit_and_performance_metrics() {
    let tmp = tempdir().unwrap();

    // Real subprocess nonzero exit capture via Command + BoundedLogTailer.
    #[cfg(unix)]
    {
        let log_path = tmp.path().join("fail_subproc.log");
        let out_file = File::create(&log_path).unwrap();
        let err_file = out_file.try_clone().unwrap();
        let status = Command::new("/bin/sh")
            .args([
                "-c",
                "echo START fail_demo; echo ERROR: forced exit 2 >&2; exit 2",
            ])
            .stdout(out_file)
            .stderr(err_file)
            .status()
            .unwrap();
        assert_eq!(status.code(), Some(2));
        let mut tailer = BoundedLogTailer::new();
        let snap = tailer.poll_file(&log_path, None);
        assert!(snap.lines.iter().any(|l| l.contains("START fail_demo")));
        assert!(snap
            .warnings
            .iter()
            .any(|l| l.contains("ERROR: forced exit 2")));
    }

    // Performance check: tailing 5,000 log lines stays bounded and fast (< 500ms).
    let big_log = tmp.path().join("perf_5000.log");
    {
        let mut f = File::create(&big_log).unwrap();
        for i in 0..5000 {
            writeln!(
                f,
                "2026-12-24T12:00:00Z INFO row={i} CHECKPOINT count={}/5000",
                i + 1
            )
            .unwrap();
        }
    }
    let start = Instant::now();
    let mut tailer = BoundedLogTailer::new();
    for _ in 0..10 {
        let _ = tailer.poll_file(&big_log, None);
    }
    let elapsed = start.elapsed();
    assert!(
        elapsed < Duration::from_millis(500),
        "Bounded log tailing took too long: {elapsed:?}"
    );
    assert!(tailer.line_count() <= 2000);
    assert!(tailer.retained_bytes() <= 512 * 1024);
}

#[test]
fn t17_academic_docx_and_printable_html_export() {
    use std::io::Read;
    let tmp = tempdir().unwrap();
    let ws_dir = tmp.path().join("garden_docx");
    let out_dir = tmp.path().join("exports");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();

    let en1 = svc
        .export_academic_bundle(&ov.workspace.id, out_dir.to_str().unwrap(), "en", "draft")
        .unwrap();
    let en2 = svc
        .export_academic_bundle(&ov.workspace.id, out_dir.to_str().unwrap(), "en", "draft")
        .unwrap();
    assert_eq!(
        en1.docx_sha256, en2.docx_sha256,
        "DOCX export must be deterministic on identical input"
    );
    assert!(en1.included_table_count >= 1);
    assert!(en1.excluded_restricted_count >= 1);

    // Inspect EN docx zip archive and word/document.xml
    let f = File::open(&en1.docx_path).unwrap();
    let mut za = zip::ZipArchive::new(f).unwrap();
    let mut doc_xml = String::new();
    za.by_name("word/document.xml")
        .unwrap()
        .read_to_string(&mut doc_xml)
        .unwrap();
    assert!(doc_xml.contains("Table 1"));
    assert!(doc_xml.contains("NA"));
    assert!(
        !doc_xml.contains("RESTRICTED_FICTIONAL_ROW_HIDDEN_BY_DEFAULT"),
        "Restricted rows must never appear in DOCX export"
    );

    // Export AR bundle and verify bidi tags
    let ar = svc
        .export_academic_bundle(&ov.workspace.id, out_dir.to_str().unwrap(), "ar", "draft")
        .unwrap();
    let f_ar = File::open(&ar.docx_path).unwrap();
    let mut za_ar = zip::ZipArchive::new(f_ar).unwrap();
    let mut doc_xml_ar = String::new();
    za_ar
        .by_name("word/document.xml")
        .unwrap()
        .read_to_string(&mut doc_xml_ar)
        .unwrap();
    assert!(doc_xml_ar.contains("<w:bidi/>"));

    // The Arabic report carries no English labels, and the English one stays as it was.
    let html_ar = fs::read_to_string(&ar.html_path).unwrap();
    for text in [&doc_xml_ar, &html_ar] {
        for english in [
            "Study ID",
            "Expected<",
            "Scientific Status",
            "Rows shown",
            "Evening calm changed between",
            "ReviewRequired",
        ] {
            assert!(
                !text.contains(english),
                "English label left in Arabic: {english}"
            );
        }
        for arabic in [
            "رمز الدراسة",
            "المتوقع",
            "حالة النتيجة",
            "الصفوف المعروضة",
            "ينتظر المراجعة",
        ] {
            assert!(text.contains(arabic), "missing Arabic label: {arabic}");
        }
    }
    assert!(doc_xml.contains("State: draft") && doc_xml_ar.contains("مسودة"));
    assert!(doc_xml.contains("Study ID") && doc_xml.contains("Scientific Status"));

    let html = fs::read_to_string(&en1.html_path).unwrap();
    assert!(html.contains("@media print"));
    assert!(!html.contains("RESTRICTED_FICTIONAL_ROW_HIDDEN_BY_DEFAULT"));
}

#[test]
fn t18_onboarding_manifest_wizard_and_custom_generic_adapter() {
    use thesis_studio_core::adapters::generic::validate_r_script_rel;
    use thesis_studio_core::models::ManifestGenerationRequest;

    let tmp = tempdir().unwrap();
    let raw_study = tmp.path().join("unmanifested_study");
    fs::create_dir_all(raw_study.join("R")).unwrap();
    fs::create_dir_all(raw_study.join("docs")).unwrap();
    fs::create_dir_all(raw_study.join("data")).unwrap();
    fs::write(
        raw_study.join("R/run_study.R"),
        "run_smoke <- function() { cat('OK\\n') }\n",
    )
    .unwrap();
    fs::write(raw_study.join("R/config.R"), "approval_model <- FALSE\n").unwrap();
    fs::write(raw_study.join("docs/plan.md"), "# Plan\n").unwrap();
    fs::write(raw_study.join("data/raw_responses.csv"), "id,val\n1,99\n").unwrap();

    let svc = AppService::open_in_memory(None).unwrap();
    use_smoke_runner(&svc);
    let scan = svc
        .scan_directory_for_onboarding(raw_study.to_str().unwrap())
        .unwrap();
    assert_eq!(scan.suggested_adapter_id, "custom_r_study");
    assert!(scan
        .candidate_files
        .iter()
        .all(|c| !c.relative_path.ends_with(".csv")));
    assert!(!scan.excluded_notes.is_empty());

    let selected: Vec<String> = scan
        .candidate_files
        .into_iter()
        .map(|f| f.relative_path)
        .collect();
    let req = ManifestGenerationRequest {
        root_path: raw_study.display().to_string(),
        study_id: "new_custom_01".into(),
        title: "New Custom Study".into(),
        title_ar: Some("دراسة مخصصة جديدة".into()),
        adapter_id: "custom_r_study".into(),
        freeze_id: Some("FRZ-NEW-1".into()),
        fieldwork_window: None,
        frozen_relative_paths: selected,
        expected_counts: BTreeMap::new(),
        overwrite: false,
        create_starter_study_config: true,
    };
    let generated = svc.generate_study_manifest(req.clone()).unwrap();
    assert!(Path::new(&generated.manifest_path).is_file());
    assert!(generated.study_config_path.is_some());
    // Overwrite must be refused when overwrite=false
    assert!(svc.generate_study_manifest(req).is_err());

    // Now test fixtures/custom_study_fictional end-to-end
    let custom_copy = tmp.path().join("custom_copy");
    copy_dir_all(&fixture_root("custom_study_fictional"), &custom_copy);
    let ov = svc
        .register_workspace(custom_copy.to_str().unwrap())
        .unwrap();
    assert_eq!(ov.workspace.adapter_id, "custom_r_study");
    assert_eq!(ov.workspace.health, WorkspaceHealth::Ready);
    let ml = ov
        .catalog
        .iter()
        .find(|c| c.definition.id == "custom_multilevel")
        .unwrap();
    assert!(
        !ml.gate.can_launch,
        "custom_multilevel must be blocked by approval_multilevel=FALSE"
    );
    assert!(validate_r_script_rel(&custom_copy, "../evil.R").is_err());

    let smoke_run = svc
        .launch_run(RunRequest {
            workspace_id: ov.workspace.id.clone(),
            analysis_id: "custom_smoke".into(),
            workers: 1,
            resume_from: None,
            purpose: "Verify generic adapter smoke".into(),
            confirmed: true,
            exploratory_ack: None,
        })
        .unwrap();
    let deadline = Instant::now() + Duration::from_secs(5);
    loop {
        let cur = svc.get_workspace_overview(&ov.workspace.id).unwrap();
        let rec = cur.runs.iter().find(|r| r.id == smoke_run.id).unwrap();
        if rec.process_status == ProcessStatus::FinishedProcess {
            assert_eq!(rec.scientific_status, ScientificStatus::ReviewRequired);
            break;
        }
        assert!(Instant::now() < deadline, "custom_smoke timed out");
        std::thread::sleep(Duration::from_millis(25));
    }
}

#[test]
fn t19_renv_environment_doctor_and_passport_audit() {
    let tmp = tempdir().unwrap();
    let ws_dir = tmp.path().join("garden_renv");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    let svc = AppService::open_in_memory(None).unwrap();
    use_smoke_runner(&svc);
    let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();

    let audit = svc.audit_workspace_environment(&ov.workspace.id).unwrap();
    assert_eq!(audit.r_version_locked.as_deref(), Some("4.6.2"));
    assert!(audit.renv_lock_sha256.is_some());
    assert!(audit.packages.iter().any(|p| p.name == "lavaan"));
    assert!(audit
        .suggested_r_commands
        .iter()
        .any(|c| c.contains("renv::restore")));

    // Passport seals renv_lock_sha256 and compare_passports includes it
    assert!(ov
        .passports
        .iter()
        .all(|p| p.renv_lock_sha256 == audit.renv_lock_sha256));
    if ov.passports.len() >= 2 {
        let diff = svc
            .diff_passports(&ov.workspace.id, &ov.passports[0].id, &ov.passports[1].id)
            .unwrap();
        assert!(diff.diffs.iter().any(|d| d.field == "renv_lock_sha256"));
    }
}

#[test]
fn t20_lineage_graph_and_global_evidence_search() {
    let tmp = tempdir().unwrap();
    let ws_dir = tmp.path().join("garden_search");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();

    let graph = svc.get_lineage_graph(&ov.workspace.id).unwrap();
    for col in 0u8..=4u8 {
        assert!(
            graph.nodes.iter().any(|n| n.column == col),
            "LineageGraph must populate column {col}"
        );
    }
    assert!(!graph.edges.is_empty());

    let h_hits = svc
        .search_workspace_evidence(&ov.workspace.id, "HOURS", Some("hypothesis"), None)
        .unwrap();
    assert!(!h_hits.is_empty());

    let warn_hits = svc
        .search_workspace_evidence(&ov.workspace.id, "Heywood", None, None)
        .unwrap();
    assert!(!warn_hits.is_empty());

    let sens_hits = svc
        .search_workspace_evidence(&ov.workspace.id, "SYNTH_P0001", None, None)
        .unwrap();
    assert!(
        sens_hits.is_empty(),
        "Global search must never leak restricted CSV row contents"
    );
}

#[test]
fn t21_advisory_explainer_offline_en_ar_and_privacy_guard() {
    use thesis_studio_core::models::ExplainerRequest;

    let tmp = tempdir().unwrap();
    let ws_dir = tmp.path().join("garden_exp");
    copy_dir_all(&fixture_root("garden_fictional"), &ws_dir);

    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(ws_dir.to_str().unwrap()).unwrap();

    let seq_art = ov
        .artifacts
        .iter()
        .find(|a| a.relative_path.contains("main_seq_demo") && a.relative_path.ends_with(".csv"))
        .unwrap();
    let restricted_art = ov
        .artifacts
        .iter()
        .find(|a| a.relative_path.contains("RESTRICTED"))
        .unwrap();

    let exp_en = svc
        .generate_advisory_explanation(ExplainerRequest {
            workspace_id: ov.workspace.id.clone(),
            target_type: "artifact".into(),
            target_id: Some(seq_art.id.clone()),
            locale: "en".into(),
            mode: "deterministic_offline".into(),
            local_llm_url: None,
            local_llm_model: None,
            opt_in_acknowledged: false,
        })
        .unwrap();
    assert!(exp_en.advisory_only);
    assert!(!exp_en.citations.is_empty());
    assert!(!exp_en.sanitized_prompt.contains(&ov.workspace.root_path));
    assert!(exp_en.sanitized_prompt.contains("NON-SENSITIVE"));

    let exp_ar = svc
        .generate_advisory_explanation(ExplainerRequest {
            workspace_id: ov.workspace.id.clone(),
            target_type: "workspace".into(),
            target_id: None,
            locale: "ar".into(),
            mode: "deterministic_offline".into(),
            local_llm_url: None,
            local_llm_model: None,
            opt_in_acknowledged: false,
        })
        .unwrap();
    assert_eq!(exp_ar.locale, "ar");
    assert!(exp_ar
        .academic_draft_paragraph
        .contains("راجع مقابل مخرجات R"));

    // Restricted artifact MUST be blocked with GateBlocked
    let err_r = svc.generate_advisory_explanation(ExplainerRequest {
        workspace_id: ov.workspace.id.clone(),
        target_type: "artifact".into(),
        target_id: Some(restricted_art.id.clone()),
        locale: "en".into(),
        mode: "deterministic_offline".into(),
        local_llm_url: None,
        local_llm_model: None,
        opt_in_acknowledged: false,
    });
    assert!(err_r.is_err(), "Explainer must block restricted artifacts");

    // Non-loopback LLM URL MUST be blocked
    let err_ext = svc.generate_advisory_explanation(ExplainerRequest {
        workspace_id: ov.workspace.id.clone(),
        target_type: "workspace".into(),
        target_id: None,
        locale: "en".into(),
        mode: "local_ollama_http".into(),
        local_llm_url: Some("https://example.com/v1/chat/completions".into()),
        local_llm_model: Some("test".into()),
        opt_in_acknowledged: true,
    });
    assert!(
        err_ext.is_err(),
        "Explainer must block non-loopback LLM URLs"
    );

    // Ollama passes such a model on to its own servers, so it is not a model on this computer.
    for model in ["gpt-oss:120b-cloud", "kimi-k3:Cloud ", "x:cloud-preview"] {
        let cloud = svc.generate_advisory_explanation(ExplainerRequest {
            workspace_id: ov.workspace.id.clone(),
            target_type: "workspace".into(),
            target_id: None,
            locale: "en".into(),
            mode: "local_ollama_http".into(),
            local_llm_url: None,
            local_llm_model: Some(model.into()),
            opt_in_acknowledged: true,
        });
        assert!(
            cloud.unwrap_err().to_string().contains("servers of Ollama"),
            "{model}"
        );
    }
}

/// Register a copy of the custom fixture whose `study_config.json` was edited and re-frozen.
fn register_edited_custom_study(
    edit: impl Fn(String) -> String,
) -> (
    tempfile::TempDir,
    AppService,
    thesis_studio_core::models::WorkspaceOverview,
) {
    let tmp = tempdir().unwrap();
    let root = tmp.path().join("study");
    copy_dir_all(&fixture_root("custom_study_fictional"), &root);
    let cfg_path = root.join("study_config.json");
    let before = fs::read_to_string(&cfg_path).unwrap();
    let after = edit(before.clone());
    assert_ne!(before, after, "the edit must change the config");
    fs::write(&cfg_path, after).unwrap();
    let manifest_path = root.join("manifest.json");
    let mut manifest: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&manifest_path).unwrap()).unwrap();
    manifest["frozen_files_sha256"]["study_config.json"] =
        sha256_file(&cfg_path, MAX_HASH_BYTES).unwrap().0.into();
    fs::write(&manifest_path, manifest.to_string()).unwrap();

    let svc = AppService::open_in_memory(None).unwrap();
    use_smoke_runner(&svc);
    let ov = svc.register_workspace(root.to_str().unwrap()).unwrap();
    (tmp, svc, ov)
}

#[test]
fn t22_mistakes_in_study_config_put_the_study_on_hold() {
    type Edit = fn(String) -> String;
    let cases: [(&str, Edit); 4] = [
        ("approvalFlag", |c| {
            c.replace("\"approval_flag\"", "\"approvalFlag\"")
        }),
        ("study_config.json", |c| c.replacen('{', "{,", 1)),
        ("custom multilevel", |c| {
            c.replace(
                "\"id\": \"custom_multilevel\"",
                "\"id\": \"custom multilevel\"",
            )
        }),
        ("fit-model", |c| {
            c.replace(
                "\"function_name\": \"custom_multilevel\"",
                "\"function_name\": \"fit-model\"",
            )
        }),
    ];
    for (expected_in_note, edit) in cases {
        let (_tmp, svc, ov) = register_edited_custom_study(edit);
        assert_eq!(
            ov.workspace.health,
            WorkspaceHealth::Hold,
            "{expected_in_note}"
        );
        assert!(
            ov.integrity
                .notes
                .iter()
                .any(|n| n.contains("CONFIGURATION HOLD") && n.contains(expected_in_note)),
            "{:?}",
            ov.integrity.notes
        );
        assert!(ov.catalog.iter().all(|c| !c.gate.can_launch));
        assert!(svc
            .launch_run(RunRequest {
                workspace_id: ov.workspace.id.clone(),
                analysis_id: "custom_smoke".into(),
                workers: 1,
                resume_from: None,
                purpose: "must stay blocked".into(),
                confirmed: true,
                exploratory_ack: None,
            })
            .is_err());
    }
}

fn explain_table(csv: &str) -> thesis_studio_core::models::AdvisoryExplanation {
    let tmp = tempdir().unwrap();
    let root = tmp.path().join("study");
    copy_dir_all(&fixture_root("custom_study_fictional"), &root);
    fs::create_dir_all(root.join("outputs/20261211_models")).unwrap();
    fs::write(root.join("outputs/20261211_models/probe_table.csv"), csv).unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(root.to_str().unwrap()).unwrap();
    let art = ov
        .artifacts
        .iter()
        .find(|a| a.relative_path.ends_with("probe_table.csv"))
        .unwrap();
    svc.generate_advisory_explanation(thesis_studio_core::models::ExplainerRequest {
        workspace_id: ov.workspace.id.clone(),
        target_type: "artifact".into(),
        target_id: Some(art.id.clone()),
        locale: "en".into(),
        mode: "deterministic_offline".into(),
        local_llm_url: None,
        local_llm_model: None,
        opt_in_acknowledged: false,
    })
    .unwrap()
}

#[test]
fn t23_explainer_reports_inadmissible_only_for_admissibility_evidence() {
    let claims_inadmissible = |csv: &str| {
        explain_table(csv)
            .academic_draft_paragraph
            .contains("inadmissible solution")
    };
    for ordinary in [
        "term,estimate,significant\nAGE,0.02,FALSE\n",
        "model,admissible,converged\nM1,TRUE,FALSE\n",
        "model,note\nM1,No Heywood cases found\n",
        "model,heywood\nM1,FALSE\n",
    ] {
        assert!(!claims_inadmissible(ordinary), "{ordinary}");
    }
    for inadmissible in [
        "model,admissible\nM1,FALSE\n",
        "model,Is_Admissible\nM1,false\n",
        "model,heywood\nM1,TRUE\n",
        "model,warning\nM1,Heywood case on ITEM4\n",
        "model,status\nM1,INADMISSIBLE\n",
    ] {
        assert!(claims_inadmissible(inadmissible), "{inadmissible}");
    }
}

fn docx_part(path: &str, part: &str) -> String {
    use std::io::Read;
    let mut archive = zip::ZipArchive::new(File::open(path).unwrap()).unwrap();
    let mut xml = String::new();
    archive
        .by_name(part)
        .unwrap()
        .read_to_string(&mut xml)
        .unwrap();
    xml
}

#[test]
fn t24_academic_export_includes_every_public_table_and_names_unreadable_ones() {
    let tmp = tempdir().unwrap();
    let root = tmp.path().join("garden");
    copy_dir_all(&fixture_root("garden_fictional"), &root);
    // Not valid UTF-8, so it cannot be shown as a table.
    fs::write(
        root.join("outputs/20260602_100000_scales/latin1.csv"),
        b"name\ncaf\xe9\n",
    )
    .unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(root.to_str().unwrap()).unwrap();
    let out = svc
        .export_academic_bundle(
            &ov.workspace.id,
            tmp.path().join("out").to_str().unwrap(),
            "en",
            "draft",
        )
        .unwrap();
    let docx = docx_part(&out.docx_path, "word/document.xml");
    let html = fs::read_to_string(&out.html_path).unwrap();

    let public: Vec<&str> = ov
        .artifacts
        .iter()
        .filter(|a| a.artifact_type == "csv_table" && !a.relative_path.contains("RESTRICTED"))
        .map(|a| a.relative_path.as_str())
        .collect();
    assert_eq!(public.len(), 12);
    assert_eq!(out.included_table_count, 11);
    for path in public {
        assert!(docx.contains(path), "missing from DOCX: {path}");
        assert!(html.contains(path), "missing from HTML: {path}");
    }
    assert!(docx.contains("could not be read"));
    assert!(html.contains("could not be read"));
}

/// Word rejects or repairs files whose elements are out of schema order.
#[test]
fn t25_docx_follows_open_xml_element_order() {
    let tmp = tempdir().unwrap();
    let root = tmp.path().join("garden");
    copy_dir_all(&fixture_root("garden_fictional"), &root);
    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(root.to_str().unwrap()).unwrap();
    let out = svc
        .export_academic_bundle(
            &ov.workspace.id,
            tmp.path().join("out").to_str().unwrap(),
            "ar",
            "draft",
        )
        .unwrap();
    let doc = docx_part(&out.docx_path, "word/document.xml");

    let tables: Vec<&str> = doc.split("<w:tbl>").skip(1).collect();
    assert!(!tables.is_empty());
    for table in tables {
        let table = table.split("</w:tbl>").next().unwrap();
        let (before_rows, rows) = table.split_once("<w:tr>").unwrap();
        let columns = rows
            .split("</w:tr>")
            .next()
            .unwrap()
            .matches("<w:tc>")
            .count();
        assert!(before_rows.contains("</w:tblPr><w:tblGrid>"));
        assert_eq!(before_rows.matches("<w:gridCol").count(), columns);
    }
    for borders in doc
        .split("Borders>")
        .filter(|s| s.trim_start().starts_with("<w:top"))
    {
        let positions: Vec<usize> = ["<w:top", "<w:left", "<w:bottom", "<w:right"]
            .iter()
            .map(|tag| borders.find(tag).unwrap())
            .collect();
        assert!(positions.is_sorted(), "{borders}");
    }

    let styles = docx_part(&out.docx_path, "word/styles.xml");
    for style in styles.split("<w:style ").skip(1) {
        assert!(
            style.find("<w:pPr>").unwrap() < style.find("<w:rPr>").unwrap(),
            "{style}"
        );
        if let Some(color) = style.find("<w:color") {
            assert!(color < style.find("<w:sz").unwrap(), "{style}");
        }
    }
}

#[test]
fn t26_local_llm_reply_from_a_server_that_streams_long_answers() {
    use std::io::Read;
    // Like Ollama, answer HTTP/1.1 clients with chunked encoding once the reply is long.
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let reply = "Long local explanation. ".repeat(400);
    let body = serde_json::json!({ "choices": [{ "message": { "content": reply } }] }).to_string();
    let server = std::thread::spawn(move || {
        let (mut conn, _) = listener.accept().unwrap();
        let mut request = Vec::new();
        let mut buf = [0u8; 8192];
        loop {
            let n = conn.read(&mut buf).unwrap();
            request.extend_from_slice(&buf[..n]);
            let text = String::from_utf8_lossy(&request).to_string();
            if let Some((head, sent)) = text.split_once("\r\n\r\n") {
                let expected: usize = head
                    .lines()
                    .find_map(|l| l.strip_prefix("Content-Length: "))
                    .unwrap()
                    .parse()
                    .unwrap();
                if sent.len() >= expected {
                    break;
                }
            }
        }
        let http11 = String::from_utf8_lossy(&request).contains(" HTTP/1.1\r\n");
        if http11 {
            write!(
                conn,
                "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n{:x}\r\n{body}\r\n0\r\n\r\n",
                body.len()
            )
            .unwrap();
        } else {
            write!(
                conn,
                "HTTP/1.0 200 OK\r\nContent-Type: application/json\r\n\r\n{body}"
            )
            .unwrap();
        }
    });

    let tmp = tempdir().unwrap();
    let root = tmp.path().join("study");
    copy_dir_all(&fixture_root("custom_study_fictional"), &root);
    let svc = AppService::open_in_memory(None).unwrap();
    let ov = svc.register_workspace(root.to_str().unwrap()).unwrap();
    let explained = svc
        .generate_advisory_explanation(thesis_studio_core::models::ExplainerRequest {
            workspace_id: ov.workspace.id,
            target_type: "workspace".into(),
            target_id: None,
            locale: "en".into(),
            mode: "local_ollama_http".into(),
            local_llm_url: Some(format!("http://127.0.0.1:{port}/v1/chat/completions")),
            local_llm_model: None,
            opt_in_acknowledged: true,
        })
        .unwrap();
    server.join().unwrap();
    assert!(explained
        .plain_explanation
        .starts_with("Long local explanation."));
}

#[test]
fn the_place_of_r_that_the_person_chose_survives_a_restart() {
    let tmp = tempdir().unwrap();
    let db = tmp.path().join("db.sqlite");
    let home = tmp.path().join("R-4.6.2");
    fs::create_dir_all(home.join("bin")).unwrap();
    let rscript = home.join("bin").join(if cfg!(windows) {
        "Rscript.exe"
    } else {
        "Rscript"
    });
    fs::write(&rscript, "").unwrap();
    let place = || {
        AppService::open(&db, None)
            .unwrap()
            .get_runtime_snapshot(None)
            .rscript_path
    };
    let found = Some(rscript.display().to_string());

    AppService::open(&db, None)
        .unwrap()
        .set_rscript_path(Some(home.display().to_string()))
        .unwrap();
    assert_eq!(place(), found);

    // A wrong place is not kept, and a place that is gone does not hide another R.
    AppService::open(&db, None)
        .unwrap()
        .set_rscript_path(Some(tmp.path().join("absent").display().to_string()))
        .unwrap();
    assert_ne!(place(), found);
    AppService::open(&db, None)
        .unwrap()
        .set_rscript_path(Some(home.display().to_string()))
        .unwrap();
    fs::remove_dir_all(&home).unwrap();
    assert_ne!(place(), found);
}

/// What an earlier version saved about a study stays with its files when the folder is chosen again.
#[test]
fn t28_saved_work_of_a_retired_adapter_keeps_its_runs_statuses_and_counts() {
    use thesis_studio_core::models::{ScientificStatus, WorkspaceOverview};
    let tmp = tempdir().unwrap();
    let root = tmp.path().join("older");
    copy_dir_all(&fixture_root("garden_fictional"), &root);
    let db = tmp.path().join("saved.sqlite");
    let path = root.to_str().unwrap();
    let runs_of = |ov: &WorkspaceOverview| -> std::collections::BTreeMap<String, Option<String>> {
        (ov.artifacts.iter())
            .map(|a| (a.relative_path.clone(), a.run_id.clone()))
            .collect()
    };
    let refused = |ov: &WorkspaceOverview| {
        let table = (ov.artifacts.iter())
            .find(|a| a.relative_path.ends_with("cfa_fit_summary.csv"))
            .unwrap();
        let run = (ov.runs.iter())
            .find(|r| Some(&r.id) == table.run_id.as_ref())
            .unwrap();
        assert_eq!(run.scientific_status, ScientificStatus::Inadmissible);
        assert_eq!(run.warnings.len(), 1);
        run.analysis_id.clone()
    };

    // Saved with the adapter it had, which is then gone.
    let before = AppService::open(&db, None)
        .unwrap()
        .register_workspace(path)
        .unwrap();
    assert!(runs_of(&before).values().filter(|r| r.is_some()).count() > 10);
    assert_eq!(before.workspace.observed_counts.len(), 4);
    let manifest_path = root.join("manifest.json");
    let mut manifest: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&manifest_path).unwrap()).unwrap();
    manifest["adapter_id"] = "thesis_older".into();
    fs::write(&manifest_path, manifest.to_string()).unwrap();

    let svc = AppService::open(&db, None).unwrap();
    for _ in 0..2 {
        let ov = svc.register_workspace(path).unwrap();
        assert!(ov.catalog.is_empty());
        assert_eq!(runs_of(&ov), runs_of(&before));
        assert_eq!(ov.runs.len(), before.runs.len());
        assert_eq!(
            ov.workspace.observed_counts,
            before.workspace.observed_counts
        );
        assert_eq!(ov.hypotheses.len(), before.hypotheses.len());
        refused(&ov);
        let again = svc.get_workspace_overview(&ov.workspace.id).unwrap();
        assert_eq!(runs_of(&again), runs_of(&before));
    }

    // A list of analyses takes the saved runs in, and none of them loses its status.
    fs::write(
        root.join("study_config.json"),
        r#"{"analyses": [{"id": "factors", "title": "Factor model", "r_script_rel": "R/run_garden.R", "function_name": "garden_stage", "approval_flag": "approval_main_model"}],
            "historical_dir_rules": [{"contains": "_original_factors", "analysis_id": "factors", "scientific_status": "verified"}]}"#,
    )
    .unwrap();
    let ov = svc.register_workspace(path).unwrap();
    assert_eq!(ov.catalog.len(), 1);
    assert_eq!(refused(&ov), "factors");
    assert_eq!(
        ov.workspace.observed_counts,
        before.workspace.observed_counts
    );
    // The rule calls that folder verified, but the saved run was refused: its link may not say more than the run.
    let link = (ov.evidence_links.iter())
        .find(|l| l.source_id == "factors")
        .unwrap();
    assert_ne!(link.verification_state, "verified");
}

/// A settings file that cannot be read is named, with a manifest or without one, and counts taken out of it are gone.
#[test]
fn t29_a_general_study_follows_its_settings_file() {
    let tmp = tempdir().unwrap();
    let root = tmp.path().join("study");
    fs::create_dir_all(&root).unwrap();
    let config = root.join("study_config.json");
    let svc = AppService::open_in_memory(None).unwrap();
    let open = || svc.register_workspace(root.to_str().unwrap()).unwrap();
    let broken = |ov: &thesis_studio_core::models::WorkspaceOverview| {
        (ov.integrity.notes.iter()).any(|n| n.starts_with("CONFIGURATION HOLD"))
    };
    assert!(!broken(&open()));
    fs::write(&config, "{ broken").unwrap();
    assert!(broken(&open()));

    fs::write(
        root.join("manifest.json"),
        r#"{"adapter_id": "custom_r_study", "study_id": "s", "title": "S", "frozen_files_sha256": {}}"#,
    )
    .unwrap();
    assert!(broken(&open()));
    fs::write(
        &config,
        r#"{"analyses": [], "observed_counts": {"mine": 7}}"#,
    )
    .unwrap();
    let ov = open();
    assert!(!broken(&ov));
    assert_eq!(ov.workspace.observed_counts["mine"], 7);
    fs::write(&config, r#"{"analyses": []}"#).unwrap();
    assert!(open().workspace.observed_counts.is_empty());
}

/// A folder whose manifest names an adapter of an earlier version opens with the general one.
#[test]
fn t27_a_study_of_a_retired_adapter_still_opens() {
    let tmp = tempdir().unwrap();
    let root = tmp.path().join("older");
    copy_dir_all(&fixture_root("garden_fictional"), &root);
    let manifest_path = root.join("manifest.json");
    let mut manifest: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&manifest_path).unwrap()).unwrap();
    manifest["adapter_id"] = "thesis_older".into();
    fs::write(&manifest_path, manifest.to_string()).unwrap();

    let svc = AppService::open_in_memory(None).unwrap();
    use_smoke_runner(&svc);
    let ov = svc.register_workspace(root.to_str().unwrap()).unwrap();
    assert_eq!(ov.workspace.adapter_id, "custom_r_study");
    assert_eq!(ov.workspace.health, WorkspaceHealth::Ready);
    assert!(ov.hypotheses.is_empty() && ov.catalog.is_empty());
    let says = |ov: &thesis_studio_core::models::WorkspaceOverview| {
        (ov.integrity.notes.iter()).any(|n| n.starts_with("Prepared with an earlier version."))
    };
    assert!(says(&ov), "{:?}", ov.integrity.notes);

    // Its tables can still be read, and a restricted one stays closed.
    let of = |ending: &str| {
        (ov.artifacts.iter())
            .find(|a| a.relative_path.ends_with(ending))
            .unwrap()
            .id
            .clone()
    };
    let table = svc
        .read_artifact_table(&of("main_coefficients.csv"), false)
        .unwrap();
    assert_eq!(table.schema_kind, "coefficients");
    assert!(svc
        .read_artifact_table(&of("RESTRICTED.csv"), false)
        .is_err());

    // With a study_config.json the analyses are back, and the note is gone.
    fs::write(
        root.join("study_config.json"),
        r#"{"analyses": [{"id": "main", "title": "Main model", "r_script_rel": "R/run_garden.R", "function_name": "garden_stage", "approval_flag": "approval_main_model"}],
            "historical_dir_rules": [{"contains": "_main_", "analysis_id": "main"}]}"#,
    )
    .unwrap();
    let ov = svc.register_workspace(root.to_str().unwrap()).unwrap();
    assert!(!says(&ov));
    assert_eq!(ov.catalog.len(), 1);
    assert!(!ov.catalog[0].gate.can_launch);
    assert_eq!(
        ov.runs.iter().filter(|r| r.analysis_id == "main").count(),
        2
    );

    // Any other unknown name is still refused.
    manifest["adapter_id"] = "something_else".into();
    fs::write(&manifest_path, manifest.to_string()).unwrap();
    assert!(svc.register_workspace(root.to_str().unwrap()).is_err());
}
