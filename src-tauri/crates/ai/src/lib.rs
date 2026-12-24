//! The optional AI assistant.
//!
//! It never calculates, never runs an analysis and never sees data rows: its request types have no
//! field for them. It returns text, or choices for a form that the person still has to run.

mod keys;
mod numbers;
mod provider;
mod task;

pub use keys::Keys;
pub use numbers::Segment;
pub use provider::{Assistant, Connection, Provider};
pub use task::{
    AnalysisInfo, ColumnInfo, Language, Preview, Reply, ResultText, Table, TableRow, Task,
};

/// The screen translates the code. No variant carries what the service wrote, because services
/// repeat part of the key in their error messages.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum AiError {
    #[error("ai_error|no_key|")]
    NoKey,
    #[error("ai_error|bad_key|")]
    BadKey,
    #[error("ai_error|key_store|")]
    KeyStore,
    #[error("ai_error|offline|")]
    Offline,
    #[error("ai_error|timeout|")]
    Timeout,
    #[error("ai_error|quota|")]
    Quota,
    #[error("ai_error|busy|")]
    Busy,
    #[error("ai_error|model_missing|")]
    ModelMissing,
    #[error("ai_error|refused|")]
    Refused,
    #[error("ai_error|cut_short|")]
    CutShort,
    #[error("ai_error|unreadable|")]
    Unreadable,
    #[error("ai_error|nothing_to_send|")]
    NothingToSend,
    #[error("ai_error|service|{0}")]
    Service(u16),
}

impl From<AiError> for String {
    fn from(err: AiError) -> Self {
        err.to_string()
    }
}
