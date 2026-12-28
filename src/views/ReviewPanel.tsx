import React, { useMemo, useState } from "react";
import type { AiSettingsValue } from "../ai";
import { AiSend } from "../components/AiSend";
import { CopyButton } from "../components/CopyButton";
import { NumberOwners } from "../components/NumberOwners";
import { Segments, UnverifiedNumbers, plainText } from "../components/Segments";
import { useI18n } from "../i18n";
import { aiText } from "../i18n/ai";
import { assistantText } from "../i18n/assistant";
import type { AiReply, AiResultText, AiSegment, AiTask } from "../types/ai";
import type { AnalysisReport } from "../types/dataAnalysis";
import { ownersIn } from "./numbersInAiText";
import type { AnalysisItem } from "./outputs";
import "../styles/assistant.css";

/** The sentences of a chapter as it will be written, one paragraph after another. */
export const paragraphsOf = (report: AnalysisReport): string[] =>
  (report.blocks ?? []).flatMap((b) => (b.type === "text" && b.text.trim() ? [b.text.replace(/[\u200e\u200f\u2066-\u2069]/g, "").trim()] : []));

/** Looks for sentences that claim more than the numbers. It shows them and changes nothing. */
export const ReviewPanel: React.FC<{
  settings: AiSettingsValue;
  /** The chapter that the app would write; null while it has nothing in it. */
  report: AnalysisReport | null;
  results: AiResultText[];
  /** The same results as they were calculated, to see whose each number is. */
  sources: AnalysisItem[];
  /** The place where it stands has its title already. */
  bare?: boolean;
}> = ({ settings, report, results, sources, bare = false }) => {
  const { locale } = useI18n();
  const t = assistantText[locale].review;
  const own = useMemo(() => (report ? paragraphsOf(report) : []), [report]);
  const [mode, setMode] = useState<"chapter" | "pasted">(own.length > 0 ? "chapter" : "pasted");
  const [pasted, setPasted] = useState("");
  const [task, setTask] = useState<Extract<AiTask, { task: "review" }> | null>(null);
  const [found, setFound] = useState<{ reply: Extract<AiReply, { type: "review" }>; text: string } | null>(null);
  const paragraphs = mode === "chapter" ? own : pasted.split("\n").map((p) => p.trim()).filter(Boolean);
  const text = paragraphs.join("\n");
  /** Whose the numbers of each finding are, read after what stands before the sentence. */
  const owners = useMemo(
    () =>
      (found?.reply.findings ?? []).map((f) => {
        const paragraph = found!.text.split("\n")[f.paragraph - 1] ?? "";
        const before = paragraph.slice(0, Math.max(0, paragraph.indexOf(f.quote)));
        const said = (of: AiSegment[]) => of.map((s) => s.text).join("");
        return { why: ownersIn(said(f.why), sources, locale, `${before} ${f.quote}`), better: ownersIn(said(f.better), sources, locale, before) };
      }),
    [found, sources, locale],
  );

  const receive = (reply: AiReply) => {
    if (reply.type === "review" && task) setFound({ reply, text: task.paragraphs.join("\n") });
    setTask(null);
  };

  return (
    <section className={bare ? "stack" : "sheet stack"} aria-label={bare ? undefined : t.title}>
      <div>
        {!bare && <h2 className="sheet-title">{t.title}</h2>}
        <p className="sheet-meta">{t.hint}</p>
      </div>
      {own.length > 0 && (
        <div className="row-wrap" role="radiogroup" aria-label={t.title}>
          {(["chapter", "pasted"] as const).map((m) => (
            <label key={m} className="da-check">
              <input type="radio" name="as-review" checked={mode === m} disabled={task !== null} onChange={() => setMode(m)} />
              <span>{t.modes[m]}</span>
            </label>
          ))}
        </div>
      )}
      {mode === "pasted" && (
        <label className="da-field">
          <span>{t.pasted}</span>
          <textarea className="textarea" rows={6} maxLength={30000} dir="auto" value={pasted} disabled={task !== null} onChange={(e) => setPasted(e.target.value)} />
        </label>
      )}
      <p className="sheet-meta">{t.from}</p>
      {task ? (
        <AiSend settings={settings} task={task} onReply={receive} onCancel={() => setTask(null)} />
      ) : (
        <div>
          <button type="button" className="btn" disabled={paragraphs.length === 0} onClick={() => setTask({ task: "review", language: locale, paragraphs, results })}>
            {t.start}
          </button>
        </div>
      )}
      {found && !task && (
        <div className="stack" role="status">
          <p>{found.reply.findings.length === 0 ? t.nothing : t.found(found.reply.findings.length)}</p>
          {found.text !== text && <p className="callout callout-warn">{t.old}</p>}
          {found.reply.dropped > 0 && <p className="sheet-meta">{t.dropped(found.reply.dropped)}</p>}
          <ol className="as-steps">
            {found.reply.findings.map((f, i) => (
              <li key={i} className="as-step">
                <strong>{t.kinds[f.kind]}</strong>
                <blockquote className="as-quote" dir="auto">
                  {f.quote}
                </blockquote>
                <p dir="auto">
                  <Segments of={f.why} />
                </p>
                <UnverifiedNumbers numbers={f.why.filter((s) => s.unverified).map((s) => s.text)} />
                <NumberOwners found={owners[i].why} marked={f.why.filter((s) => s.unverified).map((s) => s.text)} retold />
                {f.better.length > 0 && (
                  <>
                    <p className="sheet-meta">{t.better}</p>
                    <p className="as-sentence" dir="auto">
                      <Segments of={f.better} />
                    </p>
                    <UnverifiedNumbers numbers={f.better.filter((s) => s.unverified).map((s) => s.text)} />
                    <NumberOwners found={owners[i].better} marked={f.better.filter((s) => s.unverified).map((s) => s.text)} />
                    <div className="row-wrap">
                      <CopyButton text={plainText(f.better)} />
                    </div>
                  </>
                )}
              </li>
            ))}
          </ol>
          {found.reply.findings.length > 0 && <p className="sheet-meta">{aiText[locale].aiText}</p>}
        </div>
      )}
    </section>
  );
};
