use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WorkspaceHealth {
    Ready,
    Hold,
    Incomplete,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub id: String,
    pub study_id: String,
    pub title: String,
    pub title_ar: Option<String>,
    pub root_path: String,
    pub adapter_id: String,
    pub adapter_version: String,
    pub synthetic_fixture: bool,
    pub freeze_id: Option<String>,
    pub manifest_sha256: Option<String>,
    pub health: WorkspaceHealth,
    pub fieldwork_window: Option<String>,
    pub expected_counts: BTreeMap<String, i64>,
    pub observed_counts: BTreeMap<String, i64>,
    pub registered_at: String,
    pub last_verified_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileVerificationEntry {
    pub relative_path: String,
    pub expected_sha256: String,
    pub actual_sha256: Option<String>,
    pub status: String, // "match" | "modified" | "missing" | "escape_rejected"
    pub size_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceIntegrityReport {
    pub workspace_id: String,
    pub health: WorkspaceHealth,
    pub checked_at: String,
    pub manifest_sha256: Option<String>,
    pub files: Vec<FileVerificationEntry>,
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostTelemetry {
    pub scope: String, // Always "host_system"
    pub os: String,
    pub arch: String,
    pub physical_cores: usize,
    pub logical_threads: usize,
    pub total_memory_mib: u64,
    pub used_memory_mib: u64,
    pub available_memory_mib: u64,
    pub cpu_usage_percent: f32,
    pub measured_at: String,
    pub memory_pressure: String, // "normal" | "elevated" | "high"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RPackageInfo {
    pub name: String,
    pub version: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RProblem {
    Missing,
    TooOld,
    /// It is there, but it does not start.
    Broken,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeSnapshot {
    pub r_available: bool,
    /// Why R cannot be used, so that the page can say what to do about it.
    #[serde(default)]
    pub r_problem: Option<RProblem>,
    pub rscript_path: Option<String>,
    pub r_version: Option<String>,
    pub blas_info: Option<String>,
    pub lapack_info: Option<String>,
    pub packages: Vec<RPackageInfo>,
    pub missing_required_packages: Vec<String>,
    pub detection_note: String,
    pub measured_at: String,
    pub host: HostTelemetry,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum GateCategory {
    Operational,
    Provenance,
    AcademicApproval,
    TechnicalAdmissibility,
    InterpretationReview,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum GateStatus {
    Pass,
    Blocked,
    ReviewRequired,
    Unknown,
    Disabled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GateCheck {
    pub category: GateCategory,
    pub status: GateStatus,
    pub title: String,
    pub detail: String,
    pub blocking_source: Option<String>,
    pub evidence_timestamp: Option<String>,
    pub next_safe_action: String,
    pub responsible_human: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GateEvaluation {
    pub analysis_id: String,
    pub overall_status: GateStatus,
    pub can_launch: bool,
    pub checks: Vec<GateCheck>,
    pub evaluated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalEvidence {
    pub id: String,
    pub workspace_id: String,
    pub analysis_id: String,
    pub flag_name: String,
    pub recorded_value: String, // "true" | "false" | "absent" | "unknown"
    pub source_origin: String,  // e.g. "R/config.R (read-only)" | "external_record"
    pub reviewer_ref: Option<String>,
    pub recorded_at: Option<String>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisDefinition {
    pub id: String,
    pub adapter_id: String,
    pub stage_code: String,
    pub order_index: u32,
    pub category: String,
    pub title: String,
    pub title_ar: String,
    pub scientific_reference: String,
    pub entrypoint: String,
    pub is_smoke_test: bool,
    pub supports_resume: bool,
    pub disabled_permanent: bool,
    pub disabled_reason: Option<String>,
    pub dependencies: Vec<String>,
    pub required_packages: Vec<String>,
    pub default_workers: u32,
    pub max_workers: u32,
    pub resource_note: String,
    pub expected_artifacts: Vec<String>,
    pub approval_flag: Option<String>,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisCatalogItem {
    pub definition: AnalysisDefinition,
    pub gate: GateEvaluation,
    pub recommended_workers: u32,
    pub scientific_status: ScientificStatus,
    pub latest_run_id: Option<String>,
    pub latest_process_status: Option<ProcessStatus>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ProcessStatus {
    Queued,
    Starting,
    Running,
    FinishedProcess,
    Interrupted,
    Cancelled,
    Error,
    UnknownRecoveryRequired,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ScientificStatus {
    Verified,
    ReviewRequired,
    Inadmissible,
    NotRun,
    Unknown,
    Disabled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandPreview {
    pub analysis_id: String,
    pub runner_mode: String, // "rscript" | "deterministic_smoke_fixture"
    pub executable: String,
    pub args: Vec<String>,
    pub working_dir: String,
    pub workers: u32,
    pub resume_from: Option<String>,
    pub can_launch: bool,
    pub gate: GateEvaluation,
    pub safety_notice: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunRequest {
    pub workspace_id: String,
    pub analysis_id: String,
    pub workers: u32,
    pub resume_from: Option<String>,
    pub purpose: String,
    pub confirmed: bool,
    pub exploratory_ack: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunRecord {
    pub id: String,
    pub workspace_id: String,
    pub analysis_id: String,
    pub adapter_version: String,
    pub origin: String, // "launched" | "imported_historical" | "smoke_fixture"
    pub process_status: ProcessStatus,
    pub scientific_status: ScientificStatus,
    pub runner_mode: String,
    pub workers: u32,
    pub pid: Option<u32>,
    pub process_start_time: Option<u64>,
    pub executable_path: Option<String>,
    pub output_dir_rel: Option<String>,
    pub output_association: String, // "exact" | "ambiguous" | "none" | "historical"
    pub log_path_rel: Option<String>,
    pub exit_code: Option<i32>,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub elapsed_ms: Option<u64>,
    pub purpose: String,
    pub block_progress: BTreeMap<String, String>,
    pub checkpoint_count: Option<u32>,
    pub checkpoint_total: Option<u32>,
    pub status_markers: Vec<String>,
    pub warnings: Vec<String>,
    pub parent_run_id: Option<String>,
    pub resume_from_rel: Option<String>,
    pub cancellation_supported: bool,
    pub cancellation_note: String,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogSnapshot {
    pub run_id: String,
    pub log_path_rel: Option<String>,
    pub lines: Vec<String>,
    pub total_bytes: u64,
    pub truncated: bool,
    pub has_partial_line: bool,
    pub silent_seconds: u64,
    pub status_markers: Vec<String>,
    pub warnings: Vec<String>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ArtifactSensitivity {
    AggregateNonSensitive,
    RestrictedConfidential,
    MetadataOnlyBinary,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Artifact {
    pub id: String,
    pub workspace_id: String,
    pub run_id: Option<String>,
    pub artifact_type: String, // "csv_table" | "log" | "json_manifest" | "rds_attachment" | "document" | "binary_checkpoint"
    pub relative_path: String,
    pub sha256: String,
    pub size_bytes: u64,
    pub sensitivity: ArtifactSensitivity,
    pub parser_status: String, // "parsed" | "metadata_only" | "malformed" | "skipped_oversize" | "restricted_hidden"
    pub parser_note: Option<String>,
    pub row_count: Option<usize>,
    pub schema_kind: Option<String>, // "cfa_fit" | "nested_steps" | "reliability" | "icc" | "coefficients" | "htmt2" | "invariance" | "stage_status" | "generic"
    pub units_hint: Option<String>,
    pub recorded_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedCell {
    pub raw: String,
    pub numeric: Option<f64>,
    pub is_na: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedTable {
    pub artifact_id: String,
    pub relative_path: String,
    pub sha256: String,
    pub schema_kind: String,
    pub sensitivity: ArtifactSensitivity,
    pub headers: Vec<String>,
    pub rows: Vec<Vec<ParsedCell>>,
    pub total_rows: usize,
    pub truncated: bool,
    pub warnings: Vec<String>,
    pub malformed_rows: usize,
    pub source_run_id: Option<String>,
    pub estimator_summary: Option<String>,
    pub sample_n_summary: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResearchPlanRevision {
    pub id: String,
    pub workspace_id: String,
    pub version_label: String,
    pub title: String,
    pub source_ref: String,
    pub source_sha256: Option<String>,
    pub notes: String,
    pub created_at: String,
    pub created_by: String,
    pub supersedes_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResearchHypothesis {
    pub id: String,
    pub workspace_id: String,
    pub plan_revision_id: String,
    pub code: String,
    pub question_code: Option<String>,
    pub statement: String,
    pub statement_ar: Option<String>,
    pub source_ref: String,
    pub constructs: Vec<String>,
    pub status_label: String, // "planned" | "evidence_linked" | "review_required" | "incomplete"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConstructDefinition {
    pub id: String,
    pub workspace_id: String,
    pub code: String,
    pub label: String,
    pub label_ar: Option<String>,
    pub role: String, // "predictor" | "outcome" | "facet" | "control"
    pub scale_note: String,
    pub scoring_ref: String,
    pub item_count: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvidenceLink {
    pub id: String,
    pub workspace_id: String,
    pub source_type: String, // "hypothesis" | "plan_revision" | "analysis" | "run" | "artifact" | "report"
    pub source_id: String,
    pub target_type: String,
    pub target_id: String,
    pub relation: String, // "addressed_by" | "executed_as" | "produced" | "summarized_in" | "linked_manual"
    pub origin: String,   // "adapter_manifest" | "run_orchestrator" | "manual_review"
    pub verification_state: String, // "verified" | "pending_review" | "incomplete" | "missing"
    pub rationale: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineageNode {
    pub entity_type: String,
    pub entity_id: String,
    pub label: String,
    pub sublabel: String,
    pub status: String,
    pub relation: String,
    pub verification_state: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineageTrace {
    pub root_type: String,
    pub root_id: String,
    pub upstream: Vec<LineageNode>,
    pub downstream: Vec<LineageNode>,
    pub missing_links: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReproducibilityPassport {
    pub id: String,
    pub workspace_id: String,
    pub run_id: String,
    pub schema_version: String,
    pub origin: String, // "launched_sealed" | "smoke_sealed" | "imported_historical" | "running_unsealed" | "launch_failed"
    pub adapter_id: String,
    pub adapter_version: String,
    pub analysis_id: String,
    pub r_version: Option<String>,
    pub os_arch: String,
    pub blas_lapack: Option<String>,
    pub relevant_packages: BTreeMap<String, String>,
    pub seed_rng: Option<String>,
    pub command_summary: String,
    pub workers: u32,
    pub source_hashes: BTreeMap<String, String>,
    pub artifact_hashes: BTreeMap<String, String>,
    pub parent_checkpoint: Option<String>,
    pub started_at: String,
    pub sealed_at: Option<String>,
    pub unknown_fields: Vec<String>,
    #[serde(default)]
    pub renv_lock_sha256: Option<String>,
    #[serde(default)]
    pub locked_packages_count: Option<usize>,
    pub passport_sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PassportFieldDiff {
    pub field: String,
    pub left_value: String,
    pub right_value: String,
    pub classification: String, // "same" | "different" | "unknown"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PassportDiff {
    pub left_id: String,
    pub right_id: String,
    pub overall: String, // "same_spec_and_runtime" | "documented_differences" | "unknown_metadata" | "incompatible"
    pub diffs: Vec<PassportFieldDiff>,
    pub caveat: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ComparabilityCategory {
    DirectlyComparable,
    DescriptiveSideBySideDifferentEstimands,
    UnknownOrInsufficientMetadata,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComparisonSpec {
    pub workspace_id: String,
    pub purpose: String,
    pub left_artifact_id: String,
    pub right_artifact_id: String,
    pub declared_tolerance: Option<f64>,
    pub left_se_filter: Option<String>,
    pub right_se_filter: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComparisonRow {
    pub model_id: String,
    pub term_id: String,
    pub term_label: String,
    pub statistic_key: String,
    pub left_raw: Option<String>,
    pub right_raw: Option<String>,
    pub left_numeric: Option<f64>,
    pub right_numeric: Option<f64>,
    pub abs_diff: Option<f64>,
    pub match_status: String, // "within_tolerance" | "out_of_tolerance" | "side_by_side_only" | "missing_left" | "missing_right" | "na_value" | "duplicate_key"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComparisonResult {
    pub id: String,
    pub workspace_id: String,
    pub purpose: String,
    pub category: ComparabilityCategory,
    pub declared_tolerance: Option<f64>,
    pub left_source: String,
    pub right_source: String,
    pub left_sha256: String,
    pub right_sha256: String,
    pub left_meta: BTreeMap<String, String>,
    pub right_meta: BTreeMap<String, String>,
    pub metadata_differences: Vec<String>,
    pub rows: Vec<ComparisonRow>,
    pub limitations: Vec<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportManifest {
    pub schema_version: String,
    pub export_id: String,
    pub workspace_id: String,
    pub study_id: String,
    pub adapter_id: String,
    pub adapter_version: String,
    pub confidentiality: String, // "aggregate_non_sensitive" | "private_owner_selected"
    pub created_at: String,
    pub includes_raw_data: bool,
    pub includes_executable_scripts: bool,
    pub files: BTreeMap<String, String>, // portable relative path -> sha256
    pub omissions: Vec<String>,
    pub source_dependencies: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveImportResult {
    pub workspace_id: Option<String>,
    pub destination_path: String,
    pub files_verified: usize,
    pub manifest: ExportManifest,
    pub warnings: Vec<String>,
    pub source_data_status: String, // "source_data_unavailable"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HumanAnnotation {
    pub id: String,
    pub workspace_id: String,
    pub target_type: String,
    pub target_id: String,
    pub author_label: String,
    pub body: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportDocument {
    pub id: String,
    pub workspace_id: String,
    pub title: String,
    pub state: String, // "draft" | "reviewed" | "exported"
    pub generated_at: String,
    pub markdown: String,
    pub csv_summary: String,
    pub source_artifact_ids: Vec<String>,
    pub source_run_ids: Vec<String>,
    pub hypothesis_ids: Vec<String>,
    pub warnings: Vec<String>,
    pub content_sha256: String,
    pub confidentiality_notice: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceOverview {
    pub workspace: Workspace,
    pub integrity: WorkspaceIntegrityReport,
    pub catalog: Vec<AnalysisCatalogItem>,
    pub runs: Vec<RunRecord>,
    pub artifacts: Vec<Artifact>,
    pub approvals: Vec<ApprovalEvidence>,
    pub plan_revisions: Vec<ResearchPlanRevision>,
    pub hypotheses: Vec<ResearchHypothesis>,
    pub constructs: Vec<ConstructDefinition>,
    pub evidence_links: Vec<EvidenceLink>,
    pub passports: Vec<ReproducibilityPassport>,
    pub comparisons: Vec<ComparisonResult>,
    pub annotations: Vec<HumanAnnotation>,
}

// --- V2.1 Academic Export (DOCX + Printable HTML) ---

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AcademicExportResult {
    pub report: ReportDocument,
    pub markdown_path: String,
    pub csv_path: String,
    pub docx_path: String,
    pub html_path: String,
    pub docx_sha256: String,
    pub html_sha256: String,
    pub locale: String,
    pub included_table_count: usize,
    pub excluded_restricted_count: usize,
}

// --- V2.1 Onboarding & Manifest Wizard ---

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OnboardingCandidateFile {
    pub relative_path: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub category: String, // "r_script" | "document" | "config" | "renv_lock"
    pub recommended: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OnboardingScanResult {
    pub root_path: String,
    pub suggested_adapter_id: String,
    pub has_existing_manifest: bool,
    pub has_study_config: bool,
    pub has_renv_lock: bool,
    pub output_dir_count: usize,
    pub candidate_files: Vec<OnboardingCandidateFile>,
    pub excluded_notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestGenerationRequest {
    pub root_path: String,
    pub study_id: String,
    pub title: String,
    pub title_ar: Option<String>,
    pub adapter_id: String,
    pub freeze_id: Option<String>,
    pub fieldwork_window: Option<String>,
    pub frozen_relative_paths: Vec<String>,
    pub expected_counts: BTreeMap<String, i64>,
    pub overwrite: bool,
    pub create_starter_study_config: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestGenerationResult {
    pub manifest_path: String,
    pub manifest_sha256: String,
    pub study_config_path: Option<String>,
    pub hashed_file_count: usize,
    pub preview_json: String,
}

// --- V2.1 R & renv Environment Doctor ---

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageAuditItem {
    pub name: String,
    pub required_version: Option<String>,
    pub installed_version: Option<String>,
    pub source: String,
    pub status: String, // "match" | "version_mismatch" | "missing"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvironmentAuditReport {
    pub workspace_id: String,
    pub r_available: bool,
    pub r_version_installed: Option<String>,
    pub r_version_locked: Option<String>,
    pub r_version_status: String, // "match" | "mismatch" | "r_not_detected" | "no_lockfile"
    pub renv_lock_path: Option<String>,
    pub renv_lock_sha256: Option<String>,
    pub packages: Vec<PackageAuditItem>,
    pub matched_count: usize,
    pub mismatch_count: usize,
    pub missing_count: usize,
    pub suggested_r_commands: Vec<String>,
    pub safety_notice: String,
    pub audited_at: String,
}

// --- V2.2 Visual Lineage Graph & Global Evidence Search ---

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineageGraphNode {
    pub key: String,
    pub entity_type: String,
    pub entity_id: String,
    pub label: String,
    pub sublabel: String,
    pub status: String,
    pub column: u8, // 0=plan_revision, 1=hypothesis, 2=analysis, 3=run, 4=artifact
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineageGraphEdge {
    pub source_key: String,
    pub target_key: String,
    pub relation: String,
    pub verification_state: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineageGraph {
    pub workspace_id: String,
    pub nodes: Vec<LineageGraphNode>,
    pub edges: Vec<LineageGraphEdge>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub entity_type: String,
    pub entity_id: String,
    pub title: String,
    pub subtitle: String,
    pub status: String,
    pub snippet: String,
    pub nav_section: String,
    pub nav_tab: Option<String>,
}

// --- V3 Advisory AI Explainer (Aggregate-Only, Loopback/Offline) ---

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExplainerRequest {
    pub workspace_id: String,
    pub target_type: String, // "workspace" | "artifact" | "comparison"
    pub target_id: Option<String>,
    pub locale: String, // "en" | "ar"
    pub mode: String,   // "deterministic_offline" | "local_ollama_http"
    pub local_llm_url: Option<String>,
    pub local_llm_model: Option<String>,
    pub opt_in_acknowledged: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExplainerCitation {
    pub entity_type: String,
    pub entity_id: String,
    pub relative_path: Option<String>,
    pub sha256_prefix: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdvisoryExplanation {
    pub id: String,
    pub advisory_only: bool,
    pub mode: String,
    pub locale: String,
    pub target_type: String,
    pub target_label: String,
    pub plain_explanation: String,
    pub academic_draft_paragraph: String,
    pub methodological_caveats: Vec<String>,
    pub citations: Vec<ExplainerCitation>,
    pub privacy_guard_summary: String,
    pub sanitized_prompt: String,
    pub generated_at: String,
}
