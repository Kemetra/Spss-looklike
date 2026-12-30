use crate::models::{
    Artifact, ArtifactSensitivity, ComparisonResult, HumanAnnotation, ReportDocument,
    ResearchHypothesis, ResearchPlanRevision, RunRecord, Workspace,
};
use crate::security::sha256_bytes;
use std::fmt::Write as _;

/// Generate a deterministic, evidence-linked local Markdown + CSV report.
/// Preserves failed/inadmissible/NOT_RUN stages, source hashes, warnings, and separate human annotations.
/// Excludes RestrictedConfidential artifacts unconditionally.
#[allow(clippy::too_many_arguments)]
pub fn compose_deterministic_report(
    workspace: &Workspace,
    plans: &[ResearchPlanRevision],
    hypotheses: &[ResearchHypothesis],
    runs: &[RunRecord],
    artifacts: &[Artifact],
    comparisons: &[ComparisonResult],
    annotations: &[HumanAnnotation],
    state: &str,
) -> ReportDocument {
    let confidentiality_notice =
        "CONFIDENTIALITY NOTICE: Aggregate evidence summary only. Restricted artifacts about single people or places, raw data, and RDS binaries are excluded. Verify before sharing externally.".to_string();

    let mut md = String::new();
    let _ = writeln!(
        md,
        "# Thesis Studio Evidence Summary — {}\n",
        workspace.title
    );
    let _ = writeln!(md, "> {}\n", confidentiality_notice);
    let _ = writeln!(md, "- **Study ID:** `{}`", workspace.study_id);
    let _ = writeln!(
        md,
        "- **Adapter:** `{}` v{}",
        workspace.adapter_id, workspace.adapter_version
    );
    let _ = writeln!(
        md,
        "- **Freeze ID:** `{}`",
        workspace.freeze_id.as_deref().unwrap_or("unspecified")
    );
    let _ = writeln!(md, "- **Workspace Health:** `{:?}`", workspace.health);
    let _ = writeln!(
        md,
        "- **Synthetic Fixture:** `{}`",
        workspace.synthetic_fixture
    );
    let _ = writeln!(md, "- **Report State:** `{}`\n", state);

    let _ = writeln!(
        md,
        "## 1. Sample & Metadata Counts (Observed vs Expected)\n"
    );
    let _ = writeln!(md, "| Metric | Expected | Observed |");
    let _ = writeln!(md, "|---|---:|---:|");
    for (k, exp) in &workspace.expected_counts {
        let obs = workspace
            .observed_counts
            .get(k)
            .map(|v| v.to_string())
            .unwrap_or_else(|| "NA".into());
        let _ = writeln!(md, "| `{k}` | {exp} | {obs} |");
    }
    let _ = writeln!(md);

    let _ = writeln!(
        md,
        "## 2. Research Plan Revisions & Hypotheses (Read-Only Reference)\n"
    );
    for p in plans {
        let _ = writeln!(
            md,
            "- **{}** (`{}`): {} — source `{}`",
            p.version_label, p.id, p.title, p.source_ref
        );
    }
    let _ = writeln!(md);
    let mut hypothesis_ids = Vec::new();
    for h in hypotheses {
        hypothesis_ids.push(h.id.clone());
        let _ = writeln!(
            md,
            "- **{}** (`{}` | `{}`): {}",
            h.code, h.id, h.status_label, h.statement
        );
        if let Some(ar) = &h.statement_ar {
            let _ = writeln!(md, "  - AR: {ar}");
        }
    }
    let _ = writeln!(md);

    let _ = writeln!(
        md,
        "## 3. Execution History & Scientific Status (All Outcomes Preserved)\n"
    );
    let _ = writeln!(
        md,
        "| Run ID | Analysis | Origin | Process | Scientific Status | Output | Warnings |"
    );
    let _ = writeln!(md, "|---|---|---|---|---|---|---|");
    let mut source_run_ids = Vec::new();
    let mut warnings = Vec::new();
    for r in runs {
        source_run_ids.push(r.id.clone());
        let warn_text = if r.warnings.is_empty() {
            "none".into()
        } else {
            for w in &r.warnings {
                warnings.push(format!("[{}] {}", r.analysis_id, w));
            }
            r.warnings.join("; ").replace('|', "/")
        };
        let _ = writeln!(
            md,
            "| `{}` | `{}` | {} | `{:?}` | `{:?}` | `{}` | {} |",
            r.id,
            r.analysis_id,
            r.origin,
            r.process_status,
            r.scientific_status,
            r.output_dir_rel.as_deref().unwrap_or("none"),
            warn_text
        );
    }
    let _ = writeln!(md);

    let _ = writeln!(md, "## 4. Aggregate Evidence Artifacts & Checksums\n");
    let _ = writeln!(md, "| Artifact ID | Path | SHA256 (prefix) | Status |");
    let _ = writeln!(md, "|---|---|---|---|");
    let mut source_artifact_ids = Vec::new();
    let mut csv_summary =
        String::from("artifact_id,relative_path,sha256,sensitivity,parser_status,run_id\n");
    for a in artifacts {
        if a.sensitivity == ArtifactSensitivity::RestrictedConfidential {
            let _ = writeln!(
                md,
                "| *(redacted)* | `RESTRICTED_ARTIFACT_EXCLUDED` | — | excluded_by_default |"
            );
            continue;
        }
        source_artifact_ids.push(a.id.clone());
        let sha_short = &a.sha256[..a.sha256.len().min(16)];
        let _ = writeln!(
            md,
            "| `{}` | `{}` | `{}` | `{}` |",
            a.id, a.relative_path, sha_short, a.parser_status
        );
        let _ = writeln!(
            csv_summary,
            "{},\"{}\",{},{:?},{},{}",
            a.id,
            a.relative_path.replace('"', "\"\""),
            a.sha256,
            a.sensitivity,
            a.parser_status,
            a.run_id.as_deref().unwrap_or("")
        );
    }
    let _ = writeln!(md);

    if !comparisons.is_empty() {
        let _ = writeln!(md, "## 5. Reconciliation Records\n");
        for c in comparisons {
            let _ = writeln!(
                md,
                "- **`{}` ({:?})**: `{}` vs `{}` — {}",
                c.id, c.category, c.left_source, c.right_source, c.purpose
            );
            for lim in &c.limitations {
                let _ = writeln!(md, "  - Limitation: {lim}");
            }
        }
        let _ = writeln!(md);
    }

    let _ = writeln!(
        md,
        "## 6. Human-Authored Annotations (Separate From Raw Evidence)\n"
    );
    if annotations.is_empty() {
        let _ = writeln!(md, "_No human annotations recorded._\n");
    } else {
        for ann in annotations {
            let _ = writeln!(
                md,
                "- **{}** on `{}:{}` ({}): {}",
                ann.author_label, ann.target_type, ann.target_id, ann.created_at, ann.body
            );
        }
        let _ = writeln!(md);
    }

    let _ = writeln!(md, "## 7. Qualifications & Limitations\n");
    let _ = writeln!(md, "- Thesis Studio does not re-estimate models, select hypotheses by p-value, or hide failed/inadmissible/`NOT_RUN` outcomes.");
    let _ = writeln!(
        md,
        "- Process exit code `0` never implies scientific verification."
    );
    if warnings.is_empty() {
        let _ = writeln!(
            md,
            "- No run-level warning lines were recorded in imported runs."
        );
    } else {
        for w in &warnings {
            let _ = writeln!(md, "- Warning: {w}");
        }
    }

    let content_sha256 = sha256_bytes(format!("{md}\n---\n{csv_summary}").as_bytes());
    ReportDocument {
        id: format!("rpt:{}", &content_sha256[..10]),
        workspace_id: workspace.id.clone(),
        title: format!("{} — Evidence Summary", workspace.title),
        state: state.into(),
        generated_at: chrono::Utc::now().to_rfc3339(),
        markdown: md,
        csv_summary,
        source_artifact_ids,
        source_run_ids,
        hypothesis_ids,
        warnings,
        content_sha256,
        confidentiality_notice,
    }
}
