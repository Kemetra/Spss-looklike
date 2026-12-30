use super::StudyAdapter;
use crate::models::{
    AnalysisDefinition, ApprovalEvidence, ConstructDefinition, EvidenceLink, ResearchHypothesis,
    ResearchPlanRevision, RunRecord, ScientificStatus,
};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

/// The example study that comes with the app: home gardening and evening calm.
pub struct GardenAdapter;

const PLAN: &str = "docs/Garden_Plan_v1.md";
const GARDEN_PACKAGES: &[&str] = &["lavaan", "semTools", "sandwich", "lmtest", "parallel"];

#[allow(clippy::too_many_arguments)]
fn def(
    id: &str,
    stage_code: &str,
    order_index: u32,
    category: &str,
    title: &str,
    title_ar: &str,
    entrypoint: &str,
    is_smoke_test: bool,
    supports_resume: bool,
    disabled_permanent: bool,
    disabled_reason: Option<&str>,
    dependencies: &[&str],
    default_workers: u32,
    max_workers: u32,
    approval_flag: Option<&str>,
    description: &str,
) -> AnalysisDefinition {
    AnalysisDefinition {
        id: id.into(),
        adapter_id: "garden_2026".into(),
        stage_code: stage_code.into(),
        order_index,
        category: category.into(),
        title: title.into(),
        title_ar: title_ar.into(),
        scientific_reference: "Garden plan v1 / R/run_garden.R".into(),
        entrypoint: entrypoint.into(),
        is_smoke_test,
        supports_resume,
        disabled_permanent,
        disabled_reason: disabled_reason.map(|s| s.into()),
        dependencies: dependencies.iter().map(|s| (*s).into()).collect(),
        required_packages: if is_smoke_test {
            vec!["parallel".into()]
        } else {
            GARDEN_PACKAGES.iter().map(|s| (*s).into()).collect()
        },
        default_workers,
        max_workers,
        resource_note: format!("Adapter cap: up to {max_workers} R PSOCK workers."),
        expected_artifacts: vec![],
        approval_flag: approval_flag.map(|s| s.into()),
        description: description.into(),
    }
}

/// Read-only parser for boolean flags inside `R/config.R` (e.g., `approval_main_model = FALSE`).
/// Never writes or evaluates R code.
fn parse_config_bool(content: &str, flag: &str) -> String {
    for raw_line in content.lines() {
        let line = raw_line.split('#').next().unwrap_or("").trim();
        if let Some(rest) = line.strip_prefix(flag) {
            let trimmed = rest.trim_start();
            if let Some(rhs) = trimmed
                .strip_prefix('=')
                .or_else(|| trimmed.strip_prefix("<-"))
            {
                let val = rhs.trim().trim_end_matches(',').trim();
                return match val {
                    "TRUE" | "T" => "true".into(),
                    "FALSE" | "F" => "false".into(),
                    _ => "unknown".into(),
                };
            }
        }
    }
    "absent".into()
}

impl StudyAdapter for GardenAdapter {
    fn adapter_id(&self) -> &'static str {
        "garden_2026"
    }

    fn adapter_version(&self) -> &'static str {
        "1.0.0"
    }

    fn display_name(&self) -> &'static str {
        "Home gardening and evening calm (example)"
    }

    fn required_packages(&self) -> &'static [&'static str] {
        GARDEN_PACKAGES
    }

    fn analyses(&self) -> Vec<AnalysisDefinition> {
        vec![
            def(
                "garden_ready",
                "GD-00",
                1,
                "operational_smoke",
                "Garden Study Readiness Check",
                "فحص جاهزية دراسة الزراعة المنزلية",
                "garden_ready",
                true,
                false,
                false,
                None,
                &[],
                3,
                3,
                None,
                "Deterministic non-research smoke check verifying worker dispatch, logging, and checkpoints without running any inference.",
            ),
            def(
                "gd_sample",
                "GD-01",
                2,
                "descriptive",
                "Invitations and Answers",
                "الدعوات والإجابات",
                "disabled",
                false,
                false,
                true,
                Some("Historical completed stage. Preserved read-only; never automatically rerun to populate dashboards."),
                &[],
                1,
                1,
                None,
                "How many people were invited, were eligible, answered, and answered again two weeks later.",
            ),
            def(
                "gd_scales",
                "GD-02",
                3,
                "reliability_icc",
                "Scales: Consistency and Two-Week Stability",
                "المقاييس: الاتساق والثبات بعد أسبوعين",
                "disabled",
                false,
                false,
                true,
                Some("Historical diagnostic output preserved read-only. The change of evening calm over two weeks requires researcher review."),
                &["gd_sample"],
                1,
                1,
                None,
                "McDonald's Omega, Cronbach's Alpha, and the ICC(3,1) of people who answered twice.",
            ),
            def(
                "gd_factors",
                "GD-03",
                4,
                "efa_cfa_invariance",
                "Planned Factor Model",
                "النموذج العاملي المخطط",
                "disabled",
                false,
                false,
                true,
                Some("Historical inadmissible CFA preserved verbatim as immutable negative evidence."),
                &["gd_scales"],
                1,
                1,
                None,
                "The planned confirmatory model with know-how, sharing and evening calm (MLR). Scaled and Robust fit reported separately.",
            ),
            def(
                "gd_short",
                "GD-04",
                5,
                "efa_cfa_invariance",
                "Shorter Factor Models",
                "نماذج عاملية أقصر",
                "disabled",
                false,
                false,
                true,
                Some("Technical screen recorded read-only. Academic measurement review remains required."),
                &["gd_factors"],
                1,
                1,
                None,
                "The model again without one sharing item, and without the whole sharing scale.",
            ),
            def(
                "gd_main",
                "GD-05",
                6,
                "regression",
                "Main Model with Moderation",
                "النموذج الأساسي مع التعديل",
                "garden_stage",
                false,
                true,
                false,
                None,
                &["gd_short"],
                6,
                6,
                Some("approval_main_model"),
                "Regression of evening calm on hours, know-how, their product, and sharing (conventional OLS + HC3 + Holm). Blocked until approval_main_model is documented.",
            ),
            def(
                "gd_main_resume",
                "GD-05R",
                7,
                "regression",
                "Main Model: Continue from a Checkpoint",
                "النموذج الأساسي: استكمال من نقطة حفظ",
                "garden_stage",
                false,
                true,
                false,
                None,
                &["gd_short"],
                4,
                4,
                Some("approval_main_model"),
                "Continues the main model from a compatible checkpoint without overwriting prior evidence. 4 workers max.",
            ),
            def(
                "gd_resample",
                "GD-06",
                8,
                "regression",
                "Intervals from Repeated Samples",
                "فترات الثقة بإعادة المعاينة",
                "garden_resample",
                false,
                true,
                false,
                None,
                &["gd_main"],
                3,
                3,
                Some("approval_resample"),
                "Continues the repeated samples for the intervals of the main model from a compatible checkpoint folder. 3 workers max.",
            ),
            def(
                "gd_season",
                "GD-07",
                9,
                "regression",
                "Without People Who Answered in the Rainy Week",
                "دون من أجابوا في الأسبوع الممطر",
                "garden_stage",
                false,
                false,
                false,
                None,
                &["gd_main"],
                4,
                4,
                Some("approval_season_check"),
                "Repeats the main model without one week of fieldwork. Blocked until the main model is reviewed and approval_season_check is TRUE.",
            ),
            def(
                "gd_inventory",
                "GD-08",
                10,
                "evidence_inventory",
                "Evidence Inventory Scan",
                "جرد ملفات النتائج",
                "garden_stage",
                false,
                false,
                false,
                None,
                &[],
                1,
                1,
                None,
                "Read-only artifact inventory inside the workspace. Explicitly NOT statistical approval.",
            ),
            // Shown in the catalogue and never executed without a scientific amendment.
            def(
                "gd_imputation",
                "COND",
                11,
                "advanced",
                "Multiple Imputation (MI)",
                "الاستيفاء المتعدد (MI)",
                "disabled",
                false,
                false,
                true,
                Some("Disabled pending missingness mechanism review and approved R script."),
                &[],
                1,
                1,
                None,
                "Deferred conditional missing-data sensitivity procedure.",
            ),
            def(
                "gd_diary",
                "COND",
                12,
                "advanced",
                "Seven-Day Evening Diary",
                "مفكرة مسائية لسبعة أيام",
                "disabled",
                false,
                false,
                true,
                Some("Not defined in the approved Statistical Analysis Plan."),
                &[],
                1,
                1,
                None,
                "Requires separate scientific amendment before activation.",
            ),
            def(
                "gd_pls",
                "COND",
                13,
                "sem",
                "Optional PLS-SEM Comparison",
                "مقارنة PLS-SEM الاختيارية",
                "disabled",
                false,
                false,
                true,
                Some("External PLS tables may be registered read-only in Comparison Studio; engine execution is never performed by Thesis Studio."),
                &[],
                1,
                1,
                None,
                "External reference evidence only; never replaces approved R estimators.",
            ),
            def(
                "gd_forecast",
                "COND",
                14,
                "advanced",
                "Prediction for New People",
                "التنبؤ بأشخاص جدد",
                "disabled",
                false,
                false,
                true,
                Some("Conditional on a separate approval_forecast."),
                &["gd_main"],
                3,
                3,
                Some("approval_forecast"),
                "Blocked until a separate approval of the prediction check is documented.",
            ),
        ]
    }

    fn read_approvals(&self, workspace_id: &str, root: &Path) -> Vec<ApprovalEvidence> {
        let cfg_path = root.join("R").join("config.R");
        let content = fs::read_to_string(&cfg_path).ok();
        let origin = if content.is_some() {
            "R/config.R (read-only)"
        } else {
            "R/config.R (missing)"
        };

        let flags = [
            (
                "gd_resample",
                "approval_resample",
                "Required before continuing the repeated samples.",
            ),
            (
                "gd_main",
                "approval_main_model",
                "Required before launching the main model.",
            ),
            (
                "gd_main_resume",
                "approval_main_model",
                "Required before resuming the main model.",
            ),
            (
                "gd_season",
                "approval_season_check",
                "Required before launching the season check.",
            ),
            (
                "gd_forecast",
                "approval_forecast",
                "Separate approval required for prediction.",
            ),
        ];

        flags
            .iter()
            .map(|(analysis_id, flag_name, note)| {
                let recorded_value = content
                    .as_deref()
                    .map(|c| parse_config_bool(c, flag_name))
                    .unwrap_or_else(|| "absent".into());
                ApprovalEvidence {
                    id: format!("{workspace_id}:apr:{analysis_id}:{flag_name}"),
                    workspace_id: workspace_id.into(),
                    analysis_id: (*analysis_id).into(),
                    flag_name: (*flag_name).into(),
                    recorded_value,
                    source_origin: origin.into(),
                    reviewer_ref: None, // Never fabricated!
                    recorded_at: None,
                    note: (*note).into(),
                }
            })
            .collect()
    }

    fn seed_knowledge(
        &self,
        workspace_id: &str,
        manifest_sha256: Option<&str>,
    ) -> (
        Vec<ResearchPlanRevision>,
        Vec<ResearchHypothesis>,
        Vec<ConstructDefinition>,
        Vec<EvidenceLink>,
    ) {
        let plan_id = format!("{workspace_id}:plan:v1");
        let plans = vec![ResearchPlanRevision {
            id: plan_id.clone(),
            workspace_id: workspace_id.into(),
            version_label: "v1.0".into(),
            title: "Initial Statistical Analysis Plan (Read-Only Reference)".into(),
            source_ref: PLAN.into(),
            source_sha256: manifest_sha256.map(|s| s.into()),
            notes: "Descriptive metadata only. Never executes statistical specifications.".into(),
            created_at: "2026-05-20T08:00:00Z".into(),
            created_by: "adapter_seed (human review recommended)".into(),
            supersedes_id: None,
        }];

        let hypotheses = vec![
            ResearchHypothesis {
                id: format!("{workspace_id}:H1"),
                workspace_id: workspace_id.into(),
                plan_revision_id: plan_id.clone(),
                code: "H1".into(),
                question_code: Some("RQ1".into()),
                statement: "Weekly gardening hours (HOURS) are positively related to evening calm (CALM).".into(),
                statement_ar: Some("ترتبط ساعات الزراعة الأسبوعية (HOURS) إيجابيًا بهدوء المساء (CALM).".into()),
                source_ref: format!("{PLAN}#H1"),
                constructs: vec!["HOURS".into(), "CALM".into()],
                status_label: "evidence_linked".into(),
            },
            ResearchHypothesis {
                id: format!("{workspace_id}:H2"),
                workspace_id: workspace_id.into(),
                plan_revision_id: plan_id.clone(),
                code: "H2".into(),
                question_code: Some("RQ2".into()),
                statement: "The relationship of weekly gardening hours with evening calm (CALM) is stronger with more growing know-how (HOURS_X_KNOWHOW).".into(),
                statement_ar: Some("تكون علاقة ساعات الزراعة الأسبوعية بهدوء المساء (CALM) أقوى مع زيادة الخبرة بالزراعة (HOURS_X_KNOWHOW).".into()),
                source_ref: format!("{PLAN}#H2"),
                constructs: vec!["KNOWHOW".into(), "HOURS".into(), "CALM".into()],
                status_label: "review_required".into(),
            },
            ResearchHypothesis {
                id: format!("{workspace_id}:H3"),
                workspace_id: workspace_id.into(),
                plan_revision_id: plan_id.clone(),
                code: "H3".into(),
                question_code: Some("RQ1".into()),
                statement: "Sharing the harvest (SHARING) is positively related to evening calm (CALM).".into(),
                statement_ar: Some("ترتبط مشاركة المحصول مع الآخرين (SHARING) إيجابيًا بهدوء المساء (CALM).".into()),
                source_ref: format!("{PLAN}#H3"),
                constructs: vec!["SHARING".into(), "CALM".into()],
                status_label: "evidence_linked".into(),
            },
            ResearchHypothesis {
                id: format!("{workspace_id}:H4"),
                workspace_id: workspace_id.into(),
                plan_revision_id: plan_id.clone(),
                code: "H4".into(),
                question_code: Some("RQ3".into()),
                statement: "Growing know-how (KNOWHOW) of the same people stays much the same after two weeks.".into(),
                statement_ar: Some("تبقى الخبرة بالزراعة (KNOWHOW) لدى الأشخاص أنفسهم متقاربة بعد أسبوعين.".into()),
                source_ref: format!("{PLAN}#H4"),
                constructs: vec!["KNOWHOW".into()],
                status_label: "review_required".into(),
            },
            ResearchHypothesis {
                id: format!("{workspace_id}:H5"),
                workspace_id: workspace_id.into(),
                plan_revision_id: plan_id.clone(),
                code: "H5".into(),
                question_code: Some("RQ3".into()),
                statement: "What goes with evening calm (CALM) stays the same without the people who answered in the rainy week.".into(),
                statement_ar: Some("يبقى ما يرتبط بهدوء المساء (CALM) كما هو دون من أجابوا في الأسبوع الممطر.".into()),
                source_ref: format!("{PLAN}#H5"),
                constructs: vec!["CALM".into()],
                status_label: "incomplete".into(),
            },
        ];

        let constructs = vec![
            ConstructDefinition {
                id: format!("{workspace_id}:c:HOURS"),
                workspace_id: workspace_id.into(),
                code: "HOURS".into(),
                label: "Weekly gardening hours".into(),
                label_ar: Some("ساعات الزراعة الأسبوعية".into()),
                role: "predictor".into(),
                scale_note: "Hours in a usual week".into(),
                scoring_ref: PLAN.into(),
                item_count: None,
            },
            ConstructDefinition {
                id: format!("{workspace_id}:c:KNOWHOW"),
                workspace_id: workspace_id.into(),
                code: "KNOWHOW".into(),
                label: "Growing know-how".into(),
                label_ar: Some("الخبرة بالزراعة".into()),
                role: "moderator".into(),
                scale_note: "Mean of items from 0 to 10".into(),
                scoring_ref: PLAN.into(),
                item_count: Some(5),
            },
            ConstructDefinition {
                id: format!("{workspace_id}:c:SHARING"),
                workspace_id: workspace_id.into(),
                code: "SHARING".into(),
                label: "Sharing the harvest".into(),
                label_ar: Some("مشاركة المحصول".into()),
                role: "predictor".into(),
                scale_note: "Mean of items from 0 to 10".into(),
                scoring_ref: PLAN.into(),
                item_count: Some(4),
            },
            ConstructDefinition {
                id: format!("{workspace_id}:c:CALM"),
                workspace_id: workspace_id.into(),
                code: "CALM".into(),
                label: "Evening calm".into(),
                label_ar: Some("هدوء المساء".into()),
                role: "outcome".into(),
                scale_note: "Mean of items from 0 to 10".into(),
                scoring_ref: PLAN.into(),
                item_count: Some(6),
            },
        ];

        let mut links = Vec::new();
        for (h_code, target_analysis, state, rationale) in [
            (
                "H1",
                "gd_main",
                "verified",
                "The plan maps H1 to the main model.",
            ),
            (
                "H2",
                "gd_main",
                "pending_review",
                "The product term differs between the two kinds of error and requires review.",
            ),
            (
                "H3",
                "gd_main",
                "verified",
                "The plan maps H3 to the main model.",
            ),
            (
                "H4",
                "gd_scales",
                "pending_review",
                "The answers of the people who answered twice speak to H4.",
            ),
            (
                "H5",
                "gd_season",
                "incomplete",
                "The model without the rainy week has not been run.",
            ),
        ] {
            links.push(EvidenceLink {
                id: format!("{workspace_id}:lnk:{h_code}:plan"),
                workspace_id: workspace_id.into(),
                source_type: "plan_revision".into(),
                source_id: plan_id.clone(),
                target_type: "hypothesis".into(),
                target_id: format!("{workspace_id}:{h_code}"),
                relation: "defines".into(),
                origin: "adapter_manifest".into(),
                verification_state: "verified".into(),
                rationale: "Seeded from the read-only plan.".into(),
                created_at: "2026-05-20T08:00:00Z".into(),
            });
            links.push(EvidenceLink {
                id: format!("{workspace_id}:lnk:{h_code}:{target_analysis}"),
                workspace_id: workspace_id.into(),
                source_type: "hypothesis".into(),
                source_id: format!("{workspace_id}:{h_code}"),
                target_type: "analysis".into(),
                target_id: target_analysis.into(),
                relation: "addressed_by".into(),
                origin: "adapter_manifest".into(),
                verification_state: state.into(),
                rationale: rationale.into(),
                created_at: "2026-05-20T08:00:00Z".into(),
            });
        }

        (plans, hypotheses, constructs, links)
    }

    fn seed_artifact_links(&self, workspace_id: &str, runs: &[RunRecord]) -> Vec<EvidenceLink> {
        let mut links = Vec::new();
        for run in runs {
            links.push(EvidenceLink {
                id: format!("{workspace_id}:lnk:an:{}:{}", run.analysis_id, run.id),
                workspace_id: workspace_id.into(),
                source_type: "analysis".into(),
                source_id: run.analysis_id.clone(),
                target_type: "run".into(),
                target_id: run.id.clone(),
                relation: "executed_as".into(),
                origin: "run_orchestrator".into(),
                verification_state: match run.scientific_status {
                    ScientificStatus::Verified => "verified".into(),
                    ScientificStatus::ReviewRequired => "pending_review".into(),
                    _ => "incomplete".into(),
                },
                rationale: format!("Linked from run origin={}", run.origin),
                created_at: run.started_at.clone(),
            });
        }
        links
    }

    fn classify_historical_output(
        &self,
        dir_name: &str,
    ) -> Option<(String, ScientificStatus, Vec<String>)> {
        let lower = dir_name.to_ascii_lowercase();
        if lower.contains("_sample") {
            Some(("gd_sample".into(), ScientificStatus::Verified, vec![]))
        } else if lower.contains("_scales") {
            Some((
                "gd_scales".into(),
                ScientificStatus::ReviewRequired,
                vec!["Evening calm changed between the two answers of the same people.".into()],
            ))
        } else if lower.contains("_original_factors") {
            Some(("gd_factors".into(), ScientificStatus::Inadmissible, vec!["Planned factor model inadmissible (Heywood case on a sharing item). Preserved verbatim.".into()]))
        } else if lower.contains("_short_factors") {
            Some((
                "gd_short".into(),
                ScientificStatus::ReviewRequired,
                vec!["Technical screen passed; academic measurement review pending.".into()],
            ))
        } else if lower.contains("_resample") {
            Some((
                "gd_resample".into(),
                ScientificStatus::Unknown,
                vec!["Partial run: 3 of 5 batches of repeated samples are finished.".into()],
            ))
        } else if lower.contains("_main_seq") || lower.contains("_main_par") {
            Some(("gd_main".into(), ScientificStatus::ReviewRequired, vec!["Historical synthetic demo comparison output; the main model itself remains gated.".into()]))
        } else if lower.contains("_spss_") {
            Some((
                "external_spss".into(),
                ScientificStatus::ReviewRequired,
                vec!["External SPSS regression reference table.".into()],
            ))
        } else if lower.contains("_smartpls_") {
            Some((
                "external_smartpls".into(),
                ScientificStatus::ReviewRequired,
                vec![
                    "External SmartPLS composite path reference (different estimand than OLS)."
                        .into(),
                ],
            ))
        } else if lower.contains("_sensitive_") {
            Some((
                "gd_season".into(),
                ScientificStatus::ReviewRequired,
                vec!["Restricted confidential artifact — hidden by default.".into()],
            ))
        } else {
            None
        }
    }

    fn parse_log_markers(
        &self,
        line: &str,
    ) -> (Option<String>, Option<(String, String)>, Option<(u32, u32)>) {
        let mut marker = None;
        for known in [
            "START",
            "ADMISSIBLE_REVIEW_REQUIRED",
            "FAILED_OR_TECHNICAL_REVIEW",
            "NOT_RUN",
            "CHECKPOINT",
            "COMPLETED_STAGE",
        ] {
            if line.contains(known) {
                marker = Some(known.to_string());
                break;
            }
        }

        let mut block = None;
        if line.contains("BLOCK ") {
            for b in ["KNOWHOW", "SHARING", "CALM"] {
                if line.contains(b) {
                    let st = if line.contains("status=") {
                        line.split("status=")
                            .nth(1)
                            .and_then(|s| s.split_whitespace().next())
                            .unwrap_or("OBSERVED")
                            .to_string()
                    } else {
                        "OBSERVED".to_string()
                    };
                    block = Some((b.to_string(), st));
                    break;
                }
            }
        }

        let mut checkpoint = None;
        if let Some(after) = line.split("count=").nth(1) {
            let tok = after.split_whitespace().next().unwrap_or("");
            if let Some((cur, tot)) = tok.split_once('/') {
                if let (Ok(c), Ok(t)) = (cur.parse::<u32>(), tot.parse::<u32>()) {
                    checkpoint = Some((c, t));
                }
            }
        }

        (marker, block, checkpoint)
    }

    fn read_observed_counts(&self, root: &Path) -> BTreeMap<String, i64> {
        let mut map = BTreeMap::new();
        let path = root
            .join("outputs")
            .join("20260601_090000_sample")
            .join("sample_overview.csv");
        if let Ok(mut rdr) = csv::Reader::from_path(path) {
            for rec in rdr.records().flatten() {
                if let (Some(metric), Some(obs)) = (rec.get(0), rec.get(2)) {
                    if let Ok(n) = obs.trim().parse::<i64>() {
                        map.insert(metric.trim().to_string(), n);
                    }
                }
            }
        }
        map
    }

    fn validate_resume_checkpoint(
        &self,
        analysis_id: &str,
        root: &Path,
        resume_rel: &str,
        current_config_sha256: Option<&str>,
    ) -> Result<(), String> {
        if !["gd_resample", "gd_main", "gd_main_resume"].contains(&analysis_id) {
            return Err(format!("Resume not supported for {analysis_id}"));
        }
        let canon = crate::security::canonicalize_within(root, Path::new(resume_rel))
            .map_err(|e| e.to_string())?;
        let manifest_path = canon.join("checkpoint_manifest.json");
        if !manifest_path.is_file() {
            return Err(format!(
                "Missing checkpoint_manifest.json inside {resume_rel}"
            ));
        }
        let raw = fs::read_to_string(&manifest_path).map_err(|e| e.to_string())?;
        let val: serde_json::Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
        let expected_analysis = val
            .get("analysis_id")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if expected_analysis != analysis_id
            && !(analysis_id == "gd_main_resume" && expected_analysis == "gd_main")
        {
            return Err(format!(
                "Checkpoint analysis_id '{expected_analysis}' incompatible with '{analysis_id}'"
            ));
        }
        if let Some(cur_sha) = current_config_sha256 {
            let cp_sha = val
                .get("source_config_sha256")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if cp_sha != cur_sha {
                return Err(format!(
                    "Checkpoint source_config_sha256 mismatch (checkpoint={cp_sha}, current={cur_sha})"
                ));
            }
        }
        Ok(())
    }

    fn smoke_log_script(
        &self,
        analysis_id: &str,
    ) -> Option<(String, Vec<String>, Vec<(String, String)>)> {
        if analysis_id != "garden_ready" {
            return None;
        }
        let lines = vec![
            "START entrypoint=garden_ready mode=deterministic_smoke_fixture synthetic=TRUE".into(),
            "INFO This is a non-research deterministic fixture smoke test. Zero inference performed.".into(),
            "BLOCK KNOWHOW status=SMOKE_OK".into(),
            "CHECKPOINT count=1/3 label=knowhow_smoke".into(),
            "BLOCK SHARING status=SMOKE_OK".into(),
            "CHECKPOINT count=2/3 label=sharing_smoke".into(),
            "WARNING: Rscript absent in this environment; executed fixture-only deterministic smoke runner.".into(),
            "BLOCK CALM status=SMOKE_OK".into(),
            "CHECKPOINT count=3/3 label=calm_smoke".into(),
            "ADMISSIBLE_REVIEW_REQUIRED garden_ready_smoke".into(),
            "COMPLETED_STAGE garden_ready".into(),
        ];
        let files = vec![(
            "garden_smoke_summary.csv".into(),
            "block,check_name,status,synthetic_fixture,note\n\
KNOWHOW,dispatch_check,SMOKE_OK,TRUE,Deterministic fixture smoke only — NOT inference\n\
SHARING,dispatch_check,SMOKE_OK,TRUE,Deterministic fixture smoke only — NOT inference\n\
CALM,dispatch_check,SMOKE_OK,TRUE,Deterministic fixture smoke only — NOT inference\n"
                .into(),
        )];
        Some(("garden_smoke".into(), lines, files))
    }

    fn build_bridge_args(
        &self,
        analysis: &AnalysisDefinition,
        workspace_root: &str,
        workers: u32,
        resume_abs: Option<&str>,
    ) -> Vec<String> {
        let mut args = vec![
            "--workspace".into(),
            workspace_root.into(),
            "--entrypoint".into(),
            analysis.entrypoint.clone(),
            "--workers".into(),
            workers.to_string(),
        ];
        if analysis.entrypoint == "garden_stage" {
            let stage = match analysis.id.as_str() {
                "gd_main" | "gd_main_resume" => "main",
                "gd_season" => "season",
                _ => "inventory",
            };
            args.push("--stage".into());
            args.push(stage.into());
        }
        if let Some(res) = resume_abs {
            if analysis.id == "gd_resample" {
                args.push("--previous".into());
            } else {
                args.push("--resume-from".into());
            }
            args.push(res.into());
        }
        args
    }
}
