import React, { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import { Mixed } from "../components/Mixed";
import { PickList } from "../components/PickList";
import { WorkPanes } from "../components/WorkPanes";
import { useI18n } from "../i18n";
import { READY_TERMS, wordsText } from "../i18n/words";
import type { OutputItem } from "./outputs";
import { FileLanguagePicker, useThesisNames } from "./thesisFiles";
import { clashesIn, linesOf, missingIn, setName, setNames, type FoundName, type Locale, type NameGroup, type TermPair, type ThesisWords } from "./thesisWords";
import "../styles/words.css";

const GROUPS: NameGroup[] = ["columns", "titles", "hypotheses", "texts", "data"];
const LOCALES: Locale[] = ["ar", "en"];
type Part = NameGroup | "terms" | "unused";

/** The names of the thesis in both languages, and the words that its supervisor prefers. */
export const WordsView: React.FC<{ items: OutputItem[]; onBack: () => void }> = ({ items, onBack }) => {
  const { locale, dir } = useI18n();
  const t = wordsText[locale];
  const { words, setWords, found } = useThesisNames();
  const missing = { ar: missingIn(found, words, "ar"), en: missingIn(found, words, "en") };
  const isMissing = (f: FoundName) => missing.ar.includes(f) || missing.en.includes(f);
  /** What was open when the list was made shorter stays there while it is being translated. */
  const [only, setOnly] = useState<Set<string> | null>(null);
  const [pasted, setPasted] = useState<{ filled: number; left: number; before: ThesisWords } | null>(null);
  const known = new Map(words.names.map((n) => [n.name, n]));
  const names = new Set(found.map((f) => f.name));
  const unused = words.names.filter((n) => !names.has(n.name));
  const clashes = [...new Set(LOCALES.flatMap((l) => clashesIn(items, words, l)))];
  const has = ([from, to]: [string, string]) => words.terms.some((p) => p.from.trim() === from && p.to.trim() === to);
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;

  // The first group that still needs a translation, until the person picks one.
  const groups = GROUPS.filter((g) => found.some((f) => f.group === g));
  const parts: Part[] = [...groups, "terms", ...(unused.length > 0 ? (["unused"] as const) : [])];
  const [first] = useState<Part>(() => groups.find((g) => found.some((f) => f.group === g && isMissing(f))) ?? parts[0]);
  const [picked, setPicked] = useState<Part>(first);
  const top = useRef<HTMLElement | null>(null);
  const part = parts.includes(picked) ? picked : parts[0];

  const change = (next: ThesisWords) => {
    setPasted(null);
    setWords(next);
  };
  const setTerms = (terms: TermPair[]) => change({ ...words, terms });

  const table = (group: NameGroup) => {
    // The rest of the file is never counted as missing, so it stays whole.
    const rows = found.filter((f) => f.group === group && (group === "data" || !only || only.has(f.name)));
    const long = group === "texts";
    const cell = (f: FoundName, row: number, l: Locale) => {
      const props = {
        "aria-label": `${l === "ar" ? t.inArabic : t.inEnglish}: ${f.name}`,
        "data-cell": `${l}-${row}`,
        dir: l === "ar" ? "rtl" : "ltr",
        lang: l,
        value: known.get(f.name)?.[l] ?? "",
        // Its own language needs nothing: the name stands there already.
        placeholder: f.written === l ? f.name : "",
        onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => change(setName(words, f.name, l, long ? e.target.value : e.target.value.replace(/\s*\n\s*/g, " "))),
      };
      if (long) return <textarea rows={2} {...props} />;
      const move = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.currentTarget.closest("table")?.querySelector<HTMLElement>(`[data-cell="${l}-${row + (e.shiftKey ? -1 : 1)}"]`)?.focus();
      };
      const paste = (e: React.ClipboardEvent) => {
        const lines = linesOf(e.clipboardData.getData("text"));
        if (lines.length < 2) return;
        e.preventDefault();
        const under = rows.slice(row).map((r) => r.name);
        setWords(setNames(words, under, l, lines));
        setPasted({ filled: Math.min(under.length, lines.length), left: Math.max(0, lines.length - under.length), before: words });
      };
      return <textarea rows={1} {...props} onKeyDown={move} onPaste={paste} />;
    };
    return (
      rows.length > 0 && (
        <table className="data-table words-table">
          <caption className="sr-only">{t.groups[group]}</caption>
          <thead>
            <tr>
              <th scope="col">{t.original}</th>
              <th scope="col">{t.inArabic}</th>
              <th scope="col">{t.inEnglish}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f, row) => (
              <tr key={f.name}>
                <th scope="row">
                  <Mixed>{f.name}</Mixed>
                </th>
                {LOCALES.map((l) => (
                  <td key={l}>{cell(f, row, l)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )
    );
  };

  const untranslated = (fs: Record<Locale, FoundName[]>) => LOCALES.flatMap((l) => (fs[l].length > 0 ? [t.missing[l](fs[l].length)] : [])).join(locale === "ar" ? "، " : ", ");
  const pickOf = (group: NameGroup) => {
    if (group === "data") return { id: group, name: t.groups[group], state: t.count(found.filter((f) => f.group === group).length) };
    const says = untranslated({ ar: missing.ar.filter((f) => f.group === group), en: missing.en.filter((f) => f.group === group) });
    return { id: group, name: t.groups[group], state: says || t.translated, done: !says };
  };

  const setup = (
    <div className="cw-outline">
      <header>
        <button type="button" className="link th-back" onClick={onBack}>
          <Back size={15} aria-hidden="true" /> {t.back}
        </button>
        <h1 className="page-title">{t.title}</h1>
        <p className="sheet-meta">{t.subtitle}</p>
      </header>
      <div>
        <FileLanguagePicker here />
        <p className="sheet-meta">{words.language === "both" ? t.bothHint : t.languageHint}</p>
      </div>
      <PickList
        label={t.outline}
        current={part}
        onPick={(id) => {
          setPasted(null);
          setPicked(parts.find((p) => p === id) ?? part);
          top.current?.scrollIntoView?.({ block: "start" });
        }}
        groups={[
          { title: t.names, picks: groups.map(pickOf) },
          { picks: [{ id: "terms", name: t.terms, state: t.wordCount(words.terms.length) }, ...(unused.length > 0 ? [{ id: "unused", name: t.unused, state: t.count(unused.length) }] : [])] },
        ]}
      />
    </div>
  );

  return (
    <div className="stack stack-page an-page">
      <WorkPanes setupLabel={t.outline} setup={setup} strip={t.title} place="words">
        <section ref={top} className="words-part" aria-label={part === "terms" ? t.terms : part === "unused" ? t.unused : t.groups[part]}>
          {part === "terms" ? (
            <div className="stack">
              <div>
                <h2 className="sheet-title">{t.terms}</h2>
                <p className="sheet-meta">{t.termsHint}</p>
              </div>
              {words.terms.map((pair, i) => {
                const set = (patch: Partial<TermPair>) => setTerms(words.terms.map((p, j) => (j === i ? { ...p, ...patch } : p)));
                return (
                  <div key={i} className="words-term" role="group" aria-label={pair.from || t.add}>
                    <label className="field-over">
                      <span>{t.from}</span>
                      <input className="input" dir="auto" value={pair.from} onChange={(e) => set({ from: e.target.value })} />
                    </label>
                    <label className="field-over">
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
            </div>
          ) : part === "unused" ? (
            <div className="stack">
              <h2 className="sheet-title">{t.unused}</h2>
              <ul className="words-unused">
                {unused.map((n) => (
                  <li key={n.name}>
                    <Mixed>{[n.name, n.ar, n.en].filter(Boolean).join(" / ")}</Mixed>
                    <button type="button" className="btn btn-sm" aria-label={`${t.remove}: ${n.name}`} onClick={() => change({ ...words, names: words.names.filter((x) => x !== n) })}>
                      <Trash2 size={15} aria-hidden="true" />
                      {t.remove}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="stack">
              <div className="words-top">
                <h2 className="sheet-title">{t.groups[part]}</h2>
                {part !== "data" && (
                  <label className="da-check">
                    <input type="checkbox" checked={only !== null} onChange={(e) => setOnly(e.target.checked ? new Set(found.filter(isMissing).map((f) => f.name)) : null)} />
                    {t.onlyMissing}
                  </label>
                )}
              </div>
              <p className="sheet-meta">{t.namesHint}{part !== "texts" && ` ${t.typeHint}`}</p>
              {pasted && (
                <div className="callout row-wrap" role="status">
                  <span>{t.pasted(pasted.filled, pasted.left)}</span>
                  <button type="button" className="btn btn-sm" onClick={() => change(pasted.before)}>
                    {t.undo}
                  </button>
                </div>
              )}
              {clashes.length > 0 && <p className="callout callout-warn">{t.clash(clashes.map((c) => (locale === "ar" ? `«${c}»` : `“${c}”`)).join(locale === "ar" ? "، " : ", "))}</p>}
              {table(part) || <p role="status">{t.allDone}</p>}
            </div>
          )}
        </section>
      </WorkPanes>
    </div>
  );
};
