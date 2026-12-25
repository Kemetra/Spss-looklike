import React from "react";
import { Calculator, Plus, X } from "lucide-react";
import { ReportBody } from "../components/ReportBody";
import { useI18n } from "../i18n";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { outputsText } from "../i18n/outputs";
import { sixQuestionsText } from "../i18n/sixQuestions";
import { buildReport } from "./analysisReport";
import { MAX_GROUPS, MAX_MEASURES, NO_PUBLISHED, addMeasure, emptyGroup, readChecks, readPublished, removeMeasure, type PublishedDraft } from "./publishedNumbers";
import type { useDataAnalysis } from "./useDataAnalysis";

/** Made-up numbers, to show what goes where. */
const EXAMPLES = {
  en: { measure: "Satisfaction", groups: ["New method", "Usual method"], measures: ["Ease", "Support", "Satisfaction"] },
  ar: { measure: "الرضا", groups: ["الطريقة الجديدة", "الطريقة المعتادة"], measures: ["السهولة", "الدعم", "الرضا"] },
};
const LINES = "t(48) = 2.10, p = .041\nF(2, 87) = 4.50, p = .014\nr(98) = .31, p < .01\nχ²(3, N = 120) = 9.20, p = .027\nM = 3.45, n = 20";

const example = (mode: PublishedDraft["mode"], locale: "ar" | "en"): Partial<PublishedDraft> => {
  const e = EXAMPLES[locale];
  if (mode === "checks") return { lines: LINES };
  if (mode === "groups") {
    return {
      measure: e.measure,
      groups: [
        { name: e.groups[0], mean: "3.92", sd: "0.71", people: "42" },
        { name: e.groups[1], mean: "3.55", sd: "0.80", people: "39" },
      ],
    };
  }
  return { measures: e.measures, r: [[], [".45"], [".52", ".38"]], sds: ["", "", ""], people: "150" };
};

/** Tests and checks from the printed numbers of a study. It needs no open file. */
export const PublishedPanel: React.FC<{ session: ReturnType<typeof useDataAnalysis>; onShowOutputs: () => void }> = ({ session, onShowOutputs }) => {
  const { locale } = useI18n();
  const all = sixQuestionsText[locale];
  const t = all.published;
  const { published, setPublished, publishedResult, publishedError, analysePublished, busy } = session;
  const d = published;
  const change = (patch: Partial<PublishedDraft>) => setPublished({ ...d, ...patch });
  const read = readPublished(d);
  const problem = "problem" in read ? read.problem : null;
  const lines = readChecks(d.lines);
  const report = publishedResult && buildReport(publishedResult, locale);

  const number = (label: string, value: string, set: (v: string) => void) => (
    <input className="input ask-number" inputMode="decimal" dir="ltr" aria-label={label} value={value} onChange={(e) => set(e.target.value)} />
  );
  const setGroup = (i: number, patch: Partial<PublishedDraft["groups"][number]>) => change({ groups: d.groups.map((g, j) => (j === i ? { ...g, ...patch } : g)) });
  const put = <T,>(list: T[], i: number, value: T) => list.map((x, j) => (j === i ? value : x));
  const removeButton = (n: number, remove: () => void) => (
    <button type="button" className="btn btn-sm" aria-label={t.remove(n)} title={t.remove(n)} onClick={remove}>
      <X size={14} aria-hidden="true" />
    </button>
  );

  const groups = (
    <>
      <label className="da-field">
        <span className="field-label">{t.measure}</span>
        <input className="input" value={d.measure} onChange={(e) => change({ measure: e.target.value })} />
      </label>
      <div className="table-scroll">
        <table className="data-table published-grid">
          <thead>
            <tr>
              {[t.group, t.mean, t.sd, t.people].map((h) => (
                <th key={h}>{h}</th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {d.groups.map((g, i) => (
              <tr key={i}>
                <td>
                  <input className="input" aria-label={t.groupName(i + 1)} value={g.name} onChange={(e) => setGroup(i, { name: e.target.value })} />
                </td>
                <td>{number(t.of(t.mean, i + 1), g.mean, (mean) => setGroup(i, { mean }))}</td>
                <td>{number(t.of(t.sd, i + 1), g.sd, (sd) => setGroup(i, { sd }))}</td>
                <td>{number(t.of(t.people, i + 1), g.people, (people) => setGroup(i, { people }))}</td>
                <td>{d.groups.length > 2 && removeButton(i + 1, () => change({ groups: d.groups.filter((_, j) => j !== i) }))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn btn-sm" onClick={() => change({ groups: [...d.groups, emptyGroup()] })} disabled={d.groups.length >= MAX_GROUPS}>
        <Plus size={14} aria-hidden="true" />
        {t.addGroup}
      </button>
      <label className="ask-part">
        <span>{all.matters}</span>
        {number(all.matters, d.matters, (matters) => change({ matters }))}
      </label>
      <p className="sheet-meta">{all.mattersHelp}</p>
    </>
  );

  const matrix = (
    <>
      <p>{t.measures}</p>
      <div className="table-scroll">
        <table className="data-table published-grid">
          <thead>
            <tr>
              <th />
              {d.measures.slice(0, -1).map((_, j) => (
                <th key={j}>{j + 1}</th>
              ))}
              <th>{t.sdOptional}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {d.measures.map((name, i) => (
              <tr key={i}>
                <td>
                  <span className="row-wrap published-name">
                    {i + 1}
                    <input className="input" aria-label={t.measureName(i + 1)} value={name} onChange={(e) => change({ measures: put(d.measures, i, e.target.value) })} />
                  </span>
                </td>
                {d.measures.slice(0, -1).map((_, j) => (
                  <td key={j}>{j < i && number(t.r(i + 1, j + 1), d.r[i][j], (v) => change({ r: put(d.r, i, put(d.r[i], j, v)) }))}</td>
                ))}
                <td>{number(t.sdOf(i + 1), d.sds[i], (v) => change({ sds: put(d.sds, i, v) }))}</td>
                <td>{d.measures.length > 2 && removeButton(i + 1, () => change(removeMeasure(d, i)))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn btn-sm" onClick={() => change(addMeasure(d))} disabled={d.measures.length >= MAX_MEASURES}>
        <Plus size={14} aria-hidden="true" />
        {t.addMeasure}
      </button>
      <label className="ask-part">
        <span>{t.peopleAll}</span>
        {number(t.peopleAll, d.people, (people) => change({ people }))}
      </label>
    </>
  );

  const checks = (
    <>
      <label className="da-field">
        <span className="field-label">{t.lines}</span>
        <textarea className="input published-lines" rows={7} dir="auto" value={d.lines} onChange={(e) => change({ lines: e.target.value })} />
      </label>
      <p className="sheet-meta">{t.linesHint}</p>
      <pre className="sheet-meta published-sample" dir="ltr">
        {LINES}
      </pre>
      {lines.checks.length > 0 && <p role="status">{t.found(lines.checks.length)}</p>}
      {lines.unread.length > 0 && (
        <div className="callout callout-warn">
          {t.unread}
          <ul>
            {lines.unread.map((l, i) => (
              <li key={i}>
                <bdi>{l}</bdi>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );

  return (
    <>
      <section className="sheet stack published" aria-label={t.title}>
        <div>
          <h2 className="sheet-title">{t.title}</h2>
          <p className="sheet-meta">{t.hint}</p>
        </div>
        <div className="da-kinds published-modes" role="radiogroup" aria-label={t.what}>
          {(["groups", "matrix", "checks"] as const).map((mode) => (
            <label key={mode} className="da-kind">
              <input type="radio" name="published-mode" checked={d.mode === mode} onChange={() => change({ mode })} />
              <span>
                <strong>{t.modes[mode][0]}</strong>
                <span className="sheet-meta">{t.modes[mode][1]}</span>
              </span>
            </label>
          ))}
        </div>
        <label className="da-field">
          <span className="field-label">{t.source}</span>
          <input className="input" placeholder={t.sourceHint} value={d.source} onChange={(e) => change({ source: e.target.value })} />
        </label>
        {d.mode === "groups" ? groups : d.mode === "matrix" ? matrix : checks}
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={() => "request" in read && analysePublished(read.request)} disabled={busy !== null || problem !== null}>
            <Calculator size={15} aria-hidden="true" />
            {busy === "published" ? dataAnalysisText[locale].running : t.run}
          </button>
          <button type="button" className="btn" onClick={() => change(example(d.mode, locale))}>
            {t.example}
          </button>
          <button type="button" className="btn" onClick={() => setPublished({ ...NO_PUBLISHED, mode: d.mode })}>
            {t.clear}
          </button>
          {problem && <span className="sheet-meta">{problem === "matters" ? all.mattersWrong : t.problems[problem]}</span>}
        </div>
      </section>
      {publishedError !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(publishedError, locale)}
        </p>
      )}
      {report && (
        <section className="sheet stack" aria-label={dataAnalysisText[locale].result}>
          <h2 className="sheet-title">{report.title}</h2>
          <p className="row-wrap sheet-meta">
            {outputsText[locale].kept}
            <button type="button" className="btn btn-sm" onClick={onShowOutputs}>
              {outputsText[locale].show}
            </button>
          </p>
          <ReportBody report={report} />
        </section>
      )}
    </>
  );
};
