import React, { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CircleHelp, FileDown, Link2, Plus, Trash2, Unlink } from "lucide-react";
import { loadAiSettings, type AiSettingsValue } from "../ai";
import { api } from "../api/client";
import { ChapterBody } from "../components/ChapterBody";
import { ChapterNeeds } from "../components/ChapterNeeds";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { OldNumbers } from "../components/OldNumbers";
import { useI18n } from "../i18n";
import { chapterText, documentText } from "../i18n/chapter";
import { explainOutputError } from "../i18n/outputs";
import { useLook } from "../look";
import type { DatasetSummary } from "../types/dataAnalysis";
import { DESCRIBING, NEW_CHAPTER, decide, disagreements, isLinked, isPrivate, kindOf, mixesVersions, needsDirection, newLink, orderIn, parseHypotheses, resolve, suggest, tableKeys, withHypotheses, type Chapter, type Hypothesis, type HypothesisKind, type Linked, type LinkedResult } from "./chapter";
import { chapterReport, useChapterFile } from "./chapterFile";
import { detailsIn } from "./chapterTables";
import { describingLeft, yoursIn } from "./chapterNeeds";
import { useDataToday } from "./filesNow";
import { findingsOf, testName } from "./findings";
import { resultsForAi } from "./resultsForAi";
import { ReviewPanel } from "./ReviewPanel";
import { statesDirection } from "./statedDirection";
import { FileLanguagePicker, FilePreview, useItemsShown, useReport, useThesisNames } from "./thesisFiles";
import { itemsIn, sayIn, translated, type ThesisWords } from "./thesisWords";
import { titleOf } from "./outputExport";
import { isItemOutOfDate, type AnalysisItem, type OutputItem } from "./outputs";
import type { ChangeSession } from "./useMapChange";
import type { useOutputs } from "./useOutputs";
import "../styles/chapter.css";

const KINDS: HypothesisKind[] = ["research", "null", "question"];

/** One linked result: what the decision rests on, the direction, and the tables to show. */
const LinkEditor: React.FC<{
  linked: Linked;
  /** The text of a hypothesis that says something is there; null for a question or a null hypothesis, which have no direction. */
  text: string | null;
  /** What the numbers of this result lack by now. */
  old: React.ReactNode;
  /** Supporting tables stand at the end of the chapter. */
  appendix: boolean;
  onChange: (link: LinkedResult) => void;
  onRemove: () => void;
  onShow: () => void;
}> = ({ linked, text, old, appendix, onChange, onRemove, onShow }) => {
  const { link, item, all, chosen } = linked;
  const { locale } = useI18n();
  const t = chapterText[locale];
  const keys = useMemo(() => tableKeys(item.result), [item.result]);
  const offered = keys.filter((_, i) => !isPrivate(item.result, i));
  const atEnd = useMemo(() => (appendix ? detailsIn(item.result) : []), [appendix, item.result]);
  const tables = useReport(item.result)?.tables ?? [];
  const { words } = useThesisNames();
  // Read only: what is chosen here is kept by its key, which no language changes.
  const labels = useMemo(() => new Map(findingsOf(translated(item.result, sayIn(words, locale)), locale).map((f) => [f.key, f])), [item.result, words, locale]);
  const chosenKeys = chosen.map((f) => f.key);
  const directed = chosen.find((f) => f.directions);
  const directions = directed && (labels.get(directed.key) ?? directed).directions;
  const grouped = chosen.find((f) => f.groups);
  const groups = grouped && (labels.get(grouped.key) ?? grouped).groups?.all;
  const order = grouped ? orderIn(grouped, link.order) : null;
  const ask = text !== null && needsDirection(linked, text);
  /** A test of its own kind has no direction, so the person reads it from the table. */
  const judged = text !== null && !directions && !groups && chosen.length > 0 && statesDirection(text);
  const way = order || (link.expected === null && ask) ? "" : String(link.expected ?? 0);
  const setWay = (v: string) => onChange({ ...link, order: null, expected: v === "" ? null : (([1, -1, 0] as const).find((x) => String(x) === v) ?? null) });
  const toggle = (list: string[], key: string, on: boolean) => (on ? [...list, key] : list.filter((k) => k !== key));
  const [shown] = useItemsShown(useMemo(() => [item], [item]));
  const name = titleOf(shown, locale);
  return (
    <div className="ch-link stack" role="group" aria-label={name}>
      <div className="row-wrap">
        <button type="button" className="link" onClick={onShow}>
          <Mixed>{name}</Mixed>
        </button>
        <button type="button" className="btn btn-sm" onClick={onRemove} aria-label={`${t.unlink}: ${name}`}>
          <Unlink size={15} aria-hidden="true" />
          {t.unlink}
        </button>
      </div>
      {old}
      {all.length === 0 && <p className="sheet-meta">{t.noFinding}</p>}
      {all.length === 1 && (
        <p className="sheet-meta">
          <Mixed>{testName(item.result, locale)}</Mixed>: <Mixed>{all[0].stat}</Mixed>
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
                  <Mixed>{(labels.get(f.key) ?? f).label}</Mixed> <Mixed className="sheet-meta">{f.stat}</Mixed>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {ask && chosen.length > 0 && (
        <p className="callout callout-warn" role="status">
          {t.chooseDirection}
        </p>
      )}
      {(directions || judged) && (
        <label className="da-field">
          <span>{t.direction}</span>
          <select className="select" value={way} onChange={(e) => setWay(e.target.value)}>
            {way === "" && <option value="">{t.pickDirection}</option>}
            <option value="1">{directions ? directions[1] : t.sameWay}</option>
            <option value="-1">{directions ? directions[0] : t.otherWay}</option>
            <option value="0">{t.noDirection}</option>
          </select>
        </label>
      )}
      {text !== null && groups && !directions && (
        <div className="row-wrap">
          <label className="da-field">
            <span>{t.highest}</span>
            <select
              className="select"
              value={order?.higher ?? way}
              onChange={(e) => (groups.some((g) => g.key === e.target.value) ? onChange({ ...link, expected: null, order: { higher: e.target.value, lower: null } }) : setWay(e.target.value))}
            >
              {way === "" && !order && <option value="">{t.pickDirection}</option>}
              {groups.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.name}
                </option>
              ))}
              <option value="0">{t.noDirection}</option>
            </select>
          </label>
          {order && (
            <label className="da-field">
              <span>{t.higherThan}</span>
              <select className="select" value={order.lower ?? ""} onChange={(e) => onChange({ ...link, order: { ...order, lower: e.target.value || null } })}>
                <option value="">{t.allOthers}</option>
                {groups
                  .filter((g) => g.key !== order.higher)
                  .map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>
      )}
      <Disclosure title={t.tables} hint={`${offered.filter((k) => !link.skip.includes(k)).length} / ${offered.length}`}>
        <div className="ch-findings">
          {keys.map((key, i) => isPrivate(item.result, i) ? null : (
            <label key={key} className="da-check">
              <input type="checkbox" checked={!link.skip.includes(key)} onChange={(e) => onChange({ ...link, skip: toggle(link.skip, key, !e.target.checked) })} />
              <span>
                <Mixed>{tables[i]?.title}</Mixed>
                {atEnd[i] && <span className="sheet-meta"> ({t.atEnd})</span>}
              </span>
            </label>
          ))}
        </div>
      </Disclosure>
    </div>
  );
};

/** The card of a hypothesis, with the cursor where its interpretation goes. */
function goTo(id: string) {
  const card = document.getElementById(`hypothesis-${id}`);
  card?.scrollIntoView?.({ block: "start" });
  card?.querySelector<HTMLTextAreaElement>(".ch-comment")?.focus({ preventScroll: true });
}

export const ChapterView: React.FC<{
  outputs: ReturnType<typeof useOutputs>;
  data: DatasetSummary | null;
  /** What the chapter still needs is added on the map, which shows it first. */
  change: ChangeSession;
  busy: boolean;
  /** The hypothesis to open at. */
  at: string | null;
  onShown: () => void;
  onShowResult: (itemId: string) => void;
  onBack: () => void;
  /** Opens the questions that lead to an analysis. */
  onChooser: () => void;
  onMap: () => void;
  onData: () => void;
}> = ({ outputs, data, change: request, busy, at, onShown, onShowResult, onBack, onChooser, onMap, onData }) => {
  const { locale, dir } = useI18n();
  const t = chapterText[locale];
  const { items } = outputs;
  const shownItems = useItemsShown(items);
  const titleShown = (item: AnalysisItem) => titleOf(shownItems.find((i) => i.id === item.id) ?? item, locale);
  const chapter = outputs.chapter ?? NEW_CHAPTER;
  const { files, save, saving, saved, forget } = useChapterFile(chapter, items);
  const d = documentText(locale, chapter.feminine);
  const analyses = items.filter((i): i is AnalysisItem => i.kind === "analysis");
  const describing = analyses.filter((i) => DESCRIBING.includes(i.result.analysis) || chapter.before.some((l) => l.itemId === i.id));

  const [ai] = useState(loadAiSettings);
  const [typed, setTyped] = useState("");
  const [removed, setRemoved] = useState<{ hypothesis: Hypothesis; index: number } | null>(null);

  const change = (patch: Partial<Chapter>) => {
    forget();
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
    change(withHypotheses(chapter, found, items));
    setTyped("");
    setRemoved(null);
  };

  const count = { hypothesis: 0, question: 0 };
  const cards = chapter.hypotheses.map((h, index) => {
    const kind = h.kind === "question" ? "question" : "hypothesis";
    const linked = resolve(h.results, items, h.text, locale);
    return { h, index, name: d[kind](++count[kind]), linked, decision: decide(h.kind, linked, h.text) };
  });
  const open = cards.filter((c) => c.linked.length === 0).length;
  const { open: entry } = outputs.shelf;
  const today = useDataToday();
  const tested = open < cards.length;
  const found = useMemo(() => (data && tested ? describingLeft(chapter, items, data, entry) : null), [chapter, items, data, entry, tested]);
  const yours = useMemo(() => yoursIn(chapter, items, locale), [chapter, items, locale]);
  const old = cards.some((c) => c.linked.some((l) => isItemOutOfDate(l.item, data, today.files)));
  useEffect(() => {
    if (at === null) return;
    goTo(at);
    onShown();
  }, [at, onShown]);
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
          <article key={h.id} id={`hypothesis-${h.id}`} className="sheet stack" aria-label={name}>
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
                text={h.kind === "research" ? h.text : null}
                old={<OldNumbers item={one.item} data={data} />}
                appendix={chapter.appendix === true}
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
                    <button type="button" className="btn btn-sm" onClick={() => link(i.id)} aria-label={`${t.link}: ${titleShown(i)}`}>
                      <Link2 size={15} aria-hidden="true" />
                      {t.link}
                    </button>
                    <Mixed>{titleShown(i)}</Mixed>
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
                      {titleShown(i)}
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
                    <Mixed>{titleShown(i)}</Mixed>
                  </button>
                ))}
              </div>
            )}
            {h.kind !== "question" && (
              <p role="status" className="ch-decision">
                {linked.length === 0 ? t.noLink : `${d.decisionLabel}: ${d.decision(decision)}`}
              </p>
            )}
            {linked.length === 0 && suggested.length === 0 && (
              <p className="row-wrap">
                <button type="button" className="btn btn-sm" onClick={onChooser}>
                  <CircleHelp size={16} aria-hidden="true" />
                  {t.whichAnalysis}
                </button>
                <span className="sheet-meta">{t.whichHint}</span>
              </p>
            )}
            <label className="da-field">
              <span>{t.comment}</span>
              <textarea className="textarea ch-comment" rows={3} placeholder={t.commentHint} value={h.comment} onChange={(e) => edit(h.id, { comment: e.target.value })} />
            </label>
          </article>
        );
      })}

      {tested && (
        <ChapterNeeds
          found={found}
          old={old}
          yours={yours}
          nameOf={(h) => cards.find((c) => c.h.id === h.id)?.name ?? ""}
          busy={busy}
          onAdd={(list) => {
            request.complete(list);
            onMap();
          }}
          onChoose={(h) => {
            request.choose(h.id);
            onMap();
          }}
          onAsk={
            ai.on
              ? (text) => {
                  request.begin(text);
                  onMap();
                }
              : null
          }
          onReason={request.explain}
          onWrite={(h) => goTo(h.id)}
          onData={onData}
        />
      )}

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
                <Mixed>{titleShown(i)}</Mixed>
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
            <label className="da-field">
              <span>{t.details}</span>
              <select className="select" value={chapter.appendix ? "end" : "beside"} onChange={(e) => change({ appendix: e.target.value === "end" })}>
                <option value="end">{t.detailsPlaces.end}</option>
                <option value="beside">{t.detailsPlaces.beside}</option>
              </select>
              <span className="sheet-meta">{t.detailsHint}</span>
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
          <FileLanguagePicker />
          {api.isTauri() && (
            <div className="row-wrap">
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
            <FilePreview locale={files.shown}>
              <ChapterPreview chapter={chapter} items={items} words={files.words} />
            </FilePreview>
          </Disclosure>
        </section>
      )}

      {ai.on && analyses.length > 0 && <ChapterReview settings={ai} chapter={chapter} items={items} words={files.words} />}
    </div>
  );
};

/** The assistant reads what the preview shows, in the language of the screen. */
const ChapterReview: React.FC<{ settings: AiSettingsValue; chapter: Chapter; items: OutputItem[]; words: ThesisWords }> = ({ settings, chapter, items, words }) => {
  const { locale } = useI18n();
  const look = useLook();
  const report = useMemo(() => (chapter.hypotheses.length > 0 ? chapterReport(chapter, items, words, look, locale) : null), [chapter, items, words, look, locale]);
  const results = useMemo(() => {
    const own = items.filter((i) => isLinked(chapter, i.id));
    return resultsForAi(itemsIn(own.length > 0 ? own : items, words, locale), locale).map((r) => r.text);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- The numbers in it are written as the look says.
  }, [chapter, items, words, locale, look]);
  return <ReviewPanel key={locale} settings={settings} report={report} results={results} />;
};

const ChapterPreview: React.FC<{ chapter: Chapter; items: OutputItem[]; words: ThesisWords }> = ({ chapter, items, words }) => {
  const { locale } = useI18n();
  const look = useLook();
  return <ChapterBody report={useMemo(() => chapterReport(chapter, items, words, look, locale), [chapter, items, words, look, locale])} />;
};
