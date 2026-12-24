import React, { useState } from "react";
import { AlertTriangle, FolderOpen, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import type { DemoFixture, FocusTarget, WorkspaceOverview } from "../types/domain";
import { api, pickDirectoryDialog } from "../api/client";
import { useI18n } from "../i18n";
import { StatusBadge } from "../components/StatusBadge";
import { MetricCard } from "../components/MetricCard";
import { StageTimeline } from "../components/StageTimeline";
import { ProvenanceLink } from "../components/ProvenanceLink";
import { EmptyState } from "../components/EmptyState";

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
