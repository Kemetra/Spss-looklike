//! On Windows `Rscript.exe` starts R as a separate child process, so cancelling a job must stop
//! the whole tree and not only the process that was launched.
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

fn descendants(root: u32) -> Vec<Pid> {
    let sys = live_processes();
    let mut found = vec![Pid::from_u32(root)];
    let mut next = 0;
    while next < found.len() {
        let parent = found[next];
        for (pid, process) in sys.processes() {
            if process.parent() == Some(parent) && !found.contains(pid) {
                found.push(*pid);
            }
        }
        next += 1;
    }
    found.split_off(1)
}

fn wait_until(what: &str, mut done: impl FnMut() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(20);
    while !done() {
        assert!(Instant::now() < deadline, "timed out: {what}");
        std::thread::sleep(Duration::from_millis(100));
    }
}

/// Launch `exe script`, wait for it to start a child process, cancel it, and check all are gone.
fn assert_cancel_stops_the_whole_tree(exe: &Path, script: &Path) {
    let dir = script.parent().unwrap();
    let (mut child, start) =
        spawn_rscript_direct(exe, script, &[], dir, &dir.join("run.log")).unwrap();
    let pid = child.id();
    let mut children = Vec::new();
    let started = Instant::now();
    wait_until("the job starts a child process", || {
        children = descendants(pid);
        if let Some(status) = child.try_wait().unwrap() {
            let log = fs::read(dir.join("run.log")).unwrap();
            panic!(
                "exited early with {status}: {}",
                String::from_utf8_lossy(&log)
            );
        }
        if started.elapsed() > Duration::from_secs(15) {
            let log = fs::read(dir.join("run.log")).unwrap();
            let processes: Vec<String> = live_processes()
                .processes()
                .values()
                .filter(|p| {
                    p.pid().as_u32() == pid
                        || p.name()
                            .to_ascii_lowercase()
                            .to_string_lossy()
                            .starts_with('r')
                })
                .map(|p| {
                    format!(
                        "{:?} pid={} parent={:?} exe={:?}",
                        p.name(),
                        p.pid(),
                        p.parent(),
                        p.exe()
                    )
                })
                .collect();
            panic!(
                "{} (pid {pid}) started no child; log: {}; processes: {processes:#?}",
                exe.display(),
                String::from_utf8_lossy(&log)
            );
        }
        !children.is_empty()
    });

    terminate_verified_process_group(pid, start.unwrap(), None).unwrap();
    child.wait().unwrap();
    wait_until("the child processes stop", || {
        let sys = live_processes();
        children.iter().all(|c| sys.process(*c).is_none())
    });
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
    assert_cancel_stops_the_whole_tree(&launcher, &tmp.path().join("unused.R"));
}

#[test]
fn w02_cancel_stops_real_r() {
    let rscript: Option<PathBuf> = std::env::var_os("PATH").and_then(|path| {
        std::env::split_paths(&path)
            .map(|dir| dir.join("Rscript.exe"))
            .find(|exe| exe.is_file())
    });
    let Some(rscript) = rscript else {
        // Written directly so that the skip shows in the test output.
        let _ = writeln!(std::io::stderr(), "w02 skipped: no Rscript.exe on PATH");
        return;
    };
    let tmp = tempdir().unwrap();
    let script = tmp.path().join("slow.R");
    fs::write(
        &script,
        "cat('started', commandArgs(), Sys.getpid(), '\\n'); Sys.sleep(60)\n",
    )
    .unwrap();
    assert_cancel_stops_the_whole_tree(&rscript, &script);
}
