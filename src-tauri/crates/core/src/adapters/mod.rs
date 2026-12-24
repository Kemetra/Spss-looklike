use crate::models::{
    AnalysisDefinition, ApprovalEvidence, ConstructDefinition, EvidenceLink, ResearchHypothesis,
    ResearchPlanRevision, RunRecord,
};
use std::collections::BTreeMap;
use std::path::Path;

pub mod eduwell;
pub mod v38;

pub type LogMarkerResult = (Option<String>, Option<(String, String)>, Option<(u32, u32)>);
pub type SmokeScript = (String, Vec<String>, Vec<(String, String)>);

/// Versioned contract for a study-specific adapter.
/// Keeps all study constants (V38, EduWell, future studies) out of the generic core.
pub trait StudyAdapter: Send + Sync {
    fn adapter_id(&self) -> &'static str;
    fn adapter_version(&self) -> &'static str;
    fn display_name(&self) -> &'static str;
    fn required_packages(&self) -> &'static [&'static str];
    fn analyses(&self) -> Vec<AnalysisDefinition>;

    /// Parse read-only external approval flags (e.g. R/config.R) without modifying source files.
    fn read_approvals(&self, workspace_id: &str, root: &Path) -> Vec<ApprovalEvidence>;

    /// Seed descriptive research plan revisions, hypotheses, constructs, and planned links.
    fn seed_knowledge(
        &self,
        workspace_id: &str,
        manifest_sha256: Option<&str>,
    ) -> (
        Vec<ResearchPlanRevision>,
        Vec<ResearchHypothesis>,
        Vec<ConstructDefinition>,
        Vec<EvidenceLink>,
    );

    /// Map historical output directory names into immutable imported RunRecords.
    fn classify_historical_output(
        &self,
        dir_name: &str,
    ) -> Option<(String, crate::models::ScientificStatus, Vec<String>)>;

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

    /// Build bridge command args for an allowlisted analysis.
    fn build_bridge_args(
        &self,
        analysis: &AnalysisDefinition,
        workspace_root: &str,
        workers: u32,
        resume_abs: Option<&str>,
    ) -> Vec<String>;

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
            adapters: vec![Box::new(v38::V38Adapter), Box::new(eduwell::EduWellAdapter)],
        }
    }

    pub fn get(&self, adapter_id: &str) -> Option<&dyn StudyAdapter> {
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
