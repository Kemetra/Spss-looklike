import React, { useState } from "react";
import { AlertTriangle, FolderOpen, Plus, RefreshCw, Search, ShieldCheck, Wand2 } from "lucide-react";
import type {
  DemoFixture,
  FocusTarget,
  OnboardingScanResult,
  SearchHit,
  WorkspaceOverview,
} from "../types/domain";
import { api, pickDirectoryDialog } from "../api/client";
import { useI18n } from "../i18n";
import { StatusBadge } from "../components/StatusBadge";
import { MetricCard } from "../components/MetricCard";
import { StageTimeline } from "../components/StageTimeline";
import { ProvenanceLink } from "../components/ProvenanceLink";
import { EmptyState } from "../components/EmptyState";

const SEARCH_FILTERS = ["all", "hypothesis", "construct", "analysis", "run", "artifact", "comparison"];

export const ResearchView: React.FC<{
  overview: WorkspaceOverview | null;
  demoFixtures: DemoFixture[];
  onRegisterPath: (path: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onNavigate: (target: FocusTarget) => void;
}> = ({ overview, demoFixtures, onRegisterPath, onRefresh, onNavigate }) => {
  const { locale, t } = useI18n();
  const [manualPath, setManualPath] = useState("");
  const [showPathBox, setShowPathBox] = useState(false);
  const [showRevForm, setShowRevForm] = useState(false);
  const [revVersion, setRevVersion] = useState("v1.1");
  const [revTitle, setRevTitle] = useState("");
  const [revNotes, setRevNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  // V2.1 Manifest Wizard state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizPath, setWizPath] = useState("");
  const [wizScan, setWizScan] = useState<OnboardingScanResult | null>(null);
  const [wizSelected, setWizSelected] = useState<string[]>([]);
  const [wizStudyId, setWizStudyId] = useState("my_study_v1");
  const [wizTitle, setWizTitle] = useState("Local Research Study");
  const [wizTitleAr, setWizTitleAr] = useState("");
  const [wizAdapter, setWizAdapter] = useState("custom_r_study");
  const [wizFreezeId, setWizFreezeId] = useState("");
  const [wizStarterCfg, setWizStarterCfg] = useState(true);
  const [wizOverwrite, setWizOverwrite] = useState(false);
  const [wizMsg, setWizMsg] = useState<string | null>(null);

  // V2.2 Quick Evidence Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFilter, setSearchFilter] = useState("all");
  const [searchHits, setSearchHits] = useState<SearchHit[] | null>(null);

  const handleRegisterClick = async () => {
    setError(null);
    const chosen = await pickDirectoryDialog("Select local research analysis root");
    if (chosen) {
      try {
        await onRegisterPath(chosen);
      } catch (e) {
        setError(String(e));
      }
    } else {
      setShowPathBox(true);
    }
  };

  const handleScanFolder = async () => {
    setError(null);
    setWizMsg(null);
    let target = wizPath.trim();
    if (!target) {
      const picked = await pickDirectoryDialog("Choose study folder to scan read-only");
      if (picked) {
        target = picked;
        setWizPath(picked);
      }
    }
    if (!target) {
      setError("Enter or select a local study folder path to scan.");
      return;
    }
    try {
      const res = await api.scanDirectoryForOnboarding(target);
      setWizScan(res);
      setWizAdapter(res.suggestedAdapterId);
      setWizSelected(res.candidateFiles.filter((f) => f.recommended).map((f) => f.relativePath));
      setWizStarterCfg(res.suggestedAdapterId === "custom_r_study" && !res.hasStudyConfig);
      setWizOverwrite(false);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleGenerateManifest = async () => {
    if (!wizScan) return;
    setError(null);
    setWizMsg(null);
    try {
      const res = await api.generateStudyManifest({
        rootPath: wizScan.rootPath,
        studyId: wizStudyId.trim(),
        title: wizTitle.trim(),
        titleAr: wizTitleAr.trim() || null,
        adapterId: wizAdapter,
        freezeId: wizFreezeId.trim() || null,
        fieldworkWindow: null,
        frozenRelativePaths: wizSelected,
        expectedCounts: {},
        overwrite: wizOverwrite,
        createStarterStudyConfig: wizStarterCfg,
      });
      setWizMsg(`Generated manifest.json (${res.hashedFileCount} files hashed, SHA256 ${res.manifestSha256.slice(0, 12)}).`);
      await onRegisterPath(wizScan.rootPath);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleSearch = async (qOverride?: string, fOverride?: string) => {
    if (!overview) return;
    const q = qOverride ?? searchQuery;
    const f = fOverride ?? searchFilter;
    if (!q.trim() && f === "all") {
      setSearchHits(null);
      return;
    }
    try {
      const hits = await api.searchWorkspaceEvidence(
        overview.workspace.id,
        q,
        f === "all" ? undefined : f,
      );
      setSearchHits(hits);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleNavigateHit = (hit: SearchHit) => {
    const target: FocusTarget = {
      section: hit.navSection,
      tab: hit.navTab ?? undefined,
    };
    if (hit.entityType === "analysis") target.analysisId = hit.entityId;
    else if (hit.entityType === "run") target.runId = hit.entityId;
    else if (hit.entityType === "artifact") target.artifactId = hit.entityId;
    onNavigate(target);
  };

  const handleAppendRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !revTitle.trim()) return;
    setError(null);
    try {
      await api.addPlanRevision(overview.workspace.id, revVersion, revTitle, revNotes);
      setRevTitle("");
      setRevNotes("");
      setShowRevForm(false);
      await onRefresh();
    } catch (err) {
      setError(String(err));
    }
  };

  const wizardPanel = wizardOpen ? (
    <section className="sheet" aria-label="Study Onboarding and Manifest Wizard">
      <div className="sheet-header">
        <div className="row-wrap">
          <Wand2 size={16} aria-hidden="true" />
          <h2 className="sheet-title">{t.research.manifestWizard} (Read-Only Scan)</h2>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setWizardOpen(false)}>
          {t.common.close}
        </button>
      </div>
      <div className="stack">
        <p className="sheet-meta">
          Scans scripts, <code>docs/</code>, <code>renv.lock</code>, and <code>study_config.json</code> read-only. Raw datasets (<code>.csv</code>, <code>.sav</code>, <code>.rds</code>) and sensitive filenames are automatically excluded from frozen SHA256 hashes.
        </p>
        <div className="row-wrap">
          <input
            aria-label="Study folder path to scan"
            className="input mono"
            style={{ flex: 1, minWidth: 260 }}
            placeholder="C:\Research\My_Study or /path/to/study"
            value={wizPath}
            onChange={(e) => setWizPath(e.target.value)}
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={handleScanFolder}>
            Scan Folder (Read-Only)
          </button>
        </div>

        {wizScan && (
          <div className="stack" style={{ gap: 12, marginTop: 6 }}>
            <div className="row-wrap" style={{ fontSize: "var(--text-xs)" }}>
              <StatusBadge status="ready" labelOverride={`Suggested: ${wizScan.suggestedAdapterId}`} />
              {wizScan.hasRenvLock && <StatusBadge status="match" labelOverride="renv.lock detected" />}
              <span className="sheet-meta">{wizScan.outputDirCount} output directory(ies) detected</span>
              {wizScan.hasExistingManifest && (
                <StatusBadge status="pending_review" labelOverride="manifest.json exists" />
              )}
            </div>
            {wizScan.excludedNotes.length > 0 && (
              <div className="callout callout-info" style={{ fontSize: "var(--text-xs)" }}>
                {wizScan.excludedNotes.join(" · ")}
              </div>
            )}
            <div className="grid-4">
              <div>
                <label className="field-label" htmlFor="wiz-study-id">Study ID</label>
                <input
                  id="wiz-study-id"
                  className="input mono"
                  style={{ width: "100%" }}
                  value={wizStudyId}
                  onChange={(e) => setWizStudyId(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="wiz-title">Title (EN)</label>
                <input
                  id="wiz-title"
                  className="input"
                  style={{ width: "100%" }}
                  value={wizTitle}
                  onChange={(e) => setWizTitle(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="wiz-title-ar">Title (AR, optional)</label>
                <input
                  id="wiz-title-ar"
                  className="input"
                  style={{ width: "100%" }}
                  value={wizTitleAr}
                  onChange={(e) => setWizTitleAr(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="wiz-adapter">Adapter</label>
                <select
                  id="wiz-adapter"
                  className="select"
                  style={{ width: "100%" }}
                  value={wizAdapter}
                  onChange={(e) => setWizAdapter(e.target.value)}
                >
                  <option value="thesis_v38">thesis_v38</option>
                  <option value="eduwell_2026">eduwell_2026</option>
                  <option value="custom_r_study">custom_r_study (Generic)</option>
                </select>
              </div>
            </div>
            <div className="row-wrap" style={{ gap: 16 }}>
              <input
                aria-label="Freeze ID (optional)"
                className="input mono"
                style={{ width: 220 }}
                placeholder="Freeze ID (optional)"
                value={wizFreezeId}
                onChange={(e) => setWizFreezeId(e.target.value)}
              />
              {wizAdapter === "custom_r_study" && !wizScan.hasStudyConfig && (
                <label className="row-wrap" style={{ fontSize: "var(--text-xs)", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={wizStarterCfg}
                    onChange={(e) => setWizStarterCfg(e.target.checked)}
                  />
                  <span>Create starter <code>study_config.json</code></span>
                </label>
              )}
              {wizScan.hasExistingManifest && (
                <label className="row-wrap" style={{ fontSize: "var(--text-xs)", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={wizOverwrite}
                    onChange={(e) => setWizOverwrite(e.target.checked)}
                  />
                  <span>Allow overwriting existing <code>manifest.json</code></span>
                </label>
              )}
            </div>
            <div className="table-scroll" style={{ maxHeight: 240 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Include</th>
                    <th>Path</th>
                    <th>Category</th>
                    <th>SHA256</th>
                  </tr>
                </thead>
                <tbody>
                  {wizScan.candidateFiles.map((cf) => {
                    const checked = wizSelected.includes(cf.relativePath);
                    return (
                      <tr key={cf.relativePath}>
                        <td>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setWizSelected((prev) =>
                                e.target.checked
                                  ? [...prev, cf.relativePath]
                                  : prev.filter((p) => p !== cf.relativePath),
                              )
                            }
                          />
                        </td>
                        <td className="mono">{cf.relativePath}</td>
                        <td>{cf.category}</td>
                        <td className="mono">{cf.sha256.slice(0, 12)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="row-wrap">
              <button type="button" className="btn btn-primary btn-sm" onClick={handleGenerateManifest}>
                Generate Manifest &amp; Register
              </button>
              {wizMsg && <span className="sheet-meta">{wizMsg}</span>}
            </div>
          </div>
        )}
      </div>
    </section>
  ) : null;

  if (!overview) {
    return (
      <div className="stack">
        <div className="page-header">
          <div>
            <h1 className="page-title">{t.research.title}</h1>
            <p className="page-subtitle">{t.research.subtitle}</p>
          </div>
        </div>
        {error && (
          <div className="callout callout-err" role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
        {wizardPanel}
        <EmptyState
          title={t.research.emptyTitle}
          description={t.research.emptyDesc}
          action={
            <div className="stack" style={{ alignItems: "center", gap: 12 }}>
              <div className="row-wrap" style={{ justifyContent: "center" }}>
                <button type="button" className="btn btn-primary" onClick={handleRegisterClick}>
                  <FolderOpen size={15} aria-hidden="true" />
                  {t.research.registerFolder}
                </button>
                <button type="button" className="btn" onClick={() => setWizardOpen((v) => !v)}>
                  <Wand2 size={15} aria-hidden="true" />
                  {t.research.manifestWizard}
                </button>
                {demoFixtures.map((df) => (
                  <button
                    key={df.path}
                    type="button"
                    className="btn"
                    onClick={() => onRegisterPath(df.path).catch((e) => setError(String(e)))}
                  >
                    {df.label}
                  </button>
                ))}
              </div>
              {showPathBox && (
                <div className="row-wrap">
                  <input
                    className="input mono"
                    style={{ width: 340 }}
                    placeholder="/path/to/study_folder"
                    value={manualPath}
                    onChange={(e) => setManualPath(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onRegisterPath(manualPath).catch((e) => setError(String(e)))}
                  >
                    Open
                  </button>
                </div>
              )}
            </div>
          }
        />
      </div>
    );
  }

  const { workspace, integrity, catalog, hypotheses, constructs, planRevisions } = overview;
  const openBlockers = catalog.filter(
    (c) =>
      !c.definition.disabledPermanent &&
      !c.gate.canLaunch &&
      c.gate.checks.some((ch) => ch.status === "blocked" && ch.category !== "interpretation_review"),
  );
  const countKeys = Array.from(
    new Set([...Object.keys(workspace.expectedCounts), ...Object.keys(workspace.observedCounts)]),
  );

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {locale === "ar" && workspace.titleAr ? workspace.titleAr : workspace.title}
          </h1>
          <p className="page-subtitle">
            {t.research.subtitle}{" "}
            <span className="ltr-isolate">
              · Study ID: <span className="mono">{workspace.studyId}</span>
              {workspace.freezeId && (
                <>
                  {" "}
                  · Freeze: <span className="mono">{workspace.freezeId}</span>
                </>
              )}
            </span>
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={handleRegisterClick}>
            <FolderOpen size={15} aria-hidden="true" />
            {t.research.registerFolder}
          </button>
          <button type="button" className="btn" onClick={() => setWizardOpen((v) => !v)}>
            <Wand2 size={14} aria-hidden="true" />
            {t.research.manifestWizard}
          </button>
          {demoFixtures.map((df) => (
            <button
              key={df.path}
              type="button"
              className="btn btn-sm"
              onClick={() => onRegisterPath(df.path).catch((e) => setError(String(e)))}
            >
              {df.label}
            </button>
          ))}
          <button type="button" className="btn btn-primary" onClick={onRefresh}>
            <RefreshCw size={14} aria-hidden="true" />
            {t.research.reverify}
          </button>
        </div>
      </div>

      {wizardPanel}

      {/* V2.2 Quick Evidence Search */}
      <section className="sheet" style={{ paddingBlock: 12 }}>
        <div className="row-wrap" style={{ gap: 8 }}>
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            aria-label={t.research.searchTitle}
            className="input"
            style={{ flex: 1, minWidth: 220 }}
            placeholder={t.research.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => {
              const v = e.target.value;
              setSearchQuery(v);
              handleSearch(v, searchFilter);
            }}
          />
          <button type="button" className="btn btn-sm" onClick={() => handleSearch()}>
            Search
          </button>
        </div>
        <div className="row-wrap" style={{ gap: 6, marginTop: 8 }}>
          {SEARCH_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              className="pill-filter"
              aria-pressed={searchFilter === f}
              onClick={() => {
                setSearchFilter(f);
                handleSearch(searchQuery, f);
              }}
            >
              {f}
            </button>
          ))}
        </div>
        {searchHits && (
          <div className="search-results" role="region" aria-label="Search results">
            {searchHits.length === 0 ? (
              <div className="sheet-meta">No matching evidence items found.</div>
            ) : (
              searchHits.map((hit) => (
                <button
                  key={`${hit.entityType}:${hit.entityId}`}
                  type="button"
                  className="search-hit"
                  onClick={() => handleNavigateHit(hit)}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <span className="catalog-code">{hit.entityType}</span>
                      <strong style={{ fontSize: "var(--text-sm)" }}>{hit.title}</strong>
                    </div>
                    <div className="sheet-meta">{hit.snippet}</div>
                  </div>
                  <StatusBadge status={hit.status} />
                </button>
              ))
            )}
          </div>
        )}
      </section>

      {showPathBox && (
        <div className="sheet">
          <div className="row-wrap">
            <label htmlFor="manual-root-input" className="field-label" style={{ marginBottom: 0 }}>
              Local Analysis Root:
            </label>
            <input
              id="manual-root-input"
              className="input mono"
              style={{ flex: 1, minWidth: 260 }}
              placeholder="C:\Research\Study_Root or /path/to/fixture"
              value={manualPath}
              onChange={(e) => setManualPath(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                onRegisterPath(manualPath)
                  .then(() => setShowPathBox(false))
                  .catch((e) => setError(String(e)));
              }}
            >
              Register
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setShowPathBox(false)}>
              {t.common.close}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {workspace.syntheticFixture && (
        <div className="callout callout-info">
          <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <div>
            <strong>Synthetic Fictional Fixture Active.</strong> Sample counts, hypotheses, and outputs are fictional test artifacts — never real thesis data. Inferential stages remain gated and never run automatically.
          </div>
        </div>
      )}

      {/* Integrity + Counts */}
      <section className="sheet">
        <div className="sheet-header">
          <div className="row-wrap">
            <h2 className="sheet-title">{t.research.expectedVsObserved}</h2>
            <StatusBadge status={integrity.health} />
          </div>
          <span className="sheet-meta ltr-isolate">
            Root: <span className="mono">{workspace.rootPath}</span>
          </span>
        </div>
        <div className="grid-4">
          {countKeys.map((k) => (
            <MetricCard
              key={k}
              label={k.replaceAll("_", " ")}
              value={workspace.observedCounts[k] ?? null}
              sublabel={`Expected: ${workspace.expectedCounts[k] ?? "—"} (source metadata)`}
            />
          ))}
        </div>
        {integrity.notes.length > 0 && (
          <div className="sheet-meta" style={{ marginTop: 12 }}>
            {integrity.notes.join(" · ")}
          </div>
        )}
      </section>

      {/* Stage timeline + Open blockers */}
      <div className="grid-overview">
        <section className="sheet">
          <div className="sheet-header">
            <h2 className="sheet-title">{t.research.stageTimeline}</h2>
            <span className="sheet-meta">No arbitrary overall % score</span>
          </div>
          <StageTimeline
            items={catalog}
            onInspect={(analysisId) => onNavigate({ section: "analysis", analysisId })}
          />
        </section>

        <div className="stack" style={{ gap: 16 }}>
          <section className="sheet">
            <div className="sheet-header">
              <h2 className="sheet-title">{t.research.openBlockers}</h2>
              <StatusBadge
                status={openBlockers.length > 0 ? "blocked" : "pass"}
                labelOverride={`${openBlockers.length} Gated`}
              />
            </div>
            {openBlockers.length === 0 ? (
              <p className="sheet-meta">No active non-disabled stages currently report hard blockers.</p>
            ) : (
              <div className="stack">
                {openBlockers.map((item) => {
                  const first = item.gate.checks.find(
                    (c) => c.status === "blocked" && c.category !== "interpretation_review",
                  );
                  return (
                    <div key={item.definition.id} className="gate-item">
                      <div className="gate-item-head" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
                        <span className="gate-title" style={{ minWidth: 0 }}>
                          <span className="catalog-code" style={{ marginInlineEnd: 6 }}>
                            {item.definition.stageCode}
                          </span>
                          {locale === "ar" ? item.definition.titleAr : item.definition.title}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ flexShrink: 0 }}
                          onClick={() =>
                            onNavigate({ section: "analysis", analysisId: item.definition.id })
                          }
                        >
                          {t.research.inspectGate}
                        </button>
                      </div>
                      <p className="gate-detail">{first?.title}: {first?.detail}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="sheet">
            <div className="sheet-header">
              <h2 className="sheet-title">{t.research.frozenFiles}</h2>
              <span className="sheet-meta mono">{integrity.manifestSha256?.slice(0, 12) ?? "—"}</span>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Path</th>
                    <th>Status</th>
                    <th>SHA256</th>
                  </tr>
                </thead>
                <tbody>
                  {integrity.files.map((f) => (
                    <tr key={f.relativePath}>
                      <td className="mono" style={{ wordBreak: "break-all" }}>
                        {f.relativePath}
                      </td>
                      <td>
                        <StatusBadge status={f.status} />
                      </td>
                      <td className="mono" title={f.actualSha256 ?? undefined}>
                        {f.actualSha256?.slice(0, 10) ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      {/* Research knowledge: plan revisions, hypotheses, constructs */}
      <section className="sheet">
        <div className="sheet-header">
          <h2 className="sheet-title">{t.research.knowledgeTitle}</h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowRevForm((v) => !v)}
          >
            <Plus size={13} aria-hidden="true" />
            {t.research.addRevision}
          </button>
        </div>

        {showRevForm && (
          <form onSubmit={handleAppendRevision} className="gate-item" style={{ marginBottom: 16 }}>
            <div className="grid-2">
              <div>
                <label className="field-label" htmlFor="rev-ver">
                  Version Label (append-only; never alters prior revisions)
                </label>
                <input
                  id="rev-ver"
                  className="input"
                  style={{ width: "100%" }}
                  value={revVersion}
                  onChange={(e) => setRevVersion(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="rev-title">
                  Revision Title
                </label>
                <input
                  id="rev-title"
                  className="input"
                  style={{ width: "100%" }}
                  placeholder="e.g., Post-MD01 measurement review addendum"
                  value={revTitle}
                  onChange={(e) => setRevTitle(e.target.value)}
                  required
                />
              </div>
            </div>
            <div>
              <label className="field-label" htmlFor="rev-notes">
                Notes / Source Reference
              </label>
              <textarea
                id="rev-notes"
                className="textarea"
                value={revNotes}
                onChange={(e) => setRevNotes(e.target.value)}
              />
            </div>
            <div className="row-wrap">
              <button type="submit" className="btn btn-primary btn-sm">
                Save Append-Only Revision
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setShowRevForm(false)}>
                {t.common.cancel}
              </button>
            </div>
          </form>
        )}

        <div className="row-wrap" style={{ marginBottom: 14 }}>
          {planRevisions.map((p) => (
            <span key={p.id} className="status-badge status-info">
              {p.versionLabel}: {p.title}
            </span>
          ))}
        </div>

        <div className="table-scroll" style={{ marginBottom: 16 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Hypothesis Statement (Source Wording Preserved)</th>
                <th>Constructs</th>
                <th>Status</th>
                <th>Lineage</th>
              </tr>
            </thead>
            <tbody>
              {hypotheses.map((h) => (
                <tr key={h.id}>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    {h.code}
                  </td>
                  <td>
                    <div>{locale === "ar" && h.statementAr ? h.statementAr : h.statement}</div>
                    <div className="sheet-meta mono">{h.sourceRef}</div>
                  </td>
                  <td>
                    <div className="row-wrap">
                      {h.constructs.map((c) => (
                        <span key={c} className="na-chip">
                          {c}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <StatusBadge status={h.statusLabel} />
                  </td>
                  <td>
                    <ProvenanceLink
                      label={t.research.traceLineage}
                      onClick={() =>
                        onNavigate({
                          section: "evidence",
                          tab: "lineage",
                          lineageType: "hypothesis",
                          lineageId: h.id,
                        })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Construct</th>
                <th>Label</th>
                <th>Role</th>
                <th>Items</th>
                <th>Scale / Scoring Reference (Read-Only)</th>
              </tr>
            </thead>
            <tbody>
              {constructs.map((c) => (
                <tr key={c.id}>
                  <td className="mono">{c.code}</td>
                  <td>{locale === "ar" && c.labelAr ? c.labelAr : c.label}</td>
                  <td>{c.role}</td>
                  <td className="num">{c.itemCount ?? "—"}</td>
                  <td>
                    {c.scaleNote} <span className="sheet-meta mono">({c.scoringRef})</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
