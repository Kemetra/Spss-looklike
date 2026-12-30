use crate::models::{
    AnalysisDefinition, ApprovalEvidence, ConstructDefinition, EvidenceLink, ResearchHypothesis,
    ResearchPlanRevision, RunRecord,
};
use std::collections::BTreeMap;
use std::path::Path;

pub mod eduwell;
pub mod garden;
pub mod generic;

pub type LogMarkerResult = (Option<String>, Option<(String, String)>, Option<(u32, u32)>);
pub type SmokeScript = (String, Vec<String>, Vec<(String, String)>);
pub type KnowledgeSeed = (
    Vec<ResearchPlanRevision>,
    Vec<ResearchHypothesis>,
    Vec<ConstructDefinition>,
    Vec<EvidenceLink>,
);

/// Versioned contract for a study-specific adapter.
/// Keeps all study constants (the examples, future studies) out of the generic core.
pub trait StudyAdapter: Send + Sync {
    fn adapter_id(&self) -> &'static str;
    fn adapter_version(&self) -> &'static str;
    fn display_name(&self) -> &'static str;
    fn required_packages(&self) -> &'static [&'static str];
    fn analyses(&self) -> Vec<AnalysisDefinition>;

    /// Why the study's own configuration file cannot be trusted, if it cannot.
    fn configuration_error(&self, _root: &Path) -> Option<String> {
        None
    }

    /// Root-aware analyses lookup (used by data-driven adapters such as `custom_r_study`).
    fn analyses_for_root(&self, _root: &Path) -> Vec<AnalysisDefinition> {
        self.analyses()
    }

    /// Root-aware required packages lookup.
    fn required_packages_for_root(&self, _root: &Path) -> Vec<String> {
        self.required_packages()
            .iter()
            .map(|s| (*s).to_string())
            .collect()
    }

    /// Parse read-only external approval flags (e.g. R/config.R) without modifying source files.
    fn read_approvals(&self, workspace_id: &str, root: &Path) -> Vec<ApprovalEvidence>;

    /// Seed descriptive research plan revisions, hypotheses, constructs, and planned links.
    fn seed_knowledge(&self, workspace_id: &str, manifest_sha256: Option<&str>) -> KnowledgeSeed;

    /// Root-aware research knowledge seed.
    fn seed_knowledge_for_root(
        &self,
        workspace_id: &str,
        _root: &Path,
        manifest_sha256: Option<&str>,
    ) -> KnowledgeSeed {
        self.seed_knowledge(workspace_id, manifest_sha256)
    }

    /// Map historical output directory names into immutable imported RunRecords.
    fn classify_historical_output(
        &self,
        dir_name: &str,
    ) -> Option<(String, crate::models::ScientificStatus, Vec<String>)>;

    /// Root-aware historical output classifier.
    fn classify_historical_output_for_root(
        &self,
        _root: &Path,
        dir_name: &str,
    ) -> Option<(String, crate::models::ScientificStatus, Vec<String>)> {
        self.classify_historical_output(dir_name)
    }

    /// Parse adapter-specific progress/status markers from a log line.
    fn parse_log_markers(&self, line: &str) -> LogMarkerResult;

    /// Read observed counts from workspace metadata/outputs (never hardcoded truth).
    fn read_observed_counts(&self, root: &Path) -> BTreeMap<String, i64>;

    /// Validate a resume checkpoint directory before passing it to the R bridge.
    fn validate_resume_checkpoint(
        &self,
        _analysis_id: &str,
        _root: &Path,
        _resume_rel: &str,
        _current_config_sha256: Option<&str>,
    ) -> Result<(), String> {
        Err("Resume checkpoint validation is not supported for this analysis.".into())
    }

    /// Derive deterministic synthetic smoke output files (ONLY called when synthetic_fixture == true).
    fn smoke_log_script(&self, analysis_id: &str) -> Option<SmokeScript>;

    /// Root-aware deterministic synthetic smoke script.
    fn smoke_log_script_for_root(&self, _root: &Path, analysis_id: &str) -> Option<SmokeScript> {
        self.smoke_log_script(analysis_id)
    }

    /// Build bridge command args for an allowlisted analysis.
    fn build_bridge_args(
        &self,
        analysis: &AnalysisDefinition,
        workspace_root: &str,
        workers: u32,
        resume_abs: Option<&str>,
    ) -> Vec<String>;

    /// Root-aware bridge args builder.
    fn build_bridge_args_for_root(
        &self,
        analysis: &AnalysisDefinition,
        root: &Path,
        workers: u32,
        resume_abs: Option<&str>,
    ) -> Vec<String> {
        self.build_bridge_args(analysis, &root.display().to_string(), workers, resume_abs)
    }

    /// Helper to link historical runs back to hypotheses cleanly.
    fn seed_artifact_links(&self, _workspace_id: &str, _runs: &[RunRecord]) -> Vec<EvidenceLink> {
        Vec::new()
    }
}

pub struct AdapterRegistry {
    adapters: Vec<Box<dyn StudyAdapter>>,
}

impl Default for AdapterRegistry {
    fn default() -> Self {
        Self::new()
    }
}

impl AdapterRegistry {
    pub fn new() -> Self {
        Self {
            adapters: vec![
                Box::new(garden::GardenAdapter),
                Box::new(eduwell::EduWellAdapter),
                Box::new(generic::GenericStudyAdapter),
            ],
        }
    }

    /// A folder prepared with an earlier version can name an adapter `thesis_…` that is no longer part of
    /// the app. It opens with the general one, which reads the study from `study_config.json`.
    pub fn is_retired(adapter_id: &str) -> bool {
        adapter_id.starts_with("thesis_")
    }

    pub fn get(&self, adapter_id: &str) -> Option<&dyn StudyAdapter> {
        let adapter_id = if Self::is_retired(adapter_id) {
            generic::GenericStudyAdapter.adapter_id()
        } else {
            adapter_id
        };
        self.adapters
            .iter()
            .find(|a| a.adapter_id() == adapter_id)
            .map(|b| b.as_ref())
    }

    pub fn list_meta(&self) -> Vec<(String, String, String, Vec<String>)> {
        self.adapters
            .iter()
            .map(|a| {
                (
                    a.adapter_id().to_string(),
                    a.adapter_version().to_string(),
                    a.display_name().to_string(),
                    a.analyses().into_iter().map(|d| d.id).collect(),
                )
            })
            .collect()
    }
}
