import React, { useMemo, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, FileDown, Link2, Plus, Trash2, Unlink } from "lucide-react";
import { api, pickSaveFileDialog } from "../api/client";
import { ChapterBody } from "../components/ChapterBody";
import { Disclosure } from "../components/Disclosure";
import { useI18n } from "../i18n";
import { chapterText, documentText } from "../i18n/chapter";
import { explainOutputError } from "../i18n/outputs";
import { useLook } from "../look";
import type { DatasetSummary } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, decide, disagreements, isPrivate, kindOf, mixesVersions, parseHypotheses, resolve, suggest, tableKeys, type Chapter, type Hypothesis, type HypothesisKind, type Linked, type LinkedResult } from "./chapter";
import { buildChapter } from "./chapterReport";
import { testName } from "./findings";
import { saveReports } from "./saveReports";
import { titleOf } from "./outputExport";
import { isItemOutOfDate, type AnalysisItem } from "./outputs";
import type { useOutputs } from "./useOutputs";
import "../styles/chapter.css";

const KINDS: HypothesisKind[] = ["research", "null", "question"];
const newLink = (itemId: string): LinkedResult => ({ itemId, findings: null, expected: null, skip: [] });
/** Results that describe the data and test nothing. */
const DESCRIBING = ["descriptives", "item_table", "reliability"];

/** One linked result: what the decision rests on, the direction, and the tables to show. */
const LinkEditor: React.FC<{
  linked: Linked;
  stale: boolean;
  onChange: (link: LinkedResult) => void;
  onRemove: () => void;
  onShow: () => void;
}> = ({ linked: { link, item, all, chosen }, stale, onChange, onRemove, onShow }) => {
  const { locale } = useI18n();
  const t = chapterText[locale];
  const keys = useMemo(() => tableKeys(item.result), [item.result]);
  const offered = keys.filter((_, i) => !isPrivate(item.result, i));
  const tables = useMemo(() => buildReport(item.result, locale).tables, [item.result, locale]);
  const chosenKeys = chosen.map((f) => f.key);
  const directions = chosen.find((f) => f.directions)?.directions;
  const toggle = (list: string[], key: string, on: boolean) => (on ? [...list, key] : list.filter((k) => k !== key));
  const name = titleOf(item, locale);
  return (
    <div className="ch-link stack" role="group" aria-label={name}>
      <div className="row-wrap">
        <button type="button" className="link" onClick={onShow}>
          <bdi>{name}</bdi>
        </button>
        <button type="button" className="btn btn-sm" onClick={onRemove} aria-label={`${t.unlink}: ${name}`}>
          <Unlink size={15} aria-hidden="true" />
          {t.unlink}
        </button>
      </div>
      {stale && <p className="callout callout-warn">{t.outOfDate}</p>}
      {all.length === 0 && <p className="sheet-meta">{t.noFinding}</p>}
      {all.length === 1 && (
        <p className="sheet-meta">
          <bdi>{testName(item.result, locale)}</bdi>: <bdi>{all[0].stat}</bdi>
        </p>
      )}
      {all.length > 1 && (
        <fieldset className="da-field">
          <legend>{t.decidedBy}</legend>
          <div className="ch-findings">
            {all.map((f) => (
              <label key={f.key} className="da-check">
                <input
                  type="checkbox"
                  checked={chosenKeys.includes(f.key)}
                  onChange={(e) => onChange({ ...link, findings: all.filter((x) => toggle(chosenKeys, f.key, e.target.checked).includes(x.key)).map((x) => x.key) })}
                />
                <span>
                  <bdi>{f.label}</bdi> <bdi className="sheet-meta">{f.stat}</bdi>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {directions && (
        <label className="da-field">
          <span>{t.direction}</span>
          <select className="select" value={link.expected ?? 0} onChange={(e) => onChange({ ...link, expected: ([1, -1] as const).find((v) => v === Number(e.target.value)) ?? null })}>
            <option value={0}>{t.noDirection}</option>
            <option value={1}>{directions[1]}</option>
            <option value={-1}>{directions[0]}</option>
          </select>
        </label>
      )}
      <Disclosure title={t.tables} hint={`${offered.filter((k) => !link.skip.includes(k)).length} / ${offered.length}`}>
        <div className="ch-findings">
          {keys.map((key, i) => isPrivate(item.result, i) ? null : (
            <label key={key} className="da-check">
              <input type="checkbox" checked={!link.skip.includes(key)} onChange={(e) => onChange({ ...link, skip: toggle(link.skip, key, !e.target.checked) })} />
              <bdi>{tables[i]?.title}</bdi>
            </label>
          ))}
        </div>
      </Disclosure>
    </div>
  );
};

export const ChapterView: React.FC<{
  outputs: ReturnType<typeof useOutputs>;
  data: DatasetSummary | null;
  onShowResult: (itemId: string) => void;
  onBack: () => void;
}> = ({ outputs, data, onShowResult, onBack }) => {
  const { locale, dir } = useI18n();
  const t = chapterText[locale];
  const look = useLook();
  const { items } = outputs;
  const chapter = outputs.chapter ?? NEW_CHAPTER;
  const d = documentText(locale, chapter.feminine);
  const analyses = items.filter((i): i is AnalysisItem => i.kind === "analysis");
  const describing = analyses.filter((i) => DESCRIBING.includes(i.result.analysis) || chapter.before.some((l) => l.itemId === i.id));

  const [typed, setTyped] = useState("");
  const [removed, setRemoved] = useState<{ hypothesis: Hypothesis; index: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ file: string } | { error: unknown } | null>(null);

  const change = (patch: Partial<Chapter>) => {
    setSaved(null);
    outputs.setChapter({ ...chapter, ...patch });
  };
  const setHypotheses = (hypotheses: Hypothesis[]) => change({ hypotheses });
  const edit = (id: string, patch: Partial<Hypothesis>) => setHypotheses(chapter.hypotheses.map((h) => (h.id === id ? { ...h, ...patch } : h)));
  const swap = (from: number, to: number) => {
    const next = [...chapter.hypotheses];
    [next[from], next[to]] = [next[to], next[from]];
    setHypotheses(next);
  };
  const add = () => {
    const found = parseHypotheses(typed);
    if (found.length === 0) return;
    // The description of the sample belongs in every such chapter, so it is offered ticked the first time.
    const first = chapter.hypotheses.length === 0 && chapter.before.length === 0 ? describing.map((i) => newLink(i.id)) : chapter.before;
    change({ before: first, hypotheses: [...chapter.hypotheses, ...found.map((h) => ({ id: crypto.randomUUID(), ...h, results: [], comment: "" }))] });
    setTyped("");
    setRemoved(null);
  };

  const save = async (kind: "docx" | "pdf") => {
    const title = chapter.title.trim() || d.title;
    const dest = await pickSaveFileDialog(t.save, `${title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || d.title}.${kind}`, kind);
    if (!dest) return;
    setSaving(true);
    try {
      await saveReports(dest, [buildChapter(chapter, items, look, locale)], look);
      setSaved({ file: dest.split(/[\\/]/).pop() ?? dest });
    } catch (error) {
      setSaved({ error });
    } finally {
      setSaving(false);
    }
  };

  const count = { hypothesis: 0, question: 0 };
  const cards = chapter.hypotheses.map((h, index) => {
    const kind = h.kind === "question" ? "question" : "hypothesis";
    const linked = resolve(h.results, items, h.text, locale);
    return { h, index, name: d[kind](++count[kind]), linked, decision: decide(h.kind, linked) };
  });
  const open = cards.filter((c) => c.linked.length === 0).length;
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;

  return (
    <div className="stack stack-page ch-page">
      <div className="page-header">
        <div>
          <button type="button" className="link th-back" onClick={onBack}>
            <Back size={15} aria-hidden="true" /> {t.back}
          </button>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>

      {analyses.length === 0 && <p className="callout callout-warn">{t.noResults}</p>}
      {mixesVersions(chapter, items) && <p className="callout callout-warn">{t.mixed}</p>}

      <section className="sheet stack">
        <label className="da-field">
          <span className="sheet-title">{t.addTitle}</span>
          <span className="sheet-meta">{t.addHint}</span>
          <textarea className="textarea" rows={3} placeholder={t.addPlaceholder} value={typed} onChange={(e) => setTyped(e.target.value)} />
        </label>
        <div>
          <button type="button" className={cards.length === 0 ? "btn btn-primary" : "btn"} onClick={add} disabled={!typed.trim()}>
            <Plus size={15} aria-hidden="true" />
            {t.add}
          </button>
        </div>
      </section>

      {removed && (
        <div className="callout row-wrap" role="status">
          <span>{t.removed}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setHypotheses([...chapter.hypotheses.slice(0, removed.index), removed.hypothesis, ...chapter.hypotheses.slice(removed.index)]);
              setRemoved(null);
            }}
          >
            {t.undo}
          </button>
        </div>
      )}

      {cards.map(({ h, index, name, linked, decision }) => {
        const free = analyses.filter((i) => !h.results.some((l) => l.itemId === i.id));
        const suggested = linked.length === 0 ? suggest(h.text, h.results, items) : [];
        const others = disagreements(linked, items, locale);
        const link = (id: string) => id && edit(h.id, { results: [...h.results, newLink(id)] });
        const isGone = (l: LinkedResult) => !items.some((i) => i.id === l.itemId);
        return (
          <article key={h.id} className="sheet stack" aria-label={name}>
            <div className="out-head">
              <h2 className="sheet-title ch-name">{name}</h2>
              <button type="button" className="btn btn-sm" aria-label={t.up} title={t.up} onClick={() => swap(index, index - 1)} disabled={index === 0}>
                <ArrowUp size={16} aria-hidden="true" />
              </button>
              <button type="button" className="btn btn-sm" aria-label={t.down} title={t.down} onClick={() => swap(index, index + 1)} disabled={index === cards.length - 1}>
                <ArrowDown size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setRemoved({ hypothesis: h, index });
                  setHypotheses(chapter.hypotheses.filter((x) => x.id !== h.id));
                }}
              >
                <Trash2 size={15} aria-hidden="true" />
                {t.remove}
              </button>
            </div>
            <textarea
              className="textarea"
              rows={2}
              aria-label={t.hypothesisText}
              value={h.text}
              onChange={(e) => edit(h.id, { text: e.target.value, ...(h.kind === kindOf(h.text) ? { kind: kindOf(e.target.value) } : {}) })}
            />
            <label className="da-field">
              <span>{t.kind}</span>
              <select className="select" value={h.kind} onChange={(e) => edit(h.id, { kind: KINDS.find((k) => k === e.target.value) ?? "research" })}>
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t.kinds[k]}
                  </option>
                ))}
              </select>
            </label>

            {linked.map((one) => (
              <LinkEditor
                key={one.item.id}
                linked={one}
                stale={isItemOutOfDate(one.item, data)}
                onShow={() => onShowResult(one.item.id)}
                onRemove={() => edit(h.id, { results: h.results.filter((l) => l !== one.link) })}
                onChange={(next) => edit(h.id, { results: h.results.map((l) => (l === one.link ? next : l)) })}
              />
            ))}
            {h.results.some(isGone) && (
              <div className="callout callout-warn row-wrap">
                <span>{t.gone}</span>
                <button type="button" className="btn btn-sm" onClick={() => edit(h.id, { results: h.results.filter((l) => !isGone(l)) })}>
                  {t.forget}
                </button>
              </div>
            )}
            {suggested.length > 0 && (
              <div className="stack ch-suggest">
                <p className="sheet-meta">{t.suggested}</p>
                {suggested.map((i) => (
                  <div key={i.id} className="row-wrap">
                    <button type="button" className="btn btn-sm" onClick={() => link(i.id)} aria-label={`${t.link}: ${titleOf(i, locale)}`}>
                      <Link2 size={15} aria-hidden="true" />
                      {t.link}
                    </button>
                    <bdi>{titleOf(i, locale)}</bdi>
                  </div>
                ))}
              </div>
            )}
            {free.length > 0 && (
              <label className="da-field">
                <span>{t.linkOther}</span>
                <select className="select" value="" onChange={(e) => link(e.target.value)}>
                  <option value="">{t.choose}</option>
                  {free.map((i) => (
                    <option key={i.id} value={i.id}>
                      {titleOf(i, locale)}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {others.length > 0 && (
              <div className="callout callout-warn">
                <p>{t.disagree}</p>
                {others.map((i) => (
                  <button key={i.id} type="button" className="link" onClick={() => onShowResult(i.id)}>
                    <bdi>{titleOf(i, locale)}</bdi>
                  </button>
                ))}
              </div>
            )}
            {h.kind !== "question" && (
              <p role="status" className="ch-decision">
                {linked.length === 0 ? t.noLink : `${d.decisionLabel}: ${d.decision(decision)}`}
              </p>
            )}
            <label className="da-field">
              <span>{t.comment}</span>
              <textarea className="textarea" rows={3} placeholder={t.commentHint} value={h.comment} onChange={(e) => edit(h.id, { comment: e.target.value })} />
            </label>
          </article>
        );
      })}

      {cards.length > 0 && describing.length > 0 && (
        <fieldset className="sheet stack ch-before">
          <legend className="sr-only">{t.before}</legend>
          <div>
            <h2 className="sheet-title">{t.before}</h2>
            <p className="sheet-meta">{t.beforeHint}</p>
          </div>
          {describing.map((i) => {
            const link = chapter.before.find((l) => l.itemId === i.id);
            return (
              <label key={i.id} className="da-check">
                <input
                  type="checkbox"
                  checked={link !== undefined}
                  onChange={(e) => change({ before: e.target.checked ? describing.flatMap((x) => chapter.before.find((l) => l.itemId === x.id) ?? (x.id === i.id ? newLink(x.id) : [])) : chapter.before.filter((l) => l !== link) })}
                />
                <bdi>{titleOf(i, locale)}</bdi>
              </label>
            );
          })}
        </fieldset>
      )}

      {cards.length > 0 && (
        <section className="sheet stack">
          <h2 className="sheet-title">{t.setup}</h2>
          <div className="ch-setup">
            <label className="da-field">
              <span>{t.chapterTitle}</span>
              <input className="input" value={chapter.title} placeholder={d.title} onChange={(e) => change({ title: e.target.value })} />
            </label>
            <label className="da-field">
              <span>{t.chapterNumber}</span>
              <input className="input ch-number" value={chapter.number} maxLength={6} onChange={(e) => change({ number: e.target.value })} />
              <span className="sheet-meta">{t.numberHint}</span>
            </label>
            {locale === "ar" && (
              <label className="da-field">
                <span>{t.word}</span>
                <select className="select" value={chapter.feminine ? "feminine" : "masculine"} onChange={(e) => change({ feminine: e.target.value === "feminine" })}>
                  <option value="masculine">{t.words.masculine}</option>
                  <option value="feminine">{t.words.feminine}</option>
                </select>
              </label>
            )}
          </div>
          {open > 0 && <p className="sheet-meta">{t.untested(open)}</p>}
          {api.isTauri() && (
            <div>
              <button type="button" className="btn btn-primary" onClick={() => save("docx")} disabled={saving}>
                <FileDown size={15} aria-hidden="true" />
                {saving ? t.saving : t.save}
              </button>
              <button type="button" className="btn" onClick={() => save("pdf")} disabled={saving}>
                <FileDown size={16} aria-hidden="true" />
                PDF
              </button>
            </div>
          )}
          {saved && ("file" in saved ? (
            <p role="status">
              {t.saved(saved.file)} <span className="sheet-meta">{t.inWord}</span>
            </p>
          ) : (
            <p className="callout callout-err" role="alert">{explainOutputError(saved.error, locale)}</p>
          ))}
          <Disclosure title={t.preview}>
            <ChapterPreview chapter={chapter} items={items} />
          </Disclosure>
        </section>
      )}
    </div>
  );
};

const ChapterPreview: React.FC<{ chapter: Chapter; items: ReturnType<typeof useOutputs>["items"] }> = ({ chapter, items }) => {
  const { locale } = useI18n();
  const look = useLook();
  return <ChapterBody report={useMemo(() => buildChapter(chapter, items, look, locale), [chapter, items, look, locale])} />;
};
