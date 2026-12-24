//! Bundled fictional demo study: copied out of the read-only install folder so that
//! demo runs write to app data and reinstalling never touches them.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

fn copy_dir(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

/// Returns the demo's working copy, creating it on first use. An existing copy is kept as is.
pub fn ensure_demo_copy(bundled: &Path, working: &Path) -> io::Result<PathBuf> {
    if !working.is_dir() {
        // Copy beside the target and rename, so an interrupted copy is never mistaken for a full one.
        let partial = working.with_extension("partial");
        if partial.exists() {
            fs::remove_dir_all(&partial)?;
        }
        copy_dir(bundled, &partial)?;
        fs::rename(&partial, working)?;
    }
    Ok(working.to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copies_once_and_keeps_later_changes() {
        let root = std::env::temp_dir().join(format!("thesis-studio-demo-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let bundled = root.join("bundled");
        let working = root.join("data").join("study");
        fs::create_dir_all(bundled.join("R")).unwrap();
        fs::write(bundled.join("R").join("config.R"), "original").unwrap();

        ensure_demo_copy(&bundled, &working).unwrap();
        let copied = working.join("R").join("config.R");
        assert_eq!(fs::read_to_string(&copied).unwrap(), "original");

        fs::write(&copied, "changed").unwrap();
        ensure_demo_copy(&bundled, &working).unwrap();
        assert_eq!(fs::read_to_string(&copied).unwrap(), "changed");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn missing_bundle_is_an_error_and_leaves_no_working_copy() {
        let root =
            std::env::temp_dir().join(format!("thesis-studio-nodemo-{}", std::process::id()));
        let working = root.join("study");
        assert!(ensure_demo_copy(&root.join("absent"), &working).is_err());
        assert!(!working.exists());
        let _ = fs::remove_dir_all(&root);
    }
}
