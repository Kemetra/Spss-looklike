import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calculator, FileDown } from "lucide-react";
import { api } from "../api/client";
import { useOneSave } from "../oneSave";
import { ReportBody } from "../components/ReportBody";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { planningText } from "../i18n/planning";
import { MAX_REHEARSED, NO_STUDY, QUESTIONS, fieldsOf, mainNumber, readSample, sampleReport, withPeople, type SampleForm } from "./planning";
import { numberTables, useLook } from "../look";
import type { Planning } from "./usePlanning";
import { saveReports } from "./saveReports";
import { useThesisFiles } from "./thesisFiles";
import { SavedFiles } from "../components/SavedFiles";
import { StopCalculation, StoppedNote } from "../components/StopCalculation";

export const SampleSizePanel: React.FC<{ planning: Planning }> = ({ planning }) => {
  const { locale } = useI18n();
  const t = planningText[locale].sample;
  const { sample, setSample, sampled, calculate, busy, stop, stopped, failed } = planning;
  const look = useLook();
  const [saved, setSaved] = useState<string[] | null>(null);
  const [saveError, setSaveError] = useState<unknown>(null);
  useOneSave(() => (setSaved(null), setSaveError(null)));
  const { plan, problem } = readSample(sample);
  const files = useThesisFiles();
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
    setSaved(null);
    setSaveError(null);
    setSample(patch);
  };
  const hintOf = (field: keyof SampleForm) =>
    field === "alike" ? t.alikeHint : field === "effect" && sample.question === "groups_twice" ? t.twiceEffectHint : field === "effect" ? t.effectHint(t.unit({ question: sample.question, single: sample.single, alpha: 0, power: 0 })) : field === "population" ? t.populationHint : field === "available" ? t.availableHint : null;

  const save = async () => {
    if (!sampled) return;
    const reportIn = (l: "ar" | "en") => sampleReport(sampled.plan, sampled.result, l);
    try {
      setSaveError(null);
      const written = await files.save({ title: t.save, name: (l) => reportIn(l).title, ext: "docx", write: (dest, l, terms) => saveReports(dest, [numberTables(reportIn(l), look)], look, 0, terms) });
      if (written) setSaved(written);
    } catch (e) {
      setSaveError(e);
    }
  };

  // The number of the main sentence goes to the rehearsal.
  const main = mainNumber(sampled?.result ?? null);
  // A rehearsal knows no second measurement.
  const rehearsable = !describe && sampled?.plan.question !== "groups_twice" && main !== null && main >= 10 && main <= MAX_REHEARSED;
  const withMain = withPeople(planning.study ?? NO_STUDY, String(main));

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
          {sample.question === "groups_twice" && (
            <fieldset className="da-question">
              <legend>{t.covariate}</legend>
              {[false, true].map((v) => (
                <label key={String(v)} className="da-check">
                  <input type="radio" name="sample-covariate" checked={sample.covariate === v} onChange={() => write({ covariate: v })} />
                  <span>{v ? t.covariateYes : t.covariateNo}</span>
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
          {busy === "sample" && <StopCalculation onStop={stop} />}
          {stopped === "sample" && <StoppedNote />}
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
              {rehearsable && (
                <button
                  type="button"
                  className="btn"
                  disabled={withMain === null}
                  onClick={() => {
                    planning.setStudy(withMain!);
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
          {rehearsable && withMain === null && <p className="sheet-meta">{planningText[locale].rehearsal.designs.full}</p>}
          {saved && <SavedFiles files={saved} />}
          <ReportBody report={numberTables(report, look)} />
        </section>
      )}
    </div>
  );
};
