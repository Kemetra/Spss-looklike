export type WorkspaceHealth = "ready" | "hold" | "incomplete";
export type GateCategory =
  | "operational"
  | "provenance"
  | "academic_approval"
  | "technical_admissibility"
  | "interpretation_review";
export type GateStatus = "pass" | "blocked" | "review_required" | "unknown" | "disabled";
export type ProcessStatus =
  | "queued"
  | "starting"
  | "running"
  | "finished_process"
  | "interrupted"
  | "cancelled"
  | "error"
  | "unknown_recovery_required";
export type ScientificStatus =
  | "verified"
  | "review_required"
  | "inadmissible"
  | "not_run"
  | "unknown"
  | "disabled";
export type ArtifactSensitivity =
  | "aggregate_non_sensitive"
  | "restricted_confidential"
  | "metadata_only_binary";
export type ComparabilityCategory =
  | "directly_comparable"
  | "descriptive_side_by_side_different_estimands"
  | "unknown_or_insufficient_metadata";

export interface Workspace {
  id: string;
  studyId: string;
  title: string;
  titleAr?: string | null;
  rootPath: string;
  adapterId: string;
  adapterVersion: string;
  syntheticFixture: boolean;
  freezeId?: string | null;
  manifestSha256?: string | null;
  health: WorkspaceHealth;
  fieldworkWindow?: string | null;
  expectedCounts: Record<string, number>;
  observedCounts: Record<string, number>;
  registeredAt: string;
  lastVerifiedAt?: string | null;
}

export interface FileVerificationEntry {
  relativePath: string;
  expectedSha256: string;
  actualSha256?: string | null;
  status: string;
  sizeBytes?: number | null;
}

export interface WorkspaceIntegrityReport {
  workspaceId: string;
  health: WorkspaceHealth;
  checkedAt: string;
  manifestSha256?: string | null;
  files: FileVerificationEntry[];
  notes: string[];
}

export interface HostTelemetry {
  scope: string;
  os: string;
  arch: string;
  physicalCores: number;
  logicalThreads: number;
  totalMemoryMib: number;
  usedMemoryMib: number;
  availableMemoryMib: number;
  cpuUsagePercent: number;
  measuredAt: string;
  memoryPressure: string;
}

export interface RPackageInfo {
  name: string;
  version: string;
}

export interface RuntimeSnapshot {
  rAvailable: boolean;
  /** Why R cannot be used. */
  rProblem?: "missing" | "too_old" | "broken" | null;
  rscriptPath?: string | null;
  rVersion?: string | null;
  blasInfo?: string | null;
  lapackInfo?: string | null;
  packages: RPackageInfo[];
  missingRequiredPackages: string[];
  detectionNote: string;
  measuredAt: string;
  host: HostTelemetry;
}

export interface GateCheck {
  category: GateCategory;
  status: GateStatus;
  title: string;
  detail: string;
  blockingSource?: string | null;
  evidenceTimestamp?: string | null;
  nextSafeAction: string;
  responsibleHuman: string;
}

export interface GateEvaluation {
  analysisId: string;
  overallStatus: GateStatus;
  canLaunch: boolean;
  checks: GateCheck[];
  evaluatedAt: string;
}

export interface ApprovalEvidence {
  id: string;
  workspaceId: string;
  analysisId: string;
  flagName: string;
  recordedValue: string;
  sourceOrigin: string;
  reviewerRef?: string | null;
  recordedAt?: string | null;
  note: string;
}

export interface AnalysisDefinition {
  id: string;
  adapterId: string;
  stageCode: string;
  orderIndex: number;
  category: string;
  title: string;
  titleAr: string;
  scientificReference: string;
  entrypoint: string;
  isSmokeTest: boolean;
  supportsResume: boolean;
  disabledPermanent: boolean;
  disabledReason?: string | null;
  dependencies: string[];
  requiredPackages: string[];
  defaultWorkers: number;
  maxWorkers: number;
  resourceNote: string;
  expectedArtifacts: string[];
  approvalFlag?: string | null;
  description: string;
}

export interface AnalysisCatalogItem {
  definition: AnalysisDefinition;
  gate: GateEvaluation;
  recommendedWorkers: number;
  scientificStatus: ScientificStatus;
  latestRunId?: string | null;
  latestProcessStatus?: ProcessStatus | null;
}

export interface CommandPreview {
  analysisId: string;
  runnerMode: string;
  executable: string;
  args: string[];
  workingDir: string;
  workers: number;
  resumeFrom?: string | null;
  canLaunch: boolean;
  gate: GateEvaluation;
  safetyNotice: string;
}

export interface RunRequest {
  workspaceId: string;
  analysisId: string;
  workers: number;
  resumeFrom?: string | null;
  purpose: string;
  confirmed: boolean;
  exploratoryAck?: boolean | null;
}

export interface RunRecord {
  id: string;
  workspaceId: string;
  analysisId: string;
  adapterVersion: string;
  origin: string;
  processStatus: ProcessStatus;
  scientificStatus: ScientificStatus;
  runnerMode: string;
  workers: number;
  pid?: number | null;
  processStartTime?: number | null;
  executablePath?: string | null;
  outputDirRel?: string | null;
  outputAssociation: string;
  logPathRel?: string | null;
  exitCode?: number | null;
  startedAt: string;
  finishedAt?: string | null;
  elapsedMs?: number | null;
  purpose: string;
  blockProgress: Record<string, string>;
  checkpointCount?: number | null;
  checkpointTotal?: number | null;
  statusMarkers: string[];
  warnings: string[];
  parentRunId?: string | null;
  resumeFromRel?: string | null;
  cancellationSupported: boolean;
  cancellationNote: string;
  errorMessage?: string | null;
}

export interface LogSnapshot {
  runId: string;
  logPathRel?: string | null;
  lines: string[];
  totalBytes: number;
  truncated: boolean;
  hasPartialLine: boolean;
  silentSeconds: number;
  statusMarkers: string[];
  warnings: string[];
  note?: string | null;
}

export interface Artifact {
  id: string;
  workspaceId: string;
  runId?: string | null;
  artifactType: string;
  relativePath: string;
  sha256: string;
  sizeBytes: number;
  sensitivity: ArtifactSensitivity;
  parserStatus: string;
  parserNote?: string | null;
  rowCount?: number | null;
  schemaKind?: string | null;
  unitsHint?: string | null;
  recordedAt: string;
}

export interface ParsedCell {
  raw: string;
  numeric?: number | null;
  isNa: boolean;
}

export interface ParsedTable {
  artifactId: string;
  relativePath: string;
  sha256: string;
  schemaKind: string;
  sensitivity: ArtifactSensitivity;
  headers: string[];
  rows: ParsedCell[][];
  totalRows: number;
  truncated: boolean;
  warnings: string[];
  malformedRows: number;
  sourceRunId?: string | null;
  estimatorSummary?: string | null;
  sampleNSummary?: string | null;
}

export interface ResearchPlanRevision {
  id: string;
  workspaceId: string;
  versionLabel: string;
  title: string;
  sourceRef: string;
  sourceSha256?: string | null;
  notes: string;
  createdAt: string;
  createdBy: string;
  supersedesId?: string | null;
}

export interface ResearchHypothesis {
  id: string;
  workspaceId: string;
  planRevisionId: string;
  code: string;
  questionCode?: string | null;
  statement: string;
  statementAr?: string | null;
  sourceRef: string;
  constructs: string[];
  statusLabel: string;
}

export interface ConstructDefinition {
  id: string;
  workspaceId: string;
  code: string;
  label: string;
  labelAr?: string | null;
  role: string;
  scaleNote: string;
  scoringRef: string;
  itemCount?: number | null;
}

export interface EvidenceLink {
  id: string;
  workspaceId: string;
  sourceType: string;
  sourceId: string;
  targetType: string;
  targetId: string;
  relation: string;
  origin: string;
  verificationState: string;
  rationale: string;
  createdAt: string;
}

export interface LineageNode {
  entityType: string;
  entityId: string;
  label: string;
  sublabel: string;
  status: string;
  relation: string;
  verificationState: string;
}

export interface LineageTrace {
  rootType: string;
  rootId: string;
  upstream: LineageNode[];
  downstream: LineageNode[];
  missingLinks: string[];
}

export interface ReproducibilityPassport {
  id: string;
  workspaceId: string;
  runId: string;
  schemaVersion: string;
  origin: string;
  adapterId: string;
  adapterVersion: string;
  analysisId: string;
  rVersion?: string | null;
  osArch: string;
  blasLapack?: string | null;
  relevantPackages: Record<string, string>;
  seedRng?: string | null;
  commandSummary: string;
  workers: number;
  sourceHashes: Record<string, string>;
  artifactHashes: Record<string, string>;
  parentCheckpoint?: string | null;
  startedAt: string;
  sealedAt?: string | null;
  unknownFields: string[];
  renvLockSha256?: string | null;
  lockedPackagesCount?: number | null;
  passportSha256: string;
}

export interface PassportFieldDiff {
  field: string;
  leftValue: string;
  rightValue: string;
  classification: string;
}

export interface PassportDiff {
  leftId: string;
  rightId: string;
  overall: string;
  diffs: PassportFieldDiff[];
  caveat: string;
}

export interface ComparisonSpec {
  workspaceId: string;
  purpose: string;
  leftArtifactId: string;
  rightArtifactId: string;
  declaredTolerance?: number | null;
  leftSeFilter?: string | null;
  rightSeFilter?: string | null;
}

export interface ComparisonRow {
  modelId: string;
  termId: string;
  termLabel: string;
  statisticKey: string;
  leftRaw?: string | null;
  rightRaw?: string | null;
  leftNumeric?: number | null;
  rightNumeric?: number | null;
  absDiff?: number | null;
  matchStatus: string;
}

export interface ComparisonResult {
  id: string;
  workspaceId: string;
  purpose: string;
  category: ComparabilityCategory;
  declaredTolerance?: number | null;
  leftSource: string;
  rightSource: string;
  leftSha256: string;
  rightSha256: string;
  leftMeta: Record<string, string>;
  rightMeta: Record<string, string>;
  metadataDifferences: string[];
  rows: ComparisonRow[];
  limitations: string[];
  createdAt: string;
}

export interface ExportManifest {
  schemaVersion: string;
  exportId: string;
  workspaceId: string;
  studyId: string;
  adapterId: string;
  adapterVersion: string;
  confidentiality: string;
  createdAt: string;
  includesRawData: boolean;
  includesExecutableScripts: boolean;
  files: Record<string, string>;
  omissions: string[];
  sourceDependencies: string[];
}

export interface ArchiveImportResult {
  workspaceId?: string | null;
  destinationPath: string;
  filesVerified: number;
  manifest: ExportManifest;
  warnings: string[];
  sourceDataStatus: string;
}

export interface HumanAnnotation {
  id: string;
  workspaceId: string;
  targetType: string;
  targetId: string;
  authorLabel: string;
  body: string;
  createdAt: string;
}

export interface ReportDocument {
  id: string;
  workspaceId: string;
  title: string;
  state: string;
  generatedAt: string;
  markdown: string;
  csvSummary: string;
  sourceArtifactIds: string[];
  sourceRunIds: string[];
  hypothesisIds: string[];
  warnings: string[];
  contentSha256: string;
  confidentialityNotice: string;
}

export interface WorkspaceOverview {
  workspace: Workspace;
  integrity: WorkspaceIntegrityReport;
  catalog: AnalysisCatalogItem[];
  runs: RunRecord[];
  artifacts: Artifact[];
  approvals: ApprovalEvidence[];
  planRevisions: ResearchPlanRevision[];
  hypotheses: ResearchHypothesis[];
  constructs: ConstructDefinition[];
  evidenceLinks: EvidenceLink[];
  passports: ReproducibilityPassport[];
  comparisons: ComparisonResult[];
  annotations: HumanAnnotation[];
}

export interface AdapterSummary {
  adapterId: string;
  adapterVersion: string;
  displayName: string;
  analysisCount: number;
  analysisIds: string[];
}

export interface DemoFixture {
  label: string;
  path: string;
}

export type NavSection = "home" | "map" | "writing" | "plan" | "data" | "scripts" | "outputs" | "thesis" | "chapter" | "viva" | "papers" | "versions" | "comments" | "prior" | "words" | "reporting" | "ask" | "research" | "analysis" | "results" | "evidence" | "settings" | "checks";

export interface FocusTarget {
  section: NavSection;
  tab?: string;
  analysisId?: string;
  runId?: string;
  artifactId?: string;
  lineageType?: string;
  lineageId?: string;
}

export interface AcademicExportResult {
  report: ReportDocument;
  markdownPath: string;
  csvPath: string;
  docxPath: string;
  htmlPath: string;
  docxSha256: string;
  htmlSha256: string;
  locale: string;
  includedTableCount: number;
  excludedRestrictedCount: number;
}

export interface OnboardingCandidateFile {
  relativePath: string;
  sizeBytes: number;
  sha256: string;
  category: string;
  recommended: boolean;
}

export interface OnboardingScanResult {
  rootPath: string;
  suggestedAdapterId: string;
  hasExistingManifest: boolean;
  hasStudyConfig: boolean;
  hasRenvLock: boolean;
  outputDirCount: number;
  candidateFiles: OnboardingCandidateFile[];
  excludedNotes: string[];
}

export interface ManifestGenerationRequest {
  rootPath: string;
  studyId: string;
  title: string;
  titleAr?: string | null;
  adapterId: string;
  freezeId?: string | null;
  fieldworkWindow?: string | null;
  frozenRelativePaths: string[];
  expectedCounts: Record<string, number>;
  overwrite: boolean;
  createStarterStudyConfig: boolean;
}

export interface ManifestGenerationResult {
  manifestPath: string;
  manifestSha256: string;
  studyConfigPath?: string | null;
  hashedFileCount: number;
  previewJson: string;
}

export interface PackageAuditItem {
  name: string;
  requiredVersion?: string | null;
  installedVersion?: string | null;
  source: string;
  status: string;
}

export interface EnvironmentAuditReport {
  workspaceId: string;
  rAvailable: boolean;
  rVersionInstalled?: string | null;
  rVersionLocked?: string | null;
  rVersionStatus: string;
  renvLockPath?: string | null;
  renvLockSha256?: string | null;
  packages: PackageAuditItem[];
  matchedCount: number;
  mismatchCount: number;
  missingCount: number;
  suggestedRCommands: string[];
  safetyNotice: string;
  auditedAt: string;
}

export interface LineageGraphNode {
  key: string;
  entityType: string;
  entityId: string;
  label: string;
  sublabel: string;
  status: string;
  column: number;
}

export interface LineageGraphEdge {
  sourceKey: string;
  targetKey: string;
  relation: string;
  verificationState: string;
}

export interface LineageGraph {
  workspaceId: string;
  nodes: LineageGraphNode[];
  edges: LineageGraphEdge[];
}

export interface SearchHit {
  entityType: string;
  entityId: string;
  title: string;
  subtitle: string;
  status: string;
  snippet: string;
  navSection: NavSection;
  navTab?: string | null;
}

export interface ExplainerRequest {
  workspaceId: string;
  targetType: "workspace" | "artifact" | "comparison";
  targetId?: string | null;
  locale: "en" | "ar";
  mode: "deterministic_offline" | "local_ollama_http";
  localLlmUrl?: string | null;
  localLlmModel?: string | null;
  optInAcknowledged: boolean;
}

export interface ExplainerCitation {
  entityType: string;
  entityId: string;
  relativePath?: string | null;
  sha256Prefix?: string | null;
}

export interface AdvisoryExplanation {
  id: string;
  advisoryOnly: boolean;
  mode: string;
  locale: string;
  targetType: string;
  targetLabel: string;
  plainExplanation: string;
  academicDraftParagraph: string;
  methodologicalCaveats: string[];
  citations: ExplainerCitation[];
  privacyGuardSummary: string;
  sanitizedPrompt: string;
  generatedAt: string;
}
