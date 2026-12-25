//! Closing the window. The page keeps its work a moment after each change, so it is asked to write
//! what still waits before the window goes. It never holds the person back: it has a short time only,
//! and a second press closes at once.

use crate::AppState;
use std::sync::atomic::{AtomicU8, Ordering::SeqCst};
use std::time::Duration;
use tauri::{Emitter, Manager, State, Window, WindowEvent};

const TIME_FOR_THE_PAGE: Duration = Duration::from_secs(3);

const OPEN: u8 = 0;
const ASKED: u8 = 1;
/// The page could not keep the work and says so. The next press closes.
const TOLD: u8 = 2;

#[derive(Default)]
pub struct Closing(AtomicU8);

pub fn watch(window: &Window, event: &WindowEvent) {
    let WindowEvent::CloseRequested { api, .. } = event else {
        return;
    };
    let state = window.state::<AppState>();
    if let Ok(Some(_active)) = state.service.active_run() {
        // A study that is still running is never cut off without a word.
        api.prevent_close();
        let _ = window.emit("stay-open", ());
        return;
    }
    if window.state::<Closing>().0.swap(ASKED, SeqCst) != OPEN
        || window.emit("closing", ()).is_err()
    {
        state.service.stop_r_job();
        return;
    }
    api.prevent_close();
    let window = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(TIME_FOR_THE_PAGE);
        if window.state::<Closing>().0.load(SeqCst) == ASKED {
            close(&window);
        }
    });
}

fn close(window: &Window) {
    // Nobody could see or stop a script after the window is gone.
    window.state::<AppState>().service.stop_r_job();
    let _ = window.destroy();
}

/// The page has written its work, or could not and tells the person.
#[tauri::command(async)]
pub fn finish_closing(window: Window, closing: State<'_, Closing>, kept: bool) {
    if kept {
        close(&window);
    } else {
        closing.0.store(TOLD, SeqCst);
    }
}
