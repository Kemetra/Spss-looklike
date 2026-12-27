import React, { useEffect, useState } from "react";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { fileFindsText } from "../i18n/fileFinds";
import { quoted, shortList } from "../i18n/mends";
import { questionnaireText } from "../i18n/questionnaire";
import type { DataCheck } from "../types/dataAnalysis";
import { findingsOf, settled, type Finding } from "./whatStandsOut";
import type { useDataAnalysis } from "./useDataAnalysis";

/** More lines than this hide the map behind them. The page of the data has them all. */
const MOST = 5;

/** What would change the results, each with one press that settles it. It looks again after each decision. */
export const FileFindings: React.FC<{ session: ReturnType<typeof useDataAnalysis>; busy: boolean; onCheck: () => void }> = ({ session, busy, onCheck }) => {
  const { locale } = useI18n();
  const t = fileFindsText[locale];
  const { data, preparation, prepareWith } = session;
  const [found, setFound] = useState<DataCheck | null>(null);
  const [error, setError] = useState<unknown>(null);
  const token = data && !data.joined ? data.token : null;

  useEffect(() => {
    if (!token) return;
    let current = true;
    api.checkDataset(token).then(
      (check) => current && setFound(check),
      (e) => current && setError(e),
    );
    return () => {
      current = false;
    };
  }, [token]);

  if (!data || !token) return null;
  // While a decision is worked out, the list stays as it was and cannot be pressed.
  const list = found ? findingsOf(found, data, preparation) : [];
  const waits = busy || found?.token !== token;
  const nameOf = (key: string) => quoted(data.columns.find((c) => c.key === key)?.name ?? key, locale);
  const ltr = (v: number) => `\u2066${v}\u2069`;
  const settle = async (finding: Finding) => {
    if (!settled(preparation, finding)) return onCheck();
    setError(null);
    setError(await prepareWith((now) => ({ ...settled(now, finding), words: questionnaireText[locale].words })));
  };
  const sentence = (f: Finding): string => {
    switch (f.what) {
      case "below":
      case "hidden":
      case "twice":
        return t[f.what](f.rows.length);
      case "copies":
        return t.copies(f.groups);
      case "code":
        return t.code(ltr(f.value), f.answers.length === 1 ? nameOf(f.answers[0].column) : null, f.answers.length, f.cells);
      case "beyond":
        return t.beyond(ltr(f.value), nameOf(f.answers[0].column), f.cells);
      case "spelling":
        return t.spelling(shortList(f.mend.texts.map((x) => quoted(x, locale)), locale), nameOf(f.mend.column));
      case "words":
        return t.words(nameOf(f.column), f.cells);
      case "several":
        return t.several(nameOf(f.column));
    }
  };
  const answer = (f: Finding): string => {
    switch (f.what) {
      case "below":
      case "hidden":
        return t.leaveOut;
      case "twice":
        return t.keepFirst;
      case "code":
      case "beyond":
        return t.noAnswer;
      case "spelling":
        return t.makeAll(quoted(f.mend.to, locale));
      default:
        return t.look;
    }
  };
  const [out, none, mended] = [data.excluded?.total ?? 0, preparation.missing.length, (preparation.mends ?? []).length];
  return (
    <>
      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(error, locale)}
        </p>
      )}
      {list.length > 0 && (
        <section className="sheet stack tm-findings" aria-label={t.title}>
          <div>
            <h2 className="sheet-title">{t.title}</h2>
            <p className="sheet-meta">{t.hint}</p>
          </div>
          <ul className="qn-list">
            {list.slice(0, MOST).map((f) => (
              <li key={JSON.stringify(f)}>
                <span>{sentence(f)}</span>
                <button type="button" className="btn btn-sm" disabled={waits} onClick={() => void settle(f)}>
                  {answer(f)}
                </button>
              </li>
            ))}
          </ul>
          <p className="row-wrap">
            {list.length > MOST && <span>{t.more(list.length - MOST)}</span>}
            <button type="button" className="link" onClick={onCheck}>
              {t.all}
            </button>
          </p>
        </section>
      )}
      {out + none + mended > 0 && (
        <p className="row-wrap tm-muted" role="status">
          <span>{t.decided(out, none, mended)}</span>
          <button type="button" className="link" onClick={onCheck}>
            {t.change}
          </button>
        </p>
      )}
    </>
  );
};
