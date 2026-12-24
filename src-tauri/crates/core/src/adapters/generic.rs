use super::{KnowledgeSeed, LogMarkerResult, SmokeScript, StudyAdapter};
use crate::models::{
    AnalysisDefinition, ApprovalEvidence, ConstructDefinition, EvidenceLink, ResearchHypothesis,
    ResearchPlanRevision, RunRecord, ScientificStatus,
};
use crate::security::{canonicalize_within, validate_identifier};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

pub struct GenericStudyAdapter;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct StudyConfigFile {
    #[serde(default = "default_schema_version")]
    pub schema_version: String,
    #[serde(default = "default_config_script")]
    pub approval_config_rel: String,
    #[serde(default)]
    pub plan_title: Option<String>,
    #[serde(default)]
    pub plan_source_ref: Option<String>,
    #[serde(default)]
    pub required_packages: Vec<String>,
    #[serde(default)]
    pub analyses: Vec<CustomAnalysisSpec>,
    #[serde(default)]
    pub hypotheses: Vec<CustomHypothesisSpec>,
    #[serde(default)]
    pub constructs: Vec<CustomConstructSpec>,
    #[serde(default)]
    pub historical_dir_rules: Vec<HistoricalDirRule>,
    #[serde(default)]
    pub observed_counts: BTreeMap<String, i64>,
}

fn default_schema_version() -> String {
    "1.0".into()
}

fn default_config_script() -> String {
    "R/config.R".into()
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct CustomAnalysisSpec {
    pub id: String,
    #[serde(default = "default_stage_code")]
    pub stage_code: String,
    #[serde(default = "default_category")]
    pub category: String,
    pub title: String,
    #[serde(default)]
    pub title_ar: String,
    #[serde(default)]
    pub scientific_reference: String,
    pub r_script_rel: String,
    pub function_name: String,
    #[serde(default)]
    pub is_smoke_test: bool,
    #[serde(default)]
    pub supports_resume: bool,
    #[serde(default)]
    pub disabled_permanent: bool,
    #[serde(default)]
    pub disabled_reason: Option<String>,
    #[serde(default)]
    pub dependencies: Vec<String>,
    #[serde(default)]
    pub required_packages: Vec<String>,
    #[serde(default = "default_one")]
    pub default_workers: u32,
    #[serde(default = "default_one")]
    pub max_workers: u32,
    #[serde(default)]
    pub approval_flag: Option<String>,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub hypothesis_codes: Vec<String>,
}

fn default_stage_code() -> String {
    "STG".into()
}

fn default_category() -> String {
    "custom_analysis".into()
}

fn default_one() -> u32 {
    1
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct CustomHypothesisSpec {
    pub code: String,
    #[serde(default)]
    pub question_code: Option<String>,
    pub statement: String,
    #[serde(default)]
    pub statement_ar: Option<String>,
    #[serde(default)]
    pub source_ref: String,
    #[serde(default)]
    pub constructs: Vec<String>,
    #[serde(default)]
    pub analysis_ids: Vec<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct CustomConstructSpec {
    pub code: String,
    pub label: String,
    #[serde(default)]
    pub label_ar: Option<String>,
    #[serde(default = "default_role")]
    pub role: String,
    #[serde(default)]
    pub scale_note: String,
    #[serde(default)]
    pub scoring_ref: String,
    #[serde(default)]
    pub item_count: Option<u32>,
}

fn default_role() -> String {
    "variable".into()
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct HistoricalDirRule {
    pub contains: String,
    pub analysis_id: String,
    #[serde(default = "default_review_required")]
    pub scientific_status: String,
    #[serde(default)]
    pub warnings: Vec<String>,
}

fn default_review_required() -> String {
    "review_required".into()
}

pub fn validate_r_script_rel(root: &Path, rel: &str) -> Result<String, String> {
    let normalized = rel.trim().replace('\\', "/");
    if !normalized.starts_with("R/") || !normalized.ends_with(".R") || normalized.contains("..") {
        return Err(format!(
            "Disallowed R script path '{rel}': must start with 'R/', end with '.R', and contain no traversal."
        ));
    }
    let canon = canonicalize_within(root, Path::new(&normalized))
        .map_err(|e| format!("Script path '{normalized}' failed containment check: {e}"))?;
    if !canon.is_file() {
        return Err(format!("Script '{normalized}' is not a regular file."));
    }
    Ok(normalized)
}

fn is_valid_r_fn_name(name: &str) -> bool {
    let mut chars = name.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    if !first.is_ascii_alphabetic() {
        return false;
    }
    name.len() <= 64 && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn load_study_config(root: &Path) -> Option<StudyConfigFile> {
    let canon = canonicalize_within(root, Path::new("study_config.json")).ok()?;
    let raw = fs::read_to_string(canon).ok()?;
    parse_study_config(&raw).ok()
}

/// Unknown keys are rejected: a misspelled `approval_flag` must never read as "no approval needed".
fn parse_study_config(raw: &str) -> Result<StudyConfigFile, String> {
    let cfg: StudyConfigFile = serde_json::from_str(raw).map_err(|e| e.to_string())?;
    for spec in &cfg.analyses {
        validate_identifier(&spec.id, "analysis_id").map_err(|e| e.to_string())?;
        if !is_valid_r_fn_name(&spec.function_name) {
            return Err(format!(
                "analysis '{}' has invalid function_name '{}'",
                spec.id, spec.function_name
            ));
        }
        if spec
            .approval_flag
            .as_deref()
            .is_some_and(|flag| flag.trim().is_empty())
        {
            return Err(format!("analysis '{}' has an empty approval_flag", spec.id));
        }
    }
    Ok(cfg)
}

fn parse_r_boolean_flag(content: &str, flag_name: &str) -> String {
    for line in content.lines() {
        let trimmed = line.split('#').next().unwrap_or("").trim();
        if trimmed.is_empty() {
            continue;
        }
        for sep in ["<-", "="] {
            if let Some((lhs, rhs)) = trimmed.split_once(sep) {
                if lhs.trim() == flag_name {
                    let val = rhs
                        .trim()
                        .trim_end_matches(',')
                        .trim_end_matches(';')
                        .trim();
                    if val.eq_ignore_ascii_case("true") {
                        return "true".into();
                    }
                    if val.eq_ignore_ascii_case("false") {
                        return "false".into();
                    }
                    return "unknown".into();
                }
            }
        }
    }
    "absent".into()
}

fn parse_scientific_status(raw: &str) -> ScientificStatus {
    match raw.to_ascii_lowercase().as_str() {
        "verified" => ScientificStatus::Verified,
        "inadmissible" => ScientificStatus::Inadmissible,
        "not_run" => ScientificStatus::NotRun,
        "disabled" => ScientificStatus::Disabled,
        "unknown" => ScientificStatus::Unknown,
        _ => ScientificStatus::ReviewRequired,
    }
}

impl StudyAdapter for GenericStudyAdapter {
    fn adapter_id(&self) -> &'static str {
        "custom_r_study"
    }

    fn adapter_version(&self) -> &'static str {
        "2.0.0"
    }

    fn display_name(&self) -> &'static str {
        "Custom R Study (study_config.json)"
    }

    fn required_packages(&self) -> &'static [&'static str] {
        &[]
    }

    fn configuration_error(&self, root: &Path) -> Option<String> {
        if !root.join("study_config.json").exists() {
            return None;
        }
        canonicalize_within(root, Path::new("study_config.json"))
            .map_err(|e| e.to_string())
            .and_then(|p| fs::read_to_string(p).map_err(|e| e.to_string()))
            .and_then(|raw| parse_study_config(&raw))
            .err()
            .map(|e| format!("study_config.json is not usable: {e}"))
    }

    fn required_packages_for_root(&self, root: &Path) -> Vec<String> {
        let Some(cfg) = load_study_config(root) else {
            return vec![];
        };
        let mut pkgs: Vec<String> = cfg
            .required_packages
            .into_iter()
            .filter(|p| {
                !p.is_empty()
                    && p.len() <= 64
                    && p.chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_')
            })
            .collect();
        for a in cfg.analyses {
            for p in a.required_packages {
                if !p.is_empty()
                    && p.len() <= 64
                    && p.chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_')
                    && !pkgs.contains(&p)
                {
                    pkgs.push(p);
                }
            }
        }
        pkgs
    }

    fn analyses(&self) -> Vec<AnalysisDefinition> {
        vec![]
    }

    fn analyses_for_root(&self, root: &Path) -> Vec<AnalysisDefinition> {
        let Some(cfg) = load_study_config(root) else {
            return vec![];
        };
        let mut out = Vec::new();
        for (idx, spec) in cfg.analyses.into_iter().enumerate() {
            let script_ok = validate_r_script_rel(root, &spec.r_script_rel);
            let (disabled_perm, disabled_reason) = match script_ok {
                Ok(_) => (spec.disabled_permanent, spec.disabled_reason),
                Err(msg) => (
                    true,
                    Some(format!("Disabled due to invalid script path: {msg}")),
                ),
            };
            let max_w = spec.max_workers.clamp(1, 16);
            let def_w = spec.default_workers.clamp(1, max_w);
            let req_pkgs: Vec<String> = spec
                .required_packages
                .into_iter()
                .filter(|p| {
                    !p.is_empty()
                        && p.len() <= 64
                        && p.chars()
                            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_')
                })
                .collect();
            let title_ar = if spec.title_ar.trim().is_empty() {
                spec.title.clone()
            } else {
                spec.title_ar
            };
            out.push(AnalysisDefinition {
                id: spec.id,
                adapter_id: "custom_r_study".into(),
                stage_code: spec.stage_code,
                order_index: (idx + 1) as u32,
                category: spec.category,
                title: spec.title,
                title_ar,
                scientific_reference: if spec.scientific_reference.trim().is_empty() {
                    spec.r_script_rel.clone()
                } else {
                    spec.scientific_reference
                },
                entrypoint: spec.function_name,
                is_smoke_test: spec.is_smoke_test,
                supports_resume: spec.supports_resume,
                disabled_permanent: disabled_perm,
                disabled_reason,
                dependencies: spec.dependencies,
                required_packages: req_pkgs,
                default_workers: def_w,
                max_workers: max_w,
                resource_note: format!("Defined in study_config.json ({}).", spec.r_script_rel),
                expected_artifacts: vec![],
                approval_flag: spec.approval_flag,
                description: if spec.description.trim().is_empty() {
                    "User-configured R analysis entrypoint.".into()
                } else {
                    spec.description
                },
            });
        }
        out
    }

    fn read_approvals(&self, workspace_id: &str, root: &Path) -> Vec<ApprovalEvidence> {
        let Some(cfg) = load_study_config(root) else {
            return vec![];
        };
        let config_rel = cfg.approval_config_rel.replace('\\', "/");
        let cfg_text = canonicalize_within(root, Path::new(&config_rel))
            .ok()
            .and_then(|p| fs::read_to_string(p).ok());

        let mut out = Vec::new();
        for spec in cfg.analyses {
            let Some(flag_name) = spec.approval_flag else {
                continue;
            };
            let recorded_value = cfg_text
                .as_deref()
                .map(|txt| parse_r_boolean_flag(txt, &flag_name))
                .unwrap_or_else(|| "absent".into());
            out.push(ApprovalEvidence {
                id: format!("{workspace_id}:apr:{}", spec.id),
                workspace_id: workspace_id.into(),
                analysis_id: spec.id,
                flag_name,
                recorded_value,
                source_origin: format!("{config_rel} (read-only)"),
                reviewer_ref: None,
                recorded_at: None,
                note: "Parsed read-only for custom_r_study. UI cannot alter approval flags.".into(),
            });
        }
        out
    }

    fn seed_knowledge(&self, workspace_id: &str, manifest_sha256: Option<&str>) -> KnowledgeSeed {
        let plan_id = format!("{workspace_id}:plan:v1");
        let plans = vec![ResearchPlanRevision {
            id: plan_id,
            workspace_id: workspace_id.into(),
            version_label: "v1.0".into(),
            title: "Custom R Study Analysis Plan".into(),
            source_ref: "study_config.json".into(),
            source_sha256: manifest_sha256.map(|s| s.into()),
            notes:
                "No study_config.json found or empty plan; register analyses in study_config.json."
                    .into(),
            created_at: chrono::Utc::now().to_rfc3339(),
            created_by: "adapter_seed".into(),
            supersedes_id: None,
        }];
        (plans, vec![], vec![], vec![])
    }

    fn seed_knowledge_for_root(
        &self,
        workspace_id: &str,
        root: &Path,
        manifest_sha256: Option<&str>,
    ) -> KnowledgeSeed {
        let Some(cfg) = load_study_config(root) else {
            return self.seed_knowledge(workspace_id, manifest_sha256);
        };
        let plan_id = format!("{workspace_id}:plan:v1");
        let now = "2026-12-10T08:00:00Z".to_string();
        let plans = vec![ResearchPlanRevision {
            id: plan_id.clone(),
            workspace_id: workspace_id.into(),
            version_label: "v1.0".into(),
            title: cfg
                .plan_title
                .unwrap_or_else(|| "Custom R Study Analysis Plan".into()),
            source_ref: cfg
                .plan_source_ref
                .unwrap_or_else(|| "study_config.json".into()),
            source_sha256: manifest_sha256.map(|s| s.into()),
            notes: "Declarative study knowledge loaded read-only from study_config.json.".into(),
            created_at: now.clone(),
            created_by: "adapter_seed".into(),
            supersedes_id: None,
        }];

        let mut hypotheses = Vec::new();
        let mut links = Vec::new();
        for h in cfg.hypotheses {
            let h_id = format!("{workspace_id}:{}", h.code);
            let status_label = if h.analysis_ids.is_empty() {
                "planned"
            } else {
                "evidence_linked"
            };
            hypotheses.push(ResearchHypothesis {
                id: h_id.clone(),
                workspace_id: workspace_id.into(),
                plan_revision_id: plan_id.clone(),
                code: h.code.clone(),
                question_code: h.question_code,
                statement: h.statement,
                statement_ar: h.statement_ar,
                source_ref: if h.source_ref.trim().is_empty() {
                    format!("study_config.json#{}", h.code)
                } else {
                    h.source_ref
                },
                constructs: h.constructs,
                status_label: status_label.into(),
            });
            // Clean DAG: plan_revision -> defines -> hypothesis -> addressed_by -> analysis
            links.push(EvidenceLink {
                id: format!("{workspace_id}:lnk:plan:{}", h.code),
                workspace_id: workspace_id.into(),
                source_type: "plan_revision".into(),
                source_id: plan_id.clone(),
                target_type: "hypothesis".into(),
                target_id: h_id.clone(),
                relation: "defines".into(),
                origin: "adapter_manifest".into(),
                verification_state: "verified".into(),
                rationale: "Declared in study_config.json".into(),
                created_at: now.clone(),
            });
            for aid in h.analysis_ids {
                links.push(EvidenceLink {
                    id: format!("{workspace_id}:lnk:h:{}:{}", h.code, aid),
                    workspace_id: workspace_id.into(),
                    source_type: "hypothesis".into(),
                    source_id: h_id.clone(),
                    target_type: "analysis".into(),
                    target_id: aid,
                    relation: "addressed_by".into(),
                    origin: "adapter_manifest".into(),
                    verification_state: "pending_review".into(),
                    rationale: "Linked via study_config.json".into(),
                    created_at: now.clone(),
                });
            }
        }

        let constructs = cfg
            .constructs
            .into_iter()
            .map(|c| ConstructDefinition {
                id: format!("{workspace_id}:c:{}", c.code),
                workspace_id: workspace_id.into(),
                code: c.code,
                label: c.label,
                label_ar: c.label_ar,
                role: c.role,
                scale_note: c.scale_note,
                scoring_ref: c.scoring_ref,
                item_count: c.item_count,
            })
            .collect();

        (plans, hypotheses, constructs, links)
    }

    fn classify_historical_output(
        &self,
        _dir_name: &str,
    ) -> Option<(String, ScientificStatus, Vec<String>)> {
        None
    }

    fn classify_historical_output_for_root(
        &self,
        root: &Path,
        dir_name: &str,
    ) -> Option<(String, ScientificStatus, Vec<String>)> {
        let lower = dir_name.to_ascii_lowercase();
        if let Some(cfg) = load_study_config(root) {
            for rule in cfg.historical_dir_rules {
                if lower.contains(&rule.contains.to_ascii_lowercase()) {
                    return Some((
                        rule.analysis_id,
                        parse_scientific_status(&rule.scientific_status),
                        rule.warnings,
                    ));
                }
            }
            if let Some(first) = cfg.analyses.first() {
                if lower.contains("diag") {
                    return Some((
                        first.id.clone(),
                        ScientificStatus::ReviewRequired,
                        vec!["Classified by fallback diagnostic keyword.".into()],
                    ));
                }
            }
        }
        None
    }

    fn parse_log_markers(&self, line: &str) -> LogMarkerResult {
        let marker = if line.contains("COMPLETED_STAGE")
            || line.contains("ADMISSIBLE_REVIEW_REQUIRED")
            || line.contains("FAILED")
            || line.contains("NOT_RUN")
        {
            Some(line.trim().to_string())
        } else {
            None
        };
        let block = line.find("BLOCK ").and_then(|pos| {
            let rest = &line[pos + 6..];
            let mut parts = rest.split_whitespace();
            let name = parts.next()?;
            let status = parts
                .find_map(|p| p.strip_prefix("status="))
                .unwrap_or("seen");
            Some((name.to_string(), status.to_string()))
        });
        let cp = line.find("CHECKPOINT ").and_then(|pos| {
            let rest = &line[pos + 11..];
            let tok = rest
                .split_whitespace()
                .find_map(|p| p.strip_prefix("count="))?;
            let (cur, tot) = tok.split_once('/')?;
            Some((cur.parse::<u32>().ok()?, tot.parse::<u32>().ok()?))
        });
        (marker, block, cp)
    }

    fn read_observed_counts(&self, root: &Path) -> BTreeMap<String, i64> {
        load_study_config(root)
            .map(|c| c.observed_counts)
            .unwrap_or_default()
    }

    fn smoke_log_script(&self, _analysis_id: &str) -> Option<SmokeScript> {
        None
    }

    fn smoke_log_script_for_root(&self, root: &Path, analysis_id: &str) -> Option<SmokeScript> {
        let cfg = load_study_config(root)?;
        let spec = cfg
            .analyses
            .into_iter()
            .find(|a| a.id == analysis_id && a.is_smoke_test)?;
        Some((
            analysis_id.to_string(),
            vec![
                format!("START {analysis_id} adapter=custom_r_study synthetic_fixture=TRUE"),
                format!("BLOCK {} status=OK", spec.stage_code),
                "CHECKPOINT count=1/1 label=custom_smoke".into(),
                format!("COMPLETED_STAGE {analysis_id}"),
            ],
            vec![(
                "custom_smoke_summary.csv".into(),
                format!(
                    "check,status,note\ncustom_adapter_config,OK,study_config.json verified for {analysis_id}\nscript_path,OK,{}\n",
                    spec.r_script_rel
                ),
            )],
        ))
    }

    fn build_bridge_args(
        &self,
        analysis: &AnalysisDefinition,
        workspace_root: &str,
        workers: u32,
        _resume_abs: Option<&str>,
    ) -> Vec<String> {
        vec![
            "--workspace".into(),
            workspace_root.into(),
            "--entrypoint".into(),
            "custom_r_entrypoint".into(),
            "--script".into(),
            analysis.scientific_reference.clone(),
            "--fn".into(),
            analysis.entrypoint.clone(),
            "--workers".into(),
            workers.to_string(),
        ]
    }

    fn build_bridge_args_for_root(
        &self,
        analysis: &AnalysisDefinition,
        root: &Path,
        workers: u32,
        _resume_abs: Option<&str>,
    ) -> Vec<String> {
        let script_rel = load_study_config(root)
            .and_then(|c| {
                c.analyses
                    .into_iter()
                    .find(|a| a.id == analysis.id)
                    .map(|a| a.r_script_rel)
            })
            .unwrap_or_else(|| analysis.scientific_reference.clone());
        vec![
            "--workspace".into(),
            root.display().to_string(),
            "--entrypoint".into(),
            "custom_r_entrypoint".into(),
            "--script".into(),
            script_rel,
            "--fn".into(),
            analysis.entrypoint.clone(),
            "--workers".into(),
            workers.to_string(),
        ]
    }

    fn seed_artifact_links(&self, workspace_id: &str, runs: &[RunRecord]) -> Vec<EvidenceLink> {
        runs.iter()
            .map(|r| EvidenceLink {
                id: format!("{workspace_id}:lnk:an:{}:{}", r.analysis_id, r.id),
                workspace_id: workspace_id.into(),
                source_type: "analysis".into(),
                source_id: r.analysis_id.clone(),
                target_type: "run".into(),
                target_id: r.id.clone(),
                relation: "executed_as".into(),
                origin: "adapter_manifest".into(),
                verification_state: if r.scientific_status == ScientificStatus::Verified {
                    "verified".into()
                } else {
                    "pending_review".into()
                },
                rationale: "Historical custom_r_study output linked read-only.".into(),
                created_at: r.started_at.clone(),
            })
            .collect()
    }
}
