import React from "react";
import { Calculator, Plus, X } from "lucide-react";
import { Mixed } from "../components/Mixed";
import { ReportBody } from "../components/ReportBody";
import { StopCalculation, StoppedNote } from "../components/StopCalculation";
import { useI18n } from "../i18n";
import type { StudyKind } from "../types/dataAnalysis";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { outputsText } from "../i18n/outputs";
import { sixQuestionsText } from "../i18n/sixQuestions";
import { useReport } from "./thesisFiles";
import { MAX_GROUPS, MAX_MEASURES, MAX_MODEL_MEASURES, MAX_STUDIES, MAX_TABLES, NO_PUBLISHED, STUDY_KINDS, STUDY_NUMBERS, addMeasure, emptyGroup, emptyStudy, emptyTable, pairsOf, readChecks, readPublished, removeMeasure, type PublishedDraft } from "./publishedNumbers";
import type { useDataAnalysis } from "./useDataAnalysis";

/** Made-up numbers, to show what goes where. */
const EXAMPLES = {
  en: { measure: "Satisfaction", groups: ["New method", "Usual method"], measures: ["Ease", "Support", "Satisfaction"], model: ["Ease", "Support", "Satisfaction", "Staying"] },
  ar: { measure: "الرضا", groups: ["الطريقة الجديدة", "الطريقة المعتادة"], measures: ["السهولة", "الدعم", "الرضا"], model: ["السهولة", "الدعم", "الرضا", "الاستمرار"] },
};
const LINES = "t(48) = 2.10, p = .041\nF(2, 87) = 4.50, p = .014\nr(98) = .31, p < .01\nχ²(3, N = 120) = 9.20, p = .027\nM = 3.45, n = 20";

/** Made-up studies too, one list for each kind of number. */
const STUDIES: Record<StudyKind, string[][]> = {
  means: [["3.9", "0.7", "42", "3.5", "0.8", "39"], ["4.1", "0.6", "60", "3.9", "0.7", "58"], ["3.6", "0.9", "25", "3.1", "0.9", "27"], ["3.8", "0.8", "80", "3.7", "0.8", "82"]],
  correlations: [[".42", "120"], [".31", "85"], [".55", "60"], [".28", "210"]],
  events: [["12", "60", "21", "58"], ["8", "45", "13", "47"], ["30", "150", "44", "148"], ["5", "30", "6", "31"]],
  differences: [["2.4", "0.6", "4.2"], ["1.1", "-0.9", "3.1"], ["3.0", "1.2", "4.8"], ["0.8", "-0.4", "2.0"]],
  ratios: [["1.8", "1.1", "2.95"], ["1.3", "0.8", "2.11"], ["2.1", "1.2", "3.68"], ["1.1", "0.7", "1.73"]],
};

/** Six made-up studies: people, then the correlations in the order of `pairsOf`. Two left something out. */
const TABLES = [
  ["210", ".31", ".42", ".38", ".22", ".25", ".51"],
  ["145", ".25", ".36", ".41", ".30", ".19", ".46"],
  ["320", ".35", ".48", ".33", "", "", ".55"],
  ["98", ".28", ".39", ".45", ".26", ".28", ".42"],
  ["180", "", ".33", "", ".17", "", ".49"],
  ["260", ".33", ".45", ".36", ".24", ".21", ".58"],
];

const example = (mode: PublishedDraft["mode"], locale: "ar" | "en", kind: StudyKind): Partial<PublishedDraft> => {
  const e = EXAMPLES[locale];
  if (mode === "studies") return { measure: e.measure, studies: STUDIES[kind].map((numbers, i) => ({ name: `${sixQuestionsText[locale].published.study} ${i + 1}`, numbers })) };
  if (mode === "model") {
    const four = { measures: e.model, sds: ["", "", "", ""], r: [[], [""], ["", ""], ["", "", ""]] };
    return { ...four, tables: TABLES.map(([people, ...r], i) => ({ name: `${sixQuestionsText[locale].published.study} ${i + 1}`, people, r })), arrows: ["0>2", "1>2", "2>3"] };
  }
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
  const { published, setPublished, publishedResult, publishedError, analysePublished, busy, stop, stopped } = session;
  const d = published;
  const change = (patch: Partial<PublishedDraft>) => setPublished({ ...d, ...patch });
  const read = readPublished(d);
  const problem = "problem" in read ? read.problem : null;
  const lines = readChecks(d.lines);
  const report = useReport(publishedResult);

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

  const setStudy = (i: number, patch: Partial<PublishedDraft["studies"][number]>) => change({ studies: d.studies.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const needed = STUDY_NUMBERS[d.kind];
  const studies = (
    <>
      <label className="da-field">
        <span className="field-label">{t.measure}</span>
        <input className="input" value={d.measure} onChange={(e) => change({ measure: e.target.value })} />
      </label>
      <label className="da-field">
        <span className="field-label">{t.given}</span>
        {/* The numbers of another kind mean something else. */}
        <select className="input" value={d.kind} onChange={(e) => change({ kind: e.target.value as StudyKind, studies: d.studies.map((s) => ({ ...s, numbers: [] })) })}>
          {STUDY_KINDS.map((k) => (
            <option key={k} value={k}>
              {t.kinds[k]}
            </option>
          ))}
        </select>
      </label>
      {d.kind !== "correlations" && <p className="sheet-meta">{d.kind === "ratios" ? t.ratioWay : t.sameWay}</p>}
      <div className="table-scroll">
        <table className="data-table published-grid">
          <thead>
            <tr>
              <th>{t.study}</th>
              {needed.map((k) => (
                <th key={k}>{t.numbers[k]}</th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {d.studies.map((s, i) => (
              <tr key={i}>
                <td>
                  <input className="input" placeholder={t.sourceHint} aria-label={t.studyName(i + 1)} value={s.name} onChange={(e) => setStudy(i, { name: e.target.value })} />
                </td>
                {needed.map((k, j) => (
                  <td key={k}>{number(t.ofStudy(t.numbers[k], i + 1), s.numbers[j] ?? "", (v) => setStudy(i, { numbers: needed.map((_, n) => (n === j ? v : (s.numbers[n] ?? ""))) }))}</td>
                ))}
                <td>{d.studies.length > 2 && removeButton(i + 1, () => change({ studies: d.studies.filter((_, j) => j !== i) }))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn btn-sm" onClick={() => change({ studies: [...d.studies, emptyStudy()] })} disabled={d.studies.length >= MAX_STUDIES}>
        <Plus size={14} aria-hidden="true" />
        {t.addStudy}
      </button>
    </>
  );

  const pairs = pairsOf(d.measures.length);
  const nameOf = (i: number) => d.measures[i].trim() || t.measureNumber(i + 1);
  const setTable = (i: number, patch: Partial<PublishedDraft["tables"][number]>) => change({ tables: d.tables.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const model = (
    <>
      <h3 className="field-label">{t.modelMeasures}</h3>
      <ol className="published-measures">
        {d.measures.map((name, i) => (
          <li key={i}>
            <span className="row-wrap published-name">
              <input className="input" aria-label={t.measureName(i + 1)} value={name} onChange={(e) => change({ measures: put(d.measures, i, e.target.value) })} />
              {d.measures.length > 3 && removeButton(i + 1, () => change(removeMeasure(d, i)))}
            </span>
          </li>
        ))}
      </ol>
      <button type="button" className="btn btn-sm" onClick={() => change(addMeasure(d))} disabled={d.measures.length >= MAX_MODEL_MEASURES}>
        <Plus size={14} aria-hidden="true" />
        {t.addMeasure}
      </button>
      <h3 className="field-label">{t.arrows}</h3>
      <p className="sheet-meta">{t.arrowsHint}</p>
      <div className="published-arrows">
        {d.measures.map((_, to) => (
          <fieldset key={to}>
            <legend>{t.leadsTo(nameOf(to))}</legend>
            {d.measures.map((_, from) => {
              const arrow = `${from}>${to}`;
              return (
                from !== to && (
                  <label key={from}>
                    <input type="checkbox" checked={d.arrows.includes(arrow)} onChange={(e) => change({ arrows: e.target.checked ? [...d.arrows.filter((a) => a !== `${to}>${from}`), arrow] : d.arrows.filter((a) => a !== arrow) })} />
                    <Mixed>{nameOf(from)}</Mixed>
                  </label>
                )
              );
            })}
          </fieldset>
        ))}
      </div>
      <h3 className="field-label">{t.modelStudies}</h3>
      <p className="sheet-meta">{t.modelStudiesHint}</p>
      <div className="table-scroll">
        <table className="data-table published-grid">
          <thead>
            <tr>
              <th>{t.study}</th>
              <th>{t.people}</th>
              {pairs.map(([a, b]) => (
                <th key={`${a} ${b}`}>
                  <Mixed>{nameOf(b)}</Mixed> × <Mixed>{nameOf(a)}</Mixed>
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {d.tables.map((s, i) => (
              <tr key={i}>
                <td>
                  <input className="input" placeholder={t.sourceHint} aria-label={t.studyName(i + 1)} value={s.name} onChange={(e) => setTable(i, { name: e.target.value })} />
                </td>
                <td>{number(t.ofStudy(t.people, i + 1), s.people, (people) => setTable(i, { people }))}</td>
                {pairs.map(([a, b], p) => (
                  <td key={p}>{number(t.ofStudy(`${nameOf(b)} × ${nameOf(a)}`, i + 1), s.r[p] ?? "", (v) => setTable(i, { r: pairs.map((_, n) => (n === p ? v : (s.r[n] ?? ""))) }))}</td>
                ))}
                <td>{d.tables.length > 2 && removeButton(i + 1, () => change({ tables: d.tables.filter((_, j) => j !== i) }))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn btn-sm" onClick={() => change({ tables: [...d.tables, emptyTable()] })} disabled={d.tables.length >= MAX_TABLES}>
        <Plus size={14} aria-hidden="true" />
        {t.addStudy}
      </button>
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
                <Mixed>{l}</Mixed>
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
          {(["groups", "matrix", "studies", "model", "checks"] as const).map((mode) => (
            <label key={mode} className="da-kind">
              <input type="radio" name="published-mode" checked={d.mode === mode} onChange={() => change({ mode })} />
              <span>
                <strong>{t.modes[mode][0]}</strong>
                <span className="sheet-meta">{t.modes[mode][1]}</span>
              </span>
            </label>
          ))}
        </div>
        {d.mode !== "studies" && d.mode !== "model" && (
          <label className="da-field">
            <span className="field-label">{t.source}</span>
            <input className="input" placeholder={t.sourceHint} value={d.source} onChange={(e) => change({ source: e.target.value })} />
          </label>
        )}
        {{ groups, matrix, studies, model, checks }[d.mode]}
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={() => "request" in read && analysePublished(read.request)} disabled={busy !== null || problem !== null}>
            <Calculator size={15} aria-hidden="true" />
            {busy === "published" ? dataAnalysisText[locale].running : t.run}
          </button>
          <button type="button" className="btn" onClick={() => change(example(d.mode, locale, d.kind))}>
            {t.example}
          </button>
          <button type="button" className="btn" onClick={() => setPublished({ ...NO_PUBLISHED, mode: d.mode, kind: d.kind })}>
            {t.clear}
          </button>
          {problem && <span className="sheet-meta">{problem === "matters" ? all.mattersWrong : t.problems[problem]}</span>}
        </div>
      </section>
      {busy === "published" && <StopCalculation onStop={stop} />}
      {stopped === "published" && <StoppedNote />}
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
