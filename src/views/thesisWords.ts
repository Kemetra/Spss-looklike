import type { AnalysisReport, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { isObject } from "./analysisChoices";
import { isOpen, needsDirection, resolve, type Chapter, type Hypothesis } from "./chapter";
import type { Desk } from "./comments";
import type { OutputItem } from "./outputs";
import { namesOf, type Papers } from "./papers";
import type { PriorBoard } from "./priorStudies";
import type { Viva } from "./viva";
import { namesApart } from "./ways";

/** What one thesis says in its own way: the language of its files, its names in both languages, and the words of its supervisor. */
export type Locale = "ar" | "en";
/** "screen": the files follow the language of the app. */
export const FILE_LANGUAGES = ["screen", "ar", "en", "both"] as const;
export type FileLanguage = (typeof FILE_LANGUAGES)[number];

/** A name or a text as the person wrote it, and how it reads in each language. An empty one is shown as it was written. */
export interface NamePair {
  name: string;
  ar: string;
  en: string;
}
/** A word that the app writes, and the one that stands in its place. */
export interface TermPair {
  from: string;
  to: string;
}
export interface ThesisWords {
  language: FileLanguage;
  names: NamePair[];
  terms: TermPair[];
}
export const NO_WORDS: ThesisWords = { language: "screen", names: [], terms: [] };

const text = (x: unknown) => (typeof x === "string" ? x : "");
const list = (x: unknown) => (Array.isArray(x) ? x.filter(isObject) : []);

/** What was saved. What cannot be read is left out, so it never keeps the results from opening. */
export function readWords(raw: unknown): ThesisWords {
  if (!isObject(raw)) return NO_WORDS;
  const seen = new Set<string>();
  return {
    language: FILE_LANGUAGES.find((l) => l === raw.language) ?? "screen",
    names: list(raw.names)
      .map((n) => ({ name: text(n.name), ar: text(n.ar), en: text(n.en) }))
      .filter((n) => n.name && (n.ar || n.en) && !seen.has(n.name) && seen.add(n.name)),
    terms: list(raw.terms).map((t) => ({ from: text(t.from), to: text(t.to) })),
  };
}

export const fileLocales = (language: FileLanguage, screen: Locale): Locale[] => (language === "both" ? ["ar", "en"] : [language === "screen" ? screen : language]);

const ARABIC = /\p{Script=Arabic}/u;
const LETTER = /\p{L}/u;
/** The language that a text is written in; null for numbers and signs. */
export const languageOf = (s: string): Locale | null => (ARABIC.test(s) ? "ar" : LETTER.test(s) ? "en" : null);

/** Writes one text of the person in the wanted language. */
export type Say = (text: string) => string;
export const AS_IS: Say = (s) => s;
export function sayIn({ names }: ThesisWords, locale: Locale): Say {
  const known = new Map(names.filter((n) => n[locale].trim()).map((n) => [n.name, n[locale].trim()]));
  return known.size === 0 ? AS_IS : (s) => known.get(s) ?? known.get(s.trim()) ?? s;
}

/** These hold marks for the app and never a text that people read. */
const MARKS = new Set(["key", "id", "code", "fileName", "sheet", "fileSha256", "sha256", "rVersion", "appVersion", "ranAt", "analysis", "method", "task", "base", "extraction", "rotation", "rule", "type", "kind", "itemId", "addedAt", "replacedAt", "studyId", "finding", "token", "picked"]);

const walkTexts = (value: unknown, say: Say): unknown => {
  if (typeof value === "string") return say(value);
  if (Array.isArray(value)) return value.map((x) => walkTexts(x, say));
  return isObject(value) ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, MARKS.has(k) ? v : walkTexts(v, say)])) : value;
};

/** The names in this result that would read like another one in it. */
export function clashing(value: unknown, say: Say): Set<string> {
  const from = new Map<string, Set<string>>();
  walkTexts(value, (s) => {
    const to = say(s);
    from.set(to, (from.get(to) ?? new Set()).add(s));
    return s;
  });
  return new Set([...from.values()].filter((all) => all.size > 1).flatMap((all) => [...all]));
}

/** Two names that would read the same in one result stay as they are there: otherwise two rows could not be told apart. */
export function sayWithin(value: unknown, say: Say): Say {
  const clashes = say === AS_IS ? null : clashing(value, say);
  return clashes?.size ? (s) => (clashes.has(s) ? s : say(s)) : say;
}

/** The same thing with every whole text of the person in the wanted language. Keys and marks stay. */
export const translated = <T>(value: T, say: Say): T => (say === AS_IS ? value : (walkTexts(value, sayWithin(value, say)) as T));

/** `all`: the whole list, when `items` are some of it, so that each has the name that it has there. */
export function itemsIn(items: OutputItem[], words: ThesisWords, locale: Locale, all: OutputItem[] = items): OutputItem[] {
  const say = sayIn(words, locale);
  const names = namesApart(all, locale);
  const told = names.size === 0 ? items : items.map((item) => (names.has(item.id) ? { ...item, apart: say(names.get(item.id)!) } : item));
  if (say === AS_IS) return told;
  return told.map((item) => {
    const title = item.title && say(item.title);
    if (item.kind === "text") return { ...item, title, text: say(item.text) };
    if (item.kind !== "analysis") return { ...item, title };
    // What was asked of R, and the earlier numbers, belong to the file as it is.
    return { ...item, title, result: translated(item.result, say), aiDraft: item.aiDraft && say(item.aiDraft), ...(item.why && { why: say(item.why) }) };
  });
}

/** The results of a hypothesis with the findings that it rests on, so that other names change nothing in its decision. */
export const settledLinks = (h: Pick<Hypothesis, "text" | "results" | "kind">, items: OutputItem[], locale: Locale): Chapter["before"] =>
  h.results.map((l) => {
    const [found] = resolve([l], items, h.text, locale, h.kind);
    // The translated text may not show that the hypothesis names a direction.
    return { ...l, findings: l.findings ?? (found && !isOpen(found) ? found.chosen.map((f) => f.key) : null), ...(found && needsDirection(found, h.text) && { asked: true as const }) };
  });

/** The chapter with the person's texts in the wanted language. What its decisions rest on is settled before, in the words that were written. */
export function chapterIn(chapter: Chapter, items: OutputItem[], words: ThesisWords, locale: Locale): Chapter {
  const say = sayIn(words, locale);
  if (say === AS_IS) return chapter;
  const links = (all: Chapter["before"]) =>
    all.map((l) => {
      const item = items.find((i) => i.id === l.itemId);
      const here = item?.kind === "analysis" ? sayWithin(item.result, say) : say;
      return { ...l, skip: l.skip.map((key) => key.split("|").map(here).join("|")) };
    });
  return {
    ...chapter,
    title: say(chapter.title),
    before: links(chapter.before),
    hypotheses: chapter.hypotheses.map((h) => ({ ...h, text: say(h.text), comment: say(h.comment), results: links(settledLinks(h, items, locale)) })),
  };
}

export const papersIn = (papers: Papers, words: ThesisWords, locale: Locale): Papers => {
  const say = sayIn(words, locale);
  return { ...papers, study: say(papers.study), author: say(papers.author), place: say(papers.place) };
};

/** The open file and its preparation, as the page of definitions reads them. The keys stay. */
export function dataIn(data: DatasetSummary, preparation: Preparation, words: ThesisWords, locale: Locale): [DatasetSummary, Preparation] {
  const wanted = sayIn(words, locale);
  if (wanted === AS_IS) return [data, preparation];
  const say = sayWithin(data.columns.map((c) => c.name), wanted);
  const texts = <A extends { text: string }>(answers: A[]) => answers.map((a) => ({ ...a, text: wanted(a.text) }));
  // A column keeps its name in the file, and the translation is its meaning.
  const inWords = (c: DataColumn): DataColumn => ({
    ...c,
    description: c.description?.trim() ? wanted(c.description) : say(c.name) === c.name ? c.description : say(c.name),
    answers: texts(c.answers),
    ...(c.unit && { unit: wanted(c.unit) }),
    ...(c.allNames && { allNames: texts(c.allNames) }),
    ...(c.noAnswer && { noAnswer: c.noAnswer.map((code) => (typeof code === "object" && "text" in code && code.name ? { ...code, name: wanted(code.name) } : code)) }),
    origin: c.origin?.type === "coded" ? { ...c.origin, answers: texts(c.origin.answers) } : c.origin,
  });
  const { joined } = data;
  return [{ ...data, columns: data.columns.map(inWords), ...(joined?.before && { joined: { ...joined, before: joined.before.map(inWords) } }) }, { ...preparation, axes: preparation.axes.map((a) => ({ ...a, name: say(a.name) })) }];
}

export const vivaIn = (viva: Viva, words: ThesisWords, locale: Locale): Viva => {
  const say = sayIn(words, locale);
  return Object.fromEntries(Object.entries(viva).map(([id, a]) => [id, { ...a, text: say(a.text) }]));
};

/** The person's own replies. What the supervisor wrote stays in their words. */
export const deskIn = (desk: Desk, words: ThesisWords, locale: Locale): Desk => {
  const say = sayIn(words, locale);
  return desk.map((c) => ({ ...c, reply: say(c.reply) }));
};

/** The board with the person's texts in the wanted language. A question still knows what it was about. */
export function boardIn(board: PriorBoard, items: OutputItem[], words: ThesisWords, locale: Locale): PriorBoard {
  const say = sayIn(words, locale);
  if (say === AS_IS) return board;
  const subject = ({ subject: s, itemId }: PriorBoard["questions"][number]) => {
    const item = items.find((i) => i.id === itemId);
    const here = item?.kind === "analysis" ? sayWithin(item.result, say) : say;
    try {
      const [analysis, names, directed] = JSON.parse(s) as [string, string[], boolean];
      return JSON.stringify([analysis, names.map(here), directed]);
    } catch {
      return s;
    }
  };
  return {
    studies: board.studies.map((s) => ({ ...s, name: say(s.name), sample: say(s.sample), tool: say(s.tool) })),
    questions: board.questions.map((q) => ({ ...q, subject: subject(q), entries: q.entries.map((e) => ({ ...e, note: say(e.note) })) })),
  };
}

export type NameGroup = "columns" | "titles" | "hypotheses" | "texts" | "data";
export interface FoundName {
  name: string;
  group: NameGroup;
  /** Of the person's own language, so the pair needs only the other one. */
  written: Locale | null;
}

/** Every name and text of the person that can stand in a file, in the order of the output, each once. */
export function namesIn({ items, chapter, papers, prior, viva, comments, data }: { items: OutputItem[]; chapter: Chapter | null; papers: Papers; prior: PriorBoard; viva: Viva; comments: Desk; data: DatasetSummary | null }): FoundName[] {
  const found = new Map<string, FoundName>();
  const add = (group: NameGroup) => (s: string | null | undefined) => {
    const name = s?.trim();
    // A number needs no translation.
    if (name && languageOf(name) && !found.has(name)) found.set(name, { name, group, written: languageOf(name) });
  };
  for (const h of chapter?.hypotheses ?? []) {
    add("hypotheses")(h.text);
    add("texts")(h.comment);
  }
  add("titles")(chapter?.title);
  [papers.study, papers.author, papers.place].forEach(add("titles"));
  for (const item of items) {
    add("titles")(item.title);
    if (item.kind === "text") add("texts")(item.text);
    if (item.kind !== "analysis") continue;
    add("texts")(item.why);
    add("texts")(item.aiDraft);
    const { result: r } = item;
    [r, ...(r.joined?.sources ?? []).map((s) => s.result)].flatMap(namesOf).forEach(add("columns"));
    // The person's own words in a table that is put together.
    [r.joined?.title, r.joined?.note, ...(r.joined?.sources ?? []).map((s) => s.name)].forEach(add("texts"));
  }
  for (const q of prior.questions) q.entries.forEach((e) => add("texts")(e.note));
  prior.studies.forEach((s) => [s.sample, s.tool].forEach(add("texts")));
  Object.values(viva).forEach((a) => add("texts")(a.text));
  comments.forEach((c) => add("texts")(c.reply));
  // The rest of the open file: these can stand in the definitions, and be translated before their first result.
  for (const c of [...(data?.columns ?? []), ...(data?.joined?.before ?? [])]) [c.name, c.description, c.unit, ...(c.allNames ?? []).map((a) => a.text), ...(c.noAnswer ?? []).map((code) => (typeof code === "object" && "text" in code ? code.name : null)), ...(c.labelled ? c.answers.map((a) => a.text) : [])].forEach(add("data"));
  return [...found.values()];
}

/** The names that would stand in the other language in a file of this one. */
export const missingIn = (found: FoundName[], words: ThesisWords, locale: Locale): FoundName[] => {
  const known = new Map(words.names.map((n) => [n.name, n]));
  return found.filter((f) => f.group !== "data" && f.written !== null && f.written !== locale && !known.get(f.name)?.[locale].trim());
};

/** The names that stay as they were written in some result, because another one there would read the same. */
export function clashesIn(items: OutputItem[], words: ThesisWords, locale: Locale): string[] {
  const say = sayIn(words, locale);
  if (say === AS_IS) return [];
  const all = new Set(items.flatMap((i) => (i.kind === "analysis" ? [...clashing(i.result, say)] : [])));
  return [...all].filter((s) => say(s) !== s);
}

export function setName(words: ThesisWords, name: string, locale: Locale, value: string): ThesisWords {
  const old = words.names.find((n) => n.name === name) ?? { name, ar: "", en: "" };
  const next = { ...old, [locale]: value };
  const others = words.names.filter((n) => n.name !== name);
  return { ...words, names: next.ar.trim() || next.en.trim() ? [...others, next] : others };
}

/** A column of names, copied from a sheet, goes into the cells one under another. */
export const linesOf = (pasted: string) => pasted.replace(/\r?\n$/, "").split(/\r?\n/).map((line) => line.split("\t")[0].trim());
export const setNames = (words: ThesisWords, names: string[], locale: Locale, values: string[]): ThesisWords => names.slice(0, values.length).reduce((w, name, i) => setName(w, name, locale, values[i]), words);

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Puts the supervisor's words in place of the app's, as whole words. In Arabic a word may follow one of و ف ب ك ل,
 * and ل before ال is written لل. `names` are the person's own, which stay as they are.
 */
export function termsFor(words: ThesisWords, locale: Locale, names: Iterable<string> = []): Say {
  const pairs = words.terms.map((t) => ({ from: t.from.trim(), to: t.to.trim() })).filter((t) => t.from && t.to && t.from !== t.to && languageOf(t.from) === locale);
  if (pairs.length === 0) return AS_IS;
  const forms = new Map<string, string>();
  const put = (from: string, to: string) => !forms.has(from) && forms.set(from, to);
  for (const { from, to } of pairs) {
    put(from, to);
    if (locale === "ar") {
      for (const c of ["و", "ف", "ب", "ك", "ول", "ل"]) {
        const joins = c.endsWith("ل") && from.startsWith("ال");
        put(joins ? `${c}ل${from.slice(2)}` : c + from, c.endsWith("ل") && to.startsWith("ال") ? `${c}ل${to.slice(2)}` : c + to);
      }
    } else {
      const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
      put(capital(from), capital(to));
    }
  }
  const longestFirst = (all: Iterable<string>) => [...all].sort((a, b) => b.length - a.length).map(escaped).join("|");
  // Only names that hold one of the words can be changed by mistake.
  const any = new RegExp(longestFirst(pairs.map((p) => p.from)), "iu");
  const lines = [...names].flatMap((n) => n.split("\n")).map((n) => n.trim());
  // A column that is called just like the word itself says nothing more than the word.
  const kept = [...new Set(lines)].filter((n) => any.test(n) && !forms.has(n));
  const word = "\\p{L}\\p{M}\\p{N}";
  const parts = [...(kept.length > 0 ? [`(?<own>${longestFirst(kept)})(?![${word}])`] : []), `(?<![${word}])(?<term>${longestFirst(forms.keys())})(?![${word}])`];
  const all = new RegExp(parts.join("|"), "gu");
  return (s) =>
    s.replace(all, (found, ...rest) => {
      const { term } = rest.at(-1) as { term?: string };
      return term === undefined ? found : forms.get(term)!;
    });
}

/** These say how a part looks or what it points at, not what it says. */
const PLAN = new Set(["type", "locale", "tone", "id", "style"]);
/** The names that the app itself gives to the columns and rows of a table. */
const isNames = (key: string, value: unknown) => key === "of" && isObject(value) && "columns" in value;
/** A drawing in the supervisor's words, or anything else that is ready to be shown. */
export function withTerms<T>(value: T, say: Say): T {
  if (say === AS_IS) return value;
  const walk = (x: unknown): unknown => {
    if (typeof x === "string") return say(x);
    if (Array.isArray(x)) return x.map(walk);
    if (!isObject(x)) return x;
    // Code, pictures and the sources of a method are not the app's words. A drawing gets them when it is drawn.
    if (x.type === "code" || x.type === "image" || x.type === "source" || x.type === "figure") return x;
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, PLAN.has(k) || isNames(k, v) ? v : walk(v)]));
  };
  return walk(value) as T;
}
/** A finished report in the supervisor's words. Its drawings get them when they are drawn. */
export function reportWith(report: AnalysisReport, say: Say): AnalysisReport {
  if (say === AS_IS) return report;
  const { figures, more, printout, sources, ...rest } = report;
  return {
    ...withTerms(rest, say),
    ...(sources ? { sources } : {}),
    ...(figures ? { figures } : {}),
    ...(more ? { more: { ...withTerms({ ...more, figures: [] }, say), figures: more.figures } } : {}),
    ...(printout ? { printout: { ...withTerms({ ...printout, figures: [] }, say), figures: printout.figures } } : {}),
  };
}
