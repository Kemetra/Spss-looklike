import { resultForAi as plainly } from "../ai";
import { aiText } from "../i18n/ai";
import type { AiResultText } from "../types/ai";
import type { AnalysisReport } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { withoutPeople } from "./ownWords";

/** A result as the assistant reads it: what the screen shows, without the name of the file, without tables of persons and without answers in people's own words (`ownWords.ts`). */
export function resultForAi(shown: AnalysisReport, item: Pick<AnalysisItem, "result" | "made">, locale: "ar" | "en"): AiResultText {
  const { report, hidden } = withoutPeople(shown, item);
  const text = plainly(report, item.result.fileName);
  return hidden ? { ...text, notes: [...text.notes, aiText[locale].ownAnswersOut] } : text;
}

/** Saved results as the assistant reads them: what the screen shows, without the name of the file and without tables of persons. */
export const resultsForAi = (items: OutputItem[], locale: "ar" | "en"): { item: AnalysisItem; text: AiResultText }[] =>
  items.flatMap((item) => {
    // The numbers of a table that is put together go with their own results.
    if (item.kind !== "analysis" || item.result.joined) return [];
    const text = resultForAi(buildReport(item.result, locale), item, locale);
    if (text.tables.length === 0) return [];
    // The person's reason and title say what the numbers are for.
    return [{ item, text: { ...text, title: item.title ?? text.title } }];
  });
