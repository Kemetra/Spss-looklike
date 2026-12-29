import React, { useState } from "react";
import { Scale } from "lucide-react";
import { Mixed, NameOption } from "../components/Mixed";
import { ReportBody } from "../components/ReportBody";
import { useI18n } from "../i18n";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { shakeText } from "../i18n/shake";
import type { DataAnalysisResult, ShakeRecord } from "../types/dataAnalysis";
import { useReport } from "./thesisFiles";
import { peopleOf, testsOf } from "./shakeReport";
import type { useDataAnalysis } from "./useDataAnalysis";

const MOST_FACTORS = 3;

export const canShake = (result: DataAnalysisResult): result is DataAnalysisResult & { analysis: ShakeRecord["base"] } =>
  ["compare_groups", "correlation", "regression"].includes(result.analysis) || isTwice(result) || isRoute(result);

/** Two measurements of the same people. With three or more, the tests do not ask about one difference. */
const isTwice = (result: DataAnalysisResult) => result.analysis === "repeated" && result.tables.some((t) => t.id === "paired_test" || t.id === "wilcoxon");

/** With a moderator there is no one indirect relationship: it is another one at each of its values. */
const isRoute = (result: DataAnalysisResult) => result.analysis === "mediation" && !result.model?.moderator && result.tables.some((t) => t.id === "indirect");

const TOGETHER = "total_indirect";

/** The held factors of a mediation. A group stands in the table for its column, whose name is then with the data. */
function heldIn(result: DataAnalysisResult, columns: { key: string; name: string }[]): { key: string; name: string }[] {
  const [table, routes] = [result.tables.filter((t) => t.id === "coefficients").at(-1), result.tables.find((t) => t.id === "indirect")];
  const inside = new Set(["constant", ...(routes?.rows ?? []).flatMap((r) => r.label.key.split("|"))]);
  const held = new Map<string, string>();
  for (const { label } of table?.rows ?? []) {
    const key = label.key.split("=")[0];
    if (!inside.has(key) && !held.has(key)) held.set(key, label.key === key ? label.names[0] : (columns.find((c) => c.key === key)?.name ?? label.names.join(" ")));
  }
  return [...held].map(([key, name]) => ({ key, name }));
}

/** What the other ways can be about: a pair of a correlation, a row of a regression, or a route of a mediation. */
export function relationshipsOf(result: DataAnalysisResult, locale: "ar" | "en" = "en"): { key: string; name: string }[] {
  if (result.analysis === "mediation") {
    // The first of a sentence in either language, so that the arrows point from the factor to the result.
    const [mark, arrow] = locale === "ar" ? ["\u200f", " ← "] : ["\u200e", " → "];
    return (result.tables.find((t) => t.id === "indirect")?.rows ?? []).map((r) => ({ key: r.label.key, name: r.label.key === TOGETHER ? shakeText[locale].allRoutes : mark + r.label.names.join(arrow) }));
  }
  const id = result.analysis === "correlation" ? "correlation_pairs" : "coefficients";
  if (result.analysis === "compare_groups" || result.analysis === "repeated") return [];
  return (result.tables.find((t) => t.id === id)?.rows ?? []).filter((r) => r.label.names.length > 0).map((r) => {
    const factor = result.analysis === "regression" && r.label.key.includes("=") ? result.factors?.find((f) => f.key === r.label.key.split("=")[0]) : undefined;
    return { key: r.label.key, name: factor ? `${factor.name}: ${r.label.names[0]}` : r.label.names.join(" - ") };
  });
}

/** The reason comes first. Nothing on this panel can put another way in the place of the main analysis. */
export const ShakePanel: React.FC<{ result: DataAnalysisResult & { analysis: ShakeRecord["base"] }; session: ReturnType<typeof useDataAnalysis> }> = ({ result, session }) => {
  const { locale } = useI18n();
  const t = shakeText[locale];
  const [chosen, setChosen] = useState("");
  const [marked, setMarked] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  /** On when the person starts another relationship beside the finished one. */
  const [another, setAnother] = useState(false);
  const { shaken, shakeError, busy, fresh } = session;

  const base = result.analysis;
  const relationships = relationshipsOf(result, locale);
  const focal = relationships.find((r) => r.key === chosen) ?? relationships[0];
  const own = focal?.key.split("=")[0];
  const free = base === "regression" ? (result.factors ?? []).filter((f) => f.key !== own) : base === "mediation" ? heldIn(result, session.data?.columns ?? []) : [];
  const debated = marked.filter((k) => free.some((f) => f.key === k));
  const groups = result.tables.find((x) => x.id === "group_stats" || x.id === "group_ranks")?.rows.filter((r) => r.label.names.length > 0).length ?? 2;
  const at = locale === "ar" ? 1 : 0;
  const [tests, people] = [testsOf(base, groups), peopleOf(base)].map((all) => all.map(([, pair]) => pair[at]));
  // Those with one of the two measurements add one way, of one test.
  const [grid, added] = base === "repeated" ? [people.length - 1, 1] : [people.length, 0];
  const comma = locale === "ar" ? "، " : ", ";

  const report = useReport(shaken);
  const open = !report || another;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim() === "") return;
    const wanted = { base, focal: !focal ? [] : focal.key === TOGETHER ? [] : focal.key.split("|"), debated, reason: reason.trim() };
    if (await session.shake(wanted)) {
      setAnother(false);
      setReason("");
    }
  };

  return (
    <section className="sheet stack shake" aria-label={t.title}>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      {open && (
        <form className="stack" onSubmit={submit} noValidate>
          {relationships.length > 1 && (
            <label className="ask-part">
              <span>{t.relationship}</span>
              <select className="select" value={focal.key} onChange={(e) => setChosen(e.target.value)}>
                {relationships.map((r) => (
                  <NameOption key={r.key} value={r.key}>{r.name}</NameOption>
                ))}
              </select>
            </label>
          )}
          {free.length > 0 && (
            <fieldset className="shake-factors">
              <legend>{t.factors}</legend>
              {free.map((f) => (
                <label key={f.key} className="shake-factor">
                  <input
                    type="checkbox"
                    checked={debated.includes(f.key)}
                    disabled={!debated.includes(f.key) && debated.length >= MOST_FACTORS}
                    onChange={(e) => setMarked(e.target.checked ? [...debated, f.key] : debated.filter((k) => k !== f.key))}
                  />
                  <Mixed>{f.name}</Mixed>
                </label>
              ))}
              <p className="sheet-meta">{t.factorsHelp}</p>
            </fieldset>
          )}
          <div>
            <h3 className="shake-heading">{t.ways}</h3>
            <dl className="shake-ways">
              <dt>{t.tests}</dt>
              <dd>{tests.join(comma)}</dd>
              <dt>{t.people}</dt>
              <dd>{people.join(comma)}</dd>
              {debated.length > 0 && (
                <>
                  <dt>{t.sets}</dt>
                  <dd>{t.withAndWithout(free.filter((f) => debated.includes(f.key)).map((f) => f.name).join(comma))}</dd>
                </>
              )}
            </dl>
            <p className="sheet-meta">{t.upTo(tests.length * grid * 2 ** debated.length + added)}</p>
          </div>
          <label className="stack shake-reason">
            <span>{t.reason}</span>
            <textarea className="input" rows={3} maxLength={1000} value={reason} placeholder={base === "repeated" ? t.exampleTwice : base === "mediation" ? t.exampleRoute : t.example} aria-describedby="shake-reason" onChange={(e) => setReason(e.target.value)} />
          </label>
          <p id="shake-reason" className="sheet-meta">
            {t.reasonHelp}
          </p>
          <div className="row-wrap">
            <button type="submit" className="btn btn-primary" disabled={busy !== null || !fresh || reason.trim() === ""}>
              <Scale size={15} aria-hidden="true" />
              {busy === "shake" ? dataAnalysisText[locale].running : t.run}
            </button>
            {reason.trim() === "" && <span role="status">{t.missing}</span>}
          </div>
        </form>
      )}
      {shakeError !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(shakeError, locale)}
        </p>
      )}
      {report && (
        <div className="stack ask-answer" role="region" aria-label={report.title}>
          <h3 className="sheet-title">{report.title}</h3>
          <ReportBody report={report} />
        </div>
      )}
      {report && !another && relationships.length > 1 && (
        <div className="row-wrap">
          <button type="button" className="btn" onClick={() => setAnother(true)}>
            {t.another}
          </button>
        </div>
      )}
    </section>
  );
};
