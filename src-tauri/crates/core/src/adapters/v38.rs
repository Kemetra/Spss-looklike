use super::StudyAdapter;
use crate::models::{
    AnalysisDefinition, ApprovalEvidence, ConstructDefinition, EvidenceLink, ResearchHypothesis,
    ResearchPlanRevision, RunRecord, ScientificStatus,
};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

pub struct V38Adapter;

const V38_PACKAGES: &[&str] = &["lavaan", "semTools", "sandwich", "lmtest", "parallel"];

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
        adapter_id: "thesis_v38".into(),
        stage_code: stage_code.into(),
        order_index,
        category: category.into(),
        title: title.into(),
        title_ar: title_ar.into(),
        scientific_reference: "SAP v1 / R/run_parallel.R".into(),
        entrypoint: entrypoint.into(),
        is_smoke_test,
        supports_resume,
        disabled_permanent,
        disabled_reason: disabled_reason.map(|s| s.into()),
        dependencies: dependencies.iter().map(|s| (*s).into()).collect(),
        required_packages: if is_smoke_test {
            vec!["parallel".into()]
        } else {
            V38_PACKAGES.iter().map(|s| (*s).into()).collect()
        },
        default_workers,
        max_workers,
        resource_note: format!("Adapter cap: up to {max_workers} R PSOCK workers."),
        expected_artifacts: vec![],
        approval_flag: approval_flag.map(|s| s.into()),
        description: description.into(),
    }
}

/// Read-only parser for boolean flags inside `R/config.R` (e.g., `approval_stage06 = FALSE`).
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

impl StudyAdapter for V38Adapter {
    fn adapter_id(&self) -> &'static str {
        "thesis_v38"
    }

    fn adapter_version(&self) -> &'static str {
        "1.0.0"
    }

    fn display_name(&self) -> &'static str {
        "Thesis V38 (Paired Ordinal LSQ/OP Adapter)"
    }

    fn required_packages(&self) -> &'static [&'static str] {
        V38_PACKAGES
    }

    fn analyses(&self) -> Vec<AnalysisDefinition> {
        vec![
            def(
                "parallel_preflight",
                "PREFLIGHT",
                1,
                "operational_smoke",
                "Parallel Preflight Smoke Test",
                "اختبار الجاهزية المتوازية (محاكاة آمنة)",
                "parallel_preflight",
                true,
                false,
                false,
                None,
                &[],
                3,
                3,
                None,
                "Deterministic non-research smoke check verifying worker dispatch, logging, and checkpoints without running thesis inference.",
            ),
            def(
                "stage_00_02",
                "S00-02",
                2,
                "descriptive",
                "Data Freeze, Exclusions & Pairing Audit",
                "تدقيق تجميد البيانات والاستبعادات والمطابقة",
                "stage_00_02_readonly",
                false,
                false,
                true,
                Some("Historical completed stage. Preserved read-only; never automatically rerun to populate dashboards."),
                &[],
                1,
                1,
                None,
                "Completed baseline sample audit imported read-only from timestamped output directories.",
            ),
            def(
                "stage_03",
                "S03",
                3,
                "reliability_icc",
                "Inter-Rater Agreement (ICC)",
                "الاتفاق بين المُقيّمين (ICC)",
                "stage_03_readonly",
                false,
                false,
                true,
                Some("Historical diagnostic output preserved read-only. Weak agreement warnings remain visible."),
                &["stage_00_02"],
                1,
                1,
                None,
                "Manager/deputy paired ICC(2,1) agreement diagnostics.",
            ),
            def(
                "stage_04",
                "S04",
                4,
                "reliability_icc",
                "Internal Consistency & Facet Overlap",
                "الاتساق الداخلي وتداخل الأبعاد",
                "stage_04_readonly",
                false,
                false,
                true,
                Some("Historical diagnostic output preserved read-only. OP facet overlap requires researcher review."),
                &["stage_03"],
                1,
                1,
                None,
                "McDonald's Omega, Cronbach's Alpha, and HTMT2 construct overlap diagnostics.",
            ),
            def(
                "stage_05",
                "S05",
                5,
                "efa_cfa_invariance",
                "Original 8-Factor CFA",
                "التحليل العاملي التوكيدي الأصلي (8 عوامل)",
                "stage_05_readonly",
                false,
                false,
                true,
                Some("Historical inadmissible CFA preserved verbatim as immutable negative evidence."),
                &["stage_04"],
                1,
                1,
                None,
                "Original eight-factor ordinal CFA (WLSMV). Scaled and Robust fit reported separately.",
            ),
            def(
                "md01",
                "MD01",
                6,
                "efa_cfa_invariance",
                "Measurement Diagnostics (MD01)",
                "تشخيصات القياس (MD01)",
                "md01_readonly",
                false,
                false,
                true,
                Some("Technical screen recorded read-only. Academic measurement review remains required."),
                &["stage_05"],
                1,
                1,
                None,
                "Diagnostic comparison of JOINT6, LSQ5, and OP1 measurement structures.",
            ),
            def(
                "mi01_resume",
                "MI01",
                7,
                "efa_cfa_invariance",
                "Paired Ordinal Invariance Continuation (MI01 R2)",
                "استكمال ثبات القياس الترتيبي المقترن (MI01 R2)",
                "run_parallel_mi01",
                false,
                true,
                false,
                None,
                &["md01"],
                3,
                3,
                Some("approval_measurement_review"),
                "Continues MI01 from a verified compatible checkpoint folder using exact source/config fingerprints. 3 CFA block workers max.",
            ),
            def(
                "stage_06",
                "S06",
                8,
                "regression",
                "Primary Structural Model & Bootstrap (Stage 06)",
                "النموذج الأساسي وإعادة المعاينة (المرحلة 06)",
                "run_parallel_stage",
                false,
                true,
                false,
                None,
                &["md01", "mi01_resume"],
                6,
                6,
                Some("approval_stage06"),
                "Primary regression/bootstrap inference (conventional OLS + HC3 + Holm). Blocked until measurement review & approval_stage06 are documented.",
            ),
            def(
                "stage_06_resume",
                "S06-R",
                9,
                "regression",
                "Stage 06 Checkpoint Continuation",
                "استكمال المرحلة 06 من نقطة حفظ",
                "run_parallel_stage",
                false,
                true,
                false,
                None,
                &["md01"],
                4,
                4,
                Some("approval_stage06"),
                "Resumes Stage 06 from a validated compatible checkpoint without overwriting prior evidence. 4 workers max.",
            ),
            def(
                "stage_07",
                "S07",
                10,
                "regression",
                "Sensitivity & Robustness Checks (Stage 07)",
                "تحليلات الحساسية والمتانة (المرحلة 07)",
                "run_parallel_stage",
                false,
                false,
                false,
                None,
                &["stage_06"],
                4,
                4,
                Some("approval_stage07"),
                "Specification robustness checks. Blocked until Stage 06 is reviewed and approval_stage07 is verified TRUE.",
            ),
            def(
                "stage_08",
                "S08",
                11,
                "advanced",
                "Exploratory Extensions (Stage 08)",
                "الامتدادات الاستكشافية (المرحلة 08)",
                "run_parallel_stage",
                false,
                false,
                false,
                None,
                &["stage_07"],
                3,
                3,
                Some("approval_stage08_exploratory"),
                "Requires separate explicit exploratory approval. CV option additionally requires approval_stage08_cv.",
            ),
            def(
                "stage_09",
                "S09",
                12,
                "evidence_inventory",
                "Evidence Inventory Scan (Stage 09)",
                "جرد الأدلة (المرحلة 09)",
                "run_parallel_stage",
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
            // Disabled conditional catalog entries (never executed without scientific amendment)
            def(
                "ipw_sensitivity",
                "COND",
                20,
                "advanced",
                "Inverse Probability Weighting (IPW)",
                "الترجيح العكسي للاحتمالات (IPW)",
                "disabled",
                false,
                false,
                true,
                Some("Conditional method absent from approved script pack; requires scientific amendment and validated R script."),
                &[],
                1,
                1,
                None,
                "Non-response weighting sensitivity analysis (currently unavailable).",
            ),
            def(
                "cluster_inference",
                "COND",
                21,
                "advanced",
                "Cluster-Robust Inference",
                "الاستدلال المقاوم للتجميع",
                "disabled",
                false,
                false,
                true,
                Some("Prerequisites absent; requires documented clustering structure and approved R script."),
                &[],
                1,
                1,
                None,
                "Deferred conditional inference specification.",
            ),
            def(
                "multiple_imputation",
                "COND",
                22,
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
                "manager_only_ext",
                "COND",
                23,
                "comparative",
                "Undefined Manager-Only Extension",
                "امتداد المديرين فقط (غير معرّف)",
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
                "optional_pls",
                "COND",
                24,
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
                "prediction_cv",
                "COND",
                25,
                "advanced",
                "Cross-Validated Prediction (CV)",
                "التنبؤ بالتحقق المتقاطع",
                "disabled",
                false,
                false,
                true,
                Some("Conditional on separate approval_stage08_cv and exploratory gate."),
                &["stage_08"],
                3,
                3,
                Some("approval_stage08_cv"),
                "Blocked until separate CV scientific authorization is documented.",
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
                "mi01_resume",
                "approval_measurement_review",
                "Required before continuing MI01 R2.",
            ),
            (
                "stage_06",
                "approval_stage06",
                "Required before launching primary Stage 06.",
            ),
            (
                "stage_06_resume",
                "approval_stage06",
                "Required before resuming Stage 06.",
            ),
            (
                "stage_07",
                "approval_stage07",
                "Required before launching sensitivity Stage 07.",
            ),
            (
                "stage_08",
                "approval_stage08_exploratory",
                "Separate exploratory approval required.",
            ),
            (
                "prediction_cv",
                "approval_stage08_cv",
                "Separate CV approval required.",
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
            source_ref: "docs/Fictional_SAP_v1.md".into(),
            source_sha256: manifest_sha256.map(|s| s.into()),
            notes: "Descriptive metadata only. Never executes statistical specifications.".into(),
            created_at: "2026-12-01T08:00:00Z".into(),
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
                statement: "Perceived timeliness (LSQ_TIME) positively associates with operational reliability (OP_REL).".into(),
                statement_ar: Some("يرتبط الالتزام بالمواعيد المُدرك (LSQ_TIME) إيجابيًا بالموثوقية التشغيلية (OP_REL).".into()),
                source_ref: "docs/Fictional_SAP_v1.md#H1".into(),
                constructs: vec!["LSQ_TIME".into(), "OP_REL".into()],
                status_label: "evidence_linked".into(),
            },
            ResearchHypothesis {
                id: format!("{workspace_id}:H2"),
                workspace_id: workspace_id.into(),
                plan_revision_id: plan_id.clone(),
                code: "H2".into(),
                question_code: Some("RQ1".into()),
                statement: "Information accuracy (LSQ_INFO) positively associates with operational reliability (OP_REL).".into(),
                statement_ar: Some("ترتبط دقة المعلومات (LSQ_INFO) إيجابيًا بالموثوقية التشغيلية (OP_REL).".into()),
                source_ref: "docs/Fictional_SAP_v1.md#H2".into(),
                constructs: vec!["LSQ_INFO".into(), "OP_REL".into()],
                status_label: "evidence_linked".into(),
            },
            ResearchHypothesis {
                id: format!("{workspace_id}:H3"),
                workspace_id: workspace_id.into(),
                plan_revision_id: plan_id.clone(),
                code: "H3".into(),
                question_code: Some("RQ1".into()),
                statement: "Order discrepancy handling (LSQ_DISC) positively associates with operational reliability (OP_REL).".into(),
                statement_ar: Some("يرتبط التعامل مع فروق الطلبات (LSQ_DISC) إيجابيًا بالموثوقية التشغيلية (OP_REL).".into()),
                source_ref: "docs/Fictional_SAP_v1.md#H3".into(),
                constructs: vec!["LSQ_DISC".into(), "OP_REL".into()],
                status_label: "review_required".into(),
            },
            ResearchHypothesis {
                id: format!("{workspace_id}:H4"),
                workspace_id: workspace_id.into(),
                plan_revision_id: plan_id.clone(),
                code: "H4".into(),
                question_code: Some("RQ2".into()),
                statement: "Manager and deputy ordinal measurement shows invariance across paired roles before aggregation.".into(),
                statement_ar: Some("يُظهر القياس الترتيبي للمديرين والنواب ثباتًا عبر الأدوار المقترنة قبل التجميع.".into()),
                source_ref: "docs/Fictional_SAP_v1.md#RQ2".into(),
                constructs: vec!["LSQ_CONT".into(), "OP_REL".into()],
                status_label: "incomplete".into(),
            },
        ];

        let constructs = vec![
            ConstructDefinition {
                id: format!("{workspace_id}:c:LSQ_TIME"),
                workspace_id: workspace_id.into(),
                code: "LSQ_TIME".into(),
                label: "Timeliness".into(),
                label_ar: Some("الالتزام بالمواعيد".into()),
                role: "predictor".into(),
                scale_note: "Ordinal 1–5 (read-only reference)".into(),
                scoring_ref: "docs/Fictional_SAP_v1.md".into(),
                item_count: Some(4),
            },
            ConstructDefinition {
                id: format!("{workspace_id}:c:LSQ_INFO"),
                workspace_id: workspace_id.into(),
                code: "LSQ_INFO".into(),
                label: "Information Accuracy".into(),
                label_ar: Some("دقة المعلومات".into()),
                role: "predictor".into(),
                scale_note: "Ordinal 1–5 (read-only reference)".into(),
                scoring_ref: "docs/Fictional_SAP_v1.md".into(),
                item_count: Some(4),
            },
            ConstructDefinition {
                id: format!("{workspace_id}:c:LSQ_DISC"),
                workspace_id: workspace_id.into(),
                code: "LSQ_DISC".into(),
                label: "Order Discrepancy Handling".into(),
                label_ar: Some("معالجة فروق الطلبات".into()),
                role: "predictor".into(),
                scale_note: "Ordinal 1–5 (read-only reference)".into(),
                scoring_ref: "docs/Fictional_SAP_v1.md".into(),
                item_count: Some(4),
            },
            ConstructDefinition {
                id: format!("{workspace_id}:c:LSQ_CONT"),
                workspace_id: workspace_id.into(),
                code: "LSQ_CONT".into(),
                label: "Personnel Contact Quality".into(),
                label_ar: Some("جودة التواصل الشخصي".into()),
                role: "predictor".into(),
                scale_note: "Ordinal 1–5 (read-only reference)".into(),
                scoring_ref: "docs/Fictional_SAP_v1.md".into(),
                item_count: Some(3),
            },
            ConstructDefinition {
                id: format!("{workspace_id}:c:OP_REL"),
                workspace_id: workspace_id.into(),
                code: "OP_REL".into(),
                label: "Operational Reliability".into(),
                label_ar: Some("الموثوقية التشغيلية".into()),
                role: "outcome".into(),
                scale_note: "Ordinal 1–5; facet overlap flagged in Stage 04".into(),
                scoring_ref: "docs/Fictional_SAP_v1.md".into(),
                item_count: Some(6),
            },
        ];

        let mut links = Vec::new();
        for (h_code, target_analysis, state, rationale) in [
            (
                "H1",
                "stage_06",
                "verified",
                "SAP v1 maps H1 to primary Stage 06 model.",
            ),
            (
                "H2",
                "stage_06",
                "verified",
                "SAP v1 maps H2 to primary Stage 06 model.",
            ),
            (
                "H3",
                "stage_06",
                "pending_review",
                "Negative/non-sig fixture outcome requires review.",
            ),
            (
                "H4",
                "mi01_resume",
                "incomplete",
                "MI01 constrained robust indices unavailable.",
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
                rationale: "Seeded from read-only SAP reference.".into(),
                created_at: "2026-12-01T08:00:00Z".into(),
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
                created_at: "2026-12-01T08:00:00Z".into(),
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
        if lower.contains("stage00_02") {
            Some(("stage_00_02".into(), ScientificStatus::Verified, vec![]))
        } else if lower.contains("stage03") {
            Some((
                "stage_03".into(),
                ScientificStatus::ReviewRequired,
                vec![
                    "Weak inter-rater ICC agreement observed; review required before aggregation."
                        .into(),
                ],
            ))
        } else if lower.contains("stage04") {
            Some((
                "stage_04".into(),
                ScientificStatus::ReviewRequired,
                vec!["Strong internal consistency but elevated OP facet overlap (HTMT2).".into()],
            ))
        } else if lower.contains("stage05") {
            Some((
                "stage_05".into(),
                ScientificStatus::Inadmissible,
                vec!["Original 8-factor CFA inadmissible (Heywood case / non-PD covariance). Preserved verbatim.".into()],
            ))
        } else if lower.contains("md01") {
            Some((
                "md01".into(),
                ScientificStatus::ReviewRequired,
                vec!["Technical screen passed; academic measurement review pending.".into()],
            ))
        } else if lower.contains("mi01") {
            Some((
                "mi01_resume".into(),
                ScientificStatus::Unknown,
                vec![
                    "Partial MI01: constrained robust indices unavailable; later stages blocked."
                        .into(),
                ],
            ))
        } else if lower.contains("stage06_seq") || lower.contains("stage06_par") {
            Some((
                "stage_06".into(),
                ScientificStatus::ReviewRequired,
                vec![
                    "Historical synthetic demo comparison output — active Stage 06 remains gated."
                        .into(),
                ],
            ))
        } else if lower.contains("spss_ols") {
            Some((
                "external_spss".into(),
                ScientificStatus::ReviewRequired,
                vec!["External SPSS 20 aggregate OLS reference table.".into()],
            ))
        } else if lower.contains("smartpls") {
            Some((
                "external_smartpls".into(),
                ScientificStatus::ReviewRequired,
                vec![
                    "External SmartPLS composite path reference (different estimand than OLS)."
                        .into(),
                ],
            ))
        } else if lower.contains("sensitive_branch") {
            Some((
                "stage_08".into(),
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
            for b in ["JOINT6", "LSQ5", "OP1"] {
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
            .join("20261201_090000_stage00_02_completed")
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
        if analysis_id != "mi01_resume"
            && analysis_id != "stage_06_resume"
            && analysis_id != "stage_06"
        {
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
            && !(analysis_id == "stage_06_resume" && expected_analysis == "stage_06")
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
        if analysis_id != "parallel_preflight" {
            return None;
        }
        let lines = vec![
            "START entrypoint=parallel_preflight mode=deterministic_smoke_fixture synthetic=TRUE".into(),
            "INFO This is a non-research deterministic fixture smoke test. Zero thesis inference performed.".into(),
            "BLOCK JOINT6 status=SMOKE_OK".into(),
            "CHECKPOINT count=1/3 label=joint6_smoke".into(),
            "BLOCK LSQ5 status=SMOKE_OK".into(),
            "CHECKPOINT count=2/3 label=lsq5_smoke".into(),
            "WARNING: Rscript absent in this environment; executed fixture-only deterministic smoke runner.".into(),
            "BLOCK OP1 status=SMOKE_OK".into(),
            "CHECKPOINT count=3/3 label=op1_smoke".into(),
            "ADMISSIBLE_REVIEW_REQUIRED parallel_preflight_smoke".into(),
            "COMPLETED_STAGE parallel_preflight".into(),
        ];
        let files = vec![(
            "preflight_smoke_summary.csv".into(),
            "block,check_name,status,synthetic_fixture,note\n\
JOINT6,dispatch_check,SMOKE_OK,TRUE,Deterministic fixture smoke only — NOT thesis inference\n\
LSQ5,dispatch_check,SMOKE_OK,TRUE,Deterministic fixture smoke only — NOT thesis inference\n\
OP1,dispatch_check,SMOKE_OK,TRUE,Deterministic fixture smoke only — NOT thesis inference\n"
                .into(),
        )];
        Some(("preflight_smoke".into(), lines, files))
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
        if analysis.entrypoint == "run_parallel_stage" {
            let stage = match analysis.id.as_str() {
                "stage_06" | "stage_06_resume" => "06",
                "stage_07" => "07",
                "stage_08" => "08",
                "stage_09" => "09",
                _ => "09",
            };
            args.push("--stage".into());
            args.push(stage.into());
        }
        if let Some(res) = resume_abs {
            if analysis.id == "mi01_resume" {
                args.push("--previous".into());
            } else {
                args.push("--resume-from".into());
            }
            args.push(res.into());
        }
        args
    }
}
