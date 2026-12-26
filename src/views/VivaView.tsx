import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, FileDown, Shuffle, Timer } from "lucide-react";
import { Mixed } from "../components/Mixed";
import { loadAiSettings } from "../ai";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { explainOutputError } from "../i18n/outputs";
import { vivaText } from "../i18n/viva";
import { useLook } from "../look";
import { isLinked } from "./chapter";
import { ExaminerPanel } from "./ExaminerPanel";
import { saveReports } from "./saveReports";
import { FileLanguagePicker, useThesisFiles } from "./thesisFiles";
import { chapterIn, itemsIn, vivaIn } from "./thesisWords";
import type { useOutputs } from "./useOutputs";
import { TOPICS, vivaItems, vivaQuestions } from "./viva";
import { buildVivaSheet } from "./vivaReport";
import "../styles/viva.css";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Counts down once it is started. Nothing is locked at the end: it only tells. */
const AnswerTimer: React.FC<{ minutes: number }> = ({ minutes }) => {
  const { locale } = useI18n();
  const t = vivaText[locale];
  const [end, setEnd] = useState<number | null>(null);
  const [left, setLeft] = useState(minutes * 60);
  useEffect(() => {
    if (end === null) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [end]);
  const over = end !== null && left === 0;
  return (
    <div className="row-wrap">
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => {
          setLeft(minutes * 60);
          setEnd(end === null || over ? Date.now() + minutes * 60_000 : null);
        }}
      >
        <Timer size={15} aria-hidden="true" />
        {end === null || over ? t.start : t.stop}
      </button>
      <span>
        {t.left}: <Mixed className="vv-clock">{clock(left)}</Mixed>
      </span>
      <span role="status">{over && t.over}</span>
    </div>
  );
};

export const VivaView: React.FC<{
  outputs: ReturnType<typeof useOutputs>;
  /** The question that is open; null until the person picks one. */
  at: string | null;
  onGoTo: (id: string) => void;
  onShowResult: (itemId: string) => void;
  onBack: () => void;
}> = ({ outputs, at, onGoTo, onShowResult, onBack }) => {
  const { locale, dir } = useI18n();
  const t = vivaText[locale];
  const look = useLook();
  const { items, chapter, viva, setViva } = outputs;
  const files = useThesisFiles();
  const { words } = files;
  const questionsIn = useCallback((l: "ar" | "en") => vivaQuestions(itemsIn(items, words, l), chapter && chapterIn(chapter, items, words, l), l), [items, chapter, words]);
  const questions = useMemo(() => questionsIn(locale), [questionsIn, locale]);
  const isReady = (id: string) => viva[id]?.ready === true;

  const [ai] = useState(loadAiSettings);
  const [shown, setShown] = useState(false);
  const [minutes, setMinutes] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ file: string } | { error: unknown } | null>(null);

  // The first question that still needs work, until the person picks one.
  const [first] = useState(() => questions.find((q) => !isReady(q.id))?.id ?? null);
  const index = Math.max(0, questions.findIndex((q) => q.id === (at ?? first)));
  const question = questions[index];
  const goTo = (id: string) => {
    onGoTo(id);
    setShown(false);
  };
  const edit = (patch: Partial<{ text: string; ready: boolean }>) => setViva({ ...viva, [question.id]: { ...(viva[question.id] ?? { text: "", ready: false }), ...patch } });
  const surprise = () => {
    const others = questions.filter((q) => q.id !== question.id);
    const open = others.filter((q) => !isReady(q.id));
    const from = open.length > 0 ? open : others;
    goTo(from[Math.floor(Math.random() * from.length)].id);
  };

  const save = async (kind: "docx" | "pdf") => {
    setSaving(true);
    try {
      const file = await files.save({
        title: t.save,
        name: (l) => vivaText[l].sheet,
        ext: kind,
        write: (dest, l, terms) => saveReports(dest, [buildVivaSheet(questionsIn(l), vivaIn(viva, words, l), l)], look, 0, terms),
      });
      if (file) setSaved({ file });
    } catch (error) {
      setSaved({ error });
    } finally {
      setSaving(false);
    }
  };

  const [Back, Forward] = dir === "rtl" ? [ArrowRight, ArrowLeft] : [ArrowLeft, ArrowRight];
  const fromChapter = vivaItems(items, chapter).some((i) => isLinked(chapter, i.id));

  return (
    <div className="stack stack-page">
      <div className="page-header">
        <div>
          <button type="button" className="link th-back" onClick={onBack}>
            <Back size={15} aria-hidden="true" /> {t.back}
          </button>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>

      {!question ? (
        <p className="callout callout-warn">{t.empty}</p>
      ) : (
        <>
          <p className="sheet-meta">{fromChapter ? t.fromChapter : t.fromAll}</p>
          <article className="sheet stack" aria-label={t.place(index + 1, questions.length)}>
            <div className="row-wrap sheet-meta">
              <span>{t.place(index + 1, questions.length)}</span>
              <span>{t.topics[question.topic]}</span>
            </div>
            <h2 className="vv-ask" aria-live="polite">
              <Mixed>{question.ask}</Mixed>
            </h2>
            <div className="row-wrap">
              <label className="row-wrap">
                <span>{t.time}</span>
                <select className="select" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
                  {t.times.map((name, m) => (
                    <option key={m} value={m}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              {minutes > 0 && <AnswerTimer key={`${question.id}|${minutes}`} minutes={minutes} />}
            </div>
            <label className="vv-answer">
              <span>{t.answer}</span>
              <textarea className="textarea" dir={viva[question.id]?.text ? "auto" : undefined} rows={5} placeholder={t.answerHint} value={viva[question.id]?.text ?? ""} onChange={(e) => edit({ text: e.target.value })} />
            </label>
            <div>
              <button type="button" className="btn" aria-expanded={shown} onClick={() => setShown(!shown)}>
                {shown ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                {shown ? t.hide : t.show}
              </button>
            </div>
            {shown && (
              <div className="stack">
                <section>
                  <h3 className="vv-part">{t.evidence}</h3>
                  {question.evidence.length === 0 ? (
                    <p>{t.noEvidence}</p>
                  ) : (
                    question.evidence.map(({ source, texts }) => (
                      <div key={source?.id ?? ""} className="vv-source">
                        {source && (
                          <button type="button" className="link" onClick={() => onShowResult(source.id)} title={t.see}>
                            <Mixed>{source.title}</Mixed>
                          </button>
                        )}
                        <ul className="vv-list">
                          {texts.map((text) => (
                            <li key={text}>
                              <Mixed>{text}</Mixed>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))
                  )}
                </section>
                <section>
                  <h3 className="vv-part">{t.cover}</h3>
                  <ul className="vv-list">
                    {question.cover.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </section>
              </div>
            )}
            {ai.on && <ExaminerPanel key={`${question.id}|${locale}`} settings={ai} question={question} answer={viva[question.id]?.text ?? ""} />}
            <label className="da-check">
              <input type="checkbox" checked={isReady(question.id)} onChange={(e) => edit({ ready: e.target.checked })} />
              <span>{t.ready}</span>
            </label>
            <div className="row-wrap">
              <button type="button" className="btn" onClick={() => goTo(questions[index - 1].id)} disabled={index === 0}>
                <Back size={15} aria-hidden="true" />
                {t.previous}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => goTo(questions[index + 1].id)} disabled={index === questions.length - 1}>
                {t.next}
                <Forward size={15} aria-hidden="true" />
              </button>
              <button type="button" className="btn" onClick={surprise} disabled={questions.length < 2}>
                <Shuffle size={15} aria-hidden="true" />
                {t.random}
              </button>
            </div>
          </article>

          <section className="sheet stack">
            <div>
              <h2 className="sheet-title">{t.all}</h2>
              <p className="sheet-meta" role="status">
                {t.readyCount(questions.filter((q) => isReady(q.id)).length, questions.length)}
              </p>
            </div>
            {TOPICS.filter((topic) => questions.some((q) => q.topic === topic)).map((topic) => (
              <div key={topic}>
                <h3 className="vv-part">{t.topics[topic]}</h3>
                <ul className="vv-list vv-all">
                  {questions.filter((q) => q.topic === topic).map((q) => (
                    <li key={q.id}>
                      <button
                        type="button"
                        className="link"
                        aria-current={q.id === question.id ? "true" : undefined}
                        onClick={() => {
                          goTo(q.id);
                          document.querySelector(".main-content")?.scrollTo({ top: 0 });
                        }}
                      >
                        <Mixed>{q.ask}</Mixed>
                      </button>
                      {isReady(q.id) && (
                        <span className="vv-ready">
                          <Check size={14} aria-hidden="true" /> {t.isReady}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <FileLanguagePicker />
            {api.isTauri() && (
              <div className="row-wrap">
                <button type="button" className="btn" onClick={() => save("docx")} disabled={saving}>
                  <FileDown size={15} aria-hidden="true" />
                  {saving ? t.saving : t.save}
                </button>
                <button type="button" className="btn" onClick={() => save("pdf")} disabled={saving}>
                  <FileDown size={16} aria-hidden="true" />
                  PDF
                </button>
              </div>
            )}
            {saved && ("file" in saved ? <p role="status">{t.saved(saved.file)}</p> : <p className="callout callout-err" role="alert">{explainOutputError(saved.error, locale)}</p>)}
          </section>
        </>
      )}
    </div>
  );
};
