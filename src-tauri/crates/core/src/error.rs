use thiserror::Error;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("Execution blocked by scientific or operational gate: {0}")]
    GateBlocked(String),
    #[error("Path escapes authorized workspace root: {0}")]
    PathEscape(String),
    #[error("Symlink or reparse point escapes authorized root: {0}")]
    SymlinkEscape(String),
    #[error("Invalid argument: {0}")]
    InvalidArgument(String),
    #[error("Competing active job is already running (run_id={0})")]
    CompetingRun(String),
    #[error("Checksum mismatch for {path}: expected {expected}, actual {actual}")]
    ChecksumMismatch {
        path: String,
        expected: String,
        actual: String,
    },
    #[error("File exceeds safety limit ({limit_bytes} bytes): {path}")]
    FileTooLarge { path: String, limit_bytes: u64 },
    #[error("Unsupported format or schema: {0}")]
    UnsupportedFormat(String),
    #[error("Not found: {0}")]
    NotFound(String),
    #[error("Collision detected (refusing to overwrite existing evidence): {0}")]
    Collision(String),
    #[error("Process control or identity verification failed: {0}")]
    ProcessControl(String),
    /// A problem with the user's data or choices. The screen translates `code`; `detail` is
    /// usually a column name. See `src/i18n/dataAnalysis.ts` for the codes.
    #[error("data_error|{code}|{detail}")]
    Data { code: String, detail: String },
    #[error("Database error: {0}")]
    Database(rusqlite::Error),
    #[error("I/O error: {0}")]
    Io(std::io::Error),
    #[error("Serialization error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("CSV error: {0}")]
    Csv(csv::Error),
    #[error("Archive error: {0}")]
    Zip(zip::result::ZipError),
}

impl CoreError {
    pub fn data(code: &str, detail: impl Into<String>) -> Self {
        Self::Data {
            code: code.into(),
            detail: detail.into(),
        }
    }

    /// A file of the person that could not be written. `code` advises about the place and other programs,
    /// which does not help when the disk is full.
    pub fn not_saved(code: &str, e: std::io::Error) -> Self {
        match Self::from(e) {
            Self::Io(e) => Self::data(code, e.to_string()),
            full => full,
        }
    }
}

/// Everything the app calculates passes through files, so a full disk can stop it anywhere.
fn is_full(e: &std::io::Error) -> bool {
    use std::io::ErrorKind::{QuotaExceeded, StorageFull};
    matches!(e.kind(), StorageFull | QuotaExceeded)
}

impl From<std::io::Error> for CoreError {
    fn from(e: std::io::Error) -> Self {
        if is_full(&e) {
            return Self::data("disk_full", "");
        }
        Self::Io(e)
    }
}

impl From<csv::Error> for CoreError {
    fn from(e: csv::Error) -> Self {
        match e.kind() {
            csv::ErrorKind::Io(io) if is_full(io) => Self::data("disk_full", ""),
            _ => Self::Csv(e),
        }
    }
}

impl From<zip::result::ZipError> for CoreError {
    fn from(e: zip::result::ZipError) -> Self {
        match e {
            zip::result::ZipError::Io(io) if is_full(&io) => Self::data("disk_full", ""),
            e => Self::Zip(e),
        }
    }
}

impl From<rusqlite::Error> for CoreError {
    fn from(e: rusqlite::Error) -> Self {
        match e.sqlite_error_code() {
            Some(rusqlite::ErrorCode::DiskFull) => Self::data("disk_full", ""),
            _ => Self::Database(e),
        }
    }
}

impl From<CoreError> for String {
    fn from(err: CoreError) -> Self {
        err.to_string()
    }
}

pub type CoreResult<T> = Result<T, CoreError>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_full_disk_is_said_in_words() {
        let full = || std::io::Error::from(std::io::ErrorKind::StorageFull);
        for e in [
            CoreError::from(full()),
            CoreError::from(csv::Error::from(full())),
            CoreError::from(zip::result::ZipError::Io(full())),
        ] {
            assert_eq!(String::from(e), "data_error|disk_full|");
        }
        let other = CoreError::from(std::io::Error::from(std::io::ErrorKind::NotFound));
        assert!(matches!(other, CoreError::Io(_)));
    }

    #[test]
    fn a_file_without_room_is_told_apart_from_one_that_is_open_elsewhere() {
        let said = |kind: std::io::ErrorKind| {
            String::from(CoreError::not_saved("save_failed", kind.into()))
        };
        for full in [
            std::io::ErrorKind::StorageFull,
            std::io::ErrorKind::QuotaExceeded,
        ] {
            assert_eq!(said(full), "data_error|disk_full|");
        }
        let open = said(std::io::ErrorKind::PermissionDenied);
        assert!(open.starts_with("data_error|save_failed|"), "{open}");
    }

    #[test]
    fn a_store_without_room_says_so() {
        let store = rusqlite::Connection::open_in_memory().unwrap();
        let filled = store
            .execute_batch("CREATE TABLE t (x); PRAGMA max_page_count = 3;")
            .and_then(|()| store.execute("INSERT INTO t VALUES (zeroblob(100000))", []));
        let said = String::from(CoreError::from(filled.unwrap_err()));
        assert_eq!(said, "data_error|disk_full|");
        let other = store.execute("INSERT INTO nowhere VALUES (1)", []);
        let other = CoreError::from(other.unwrap_err());
        assert!(matches!(other, CoreError::Database(_)));
    }
}
