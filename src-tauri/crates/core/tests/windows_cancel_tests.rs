//! On Windows a job is often several processes: `R\bin\Rscript.exe` starts R as a child, and R
//! starts parallel workers. Cancelling must stop all of them, not only the launched process.
#![cfg(windows)]

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use sysinfo::{Pid, ProcessesToUpdate, System};
use tempfile::tempdir;
use thesis_studio_core::runner::{spawn_rscript_direct, terminate_verified_process_group};

const HOLD_OPEN: &str = "THESIS_STUDIO_TEST_HOLD_OPEN";

fn live_processes() -> System {
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    sys
}

/// A process and the second it started. Windows gives the number of a finished process to a new
/// one, so the number alone may mean another program.
type Known = (Pid, u64);

fn descendants(root: u32) -> Vec<Known> {
    let sys = live_processes();
    let root = Pid::from_u32(root);
    let Some(process) = sys.process(root) else {
        return Vec::new();
    };
    let mut found = vec![(root, process.start_time())];
    let mut next = 0;
    while next < found.len() {
        let (parent, since) = found[next];
        for (pid, process) in sys.processes() {
            // One that is older than its "parent" was started by an earlier owner of that number.
            let known = (*pid, process.start_time());
            if process.parent() == Some(parent) && known.1 >= since && !found.contains(&known) {
                found.push(known);
            }
        }
        next += 1;
    }
    found.split_off(1)
}

/// Those that still run, with their names for the message of a failure.
fn survivors(known: &[Known]) -> Vec<String> {
    let sys = live_processes();
    let alive = known.iter().filter_map(|(pid, start)| {
        let process = sys.process(*pid).filter(|p| p.start_time() == *start)?;
        Some(format!("{pid} {}", process.name().to_string_lossy()))
    });
    alive.collect()
}

/// Launch `exe script`, wait until it is `ready` and has child processes, cancel it, and check
/// that everything it started is gone.
fn assert_cancel_stops_the_whole_tree(exe: &Path, script: &Path, ready: impl Fn() -> bool) {
    let dir = script.parent().unwrap();
    let log = dir.join("run.log");
    let (mut child, start) = spawn_rscript_direct(exe, script, &[], dir, &log).unwrap();
    let pid = child.id();
    let wait_until = |what: &str, done: &mut dyn FnMut() -> bool| {
        let deadline = Instant::now() + Duration::from_secs(40);
        while !done() {
            assert!(
                Instant::now() < deadline,
                "{}: timed out: {what}; log: {}",
                exe.display(),
                String::from_utf8_lossy(&fs::read(&log).unwrap())
            );
            std::thread::sleep(Duration::from_millis(100));
        }
    };

    let mut children = Vec::new();
    wait_until("the job starts a child process", &mut || {
        children = descendants(pid);
        ready() && !children.is_empty()
    });
    terminate_verified_process_group(pid, start.unwrap(), None).unwrap();
    child.wait().unwrap();
    let deadline = Instant::now() + Duration::from_secs(40);
    loop {
        let left = survivors(&children);
        if left.is_empty() {
            break;
        }
        assert!(
            Instant::now() < deadline,
            "{}: still running: {left:?}",
            exe.display()
        );
        std::thread::sleep(Duration::from_millis(100));
    }
}

/// Not a check by itself: `w01` starts this binary again to act as the long-running R process.
#[test]
fn helper_holds_the_process_open() {
    if std::env::var_os(HOLD_OPEN).is_some() {
        std::thread::sleep(Duration::from_secs(60));
    }
}

#[test]
fn w01_cancel_stops_child_processes() {
    let tmp = tempdir().unwrap();
    let launcher = tmp.path().join("launcher.bat");
    let this_binary = std::env::current_exe().unwrap();
    fs::write(
        &launcher,
        format!(
            "@set {HOLD_OPEN}=1\r\n@\"{}\" helper_holds_the_process_open\r\n",
            this_binary.display()
        ),
    )
    .unwrap();
    assert_cancel_stops_the_whole_tree(&launcher, &tmp.path().join("unused.R"), || true);
}

/// `R\bin\Rscript.exe` starts R as a child process, while `R\bin\x64\Rscript.exe` is R itself.
fn installed_rscripts() -> Vec<PathBuf> {
    let on_path = std::env::var_os("PATH").and_then(|path| {
        std::env::split_paths(&path)
            .map(|dir| dir.join("Rscript.exe"))
            .find(|exe| exe.is_file())
    });
    let Some(dir) = on_path.as_deref().and_then(Path::parent) else {
        return Vec::new();
    };
    let bin = if dir.ends_with("x64") {
        dir.parent().unwrap()
    } else {
        dir
    };
    [bin.join("Rscript.exe"), bin.join("x64").join("Rscript.exe")]
        .into_iter()
        .filter(|exe| exe.is_file())
        .collect()
}

#[test]
fn w02_cancel_stops_real_r_and_its_parallel_workers() {
    let rscripts = installed_rscripts();
    // Written directly so that it shows in the output of a passing run.
    let _ = writeln!(std::io::stderr(), "w02 uses real R: {rscripts:?}");
    for rscript in rscripts {
        let tmp = tempdir().unwrap();
        let script = tmp.path().join("busy.R");
        fs::write(
            &script,
            "cluster <- parallel::makePSOCKcluster(1)\n\
             parallel::clusterCall(cluster, function() { file.create('busy'); Sys.sleep(90) })\n",
        )
        .unwrap();
        let busy = tmp.path().join("busy");
        assert_cancel_stops_the_whole_tree(&rscript, &script, || busy.exists());
    }
}
