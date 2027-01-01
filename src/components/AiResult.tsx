import React, { useDeferredValue, useMemo, useState } from "react";
import type { AiSettingsValue, AiWriter } from "../ai";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import type { AiReply, AiResultText, AiSegment, AiTask } from "../types/ai";
import { ownersIn } from "../views/numbersInAiText";
import { draftLines } from "../views/outputExport";
import type { AnalysisItem, DraftWriter } from "../views/outputs";
import { AiSend } from "./AiSend";
import { CopyButton } from "./CopyButton";
import { NumberOwners } from "./NumberOwners";
import { Segments, UnverifiedNumbers, keepSigns } from "./Segments";

export const AiResult: React.FC<{
  settings: AiSettingsValue;
  result: AiResultText;
  /** The same result as it was calculated, to see whose each number is. */
  source: AnalysisItem[];
  /** The draft that will go into the Word file, or null. */
  included: string | null;
  /** Who wrote it, where that is known. */
  includedBy?: DraftWriter;
  onInclude: (text: string | null, by?: DraftWriter) => void;
}> = ({ settings, result, source, included, includedBy, onInclude }) => {
  const { locale } = useI18n();
  const t = aiText[locale];
  const [task, setTask] = useState<AiTask | null>(null);
  const [explanation, setExplanation] = useState<AiSegment[] | null>(null);
  // A draft that was accepted before goes into the files, so it is shown with its tick.
  const [draft, setDraft] = useState<{ text: string; unverified: string[]; by?: DraftWriter } | null>(included === null ? null : { text: included, unverified: [], by: includedBy });
  const explained = useMemo(() => ownersIn((explanation ?? []).map((s) => s.text).join(""), source, locale), [explanation, source, locale]);
  // It follows what the person changes in the draft, without holding up the typing.
  const written = useDeferredValue(draft?.text ?? "");
  const drafted = useMemo(() => ownersIn(written, source, locale), [written, source, locale]);
  const invented = draft?.unverified.filter((n) => draft.text.includes(n)) ?? [];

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
    const by = draft.by && { ...draft.by, edited: true };
    setDraft({ ...draft, text, by });
    if (included !== null) onInclude(text.trim() ? text : null, by);
  };

  return (
    <section className="sheet stack" aria-label={t.resultTitle}>
      <h2 className="sheet-title">{t.resultTitle}</h2>
      {task ? (
        <AiSend settings={settings} task={task} onReply={receive} onCancel={() => setTask(null)} />
      ) : settings.on && (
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
          <NumberOwners found={explained} marked={explanation.filter((s) => s.unverified).map((s) => s.text)} />
        </>
      )}

      {draft && (
        <>
          <textarea className="input ai-area" rows={7} dir="auto" aria-label={t.draft} value={draft.text} onChange={(e) => edit(e.target.value)} />
          <UnverifiedNumbers numbers={invented} />
          <NumberOwners found={drafted} marked={invented} />
          <div className="row-wrap">
            <CopyButton text={draftLines({ aiDraft: draft.text, draftBy: draft.by }, locale).join("\n")} />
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
