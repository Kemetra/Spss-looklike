import React, { useState } from "react";
import { Copy } from "lucide-react";
import type { AiSettingsValue } from "../ai";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import type { AiReply, AiResultText, AiSegment, AiTask } from "../types/ai";
import { AiSend } from "./AiSend";

/** Keeps a minus sign on the left of its number inside Arabic text. */
const keepSigns = (text: string) => text.replace(/(?<![\p{N}\p{L}\u200e])[-−](?=[.٫]?\p{N})/gu, "\u200e$&");

export const AiResult: React.FC<{
  settings: AiSettingsValue;
  result: AiResultText;
  /** The draft that will go into the Word file, or null. */
  included: string | null;
  onInclude: (text: string | null) => void;
}> = ({ settings, result, included, onInclude }) => {
  const { locale } = useI18n();
  const t = aiText[locale];
  const [task, setTask] = useState<AiTask | null>(null);
  const [explanation, setExplanation] = useState<AiSegment[] | null>(null);
  const [draft, setDraft] = useState<{ text: string; unverified: string[] } | null>(null);
  const [copy, setCopy] = useState<string | null>(null);

  const receive = (reply: AiReply) => {
    const kind = task?.task;
    setTask(null);
    if (reply.type !== "text") return;
    if (kind === "explain") {
      setExplanation(reply.segments.map((s) => ({ ...s, text: keepSigns(s.text) })));
      return;
    }
    onInclude(null);
    setCopy(null);
    setDraft({
      text: keepSigns(reply.segments.map((s) => s.text).join("")),
      unverified: reply.segments.filter((s) => s.unverified).map((s) => s.text),
    });
  };

  const edit = (text: string) => {
    if (!draft) return;
    setDraft({ ...draft, text });
    setCopy(null);
    if (included !== null) onInclude(text.trim() ? text : null);
  };

  const copyDraft = async () => {
    try {
      await navigator.clipboard.writeText(draft?.text ?? "");
      setCopy(t.copied);
    } catch {
      setCopy(t.copyFailed);
    }
  };

  const warn = (numbers: string[]) =>
    numbers.length > 0 && (
      <p className="callout callout-warn" role="alert">
        {t.check([...new Set(numbers)].join(locale === "ar" ? "، " : ", "))}
      </p>
    );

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
            {explanation.map((s, i) => (s.unverified ? <mark key={i}>{s.text}</mark> : s.text))}
          </p>
          {warn(explanation.filter((s) => s.unverified).map((s) => s.text))}
        </>
      )}

      {draft && (
        <>
          <textarea className="input ai-area" rows={7} dir="auto" aria-label={t.draft} value={draft.text} onChange={(e) => edit(e.target.value)} />
          {warn(draft.unverified.filter((n) => draft.text.includes(n)))}
          <div className="row-wrap">
            <button type="button" className="btn" onClick={copyDraft}>
              <Copy size={15} aria-hidden="true" />
              {t.copy}
            </button>
            {copy && <span role="status">{copy}</span>}
            <label className="da-check">
              <input
                type="checkbox"
                checked={included !== null}
                disabled={!draft.text.trim()}
                onChange={(e) => onInclude(e.target.checked ? draft.text : null)}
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
