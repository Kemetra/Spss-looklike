import React, { useEffect, useState } from "react";
import { AlertTriangle, ChevronRight } from "lucide-react";
import type {
  AnalysisCatalogItem,
  CommandPreview,
  FocusTarget,
  HostTelemetry,
  LogSnapshot,
  RunRecord,
  WorkspaceOverview,
} from "../types/domain";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { shortName, shortNameById } from "../study/names";
import {
  GROUP_LABELS,
  STATE_LABELS,
  groupOf,
  lockReason,
  studyState,
  type OutlineGroupId,
} from "../study/outline";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Disclosure } from "../components/Disclosure";
import { EmptyState } from "../components/EmptyState";
import { GateCard } from "../components/GateCard";
import { LogViewer } from "../components/LogViewer";
import { MetricCard } from "../components/MetricCard";
import { ReviewSteps } from "../components/ReviewSteps";
import { StateIcon } from "../components/StateIcon";
import { StatusBadge } from "../components/StatusBadge";

const GROUP_ORDER: OutlineGroupId[] = ["sample", "measurement", "hypotheses", "tools"];

const formatTime = (iso: string, locale: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
};

export const AnalysisMonitorView: React.FC<{
  overview: WorkspaceOverview | null;
  focusTarget: FocusTarget | null;
  activeRun: RunRecord | null;
  onRefresh: () => Promise<void>;
  onNavigate: (target: FocusTarget) => void;
}> = ({ overview, focusTarget, activeRun, onRefresh, onNavigate }) => {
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

  const focusRun = overview.runs.find((r) => r.id === focusTarget?.runId);
  const selectedId = focusTarget?.analysisId ?? focusRun?.analysisId;
  const item = overview.catalog.find((c) => c.definition.id === selectedId);

  return item ? (
    <AnalysisDetail
      key={item.definition.id}
      item={item}
      overview={overview}
      focusRunId={focusTarget?.runId ?? null}
      activeRun={activeRun}
      onRefresh={onRefresh}
      onNavigate={onNavigate}
    />
  ) : (
    <AnalysisList overview={overview} onNavigate={onNavigate} />
  );
};

const AnalysisList: React.FC<{
  overview: WorkspaceOverview;
  onNavigate: (target: FocusTarget) => void;
}> = ({ overview, onNavigate }) => {
  const { locale, t, tx } = useI18n();
  const items = [...overview.catalog].sort((a, b) => a.definition.orderIndex - b.definition.orderIndex);
  const listed = items.filter((i) => studyState(i) !== "unavailable");
  const unavailable = items.filter((i) => studyState(i) === "unavailable");

  const row = (item: AnalysisCatalogItem) => {
    const state = studyState(item);
    return (
      <tr key={item.definition.id}>
        <td>
          <button
            type="button"
            className="row-button"
            onClick={() => onNavigate({ section: "analysis", analysisId: item.definition.id })}
          >
            {shortName(item.definition, locale)}
          </button>
        </td>
        <td>
          <span className="status-badge">
            <StateIcon state={state} size={15} />
            {STATE_LABELS[state][locale]}
          </span>
        </td>
        <td>{state === "locked" ? lockReason(item, overview.catalog, locale) : ""}</td>
      </tr>
    );
  };

  return (
    <div className="stack stack-page">
      <div>
        <h1 className="page-title">{t.analysis.title}</h1>
        <p className="page-subtitle">{t.analysis.subtitle}</p>
      </div>
      <table className="data-table">
        <thead>
          <tr>
            <th style={{ width: "34%" }}>{tx("Analysis", "التحليل")}</th>
            <th style={{ width: "20%" }}>{tx("State", "الحالة")}</th>
            <th>{tx("What it waits for", "ما ينقصه")}</th>
          </tr>
        </thead>
        {GROUP_ORDER.map((group) => {
          const members = listed.filter((i) => groupOf(i) === group);
          return (
            members.length > 0 && (
              <tbody key={group}>
                <tr className="group-row">
                  <th colSpan={3} scope="rowgroup">
                    {GROUP_LABELS[group][locale]}
                  </th>
                </tr>
                {members.map(row)}
              </tbody>
            )
          );
        })}
      </table>
      {unavailable.length > 0 && (
        <Disclosure
          title={tx("Methods this study does not use yet", "طرق لا تستخدمها الدراسة حاليًا")}
          hint={String(unavailable.length)}
        >
          <table className="data-table">
            <tbody>{unavailable.map(row)}</tbody>
          </table>
        </Disclosure>
      )}
      <Disclosure title={t.analysis.runHistory} hint={String(overview.runs.length)}>
        <RunTable runs={overview.runs} onNavigate={onNavigate} />
      </Disclosure>
    </div>
  );
};

const RunTable: React.FC<{
  runs: RunRecord[];
  onNavigate: (target: FocusTarget) => void;
}> = ({ runs, onNavigate }) => {
  const { locale, tx, t } = useI18n();
  if (runs.length === 0) {
    return <p className="sheet-meta">{tx("It has not run yet.", "لم يعمل من قبل.")}</p>;
  }
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>{tx("Analysis", "التحليل")}</th>
            <th>{tx("When", "الوقت")}</th>
            <th>{t.analysis.processStatus}</th>
            <th>{t.analysis.scientificStatus}</th>
            <th>{tx("Results folder", "مجلد النتائج")}</th>
          </tr>
        </thead>
        <tbody>
          {[...runs].reverse().map((r) => (
            <tr key={r.id}>
              <td>
                <button
                  type="button"
                  className="row-button"
                  onClick={() => onNavigate({ section: "analysis", analysisId: r.analysisId, runId: r.id })}
                >
                  {shortNameById(r.analysisId, locale) ?? r.analysisId}
                </button>
              </td>
              <td>
                {r.origin === "imported_historical"
                  ? tx("Earlier, outside the app", "سابق، من خارج البرنامج")
                  : formatTime(r.startedAt, locale)}
              </td>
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
  );
};

const AnalysisDetail: React.FC<{
  item: AnalysisCatalogItem;
  overview: WorkspaceOverview;
  focusRunId: string | null;
  activeRun: RunRecord | null;
  onRefresh: () => Promise<void>;
  onNavigate: (target: FocusTarget) => void;
}> = ({ item, overview, focusRunId, activeRun, onRefresh, onNavigate }) => {
  const { locale, t, tx, tb } = useI18n();
  const def = item.definition;
  const workspaceId = overview.workspace.id;
  const [workers, setWorkers] = useState(item.recommendedWorkers);
  const [resumeFrom, setResumeFrom] = useState("");
  const [purpose, setPurpose] = useState(tx("Run from the app", "تشغيل من البرنامج"));
  const [preview, setPreview] = useState<CommandPreview | null>(null);
  const [launchedRunId, setLaunchedRunId] = useState<string | null>(null);
  const [logSnap, setLogSnap] = useState<LogSnapshot | null>(null);
  const [host, setHost] = useState<HostTelemetry | null>(null);
  const [launchOpen, setLaunchOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clampedWorkers = Math.min(Math.max(1, workers), def.maxWorkers);
  const runs = overview.runs.filter((r) => r.analysisId === def.id);
  const liveRun = activeRun?.analysisId === def.id && activeRun.workspaceId === workspaceId ? activeRun : null;
  const run =
    liveRun ?? runs.find((r) => r.id === (launchedRunId ?? focusRunId)) ?? runs[runs.length - 1] ?? null;
  const runId = run?.id ?? null;
  const isLive = Boolean(liveRun);
  const state = studyState(item);

  useEffect(() => {
    if (def.disabledPermanent) return;
    let live = true;
    api
      .previewCommand(workspaceId, def.id, clampedWorkers, resumeFrom.trim() || null)
      .then((p) => live && setPreview(p))
      .catch((e) => {
        if (!live) return;
        setPreview(null);
        setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [overview, workspaceId, def.id, def.disabledPermanent, clampedWorkers, resumeFrom]);

  // Live log and computer load only while something is running.
  useEffect(() => {
    if (!runId) {
      setLogSnap(null);
      return;
    }
    const fetchLog = () => {
      api.getRunLogs(runId).then(setLogSnap).catch(() => {});
    };
    fetchLog();
    if (!isLive) return;
    const fetchHost = () => {
      api.getHostTelemetry().then(setHost).catch(() => {});
    };
    fetchHost();
    const logTimer = setInterval(fetchLog, 300);
    const hostTimer = setInterval(fetchHost, 2500);
    return () => {
      clearInterval(logTimer);
      clearInterval(hostTimer);
    };
  }, [runId, isLive]);

  const handleConfirmLaunch = async () => {
    setError(null);
    setLaunchOpen(false);
    try {
      const launched = await api.launchRun({
        workspaceId,
        analysisId: def.id,
        workers: clampedWorkers,
        resumeFrom: resumeFrom.trim() || null,
        purpose,
        confirmed: true,
      });
      setLaunchedRunId(launched.id);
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

  const checks = [...(preview?.gate.checks ?? item.gate.checks)];
  const unmet = checks.filter((c) => c.status !== "pass");
  const met = checks.filter((c) => c.status === "pass");
  const hasResults = overview.artifacts.some((a) => a.runId === runId && a.artifactType === "csv_table");

  return (
    <div className="stack stack-page">
      <div>
        <button type="button" className="back-link" onClick={() => onNavigate({ section: "analysis" })}>
          <ChevronRight size={16} className="flip-ltr" aria-hidden="true" />
          {t.analysis.catalog}
        </button>
        <div className="page-header" style={{ marginTop: 6 }}>
          <div>
            <h1 className="page-title">{shortName(def, locale)}</h1>
            <p className="page-subtitle">{tb(def.description)}</p>
            <p className="page-state">
              {isLive ? (
                <StatusBadge status="running" />
              ) : (
                <>
                  <StateIcon state={state} />
                  <span>{STATE_LABELS[state][locale]}</span>
                </>
              )}
              {state === "locked" && !isLive && <span>· {lockReason(item, overview.catalog, locale)}</span>}
            </p>
          </div>
          <div className="page-actions">
            {hasResults && (
              <button
                type="button"
                className={state === "ready" ? "btn" : "btn btn-primary"}
                onClick={() => onNavigate({ section: "results", analysisId: def.id })}
              >
                {tx("See results", "اعرض النتائج")}
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <bdi dir="auto">{tb(error)}</bdi>
        </div>
      )}

      {!isLive && (state === "review" || state === "inadmissible") && groupOf(item) !== "tools" && (
        <ReviewSteps item={item} overview={overview} />
      )}

      {!def.disabledPermanent && !isLive && (
        <section className="sheet">
          <div className="sheet-header">
            <h2 className="sheet-title">{t.analysis.gateTitle}</h2>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!preview?.canLaunch}
              onClick={() => setLaunchOpen(true)}
            >
              {preview?.canLaunch ? t.analysis.launchBtn : t.analysis.launchBlocked}
            </button>
          </div>
          <ul className="gate-list">
            {unmet.map((c) => (
              <GateCard key={c.category} check={c} />
            ))}
          </ul>
          {met.length > 0 && (
            <div style={{ marginTop: unmet.length > 0 ? 16 : 0 }}>
              <Disclosure title={tx(`Conditions already met (${met.length})`, `شروط مستوفاة (${met.length})`)}>
                <ul className="gate-list">
                  {met.map((c) => (
                    <GateCard key={c.category} check={c} />
                  ))}
                </ul>
              </Disclosure>
            </div>
          )}
          <Disclosure title={tx("Advanced run settings", "إعدادات تشغيل متقدمة")}>
            <div className="stack">
              <div className="grid-2">
                <div>
                  <label className="field-label" htmlFor="worker-input">
                    {t.analysis.workerCount} (
                    {tx(
                      `1 to ${def.maxWorkers}, ${item.recommendedWorkers} suits this computer`,
                      `من 1 إلى ${def.maxWorkers}، والمناسب لجهازك ${item.recommendedWorkers}`,
                    )}
                    )
                  </label>
                  <input
                    id="worker-input"
                    type="number"
                    className="input full"
                    min={1}
                    max={def.maxWorkers}
                    value={workers}
                    onChange={(e) => setWorkers(Number(e.target.value) || 1)}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="purpose-input">
                    {tx("Why you are running it (kept in the history)", "سبب التشغيل (يُحفظ في السجل)")}
                  </label>
                  <input
                    id="purpose-input"
                    dir="auto"
                    className="input full"
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                  />
                </div>
              </div>
              {def.supportsResume && (
                <div>
                  <label className="field-label" htmlFor="resume-input">
                    {t.analysis.resumePath}
                  </label>
                  <input
                    id="resume-input"
                    className="input mono full"
                    placeholder="outputs/20261206_093000_mi01_partial"
                    value={resumeFrom}
                    onChange={(e) => setResumeFrom(e.target.value)}
                  />
                </div>
              )}
              {preview && (
                <div>
                  <div className="field-label">{t.analysis.commandPreview}</div>
                  <div className="cmd-preview">
                    {preview.executable} {preview.args.join(" ")}
                  </div>
                </div>
              )}
            </div>
          </Disclosure>
        </section>
      )}

      {run && (
        <section className="sheet">
          <div className="sheet-header">
            <h2 className="sheet-title">{isLive ? t.activeJobBanner : t.analysis.liveMonitor}</h2>
            {liveRun && (
              <button type="button" className="btn btn-danger btn-sm" onClick={() => setCancelOpen(true)}>
                {t.analysis.cancelBtn}
              </button>
            )}
          </div>
          <div className="stack" style={{ gap: 18 }}>
            {isLive && <div className="indeterminate-bar" />}
            <div className="row-wrap" style={{ gap: "8px 48px" }}>
              <div className="metric-card">
                <span className="metric-label">{t.analysis.processStatus}</span>
                <StatusBadge status={run.processStatus} />
              </div>
              <div className="metric-card">
                <span className="metric-label">{t.analysis.scientificStatus}</span>
                <StatusBadge status={run.scientificStatus} />
              </div>
              {run.checkpointTotal ? (
                <MetricCard label={t.analysis.checkpoints} value={`${run.checkpointCount ?? 0} / ${run.checkpointTotal}`} />
              ) : null}
              {isLive && host && (
                <MetricCard label={tx("Free memory on this computer", "الذاكرة المتاحة في الجهاز")} value={host.availableMemoryMib} unit="MiB" />
              )}
            </div>
            {run.warnings.map((w) => (
              <div key={w} className="callout callout-warn">
                <AlertTriangle size={16} aria-hidden="true" />
                <span>{tb(w)}</span>
              </div>
            ))}
            {run.origin === "imported_historical" ? (
              <p className="sheet-meta">
                {tx(
                  "This run was done before, outside the app, so it has no log here.",
                  "نُفِّذ هذا التشغيل من قبل خارج البرنامج، لذلك لا يوجد له سجل هنا.",
                )}
              </p>
            ) : isLive || launchedRunId === run.id ? (
              <LogViewer snapshot={logSnap} />
            ) : (
              <Disclosure title={tx("Run log", "سجل التشغيل")}>
                <LogViewer snapshot={logSnap} />
              </Disclosure>
            )}
          </div>
        </section>
      )}

      {runs.length > 1 && (
        <Disclosure title={t.analysis.runHistory} hint={String(runs.length)}>
          <RunTable runs={runs} onNavigate={onNavigate} />
        </Disclosure>
      )}

      <ConfirmDialog
        open={launchOpen}
        title={tx(`Run: ${shortName(def, locale)}?`, `تشغيل ${shortName(def, locale)}؟`)}
        description={tx(
          "It runs on this computer. Earlier results stay as they are.",
          "سيعمل على جهازك، والنتائج السابقة تبقى كما هي.",
        )}
        confirmLabel={tx("Run now", "شغّل الآن")}
        requireAckLabel={tx(
          "I read the conditions and the command, and I want to run it.",
          "قرأت الشروط والأمر، وأريد التشغيل.",
        )}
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
        title={tx("Cancel this run?", "إلغاء هذا التشغيل؟")}
        description={tx(
          "R stops now. Results saved so far may be incomplete.",
          "سيتوقف R الآن، وقد تكون النتائج المحفوظة حتى هذه اللحظة ناقصة.",
        )}
        confirmLabel={tx("Cancel the run", "ألغِ التشغيل")}
        cancelLabel={tx("Keep running", "أكمل التشغيل")}
        tone="danger"
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  );
};
