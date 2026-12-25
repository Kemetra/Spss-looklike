import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calculator, FileDown } from "lucide-react";
import { api, pickSaveFileDialog } from "../api/client";
import { ReportBody } from "../components/ReportBody";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { planningText } from "../i18n/planning";
import { MAX_REHEARSED, NO_STUDY, QUESTIONS, fieldsOf, readSample, sampleReport, type SampleForm } from "./planning";
import { numberTables, useLook } from "../look";
import type { Planning } from "./usePlanning";

export const SampleSizePanel: React.FC<{ planning: Planning }> = ({ planning }) => {
  const { locale } = useI18n();
  const t = planningText[locale].sample;
  const { sample, setSample, sampled, calculate, busy, failed } = planning;
  const look = useLook();
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const { plan, problem } = readSample(sample);
  const report = useMemo(() => (sampled ? sampleReport(sampled.plan, sampled.result, locale) : null), [sampled, locale]);
  // The result opens below the form, so it comes into view; an old one does not when the tab opens again.
  const place = useRef<HTMLElement>(null);
  const shown = useRef(sampled);
  useEffect(() => {
    if (sampled && sampled !== shown.current) place.current?.scrollIntoView({ block: "start" });
    shown.current = sampled;
  }, [sampled]);
  const describe = sample.question === "describe";
  const error = saveError ?? (failed?.on === "sample" ? failed.error : null);

  const write = (patch: Partial<SampleForm>) => {
    setSaved(false);
    setSaveError(null);
    setSample(patch);
  };
  const hintOf = (field: keyof SampleForm) =>
    field === "effect" ? t.effectHint(t.unit({ question: sample.question, single: sample.single, alpha: 0, power: 0 })) : field === "population" ? t.populationHint : field === "available" ? t.availableHint : null;

  const save = async () => {
    if (!report) return;
    const dest = await pickSaveFileDialog(t.save, `${report.title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim()}.docx`, "docx");
    if (!dest) return;
    try {
      setSaveError(null);
      await api.exportAnalysisDocx(dest, numberTables(report, look), look);
      setSaved(true);
    } catch (e) {
      setSaveError(e);
    }
  };

  // The number of the main sentence goes to the rehearsal.
  const needed = sampled?.result.rows.filter((r) => r.table === "needed") ?? [];
  const main = (needed.find((r) => r.row === "own") ?? needed.find((r) => r.row === "medium"))?.values.n ?? null;

  return (
    <div className="stack stack-page">
      <div className="da-setup">
        <section className="sheet">
          <h2 className="sheet-title">{t.step1}</h2>
          <div className="da-kinds" role="radiogroup" aria-label={t.step1}>
            {QUESTIONS.map((q) => (
              <label key={q} className="da-kind">
                <input type="radio" name="sample-question" checked={sample.question === q} onChange={() => write({ question: q, effect: "" })} />
                <span>
                  <strong>{t.questions[q][0]}</strong>
                  <span className="sheet-meta">{t.questions[q][1]}</span>
                </span>
              </label>
            ))}
          </div>
        </section>
        <section className="sheet stack">
          <h2 className="sheet-title">{t.step2}</h2>
          {sample.question === "regression" && (
            <fieldset className="da-question">
              <legend>{t.single}</legend>
              {[true, false].map((v) => (
                <label key={String(v)} className="da-check">
                  <input type="radio" name="sample-single" checked={sample.single === v} onChange={() => write({ single: v })} />
                  <span>{v ? t.singleYes : t.singleNo}</span>
                </label>
              ))}
            </fieldset>
          )}
          {fieldsOf(sample.question).map((field) => {
            const hint = hintOf(field);
            return (
              <div key={field} className="da-field">
                <label className="field-label" htmlFor={`sample-${field}`}>
                  {t.fields[field]}
                </label>
                <input
                  id={`sample-${field}`}
                  className="input pl-number"
                  inputMode="decimal"
                  dir="ltr"
                  value={String(sample[field])}
                  aria-invalid={problem === field}
                  aria-describedby={hint ? `sample-${field}-hint` : undefined}
                  onChange={(e) => write({ [field]: e.target.value })}
                />
                {hint && (
                  <div id={`sample-${field}-hint`} className="sheet-meta pl-hint">
                    {hint}
                  </div>
                )}
              </div>
            );
          })}
          <div className="row-wrap">
            {!describe && (
              <label className="row-wrap sheet-meta">
                {t.power}
                <select className="select" value={sample.power} onChange={(e) => write({ power: e.target.value })}>
                  {["80", "90", "95"].map((p) => (
                    <option key={p} value={p}>
                      {p}%
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="row-wrap sheet-meta">
              {describe ? t.confidence : t.alpha}
              <select className="select" value={sample.alpha} onChange={(e) => write({ alpha: e.target.value })}>
                {["5", "1"].map((a) => (
                  <option key={a} value={a}>
                    {describe ? `${100 - Number(a)}%` : `0.0${a}`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {problem && (
            <p className="callout callout-warn" role="status">
              {t.problem(t.fields[problem] ?? "")}
            </p>
          )}
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" disabled={busy !== null || !plan} onClick={calculate}>
              <Calculator size={15} aria-hidden="true" />
              {busy === "sample" ? t.running : t.run}
            </button>
          </div>
        </section>
      </div>
      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(error, locale)}
        </p>
      )}
      {report && (
        <section ref={place} className="sheet stack" aria-label={report.title}>
          <div className="sheet-header da-result-header">
            <h2 className="sheet-title">{report.title}</h2>
            <div className="row-wrap">
              <span role="status">{saved ? t.saved : ""}</span>
              {!describe && main !== null && main >= 10 && main <= MAX_REHEARSED && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    planning.setStudy({ ...(planning.study ?? NO_STUDY), people: String(main) });
                    planning.setTab("rehearsal");
                  }}
                >
                  {t.rehearse}
                </button>
              )}
              {api.isTauri() && (
                <button type="button" className="btn" onClick={save}>
                  <FileDown size={15} aria-hidden="true" />
                  {t.save}
                </button>
              )}
            </div>
          </div>
          <ReportBody report={numberTables(report, look)} />
        </section>
      )}
    </div>
  );
};
