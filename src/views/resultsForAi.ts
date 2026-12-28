import { resultForAi } from "../ai";
import type { AiResultText } from "../types/ai";
import { buildReport } from "./analysisReport";
import type { AnalysisItem, OutputItem } from "./outputs";

/** Saved results as the assistant reads them: what the screen shows, without the name of the file and without tables of persons. */
export const resultsForAi = (items: OutputItem[], locale: "ar" | "en"): { item: AnalysisItem; text: AiResultText }[] =>
  items.flatMap((item) => {
    // The numbers of a table that is put together go with their own results.
    if (item.kind !== "analysis" || item.result.joined) return [];
    const text = resultForAi(buildReport(item.result, locale), item.result.fileName);
    if (text.tables.length === 0) return [];
    // The person's reason and title say what the numbers are for.
    return [{ item, text: { ...text, title: item.title ?? text.title } }];
  });
