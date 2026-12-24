//! Lifecycle of `rscript` runs (as opposed to the built-in smoke fixture runner).
//! Uses a stand-in `Rscript` shell script so results do not depend on R being installed;
//! `r05` and `r06` additionally exercise a real R when one is on PATH.
#![cfg(unix)]

use std::fs::{self, File};
use std::io::Read;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tempfile::{tempdir, TempDir};
use thesis_studio_core::models::{
    ProcessStatus, RunRecord, RunRequest, ScientificStatus, WorkspaceOverview,
};
use thesis_studio_core::AppService;

const REAL_BRIDGE: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../resources/r_bridge/invoke_approved.R"
);

fn copy_dir_all(src: &Path, dst: &Path) {
    fs::create_dir_all(dst).unwrap();
    for entry in fs::read_dir(src).unwrap().flatten() {
        let target = dst.join(entry.file_name());
        if entry.path().is_dir() {
            copy_dir_all(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), &target).unwrap();
        }
    }
}

struct Study {
    tmp: TempDir,
    svc: AppService,
    root: PathBuf,
    ws_id: String,
}

impl Study {
    /// EduWell copy whose `Rscript` answers detection queries and runs `job` for the bridge call.
    /// `job` runs with the workspace as its working directory.
    fn with_fake_r(job: &str) -> Self {
        let study = Self::new(Some(PathBuf::from("/opt/app/invoke_approved.R")));
        let exe = study.tmp.path().join("Rscript");
        fs::write(
            &exe,
            format!(
                "#!/bin/sh\ncase \"$*\" in\n  --version) echo 'Rscript (stand-in) 4.6.2'; exit 0;;\n  *installed.packages*) echo 'parallel=4.6.2'; exit 0;;\nesac\n{job}\n"
            ),
        )
        .unwrap();
        fs::set_permissions(&exe, fs::Permissions::from_mode(0o755)).unwrap();
        study
            .svc
            .set_rscript_path(Some(exe.display().to_string()))
            .unwrap();
        study
    }

    fn new(bridge: Option<PathBuf>) -> Self {
        let tmp = tempdir().unwrap();
        let root = tmp.path().join("private_study_folder");
        copy_dir_all(
            &Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../fixtures/eduwell_fictional"),
            &root,
        );
        let svc = AppService::open_in_memory(bridge).unwrap();
        let ws_id = svc
            .register_workspace(root.to_str().unwrap())
            .unwrap()
            .workspace
            .id;
        Self {
            tmp,
            svc,
            root,
            ws_id,
        }
    }

    fn launch(&self) -> Result<RunRecord, String> {
        self.svc
            .launch_run(RunRequest {
                workspace_id: self.ws_id.clone(),
                analysis_id: "ew00_smoke".into(),
                workers: 1,
                resume_from: None,
                purpose: "real run lifecycle".into(),
                confirmed: true,
                exploratory_ack: None,
            })
            .map_err(|e| e.to_string())
    }

    fn overview(&self) -> WorkspaceOverview {
        self.svc.get_workspace_overview(&self.ws_id).unwrap()
    }

    fn run(&self, id: &str) -> RunRecord {
        self.overview()
            .runs
            .into_iter()
            .find(|r| r.id == id)
            .unwrap()
    }

    /// Wait until the process has been reaped and its outcome stored.
    fn wait_sealed(&self, id: &str) -> WorkspaceOverview {
        let deadline = Instant::now() + Duration::from_secs(20);
        loop {
            let ov = self.overview();
            if ov
                .passports
                .iter()
                .any(|p| p.run_id == id && p.origin == "launched_sealed")
            {
                return ov;
            }
            assert!(
                Instant::now() < deadline,
                "passport for {id} was never sealed"
            );
            std::thread::sleep(Duration::from_millis(30));
        }
    }

    fn artifacts_of(&self, ov: &WorkspaceOverview, id: &str) -> Vec<String> {
        ov.artifacts
            .iter()
            .filter(|a| a.run_id.as_deref() == Some(id))
            .map(|a| a.relative_path.clone())
            .collect()
    }
}

const WRITES_ONE_TABLE: &str = "echo 'START ew00_smoke'\necho 'CHECKPOINT count=1/1 label=ew_smoke'\nmkdir -p outputs/20990101_ew01_new\nprintf 'a,b\\n1,2\\n' > outputs/20990101_ew01_new/table.csv\necho 'COMPLETED_STAGE ew00_smoke'";

#[test]
fn r01_successful_run_records_results_and_seals_passport() {
    let s = Study::with_fake_r(WRITES_ONE_TABLE);
    let run = s.launch().unwrap();
    let ov = s.wait_sealed(&run.id);

    let arts = s.artifacts_of(&ov, &run.id);
    assert!(
        arts.contains(&"outputs/20990101_ew01_new/table.csv".to_string()),
        "{arts:?}"
    );
    assert!(arts.iter().any(|a| a.ends_with("run.log")), "{arts:?}");

    let done = s.run(&run.id);
    assert_eq!(done.process_status, ProcessStatus::FinishedProcess);
    assert_eq!(done.scientific_status, ScientificStatus::ReviewRequired);
    assert_eq!(
        done.output_dir_rel.as_deref(),
        Some("outputs/20990101_ew01_new")
    );
    assert_eq!(done.checkpoint_count, Some(1));
    assert!(done.status_markers.contains(&"COMPLETED_STAGE".to_string()));

    let pass = ov.passports.iter().find(|p| p.run_id == run.id).unwrap();
    assert!(pass.sealed_at.is_some());
    assert!(pass
        .artifact_hashes
        .contains_key("outputs/20990101_ew01_new/table.csv"));
}

#[test]
fn r01b_reverifying_the_workspace_keeps_results_attached_to_their_run() {
    let s = Study::with_fake_r(WRITES_ONE_TABLE);
    let run = s.launch().unwrap();
    s.wait_sealed(&run.id);
    let runs_before = s.overview().runs.len();

    let ov = s.svc.register_workspace(s.root.to_str().unwrap()).unwrap();

    // The folder name matches the "ew01" historical pattern, which would import it as Verified.
    assert_eq!(ov.runs.len(), runs_before);
    assert!(s
        .artifacts_of(&ov, &run.id)
        .contains(&"outputs/20990101_ew01_new/table.csv".to_string()));
}

#[test]
fn r01c_several_new_output_folders_are_flagged_not_guessed() {
    let s =
        Study::with_fake_r("mkdir -p outputs/new_a outputs/new_b\necho x > outputs/new_a/a.csv");
    let run = s.launch().unwrap();
    let ov = s.wait_sealed(&run.id);
    let done = s.run(&run.id);
    assert_eq!(done.output_association, "ambiguous");
    assert!(!done.warnings.is_empty());
    assert!(!s
        .artifacts_of(&ov, &run.id)
        .iter()
        .any(|a| a.contains("new_a")));
}

#[test]
fn r02_failed_launch_is_recorded_and_does_not_block_later_launches() {
    // R is detected, but the app has no bridge script, so the job cannot start.
    let s = Study::with_fake_r("exit 0");
    let study = Study::new(None);
    study
        .svc
        .set_rscript_path(Some(s.tmp.path().join("Rscript").display().to_string()))
        .unwrap();

    let first = study.launch().unwrap_err();
    assert!(first.contains("bridge script path"), "{first}");
    assert!(study.svc.active_run().unwrap().is_none());
    let failed = study
        .overview()
        .runs
        .into_iter()
        .find(|r| r.origin == "launched")
        .unwrap();
    assert_eq!(failed.process_status, ProcessStatus::Error);
    assert!(failed.error_message.is_some());
    assert!(failed.finished_at.is_some());

    let second = study.launch().unwrap_err();
    assert!(second.contains("bridge script path"), "{second}");
}

#[test]
fn r03_cancelled_run_stays_cancelled_after_process_exits() {
    let s = Study::with_fake_r("echo START\nsleep 30");
    let run = s.launch().unwrap();
    std::thread::sleep(Duration::from_millis(200));
    s.svc.cancel_run(&run.id, true).unwrap();
    s.wait_sealed(&run.id);
    let done = s.run(&run.id);
    assert_eq!(done.process_status, ProcessStatus::Cancelled);
    assert_eq!(done.scientific_status, ScientificStatus::Unknown);
}

fn archive_text(zip: &Path) -> String {
    let mut archive = zip::ZipArchive::new(File::open(zip).unwrap()).unwrap();
    let mut all = String::new();
    for i in 0..archive.len() {
        let mut bytes = Vec::new();
        archive
            .by_index(i)
            .unwrap()
            .read_to_end(&mut bytes)
            .unwrap();
        all.push_str(&String::from_utf8_lossy(&bytes));
    }
    all
}

#[test]
fn r04_default_archive_contains_no_local_paths_after_a_run() {
    // The script also prints its working directory, as R scripts often do.
    let s = Study::with_fake_r(&format!("pwd\n{WRITES_ONE_TABLE}"));
    let run = s.launch().unwrap();
    s.wait_sealed(&run.id);
    let zip = s.tmp.path().join("bundle.zip");
    let manifest = s
        .svc
        .export_archive(&s.ws_id, zip.to_str().unwrap(), false, false)
        .unwrap();

    let text = archive_text(&zip);
    let tmp_dir = s.tmp.path().display().to_string();
    assert!(!text.contains(&tmp_dir), "local folder path leaked");
    assert!(!text.contains("/opt/app"), "bridge script path leaked");
    assert!(text.contains("--entrypoint ew00_smoke"));
    assert!(manifest
        .omissions
        .iter()
        .any(|o| o.contains("run.log") && o.contains("local")));
    assert!(manifest.files.keys().any(|k| k.ends_with("table.csv")));
}

fn real_rscript() -> Option<PathBuf> {
    let found = std::env::split_paths(&std::env::var_os("PATH")?)
        .map(|d| d.join("Rscript"))
        .find(|p| p.is_file());
    if found.is_none() {
        eprintln!("skipped: no Rscript on PATH");
    }
    found
}

#[test]
fn r05_real_r_reports_installed_packages() {
    if real_rscript().is_none() {
        return;
    }
    let snap = Study::new(None).svc.get_runtime_snapshot(None);
    assert!(snap.packages.iter().any(|p| p.name == "parallel"));
    assert!(snap.lapack_info.is_some());
}

#[test]
fn r06_real_r_run_completes_and_a_long_one_can_be_cancelled() {
    if real_rscript().is_none() {
        return;
    }
    let s = Study::new(Some(PathBuf::from(REAL_BRIDGE)));
    let run = s.launch().unwrap();
    s.wait_sealed(&run.id);
    assert_eq!(
        s.run(&run.id).process_status,
        ProcessStatus::FinishedProcess
    );

    let slow = s.tmp.path().join("slow.R");
    fs::write(&slow, "Sys.sleep(30)\n").unwrap();
    let s = Study::new(Some(slow));
    let run = s.launch().unwrap();
    std::thread::sleep(Duration::from_millis(700));
    s.svc.cancel_run(&run.id, true).unwrap();
    s.wait_sealed(&run.id);
    assert_eq!(s.run(&run.id).process_status, ProcessStatus::Cancelled);
}

#[test]
fn r09_r_is_asked_once_until_the_user_looks_for_it_again() {
    let tmp = tempdir().unwrap();
    let calls = tmp.path().join("calls");
    let exe = tmp.path().join("Rscript");
    fs::write(
        &exe,
        format!(
            "#!/bin/sh\necho x >> '{}'\ncase \"$*\" in\n  --version) echo 'Rscript (stand-in) 4.6.2';;\n  *) echo 'parallel=4.6.2';;\nesac\n",
            calls.display()
        ),
    )
    .unwrap();
    fs::set_permissions(&exe, fs::Permissions::from_mode(0o755)).unwrap();
    let asked = || fs::read_to_string(&calls).unwrap().lines().count();

    let s = Study::new(None);
    let path = Some(exe.display().to_string());
    s.svc.set_rscript_path(path.clone()).unwrap();
    assert_eq!(asked(), 2, "one look is a version call and a package call");
    s.svc.get_workspace_overview(&s.ws_id).unwrap();
    s.svc.get_runtime_snapshot(None);
    assert_eq!(asked(), 2, "opening pages must not start R again");
    s.svc.set_rscript_path(path).unwrap();
    assert_eq!(asked(), 4, "looking for R again asks it again");
}
