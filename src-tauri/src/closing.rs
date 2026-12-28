//! Closing the window. The page keeps its work a moment after each change, so it is asked to write
//! what still waits before the window goes. It never holds the person back: it has a short time only,
//! and a second press while it writes closes at once.

use crate::AppState;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;
use tauri::{Emitter, Manager, State, Window, WindowEvent};

const TIME_FOR_THE_PAGE: Duration = Duration::from_secs(3);

#[derive(Clone, Copy, PartialEq, Default)]
enum Step {
    #[default]
    Open,
    /// The page is writing. A press now closes at once.
    Asked,
    /// The page could not keep the work and said so. The next press asks once more, then closes.
    Told,
    AskedAgain,
}

#[derive(Default)]
pub struct Closing(Mutex<(Step, u32)>);

impl Closing {
    /// A press. `None`: close at once. Otherwise the number of this press.
    fn press(&self) -> Option<u32> {
        let mut now = self.0.lock().unwrap_or_else(|e| e.into_inner());
        now.0 = match now.0 {
            Step::Open => Step::Asked,
            Step::Told => Step::AskedAgain,
            Step::Asked | Step::AskedAgain => return None,
        };
        now.1 += 1;
        Some(now.1)
    }

    /// The answer of the page. Returns whether the window closes.
    fn answer(&self, kept: bool) -> bool {
        let mut now = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if kept || now.0 == Step::AskedAgain {
            return true;
        }
        now.0 = Step::Told;
        false
    }

    /// The page had its time. Returns whether it never answered this press.
    fn is_late(&self, press: u32) -> bool {
        let now = self.0.lock().unwrap_or_else(|e| e.into_inner());
        now.1 == press && matches!(now.0, Step::Asked | Step::AskedAgain)
    }
}

/// A whole study is being written or unpacked, and a window that closes meanwhile leaves half of it behind.
#[derive(Default)]
pub struct Writing(Mutex<(usize, bool)>);

impl Writing {
    fn now(&self) -> MutexGuard<'_, (usize, bool)> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn during<T>(&self, work: impl FnOnce() -> T) -> T {
        struct Done<'a>(&'a Writing);
        impl Drop for Done<'_> {
            fn drop(&mut self) {
                self.0.now().0 -= 1;
            }
        }
        {
            let mut now = self.now();
            *now = (now.0 + 1, false);
        }
        let _done = Done(self);
        work()
    }

    /// A press. Returns whether the window stays. A place that no longer answers never ends the writing, so the next press counts.
    fn stays(&self) -> bool {
        let mut now = self.now();
        now.0 > 0 && !std::mem::replace(&mut now.1, true)
    }
}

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
    if window.state::<Writing>().stays() {
        // The page says already what is going on.
        api.prevent_close();
        return;
    }
    let press = window.state::<Closing>().press();
    let (Some(press), Ok(())) = (press, window.emit("closing", ())) else {
        state.service.stop_r_job();
        return;
    };
    api.prevent_close();
    let window = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(TIME_FOR_THE_PAGE);
        if window.state::<Closing>().is_late(press) {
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
    if closing.answer(kept) {
        close(&window);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_that_could_not_keep_the_work_stays_once_and_asks_again() {
        let closing = Closing::default();
        assert_eq!(closing.press(), Some(1));
        assert!(!closing.answer(false));
        assert!(!closing.is_late(1));
        // Later the work can be kept again, so its last words are asked for as well.
        assert_eq!(closing.press(), Some(2));
        assert!(!closing.is_late(1) && closing.is_late(2));
        assert!(closing.answer(false), "it said so once already");
    }

    #[test]
    fn a_study_that_is_being_written_keeps_the_window_open_once() {
        let writing = Writing::default();
        assert!(!writing.stays());
        writing.during(|| {
            assert!(writing.stays());
            assert!(!writing.stays(), "the person means it");
        });
        assert!(!writing.stays());
        let failed = std::panic::AssertUnwindSafe(|| writing.during(|| panic!("a fault")));
        assert!(std::panic::catch_unwind(failed).is_err());
        assert!(!writing.stays(), "a fault does not hold the window");
        writing.during(|| assert!(writing.stays(), "each time anew"));
    }

    #[test]
    fn a_second_press_closes_at_once() {
        let closing = Closing::default();
        assert!(closing.press().is_some());
        assert_eq!(closing.press(), None);
        assert!(closing.answer(true));
    }
}
