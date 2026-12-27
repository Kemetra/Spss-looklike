import React, { useState } from "react";
import type { AiSettingsValue, AiWriter } from "../ai";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import type { AiReply, AiResultText, AiSegment, AiTask } from "../types/ai";
import type { DraftWriter } from "../views/outputs";
import { AiSend } from "./AiSend";
import { CopyButton } from "./CopyButton";
import { Segments, UnverifiedNumbers, keepSigns } from "./Segments";

export const AiResult: React.FC<{
  settings: AiSettingsValue;
  result: AiResultText;
  /** The draft that will go into the Word file, or null. */
  included: string | null;
  onInclude: (text: string | null, by?: DraftWriter) => void;
}> = ({ settings, result, included, onInclude }) => {
  const { locale } = useI18n();
  const t = aiText[locale];
  const [task, setTask] = useState<AiTask | null>(null);
  const [explanation, setExplanation] = useState<AiSegment[] | null>(null);
  const [draft, setDraft] = useState<{ text: string; unverified: string[]; by: DraftWriter } | null>(null);

  const receive = (reply: AiReply, by: AiWriter) => {
    const kind = task?.task;
    setTask(null);
    if (reply.type !== "text") return;
    if (kind === "explain") {
      setExplanation(reply.segments);
      return;
    }
    onInclude(null);
    setDraft({
      text: keepSigns(reply.segments.map((s) => s.text).join("")),
      unverified: reply.segments.filter((s) => s.unverified).map((s) => s.text),
      by,
    });
  };

  const edit = (text: string) => {
    if (!draft) return;
    const by = { ...draft.by, edited: true };
    setDraft({ ...draft, text, by });
    if (included !== null) onInclude(text.trim() ? text : null, by);
  };

  return (
    <section className="sheet stack" aria-label={t.resultTitle}>
      <h2 className="sheet-title">{t.resultTitle}</h2>
      {task ? (
        <AiSend settings={settings} task={task} onReply={receive} onCancel={() => setTask(null)} />
      ) : (
        <div className="row-wrap">
          {(["explain", "draft"] as const).map((kind) => (
            <button key={kind} type="button" className="btn" onClick={() => setTask({ task: kind, language: locale, result })}>
              {t[kind]}
            </button>
          ))}
        </div>
      )}

      {(explanation || draft) && <p className="sheet-meta">{t.aiText}</p>}

      {explanation && (
        <>
          <p className="da-summary ai-reply" dir="auto">
            <Segments of={explanation} />
          </p>
          <UnverifiedNumbers numbers={explanation.filter((s) => s.unverified).map((s) => s.text)} />
        </>
      )}

      {draft && (
        <>
          <textarea className="input ai-area" rows={7} dir="auto" aria-label={t.draft} value={draft.text} onChange={(e) => edit(e.target.value)} />
          <UnverifiedNumbers numbers={draft.unverified.filter((n) => draft.text.includes(n))} />
          <div className="row-wrap">
            <CopyButton text={draft.text} />
            <label className="da-check">
              <input
                type="checkbox"
                checked={included !== null}
                disabled={!draft.text.trim()}
                onChange={(e) => onInclude(e.target.checked ? draft.text : null, draft.by)}
              />
              <span>{t.include}</span>
            </label>
          </div>
          <p className="sheet-meta">{t.university}</p>
        </>
      )}
    </section>
  );
};
