import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleHelp, CircleX, FileDown, History, Minus, Undo2 } from "lucide-react";
import { loadAiSettings } from "../ai";
import { api } from "../api/client";
import { ChapterNeeds, countNeeds } from "../components/ChapterNeeds";
import { Disclosure } from "../components/Disclosure";
import { LookFrame } from "../components/LookFrame";
import { MiniResult } from "../components/MiniResult";
import { InOrder, Mixed, PiecesInOrder } from "../components/Mixed";
import { NumberRoad, PressNumber } from "../components/NumberRoad";
import { PageHeader } from "../components/PageHeader";
import { QuestionTray } from "../components/QuestionTray";
import { RequestBar } from "../components/RequestBar";
import { OldMark, useBeside } from "../components/OldNumbers";
import { ReportTable } from "../components/ReportBody";
import { ReportFigures } from "../components/ReportFigures";
import { useI18n } from "../i18n";
import { assistantText } from "../i18n/assistant";
import { chapterText, documentText } from "../i18n/chapter";
import { chapterNeedsText } from "../i18n/chapterNeeds";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { explainOutputError } from "../i18n/outputs";
import { mapChangeText } from "../i18n/mapChange";
import { thesisMapText } from "../i18n/thesisMap";
import { setText, useLook } from "../look";
import type { DatasetSummary } from "../types/dataAnalysis";
import { decide, resolve, type Chapter, type Hypothesis } from "./chapter";
import { chapterReport, useChapterFile } from "./chapterFile";
import { entriesOf, placesOf, verdictOf } from "./chapterEntries";
import { describingLeft, yoursIn } from "./chapterNeeds";
import { unbroken } from "./findings";
import { useDataToday } from "./filesNow";
import { numberPlaces, piecesOf } from "./numberTrace";
import { sameHypothesis } from "./planText";
import type { TrayAt } from "./questionTray";
import { isItemOutOfDate, type AnalysisItem, type OutputItem } from "./outputs";
import { reportWith, itemsIn } from "./thesisWords";
import { useTerms } from "./thesisFiles";
import type { ThesisMap } from "./useThesisMap";
import { recordOfReturn } from "./ChangeView";
import { beforeLast } from "./mapChange";
import type { ChangeSession } from "./useMapChange";
import { SavedFiles } from "../components/SavedFiles";

/** The hypotheses with what the data say, beside the chapter that says it in sentences. */
export const MapResults: React.FC<{
  chapter: Chapter;
  items: OutputItem[];
  data: DatasetSummary | null;
  /** The working copy of the data that is open. */
  open: string | null;
  /** The map that ran last, for what did not work in it. */
  map: ThesisMap | null;
  change: ChangeSession;
  busy: boolean;
  onShowResult: (id: string) => void;
  onCode: (id: string) => void;
  /** The page of the chapter, at one hypothesis or at its top. */
  onChapter: (hypothesis?: string) => void;
  onData: () => void;
  onAgain: () => void;
  onAsk: (text: string) => void;
  /** How many questions were answered already. */
  answers: number;
  onAnswers: () => void;
  /** What the answer of a hypothesis rests on: kept by the app while the person is on another page. */
  tray?: TrayAt;
  onTray?: (tray: TrayAt) => void;
}> = ({ chapter, items, data, open, map, change, busy, onShowResult, onCode, onChapter, onData, onAgain, onAsk, answers, onAnswers, tray: kept, onTray }) => {
  const { locale } = useI18n();
  const t = thesisMapText[locale].results;
  const c = mapChangeText[locale];
  const look = useLook();
  const beside = useBeside(items);
  const { files, save, saving, saved } = useChapterFile(chapter, items);
  const today = useDataToday();
  const d = documentText(locale, chapter.feminine);

  const entries = useMemo(() => entriesOf(chapter, items, locale), [chapter, items, locale]);
  /** What the data said before the last change, where they say something else now. */
  const earlier = useMemo(() => {
    const was = beforeLast(chapter, items);
    const answers = new Map<string, string>();
    for (const h of was?.chapter.hypotheses ?? []) {
      const now = entries.find((e) => e.h.id === h.id);
      const linked = resolve(h.results, was!.items, h.text, locale, h.kind);
      if (!now || now.linked.length === 0 || linked.length === 0) continue;
      const before = verdictOf({ ...now, linked, decision: decide(h.kind, linked, h.text) }, chapter.feminine, locale).text;
      if (before && before !== verdictOf(now, chapter.feminine, locale).text) answers.set(h.id, before);
    }
    return answers;
  }, [chapter, items, entries, locale]);
  const later = new Set((chapter.changes ?? []).filter((c) => c.seen).flatMap((c) => c.added));
  const { latest } = change;
  const compared = latest ? entries.filter((e) => e.linked.length > 0 && !latest.added.includes(e.h.id)).length : 0;
  const tested = entries.filter((e) => e.linked.length > 0);
  const [own, setOwn] = useState<TrayAt>({ open: false, at: null });
  const [tray, setTray] = [kept ?? own, onTray ?? setOwn];
  // Someone who left with the tray open comes back to the same hypothesis, where the keyboard was.
  const [chosen, setChosen] = useState<string | null>(() => (tray.open && entries.some((e) => e.h.id === tray.at) ? tray.at : null));
  const list = useRef<HTMLUListElement>(null);
  const back = useRef(chosen !== null);
  useEffect(() => {
    if (!back.current) return;
    const button = list.current?.querySelector<HTMLElement>('button[aria-pressed="true"]');
    button?.focus();
    button?.scrollIntoView?.({ block: "nearest" });
  }, []);
  const at = Math.max(0, entries.findIndex((e) => e.h.id === (chosen ?? tested[0]?.h.id)));
  const entry = entries[at];

  const terms = useTerms(locale);
  const written = useMemo(() => chapterReport(chapter, items, files.words, look, locale, beside), [chapter, items, files.words, look, locale, beside]);
  const report = useMemo(() => reportWith(written, terms), [written, terms]);
  const place = placesOf(written.blocks ?? [], chapter.hypotheses.map((h) => h.id), d).find((p) => p.id === entry?.h.id);
  const blocks = place ? (report.blocks ?? []).slice(place.from + 1, place.to) : [];
  const shown = useMemo(() => itemsIn(items, files.words, locale), [items, files.words, locale]);
  const places = useMemo(() => {
    const own = entry?.linked.map((l) => l.item.id) ?? [];
    return numberPlaces(shown.filter((i): i is AnalysisItem => i.kind === "analysis" && own.includes(i.id)), locale);
  }, [entry, shown, locale]);
  // The list says the hypothesis itself, and the small print goes with the tables that it is about.
  const said = entry && d.says(entry.h.kind === "question" ? "question" : "hypothesis", entry.h.text.trim());
  const texts = blocks.flatMap((b) => (b.type === "text" && b.tone !== "note" && b.text !== said && b.text !== d.toWrite && b.text !== d.toTest && b.text !== d.lacks(entry.h.lacks ?? "") ? [{ ...b, pieces: piecesOf(setText(b.text), places) }] : []));
  const numbers = texts.flatMap((b) => b.pieces.filter((p) => p.place));
  const [picked, setPicked] = useState<{ of: string; block: number; piece: number } | null>(null);
  const road = useRef<HTMLDivElement>(null);
  const press = (block: number, piece: number) => {
    setPicked({ of: entry.h.id, block, piece });
    // Its road stands under the text, perhaps below the edge of the window.
    requestAnimationFrame(() => {
      road.current?.scrollIntoView?.({ block: "nearest" });
    });
  };
  const valid = picked && picked.of === entry?.h.id ? texts[picked.block]?.pieces[picked.piece] : undefined;
  // Before the first press, the number that the decision rests on shows what a press does.
  const now = valid?.place ? valid : (texts.find((b) => b.text.startsWith(d.result))?.pieces.find((p) => p.place) ?? numbers[0]);
  const source = now?.place && shown.find((i): i is AnalysisItem => i.kind === "analysis" && i.id === now.place!.itemId);
  const rest = blocks.filter((b) => b.type === "table" || b.type === "figure" || (b.type === "text" && b.tone === "note"));
  const pictures = rest.filter((b) => b.type !== "text").length;
  const found = useMemo(() => (data ? describingLeft(chapter, items, data, open) : null), [chapter, items, data, open]);
  const yours = useMemo(() => yoursIn(chapter, items, locale), [chapter, items, locale]);
  const needs = countNeeds(found ?? [], yours);
  const [asks] = useState(() => loadAiSettings().on);
  const stale = tested.some((e) => e.linked.some((l) => isItemOutOfDate(l.item, data, today.files)));

  const rowOf = (h: Hypothesis) => map?.rows.find((r) => sameHypothesis(r.text, h.text));
  const failedOf = (h: Hypothesis) => rowOf(h)?.steps.find((s) => s.state === "failed");
  const whyNot = (h: Hypothesis): string => {
    const [row, failed] = [rowOf(h), failedOf(h)];
    if (failed) return `${t.notTestedFailed} ${explainError(failed.error, locale)}`;
    const lacks = row?.lacks || h.lacks;
    return lacks ? t.notTestedLacks(lacks) : t.notTested;
  };

  return (
    <div className="stack stack-page tm-page">
      <PageHeader
        title={thesisMapText[locale].title}
        subtitle={
          <>
            {t.summary(tested.length, entries.length)}{" "}
            {needs > 0 && (
              <button type="button" className="link" onClick={() => document.getElementById("chapter-needs")?.scrollIntoView?.({ behavior: "smooth", block: "start" })}>
                {chapterNeedsText[locale].count(needs)}
              </button>
            )}
          </>
        }
        actions={api.isTauri() && (
          <button type="button" className="btn btn-large" onClick={() => save("docx")} disabled={saving}>
            <FileDown size={17} aria-hidden="true" />
            {saving ? chapterText[locale].saving : t.save}
          </button>
        )}
      />
      {saved &&
        ("files" in saved ? (
          <SavedFiles files={saved.files} />
        ) : (
          <p className="callout callout-err" role="alert">
            {explainOutputError(saved.error, locale)}
          </p>
        ))}
      {stale && <p className="callout callout-warn">{t.stale}</p>}
      {change.error !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(change.error, locale)}
        </p>
      )}
      {latest && (
        <section className="sheet ch-last" aria-label={c.last.title}>
          <History size={20} aria-hidden="true" />
          <div>
            <p className="tm-muted">{c.last.title}</p>
            {latest.request ? <p dir="auto">{latest.request}</p> : latest.described.length > 0 && <p>{c.last.described(latest.described.length)}</p>}
            <p className="tm-muted">
              {latest.people.before !== latest.people.after && c.last.people(latest.people.before, latest.people.after)} {compared > 0 && latest.again.length + latest.replaced.length > 0 && c.last.changed(earlier.size, compared)}
            </p>
            {!change.canGoBack && !change.going && data && <p className="tm-muted">{c.last.locked}</p>}
          </div>
          {(change.canGoBack || change.going) && (
            <button type="button" className="btn" disabled={change.going || busy} onClick={() => void change.goBack(recordOfReturn(latest.request, locale))}>
              <Undo2 size={15} aria-hidden="true" />
              {change.going ? c.last.going : c.last.back}
            </button>
          )}
        </section>
      )}

      <div className="tm-split">
        <ul ref={list} className="sheet tm-results" aria-label={t.list}>
          {entries.map((e, i) => {
            const verdict = e.linked.length > 0 ? verdictOf(e, chapter.feminine, locale) : null;
            const [first] = e.linked;
            const stat = e.linked.flatMap((l) => l.chosen)[0]?.stat;
            return (
              <li key={e.h.id}>
                <button type="button" aria-pressed={i === at} onClick={() => {
                  setChosen(e.h.id);
                  if (tray.open) setTray({ open: true, at: e.h.id });
                }}>
                  <span className="tm-hypothesis">
                    <Mixed>{e.h.text}</Mixed>
                    {e.linked.map((l) => (
                      <OldMark key={l.item.id} item={l.item} data={data} />
                    ))}
                    {later.has(e.h.id) && <small>{c.last.later}</small>}
                    {first && <small>{dataAnalysisText[locale].kinds[first.item.result.analysis as keyof (typeof dataAnalysisText)["ar"]["kinds"]]?.[0]}</small>}
                  </span>
                  {verdict ? (
                    <>
                      <MiniResult result={first.item.result} about={first.chosen.flatMap((f) => f.names)} />
                      <span className={verdict.yes ? "tm-verdict tm-yes" : "tm-verdict"}>
                        {verdict.text && (
                          <strong>
                            {verdict.yes ? <Check size={15} aria-hidden="true" /> : e.decision.kind === "unsettled" ? <CircleHelp size={15} aria-hidden="true" /> : <Minus size={15} aria-hidden="true" />} {verdict.text}
                          </strong>
                        )}
                        {earlier.has(e.h.id) && <small className="ch-was">{c.last.was(earlier.get(e.h.id)!)}</small>}
                        {stat && <small dir="ltr">{unbroken(stat)}</small>}
                      </span>
                    </>
                  ) : (
                    <span className="tm-state tm-muted tm-untested">
                      <CircleX size={15} aria-hidden="true" />
                      <span>
                        <InOrder>{whyNot(e.h)}</InOrder>
                      </span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        {entry && (
          <section className="sheet tm-chapter" aria-label={t.chapter(entry.name)}>
            <p className="tm-muted">{t.chapter(entry.name)}</p>
            <QuestionTray
              entry={entry}
              chapter={chapter}
              items={items}
              data={data}
              reason={whyNot(entry.h)}
              busy={busy || change.going}
              open={tray.open}
              onOpen={(to) => setTray({ open: to, at: entry.h.id })}
              onShowResult={onShowResult}
              onCode={onCode}
              onChapter={onChapter}
              onRun={(choices) => change.test(entry.h, choices)}
            />
            <div className="tm-text">
              {texts.map((block, b) => {
                // The sentence is ours: it goes the way of the page, also where it begins with a name that does not.
                const content = (
                  <bdi dir={locale === "ar" ? "rtl" : "ltr"}>
                    <PiecesInOrder of={block.pieces} whole={(p) => !!p.place}>
                      {(piece, text, p) =>
                        piece.place ? (
                          <PressNumber text={text} label={t.source(piece.text)} pressed={piece === now} onPress={() => press(b, p)} />
                        ) : (
                          text
                        )
                      }
                    </PiecesInOrder>
                  </bdi>
                );
                return (
                  <p key={b}>
                    {block.tone === "strong" ? <strong>{content}</strong> : content}
                  </p>
                );
              })}
              {entry.linked.length === 0 && (
                <p>
                  <InOrder>{whyNot(entry.h)}</InOrder>
                </p>
              )}
            </div>
            <div ref={road}>{now?.place && source && <NumberRoad number={now.text} place={now.place} about={entry} item={source} onTable={() => onShowResult(source.id)} onCode={() => onCode(source.id)} />}</div>
            {pictures > 0 && (
              <Disclosure title={t.tables} hint={String(pictures)}>
                <LookFrame>
                  {rest.map((b, i) => (b.type === "table" ? <ReportTable key={i} table={b} /> : b.type === "figure" ? <ReportFigures key={i} figures={[b.figure]} name={b.name} /> : b.type === "text" ? <p key={i} className="sheet-meta"><Mixed>{b.text}</Mixed></p> : null))}
                </LookFrame>
              </Disclosure>
            )}
            <button type="button" className="link" onClick={() => onChapter(entry.h.id)}>
              {t.interpret}
            </button>
          </section>
        )}
      </div>
      <ChapterNeeds
        id="chapter-needs"
        found={found}
        old={stale}
        yours={yours}
        nameOf={(h) => entries.find((e) => e.h.id === h.id)?.name ?? ""}
        busy={busy || change.going}
        onAdd={change.complete}
        onChoose={(h) => change.choose(h.id, failedOf(h)?.choices)}
        onAsk={asks ? change.begin : null}
        onReason={change.explain}
        onWrite={(h) => onChapter(h.id)}
        onNotNeeded={change.notNeeded}
        onData={onData}
      />
      <div className="row-wrap">
        <button type="button" className="btn" onClick={() => onChapter()}>
          {t.whole}
        </button>
        <button type="button" className="btn" onClick={onAgain}>
          {t.again}
        </button>
        {answers > 0 && (
          <button type="button" className="link" onClick={onAnswers}>
            {assistantText[locale].ask.earlier(answers)}
          </button>
        )}
      </div>
      <div className="rq-foot">
        <RequestBar onAsk={onAsk} />
      </div>
    </div>
  );
};
