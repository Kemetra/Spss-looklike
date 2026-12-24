import React, { useEffect, useState } from "react";
import { AlertTriangle, Archive, FileText, GitFork, Plus } from "lucide-react";
import type {
  ArchiveImportResult,
  ExportManifest,
  FocusTarget,
  LineageTrace,
  PassportDiff,
  ReportDocument,
  WorkspaceOverview,
} from "../types/domain";
import { api, pickDirectoryDialog, pickOpenFileDialog, pickSaveFileDialog } from "../api/client";
import { useI18n } from "../i18n";
import { StatusBadge } from "../components/StatusBadge";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";

export const EvidenceReportsView: React.FC<{
  overview: WorkspaceOverview | null;
  focusTarget: FocusTarget | null;
  onRefresh: () => Promise<void>;
  onNavigate: (target: FocusTarget) => void;
}> = ({ overview, focusTarget, onRefresh }) => {
  const { t } = useI18n();
  const [tab, setTab] = useState<"lineage" | "reports" | "archive">("lineage");
  const [rootType, setRootType] = useState("hypothesis");
  const [rootId, setRootId] = useState("");
  const [trace, setTrace] = useState<LineageTrace | null>(null);
  const [leftPassId, setLeftPassId] = useState("");
  const [rightPassId, setRightPassId] = useState("");
  const [passDiff, setPassDiff] = useState<PassportDiff | null>(null);

  // Reports state
  const [report, setReport] = useState<ReportDocument | null>(null);
  const [reportState, setReportState] = useState<"draft" | "reviewed">("draft");
  const [reportDest, setReportDest] = useState("");
  const [reportExportMsg, setReportExportMsg] = useState<string | null>(null);
  const [annAuthor, setAnnAuthor] = useState("Researcher");
  const [annBody, setAnnBody] = useState("");

  // Archive state
  const [archiveDest, setArchiveDest] = useState("");
  const [includePrivate, setIncludePrivate] = useState(false);
  const [privateConfirmOpen, setPrivateConfirmOpen] = useState(false);
  const [lastExport, setLastExport] = useState<ExportManifest | null>(null);
  const [importZip, setImportZip] = useState("");
  const [importTarget, setImportTarget] = useState("");
  const [lastImport, setLastImport] = useState<ArchiveImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (focusTarget?.tab === "reports") setTab("reports");
    else if (focusTarget?.tab === "archive") setTab("archive");
    else if (focusTarget?.tab === "lineage") setTab("lineage");
  }, [focusTarget]);

  useEffect(() => {
    if (!overview) return;
    if (focusTarget?.lineageType && focusTarget?.lineageId) {
      setRootType(focusTarget.lineageType);
      setRootId(focusTarget.lineageId);
    } else if (!rootId && overview.hypotheses.length > 0) {
      setRootType("hypothesis");
      setRootId(overview.hypotheses[0].id);
    }
    if (!leftPassId && overview.passports.length > 0) setLeftPassId(overview.passports[0].id);
    if (!rightPassId && overview.passports.length > 1) setRightPassId(overview.passports[1].id);
    api.generateReport(overview.workspace.id, reportState).then(setReport).catch(() => {});
  }, [overview, focusTarget]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!overview || !rootId) {
      setTrace(null);
      return;
    }
    api.getLineage(overview.workspace.id, rootType, rootId).then(setTrace).catch(() => setTrace(null));
  }, [overview, rootType, rootId]);

  if (!overview) {
    return (
      <EmptyState
        title="No workspace selected"
        description="Select a workspace in Research to inspect lineage, passports, reports, and portable archives."
      />
    );
  }

  const rootOptions =
    rootType === "hypothesis"
      ? overview.hypotheses.map((h) => ({ id: h.id, label: `${h.code}: ${h.statement.slice(0, 60)}` }))
      : rootType === "run"
        ? overview.runs.map((r) => ({ id: r.id, label: `${r.analysisId} (${r.id})` }))
        : overview.artifacts.map((a) => ({ id: a.id, label: a.relativePath }));

  const handleDiffPassports = async () => {
    if (!leftPassId || !rightPassId) return;
    setError(null);
    try {
      setPassDiff(await api.diffPassports(overview.workspace.id, leftPassId, rightPassId));
    } catch (e) {
      setError(String(e));
    }
  };

  const handleAddAnnotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annBody.trim()) return;
    setError(null);
    try {
      await api.addAnnotation(
        overview.workspace.id,
        "workspace",
        overview.workspace.id,
        annAuthor,
        annBody,
      );
      setAnnBody("");
      await onRefresh();
      setReport(await api.generateReport(overview.workspace.id, reportState));
    } catch (err) {
      setError(String(err));
    }
  };

  const handleExportReport = async () => {
    setError(null);
    let dest = reportDest.trim();
    if (!dest) {
      const picked = await pickDirectoryDialog("Choose local directory for Markdown/CSV report");
      if (picked) {
        dest = picked;
        setReportDest(picked);
      }
    }
    if (!dest) {
      setError("Enter or select a local export destination directory.");
      return;
    }
    try {
      const res = await api.exportReportToPath(overview.workspace.id, dest);
      setReport(res.report);
      setReportExportMsg(`Exported Markdown to ${res.markdownPath} and CSV to ${res.csvPath}`);
    } catch (e) {
      setError(String(e));
    }
  };

  const performArchiveExport = async (withPrivate: boolean, ack: boolean) => {
    setError(null);
    let dest = archiveDest.trim();
    if (!dest) {
      const picked = await pickSaveFileDialog(
        "Save Portable Evidence Archive",
        `${overview.workspace.studyId}_evidence_bundle.zip`,
        "zip",
      );
      if (picked) {
        dest = picked;
        setArchiveDest(picked);
      }
    }
    if (!dest) {
      setError("Enter or choose a destination .zip file path.");
      return;
    }
    try {
      setLastExport(await api.exportArchive(overview.workspace.id, dest, withPrivate, ack));
    } catch (e) {
      setError(String(e));
    }
  };

  const handleImportArchive = async () => {
    setError(null);
    let zp = importZip.trim();
    let td = importTarget.trim();
    if (!zp) {
      const picked = await pickOpenFileDialog("Select portable archive (.zip)", "zip");
      if (picked) {
        zp = picked;
        setImportZip(picked);
      }
    }
    if (!td) {
      const picked = await pickDirectoryDialog("Select empty target directory for safe import");
      if (picked) {
        td = picked;
        setImportTarget(picked);
      }
    }
    if (!zp || !td) {
      setError("Specify both an archive .zip file and an empty destination directory.");
      return;
    }
    try {
      setLastImport(await api.importArchive(zp, td));
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.evidence.title}</h1>
          <p className="page-subtitle">{t.evidence.subtitle}</p>
        </div>
        <div className="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={tab === "lineage"}
            onClick={() => setTab("lineage")}
          >
            {t.evidence.tabLineage}
          </button>
          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={tab === "reports"}
            onClick={() => setTab("reports")}
          >
            {t.evidence.tabReports}
          </button>
          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={tab === "archive"}
            onClick={() => setTab("archive")}
          >
            {t.evidence.tabArchive}
          </button>
        </div>
      </div>

      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {tab === "lineage" && (
        <div className="stack" style={{ gap: 16 }}>
          <section className="sheet">
            <div className="sheet-header">
              <div className="row-wrap">
                <GitFork size={17} aria-hidden="true" />
                <h2 className="sheet-title">Bidirectional Evidence Lineage Explorer</h2>
              </div>
              <span className="sheet-meta">Relational links · no graph DB</span>
            </div>

            <div className="grid-2" style={{ marginBottom: 14 }}>
              <div>
                <label className="field-label" htmlFor="lin-type">
                  Start Entity Type
                </label>
                <select
                  id="lin-type"
                  className="select"
                  style={{ width: "100%" }}
                  value={rootType}
                  onChange={(e) => {
                    const nt = e.target.value;
                    setRootType(nt);
                    const first =
                      nt === "hypothesis"
                        ? overview.hypotheses[0]?.id
                        : nt === "run"
                          ? overview.runs[0]?.id
                          : overview.artifacts[0]?.id;
                    setRootId(first ?? "");
                  }}
                >
                  <option value="hypothesis">Hypothesis</option>
                  <option value="run">Run</option>
                  <option value="artifact">Artifact</option>
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="lin-id">
                  Entity
                </label>
                <select
                  id="lin-id"
                  className="select mono"
                  style={{ width: "100%" }}
                  value={rootId}
                  onChange={(e) => setRootId(e.target.value)}
                >
                  {rootOptions.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {trace && (
              <div className="grid-2">
                <div className="gate-item">
                  <div className="gate-title">{t.evidence.reverseTrace}</div>
                  {trace.upstream.length === 0 ? (
                    <p className="sheet-meta">No upstream parent links from this node.</p>
                  ) : (
                    <div className="stack" style={{ gap: 6, marginTop: 6 }}>
                      {trace.upstream.map((n, i) => (
                        <div key={i} className="row-wrap" style={{ justifyContent: "space-between" }}>
                          <div style={{ minWidth: 0 }}>
                            <span className="catalog-code" style={{ marginInlineEnd: 6 }}>
                              {n.entityType}
                            </span>
                            <button
                              type="button"
                              className="prov-link"
                              onClick={() => {
                                if (["hypothesis", "run", "artifact"].includes(n.entityType)) {
                                  setRootType(n.entityType);
                                  setRootId(n.entityId);
                                }
                              }}
                            >
                              {n.label}
                            </button>
                          </div>
                          <StatusBadge status={n.verificationState} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="gate-item">
                  <div className="gate-title">{t.evidence.forwardTrace}</div>
                  {trace.downstream.length === 0 ? (
                    <p className="sheet-meta">No downstream linked artifacts yet.</p>
                  ) : (
                    <div className="stack" style={{ gap: 6, marginTop: 6 }}>
                      {trace.downstream.map((n, i) => (
                        <div key={i} className="row-wrap" style={{ justifyContent: "space-between" }}>
                          <div style={{ minWidth: 0 }}>
                            <span className="catalog-code" style={{ marginInlineEnd: 6 }}>
                              {n.entityType}
                            </span>
                            <button
                              type="button"
                              className="prov-link"
                              onClick={() => {
                                if (["hypothesis", "run", "artifact"].includes(n.entityType)) {
                                  setRootType(n.entityType);
                                  setRootId(n.entityId);
                                }
                              }}
                            >
                              {n.label}
                            </button>
                          </div>
                          <StatusBadge status={n.verificationState} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {trace && trace.missingLinks.length > 0 && (
              <div className="callout callout-warn" style={{ marginTop: 12 }}>
                <AlertTriangle size={15} aria-hidden="true" />
                <div>
                  <strong>Incomplete / Missing Links:</strong> {trace.missingLinks.join(" · ")}
                </div>
              </div>
            )}
          </section>

          {/* Passports & diff */}
          <section className="sheet">
            <div className="sheet-header">
              <h2 className="sheet-title">{t.evidence.passportTitle}</h2>
              <span className="sheet-meta">{overview.passports.length} immutable record(s)</span>
            </div>

            <div className="row-wrap" style={{ marginBottom: 12 }}>
              <select
                aria-label="Left passport"
                className="select mono"
                value={leftPassId}
                onChange={(e) => setLeftPassId(e.target.value)}
              >
                {overview.passports.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.analysisId} ({p.id.slice(0, 18)})
                  </option>
                ))}
              </select>
              <select
                aria-label="Right passport"
                className="select mono"
                value={rightPassId}
                onChange={(e) => setRightPassId(e.target.value)}
              >
                {overview.passports.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.analysisId} ({p.id.slice(0, 18)})
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleDiffPassports}>
                {t.evidence.comparePassports}
              </button>
            </div>

            {passDiff && (
              <div className="stack" style={{ marginBottom: 16 }}>
                <div className="row-wrap">
                  <StatusBadge status={passDiff.overall} />
                  <span className="sheet-meta">{passDiff.caveat}</span>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Field</th>
                        <th>Left</th>
                        <th>Right</th>
                        <th>Classification</th>
                      </tr>
                    </thead>
                    <tbody>
                      {passDiff.diffs.map((d) => (
                        <tr key={d.field}>
                          <td className="mono">{d.field}</td>
                          <td className="mono" style={{ maxWidth: 260, wordBreak: "break-all" }}>
                            {d.leftValue.slice(0, 80)}
                          </td>
                          <td className="mono" style={{ maxWidth: 260, wordBreak: "break-all" }}>
                            {d.rightValue.slice(0, 80)}
                          </td>
                          <td>
                            <StatusBadge status={d.classification} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Passport ID</th>
                    <th>Analysis</th>
                    <th>Origin</th>
                    <th>OS / Arch</th>
                    <th>R Version</th>
                    <th>Unknown Fields</th>
                    <th>Passport SHA256</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.passports.map((p) => (
                    <tr key={p.id}>
                      <td className="mono">{p.id}</td>
                      <td className="mono">{p.analysisId}</td>
                      <td>{p.origin}</td>
                      <td className="mono">{p.osArch}</td>
                      <td className="mono">{p.rVersion ?? "UNKNOWN"}</td>
                      <td className="num">{p.unknownFields.length}</td>
                      <td className="mono">{p.passportSha256.slice(0, 14)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === "reports" && (
        <div className="stack" style={{ gap: 16 }}>
          <section className="sheet">
            <div className="sheet-header">
              <div className="row-wrap">
                <FileText size={17} aria-hidden="true" />
                <h2 className="sheet-title">{t.evidence.reportTitle}</h2>
              </div>
              <div className="row-wrap">
                <select
                  aria-label="Report workflow state"
                  className="select"
                  value={reportState}
                  onChange={(e) => {
                    const st = e.target.value as "draft" | "reviewed";
                    setReportState(st);
                    api.generateReport(overview.workspace.id, st).then(setReport).catch(() => {});
                  }}
                >
                  <option value="draft">Draft</option>
                  <option value="reviewed">Reviewed</option>
                </select>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    api.generateReport(overview.workspace.id, reportState).then(setReport)
                  }
                >
                  {t.evidence.generateReport}
                </button>
              </div>
            </div>

            {report && (
              <div className="stack">
                <div className="callout callout-warn">
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                  <span>{report.confidentialityNotice}</span>
                </div>
                <div className="row-wrap" style={{ fontSize: "var(--text-xs)" }}>
                  <span>
                    Content SHA256: <span className="mono">{report.contentSha256.slice(0, 18)}</span>
                  </span>
                  <span>·</span>
                  <span>{report.sourceArtifactIds.length} public aggregate artifacts cited</span>
                  <span>·</span>
                  <span>{report.sourceRunIds.length} run records included</span>
                </div>
                <div className="report-preview" role="region" aria-label="Markdown report preview">
                  {report.markdown}
                </div>
                <div className="row-wrap">
                  <input
                    className="input mono"
                    style={{ flex: 1, minWidth: 260 }}
                    placeholder="Local export directory (e.g., /path/to/exports)"
                    value={reportDest}
                    onChange={(e) => setReportDest(e.target.value)}
                  />
                  <button type="button" className="btn btn-primary" onClick={handleExportReport}>
                    {t.evidence.exportReport}
                  </button>
                </div>
                {reportExportMsg && (
                  <div className="callout callout-ok">{reportExportMsg}</div>
                )}
              </div>
            )}
          </section>

          <section className="sheet">
            <div className="sheet-header">
              <h2 className="sheet-title">{t.evidence.addAnnotation}</h2>
              <span className="sheet-meta">Stored separately from raw evidence</span>
            </div>
            <form onSubmit={handleAddAnnotation} className="stack">
              <div className="grid-2">
                <div>
                  <label className="field-label" htmlFor="ann-author">
                    Author Label
                  </label>
                  <input
                    id="ann-author"
                    className="input"
                    style={{ width: "100%" }}
                    value={annAuthor}
                    onChange={(e) => setAnnAuthor(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="ann-body">
                    Annotation Note
                  </label>
                  <input
                    id="ann-body"
                    className="input"
                    style={{ width: "100%" }}
                    placeholder="e.g., Verified MD01 warnings before supervisor meeting."
                    value={annBody}
                    onChange={(e) => setAnnBody(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div>
                <button type="submit" className="btn btn-sm btn-primary">
                  <Plus size={13} aria-hidden="true" />
                  Save Annotation
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {tab === "archive" && (
        <div className="grid-2" style={{ alignItems: "start" }}>
          <section className="sheet">
            <div className="sheet-header">
              <div className="row-wrap">
                <Archive size={17} aria-hidden="true" />
                <h2 className="sheet-title">{t.evidence.archiveExport}</h2>
              </div>
            </div>
            <div className="stack">
              <p className="sheet-meta">
                Defaults to <strong>aggregate_non_sensitive</strong>: excludes raw data, `.rds` binaries, restricted branch-level/CV files, SQLite metadata, and local absolute paths. Every file carries a SHA256 checksum inside `archive_manifest.json`.
              </p>
              <input
                className="input mono"
                placeholder="Destination .zip path"
                value={archiveDest}
                onChange={(e) => setArchiveDest(e.target.value)}
              />
              <label className="row-wrap" style={{ fontSize: "var(--text-xs)", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={includePrivate}
                  onChange={(e) => setIncludePrivate(e.target.checked)}
                />
                <span>{t.evidence.includePrivate}</span>
              </label>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  includePrivate
                    ? setPrivateConfirmOpen(true)
                    : performArchiveExport(false, false)
                }
              >
                {t.evidence.archiveExport}
              </button>

              {lastExport && (
                <div className="callout callout-ok">
                  <div className="stack" style={{ gap: 4, fontSize: "var(--text-xs)" }}>
                    <strong>
                      Exported {lastExport.exportId} ({lastExport.confidentiality})
                    </strong>
                    <span>{Object.keys(lastExport.files).length} files hashed in manifest.json</span>
                    <span>Omissions recorded: {lastExport.omissions.length}</span>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="sheet">
            <div className="sheet-header">
              <h2 className="sheet-title">{t.evidence.archiveImport}</h2>
            </div>
            <div className="stack">
              <p className="sheet-meta">
                Validates schema, rejects Zip Slip traversal/symlinks/executable scripts, enforces size limits, verifies every SHA256 checksum, and never overwrites non-empty directories or auto-executes scripts.
              </p>
              <input
                className="input mono"
                placeholder="Source archive .zip path"
                value={importZip}
                onChange={(e) => setImportZip(e.target.value)}
              />
              <input
                className="input mono"
                placeholder="Empty target directory"
                value={importTarget}
                onChange={(e) => setImportTarget(e.target.value)}
              />
              <button type="button" className="btn" onClick={handleImportArchive}>
                {t.evidence.archiveImport}
              </button>

              {lastImport && (
                <div className="callout callout-ok">
                  <div className="stack" style={{ gap: 4, fontSize: "var(--text-xs)" }}>
                    <strong>
                      Verified {lastImport.filesVerified} files into {lastImport.destinationPath}
                    </strong>
                    <span>Source data status: {lastImport.sourceDataStatus}</span>
                    {lastImport.warnings.map((w, i) => (
                      <span key={i}>{w}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={privateConfirmOpen}
        title="Confirm Private Export Including Restricted Artifacts"
        description="You requested including restricted branch-level/influence/CV files in a local private archive."
        confirmLabel="Export Private Archive"
        tone="danger"
        requireAckLabel="I acknowledge this archive contains sensitive restricted files and will remain strictly under authorized local storage."
        onConfirm={() => {
          setPrivateConfirmOpen(false);
          performArchiveExport(true, true);
        }}
        onCancel={() => setPrivateConfirmOpen(false)}
      />
    </div>
  );
};
