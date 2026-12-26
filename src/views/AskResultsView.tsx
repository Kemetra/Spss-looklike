import React, { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { loadAiSettings } from "../ai";
import { AiSend } from "../components/AiSend";
import { CopyButton } from "../components/CopyButton";
import { Segments, UnverifiedNumbers, plainText } from "../components/Segments";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import { assistantText } from "../i18n/assistant";
import type { AiReply, AiSentence, AiTask } from "../types/ai";
import { useLook } from "../look";
import { titleOf } from "./outputExport";
import type { OutputItem } from "./outputs";
import { resultsForAi } from "./resultsForAi";
import { useItemsShown } from "./thesisFiles";
import "../styles/assistant.css";

export interface ResultsAnswer {
  id: string;
  question: string;
  sentences: AiSentence[];
  /** The entries in the order in which they were sent. */
  sources: string[];
}
/** Kept in the app, so that a look at a result does not lose the answers. */
export interface ResultsTalk {
  question: string;
  /** Entries that the person does not want to ask about. */
  left: string[];
  answers: ResultsAnswer[];
}
export const NO_TALK: ResultsTalk = { question: "", left: [], answers: [] };

export const AskResultsView: React.FC<{
  items: OutputItem[];
  talk: ResultsTalk;
  onTalk: (talk: ResultsTalk) => void;
  onShowResult: (itemId: string) => void;
  onSettings: () => void;
  onBack: () => void;
}> = ({ items, talk, onTalk, onShowResult, onSettings, onBack }) => {
  const { locale, dir } = useI18n();
  const t = assistantText[locale].ask;
  const [ai] = useState(loadAiSettings);
  const shown = useItemsShown(items);
  const look = useLook();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- The numbers in it are written as the look says.
  const results = useMemo(() => resultsForAi(shown, locale), [shown, locale, look]);
  const [sending, setSending] = useState<{ task: Extract<AiTask, { task: "answer" }>; sources: string[] } | null>(null);
  const chosen = results.filter((r) => !talk.left.includes(r.item.id));
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;

  const receive = (reply: AiReply) => {
    if (reply.type === "answer" && sending) {
      onTalk({ ...talk, question: "", answers: [{ id: crypto.randomUUID(), question: sending.task.question, sentences: reply.sentences, sources: sending.sources }, ...talk.answers] });
    }
    setSending(null);
  };

  return (
    <div className="stack stack-page">
      <div className="page-header">
        <div>
          <button type="button" className="link th-back" onClick={onBack}>
            <Back size={15} aria-hidden="true" /> {assistantText[locale].back}
          </button>
          <h1 className="page-title">{t.open}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>
      {!ai.on ? (
        <div className="callout callout-info qn-hint">
          <span>{t.off}</span>
          <button type="button" className="btn btn-sm" onClick={onSettings}>
            {t.settings}
          </button>
        </div>
      ) : results.length === 0 ? (
        <p className="callout callout-warn">{t.noResults}</p>
      ) : (
        <>
          <section className="sheet stack">
            <label className="da-field">
              <span className="field-label">{t.question}</span>
              <textarea className="textarea" rows={2} maxLength={2000} dir="auto" placeholder={t.example} value={talk.question} disabled={sending !== null} onChange={(e) => onTalk({ ...talk, question: e.target.value })} />
              <span className="sheet-meta">{t.alone}</span>
            </label>
            <fieldset className="da-field" disabled={sending !== null}>
              <legend>{t.about}</legend>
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
                    <bdi>{titleOf(item, locale)}</bdi>
                  </label>
                ))}
              </div>
            </fieldset>
            {sending ? (
              <AiSend settings={ai} task={sending.task} onReply={receive} onCancel={() => setSending(null)} />
            ) : (
              <div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!talk.question.trim() || chosen.length === 0}
                  onClick={() => setSending({ task: { task: "answer", language: locale, question: talk.question.trim(), results: chosen.map((r) => r.text) }, sources: chosen.map((r) => r.item.id) })}
                >
                  {aiText[locale].next}
                </button>
              </div>
            )}
          </section>
          {talk.answers.map((a) => (
            <article key={a.id} className="sheet stack" aria-label={a.question}>
              <h2 className="sheet-title">
                <bdi>{a.question}</bdi>
              </h2>
              <p className="sheet-meta">{aiText[locale].aiText}</p>
              <div>
                {a.sentences.map((s, i) => (
                  <div key={i} className="as-sentence">
                    <p className="ai-reply" dir="auto">
                      <Segments of={s.segments} />
                    </p>
                    <div className="as-sources sheet-meta">
                      {s.results.length === 0 && <span>{t.noSource}</span>}
                      {s.results.map((n) => {
                        const item = shown.find((x) => x.id === a.sources[n - 1]);
                        return (
                          item && (
                            <button key={n} type="button" className="link" onClick={() => onShowResult(item.id)}>
                              <bdi>{titleOf(item, locale)}</bdi>
                            </button>
                          )
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <UnverifiedNumbers numbers={a.sentences.filter((s) => s.results.length > 0).flatMap((s) => s.segments.filter((x) => x.unverified).map((x) => x.text))} />
              <div className="row-wrap">
                <CopyButton text={a.sentences.map((s) => plainText(s.segments)).join(" ")} />
              </div>
            </article>
          ))}
          {talk.answers.length > 0 && (
            <div className="row-wrap">
              <span className="sheet-meta">{t.kept}</span>
              <button type="button" className="btn btn-sm" onClick={() => onTalk({ ...talk, answers: [] })}>
                {t.clear}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
