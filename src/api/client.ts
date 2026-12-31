import type { AnswerSheet, Dictionary, SheetCheck } from "../types/answerSheet";
import type { Look } from "../look";
import type {
  AcademicExportResult,
  AdapterSummary,
  AdvisoryExplanation,
  ArchiveImportResult,
  CommandPreview,
  ComparisonResult,
  ComparisonSpec,
  DemoFixture,
  EnvironmentAuditReport,
  EvidenceLink,
  ExplainerRequest,
  ExportManifest,
  HostTelemetry,
  HumanAnnotation,
  LineageGraph,
  LineageTrace,
  LogSnapshot,
  ManifestGenerationRequest,
  ManifestGenerationResult,
  OnboardingScanResult,
  ParsedTable,
  PassportDiff,
  ReportDocument,
  ResearchPlanRevision,
  RunRecord,
  RunRequest,
  RuntimeSnapshot,
  SearchHit,
  Workspace,
  WorkspaceOverview,
} from "../types/domain";
import type { AiConnection, AiPreview, AiProvider, AiReply, AiTask, ClaudeAnswer, ClaudeQuestion } from "../types/ai";
import type { CommentsFile, DataAnalysisRequest, DataAnalysisResult, DataCheck, DatasetLook, DatasetSummary, FileOnDisk, FileVersion, GroupApart, NumberCheckResult, PlanFile, Preparation, PublishedRequest, ReadAs, RCode, RCodeRequest, Reading, SpssSaved, ThesisEdit, ThesisFile, VersionChanges, WrittenAnswer } from "../types/dataAnalysis";
import type { SpssOutput, TrialFile, TrialResult } from "../types/spssFiles";
import type { FileKnown, FoundFile, PackedFile, UnpackedStudy } from "../types/studyMove";
import type { PlanResult, RehearsalPlan, SamplePlan } from "../types/planning";
import type { ColumnsLook } from "../types/columnLook";
import type { Combined, Combining } from "../types/measurements";
import type { Coverage, Frame } from "../types/coverage";
import type { Added, Addition, Progress } from "../types/responses";
import type { CommandForm, RCommand } from "../types/commands";
import type { LibraryAction, RJob, RLibrary } from "../types/scripts";
import type { SettingsFile } from "../settingsFile";
import type { SavedSession } from "../views/analysisChoices";
import type { HistoryStep } from "../views/history";
import type { OutputFile, OutputsDraft } from "../views/outputs";
import type { TemplateFile } from "../views/template";

/** What the app keeps for studies in its own database. */
type SavedPlan = "scales" | "answer_sheet" | "rehearsal" | "choice_questions" | "responses";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

/** Always the newest R for Windows. The app opens the same address, kept in src-tauri/src/start.rs. */
export const R_DOWNLOAD = "https://cloud.r-project.org/bin/windows/base/release.html";

/** How far the app is with getting R. `total` is 0 while the size is not known. */
export interface GettingR {
  running: boolean;
  step: { step: "downloading"; done: number; total: number } | { step: "installing" } | null;
  problem: "offline" | "refused" | "wrong_file" | "disk" | "installer" | "stopped" | "not_windows" | "slow" | null;
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
}

function bridgeUrl(): string {
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("bridge");
    if (q) return q;
  }
  const envUrl = import.meta.env.VITE_PREVIEW_BRIDGE_URL as string | undefined;
  return envUrl || "http://127.0.0.1:1421";
}

async function callBackend<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (isTauriRuntime()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<T>(cmd, args);
  }
  const res = await fetch(`${bridgeUrl()}/rpc`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cmd, args }),
  });
  if (!res.ok) {
    throw new Error(`Preview bridge HTTP ${res.status}`);
  }
  const payload = (await res.json()) as { ok: boolean; data?: T; error?: string };
  if (!payload.ok) {
    throw new Error(payload.error ?? "Backend error");
  }
  return payload.data as T;
}

export async function pickDirectoryDialog(title: string): Promise<string | null> {
  if (isTauriRuntime()) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const chosen = await open({ directory: true, multiple: false, title });
    return typeof chosen === "string" ? chosen : null;
  }
  return null;
}

export async function pickOpenFileDialog(title: string, ext: string, kind = ext.toUpperCase()): Promise<string | null> {
  if (isTauriRuntime()) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const chosen = await open({
      multiple: false,
      title,
      filters: [{ name: kind, extensions: [ext] }],
    });
    return typeof chosen === "string" ? chosen : null;
  }
  return null;
}

export const DATA_EXTENSIONS = ["xlsx", "xls", "xlsm", "xlsb", "ods", "csv", "tsv", "txt", "sav", "zsav", "zip"];

export async function pickDataFileDialog(title: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const chosen = await open({
    multiple: false,
    title,
    filters: [{ name: "Excel, CSV, SPSS, Zip", extensions: DATA_EXTENSIONS }],
  });
  return typeof chosen === "string" ? chosen : null;
}

/** The old kind cannot be read. The app says so, and how to make the new kind of it. */
export const SPSS_OUTPUT = ["spv", "spo"];

/** A whole study in one file (`study_pack.rs`). */
export const STUDY_PACK = "tsmove";

/** Everything that the app opens. What a file is, is known by its name afterwards. */
export async function pickAnyFileDialog(title: string, kind: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const chosen = await open({ multiple: false, title, filters: [{ name: kind, extensions: ["tsout", STUDY_PACK, "tstemplate", ...DATA_EXTENSIONS, ...SPSS_OUTPUT] }] });
  return typeof chosen === "string" ? chosen : null;
}

/** Exports of a form. Google gives a CSV file inside a zip. */
export async function pickResponsesDialog(title: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const chosen = await open({
    multiple: false,
    title,
    filters: [{ name: "Zip, CSV, Excel", extensions: ["zip", "csv", "xlsx", "xls", "xlsm", "xlsb", "ods", "tsv", "txt"] }],
  });
  return typeof chosen === "string" ? chosen : null;
}

export async function pickScriptDialog(title: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const chosen = await open({ multiple: false, title, filters: [{ name: "R", extensions: ["R", "r", "txt"] }] });
  return typeof chosen === "string" ? chosen : null;
}

export async function pickSaveFileDialog(title: string, defaultPath: string, ext: string, kind = ext.toUpperCase()): Promise<string | null> {
  if (isTauriRuntime()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    return save({
      title,
      defaultPath,
      filters: [{ name: kind, extensions: [ext] }],
    });
  }
  return null;
}

/** Whether the backend can read the order of the answers. In a project file that somebody edited, or that was damaged, anything can stand there. */
const isSound = ({ reading }: { reading?: Reading | null }) => reading?.answerOrder == null || (Number.isInteger(reading.answerOrder) && reading.answerOrder >= 0 && reading.answerOrder <= 255);
const whenSound = <T>(files: { reading?: Reading | null }[], ask: () => Promise<T>): Promise<T> => (files.every(isSound) ? ask() : Promise.reject("data_error|answer_order_damaged|"));
const readAs = ({ sheet, encoding, reading }: ReadAs) => ({ sheet: sheet ?? null, encoding: encoding ?? null, reading: reading ?? null });

export const api = {
  isTauri: isTauriRuntime,
  openDataset: (path: string, as: ReadAs = {}) => whenSound([as], () => callBackend<DatasetSummary>("open_dataset", { path, ...readAs(as) })),
  previewDataset: (path: string, as: ReadAs = {}) => whenSound([as], () => callBackend<DatasetLook>("preview_dataset", { path, ...readAs(as) })),
  openPreviewedDataset: (token: string) => callBackend<DatasetSummary>("open_previewed_dataset", { token }),
  /** Reads a file to repeat earlier analyses on; the open file stays open. */
  openRepeatDataset: (path: string | null, as: ReadAs, locale: "ar" | "en") => whenSound([as], () => callBackend<DatasetSummary>("open_repeat_dataset", { path, ...readAs(as), locale })),
  /** How files stand on the disk now; null for one that cannot be read. `known`: contents that need no reading. */
  filesNow: (files: (ReadAs & { path: string; known: string[] })[]) => {
    // One file whose reading is damaged says nothing about the others.
    const sound = files.filter(isSound);
    const found = callBackend<(FileOnDisk | null)[]>("files_now", { files: sound.map(({ path, known, ...as }) => ({ path, known, ...readAs(as) })) });
    return sound.length === files.length ? found : found.then((now) => files.map((f) => (isSound(f) ? (now[sound.indexOf(f)] ?? null) : null)));
  },
  openSampleDataset: (locale: "ar" | "en", reading: Reading | null) => whenSound([{ reading }], () => callBackend<DatasetSummary>("open_sample_dataset", { reading, locale })),
  /** What the data would look like. The open data stay as they are. */
  tryPreparation: (token: string, preparation: Preparation) => callBackend<DatasetSummary>("try_preparation", { token, preparation }),
  /** By the key of an axis: its items that seem to run against the others. */
  itemDirections: (token: string, preparation: Preparation) => callBackend<Record<string, string[]>>("item_directions", { token, preparation }),
  prepareDataset: (token: string, preparation: Preparation) => callBackend<DatasetSummary>("prepare_dataset", { token, preparation }),
  writtenAnswers: (token: string, column: string) => callBackend<{ answers: WrittenAnswer[]; blank: number }>("written_answers", { token, column }),
  lookAtColumns: (token: string, columns: string[]) => callBackend<ColumnsLook>("look_at_columns", { token, columns }),
  saveDataset: (token: string, destPath: string) => callBackend<SpssSaved>("save_dataset", { token, destPath }),
  checkDataset: (token: string) => callBackend<DataCheck>("check_dataset", { token }),
  saveAnalysisSession: (session: SavedSession | null) => callBackend<void>("save_analysis_session", { session }),
  loadAnalysisSession: () => callBackend<unknown>("load_analysis_session"),
  /** `kept`: everything is written, so the window may go. */
  finishClosing: (kept: boolean) => callBackend<void>("finish_closing", { kept }),
  saveOutputsDraft: (draft: Omit<OutputsDraft, "unread">) => callBackend<void>("save_outputs_draft", { draft }),
  loadOutputsDraft: () => callBackend<unknown>("load_outputs_draft"),
  saveAnalysisHistory: (steps: HistoryStep[]) => callBackend<void>("save_analysis_history", { steps }),
  loadAnalysisHistory: () => callBackend<unknown>("load_analysis_history"),
  /** `replaces`: when the file was saved that this one takes the place of. Another one that is there by now stays. */
  saveOutputFile: (path: string, doc: OutputFile, replaces: string | null = null) => callBackend<void>("save_output_file", { path, doc, replaces }),
  /** The settings have a file of their own kind, written and checked in the same way. */
  saveSettingsFile: (path: string, doc: SettingsFile) => callBackend<void>("save_output_file", { path, doc }),
  saveTemplateFile: (path: string, doc: TemplateFile) => callBackend<void>("save_output_file", { path, doc }),
  openOutputFile: (path: string) => callBackend<unknown>("open_output_file", { path }),
  /** A name that no file has yet, for the second copy of a file. */
  freePath: (path: string, ending: string) => callBackend<string>("free_path", { path, ending }),
  /** Opens a file that the app saved, in the program of its kind. The app refuses any other path. */
  openSaved: (path: string) => callBackend<void>("open_saved", { path }),
  /** Shows a saved file in its folder. */
  showSaved: (path: string) => callBackend<void>("show_saved", { path }),
  /** The lines of a research plan or a questionnaire. */
  readPlan: (path: string) => callBackend<PlanFile>("read_plan", { path }),
  readThesis: (path: string) => callBackend<ThesisFile>("read_thesis", { path }),
  readComments: (path: string) => callBackend<CommentsFile>("read_comments", { path }),
  writeThesisCopy: (path: string, dest: string, sha256: string, edits: ThesisEdit[]) => callBackend<void>("write_thesis_copy", { path, dest, sha256, edits }),
  saveTrialCommands: (dest: string) => callBackend<void>("save_trial_commands", { dest }),
  openTrialOutput: (path: string) => callBackend<TrialFile>("open_trial_output", { path }),
  compareWithSpss: (path: string, id: string) => callBackend<TrialResult>("compare_with_spss", { path, id }),
  readSpssOutput: (path: string) => callBackend<SpssOutput>("read_spss_output", { path }),
  runNumberCheck: (id: string) => callBackend<NumberCheckResult>("run_number_check", { id }),
  /** What the app keeps for the person, apart from any data file. */
  savePlan: (kind: SavedPlan, plan: unknown) => callBackend<void>("save_plan", { kind, plan }),
  loadPlan: (kind: SavedPlan) => callBackend<unknown>("load_plan", { kind }),
  /** Writes the empty sheet as .xlsx or .csv, or the meaning of its columns as .json. */
  saveAnswerSheet: (destPath: string, sheet: AnswerSheet) => callBackend<void>("save_answer_sheet", { destPath, sheet }),
  openDictionary: (path: string) => callBackend<Dictionary>("open_dictionary", { path }),
  /** Compares a filled sheet with its study. The file is only read. */
  checkAnswerSheet: (path: string, sheet: string | null, dictionary: Dictionary) => callBackend<SheetCheck>("check_answer_sheet", { path, sheet, dictionary }),
  // `run` is a name of its own for a calculation, or for several in a row, that stopAnalysis can end.
  planSampleSize: (plan: SamplePlan, run?: string) => callBackend<PlanResult>("plan_sample_size", { plan, run }),
  rehearseStudy: (plan: RehearsalPlan, run?: string) => callBackend<PlanResult>("rehearse_study", { plan, run }),
  runDataAnalysis: (request: DataAnalysisRequest, run?: string) => callBackend<DataAnalysisResult>("run_data_analysis", { request, run }),
  /** Ends the calculation with everything it started. It then fails with the code "stopped", also when it has not begun yet. */
  stopAnalysis: (run: string) => callBackend<null>("stop_analysis", { run }),
  /** How many samples of a long calculation are done, and of how many. Null when it does not say. */
  analysisProgress: (run: string) => callBackend<[done: number, all: number] | null>("analysis_progress", { run }),
  /** How many people the analysis would have in each group of this column. Nothing is calculated. */
  groupsApart: (request: DataAnalysisRequest, column: string) => callBackend<GroupApart[]>("groups_apart", { request, column }),
  /** A saved result as an R script. The app runs it and compares every number first. */
  rCode: (ask: RCodeRequest) => whenSound([ask], () => callBackend<RCode>("r_code", { ask })),
  /** Saves the script and its data beside it; gives the name of the data file. */
  saveRCode: (ask: RCodeRequest, destPath: string) => whenSound([ask], () => callBackend<string>("save_r_code", { ask, destPath })),
  /** Texts with their names as one ZIP. The app adds the script that runs all the others and the list of checksums. */
  saveEvidencePack: (destPath: string, files: { name: string; text: string }[], locale: "ar" | "en") => callBackend<void>("save_evidence_pack", { destPath, files, locale }),
  /** Where data files are: in their places, or in the folder `beside` with the same name and contents. */
  findStudyFiles: (files: FileKnown[], beside: string | null = null) => callBackend<FoundFile[]>("find_study_files", { files, beside }),
  /** `doc` is the thesis as it would be saved under `name`. The app takes the folders out of it and adds the list with the checksums. */
  saveStudyPack: (destPath: string, name: string, doc: OutputFile, files: PackedFile[], about: Record<string, unknown>) => callBackend<void>("save_study_pack", { destPath, name, doc, files, about }),
  /** Compares everything with the list, and puts it in a new folder inside `into`. */
  openStudyPack: (path: string, into: string) => callBackend<UnpackedStudy>("open_study_pack", { path, into }),
  analysePublished: (request: PublishedRequest, run?: string) => callBackend<DataAnalysisResult>("analyse_published", { request, run }),
  /** One Word, Excel or PDF file, as the ending of the name says. Called through saveReports, which adds the drawings. */
  exportReports: (destPath: string, docs: unknown[], look: Look) => callBackend<void>("export_reports", { destPath, docs, look }),
  /** The pages of the same results as a PDF. Called through countPages, which adds the drawings. */
  countPages: (docs: unknown[], look: Look) => callBackend<number>("count_pages", { docs, look }),
  /** Called through saveDeck, which adds the drawings. */
  exportSlides: (destPath: string, deck: { locale: string; slides: unknown[] }) => callBackend<void>("export_slides", { destPath, deck }),
  responsesProgress: (path: string, group: string | null) => callBackend<Progress>("responses_progress", { path, group }),
  /** Counts only: no code, address or row comes back. */
  responsesCoverage: (path: string, frame: Frame) => callBackend<Coverage>("responses_coverage", { path, frame }),
  previewResponses: (addition: Addition) => callBackend<Added>("preview_responses", { addition }),
  addResponses: (addition: Addition, seen: Added["look"]) => callBackend<{ sha256: string; added: Added }>("add_responses", { addition, seen }),
  /** What one file of several measurements would hold. Writes nothing. */
  previewMeasurements: (how: Combining) => whenSound(how.times, () => callBackend<Combined>("preview_measurements", { how })),
  combineMeasurements: (how: Combining, dest: string, seen: string[]) => whenSound(how.times, () => callBackend<{ sha256: string; combined: Combined }>("combine_measurements", { how, dest, seen })),
  /** What changed between two files. `by`: the column that names each row, "" for the contents, null to find the better way. */
  compareVersions: (old: FileVersion, newer: FileVersion, by: string | null, locale: "ar" | "en") =>
    whenSound([old, newer], () => callBackend<VersionChanges>("compare_versions", { old, new: newer, by, locale })),
  listWorkspaces: () => callBackend<Workspace[]>("list_workspaces"),
  listDemoFixtures: () => callBackend<DemoFixture[]>("list_demo_fixtures"),
  registerWorkspace: (rootPath: string) => callBackend<WorkspaceOverview>("register_workspace", { rootPath }),
  getWorkspaceOverview: (workspaceId: string) =>
    callBackend<WorkspaceOverview>("get_workspace_overview", { workspaceId }),
  getRuntimeSnapshot: (adapterId?: string) =>
    callBackend<RuntimeSnapshot>("get_runtime_snapshot", { adapterId: adapterId ?? null }),
  setRscriptPath: (path: string | null) => callBackend<RuntimeSnapshot>("set_rscript_path", { path }),
  /** Downloads R from its official site and starts R's own installer. Only after the person pressed the button for it. */
  startGetR: () => callBackend<void>("start_get_r"),
  getRProgress: () => callBackend<GettingR>("get_r_progress"),
  stopGetR: () => callBackend<void>("stop_get_r"),
  /** Opens the browser, for a person who installs R by hand. */
  openRDownload: async (): Promise<void> => {
    if (isTauriRuntime()) return callBackend<void>("open_r_download");
    window.open(R_DOWNLOAD, "_blank", "noopener");
  },
  listAdapters: () => callBackend<AdapterSummary[]>("list_adapters"),
  getActiveRun: () => callBackend<RunRecord | null>("get_active_run"),
  previewCommand: (workspaceId: string, analysisId: string, workers: number, resumeFrom?: string | null) =>
    callBackend<CommandPreview>("preview_command", {
      workspaceId,
      analysisId,
      workers,
      resumeFrom: resumeFrom ?? null,
    }),
  launchRun: (request: RunRequest) => callBackend<RunRecord>("launch_run", { request }),
  getRunLogs: (runId: string) => callBackend<LogSnapshot>("get_run_logs", { runId }),
  cancelRun: (runId: string, confirmed: boolean) =>
    callBackend<RunRecord>("cancel_run", { runId, confirmed }),
  readArtifactTable: (artifactId: string, includeRestricted = false) =>
    callBackend<ParsedTable>("read_artifact_table", { artifactId, includeRestricted }),
  getLineage: (workspaceId: string, rootType: string, rootId: string) =>
    callBackend<LineageTrace>("get_lineage", { workspaceId, rootType, rootId }),
  addPlanRevision: (workspaceId: string, versionLabel: string, title: string, notes: string) =>
    callBackend<ResearchPlanRevision>("add_plan_revision", { workspaceId, versionLabel, title, notes }),
  addManualEvidenceLink: (
    workspaceId: string,
    sourceType: string,
    sourceId: string,
    targetType: string,
    targetId: string,
    rationale: string,
  ) =>
    callBackend<EvidenceLink>("add_manual_evidence_link", {
      workspaceId,
      sourceType,
      sourceId,
      targetType,
      targetId,
      rationale,
    }),
  diffPassports: (workspaceId: string, leftId: string, rightId: string) =>
    callBackend<PassportDiff>("diff_passports", { workspaceId, leftId, rightId }),
  runComparison: (spec: ComparisonSpec) => callBackend<ComparisonResult>("run_comparison", { spec }),
  addAnnotation: (
    workspaceId: string,
    targetType: string,
    targetId: string,
    authorLabel: string,
    body: string,
  ) =>
    callBackend<HumanAnnotation>("add_annotation", {
      workspaceId,
      targetType,
      targetId,
      authorLabel,
      body,
    }),
  generateReport: (workspaceId: string, reportState: string) =>
    callBackend<ReportDocument>("generate_report", { workspaceId, reportState }),
  exportReportToPath: (workspaceId: string, destDir: string) =>
    callBackend<{ report: ReportDocument; markdownPath: string; csvPath: string }>(
      "export_report_to_path",
      { workspaceId, destDir },
    ),
  exportArchive: (
    workspaceId: string,
    destZip: string,
    includeSensitivePrivate: boolean,
    warningAcknowledged: boolean,
  ) =>
    callBackend<ExportManifest>("export_archive", {
      workspaceId,
      destZip,
      includeSensitivePrivate,
      warningAcknowledged,
    }),
  importArchive: (zipPath: string, targetDir: string) =>
    callBackend<ArchiveImportResult>("import_archive", { zipPath, targetDir }),
  getHostTelemetry: () => callBackend<HostTelemetry>("get_host_telemetry"),
  exportAcademicBundle: (workspaceId: string, destDir: string, locale: "en" | "ar", reportState: "draft" | "reviewed") =>
    callBackend<AcademicExportResult>("export_academic_bundle", { workspaceId, destDir, locale, reportState }),
  previewPrintableHtml: (workspaceId: string, locale: "en" | "ar", reportState: string) =>
    callBackend<string>("preview_printable_html", { workspaceId, locale, reportState }),
  scanDirectoryForOnboarding: (rootPath: string) =>
    callBackend<OnboardingScanResult>("scan_directory_for_onboarding", { rootPath }),
  generateStudyManifest: (request: ManifestGenerationRequest) =>
    callBackend<ManifestGenerationResult>("generate_study_manifest", { request }),
  auditWorkspaceEnvironment: (workspaceId: string) =>
    callBackend<EnvironmentAuditReport>("audit_workspace_environment", { workspaceId }),
  getLineageGraph: (workspaceId: string) =>
    callBackend<LineageGraph>("get_lineage_graph", { workspaceId }),
  searchWorkspaceEvidence: (
    workspaceId: string,
    query: string,
    entityFilter?: string,
    statusFilter?: string,
  ) =>
    callBackend<SearchHit[]>("search_workspace_evidence", {
      workspaceId,
      query,
      entityFilter: entityFilter ?? null,
      statusFilter: statusFilter ?? null,
    }),
  generateAdvisoryExplanation: (request: ExplainerRequest) =>
    callBackend<AdvisoryExplanation>("generate_advisory_explanation", { request }),
  // The person's own R scripts and libraries. A job is started, then asked about until it has an outcome.
  startScript: (code: string, token: string | null) => callBackend<null>("start_script", { code, token }),
  startLibraryJob: (action: LibraryAction, names: string[]) => callBackend<null>("start_library_job", { action, names }),
  getRJob: () => callBackend<RJob | null>("get_r_job"),
  stopRJob: () => callBackend<null>("stop_r_job"),
  /** `data`: an SVG file as text, or a PNG in base64. */
  savePicture: (destPath: string, data: string) => callBackend<null>("save_picture", { destPath, data }),
  saveScriptFile: (name: string, destPath: string) => callBackend<null>("save_script_file", { name, destPath }),
  listLibraries: () => callBackend<RLibrary[]>("list_libraries"),
  listCommands: () => callBackend<RCommand[]>("list_commands"),
  commandForms: (library: string, name: string) => callBackend<CommandForm[]>("command_forms", { library, name }),
  readScriptFile: (path: string) => callBackend<string>("read_script_file", { path }),
  writeScriptFile: (path: string, code: string) => callBackend<null>("write_script_file", { path, code }),
  // The optional AI assistant. Only `aiModels` and `aiAsk` contact a service.
  aiHasKey: (provider: AiProvider) => callBackend<boolean>("ai_has_key", { provider }),
  aiSaveKey: (provider: AiProvider, key: string) => callBackend<null>("ai_save_key", { provider, key }),
  aiDeleteKey: (provider: AiProvider) => callBackend<null>("ai_delete_key", { provider }),
  aiModels: (connection: AiConnection) => callBackend<string[]>("ai_models", { connection }),
  aiPreview: (task: AiTask) => callBackend<AiPreview>("ai_preview", { task }),
  aiAsk: (connection: AiConnection, task: AiTask) => callBackend<AiReply>("ai_ask", { connection, task }),
  // The way for an assistant app, on this computer only.
  linkStart: () => callBackend<null>("link_start"),
  linkStop: () => callBackend<null>("link_stop"),
  /** Waits up to 20 seconds for a question. */
  linkTake: () => callBackend<ClaudeQuestion[]>("link_take"),
  linkAnswer: (id: number, answer: ClaudeAnswer) => callBackend<null>("link_answer", { id, answer }),
  /** What starts the same server in an app that asks for a command. */
  linkServer: () => callBackend<{ command: string; args: string[] }>("link_server"),
  linkExtension: (dest: string) => callBackend<null>("link_extension", { dest }),
};
