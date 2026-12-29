import React, { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { loadAiSettings } from "../ai";
import { AiSend } from "../components/AiSend";
import { CopyButton } from "../components/CopyButton";
import { Disclosure } from "../components/Disclosure";
import { Mixed, PiecesInOrder } from "../components/Mixed";
import { NumberRoad, PressNumber } from "../components/NumberRoad";
import { NumberOwners } from "../components/NumberOwners";
import { UnverifiedNumbers, keepSigns, plainText } from "../components/Segments";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import { assistantText } from "../i18n/assistant";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { thesisMapText } from "../i18n/thesisMap";
import type { AiReply, AiSentence } from "../types/ai";
import type { DatasetSummary } from "../types/dataAnalysis";
import { useLook } from "../look";
import { answerTask, decisionSaid, isOld, questionsFor, type ResultsAnswer, type ResultsTalk } from "./askStudy";
import type { Chapter } from "./chapter";
import { entriesOf, type ChapterEntry } from "./chapterEntries";
import { unbroken } from "./findings";
import { NO_OWNERS, ownersIn } from "./numbersInAiText";
import { numberPlaces, piecesOf } from "./numberTrace";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { namedIn } from "./questionOrRequest";
import { resultsForAi } from "./resultsForAi";
import { useItemsShown, useThesisNames } from "./thesisFiles";
import "../styles/assistant.css";
import "../styles/thesis-map.css";

/** One answer: its sentences, where each number stands, and what can be asked for next. */
const Answer: React.FC<{
  answer: ResultsAnswer;
  /** Its numbers are not those of the results any more. */
  old: boolean;
  items: OutputItem[];
  entries: ChapterEntry[];
  onShowResult: (id: string) => void;
  onCode: (id: string) => void;
  onAgain: () => void;
  /** Missing where no request can be made now. */
  onRequest?: (request: string) => void;
}> = ({ answer, old, items, entries, onShowResult, onCode, onAgain, onRequest }) => {
  const { locale } = useI18n();
  const t = assistantText[locale].ask;
  const [picked, setPicked] = useState<string | null>(null);
  const sentences = useMemo(
    () =>
      answer.sentences.map((s, n) => {
        const sources = s.results.flatMap((n) => items.find((i): i is AnalysisItem => i.id === answer.sources[n - 1] && i.kind === "analysis") ?? []);
        // Newer tables can hold the same number in another place.
        const places = numberPlaces(old ? [] : sources, locale);
        const said = (of: AiSentence) => of.segments.map((x) => x.text).join("");
        const owners = old ? NO_OWNERS : ownersIn(said(s), sources, locale, answer.sentences.slice(0, n).map(said).join(" "));
        return { sources, owners, named: s.results.length > 0, pieces: s.segments.flatMap((x) => (x.unverified ? [{ text: x.text, place: null, unverified: true }] : piecesOf(x.text, places).map((p) => ({ ...p, unverified: false })))) };
      }),
    [answer, old, items, locale],
  );
  /** A table that several hypotheses rest on does not say which of them a number is about. */
  const aboutOf = (id: string) => {
    const all = entries.filter((e) => e.linked.some((l) => l.item.id === id));
    return all.length === 1 ? all[0] : null;
  };
  return (
    <article className="sheet stack" aria-label={answer.question}>
      <h2 className="sheet-title">
        <Mixed>{answer.question}</Mixed>
      </h2>
      <p className="sheet-meta">
        {aiText[locale].aiText} {sentences.some((s) => s.pieces.some((p) => p.place)) && t.press}
      </p>
      {old && (
        <p className="callout callout-warn row-wrap">
          <span>{t.old}</span>
          <button type="button" className="btn btn-sm" onClick={onAgain}>
            {t.again}
          </button>
        </p>
      )}
      <div>
        {sentences.map(({ sources, owners, named, pieces }, i) => {
          const at = pieces.findIndex((_, p) => picked === `${i}|${p}`);
          const now = pieces[at];
          const source = now?.place && sources.find((x) => x.id === now.place!.itemId);
          return (
            <div key={i} className="as-sentence">
              <p className="ai-reply" dir="auto">
                <PiecesInOrder of={pieces} whole={(p) => !!(p.place || p.unverified)}>
                  {(piece, text, p) =>
                    piece.place ? (
                      <PressNumber text={keepSigns(text)} label={thesisMapText[locale].results.source(piece.text)} pressed={p === at} onPress={() => setPicked(p === at ? null : `${i}|${p}`)} />
                    ) : piece.unverified ? (
                      <mark>{keepSigns(text)}</mark>
                    ) : (
                      keepSigns(text)
                    )
                  }
                </PiecesInOrder>
              </p>
              {now?.place && source && <NumberRoad number={now.text} place={now.place} about={aboutOf(source.id)} item={source} onTable={() => onShowResult(source.id)} onCode={() => onCode(source.id)} />}
              <NumberOwners found={owners} marked={pieces.filter((p) => p.unverified).map((p) => p.text)} />
              <div className="as-sources sheet-meta">
                {!named && <span>{t.noSource}</span>}
                {sources.map((item) => (
                  <button key={item.id} type="button" className="link" onClick={() => onShowResult(item.id)}>
                    <Mixed>{titleOf(item, locale)}</Mixed>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <UnverifiedNumbers numbers={sentences.flatMap((s) => (s.named ? s.pieces.filter((p) => p.unverified).map((p) => p.text) : []))} />
      {answer.suggestion && onRequest && (
        <div className="as-next">
          <p>
            {t.next} <strong><Mixed>{answer.suggestion}</Mixed></strong>
          </p>
          <button type="button" className="btn" onClick={() => onRequest(answer.suggestion)}>
            {t.ask}
          </button>
        </div>
      )}
      <div className="row-wrap">
        <CopyButton text={answer.sentences.map((s) => plainText(s.segments)).join(" ")} />
      </div>
    </article>
  );
};

/** What the app itself knows about the hypotheses that a question names. */
const Known: React.FC<{ entries: ChapterEntry[]; feminine: boolean; onChapter: (hypothesis: string) => void }> = ({ entries, feminine, onChapter }) => {
  const { locale } = useI18n();
  const t = assistantText[locale].ask;
  return (
    <div className="as-known">
      <p className="tm-muted">{t.known}</p>
      {entries.map(({ h, name, linked, decision }) => {
        const [found] = linked.flatMap((l) => l.chosen);
        return (
          <div key={h.id}>
            <p>
              <strong>{name}:</strong> <Mixed>{h.text}</Mixed>
            </p>
            <p>
              {decisionSaid(decision, feminine, locale)} {found && <bdi dir="ltr">{unbroken(found.stat)}</bdi>}
            </p>
            <button type="button" className="link" onClick={() => onChapter(h.id)}>
              {t.chapter}
            </button>
          </div>
        );
      })}
    </div>
  );
};

/** Questions about the study, answered from its saved results. */
export const AskResultsView: React.FC<{
  items: OutputItem[];
  chapter: Chapter | null;
  /** The open data. A request for a new analysis needs them. */
  data: DatasetSummary | null;
  talk: ResultsTalk;
  onTalk: (talk: ResultsTalk) => void;
  onShowResult: (itemId: string) => void;
  onCode: (itemId: string) => void;
  onChapter: (hypothesis: string) => void;
  /** The text is a request for a change. */
  onRequest: (request: string) => void;
  onSettings: () => void;
  /** The page that the person came from. */
  back: string;
  onBack: () => void;
}> = ({ items, chapter, data, talk, onTalk, onShowResult, onCode, onChapter, onRequest, onSettings, back, onBack }) => {
  const { locale, dir } = useI18n();
  const t = assistantText[locale].ask;
  const { kinds } = dataAnalysisText[locale];
  const [ai] = useState(loadAiSettings);
  const shown = useItemsShown(items);
  const { names } = useThesisNames().words;
  const look = useLook();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- The numbers in it are written as the look says.
  const results = useMemo(() => resultsForAi(shown, locale, names), [shown, locale, names, look]);
  const entries = useMemo(() => (chapter ? entriesOf(chapter, shown, locale) : []), [chapter, shown, locale]);
  const chosen = useMemo(() => results.filter((r) => !talk.left.includes(r.item.id)), [results, talk.left]);
  const question = talk.question.trim();
  /** An answer stands below, so the field for the next question leaves it room. */
  const small = talk.answers.length > 0;
  const task = useMemo(() => (ai.on && talk.ready && question && chosen.length > 0 ? answerTask(question, chosen, chapter, shown, data, kinds, locale) : null), [ai.on, talk.ready, question, chosen, chapter, shown, data, kinds, locale]);
  const named = useMemo(() => (talk.ready ? namedIn(question, entries) : []), [talk.ready, question, entries]);
  const known = named.length > 0 && <Known entries={named} feminine={chapter?.feminine ?? false} onChapter={onChapter} />;
  const offers = useMemo(() => questionsFor(chapter, shown, locale), [chapter, shown, locale]);
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;

  const receive = (reply: AiReply) => {
    if (reply.type !== "answer") return;
    onTalk({ ...talk, question: "", ready: false, answers: [{ id: crypto.randomUUID(), question, sentences: reply.sentences, sources: chosen.map((r) => r.item.id), suggestion: reply.suggestion, at: new Date().toISOString() }, ...talk.answers] });
  };
  const toRequest = question && (
    <button type="button" className="link" onClick={() => onRequest(question)}>
      {t.isRequest}
    </button>
  );

  const asked = (
    <p className="as-question">
      <Mixed>{question}</Mixed>
    </p>
  );

  return (
    <div className="stack stack-page tm-page">
      <div className="page-header">
        <div>
          <button type="button" className="link th-back" onClick={onBack}>
            <Back size={15} aria-hidden="true" /> {back}
          </button>
          <h1 className="page-title">{t.open}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>
      {!ai.on ? (
        <>
          {question && (
            <section className="sheet stack" aria-label={t.question}>
              {asked}
              {known}
              <div>{toRequest}</div>
            </section>
          )}
          <div className="callout callout-info qn-hint">
            <span>{t.off}</span>
            <button type="button" className="btn btn-sm" onClick={onSettings}>
              {t.settings}
            </button>
          </div>
        </>
      ) : results.length === 0 ? (
        <p className="callout callout-warn row-wrap">
          <span>{t.noResults}</span>
          {toRequest}
        </p>
      ) : task ? (
        <section className="sheet stack" aria-label={t.question}>
          {asked}
          {known && (
            <>
              {known}
              <p className="as-more">{t.more}</p>
            </>
          )}
          <AiSend settings={ai} task={task} onReply={receive} onCancel={() => onTalk({ ...talk, ready: false })} />
          <div>{toRequest}</div>
        </section>
      ) : (
        <section className="sheet stack">
          <label className="da-field">
            <span className="field-label">{t.question}</span>
            <textarea className="textarea" rows={small ? 1 : 2} maxLength={2000} dir="auto" placeholder={t.example} value={talk.question} onChange={(e) => onTalk({ ...talk, question: e.target.value })} />
            {!small && <span className="sheet-meta">{t.alone}</span>}
          </label>
          {!question && !small && (
            <div className="as-offers" role="group" aria-label={t.offersTitle}>
              {offers.map((offer) => (
                <button key={offer} type="button" className="btn btn-sm" onClick={() => onTalk({ ...talk, question: offer, ready: true })}>
                  {offer}
                </button>
              ))}
            </div>
          )}
          <Disclosure title={t.about} hint={t.count(chosen.length, results.length)} defaultOpen={chosen.length === 0}>
            <fieldset className="da-field" aria-label={t.about}>
              {results.length > 2 && (
                <div className="row-wrap">
                  <button type="button" className="btn btn-sm" onClick={() => onTalk({ ...talk, left: [] })}>
                    {t.all}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => onTalk({ ...talk, left: results.map((r) => r.item.id) })}>
                    {t.none}
                  </button>
                </div>
              )}
              <div className="as-pick">
                {results.map(({ item }) => (
                  <label key={item.id} className="da-check">
                    <input
                      type="checkbox"
                      checked={!talk.left.includes(item.id)}
                      onChange={(e) => onTalk({ ...talk, left: e.target.checked ? talk.left.filter((id) => id !== item.id) : [...talk.left, item.id] })}
                    />
                    <Mixed>{titleOf(item, locale)}</Mixed>
                  </label>
                ))}
              </div>
            </fieldset>
          </Disclosure>
          <div>
            <button type="button" className="btn btn-primary" disabled={!question || chosen.length === 0} onClick={() => onTalk({ ...talk, ready: true })}>
              {aiText[locale].next}
            </button>
          </div>
        </section>
      )}
      {ai.on &&
        talk.answers.map((a) => (
          <Answer
            key={a.id}
            answer={a}
            old={isOld(a, items)}
            items={shown}
            entries={entries}
            onShowResult={onShowResult}
            onCode={onCode}
            onAgain={() => onTalk({ ...talk, question: a.question, ready: true })}
            onRequest={data ? onRequest : undefined}
          />
        ))}
      {ai.on && talk.answers.length > 0 && (
        <div className="row-wrap">
          <span className="sheet-meta">{t.kept}</span>
          <button type="button" className="btn btn-sm" onClick={() => onTalk({ ...talk, answers: [] })}>
            {t.clear}
          </button>
        </div>
      )}
    </div>
  );
};
