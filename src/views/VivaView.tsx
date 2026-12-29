import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Shuffle, Timer } from "lucide-react";
import { loadAiSettings } from "../ai";
import { Mixed } from "../components/Mixed";
import { PageHeader } from "../components/PageHeader";
import { PaperHead } from "../components/PaperHead";
import { PickList } from "../components/PickList";
import { WorkPanes } from "../components/WorkPanes";
import { useI18n } from "../i18n";
import { doubtText, kindsIn, vivaText } from "../i18n/viva";
import { useLook } from "../look";
import { isLinked } from "./chapter";
import { ExaminerPanel } from "./ExaminerPanel";
import { questionsForAi } from "./questionsForAi";
import { saveReports } from "./saveReports";
import { useThesisSave } from "./thesisFiles";
import type { AnalysisItem } from "./outputs";
import type { PlanLine } from "../types/dataAnalysis";
import { analysesIn } from "./papers";
import { chapterIn, itemsIn, vivaIn } from "./thesisWords";
import type { useOutputs } from "./useOutputs";
import { TOPICS, vivaItems, vivaQuestions } from "./viva";
import { buildVivaSheet } from "./vivaReport";
import { wideClaimsIn } from "./wideClaims";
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
  /** The written thesis, while it is open for checking. */
  lines: PlanLine[] | null;
  /** The question that is open; null until the person picks one. */
  at: string | null;
  onGoTo: (id: string) => void;
  onShowResult: (itemId: string) => void;
  onBack: () => void;
}> = ({ outputs, lines, at, onGoTo, onShowResult, onBack }) => {
  const { locale, dir } = useI18n();
  const t = vivaText[locale];
  const look = useLook();
  const { items, chapter, viva, setViva } = outputs;
  const { files, save: write, saving, saved } = useThesisSave();
  const { words } = files;
  const claims = useMemo(() => wideClaimsIn(lines, chapter, analysesIn(items)), [lines, chapter, items]);
  const questionsIn = useCallback((l: "ar" | "en") => vivaQuestions(itemsIn(items, words, l), chapter && chapterIn(chapter, items, words, l), l, claims), [items, chapter, words, claims]);
  const questions = useMemo(() => questionsIn(locale), [questionsIn, locale]);
  const shownItems = useMemo(() => itemsIn(items, words, locale), [items, words, locale]);
  const isReady = (id: string) => viva[id]?.ready === true;

  const [ai] = useState(loadAiSettings);
  const [shown, setShown] = useState(false);
  const [minutes, setMinutes] = useState(0);
  const top = useRef<HTMLElement | null>(null);

  // The first question that still needs work, until the person picks one.
  const [first] = useState(() => questions.find((q) => !isReady(q.id))?.id ?? null);
  const index = Math.max(0, questions.findIndex((q) => q.id === (at ?? first)));
  const question = questions[index];
  const last = index === questions.length - 1;
  const sources = useMemo(() => shownItems.filter((i): i is AnalysisItem => i.kind === "analysis" && question.evidence.some((e) => e.source?.id === i.id)), [shownItems, question]);
  /** The question as the assistant reads it: without the answers that only one person gave. */
  const forAi = useMemo(() => {
    if (!ai.on || !question) return null;
    return questionsForAi(chapter && chapterIn(chapter, items, words, locale), shownItems, locale, words.names, claims).find((q) => q.id === question.id) ?? null;
  }, [ai.on, question, chapter, items, words, locale, shownItems, claims]);
  const goTo = (id: string) => {
    onGoTo(id);
    setShown(false);
    top.current?.scrollIntoView?.({ block: "start" });
  };
  const edit = (patch: Partial<{ text: string; ready: boolean }>) => setViva({ ...viva, [question.id]: { ...(viva[question.id] ?? { text: "", ready: false }), ...patch } });
  const surprise = () => {
    const others = questions.filter((q) => q.id !== question.id);
    const open = others.filter((q) => !isReady(q.id));
    const from = open.length > 0 ? open : others;
    goTo(from[Math.floor(Math.random() * from.length)].id);
  };

  const save = (kind: "docx" | "pdf") =>
    write({
      title: t.sheet,
      name: (l) => vivaText[l].sheet,
      ext: kind,
      write: (dest, l, terms) => saveReports(dest, [buildVivaSheet(questionsIn(l), vivaIn(viva, words, l), l)], look, 0, terms),
    });

  const [Back, Forward] = dir === "rtl" ? [ArrowRight, ArrowLeft] : [ArrowLeft, ArrowRight];
  const fromChapter = vivaItems(items, chapter).some((i) => isLinked(chapter, i.id));

  const head = (
    <PageHeader title={t.title} subtitle={question ? (fromChapter ? t.fromChapter : t.fromAll) : t.subtitle} back={{ label: t.back, onClick: onBack }} />
  );
  if (!question)
    return (
      <div className="stack stack-page">
        {head}
        <p className="callout callout-warn">{t.empty}</p>
      </div>
    );

  const setup = (
    <div className="cw-outline">
      {head}
      <p className="pick-count" role="status">
        {t.readyCount(questions.filter((q) => isReady(q.id)).length, questions.length)}
      </p>
      {kindsIn(questions, locale) && (
        <p className="sheet-meta vv-kinds">
          <Mixed>{kindsIn(questions, locale)}</Mixed>. {t.rules}
        </p>
      )}
      <PickList
        label={t.all}
        current={question.id}
        onPick={goTo}
        groups={TOPICS.map((topic) => ({ title: t.topics[topic], picks: questions.filter((q) => q.topic === topic).map((q) => ({ id: q.id, name: q.ask, state: [q.kind !== "question" && t.kinds[q.kind][0], isReady(q.id) && t.isReady].filter(Boolean).join(locale === "ar" ? "، " : ", "), done: isReady(q.id) })) }))}
      />
    </div>
  );

  return (
    <div className="stack stack-page an-page">
      <WorkPanes setupLabel={t.outline} setup={setup} strip={t.title} place="viva" done>
        <section ref={top} aria-label={t.title}>
          <PaperHead
            says={t.topics[question.topic]}
            only={t.only}
            files={[{ name: "PDF", save: () => void save("pdf") }, { name: t.save, save: () => void save("docx") }]}
            saving={saving && t.saving}
            saved={saved}
            later={!last}
          />
          <article className="stack pick-open" aria-label={t.place(index + 1, questions.length)}>
            <p className="sheet-meta">{t.place(index + 1, questions.length)}</p>
            <div className="stack" aria-live="polite">
              <h2 className="pick-title vv-question">
                <Mixed>{question.ask}</Mixed>
              </h2>
              <div className={`vv-kind vv-is-${question.kind}`}>
                <p>
                  <strong>{t.kinds[question.kind][0]}.</strong> {t.kinds[question.kind][1]}
                  {question.again && ` ${t.again}`}
                </p>
                <p className="sheet-meta">
                  {t.asks} {t.eyes[question.eye]}.
                </p>
              </div>
            </div>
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
                  <h3 className="vv-part">{question.evidence.some((e) => e.doubt) ? t.numbers : t.evidence}</h3>
                  {question.evidence.length === 0 ? (
                    <p>{t.noEvidence}</p>
                  ) : (
                    question.evidence.map(({ source, doubt, texts }, n, every) => (
                      <div key={`${source?.id}|${doubt}`} className="vv-source">
                        {source && source.id !== every[n - 1]?.source?.id && (
                          <button type="button" className="link" onClick={() => onShowResult(source.id)} title={t.see}>
                            <Mixed>{source.title}</Mixed>
                          </button>
                        )}
                        {doubt && <p className="vv-doubt">{doubtText(doubt, locale)}</p>}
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
            {forAi && <ExaminerPanel key={`${question.id}|${locale}`} settings={ai} question={forAi} answer={viva[question.id]?.text ?? ""} sources={sources} />}
            <label className="da-check">
              <input type="checkbox" checked={isReady(question.id)} onChange={(e) => edit({ ready: e.target.checked })} />
              <span>{t.ready}</span>
            </label>
            <div className="pick-move">
              <button type="button" className="btn" onClick={() => goTo(questions[index - 1].id)} disabled={index === 0}>
                <Back size={15} aria-hidden="true" />
                {t.previous}
              </button>
              <button type="button" className={last ? "btn" : "btn btn-primary"} onClick={() => goTo(questions[index + 1].id)} disabled={last}>
                {t.next}
                <Forward size={15} aria-hidden="true" />
              </button>
              <button type="button" className="btn" onClick={surprise} disabled={questions.length < 2}>
                <Shuffle size={15} aria-hidden="true" />
                {t.random}
              </button>
            </div>
          </article>
        </section>
      </WorkPanes>
    </div>
  );
};
