use crate::adapters::{AdapterRegistry, StudyAdapter};
use crate::analysis_run::{remove_stale_run_folders, Stops};
use crate::archive;
use crate::comparison::reconcile_artifacts;
use crate::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use crate::data_check::DataCheck;
use crate::dataset::{
    extension, load_built_in_as, load_table_file, look_at_table_file, Dataset, DatasetSummary,
};
use crate::db::{Damaged, SqliteStore};
use crate::error::{CoreError, CoreResult};
use crate::evidence::{parse_csv_evidence, scan_workspace_artifacts};
use crate::explainer::generate_advisory_explanation;
use crate::export_docs::{
    generate_apa_docx_bytes, generate_printable_html, simple_docx, DocxInput, SimpleDoc,
};
use crate::export_pptx::Deck;
use crate::file_now::{FileNow, KnownFile, Seen};
use crate::gates::evaluate_analysis_gates;
use crate::lineage::{build_lineage_graph, trace_lineage};
use crate::look::Look;
use crate::measurements::{Combined, Combining, Measurement, Written as CombinedFile};
use crate::models::*;
use crate::number_checks::{sample_questionnaire, NumberCheckResult};
use crate::onboarding::{generate_study_manifest, scan_directory_for_onboarding};
use crate::passport::{attach_renv_metadata, build_passport, compare_passports};
use crate::planning::{PlanResult, RehearsalPlan, SamplePlan};
use crate::prepare::{prepare, Preparation};
use crate::published::PublishedRequest;
use crate::r_code::{RCode, RCodeRequest};
use crate::r_commands::{self, Command as RCommand, CommandForm};
use crate::r_jobs::{
    library_folder_name, own_libraries, read_script, write_script, JobView, Library, LibraryAction,
    RJobs, CRAN,
};
use crate::report::compose_deterministic_report;
use crate::responses::{Added, Addition, Followed, Look as ResponsesLook, Progress};
use crate::runner::{
    associate_output_dir, recover_orphaned_run, run_smoke_fixture_thread, snapshot_output_dirs,
    spawn_rscript_direct, summarize_log, terminate_verified_process_group, ActiveCancelFlag,
    BoundedLogTailer, LogSummary,
};
use crate::runtime::{
    audit_workspace_environment, detect_r_runtime, find_rscript_executable, measure_host_telemetry,
    probe_r, read_renv_lock, recommend_workers, rscript_at, RProbe,
};
use crate::search::search_workspace_evidence;
use crate::security::{
    canonicalize_within, sha256_bytes, sha256_file, validate_identifier, validate_worker_count,
    MAX_HASH_BYTES,
};
use crate::spss_file::SpssSaved;
use crate::study_pack::{Found, Sought};
use crate::table_file::{DatasetLook, Noticed, Reading};
use crate::themes::WrittenAnswers;
use crate::versions::{FileVersion, VersionChanges};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Child;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const ANALYSIS_SESSION: &str = "data_analysis";
const MAX_SESSION_BYTES: usize = 1024 * 1024;
const OUTPUTS_DRAFT: &str = "outputs";
const ANALYSIS_HISTORY: &str = "analysis_history";

pub struct AppService {
    db: Arc<Mutex<SqliteStore>>,
    registry: Arc<AdapterRegistry>,
    rscript_override: Arc<Mutex<Option<PathBuf>>>,
    /// The folder of the R that came with the app.
    own_r: Option<PathBuf>,
    /// Its R did not start, and another R on this computer does.
    own_r_fails: AtomicBool,
    /// The last answer from R. Starting R takes seconds on Windows, and every page load needs it.
    r_probe: Arc<Mutex<Option<(PathBuf, Instant, RProbe)>>>,
    /// Commands run in parallel, so checking for an active run and starting one must not interleave.
    launch_guard: Arc<Mutex<()>>,
    bridge_script_path: Option<PathBuf>,
    cancel_flags: Arc<Mutex<BTreeMap<String, ActiveCancelFlag>>>,
    tailers: Arc<Mutex<BTreeMap<String, BoundedLogTailer>>>,
    smoke_step_delay: Duration,
    /// The file opened under "Analyse my data". Kept in memory only.
    dataset: Mutex<Option<Arc<Dataset>>>,
    /// The file that earlier analyses are repeated on, so that the open one stays open.
    repeated: Mutex<Option<Arc<Dataset>>>,
    /// The person's own scripts and the libraries they need.
    r_jobs: RJobs,
    /// The analyses and plans that the person stopped.
    stops: Stops,
    /// Holds one folder of R libraries for each R version.
    library_root: PathBuf,
    library_sources: Vec<String>,
    /// A file the person is looking at before opening it. The open file stays as it is.
    previewed: Mutex<Option<Dataset>>,
    /// Data files that were looked at again, so that one that nobody touched is not read each time.
    seen: Mutex<Seen>,
}

/// What the exit watcher needs to finalize an `rscript` run.
struct RealRunContext {
    workspace: Workspace,
    runtime: RuntimeSnapshot,
    source_hashes: BTreeMap<String, String>,
    command_summary: String,
    output_dirs_before: Vec<String>,
    renv_meta: Option<(String, usize)>,
}

fn is_spss(path: &Path) -> bool {
    matches!(extension(path).as_str(), "sav" | "zsav")
}

impl RealRunContext {
    fn passport(
        &self,
        run: &RunRecord,
        adapter: Option<&dyn StudyAdapter>,
        artifacts: &[Artifact],
        origin: &str,
    ) -> ReproducibilityPassport {
        let req_owned: Vec<String> = adapter
            .map(|a| a.required_packages_for_root(Path::new(&self.workspace.root_path)))
            .unwrap_or_default();
        let req_refs: Vec<&str> = req_owned.iter().map(|s| s.as_str()).collect();
        let mut passport = build_passport(
            &self.workspace,
            run,
            &self.runtime,
            &req_refs,
            artifacts,
            self.source_hashes.clone(),
            self.command_summary.clone(),
            origin,
        );
        if let Some((ref sha, cnt)) = self.renv_meta {
            attach_renv_metadata(&mut passport, Some(sha.clone()), Some(cnt));
        }
        passport
    }
}

/// Workspace-relative folders that belong to a run: its results and its log.
fn owned_output_dirs(run: &RunRecord) -> Vec<String> {
    let log_dir = run
        .log_path_rel
        .as_deref()
        .and_then(|p| p.rsplit_once('/'))
        .map(|(dir, _)| dir.to_string());
    let mut dirs: Vec<String> = run.output_dir_rel.iter().cloned().chain(log_dir).collect();
    dirs.dedup();
    dirs
}

/// The name under which the place of R that the person chose is saved.
const R_PLACE: &str = "r_place";

const R_PROBE_LIFETIME: Duration = Duration::from_secs(300);

impl AppService {
    pub fn open(db_path: &Path, bridge_script_path: Option<PathBuf>) -> CoreResult<Self> {
        let store = SqliteStore::open(db_path)?;
        // If the chosen R is gone, for example after an update of R, the app looks for another itself.
        let place = store
            .load_state(R_PLACE)
            .unwrap_or_default()
            .and_then(|v| v.as_str().map(PathBuf::from))
            .filter(|p| rscript_at(p).is_some());
        let svc = Self {
            db: Arc::new(Mutex::new(store)),
            registry: Arc::new(AdapterRegistry::new()),
            rscript_override: Arc::new(Mutex::new(place)),
            own_r: None,
            own_r_fails: AtomicBool::new(false),
            r_probe: Arc::new(Mutex::new(None)),
            launch_guard: Arc::new(Mutex::new(())),
            bridge_script_path,
            cancel_flags: Arc::new(Mutex::new(BTreeMap::new())),
            tailers: Arc::new(Mutex::new(BTreeMap::new())),
            smoke_step_delay: Duration::from_millis(260),
            dataset: Mutex::new(None),
            repeated: Mutex::new(None),
            r_jobs: RJobs::default(),
            stops: Stops::default(),
            library_root: db_path.with_file_name("r-library"),
            library_sources: CRAN.map(String::from).into(),
            previewed: Mutex::new(None),
            seen: Mutex::default(),
        };
        svc.recover_all_orphaned_runs()?;
        remove_stale_run_folders();
        Ok(svc)
    }

    /// The store of the app that could not be read whole. The app started without it, or with what is left of it.
    pub fn damaged_store(&self) -> Option<Damaged> {
        let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
        db.damaged.clone()
    }

    pub fn open_in_memory(bridge_script_path: Option<PathBuf>) -> CoreResult<Self> {
        let store = SqliteStore::open_in_memory()?;
        Ok(Self {
            db: Arc::new(Mutex::new(store)),
            registry: Arc::new(AdapterRegistry::new()),
            rscript_override: Arc::new(Mutex::new(None)),
            own_r: None,
            own_r_fails: AtomicBool::new(false),
            r_probe: Arc::new(Mutex::new(None)),
            launch_guard: Arc::new(Mutex::new(())),
            bridge_script_path,
            cancel_flags: Arc::new(Mutex::new(BTreeMap::new())),
            tailers: Arc::new(Mutex::new(BTreeMap::new())),
            smoke_step_delay: Duration::from_millis(20),
            dataset: Mutex::new(None),
            repeated: Mutex::new(None),
            r_jobs: RJobs::default(),
            stops: Stops::default(),
            library_root: std::env::temp_dir().join("thesis-studio-r-library"),
            library_sources: CRAN.map(String::from).into(),
            previewed: Mutex::new(None),
            seen: Mutex::default(),
        })
    }

    pub fn set_smoke_step_delay(&mut self, delay: Duration) {
        self.smoke_step_delay = delay;
    }

    /// Where the app keeps the R libraries it installs.
    pub fn set_library_root(&mut self, root: PathBuf) {
        self.library_root = root;
    }

    /// The R that came with the app. It is used unless the person chose another one.
    pub fn set_own_r(&mut self, home: PathBuf) {
        // Windows can name a folder as `\\?\C:\...`, and R does not start from such a name.
        let plain = (home.to_str())
            .and_then(|name| name.strip_prefix(r"\\?\"))
            .filter(|name| !name.starts_with("UNC"))
            .map(PathBuf::from);
        self.own_r = Some(plain.unwrap_or(home)).filter(|home| rscript_at(home).is_some());
    }

    /// Other copies of CRAN, for tests without the internet.
    pub fn set_library_sources(&mut self, sources: Vec<String>) {
        self.library_sources = sources;
    }

    fn rscript(&self) -> CoreResult<PathBuf> {
        let chosen = self.chosen_r();
        let place = chosen.as_deref().or_else(|| self.working_own_r());
        find_rscript_executable(place).ok_or_else(|| CoreError::data("r_missing", ""))
    }

    /// The place of R that the person chose.
    fn chosen_r(&self) -> Option<PathBuf> {
        self.rscript_override
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    fn working_own_r(&self) -> Option<&Path> {
        let fails = self.own_r_fails.load(Ordering::Relaxed);
        self.own_r.as_deref().filter(|_| !fails)
    }

    fn read_dataset(
        &self,
        path: &str,
        sheet: Option<&str>,
        encoding: Option<&str>,
        reading: Option<Reading>,
    ) -> CoreResult<Dataset> {
        let path = Path::new(path);
        // A study that came without this file knows only its name. The folder that the app was started from
        // can hold another file under that name.
        if !path.is_absolute() {
            let path = path.display().to_string();
            return Err(CoreError::data("file_not_found", path));
        }
        let dataset = if is_spss(path) {
            crate::spss_file::open_sav_as(path, reading)
        } else {
            load_table_file(path, sheet, encoding, reading)
        }?;
        crate::output_file::protect(path);
        Ok(dataset)
    }

    fn use_dataset(&self, dataset: Dataset) -> DatasetSummary {
        let summary = dataset.summary.clone();
        *self.dataset.lock().unwrap_or_else(|e| e.into_inner()) = Some(Arc::new(dataset));
        summary
    }

    /// Reads a data file into memory, replacing the one opened before.
    pub fn open_dataset(
        &self,
        path: &str,
        sheet: Option<&str>,
        encoding: Option<&str>,
        reading: Option<Reading>,
    ) -> CoreResult<DatasetSummary> {
        Ok(self.use_dataset(self.read_dataset(path, sheet, encoding, reading)?))
    }

    /// Reads a data file to be looked at. `open_previewed_dataset` then opens exactly what was seen.
    pub fn preview_dataset(
        &self,
        path: &str,
        sheet: Option<&str>,
        encoding: Option<&str>,
        reading: Option<Reading>,
    ) -> CoreResult<DatasetLook> {
        let file = Path::new(path);
        let (dataset, noticed) = if is_spss(file) {
            (
                crate::spss_file::open_sav_as(file, reading)?,
                Noticed::default(),
            )
        } else {
            look_at_table_file(file, sheet, encoding, reading)?
        };
        crate::output_file::protect(file);
        let summary = dataset.summary.clone();
        *self.previewed.lock().unwrap_or_else(|e| e.into_inner()) = Some(dataset);
        Ok(DatasetLook { summary, noticed })
    }

    pub fn open_previewed_dataset(&self, token: &str) -> CoreResult<DatasetSummary> {
        let previewed = self
            .previewed
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .take()
            .filter(|d| d.summary.token == token)
            .ok_or_else(|| CoreError::data("file_changed", ""))?;
        Ok(self.use_dataset(previewed))
    }

    /// Opens the fictional questionnaire that ships with the app.
    pub fn open_sample_dataset(
        &self,
        reading: Option<Reading>,
        locale: &str,
    ) -> CoreResult<DatasetSummary> {
        let sample = self.read_again(None, None, None, reading, locale)?;
        Ok(self.use_dataset(sample))
    }

    /// The file a saved result came from. Without a path it is the sample.
    fn read_again(
        &self,
        path: Option<&str>,
        sheet: Option<&str>,
        encoding: Option<&str>,
        reading: Option<Reading>,
        locale: &str,
    ) -> CoreResult<Dataset> {
        match path {
            Some(path) => self.read_dataset(path, sheet, encoding, reading),
            None => {
                let (name, bytes) = sample_questionnaire(locale);
                load_built_in_as(name, bytes, reading.map_or(0, |r| r.answer_order))
            }
        }
    }

    /// Reads a data file to repeat earlier analyses on, beside the open one. Without a path it is the sample.
    pub fn open_repeat_dataset(
        &self,
        path: Option<&str>,
        sheet: Option<&str>,
        encoding: Option<&str>,
        reading: Option<Reading>,
        locale: &str,
    ) -> CoreResult<DatasetSummary> {
        let dataset = self.read_again(path, sheet, encoding, reading, locale)?;
        let summary = dataset.summary.clone();
        *self.repeated.lock().unwrap_or_else(|e| e.into_inner()) = Some(Arc::new(dataset));
        Ok(summary)
    }

    /// How data files stand on the disk now. The open file stays as it is.
    pub fn files_now(&self, files: &[KnownFile]) -> Vec<Option<FileNow>> {
        let mut seen = self.seen.lock().unwrap_or_else(|e| e.into_inner());
        let read = |f: &FileVersion| self.read_version(f);
        files.iter().map(|f| seen.now(f, read)).collect()
    }

    /// Where the data files of a thesis are: in their places, or in the folder `beside`.
    pub fn find_study_files(&self, files: &[Sought], beside: Option<&Path>) -> Vec<Found> {
        let mut seen = self.seen.lock().unwrap_or_else(|e| e.into_inner());
        crate::study_pack::find(&mut seen, files, beside, |f| self.read_version(f))
    }

    fn read_version(&self, file: &FileVersion) -> CoreResult<Dataset> {
        let path = file.path.as_deref().unwrap_or_default();
        let (sheet, encoding) = (file.sheet.as_deref(), file.encoding.as_deref());
        self.read_dataset(path, sheet, encoding, file.reading)
    }

    /// The file that `token` names, and where it is kept.
    #[allow(clippy::type_complexity)]
    fn data_of(&self, token: &str) -> CoreResult<(&Mutex<Option<Arc<Dataset>>>, Arc<Dataset>)> {
        for place in [&self.dataset, &self.repeated] {
            let data = place.lock().unwrap_or_else(|e| e.into_inner()).clone();
            if let Some(data) = data.filter(|d| d.summary.token == token) {
                return Ok((place, data));
            }
        }
        Err(CoreError::data("file_changed", ""))
    }

    fn open_data(&self) -> CoreResult<Arc<Dataset>> {
        self.dataset
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
            .ok_or_else(|| CoreError::data("file_changed", ""))
    }

    /// Replays the person's decisions about the answers on the open file. The new token tells
    /// results of the prepared data from older ones.
    pub fn prepare_dataset(
        &self,
        token: &str,
        preparation: &Preparation,
    ) -> CoreResult<DatasetSummary> {
        let (place, current) = self.data_of(token)?;
        let still_open = |d: &Dataset| d.summary.token == token;
        let base = current.base.clone().unwrap_or(current);
        let prepared = prepare(&base, preparation)?;
        let summary = prepared.summary.clone();
        let mut open = place.lock().unwrap_or_else(|e| e.into_inner());
        if !open.as_deref().is_some_and(still_open) {
            return Err(CoreError::data("file_changed", ""));
        }
        *open = Some(Arc::new(prepared));
        Ok(summary)
    }

    /// What the data would look like after these decisions. The open data stay as they are.
    pub fn try_preparation(
        &self,
        token: &str,
        preparation: &Preparation,
    ) -> CoreResult<DatasetSummary> {
        let (_, current) = self.data_of(token)?;
        let base = current.base.clone().unwrap_or(current);
        Ok(prepare(&base, preparation)?.summary.clone())
    }

    /// The items of each axis that seem to run against the others, before these decisions are taken.
    pub fn item_directions(
        &self,
        token: &str,
        preparation: &Preparation,
    ) -> CoreResult<std::collections::BTreeMap<String, Vec<String>>> {
        let (_, current) = self.data_of(token)?;
        let base = current.base.clone().unwrap_or(current);
        Ok(crate::directions::against(&prepare(&base, preparation)?))
    }

    /// The written answers of one column, for the person who gives them codes.
    pub fn written_answers(&self, token: &str, column: &str) -> CoreResult<WrittenAnswers> {
        let data = self.open_data()?;
        if data.summary.token != token {
            return Err(CoreError::data("file_changed", ""));
        }
        crate::themes::written_answers(&data, column)
    }

    /// The picture and the few numbers of one column, or of two side by side, as the data are today.
    pub fn look_at_columns(
        &self,
        token: &str,
        columns: &[String],
    ) -> CoreResult<crate::column_look::ColumnsLook> {
        let data = self.open_data()?;
        if data.summary.token != token {
            return Err(CoreError::data("file_changed", ""));
        }
        crate::column_look::look(&data, columns)
    }

    pub fn check_dataset(&self, token: &str) -> CoreResult<DataCheck> {
        let data = self.open_data()?;
        if data.summary.token != token {
            return Err(CoreError::data("file_changed", ""));
        }
        Ok(crate::data_check::check(&data))
    }

    /// Writes the open data, with its prepared columns, as an SPSS file.
    pub fn save_dataset(&self, token: &str, dest: &str) -> CoreResult<SpssSaved> {
        let data = self.open_data()?;
        if data.summary.token != token {
            return Err(CoreError::data("file_changed", ""));
        }
        crate::output_file::spare_data(Path::new(dest))?;
        crate::spss_file::save(&data, Path::new(dest))
    }

    pub fn save_analysis_session(&self, session: Option<&serde_json::Value>) -> CoreResult<()> {
        if session.is_some_and(|s| s.to_string().len() > MAX_SESSION_BYTES) {
            return Err(CoreError::InvalidArgument(
                "The saved work is too large".into(),
            ));
        }
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .save_state(ANALYSIS_SESSION, session)
    }

    pub fn load_analysis_session(&self) -> CoreResult<Option<serde_json::Value>> {
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .load_state(ANALYSIS_SESSION)
    }

    /// The list of results, so that nothing is lost when the app closes before it is saved to a file.
    pub fn save_outputs_draft(&self, draft: &serde_json::Value) -> CoreResult<()> {
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .save_state(OUTPUTS_DRAFT, Some(draft))
    }

    pub fn load_outputs_draft(&self) -> CoreResult<Option<serde_json::Value>> {
        let draft = self
            .db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .load_state(OUTPUTS_DRAFT)?;
        // The person saved or opened this file the last time, and goes on with it now.
        let path = draft.as_ref().and_then(|d| d["path"].as_str());
        if let Some(path) = path.map(Path::new) {
            if extension(path) == crate::output_file::EXTENSION {
                crate::output_file::remember(path);
            }
        }
        Ok(draft)
    }

    /// Whether a page may open this file in the program of its kind.
    pub fn may_open_saved(&self, path: &str) -> CoreResult<()> {
        crate::output_file::to_open(Path::new(path))
    }

    /// Whether a page may show this file in its folder.
    pub fn may_show_saved(&self, path: &str) -> CoreResult<()> {
        crate::output_file::to_show(Path::new(path))
    }

    /// Every step of the work on data files, so that the person can return to an earlier one.
    pub fn save_analysis_history(&self, steps: &serde_json::Value) -> CoreResult<()> {
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .save_state(ANALYSIS_HISTORY, Some(steps))
    }

    pub fn load_analysis_history(&self) -> CoreResult<Option<serde_json::Value>> {
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .load_state(ANALYSIS_HISTORY)
    }

    /// `replaces`: when the file was saved that this one takes the place of, unless the person chose the place just now.
    pub fn save_output_file(
        &self,
        path: &str,
        doc: &serde_json::Value,
        replaces: Option<&str>,
    ) -> CoreResult<()> {
        crate::output_file::save(Path::new(path), doc, replaces)
    }

    pub fn open_output_file(&self, path: &str) -> CoreResult<serde_json::Value> {
        crate::output_file::open(Path::new(path))
    }

    /// A free name beside `path` for its copy in another language: "Results - English.docx".
    pub fn free_path(&self, path: &str, ending: &str) -> CoreResult<String> {
        crate::output_file::free_path(Path::new(path), ending)
    }

    /// The tables of a thesis. The file is only read, and nothing from it is kept.
    pub fn read_thesis(&self, path: &str) -> CoreResult<crate::thesis_file::ThesisFile> {
        crate::thesis_file::read(Path::new(path))
    }

    /// The lines of a research plan or a questionnaire. The file is only read, and nothing is kept.
    pub fn read_plan(&self, path: &str) -> CoreResult<crate::plan_file::PlanFile> {
        crate::plan_file::read(Path::new(path))
    }

    /// The comments that someone wrote in a Word file. The file is only read.
    pub fn read_comments(&self, path: &str) -> CoreResult<crate::comments_file::CommentsFile> {
        crate::comments_file::read(Path::new(path))
    }

    /// A new copy of the thesis with some numbers replaced. The thesis itself never changes.
    pub fn write_thesis_copy(
        &self,
        path: &str,
        dest: &str,
        sha256: &str,
        edits: &[crate::thesis_file::ThesisEdit],
    ) -> CoreResult<()> {
        crate::thesis_file::write_copy(Path::new(path), Path::new(dest), sha256, edits)
    }

    /// Repeats one published example with this computer's R.
    pub fn run_number_check(&self, id: &str) -> CoreResult<NumberCheckResult> {
        crate::number_checks::run(id, &self.rscript()?)
    }

    /// The invented people and the commands for the person's own SPSS, in one file.
    pub fn save_trial_commands(&self, dest: &str) -> CoreResult<()> {
        crate::output_file::replace(Path::new(dest), crate::spss_trial::commands()?.as_ref())
            .map_err(|e| CoreError::not_saved("trial_save_failed", e))
    }

    pub fn open_trial_output(&self, path: &str) -> CoreResult<crate::spss_trial::TrialFile> {
        crate::spss_trial::open(Path::new(path))
    }

    /// One question of the trial, in the app and in the output that SPSS saved.
    pub fn compare_with_spss(
        &self,
        path: &str,
        id: &str,
    ) -> CoreResult<crate::spss_trial::TrialResult> {
        crate::spss_trial::compare(Path::new(path), id, &self.rscript()?)
    }

    /// An output file of SPSS. It is only read.
    pub fn read_spss_output(&self, path: &str) -> CoreResult<crate::spv_file::SpssOutput> {
        crate::spv_file::read(Path::new(path))
    }

    /// Plans that belong to no data file: the scale library and the last rehearsal.
    pub fn save_plan(
        &self,
        kind: crate::planning::Saved,
        plan: &serde_json::Value,
    ) -> CoreResult<()> {
        if plan.to_string().len() > crate::planning::MAX_SAVED_BYTES {
            return Err(CoreError::data("plan_too_large", ""));
        }
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .save_state(kind.key(), Some(plan))
    }

    pub fn load_plan(&self, kind: crate::planning::Saved) -> CoreResult<Option<serde_json::Value>> {
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .load_state(kind.key())
    }

    /// Calculates something that `stop_analysis` can end by the name the page gave it.
    pub fn stoppable<T>(
        &self,
        run: Option<&str>,
        work: impl FnOnce(&Self) -> CoreResult<T>,
    ) -> CoreResult<T> {
        self.stops.during(run, || work(self))
    }

    /// Ends a calculation with everything it started. Nothing of it is kept.
    pub fn stop_analysis(&self, run: &str) {
        self.stops.ask(run);
    }

    /// How many steps of its long work a calculation has done, and of how many. Not every kind says it.
    pub fn analysis_progress(&self, run: &str) -> Option<(u32, u32)> {
        self.stops.progress(run)
    }

    pub fn plan_sample_size(&self, plan: &SamplePlan) -> CoreResult<PlanResult> {
        crate::planning::sample_size(plan, &self.rscript()?)
    }

    pub fn rehearse_study(&self, plan: &RehearsalPlan) -> CoreResult<PlanResult> {
        crate::planning::rehearse(plan, &self.rscript()?)
    }

    pub fn run_data_analysis(&self, req: &DataAnalysisRequest) -> CoreResult<DataAnalysisResult> {
        run_analysis(&self.data_of(&req.token)?.1, req, &self.rscript()?)
    }

    /// What the analysis would have in each group of this column. Nothing is calculated.
    pub fn groups_apart(
        &self,
        req: &DataAnalysisRequest,
        column: &str,
    ) -> CoreResult<Vec<crate::apart::GroupApart>> {
        crate::apart::groups_apart(&self.data_of(&req.token)?.1, req, column)
    }

    /// A saved result as an R script, after running it here and comparing every number.
    pub fn r_code(&self, ask: &RCodeRequest) -> CoreResult<RCode> {
        let data = self.read_again(
            ask.path.as_deref(),
            ask.sheet.as_deref(),
            ask.encoding.as_deref(),
            ask.reading,
            &ask.sample_locale,
        )?;
        let same = ask.contents.as_ref() == Some(&data.summary.contents);
        if data.summary.sha256 != ask.sha256 && !same {
            return Err(CoreError::data("source_changed", ""));
        }
        crate::r_code::r_code(&Arc::new(data), ask, &self.rscript()?)
    }

    /// Saves the script and its data; gives the name of the data file.
    pub fn save_r_code(&self, ask: &RCodeRequest, dest: &str) -> CoreResult<String> {
        crate::output_file::spare_data(Path::new(dest))?;
        let data = self.r_code(ask)?.save(Path::new(dest))?;
        Ok(data
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default())
    }

    /// Analyses numbers typed from a published study. No file needs to be open.
    pub fn analyse_published(&self, req: &PublishedRequest) -> CoreResult<DataAnalysisResult> {
        crate::published::analyse_published(req, &self.rscript()?)
    }

    /// R and the app's library folder for its version.
    fn r_with_library(&self) -> CoreResult<(PathBuf, PathBuf)> {
        let rscript = self.rscript()?;
        let version = self.known_r(&rscript).version.unwrap_or_default();
        let folder =
            library_folder_name(&version).ok_or_else(|| CoreError::data("r_missing", ""))?;
        Ok((rscript, self.library_root.join(folder)))
    }

    /// Runs the person's script on the open file. `token` names the file the screen shows; without
    /// it the script gets no data. Ask `r_job` for the state.
    pub fn start_script(&self, code: String, token: Option<&str>) -> CoreResult<()> {
        let data = match token {
            Some(token) => Some(
                self.dataset
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .clone()
                    .filter(|d| d.summary.token == token)
                    .ok_or_else(|| CoreError::data("file_changed", ""))?,
            ),
            None => None,
        };
        let (rscript, library) = self.r_with_library()?;
        self.r_jobs.start_script(code, data, rscript, library)
    }

    pub fn start_library_job(&self, action: LibraryAction, names: Vec<String>) -> CoreResult<()> {
        let (rscript, library) = self.r_with_library()?;
        self.r_jobs.start_libraries(
            action,
            names,
            rscript,
            library,
            self.library_sources.clone(),
        )
    }

    /// The running script or install, or the result of the last one.
    pub fn r_job(&self) -> Option<JobView> {
        self.r_jobs.view()
    }

    pub fn stop_r_job(&self) {
        self.r_jobs.stop();
    }

    pub fn save_script_file(&self, name: &str, dest: &str) -> CoreResult<()> {
        crate::output_file::spare_data(Path::new(dest))?;
        self.r_jobs.save_file(name, Path::new(dest))
    }

    /// Every R library a script can use. The app's own copy of a library comes first.
    pub fn list_libraries(&self) -> CoreResult<Vec<Library>> {
        let (rscript, folder) = self.r_with_library()?;
        let mut all = own_libraries(&folder);
        let own = self.own_r.as_deref().filter(|r| rscript.starts_with(r));
        let brought = own.map_or(vec![], |r| own_libraries(&r.join("library")));
        for package in self.known_r(&rscript).packages {
            if !all.iter().any(|l| l.name == package.name) {
                let is_it = |l: &Library| l.name == package.name && l.version == package.version;
                all.push(Library {
                    with_app: brought.iter().any(is_it),
                    name: package.name,
                    version: package.version,
                    own: false,
                });
            }
        }
        Ok(all)
    }

    /// Every documented command of every library, for the person to search.
    pub fn list_commands(&self) -> CoreResult<Vec<RCommand>> {
        let (rscript, library) = self.r_with_library()?;
        r_commands::list(&rscript, &library)
    }

    /// The options of one command, for drawing its screen.
    pub fn command_forms(&self, library: &str, name: &str) -> CoreResult<Vec<CommandForm>> {
        let (rscript, folder) = self.r_with_library()?;
        r_commands::forms(library, name, &rscript, &folder)
    }

    pub fn read_script_file(&self, path: &str) -> CoreResult<String> {
        read_script(Path::new(path))
    }

    pub fn write_script_file(&self, path: &str, code: &str) -> CoreResult<()> {
        write_script(Path::new(path), code)
    }

    /// Writes results to one Word, Excel or PDF file, or a page for a browser, as the ending of the name says.
    pub fn export_reports(&self, dest: &str, docs: &[SimpleDoc], look: &Look) -> CoreResult<()> {
        let dest = Path::new(dest);
        crate::output_file::spare_data(dest)?;
        let bytes = match extension(dest).as_str() {
            "docx" => simple_docx(docs, look).map_err(CoreError::UnsupportedFormat)?,
            "pdf" => crate::export_pdf::pdf(docs, look).map_err(CoreError::UnsupportedFormat)?,
            "xlsx" => crate::export_xlsx::workbook(docs, look)
                .map_err(|e| CoreError::UnsupportedFormat(e.to_string()))?,
            "html" => {
                let name = dest.file_stem().unwrap_or_default().to_string_lossy();
                crate::export_html::page(docs, &name).into_bytes()
            }
            _ => {
                return Err(CoreError::InvalidArgument(
                    "The file name must end in .docx, .xlsx, .pdf or .html".into(),
                ))
            }
        };
        crate::output_file::replace(dest, &bytes)
            .map_err(|e| CoreError::not_saved("save_failed", e))
    }

    /// How many pages the same results fill as a PDF. Writes nothing.
    pub fn count_pages(&self, docs: &[SimpleDoc], look: &Look) -> CoreResult<usize> {
        crate::export_pdf::pages(docs, look).map_err(CoreError::UnsupportedFormat)
    }

    /// Writes one drawing of the app: `data` is an SVG file as text, or a PNG in base64. A PDF is made from an SVG.
    pub fn save_picture(&self, dest: &str, data: &str) -> CoreResult<()> {
        let dest = Path::new(dest);
        let bytes = match extension(dest).as_str() {
            "svg" => data.starts_with("<svg ").then(|| data.as_bytes().to_vec()),
            "png" => crate::export_docs::Plot::read(data).map(|plot| plot.png),
            "pdf" => {
                let title = dest.file_stem().unwrap_or_default().to_string_lossy();
                crate::export_pdf::drawing_pdf(data, &title)
                    .transpose()
                    .map_err(CoreError::UnsupportedFormat)?
            }
            _ => {
                return Err(CoreError::InvalidArgument(
                    "The file name must end in .svg, .png or .pdf".into(),
                ))
            }
        }
        .ok_or_else(|| CoreError::InvalidArgument("This is no drawing".into()))?;
        crate::output_file::replace(dest, &bytes)
            .map_err(|e| CoreError::not_saved("save_failed", e))
    }

    /// Writes the slides of a defence.
    pub fn export_slides(&self, dest: &str, deck: &Deck) -> CoreResult<()> {
        let dest = Path::new(dest);
        if extension(dest) != "pptx" {
            return Err(CoreError::InvalidArgument(
                "The file name must end in .pptx".into(),
            ));
        }
        let bytes = crate::export_pptx::presentation(deck).map_err(CoreError::UnsupportedFormat)?;
        crate::output_file::replace(dest, &bytes)
            .map_err(|e| CoreError::not_saved("save_failed", e))
    }

    /// Reads two versions of a data file and says what changed. The open file stays as it is.
    pub fn compare_versions(
        &self,
        old: &FileVersion,
        new: &FileVersion,
        by: Option<&str>,
        locale: &str,
    ) -> CoreResult<VersionChanges> {
        // Two files are compared by the names in them, whatever the screen calls a column.
        let read = |f: &FileVersion| {
            let data = self.read_again(
                f.path.as_deref(),
                f.sheet.as_deref(),
                f.encoding.as_deref(),
                f.reading,
                locale,
            )?;
            CoreResult::Ok(data.by_own_names())
        };
        crate::versions::compare_versions(&read(old)?, &read(new)?, by)
    }

    fn read_times(&self, how: &Combining) -> CoreResult<Vec<Dataset>> {
        let read = |time: &Measurement| {
            let FileVersion {
                path,
                sheet,
                encoding,
                reading,
            } = &time.file;
            let path = path
                .as_deref()
                .ok_or(CoreError::data("file_not_found", ""))?;
            let data = self.read_dataset(path, sheet.as_deref(), encoding.as_deref(), *reading)?;
            Ok(data.by_own_names())
        };
        how.times.iter().map(read).collect()
    }

    /// What one file of several measurements would hold. Writes nothing.
    pub fn preview_measurements(&self, how: &Combining) -> CoreResult<Combined> {
        crate::measurements::preview(how, &self.read_times(how)?)
    }

    /// Writes several measurements of the same people into one new file.
    pub fn combine_measurements(
        &self,
        how: &Combining,
        dest: &str,
        seen: &[String],
    ) -> CoreResult<CombinedFile> {
        crate::measurements::combine(how, &self.read_times(how)?, Path::new(dest), seen)
    }

    /// How far the collecting of responses has come.
    pub fn responses_progress(&self, path: &str, group: Option<&str>) -> CoreResult<Progress> {
        crate::responses::progress(Path::new(path), group)
    }

    /// Who has answered so far, in counts that name nobody.
    pub fn responses_coverage(
        &self,
        path: &str,
        frame: &crate::coverage::Frame,
    ) -> CoreResult<crate::coverage::Coverage> {
        crate::coverage::coverage(Path::new(path), frame)
    }

    /// What adding an export would do. Writes nothing.
    pub fn preview_responses(&self, addition: &Addition) -> CoreResult<Added> {
        crate::responses::preview(addition)
    }

    /// Adds an export to the file of all responses, or starts that file.
    pub fn add_responses(&self, addition: &Addition, seen: &ResponsesLook) -> CoreResult<Followed> {
        crate::responses::add(addition, seen)
    }

    /// The empty sheet for the answers of a study, or what its columns mean.
    pub fn save_answer_sheet(
        &self,
        dest: &str,
        sheet: &crate::answer_sheet::Sheet,
    ) -> CoreResult<()> {
        crate::answer_sheet::save(Path::new(dest), sheet)
    }

    pub fn open_dictionary(&self, path: &str) -> CoreResult<serde_json::Value> {
        crate::answer_sheet::open_dictionary(Path::new(path))
    }

    /// Compares a filled sheet with the study that it was made for. The file is only read.
    pub fn check_answer_sheet(
        &self,
        path: &str,
        sheet: Option<&str>,
        dictionary: &serde_json::Value,
    ) -> CoreResult<crate::answer_sheet::SheetCheck> {
        crate::answer_sheet::check(Path::new(path), sheet, dictionary)
    }

    pub fn set_rscript_path(&self, path: Option<String>) -> CoreResult<RuntimeSnapshot> {
        let p = match path {
            Some(s) if !s.trim().is_empty() => Some(PathBuf::from(s.trim())),
            _ => None,
        };
        // Only a place where R really is survives a restart.
        let keep = p
            .as_deref()
            .filter(|p| rscript_at(p).is_some())
            .map(|p| serde_json::json!(p.to_string_lossy()));
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .save_state(R_PLACE, keep.as_ref())?;
        *self
            .rscript_override
            .lock()
            .unwrap_or_else(|e| e.into_inner()) = p;
        self.own_r_fails.store(false, Ordering::Relaxed);
        self.forget_r_probe();
        Ok(self.get_runtime_snapshot(None))
    }

    pub fn get_runtime_snapshot(&self, adapter_id: Option<&str>) -> RuntimeSnapshot {
        let chosen = self.chosen_r();
        let req = adapter_id
            .and_then(|id| self.registry.get(id))
            .map(|a| a.required_packages())
            .unwrap_or(&[]);
        let look = |place| detect_r_runtime(place, req, |rscript| self.known_r(rscript));
        let own = self.working_own_r().filter(|_| chosen.is_none());
        let first = look(chosen.as_deref().or(own));
        if first.r_available || own.is_none() {
            return first;
        }
        // An antivirus program can take a file out of the app's folder. An R of the person helps then.
        let other = look(None);
        self.own_r_fails.store(other.r_available, Ordering::Relaxed);
        if other.r_available {
            other
        } else {
            first
        }
    }

    /// Asks R once and reuses the answer for a few minutes. A second caller waits for the first instead of starting R again.
    fn known_r(&self, rscript: &Path) -> RProbe {
        let mut known = self.r_probe.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((path, asked, probe)) = known.as_ref() {
            if path == rscript && asked.elapsed() < R_PROBE_LIFETIME {
                return probe.clone();
            }
        }
        let probe = probe_r(rscript);
        // A failed answer is not kept, so the next look can succeed.
        *known = (probe.version.is_some() && !probe.packages.is_empty())
            .then(|| (rscript.to_path_buf(), Instant::now(), probe.clone()));
        probe
    }

    fn forget_r_probe(&self) {
        *self.r_probe.lock().unwrap_or_else(|e| e.into_inner()) = None;
    }

    pub fn list_adapters(&self) -> Vec<serde_json::Value> {
        self.registry
            .list_meta()
            .into_iter()
            .map(|(id, ver, name, analyses)| {
                serde_json::json!({
                    "adapterId": id,
                    "adapterVersion": ver,
                    "displayName": name,
                    "analysisCount": analyses.len(),
                    "analysisIds": analyses,
                })
            })
            .collect()
    }

    pub fn list_workspaces(&self) -> CoreResult<Vec<Workspace>> {
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .list_workspaces()
    }

    pub fn active_run(&self) -> CoreResult<Option<RunRecord>> {
        let runs = self
            .db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .list_all_runs()?;
        Ok(runs.into_iter().find(|r| {
            matches!(
                r.process_status,
                ProcessStatus::Queued | ProcessStatus::Starting | ProcessStatus::Running
            )
        }))
    }

    pub fn recover_all_orphaned_runs(&self) -> CoreResult<Vec<RunRecord>> {
        let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
        let mut recovered = Vec::new();
        for mut run in db.list_all_runs()? {
            if recover_orphaned_run(&mut run) {
                db.upsert_run(&run)?;
                recovered.push(run);
            }
        }
        Ok(recovered)
    }

    fn verify_root_manifest(
        &self,
        workspace_id: &str,
        root: &Path,
    ) -> (WorkspaceIntegrityReport, Option<serde_json::Value>) {
        let checked_at = chrono::Utc::now().to_rfc3339();
        let manifest_path = root.join("manifest.json");
        if !manifest_path.is_file() {
            let mut notes = vec!["No manifest.json found at workspace root.".to_string()];
            // Such a folder opens with the general adapter, whose settings file can be broken too.
            notes.extend(
                (self.registry.get("custom_r_study"))
                    .and_then(|adapter| adapter.configuration_error(root))
                    .map(|error| format!("CONFIGURATION HOLD: {error}")),
            );
            return (
                WorkspaceIntegrityReport {
                    workspace_id: workspace_id.into(),
                    health: WorkspaceHealth::Incomplete,
                    checked_at,
                    manifest_sha256: None,
                    files: vec![],
                    notes,
                },
                None,
            );
        }

        let (m_sha, _) = match sha256_file(&manifest_path, MAX_HASH_BYTES) {
            Ok(v) => v,
            Err(e) => {
                return (
                    WorkspaceIntegrityReport {
                        workspace_id: workspace_id.into(),
                        health: WorkspaceHealth::Incomplete,
                        checked_at,
                        manifest_sha256: None,
                        files: vec![],
                        notes: vec![format!("Failed reading manifest.json: {e}")],
                    },
                    None,
                )
            }
        };

        let raw = fs::read_to_string(&manifest_path).unwrap_or_default();
        let parsed: serde_json::Value = match serde_json::from_str(&raw) {
            Ok(v) => v,
            Err(e) => {
                return (
                    WorkspaceIntegrityReport {
                        workspace_id: workspace_id.into(),
                        health: WorkspaceHealth::Hold,
                        checked_at,
                        manifest_sha256: Some(m_sha),
                        files: vec![],
                        notes: vec![format!("Malformed manifest.json: {e}")],
                    },
                    None,
                )
            }
        };

        let mut files = Vec::new();
        let mut modified = false;
        let mut missing = false;
        let mut escaped = false;

        if let Some(obj) = parsed
            .get("frozen_files_sha256")
            .and_then(|v| v.as_object())
        {
            for (rel, exp_val) in obj {
                let expected = exp_val.as_str().unwrap_or("").to_string();
                match canonicalize_within(root, Path::new(rel)) {
                    Ok(canon) => match sha256_file(&canon, MAX_HASH_BYTES) {
                        Ok((actual, size)) => {
                            let status = if actual == expected {
                                "match"
                            } else {
                                modified = true;
                                "modified"
                            };
                            files.push(FileVerificationEntry {
                                relative_path: rel.clone(),
                                expected_sha256: expected,
                                actual_sha256: Some(actual),
                                status: status.into(),
                                size_bytes: Some(size),
                            });
                        }
                        Err(_) => {
                            missing = true;
                            files.push(FileVerificationEntry {
                                relative_path: rel.clone(),
                                expected_sha256: expected,
                                actual_sha256: None,
                                status: "missing".into(),
                                size_bytes: None,
                            });
                        }
                    },
                    Err(CoreError::SymlinkEscape(_)) | Err(CoreError::PathEscape(_)) => {
                        escaped = true;
                        files.push(FileVerificationEntry {
                            relative_path: rel.clone(),
                            expected_sha256: expected,
                            actual_sha256: None,
                            status: "escape_rejected".into(),
                            size_bytes: None,
                        });
                    }
                    Err(_) => {
                        missing = true;
                        files.push(FileVerificationEntry {
                            relative_path: rel.clone(),
                            expected_sha256: expected,
                            actual_sha256: None,
                            status: "missing".into(),
                            size_bytes: None,
                        });
                    }
                }
            }
        }

        let configuration_error = parsed
            .get("adapter_id")
            .and_then(|v| v.as_str())
            .and_then(|id| self.registry.get(id))
            .and_then(|adapter| adapter.configuration_error(root));

        let health = if escaped || modified || configuration_error.is_some() {
            WorkspaceHealth::Hold
        } else if missing || files.is_empty() {
            WorkspaceHealth::Incomplete
        } else {
            WorkspaceHealth::Ready
        };
        let mut notes = vec![format!(
            "Checked {} manifest-tracked files read-only.",
            files.len()
        )];
        if escaped {
            notes.push(
                "SECURITY HOLD: One or more manifest entries attempted path/symlink escape.".into(),
            );
        }
        if modified {
            notes.push(
                "INTEGRITY HOLD: One or more frozen files differ from manifest SHA256.".into(),
            );
        }
        if missing {
            notes.push("One or more manifest files are missing.".into());
        }
        if parsed
            .get("adapter_id")
            .and_then(|v| v.as_str())
            .is_some_and(AdapterRegistry::is_retired)
            && !root.join("study_config.json").exists()
        {
            notes.push("Prepared with an earlier version. The files and tables open as they are; study_config.json can list the analyses again.".into());
        }
        if let Some(error) = configuration_error {
            notes.push(format!("CONFIGURATION HOLD: {error}"));
        }

        (
            WorkspaceIntegrityReport {
                workspace_id: workspace_id.into(),
                health,
                checked_at,
                manifest_sha256: Some(m_sha),
                files,
                notes,
            },
            Some(parsed),
        )
    }

    pub fn register_workspace(&self, root_path_str: &str) -> CoreResult<WorkspaceOverview> {
        let canon = fs::canonicalize(root_path_str).map_err(|e| {
            CoreError::NotFound(format!(
                "Workspace directory unavailable '{root_path_str}': {e}"
            ))
        })?;
        if !canon.is_dir() {
            return Err(CoreError::InvalidArgument(
                "Selected workspace path is not a directory.".into(),
            ));
        }
        let canon_str = canon.display().to_string();

        // Reuse existing ID if already registered.
        let existing = self
            .db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .find_workspace_by_root(&canon_str)?;

        let ws_id = existing.as_ref().map(|w| w.id.clone()).unwrap_or_else(|| {
            format!(
                "ws:{}",
                &crate::security::sha256_bytes(canon_str.as_bytes())[..10]
            )
        });

        let (integrity, manifest_opt) = self.verify_root_manifest(&ws_id, &canon);

        let adapter_id = manifest_opt
            .as_ref()
            .and_then(|m| m.get("adapter_id").and_then(|v| v.as_str()))
            .unwrap_or("custom_r_study")
            .to_string();

        let adapter = self.registry.get(&adapter_id).ok_or_else(|| {
            CoreError::UnsupportedFormat(format!("Unknown adapter '{adapter_id}'"))
        })?;

        let study_id = manifest_opt
            .as_ref()
            .and_then(|m| m.get("study_id").and_then(|v| v.as_str()))
            .unwrap_or("unregistered_study")
            .to_string();
        let title = manifest_opt
            .as_ref()
            .and_then(|m| m.get("title").and_then(|v| v.as_str()))
            .map(|s| s.to_string())
            .unwrap_or_else(|| {
                canon
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| "Research Workspace".into())
            });
        let title_ar = manifest_opt
            .as_ref()
            .and_then(|m| m.get("title_ar").and_then(|v| v.as_str()))
            .map(|s| s.to_string());
        let synthetic_fixture = manifest_opt
            .as_ref()
            .and_then(|m| m.get("synthetic_fixture").and_then(|v| v.as_bool()))
            .unwrap_or(false);
        let freeze_id = manifest_opt
            .as_ref()
            .and_then(|m| m.get("freeze_id").and_then(|v| v.as_str()))
            .map(|s| s.to_string());
        let fieldwork_window = manifest_opt
            .as_ref()
            .and_then(|m| m.get("fieldwork_window").and_then(|v| v.as_str()))
            .map(|s| s.to_string());

        let mut expected_counts = BTreeMap::new();
        if let Some(obj) = manifest_opt
            .as_ref()
            .and_then(|m| m.get("expected_counts").and_then(|v| v.as_object()))
        {
            for (k, v) in obj {
                if let Some(n) = v.as_i64() {
                    expected_counts.insert(k.clone(), n);
                }
            }
        }
        let mut observed_counts = adapter.read_observed_counts(&canon);
        // The general adapter knows only counts named in study_config.json: without any, those of an earlier version
        // stay. A folder without a manifest may be one of these too.
        if observed_counts.is_empty()
            && adapter.adapter_id() == "custom_r_study"
            && (manifest_opt.is_none() || AdapterRegistry::is_retired(&adapter_id))
        {
            if let Some(saved) = &existing {
                observed_counts = saved.observed_counts.clone();
            }
        }
        let now = chrono::Utc::now().to_rfc3339();

        let ws = Workspace {
            id: ws_id.clone(),
            study_id,
            title,
            title_ar,
            root_path: canon_str,
            adapter_id: adapter.adapter_id().into(),
            adapter_version: adapter.adapter_version().into(),
            synthetic_fixture,
            freeze_id,
            manifest_sha256: integrity.manifest_sha256.clone(),
            health: integrity.health.clone(),
            fieldwork_window,
            expected_counts,
            observed_counts,
            registered_at: existing
                .map(|w| w.registered_at)
                .unwrap_or_else(|| now.clone()),
            last_verified_at: Some(now),
        };

        // Read-only approvals from config file (never mutated).
        let approvals = adapter.read_approvals(&ws_id, &canon);

        // Discover historical outputs cleanly (preserving original directories verbatim).
        // Folders written by runs launched here stay with those runs and are never re-imported.
        let saved_runs = self
            .db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .list_runs(&ws_id)?;
        let mut dir_to_run: BTreeMap<String, String> = saved_runs
            .iter()
            .filter(|r| r.origin != "imported_historical")
            .flat_map(|r| owned_output_dirs(r).into_iter().map(|d| (d, r.id.clone())))
            .collect();
        let mut historical_runs = Vec::new();
        let out_dir = canon.join("outputs");
        if out_dir.is_dir() {
            let mut dirs: Vec<_> = fs::read_dir(&out_dir)?
                .flatten()
                .filter(|e| e.path().is_dir())
                .collect();
            dirs.sort_by_key(|e| e.file_name());
            for entry in dirs {
                let dname = entry.file_name().to_string_lossy().to_string();
                let rel_dir = format!("outputs/{dname}");
                if dir_to_run.contains_key(&rel_dir) {
                    continue;
                }
                let run_id = format!(
                    "{ws_id}:hist:{}",
                    &crate::security::sha256_bytes(dname.as_bytes())[..8]
                );
                if let Some((analysis_id, sci_status, warns)) =
                    adapter.classify_historical_output_for_root(&canon, &dname)
                {
                    let log_path_rel = if entry.path().join("run.log").is_file() {
                        Some(format!("{rel_dir}/run.log"))
                    } else {
                        None
                    };
                    let log = log_path_rel
                        .as_ref()
                        .map(|lp| summarize_log(&canon.join(lp), adapter))
                        .unwrap_or_default();
                    dir_to_run.insert(rel_dir.clone(), run_id.clone());
                    historical_runs.push(RunRecord {
                        id: run_id,
                        workspace_id: ws_id.clone(),
                        analysis_id,
                        adapter_version: adapter.adapter_version().into(),
                        origin: "imported_historical".into(),
                        process_status: ProcessStatus::FinishedProcess,
                        scientific_status: sci_status,
                        runner_mode: "imported_historical".into(),
                        workers: 1,
                        pid: None,
                        process_start_time: None,
                        executable_path: None,
                        output_dir_rel: Some(rel_dir),
                        output_association: "historical".into(),
                        log_path_rel,
                        exit_code: None,
                        started_at: dname.clone(),
                        finished_at: Some(dname),
                        elapsed_ms: None,
                        purpose: "Read-only historical imported evidence".into(),
                        block_progress: log.block_progress,
                        checkpoint_count: log.checkpoint_count,
                        checkpoint_total: log.checkpoint_total,
                        status_markers: log.status_markers,
                        warnings: warns,
                        parent_run_id: None,
                        resume_from_rel: None,
                        cancellation_supported: false,
                        cancellation_note: "Historical run — not active.".into(),
                        error_message: None,
                    });
                } else if saved_runs.iter().any(|r| r.id == run_id) {
                    // Imported by an earlier version whose adapter is gone: its files stay with their run.
                    dir_to_run.insert(rel_dir, run_id);
                }
            }
        }

        // A run that was saved before keeps its status and warnings, also in its links and passport. In the
        // general adapter it joins the list of analyses under the name that study_config.json gives it now.
        for run in &mut historical_runs {
            if let Some(saved) = saved_runs.iter().find(|s| s.id == run.id) {
                let analysis_id = if adapter.adapter_id() == "custom_r_study" {
                    run.analysis_id.clone()
                } else {
                    saved.analysis_id.clone()
                };
                *run = RunRecord {
                    analysis_id,
                    ..saved.clone()
                };
            }
        }

        let artifacts = scan_workspace_artifacts(&ws_id, &canon, &|rel_path: &str| {
            dir_to_run
                .iter()
                .find(|(dir, _)| rel_path.starts_with(&format!("{dir}/")))
                .map(|(_, rid)| rid.clone())
        })?;

        let (plans, hyps, constructs, seed_links) =
            adapter.seed_knowledge_for_root(&ws_id, &canon, ws.manifest_sha256.as_deref());
        let run_links = adapter.seed_artifact_links(&ws_id, &historical_runs);
        let runtime = self.get_runtime_snapshot(Some(adapter.adapter_id()));
        let req_pkgs_owned = adapter.required_packages_for_root(&canon);
        let req_pkgs_refs: Vec<&str> = req_pkgs_owned.iter().map(|s| s.as_str()).collect();
        let renv_meta = read_renv_lock(&canon).map(|(_, sha, _, pkgs)| (sha, pkgs.len()));
        let src_hashes = self.current_source_hashes(&canon);

        {
            let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
            db.upsert_workspace(&ws)?;
            for a in approvals {
                db.upsert_approval(&a)?;
            }
            for r in &historical_runs {
                if db
                    .get_run(&r.id)?
                    .is_none_or(|saved| saved.analysis_id != r.analysis_id)
                {
                    db.upsert_run(r)?;
                }
            }
            for art in &artifacts {
                db.upsert_artifact(art)?;
            }
            for p in plans {
                db.upsert_plan_revision_seed(&p)?;
            }
            for h in hyps {
                db.upsert_hypothesis_seed(&h)?;
            }
            for c in constructs {
                db.upsert_construct_seed(&c)?;
            }
            for l in seed_links.into_iter().chain(run_links) {
                db.upsert_evidence_link(&l)?;
            }
            for r in &historical_runs {
                let mut pass = build_passport(
                    &ws,
                    r,
                    &runtime,
                    &req_pkgs_refs,
                    &artifacts,
                    src_hashes.clone(),
                    format!("imported_historical:{}", r.analysis_id),
                    "imported_historical",
                );
                if let Some((ref sha, cnt)) = renv_meta {
                    attach_renv_metadata(&mut pass, Some(sha.clone()), Some(cnt));
                }
                db.upsert_passport(&pass)?;
            }
        }

        self.get_workspace_overview(&ws_id)
    }

    fn current_source_hashes(&self, root: &Path) -> BTreeMap<String, String> {
        let mut out = BTreeMap::new();
        let manifest_path = root.join("manifest.json");
        if let Ok(raw) = fs::read_to_string(manifest_path) {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                if let Some(obj) = val.get("frozen_files_sha256").and_then(|v| v.as_object()) {
                    for (k, v) in obj {
                        if let Some(s) = v.as_str() {
                            out.insert(k.clone(), s.to_string());
                        }
                    }
                }
            }
        }
        out
    }

    fn current_config_sha256(&self, root: &Path) -> Option<String> {
        let cfg = root.join("R").join("config.R");
        if cfg.is_file() {
            sha256_file(&cfg, MAX_HASH_BYTES).ok().map(|(h, _)| h)
        } else {
            None
        }
    }

    pub fn get_workspace_overview(&self, workspace_id: &str) -> CoreResult<WorkspaceOverview> {
        let (
            ws,
            runs,
            artifacts,
            approvals,
            plan_revisions,
            hypotheses,
            constructs,
            evidence_links,
            passports,
            comparisons,
            annotations,
        ) = {
            let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
            let ws = db
                .get_workspace(workspace_id)?
                .ok_or_else(|| CoreError::NotFound(format!("Workspace '{workspace_id}'")))?;
            (
                ws,
                db.list_runs(workspace_id)?,
                db.list_artifacts(workspace_id)?,
                db.list_approvals(workspace_id)?,
                db.list_plan_revisions(workspace_id)?,
                db.list_hypotheses(workspace_id)?,
                db.list_constructs(workspace_id)?,
                db.list_evidence_links(workspace_id)?,
                db.list_passports(workspace_id)?,
                db.list_comparisons(workspace_id)?,
                db.list_annotations(workspace_id)?,
            )
        };

        let root = PathBuf::from(&ws.root_path);
        let (integrity, _) = self.verify_root_manifest(&ws.id, &root);
        let mut ws_live = ws.clone();
        ws_live.health = integrity.health.clone();

        let adapter = self.registry.get(&ws.adapter_id).ok_or_else(|| {
            CoreError::UnsupportedFormat(format!("Unknown adapter '{}'", ws.adapter_id))
        })?;
        let runtime = self.get_runtime_snapshot(Some(adapter.adapter_id()));
        let active_id = self.active_run()?.map(|r| r.id);
        let cfg_sha = self.current_config_sha256(&root);

        let catalog = adapter
            .analyses_for_root(&root)
            .into_iter()
            .map(|def| {
                let gate = evaluate_analysis_gates(
                    &ws_live,
                    &def,
                    adapter,
                    &runtime,
                    &approvals,
                    &runs,
                    active_id.as_deref(),
                    None,
                    cfg_sha.as_deref(),
                );
                let rec_workers =
                    recommend_workers(def.default_workers, def.max_workers, &runtime.host);
                let latest = runs.iter().rfind(|r| r.analysis_id == def.id);
                let sci = if def.disabled_permanent && latest.is_none() {
                    ScientificStatus::Disabled
                } else {
                    latest
                        .map(|r| r.scientific_status.clone())
                        .unwrap_or(ScientificStatus::NotRun)
                };
                AnalysisCatalogItem {
                    definition: def,
                    gate,
                    recommended_workers: rec_workers,
                    scientific_status: sci,
                    latest_run_id: latest.map(|r| r.id.clone()),
                    latest_process_status: latest.map(|r| r.process_status.clone()),
                }
            })
            .collect();

        Ok(WorkspaceOverview {
            workspace: ws_live,
            integrity,
            catalog,
            runs,
            artifacts,
            approvals,
            plan_revisions,
            hypotheses,
            constructs,
            evidence_links,
            passports,
            comparisons,
            annotations,
        })
    }

    pub fn preview_command(
        &self,
        workspace_id: &str,
        analysis_id: &str,
        workers: u32,
        resume_from: Option<&str>,
    ) -> CoreResult<CommandPreview> {
        validate_identifier(analysis_id, "analysis_id")?;
        let (ws, runs, approvals) = {
            let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
            let ws = db
                .get_workspace(workspace_id)?
                .ok_or_else(|| CoreError::NotFound(format!("Workspace '{workspace_id}'")))?;
            (
                ws,
                db.list_runs(workspace_id)?,
                db.list_approvals(workspace_id)?,
            )
        };
        let root = PathBuf::from(&ws.root_path);
        let (integrity, _) = self.verify_root_manifest(&ws.id, &root);
        let mut ws_live = ws.clone();
        ws_live.health = integrity.health;

        let adapter = self
            .registry
            .get(&ws.adapter_id)
            .ok_or_else(|| CoreError::UnsupportedFormat("Unknown adapter".into()))?;
        let def = adapter
            .analyses_for_root(&root)
            .into_iter()
            .find(|a| a.id == analysis_id)
            .ok_or_else(|| {
                CoreError::InvalidArgument(format!(
                    "Disallowed or unknown analysis '{analysis_id}'"
                ))
            })?;
        validate_worker_count(workers, def.max_workers)?;

        let resume_abs = if let Some(rel) = resume_from {
            let c = canonicalize_within(&root, Path::new(rel))?;
            Some(c.display().to_string())
        } else {
            None
        };

        let runtime = self.get_runtime_snapshot(Some(adapter.adapter_id()));
        let active_id = self.active_run()?.map(|r| r.id);
        let cfg_sha = self.current_config_sha256(&root);

        let gate = evaluate_analysis_gates(
            &ws_live,
            &def,
            adapter,
            &runtime,
            &approvals,
            &runs,
            active_id.as_deref(),
            resume_from,
            cfg_sha.as_deref(),
        );

        let (runner_mode, executable, args, safety_notice) = if !runtime.r_available
            && def.is_smoke_test
            && ws_live.synthetic_fixture
        {
            (
                "deterministic_smoke_fixture".into(),
                "internal-deterministic-smoke-runner".into(),
                vec![
                    "--fixture-only".into(),
                    "--analysis".into(),
                    def.id.clone(),
                    "--workers".into(),
                    workers.to_string(),
                ],
                "Rscript not detected: runs synthetic fixture smoke test only. Zero inferential calculations or real data access.".into(),
            )
        } else {
            let bridge = self
                .bridge_script_path
                .as_ref()
                .map(|p| p.display().to_string())
                .unwrap_or_else(|| "resources/r_bridge/invoke_approved.R".into());
            let mut full_args = vec!["--vanilla".into(), bridge];
            full_args.extend(adapter.build_bridge_args_for_root(
                &def,
                &root,
                workers,
                resume_abs.as_deref(),
            ));
            (
                "rscript".into(),
                runtime.rscript_path.unwrap_or_else(|| "Rscript".into()),
                full_args,
                "Direct subprocess invocation via static audited invoke_approved.R (zero shell interpolation, zero eval/parse).".into(),
            )
        };

        Ok(CommandPreview {
            analysis_id: def.id,
            runner_mode,
            executable,
            args,
            working_dir: ws_live.root_path,
            workers,
            resume_from: resume_from.map(|s| s.to_string()),
            can_launch: gate.can_launch,
            gate,
            safety_notice,
        })
    }

    pub fn launch_run(&self, req: RunRequest) -> CoreResult<RunRecord> {
        if !req.confirmed {
            return Err(CoreError::GateBlocked(
                "Explicit researcher confirmation is required before launching any job.".into(),
            ));
        }
        validate_identifier(&req.analysis_id, "analysis_id")?;
        let _one_at_a_time = self.launch_guard.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(active) = self.active_run()? {
            return Err(CoreError::CompetingRun(active.id));
        }

        // A run is checked and recorded against R as it is now, not as it was minutes ago.
        self.forget_r_probe();
        let preview = self.preview_command(
            &req.workspace_id,
            &req.analysis_id,
            req.workers,
            req.resume_from.as_deref(),
        )?;
        if !preview.can_launch {
            let blockers: Vec<String> = preview
                .gate
                .checks
                .iter()
                .filter(|c| !matches!(c.status, GateStatus::Pass))
                .map(|c| c.title.clone())
                .collect();
            return Err(CoreError::GateBlocked(blockers.join("; ")));
        }

        let ws = self
            .db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get_workspace(&req.workspace_id)?
            .ok_or_else(|| CoreError::NotFound(req.workspace_id.clone()))?;
        let adapter = self
            .registry
            .get(&ws.adapter_id)
            .ok_or_else(|| CoreError::UnsupportedFormat("Unknown adapter".into()))?;
        let ws_root_pre = PathBuf::from(&ws.root_path);
        let def = adapter
            .analyses_for_root(&ws_root_pre)
            .into_iter()
            .find(|a| a.id == req.analysis_id)
            .ok_or_else(|| CoreError::InvalidArgument("Unknown analysis".into()))?;

        let run_id = format!("run:{}", &uuid::Uuid::new_v4().to_string()[..10]);
        let short_id = &run_id[4..12];
        let ts_slug = chrono::Utc::now().format("%Y%m%d_%H%M%S").to_string();
        let output_dir_rel = format!("outputs/{ts_slug}_{}_{short_id}", req.analysis_id);
        let log_path_rel = format!("{output_dir_rel}/run.log");
        let started_at = chrono::Utc::now().to_rfc3339();
        let ws_root = PathBuf::from(&ws.root_path);
        fs::create_dir_all(ws_root.join(&output_dir_rel))?;

        let run = RunRecord {
            id: run_id.clone(),
            workspace_id: ws.id.clone(),
            analysis_id: req.analysis_id.clone(),
            adapter_version: adapter.adapter_version().into(),
            origin: if preview.runner_mode == "deterministic_smoke_fixture" {
                "smoke_fixture".into()
            } else {
                "launched".into()
            },
            process_status: ProcessStatus::Starting,
            scientific_status: ScientificStatus::Unknown,
            runner_mode: preview.runner_mode.clone(),
            workers: req.workers,
            pid: None,
            process_start_time: None,
            executable_path: Some(preview.executable.clone()),
            output_dir_rel: Some(output_dir_rel.clone()),
            output_association: "exact".into(),
            log_path_rel: Some(log_path_rel.clone()),
            exit_code: None,
            started_at: started_at.clone(),
            finished_at: None,
            elapsed_ms: Some(0),
            purpose: if req.purpose.trim().is_empty() {
                "Explicitly confirmed run".into()
            } else {
                req.purpose.trim().to_string()
            },
            block_progress: BTreeMap::new(),
            checkpoint_count: None,
            checkpoint_total: None,
            status_markers: vec![],
            warnings: vec![],
            parent_run_id: None,
            resume_from_rel: req.resume_from.clone(),
            cancellation_supported: true,
            cancellation_note: if preview.runner_mode == "deterministic_smoke_fixture" {
                "Cooperative cancellation flag supported for fixture smoke runner.".into()
            } else if cfg!(windows) {
                "Windows Job Object tree ownership enabled (verified kill on confirmation).".into()
            } else {
                "Unix process-group cancellation with PID identity verification.".into()
            },
            error_message: None,
        };

        let runtime = self.get_runtime_snapshot(Some(adapter.adapter_id()));
        let req_pkgs_owned = adapter.required_packages_for_root(&ws_root);
        let req_pkgs_refs: Vec<&str> = req_pkgs_owned.iter().map(|s| s.as_str()).collect();
        let renv_meta = read_renv_lock(&ws_root).map(|(_, sha, _, pkgs)| (sha, pkgs.len()));
        let src_hashes = self.current_source_hashes(&ws_root);
        let mut init_passport = build_passport(
            &ws,
            &run,
            &runtime,
            &req_pkgs_refs,
            &[],
            src_hashes.clone(),
            format!("{} {}", preview.executable, preview.args.join(" ")),
            "running_unsealed",
        );
        if let Some((ref sha, cnt)) = renv_meta {
            attach_renv_metadata(&mut init_passport, Some(sha.clone()), Some(cnt));
        }

        {
            let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
            db.upsert_run(&run)?;
            db.upsert_passport(&init_passport)?;
            db.upsert_evidence_link(&EvidenceLink {
                id: format!("{}:lnk:an:{}:{}", ws.id, run.analysis_id, run.id),
                workspace_id: ws.id.clone(),
                source_type: "analysis".into(),
                source_id: run.analysis_id.clone(),
                target_type: "run".into(),
                target_id: run.id.clone(),
                relation: "executed_as".into(),
                origin: "run_orchestrator".into(),
                verification_state: "pending_review".into(),
                rationale: run.purpose.clone(),
                created_at: started_at,
            })?;
        }

        if preview.runner_mode == "deterministic_smoke_fixture" {
            let Some((_, lines, files)) =
                adapter.smoke_log_script_for_root(&ws_root, &req.analysis_id)
            else {
                return Err(CoreError::InvalidArgument(
                    "No smoke script for analysis".into(),
                ));
            };
            let flag = ActiveCancelFlag {
                cancelled: Arc::new(Mutex::new(false)),
            };
            self.cancel_flags
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .insert(run_id.clone(), flag.clone());

            let db_arc = Arc::clone(&self.db);
            let run_id_cb = run_id.clone();
            let ws_clone = ws.clone();
            let ws_root_cb = ws_root.clone();
            let out_rel_cb = output_dir_rel.clone();
            let req_pkgs = req_pkgs_owned.clone();
            let renv_meta_cb = renv_meta.clone();
            let rt_clone = runtime.clone();
            let cmd_sum = format!("{} {}", preview.executable, preview.args.join(" "));
            let start_instant = std::time::Instant::now();
            let cancel_map = Arc::clone(&self.cancel_flags);

            run_smoke_fixture_thread(
                run_id.clone(),
                ws_root,
                output_dir_rel,
                lines,
                files,
                flag,
                self.smoke_step_delay,
                move |proc_st, sci_st, blocks, cp_c, cp_t, markers, warns, exit_code| {
                    let is_done = matches!(
                        proc_st,
                        ProcessStatus::FinishedProcess
                            | ProcessStatus::Cancelled
                            | ProcessStatus::Error
                    );
                    let elapsed = start_instant.elapsed().as_millis() as u64;
                    let finished = if is_done {
                        Some(chrono::Utc::now().to_rfc3339())
                    } else {
                        None
                    };

                    let new_arts = if is_done {
                        let scanned = scan_workspace_artifacts(&ws_clone.id, &ws_root_cb, &|rel| {
                            if rel.starts_with(&format!("{out_rel_cb}/")) {
                                Some(run_id_cb.clone())
                            } else {
                                None
                            }
                        })
                        .unwrap_or_default();
                        scanned
                            .into_iter()
                            .filter(|a| a.run_id.as_deref() == Some(run_id_cb.as_str()))
                            .collect::<Vec<Artifact>>()
                    } else {
                        Vec::new()
                    };

                    {
                        let db = db_arc.lock().unwrap_or_else(|e| e.into_inner());
                        if let Ok(Some(mut cur)) = db.get_run(&run_id_cb) {
                            cur.process_status = proc_st.clone();
                            cur.scientific_status = sci_st.clone();
                            cur.block_progress = blocks.clone();
                            cur.checkpoint_count = cp_c;
                            cur.checkpoint_total = cp_t;
                            cur.status_markers = markers.clone();
                            cur.warnings = warns.clone();
                            cur.exit_code = exit_code;
                            cur.elapsed_ms = Some(elapsed);
                            cur.finished_at = finished.clone();
                            if is_done {
                                for a in &new_arts {
                                    let _ = db.upsert_artifact(a);
                                }
                                let req_refs: Vec<&str> =
                                    req_pkgs.iter().map(|s| s.as_str()).collect();
                                let mut sealed = build_passport(
                                    &ws_clone,
                                    &cur,
                                    &rt_clone,
                                    &req_refs,
                                    &new_arts,
                                    src_hashes.clone(),
                                    cmd_sum.clone(),
                                    "smoke_sealed",
                                );
                                if let Some((ref sha, cnt)) = renv_meta_cb {
                                    attach_renv_metadata(&mut sealed, Some(sha.clone()), Some(cnt));
                                }
                                let _ = db.upsert_passport(&sealed);
                            }
                            let _ = db.upsert_run(&cur);
                        }
                    }

                    if is_done {
                        cancel_map
                            .lock()
                            .unwrap_or_else(|e| e.into_inner())
                            .remove(&run_id_cb);
                    }
                },
            );
        } else {
            // Real Rscript direct process invocation (never via shell).
            let command_summary = format!("{} {}", preview.executable, preview.args.join(" "));
            let bridge_args = adapter.build_bridge_args_for_root(
                &def,
                &ws_root,
                req.workers,
                req.resume_from
                    .as_deref()
                    .and_then(|rel| canonicalize_within(&ws_root, Path::new(rel)).ok())
                    .map(|p| p.display().to_string())
                    .as_deref(),
            );
            let context = RealRunContext {
                workspace: ws,
                runtime,
                source_hashes: src_hashes,
                command_summary,
                output_dirs_before: snapshot_output_dirs(&ws_root),
                renv_meta,
            };
            return match self.start_rscript_run(&run, &preview.executable, &bridge_args, &context) {
                Ok((running, child)) => {
                    self.watch_rscript_run(running.id.clone(), child, context);
                    Ok(running)
                }
                Err(e) => {
                    self.record_failed_launch(run, &context, &e)?;
                    Err(e)
                }
            };
        }

        Ok(run)
    }

    fn start_rscript_run(
        &self,
        run: &RunRecord,
        executable: &str,
        bridge_args: &[String],
        context: &RealRunContext,
    ) -> CoreResult<(RunRecord, Child)> {
        let bridge = self.bridge_script_path.as_ref().ok_or_else(|| {
            CoreError::ProcessControl(
                "Static invoke_approved.R bridge script path not configured.".into(),
            )
        })?;
        let root = Path::new(&context.workspace.root_path);
        let log_abs = root.join(run.log_path_rel.as_deref().unwrap_or_default());
        let (mut child, start_time) =
            spawn_rscript_direct(Path::new(executable), bridge, bridge_args, root, &log_abs)?;
        let mut running = run.clone();
        running.process_status = ProcessStatus::Running;
        running.pid = Some(child.id());
        running.process_start_time = start_time;
        let stored = self
            .db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .upsert_run(&running);
        if let Err(e) = stored {
            // Never leave a process running that the app has no record of.
            let _ = child.kill();
            let _ = child.wait();
            return Err(e);
        }
        Ok((running, child))
    }

    /// Close a run whose process never started, so it cannot count as active.
    fn record_failed_launch(
        &self,
        mut run: RunRecord,
        context: &RealRunContext,
        error: &CoreError,
    ) -> CoreResult<()> {
        run.process_status = ProcessStatus::Error;
        run.scientific_status = ScientificStatus::NotRun;
        run.error_message = Some(error.to_string());
        run.finished_at = Some(chrono::Utc::now().to_rfc3339());
        let adapter = self.registry.get(&context.workspace.adapter_id);
        let passport = context.passport(&run, adapter, &[], "launch_failed");
        let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
        db.upsert_run(&run)?;
        db.upsert_passport(&passport)
    }

    /// Wait for the process in the background, then record its outcome, outputs and passport.
    fn watch_rscript_run(&self, run_id: String, mut child: Child, context: RealRunContext) {
        let db = Arc::clone(&self.db);
        let registry = Arc::clone(&self.registry);
        let started = Instant::now();
        std::thread::spawn(move || {
            let status = child.wait();
            let elapsed_ms = started.elapsed().as_millis() as u64;
            let adapter = registry.get(&context.workspace.adapter_id);
            let root = Path::new(&context.workspace.root_path);
            let stored = db
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .get_run(&run_id);
            let Ok(Some(snapshot)) = stored else {
                return;
            };

            // Read logs and hash outputs before taking the lock again; this can be slow.
            let log = match (&snapshot.log_path_rel, adapter) {
                (Some(rel), Some(ad)) => summarize_log(&root.join(rel), ad),
                _ => LogSummary::default(),
            };
            let (created_dir, association) = associate_output_dir(
                &context.output_dirs_before,
                &snapshot_output_dirs(root),
                None,
            );
            let mut owned = snapshot.clone();
            if created_dir.is_some() {
                owned.output_dir_rel = created_dir;
            }
            let owned_dirs = owned_output_dirs(&owned);
            let scan = scan_workspace_artifacts(&context.workspace.id, root, &|rel| {
                owned_dirs
                    .iter()
                    .any(|dir| rel.starts_with(&format!("{dir}/")))
                    .then(|| run_id.clone())
            });

            let db = db.lock().unwrap_or_else(|e| e.into_inner());
            let Ok(Some(mut run)) = db.get_run(&run_id) else {
                return;
            };
            run.output_dir_rel = owned.output_dir_rel;
            if association == "ambiguous" {
                run.output_association = association;
                run.warnings.push(
                    "Several new output folders appeared during this run; none was linked to it automatically. Check them manually.".into(),
                );
            }
            run.block_progress = log.block_progress;
            run.checkpoint_count = log.checkpoint_count;
            run.checkpoint_total = log.checkpoint_total;
            run.status_markers = log.status_markers;
            run.elapsed_ms = Some(elapsed_ms);
            run.finished_at = Some(chrono::Utc::now().to_rfc3339());
            let cancelled = run.process_status == ProcessStatus::Cancelled;
            match status {
                Ok(exit) => {
                    run.exit_code = exit.code();
                    if !cancelled {
                        (run.process_status, run.scientific_status) = if exit.success() {
                            (
                                ProcessStatus::FinishedProcess,
                                ScientificStatus::ReviewRequired,
                            )
                        } else {
                            (ProcessStatus::Error, ScientificStatus::Unknown)
                        };
                    }
                }
                Err(e) => {
                    run.error_message = Some(e.to_string());
                    if !cancelled {
                        run.process_status = ProcessStatus::Error;
                    }
                }
            }
            let artifacts: Vec<Artifact> = match scan {
                Ok(all) => all
                    .into_iter()
                    .filter(|a| a.run_id.as_deref() == Some(run_id.as_str()))
                    .collect(),
                Err(e) => {
                    run.warnings
                        .push(format!("Output files could not be recorded: {e}"));
                    Vec::new()
                }
            };
            for artifact in &artifacts {
                if let Err(e) = db.upsert_artifact(artifact) {
                    run.warnings.push(format!(
                        "Could not record output {}: {e}",
                        artifact.relative_path
                    ));
                }
            }
            let _ =
                db.upsert_passport(&context.passport(&run, adapter, &artifacts, "launched_sealed"));
            let _ = db.upsert_run(&run);
        });
    }

    pub fn get_run_logs(&self, run_id: &str) -> CoreResult<LogSnapshot> {
        let (run, ws) = {
            let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
            let run = db
                .get_run(run_id)?
                .ok_or_else(|| CoreError::NotFound(format!("Run '{run_id}'")))?;
            let ws = db
                .get_workspace(&run.workspace_id)?
                .ok_or_else(|| CoreError::NotFound(run.workspace_id.clone()))?;
            (run, ws)
        };
        let adapter = self.registry.get(&ws.adapter_id);
        let Some(ref lp_rel) = run.log_path_rel else {
            return Ok(LogSnapshot {
                run_id: run_id.into(),
                log_path_rel: None,
                lines: vec![],
                total_bytes: 0,
                truncated: false,
                has_partial_line: false,
                silent_seconds: 0,
                status_markers: run.status_markers,
                warnings: run.warnings,
                note: Some("No log file associated with this run.".into()),
            });
        };
        let log_abs = canonicalize_within(Path::new(&ws.root_path), Path::new(lp_rel))
            .unwrap_or_else(|_| Path::new(&ws.root_path).join(lp_rel));
        let mut map = self.tailers.lock().unwrap_or_else(|e| e.into_inner());
        let tailer = map.entry(run_id.to_string()).or_default();
        let mut snap = tailer.poll_file(&log_abs, adapter);
        snap.run_id = run_id.into();
        snap.log_path_rel = Some(lp_rel.clone());
        Ok(snap)
    }

    pub fn cancel_run(&self, run_id: &str, confirmed: bool) -> CoreResult<RunRecord> {
        if !confirmed {
            return Err(CoreError::GateBlocked(
                "Explicit confirmation required to cancel a running job.".into(),
            ));
        }
        let mut run = self
            .db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get_run(run_id)?
            .ok_or_else(|| CoreError::NotFound(run_id.into()))?;

        if !matches!(
            run.process_status,
            ProcessStatus::Queued | ProcessStatus::Starting | ProcessStatus::Running
        ) {
            return Err(CoreError::InvalidArgument("Run is not active.".into()));
        }

        if let Some(flag) = self
            .cancel_flags
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(run_id)
            .cloned()
        {
            *flag.cancelled.lock().unwrap_or_else(|e| e.into_inner()) = true;
            run.process_status = ProcessStatus::Cancelled;
            run.scientific_status = ScientificStatus::NotRun;
            run.finished_at = Some(chrono::Utc::now().to_rfc3339());
            run.warnings
                .push("Cancellation requested with explicit confirmation.".into());
            self.db
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .upsert_run(&run)?;
            return Ok(run);
        }

        if let (Some(pid), Some(start)) = (run.pid, run.process_start_time) {
            // Hold the lock so the exit watcher cannot store "Error" before "Cancelled" is saved.
            let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
            run = db
                .get_run(run_id)?
                .ok_or_else(|| CoreError::NotFound(run_id.into()))?;
            if run.process_status != ProcessStatus::Running {
                return Err(CoreError::InvalidArgument("Run is not active.".into()));
            }
            terminate_verified_process_group(pid, start, run.executable_path.as_deref())?;
            run.process_status = ProcessStatus::Cancelled;
            run.scientific_status = ScientificStatus::Unknown;
            run.finished_at = Some(chrono::Utc::now().to_rfc3339());
            run.warnings.push(
                "Verified owned process terminated after confirmation; inspect partial outputs."
                    .into(),
            );
            db.upsert_run(&run)?;
            return Ok(run);
        }

        Err(CoreError::ProcessControl(
            "Cancellation refused: no verified PID/start_time or cooperative flag available."
                .into(),
        ))
    }

    pub fn read_artifact_table(
        &self,
        artifact_id: &str,
        include_restricted: bool,
    ) -> CoreResult<ParsedTable> {
        let (art, ws) = {
            let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
            let art = db
                .get_artifact(artifact_id)?
                .ok_or_else(|| CoreError::NotFound(artifact_id.into()))?;
            let ws = db
                .get_workspace(&art.workspace_id)?
                .ok_or_else(|| CoreError::NotFound(art.workspace_id.clone()))?;
            (art, ws)
        };
        parse_csv_evidence(Path::new(&ws.root_path), &art, include_restricted)
    }

    pub fn add_plan_revision(
        &self,
        workspace_id: &str,
        version_label: &str,
        title: &str,
        notes: &str,
    ) -> CoreResult<ResearchPlanRevision> {
        let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
        let existing = db.list_plan_revisions(workspace_id)?;
        let supersedes_id = existing.last().map(|p| p.id.clone());
        let rev = ResearchPlanRevision {
            id: format!(
                "{workspace_id}:plan:{}",
                &uuid::Uuid::new_v4().to_string()[..8]
            ),
            workspace_id: workspace_id.into(),
            version_label: version_label.trim().to_string(),
            title: title.trim().to_string(),
            source_ref: "manual_append_only_revision".into(),
            source_sha256: None,
            notes: notes.trim().to_string(),
            created_at: chrono::Utc::now().to_rfc3339(),
            created_by: "researcher_manual".into(),
            supersedes_id,
        };
        // Append-only: never modifies prior plan revisions or links!
        db.insert_plan_revision_append_only(&rev)?;
        Ok(rev)
    }

    pub fn add_manual_evidence_link(
        &self,
        workspace_id: &str,
        source_type: &str,
        source_id: &str,
        target_type: &str,
        target_id: &str,
        rationale: &str,
    ) -> CoreResult<EvidenceLink> {
        if rationale.trim().is_empty() {
            return Err(CoreError::InvalidArgument(
                "Manual evidence link requires an explicit rationale.".into(),
            ));
        }
        let link = EvidenceLink {
            id: format!(
                "{workspace_id}:mlnk:{}",
                &uuid::Uuid::new_v4().to_string()[..8]
            ),
            workspace_id: workspace_id.into(),
            source_type: source_type.into(),
            source_id: source_id.into(),
            target_type: target_type.into(),
            target_id: target_id.into(),
            relation: "linked_manual".into(),
            origin: "manual_review".into(),
            verification_state: "pending_review".into(),
            rationale: rationale.trim().to_string(),
            created_at: chrono::Utc::now().to_rfc3339(),
        };
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .upsert_evidence_link(&link)?;
        Ok(link)
    }

    pub fn get_lineage(
        &self,
        workspace_id: &str,
        root_type: &str,
        root_id: &str,
    ) -> CoreResult<LineageTrace> {
        let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
        let links = db.list_evidence_links(workspace_id)?;
        let plans = db.list_plan_revisions(workspace_id)?;
        let hyps = db.list_hypotheses(workspace_id)?;
        let runs = db.list_runs(workspace_id)?;
        let arts = db.list_artifacts(workspace_id)?;
        Ok(trace_lineage(
            root_type, root_id, &links, &plans, &hyps, &runs, &arts,
        ))
    }

    pub fn diff_passports(
        &self,
        workspace_id: &str,
        left_id: &str,
        right_id: &str,
    ) -> CoreResult<PassportDiff> {
        let passports = self
            .db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .list_passports(workspace_id)?;
        let l = passports
            .iter()
            .find(|p| p.id == left_id)
            .ok_or_else(|| CoreError::NotFound(left_id.into()))?;
        let r = passports
            .iter()
            .find(|p| p.id == right_id)
            .ok_or_else(|| CoreError::NotFound(right_id.into()))?;
        Ok(compare_passports(l, r))
    }

    pub fn run_comparison(&self, spec: ComparisonSpec) -> CoreResult<ComparisonResult> {
        let (ws, left, right) = {
            let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
            let ws = db
                .get_workspace(&spec.workspace_id)?
                .ok_or_else(|| CoreError::NotFound(spec.workspace_id.clone()))?;
            let left = db
                .get_artifact(&spec.left_artifact_id)?
                .ok_or_else(|| CoreError::NotFound(spec.left_artifact_id.clone()))?;
            let right = db
                .get_artifact(&spec.right_artifact_id)?
                .ok_or_else(|| CoreError::NotFound(spec.right_artifact_id.clone()))?;
            (ws, left, right)
        };
        let res = reconcile_artifacts(Path::new(&ws.root_path), &spec, &left, &right)?;
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert_comparison(&res)?;
        Ok(res)
    }

    pub fn add_annotation(
        &self,
        workspace_id: &str,
        target_type: &str,
        target_id: &str,
        author_label: &str,
        body: &str,
    ) -> CoreResult<HumanAnnotation> {
        if body.trim().is_empty() {
            return Err(CoreError::InvalidArgument(
                "Annotation body cannot be empty.".into(),
            ));
        }
        let ann = HumanAnnotation {
            id: format!("ann:{}", &uuid::Uuid::new_v4().to_string()[..8]),
            workspace_id: workspace_id.into(),
            target_type: target_type.into(),
            target_id: target_id.into(),
            author_label: if author_label.trim().is_empty() {
                "Researcher".into()
            } else {
                author_label.trim().to_string()
            },
            body: body.trim().to_string(),
            created_at: chrono::Utc::now().to_rfc3339(),
        };
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert_annotation(&ann)?;
        Ok(ann)
    }

    pub fn generate_report(&self, workspace_id: &str, state: &str) -> CoreResult<ReportDocument> {
        let valid_state = match state {
            "draft" | "reviewed" | "exported" => state,
            _ => "draft",
        };
        let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
        let ws = db
            .get_workspace(workspace_id)?
            .ok_or_else(|| CoreError::NotFound(workspace_id.into()))?;
        let plans = db.list_plan_revisions(workspace_id)?;
        let hyps = db.list_hypotheses(workspace_id)?;
        let runs = db.list_runs(workspace_id)?;
        let arts = db.list_artifacts(workspace_id)?;
        let cmps = db.list_comparisons(workspace_id)?;
        let anns = db.list_annotations(workspace_id)?;
        Ok(compose_deterministic_report(
            &ws,
            &plans,
            &hyps,
            &runs,
            &arts,
            &cmps,
            &anns,
            valid_state,
        ))
    }

    pub fn export_report_to_path(
        &self,
        workspace_id: &str,
        dest_dir: &str,
    ) -> CoreResult<serde_json::Value> {
        let report = self.generate_report(workspace_id, "exported")?;
        let out_dir = PathBuf::from(dest_dir);
        fs::create_dir_all(&out_dir)?;
        let md_path = out_dir.join(format!(
            "thesis_studio_report_{}.md",
            &report.content_sha256[..8]
        ));
        let csv_path = out_dir.join(format!(
            "thesis_studio_evidence_{}.csv",
            &report.content_sha256[..8]
        ));
        crate::output_file::replace(&md_path, report.markdown.as_bytes())?;
        crate::output_file::replace(&csv_path, report.csv_summary.as_bytes())?;
        Ok(serde_json::json!({
            "report": report,
            "markdownPath": md_path.display().to_string(),
            "csvPath": csv_path.display().to_string(),
        }))
    }

    pub fn export_archive(
        &self,
        workspace_id: &str,
        dest_zip: &str,
        include_sensitive_private: bool,
        warning_acknowledged: bool,
    ) -> CoreResult<ExportManifest> {
        let (ws, arts, runs, passports, plans, hyps, links) = {
            let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
            let ws = db
                .get_workspace(workspace_id)?
                .ok_or_else(|| CoreError::NotFound(workspace_id.into()))?;
            (
                ws,
                db.list_artifacts(workspace_id)?,
                db.list_runs(workspace_id)?,
                db.list_passports(workspace_id)?,
                db.list_plan_revisions(workspace_id)?,
                db.list_hypotheses(workspace_id)?,
                db.list_evidence_links(workspace_id)?,
            )
        };
        archive::export_archive(
            &ws,
            &arts,
            &runs,
            &passports,
            &plans,
            &hyps,
            &links,
            Path::new(dest_zip),
            include_sensitive_private,
            warning_acknowledged,
        )
    }

    pub fn import_archive(
        &self,
        zip_path: &str,
        target_dir: &str,
    ) -> CoreResult<ArchiveImportResult> {
        archive::import_archive(Path::new(zip_path), Path::new(target_dir))
    }

    pub fn get_host_telemetry(&self) -> HostTelemetry {
        measure_host_telemetry()
    }

    pub fn db_table_names(&self) -> CoreResult<Vec<String>> {
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .table_names()
    }

    pub fn insert_run_for_test(&self, run: &RunRecord) -> CoreResult<()> {
        self.db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .upsert_run(run)
    }

    pub fn export_academic_bundle(
        &self,
        workspace_id: &str,
        dest_dir: &str,
        locale: &str,
        report_state: &str,
    ) -> CoreResult<AcademicExportResult> {
        let loc = if locale.eq_ignore_ascii_case("ar") {
            "ar"
        } else {
            "en"
        };
        let state = match report_state {
            "draft" | "reviewed" => report_state,
            _ => "draft",
        };
        let (ws, plans, hyps, runs, arts, cmps, passports, anns) = {
            let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
            let ws = db
                .get_workspace(workspace_id)?
                .ok_or_else(|| CoreError::NotFound(workspace_id.into()))?;
            (
                ws,
                db.list_plan_revisions(workspace_id)?,
                db.list_hypotheses(workspace_id)?,
                db.list_runs(workspace_id)?,
                db.list_artifacts(workspace_id)?,
                db.list_comparisons(workspace_id)?,
                db.list_passports(workspace_id)?,
                db.list_annotations(workspace_id)?,
            )
        };
        let report =
            compose_deterministic_report(&ws, &plans, &hyps, &runs, &arts, &cmps, &anns, state);
        let root_path = PathBuf::from(&ws.root_path);
        let docx_input = DocxInput {
            workspace: &ws,
            root_path: &root_path,
            plans: &plans,
            hypotheses: &hyps,
            runs: &runs,
            artifacts: &arts,
            comparisons: &cmps,
            passports: &passports,
            annotations: &anns,
            locale: loc,
            report_state: state,
        };
        let (docx_bytes, included_table_count, excluded_restricted_count) =
            generate_apa_docx_bytes(&docx_input).map_err(CoreError::UnsupportedFormat)?;
        let html_str = generate_printable_html(&docx_input);

        let docx_sha256 = sha256_bytes(&docx_bytes);
        let html_sha256 = sha256_bytes(html_str.as_bytes());

        let out_dir = PathBuf::from(dest_dir);
        fs::create_dir_all(&out_dir)?;
        let tag = &report.content_sha256[..8];
        let md_path = out_dir.join(format!("thesis_studio_report_{tag}.md"));
        let csv_path = out_dir.join(format!("thesis_studio_evidence_{tag}.csv"));
        let docx_path = out_dir.join(format!("thesis_studio_apa7_{loc}_{tag}.docx"));
        let html_path = out_dir.join(format!("thesis_studio_printable_{loc}_{tag}.html"));

        crate::output_file::replace(&md_path, report.markdown.as_bytes())?;
        crate::output_file::replace(&csv_path, report.csv_summary.as_bytes())?;
        crate::output_file::replace(&docx_path, &docx_bytes)?;
        crate::output_file::replace(&html_path, html_str.as_bytes())?;

        Ok(AcademicExportResult {
            report,
            markdown_path: md_path.display().to_string(),
            csv_path: csv_path.display().to_string(),
            docx_path: docx_path.display().to_string(),
            html_path: html_path.display().to_string(),
            docx_sha256,
            html_sha256,
            locale: loc.into(),
            included_table_count,
            excluded_restricted_count,
        })
    }

    pub fn preview_printable_html(
        &self,
        workspace_id: &str,
        locale: &str,
        report_state: &str,
    ) -> CoreResult<String> {
        let loc = if locale.eq_ignore_ascii_case("ar") {
            "ar"
        } else {
            "en"
        };
        let state = match report_state {
            "draft" | "reviewed" | "exported" => report_state,
            _ => "draft",
        };
        let (ws, plans, hyps, runs, arts, cmps, passports, anns) = {
            let db = self.db.lock().unwrap_or_else(|e| e.into_inner());
            let ws = db
                .get_workspace(workspace_id)?
                .ok_or_else(|| CoreError::NotFound(workspace_id.into()))?;
            (
                ws,
                db.list_plan_revisions(workspace_id)?,
                db.list_hypotheses(workspace_id)?,
                db.list_runs(workspace_id)?,
                db.list_artifacts(workspace_id)?,
                db.list_comparisons(workspace_id)?,
                db.list_passports(workspace_id)?,
                db.list_annotations(workspace_id)?,
            )
        };
        let root_path = PathBuf::from(&ws.root_path);
        let input = DocxInput {
            workspace: &ws,
            root_path: &root_path,
            plans: &plans,
            hypotheses: &hyps,
            runs: &runs,
            artifacts: &arts,
            comparisons: &cmps,
            passports: &passports,
            annotations: &anns,
            locale: loc,
            report_state: state,
        };
        Ok(generate_printable_html(&input))
    }

    pub fn scan_directory_for_onboarding(
        &self,
        root_path: &str,
    ) -> CoreResult<OnboardingScanResult> {
        scan_directory_for_onboarding(root_path)
    }

    pub fn generate_study_manifest(
        &self,
        req: ManifestGenerationRequest,
    ) -> CoreResult<ManifestGenerationResult> {
        generate_study_manifest(&req)
    }

    pub fn audit_workspace_environment(
        &self,
        workspace_id: &str,
    ) -> CoreResult<EnvironmentAuditReport> {
        let ws = self
            .db
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get_workspace(workspace_id)?
            .ok_or_else(|| CoreError::NotFound(workspace_id.into()))?;
        let adapter = self
            .registry
            .get(&ws.adapter_id)
            .ok_or_else(|| CoreError::UnsupportedFormat("Unknown adapter".into()))?;
        let root = PathBuf::from(&ws.root_path);
        let req_pkgs = adapter.required_packages_for_root(&root);
        let runtime = self.get_runtime_snapshot(Some(adapter.adapter_id()));
        Ok(audit_workspace_environment(
            workspace_id,
            &root,
            &req_pkgs,
            &runtime,
        ))
    }

    pub fn get_lineage_graph(&self, workspace_id: &str) -> CoreResult<LineageGraph> {
        let ov = self.get_workspace_overview(workspace_id)?;
        Ok(build_lineage_graph(
            workspace_id,
            &ov.catalog,
            &ov.plan_revisions,
            &ov.hypotheses,
            &ov.runs,
            &ov.artifacts,
            &ov.evidence_links,
        ))
    }

    pub fn search_workspace_evidence(
        &self,
        workspace_id: &str,
        query: &str,
        entity_filter: Option<&str>,
        status_filter: Option<&str>,
    ) -> CoreResult<Vec<SearchHit>> {
        let ov = self.get_workspace_overview(workspace_id)?;
        Ok(search_workspace_evidence(
            &ov,
            query,
            entity_filter,
            status_filter,
        ))
    }

    pub fn generate_advisory_explanation(
        &self,
        req: ExplainerRequest,
    ) -> CoreResult<AdvisoryExplanation> {
        let ov = self.get_workspace_overview(&req.workspace_id)?;
        let root = PathBuf::from(&ov.workspace.root_path);
        generate_advisory_explanation(&ov.workspace, &root, &ov, &req)
    }
}
