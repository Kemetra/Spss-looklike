import React, { useEffect, useRef, useState } from "react";
import { FileDown } from "lucide-react";
import { api } from "../api/client";
import { placeToSave, useOneSave } from "../oneSave";
import { Mixed } from "../components/Mixed";
import { SavedFiles } from "../components/SavedFiles";
import { useI18n } from "../i18n";
import { evidencePackText, type NoCode } from "../i18n/evidencePack";
import { explainOutputError } from "../i18n/outputs";
import { explainError } from "../i18n/dataAnalysis";
import { keepPlace } from "../keepPlace";
import type { Chapter } from "./chapter";
import { analysesIn, packFiles, whyFailed, whyNoCode, type CodeOf } from "./evidencePack";
import { titleOf } from "./outputExport";
import { fingerprintOf, standingOf } from "./planRecord";
import { usePlansNow } from "./plansNow";
import type { AnalysisItem, OutputItem } from "./outputs";
import { askFor } from "./RCodePanel";
import { useStale } from "../components/OldNumbers";

type Locale = "ar" | "en";

/** The script of one result, run and compared by the app, or why there is none. */
async function codeOf(item: AnalysisItem, answers: boolean, locale: Locale): Promise<CodeOf> {
  if (item.result.analysis === "published") return { why: "published" };
  if (item.result.joined) return { why: "joined" };
  if (!item.made) return { why: "old" };
  try {
    const code = await api.rCode({ ...askFor(item.made, locale), answers });
    const why = whyNoCode(item, code, answers);
    return why ? { why } : { code };
  } catch (error) {
    const why = whyFailed(error);
    if (!why) throw error;
    return { why };
  }
}

/** Everything behind the results in one ZIP for a supervisor. Without the answers of people, unless the researcher asks for them. */
export const EvidencePackPanel: React.FC<{ items: OutputItem[]; chapter: Chapter | null; onClose: () => void }> = ({ items, chapter, onClose }) => {
  const { locale } = useI18n();
  const t = evidencePackText[locale];
  const [answers, setAnswers] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const [done, setDone] = useState<{ dest: string; codes: { item: AnalysisItem; why: NoCode | null }[] } | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  useOneSave(() => (setDone(null), setFailed(null)));
  const run = useRef<object | null>(null);
  const { plans, old } = usePlansNow();
  const stale = useStale(items);
  const analyses = analysesIn(items);

  const stop = () => {
    run.current = null;
    setAt(null);
  };
  useEffect(() => () => void (run.current = null), []);

  const save = async () => {
    const back = keepPlace();
    setDone(null);
    setFailed(null);
    const mine = {};
    try {
      const dest = await placeToSave(t.title, `${t.fileName}.zip`, "zip", "ZIP");
      if (!dest) return;
      run.current = mine;
      const codes = new Map<string, CodeOf>();
      for (const [i, item] of analyses.entries()) {
        setAt(i + 1);
        codes.set(item.id, await codeOf(item, answers, locale));
        if (run.current !== mine) return;
      }
      const prints = await Promise.all(plans.map(({ text }) => fingerprintOf(text)));
      const broken = new Set(plans.filter((plan, i) => prints[i] !== plan.fingerprint).map((plan) => plan.id));
      const same = new Set(plans.map((plan) => plan.id).filter((id) => !broken.has(id)));
      await api.saveEvidencePack(dest, packFiles({ items, chapter, codes, answers, stale, locale, plans: { plans, old, standing: (item) => standingOf(item, plans, old, broken), same } }), locale);
      if (run.current !== mine) return;
      setDone({
        dest,
        codes: analyses.map((item) => {
          const code = codes.get(item.id)!;
          return { item, why: "why" in code ? code.why : null };
        }),
      });
    } catch (error) {
      if (run.current === mine) setFailed(error);
    } finally {
      if (run.current === mine) stop();
      back();
    }
  };

  const without = done?.codes.filter((c) => c.why) ?? [];
  const wrong = failed === null ? "" : /\|save_failed/.test(String(failed instanceof Error ? failed.message : failed)) ? explainOutputError(failed, locale) : explainError(failed, locale);
  return (
    <section className="stack rc-panel" aria-label={t.title} aria-busy={at !== null}>
      <div className="row-wrap">
        <h2 className="sheet-title out-grow">{t.title}</h2>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          {t.close}
        </button>
      </div>
      <p>{t.intro}</p>
      {analyses.length === 0 ? (
        <p>{t.tooFew}</p>
      ) : (
        <>
          <label className="row-wrap">
            <input
              type="checkbox"
              checked={answers}
              disabled={at !== null}
              onChange={(e) => {
                setAnswers(e.target.checked);
                setDone(null);
              }}
            />
            <span>{t.answers}</span>
          </label>
          {answers ? <p className="callout callout-warn">{t.warning}</p> : <p className="sheet-meta">{t.without}</p>}
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={save} disabled={at !== null}>
              <FileDown size={15} aria-hidden="true" />
              {t.save}
            </button>
            {at !== null && (
              <>
                <button type="button" className="btn" onClick={stop}>
                  {t.stop}
                </button>
                <span role="status">{t.step(at, analyses.length)}</span>
              </>
            )}
          </div>
        </>
      )}
      {wrong && (
        <p className="callout callout-err" role="alert">
          {wrong}
        </p>
      )}
      {done && (
        <>
          <SavedFiles files={[done.dest]} />
          <p>{t.withCode(done.codes.length - without.length, done.codes.length)}</p>
          {without.length > 0 && (
            <>
              <p>{t.noneWithCode}</p>
              <ul>
                {without.map(({ item, why }) => (
                  <li key={item.id}>
                    <Mixed>{titleOf(item, locale)}</Mixed>: {t.why[why!]}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
};
