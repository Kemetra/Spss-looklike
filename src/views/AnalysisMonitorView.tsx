import React, { useEffect, useState } from "react";
import { AlertTriangle, Play, Square, Terminal } from "lucide-react";
import type {
  CommandPreview,
  FocusTarget,
  HostTelemetry,
  LogSnapshot,
  RunRecord,
  WorkspaceOverview,
} from "../types/domain";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { StatusBadge } from "../components/StatusBadge";
import { GateCard } from "../components/GateCard";
import { MetricCard } from "../components/MetricCard";
import { LogViewer } from "../components/LogViewer";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { ProvenanceLink } from "../components/ProvenanceLink";

export const AnalysisMonitorView: React.FC<{
  overview: WorkspaceOverview | null;
  focusTarget: FocusTarget | null;
  activeRun: RunRecord | null;
  onRefresh: () => Promise<void>;
  onNavigate: (target: FocusTarget) => void;
}> = ({ overview, focusTarget, activeRun, onRefresh, onNavigate }) => {
  const { locale, t } = useI18n();
  const [selectedId, setSelectedId] = useState<string>("");
  const [workers, setWorkers] = useState<number>(1);
  const [resumeFrom, setResumeFrom] = useState<string>("");
  const [purpose, setPurpose] = useState<string>("Routine verified execution");
  const [preview, setPreview] = useState<CommandPreview | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [logSnap, setLogSnap] = useState<LogSnapshot | null>(null);
  const [host, setHost] = useState<HostTelemetry | null>(null);
  const [launchOpen, setLaunchOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!overview) return;
    if (focusTarget?.analysisId) {
      setSelectedId(focusTarget.analysisId);
    } else if (!selectedId && overview.catalog.length > 0) {
      setSelectedId(overview.catalog[0].definition.id);
    }
    if (focusTarget?.runId) {
      setSelectedRunId(focusTarget.runId);
    } else if (activeRun && activeRun.workspaceId === overview.workspace.id) {
      setSelectedRunId(activeRun.id);
    } else if (!selectedRunId && overview.runs.length > 0) {
      setSelectedRunId(overview.runs[overview.runs.length - 1].id);
    }
  }, [overview, focusTarget, activeRun, selectedId, selectedRunId]);

  const selectedItem = overview?.catalog.find((c) => c.definition.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedItem) return;
    setWorkers(selectedItem.recommendedWorkers);
    setResumeFrom("");
  }, [selectedItem?.definition.id, selectedItem?.recommendedWorkers]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!overview || !selectedItem) {
      setPreview(null);
      return;
    }
    const clamped = Math.min(Math.max(1, workers), selectedItem.definition.maxWorkers);
    api
      .previewCommand(
        overview.workspace.id,
        selectedItem.definition.id,
        clamped,
        resumeFrom.trim() || null,
      )
      .then(setPreview)
      .catch((e) => {
        setPreview(null);
        setError(String(e));
      });
  }, [overview, selectedItem, workers, resumeFrom]);

  // Poll live logs and host telemetry while viewing monitor.
  useEffect(() => {
    const refreshTelemetry = () => {
      api.getHostTelemetry().then(setHost).catch(() => {});
    };
    refreshTelemetry();
    const tId = setInterval(refreshTelemetry, 2500);
    return () => clearInterval(tId);
  }, []);

  useEffect(() => {
    const targetRun = activeRun?.id ?? selectedRunId;
    if (!targetRun) {
      setLogSnap(null);
      return;
    }
    const fetchLog = () => {
      api.getRunLogs(targetRun).then(setLogSnap).catch(() => {});
    };
    fetchLog();
    if (activeRun && activeRun.id === targetRun) {
      const iv = setInterval(fetchLog, 300);
      return () => clearInterval(iv);
    }
  }, [selectedRunId, activeRun]);

  if (!overview) {
    return (
      <EmptyState
        title="No workspace selected"
        description="Register or open a study in Research before inspecting the analysis catalog."
      />
    );
  }

  const displayedRun =
    overview.runs.find((r) => r.id === (selectedRunId ?? activeRun?.id)) ??
    (activeRun?.workspaceId === overview.workspace.id ? activeRun : null);

  const handleConfirmLaunch = async () => {
    if (!selectedItem) return;
    setError(null);
    setLaunchOpen(false);
    try {
      const launched = await api.launchRun({
        workspaceId: overview.workspace.id,
        analysisId: selectedItem.definition.id,
        workers: Math.min(Math.max(1, workers), selectedItem.definition.maxWorkers),
        resumeFrom: resumeFrom.trim() || null,
        purpose,
        confirmed: true,
      });
      setSelectedRunId(launched.id);
      await onRefresh();
    } catch (e) {
      setError(String(e));
    }
  };

  const handleConfirmCancel = async () => {
    if (!activeRun) return;
    setError(null);
    setCancelOpen(false);
    try {
      await api.cancelRun(activeRun.id, true);
      await onRefresh();
    } catch (e) {
      setError(String(e));
    }
  };

  const runArtifacts = displayedRun
    ? overview.artifacts.filter((a) => a.runId === displayedRun.id && a.artifactType === "csv_table")
    : [];

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.analysis.title}</h1>
          <p className="page-subtitle">{t.analysis.subtitle}</p>
        </div>
      </div>

      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="split-analysis">
        {/* Catalog list */}
        <section className="sheet">
          <div className="sheet-header">
            <h2 className="sheet-title">{t.analysis.catalog}</h2>
            <span className="sheet-meta">{overview.catalog.length} entries</span>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            {overview.catalog.map((item) => {
              const title = locale === "ar" ? item.definition.titleAr : item.definition.title;
              return (
                <button
                  key={item.definition.id}
                  type="button"
                  className="catalog-btn"
                  aria-pressed={selectedId === item.definition.id}
                  onClick={() => setSelectedId(item.definition.id)}
                >
                  <div className="row-wrap" style={{ justifyContent: "space-between", width: "100%" }}>
                    <span className="catalog-code">{item.definition.stageCode}</span>
                    <StatusBadge status={item.gate.overallStatus} />
                  </div>
                  <div style={{ fontWeight: 600, fontSize: "var(--text-sm)" }}>{title}</div>
                  <div className="row-wrap" style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                    <span>Sci: {item.scientificStatus.replaceAll("_", " ")}</span>
                    <span>·</span>
                    <span>Max {item.definition.maxWorkers}w</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Gate detail + Preview + Live Monitor */}
        <div className="stack" style={{ gap: 16 }}>
          {selectedItem && (
            <section className="sheet">
              <div className="sheet-header">
                <div>
                  <span className="catalog-code">{selectedItem.definition.id}</span>
                  <h2 className="sheet-title">
                    {locale === "ar" ? selectedItem.definition.titleAr : selectedItem.definition.title}
                  </h2>
                  <p className="sheet-meta" style={{ marginTop: 2 }}>
                    {selectedItem.definition.description}
                  </p>
                </div>
                <StatusBadge status={selectedItem.gate.overallStatus} />
              </div>

              <div className="stack" style={{ gap: 8, marginBottom: 16 }}>
                {(preview?.gate.checks ?? selectedItem.gate.checks).map((ch, idx) => (
                  <GateCard key={idx} check={ch} />
                ))}
              </div>

              <div className="grid-2" style={{ marginBottom: 12 }}>
                <div>
                  <label className="field-label" htmlFor="worker-input">
                    {t.analysis.workerCount} (1–{selectedItem.definition.maxWorkers}; recommended{" "}
                    {selectedItem.recommendedWorkers})
                  </label>
                  <input
                    id="worker-input"
                    type="number"
                    className="input tabular"
                    style={{ width: "100%" }}
                    min={1}
                    max={selectedItem.definition.maxWorkers}
                    disabled={selectedItem.definition.disabledPermanent}
                    value={workers}
                    onChange={(e) => setWorkers(Number(e.target.value) || 1)}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="purpose-input">
                    Run Purpose (audit log)
                  </label>
                  <input
                    id="purpose-input"
                    className="input"
                    style={{ width: "100%" }}
                    disabled={selectedItem.definition.disabledPermanent}
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                  />
                </div>
              </div>

              {selectedItem.definition.supportsResume && (
                <div style={{ marginBottom: 12 }}>
                  <label className="field-label" htmlFor="resume-input">
                    {t.analysis.resumePath}
                  </label>
                  <input
                    id="resume-input"
                    className="input mono"
                    style={{ width: "100%" }}
                    placeholder="outputs/20261206_093000_mi01_partial"
                    value={resumeFrom}
                    onChange={(e) => setResumeFrom(e.target.value)}
                  />
                </div>
              )}

              {preview && (
                <div className="stack" style={{ gap: 6, marginBottom: 14 }}>
                  <div className="field-label" style={{ marginBottom: 0 }}>
                    <Terminal size={12} style={{ marginInlineEnd: 5, verticalAlign: "-2px" }} aria-hidden="true" />
                    {t.analysis.commandPreview} ({preview.runnerMode})
                  </div>
                  <div className="cmd-preview">
                    {preview.executable} {preview.args.join(" ")}
                  </div>
                  <div className="sheet-meta">{preview.safetyNotice}</div>
                </div>
              )}

              <div className="row-wrap" style={{ justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!preview?.canLaunch}
                  onClick={() => setLaunchOpen(true)}
                >
                  <Play size={14} aria-hidden="true" />
                  {preview?.canLaunch ? t.analysis.launchBtn : t.analysis.launchBlocked}
                </button>
              </div>
            </section>
          )}

          {/* Live Execution Monitor */}
          <section className="sheet">
            <div className="sheet-header">
              <h2 className="sheet-title">{t.analysis.liveMonitor}</h2>
              {activeRun && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => setCancelOpen(true)}
                >
                  <Square size={12} aria-hidden="true" />
                  {t.analysis.cancelBtn}
                </button>
              )}
            </div>

            {displayedRun ? (
              <div className="stack" style={{ gap: 14 }}>
                <div className="grid-4">
                  <MetricCard
                    label={t.analysis.processStatus}
                    value={displayedRun.processStatus.replaceAll("_", " ")}
                    sublabel={displayedRun.exitCode !== null && displayedRun.exitCode !== undefined ? `Exit code: ${displayedRun.exitCode}` : displayedRun.runnerMode}
                  />
                  <MetricCard
                    label={t.analysis.scientificStatus}
                    value={displayedRun.scientificStatus.replaceAll("_", " ")}
                    sublabel="Never inferred from exit 0"
                  />
                  <MetricCard
                    label={t.analysis.checkpoints}
                    value={
                      displayedRun.checkpointTotal
                        ? `${displayedRun.checkpointCount ?? 0} / ${displayedRun.checkpointTotal}`
                        : "—"
                    }
                    sublabel={displayedRun.outputAssociation}
                  />
                  <MetricCard
                    label="Host RAM Available"
                    value={host ? host.availableMemoryMib : null}
                    unit="MiB"
                    sublabel={host ? `${host.physicalCores} cores · ${t.analysis.hostScopeNote}` : ""}
                  />
                </div>

                {displayedRun.processStatus === "running" && (
                  <div className="indeterminate-bar" aria-label="Job active (indeterminate unless checkpoints reported)" />
                )}

                <div className="row-wrap">
                  <StatusBadge status={displayedRun.processStatus} />
                  <StatusBadge status={displayedRun.scientificStatus} />
                  <span className="mono" style={{ fontSize: "0.75rem" }}>
                    {displayedRun.id}
                  </span>
                  {Object.entries(displayedRun.blockProgress).map(([blk, st]) => (
                    <span key={blk} className="na-chip">
                      {blk}: {st}
                    </span>
                  ))}
                  {runArtifacts.map((art) => (
                    <ProvenanceLink
                      key={art.id}
                      label={art.relativePath.split("/").pop() ?? art.id}
                      onClick={() =>
                        onNavigate({ section: "results", tab: "explorer", artifactId: art.id })
                      }
                    />
                  ))}
                </div>

                {displayedRun.warnings.length > 0 && (
                  <div className="callout callout-warn">
                    <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                    <div className="stack" style={{ gap: 2 }}>
                      {displayedRun.warnings.map((w, i) => (
                        <div key={i}>{w}</div>
                      ))}
                    </div>
                  </div>
                )}

                <LogViewer snapshot={logSnap} />
              </div>
            ) : (
              <p className="sheet-meta">{t.analysis.noActiveRun}</p>
            )}
          </section>
        </div>
      </div>

      {/* Full-width execution history table */}
      <section className="sheet">
        <div className="sheet-header">
          <h2 className="sheet-title">{t.analysis.runHistory}</h2>
          <span className="sheet-meta">{overview.runs.length} recorded run(s)</span>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Run ID</th>
                <th>Analysis</th>
                <th>Origin</th>
                <th>Process</th>
                <th>Scientific</th>
                <th>Output</th>
              </tr>
            </thead>
            <tbody>
              {[...overview.runs].reverse().map((r) => (
                <tr
                  key={r.id}
                  style={{
                    cursor: "pointer",
                    background: displayedRun?.id === r.id ? "var(--accent-soft)" : undefined,
                  }}
                  onClick={() => setSelectedRunId(r.id)}
                >
                  <td className="mono">{r.id}</td>
                  <td className="mono">{r.analysisId}</td>
                  <td>{r.origin}</td>
                  <td>
                    <StatusBadge status={r.processStatus} />
                  </td>
                  <td>
                    <StatusBadge status={r.scientificStatus} />
                  </td>
                  <td className="mono">{r.outputDirRel ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={launchOpen}
        title="Confirm Allowlisted Run Launch"
        description="Thesis Studio will launch the previewed entrypoint directly without a shell and will preserve all prior outputs untouched."
        confirmLabel="Confirm & Launch"
        requireAckLabel="I have inspected the gate evaluation, worker count, and command preview above and confirm this execution."
        onConfirm={handleConfirmLaunch}
        onCancel={() => setLaunchOpen(false)}
      >
        {preview && (
          <div className="cmd-preview">
            {preview.executable} {preview.args.join(" ")}
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={cancelOpen}
        title="Confirm Job Cancellation"
        description="Cancelling terminates only Thesis Studio's verified owned job. Partial checkpoints may remain incomplete and must be reviewed."
        confirmLabel="Confirm Cancel Job"
        tone="danger"
        requireAckLabel="I understand this stops the active job and marks its scientific outcome incomplete."
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  );
};
