import { resultForAi as plainly } from "../ai";
import { DATA_EXTENSIONS } from "../api/client";
import { aiText } from "../i18n/ai";
import type { AiResultText } from "../types/ai";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { tableKeys, type Chapter, type ChapterChange, type LinkedResult } from "./chapter";
import { alikeTexts, withOtherNumbers, withoutLoneDoubts, type Instead } from "./oneAnswer";
import type { AnalysisItem, OutputItem } from "./outputs";
import { withoutPeople, withoutRareAnswers } from "./ownWords";
import { settledLinks, type NamePair } from "./thesisWords";

const wordsFor = (locale: "ar" | "en"): Instead => ({ one: aiText[locale].oneAnswer, unknown: aiText[locale].unknownAnswer, own: aiText[locale].ownAnswer });

/** The words of a text as two people could write them: without marks, in small letters, with one space between. */
const plainWords = (text: string) =>
  text.normalize("NFKC").toLowerCase().replace(/[\u064b-\u0652\u0640\u200e\u200f\u2066-\u2069]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
const LETTER = "\\p{L}\\p{M}\\p{N}";
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Such an answer tells nothing of who gave it, and stands in many titles. */
const COMMON = new Set(["other", "others", "none", "yes", "no", "all", "أخرى", "آخر", "غير ذلك", "نعم", "لا", "لا شيء", "الكل"].map(plainWords));
/** Whether a text repeats an answer, and not only a longer word with the same letters. In Arabic the article, "and" and short prepositions are written onto a word. */
function repeats(text: string, answer: string): boolean {
  const word = plainWords(answer);
  if (!/\p{L}/u.test(word) || COMMON.has(word)) return false;
  // Two letters are also a word of every sentence, such as "it" beside "IT".
  if (word.length < 3) return /^\p{Lu}{2}$/u.test(answer.trim()) && new RegExp(`(?<![${LETTER}])${answer.trim()}(?![${LETTER}])`, "u").test(text);
  const words = word.split(" ").map((w) => (/^\p{Script=Arabic}/u.test(w) ? `[وف]?(?:[بك]?(?:ال)?|لل?)${escaped(/^ال../.test(w) ? w.slice(2) : w)}` : escaped(w)));
  return new RegExp(`(?<![${LETTER}])${words.join(" ")}(?![${LETTER}])`, "u").test(plainWords(text));
}
/** What the app writes behind a title when a result is repeated on another file, also for a file that no result in the list has any more. */
const ENDING = `\\.(?:${DATA_EXTENSIONS.join("|")})`;
const FILE_BEHIND = new RegExp(`\\(.+${ENDING}\\)`, "giu");
/** Another name of a file: nobody can tell where it begins. */
const FILE_ALONE = new RegExp(`${ENDING}(?![${LETTER}])`, "iu");

/** What the titles of results must not repeat. */
interface Private {
  /** The names of files, the longest first, because one can end with another. */
  files: string[];
  answers: string[];
}
function privateIn(items: OutputItem[], locale: "ar" | "en", names: NamePair[]): Private {
  const all = items.flatMap((i): Pick<AnalysisItem, "result" | "made">[] => (i.kind === "analysis" ? [i, ...[...(i.earlier ?? []), ...(i.result.joined?.sources ?? [])].map(({ result }) => ({ result, made: i.made }))] : []));
  const answers = new Set(all.flatMap((i) => withoutRareAnswers(i, wordsFor(locale), true).names));
  // The person can have given an answer a name in the other language, and the title keeps the one that it was written with.
  for (const n of names) if ([n.name, n.ar, n.en].some((x) => x.trim() && answers.has(x))) [n.name, n.ar, n.en].forEach((x) => answers.add(x));
  return { files: [...new Set(all.map((i) => i.result.fileName))].filter(Boolean).sort((a, b) => b.length - a.length), answers: [...answers].filter((a) => a.trim()) };
}
/** The title that a result has in the list, without names of files. Null when it repeats one of the answers that are left out, or holds the name of another file: the title of the app stands for it then. */
function titleForAi(title: string | null, { files, answers }: Private, locale: "ar" | "en"): string | null {
  const file = aiText[locale].dataFile(null);
  const plain = files.reduce((text, name) => text.replaceAll(name, file), title ?? "").replace(FILE_BEHIND, `(${file})`);
  return plain && !FILE_ALONE.test(plain) && !answers.some((a) => repeats(plain, a)) ? plain : null;
}

/** A result as the assistant reads it: what the screen shows, without the name of the file, without tables of persons, without answers in people's own words and with other words for an answer that only one person gave (`ownWords.ts`). */
export function resultForAi(item: Pick<AnalysisItem, "result" | "made">, locale: "ar" | "en"): AiResultText {
  const t = aiText[locale];
  // The names change before the report is written, so that no sentence has to be searched for them.
  const written = (result: DataAnalysisResult) => {
    const rare = withoutRareAnswers({ result, made: item.made }, wordsFor(locale));
    const { report, hidden } = withoutPeople(buildReport(rare.result, locale), { result, made: item.made });
    return { rare, hidden, text: plainly(report, result.fileName) };
  };
  const told = withoutLoneDoubts(item.result);
  const { rare, hidden, text: whole } = written(told);
  const other = withOtherNumbers(told);
  const text = other === told ? whole : alike(whole, written(other).text);
  return { ...text, notes: [...text.notes, ...(hidden || rare.hidden || JSON.stringify(text) !== JSON.stringify(whole) ? [t.ownAnswersOut] : []), ...(rare.unknown ? [t.unknownAnswers] : [])] };
}

/** Whether two cells hold one number. The same number can have fewer digits beside another one. */
const sameCell = (a: string, b: string | undefined) => a === b || (b !== undefined && [a, b].every((c) => /^-?[\d.,]+$/.test(c)) && Math.abs(Number(a.replaceAll(",", "")) - Number(b.replaceAll(",", ""))) < 0.01);

/** What a result says whatever the numbers of a lone person are (`withOtherNumbers`). A cell that rests on them is empty. */
function alike(text: AiResultText, other: AiResultText): AiResultText {
  const tables = text.tables.flatMap((t, i) => {
    const o = other.tables[i];
    if (o?.title !== t.title || o.columns.join("\n") !== t.columns.join("\n")) return [];
    // Two questions can have rows of the same name, and the rows of a table can stand in the order of their numbers.
    const nth = (rows: typeof t.rows, n: number) => rows.slice(0, n).filter((r) => r.label === rows[n].label).length;
    const beside = (n: number) => o.rows.filter((r) => r.label === t.rows[n].label)[nth(t.rows, n)]?.cells;
    return [{ ...t, rows: t.rows.map((r, n) => ({ ...r, cells: r.cells.map((c, at) => (sameCell(c, beside(n)?.[at]) ? c : "")) })) }];
  });
  return { ...text, tables, notes: alikeTexts(text.notes, other.notes).filter(Boolean) };
}

/** Saved results as the assistant reads them: what the screen shows, without the name of the file and without tables of persons. */
export function resultsForAi(items: OutputItem[], locale: "ar" | "en", /** What the person calls things in each language. */ names: NamePair[] = []): { item: AnalysisItem; text: AiResultText }[] {
  // A title can also repeat an answer that another result shows.
  const hidden = privateIn(items, locale, names);
  return items.flatMap((item) => {
    // The numbers of a table that is put together go with their own results.
    if (item.kind !== "analysis" || item.result.joined) return [];
    const text = resultForAi(item, locale);
    if (text.tables.length === 0) return [];
    // The person's reason and title say what the numbers are for.
    return [{ item, text: { ...text, title: titleForAi(item.title, hidden, locale) ?? text.title } }];
  });
}

/** A chapter and its results with other words for an answer that only one person gave, without answers in people's own words, single cells and names of files, for sentences that the app writes about them. What the decisions rest on is settled before, in the names that were there. It still has the numbers of a person who stands alone: what is written from it goes through `fromStudy`. `other`: with other numbers in their place. */
export function studyWithoutRare(chapter: Chapter | null, items: OutputItem[], locale: "ar" | "en", names: NamePair[] = [], other = false): { chapter: Chapter | null; items: OutputItem[] } {
  const t = aiText[locale];
  const instead = wordsFor(locale);
  const fileOf = (r: DataAnalysisResult) => `${r.fileName}|${r.sheet ?? ""}`;
  const files = [...new Set(items.flatMap((i) => (i.kind === "analysis" ? [i.result, ...(i.result.joined?.sources ?? []).map((s) => s.result)] : [])).filter((r) => r.fileName).map(fileOf))];
  const hidden = privateIn(items, locale, names);
  const plain = (all: DataAnalysisResult, made: AnalysisItem["made"]): DataAnalysisResult => {
    const of = withoutLoneDoubts(all, true);
    const { result } = withoutRareAnswers({ result: other ? withOtherNumbers(of) : of, made }, instead, true);
    const file = files.indexOf(fileOf(of));
    // The results behind a table that was put together, whose notes the chapter tells.
    const sources = of.joined?.sources.map((s) => ({ ...s, name: titleForAi(s.name, hidden, locale), result: plain(s.result, items.find((i): i is AnalysisItem => i.id === s.id && i.kind === "analysis")?.made ?? null) }));
    return {
      ...result,
      ...(file >= 0 && { fileName: t.dataFile(files.length > 1 ? file + 1 : null), sheet: null }),
      ...(of.joined && sources && { joined: { ...of.joined, sources } }),
      // What was mended in single cells tells what single people wrote there.
      preparation: { ...result.preparation, mended: [] },
      dataName: undefined,
    };
  };
  const changed = items.map((item): OutputItem => (item.kind === "analysis" ? { ...item, title: titleForAi(item.title, hidden, locale), result: plain(item.result, item.made) } : item));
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

const standsAlone = (items: OutputItem[]) => items.some((i) => i.kind === "analysis" && [i.result, ...(i.result.joined?.sources ?? []).map((s) => s.result)].some((r) => withOtherNumbers(r) !== r));
/** What the app writes about a study for the assistant. `alike` keeps of the first text what also stands in the second, which was written with other numbers where a person stands alone. */
export function fromStudy<T>(chapter: Chapter | null, items: OutputItem[], locale: "ar" | "en", names: NamePair[], write: (study: ReturnType<typeof studyWithoutRare>) => T, alike: (text: T, other: T) => T): T {
  const text = write(studyWithoutRare(chapter, items, locale, names));
  return standsAlone(items) ? alike(text, write(studyWithoutRare(chapter, items, locale, names, true))) : text;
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
