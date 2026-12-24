import React, { useMemo, useState } from "react";
import { FileDown, FolderOpen, Play } from "lucide-react";
import { loadAiSettings, resultForAi } from "../ai";
import { api, pickDataFileDialog, pickSaveFileDialog } from "../api/client";
import { AiResult } from "../components/AiResult";
import { AiSuggest, type Suggestion } from "../components/AiSuggest";
import { useI18n } from "../i18n";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import type { AnalysisKind, CorrelationMethod, DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import "../styles/data-analysis.css";

const KINDS: AnalysisKind[] = ["descriptives", "compare_groups", "correlation", "regression", "reliability"];
type Role = "amount" | "code";

/** Lives in the app, not in the page, so an open file and its result survive a visit to another section. */
export function useDataAnalysis() {
  const [data, setData] = useState<DatasetSummary | null>(null);
  const [path, setPath] = useState("");
  const [kind, setKind] = useState<AnalysisKind>("descriptives");
  const [outcome, setOutcome] = useState("");
  const [group, setGroup] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [method, setMethod] = useState<CorrelationMethod>("pearson");
  const [completeRows, setCompleteRows] = useState(false);
  const [paired, setPaired] = useState<boolean | null>(null);
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [noAnswer, setNoAnswer] = useState<Record<string, boolean>>({});
  const [result, setResult] = useState<DataAnalysisResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<"open" | "run" | "save" | null>(null);
  const [saved, setSaved] = useState(false);
  /** An AI draft that the person chose to put in the Word file. */
  const [aiDraft, setAiDraft] = useState<string | null>(null);
  return {
    data, setData, path, setPath, kind, setKind, outcome, setOutcome, group, setGroup, chosen, setChosen,
    method, setMethod, completeRows, setCompleteRows, paired, setPaired, roles, setRoles, noAnswer, setNoAnswer, result, setResult,
    error, setError, busy, setBusy, saved, setSaved, aiDraft, setAiDraft,
  };
}

export const DataAnalysisView: React.FC<{ session: ReturnType<typeof useDataAnalysis> }> = ({ session }) => {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale];
  const {
    data, setData, path, setPath, kind, setKind, outcome, setOutcome, group, setGroup, chosen, setChosen,
    method, setMethod, completeRows, setCompleteRows, paired, setPaired, roles, setRoles, noAnswer, setNoAnswer, result, setResult,
    error, setError, busy, setBusy, saved, setSaved, aiDraft, setAiDraft,
  } = session;

  const [ai] = useState(loadAiSettings);
  const report = useMemo(() => (result ? buildReport(result, locale) : null), [result, locale]);

  // A result must never stand beside choices that did not produce it.
  const change = (apply: () => void) => {
    apply();
    setResult(null);
    setAiDraft(null);
    setError(null);
    setSaved(false);
  };

  const openPath = async (file: string, sheet?: string) => {
    setBusy("open");
    setError(null);
    try {
      const opened = await api.openDataset(file, sheet);
      setPath(file);
      setData(opened);
      setOutcome("");
      setGroup("");
      setChosen([]);
      setPaired(null);
      setRoles({});
      setNoAnswer({});
      setResult(null);
      setAiDraft(null);
      setSaved(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  const chooseFile = async () => {
    const file = await pickDataFileDialog(t.openFile);
    if (file) await openPath(file);
  };

  const columns = data?.columns ?? [];
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const single = kind === "compare_groups" || kind === "regression";
  const many = kind !== "compare_groups";
  const numeric = columns.filter((c) => c.kind === "numeric");
  const listed = kind === "correlation" || kind === "reliability" ? numeric : columns;
  const options = listed.filter((c) => c.valid > 0 && !(kind === "regression" && c.key === outcome));
  const variables = many ? chosen.filter((k) => options.some((c) => c.key === k)) : [];
  const used = [...(single && outcome ? [outcome] : []), ...(kind === "compare_groups" && group ? [group] : []), ...variables]
    .map((k) => byKey.get(k))
    .filter((c): c is DataColumn => c !== undefined);

  // Reliability items are scores by definition, and a grouping column is a category by definition.
  const askRole = kind === "reliability" ? [] : used.filter((c) => c.kind === "numeric" && c.categorical && !(kind === "compare_groups" && c.key === group));
  const rolesKnown = askRole.every((c) => roles[c.key]);
  const suspects = used.flatMap((c) => c.suspectCodes.map((value) => ({ column: c, value, id: `${c.key}:${value}` })));
  const enough =
    kind === "compare_groups"
      ? Boolean(outcome && group) && paired === false
      : variables.length >= (kind === "correlation" || kind === "reliability" ? 2 : 1) && (kind !== "regression" || Boolean(outcome));

  const run = async () => {
    if (!data) return;
    setBusy("run");
    setError(null);
    setResult(null);
    setAiDraft(null);
    setSaved(false);
    try {
      setResult(
        await api.runDataAnalysis({
          token: data.token,
          analysis: kind,
          outcome: single ? outcome : null,
          group: kind === "compare_groups" ? group : null,
          variables,
          method,
          completeRows: kind === "correlation" && completeRows,
          categories: askRole.filter((c) => roles[c.key] === "code").map((c) => c.key),
          missingCodes: suspects.filter((s) => noAnswer[s.id]).map((s) => ({ column: s.column.key, value: s.value })),
        }),
      );
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!report) return;
    const name = `${report.title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)}.docx`;
    const dest = await pickSaveFileDialog(t.saveWord, name, "docx");
    if (!dest) return;
    setBusy("save");
    setError(null);
    try {
      await api.exportAnalysisDocx(dest, aiDraft ? { ...report, paragraphs: [...report.paragraphs, aiDraft] } : report);
      setSaved(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  const groupOptions = (outcomeKey: string) => columns.filter((c) => c.key !== outcomeKey && c.valid > 0 && c.distinct >= 2 && c.distinct <= 20);

  /** Fills the form if every choice is one the person could have made. Returns whether it did. */
  const applySuggestion = (s: Suggestion): boolean => {
    const next = KINDS.find((k) => k === s.analysis);
    const allowed = (key: string, list: DataColumn[]) => list.some((c) => c.key === key && c.valid > 0);
    const needsNumbers = next === "correlation" || next === "reliability";
    if (
      !next ||
      (s.outcome !== null && !allowed(s.outcome, numeric)) ||
      (s.group !== null && !allowed(s.group, groupOptions(s.outcome ?? ""))) ||
      !s.variables.every((v) => allowed(v, needsNumbers ? numeric : columns))
    ) {
      return false;
    }
    change(() => {
      setKind(next);
      setOutcome(s.outcome ?? "");
      setGroup(s.group ?? "");
      setChosen(s.variables);
      // Only the person knows whether the same people were measured twice.
      setPaired(null);
    });
    return true;
  };

  const toggle = (key: string) =>
    change(() => setChosen((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])));

  const columnSelect = (id: string, label: string, value: string, list: DataColumn[], set: (v: string) => void) => (
    <div className="da-field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="select" value={value} onChange={(e) => change(() => set(e.target.value))}>
        <option value="">{t.choose}</option>
        {list
          .filter((c) => c.valid > 0)
          .map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
              {c.description ? ` - ${c.description}` : ""}
            </option>
          ))}
      </select>
    </div>
  );

  return (
    <div className="stack stack-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
        {data && api.isTauri() && (
          <button type="button" className="btn" onClick={chooseFile} disabled={busy !== null}>
            <FolderOpen size={15} aria-hidden="true" />
            {t.openAnother}
          </button>
        )}
      </div>

      {!data && (
        <section className="sheet da-open">
          {api.isTauri() ? (
            <button type="button" className="btn btn-primary" onClick={chooseFile} disabled={busy !== null}>
              <FolderOpen size={16} aria-hidden="true" />
              {busy === "open" ? t.opening : t.openFile}
            </button>
          ) : (
            <form
              className="row-wrap"
              onSubmit={(e) => {
                e.preventDefault();
                openPath(path);
              }}
            >
              <input className="input" aria-label={t.pathLabel} placeholder={t.pathLabel} value={path} onChange={(e) => setPath(e.target.value)} />
              <button type="submit" className="btn btn-primary" disabled={busy !== null || !path}>
                {t.open}
              </button>
            </form>
          )}
          <p className="sheet-meta">{t.openHint}</p>
        </section>
      )}

      {data && (
        <section className="sheet">
          <div className="row-wrap">
            <strong>
              <bdi>{data.fileName}</bdi>
            </strong>
            <span className="sheet-meta">{t.fileFacts(data.rows, columns.length)}</span>
            {data.sheets.length > 1 && (
              <label className="row-wrap sheet-meta">
                {t.sheet}
                <select className="select" value={data.sheet ?? ""} disabled={busy !== null} onChange={(e) => openPath(path, e.target.value)}>
                  {data.sheets.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {columns
            .filter((c) => c.strayText.length > 0)
            .map((c) => (
              <p key={c.key} className="callout callout-warn">
                {t.strayText(c.name, c.strayText.join(locale === "ar" ? "، " : ", "))}
              </p>
            ))}
          <details className="da-preview">
            <summary>{t.showData}</summary>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {columns.map((c) => (
                      <th key={c.key} title={c.description ?? undefined}>
                        <bdi>{c.name}</bdi>
                        <div className="sheet-meta">
                          {c.kind === "numeric" ? t.number : t.text}
                          {c.missing > 0 && `${locale === "ar" ? "،" : ","} ${t.missingCount(c.missing)}`}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.preview.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j}>
                          <bdi>{cell}</bdi>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="sheet-meta">{t.previewNote(data.preview.length)}</p>
          </details>
        </section>
      )}

      {data && ai.on && (
        <AiSuggest
          key={data.token}
          settings={ai}
          columns={columns.filter((c) => c.valid > 0)}
          analyses={KINDS.map((k) => ({ id: k, purpose: `${t.kinds[k][0]}. ${t.kinds[k][1]}` }))}
          onSuggestion={applySuggestion}
        />
      )}

      {data && (
        <div className="da-setup">
          <section className="sheet">
            <h2 className="sheet-title">{t.step1}</h2>
            <div className="da-kinds" role="radiogroup" aria-label={t.step1}>
              {KINDS.map((k) => (
                <label key={k} className="da-kind">
                  <input type="radio" name="analysis-kind" checked={kind === k} onChange={() => change(() => setKind(k))} />
                  <span>
                    <strong>{t.kinds[k][0]}</strong>
                    <span className="sheet-meta">{t.kinds[k][1]}</span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          <section className="sheet stack">
            <h2 className="sheet-title">{t.step2}</h2>
            {numeric.length === 0 && kind !== "descriptives" && <p className="callout callout-warn">{t.noNumeric}</p>}
            {single && columnSelect("da-outcome", kind === "regression" ? t.pick.outcomeRegression : t.pick.outcomeCompare, outcome, numeric, setOutcome)}
            {kind === "compare_groups" &&
              columnSelect("da-group", t.pick.group, group, groupOptions(outcome), setGroup)}

            {many && (
              <fieldset className="da-field">
                <legend className="field-label">
                  {kind === "regression" ? t.pick.predictors : kind === "reliability" ? t.pick.items : t.pick.variables}
                </legend>
                <div className="row-wrap sheet-meta">
                  <span>{t.selected(variables.length)}</span>
                  {kind !== "regression" && (
                    <button type="button" className="btn btn-sm" onClick={() => change(() => setChosen(options.map((c) => c.key)))}>
                      {t.selectAll}
                    </button>
                  )}
                  <button type="button" className="btn btn-sm" onClick={() => change(() => setChosen([]))}>
                    {t.clear}
                  </button>
                </div>
                <div className="da-columns">
                  {options.map((c) => (
                    <label key={c.key} className="da-check">
                      <input type="checkbox" checked={variables.includes(c.key)} onChange={() => toggle(c.key)} />
                      <span>
                        <bdi>{c.name}</bdi>
                        {c.description && <span className="sheet-meta"> {c.description}</span>}
                      </span>
                    </label>
                  ))}
                </div>
                {listed.length < columns.length && <p className="sheet-meta">{t.textHidden}</p>}
              </fieldset>
            )}

            {kind === "correlation" && (
              <div className="da-field">
                <label className="field-label" htmlFor="da-method">
                  {t.method}
                </label>
                <select id="da-method" className="select" value={method} onChange={(e) => change(() => setMethod(e.target.value as CorrelationMethod))}>
                  <option value="pearson">{t.pearson}</option>
                  <option value="spearman">{t.spearman}</option>
                </select>
                <label className="da-check">
                  <input type="checkbox" checked={completeRows} onChange={(e) => change(() => setCompleteRows(e.target.checked))} />
                  <span>{t.completeRows}</span>
                </label>
              </div>
            )}

            {kind === "compare_groups" && outcome && group && (
              <fieldset className="da-question">
                <legend>{t.pairedQuestion}</legend>
                {[false, true].map((v) => (
                  <label key={String(v)} className="da-check">
                    <input type="radio" name="da-paired" checked={paired === v} onChange={() => change(() => setPaired(v))} />
                    <span>{v ? t.pairedYes : t.pairedNo}</span>
                  </label>
                ))}
                {paired && <p className="callout callout-warn">{t.pairedStop}</p>}
              </fieldset>
            )}

            {askRole.length > 0 && (
              <fieldset className="da-question">
                <legend>{t.codeQuestion}</legend>
                <p className="sheet-meta">{t.codeHint}</p>
                {askRole.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => change(() => setRoles((prev) => ({ ...prev, ...Object.fromEntries(askRole.map((c) => [c.key, "amount" as Role])) })))}
                  >
                    {t.allAmounts}
                  </button>
                )}
                {askRole.map((c) => (
                  <div key={c.key} className="da-role" role="radiogroup" aria-label={c.name}>
                    <bdi>{c.name}</bdi>
                    {(["amount", "code"] as Role[]).map((role) => (
                      <label key={role} className="da-check">
                        <input
                          type="radio"
                          name={`da-role-${c.key}`}
                          checked={roles[c.key] === role}
                          onChange={() => change(() => setRoles((prev) => ({ ...prev, [c.key]: role })))}
                        />
                        <span>{t[role]}</span>
                      </label>
                    ))}
                  </div>
                ))}
              </fieldset>
            )}

            {suspects.length > 0 && (
              <fieldset className="da-question">
                <legend>{t.missingQuestion}</legend>
                {suspects.map((s) => (
                  <label key={s.id} className="da-check">
                    <input
                      type="checkbox"
                      checked={noAnswer[s.id] ?? false}
                      onChange={(e) => change(() => setNoAnswer((prev) => ({ ...prev, [s.id]: e.target.checked })))}
                    />
                    <span>{t.missingItem(s.column.name, `\u2066${s.value}\u2069`)}</span>
                  </label>
                ))}
              </fieldset>
            )}

            <div>
              <button type="button" className="btn btn-primary" onClick={run} disabled={busy !== null || !enough || !rolesKnown}>
                <Play size={15} aria-hidden="true" />
                {busy === "run" ? t.running : t.run}
              </button>
            </div>
          </section>
        </div>
      )}

      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(error, locale)}
        </p>
      )}

      {report && (
        <section className="sheet stack" aria-label={t.result}>
          <div className="sheet-header da-result-header">
            <h2 className="sheet-title">{report.title}</h2>
            <div className="row-wrap">
              {saved && <span role="status">{t.saved}</span>}
              {api.isTauri() && (
                <button type="button" className="btn" onClick={save} disabled={busy !== null}>
                  <FileDown size={15} aria-hidden="true" />
                  {t.saveWord}
                </button>
              )}
            </div>
          </div>
          <div className="da-summary">
            {report.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
          {report.tables.map((table) => (
            <div key={table.title}>
              <h3 className="da-table-title">{table.title}</h3>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      {table.headers.map((h, i) => (
                        <th key={i}>
                          <bdi>{h}</bdi>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row, i) => (
                      <tr key={i}>
                        {row.map((cell, j) =>
                          j === 0 ? (
                            <td key={j}>
                              <bdi>{cell}</bdi>
                            </td>
                          ) : (
                            <td key={j} className="tabular">
                              <bdi dir="ltr">{cell}</bdi>
                            </td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          <div className="sheet-meta">
            {report.footnotes.map((f) => (
              <p key={f}>{f}</p>
            ))}
          </div>
        </section>
      )}

      {report && result && ai.on && (
        <AiResult
          key={`${result.ranAt}:${locale}`}
          settings={ai}
          result={resultForAi(report, result.fileName)}
          included={aiDraft}
          onInclude={(text) => {
            setAiDraft(text);
            setSaved(false);
          }}
        />
      )}
    </div>
  );
};
