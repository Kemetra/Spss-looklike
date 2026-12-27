//! A person can stop an analysis. R ends with everything it started, and nothing of the run is kept.

use std::fs;
use std::path::Path;
use std::sync::Arc;
use std::time::{Duration, Instant};
use thesis_studio_core::data_analysis::{DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::error::CoreResult;
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::AppService;

/// An app with an open file of invented answers, and a request for its analysis.
fn app_in(dir: &Path) -> (Arc<AppService>, DataAnalysisRequest) {
    let data = dir.join("answers.csv");
    fs::write(&data, "A,B\n1,2\n2,1\n3,4\n4,3\n5,6\n6,4\n").unwrap();
    let app = AppService::open(&dir.join("app.db"), None).unwrap();
    let open = app
        .open_dataset(data.to_str().unwrap(), None, None, None)
        .unwrap();
    let request = serde_json::from_value(serde_json::json!({
        "token": open.token, "analysis": "correlation", "variables": ["V1", "V2"],
    }))
    .unwrap();
    (Arc::new(app), request)
}

fn run(
    app: &AppService,
    name: &str,
    request: &DataAnalysisRequest,
) -> CoreResult<DataAnalysisResult> {
    app.stoppable(Some(name), |s| s.run_data_analysis(request))
}

fn assert_stopped(answer: CoreResult<DataAnalysisResult>) {
    let error = answer.map(|_| ()).unwrap_err().to_string();
    assert!(error.contains("|stopped|"), "{error}");
}

/// Stops the run once `ready`, and gives its answer and how long it took to end.
fn stop_when(
    app: &Arc<AppService>,
    request: &DataAnalysisRequest,
    name: &str,
    ready: impl Fn() -> bool,
) -> (CoreResult<DataAnalysisResult>, Duration) {
    let work = {
        let (app, request, name) = (app.clone(), request.clone(), name.to_string());
        std::thread::spawn(move || run(&app, &name, &request))
    };
    let deadline = Instant::now() + Duration::from_secs(20);
    while !ready() {
        assert!(Instant::now() < deadline, "the run did not begin");
        std::thread::sleep(Duration::from_millis(20));
    }
    let asked = Instant::now();
    app.stop_analysis(name);
    let answer = work.join().unwrap();
    (answer, asked.elapsed())
}

fn is_empty(folder: &Path) -> bool {
    fs::read_dir(folder).unwrap().count() == 0
}

/// A program in the place of R, so that the test decides how long it works. The app also asks an R that
/// was just chosen for its version, and this one ends at once then.
#[cfg(unix)]
fn stand_in(dir: &Path, script: &str) -> String {
    use std::os::unix::fs::PermissionsExt;
    let place = dir.join("Rscript");
    fs::write(
        &place,
        format!("#!/bin/sh\ncase \"$*\" in *analyze_data.R*) ;; *) exit 0 ;; esac\n{script}\n"),
    )
    .unwrap();
    fs::set_permissions(&place, fs::Permissions::from_mode(0o755)).unwrap();
    place.to_string_lossy().into_owned()
}

#[cfg(unix)]
fn is_alive(pid: &str) -> bool {
    // A process that ended and was not collected yet is a zombie, and does nothing any more.
    let state = std::process::Command::new("ps")
        .args(["-o", "stat=", "-p", pid])
        .output()
        .unwrap();
    let state = String::from_utf8_lossy(&state.stdout).trim().to_string();
    !state.is_empty() && !state.starts_with('Z')
}

#[cfg(unix)]
fn stops_a_long_run_with_its_children(
    app: &Arc<AppService>,
    request: &DataAnalysisRequest,
    dir: &Path,
    temporary: &Path,
) {
    let pid = dir.join("child");
    let script = format!(
        "sleep 60 &\necho $! > '{0}.part'\nmv '{0}.part' '{0}'\nwait",
        pid.display()
    );
    app.set_rscript_path(Some(stand_in(dir, &script))).unwrap();
    let (answer, took) = stop_when(app, request, "long", || pid.exists());
    assert_stopped(answer);
    assert!(took < Duration::from_secs(10), "{took:?}");
    assert!(is_empty(temporary));
    let child = fs::read_to_string(&pid).unwrap();
    let deadline = Instant::now() + Duration::from_secs(5);
    while is_alive(child.trim()) {
        assert!(Instant::now() < deadline, "the child still runs");
        std::thread::sleep(Duration::from_millis(50));
    }

    // The same name stands for a whole series, so its next analysis does not begin.
    fs::remove_file(&pid).unwrap();
    assert_stopped(run(app, "long", request));
    assert!(!pid.exists());
}

#[cfg(unix)]
fn ends_a_program_that_does_not_listen(
    app: &Arc<AppService>,
    request: &DataAnalysisRequest,
    dir: &Path,
    temporary: &Path,
) {
    let begun = dir.join("begun");
    let script = format!(
        "trap '' TERM\ntouch '{}'\nwhile :; do sleep 0.2; done",
        begun.display()
    );
    app.set_rscript_path(Some(stand_in(dir, &script))).unwrap();
    let (answer, took) = stop_when(app, request, "deaf", || begun.exists());
    assert_stopped(answer);
    assert!(took < Duration::from_secs(20), "{took:?}");
    assert!(is_empty(temporary));
}

/// The only test of this file: the temporary folder is one for the whole program.
#[test]
fn a_stopped_analysis_ends_at_once_and_leaves_nothing() {
    let dir = tempfile::tempdir().unwrap();
    let temporary = dir.path().join("temporary");
    fs::create_dir(&temporary).unwrap();
    for name in ["TMPDIR", "TMP", "TEMP"] {
        std::env::set_var(name, &temporary);
    }
    let (app, request) = app_in(dir.path());

    #[cfg(unix)]
    {
        stops_a_long_run_with_its_children(&app, &request, dir.path(), &temporary);
        ends_a_program_that_does_not_listen(&app, &request, dir.path(), &temporary);
        app.set_rscript_path(None).unwrap();
    }

    if find_rscript_executable(None).is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
        return;
    }
    let (answer, took) = stop_when(&app, &request, "real", || !is_empty(&temporary));
    assert_stopped(answer);
    assert!(took < Duration::from_secs(30), "{took:?}");
    assert!(is_empty(&temporary));

    // A stop is for its own run only.
    let named = run(&app, "another", &request).unwrap();
    let unnamed = app.run_data_analysis(&request).unwrap();
    assert_eq!(named.rows_total, 6);
    assert_eq!(
        serde_json::to_value(&named.tables).unwrap(),
        serde_json::to_value(&unnamed.tables).unwrap()
    );
    assert!(is_empty(&temporary));
}
