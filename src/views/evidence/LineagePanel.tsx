import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { FocusTarget, LineageGraph, LineageTrace, PassportDiff, WorkspaceOverview } from "../../types/domain";
import { api } from "../../api/client";
import { useI18n } from "../../i18n";
import { fileLabel, shortNameById } from "../../study/names";
import { Disclosure } from "../../components/Disclosure";
import { StatusBadge } from "../../components/StatusBadge";
import { LineageGraphChart } from "../../components/charts/LineageGraphChart";

const TRACEABLE = ["hypothesis", "run", "artifact"];

export const ENTITY_LABELS: Record<string, { en: string; ar: string }> = {
  plan: { en: "Plan", ar: "الخطة" },
  plan_revision: { en: "Plan", ar: "الخطة" },
  hypothesis: { en: "Hypothesis", ar: "فرضية" },
  analysis: { en: "Analysis", ar: "تحليل" },
  run: { en: "Run", ar: "تشغيل" },
  artifact: { en: "File", ar: "ملف" },
};

export const LineagePanel: React.FC<{ overview: WorkspaceOverview; focusTarget: FocusTarget | null }> = ({
  overview,
  focusTarget,
}) => {
  const { locale, t, tx, tb } = useI18n();
  const workspaceId = overview.workspace.id;
  const [root, setRoot] = useState({
    type: focusTarget?.lineageType ?? "hypothesis",
    id: focusTarget?.lineageId ?? overview.hypotheses[0]?.id ?? "",
  });
  const [trace, setTrace] = useState<LineageTrace | null>(null);
  const [graph, setGraph] = useState<LineageGraph | null>(null);
  const [leftId, setLeftId] = useState(overview.passports[0]?.id ?? "");
  const [rightId, setRightId] = useState(overview.passports[1]?.id ?? "");
  const [diff, setDiff] = useState<PassportDiff | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getLineageGraph(workspaceId).then(setGraph).catch((e) => setError(String(e)));
  }, [overview, workspaceId]);

  useEffect(() => {
    if (!root.id) return;
    let live = true;
    api
      .getLineage(workspaceId, root.type, root.id)
      .then((x) => live && setTrace(x))
      .catch(() => live && setTrace(null));
    return () => {
      live = false;
    };
  }, [overview, workspaceId, root]);

  const select = useCallback((type: string, id: string) => {
    if (TRACEABLE.includes(type)) setRoot({ type, id });
  }, []);

  const nameOf = (type: string, id: string, fallback: string) => {
    if (type === "run") {
      const run = overview.runs.find((r) => r.id === id);
      return (run && shortNameById(run.analysisId, locale)) ?? fallback;
    }
    if (type === "analysis") return shortNameById(id, locale) ?? fallback;
    if (type === "artifact") {
      const file = overview.artifacts.find((a) => a.id === id);
      return file ? fileLabel(file.relativePath, locale) : fallback;
    }
    return fallback;
  };

  const options =
    root.type === "hypothesis"
      ? overview.hypotheses.map((h) => ({ id: h.id, label: `${h.code}: ${h.statement}` }))
      : root.type === "run"
        ? overview.runs.map((r) => ({ id: r.id, label: `${shortNameById(r.analysisId, locale) ?? r.analysisId} (${r.id})` }))
        : overview.artifacts.map((a) => ({ id: a.id, label: a.relativePath }));

  const changeType = (type: string) => {
    const first = type === "hypothesis" ? overview.hypotheses : type === "run" ? overview.runs : overview.artifacts;
    setRoot({ type, id: first[0]?.id ?? "" });
  };

  const comparePassports = async () => {
    setError(null);
    try {
      setDiff(await api.diffPassports(workspaceId, leftId, rightId));
    } catch (e) {
      setError(String(e));
    }
  };

  const linkList = (title: string, nodes: LineageTrace["upstream"], empty: string) => (
    <div>
      <h3 className="sheet-title">{title}</h3>
      {nodes.length === 0 ? (
        <p className="sheet-meta">{empty}</p>
      ) : (
        <table className="data-table">
          <tbody>
            {nodes.map((n) => (
              <tr key={`${n.entityType}:${n.entityId}`}>
                <td className="sheet-meta">{ENTITY_LABELS[n.entityType]?.[locale] ?? n.entityType}</td>
                <td>
                  {TRACEABLE.includes(n.entityType) ? (
                    <button type="button" className="row-button" onClick={() => select(n.entityType, n.entityId)}>
                      <bdi dir="auto">{nameOf(n.entityType, n.entityId, n.label)}</bdi>
                    </button>
                  ) : (
                    <bdi dir="auto">{nameOf(n.entityType, n.entityId, n.label)}</bdi>
                  )}
                </td>
                <td>
                  {n.entityType === "run" ? (
                    <StatusBadge
                      status={overview.runs.find((r) => r.id === n.entityId)?.scientificStatus ?? n.verificationState}
                    />
                  ) : (
                    // The link is what was checked here. "Confirmed" beside a file would read as an approved result.
                    n.verificationState === "incomplete" && <StatusBadge status="incomplete" />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );

  const passportSelect = (label: string, value: string, set: (v: string) => void) => (
    <select aria-label={label} className="select" value={value} onChange={(e) => set(e.target.value)}>
      {overview.passports.map((p) => (
        <option key={p.id} value={p.id}>
          {shortNameById(p.analysisId, locale) ?? p.analysisId} ({p.id.slice(-6)})
        </option>
      ))}
    </select>
  );

  return (
    <div className="stack stack-page">
      <div>
        <h1 className="page-title">{tx("Where each result comes from", "من أين جاءت كل نتيجة؟")}</h1>
        <p className="page-subtitle">
          {tx(
            "Pick a hypothesis, a run or a file to see what it came from and what came out of it.",
            "اختر فرضية أو تشغيلًا أو ملفًا، لترى ما جاء منه وما نتج عنه.",
          )}
        </p>
      </div>

      {error && (
        <div className="callout callout-err" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <bdi dir="auto">{tb(error)}</bdi>
        </div>
      )}

      <div className="row-wrap" style={{ alignItems: "flex-end" }}>
        <div>
          <label className="field-label" htmlFor="lin-type">
            {tx("Start from", "ابدأ من")}
          </label>
          <select id="lin-type" className="select" value={root.type} onChange={(e) => changeType(e.target.value)}>
            <option value="hypothesis">{ENTITY_LABELS.hypothesis[locale]}</option>
            <option value="run">{ENTITY_LABELS.run[locale]}</option>
            <option value="artifact">{ENTITY_LABELS.artifact[locale]}</option>
          </select>
        </div>
        <div className="grow">
          <label className="field-label" htmlFor="lin-id">
            {tx("Which one", "أيّها")}
          </label>
          <select
            id="lin-id"
            className="select full"
            value={root.id}
            onChange={(e) => setRoot({ type: root.type, id: e.target.value })}
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {trace && (
        <div className="grid-2 grid-wide">
          {linkList(t.evidence.reverseTrace, trace.upstream, tx("Nothing comes before it.", "لا يوجد شيء قبله."))}
          {linkList(t.evidence.forwardTrace, trace.downstream, tx("Nothing came out of it yet.", "لم ينتج عنه شيء بعد."))}
        </div>
      )}
      {trace && trace.missingLinks.length > 0 && (
        <div className="callout callout-warn">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>
            {tx("Missing links:", "روابط ناقصة:")} {trace.missingLinks.map(tb).join(" · ")}
          </span>
        </div>
      )}

      {graph && (
        <Disclosure title={t.evidence.visualGraph}>
          <LineageGraphChart graph={graph} selectedKey={`${root.type}:${root.id}`} onSelectNode={select} />
        </Disclosure>
      )}

      <Disclosure title={t.evidence.passportTitle} hint={String(overview.passports.length)}>
        <div className="stack">
          <p className="sheet-meta">
            {tx(
              "Each record keeps the program version, computer and file fingerprints of one run.",
              "كل سجل يحفظ إصدار البرنامج والجهاز وبصمات الملفات وقت التشغيل.",
            )}
          </p>
          {overview.passports.length > 1 && (
            <div className="row-wrap">
              {passportSelect(tx("First record", "السجل الأول"), leftId, setLeftId)}
              {passportSelect(tx("Second record", "السجل الثاني"), rightId, setRightId)}
              <button type="button" className="btn btn-sm" onClick={comparePassports}>
                {t.evidence.comparePassports}
              </button>
            </div>
          )}
          {diff && (
            <>
              <div className="row-wrap">
                <StatusBadge status={diff.overall} />
                <span className="sheet-meta">{tb(diff.caveat)}</span>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{tx("Field", "البند")}</th>
                      <th>{tx("First", "الأول")}</th>
                      <th>{tx("Second", "الثاني")}</th>
                      <th>{tx("Result", "النتيجة")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diff.diffs.map((d) => (
                      <tr key={d.field}>
                        <td className="mono">{d.field}</td>
                        <td className="mono" style={{ maxWidth: 260, overflowWrap: "anywhere" }}>
                          {d.leftValue.slice(0, 80)}
                        </td>
                        <td className="mono" style={{ maxWidth: 260, overflowWrap: "anywhere" }}>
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
            </>
          )}
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tx("Analysis", "التحليل")}</th>
                  <th>{tx("Record", "السجل")}</th>
                  <th>{tx("Computer", "الجهاز")}</th>
                  <th>{tx("R version", "إصدار R")}</th>
                  <th>{tx("Unknown details", "تفاصيل غير معروفة")}</th>
                  <th>{tx("Fingerprint", "البصمة")}</th>
                </tr>
              </thead>
              <tbody>
                {overview.passports.map((p) => (
                  <tr key={p.id}>
                    <td>{shortNameById(p.analysisId, locale) ?? p.analysisId}</td>
                    <td className="mono">{p.id}</td>
                    <td className="mono">{p.osArch}</td>
                    <td>{p.rVersion ?? tx("Unknown", "غير معروف")}</td>
                    <td className="tabular">{p.unknownFields.length}</td>
                    <td className="mono">{p.passportSha256.slice(0, 12)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Disclosure>
    </div>
  );
};
