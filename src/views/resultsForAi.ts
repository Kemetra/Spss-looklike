import { resultForAi as plainly } from "../ai";
import { aiText } from "../i18n/ai";
import type { AiResultText } from "../types/ai";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { tableKeys, type Chapter, type ChapterChange, type LinkedResult } from "./chapter";
import { withoutLoneValues, type Instead } from "./oneAnswer";
import type { AnalysisItem, OutputItem } from "./outputs";
import { withoutPeople, withoutRareAnswers } from "./ownWords";
import { settledLinks } from "./thesisWords";

const wordsFor = (locale: "ar" | "en"): Instead => ({ one: aiText[locale].oneAnswer, unknown: aiText[locale].unknownAnswer, own: aiText[locale].ownAnswer });

const LETTER = /[\p{L}\p{M}\p{N}]/u;
/** Whether a text has this word, and not only a longer word with the same letters. */
function hasWord(text: string, word: string): boolean {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) if (!LETTER.test(text[at - 1] ?? "") && !LETTER.test(text[at + word.length] ?? "")) return true;
  return false;
}
/** The title that a result has in the list, without the names of `files`, which the app itself writes into it when a result is repeated on another file. Null when it repeats one of the answers that are left out: the title of the app stands for it then. */
function titleForAi(title: string | null, files: string[], answers: string[], locale: "ar" | "en"): string | null {
  const plain = files.reduce((text, file) => (file ? text.replaceAll(file, aiText[locale].dataFile(null)) : text), title ?? "");
  return plain && !answers.some((a) => a.length > 2 && /\p{L}/u.test(a) && hasWord(plain, a)) ? plain : null;
}
/** The answers that no result may name, from all results. */
const answersIn = (items: OutputItem[], locale: "ar" | "en") => [...new Set(items.flatMap((i) => (i.kind === "analysis" ? withoutRareAnswers(i, wordsFor(locale), true).names : [])))];
/** The names of the files behind all results. */
const filesOf = (items: OutputItem[]) => [...new Set(items.flatMap((i) => (i.kind === "analysis" ? [i.result, ...(i.earlier ?? []).map((e) => e.result)] : [])).map((r) => r.fileName))];

/** A result as the assistant reads it: what the screen shows, without the name of the file, without tables of persons, without answers in people's own words and with other words for an answer that only one person gave (`ownWords.ts`). */
export function resultForAi(item: Pick<AnalysisItem, "result" | "made">, locale: "ar" | "en"): AiResultText {
  const t = aiText[locale];
  // The names change before the report is written, so that no sentence has to be searched for them.
  const rare = withoutRareAnswers(item, wordsFor(locale));
  const lone = withoutLoneValues(rare.result);
  const { report, hidden } = withoutPeople(buildReport(lone.result, locale), item);
  const text = plainly(report, item.result.fileName);
  return { ...text, notes: [...text.notes, ...(hidden || rare.hidden || lone.hidden ? [t.ownAnswersOut] : []), ...(rare.unknown ? [t.unknownAnswers] : [])] };
}

/** Saved results as the assistant reads them: what the screen shows, without the name of the file and without tables of persons. */
export function resultsForAi(items: OutputItem[], locale: "ar" | "en"): { item: AnalysisItem; text: AiResultText }[] {
  const files = filesOf(items);
  // A title can also repeat an answer that another result shows.
  const answers = answersIn(items, locale);
  return items.flatMap((item) => {
    // The numbers of a table that is put together go with their own results.
    if (item.kind !== "analysis" || item.result.joined) return [];
    const text = resultForAi(item, locale);
    if (text.tables.length === 0) return [];
    // The person's reason and title say what the numbers are for.
    return [{ item, text: { ...text, title: titleForAi(item.title, files, answers, locale) ?? text.title } }];
  });
}

/** A chapter and its results with other words for an answer that only one person gave, without answers in people's own words, single cells and names of files, for sentences that the app writes about them. What the decisions rest on is settled before, in the names that were there. */
export function studyWithoutRare(chapter: Chapter | null, items: OutputItem[], locale: "ar" | "en"): { chapter: Chapter | null; items: OutputItem[] } {
  const t = aiText[locale];
  const instead = wordsFor(locale);
  const fileOf = (r: DataAnalysisResult) => `${r.fileName}|${r.sheet ?? ""}`;
  const files = [...new Set(items.flatMap((i) => (i.kind === "analysis" ? [i.result, ...(i.result.joined?.sources ?? []).map((s) => s.result)] : [])).filter((r) => r.fileName).map(fileOf))];
  const [named, answers] = [filesOf(items), answersIn(items, locale)];
  const plain = (of: DataAnalysisResult, made: AnalysisItem["made"]): DataAnalysisResult => {
    const { result } = withoutLoneValues(withoutRareAnswers({ result: of, made }, instead, true).result);
    const file = files.indexOf(fileOf(of));
    // The results behind a table that was put together, whose notes the chapter tells.
    const sources = of.joined?.sources.map((s) => ({ ...s, result: plain(s.result, items.find((i): i is AnalysisItem => i.id === s.id && i.kind === "analysis")?.made ?? null) }));
    return {
      ...result,
      ...(file >= 0 && { fileName: t.dataFile(files.length > 1 ? file + 1 : null), sheet: null }),
      ...(of.joined && sources && { joined: { ...of.joined, sources } }),
      // What was mended in single cells tells what single people wrote there.
      preparation: { ...result.preparation, mended: [] },
      dataName: undefined,
    };
  };
  const changed = items.map((item): OutputItem => (item.kind === "analysis" ? { ...item, title: titleForAi(item.title, named, answers, locale), result: plain(item.result, item.made) } : item));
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
