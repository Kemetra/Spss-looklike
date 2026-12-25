import { vivaText } from "../i18n/viva";
import type { AnalysisReport, ReportBlock } from "../types/dataAnalysis";
import { TOPICS, type Viva, type VivaQuestion } from "./viva";

/** The questions with their numbers and the person's answers, as Word receives them. */
export function buildVivaSheet(questions: VivaQuestion[], answers: Viva, locale: "ar" | "en"): AnalysisReport {
  const t = vivaText[locale];
  const blocks: ReportBlock[] = [];
  const say = (text: string, tone?: "strong" | "note") => blocks.push({ type: "text", text, ...(tone ? { tone } : {}) });
  let n = 0;
  for (const topic of TOPICS) {
    const those = questions.filter((q) => q.topic === topic);
    if (those.length === 0) continue;
    blocks.push({ type: "heading", level: 2, text: t.topics[topic] });
    for (const q of those) {
      blocks.push({ type: "heading", level: 3, text: `${++n}. ${q.ask}` });
      const answer = answers[q.id]?.text.split("\n").filter((line) => line.trim()) ?? [];
      say(`${t.answer}:`, "strong");
      if (answer.length > 0) answer.forEach((line) => say(line.trim()));
      else say(t.toWrite);
      if (q.evidence.length > 0) {
        say(`${t.evidence}:`, "strong");
        for (const { source, texts } of q.evidence) {
          if (source) say(`${source.title}:`);
          texts.forEach((text) => say(`• ${text}`));
        }
      }
      say(`${t.cover}:`, "strong");
      q.cover.forEach((c) => say(`• ${c}`));
    }
  }
  return { locale, title: t.sheet, paragraphs: [], tables: [], footnotes: [], blocks };
}
