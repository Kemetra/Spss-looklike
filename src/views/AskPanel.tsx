import React, { useState } from "react";
import { MessageCircleQuestion } from "lucide-react";
import { ReportBody } from "../components/ReportBody";
import { useI18n } from "../i18n";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import type { AnalysisQuestion, DataAnalysisResult, Factor } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import type { useDataAnalysis } from "./useDataAnalysis";

/** Usual values to start from: the middle half of the people, or the first two groups. */
function usual({ range, groups }: Factor): [number, number] {
  if (!range) return [groups[0].value, groups[1].value];
  const [min, , , max] = range;
  // Short numbers read better, but only values that people have can be asked about.
  const [q1, q3] = [range[1], range[2]].map((v) => Math.min(max, Math.max(min, Number(v.toPrecision(3)))));
  return q1 < q3 ? [q1, q3] : [min, max];
}

/** A question in words about the regression above it, answered by the same model. */
export const AskPanel: React.FC<{ factors: Factor[]; result: DataAnalysisResult; session: ReturnType<typeof useDataAnalysis> }> = ({ factors, result, session }) => {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale].ask;
  const [chosen, setChosen] = useState("");
  /** What the person typed for each factor. */
  const [typed, setTyped] = useState<Record<string, { from?: string; to?: string }>>({});
  const [matters, setMatters] = useState("");

  const factor = factors.find((f) => f.key === chosen) ?? factors[0];
  const [low, high] = usual(factor);
  const from = typed[factor.key]?.from ?? String(low);
  const to = typed[factor.key]?.to ?? String(high);
  const type = (end: "from" | "to", value: string) => setTyped((all) => ({ ...all, [factor.key]: { ...all[factor.key], [end]: value } }));

  const { range, groups } = factor;
  const known = (text: string) => {
    const v = Number(text);
    return text.trim() !== "" && Number.isFinite(v) && (range ? v >= range[0] && v <= range[3] : groups.some((g) => g.value === v));
  };
  const limit = matters.trim() === "" ? null : Number(matters);
  const problem =
    !known(from) || !known(to) ? (range ? t.outside : t.choose) : Number(from) === Number(to) ? t.same : limit !== null && !(limit > 0) ? t.positive : null;
  const { answer, askError, busy, fresh } = session;
  const report = answer && buildReport(answer, locale);

  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    if (problem) return;
    const question: AnalysisQuestion = { factor: factor.key, from: Number(from), to: Number(to), matters: limit };
    session.ask(question);
  };

  const value = (end: "from" | "to", text: string) => {
    const label = end === "from" ? t.from : t.to;
    return (
      <label className="ask-part">
        <span>{label}</span>
        {range ? (
          <input className="input ask-number" type="number" step="any" dir="ltr" min={range[0]} max={range[3]} value={text} onChange={(e) => type(end, e.target.value)} />
        ) : (
          <select className="select" value={text} onChange={(e) => type(end, e.target.value)}>
            {groups.map((g) => (
              <option key={g.value} value={g.value}>
                {g.text}
              </option>
            ))}
          </select>
        )}
      </label>
    );
  };
  const shown = (v: number) => `\u2066${Number(v.toFixed(3))}\u2069`;

  return (
    <section className="sheet stack ask" aria-label={t.title}>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      <form className="stack" onSubmit={ask} noValidate>
        <div className="ask-sentence">
          <label className="ask-part">
            <span>{t.start(result.outcome ?? "")}</span>
            <select className="select" value={factor.key} onChange={(e) => setChosen(e.target.value)}>
              {factors.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          {value("from", from)}
          <span className="ask-last">
            {value("to", to)}
            {t.end}
          </span>
        </div>
        {range && <p className="sheet-meta">{t.range(shown(range[0]), shown(range[3]))}</p>}
        <label className="ask-part">
          <span>{t.matters}</span>
          <input className="input ask-number" type="number" step="any" min="0" dir="ltr" value={matters} aria-describedby="ask-matters" onChange={(e) => setMatters(e.target.value)} />
        </label>
        <p id="ask-matters" className="sheet-meta">{t.mattersHelp}</p>
        <div className="row-wrap">
          <button type="submit" className="btn btn-primary" disabled={busy !== null || !fresh || problem !== null}>
            <MessageCircleQuestion size={15} aria-hidden="true" />
            {busy === "ask" ? dataAnalysisText[locale].running : t.ask}
          </button>
          {problem && <span role="status">{problem}</span>}
        </div>
      </form>
      {askError !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(askError, locale)}
        </p>
      )}
      {report && (
        <div className="stack ask-answer" role="region" aria-label={t.answer}>
          <h3 className="sheet-title">{report.title}</h3>
          <ReportBody report={report} />
        </div>
      )}
    </section>
  );
};
