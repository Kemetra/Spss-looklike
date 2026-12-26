//! Looks whether data files were changed since they were read. New answers often come after the results
//! are written, and nothing else would tell that the numbers are from before them.

use crate::dataset::{Dataset, MAX_FILE_BYTES};
use crate::error::CoreResult;
use crate::security::sha256_file;
use crate::versions::FileVersion;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

/// Two savings within this time can carry the same time on some disks.
const TOO_FRESH: Duration = Duration::from_secs(3);

#[derive(Debug, Clone, Deserialize)]
pub struct KnownFile {
    #[serde(flatten)]
    pub file: FileVersion,
    /// The contents that the app has met before. Such a file is not read again.
    pub known: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FileNow {
    pub sha256: String,
    /// `None` for a file that is known, and where the table is no longer to be found.
    pub table: Option<TableNow>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TableNow {
    pub contents: String,
    pub rows: usize,
}

#[derive(Debug, Default)]
pub struct Seen {
    files: BTreeMap<PathBuf, (SystemTime, u64, String)>,
    tables: BTreeMap<String, Option<TableNow>>,
}

impl Seen {
    /// `None` when the file cannot be read, for example because another program is writing it.
    pub fn now(
        &mut self,
        KnownFile { file, known }: &KnownFile,
        read: impl Fn(&FileVersion) -> CoreResult<Dataset>,
    ) -> Option<FileNow> {
        let sha256 = self.fingerprint(Path::new(file.path.as_deref()?))?;
        if known.contains(&sha256) {
            let table = None;
            return Some(FileNow { sha256, table });
        }
        let about = (&sha256, &file.sheet, &file.encoding, &file.reading);
        let table = self.tables.entry(format!("{about:?}")).or_insert_with(|| {
            let summary = read(file).ok()?.summary;
            // It can have changed once more since it was looked at. The next look finds that.
            (summary.sha256 == sha256).then_some(TableNow {
                contents: summary.contents,
                rows: summary.rows,
            })
        });
        let table = table.clone();
        Some(FileNow { sha256, table })
    }

    fn fingerprint(&mut self, path: &Path) -> Option<String> {
        let about = std::fs::metadata(path).ok()?;
        let (changed, size) = (about.modified().ok()?, about.len());
        if let Some((then, length, sha256)) = self.files.get(path) {
            if (*then, *length) == (changed, size) {
                return Some(sha256.clone());
            }
        }
        let (sha256, _) = sha256_file(path, MAX_FILE_BYTES).ok()?;
        self.files.remove(path);
        if changed.elapsed().is_ok_and(|age| age > TOO_FRESH) {
            let known = (changed, size, sha256.clone());
            self.files.insert(path.to_path_buf(), known);
        }
        Some(sha256)
    }
}
