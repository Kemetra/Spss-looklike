//! A whole study in one file, to go on with it on another computer.
//!
//! The file is a ZIP under an ending of its own: the thesis as it would be saved, the data files that the
//! person chose, and a list of what is in it, with checksums, and of what stayed behind. The places of the
//! files lose their folders, because a folder often carries the name of its owner. What a script printed and
//! what SPSS wrote stay as they are, and the page says so.
//!
//! On the other computer everything is compared with the list and put in a new folder. Nothing that is
//! there takes part in that, nothing in the file is run, and what does not agree with the list leaves
//! nothing behind.

use crate::data_analysis::ENGINE;
use crate::dataset::{extension, Dataset, MAX_FILE_BYTES};
use crate::error::{CoreError, CoreResult};
use crate::file_now::{Seen, TableThen};
use crate::output_file::{self, replace_with, spare_data};
use crate::security::sha256_bytes;
use crate::versions::FileVersion;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::cell::Cell;
use std::collections::HashSet;
use std::fs::{self, File, OpenOptions};
use std::io::{BufReader, BufWriter, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use zip::write::SimpleFileOptions;
use zip::{ZipArchive, ZipWriter};

pub const EXTENSION: &str = "tsmove";
/// The list of what is in the file.
pub const LIST: &str = "study.json";
const FORMAT: &str = "thesis-studio-move";
const VERSION: u64 = 1;

/// What the app opens as data (`DATA_EXTENSIONS` in client.ts). Nothing else is taken along or taken out.
const DATA: [&str; 11] = [
    "xlsx", "xls", "xlsm", "xlsb", "ods", "csv", "tsv", "txt", "sav", "zsav", "zip",
];
const MAX_FILES: usize = 200;
/// All files together, unpacked.
const MAX_TOTAL: u64 = 1 << 30;
/// The list names files, results and plans. It holds no table, so each of them takes an object or two.
const MAX_LIST: u64 = 20 << 20;
const MAX_LIST_OBJECTS: usize = 100_000;
const MAX_LIST_VALUES: usize = 1_000_000;
/// The register at the end of a ZIP. A small file can claim millions of entries, which all stay in memory.
const MAX_REGISTER: u64 = 4 << 20;
/// The file itself: packing never makes the files in it much larger. The library makes room for as many
/// entries as a file says it has, and believes more of a larger one.
const MAX_PACK: u64 = MAX_TOTAL + MAX_LIST + MAX_REGISTER;

// ---- Where the data files are ----

/// Files of one name with different numbers that are looked into, in one folder.
const MAX_ALIKE: usize = 20;

/// A data file that a thesis leans on. `known`: the contents that it was read with. `tables`: the same as
/// tables, for a file that was only saved again.
#[derive(Debug, Clone, Deserialize)]
pub struct Sought {
    /// A name without a folder for one that stayed behind when the study was moved.
    pub path: String,
    pub known: Vec<String>,
    #[serde(default)]
    pub tables: Vec<TableThen>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum State {
    Here,
    /// Another one stands in its place, such as the same file with new answers.
    Changed,
    /// Not in its place, but the very same file lies in the folder that was looked in.
    Beside,
    /// Not in its place, and a file in that folder has its name and contents that the thesis does not know.
    Other,
    Gone,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Found {
    pub state: State,
    pub path: Option<String>,
    pub sha256: Option<String>,
    pub size: Option<u64>,
}

/// Looks for the data files of a thesis: each in its place, and else in the folder `beside`, by its name
/// and its contents.
pub fn find(
    seen: &mut Seen,
    files: &[Sought],
    beside: Option<&Path>,
    read: impl Fn(&FileVersion) -> CoreResult<Dataset>,
) -> Vec<Found> {
    let mut look_at = |path: PathBuf, sought: &Sought| {
        let size = fs::metadata(&path).ok()?.len();
        let (sha256, same) = seen.compare(&path, &sought.known, &sought.tables, &read)?;
        let found = move |state| Found {
            state,
            path: Some(path.to_string_lossy().into_owned()),
            sha256: Some(sha256),
            size: Some(size),
        };
        Some((same, found))
    };
    let gone = Found {
        state: State::Gone,
        path: None,
        sha256: None,
        size: None,
    };
    let look = |sought: &Sought| {
        if let Some((same, found)) = look_at(PathBuf::from(&sought.path), sought) {
            return found(if same { State::Here } else { State::Changed });
        }
        let name = bare(&sought.path);
        let mut other = None;
        for path in beside.map_or(vec![], |folder| named_like(folder, name)) {
            let is_own_name = path.ends_with(name);
            match look_at(path, sought) {
                Some((true, found)) => return found(State::Beside),
                Some((false, found)) if is_own_name => other = Some(found(State::Other)),
                _ => {}
            }
        }
        other.unwrap_or_else(|| gone.clone())
    };
    let mut found: Vec<Found> = files.iter().map(look).collect();
    // One that is another file of the thesis is no riddle.
    let known: HashSet<String> = (found.iter())
        .filter(|f| f.state != State::Other)
        .filter_map(|f| f.sha256.clone())
        .collect();
    for f in &mut found {
        if f.state == State::Other && f.sha256.as_ref().is_some_and(|sha| known.contains(sha)) {
            *f = gone.clone();
        }
    }
    found
}

/// The place of `name` in a folder, and then the files there that differ from it by a number only: two files
/// of one name get "answers.csv" and "answers (2).csv" on the way, and nobody can know which was which.
fn named_like(folder: &Path, name: &str) -> Vec<PathBuf> {
    let own = folder.join(name);
    let like = unnumbered(name);
    let mut others: Vec<PathBuf> = (fs::read_dir(folder).into_iter().flatten().flatten())
        .filter(|entry| unnumbered(&entry.file_name().to_string_lossy()) == like)
        .map(|entry| entry.path())
        .filter(|path| *path != own)
        .collect();
    others.sort();
    others.truncate(MAX_ALIKE);
    others.insert(0, own);
    others
}

/// "answers (2).csv" without its number.
fn unnumbered(name: &str) -> String {
    let name = name.to_lowercase();
    let (stem, ending) = name.rsplit_once('.').unwrap_or((&name, ""));
    let numbered = stem.strip_suffix(')').and_then(|s| s.rsplit_once('('));
    let plain = match numbered {
        Some((plain, n)) if !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit()) => plain,
        _ => stem,
    };
    format!("{}.{ending}", plain.trim_end())
}

/// The last part of a path, which can come from another system.
fn bare(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
}

// ---- The list ----

/// A data file as the page asks for it. `sha256`: what the person saw when they chose to take it along;
/// none for a file that stays here.
#[derive(Debug, Clone, Deserialize)]
pub struct DataFile {
    /// Every way in which the thesis writes its place.
    pub paths: Vec<String>,
    pub sha256: Option<String>,
    /// Goes into the list as it is: which data of the thesis it holds, and the contents they were read from.
    #[serde(default)]
    pub about: Map<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Packed {
    file: String,
    sha256: String,
    size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Listed {
    file: String,
    /// None for one that stayed behind.
    sha256: Option<String>,
    size: Option<u64>,
    #[serde(flatten)]
    about: Map<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct List {
    format: String,
    v: u64,
    id: String,
    app: String,
    /// See [`ENGINE`].
    engine: u32,
    study: Packed,
    data: Vec<Listed>,
    /// What the page says of the results, the scripts and the plans.
    #[serde(flatten)]
    about: Map<String, Value>,
}

// ---- Names ----

/// Windows keeps these for devices, whatever ending stands behind them.
fn is_device(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or(name).trim_end();
    let numbered = |s: &str| {
        let mut rest = s.chars().skip(3);
        matches!(s.get(..3), Some("COM" | "LPT"))
            && rest.next().is_some_and(|c| c.is_numeric())
            && rest.next().is_none()
    };
    let stem = stem.to_uppercase();
    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") || numbered(&stem)
}

/// The name as every system can write it, inside one folder.
fn plain(name: &str) -> String {
    let odd = |c: char| c.is_control() || r#"<>:"/\|?*"#.contains(c);
    let name: String = (name.chars())
        .map(|c| if odd(c) { '_' } else { c })
        .collect();
    let name = name.trim().trim_end_matches(['.', ' ']);
    match name.is_empty() || name.starts_with('.') || is_device(name) {
        true => format!("_{name}"),
        false => name.to_string(),
    }
}

/// Whether a name from a file of someone else stays in the folder and is of a kind that is taken out.
fn is_safe(name: &str, kinds: &[&str]) -> bool {
    plain(name) == name && kinds.contains(&extension(Path::new(name)).as_str())
}

/// "answers.csv", then "answers (2).csv". Windows takes "A.csv" and "a.csv" for one name.
fn free_name(name: &str, taken: &mut HashSet<String>) -> String {
    let (stem, ending) = name.rsplit_once('.').unwrap_or((name, ""));
    let mut n = 1;
    loop {
        let next = match n {
            1 => name.to_string(),
            _ => format!("{stem} ({n}).{ending}"),
        };
        if taken.insert(next.to_lowercase()) {
            return next;
        }
        n += 1;
    }
}

/// Puts every place that the thesis names through `change`. Approved plans name none, and their text is
/// what their fingerprint was made from.
fn move_places(doc: &mut Value, change: &impl Fn(&str) -> Option<String>) {
    fn walk(value: &mut Value, change: &impl Fn(&str) -> Option<String>) {
        match value {
            Value::Array(all) => all.iter_mut().for_each(|v| walk(v, change)),
            Value::Object(all) => {
                for (key, v) in all.iter_mut() {
                    match v {
                        Value::String(path) if key == "path" => {
                            if let Some(next) = change(path) {
                                *path = next;
                            }
                        }
                        _ => walk(v, change),
                    }
                }
            }
            _ => {}
        }
    }
    let Some(parts) = doc.as_object_mut() else {
        return;
    };
    for (name, part) in parts.iter_mut().filter(|(name, _)| *name != "plans") {
        debug_assert!(name != "path");
        walk(part, change);
    }
}

// ---- Writing ----

/// Writes the study at `dest`. `doc` is the thesis as it would be saved in `name`.
pub fn save(
    dest: &Path,
    name: &str,
    mut doc: Value,
    files: &[DataFile],
    about: Map<String, Value>,
) -> CoreResult<()> {
    if extension(dest) != EXTENSION {
        return Err(CoreError::InvalidArgument(format!(
            "The name of a study must end in .{EXTENSION}"
        )));
    }
    spare_data(dest)?;
    if files.len() > MAX_FILES {
        return Err(CoreError::data("study_too_large", ""));
    }
    let study = plain(&format!("{name}.{}", output_file::EXTENSION));
    let mut taken = HashSet::from([study.to_lowercase()]);
    let names: Vec<String> = (files.iter())
        .map(|f| plain(bare(f.paths.first().map_or("", |p| p))))
        .map(|name| free_name(&name, &mut taken))
        .collect();
    move_places(&mut doc, &|path| {
        let known = files.iter().position(|f| f.paths.iter().any(|p| p == path));
        // A place that nobody knows still tells the folders of this computer.
        Some(known.map_or_else(|| plain(bare(path)), |i| names[i].clone()))
    });
    let thesis = output_file::bytes_of(&doc)?;

    let failed = |e: std::io::Error| match CoreError::from(e) {
        CoreError::Io(e) => CoreError::data("study_save_failed", e.to_string()),
        full => full,
    };
    let options = SimpleFileOptions::default().last_modified_time(zip::DateTime::default());
    replace_with(dest, |out| {
        let mut zip = ZipWriter::new(BufWriter::new(out));
        zip.start_file(&study, options)?;
        zip.write_all(&thesis).map_err(failed)?;
        let mut total = thesis.len() as u64;
        let mut data = vec![];
        for (file, name) in files.iter().zip(&names) {
            let mut listed = Listed {
                file: name.clone(),
                sha256: None,
                size: None,
                about: file.about.clone(),
            };
            if let (Some(seen), Some(path)) = (&file.sha256, file.paths.first()) {
                if !DATA.contains(&extension(Path::new(name)).as_str()) {
                    return Err(CoreError::data("study_unsafe", name));
                }
                let mut from =
                    File::open(path).map_err(|_| CoreError::data("study_file_gone", name))?;
                zip.start_file(name, options)?;
                let room = MAX_FILE_BYTES.min(MAX_TOTAL.saturating_sub(total));
                let copied = copy(&mut from, &mut zip, room);
                let (sha256, size) = copied.map_err(|e| match e {
                    Copy::Read => CoreError::data("study_file_gone", name),
                    Copy::Write(e) => failed(e),
                    Copy::TooLong => CoreError::data("study_too_large", name),
                })?;
                // It was saved again since the person looked at it, or is being written at this moment.
                if sha256 != *seen {
                    return Err(CoreError::data("study_file_changed", name));
                }
                total += size;
                (listed.sha256, listed.size) = (Some(sha256), Some(size));
            }
            data.push(listed);
        }
        let list = List {
            format: FORMAT.into(),
            v: VERSION,
            id: uuid::Uuid::new_v4().to_string(),
            app: env!("CARGO_PKG_VERSION").into(),
            engine: ENGINE,
            study: Packed {
                file: study.clone(),
                sha256: sha256_bytes(&thesis),
                size: thesis.len() as u64,
            },
            data,
            about,
        };
        let list = serde_json::to_vec_pretty(&list)?;
        // What could not be opened again is not written.
        if !is_list(&list) {
            return Err(CoreError::data("study_too_large", LIST));
        }
        zip.start_file(LIST, options)?;
        zip.write_all(&list).map_err(failed)?;
        let mut out = zip.finish()?;
        out.flush().map_err(failed)
    })
    .map_err(|e| match e {
        CoreError::Io(e) => failed(e),
        CoreError::Zip(zip::result::ZipError::Io(e)) => failed(e),
        other => other,
    })
}

fn is_list(bytes: &[u8]) -> bool {
    bytes.len() as u64 <= MAX_LIST
        && output_file::has_at_most(bytes, MAX_LIST_OBJECTS, MAX_LIST_VALUES)
}

enum Copy {
    Read,
    Write(std::io::Error),
    TooLong,
}

/// Copies at most `most` bytes, and gives their fingerprint and their number.
fn copy(from: &mut impl Read, to: &mut impl Write, most: u64) -> Result<(String, u64), Copy> {
    let mut hasher = Sha256::new();
    let mut buffer = vec![0; 1 << 16];
    let mut size = 0;
    loop {
        let n = match from.read(&mut buffer) {
            Ok(0) => return Ok((hex::encode(hasher.finalize()), size)),
            Ok(n) => n,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => return Err(Copy::Read),
        };
        size += n as u64;
        if size > most {
            return Err(Copy::TooLong);
        }
        hasher.update(&buffer[..n]);
        to.write_all(&buffer[..n]).map_err(Copy::Write)?;
    }
}

// ---- Opening ----

/// Where the study is now.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Unpacked {
    pub thesis: String,
    pub folder: String,
    /// Data files that came along.
    pub files: usize,
}

/// A file that gives no more than what is left, so that a register without end is not read into memory.
struct Metered {
    file: BufReader<File>,
    left: Rc<Cell<u64>>,
}

impl Read for Metered {
    fn read(&mut self, into: &mut [u8]) -> std::io::Result<usize> {
        let n = self.file.read(into)?;
        let left = self.left.get().checked_sub(n as u64);
        self.left.set(left.unwrap_or(0));
        left.map(|_| n)
            .ok_or_else(|| std::io::Error::other("too much to read"))
    }
}

impl Seek for Metered {
    fn seek(&mut self, to: SeekFrom) -> std::io::Result<u64> {
        self.file.seek(to)
    }
}

type Archive = ZipArchive<Metered>;

fn damaged(name: impl Into<String>) -> CoreError {
    CoreError::data("study_damaged", name)
}

/// Compares everything in the file with its list, and puts it in a new folder inside `into`.
pub fn open(path: &Path, into: &Path) -> CoreResult<Unpacked> {
    let unreadable = || CoreError::data("study_unreadable", "");
    let file = File::open(path)
        .map_err(|_| CoreError::data("file_not_found", path.display().to_string()))?;
    if file.metadata().map_err(|_| unreadable())?.len() > MAX_PACK {
        return Err(CoreError::data("study_too_large", ""));
    }
    let left = Rc::new(Cell::new(MAX_REGISTER));
    let metered = Metered {
        file: BufReader::new(file),
        left: left.clone(),
    };
    let mut archive = ZipArchive::new(metered).map_err(|_| unreadable())?;
    // What is packed is smaller than what comes out of it, and that has limits of its own.
    left.set(2 * MAX_TOTAL);

    let list = read_list(&mut archive)?;
    let kinds = [output_file::EXTENSION];
    if !is_safe(&list.study.file, &kinds) {
        return Err(CoreError::data("study_unsafe", &list.study.file));
    }
    if list.data.len() > MAX_FILES {
        return Err(CoreError::data("study_too_large", ""));
    }
    let mut names = HashSet::from([list.study.file.to_lowercase()]);
    let mut room = MAX_TOTAL;
    let mut has_room = |name: &str, size: u64| {
        let left = room.checked_sub(size).filter(|_| size <= MAX_FILE_BYTES);
        room = left.ok_or_else(|| CoreError::data("study_too_large", name))?;
        CoreResult::Ok(())
    };
    has_room(&list.study.file, list.study.size)?;
    let mut coming = vec![];
    for listed in &list.data {
        let file = &listed.file;
        // One that stayed behind gives its name to the thesis, so it is looked at as well.
        if !is_safe(file, &DATA) {
            return Err(CoreError::data("study_unsafe", file));
        }
        if !names.insert(file.to_lowercase()) {
            return Err(damaged(file));
        }
        match (&listed.sha256, listed.size) {
            (Some(sha256), Some(size)) => {
                has_room(file, size)?;
                coming.push((file, sha256, size));
            }
            (None, None) => {}
            _ => return Err(damaged(file)),
        }
    }

    // The thesis is read before anything is written: one of a newer version stays in its pack.
    let mut thesis = vec![];
    let Packed { file, sha256, size } = &list.study;
    take(&mut archive, file, sha256, *size, &mut thesis)?;
    let mut doc = output_file::read(&thesis, Path::new(file))?;

    let stem = Path::new(file).file_stem().unwrap_or_default();
    let folder = new_folder(into, &stem.to_string_lossy())?;
    let written = (|| {
        for (name, sha256, size) in &coming {
            let mut out = create(&folder.join(name))?;
            take(&mut archive, name, sha256, *size, &mut out)?;
            out.sync_all().map_err(not_written)?;
        }
        // One that stayed behind keeps only its name. It never stood in this folder, so what the person puts
        // there under that name is not the same file with new answers. `find` looks into it.
        move_places(&mut doc, &|path| {
            let came = coming.iter().any(|(name, ..)| *name == path);
            came.then(|| folder.join(path).to_string_lossy().into_owned())
        });
        // The thesis comes last, so that a folder with a thesis in it is a whole one.
        let thesis = folder.join(file);
        output_file::save(&thesis, &doc, None)?;
        Ok(Unpacked {
            thesis: thesis.to_string_lossy().into_owned(),
            folder: folder.to_string_lossy().into_owned(),
            files: coming.len(),
        })
    })();
    if written.is_err() {
        // It was made a moment ago for this study alone.
        let _ = fs::remove_dir_all(&folder);
    }
    written
}

fn read_list(archive: &mut Archive) -> CoreResult<List> {
    let unreadable = || CoreError::data("study_unreadable", "");
    let mut bytes = vec![];
    let entry = archive.by_name(LIST).map_err(|_| unreadable())?;
    (entry.take(MAX_LIST + 1).read_to_end(&mut bytes)).map_err(|_| damaged(LIST))?;
    if !is_list(&bytes) {
        return Err(CoreError::data("study_too_large", LIST));
    }
    let raw: Value = serde_json::from_slice(&bytes).map_err(|_| unreadable())?;
    if raw["format"] != FORMAT {
        return Err(unreadable());
    }
    // A newer list can say things that would be lost here without a word.
    if raw["v"].as_u64().is_some_and(|v| v > VERSION) {
        return Err(CoreError::data("study_newer", ""));
    }
    serde_json::from_value(raw).map_err(|_| unreadable())
}

/// Takes one file out, and compares what came out with what the list says of it.
fn take(
    archive: &mut Archive,
    name: &str,
    sha256: &str,
    size: u64,
    to: &mut impl Write,
) -> CoreResult<()> {
    let mut entry = archive.by_name(name).map_err(|_| damaged(name))?;
    if entry.is_symlink() || entry.is_dir() {
        return Err(damaged(name));
    }
    match copy(&mut entry, to, size) {
        Ok(out) if out == (sha256.to_string(), size) => Ok(()),
        Ok(_) | Err(Copy::Read | Copy::TooLong) => Err(damaged(name)),
        Err(Copy::Write(e)) => Err(not_written(e)),
    }
}

fn not_written(e: std::io::Error) -> CoreError {
    match CoreError::from(e) {
        CoreError::Io(e) => CoreError::data("study_unpack_failed", e.to_string()),
        full => full,
    }
}

/// Never opens a file that is there already.
fn create(path: &Path) -> CoreResult<File> {
    let mut new = OpenOptions::new();
    let new = new.write(true).create_new(true);
    new.open(path).map_err(not_written)
}

/// A folder that was not there before, called after the study.
fn new_folder(into: &Path, name: &str) -> CoreResult<PathBuf> {
    let name = plain(name);
    for n in 1..1000 {
        let folder = into.join(match n {
            1 => name.clone(),
            _ => format!("{name} ({n})"),
        });
        match fs::create_dir(&folder) {
            Ok(()) => return Ok(folder),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(not_written(e)),
        }
    }
    Err(CoreError::data("study_unpack_failed", "no free name"))
}
