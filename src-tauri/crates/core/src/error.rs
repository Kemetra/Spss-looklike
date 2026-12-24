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
    Database(#[from] rusqlite::Error),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Serialization error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("CSV error: {0}")]
    Csv(#[from] csv::Error),
    #[error("Archive error: {0}")]
    Zip(#[from] zip::result::ZipError),
}

impl CoreError {
    pub fn data(code: &str, detail: impl Into<String>) -> Self {
        Self::Data {
            code: code.into(),
            detail: detail.into(),
        }
    }
}

impl From<CoreError> for String {
    fn from(err: CoreError) -> Self {
        err.to_string()
    }
}

pub type CoreResult<T> = Result<T, CoreError>;
