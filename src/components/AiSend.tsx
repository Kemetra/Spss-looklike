import React, { useEffect, useRef, useState } from "react";
import { Send, type LucideIcon } from "lucide-react";
import { connectionOf, isCloudModel, writerNow, type AiSettingsValue, type AiWriter } from "../ai";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { aiText, explainAiError } from "../i18n/ai";
import type { AiPreview, AiReply, AiTask } from "../types/ai";
import { Disclosure } from "./Disclosure";

/** Programs such as Ollama cut a long text to the size that a model was started with, and do not say so. */
const LONG_FOR_LOCAL = 10_000;

/** Who gets what is sent, in words. */
export const receiverOf = (settings: AiSettingsValue, locale: "ar" | "en") => {
  const t = aiText[locale];
  return isCloudModel(settings) ? t.onCloud : settings.provider === "local" ? t.onComputer : t.services[settings.provider];
};

/** Shows what is about to leave the computer. Nothing is sent until the person presses Send. */
export const AiSend: React.FC<{
  settings: AiSettingsValue;
  task: AiTask;
  /** `by`: who wrote it, and when. */
  onReply: (reply: AiReply, by: AiWriter) => void;
  /** Missing where the page itself is about sending. */
  onCancel?: () => void;
  /** The page says in its own words what is sent, and what the button does. */
  own?: { exact: string; send: string; icon: LucideIcon; disabled?: boolean };
}> = ({ settings, task, onReply, onCancel, own }) => {
  const { locale } = useI18n();
  const t = aiText[locale];
  const [preview, setPreview] = useState<AiPreview | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // A reply that arrives after the person stopped waiting must not change the screen.
  const attempt = useRef(0);

  useEffect(() => {
    let current = true;
    setPreview(null);
    api.aiPreview(task).then(
      (p) => current && setPreview(p),
      (e) => current && setError(e),
    );
    return () => {
      current = false;
      attempt.current += 1;
    };
  }, [task]);

  const send = async () => {
    const mine = ++attempt.current;
    setWaiting(true);
    setError(null);
    try {
      const reply = await api.aiAsk(connectionOf(settings), task);
      if (mine === attempt.current) onReply(reply, writerNow(settings));
    } catch (e) {
      if (mine === attempt.current) setError(e);
    } finally {
      if (mine === attempt.current) setWaiting(false);
    }
  };

  const stop = () => {
    attempt.current += 1;
    setWaiting(false);
  };

  const to = receiverOf(settings, locale);
  const what =
    task.task === "plan"
      ? t.willSend.plan(to, task.columns.length)
      : task.task === "answer"
        ? t.willSend.answer(to, task.results.length, task.hypotheses.length > 0, task.changes.length > 0, task.columns.length > 0)
        : task.task === "review"
          ? t.willSend.review(to, task.results.length)
          : task.task === "examine"
            ? t.willSend.examine(to)
            : task.task === "themes"
              ? t.willSend.themes(to, task.answers.length)
              : t.willSendResult(to);
  const Icon = own?.icon ?? Send;
  return (
    <div className="stack">
      {!own && <p className="ai-text">{what}</p>}
      {settings.provider === "local" && (preview?.content.length ?? 0) > LONG_FOR_LOCAL && <p className="callout callout-warn">{t.long}</p>}
      {preview && (
        <Disclosure title={own?.exact ?? t.showExactly}>
          <pre className="code-block" dir="auto">
            {preview.content}
          </pre>
          <pre className="code-block" dir="ltr">
            {preview.instructions}
          </pre>
        </Disclosure>
      )}
      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainAiError(error, locale, settings.provider)}
        </p>
      )}
      <div className="row-wrap">
        {waiting ? (
          <>
            <span role="status">{t.waiting}</span>
            <button type="button" className="btn" onClick={stop}>
              {t.stop}
            </button>
          </>
        ) : (
          <>
            <button type="button" className={`btn btn-primary${own ? " btn-large" : ""}`} onClick={send} disabled={!preview || own?.disabled}>
              <Icon size={own ? 18 : 15} aria-hidden="true" />
              {own?.send ?? t.send}
            </button>
            {onCancel && (
              <button type="button" className="btn" onClick={onCancel}>
                {t.cancel}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
