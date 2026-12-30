use super::StudyAdapter;
use crate::models::{
    AnalysisDefinition, ApprovalEvidence, ConstructDefinition, EvidenceLink, ResearchHypothesis,
    ResearchPlanRevision, RunRecord, ScientificStatus,
};
use std::collections::BTreeMap;
use std::path::Path;

pub struct EduWellAdapter;

const EW_PACKAGES: &[&str] = &["sandwich", "lmtest"];

impl StudyAdapter for EduWellAdapter {
    fn adapter_id(&self) -> &'static str {
        "eduwell_2026"
    }

    fn adapter_version(&self) -> &'static str {
        "1.0.0"
    }

    fn display_name(&self) -> &'static str {
        "EduWell-2026 (University Advising & Retention Adapter)"
    }

    fn required_packages(&self) -> &'static [&'static str] {
        EW_PACKAGES
    }

    fn analyses(&self) -> Vec<AnalysisDefinition> {
        vec![
            AnalysisDefinition {
                id: "ew00_smoke".into(),
                adapter_id: "eduwell_2026".into(),
                stage_code: "EW-00".into(),
                order_index: 1,
                category: "operational_smoke".into(),
                title: "Cohort Pipeline Smoke Check".into(),
                title_ar: "فحص جاهزية خط أنابيب الدفعة".into(),
                scientific_reference: "EduWell SAP v1 / R/run_eduwell.R".into(),
                entrypoint: "ew00_smoke".into(),
                is_smoke_test: true,
                supports_resume: false,
                disabled_permanent: false,
                disabled_reason: None,
                dependencies: vec![],
                required_packages: vec![],
                default_workers: 1,
                max_workers: 2,
                resource_note: "Single-thread deterministic smoke test.".into(),
                expected_artifacts: vec![],
                approval_flag: None,
                description: "Non-research smoke check verifying EduWell adapter orchestration inside the shared core.".into(),
            },
            AnalysisDefinition {
                id: "ew01_descriptives".into(),
                adapter_id: "eduwell_2026".into(),
                stage_code: "EW-01".into(),
                order_index: 2,
                category: "descriptive".into(),
                title: "Cohort Descriptives & Missingness".into(),
                title_ar: "إحصاءات الدفعة الوصفية والقيم المفقودة".into(),
                scientific_reference: "EduWell SAP v1".into(),
                entrypoint: "ew01_descriptives".into(),
                is_smoke_test: false,
                supports_resume: false,
                disabled_permanent: true,
                disabled_reason: Some("Historical output imported read-only.".into()),
                dependencies: vec![],
                required_packages: vec![],
                default_workers: 1,
                max_workers: 1,
                resource_note: "Read-only historical stage.".into(),
                expected_artifacts: vec![],
                approval_flag: None,
                description: "Aggregate student cohort means, SDs, and missingness counts.".into(),
            },
            AnalysisDefinition {
                id: "ew02_regression".into(),
                adapter_id: "eduwell_2026".into(),
                stage_code: "EW-02".into(),
                order_index: 3,
                category: "regression".into(),
                title: "Advising → Retention HC3 Regression".into(),
                title_ar: "انحدار الإرشاد والاستبقاء (HC3)".into(),
                scientific_reference: "EduWell SAP v1".into(),
                entrypoint: "ew02_regression".into(),
                is_smoke_test: false,
                supports_resume: false,
                disabled_permanent: false,
                disabled_reason: None,
                dependencies: vec!["ew01_descriptives".into()],
                required_packages: EW_PACKAGES.iter().map(|s| (*s).into()).collect(),
                default_workers: 2,
                max_workers: 2,
                resource_note: "Up to 2 workers.".into(),
                expected_artifacts: vec![],
                approval_flag: Some("eduwell_approval_ew02".into()),
                description: "HC3 regression evaluating advising frequency and belonging associations with retention intention.".into(),
            },
            AnalysisDefinition {
                id: "ew03_multilevel".into(),
                adapter_id: "eduwell_2026".into(),
                stage_code: "EW-03".into(),
                order_index: 4,
                category: "multilevel".into(),
                title: "Multilevel Campus-Nested Model".into(),
                title_ar: "النموذج متعدد المستويات (معطّل)".into(),
                scientific_reference: "Deferred future specification".into(),
                entrypoint: "disabled".into(),
                is_smoke_test: false,
                supports_resume: false,
                disabled_permanent: true,
                disabled_reason: Some("Unsupported method: requires validated lme4 script and formal scientific amendment.".into()),
                dependencies: vec!["ew02_regression".into()],
                required_packages: vec!["lme4".into()],
                default_workers: 1,
                max_workers: 1,
                resource_note: "Disabled catalog entry.".into(),
                expected_artifacts: vec![],
                approval_flag: None,
                description: "Demonstrates catalog extensibility: unsupported methods stay visibly disabled, never simulated.".into(),
            },
        ]
    }

    fn read_approvals(&self, workspace_id: &str, _root: &Path) -> Vec<ApprovalEvidence> {
        vec![ApprovalEvidence {
            id: format!("{workspace_id}:apr:ew02_regression"),
            workspace_id: workspace_id.into(),
            analysis_id: "ew02_regression".into(),
            flag_name: "eduwell_approval_ew02".into(),
            recorded_value: "absent".into(),
            source_origin: "External approval record (none found)".into(),
            reviewer_ref: None,
            recorded_at: None,
            note: "Requires documented PI approval before launching EW-02.".into(),
        }]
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
            title: "EduWell-2026 Synthetic Analysis Plan".into(),
            source_ref: "docs/EduWell_SAP_v1.md".into(),
            source_sha256: manifest_sha256.map(|s| s.into()),
            notes:
                "Distinct second-study plan showing that the core holds no constants of any study."
                    .into(),
            created_at: "2026-12-10T08:00:00Z".into(),
            created_by: "adapter_seed".into(),
            supersedes_id: None,
        }];

        let hypotheses = vec![
            ResearchHypothesis {
                id: format!("{workspace_id}:EW-H1"),
                workspace_id: workspace_id.into(),
                plan_revision_id: plan_id.clone(),
                code: "EW-H1".into(),
                question_code: Some("EW-RQ1".into()),
                statement: "Academic advising frequency (ADV_FREQ) positively relates to sense of belonging (BELONG).".into(),
                statement_ar: Some("يرتبط تكرار الإرشاد الأكاديمي (ADV_FREQ) إيجابيًا بالشعور بالانتماء (BELONG).".into()),
                source_ref: "docs/EduWell_SAP_v1.md#EW-H1".into(),
                constructs: vec!["ADV_FREQ".into(), "BELONG".into()],
                status_label: "evidence_linked".into(),
            },
            ResearchHypothesis {
                id: format!("{workspace_id}:EW-H2"),
                workspace_id: workspace_id.into(),
                plan_revision_id: plan_id.clone(),
                code: "EW-H2".into(),
                question_code: Some("EW-RQ1".into()),
                statement: "Sense of belonging (BELONG) positively relates to second-year retention intention (RETENTION).".into(),
                statement_ar: Some("يرتبط الشعور بالانتماء (BELONG) إيجابيًا بنية الاستبقاء في السنة الثانية (RETENTION).".into()),
                source_ref: "docs/EduWell_SAP_v1.md#EW-H2".into(),
                constructs: vec!["BELONG".into(), "RETENTION".into()],
                status_label: "review_required".into(),
            },
        ];

        let constructs = vec![
            ConstructDefinition {
                id: format!("{workspace_id}:c:ADV_FREQ"),
                workspace_id: workspace_id.into(),
                code: "ADV_FREQ".into(),
                label: "Advising Frequency".into(),
                label_ar: Some("تكرار الإرشاد".into()),
                role: "predictor".into(),
                scale_note: "1 to 5 advising visits per term".into(),
                scoring_ref: "docs/EduWell_SAP_v1.md".into(),
                item_count: Some(1),
            },
            ConstructDefinition {
                id: format!("{workspace_id}:c:BELONG"),
                workspace_id: workspace_id.into(),
                code: "BELONG".into(),
                label: "Sense of Belonging".into(),
                label_ar: Some("الشعور بالانتماء".into()),
                role: "predictor".into(),
                scale_note: "Likert 1–5 composite".into(),
                scoring_ref: "docs/EduWell_SAP_v1.md".into(),
                item_count: Some(5),
            },
            ConstructDefinition {
                id: format!("{workspace_id}:c:RETENTION"),
                workspace_id: workspace_id.into(),
                code: "RETENTION".into(),
                label: "Retention Intention".into(),
                label_ar: Some("نية الاستبقاء".into()),
                role: "outcome".into(),
                scale_note: "Likert 1–5".into(),
                scoring_ref: "docs/EduWell_SAP_v1.md".into(),
                item_count: Some(3),
            },
        ];

        let mut links = Vec::new();
        for h in ["EW-H1", "EW-H2"] {
            links.push(EvidenceLink {
                id: format!("{workspace_id}:lnk:{h}:plan"),
                workspace_id: workspace_id.into(),
                source_type: "plan_revision".into(),
                source_id: plan_id.clone(),
                target_type: "hypothesis".into(),
                target_id: format!("{workspace_id}:{h}"),
                relation: "defines".into(),
                origin: "adapter_manifest".into(),
                verification_state: "verified".into(),
                rationale: "EduWell SAP v1 mapping.".into(),
                created_at: "2026-12-10T08:00:00Z".into(),
            });
            links.push(EvidenceLink {
                id: format!("{workspace_id}:lnk:{h}:ew02"),
                workspace_id: workspace_id.into(),
                source_type: "hypothesis".into(),
                source_id: format!("{workspace_id}:{h}"),
                target_type: "analysis".into(),
                target_id: "ew02_regression".into(),
                relation: "addressed_by".into(),
                origin: "adapter_manifest".into(),
                verification_state: "pending_review".into(),
                rationale: "Linked to EW-02 HC3 regression.".into(),
                created_at: "2026-12-10T08:00:00Z".into(),
            });
        }

        (plans, hypotheses, constructs, links)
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
                origin: "run_orchestrator".into(),
                verification_state: match r.scientific_status {
                    ScientificStatus::Verified => "verified".into(),
                    ScientificStatus::ReviewRequired => "pending_review".into(),
                    _ => "incomplete".into(),
                },
                rationale: format!("Linked from run origin={}", r.origin),
                created_at: r.started_at.clone(),
            })
            .collect()
    }

    fn classify_historical_output(
        &self,
        dir_name: &str,
    ) -> Option<(String, ScientificStatus, Vec<String>)> {
        let lower = dir_name.to_ascii_lowercase();
        if lower.contains("ew01") {
            Some((
                "ew01_descriptives".into(),
                ScientificStatus::Verified,
                vec![],
            ))
        } else if lower.contains("ew02") {
            Some((
                "ew02_regression".into(),
                ScientificStatus::ReviewRequired,
                vec!["Aggregate fictional regression awaiting human review.".into()],
            ))
        } else {
            None
        }
    }

    fn parse_log_markers(
        &self,
        line: &str,
    ) -> (Option<String>, Option<(String, String)>, Option<(u32, u32)>) {
        let marker = [
            "START",
            "CHECKPOINT",
            "COMPLETED_STAGE",
            "ADMISSIBLE_REVIEW_REQUIRED",
            "NOT_RUN",
        ]
        .iter()
        .find(|m| line.contains(**m))
        .map(|s| (*s).to_string());
        let block = if line.contains("COHORT_CHECK") {
            Some(("COHORT_CHECK".into(), "OK".into()))
        } else {
            None
        };
        let cp = line.split("count=").nth(1).and_then(|s| {
            let tok = s.split_whitespace().next()?;
            let (c, t) = tok.split_once('/')?;
            Some((c.parse().ok()?, t.parse().ok()?))
        });
        (marker, block, cp)
    }

    fn read_observed_counts(&self, root: &Path) -> BTreeMap<String, i64> {
        let mut map = BTreeMap::new();
        let path = root
            .join("outputs")
            .join("20261210_090000_ew01_descriptives")
            .join("cohort_descriptives.csv");
        if let Ok(mut rdr) = csv::Reader::from_path(path) {
            if let Some(Ok(rec)) = rdr.records().next() {
                if let Some(Ok(n)) = rec.get(1).map(|s| s.trim().parse::<i64>()) {
                    map.insert("participating_students".into(), n);
                }
            }
        }
        map
    }

    fn smoke_log_script(
        &self,
        analysis_id: &str,
    ) -> Option<(String, Vec<String>, Vec<(String, String)>)> {
        if analysis_id != "ew00_smoke" {
            return None;
        }
        let lines = vec![
            "START entrypoint=ew00_smoke mode=deterministic_smoke_fixture synthetic=TRUE".into(),
            "BLOCK COHORT_CHECK status=SMOKE_OK".into(),
            "CHECKPOINT count=1/1 label=ew_smoke".into(),
            "COMPLETED_STAGE ew00_smoke".into(),
        ];
        let files = vec![(
            "eduwell_smoke_check.csv".into(),
            "block,status,synthetic_fixture\nCOHORT_CHECK,SMOKE_OK,TRUE\n".into(),
        )];
        Some(("ew00_smoke".into(), lines, files))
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
            analysis.entrypoint.clone(),
            "--workers".into(),
            workers.to_string(),
        ]
    }
}
