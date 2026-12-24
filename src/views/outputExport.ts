import { outputsText } from "../i18n/outputs";
import type { AnalysisReport } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import type { OutputItem } from "./outputs";

type Locale = "ar" | "en";

export function titleOf(item: OutputItem, locale: Locale): string {
  if (item.title) return item.title;
  if (item.kind === "analysis") return buildReport(item.result, locale).title;
  return item.text.trim().split("\n")[0].slice(0, 60) || outputsText[locale].note;
}

/** The entries as Word and Excel receive them: what the page shows, in the same order. */
export function reportsOf(items: OutputItem[], locale: Locale): AnalysisReport[] {
  return items.map((item) => {
    const title = titleOf(item, locale);
    if (item.kind === "text") {
      return { locale, title, paragraphs: item.text.split("\n").filter((line) => line.trim()), tables: [], footnotes: [] };
    }
    const report = buildReport(item.result, locale);
    const draft = item.aiDraft ? [outputsText[locale].aiDraft, ...item.aiDraft.split("\n").filter((line) => line.trim())] : [];
    return { ...report, title, paragraphs: [...report.paragraphs, ...draft] };
  });
}
