import React, { useState } from "react";
import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { READY_TERMS, wordsText } from "../i18n/words";
import type { OutputItem } from "./outputs";
import { FileLanguagePicker, useThesisNames } from "./thesisFiles";
import { clashesIn, missingIn, setName, type FoundName, type Locale, type NameGroup, type TermPair } from "./thesisWords";
import "../styles/words.css";

const GROUPS: NameGroup[] = ["columns", "titles", "hypotheses", "texts"];
const LOCALES: Locale[] = ["ar", "en"];

/** The names of the thesis in both languages, and the words that its supervisor prefers. */
export const WordsView: React.FC<{ items: OutputItem[]; onBack: () => void }> = ({ items, onBack }) => {
  const { locale, dir } = useI18n();
  const t = wordsText[locale];
  const { words, setWords, found } = useThesisNames();
  const missing = { ar: missingIn(found, words, "ar"), en: missingIn(found, words, "en") };
  const isMissing = (f: FoundName) => missing.ar.includes(f) || missing.en.includes(f);
  /** What was open when the list was made shorter stays there while it is being translated. */
  const [only, setOnly] = useState<Set<string> | null>(null);
  const shown = only ? found.filter((f) => only.has(f.name)) : found;
  const known = new Map(words.names.map((n) => [n.name, n]));
  const names = new Set(found.map((f) => f.name));
  const unused = words.names.filter((n) => !names.has(n.name));
  const clashes = [...new Set(LOCALES.flatMap((l) => clashesIn(items, words, l)))];
  const setTerms = (terms: TermPair[]) => setWords({ ...words, terms });
  const has = ([from, to]: [string, string]) => words.terms.some((p) => p.from.trim() === from && p.to.trim() === to);
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;

  const field = (f: FoundName, l: Locale) => {
    const props = {
      "aria-label": `${l === "ar" ? t.inArabic : t.inEnglish}: ${f.name}`,
      dir: l === "ar" ? "rtl" : "ltr",
      lang: l,
      value: known.get(f.name)?.[l] ?? "",
      // Its own language needs nothing: the name stands there already.
      placeholder: f.written === l ? f.name : "",
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setWords(setName(words, f.name, l, e.target.value)),
    };
    return f.group === "columns" || f.group === "titles" || f.group === "data" ? <input className="input" {...props} /> : <textarea className="textarea" rows={2} {...props} />;
  };

  const table = (group: NameGroup) => {
    // The rest of the file is never counted as missing, so it stays whole.
    const rows = (group === "data" ? found : shown).filter((f) => f.group === group);
    return (
      rows.length > 0 && (
        <table key={group} className="data-table words-table">
          <caption>{t.groups[group]}</caption>
          <thead>
            <tr>
              <th scope="col">{t.original}</th>
              <th scope="col">{t.inArabic}</th>
              <th scope="col">{t.inEnglish}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f.name}>
                <th scope="row">
                  <Mixed>{f.name}</Mixed>
                </th>
                {LOCALES.map((l) => (
                  <td key={l}>{field(f, l)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )
    );
  };

  return (
    <div className="stack stack-page">
      <div className="page-header">
        <div>
          <button type="button" className="link th-back" onClick={onBack}>
            <Back size={15} aria-hidden="true" /> {t.back}
          </button>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>

      <section className="sheet stack">
        <FileLanguagePicker here />
        <p className="sheet-meta">{words.language === "both" ? t.bothHint : t.languageHint}</p>
      </section>

      <section className="sheet stack" aria-label={t.names}>
        <div>
          <h2 className="sheet-title">{t.names}</h2>
          <p className="sheet-meta">{found.length === 0 ? t.noNames : t.namesHint}</p>
        </div>
        {found.length > 0 && (
          <div className="row-wrap">
            <label className="da-check">
              <input type="checkbox" checked={only !== null} onChange={(e) => setOnly(e.target.checked ? new Set(found.filter(isMissing).map((f) => f.name)) : null)} />
              {t.onlyMissing}
            </label>
            <span className="sheet-meta" role="status">
              {missing.ar.length + missing.en.length === 0
                ? t.allDone
                : LOCALES.flatMap((l) => (missing[l].length > 0 ? [t.missing[l](missing[l].length)] : [])).join(locale === "ar" ? "، " : ", ")}
            </span>
          </div>
        )}
        {clashes.length > 0 && <p className="callout callout-warn">{t.clash(clashes.map((c) => (locale === "ar" ? `«${c}»` : `“${c}”`)).join(locale === "ar" ? "، " : ", "))}</p>}
        {GROUPS.map(table)}
        {found.some((f) => f.group === "data") && (
          <Disclosure title={t.groups.data}>{table("data")}</Disclosure>
        )}
        {unused.length > 0 && (
          <Disclosure title={`${t.unused} (${unused.length})`}>
            <ul className="words-unused">
              {unused.map((n) => (
                <li key={n.name}>
                  <Mixed>{[n.name, n.ar, n.en].filter(Boolean).join(" / ")}</Mixed>
                  <button type="button" className="btn btn-sm" aria-label={`${t.remove}: ${n.name}`} onClick={() => setWords({ ...words, names: words.names.filter((x) => x !== n) })}>
                    <Trash2 size={15} aria-hidden="true" />
                    {t.remove}
                  </button>
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
      </section>

      <section className="sheet stack" aria-label={t.terms}>
        <div>
          <h2 className="sheet-title">{t.terms}</h2>
          <p className="sheet-meta">{t.termsHint}</p>
        </div>
        {words.terms.map((pair, i) => {
          const set = (patch: Partial<TermPair>) => setTerms(words.terms.map((p, j) => (j === i ? { ...p, ...patch } : p)));
          return (
            <div key={i} className="words-term" role="group" aria-label={pair.from || t.add}>
              <label className="da-field">
                <span>{t.from}</span>
                <input className="input" dir="auto" value={pair.from} onChange={(e) => set({ from: e.target.value })} />
              </label>
              <label className="da-field">
                <span>{t.to}</span>
                <input className="input" dir="auto" value={pair.to} onChange={(e) => set({ to: e.target.value })} />
              </label>
              <button type="button" className="btn btn-sm" aria-label={`${t.remove}: ${pair.from}`} onClick={() => setTerms(words.terms.filter((_, j) => j !== i))}>
                <Trash2 size={15} aria-hidden="true" />
                {t.remove}
              </button>
            </div>
          );
        })}
        <div className="row-wrap">
          <button type="button" className="btn" onClick={() => setTerms([...words.terms, { from: "", to: "" }])}>
            <Plus size={15} aria-hidden="true" />
            {t.add}
          </button>
        </div>
        <div className="row-wrap" role="group" aria-label={t.ready}>
          <span className="sheet-meta">{t.ready}</span>
          {LOCALES.flatMap((l) => READY_TERMS[l]).map((pairs) => (
            <button
              key={pairs[0].join()}
              type="button"
              className="btn btn-sm"
              disabled={pairs.every(has)}
              // A word can have one other word only, so a new choice takes the place of the earlier one.
              onClick={() => setTerms([...words.terms.filter((p) => !pairs.some(([from]) => p.from.trim() === from)), ...pairs.map(([from, to]) => ({ from, to }))])}
            >
              <Mixed>{pairs[0][0]}</Mixed>
              {" ← "}
              <Mixed>{pairs[0][1]}</Mixed>
            </button>
          ))}
        </div>
        {words.terms.length > 0 && <p className="sheet-meta">{t.termsCheck}</p>}
      </section>
    </div>
  );
};
