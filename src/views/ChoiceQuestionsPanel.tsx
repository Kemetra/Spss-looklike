import React, { useEffect, useMemo, useRef, useState } from "react";
import { Copy, FileDown, Plus, Shuffle, X } from "lucide-react";
import { api } from "../api/client";
import { ReportBody } from "../components/ReportBody";
import { useOneSave } from "../oneSave";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { planningText } from "../i18n/planning";
import { numberTables, useLook } from "../look";
import type { AnalysisReport } from "../types/dataAnalysis";
import { MAX_PARTS, TIRING, choiceTitles, peopleNeeded, readChoiceForm, timesShown, type ChoicePart, type ChoicePlan } from "./choiceQuestions";
import type { Planning } from "./usePlanning";
import { saveReports } from "./saveReports";
import { useThesisFiles } from "./thesisFiles";
import { SavedFiles } from "../components/SavedFiles";

/** The questions as people will see them, and how often each level appears. */
function questionsReport(plan: ChoicePlan, locale: "ar" | "en"): AnalysisReport {
  const t = planningText[locale].choices;
  const titles = choiceTitles(plan, locale);
  const shown = timesShown(plan);
  return {
    locale,
    title: t.result,
    paragraphs: [t.people(peopleNeeded(plan)), t.best, ...(plan.sets.length > TIRING ? [t.tiring(plan.sets.length)] : []), t.kept],
    tables: [
      ...plan.sets.map((set, q) => ({
        title: t.question(q + 1),
        headers: ["", ...titles[q].answers],
        rows: plan.parts.map((p, i) => [p.name, ...set.map((o) => p.levels[o[i]]), ...(plan.none ? [i === 0 ? t.noneShort : ""] : [])]),
      })),
      { title: t.balance, headers: ["", t.shown], rows: plan.parts.flatMap((p, i) => p.levels.map((l, j) => [`${p.name}: ${l}`, String(shown[i][j])])) },
    ],
    footnotes: [],
  };
}

/** Makes the questions of a choice experiment, which the analysis reads later from their titles. */
export const ChoiceQuestionsPanel: React.FC<{ planning: Planning }> = ({ planning }) => {
  const { locale } = useI18n();
  const t = planningText[locale].choices;
  const { choice, setChoiceForm, makeChoices, noRoom } = planning;
  const look = useLook();
  const [done, setDone] = useState<string | string[]>("");
  const [failed, setFailed] = useState<unknown>(null);
  useOneSave(() => (setDone(""), setFailed(null)));
  const plan = choice?.plan ?? null;
  const files = useThesisFiles();
  const report = useMemo(() => plan && questionsReport(plan, locale), [plan, locale]);
  const place = useRef<HTMLElement>(null);
  const shown = useRef(plan);
  useEffect(() => {
    if (plan && shown.current && plan !== shown.current) place.current?.scrollIntoView({ block: "start" });
    shown.current = plan;
    setDone("");
    setFailed(null);
  }, [plan]);
  if (!choice) return null;

  const { form } = choice;
  const read = readChoiceForm(form);
  const problem = "problem" in read ? read.problem : null;
  /** What the questions rest on. Lists only, because what was kept comes back with its fields in another order. */
  const basis = (parts: ChoicePlan["parts"], none: boolean, questions: number, options: number) => JSON.stringify([parts.map((p) => [p.name, p.levels]), none, questions, options]);
  const stale = plan !== null && (!("parts" in read) || basis(read.parts, form.none, read.questions, form.options) !== basis(plan.parts, plan.none, plan.sets.length, plan.sets[0].length));
  const touched = form.parts.some((p) => p.name || p.levels);
  const setPart = (i: number, patch: Partial<ChoicePart>) => setChoiceForm({ parts: form.parts.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const titles = plan ? choiceTitles(plan, locale) : [];

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(t.copied);
    } catch {
      setDone(t.copyFailed);
    }
  };
  const save = async () => {
    if (!plan) return;
    try {
      setFailed(null);
      const written = await files.save({ title: t.save, name: () => t.result, ext: "docx", write: (dest, l, terms) => saveReports(dest, [numberTables(questionsReport(plan, l), look)], look, 0, terms) });
      if (written) setDone(written);
    } catch (e) {
      setFailed(e);
    }
  };

  return (
    <div className="stack stack-page">
      <section className="sheet stack">
        <div>
          <h2 className="sheet-title">{t.title}</h2>
          <p className="sheet-meta">{t.hint}</p>
        </div>
        <div className="pl-parts">
          {form.parts.map((p, i) => (
            <fieldset key={i} className="pl-axis stack">
              <legend>{t.part(i + 1)}</legend>
              <label className="da-field">
                <span className="field-label">{t.partName}</span>
                <input className="input" value={p.name} onChange={(e) => setPart(i, { name: e.target.value })} />
              </label>
              <label className="da-field">
                <span className="field-label">{t.levels}</span>
                <textarea className="input pl-levels" rows={4} dir={/\p{L}/u.test(p.levels) ? "auto" : undefined} value={p.levels} onChange={(e) => setPart(i, { levels: e.target.value })} />
              </label>
              {form.parts.length > 2 && (
                <button type="button" className="btn btn-sm pl-remove" aria-label={t.removePart(i + 1)} title={t.removePart(i + 1)} onClick={() => setChoiceForm({ parts: form.parts.filter((_, j) => j !== i) })}>
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </fieldset>
          ))}
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-sm" disabled={form.parts.length >= MAX_PARTS} onClick={() => setChoiceForm({ parts: [...form.parts, { name: "", levels: "" }] })}>
            <Plus size={14} aria-hidden="true" />
            {t.addPart}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setChoiceForm({ parts: t.examples.map(([name, levels]) => ({ name, levels })) })}>
            {t.example}
          </button>
        </div>
        <div className="row-wrap">
          <label className="row-wrap sheet-meta">
            {t.questions}
            <input className="input pl-number" inputMode="numeric" dir="ltr" value={form.questions} onChange={(e) => setChoiceForm({ questions: e.target.value })} />
          </label>
          <label className="row-wrap sheet-meta">
            {t.options}
            <select className="select" value={form.options} onChange={(e) => setChoiceForm({ options: Number(e.target.value) as 2 | 3 })}>
              <option value={2}>2</option>
              <option value={3}>3</option>
            </select>
          </label>
          <label className="da-check">
            <input type="checkbox" checked={form.none} onChange={(e) => setChoiceForm({ none: e.target.checked })} />
            <span>{t.none}</span>
          </label>
        </div>
        {problem && touched && (
          <p className="callout callout-warn" role="status">
            {t.problems[problem]("least" in read ? (read.least ?? 0) : 0)}
          </p>
        )}
        {noRoom && (
          <p className="callout callout-warn" role="alert">
            {t.noRoom}
          </p>
        )}
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" disabled={problem !== null} onClick={makeChoices}>
            <Shuffle size={15} aria-hidden="true" />
            {plan && !stale ? t.again : t.run}
          </button>
        </div>
      </section>

      {report && (
        <section ref={place} className={`sheet stack${stale ? " da-stale" : ""}`} aria-label={report.title}>
          <div className="sheet-header da-result-header">
            <h2 className="sheet-title">{report.title}</h2>
            <div className="row-wrap">
              <span role="status">{typeof done === "string" ? done : ""}</span>
              <button type="button" className="btn" onClick={() => copy(titles.map((q) => q.title).join("\n"))}>
                <Copy size={15} aria-hidden="true" />
                {t.copyAll}
              </button>
              {api.isTauri() && (
                <button type="button" className="btn" onClick={save}>
                  <FileDown size={15} aria-hidden="true" />
                  {t.save}
                </button>
              )}
            </div>
          </div>
          {typeof done !== "string" && <SavedFiles files={done} />}
          {stale && <p className="callout callout-warn">{t.stale}</p>}
          {failed !== null && (
            <p className="callout callout-err" role="alert">
              {explainError(failed, locale)}
            </p>
          )}
          <h3 className="field-label">{t.formTitle}</h3>
          <p className="sheet-meta">
            {t.formHint} {t.answers(titles[0].answers.join(" "))}
          </p>
          <ul className="pl-titles">
            {titles.map((q, i) => (
              <li key={i}>
                <span dir="auto">{q.title}</span>
                <button type="button" className="btn btn-sm" aria-label={t.copy(i + 1)} title={t.copy(i + 1)} onClick={() => copy(q.title)}>
                  <Copy size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <ReportBody report={numberTables(report, look)} />
        </section>
      )}
    </div>
  );
};
