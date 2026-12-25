import React, { useState } from "react";
import type { AiSettingsValue } from "../ai";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import type { AiReply, AiTask } from "../types/ai";
import type { AnalysisKind, DataColumn, FollowUpKind } from "../types/dataAnalysis";
import type { FurtherKind } from "../views/analysisChoices";
import type { MoreKind } from "../views/moreChoices";
import { AiSend } from "./AiSend";

export type Suggestion = Extract<AiReply, { type: "suggestion" }>;

/** A model has parts that a suggestion cannot name yet. */
type SuggestedKind = Exclude<AnalysisKind, MoreKind | "mediation" | "moderation" | "pls" | "sem" | "fairness" | "theories" | "cause_map" | FurtherKind | "agreement" | "turning" | "answer_signs" | "logistic" | "factorial" | "find_factors" | "raters" | "outcomes" | "published" | FollowUpKind>;

const NEEDS: Record<SuggestedKind, { needsOutcome: boolean; needsGroup: boolean; minVariables: number }> = {
  descriptives: { needsOutcome: false, needsGroup: false, minVariables: 1 },
  compare_groups: { needsOutcome: true, needsGroup: true, minVariables: 0 },
  repeated: { needsOutcome: false, needsGroup: false, minVariables: 2 },
  association: { needsOutcome: true, needsGroup: true, minVariables: 0 },
  correlation: { needsOutcome: false, needsGroup: false, minVariables: 2 },
  regression: { needsOutcome: true, needsGroup: false, minVariables: 1 },
  importance: { needsOutcome: true, needsGroup: false, minVariables: 2 },
  reliability: { needsOutcome: false, needsGroup: false, minVariables: 2 },
  // Its variables are axis scores.
  item_table: { needsOutcome: false, needsGroup: false, minVariables: 1 },
};

export const AiSuggest: React.FC<{
  settings: AiSettingsValue;
  columns: DataColumn[];
  analyses: { id: SuggestedKind; purpose: string }[];
  /** Fills the form, and says whether the suggestion fitted it. */
  onSuggestion: (s: Suggestion) => boolean;
}> = ({ settings, columns, analyses, onSuggestion }) => {
  const { locale } = useI18n();
  const t = aiText[locale];
  const [question, setQuestion] = useState("");
  const [task, setTask] = useState<AiTask | null>(null);
  const [answer, setAnswer] = useState<{ filled: boolean; reason: string } | null>(null);

  const prepare = () => {
    setAnswer(null);
    setTask({
      task: "suggest",
      language: locale,
      question,
      // Named one by one, so that a new field of a column is never sent by accident.
      columns: columns.map((c) => ({
        key: c.key,
        name: c.name,
        ...(c.description ? { description: c.description } : {}),
        kind: c.kind,
        distinct: c.distinct,
      })),
      analyses: analyses.map((a) => ({ ...a, ...NEEDS[a.id] })),
    });
  };

  const receive = (reply: AiReply) => {
    setTask(null);
    if (reply.type === "text") return;
    const filled = reply.type === "suggestion" && onSuggestion(reply);
    setAnswer({ filled, reason: filled || reply.type === "noSuggestion" ? reply.reason : "" });
  };

  return (
    <section className="sheet stack">
      <h2 className="sheet-title">{t.suggestTitle}</h2>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          prepare();
        }}
      >
        <label className="field-label" htmlFor="ai-question">
          {t.suggestHint}
        </label>
        <textarea
          id="ai-question"
          className="input ai-area"
          rows={2}
          maxLength={2000}
          dir="auto"
          placeholder={t.suggestExample}
          value={question}
          disabled={task !== null}
          onChange={(e) => setQuestion(e.target.value)}
        />
        {!task && (
          <div>
            <button type="submit" className="btn" disabled={!question.trim()}>
              {t.next}
            </button>
          </div>
        )}
      </form>
      {task && <AiSend settings={settings} task={task} onReply={receive} onCancel={() => setTask(null)} />}
      {answer && (
        <div className={`callout ${answer.filled ? "callout-info" : "callout-warn"}`} role="status">
          <div>
            {answer.reason && <p dir="auto">{answer.reason}</p>}
            <p>{answer.filled ? t.filled : t.none}</p>
          </div>
        </div>
      )}
    </section>
  );
};
