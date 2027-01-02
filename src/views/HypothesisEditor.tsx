import React from "react";
import { ArrowDown, ArrowUp, Check, CircleHelp, Link2, Play, Trash2 } from "lucide-react";
import { LinkEditor } from "../components/LinkEditor";
import { PlainDecision } from "../components/PlainDecision";
import { Mixed, NameOption } from "../components/Mixed";
import { OldNumbers } from "../components/OldNumbers";
import { useI18n } from "../i18n";
import { chapterText, documentText } from "../i18n/chapter";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { quoted } from "../i18n/mends";
import type { DatasetSummary } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";
import { isOpen, disagreements, kindOf, linkTo, suggest, type Chapter, type Hypothesis, type HypothesisKind, type LinkedResult } from "./chapter";
import { disagreeing, leftOutLine, limitsOf, plannedFor, rereadOf } from "./chapterCautions";
import { decisionWithReasons, reasonsOf } from "./chapterReasons";
import type { ChapterEntry } from "./chapterEntries";
import { isKept, onlyFitting, type AskedStep, type Fit } from "./hypothesisFit";
import { asksForNull } from "./hypothesisWords";
import type { AnalysisItem, OutputItem } from "./outputs";
import { columnsOf } from "./PlanPanel";

const KINDS: HypothesisKind[] = ["research", "null", "question"];

/** One hypothesis of the chapter: its words, the results that answer it, and what the person says of them. */
export const HypothesisEditor: React.FC<{
  entry: ChapterEntry;
  chapter: Chapter;
  items: OutputItem[];
  data: DatasetSummary | null;
  /** The title of a result in the language of the screen. */
  titleShown: (item: AnalysisItem) => string;
  onEdit: (patch: Partial<Hypothesis>) => void;
  /** null: it is the first or the last already. */
  onUp: (() => void) | null;
  onDown: (() => void) | null;
  onRemove: () => void;
  onShowResult: (itemId: string) => void;
  onChooser: () => void;
  /** What the words ask for, and what the results leave of it. */
  asked: { steps: AskedStep[] | null; fit: Fit | null } | null;
  /** Shows these analyses, to be approved. */
  onRun: (choices: Choices[]) => void;
  busy: boolean;
  /** The hypothesis after it. */
  next: { name: string; onOpen: () => void } | null;
}> = ({ entry: { h, linked, decision }, chapter, items, data, titleShown, onEdit, onUp, onDown, onRemove, onShowResult, onChooser, asked, onRun, busy, next }) => {
  const { locale } = useI18n();
  const t = chapterText[locale];
  const d = documentText(locale, chapter.feminine);
  const free = items.filter((i): i is AnalysisItem => i.kind === "analysis" && !h.results.some((l) => l.itemId === i.id));
  const suggested = linked.length === 0 ? suggest(h.text, h.results, items, 3, (all) => onlyFitting(all, asked?.steps ?? null, data)) : [];
  const others = disagreements(linked, items, locale);
  const own = disagreeing(linked, d, locale);
  const planned = [...new Set(linked.map((l) => plannedFor(chapter, l.item, locale)).filter(Boolean))];
  const limits = [...new Set(linked.filter((l) => l.chosen.length > 0).flatMap((l) => limitsOf(l.item.result, locale)))];
  const narrowed = h.kind === "question" ? "" : leftOutLine(linked, h.text, d, locale);
  const again = rereadOf(h, chapter, items, locale);
  const fit = asked?.fit && (linked.length === 0 || !isKept(h)) ? asked.fit : null;
  const now = () => new Date().toISOString();
  const link = (id: string) => id && onEdit({ results: [...h.results, linkTo(id, items, h.text)] });
  const isGone = (l: LinkedResult) => !items.some((i) => i.id === l.itemId);
  return (
    <>
      <textarea
        className="textarea"
        rows={2}
        dir="auto"
        aria-label={t.hypothesisText}
        value={h.text}
        onChange={(e) => onEdit({ text: e.target.value, kept: undefined, ...(h.kind === kindOf(h.text) ? { kind: kindOf(e.target.value) } : {}) })}
      />
      <label className="da-field">
        <span>{t.kind}</span>
        <select className="select" value={h.kind} onChange={(e) => onEdit({ kind: KINDS.find((k) => k === e.target.value) ?? "research" })}>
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
          open={h.kind !== "question" && isOpen(one)}
          old={<OldNumbers item={one.item} data={data} />}
          appendix={chapter.appendix === true}
          onShow={() => onShowResult(one.item.id)}
          onRemove={() => onEdit({ results: h.results.filter((l) => l !== one.link) })}
          onChange={(to) => onEdit({ results: h.results.map((l) => (l === one.link ? to : l)) })}
        />
      ))}
      {h.results.some(isGone) && (
        <div className="callout callout-warn row-wrap">
          <span>{t.gone}</span>
          <button type="button" className="btn btn-sm" onClick={() => onEdit({ results: h.results.filter((l) => !isGone(l)) })}>
            {t.forget}
          </button>
        </div>
      )}
      {fit && data && (
        <div className={linked.length > 0 ? "callout callout-warn ch-fit" : "callout ch-fit"} role="group" aria-label={linked.length > 0 ? t.checkIt : t.asksFor}>
          {fit.strays.length > 0 && (
            <>
              <p>{t.stray}</p>
              <ul>
                {fit.strays.map((i) => (
                  <li key={i.id}>
                    <Mixed>{titleShown(i)}</Mixed>
                  </li>
                ))}
              </ul>
            </>
          )}
          {fit.open.length > 0 && (
            <>
              <p>{linked.length > 0 ? t.asksMore : t.asksFor}</p>
              <ul>
                {fit.open.map(({ choices, without }, n) => (
                  <li key={n}>
                    <strong>{dataAnalysisText[locale].kinds[choices.kind][0]}</strong>{". "}
                    <Mixed>{columnsOf(data, { choices }, locale).map(([label, names]) => `${label}: ${names}`).join(locale === "ar" ? "؛ " : "; ")}</Mixed>
                    {without.length > 0 && <Mixed>{` (${t.without(without.map((w) => quoted(w, locale)).join(locale === "ar" ? "، " : ", "))})`}</Mixed>}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="row-wrap">
            {fit.open.length > 0 && (
              // All that is asked: the new results take the place of the linked ones, also of those that answer a part.
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onRun((asked?.steps ?? []).map((s) => s.choices))}>
                <Play size={15} aria-hidden="true" />
                {t.runIt}
              </button>
            )}
            {linked.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => onEdit({ kept: h.results.map((l) => l.itemId) })}>
                <Check size={15} aria-hidden="true" />
                {t.keepIt}
              </button>
            )}
          </div>
          {fit.open.length > 0 && <p className="sheet-meta">{linked.length > 0 ? t.runInstead : t.runHint}</p>}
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
              <NameOption key={i.id} value={i.id}>{titleShown(i)}</NameOption>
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
      {own.length > 0 && (
        <div className="callout callout-warn">
          {own.map((sentence) => (
            <p key={sentence}>
              <Mixed>{sentence}</Mixed>
            </p>
          ))}
          <p>{t.linkedDisagree}</p>
        </div>
      )}
      {planned.map((names) => (
        <p key={names} className="callout">
          {t.planned(names)}
        </p>
      ))}
      {narrowed && (
        <p className="callout callout-warn">
          <Mixed>{narrowed}</Mixed>
        </p>
      )}
      {linked.length === 0 && h.lacks && <p className="callout callout-warn">{t.lacks(h.lacks)}</p>}
      {h.kind !== "question" && (
        <p role="status" className="ch-decision">
          {linked.length === 0 ? t.noLink : `${d.decisionLabel}: ${decisionWithReasons(decision, reasonsOf(decision, linked, locale, d), d, false)}`}
        </p>
      )}
      {linked.length > 0 && <PlainDecision decision={decision} linked={linked} />}
      {asksForNull(h.kind, h.text) && (
        <div className="callout callout-warn row-wrap ch-null" role="status">
          <span>{t.isItNull}</span>
          <button type="button" className="btn btn-sm" onClick={() => onEdit({ kind: "null" })}>
            {t.makeNull}
          </button>
        </div>
      )}
      {limits.length > 0 && (
        <div className="callout callout-warn">
          <p>{t.limits}</p>
          {limits.map((sentence) => (
            <p key={sentence}>
              <Mixed>{sentence}</Mixed>
            </p>
          ))}
        </div>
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
      {again && (
        <div className="callout callout-warn row-wrap">
          <span>{[again.decision && t.rereadDecision, again.words && t.reread].filter(Boolean).join(" ")}</span>
          <button type="button" className="btn btn-sm" onClick={() => onEdit({ seen: now() })}>
            <Check size={15} aria-hidden="true" />
            {t.looked}
          </button>
        </div>
      )}
      <label className="da-field">
        <span>{t.comment}</span>
        <textarea className="textarea ch-comment" rows={4} dir={h.comment ? "auto" : undefined} placeholder={t.commentHint} value={h.comment} onChange={(e) => onEdit({ comment: e.target.value, ...(!again && { seen: now() }) })} />
      </label>
      <div className="cw-foot">
        {next && (
          <button type="button" className="btn btn-sm" onClick={next.onOpen}>
            {t.next(next.name)}
          </button>
        )}
        <span className="cw-order">
          <button type="button" className="btn btn-sm" aria-label={t.up} title={t.up} onClick={onUp ?? undefined} disabled={!onUp}>
            <ArrowUp size={16} aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-sm" aria-label={t.down} title={t.down} onClick={onDown ?? undefined} disabled={!onDown}>
            <ArrowDown size={16} aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-sm" onClick={onRemove}>
            <Trash2 size={15} aria-hidden="true" />
            {t.remove}
          </button>
        </span>
      </div>
    </>
  );
};
