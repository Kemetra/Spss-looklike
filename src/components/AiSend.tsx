import React, { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { connectionOf, type AiSettingsValue } from "../ai";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { aiText, explainAiError } from "../i18n/ai";
import type { AiPreview, AiReply, AiTask } from "../types/ai";
import { Disclosure } from "./Disclosure";

/** Shows what is about to leave the computer. Nothing is sent until the person presses Send. */
export const AiSend: React.FC<{
  settings: AiSettingsValue;
  task: AiTask;
  onReply: (reply: AiReply) => void;
  onCancel: () => void;
}> = ({ settings, task, onReply, onCancel }) => {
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
      if (mine === attempt.current) onReply(reply);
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

  const to = settings.provider === "local" ? t.onComputer : t.services[settings.provider];
  return (
    <div className="stack">
      <p className="ai-text">{task.task === "suggest" ? t.willSendQuestion(to, task.columns.length) : t.willSendResult(to)}</p>
      {preview && (
        <Disclosure title={t.showExactly}>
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
          {explainAiError(error, locale)}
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
            <button type="button" className="btn btn-primary" onClick={send} disabled={!preview}>
              <Send size={15} aria-hidden="true" />
              {t.send}
            </button>
            <button type="button" className="btn" onClick={onCancel}>
              {t.cancel}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
