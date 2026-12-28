import React, { useEffect, useRef, useState } from "react";
import { Check, HelpCircle } from "lucide-react";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { GuideFacts } from "../views/CataloguePanel";
import { follow, isAdvice, type Advice } from "../views/chooser";
import "../styles/papers.css";

const words = {
  en: { open: "Which analysis do I need?", title: "Which analysis do I need?", close: "Close", answers: "Your answers", change: "Change this answer", fits: "This one fits", use: "Use this analysis", again: "Start over", then: "Nothing runs yet. You choose the columns next.", blind: "These questions do not look at your data or your results. They know only what you answered. If your plan names another method, follow the plan or ask your supervisor.", none: "None of these is your question? Do not take the nearest one. Close this and look through the list of analyses. If you know the name of the method, write it in the search: for many methods that the app does not have, it says so and why. Or ask your supervisor which method is meant." },
  ar: { open: "أي تحليل أحتاج؟", title: "أي تحليل أحتاج؟", close: "أغلق", answers: "إجاباتك", change: "غيّر هذه الإجابة", fits: "هذا هو المناسب", use: "استخدم هذا التحليل", again: "ابدأ من جديد", then: "لن يعمل شيء الآن. بعدها تختار الأعمدة.", blind: "هذه الأسئلة لا تنظر إلى بياناتك ولا إلى نتائجك، ولا تعرف إلا ما أجبت به. وإذا كانت خطتك تذكر طريقة أخرى فالتزم بالخطة أو اسأل المشرف.", none: "لا يوجد بينها سؤالك؟ لا تختر الأقرب. أغلق هذه الأسئلة وابحث في قائمة التحليلات. وإن كنت تعرف اسم الطريقة فاكتبه في البحث، فهو يذكر لكثير من الطرق التي ليست في البرنامج أنها ليست فيه، ولماذا. أو اسأل المشرف عن الطريقة المقصودة." },
};

/** Plain questions that end at an analysis, with the reason. It only fills in the choice; it never runs anything. */
export const Chooser: React.FC<{ /** Open from the start. */ start?: boolean; onUse: (advice: Advice) => void }> = ({ start = false, onUse }) => {
  const { locale } = useI18n();
  const w = words[locale];
  const n = locale === "ar" ? 1 : 0;
  const [open, setOpen] = useState(start);
  const [answers, setAnswers] = useState<number[]>([]);
  const head = useRef<HTMLHeadingElement | null>(null);
  const moved = useRef(false);
  // The button that was pressed is gone, so the keyboard and the reader go on from the new question.
  useEffect(() => {
    if (open && moved.current) head.current?.focus();
    moved.current = true;
  }, [open, answers]);

  const at = follow(answers);
  const trail = answers.map((a, i) => {
    const q = follow(answers.slice(0, i));
    return isAdvice(q) ? "" : q.options[a].text[n];
  });
  const kinds = dataAnalysisText[locale].kinds;

  if (!open)
    return (
      <button type="button" className="btn pp-choose" onClick={() => setOpen(true)}>
        <HelpCircle size={15} aria-hidden="true" />
        {w.open}
      </button>
    );
  return (
    <section className="pp-chooser stack" aria-label={w.title}>
      <div className="out-head">
        <strong className="out-grow">{w.title}</strong>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            setOpen(false);
            setAnswers([]);
          }}
        >
          {w.close}
        </button>
      </div>
      {trail.length > 0 && (
        <ol className="pp-trail" aria-label={w.answers}>
          {trail.map((text, i) => (
            <li key={i}>
              <button type="button" className="link" title={w.change} onClick={() => setAnswers(answers.slice(0, i))}>
                {text}
              </button>
            </li>
          ))}
        </ol>
      )}
      <h3 ref={head} tabIndex={-1} className="pp-ask">
        {isAdvice(at) ? `${w.fits}: ${kinds[at.kind][0]}` : at.ask[n]}
      </h3>
      {isAdvice(at) ? (
        <>
          <p>{at.why[n]}</p>
          {at.also && <p className="sheet-meta">{at.also[n]}</p>}
          <p className="sheet-meta">{w.blind}</p>
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onUse(at);
                setOpen(false);
                setAnswers([]);
              }}
            >
              <Check size={15} aria-hidden="true" />
              {w.use}
            </button>
            <button type="button" className="btn" onClick={() => setAnswers([])}>
              {w.again}
            </button>
          </div>
          <p className="sheet-meta">{w.then}</p>
          <GuideFacts kind={at.kind} />
        </>
      ) : (
        <div className="pp-options">
          {at.options.map((o, i) => (
            <button key={i} type="button" className="pp-option" onClick={() => setAnswers([...answers, i])}>
              <strong>{o.text[n]}</strong>
              {o.example && <span className="sheet-meta">{o.example[n]}</span>}
            </button>
          ))}
          <p className="sheet-meta">{w.none}</p>
        </div>
      )}
    </section>
  );
};
