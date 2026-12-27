import type { DatasetSummary, Preparation, ThemeSet, WrittenAnswer } from "../types/dataAnalysis";

/** Reading written answers. The app finds and counts words; only the person gives codes. */

/** A text as a search sees it: the spellings of one word that people mix, above all in Arabic, become one. */
export const fold = (text: string) =>
  text
    .normalize("NFKD")
    // Vowel marks and accents, the long dash inside Arabic words, and invisible marks.
    .replace(/[\p{M}\u0640\u200b-\u200f\u202a-\u202e\u2066-\u2069]/gu, "")
    .toLowerCase()
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ىیئ]/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ء/g, "")
    .replace(/ة/g, "ه")
    .replace(/ک/g, "ك")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    // "sooo good" and "جمييييل".
    .replace(/(\p{L})\1{2,}/gu, "$1")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Whether an answer has every word of the search, also inside longer words. */
export function matches(text: string, search: string): boolean {
  const inside = fold(text);
  return fold(search).split(" ").every((word) => inside.includes(word));
}

/** Words that say nothing about the subject. Written for this app; nothing is lost, because the search still finds them. */
const COMMON = new Set(
  (
    "the and for are was were that this with have has had not but you your they them their there from about very just can could would should will what when which who how than then too also our its his her she him been being because but more most some any all only into over out " +
    "في من على علي الي عن مع هذا هذه ذلك التي الذي الذين ان انه انها كان كانت لان لا ما لم لن هو هي هم نحن انا كل بعض جدا قد او ثم حتي اي ايضا غير بين عند بعد قبل اذا عشان علشان اللي ده دي دا مش مفيش فيه فيها كده يكون تكون يوجد هناك ليس لكن ولكن وفي ومن وعلي ولا وما وهو وهي"
  )
    .split(" ")
    .map(fold),
);

/** An Arabic word without "the" and the letters joined before it. */
const stem = (word: string) => word.replace(/^[وفبكل]?ال(?=\p{L}{3})/u, "").replace(/^(?:ولل|لل)(?=\p{L}{3})/u, "");

export interface FrequentWord {
  /** What to search for. */
  search: string;
  /** The most usual way of writing it. */
  word: string;
  people: number;
}

/** The words that most people used. A person who repeats a word counts once. */
export function frequentWords(answers: WrittenAnswer[], most = 24): FrequentWord[] {
  const found = new Map<string, { people: number; spellings: Map<string, number> }>();
  for (const { text, count } of answers) {
    const seen = new Map<string, string>();
    for (const word of text.normalize("NFC").match(/[\p{L}\p{M}\u0640]+/gu) ?? []) {
      const plain = fold(word);
      if (plain.length < 3 || COMMON.has(plain)) continue;
      const search = stem(plain);
      if (!COMMON.has(search) && !seen.has(search)) seen.set(search, word);
    }
    for (const [search, word] of seen) {
      const entry = found.get(search) ?? { people: 0, spellings: new Map<string, number>() };
      entry.people += count;
      entry.spellings.set(word, (entry.spellings.get(word) ?? 0) + count);
      found.set(search, entry);
    }
  }
  return [...found]
    .filter(([, e]) => e.people > 1)
    .sort(([, a], [, b]) => b.people - a.people)
    .slice(0, most)
    .map(([search, e]) => ({ search, people: e.people, word: [...e.spellings].sort((a, b) => b[1] - a[1])[0][0] }));
}

export type Reader = "answers" | "second";

export const emptySet = (column: string): ThemeSet => ({ column, codes: [], answers: {}, second: {} });

/** Adds a code; null when the name is empty or taken. */
export function withCode(set: ThemeSet, name: string): ThemeSet | null {
  const own = name.trim();
  if (own === "" || set.codes.some((c) => c.name === own)) return null;
  return { ...set, codes: [...set.codes, { id: 1 + Math.max(0, ...set.codes.map((c) => c.id)), name: own }] };
}

/** Renames a code; null when the name is empty or taken. */
export function withName(set: ThemeSet, id: number, name: string): ThemeSet | null {
  const own = name.trim();
  if (own === "" || set.codes.some((c) => c.id !== id && c.name === own)) return null;
  return { ...set, codes: set.codes.map((c) => (c.id === id ? { ...c, name: own } : c)) };
}

/** Removes a code. An answer that had only this code must be read again, because "none of them" was never said. */
export function withoutCode(set: ThemeSet, id: number): ThemeSet {
  const cut = (reading: ThemeSet["answers"]) =>
    Object.fromEntries(Object.entries(reading).flatMap(([k, codes]) => (codes.length === 1 && codes[0] === id ? [] : [[k, codes.filter((c) => c !== id)]])));
  return { ...set, codes: set.codes.filter((c) => c.id !== id), answers: cut(set.answers), second: cut(set.second) };
}

/** What one reader says about one answer; undefined takes the answer back to "not read yet". */
export function withReading(set: ThemeSet, reader: Reader, answer: string, codes: number[] | undefined): ThemeSet {
  const reading = { ...set[reader] };
  if (codes) reading[answer] = [...codes].sort((a, b) => a - b);
  else delete reading[answer];
  return { ...set, [reader]: reading };
}

/** Ticks or unticks one code. Without any code left, the answer counts as not read. */
export function toggled(set: ThemeSet, reader: Reader, answer: string, code: number): ThemeSet {
  const now = set[reader][answer] ?? [];
  const next = now.includes(code) ? now.filter((c) => c !== code) : [...now, code];
  return withReading(set, reader, answer, next.length > 0 ? next : undefined);
}

/** The sets with this one in its place; an empty one drops out. */
export function placeSet(sets: ThemeSet[], set: ThemeSet): ThemeSet[] {
  const empty = set.codes.length === 0 && Object.keys(set.answers).length === 0;
  const known = sets.some((s) => s.column === set.column);
  return known ? sets.flatMap((s) => (s.column !== set.column ? [s] : empty ? [] : [set])) : empty ? sets : [...sets, set];
}

/** Columns of the file with written answers that have no codes yet, those with the most different answers first. A column of codes such as 007 holds no answers to read. */
export const writtenColumns = (data: DatasetSummary, preparation: Preparation) =>
  data.columns
    .filter((c) => c.kind === "text" && !c.codes && !c.origin && c.valid > 0 && !preparation.themes?.some((s) => s.column === c.key))
    .sort((a, b) => b.distinct - a.distinct);

/** The columns that a reader's codes became, in the order of the codes. */
export const codeKeys = (set: ThemeSet, reader: Reader) => set.codes.map((c) => `${reader === "answers" ? "T" : "U"}${set.column.slice(1)}x${c.id}`);
