import React, { useMemo, useState } from "react";
import type { AiSettingsValue } from "../ai";
import { AiSend } from "../components/AiSend";
import { NumberOwners } from "../components/NumberOwners";
import { Segments, UnverifiedNumbers, plainText } from "../components/Segments";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import { assistantText } from "../i18n/assistant";
import type { AiReply, AiSegment, AiTask, AiTurn } from "../types/ai";
import { ownersIn } from "./numbersInAiText";
import type { AnalysisItem } from "./outputs";
import { doubtText } from "../i18n/viva";
import { noEvidence } from "./findings";
import { isInPart } from "./textEvidence";
import type { VivaQuestion } from "./viva";
import "../styles/assistant.css";

type Said = Extract<AiReply, { type: "examine" }>;

/** The examiner reads the person's own answer and asks about it. It never writes an answer. */
export const ExaminerPanel: React.FC<{
  settings: AiSettingsValue;
  question: VivaQuestion;
  answer: string;
  /** The results behind the question, to see whose each number is. */
  sources: AnalysisItem[];
}> = ({ settings, question, answer, sources }) => {
  const { locale } = useI18n();
  const t = assistantText[locale].examine;
  const [talk, setTalk] = useState<{ turn: AiTurn; said: Said }[]>([]);
  const [text, setText] = useState("");
  const [task, setTask] = useState<Extract<AiTask, { task: "examine" }> | null>(null);
  const last = talk.at(-1)?.said;

  const show = (before: AiTurn[], turn: AiTurn) =>
    setTask({
      task: "examine",
      language: locale,
      question: question.ask,
      cover: question.cover,
      evidence: question.evidence.flatMap((e) => e.texts.map((x) => `${e.source ? `${e.source.title}: ` : ""}${x}${e.doubt ? ` (${isInPart(e.doubt) ? doubtText(e.doubt, locale) : noEvidence(e.doubt, locale)})` : ""}`)),
      turns: [...before, turn],
    });
  const receive = (reply: AiReply) => {
    if (reply.type === "examine" && task) {
      setTalk([...talk, { turn: task.turns.at(-1)!, said: reply }]);
      setText("");
    }
    setTask(null);
  };
  const owners = useMemo(() => {
    const text = (of: AiSegment[]) => of.map((s) => s.text).join("");
    return talk.map(({ turn, said }) => ownersIn([said.comment, ...said.missing, said.next].map(text).join("\n"), sources, locale, `${turn.ask}\n${turn.answer}`));
  }, [talk, sources, locale]);
  const numbers = (said: Said) => [said.comment, ...said.missing, said.next].flat().filter((s) => s.unverified).map((s) => s.text);

  return (
    <section className="stack" aria-label={t.title}>
      <div>
        <h3 className="vv-part">{t.title}</h3>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      {talk.length > 0 && (
        <div className="as-talk" aria-live="polite">
          {talk.map(({ turn, said }, i) => (
            <React.Fragment key={i}>
              {i > 0 && (
                <div className="as-turn">
                  <p className="sheet-meta">{t.you}</p>
                  <p dir="auto">{turn.answer}</p>
                </div>
              )}
              <div className="as-turn as-other stack">
                <p className="sheet-meta">{t.comment}</p>
                <p dir="auto">
                  <Segments of={said.comment} />
                </p>
                {said.missing.length > 0 && (
                  <div>
                    <p className="sheet-meta">{t.missing}</p>
                    <ul className="vv-list">
                      {said.missing.map((m, n) => (
                        <li key={n} dir="auto">
                          <Segments of={m} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {said.next.length > 0 ? (
                  <div>
                    <p className="sheet-meta">{t.next}</p>
                    <p dir="auto">
                      <strong>
                        <Segments of={said.next} />
                      </strong>
                    </p>
                  </div>
                ) : (
                  <p>{t.done}</p>
                )}
                <UnverifiedNumbers numbers={numbers(said)} />
                <NumberOwners found={owners[i]} marked={numbers(said)} retold />
              </div>
            </React.Fragment>
          ))}
          <p className="sheet-meta">
            {aiText[locale].aiText} {t.kept}
          </p>
        </div>
      )}
      {last && last.next.length > 0 && (
        <label className="vv-answer">
          <span>{t.answer}</span>
          <textarea className="textarea" rows={3} maxLength={4000} dir={text ? "auto" : undefined} value={text} disabled={task !== null} onChange={(e) => setText(e.target.value)} />
        </label>
      )}
      {task ? (
        <AiSend settings={settings} task={task} onReply={receive} onCancel={() => setTask(null)} />
      ) : (
        <div className="row-wrap">
          {talk.length === 0 ? (
            <button type="button" className="btn" disabled={!answer.trim()} onClick={() => show([], { ask: question.ask, answer: answer.trim() })}>
              {t.start}
            </button>
          ) : (
            <>
              {last && last.next.length > 0 && (
                <button type="button" className="btn" disabled={!text.trim()} onClick={() => show(talk.map((x) => x.turn), { ask: plainText(last.next), answer: text.trim() })}>
                  {t.reply}
                </button>
              )}
              <button type="button" className="btn" onClick={() => setTalk([])}>
                {t.again}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
};
