use crate::error::{CoreError, CoreResult};
use crate::models::{
    ArchiveImportResult, Artifact, ArtifactSensitivity, EvidenceLink, ExportManifest,
    ReproducibilityPassport, ResearchHypothesis, ResearchPlanRevision, RunRecord, Workspace,
};
use crate::security::{is_executable_extension, sha256_bytes, validate_relative_safe_path};
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{Cursor, Read, Write};
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

pub const MAX_ARCHIVE_ENTRIES: usize = 500;
pub const MAX_ARCHIVE_TOTAL_BYTES: u64 = 100 * 1024 * 1024; // 100 MiB
pub const MAX_ARCHIVE_ENTRY_BYTES: u64 = 25 * 1024 * 1024; // 25 MiB

/// Absolute paths on the researcher's machine that a default export must not reveal.
struct LocalPaths {
    /// Spellings of the workspace root, longest first.
    roots: Vec<String>,
    executables: Vec<String>,
}

impl LocalPaths {
    fn new(workspace: &Workspace, runs: &[RunRecord]) -> Self {
        let root = workspace.root_path.clone();
        // Windows canonical paths start with `\\?\`; R prints them without it and with `/`.
        let plain = root.trim_start_matches(r"\\?\").to_string();
        let mut roots = vec![
            root.replace('\\', r"\\"),
            plain.replace('\\', r"\\"),
            plain.replace('\\', "/"),
            root,
            plain,
        ];
        roots.sort_by_key(|p| std::cmp::Reverse(p.len()));
        roots.dedup();
        let mut executables: Vec<String> = runs
            .iter()
            .filter_map(|r| r.executable_path.clone())
            .filter(|p| p.contains(['/', '\\']))
            .collect();
        executables.sort();
        executables.dedup();
        Self { roots, executables }
    }

    fn appear_in(&self, bytes: &[u8]) -> bool {
        let text = String::from_utf8_lossy(bytes);
        self.roots.iter().any(|root| text.contains(root.as_str()))
    }

    fn scrub(&self, value: &mut serde_json::Value) {
        match value {
            serde_json::Value::String(text) => *text = self.scrub_text(text),
            serde_json::Value::Array(items) => items.iter_mut().for_each(|v| self.scrub(v)),
            serde_json::Value::Object(map) => map.values_mut().for_each(|v| self.scrub(v)),
            _ => {}
        }
    }

    fn scrub_text(&self, text: &str) -> String {
        // Recorded commands look like `<Rscript> --vanilla <bridge script> --workspace <root> ...`.
        let mut out = match text.split_once(" --vanilla ") {
            Some((exe, rest)) => match rest.split_once(" --workspace ") {
                Some((bridge, args)) => format!(
                    "{} --vanilla {} --workspace {args}",
                    file_name(exe),
                    file_name(bridge)
                ),
                None => text.to_string(),
            },
            None => text.to_string(),
        };
        for exe in &self.executables {
            out = out.replace(exe.as_str(), file_name(exe));
        }
        for root in &self.roots {
            out = out.replace(root.as_str(), "<workspace>");
        }
        out
    }
}

/// Last component of a path written with either separator.
fn file_name(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
}

#[allow(clippy::too_many_arguments)]
pub fn export_archive(
    workspace: &Workspace,
    artifacts: &[Artifact],
    runs: &[RunRecord],
    passports: &[ReproducibilityPassport],
    plans: &[ResearchPlanRevision],
    hypotheses: &[ResearchHypothesis],
    links: &[EvidenceLink],
    destination_zip: &Path,
    include_sensitive_private: bool,
    warning_acknowledged: bool,
) -> CoreResult<ExportManifest> {
    if include_sensitive_private && !warning_acknowledged {
        return Err(CoreError::GateBlocked(
            "Private export containing restricted artifacts requires explicit confidentiality warning acknowledgment.".into(),
        ));
    }

    if let Some(parent) = destination_zip.parent() {
        fs::create_dir_all(parent)?;
    }

    let ws_root = Path::new(&workspace.root_path);
    // Whole in memory first, so that an older copy in the same place stays when this one cannot be written.
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    let local_paths = LocalPaths::new(workspace, runs);
    let portable = |mut value: serde_json::Value| {
        if !include_sensitive_private {
            local_paths.scrub(&mut value);
        }
        value
    };

    let mut files_sha = BTreeMap::new();
    let mut omissions = Vec::new();
    let mut add_bytes =
        |zip_writer: &mut ZipWriter<Cursor<Vec<u8>>>, rel: &str, bytes: &[u8]| -> CoreResult<()> {
            zip_writer.start_file(rel, opts)?;
            zip_writer.write_all(bytes)?;
            files_sha.insert(rel.to_string(), sha256_bytes(bytes));
            Ok(())
        };

    // Portable metadata JSON (scrubbed: zero absolute local root_path in default aggregate export!).
    let safe_workspace_meta = serde_json::json!({
        "id": workspace.id,
        "studyId": workspace.study_id,
        "title": workspace.title,
        "titleAr": workspace.title_ar,
        "adapterId": workspace.adapter_id,
        "adapterVersion": workspace.adapter_version,
        "syntheticFixture": workspace.synthetic_fixture,
        "freezeId": workspace.freeze_id,
        "manifestSha256": workspace.manifest_sha256,
        "health": workspace.health,
        "fieldworkWindow": workspace.fieldwork_window,
        "expectedCounts": workspace.expected_counts,
        "observedCounts": workspace.observed_counts,
        "localRootScrubbed": !include_sensitive_private,
    });
    add_bytes(
        &mut zip,
        "metadata/workspace.json",
        serde_json::to_string_pretty(&safe_workspace_meta)?.as_bytes(),
    )?;
    add_bytes(
        &mut zip,
        "metadata/runs.json",
        serde_json::to_string_pretty(&portable(serde_json::to_value(runs)?))?.as_bytes(),
    )?;
    add_bytes(
        &mut zip,
        "metadata/passports.json",
        serde_json::to_string_pretty(&portable(serde_json::to_value(passports)?))?.as_bytes(),
    )?;
    add_bytes(
        &mut zip,
        "metadata/plan_revisions.json",
        serde_json::to_string_pretty(plans)?.as_bytes(),
    )?;
    add_bytes(
        &mut zip,
        "metadata/hypotheses.json",
        serde_json::to_string_pretty(hypotheses)?.as_bytes(),
    )?;
    add_bytes(
        &mut zip,
        "metadata/evidence_links.json",
        serde_json::to_string_pretty(links)?.as_bytes(),
    )?;

    for art in artifacts {
        if art.artifact_type == "rds_attachment" || art.artifact_type == "binary_checkpoint" {
            omissions.push(format!(
                "{} (omitted: binary R/checkpoint artifact — metadata SHA256 only)",
                art.relative_path
            ));
            continue;
        }
        if art.sensitivity == ArtifactSensitivity::RestrictedConfidential
            && !include_sensitive_private
        {
            omissions.push(format!(
                "{} (omitted: restricted confidential artifact excluded by default)",
                art.relative_path
            ));
            continue;
        }
        if is_executable_extension(&art.relative_path) {
            omissions.push(format!(
                "{} (omitted: executable/script file excluded from portable archive)",
                art.relative_path
            ));
            continue;
        }
        if art.artifact_type == "csv_table"
            || art.artifact_type == "log"
            || art.artifact_type == "document"
            || art.artifact_type == "json_manifest"
        {
            let abs = ws_root.join(&art.relative_path);
            if let Ok(bytes) = fs::read(&abs) {
                if !include_sensitive_private && local_paths.appear_in(&bytes) {
                    omissions.push(format!(
                        "{} (omitted: mentions a local folder path)",
                        art.relative_path
                    ));
                    continue;
                }
                if (bytes.len() as u64) <= MAX_ARCHIVE_ENTRY_BYTES {
                    let entry_name = format!("evidence/{}", art.relative_path.replace('\\', "/"));
                    add_bytes(&mut zip, &entry_name, &bytes)?;
                } else {
                    omissions.push(format!(
                        "{} (omitted: exceeds per-file export cap)",
                        art.relative_path
                    ));
                }
            }
        }
    }

    omissions.push(
        "Raw study data, SQLite metadata DB, local absolute paths, and secrets excluded by design."
            .into(),
    );

    let manifest = ExportManifest {
        schema_version: "1.0".into(),
        export_id: format!("exp:{}", &uuid::Uuid::new_v4().to_string()[..8]),
        workspace_id: workspace.id.clone(),
        study_id: workspace.study_id.clone(),
        adapter_id: workspace.adapter_id.clone(),
        adapter_version: workspace.adapter_version.clone(),
        confidentiality: if include_sensitive_private {
            "private_owner_selected".into()
        } else {
            "aggregate_non_sensitive".into()
        },
        created_at: chrono::Utc::now().to_rfc3339(),
        includes_raw_data: false,
        includes_executable_scripts: false,
        files: files_sha,
        omissions,
        source_dependencies: vec![
            format!(
                "freeze_id:{}",
                workspace.freeze_id.as_deref().unwrap_or("unspecified")
            ),
            "Original raw dataset and R runtime remain external to this portable evidence bundle."
                .into(),
        ],
    };

    zip.start_file("archive_manifest.json", opts)?;
    zip.write_all(serde_json::to_string_pretty(&manifest)?.as_bytes())?;
    let bytes = zip.finish()?.into_inner();
    crate::output_file::replace(destination_zip, &bytes)?;

    Ok(manifest)
}

/// Safely validate and extract a portable evidence archive into a new target directory.
/// Rejects Zip Slip, symlinks, executable extensions, zip bombs, tampered SHA256s, and overwrite collisions.
pub fn import_archive(zip_path: &Path, target_dir: &Path) -> CoreResult<ArchiveImportResult> {
    if !zip_path.is_file() {
        return Err(CoreError::NotFound(zip_path.display().to_string()));
    }
    if target_dir.exists() {
        let mut iter = fs::read_dir(target_dir)?;
        if iter.next().is_some() {
            return Err(CoreError::Collision(format!(
                "Target directory '{}' is non-empty. Refusing to overwrite existing evidence.",
                target_dir.display()
            )));
        }
    }

    let file = File::open(zip_path)?;
    let mut archive = ZipArchive::new(file)?;
    if archive.len() > MAX_ARCHIVE_ENTRIES {
        return Err(CoreError::FileTooLarge {
            path: zip_path.display().to_string(),
            limit_bytes: MAX_ARCHIVE_ENTRIES as u64,
        });
    }

    // Pass 1: validate EVERY entry path, symlink mode, extension, and size before writing anything to disk.
    let mut total_uncompressed = 0u64;
    let mut has_manifest = false;
    for i in 0..archive.len() {
        let entry = archive.by_index(i)?;
        let raw_name = entry.name()?.to_string();
        if raw_name == "archive_manifest.json" {
            has_manifest = true;
        }
        if entry.is_symlink() {
            return Err(CoreError::SymlinkEscape(format!(
                "Archive contains disallowed symlink entry: '{raw_name}'"
            )));
        }
        if entry.is_dir() {
            let trimmed = raw_name.trim_end_matches('/');
            if !trimmed.is_empty() {
                validate_relative_safe_path(trimmed)?;
            }
            continue;
        }
        validate_relative_safe_path(&raw_name)?;
        if is_executable_extension(&raw_name) {
            return Err(CoreError::UnsupportedFormat(format!(
                "Archive contains disallowed executable/script file: '{raw_name}'"
            )));
        }
        if entry.size() > MAX_ARCHIVE_ENTRY_BYTES {
            return Err(CoreError::FileTooLarge {
                path: raw_name,
                limit_bytes: MAX_ARCHIVE_ENTRY_BYTES,
            });
        }
        total_uncompressed = total_uncompressed.saturating_add(entry.size());
        if total_uncompressed > MAX_ARCHIVE_TOTAL_BYTES {
            return Err(CoreError::FileTooLarge {
                path: zip_path.display().to_string(),
                limit_bytes: MAX_ARCHIVE_TOTAL_BYTES,
            });
        }
    }
    if !has_manifest {
        return Err(CoreError::UnsupportedFormat(
            "Archive missing required archive_manifest.json".into(),
        ));
    }

    // The sizes above are what the archive says of itself. This counts what really comes out.
    let mut left = MAX_ARCHIVE_TOTAL_BYTES;
    let mut unpacked = |entry: &mut dyn Read, name: &str| -> CoreResult<Vec<u8>> {
        let limit_bytes = left.min(MAX_ARCHIVE_ENTRY_BYTES);
        let mut bytes = Vec::new();
        entry.take(limit_bytes + 1).read_to_end(&mut bytes)?;
        left = left.saturating_sub(bytes.len() as u64);
        match bytes.len() as u64 > limit_bytes {
            true => Err(CoreError::FileTooLarge {
                path: name.to_string(),
                limit_bytes,
            }),
            false => Ok(bytes),
        }
    };

    // Read manifest first
    let manifest: ExportManifest = {
        let name = "archive_manifest.json";
        serde_json::from_slice(&unpacked(&mut archive.by_name(name)?, name)?)?
    };
    if manifest.schema_version != "1.0" {
        return Err(CoreError::UnsupportedFormat(format!(
            "Unsupported archive schema version '{}'",
            manifest.schema_version
        )));
    }

    // Pass 2: verify EVERY declared file's SHA256 in memory before creating target files.
    let mut staged: Vec<(String, Vec<u8>)> = Vec::new();
    for (rel, expected_sha) in &manifest.files {
        validate_relative_safe_path(rel)?;
        let mut zf = archive.by_name(rel).map_err(|_| {
            CoreError::UnsupportedFormat(format!(
                "Manifest-listed file missing from archive: '{rel}'"
            ))
        })?;
        let bytes = unpacked(&mut zf, rel)?;
        let actual = sha256_bytes(&bytes);
        if actual != *expected_sha {
            return Err(CoreError::ChecksumMismatch {
                path: rel.clone(),
                expected: expected_sha.clone(),
                actual,
            });
        }
        staged.push((rel.clone(), bytes));
    }

    // Pass 3: write verified content cleanly into target_dir (zero script execution).
    fs::create_dir_all(target_dir)?;
    for (rel, bytes) in &staged {
        let clean = validate_relative_safe_path(rel)?;
        let out_path = target_dir.join(clean);
        if let Some(parent) = out_path.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(out_path, bytes)?;
    }
    fs::write(
        target_dir.join("archive_manifest.json"),
        serde_json::to_string_pretty(&manifest)?,
    )?;

    Ok(ArchiveImportResult {
        workspace_id: None,
        destination_path: target_dir.display().to_string(),
        files_verified: staged.len(),
        manifest,
        warnings: vec![
            "Archive verified by SHA256 checksums. Imported evidence is read-only and never auto-executes scripts.".into(),
            "Original raw dataset is NOT included in aggregate bundles; marked source_data_unavailable.".into(),
        ],
        source_data_status: "source_data_unavailable".into(),
    })
}
