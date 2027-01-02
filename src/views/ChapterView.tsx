import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleHelp, Link2, Minus, Plus } from "lucide-react";
import { loadAiSettings, type AiSettingsValue } from "../ai";
import { ChapterNeeds, countNeeds } from "../components/ChapterNeeds";
import { ChapterPart, partId } from "../components/ChapterPart";
import { Mixed } from "../components/Mixed";
import { OldMark, useBeside, useStale } from "../components/OldNumbers";
import { PageHeader } from "../components/PageHeader";
import { WorkPanes } from "../components/WorkPanes";
import { useI18n } from "../i18n";
import { assistantText } from "../i18n/assistant";
import { chapterText, documentText } from "../i18n/chapter";
import { chapterNeedsText } from "../i18n/chapterNeeds";
import { useLook } from "../look";
import type { DatasetSummary } from "../types/dataAnalysis";
import { DESCRIBING, NEW_CHAPTER, isLinked, linkTo, mixesVersions, newLink, parseHypotheses, suggest, withHypotheses, type Chapter, type Hypothesis } from "./chapter";
import { BEFORE, entriesOf, isYes, type ChapterEntry } from "./chapterEntries";
import { chapterForAi, useChapterFile } from "./chapterFile";
import { describingLeft, yoursIn } from "./chapterNeeds";
import { ChapterPaper } from "./ChapterPaper";
import { HypothesisEditor } from "./HypothesisEditor";
import { askedBy, fitOf, isKept, onlyFitting } from "./hypothesisFit";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { resultsForAi } from "./resultsForAi";
import { ReviewPanel } from "./ReviewPanel";
import { useItemsShown } from "./thesisFiles";
import { lastPlace } from "./lastPlace";
import { itemsIn, type ThesisWords } from "./thesisWords";
import type { ChangeSession } from "./useMapChange";
import type { useOutputs } from "./useOutputs";
import "../styles/blocks.css";
import "../styles/chapter.css";

/** The first hypothesis that waits for the person: one without a result, or one whose direction is not said. */
const firstToDo = (entries: ChapterEntry[]) => (entries.find((e) => e.linked.length === 0) ?? entries.find((e) => e.decision.open) ?? entries.find((e) => e.decision.kind === "undecided"))?.h.id ?? null;

/** Hypotheses without a result, each with the one saved result that has its columns. Where several fit, the person chooses. */
const readyIn = (entries: ChapterEntry[], items: OutputItem[], data: DatasetSummary | null) =>
  entries.flatMap(({ h, name }) => {
    if (h.results.length > 0) return [];
    const fits = suggest(h.text, h.results, items, 3, (all) => onlyFitting(all, data && askedBy(data, h), data));
    return fits.length === 1 ? [{ h, name, item: fits[0] }] : [];
  });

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
  onRows: () => void;
}> = ({ outputs, data, change: request, busy, at, onShown, onShowResult, onBack, onChooser, onMap, onData, onRows }) => {
  const { locale } = useI18n();
  const t = chapterText[locale];
  const { items } = outputs;
  const shownItems = useItemsShown(items);
  const titleShown = (item: AnalysisItem) => titleOf(shownItems.find((i) => i.id === item.id) ?? item, locale);
  const chapter = outputs.chapter ?? NEW_CHAPTER;
  const file = useChapterFile(chapter, items);
  const d = documentText(locale, chapter.feminine);
  const analyses = items.filter((i): i is AnalysisItem => i.kind === "analysis");
  const describing = analyses.filter((i) => DESCRIBING.includes(i.result.analysis) || chapter.before.some((l) => l.itemId === i.id));
  const entries = useMemo(() => entriesOf(chapter, items, locale), [chapter, items, locale]);
  /** What the words of each hypothesis ask for, and how its results fit that. */
  const asked = useMemo(() => new Map(entries.map(({ h, linked }) => {
    const steps = data && askedBy(data, h);
    return [h.id, { steps, fit: fitOf(steps, linked, data) }];
  })), [entries, data]);
  const nameOf = (id: string) => entries.find((e) => e.h.id === id)?.name ?? "";

  const [ai] = useState(loadAiSettings);
  const [typed, setTyped] = useState("");
  const [removed, setRemoved] = useState<{ hypothesis: Hypothesis; index: number } | null>(null);

  const ready = useMemo(() => readyIn(entries, items, data), [entries, items, data]);
  /** The ones that the person took the tick from. */
  const [without, setWithout] = useState<string[]>([]);
  const offered = ready.length > 1;
  const taken = ready.filter((r) => !without.includes(r.h.id));

  const [part, setOpenPart] = useState<string | null>(() => {
    if (at !== null || offered) return at;
    return entries.find((e) => e.h.id === lastPlace.part)?.h.id ?? firstToDo(entries);
  });
  const setPart = useCallback((id: string | null) => {
    lastPlace.part = id;
    setOpenPart(id);
  }, []);
  /** What to bring into sight once this part stands open: the part itself, the place to write in it, and its place on the page of the chapter. */
  const goal = useRef<{ id: string; write?: boolean; page?: boolean; keys?: boolean } | null>(null);
  const [, look] = useState(0);
  /** `keys`: the keyboard goes along, for someone who comes from the page beside it. */
  const open = (id: string | null, to: { write?: boolean; page?: boolean; keys?: boolean } = { page: true }) => {
    goal.current = id === null ? null : { id, ...to };
    setPart(id);
    // The part can stand open already, out of sight.
    look((n) => n + 1);
  };
  useEffect(() => {
    if (at === null) return;
    goal.current = { id: at, write: true, page: true };
    setPart(at);
    onShown();
  }, [at, onShown, setPart]);
  useEffect(() => {
    const to = goal.current;
    const box = to && to.id === part && document.getElementById(partId(part));
    if (!box) return;
    goal.current = null;
    const pane = box.closest(".pane-setup");
    const above = pane !== null && box.getBoundingClientRect().top < pane.getBoundingClientRect().top;
    box.scrollIntoView?.({ block: above || to.write ? "start" : "nearest" });
    if (to.write) box.querySelector<HTMLElement>(".ch-asked select, .ch-null button, .ch-comment")?.focus({ preventScroll: true });
    if (to.keys) box.querySelector<HTMLElement>("h2 button")?.focus({ preventScroll: true });
    // Under one another, the page would take the part out of sight.
    if (to.page && !box.closest("[data-stacked]")) document.querySelector(`.cw-paper [data-part="${CSS.escape(part)}"]`)?.scrollIntoView?.({ block: "start" });
  });

  const change = (patch: Partial<Chapter>) => {
    file.forget();
    outputs.setChapter({ ...chapter, ...patch });
  };
  const setHypotheses = (hypotheses: Hypothesis[]) => change({ hypotheses });
  const edit = (id: string, patch: Partial<Hypothesis>) => setHypotheses(chapter.hypotheses.map((h) => (h.id === id ? { ...h, ...patch } : h)));
  const swap = (from: number, to: number) => {
    const next = [...chapter.hypotheses];
    [next[from], next[to]] = [next[to], next[from]];
    setHypotheses(next);
    if (part !== null) goal.current = { id: part, page: true };
  };
  const add = () => {
    const found = parseHypotheses(typed);
    if (found.length === 0) return;
    const next = withHypotheses(chapter, found, items);
    change(next);
    setTyped("");
    setRemoved(null);
    const all = entriesOf(next, items, locale);
    // Several with a result of their own are linked together, above the list.
    open(readyIn(all, items, data).length > 1 ? null : (all[chapter.hypotheses.length]?.h.id ?? null));
  };
  const linkAll = () => {
    const next = { ...chapter, hypotheses: chapter.hypotheses.map((h) => ({ ...h, results: [...h.results, ...taken.filter((r) => r.h.id === h.id).map((r) => linkTo(r.item.id, items, h.text))] })) };
    change(next);
    setPart(firstToDo(entriesOf(next, items, locale)));
  };

  const tested = entries.filter((e) => e.linked.length > 0).length;
  const { open: entry } = outputs.shelf;
  const found = useMemo(() => (data && tested > 0 ? describingLeft(chapter, items, data, entry) : null), [chapter, items, data, entry, tested]);
  const yours = useMemo(() => yoursIn(chapter, items, locale), [chapter, items, locale]);
  const stale = useStale(items, data);
  const old = entries.some((e) => e.linked.some((l) => stale.has(l.item.id)));
  const needs = countNeeds(found ?? [], yours);

  const markOf = (e: ChapterEntry) => {
    // The words of the decision are those of the page beside it.
    const text = d.short(e.decision) || (e.linked.length === 0 ? t.noAnswer : "");
    return (
      <>
        {e.linked.map((l) => (
          <OldMark key={l.item.id} item={l.item} data={data} />
        ))}
        {e.linked.length > 0 && asked.get(e.h.id)?.fit && !isKept(e.h) && (
          <span>
            <CircleHelp size={14} aria-hidden="true" />
            {t.checkIt}
          </span>
        )}
        {text && (
          <span className={isYes(e.decision) ? "cw-yes" : undefined}>
            {e.linked.length > 0 && (isYes(e.decision) ? <Check size={14} aria-hidden="true" /> : e.decision.kind === "unsettled" ? <CircleHelp size={14} aria-hidden="true" /> : <Minus size={14} aria-hidden="true" />)}
            {text}
          </span>
        )}
      </>
    );
  };
  const undo = removed && (
    <div className="cw-undo" role="status" key="undo">
      <span>{t.removed}</span>
      <button
        type="button"
        className="link"
        onClick={() => {
          setHypotheses([...chapter.hypotheses.slice(0, removed.index), removed.hypothesis, ...chapter.hypotheses.slice(removed.index)]);
          setRemoved(null);
          open(removed.hypothesis.id);
        }}
      >
        {t.undo}
      </button>
    </div>
  );
  const adding = (
    <>
      <label className="da-field">
        <span className={entries.length === 0 ? "sheet-title" : undefined}>{t.addTitle}</span>
        <span className="sheet-meta">{t.addHint}</span>
        <textarea className="textarea" rows={entries.length === 0 ? 6 : 4} dir={typed ? "auto" : undefined} placeholder={t.addPlaceholder} value={typed} onChange={(e) => setTyped(e.target.value)} />
      </label>
      <div>
        <button type="button" className={entries.length === 0 ? "btn btn-primary" : "btn"} onClick={add} disabled={!typed.trim()}>
          <Plus size={15} aria-hidden="true" />
          {t.add}
        </button>
      </div>
    </>
  );

  const setup = (
    <div className="cw-outline">
      <PageHeader title={t.title} subtitle={entries.length === 0 ? t.subtitle : t.progress(tested, entries.length)} back={{ label: t.back, onClick: onBack }} />
      {analyses.length === 0 && <p className="callout callout-warn">{t.noResults}</p>}
      {mixesVersions(chapter, items) && <p className="callout callout-warn">{t.mixed}</p>}
      {entries.length === 0 && (
        <>
          {undo}
          <div className="cw-first stack">{adding}</div>
        </>
      )}

      {offered && (
        <fieldset className="cw-ready stack">
          <legend>{t.ready}</legend>
          <p className="sheet-meta">{t.readyHint}</p>
          {ready.map(({ h, name, item }) => (
            <label key={h.id} className="da-check">
              <input type="checkbox" checked={!without.includes(h.id)} onChange={(e) => setWithout(e.target.checked ? without.filter((id) => id !== h.id) : [...without, h.id])} />
              <span>
                <strong>{name}</strong> <Mixed>{titleShown(item)}</Mixed>
              </span>
            </label>
          ))}
          <div>
            <button type="button" className="btn btn-sm btn-primary" disabled={taken.length === 0} onClick={linkAll}>
              <Link2 size={15} aria-hidden="true" />
              {t.linkAll(taken.length)}
            </button>
          </div>
        </fieldset>
      )}

      {entries.length > 0 && (
        <div className="cw-parts">
          {describing.length > 0 && (
            <ChapterPart id={BEFORE} open={part} onOpen={open} name={t.before} mark={t.results(chapter.before.filter((l) => describing.some((i) => i.id === l.itemId)).length)}>
              <fieldset className="stack ch-before">
                <legend className="sr-only">{t.before}</legend>
                <p className="sheet-meta">{t.beforeHint}</p>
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
            </ChapterPart>
          )}
          {entries.map((e, index) => {
            const { h, name } = e;
            const next = entries[index + 1];
            return (
              <React.Fragment key={h.id}>
                {removed?.index === index && undo}
                <ChapterPart id={h.id} own open={part} onOpen={open} name={name} about={h.text} mark={markOf(e)}>
                  <HypothesisEditor
                    entry={e}
                    chapter={chapter}
                    items={items}
                    data={data}
                    titleShown={titleShown}
                    onEdit={(patch) => edit(h.id, patch)}
                    onUp={index > 0 ? () => swap(index, index - 1) : null}
                    onDown={next ? () => swap(index, index + 1) : null}
                    onRemove={() => {
                      setRemoved({ hypothesis: h, index });
                      setPart(null);
                      setHypotheses(chapter.hypotheses.filter((x) => x.id !== h.id));
                    }}
                    onShowResult={onShowResult}
                    onChooser={onChooser}
                    asked={asked.get(e.h.id) ?? null}
                    onRun={(choices) => {
                      request.test(e.h, choices);
                      onMap();
                    }}
                    busy={busy}
                    next={next ? { name: next.name, onOpen: () => open(next.h.id) } : null}
                  />
                </ChapterPart>
              </React.Fragment>
            );
          })}
          {removed && removed.index >= entries.length && undo}
          <ChapterPart id="add" open={part} onOpen={(id) => open(id, {})} name={t.addMore}>
            {adding}
          </ChapterPart>
        </div>
      )}

      {entries.length > 0 && (
        <div className="cw-parts">
          {tested > 0 && (
            <ChapterPart id="needs" open={part} onOpen={(id) => open(id, {})} name={chapterNeedsText[locale].title} mark={needs > 0 ? String(needs) : <Check size={15} aria-hidden="true" />}>
              <ChapterNeeds
                bare
                found={found}
                old={old}
                yours={yours}
                nameOf={(h) => nameOf(h.id)}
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
                onWrite={(h) => open(h.id, { write: true, page: true })}
                onNotNeeded={request.notNeeded}
                onData={onData}
                onRows={onRows}
              />
            </ChapterPart>
          )}
          <ChapterPart id="setup" open={part} onOpen={(id) => open(id, {})} name={t.setup}>
            <label className="da-field">
              <span>{t.chapterTitle}</span>
              <input className="input" dir={chapter.title ? "auto" : undefined} value={chapter.title} placeholder={d.title} onChange={(e) => change({ title: e.target.value })} />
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
          </ChapterPart>
          {ai.on && analyses.length > 0 && (
            <ChapterPart id="review" open={part} onOpen={(id) => open(id, {})} name={assistantText[locale].review.title}>
              <ChapterReview settings={ai} chapter={chapter} items={items} words={file.files.words} />
            </ChapterPart>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="stack stack-page an-page ch-page">
      <WorkPanes setupLabel={t.outline} setup={setup} strip={t.outline} place="chapter" alone={entries.length === 0}>
        {entries.length > 0 && <ChapterPaper later={offered} chapter={chapter} items={items} file={file} part={part} nameOf={nameOf} onPart={(id) => open(id, { keys: true })} />}
      </WorkPanes>
    </div>
  );
};

/** The assistant reads what the page shows, in the language of the screen. */
const ChapterReview: React.FC<{ settings: AiSettingsValue; chapter: Chapter; items: OutputItem[]; words: ThesisWords }> = ({ settings, chapter, items, words }) => {
  const { locale } = useI18n();
  const look = useLook();
  const beside = useBeside(items);
  const report = useMemo(() => (chapter.hypotheses.length > 0 ? chapterForAi(chapter, items, words, look, locale, beside) : null), [chapter, items, words, look, locale, beside]);
  const results = useMemo(() => {
    const own = items.filter((i) => isLinked(chapter, i.id));
    return resultsForAi(itemsIn(own.length > 0 ? own : items, words, locale), locale, words.names);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- The numbers in it are written as the look says.
  }, [chapter, items, words, locale, look]);
  const [texts, sources] = useMemo(() => [results.map((r) => r.text), results.map((r) => r.item)], [results]);
  return <ReviewPanel key={locale} settings={settings} report={report} results={texts} sources={sources} bare />;
};
