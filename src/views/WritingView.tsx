import React, { useState } from "react";
import { MessageCircleQuestion, ArrowLeft, ArrowRight, FileSearch, FileText, Files, Library, MessageSquareText, MessagesSquare, Presentation, Languages } from "lucide-react";
import { useI18n } from "../i18n";
import { loadAiSettings } from "../ai";
import { assistantText } from "../i18n/assistant";
import { chapterText } from "../i18n/chapter";
import { commentsText } from "../i18n/comments";
import { papersText } from "../i18n/papers";
import { priorText } from "../i18n/priorStudies";
import { thesisText } from "../i18n/thesis";
import { vivaText } from "../i18n/viva";
import { wordsText } from "../i18n/words";
import type { NavSection } from "../types/domain";
import type { useOutputs } from "./useOutputs";
import "../styles/home.css";

/** Everything that comes after the analysis, in the order of writing, checking and defending. */
export const WritingView: React.FC<{ outputs: ReturnType<typeof useOutputs>; onOpen: (section: NavSection) => void; onSlides: () => void; onAnalyse: () => void }> = ({ outputs, onOpen, onSlides, onAnalyse }) => {
  const { locale, tx, dir } = useI18n();
  const Forward = dir === "rtl" ? ArrowLeft : ArrowRight;
  const some = outputs.items.some((i) => i.kind === "analysis");
  const [ai] = useState(loadAiSettings);
  const go = (section: NavSection) => () => onOpen(section);
  const groups: { title: string; tools: { icon: typeof Files; name: string; what: string; open: () => void; /** It has nothing to work on yet. */ off?: boolean }[] }[] = [
    {
      title: tx("Write", "اكتب"),
      tools: [
        { icon: FileText, name: chapterText[locale].open, what: chapterText[locale].subtitle, open: go("chapter") },
        { icon: Files, name: papersText[locale].open, what: papersText[locale].subtitle, open: go("papers"), off: !some },
        { icon: Library, name: priorText[locale].open, what: priorText[locale].subtitle, open: go("prior"), off: !some && outputs.prior.questions.length === 0 },
        { icon: Languages, name: wordsText[locale].open, what: wordsText[locale].subtitle, open: go("words") },
      ],
    },
    {
      title: tx("Check", "راجع"),
      tools: [
        { icon: FileSearch, name: thesisText[locale].open, what: thesisText[locale].subtitle, open: go("thesis"), off: outputs.items.length === 0 },
        ...(ai.on ? [{ icon: MessageCircleQuestion, name: assistantText[locale].ask.open, what: assistantText[locale].ask.subtitle, open: go("ask"), off: !some }] : []),
        { icon: MessageSquareText, name: commentsText[locale].open, what: commentsText[locale].subtitle, open: go("comments") },
      ],
    },
    {
      title: tx("Defend", "ناقش"),
      tools: [
        { icon: MessagesSquare, name: vivaText[locale].open, what: vivaText[locale].subtitle, open: go("viva"), off: !some },
        { icon: Presentation, name: tx("Defence slides", "شرائح العرض"), what: tx("A PowerPoint file from the results you choose.", "ملف PowerPoint من النتائج التي تختارها."), open: onSlides, off: !some },
      ],
    },
  ];
  return (
    <div className="stack writing">
      <div>
        <h1 className="page-title">{tx("Thesis", "الرسالة")}</h1>
        <p className="page-subtitle">{tx("What comes after the analysis. It works on your results in Output.", "كل ما تحتاجه بعد التحليل، ويعمل على نتائجك في المخرجات.")}</p>
      </div>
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
          <ul className="home-steps">
            {g.tools.map(({ icon: Icon, name, what, open, off }) => (
              <li key={name}>
                <button type="button" onClick={open} disabled={off}>
                  <span className="tile"><Icon size={20} aria-hidden="true" /></span>
                  <span className="writing-tool">
                    <strong>{name}</strong>
                    <span>{what}</span>
                  </span>
                  <Forward size={17} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
};
