//! The saved output file: every result the person kept, as JSON. The screen owns its contents;
//! this module makes sure that a file is ours, and that saving never leaves half a file.

use crate::dataset::{extension, read_limited, MAX_FILE_BYTES};
use crate::error::{CoreError, CoreResult};
use serde_json::Value;
use std::fs;
use std::io::Write;
use std::path::Path;

pub const EXTENSION: &str = "tsout";
const FORMAT: &str = "thesis-studio-output";
/// 2: more than one data file in the list. The screen writes 1 while there is one, so that an older version can open it.
const VERSION: u64 = 2;

pub fn save(path: &Path, doc: &Value) -> CoreResult<()> {
    if extension(path) != EXTENSION {
        return Err(CoreError::InvalidArgument(format!(
            "The output file name must end in .{EXTENSION}"
        )));
    }
    let bytes = serde_json::to_vec(doc)?;
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Err(CoreError::data("output_too_large", ""));
    }
    replace(path, &bytes).map_err(|e| CoreError::data("output_save_failed", e.to_string()))
}

/// Written beside the old file and then moved over it, so a power cut keeps one of the two.
pub(crate) fn replace(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    // Its own short name: a long title and this one together could be more than a disk allows.
    let draft = path.with_file_name(format!("{}.tmp", uuid::Uuid::new_v4()));
    let written = fs::File::create(&draft).and_then(|mut f| {
        f.write_all(bytes)?;
        f.sync_all()
    });
    written
        .and_then(|()| fs::rename(&draft, path))
        .inspect_err(|_| {
            let _ = fs::remove_file(&draft);
        })
}

pub fn open(path: &Path) -> CoreResult<Value> {
    let unreadable = || CoreError::data("output_unreadable", "");
    let doc: Value = serde_json::from_slice(&read_limited(path)?).map_err(|_| unreadable())?;
    if doc["format"] != FORMAT {
        return Err(unreadable());
    }
    match doc["v"].as_u64() {
        Some(1..=VERSION) => Ok(doc),
        Some(v) if v > VERSION => Err(CoreError::data("output_newer", "")),
        _ => Err(unreadable()),
    }
}

/// A name beside `path` that no file has yet. The save window asked about `path` only,
/// so a second file must never land on another one.
pub fn free_path(path: &Path, ending: &str) -> CoreResult<String> {
    let not_a_file = || CoreError::InvalidArgument("The file has no name".to_string());
    let stem = path.file_stem().ok_or_else(not_a_file)?.to_string_lossy();
    let ext = path.extension().ok_or_else(not_a_file)?.to_string_lossy();
    (1..1000)
        .map(|n| match n {
            1 => format!("{stem} - {ending}.{ext}"),
            _ => format!("{stem} - {ending} ({n}).{ext}"),
        })
        .map(|name| path.with_file_name(name))
        .find(|p| !p.exists())
        .map(|p| p.to_string_lossy().into_owned())
        .ok_or_else(|| CoreError::data("output_save_failed", "no free name"))
}
