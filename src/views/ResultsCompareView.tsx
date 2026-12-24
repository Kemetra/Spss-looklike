import React, { useEffect, useState } from "react";
import { AlertTriangle, Download, GitCompare, ShieldAlert } from "lucide-react";
import type {
  ComparisonResult,
  FocusTarget,
  ParsedTable,
  WorkspaceOverview,
} from "../types/domain";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { StatusBadge } from "../components/StatusBadge";
import { EvidenceTable } from "../components/EvidenceTable";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { ProvenanceLink } from "../components/ProvenanceLink";
import { FitComparisonChart } from "../components/charts/FitComparisonChart";
import { ForestPlotChart } from "../components/charts/ForestPlotChart";
import { ReliabilityProfileChart } from "../components/charts/ReliabilityProfileChart";
import { ComparisonSensitivityChart } from "../components/charts/ComparisonSensitivityChart";
import { DiagnosticOverviewChart } from "../components/charts/DiagnosticOverviewChart";

export const ResultsCompareView: React.FC<{
  overview: WorkspaceOverview | null;
  focusTarget: FocusTarget | null;
  onRefresh: () => Promise<void>;
  onNavigate: (target: FocusTarget) => void;
}> = ({ overview, focusTarget, onRefresh, onNavigate }) => {
  const { t } = useI18n();
  const [tab, setTab] = useState<"explorer" | "compare">("explorer");
  const [selectedArtId, setSelectedArtId] = useState<string>("");
  const [artifactFilter, setArtifactFilter] = useState("");
  const [parsedTable, setParsedTable] = useState<ParsedTable | null>(null);
  const [revealAckOpen, setRevealAckOpen] = useState(false);
  const [includeRestricted, setIncludeRestricted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Comparison state
  const [leftId, setLeftId] = useState("");
  const [rightId, setRightId] = useState("");
  const [leftSe, setLeftSe] = useState("conventional_OLS");
  const [rightSe, setRightSe] = useState("conventional_OLS");
  const [tolerance, setTolerance] = useState("1e-8");
  const [purpose, setPurpose] = useState("Sequential vs parallel coefficient reconciliation");
  const [latestCmp, setLatestCmp] = useState<ComparisonResult | null>(null);

  const csvArts = overview?.artifacts.filter((a) => a.artifactType === "csv_table") ?? [];
  const publicCsvArts = csvArts.filter((a) => a.sensitivity !== "restricted_confidential");
  const af = artifactFilter.trim().toLowerCase();
  const filteredArtifacts =
    overview?.artifacts.filter(
      (a) =>
        !af ||
        a.relativePath.toLowerCase().includes(af) ||
        (a.schemaKind ?? "").toLowerCase().includes(af) ||
        a.parserStatus.toLowerCase().includes(af),
    ) ?? [];

  useEffect(() => {
    if (focusTarget?.tab === "compare") setTab("compare");
    else if (focusTarget?.tab === "explorer") setTab("explorer");
  }, [focusTarget]);

  useEffect(() => {
    if (!overview) return;
    if (focusTarget?.artifactId) {
      setSelectedArtId(focusTarget.artifactId);
      setIncludeRestricted(false);
    } else if (!selectedArtId && publicCsvArts.length > 0) {
      const preferred =
        publicCsvArts.find((a) => a.relativePath.includes("stage06_seq")) ??
        publicCsvArts.find((a) => a.relativePath.includes("md01_fit")) ??
        publicCsvArts[0];
      setSelectedArtId(preferred.id);
    }
    if (!leftId && publicCsvArts.length > 0) {
      const seq = publicCsvArts.find((a) => a.relativePath.includes("stage06_seq")) ?? publicCsvArts[0];
      setLeftId(seq.id);
    }
    if (!rightId && publicCsvArts.length > 1) {
      const par = publicCsvArts.find((a) => a.relativePath.includes("stage06_par")) ?? publicCsvArts[1];
      setRightId(par.id);
    }
    if (overview.comparisons.length > 0 && !latestCmp) {
      setLatestCmp(overview.comparisons[0]);
    }
  }, [overview, focusTarget]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selectedArtId) {
      setParsedTable(null);
      return;
    }
    const art = overview?.artifacts.find((a) => a.id === selectedArtId);
    if (!art || art.artifactType !== "csv_table") {
      setParsedTable(null);
      return;
    }
    if (art.sensitivity === "restricted_confidential" && !includeRestricted) {
      setParsedTable(null);
      return;
    }
    setError(null);
    api
      .readArtifactTable(selectedArtId, includeRestricted)
      .then(setParsedTable)
      .catch((e) => {
        setParsedTable(null);
        setError(String(e));
      });
  }, [selectedArtId, includeRestricted, overview]);

  if (!overview) {
    return (
      <EmptyState
        title="No workspace selected"
        description="Open a research workspace first to explore aggregate tables and reconcile evidence."
      />
    );
  }

  const selectedArt = overview.artifacts.find((a) => a.id === selectedArtId) ?? null;

  const handleRunCompare = async () => {
    if (!leftId || !rightId) return;
    setError(null);
    try {
      const parsedTol = Number(tolerance);
      const res = await api.runComparison({
        workspaceId: overview.workspace.id,
        purpose,
        leftArtifactId: leftId,
        rightArtifactId: rightId,
        declaredTolerance: Number.isFinite(parsedTol) && parsedTol > 0 ? parsedTol : null,
        leftSeFilter: leftSe.trim() || null,
        rightSeFilter: rightSe.trim() || null,
      });
      setLatestCmp(res);
      await onRefresh();
    } catch (e) {
      setError(String(e));
    }
  };

  const traceSelected = () => {
    if (!selectedArt) return;
    onNavigate({
      section: "evidence",
      tab: "lineage",
      lineageType: "artifact",
      lineageId: selectedArt.id,
    });
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.results.title}</h1>
          <p className="page-subtitle">{t.results.subtitle}</p>
        </div>
        <div className="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={tab === "explorer"}
            onClick={() => setTab("explorer")}
          >
            {t.results.tabExplorer}
          </button>
          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={tab === "compare"}
            onClick={() => setTab("compare")}
          >
            {t.results.tabCompare}
          </button>
        </div>
      </div>

      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {tab === "explorer" ? (
        <div className="split-analysis">
          <section className="sheet artifact-sidebar">
            <div className="sheet-header">
              <h2 className="sheet-title">{t.results.artifactsList}</h2>
              <span className="sheet-meta">{filteredArtifacts.length} / {overview.artifacts.length}</span>
            </div>
            <input
              type="search"
              className="input"
              style={{ width: "100%", marginBottom: 10, paddingBlock: 5, fontSize: "var(--text-xs)" }}
              aria-label={t.results.filterArtifacts}
              placeholder={t.results.filterArtifacts}
              value={artifactFilter}
              onChange={(e) => setArtifactFilter(e.target.value)}
            />
            <div className="stack" style={{ gap: 7 }}>
              {filteredArtifacts.map((art) => (
                <button
                  key={art.id}
                  type="button"
                  className="catalog-btn"
                  aria-pressed={selectedArtId === art.id}
                  onClick={() => {
                    setIncludeRestricted(false);
                    setSelectedArtId(art.id);
                  }}
                >
                  <div className="row-wrap" style={{ justifyContent: "space-between", width: "100%" }}>
                    <span className="catalog-code">{art.artifactType}</span>
                    <StatusBadge status={art.parserStatus} />
                  </div>
                  <div className="mono" style={{ fontSize: "0.73rem", wordBreak: "break-all" }}>
                    {art.relativePath.replace(/^outputs\//, "")}
                  </div>
                </button>
              ))}
            </div>
          </section>

          <div className="stack" style={{ gap: 16 }}>
            {selectedArt?.sensitivity === "restricted_confidential" && !includeRestricted ? (
              <section className="sheet">
                <div className="callout callout-warn">
                  <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                  <div className="stack" style={{ gap: 8 }}>
                    <strong>{t.results.restrictedNotice}</strong>
                    <div className="mono" style={{ fontSize: "0.75rem" }}>
                      {selectedArt.relativePath} · SHA256: {selectedArt.sha256.slice(0, 16)}
                    </div>
                    <div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setRevealAckOpen(true)}
                      >
                        {t.results.showRestricted}
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            ) : selectedArt && selectedArt.artifactType !== "csv_table" ? (
              <section className="sheet">
                <div className="sheet-header">
                  <h2 className="sheet-title">Metadata-Only Artifact Attachment</h2>
                  <StatusBadge status={selectedArt.parserStatus} />
                </div>
                <div className="stack" style={{ gap: 6, fontSize: "var(--text-sm)" }}>
                  <div>
                    Path: <span className="mono">{selectedArt.relativePath}</span>
                  </div>
                  <div>
                    SHA256: <span className="mono">{selectedArt.sha256}</span>
                  </div>
                  <div>
                    Size: <span className="tabular">{selectedArt.sizeBytes.toLocaleString()} bytes</span>
                  </div>
                  <p className="sheet-meta">
                    {selectedArt.parserNote ??
                      "Binary or non-tabular evidence is tracked by SHA256 only. RDS files are never deserialized in Thesis Studio."}
                  </p>
                  <div style={{ marginTop: 6 }}>
                    <ProvenanceLink label="Trace Lineage" onClick={traceSelected} />
                  </div>
                </div>
              </section>
            ) : parsedTable ? (
              <>
                {parsedTable.schemaKind === "cfa_fit" && (
                  <FitComparisonChart table={parsedTable} onTraceSource={traceSelected} />
                )}
                {parsedTable.schemaKind === "coefficients" && (
                  <ForestPlotChart table={parsedTable} onTraceSource={traceSelected} />
                )}
                {(parsedTable.schemaKind === "icc" || parsedTable.schemaKind === "reliability") && (
                  <ReliabilityProfileChart table={parsedTable} onTraceSource={traceSelected} />
                )}
                {(parsedTable.schemaKind === "invariance" ||
                  parsedTable.schemaKind === "htmt2" ||
                  parsedTable.schemaKind === "nested_steps" ||
                  parsedTable.schemaKind === "diagnostics") && (
                  <DiagnosticOverviewChart table={parsedTable} onTraceSource={traceSelected} />
                )}
                <section className="sheet">
                  <div className="sheet-header">
                    <h2 className="sheet-title">Source Aggregate Table</h2>
                    <StatusBadge status={selectedArt?.parserStatus ?? "parsed"} />
                  </div>
                  <EvidenceTable table={parsedTable} onInspectSource={traceSelected} />
                </section>
              </>
            ) : (
              <EmptyState
                title="Select a CSV artifact"
                description="Choose an aggregate result table from the left to inspect exact rows, warnings, and linked visualizations."
              />
            )}
          </div>
        </div>
      ) : (
        <div className="stack" style={{ gap: 16 }}>
          <section className="sheet">
            <div className="sheet-header">
              <div className="row-wrap">
                <GitCompare size={18} aria-hidden="true" />
                <h2 className="sheet-title">{t.results.compareTitle}</h2>
              </div>
              <span className="sheet-meta">Comparability gate runs BEFORE numerical diff</span>
            </div>

            <div className="grid-2" style={{ marginBottom: 12 }}>
              <div>
                <label className="field-label" htmlFor="cmp-left">
                  {t.results.compareLeft}
                </label>
                <select
                  id="cmp-left"
                  className="select"
                  style={{ width: "100%" }}
                  value={leftId}
                  onChange={(e) => setLeftId(e.target.value)}
                >
                  {publicCsvArts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.relativePath.replace(/^outputs\//, "")}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="cmp-right">
                  {t.results.compareRight}
                </label>
                <select
                  id="cmp-right"
                  className="select"
                  style={{ width: "100%" }}
                  value={rightId}
                  onChange={(e) => setRightId(e.target.value)}
                >
                  {publicCsvArts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.relativePath.replace(/^outputs\//, "")}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid-4" style={{ marginBottom: 12 }}>
              <div>
                <label className="field-label" htmlFor="cmp-lse">
                  {t.results.compareLeftSe}
                </label>
                <input
                  id="cmp-lse"
                  className="input mono"
                  style={{ width: "100%" }}
                  value={leftSe}
                  onChange={(e) => setLeftSe(e.target.value)}
                  placeholder="conventional_OLS | HC3"
                />
              </div>
              <div>
                <label className="field-label" htmlFor="cmp-rse">
                  {t.results.compareRightSe}
                </label>
                <input
                  id="cmp-rse"
                  className="input mono"
                  style={{ width: "100%" }}
                  value={rightSe}
                  onChange={(e) => setRightSe(e.target.value)}
                  placeholder="conventional_OLS | HC3 | bootstrap_BCA"
                />
              </div>
              <div>
                <label className="field-label" htmlFor="cmp-tol">
                  {t.results.compareTolerance}
                </label>
                <input
                  id="cmp-tol"
                  className="input mono"
                  style={{ width: "100%" }}
                  value={tolerance}
                  onChange={(e) => setTolerance(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="cmp-purpose">
                  Purpose
                </label>
                <input
                  id="cmp-purpose"
                  className="input"
                  style={{ width: "100%" }}
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                />
              </div>
            </div>

            <div className="row-wrap" style={{ justifyContent: "space-between" }}>
              <div className="row-wrap">
                {/* Quick honest presets pointing to actual registered files */}
                {publicCsvArts.some((a) => a.relativePath.includes("spss")) && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const seq = publicCsvArts.find((a) => a.relativePath.includes("stage06_seq"));
                      const spss = publicCsvArts.find((a) => a.relativePath.includes("spss"));
                      if (seq && spss) {
                        setLeftId(seq.id);
                        setRightId(spss.id);
                        setLeftSe("conventional_OLS");
                        setRightSe("conventional_OLS");
                        setPurpose("R conventional OLS vs external SPSS 20 OLS");
                      }
                    }}
                  >
                    Preset: R vs SPSS 20
                  </button>
                )}
                {publicCsvArts.some((a) => a.relativePath.includes("smartpls")) && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const seq = publicCsvArts.find((a) => a.relativePath.includes("stage06_seq"));
                      const pls = publicCsvArts.find((a) => a.relativePath.includes("smartpls"));
                      if (seq && pls) {
                        setLeftId(seq.id);
                        setRightId(pls.id);
                        setLeftSe("conventional_OLS");
                        setRightSe("bootstrap_BCA");
                        setPurpose("R OLS vs external SmartPLS composite (different estimands)");
                      }
                    }}
                  >
                    Preset: R OLS vs SmartPLS
                  </button>
                )}
                {publicCsvArts.some((a) => a.relativePath.includes("stage06_seq")) && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const seq = publicCsvArts.find((a) => a.relativePath.includes("stage06_seq"));
                      if (seq) {
                        setLeftId(seq.id);
                        setRightId(seq.id);
                        setLeftSe("conventional_OLS");
                        setRightSe("HC3");
                        setPurpose("Conventional OLS SE vs HC3 robust SE");
                      }
                    }}
                  >
                    Preset: OLS vs HC3
                  </button>
                )}
              </div>
              <button type="button" className="btn btn-primary" onClick={handleRunCompare}>
                {t.results.runCompare}
              </button>
            </div>
          </section>

          {latestCmp && (
            <section className="sheet">
              <div className="sheet-header">
                <div>
                  <h2 className="sheet-title">{t.results.comparabilityGate}</h2>
                  <div className="sheet-meta">{latestCmp.purpose}</div>
                </div>
                <div className="row-wrap">
                  <StatusBadge status={latestCmp.category} />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const lines: string[] = [
                        `# Comparison Record — ${latestCmp.purpose}`,
                        "",
                        `- **Comparison ID:** \`${latestCmp.id}\``,
                        `- **Category:** \`${latestCmp.category}\``,
                        `- **Left Source:** \`${latestCmp.leftSource}\` (SHA256: \`${latestCmp.leftSha256}\`)`,
                        `- **Right Source:** \`${latestCmp.rightSource}\` (SHA256: \`${latestCmp.rightSha256}\`)`,
                        `- **Declared Tolerance:** ${latestCmp.declaredTolerance ?? "suppressed / none"}`,
                        `- **Created:** ${latestCmp.createdAt}`,
                        "",
                        "## Metadata Differences",
                        ...(latestCmp.metadataDifferences.length > 0
                          ? latestCmp.metadataDifferences.map((d) => `- ${d}`)
                          : ["- None detected across estimator, SE type, N, unit, scale, and CI level."]),
                        "",
                        "## Aligned Rows (Stored Precision)",
                        "| Model | Term | Statistic | Left | Right | |Diff| | Match |",
                        "|---|---|---|---|---|---:|---|",
                        ...latestCmp.rows.map(
                          (r) =>
                            `| \`${r.modelId}\` | ${r.termLabel} (\`${r.termId}\`) | \`${r.statisticKey}\` | ${r.leftRaw ?? "—"} | ${r.rightRaw ?? "—"} | ${r.absDiff !== null && r.absDiff !== undefined ? r.absDiff.toExponential(6) : "—"} | \`${r.matchStatus}\` |`,
                        ),
                        "",
                        "## Limitations",
                        ...latestCmp.limitations.map((l) => `- ${l}`),
                        "",
                      ];
                      const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `comparison_${latestCmp.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.md`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                  >
                    <Download size={13} aria-hidden="true" />
                    Export Comparison Record (Markdown)
                  </button>
                </div>
              </div>

              {latestCmp.metadataDifferences.length > 0 && (
                <div className="callout callout-warn" style={{ marginBottom: 14 }}>
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                  <div className="stack" style={{ gap: 2 }}>
                    <strong>Metadata / Estimand Differences Detected:</strong>
                    {latestCmp.metadataDifferences.map((d, i) => (
                      <div key={i} className="mono" style={{ fontSize: "0.75rem" }}>
                        {d}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <ComparisonSensitivityChart comparison={latestCmp} />

              <div className="table-scroll" style={{ marginTop: 14 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th>Term</th>
                      <th>Statistic</th>
                      <th className="num">Left (Stored)</th>
                      <th className="num">Right (Stored)</th>
                      <th className="num">|Diff|</th>
                      <th>Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {latestCmp.rows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="mono">{row.modelId}</td>
                        <td>
                          <strong>{row.termLabel}</strong> <span className="sheet-meta mono">({row.termId})</span>
                        </td>
                        <td className="mono">{row.statisticKey}</td>
                        <td className="num">{row.leftRaw ?? "—"}</td>
                        <td className="num">{row.rightRaw ?? "—"}</td>
                        <td className="num">{row.absDiff !== null && row.absDiff !== undefined ? row.absDiff.toExponential(3) : "—"}</td>
                        <td>
                          <StatusBadge status={row.matchStatus} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="sheet-meta" style={{ marginTop: 10 }}>
                {latestCmp.limitations.join(" · ")}
              </div>
            </section>
          )}
        </div>
      )}

      <ConfirmDialog
        open={revealAckOpen}
        title="Reveal Restricted Confidential Artifact"
        description="This file contains branch-level, influence, or CV records that are hidden by default and excluded from standard reports and portable archives."
        confirmLabel="Reveal Temporarily"
        requireAckLabel="I confirm I am authorized to view this restricted artifact locally and will not share screenshots or exports containing individual rows."
        onConfirm={() => {
          setRevealAckOpen(false);
          setIncludeRestricted(true);
        }}
        onCancel={() => setRevealAckOpen(false)}
      />
    </div>
  );
};
