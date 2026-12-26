use crate::error::{CoreError, CoreResult};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Component, Path, PathBuf};

pub const MAX_HASH_BYTES: u64 = 100 * 1024 * 1024; // 100 MiB safety cap
pub const MAX_CSV_BYTES: u64 = 25 * 1024 * 1024; // 25 MiB per CSV table

/// Validate a relative path string: reject empty, null bytes, backslashes, drive prefixes,
/// absolute paths, and `..` traversal components.
pub fn validate_relative_safe_path(rel: &str) -> CoreResult<PathBuf> {
    if rel.is_empty() || rel.contains('\0') {
        return Err(CoreError::PathEscape(
            "Empty or null-byte path rejected".into(),
        ));
    }
    if rel.contains('\\') {
        return Err(CoreError::PathEscape(format!(
            "Backslash path rejected in portable relative path: {rel}"
        )));
    }
    if rel.starts_with('/') {
        return Err(CoreError::PathEscape(format!(
            "Absolute path rejected: {rel}"
        )));
    }
    // Reject Windows drive letter prefixes like C:
    let bytes = rel.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return Err(CoreError::PathEscape(format!(
            "Drive-prefixed path rejected: {rel}"
        )));
    }
    let p = Path::new(rel);
    let mut clean = PathBuf::new();
    for comp in p.components() {
        match comp {
            Component::Normal(seg) => clean.push(seg),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(CoreError::PathEscape(format!(
                    "Disallowed path component in '{rel}'"
                )));
            }
        }
    }
    if clean.as_os_str().is_empty() {
        return Err(CoreError::PathEscape("Path resolves to empty".into()));
    }
    Ok(clean)
}

/// Canonicalize `candidate` relative to `root` and guarantee that neither symlink
/// resolution nor traversal escapes `root`.
pub fn canonicalize_within(root: &Path, candidate: &Path) -> CoreResult<PathBuf> {
    let canon_root = fs::canonicalize(root).map_err(|e| {
        CoreError::PathEscape(format!("Cannot canonicalize root {}: {e}", root.display()))
    })?;

    let joined = if candidate.is_absolute() {
        candidate.to_path_buf()
    } else {
        let rel_str = candidate.to_string_lossy();
        let clean = validate_relative_safe_path(&rel_str.replace('\\', "/"))?;
        canon_root.join(clean)
    };

    // Inspect symlink metadata if present before canonicalizing so we can label escapes clearly.
    let meta = fs::symlink_metadata(&joined).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            CoreError::NotFound(joined.display().to_string())
        } else {
            CoreError::Io(e)
        }
    })?;

    let is_symlink = meta.file_type().is_symlink();
    let canon_target = fs::canonicalize(&joined).map_err(|e| {
        CoreError::PathEscape(format!("Cannot canonicalize {}: {e}", joined.display()))
    })?;

    if !canon_target.starts_with(&canon_root) {
        return if is_symlink {
            Err(CoreError::SymlinkEscape(format!(
                "{} -> {} escapes {}",
                joined.display(),
                canon_target.display(),
                canon_root.display()
            )))
        } else {
            Err(CoreError::PathEscape(format!(
                "{} escapes {}",
                canon_target.display(),
                canon_root.display()
            )))
        };
    }

    Ok(canon_target)
}

/// Compute SHA256 hex digest of a file with an upper size limit.
pub fn sha256_file(path: &Path, max_bytes: u64) -> CoreResult<(String, u64)> {
    let meta = fs::metadata(path)?;
    if !meta.is_file() {
        return Err(CoreError::InvalidArgument(format!(
            "Not a regular file: {}",
            path.display()
        )));
    }
    let size = meta.len();
    if size > max_bytes {
        return Err(CoreError::FileTooLarge {
            path: path.display().to_string(),
            limit_bytes: max_bytes,
        });
    }
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok((hex::encode(hasher.finalize()), size))
}

pub fn sha256_bytes(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}

/// The digest of many texts, each with its length, so that "a", "bc" is not "ab", "c".
#[derive(Default)]
pub struct Contents(Sha256);

impl Contents {
    pub fn add(&mut self, text: &str) {
        self.0.update((text.len() as u64).to_le_bytes());
        self.0.update(text.as_bytes());
    }

    pub fn done(self) -> String {
        hex::encode(self.0.finalize())
    }
}

/// Validate worker count within 1..=max_allowed.
pub fn validate_worker_count(workers: u32, max_allowed: u32) -> CoreResult<u32> {
    if workers < 1 || workers > max_allowed {
        return Err(CoreError::InvalidArgument(format!(
            "Worker count {workers} outside allowed range 1..={max_allowed}"
        )));
    }
    Ok(workers)
}

/// Validate stage identifier (strict allowlist pattern: ASCII alphanumeric, underscore, hyphen).
pub fn validate_identifier(token: &str, field: &str) -> CoreResult<()> {
    if token.is_empty()
        || token.len() > 64
        || !token
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(CoreError::InvalidArgument(format!(
            "Invalid {field} token rejected: '{token}'"
        )));
    }
    Ok(())
}

/// Returns true if a filename has an executable or script extension that must never be unpacked.
pub fn is_executable_extension(rel_path: &str) -> bool {
    let lower = rel_path.to_ascii_lowercase();
    [
        ".exe", ".bat", ".cmd", ".ps1", ".vbs", ".js", ".mjs", ".sh", ".r", ".rmd", ".dll", ".so",
        ".dylib", ".msi", ".scr", ".com", ".py",
    ]
    .iter()
    .any(|ext| lower.ends_with(ext))
}

/// Check if an artifact filename matches sensitive branch/case/influence/CV/ID-map patterns.
pub fn is_sensitive_filename(rel_path: &str) -> bool {
    let lower = rel_path.to_ascii_lowercase();
    lower.contains("restricted")
        || lower.contains("influence")
        || lower.contains("branch_level")
        || lower.contains("case_level")
        || lower.contains("id_map")
        || lower.contains("raw_responses")
        || lower.contains("individual_")
        || lower.contains("cooks")
        || lower.contains("_cv_")
}
