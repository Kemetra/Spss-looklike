import { resultForAi as plainly } from "../ai";
import { aiText } from "../i18n/ai";
import type { AiResultText } from "../types/ai";
import { buildReport } from "./analysisReport";
import { tableKeys, type Chapter, type ChapterChange, type LinkedResult } from "./chapter";
import type { AnalysisItem, OutputItem } from "./outputs";
import { withoutPeople, withoutRareAnswers } from "./ownWords";
import { settledLinks } from "./thesisWords";

/** A result as the assistant reads it: what the screen shows, without the name of the file, without tables of persons, without answers in people's own words and with other words for an answer that only one person gave (`ownWords.ts`). */
export function resultForAi(item: Pick<AnalysisItem, "result" | "made">, locale: "ar" | "en"): AiResultText {
  const t = aiText[locale];
  // The names change before the report is written, so that no sentence has to be searched for them.
  const rare = withoutRareAnswers(item, { one: t.oneAnswer, unknown: t.unknownAnswer });
  const { report, hidden } = withoutPeople(buildReport(rare.result, locale), item);
  const text = plainly(report, item.result.fileName);
  return { ...text, notes: [...text.notes, ...(hidden || rare.hidden ? [t.ownAnswersOut] : []), ...(rare.unknown ? [t.unknownAnswers] : [])] };
}

/** Saved results as the assistant reads them: what the screen shows, without the name of the file and without tables of persons. */
export const resultsForAi = (items: OutputItem[], locale: "ar" | "en"): { item: AnalysisItem; text: AiResultText }[] =>
  items.flatMap((item) => {
    // The numbers of a table that is put together go with their own results.
    if (item.kind !== "analysis" || item.result.joined) return [];
    const text = resultForAi(item, locale);
    if (text.tables.length === 0) return [];
    // The person's reason and title say what the numbers are for.
    return [{ item, text: { ...text, title: item.title ?? text.title } }];
  });

/** A chapter and its results with other words for an answer that only one person gave, without answers in people's own words, single cells and names of files, for sentences that the app writes about them. What the decisions rest on is settled before, in the names that were there. */
export function studyWithoutRare(chapter: Chapter | null, items: OutputItem[], locale: "ar" | "en"): { chapter: Chapter | null; items: OutputItem[] } {
  const t = aiText[locale];
  const files = [...new Set(items.flatMap((i) => (i.kind === "analysis" && i.result.fileName ? [`${i.result.fileName}|${i.result.sheet ?? ""}`] : [])))];
  const changed = items.map((item): OutputItem => {
    if (item.kind !== "analysis") return item;
    const { result } = withoutRareAnswers(item, { one: t.oneAnswer, unknown: t.unknownAnswer, own: t.ownAnswer });
    const file = files.indexOf(`${result.fileName}|${result.sheet ?? ""}`);
    // What was mended in single cells tells what single people wrote there.
    return { ...item, result: { ...result, ...(file >= 0 && { fileName: t.dataFile(files.length > 1 ? file + 1 : null), sheet: null }), preparation: { ...result.preparation, mended: [] } } };
  });
  const links = (all: LinkedResult[]) =>
    all.map((l) => {
      const at = items.findIndex((i) => i.id === l.itemId);
      const [was, now] = [items[at], changed[at]];
      if (was?.kind !== "analysis" || now?.kind !== "analysis") return l;
      const [before, after] = [tableKeys(was.result), tableKeys(now.result)];
      return { ...l, skip: l.skip.map((key) => after[before.indexOf(key)] ?? key) };
    });
  return {
    items: changed,
    chapter: chapter && {
      ...chapter,
      ...(chapter.changes && { changes: chapter.changes.map((c) => changeForAi(c, locale)) }),
      before: links(chapter.before),
      hypotheses: chapter.hypotheses.map((h) => ({ ...h, results: links(settledLinks(h, items, locale)) })),
    },
  };
}

/** A change of the data: nobody knows how many people gave each of the answers that were put together. */
export function changeForAi(change: ChapterChange, locale: "ar" | "en"): ChapterChange {
  const t = aiText[locale];
  return {
    ...change,
    out: change.out.map((o) => (o.count === 1 && !o.side ? { ...o, text: t.oneAnswer(null) } : o)),
    joined: change.joined.map((j) => ({ ...j, texts: j.texts.map((_, i) => t.unknownAnswer(j.texts.length > 1 ? i + 1 : null)) })),
  };
}
