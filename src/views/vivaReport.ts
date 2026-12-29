import { doubtText, kindsIn, vivaText } from "../i18n/viva";
import type { AnalysisReport, ReportBlock } from "../types/dataAnalysis";
import { TOPICS, type Viva, type VivaQuestion } from "./viva";

/** The questions with their numbers and the person's answers, as Word receives them. */
export function buildVivaSheet(questions: VivaQuestion[], answers: Viva, locale: "ar" | "en"): AnalysisReport {
  const t = vivaText[locale];
  const blocks: ReportBlock[] = [];
  const say = (text: string, tone?: "strong" | "note") => blocks.push({ type: "text", text, ...(tone ? { tone } : {}) });
  const kinds = kindsIn(questions, locale);
  if (kinds) {
    say(kinds, "strong");
    say(t.rules, "note");
  }
  let n = 0;
  for (const topic of TOPICS) {
    const those = questions.filter((q) => q.topic === topic);
    if (those.length === 0) continue;
    blocks.push({ type: "heading", level: 2, text: t.topics[topic] });
    for (const q of those) {
      blocks.push({ type: "heading", level: 3, text: `${++n}. ${q.ask}` });
      const [kind, means] = t.kinds[q.kind];
      if (q.kind !== "question") say(`${kind}. ${means}${q.again ? ` ${t.again}` : ""}`, "note");
      const answer = answers[q.id]?.text.split("\n").filter((line) => line.trim()) ?? [];
      say(`${t.answer}:`, "strong");
      if (answer.length > 0) answer.forEach((line) => say(line.trim()));
      else say(t.toWrite);
      if (q.evidence.length > 0) {
        say(`${q.evidence.some((e) => e.doubt) ? t.numbers : t.evidence}:`, "strong");
        for (const [n, { source, doubt, texts }] of q.evidence.entries()) {
          if (source && source.id !== q.evidence[n - 1]?.source?.id) say(`${source.title}:`);
          if (doubt) say(doubtText(doubt, locale), "strong");
          texts.forEach((text) => say(`• ${text}`));
        }
      }
      say(`${t.cover}:`, "strong");
      q.cover.forEach((c) => say(`• ${c}`));
    }
  }
  return { locale, title: t.sheet, paragraphs: [], tables: [], footnotes: [], blocks };
}
