import React, { useState } from "react";
import type { AiSettingsValue } from "../ai";
import { AiSend } from "../components/AiSend";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import { assistantText } from "../i18n/assistant";
import type { AiReply, AiTask } from "../types/ai";
import type { ThemeSet, WrittenAnswer } from "../types/dataAnalysis";
import { withCode, withReading } from "./openAnswers";
import "../styles/assistant.css";

/** What a model can read at once and still keep apart: a small one on a home computer, and one online. */
const LOCAL = { answers: 40, chars: 5000 };
const ONLINE = { answers: 120, chars: 15000 };

/** The next answers that the person has not read. */
export function nextAnswers(answers: WrittenAnswer[], read: ThemeSet["answers"], most = LOCAL): WrittenAnswer[] {
  const next: WrittenAnswer[] = [];
  let room = most.chars;
  for (const a of answers) {
    if (read[a.id] !== undefined || !a.text.trim()) continue;
    room -= a.text.length;
    if (next.length > 0 && (room < 0 || next.length === most.answers)) break;
    next.push(a);
  }
  return next;
}

/** The set with this topic, given to these answers beside the codes that they have. */
export function withTopic(set: ThemeSet, name: string, ids: string[]): ThemeSet {
  const all = withCode(set, name) ?? set;
  const code = all.codes.find((c) => c.name === name.trim());
  return code ? ids.reduce((s, id) => withReading(s, "answers", id, [...new Set([...(s.answers[id] ?? []), code.id])]), all) : set;
}

interface Proposed {
  name: string;
  answers: WrittenAnswer[];
  /** Answers that the person took out. */
  out: string[];
}

/** Proposes topics for written answers. The person sees them before they are sent, and accepts each topic. */
export const TopicsPanel: React.FC<{ settings: AiSettingsValue; question: string; set: ThemeSet; answers: WrittenAnswer[]; onChange: (set: ThemeSet) => void }> = ({ settings, question, set, answers, onChange }) => {
  const { locale } = useI18n();
  const t = assistantText[locale].themes;
  const [sending, setSending] = useState<{ task: AiTask; answers: WrittenAnswer[] } | null>(null);
  const [topics, setTopics] = useState<Proposed[] | null>(null);
  /** Answers that were given to the model already. One that got no topic must not hold the others back. */
  const [seen, setSeen] = useState<string[]>([]);

  const most = settings.provider === "local" ? LOCAL : ONLINE;
  const unseen = nextAnswers(answers.filter((a) => !seen.includes(a.id)), set.answers, most);
  const next = unseen.length > 0 ? unseen : nextAnswers(answers, set.answers, most);
  const receive = (reply: AiReply) => {
    if (reply.type === "themes" && sending) {
      setTopics(reply.topics.map((x) => ({ name: x.name, answers: x.answers.map((n) => sending.answers[n - 1]), out: [] })));
      setSeen([...seen, ...sending.answers.map((a) => a.id)]);
    }
    setSending(null);
  };
  const edit = (i: number, patch: Partial<Proposed> | null) => setTopics((all) => all && all.flatMap((x, n) => (n !== i ? [x] : patch ? [{ ...x, ...patch }] : [])));
  const kept = (x: Proposed) => x.answers.filter((a) => !x.out.includes(a.id));

  return (
    <section className="qn-card stack" aria-label={t.title}>
      <h4 className="field-label">{t.title}</h4>
      {sending ? (
        <AiSend settings={settings} task={sending.task} onReply={receive} onCancel={() => setSending(null)} />
      ) : topics && topics.length > 0 ? (
        <>
          <p className="sheet-meta">{t.check}</p>
          <ol className="as-steps">
            {topics.map((x, i) => (
              <li key={i} className="as-step">
                <div className="row-wrap">
                  <input className="input" aria-label={t.name} dir="auto" value={x.name} maxLength={120} onChange={(e) => edit(i, { name: e.target.value })} />
                  {set.codes.some((c) => c.name === x.name.trim()) && <span className="sheet-meta">{t.known}</span>}
                </div>
                <div className="as-pick">
                  {x.answers.map((a) => (
                    <label key={a.id} className="da-check">
                      <input type="checkbox" checked={!x.out.includes(a.id)} onChange={(e) => edit(i, { out: e.target.checked ? x.out.filter((id) => id !== a.id) : [...x.out, a.id] })} />
                      <span dir="auto">{a.text}</span>
                    </label>
                  ))}
                </div>
                <div className="row-wrap">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={!x.name.trim() || kept(x).length === 0}
                    onClick={() => {
                      onChange(withTopic(set, x.name, kept(x).map((a) => a.id)));
                      edit(i, null);
                    }}
                  >
                    {t.accept(kept(x).length)}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => edit(i, null)}>
                    {t.leave}
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <p className="sheet-meta">{aiText[locale].aiText}</p>
        </>
      ) : next.length === 0 ? (
        <p className="sheet-meta">{t.all}</p>
      ) : (
        <>
          {topics && <p role="status">{t.nothing}</p>}
          <p className="sheet-meta">{t.hint(next.length)}</p>
          <div>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setTopics(null);
                setSending({ task: { task: "themes", language: locale, question, topics: set.codes.map((c) => c.name), answers: next.map((a) => a.text) }, answers: next });
              }}
            >
              {t.start}
            </button>
          </div>
        </>
      )}
    </section>
  );
};
