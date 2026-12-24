use crate::adapters::StudyAdapter;
use crate::models::{
    AnalysisDefinition, ApprovalEvidence, GateCategory, GateCheck, GateEvaluation, GateStatus,
    RunRecord, RuntimeSnapshot, ScientificStatus, Workspace, WorkspaceHealth,
};
use std::path::Path;

/// Centralized fail-closed gate evaluator.
/// Never unlocks a gate from a zero exit code, fit index, or UI toggle.
#[allow(clippy::too_many_arguments)]
pub fn evaluate_analysis_gates(
    workspace: &Workspace,
    analysis: &AnalysisDefinition,
    adapter: &dyn StudyAdapter,
    runtime: &RuntimeSnapshot,
    approvals: &[ApprovalEvidence],
    runs: &[RunRecord],
    active_run_id: Option<&str>,
    resume_from: Option<&str>,
    current_config_sha256: Option<&str>,
) -> GateEvaluation {
    let evaluated_at = chrono::Utc::now().to_rfc3339();
    let mut checks = Vec::new();

    // 1. Operational gate: permanently disabled methods / active competing run / R availability
    if analysis.disabled_permanent {
        checks.push(GateCheck {
            category: GateCategory::Operational,
            status: GateStatus::Disabled,
            title: "Read-only or unavailable method".into(),
            detail: analysis
                .disabled_reason
                .clone()
                .unwrap_or_else(|| "This catalog entry is disabled.".into()),
            blocking_source: Some(format!("adapter:{}", adapter.adapter_id())),
            evidence_timestamp: Some(evaluated_at.clone()),
            next_safe_action: "Inspect existing evidence or request a formal scientific amendment."
                .into(),
            responsible_human: "Researcher / Supervisor".into(),
        });
    } else if let Some(active) = active_run_id {
        checks.push(GateCheck {
            category: GateCategory::Operational,
            status: GateStatus::Blocked,
            title: "Active study job in progress".into(),
            detail: format!(
                "One active study-analysis job is permitted at a time (current run_id={active})."
            ),
            blocking_source: Some(format!("run:{active}")),
            evidence_timestamp: Some(evaluated_at.clone()),
            next_safe_action: "Wait for the active job to finish or cancel it safely from Monitor."
                .into(),
            responsible_human: "Researcher".into(),
        });
    } else if !runtime.r_available && !(analysis.is_smoke_test && workspace.synthetic_fixture) {
        checks.push(GateCheck {
            category: GateCategory::Operational,
            status: GateStatus::Blocked,
            title: "Rscript runtime unavailable".into(),
            detail: "Configured R installation was not found. Non-smoke analyses never fall back to alternative engines.".into(),
            blocking_source: Some("runtime:rscript".into()),
            evidence_timestamp: Some(runtime.measured_at.clone()),
            next_safe_action: "Install or configure your existing R executable on Windows and re-scan in Settings.".into(),
            responsible_human: "Researcher".into(),
        });
    } else if !runtime.r_available && analysis.is_smoke_test && workspace.synthetic_fixture {
        checks.push(GateCheck {
            category: GateCategory::Operational,
            status: GateStatus::Pass,
            title: "Synthetic smoke runner ready (R absent)".into(),
            detail: "Deterministic fixture smoke test permitted on synthetic workspace only; zero inferential calculations executed.".into(),
            blocking_source: None,
            evidence_timestamp: Some(runtime.measured_at.clone()),
            next_safe_action: "Review command preview and confirm launch if desired.".into(),
            responsible_human: "Researcher".into(),
        });
    } else {
        let missing_pkgs: Vec<&str> = analysis
            .required_packages
            .iter()
            .filter(|req| !runtime.packages.iter().any(|p| p.name == **req))
            .map(|s| s.as_str())
            .collect();
        if !missing_pkgs.is_empty() {
            checks.push(GateCheck {
                category: GateCategory::Operational,
                status: GateStatus::Blocked,
                title: "Missing required R packages".into(),
                detail: format!(
                    "Missing packages in current R installation: {}. Thesis Studio never auto-installs packages.",
                    missing_pkgs.join(", ")
                ),
                blocking_source: Some("runtime:packages".into()),
                evidence_timestamp: Some(runtime.measured_at.clone()),
                next_safe_action: "Verify your local R library manually before launching.".into(),
                responsible_human: "Researcher".into(),
            });
        } else {
            checks.push(GateCheck {
                category: GateCategory::Operational,
                status: GateStatus::Pass,
                title: "Runtime & concurrency checks passed".into(),
                detail: format!(
                    "No competing job active; adapter worker cap is {}.",
                    analysis.max_workers
                ),
                blocking_source: None,
                evidence_timestamp: Some(evaluated_at.clone()),
                next_safe_action: "Proceed to provenance and approval checks.".into(),
                responsible_human: "Researcher".into(),
            });
        }
    }

    // 2. Provenance gate: workspace manifest integrity + optional resume checkpoint verification
    match workspace.health {
        WorkspaceHealth::Ready => {
            if let Some(res_rel) = resume_from {
                match adapter.validate_resume_checkpoint(
                    &analysis.id,
                    Path::new(&workspace.root_path),
                    res_rel,
                    current_config_sha256,
                ) {
                    Ok(()) => checks.push(GateCheck {
                        category: GateCategory::Provenance,
                        status: GateStatus::Pass,
                        title: "Checkpoint fingerprint verified".into(),
                        detail: format!("Checkpoint '{res_rel}' matches current config/manifest."),
                        blocking_source: None,
                        evidence_timestamp: Some(evaluated_at.clone()),
                        next_safe_action: "Safe to continue if approval gate passes.".into(),
                        responsible_human: "Researcher".into(),
                    }),
                    Err(msg) => checks.push(GateCheck {
                        category: GateCategory::Provenance,
                        status: GateStatus::Blocked,
                        title: "Incompatible checkpoint".into(),
                        detail: msg,
                        blocking_source: Some(format!("checkpoint:{res_rel}")),
                        evidence_timestamp: Some(evaluated_at.clone()),
                        next_safe_action:
                            "Select a compatible checkpoint matching the current source SHA256."
                                .into(),
                        responsible_human: "Researcher".into(),
                    }),
                }
            } else {
                checks.push(GateCheck {
                    category: GateCategory::Provenance,
                    status: GateStatus::Pass,
                    title: "Frozen manifest hashes match".into(),
                    detail: format!(
                        "Freeze ID {} verified read-only.",
                        workspace.freeze_id.as_deref().unwrap_or("unspecified")
                    ),
                    blocking_source: None,
                    evidence_timestamp: workspace.last_verified_at.clone(),
                    next_safe_action: "Source files remain read-only.".into(),
                    responsible_human: "Researcher".into(),
                });
            }
        }
        WorkspaceHealth::Hold => checks.push(GateCheck {
            category: GateCategory::Provenance,
            status: GateStatus::Blocked,
            title: "Workspace integrity on HOLD".into(),
            detail:
                "One or more manifest-tracked files differ from expected SHA256 or escaped root."
                    .into(),
            blocking_source: Some("workspace:manifest.json".into()),
            evidence_timestamp: workspace.last_verified_at.clone(),
            next_safe_action:
                "Inspect modified files on the Research Overview before executing any analysis."
                    .into(),
            responsible_human: "Researcher".into(),
        }),
        WorkspaceHealth::Incomplete => {
            checks.push(GateCheck {
                category: GateCategory::Provenance,
                status: GateStatus::Unknown,
                title: "Incomplete provenance manifest".into(),
                detail: "Manifest is missing or expected files are absent.".into(),
                blocking_source: Some("workspace:manifest.json".into()),
                evidence_timestamp: workspace.last_verified_at.clone(),
                next_safe_action:
                    "Verify the selected local root contains manifest.json and required scripts."
                        .into(),
                responsible_human: "Researcher".into(),
            })
        }
    }

    // 3. Academic approval gate (external recorded evidence only; fail closed)
    if let Some(flag_name) = &analysis.approval_flag {
        let matched = approvals
            .iter()
            .find(|a| a.flag_name == *flag_name && a.analysis_id == analysis.id)
            .or_else(|| approvals.iter().find(|a| a.flag_name == *flag_name));
        match matched.map(|m| m.recorded_value.as_str()) {
            Some("true") => checks.push(GateCheck {
                category: GateCategory::AcademicApproval,
                status: GateStatus::Pass,
                title: format!("Recorded approval flag '{flag_name}' is TRUE"),
                detail: format!(
                    "Source: {}. Application never alters R/config.R.",
                    matched.map(|m| m.source_origin.as_str()).unwrap_or("unknown")
                ),
                blocking_source: None,
                evidence_timestamp: matched.and_then(|m| m.recorded_at.clone()),
                next_safe_action: "Confirm launch parameters explicitly.".into(),
                responsible_human: "Supervisor / Researcher".into(),
            }),
            Some(val) => checks.push(GateCheck {
                category: GateCategory::AcademicApproval,
                status: GateStatus::Blocked,
                title: format!("Missing documented approval ({flag_name}={val})"),
                detail: format!(
                    "Flag '{flag_name}' is '{val}' in {}. Absence, FALSE, or unknown values strictly block launch.",
                    matched.map(|m| m.source_origin.as_str()).unwrap_or("external record")
                ),
                blocking_source: Some(format!("approval:{flag_name}")),
                evidence_timestamp: matched.and_then(|m| m.recorded_at.clone()),
                next_safe_action: "Obtain genuine supervisor/researcher approval outside Thesis Studio before updating the authoritative config.".into(),
                responsible_human: "Supervisor / Researcher".into(),
            }),
            None => checks.push(GateCheck {
                category: GateCategory::AcademicApproval,
                status: GateStatus::Blocked,
                title: format!("Approval record absent ({flag_name})"),
                detail: "No external authorization record found. Failing closed.".into(),
                blocking_source: Some(format!("approval:{flag_name}")),
                evidence_timestamp: None,
                next_safe_action: "Document genuine approval externally; UI state cannot unlock this gate.".into(),
                responsible_human: "Supervisor / Researcher".into(),
            }),
        }
    } else {
        checks.push(GateCheck {
            category: GateCategory::AcademicApproval,
            status: GateStatus::Pass,
            title: "No separate approval flag required".into(),
            detail: if analysis.is_smoke_test {
                "Deterministic smoke test does not run inferential thesis models.".into()
            } else {
                "No standalone approval flag declared by adapter.".into()
            },
            blocking_source: None,
            evidence_timestamp: Some(evaluated_at.clone()),
            next_safe_action: "Review other gates before launching.".into(),
            responsible_human: "Researcher".into(),
        });
    }

    // 4. Technical admissibility & prerequisite gate
    let mut unmet = Vec::new();
    for dep in &analysis.dependencies {
        let dep_runs: Vec<&RunRecord> = runs.iter().filter(|r| r.analysis_id == *dep).collect();
        let ok = dep_runs
            .iter()
            .any(|r| r.scientific_status == ScientificStatus::Verified);
        if !ok {
            let reason = if dep_runs.is_empty() {
                format!("{dep} (not run)")
            } else {
                let st = &dep_runs.last().unwrap().scientific_status;
                format!("{dep} ({st:?})")
            };
            unmet.push(reason);
        }
    }
    if !unmet.is_empty() {
        checks.push(GateCheck {
            category: GateCategory::TechnicalAdmissibility,
            status: GateStatus::Blocked,
            title: "Prerequisite stages not scientifically verified".into(),
            detail: format!(
                "Dependent analyses remain unverified/inadmissible/pending review: {}.",
                unmet.join(", ")
            ),
            blocking_source: Some("dependencies".into()),
            evidence_timestamp: Some(evaluated_at.clone()),
            next_safe_action: "Complete academic measurement review of prior outputs before unlocking downstream stages.".into(),
            responsible_human: "Researcher / Supervisor".into(),
        });
    } else {
        checks.push(GateCheck {
            category: GateCategory::TechnicalAdmissibility,
            status: GateStatus::Pass,
            title: "Declared dependencies satisfied".into(),
            detail: "All prerequisite stages meet adapter rules.".into(),
            blocking_source: None,
            evidence_timestamp: Some(evaluated_at.clone()),
            next_safe_action: "Inspect scientific interpretation state below.".into(),
            responsible_human: "Researcher".into(),
        });
    }

    // 5. Interpretation review gate (always visible; zero exit code never auto-verifies)
    let latest_for_this = runs.iter().rfind(|r| r.analysis_id == analysis.id);
    let interp_check = match latest_for_this.map(|r| &r.scientific_status) {
        Some(ScientificStatus::Verified) => GateCheck {
            category: GateCategory::InterpretationReview,
            status: GateStatus::Pass,
            title: "Recorded scientific status: Verified".into(),
            detail: "Verified from authoritative metadata (not inferred from exit code).".into(),
            blocking_source: None,
            evidence_timestamp: latest_for_this.and_then(|r| r.finished_at.clone()),
            next_safe_action: "Historical verified artifact remains read-only.".into(),
            responsible_human: "Researcher".into(),
        },
        Some(ScientificStatus::Inadmissible) => GateCheck {
            category: GateCategory::InterpretationReview,
            status: GateStatus::Blocked,
            title: "Latest output marked Inadmissible".into(),
            detail:
                "Preserved verbatim as negative evidence; cannot satisfy downstream admissibility."
                    .into(),
            blocking_source: latest_for_this.map(|r| format!("run:{}", r.id)),
            evidence_timestamp: latest_for_this.and_then(|r| r.finished_at.clone()),
            next_safe_action: "Review diagnostic warnings and documented measurement revisions."
                .into(),
            responsible_human: "Researcher / Supervisor".into(),
        },
        Some(ScientificStatus::ReviewRequired) => GateCheck {
            category: GateCategory::InterpretationReview,
            status: GateStatus::ReviewRequired,
            title: "Interpretation review required".into(),
            detail: "Process completion alone never promotes results to Verified.".into(),
            blocking_source: latest_for_this.map(|r| format!("run:{}", r.id)),
            evidence_timestamp: latest_for_this.and_then(|r| r.finished_at.clone()),
            next_safe_action: "Inspect evidence tables, intervals, and warnings.".into(),
            responsible_human: "Researcher".into(),
        },
        Some(ScientificStatus::Unknown) => GateCheck {
            category: GateCategory::InterpretationReview,
            status: GateStatus::Unknown,
            title: "Incomplete or unknown scientific outcome".into(),
            detail: "Some expected indices or continuation outputs are unavailable.".into(),
            blocking_source: latest_for_this.map(|r| format!("run:{}", r.id)),
            evidence_timestamp: latest_for_this.and_then(|r| r.finished_at.clone()),
            next_safe_action: "Check partial output logs before planning any continuation.".into(),
            responsible_human: "Researcher".into(),
        },
        _ => GateCheck {
            category: GateCategory::InterpretationReview,
            status: GateStatus::Pass,
            title: "No blocking prior interpretation".into(),
            detail: "Output will enter Review Required after execution; never auto-approved."
                .into(),
            blocking_source: None,
            evidence_timestamp: None,
            next_safe_action: "Execute only when all other gates pass and confirmation is given."
                .into(),
            responsible_human: "Researcher".into(),
        },
    };
    checks.push(interp_check);

    // Overall launchability: strict AND across Operational, Provenance, AcademicApproval, TechnicalAdmissibility.
    let can_launch = !analysis.disabled_permanent
        && checks.iter().all(|c| match c.category {
            GateCategory::InterpretationReview => true,
            _ => c.status == GateStatus::Pass,
        });

    let overall_status = if analysis.disabled_permanent {
        GateStatus::Disabled
    } else if checks.iter().any(|c| {
        c.status == GateStatus::Blocked && c.category != GateCategory::InterpretationReview
    }) {
        GateStatus::Blocked
    } else if checks.iter().any(|c| {
        c.status == GateStatus::Unknown && c.category != GateCategory::InterpretationReview
    }) {
        GateStatus::Unknown
    } else if !can_launch {
        GateStatus::Blocked
    } else if checks
        .iter()
        .any(|c| c.status == GateStatus::ReviewRequired)
    {
        GateStatus::ReviewRequired
    } else {
        GateStatus::Pass
    };

    GateEvaluation {
        analysis_id: analysis.id.clone(),
        overall_status,
        can_launch,
        checks,
        evaluated_at,
    }
}
