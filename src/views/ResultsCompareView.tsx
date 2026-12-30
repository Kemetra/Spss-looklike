import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import type {
  Artifact,
  ComparisonResult,
  FocusTarget,
  ParsedTable,
  ScientificStatus,
  WorkspaceOverview,
} from "../types/domain";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { PageHeader } from "../components/PageHeader";
import { fileLabel, shortNameById } from "../study/names";
import {
  analysisOfArtifact,
  hypothesisTable,
  publicTables,
  tablesForAnalysis,
  type StudyState,
} from "../study/outline";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Disclosure } from "../components/Disclosure";
import { EmptyState } from "../components/EmptyState";
import { EvidenceTable } from "../components/EvidenceTable";
import { HypothesisFigure, intervalHeadline, readHypotheses } from "../components/HypothesisFigure";
import { Mixed } from "../components/Mixed";
import { PageTabs } from "../components/PageTabs";
import { StateIcon } from "../components/StateIcon";
import { StatusBadge } from "../components/StatusBadge";
import { ChartStateNote } from "../components/charts/ChartFrame";
import { ComparisonSensitivityChart } from "../components/charts/ComparisonSensitivityChart";
import { DiagnosticOverviewChart } from "../components/charts/DiagnosticOverviewChart";
import { FitComparisonChart } from "../components/charts/FitComparisonChart";
import { ForestPlotChart } from "../components/charts/ForestPlotChart";
import { ReliabilityProfileChart } from "../components/charts/ReliabilityProfileChart";

type Tab = "explorer" | "files" | "compare";

/** Scale codes (HOURS) as the study names them in the reader's language. */
function useScaleName(overview: WorkspaceOverview): (code: string) => string {
  const { locale } = useI18n();
  return useCallback(
    (code: string) => {
      const c = overview.constructs.find((x) => x.code === code);
      return (locale === "ar" && c?.labelAr) || c?.label || code;
    },
    [overview.constructs, locale],
  );
}

interface ViewProps {
  overview: WorkspaceOverview;
  onNavigate: (target: FocusTarget) => void;
}

export const ResultsCompareView: React.FC<{
  overview: WorkspaceOverview | null;
  focusTarget: FocusTarget | null;
  onRefresh: () => Promise<void>;
  onNavigate: (target: FocusTarget) => void;
}> = ({ overview, focusTarget, onRefresh, onNavigate }) => {
  const { t } = useI18n();

  if (!overview) {
    return (
      <EmptyState
        title={t.noStudyTitle}
        description={t.noStudyDesc}
        action={
          <button type="button" className="btn btn-primary" onClick={() => onNavigate({ section: "research" })}>
            {t.goToStart}
          </button>
        }
      />
    );
  }

  const tab: Tab =
    focusTarget?.tab === "compare" || focusTarget?.tab === "files" ? focusTarget.tab : "explorer";
  const tabs: { id: Tab; label: string }[] = [
    { id: "explorer", label: t.results.tabExplorer },
    { id: "files", label: t.results.tabFiles },
    { id: "compare", label: t.results.tabCompare },
  ];

  return (
    <PageTabs
      label={t.results.title}
      tabs={tabs}
      current={tab}
      onSelect={(id) => onNavigate({ section: "results", tab: id === "explorer" ? undefined : id })}
    >
      {tab === "explorer" && (
        <ResultPage
          key={`${focusTarget?.analysisId ?? ""}|${focusTarget?.artifactId ?? ""}`}
          overview={overview}
          focusTarget={focusTarget}
          onNavigate={onNavigate}
        />
      )}
      {tab === "files" && <FileList overview={overview} onNavigate={onNavigate} />}
      {tab === "compare" && <ComparePage overview={overview} onRefresh={onRefresh} />}
    </PageTabs>
  );
};

const STATE_OF: Partial<Record<ScientificStatus, StudyState>> = {
  verified: "verified",
  inadmissible: "inadmissible",
};

const ResultPage: React.FC<ViewProps & { focusTarget: FocusTarget | null }> = ({
  overview,
  focusTarget,
  onNavigate,
}) => {
  const { locale, t, tx, tb } = useI18n();
  const nameOf = useScaleName(overview);
  const focused = overview.artifacts.find((a) => a.id === focusTarget?.artifactId) ?? null;
  const analysisId = focusTarget?.analysisId ?? (focused ? analysisOfArtifact(overview, focused.id) : null);
  const siblings = useMemo(
    () => (analysisId ? tablesForAnalysis(overview, analysisId) : []),
    [overview, analysisId],
  );
  const initial = focused ?? siblings[0] ?? (analysisId ? null : (hypothesisTable(overview) ?? publicTables(overview)[0])) ?? null;

  const [artifactId, setArtifactId] = useState(initial?.id ?? null);
  const [table, setTable] = useState<ParsedTable | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [revealOpen, setRevealOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const artifact = overview.artifacts.find((a) => a.id === artifactId) ?? null;
  const isHidden = artifact?.sensitivity === "restricted_confidential" && !revealed;
  const isTable = artifact?.artifactType === "csv_table";

  useEffect(() => {
    setTable(null);
    setError(null);
    if (!artifactId || !isTable || isHidden) return;
    let live = true;
    api
      .readArtifactTable(artifactId, revealed)
      .then((x) => live && setTable(x))
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [artifactId, isTable, isHidden, revealed]);

  if (!artifact) {
    return (
      <EmptyState
        title={tx("No results yet", "لا توجد نتائج بعد")}
        description={tx(
          "Results appear here after the analysis runs, or when its files are in the study folder.",
          "تظهر النتائج هنا بعد تشغيل التحليل، أو عند وجود ملفاتها في مجلد الدراسة.",
        )}
        action={
          <button type="button" className="btn btn-primary" onClick={() => onNavigate({ section: "analysis" })}>
            {tx("See the analyses", "اعرض التحليلات")}
          </button>
        }
      />
    );
  }

  const run = overview.runs.find((r) => r.id === artifact.runId) ?? null;
  const status = run?.scientificStatus;
  // A table without a run still says itself that none of its models can be used.
  const admissible = table?.headers.findIndex((h) => h.toLowerCase() === "admissible") ?? -1;
  const refused = !run && admissible >= 0 && table!.rows.length > 0 && table!.rows.every((r) => /^(false|f|0)$/i.test(r[admissible]?.raw.trim() ?? ""));
  const state = refused ? "inadmissible" : ((status && STATE_OF[status]) ?? "review");
  const pageName = (run && shortNameById(run.analysisId, locale)) ?? fileLabel(artifact.relativePath, locale);
  const hyp = table?.schemaKind === "coefficients" ? readHypotheses(table, overview, locale) : null;
  const headline = hyp && hyp.rows.length > 0 ? intervalHeadline(hyp, locale) : "";
  const outcomes = overview.constructs.filter((c) => c.role === "outcome");
  const outcome = outcomes.length === 1 ? (locale === "ar" && outcomes[0].labelAr) || outcomes[0].label : null;

  const trace = () =>
    onNavigate({ section: "evidence", tab: "lineage", lineageType: "artifact", lineageId: artifact.id });

  const stateLine =
    state === "verified"
      ? tx("Confirmed in the study's own record.", "نتيجة مؤكَّدة في سجل الدراسة.")
      : state === "inadmissible"
        ? tx("Not acceptable: do not build on these numbers.", "نتيجة غير مقبولة، فلا تبنِ على هذه الأرقام.")
        : status === "unknown"
          ? tx("Incomplete results, not reviewed. Do not rely on them in the thesis.", "نتائج غير مكتملة ولم تُراجَع. لا تعتمدها في الرسالة.")
          : tx("Preliminary results, not reviewed yet. Do not rely on them in the thesis.", "نتائج أولية لم تُراجَع بعد. لا تعتمدها في الرسالة.");

  return (
    <div className="stack stack-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{headline || pageName}</h1>
          {isTable && (
            <p className="page-state">
              <StateIcon state={state} />
              <span>{stateLine}</span>
              {state !== "verified" && (
                <button
                  type="button"
                  className="link"
                  onClick={() =>
                    onNavigate(run ? { section: "analysis", analysisId: run.analysisId } : { section: "research" })
                  }
                >
                  {tx("What is needed?", "ما المطلوب؟")}
                </button>
              )}
            </p>
          )}
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => onNavigate({ section: "evidence" })}>
            {tx("Open the report draft", "افتح مسودة التقرير")}
          </button>
        </div>
      </div>

      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>
            {tx("This file could not be read.", "تعذّرت قراءة هذا الملف.")} <bdi dir="auto">{tb(error)}</bdi>
          </span>
        </div>
      )}

      {!hyp &&
        run?.warnings.map((w) => (
          <div key={w} className="callout callout-warn">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{tb(w)}</span>
          </div>
        ))}

      {siblings.length > 1 && siblings.some((s) => s.id === artifact.id) && (
        <div className="row-wrap">
          {siblings.map((s) => (
            <button
              key={s.id}
              type="button"
              className="pill-filter"
              aria-pressed={s.id === artifact.id}
              title={s.relativePath}
              onClick={() => setArtifactId(s.id)}
            >
              {siblingLabel(s, siblings, locale)}
            </button>
          ))}
        </div>
      )}

      {isHidden && (
        <div className="callout callout-warn">
          <ShieldAlert size={18} aria-hidden="true" />
          <div className="stack">
            <span>{t.results.restrictedNotice}</span>
            <div>
              <button type="button" className="btn btn-sm" onClick={() => setRevealOpen(true)}>
                {t.results.showRestricted}
              </button>
            </div>
          </div>
        </div>
      )}

      {!isTable && (
        <p>
          {tx(
            "This file is kept for the record. The app notes its fingerprint and does not open its content.",
            "هذا الملف محفوظ للتوثيق. البرنامج يسجّل بصمته ولا يفتح محتواه.",
          )}
        </p>
      )}

      {isTable && !isHidden && !table && !error && <p role="status">{t.common.loading}</p>}

      {table && hyp && hyp.rows.length > 0 && (
        <ChartStateNote.Provider value={stateLine}>
          <HypothesisFigure data={hyp} outcome={outcome} verified={state === "verified"} />
          <Disclosure title={tx("Chart to save, and the full table", "الرسم القابل للحفظ والجدول الكامل")}>
            <ForestPlotChart table={table} data={hyp} verified={state === "verified"} onTraceSource={trace} />
          </Disclosure>
        </ChartStateNote.Provider>
      )}
      {table && !(hyp && hyp.rows.length > 0) && (
        <ChartStateNote.Provider value={stateLine}>
          <TableFigure table={table} nameOf={nameOf} onTrace={trace} />
        </ChartStateNote.Provider>
      )}

      <Disclosure title={tx("About this file", "معلومات الملف")}>
        <div className="stack">
          <span className="mono">{artifact.relativePath}</span>
          <span className="sheet-meta">
            {tx("Size:", "الحجم:")} {artifact.sizeBytes.toLocaleString("en")} {t.common.bytes}
          </span>
          <span className="sheet-meta">
            {tx("Fingerprint (SHA256):", "البصمة (SHA256):")} <span className="mono">{artifact.sha256}</span>
          </span>
          {artifact.parserNote && <span className="sheet-meta">{tb(artifact.parserNote)}</span>}
          <div>
            <button type="button" className="link" onClick={trace}>
              {t.research.traceLineage}
            </button>
          </div>
        </div>
      </Disclosure>

      <ConfirmDialog
        open={revealOpen}
        title={tx("Show the restricted file?", "إظهار الملف السري؟")}
        description={tx(
          "It holds records about single people or places. It stays out of reports and saved copies.",
          "يحتوي على بيانات أشخاص أو أماكن بعينها، ولن يدخل في التقارير أو النسخ المحفوظة.",
        )}
        confirmLabel={tx("Show it now", "أظهره الآن")}
        requireAckLabel={tx(
          "I am allowed to see this file and will not share its individual rows.",
          "مسموح لي بالاطلاع على هذا الملف، ولن أشارك صفوفه الفردية.",
        )}
        onConfirm={() => {
          setRevealOpen(false);
          setRevealed(true);
        }}
        onCancel={() => setRevealOpen(false)}
      />
    </div>
  );
};

function siblingLabel(file: Artifact, all: Artifact[], locale: "en" | "ar"): string {
  const label = fileLabel(file.relativePath, locale);
  const twins = all.filter((a) => fileLabel(a.relativePath, locale) === label);
  return twins.length > 1 ? `${label} (${twins.indexOf(file) + 1})` : label;
}

const TableFigure: React.FC<{
  table: ParsedTable;
  nameOf: (code: string) => string;
  onTrace: () => void;
}> = ({ table, nameOf, onTrace }) => {
  const kind = table.schemaKind;
  const hasEstimates = table.headers.some((h) => h.toLowerCase() === "estimate");
  if (kind === "cfa_fit") return <FitComparisonChart table={table} onTraceSource={onTrace} />;
  if ((kind === "icc" || kind === "reliability") && hasEstimates) {
    return <ReliabilityProfileChart table={table} nameOf={nameOf} onTraceSource={onTrace} />;
  }
  if (["reliability", "invariance", "htmt2", "nested_steps", "diagnostics"].includes(kind)) {
    return <DiagnosticOverviewChart table={table} nameOf={nameOf} onTraceSource={onTrace} />;
  }
  return <EvidenceTable table={table} onInspectSource={onTrace} />;
};

const FileList: React.FC<ViewProps> = ({ overview, onNavigate }) => {
  const { locale, t, tx } = useI18n();
  const [filter, setFilter] = useState("");
  const q = filter.trim().toLowerCase();
  const files = overview.artifacts.filter(
    (a) => !q || a.relativePath.toLowerCase().includes(q) || fileLabel(a.relativePath, locale).toLowerCase().includes(q),
  );

  return (
    <div className="stack">
      <div className="page-header">
        <h1 className="page-title">{t.results.artifactsList}</h1>
        <input
          type="search"
          className="input"
          style={{ width: 260 }}
          aria-label={t.results.filterArtifacts}
          placeholder={t.results.filterArtifacts}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      {files.length === 0 ? (
        <p className="sheet-meta">{tx("No file has this name.", "لا يوجد ملف بهذا الاسم.")}</p>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>{tx("Contents", "المحتوى")}</th>
              <th>{tx("Analysis", "التحليل")}</th>
              <th>{tx("File", "الملف")}</th>
              <th>{tx("File reading", "قراءة الملف")}</th>
            </tr>
          </thead>
          <tbody>
            {files.map((a) => {
              const id = analysisOfArtifact(overview, a.id);
              return (
                <tr key={a.id}>
                  <td>
                    <button
                      type="button"
                      className="row-button"
                      onClick={() => onNavigate({ section: "results", artifactId: a.id })}
                    >
                      <Mixed>{fileLabel(a.relativePath, locale)}</Mixed>
                    </button>
                  </td>
                  <td>{id ? (shortNameById(id, locale) ?? id) : "—"}</td>
                  <td className="mono">{a.relativePath.replace(/^outputs\//, "")}</td>
                  <td>
                    <StatusBadge status={a.parserStatus} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
};

function exportComparison(cmp: ComparisonResult) {
  const lines: string[] = [
    `# Comparison Record — ${cmp.purpose}`,
    "",
    `- **Comparison ID:** \`${cmp.id}\``,
    `- **Category:** \`${cmp.category}\``,
    `- **Left Source:** \`${cmp.leftSource}\` (SHA256: \`${cmp.leftSha256}\`)`,
    `- **Right Source:** \`${cmp.rightSource}\` (SHA256: \`${cmp.rightSha256}\`)`,
    `- **Declared Tolerance:** ${cmp.declaredTolerance ?? "suppressed / none"}`,
    `- **Created:** ${cmp.createdAt}`,
    "",
    "## Metadata Differences",
    ...(cmp.metadataDifferences.length > 0
      ? cmp.metadataDifferences.map((d) => `- ${d}`)
      : ["- None detected across estimator, SE type, N, unit, scale, and CI level."]),
    "",
    "## Aligned Rows (Stored Precision)",
    "| Model | Term | Statistic | Left | Right | |Diff| | Match |",
    "|---|---|---|---|---|---:|---|",
    ...cmp.rows.map(
      (r) =>
        `| \`${r.modelId}\` | ${r.termLabel} (\`${r.termId}\`) | \`${r.statisticKey}\` | ${r.leftRaw ?? "—"} | ${r.rightRaw ?? "—"} | ${r.absDiff !== null && r.absDiff !== undefined ? r.absDiff.toExponential(6) : "—"} | \`${r.matchStatus}\` |`,
    ),
    "",
    "## Limitations",
    ...cmp.limitations.map((l) => `- ${l}`),
    "",
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `comparison_${cmp.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

const STAT_LABELS: Record<string, { en: string; ar: string }> = {
  estimate: { en: "Estimate", ar: "التقدير" },
  std_error: { en: "Standard error", ar: "الخطأ المعياري" },
  ci_lower: { en: "Interval, lower", ar: "بداية الفترة" },
  ci_upper: { en: "Interval, upper", ar: "نهاية الفترة" },
  p_value: { en: "p value", ar: "قيمة p" },
  p_holm: { en: "p after Holm", ar: "p بعد Holm" },
};

const ComparePage: React.FC<{ overview: WorkspaceOverview; onRefresh: () => Promise<void> }> = ({
  overview,
  onRefresh,
}) => {
  const { locale, t, tx, tb } = useI18n();
  const nameOf = useScaleName(overview);
  const rowLabel = useCallback(
    (row: ComparisonResult["rows"][number]) => {
      const named = nameOf(row.termId);
      return `${named === row.termId ? row.termLabel : named} (${STAT_LABELS[row.statisticKey]?.[locale] ?? row.statisticKey})`;
    },
    [nameOf, locale],
  );
  const tables = publicTables(overview).filter((a) => a.schemaKind === "coefficients" || a.schemaKind === "cfa_fit");
  const find = (part: string) => tables.find((a) => a.relativePath.includes(part));
  const seq = find("_seq_");
  const spss = find("spss");
  const pls = find("smartpls");

  const [leftId, setLeftId] = useState((seq ?? tables[0])?.id ?? "");
  const [rightId, setRightId] = useState((find("_par_") ?? tables[1] ?? tables[0])?.id ?? "");
  const [leftSe, setLeftSe] = useState("conventional_OLS");
  const [rightSe, setRightSe] = useState("conventional_OLS");
  const [tolerance, setTolerance] = useState("1e-8");
  const [purpose, setPurpose] = useState("Sequential vs parallel coefficient reconciliation");
  const [latest, setLatest] = useState<ComparisonResult | null>(overview.comparisons[0] ?? null);
  const [error, setError] = useState<string | null>(null);

  if (tables.length < 2) {
    return (
      <EmptyState
        title={t.results.compareTitle}
        description={tx(
          "You need two result tables in the study folder, for example one from R and one from SPSS.",
          "تحتاج إلى جدولي نتائج في مجلد الدراسة، مثل جدول من R وآخر من SPSS.",
        )}
      />
    );
  }

  const optionLabel = (a: Artifact) => {
    const id = analysisOfArtifact(overview, a.id);
    const twins = tables.filter((x) => analysisOfArtifact(overview, x.id) === id && fileLabel(x.relativePath, locale) === fileLabel(a.relativePath, locale));
    const suffix = twins.length > 1 ? ` (${twins.indexOf(a) + 1})` : "";
    return `${(id && shortNameById(id, locale)) || fileLabel(a.relativePath, locale)}${suffix}`;
  };
  const pathOf = (id: string) => tables.find((a) => a.id === id)?.relativePath.replace(/^outputs\//, "") ?? "";

  const compare = async (spec: { left: string; right: string; leftSe: string; rightSe: string; purpose: string }) => {
    setError(null);
    try {
      const parsedTol = Number(tolerance);
      const res = await api.runComparison({
        workspaceId: overview.workspace.id,
        purpose: spec.purpose,
        leftArtifactId: spec.left,
        rightArtifactId: spec.right,
        declaredTolerance: Number.isFinite(parsedTol) && parsedTol > 0 ? parsedTol : null,
        leftSeFilter: spec.leftSe.trim() || null,
        rightSeFilter: spec.rightSe.trim() || null,
      });
      setLatest(res);
      await onRefresh();
    } catch (e) {
      setError(String(e));
    }
  };

  const applyPreset = (right: Artifact, rse: string, why: string) => {
    if (!seq) return;
    setLeftId(seq.id);
    setRightId(right.id);
    setLeftSe("conventional_OLS");
    setRightSe(rse);
    setPurpose(why);
    compare({ left: seq.id, right: right.id, leftSe: "conventional_OLS", rightSe: rse, purpose: why });
  };

  const presets = seq
    ? [
        spss && {
          label: tx("R against SPSS", "R مقابل SPSS"),
          run: () => applyPreset(spss, "conventional_OLS", "R conventional OLS vs external SPSS OLS"),
        },
        pls && {
          label: tx("R against SmartPLS", "R مقابل SmartPLS"),
          run: () => applyPreset(pls, "bootstrap_BCA", "R OLS vs external SmartPLS composite (different estimands)"),
        },
        {
          label: tx("Conventional against robust (HC3)", "الخطأ التقليدي مقابل المتين HC3"),
          run: () => applyPreset(seq, "HC3", "Conventional OLS SE vs HC3 robust SE"),
        },
      ].filter((x) => Boolean(x))
    : [];

  const counts = latest
    ? {
        same: latest.rows.filter((r) => r.matchStatus === "within_tolerance").length,
        differs: latest.rows.filter((r) => r.matchStatus === "out_of_tolerance").length,
      }
    : null;

  const isConfirmed = (path: string) => {
    const runId = overview.artifacts.find((a) => a.relativePath === path)?.runId;
    return overview.runs.find((r) => r.id === runId)?.scientificStatus === "verified";
  };
  const sourcesNote =
    latest && isConfirmed(latest.leftSource) && isConfirmed(latest.rightSource)
      ? null
      : tx("At least one source is not reviewed yet.", "أحد المصدرين على الأقل لم يُراجَع بعد.");

  const sourceField = (id: string, label: string, value: string, set: (v: string) => void) => (
    <div>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="select full" value={value} onChange={(e) => set(e.target.value)}>
        {tables.map((a) => (
          <option key={a.id} value={a.id}>
            {optionLabel(a)}
          </option>
        ))}
      </select>
      <div className="sheet-meta mono" style={{ marginTop: 4 }}>
        {pathOf(value)}
      </div>
    </div>
  );

  return (
    <div className="stack stack-page">
      <PageHeader title={t.results.compareTitle} subtitle={tx("First we check that the two sources measure the same thing, then we compare number by number.", "نتأكد أولًا أن المصدرين يقيسان الشيء نفسه، ثم نقارن رقمًا برقم.")} />

      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <bdi dir="auto">{tb(error)}</bdi>
        </div>
      )}

      <div className="stack" style={{ gap: 16 }}>
        <div className="grid-2">
          {sourceField("cmp-left", t.results.compareLeft, leftId, setLeftId)}
          {sourceField("cmp-right", t.results.compareRight, rightId, setRightId)}
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!leftId || !rightId}
            onClick={() => compare({ left: leftId, right: rightId, leftSe, rightSe, purpose })}
          >
            {t.results.runCompare}
          </button>
          {presets.length > 0 && <span className="sheet-meta">{tx("or choose a ready comparison:", "أو اختر مقارنة جاهزة:")}</span>}
          {presets.map(
            (x) =>
              x && (
                <button key={x.label} type="button" className="pill-filter" onClick={x.run}>
                  {x.label}
                </button>
              ),
          )}
        </div>
        <Disclosure title={tx("Comparison settings", "إعدادات المقارنة")}>
          <div className="grid-4">
            {(
              [
                ["cmp-lse", t.results.compareLeftSe, leftSe, setLeftSe, true],
                ["cmp-rse", t.results.compareRightSe, rightSe, setRightSe, true],
                ["cmp-tol", t.results.compareTolerance, tolerance, setTolerance, true],
                ["cmp-purpose", tx("Reason for comparing", "سبب المقارنة"), purpose, setPurpose, false],
              ] as [string, string, string, (v: string) => void, boolean][]
            ).map(([id, label, value, set, code]) => (
              <div key={id}>
                <label className="field-label" htmlFor={id}>
                  {label}
                </label>
                <input
                  id={id}
                  dir={code ? "ltr" : "auto"}
                  className={`input full ${code ? "mono" : ""}`}
                  value={value}
                  onChange={(e) => set(e.target.value)}
                />
              </div>
            ))}
          </div>
        </Disclosure>
      </div>

      {latest && counts && (
        <section className="sheet stack" style={{ gap: 18 }}>
          <div className="page-header">
            <div>
              <h2 className="sheet-title">{t.results.comparabilityGate}</h2>
              <p className="page-state">
                <StatusBadge status={latest.category} />
                {latest.category === "directly_comparable" && (
                  <span>
                    {tx(
                      `${counts.same} numbers match, ${counts.differs} differ`,
                      `الأرقام المتطابقة: ${counts.same}، والمختلفة: ${counts.differs}`,
                    )}
                  </span>
                )}
              </p>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => exportComparison(latest)}>
              {tx("Save comparison (Markdown)", "احفظ المقارنة (Markdown)")}
            </button>
          </div>

          {latest.metadataDifferences.length > 0 && (
            <div className="callout callout-warn">
              <AlertTriangle size={16} aria-hidden="true" />
              <div className="stack" style={{ gap: 2 }}>
                <strong>{tx("The two sources differ in:", "المصدران يختلفان في:")}</strong>
                {latest.metadataDifferences.map((d) => (
                  <bdi key={d} dir="ltr">
                    {d}
                  </bdi>
                ))}
              </div>
            </div>
          )}

          <ChartStateNote.Provider value={sourcesNote}>
            <ComparisonSensitivityChart comparison={latest} labelOf={rowLabel} />
          </ChartStateNote.Provider>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tx("Scale", "البُعد")}</th>
                  <th>{tx("Number", "الرقم")}</th>
                  <th>{tx("First", "الأول")}</th>
                  <th>{tx("Second", "الثاني")}</th>
                  <th>{tx("Difference", "الفرق")}</th>
                  <th>{tx("Result", "النتيجة")}</th>
                </tr>
              </thead>
              <tbody>
                {latest.rows.map((row, idx) => {
                  const named = nameOf(row.termId);
                  return (
                    <tr key={idx}>
                      <td>{named === row.termId ? row.termLabel : named}</td>
                      <td>{STAT_LABELS[row.statisticKey]?.[locale] ?? row.statisticKey}</td>
                      <td className="tabular">
                        <bdi dir="ltr">{row.leftRaw ?? "—"}</bdi>
                      </td>
                      <td className="tabular">
                        <bdi dir="ltr">{row.rightRaw ?? "—"}</bdi>
                      </td>
                      <td className="tabular">
                        <bdi dir="ltr">
                          {row.absDiff !== null && row.absDiff !== undefined ? row.absDiff.toExponential(3) : "—"}
                        </bdi>
                      </td>
                      <td>
                        <StatusBadge status={row.matchStatus} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="sheet-meta">{latest.limitations.map(tb).join(" ")}</p>
        </section>
      )}
    </div>
  );
};
