//! R for a computer that has none: from a button of the app, and for the Windows installer, which starts the app
//! with `--get-r` and reads its exit code.

use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{Manager, State};
use thesis_studio_get_r::{get_r, Patience, Problem, Step};

#[derive(Default)]
pub struct GettingR(Arc<Shared>);

#[derive(Default)]
struct Shared {
    stop: AtomicBool,
    now: Mutex<Now>,
}

#[derive(Default, Clone, Serialize)]
pub struct Now {
    running: bool,
    step: Option<Step>,
    /// Why the last try gave no R.
    problem: Option<Problem>,
}

impl Shared {
    fn change(&self, change: impl FnOnce(&mut Now)) {
        change(&mut self.now.lock().unwrap_or_else(|e| e.into_inner()));
    }
}

/// Only after the person pressed the button. A second press while it is going on changes nothing.
#[tauri::command(async)]
pub fn start_get_r(app: tauri::AppHandle, state: State<'_, GettingR>) {
    let shared = state.0.clone();
    let mut first = false;
    shared.change(|now| {
        first = !now.running;
        if first {
            *now = Now {
                running: true,
                ..Now::default()
            };
            shared.stop.store(false, Ordering::Relaxed);
        }
    });
    if !first {
        return;
    }
    let near: Vec<PathBuf> = app.path().download_dir().into_iter().collect();
    std::thread::spawn(move || {
        let ended = get_r(&near, Patience::default(), &shared.stop, |step| {
            shared.change(|now| now.step = Some(step));
        });
        shared.change(|now| {
            *now = Now {
                problem: ended.err(),
                ..Now::default()
            }
        });
    });
}

#[tauri::command(async)]
pub fn get_r_progress(state: State<'_, GettingR>) -> Now {
    let now = state.0.now.lock().unwrap_or_else(|e| e.into_inner());
    now.clone()
}

/// Stops the download. An installer of R that is already running is left to finish.
#[tauri::command(async)]
pub fn stop_get_r(state: State<'_, GettingR>) {
    state.0.stop.store(true, Ordering::Relaxed);
}

/// `thesis-studio.exe --get-r [FOLDER]`, where the folder may already hold the installer of R. Writes a short line
/// now and then, which the installer of the app shows. Returns the exit code, or `None` when nobody asked for this.
pub fn asked_by_installer() -> Option<i32> {
    use std::io::Write;
    let mut args = std::env::args_os().skip(1);
    if args.next()? != "--get-r" {
        return None;
    }
    let near: Vec<PathBuf> = args.map(PathBuf::from).collect();
    let told = Mutex::new(None);
    // The installer has no button to stop it, and the app has one. A slow line gets R there.
    let patience = Patience {
        all: Duration::from_secs(12 * 60),
        ..Patience::default()
    };
    let ended = get_r(&near, patience, &AtomicBool::new(false), |step| {
        let line = match step {
            Step::Downloading { done, total } if total > 0 => {
                format!("R: {} %", done * 50 / total * 2)
            }
            Step::Downloading { .. } => "R: ...".into(),
            Step::Installing => "R: 100 %".into(),
        };
        let mut told = told.lock().unwrap_or_else(|e| e.into_inner());
        if told.as_ref() != Some(&line) {
            // Nobody may be listening, and that is no reason to stop.
            let mut out = std::io::stdout();
            let _ = writeln!(out, "{line}").and_then(|()| out.flush());
            *told = Some(line);
        }
    });
    Some(ended.map_or_else(|problem| problem as i32, |()| 0))
}
