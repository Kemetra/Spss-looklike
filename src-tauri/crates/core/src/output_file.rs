//! The saved files of the app, as JSON: a thesis with every result the person kept, a template of one,
//! and their settings. The screen owns the contents; this module makes sure that a file is ours, and that
//! saving never leaves half a file.

use crate::dataset::{extension, read_limited, MAX_FILE_BYTES};
use crate::error::{CoreError, CoreResult};
use serde_json::Value;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const EXTENSION: &str = "tsout";
const FORMAT: &str = "thesis-studio-output";
/// 2: more than one data file in the list. The screen writes 1 while there is one, so that an older version can open it.
const VERSION: u64 = 2;
/// The choices of a person, to take them to another computer.
const SETTINGS_EXTENSION: &str = "tsset";
const SETTINGS_FORMAT: &str = "thesis-studio-settings";
const SETTINGS_VERSION: u64 = 1;
/// What a thesis asks and how it prepares its answers, for other data. No answers and no results are in it,
/// so it has a name of its own: a version that does not know it says so, and never shows an empty thesis.
const TEMPLATE_EXTENSION: &str = "tstemplate";
const TEMPLATE_FORMAT: &str = "thesis-studio-template";
const TEMPLATE_VERSION: u64 = 1;

/// Objects and values of one file. An object of a few letters takes hundreds of bytes in memory, so a file
/// of nothing but small ones would take many times its size.
const MAX_OBJECTS: usize = 2_000_000;
const MAX_VALUES: usize = 20_000_000;

/// Whether the text of a file has room in memory once it is read.
pub(crate) fn has_room(json: &[u8]) -> bool {
    has_at_most(json, MAX_OBJECTS, MAX_VALUES)
}

/// The same for a text that has reason to hold less.
pub(crate) fn has_at_most(json: &[u8], most_objects: usize, most_values: usize) -> bool {
    let (mut objects, mut values) = (0, 0);
    let (mut in_text, mut escaped) = (false, false);
    for byte in json {
        match byte {
            _ if escaped => escaped = false,
            b'\\' if in_text => escaped = true,
            b'"' => in_text = !in_text,
            _ if in_text => {}
            b'{' => objects += 1,
            b',' | b'[' => values += 1,
            _ => {}
        }
    }
    objects <= most_objects && values <= most_values
}

/// The kinds that the app hands to the program of the person. A script can write any file, so the kinds
/// that run by themselves are not here.
const OPENS: [&str; 15] = [
    "docx", "xlsx", "pptx", "pdf", "html", "png", "svg", "jpg", "jpeg", "csv", "tsv", "txt", "sav",
    "sps", "mcpb",
];
/// How many files are remembered. A person goes back to the last ones only.
const REMEMBERED: usize = 200;

/// The files that the app wrote or opened since it started, each in a place that the person chose.
static KNOWN: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());

/// The data files that were read since the app started. The answers in them may be nowhere else.
static DATA_FILES: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());

/// One name for a file, however its place is written.
fn real(path: &Path) -> PathBuf {
    path.canonicalize().unwrap_or_else(|_| path.to_path_buf())
}

/// From now on no result, script file or copy of the data takes the place of this file. The file of all
/// responses grows in its own place, and joined measurements look after the files they come from.
pub(crate) fn protect(path: &Path) {
    let path = real(path);
    let mut files = DATA_FILES.lock().unwrap_or_else(|e| e.into_inner());
    if !files.contains(&path) {
        files.push(path);
    }
}

/// Refuses the place of a data file. The save window only asks whether to replace a file, and does not know
/// that it holds the answers.
pub(crate) fn spare_data(dest: &Path) -> CoreResult<()> {
    let files = DATA_FILES.lock().unwrap_or_else(|e| e.into_inner());
    match files.contains(&real(dest)) {
        true => Err(CoreError::data("save_over_source", "")),
        false => Ok(()),
    }
}

/// From now on a page may ask to open this file or to show where it is.
pub fn remember(path: &Path) {
    let mut known = KNOWN.lock().unwrap_or_else(|e| e.into_inner());
    known.retain(|p| p != path);
    known.push(path.to_path_buf());
    let extra = known.len().saturating_sub(REMEMBERED);
    known.drain(..extra);
}

/// A file that a page asks to show in its folder. A path can come from inside a thesis that somebody
/// else made, and Windows tells its user's name to any computer that a path leads to. So nothing but a
/// remembered file is ever shown.
pub fn to_show(path: &Path) -> CoreResult<()> {
    let known = KNOWN.lock().unwrap_or_else(|e| e.into_inner());
    if !known.iter().any(|p| p == path) {
        return Err(CoreError::data("saved_unknown", ""));
    }
    drop(known);
    if !path.is_file() {
        return Err(CoreError::data("saved_gone", ""));
    }
    Ok(())
}

/// The same for opening it in the program of its kind.
pub fn to_open(path: &Path) -> CoreResult<()> {
    if !OPENS.contains(&extension(path).as_str()) {
        return Err(CoreError::data("saved_kind", ""));
    }
    to_show(path)
}

/// What a file with this name has to say about itself.
fn kind_of(path: &Path) -> (&'static str, u64) {
    match extension(path).as_str() {
        SETTINGS_EXTENSION => (SETTINGS_FORMAT, SETTINGS_VERSION),
        TEMPLATE_EXTENSION => (TEMPLATE_FORMAT, TEMPLATE_VERSION),
        _ => (FORMAT, VERSION),
    }
}

/// `replaces` is when the file was saved that the open thesis came from. When another one is there by now,
/// from another computer or a folder that is shared, it stays: the work in it is nowhere else.
pub fn save(path: &Path, doc: &Value, replaces: Option<&str>) -> CoreResult<()> {
    let (what, ending) = match doc["format"].as_str() {
        Some(SETTINGS_FORMAT) => ("settings", SETTINGS_EXTENSION),
        Some(TEMPLATE_FORMAT) => ("template", TEMPLATE_EXTENSION),
        _ => ("output", EXTENSION),
    };
    if extension(path) != ending {
        return Err(CoreError::InvalidArgument(format!(
            "The {what} file name must end in .{ending}"
        )));
    }
    let bytes = bytes_of(doc)?;
    if replaces.is_some_and(|last| is_another(path, last)) {
        return Err(CoreError::data("output_changed", ""));
    }
    replace(path, &bytes).map_err(|e| CoreError::not_saved("output_save_failed", e))
}

/// The file as it is written. What could not be opened again is not saved either.
pub(crate) fn bytes_of(doc: &Value) -> CoreResult<Vec<u8>> {
    let bytes = serde_json::to_vec(doc)?;
    match bytes.len() as u64 > MAX_FILE_BYTES || !has_room(&bytes) {
        true => Err(CoreError::data("output_too_large", "")),
        false => Ok(bytes),
    }
}

/// Whether the file is not the one that was saved at `last`. One that is gone is no other file.
fn is_another(path: &Path, last: &str) -> bool {
    #[derive(serde::Deserialize)]
    struct Saved {
        #[serde(rename = "savedAt")]
        at: String,
    }
    // What cannot be read at all cannot be replaced either, and the writing says why.
    fs::read(path).is_ok_and(|bytes| {
        serde_json::from_slice::<Saved>(&bytes).map_or(true, |saved| saved.at != last)
    })
}

/// Written beside the old file and then moved over it, so a power cut keeps one of the two.
pub(crate) fn replace(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    replace_with(path, |f| f.write_all(bytes))
}

/// The same for a file that is too large to be held in memory first.
pub(crate) fn replace_with<E: From<std::io::Error>>(
    path: &Path,
    write: impl FnOnce(&mut fs::File) -> Result<(), E>,
) -> Result<(), E> {
    // A thesis from another computer names files that stayed there without a folder. Written to such a name,
    // a file would land in the folder that the app was started in, over whatever has that name there.
    if !path.is_absolute() {
        let why = "The place has no folder";
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, why).into());
    }
    // Its own short name: a long title and this one together could be more than a disk allows.
    let draft = path.with_file_name(format!("{}.tmp", uuid::Uuid::new_v4()));
    let written = (|| {
        let mut f = fs::File::create(&draft)?;
        write(&mut f)?;
        Ok(f.sync_all()?)
    })();
    written
        .and_then(|()| Ok(fs::rename(&draft, path)?))
        .inspect(|()| remember(path))
        .inspect_err(|_| {
            let _ = fs::remove_file(&draft);
        })
}

pub fn open(path: &Path) -> CoreResult<Value> {
    let doc = read(&read_limited(path)?, path)?;
    remember(path);
    Ok(doc)
}

/// What stands in a file with the name `path`, when it is one of ours and of a version that is known here.
pub(crate) fn read(bytes: &[u8], path: &Path) -> CoreResult<Value> {
    let unreadable = || CoreError::data("output_unreadable", "");
    if !has_room(bytes) {
        return Err(unreadable());
    }
    let doc: Value = serde_json::from_slice(bytes).map_err(|_| unreadable())?;
    let (format, version) = kind_of(path);
    if doc["format"] != format {
        return Err(unreadable());
    }
    match doc["v"].as_u64() {
        Some(v) if (1..=version).contains(&v) => Ok(doc),
        Some(v) if v > version => Err(CoreError::data("output_newer", "")),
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
