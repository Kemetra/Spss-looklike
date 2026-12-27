//! A pack of evidence: what stands behind the results of a thesis, in one ZIP for another person.
//!
//! The page gives the files as texts. This module adds the script that runs all the others and the
//! list of checksums, and makes sure that every name is safe to unpack anywhere. The same files give
//! the same bytes, so nothing here writes the time.

use crate::error::{CoreError, CoreResult};
use crate::output_file::replace;
use crate::r_code::pick_language;
use crate::security::{sha256_bytes, validate_relative_safe_path};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::io::{Cursor, Write};
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

/// In the form that `sha256sum -c` reads, so that no app is needed to check it.
pub const MANIFEST: &str = "manifest-sha256.txt";
pub const RUN_ALL: &str = "run-all.R";
const RUNNER: &str = include_str!("../../../resources/r_code/run_all.R");

#[derive(Debug, Clone, Deserialize)]
pub struct PackFile {
    pub name: String,
    pub text: String,
}

pub fn save(dest: &Path, files: &[PackFile], locale: &str) -> CoreResult<()> {
    crate::output_file::spare_data(dest)?;
    replace(dest, &pack(files, locale)?).map_err(|e| CoreError::data("save_failed", e.to_string()))
}

pub fn pack(files: &[PackFile], locale: &str) -> CoreResult<Vec<u8>> {
    let runner = pick_language(RUNNER, locale == "ar");
    let mut all = BTreeMap::from([(RUN_ALL, runner.as_str())]);
    for file in files {
        if !is_plain(&file.name) || all.insert(&file.name, &file.text).is_some() {
            return Err(CoreError::PathEscape(file.name.clone()));
        }
    }
    let manifest: String = (all.iter())
        .map(|(name, text)| format!("{}  {name}\n", sha256_bytes(text.as_bytes())))
        .collect();
    if all.insert(MANIFEST, &manifest).is_some() {
        return Err(CoreError::PathEscape(MANIFEST.into()));
    }
    let options = SimpleFileOptions::default().last_modified_time(zip::DateTime::default());
    let mut zip = ZipWriter::new(Cursor::new(vec![]));
    for (name, text) in all {
        zip.start_file(name, options)?;
        zip.write_all(text.as_bytes())?;
    }
    Ok(zip.finish()?.into_inner())
}

/// Letters, digits and folders only: such a name is the same on every system.
fn is_plain(name: &str) -> bool {
    let known = |c: char| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '/');
    name.chars().all(known)
        && name.split('/').all(|part| !part.is_empty())
        && validate_relative_safe_path(name).is_ok()
}
