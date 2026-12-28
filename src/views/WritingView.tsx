import React, { useMemo, useState } from "react";
import { FileSearch, FileText, Files, Languages, Library, ListChecks, MessageCircleQuestion, MessageSquareText, MessagesSquare, Presentation } from "lucide-react";
import { loadAiSettings } from "../ai";
import { PageHeader } from "../components/PageHeader";
import { PageIndex, type IndexEntry } from "../components/PageIndex";
import { useI18n } from "../i18n";
import { assistantText } from "../i18n/assistant";
import { chapterText } from "../i18n/chapter";
import { commentsText } from "../i18n/comments";
import { papersText } from "../i18n/papers";
import { priorText } from "../i18n/priorStudies";
import { toReportText } from "../i18n/toReport";
import { thesisText } from "../i18n/thesis";
import { vivaText } from "../i18n/viva";
import { wordsText } from "../i18n/words";
import type { DatasetSummary, PlanLine } from "../types/dataAnalysis";
import type { NavSection } from "../types/domain";
import { useThesisNames } from "./thesisFiles";
import { usePlansNow } from "./plansNow";
import { thesisProgress, type ThesisPart } from "./thesisProgress";
import type { useOutputs } from "./useOutputs";

/** Everything that comes after the analysis, in the order of writing, checking and defending, and how far each part is. */
export const WritingView: React.FC<{ outputs: ReturnType<typeof useOutputs>; data: DatasetSummary | null; lines: PlanLine[] | null; onOpen: (section: NavSection) => void; onSlides: () => void; onAnalyse: () => void }> = ({ outputs, data, lines, onOpen, onSlides, onAnalyse }) => {
  const { locale, tx } = useI18n();
  const [ai] = useState(loadAiSettings);
  const { found } = useThesisNames();
  const plans = usePlansNow();
  const some = outputs.items.some((i) => i.kind === "analysis");
  const { items, chapter, papers, prior, words, comments, viva, reported } = outputs;
  const progress = useMemo(() => thesisProgress({ items, chapter, papers, prior, words, comments, viva, reported, data, plans }, found, locale, lines), [items, chapter, papers, prior, words, comments, viva, reported, data, plans, found, locale, lines]);
  const waits = tx("Needs a saved result", "يحتاج إلى نتيجة محفوظة");
  const tool = (id: ThesisPart | "thesis" | "ask", icon: IndexEntry["icon"], name: string, what: string, open: () => void, off = false): IndexEntry => ({
    id, icon, name, what, open, off, state: off ? waits : id === "thesis" || id === "ask" ? undefined : progress[id],
  });
  const go = (section: NavSection) => () => onOpen(section);
  const groups: { title: string; tools: IndexEntry[] }[] = [
    {
      title: tx("Write", "اكتب"),
      tools: [
        tool("chapter", FileText, chapterText[locale].open, tx("Each hypothesis with its result, its tables and its decision, in a Word file.", "كل فرض بنتيجته وجداوله وقراره، في ملف Word."), go("chapter")),
        tool("papers", Files, papersText[locale].open, tx("The method, the references, the definitions and a plain summary, written from your results.", "المنهج والمراجع وجدول التعريفات وشرح مبسط، مكتوبة من نتائجك."), go("papers"), !some),
        tool("prior", Library, priorText[locale].open, tx("Who agrees with your results and who differs, in a table for the discussion.", "من يتفق مع نتائجك ومن يختلف، في جدول لفصل المناقشة."), go("prior"), !some && prior.questions.length === 0),
        tool("words", Languages, wordsText[locale].open, tx("Each name in both languages, and the words that your supervisor prefers.", "كل اسم باللغتين، والكلمات التي يفضلها مشرفك."), go("words")),
      ],
    },
    {
      title: tx("Check", "راجع"),
      tools: [
        tool("thesis", FileSearch, thesisText[locale].open, tx("Compares the numbers in the tables of your Word file with your saved results.", "يقارن أرقام الجداول في ملف Word بنتائجك المحفوظة."), go("thesis"), items.length === 0),
        ...(ai.on ? [tool("ask", MessageCircleQuestion, assistantText[locale].ask.open, assistantText[locale].ask.subtitle, go("ask"), !some)] : []),
        tool("reporting", ListChecks, toReportText[locale].open, toReportText[locale].what, go("reporting")),
        tool("comments", MessageSquareText, commentsText[locale].open, tx("Every comment in the Word file becomes a task, with what you did about it.", "كل تعليق في ملف Word يصبح مهمة، ومعها ما فعلته."), go("comments")),
      ],
    },
    {
      title: tx("Defend", "ناقش"),
      tools: [
        tool("viva", MessagesSquare, vivaText[locale].open, tx("Questions that the committee may ask about your own results.", "أسئلة قد تسألها اللجنة عن نتائجك أنت."), go("viva"), !some),
        tool("slides", Presentation, tx("Defence slides", "شرائح العرض"), tx("A PowerPoint file from the results you choose.", "ملف PowerPoint من النتائج التي تختارها."), onSlides, !some),
      ],
    },
  ];
  return (
    <div className="stack writing">
      <PageHeader title={tx("Thesis", "الرسالة")} subtitle={tx("What comes after the analysis. It works on your results in Output.", "كل ما تحتاجه بعد التحليل، ويعمل على نتائجك في المخرجات.")} />
      {!some && (
        <div className="callout callout-info qn-hint">
          <span>{tx("Some of these need a saved result. Run an analysis first.", "بعض هذه الأدوات يحتاج إلى نتيجة محفوظة. شغّل تحليلًا أولًا.")}</span>
          <button type="button" className="btn btn-sm" onClick={onAnalyse}>
            {tx("Go to Analysis", "اذهب إلى التحليل")}
          </button>
        </div>
      )}
      {groups.map((g) => (
        <section key={g.title} className="writing-group">
          <h2>{g.title}</h2>
          <PageIndex entries={g.tools} />
        </section>
      ))}
    </div>
  );
};
