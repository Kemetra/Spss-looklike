//! One window of the app at a time. Every window keeps its work in the same place on this computer, so the
//! one that writes last would wipe out what the person did in the other.

use std::fs::{File, OpenOptions, TryLockError};
use std::path::Path;
use std::time::{Duration, Instant};

const NAME: &str = "open.lock";

/// Takes the place of the one open window for as long as the file lives, also when the app ends suddenly.
/// `None`: another window has it, and kept it for all of `patience`. One that is closing needs a moment.
pub fn hold(folder: &Path, patience: Duration) -> std::io::Result<Option<File>> {
    std::fs::create_dir_all(folder)?;
    let file = OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(false)
        .open(folder.join(NAME))?;
    let since = Instant::now();
    loop {
        match file.try_lock() {
            Ok(()) => return Ok(Some(file)),
            Err(TryLockError::Error(e)) => return Err(e),
            Err(TryLockError::WouldBlock) if since.elapsed() >= patience => return Ok(None),
            Err(TryLockError::WouldBlock) => std::thread::sleep(Duration::from_millis(100)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_second_window_waits_for_the_first_and_then_stays_out() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join("مجلد البرنامج");
        let first = hold(&folder, Duration::ZERO).unwrap();
        assert!(first.is_some());
        assert!(hold(&folder, Duration::ZERO).unwrap().is_none());
        // The first one is on its way out.
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            drop(first);
        });
        let second = hold(&folder, Duration::from_secs(20)).unwrap();
        assert!(second.is_some());
        assert!(hold(&folder, Duration::ZERO).unwrap().is_none());
    }
}
