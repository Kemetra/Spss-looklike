mod closing;
mod demo;
mod getting_r;
mod saved;
mod start;

use std::sync::Arc;
use tauri::{Manager, State};
use thesis_studio_ai::{Assistant, Connection, Preview, Provider, Reply, Task};
use thesis_studio_core::answer_sheet::{Sheet as AnswerSheet, SheetCheck};
use thesis_studio_core::data_analysis::{DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::data_check::DataCheck;
use thesis_studio_core::dataset::DatasetSummary;
use thesis_studio_core::evidence_pack::{self, PackFile};
use thesis_studio_core::export_docs::SimpleDoc;
use thesis_studio_core::export_pptx::Deck;
use thesis_studio_core::file_now::{FileNow, KnownFile};
use thesis_studio_core::look::Look;
use thesis_studio_core::measurements::{Combined, Combining, Written as CombinedFile};
use thesis_studio_core::models::*;
use thesis_studio_core::number_checks::NumberCheckResult;
use thesis_studio_core::one_window;
use thesis_studio_core::planning::{PlanResult, RehearsalPlan, SamplePlan, Saved};
use thesis_studio_core::prepare::Preparation;
use thesis_studio_core::r_code::{RCode, RCodeRequest};
use thesis_studio_core::r_commands::{Command as RCommand, CommandForm};
use thesis_studio_core::r_jobs::{JobView, Library, LibraryAction};
use thesis_studio_core::responses::{Added, Addition, Followed, Look as ResponsesLook, Progress};
use thesis_studio_core::spss_file::SpssSaved;
use thesis_studio_core::spss_trial::{TrialFile, TrialResult};
use thesis_studio_core::spv_file::SpssOutput;
use thesis_studio_core::study_pack::{self, DataFile, Found, Sought, Unpacked};
use thesis_studio_core::table_file::{DatasetLook, Reading};
use thesis_studio_core::themes::WrittenAnswers;
use thesis_studio_core::versions::{FileVersion, VersionChanges};
use thesis_studio_core::AppService;
use thesis_studio_link::{Answer, Call, Link};

pub struct AppState {
    pub service: Arc<AppService>,
}

/// The window that was just closed may still be writing.
const TIME_TO_CLOSE: std::time::Duration = std::time::Duration::from_secs(4);

// `async` runs a command off the window's own thread. Without it, one slow command freezes the whole app.

#[tauri::command(async)]
fn list_workspaces(state: State<'_, AppState>) -> Result<Vec<Workspace>, String> {
    state.service.list_workspaces().map_err(Into::into)
}

#[tauri::command(async)]
fn register_workspace(
    state: State<'_, AppState>,
    root_path: String,
) -> Result<WorkspaceOverview, String> {
    state
        .service
        .register_workspace(&root_path)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn get_workspace_overview(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<WorkspaceOverview, String> {
    state
        .service
        .get_workspace_overview(&workspace_id)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn get_runtime_snapshot(state: State<'_, AppState>, adapter_id: Option<String>) -> RuntimeSnapshot {
    state.service.get_runtime_snapshot(adapter_id.as_deref())
}

#[tauri::command(async)]
fn set_rscript_path(
    state: State<'_, AppState>,
    path: Option<String>,
) -> Result<RuntimeSnapshot, String> {
    state.service.set_rscript_path(path).map_err(Into::into)
}

#[tauri::command(async)]
fn list_adapters(state: State<'_, AppState>) -> Vec<serde_json::Value> {
    state.service.list_adapters()
}

#[tauri::command(async)]
fn get_active_run(state: State<'_, AppState>) -> Result<Option<RunRecord>, String> {
    state.service.active_run().map_err(Into::into)
}

#[tauri::command(async)]
fn preview_command(
    state: State<'_, AppState>,
    workspace_id: String,
    analysis_id: String,
    workers: u32,
    resume_from: Option<String>,
) -> Result<CommandPreview, String> {
    state
        .service
        .preview_command(&workspace_id, &analysis_id, workers, resume_from.as_deref())
        .map_err(Into::into)
}

#[tauri::command(async)]
fn launch_run(state: State<'_, AppState>, request: RunRequest) -> Result<RunRecord, String> {
    state.service.launch_run(request).map_err(Into::into)
}

#[tauri::command(async)]
fn get_run_logs(state: State<'_, AppState>, run_id: String) -> Result<LogSnapshot, String> {
    state.service.get_run_logs(&run_id).map_err(Into::into)
}

#[tauri::command(async)]
fn cancel_run(
    state: State<'_, AppState>,
    run_id: String,
    confirmed: bool,
) -> Result<RunRecord, String> {
    state
        .service
        .cancel_run(&run_id, confirmed)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn read_artifact_table(
    state: State<'_, AppState>,
    artifact_id: String,
    include_restricted: bool,
) -> Result<ParsedTable, String> {
    state
        .service
        .read_artifact_table(&artifact_id, include_restricted)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn get_lineage(
    state: State<'_, AppState>,
    workspace_id: String,
    root_type: String,
    root_id: String,
) -> Result<LineageTrace, String> {
    state
        .service
        .get_lineage(&workspace_id, &root_type, &root_id)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn add_plan_revision(
    state: State<'_, AppState>,
    workspace_id: String,
    version_label: String,
    title: String,
    notes: String,
) -> Result<ResearchPlanRevision, String> {
    state
        .service
        .add_plan_revision(&workspace_id, &version_label, &title, &notes)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn add_manual_evidence_link(
    state: State<'_, AppState>,
    workspace_id: String,
    source_type: String,
    source_id: String,
    target_type: String,
    target_id: String,
    rationale: String,
) -> Result<EvidenceLink, String> {
    state
        .service
        .add_manual_evidence_link(
            &workspace_id,
            &source_type,
            &source_id,
            &target_type,
            &target_id,
            &rationale,
        )
        .map_err(Into::into)
}

#[tauri::command(async)]
fn diff_passports(
    state: State<'_, AppState>,
    workspace_id: String,
    left_id: String,
    right_id: String,
) -> Result<PassportDiff, String> {
    state
        .service
        .diff_passports(&workspace_id, &left_id, &right_id)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn run_comparison(
    state: State<'_, AppState>,
    spec: ComparisonSpec,
) -> Result<ComparisonResult, String> {
    state.service.run_comparison(spec).map_err(Into::into)
}

#[tauri::command(async)]
fn add_annotation(
    state: State<'_, AppState>,
    workspace_id: String,
    target_type: String,
    target_id: String,
    author_label: String,
    body: String,
) -> Result<HumanAnnotation, String> {
    state
        .service
        .add_annotation(
            &workspace_id,
            &target_type,
            &target_id,
            &author_label,
            &body,
        )
        .map_err(Into::into)
}

#[tauri::command(async)]
fn generate_report(
    state: State<'_, AppState>,
    workspace_id: String,
    report_state: String,
) -> Result<ReportDocument, String> {
    state
        .service
        .generate_report(&workspace_id, &report_state)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn export_report_to_path(
    state: State<'_, AppState>,
    workspace_id: String,
    dest_dir: String,
) -> Result<serde_json::Value, String> {
    state
        .service
        .export_report_to_path(&workspace_id, &dest_dir)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn export_archive(
    state: State<'_, AppState>,
    workspace_id: String,
    dest_zip: String,
    include_sensitive_private: bool,
    warning_acknowledged: bool,
) -> Result<ExportManifest, String> {
    state
        .service
        .export_archive(
            &workspace_id,
            &dest_zip,
            include_sensitive_private,
            warning_acknowledged,
        )
        .map_err(Into::into)
}

#[tauri::command(async)]
fn import_archive(
    state: State<'_, AppState>,
    zip_path: String,
    target_dir: String,
) -> Result<ArchiveImportResult, String> {
    state
        .service
        .import_archive(&zip_path, &target_dir)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn get_host_telemetry(state: State<'_, AppState>) -> HostTelemetry {
    state.service.get_host_telemetry()
}

#[tauri::command(async)]
fn list_demo_fixtures(app: tauri::AppHandle) -> Vec<serde_json::Value> {
    let (Ok(resources), Ok(app_data)) = (app.path().resource_dir(), app.path().app_data_dir())
    else {
        return vec![];
    };
    match demo::ensure_demo_copy(
        &resources.join("demo").join("garden_fictional"),
        &app_data.join("demo").join("garden_fictional"),
    ) {
        Ok(path) => vec![serde_json::json!({
            "label": "Demo: Home Gardening",
            "path": path.to_string_lossy(),
        })],
        Err(_) => vec![],
    }
}

#[tauri::command(async)]
fn export_academic_bundle(
    state: State<'_, AppState>,
    workspace_id: String,
    dest_dir: String,
    locale: String,
    report_state: String,
) -> Result<AcademicExportResult, String> {
    state
        .service
        .export_academic_bundle(&workspace_id, &dest_dir, &locale, &report_state)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn preview_printable_html(
    state: State<'_, AppState>,
    workspace_id: String,
    locale: String,
    report_state: String,
) -> Result<String, String> {
    state
        .service
        .preview_printable_html(&workspace_id, &locale, &report_state)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn scan_directory_for_onboarding(
    state: State<'_, AppState>,
    root_path: String,
) -> Result<OnboardingScanResult, String> {
    state
        .service
        .scan_directory_for_onboarding(&root_path)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn generate_study_manifest(
    state: State<'_, AppState>,
    request: ManifestGenerationRequest,
) -> Result<ManifestGenerationResult, String> {
    state
        .service
        .generate_study_manifest(request)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn audit_workspace_environment(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<EnvironmentAuditReport, String> {
    state
        .service
        .audit_workspace_environment(&workspace_id)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn get_lineage_graph(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<LineageGraph, String> {
    state
        .service
        .get_lineage_graph(&workspace_id)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn search_workspace_evidence(
    state: State<'_, AppState>,
    workspace_id: String,
    query: String,
    entity_filter: Option<String>,
    status_filter: Option<String>,
) -> Result<Vec<SearchHit>, String> {
    state
        .service
        .search_workspace_evidence(
            &workspace_id,
            &query,
            entity_filter.as_deref(),
            status_filter.as_deref(),
        )
        .map_err(Into::into)
}

// Runs off the main thread: a local LLM can take minutes, which would freeze the window.
#[tauri::command(async)]
fn generate_advisory_explanation(
    state: State<'_, AppState>,
    request: ExplainerRequest,
) -> Result<AdvisoryExplanation, String> {
    state
        .service
        .generate_advisory_explanation(request)
        .map_err(Into::into)
}

// The three commands below read files and wait for R, so they also stay off the main thread.
#[tauri::command(async)]
fn open_dataset(
    state: State<'_, AppState>,
    path: String,
    sheet: Option<String>,
    encoding: Option<String>,
    reading: Option<Reading>,
) -> Result<DatasetSummary, String> {
    state
        .service
        .open_dataset(&path, sheet.as_deref(), encoding.as_deref(), reading)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn save_answer_sheet(
    state: State<'_, AppState>,
    dest_path: String,
    sheet: AnswerSheet,
) -> Result<(), String> {
    state
        .service
        .save_answer_sheet(&dest_path, &sheet)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn open_dictionary(state: State<'_, AppState>, path: String) -> Result<serde_json::Value, String> {
    state.service.open_dictionary(&path).map_err(Into::into)
}

#[tauri::command(async)]
fn check_answer_sheet(
    state: State<'_, AppState>,
    path: String,
    sheet: Option<String>,
    dictionary: serde_json::Value,
) -> Result<SheetCheck, String> {
    state
        .service
        .check_answer_sheet(&path, sheet.as_deref(), &dictionary)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn preview_dataset(
    state: State<'_, AppState>,
    path: String,
    sheet: Option<String>,
    encoding: Option<String>,
    reading: Option<Reading>,
) -> Result<DatasetLook, String> {
    state
        .service
        .preview_dataset(&path, sheet.as_deref(), encoding.as_deref(), reading)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn open_previewed_dataset(
    state: State<'_, AppState>,
    token: String,
) -> Result<DatasetSummary, String> {
    state
        .service
        .open_previewed_dataset(&token)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn open_repeat_dataset(
    state: State<'_, AppState>,
    path: Option<String>,
    sheet: Option<String>,
    encoding: Option<String>,
    reading: Option<Reading>,
    locale: String,
) -> Result<DatasetSummary, String> {
    state
        .service
        .open_repeat_dataset(
            path.as_deref(),
            sheet.as_deref(),
            encoding.as_deref(),
            reading,
            &locale,
        )
        .map_err(Into::into)
}

#[tauri::command(async)]
fn files_now(state: State<'_, AppState>, files: Vec<KnownFile>) -> Vec<Option<FileNow>> {
    state.service.files_now(&files)
}

#[tauri::command(async)]
fn open_sample_dataset(
    state: State<'_, AppState>,
    reading: Option<Reading>,
    locale: String,
) -> Result<DatasetSummary, String> {
    state
        .service
        .open_sample_dataset(reading, &locale)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn prepare_dataset(
    state: State<'_, AppState>,
    token: String,
    preparation: Preparation,
) -> Result<DatasetSummary, String> {
    state
        .service
        .prepare_dataset(&token, &preparation)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn try_preparation(
    state: State<'_, AppState>,
    token: String,
    preparation: Preparation,
) -> Result<DatasetSummary, String> {
    state
        .service
        .try_preparation(&token, &preparation)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn item_directions(
    state: State<'_, AppState>,
    token: String,
    preparation: Preparation,
) -> Result<std::collections::BTreeMap<String, Vec<String>>, String> {
    state
        .service
        .item_directions(&token, &preparation)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn written_answers(
    state: State<'_, AppState>,
    token: String,
    column: String,
) -> Result<WrittenAnswers, String> {
    state
        .service
        .written_answers(&token, &column)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn look_at_columns(
    state: State<'_, AppState>,
    token: String,
    columns: Vec<String>,
) -> Result<thesis_studio_core::column_look::ColumnsLook, String> {
    state
        .service
        .look_at_columns(&token, &columns)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn check_dataset(state: State<'_, AppState>, token: String) -> Result<DataCheck, String> {
    state.service.check_dataset(&token).map_err(Into::into)
}

#[tauri::command(async)]
fn save_analysis_session(
    state: State<'_, AppState>,
    session: Option<serde_json::Value>,
) -> Result<(), String> {
    state
        .service
        .save_analysis_session(session.as_ref())
        .map_err(Into::into)
}

#[tauri::command(async)]
fn load_analysis_session(state: State<'_, AppState>) -> Result<Option<serde_json::Value>, String> {
    state.service.load_analysis_session().map_err(Into::into)
}

#[tauri::command(async)]
fn save_outputs_draft(state: State<'_, AppState>, draft: serde_json::Value) -> Result<(), String> {
    state.service.save_outputs_draft(&draft).map_err(Into::into)
}

#[tauri::command(async)]
fn load_outputs_draft(state: State<'_, AppState>) -> Result<Option<serde_json::Value>, String> {
    state.service.load_outputs_draft().map_err(Into::into)
}

#[tauri::command(async)]
fn save_analysis_history(
    state: State<'_, AppState>,
    steps: serde_json::Value,
) -> Result<(), String> {
    state
        .service
        .save_analysis_history(&steps)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn load_analysis_history(state: State<'_, AppState>) -> Result<Option<serde_json::Value>, String> {
    state.service.load_analysis_history().map_err(Into::into)
}

#[tauri::command(async)]
fn save_output_file(
    state: State<'_, AppState>,
    path: String,
    doc: serde_json::Value,
    replaces: Option<String>,
) -> Result<(), String> {
    state
        .service
        .save_output_file(&path, &doc, replaces.as_deref())
        .map_err(Into::into)
}

#[tauri::command(async)]
fn free_path(state: State<'_, AppState>, path: String, ending: String) -> Result<String, String> {
    state.service.free_path(&path, &ending).map_err(Into::into)
}

#[tauri::command(async)]
fn open_output_file(state: State<'_, AppState>, path: String) -> Result<serde_json::Value, String> {
    state.service.open_output_file(&path).map_err(Into::into)
}

#[tauri::command(async)]
fn read_thesis(
    state: State<'_, AppState>,
    path: String,
) -> Result<thesis_studio_core::thesis_file::ThesisFile, String> {
    state.service.read_thesis(&path).map_err(Into::into)
}

#[tauri::command(async)]
fn read_plan(
    state: State<'_, AppState>,
    path: String,
) -> Result<thesis_studio_core::plan_file::PlanFile, String> {
    state.service.read_plan(&path).map_err(Into::into)
}

#[tauri::command(async)]
fn read_comments(
    state: State<'_, AppState>,
    path: String,
) -> Result<thesis_studio_core::comments_file::CommentsFile, String> {
    state.service.read_comments(&path).map_err(Into::into)
}

#[tauri::command(async)]
fn write_thesis_copy(
    state: State<'_, AppState>,
    path: String,
    dest: String,
    sha256: String,
    edits: Vec<thesis_studio_core::thesis_file::ThesisEdit>,
) -> Result<(), String> {
    state
        .service
        .write_thesis_copy(&path, &dest, &sha256, &edits)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn run_number_check(state: State<'_, AppState>, id: String) -> Result<NumberCheckResult, String> {
    state.service.run_number_check(&id).map_err(Into::into)
}

#[tauri::command(async)]
fn save_trial_commands(state: State<'_, AppState>, dest: String) -> Result<(), String> {
    state.service.save_trial_commands(&dest).map_err(Into::into)
}

#[tauri::command(async)]
fn open_trial_output(state: State<'_, AppState>, path: String) -> Result<TrialFile, String> {
    state.service.open_trial_output(&path).map_err(Into::into)
}

#[tauri::command(async)]
fn compare_with_spss(
    state: State<'_, AppState>,
    path: String,
    id: String,
) -> Result<TrialResult, String> {
    state
        .service
        .compare_with_spss(&path, &id)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn read_spss_output(state: State<'_, AppState>, path: String) -> Result<SpssOutput, String> {
    state.service.read_spss_output(&path).map_err(Into::into)
}

#[tauri::command(async)]
fn save_plan(
    state: State<'_, AppState>,
    kind: Saved,
    plan: serde_json::Value,
) -> Result<(), String> {
    state.service.save_plan(kind, &plan).map_err(Into::into)
}

#[tauri::command(async)]
fn load_plan(state: State<'_, AppState>, kind: Saved) -> Result<Option<serde_json::Value>, String> {
    state.service.load_plan(kind).map_err(Into::into)
}

#[tauri::command(async)]
fn plan_sample_size(
    state: State<'_, AppState>,
    plan: SamplePlan,
    run: Option<String>,
) -> Result<PlanResult, String> {
    state
        .service
        .stoppable(run.as_deref(), |s| s.plan_sample_size(&plan))
        .map_err(Into::into)
}

#[tauri::command(async)]
fn rehearse_study(
    state: State<'_, AppState>,
    plan: RehearsalPlan,
    run: Option<String>,
) -> Result<PlanResult, String> {
    state
        .service
        .stoppable(run.as_deref(), |s| s.rehearse_study(&plan))
        .map_err(Into::into)
}

#[tauri::command(async)]
fn groups_apart(
    state: State<'_, AppState>,
    request: DataAnalysisRequest,
    column: String,
) -> Result<Vec<thesis_studio_core::apart::GroupApart>, String> {
    state
        .service
        .groups_apart(&request, &column)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn run_data_analysis(
    state: State<'_, AppState>,
    request: DataAnalysisRequest,
    run: Option<String>,
) -> Result<DataAnalysisResult, String> {
    state
        .service
        .stoppable(run.as_deref(), |s| s.run_data_analysis(&request))
        .map_err(Into::into)
}

#[tauri::command(async)]
fn analyse_published(
    state: State<'_, AppState>,
    request: thesis_studio_core::published::PublishedRequest,
    run: Option<String>,
) -> Result<DataAnalysisResult, String> {
    state
        .service
        .stoppable(run.as_deref(), |s| s.analyse_published(&request))
        .map_err(Into::into)
}

/// Not `async`: a calculation keeps a thread of the pool busy until it ends, and the stop must not wait for one.
#[tauri::command]
fn stop_analysis(state: State<'_, AppState>, run: String) {
    state.service.stop_analysis(&run);
}

/// Not `async` either, for the same reason.
#[tauri::command]
fn analysis_progress(state: State<'_, AppState>, run: String) -> Option<(u32, u32)> {
    state.service.analysis_progress(&run)
}

// The person's own scripts and R libraries. A job runs on its own thread; the screen asks for its state.
#[tauri::command(async)]
fn start_script(
    state: State<'_, AppState>,
    code: String,
    token: Option<String>,
) -> Result<(), String> {
    state
        .service
        .start_script(code, token.as_deref())
        .map_err(Into::into)
}

#[tauri::command(async)]
fn start_library_job(
    state: State<'_, AppState>,
    action: LibraryAction,
    names: Vec<String>,
) -> Result<(), String> {
    state
        .service
        .start_library_job(action, names)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn get_r_job(state: State<'_, AppState>) -> Option<JobView> {
    state.service.r_job()
}

#[tauri::command(async)]
fn stop_r_job(state: State<'_, AppState>) {
    state.service.stop_r_job();
}

#[tauri::command(async)]
fn save_script_file(
    state: State<'_, AppState>,
    name: String,
    dest_path: String,
) -> Result<(), String> {
    state
        .service
        .save_script_file(&name, &dest_path)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn save_picture(state: State<'_, AppState>, dest_path: String, data: String) -> Result<(), String> {
    state
        .service
        .save_picture(&dest_path, &data)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn list_libraries(state: State<'_, AppState>) -> Result<Vec<Library>, String> {
    state.service.list_libraries().map_err(Into::into)
}

#[tauri::command(async)]
fn list_commands(state: State<'_, AppState>) -> Result<Vec<RCommand>, String> {
    state.service.list_commands().map_err(Into::into)
}

#[tauri::command(async)]
fn command_forms(
    state: State<'_, AppState>,
    library: String,
    name: String,
) -> Result<Vec<CommandForm>, String> {
    state
        .service
        .command_forms(&library, &name)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn read_script_file(state: State<'_, AppState>, path: String) -> Result<String, String> {
    state.service.read_script_file(&path).map_err(Into::into)
}

#[tauri::command(async)]
fn write_script_file(state: State<'_, AppState>, path: String, code: String) -> Result<(), String> {
    state
        .service
        .write_script_file(&path, &code)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn r_code(state: State<'_, AppState>, ask: RCodeRequest) -> Result<RCode, String> {
    state.service.r_code(&ask).map_err(Into::into)
}

#[tauri::command(async)]
fn save_r_code(
    state: State<'_, AppState>,
    ask: RCodeRequest,
    dest_path: String,
) -> Result<String, String> {
    state
        .service
        .save_r_code(&ask, &dest_path)
        .map_err(Into::into)
}

/// A pack of evidence: the files that the page made, with their checksums, in one ZIP.
#[tauri::command(async)]
fn save_evidence_pack(
    dest_path: String,
    files: Vec<PackFile>,
    locale: String,
) -> Result<(), String> {
    evidence_pack::save(std::path::Path::new(&dest_path), &files, &locale).map_err(Into::into)
}

/// Where the data files of a thesis are: in their places, or in the folder `beside`.
#[tauri::command(async)]
fn find_study_files(
    state: State<'_, AppState>,
    files: Vec<Sought>,
    beside: Option<String>,
) -> Vec<Found> {
    let beside = beside.as_deref().map(std::path::Path::new);
    state.service.find_study_files(&files, beside)
}

/// The whole study in one file, for another computer.
#[tauri::command(async)]
fn save_study_pack(
    writing: State<'_, closing::Writing>,
    dest_path: String,
    name: String,
    doc: serde_json::Value,
    files: Vec<DataFile>,
    about: serde_json::Map<String, serde_json::Value>,
) -> Result<(), String> {
    let dest = std::path::Path::new(&dest_path);
    writing.during(|| study_pack::save(dest, &name, doc, &files, about).map_err(Into::into))
}

#[tauri::command(async)]
fn open_study_pack(
    writing: State<'_, closing::Writing>,
    path: String,
    into: String,
) -> Result<Unpacked, String> {
    use std::path::Path;
    writing.during(|| study_pack::open(Path::new(&path), Path::new(&into)).map_err(Into::into))
}

#[tauri::command(async)]
fn save_dataset(
    state: State<'_, AppState>,
    token: String,
    dest_path: String,
) -> Result<SpssSaved, String> {
    state
        .service
        .save_dataset(&token, &dest_path)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn export_reports(
    state: State<'_, AppState>,
    dest_path: String,
    docs: Vec<SimpleDoc>,
    look: Look,
) -> Result<(), String> {
    state
        .service
        .export_reports(&dest_path, &docs, &look)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn count_pages(
    state: State<'_, AppState>,
    docs: Vec<SimpleDoc>,
    look: Look,
) -> Result<usize, String> {
    state.service.count_pages(&docs, &look).map_err(Into::into)
}

#[tauri::command(async)]
fn export_slides(state: State<'_, AppState>, dest_path: String, deck: Deck) -> Result<(), String> {
    state
        .service
        .export_slides(&dest_path, &deck)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn responses_progress(
    state: State<'_, AppState>,
    path: String,
    group: Option<String>,
) -> Result<Progress, String> {
    state
        .service
        .responses_progress(&path, group.as_deref())
        .map_err(Into::into)
}

#[tauri::command(async)]
fn responses_coverage(
    state: State<'_, AppState>,
    path: String,
    frame: thesis_studio_core::coverage::Frame,
) -> Result<thesis_studio_core::coverage::Coverage, String> {
    state
        .service
        .responses_coverage(&path, &frame)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn preview_responses(state: State<'_, AppState>, addition: Addition) -> Result<Added, String> {
    state
        .service
        .preview_responses(&addition)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn add_responses(
    state: State<'_, AppState>,
    addition: Addition,
    seen: ResponsesLook,
) -> Result<Followed, String> {
    state
        .service
        .add_responses(&addition, &seen)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn compare_versions(
    state: State<'_, AppState>,
    old: FileVersion,
    new: FileVersion,
    by: Option<String>,
    locale: String,
) -> Result<VersionChanges, String> {
    state
        .service
        .compare_versions(&old, &new, by.as_deref(), &locale)
        .map_err(Into::into)
}

#[tauri::command(async)]
fn preview_measurements(state: State<'_, AppState>, how: Combining) -> Result<Combined, String> {
    state.service.preview_measurements(&how).map_err(Into::into)
}

#[tauri::command(async)]
fn combine_measurements(
    state: State<'_, AppState>,
    how: Combining,
    dest: String,
    seen: Vec<String>,
) -> Result<CombinedFile, String> {
    state
        .service
        .combine_measurements(&how, &dest, &seen)
        .map_err(Into::into)
}

// The optional AI assistant. It has its own state and never touches `AppService`.
#[tauri::command(async)]
fn ai_has_key(ai: State<'_, Assistant>, provider: Provider) -> Result<bool, String> {
    ai.keys.exists(provider).map_err(Into::into)
}

#[tauri::command(async)]
fn ai_save_key(ai: State<'_, Assistant>, provider: Provider, key: String) -> Result<(), String> {
    ai.keys.save(provider, &key).map_err(Into::into)
}

#[tauri::command(async)]
fn ai_delete_key(ai: State<'_, Assistant>, provider: Provider) -> Result<(), String> {
    ai.keys.delete(provider).map_err(Into::into)
}

#[tauri::command(async)]
fn ai_models(ai: State<'_, Assistant>, connection: Connection) -> Result<Vec<String>, String> {
    ai.models(&connection).map_err(Into::into)
}

#[tauri::command]
fn ai_preview(task: Task) -> Result<Preview, String> {
    task.preview().map_err(Into::into)
}

#[tauri::command(async)]
fn ai_ask(ai: State<'_, Assistant>, connection: Connection, task: Task) -> Result<Reply, String> {
    ai.ask(&connection, &task).map_err(Into::into)
}

// The way for an assistant app on this computer, such as Claude. The page answers its questions.
#[tauri::command(async)]
fn link_start(link: State<'_, Link>) -> Result<(), String> {
    link.start().map_err(Into::into)
}

#[tauri::command(async)]
fn link_stop(link: State<'_, Link>) {
    link.stop();
}

#[tauri::command(async)]
fn link_take(link: State<'_, Link>) -> Vec<Call> {
    link.take()
}

#[tauri::command]
fn link_answer(link: State<'_, Link>, id: u64, answer: Answer) {
    link.answer(id, answer);
}

#[tauri::command(async)]
fn link_server(link: State<'_, Link>) -> Result<thesis_studio_link::Start, String> {
    link.server().map_err(Into::into)
}

#[tauri::command(async)]
fn link_extension(link: State<'_, Link>, dest: String) -> Result<(), String> {
    let dest = std::path::Path::new(&dest);
    link.save_extension(dest).map_err(String::from)?;
    thesis_studio_core::output_file::remember(dest);
    Ok(())
}

fn app_data(app: &tauri::App) -> std::path::PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("thesis-studio"))
}

pub use getting_r::asked_by_installer as get_r_for_installer;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if !start::window_can_open() {
        return;
    }
    thesis_studio_core::runner::no_system_messages();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data = app_data(app);
            let db_path = app_data.join("thesis_studio_metadata.sqlite");
            let bridge = app.path().resource_dir().ok().map(|d| {
                d.join("resources")
                    .join("r_bridge")
                    .join("invoke_approved.R")
            });
            let mut service = match AppService::open(&db_path, bridge) {
                Ok(service) => service,
                // An error returned from here would close the app without a word.
                Err(e) => {
                    start::could_not_start(&e.to_string());
                    std::process::exit(1);
                }
            };
            if let Some(damaged) = service.damaged_store() {
                start::started_without(&damaged.place, damaged.partly);
            }
            // Libraries are large, so they stay out of the folder that Windows may copy between computers.
            if let Ok(local) = app.path().app_local_data_dir() {
                service.set_library_root(local.join("r-library"));
            }
            // The Windows installer brings R and the most used libraries (scripts/r_runtime.py).
            if let Ok(resources) = app.path().resource_dir() {
                service.set_own_r(resources.join("r-runtime"));
            }
            let service = Arc::new(service);
            // Ask R early, so the first study opens without waiting for it.
            let early = service.clone();
            std::thread::spawn(move || early.get_runtime_snapshot(None));
            app.manage(AppState { service });
            app.manage(Assistant::default());
            app.manage(Link::new(&app_data));
            app.manage(closing::Closing::default());
            app.manage(closing::Writing::default());
            app.manage(getting_r::GettingR::default());
            Ok(())
        })
        .on_window_event(closing::watch)
        .invoke_handler(tauri::generate_handler![
            list_workspaces,
            register_workspace,
            get_workspace_overview,
            get_runtime_snapshot,
            set_rscript_path,
            start::open_r_download,
            getting_r::start_get_r,
            getting_r::get_r_progress,
            getting_r::stop_get_r,
            closing::finish_closing,
            list_adapters,
            get_active_run,
            preview_command,
            launch_run,
            get_run_logs,
            cancel_run,
            read_artifact_table,
            get_lineage,
            add_plan_revision,
            add_manual_evidence_link,
            diff_passports,
            run_comparison,
            add_annotation,
            generate_report,
            export_report_to_path,
            export_archive,
            import_archive,
            get_host_telemetry,
            list_demo_fixtures,
            export_academic_bundle,
            preview_printable_html,
            scan_directory_for_onboarding,
            generate_study_manifest,
            audit_workspace_environment,
            get_lineage_graph,
            search_workspace_evidence,
            generate_advisory_explanation,
            open_dataset,
            preview_dataset,
            open_previewed_dataset,
            open_repeat_dataset,
            files_now,
            open_sample_dataset,
            prepare_dataset,
            try_preparation,
            item_directions,
            written_answers,
            look_at_columns,
            check_dataset,
            save_analysis_session,
            load_analysis_session,
            save_outputs_draft,
            load_outputs_draft,
            save_analysis_history,
            load_analysis_history,
            save_output_file,
            open_output_file,
            free_path,
            saved::open_saved,
            saved::show_saved,
            read_thesis,
            read_plan,
            read_comments,
            write_thesis_copy,
            run_number_check,
            save_trial_commands,
            open_trial_output,
            compare_with_spss,
            read_spss_output,
            save_answer_sheet,
            open_dictionary,
            check_answer_sheet,
            save_plan,
            load_plan,
            plan_sample_size,
            rehearse_study,
            run_data_analysis,
            groups_apart,
            analyse_published,
            stop_analysis,
            analysis_progress,
            start_script,
            start_library_job,
            get_r_job,
            stop_r_job,
            save_script_file,
            save_picture,
            list_libraries,
            list_commands,
            command_forms,
            read_script_file,
            write_script_file,
            r_code,
            save_r_code,
            save_evidence_pack,
            find_study_files,
            save_study_pack,
            open_study_pack,
            export_reports,
            count_pages,
            export_slides,
            compare_versions,
            responses_progress,
            responses_coverage,
            preview_responses,
            add_responses,
            preview_measurements,
            combine_measurements,
            save_dataset,
            ai_has_key,
            ai_save_key,
            ai_delete_key,
            ai_models,
            ai_preview,
            ai_ask,
            link_start,
            link_stop,
            link_take,
            link_answer,
            link_extension,
            link_server,
        ])
        .build(tauri::generate_context!());
    let app = match app {
        Ok(app) => app,
        Err(e) => return start::could_not_start(&e.to_string()),
    };
    // Held until the app ends. Where the disk cannot tell whether another window is open, the app opens as before.
    let held = one_window::hold(&app_data(&app), TIME_TO_CLOSE);
    if let Ok(None) = held {
        return start::already_open();
    }
    app.run(|_, _| {});
}
