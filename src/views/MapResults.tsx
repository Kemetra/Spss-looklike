import React, { useMemo, useRef, useState } from "react";
import { Check, FileDown, History, Minus, Undo2 } from "lucide-react";
import { loadAiSettings } from "../ai";
import { api } from "../api/client";
import { ChapterNeeds, countNeeds } from "../components/ChapterNeeds";
import { Disclosure } from "../components/Disclosure";
import { LookFrame } from "../components/LookFrame";
import { MiniResult } from "../components/MiniResult";
import { RequestBar } from "../components/RequestBar";
import { ReportTable } from "../components/ReportBody";
import { ReportFigures } from "../components/ReportFigures";
import { useI18n } from "../i18n";
import { chapterText, documentText } from "../i18n/chapter";
import { chapterNeedsText } from "../i18n/chapterNeeds";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { explainOutputError } from "../i18n/outputs";
import { mapChangeText } from "../i18n/mapChange";
import { thesisMapText } from "../i18n/thesisMap";
import { useLook } from "../look";
import type { DatasetSummary, ReportBlock } from "../types/dataAnalysis";
import { decide, resolve, type Chapter, type Decision, type Hypothesis, type Linked } from "./chapter";
import { chapterReport, useChapterFile } from "./chapterFile";
import { describingLeft, yoursIn } from "./chapterNeeds";
import { testName } from "./findings";
import { useDataToday } from "./filesNow";
import { numberPlaces, piecesOf, type NumberPlace } from "./numberTrace";
import { sameHypothesis } from "./planText";
import { isItemOutOfDate, type AnalysisItem, type OutputItem } from "./outputs";
import { reportWith, itemsIn } from "./thesisWords";
import { useTerms } from "./thesisFiles";
import type { ThesisMap } from "./useThesisMap";
import { recordOfReturn } from "./ChangeView";
import { beforeLast } from "./mapChange";
import type { ChangeSession } from "./useMapChange";

type Locale = "ar" | "en";
interface Entry {
  h: Hypothesis;
  name: string;
  linked: Linked[];
  decision: Decision;
}

/** The part of the chapter about one hypothesis. Each has one heading of the third level, after the heading of them all and before `end`, the heading of the tables at the end. */
function blocksOf(all: ReportBlock[], end: string, count: number, at: number): ReportBlock[] {
  const stop = all.findIndex((b) => b.type === "heading" && b.level === 2 && b.text === end);
  const blocks = stop < 0 ? all : all.slice(0, stop);
  const heads = blocks.flatMap((b, i) => (b.type === "heading" && b.level === 3 ? [i] : []));
  // The headings of the results before the hypotheses come first.
  const from = heads[heads.length - count + at];
  if (from === undefined) return [];
  const next = blocks.findIndex((b, i) => i > from && b.type === "heading");
  return blocks.slice(from + 1, next < 0 ? undefined : next);
}

/** What the data say, in two or three words. */
function verdictOf({ decision, linked }: Entry, feminine: boolean, locale: Locale): { yes: boolean; text: string } {
  const t = thesisMapText[locale].results;
  const yes = decision.kind === "supported" || decision.kind === "partly" || decision.kind === "rejected" || decision.kind === "partly_rejected";
  const found = linked.flatMap((l) => (l.item.result.analysis === "correlation" ? l.chosen : []));
  if (decision.kind === "supported" && found.length === 1) return { yes, text: found[0].sign < 0 ? t.negative : t.positive };
  if (decision.kind === "supported") return { yes, text: t.supported };
  return { yes, text: documentText(locale, feminine).short(decision) };
}

/** A statistic breaks between its parts, not inside one. */
const unbroken = (stat: string) => stat.replace(/ ([=<>≤≥]) /g, "\u00a0$1\u00a0").replace(/\((\d+), /g, "($1,\u00a0");

/** A number in a sentence. It is no button element, because the browser would take that out of the direction of its sentence. */
const PressNumber: React.FC<{ text: string; label: string; pressed: boolean; onPress: () => void }> = ({ text, label, pressed, onPress }) => (
  <span
    role="button"
    tabIndex={0}
    className="tm-press"
    aria-pressed={pressed}
    aria-label={label}
    onClick={onPress}
    onKeyDown={(e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      onPress();
    }}
  >
    {text}
  </span>
);

/** The road of one number: the hypothesis, the data, the analysis and the table. */
const Trace: React.FC<{ number: string; place: NumberPlace; entry: Entry; item: AnalysisItem; onTable: () => void; onCode: () => void }> = ({ number, place, entry, item, onTable, onCode }) => {
  const { locale } = useI18n();
  const t = thesisMapText[locale].results;
  const { result } = item;
  const { scores, reversed } = result.preparation;
  const axes = scores.filter((s) => !s.total);
  const model = result.model ? [result.model.focal, ...result.model.mediators, result.model.moderator ?? ""] : [];
  const names = new Set([result.outcome ?? "", result.group ?? "", result.second ?? "", ...model, ...result.tables.filter((x) => ["correlation_pairs", "coefficients"].includes(x.id)).flatMap((x) => x.rows.filter((r) => r.label.key !== "constant").flatMap((r) => r.label.names))].filter(Boolean));
  const drawn = result.notes.find((n) => n.code === "boot_samples")?.detail;
  const samples = drawn?.names[0] || drawn?.key || "";
  const steps: { what: React.ReactNode; more: React.ReactNode }[] = [
    { what: entry.name, more: entry.h.source ? <bdi>{t.fromPlan(entry.h.source.file, entry.h.source.section)}</bdi> : t.typed },
    { what: t.data(axes.length, axes.reduce((n, s) => n + s.items, 0), names.size), more: t.turned(reversed.length) },
    { what: t.inR(testName(result, locale) ?? dataAnalysisText[locale].kinds[result.analysis as keyof (typeof dataAnalysisText)["ar"]["kinds"]]?.[0] ?? ""), more: t.people(result.rowsUsed, samples) },
    {
      what: <bdi>{place.table}</bdi>,
      more: (
        <>
          <bdi>{t.place(place.row, place.column)}</bdi>
          <span className="row-wrap">
            <button type="button" className="link" onClick={onTable}>
              {t.openTable}
            </button>
            <button type="button" className="link" onClick={onCode}>
              {t.code}
            </button>
          </span>
        </>
      ),
    },
  ];
  return (
    <section className="tm-trace" aria-live="polite" aria-label={t.where(number)}>
      <h3>{t.where(`\u2066${number}\u2069`)}</h3>
      <ol>
        {steps.map(({ what, more }, i) => (
          <li key={i}>
            <span className="tm-number" aria-hidden="true">
              {i + 1}
            </span>
            <div>
              {what}
              {more && <div className="tm-muted">{more}</div>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
};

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
}> = ({ chapter, items, data, open, map, change, busy, onShowResult, onCode, onChapter, onData, onAgain }) => {
  const { locale } = useI18n();
  const t = thesisMapText[locale].results;
  const c = mapChangeText[locale];
  const look = useLook();
  const { files, save, saving, saved } = useChapterFile(chapter, items);
  const today = useDataToday();
  const d = documentText(locale, chapter.feminine);

  const entries = useMemo(() => {
    const count = { hypothesis: 0, question: 0 };
    return chapter.hypotheses.map((h): Entry => {
      const kind = h.kind === "question" ? "question" : "hypothesis";
      const linked = resolve(h.results, items, h.text, locale);
      return { h, name: d[kind](++count[kind]), linked, decision: decide(h.kind, linked, h.text) };
    });
    // The names follow from the language and the word of the chapter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter, items, locale]);
  /** What the data said before the last change, where they say something else now. */
  const earlier = useMemo(() => {
    const was = beforeLast(chapter, items);
    const answers = new Map<string, string>();
    for (const h of was?.chapter.hypotheses ?? []) {
      const now = entries.find((e) => e.h.id === h.id);
      const linked = resolve(h.results, was!.items, h.text, locale);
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
  const [chosen, setChosen] = useState<string | null>(null);
  const at = Math.max(0, entries.findIndex((e) => e.h.id === (chosen ?? tested[0]?.h.id)));
  const entry = entries[at];

  const terms = useTerms(locale);
  const report = useMemo(() => reportWith(chapterReport(chapter, items, files.words, look, locale), terms), [chapter, items, files.words, look, locale, terms]);
  const blocks = blocksOf(report.blocks ?? [], d.details, entries.length, at);
  const shown = useMemo(() => itemsIn(items, files.words, locale), [items, files.words, locale]);
  const places = useMemo(() => {
    const own = entry?.linked.map((l) => l.item.id) ?? [];
    return numberPlaces(shown.filter((i): i is AnalysisItem => i.kind === "analysis" && own.includes(i.id)), locale);
  }, [entry, shown, locale]);
  // The list says the hypothesis itself, and the small print goes with the tables that it is about.
  const said = entry && d.says(entry.h.kind === "question" ? "question" : "hypothesis", entry.h.text.trim());
  const texts = blocks.flatMap((b) => (b.type === "text" && b.tone !== "note" && b.text !== said && b.text !== d.toWrite && b.text !== d.toTest ? [{ ...b, pieces: piecesOf(b.text, places) }] : []));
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

  const whyNot = (h: Hypothesis): React.ReactNode => {
    const row = map?.rows.find((r) => sameHypothesis(r.text, h.text));
    const failed = row?.steps.find((s) => s.state === "failed");
    if (failed) return `${t.notTestedFailed} ${explainError(failed.error, locale)}`;
    const lacks = row?.lacks || h.lacks;
    return lacks ? t.notTestedLacks(lacks) : t.notTested;
  };

  return (
    <div className="stack stack-page tm-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{thesisMapText[locale].title}</h1>
          <p className="page-subtitle">
            {t.summary(new Set(tested.flatMap((e) => e.linked.map((l) => l.item.id))).size)}{" "}
            {needs > 0 && (
              <button type="button" className="link" onClick={() => document.getElementById("chapter-needs")?.scrollIntoView?.({ behavior: "smooth", block: "start" })}>
                {chapterNeedsText[locale].count(needs)}
              </button>
            )}
          </p>
        </div>
        {api.isTauri() && (
          <button type="button" className="btn btn-large" onClick={() => save("docx")} disabled={saving}>
            <FileDown size={17} aria-hidden="true" />
            {saving ? chapterText[locale].saving : t.save}
          </button>
        )}
      </div>
      {saved &&
        ("file" in saved ? (
          <p role="status">{chapterText[locale].saved(saved.file)}</p>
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
        <ul className="sheet tm-results" aria-label={t.list}>
          {entries.map((e, i) => {
            const verdict = e.linked.length > 0 ? verdictOf(e, chapter.feminine, locale) : null;
            const [first] = e.linked;
            const stat = e.linked.flatMap((l) => l.chosen)[0]?.stat;
            return (
              <li key={e.h.id}>
                <button type="button" aria-pressed={i === at} onClick={() => setChosen(e.h.id)}>
                  <span className="tm-hypothesis">
                    <bdi>{e.h.text}</bdi>
                    {later.has(e.h.id) && <small>{c.last.later}</small>}
                    {first && <small>{dataAnalysisText[locale].kinds[first.item.result.analysis as keyof (typeof dataAnalysisText)["ar"]["kinds"]]?.[0]}</small>}
                  </span>
                  {verdict ? (
                    <>
                      <MiniResult result={first.item.result} />
                      <span className={verdict.yes ? "tm-verdict tm-yes" : "tm-verdict"}>
                        {verdict.text && (
                          <strong>
                            {verdict.yes ? <Check size={15} aria-hidden="true" /> : <Minus size={15} aria-hidden="true" />} {verdict.text}
                          </strong>
                        )}
                        {earlier.has(e.h.id) && <small className="ch-was">{c.last.was(earlier.get(e.h.id)!)}</small>}
                        {stat && <small dir="ltr">{unbroken(stat)}</small>}
                      </span>
                    </>
                  ) : (
                    <span className="tm-muted tm-untested">{whyNot(e.h)}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        {entry && (
          <section className="sheet tm-chapter" aria-label={t.chapter(entry.name)}>
            <p className="tm-muted">{t.chapter(entry.name)}</p>
            <div className="tm-text">
              {texts.map((block, b) => {
                // The sentence is ours: it goes the way of the page, also where it begins with a name that does not.
                const content = (
                  <bdi dir={locale === "ar" ? "rtl" : "ltr"}>
                    {block.pieces.map((piece, p) =>
                      piece.place ? (
                        <PressNumber key={p} text={piece.text} label={t.source(piece.text)} pressed={piece === now} onPress={() => press(b, p)} />
                      ) : (
                        // A statistic does not break before its number.
                        <React.Fragment key={p}>{piece.text.replace(/ ([=<>≤≥]) $/, "\u00a0$1\u00a0")}</React.Fragment>
                      ),
                    )}
                  </bdi>
                );
                return (
                  <p key={b}>
                    {block.tone === "strong" ? <strong>{content}</strong> : content}
                  </p>
                );
              })}
              {entry.linked.length === 0 && <p>{whyNot(entry.h)}</p>}
            </div>
            <div ref={road}>{now?.place && source && <Trace number={now.text} place={now.place} entry={entry} item={source} onTable={() => onShowResult(source.id)} onCode={() => onCode(source.id)} />}</div>
            {pictures > 0 && (
              <Disclosure title={t.tables} hint={String(pictures)}>
                <LookFrame>
                  {rest.map((b, i) => (b.type === "table" ? <ReportTable key={i} table={b} /> : b.type === "figure" ? <ReportFigures key={i} figures={[b.figure]} name={b.name} /> : b.type === "text" ? <p key={i} className="sheet-meta"><bdi>{b.text}</bdi></p> : null))}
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
        onChoose={(h) => change.choose(h.id)}
        onAsk={asks ? change.begin : null}
        onReason={change.explain}
        onWrite={(h) => onChapter(h.id)}
        onData={onData}
      />
      <div className="row-wrap">
        <button type="button" className="btn" onClick={() => onChapter()}>
          {t.whole}
        </button>
        <button type="button" className="btn" onClick={onAgain}>
          {t.again}
        </button>
      </div>
      <div className="rq-foot">
        <RequestBar onAsk={change.begin} />
      </div>
    </div>
  );
};
