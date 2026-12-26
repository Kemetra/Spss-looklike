import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { olderScores, spareColumns } from "./foundScores";
import { isUsualAnswer, plainText } from "./questionnaire";

/** Finds the columns of a file in a sentence, in Arabic and in English, from their names and their answers. What could be two columns is neither. */

export interface Word {
  /** As it reads in the sentence. */
  raw: string;
  plain: string;
  /** The readings of the word without what is joined to it: "وبالرضا" is also "رضا". */
  stems: Set<string>;
  /** A comma, a bracket or another mark stands after it. */
  ends: boolean;
}

/** Words that stay as they are, because without their ending they would be another word. */
const WHOLE = new Set(["جنسيه", "الجنسيه"]);
const ENDINGS = ["يات", "يه", "ات", "ين", "ون", "هم", "ها", "ه", "ي", "ك"];
const isArabic = (word: string) => /[\u0621-\u064a]/.test(word);

/** A word without its ending, so that "المهني" and "المهنية", or "scores" and "score", are one. */
function stem(word: string): string {
  if (WHOLE.has(word)) return word;
  if (!isArabic(word)) return /[^s]s$/.test(word) && word.length > 3 ? word.replace(/ies$/, "y").replace(/s$/, "") : word;
  // "التزامًا" is "التزام"; a short word such as "رضا" ends in this letter itself.
  if (word.endsWith("ا") && word.length > 5) return stem(word.slice(0, -1));
  const ending = ENDINGS.find((e) => word.endsWith(e) && word.length - e.length >= 3);
  return ending ? word.slice(0, -ending.length) : word;
}

/** What is joined to the front of an Arabic word: "and", "by", "for", "like" and "the". */
const JOINED = /^([وف]?[بلك]?)(ال|(?<=ل)ل)?(?=.{2})/;
/** The letters before the word that `match` found: "ب" for "بالرضا". */
export function leadOf(word: Word, found: string): string {
  if (!isArabic(word.plain) || stem(word.plain) === found) return "";
  const [, letters = "", the] = JOINED.exec(word.plain) ?? [];
  const cuts = the ? [letters] : [letters, letters.slice(0, 1)];
  return cuts.find((cut) => stem(word.plain.slice(cut.length + (the?.length ?? 0))) === found) ?? "";
}

export function stemsOf(plain: string): Set<string> {
  if (!isArabic(plain)) return new Set([stem(plain)]);
  const [, letters = "", the = ""] = JOINED.exec(plain) ?? [];
  const cuts = new Set([0, letters.length + the.length, ...(the ? [] : [1].filter(() => letters.length > 0))]);
  return new Set([...cuts].filter((n) => n === 0 || plain.length - n >= (the ? 2 : 3)).map((n) => stem(plain.slice(n))));
}

/** The words of a sentence. */
export const wordsIn = (text: string): Word[] =>
  [...text.normalize("NFKC").matchAll(/([\p{L}\p{N}\p{M}\u0640]+)([^\p{L}\p{N}\p{M}\u0640]*)/gu)].flatMap(([, raw, after]) => {
    const plain = plainText(raw);
    return plain && !plain.includes(" ") ? [{ raw, plain, stems: stemsOf(plain), ends: /[^\s'’"“”«»-]/.test(after) }] : [];
  });

/** A word as a reader would name it alone: "الدخل" for "والدخل" and "للدخل". */
export function bare({ raw, plain }: Word): string {
  if (!isArabic(plain)) return raw;
  if (/^[وف]?لل/.test(raw)) return raw.replace(/^[وف]?لل/, "ال");
  if (/^[وف]?[بك]?ال/.test(raw)) return raw.replace(/^[وف]?[بك]?(?=ال)/, "");
  return /^[وفبلك]/.test(raw) && isEmptyWord(plain.slice(1)) && !EMPTY.has(plain) ? raw.slice(1) : raw;
}

/** The word of a name, with and without "ال". Nothing else is taken off it: "وظيفي" has no "and" before it. */
const nameWord = (plain: string): string[] => {
  const cut = /^(?:وال|ال|لل|بال)(?=.{2})/.exec(plain)?.[0].length ?? 0;
  return [...new Set([stem(plain), stem(plain.slice(cut))])];
};
type NameWord = string[];
const says = (word: Word, name: NameWord): string | undefined => name.find((n) => word.stems.has(n));

/** Words of a name that say nothing about what is measured. */
const EMPTY = new Set(
  [
    "محور", "بعد", "مجال", "مقياس", "استبانه", "استبيان", "متوسط", "متوسطات", "متوسطي", "درجه", "درجات", "مستوي", "مستويات", "مجموع", "متغير", "متغيرات", "متغيري", "عامل", "عدد", "بالسنوات", "بالسنه", "سنوات", "سنه", "عام", "شهريا", "جنيه", "ريال",
    "اول", "ثاني", "ثالث", "رابع", "خامس", "سادس", "سابع", "ثامن", "تاسع", "عاشر", "اولي", "ثانيه", "ثالثه", "رابعه", "خامسه", "ما", "هو", "هي", "كم", "من", "في", "علي", "عن", "و", "او",
    "axis", "dimension", "scale", "score", "scores", "mean", "average", "total", "overall", "level", "levels", "degree", "variable", "factor", "number", "years", "year", "in", "of", "the", "to", "for", "and", "or", "a", "an", "what", "is", "are", "you", "your", "do", "have", "please",
  ].map(plainText),
);
export const isEmptyWord = (plain: string) => EMPTY.has(plain) || EMPTY.has(plain.replace(/^[وفبلك]?(?:ال|(?<=ل)ل)?/, "")) || /^\p{N}+$/u.test(plain);

/** The telling words of a name; all of them when none tells much. */
function nameWords(name: string): NameWord[] {
  const all = plainText(name.replace(/الدرجة الكلية|المجموع الكلي/g, " ")).split(" ").filter((w) => w && !/^\p{N}+$/u.test(w));
  const telling = all.filter((w) => !isEmptyWord(w));
  // "المستوى الدراسي" is not "الدراسي", and "academic level" is not "academic": the word is only a quality of the other.
  const at = all.indexOf(telling[0]);
  const quality = telling.length === 1 && (isArabic(telling[0]) ? at > 0 && /^ال/.test(all[at - 1]) && /^ال/.test(all[at]) : at + 1 < all.length && /(?:ic|al|ive|ary)$/.test(all[at]));
  return (telling.length === 0 || quality ? all : telling).map(nameWord);
}

/** The questions that open most questionnaires, under the names that they go by. */
const KNOWN: { groups: boolean; names: string[] }[] = [
  { groups: true, names: ["النوع", "الجنس", "النوع الاجتماعي", "gender", "sex"] },
  { groups: false, names: ["العمر", "السن", "الفئة العمرية", "age", "age group"] },
  { groups: true, names: ["المؤهل", "المؤهل العلمي", "المؤهل الدراسي", "المستوى التعليمي", "الدرجة العلمية", "education", "educational level", "qualification", "academic qualification", "academic degree"] },
  { groups: false, names: ["الخبرة", "سنوات الخبرة", "مدة الخبرة", "الخبرة العملية", "experience", "years of experience", "work experience"] },
  { groups: true, names: ["الحالة الاجتماعية", "marital status", "social status"] },
  { groups: true, names: ["التخصص", "التخصص الدراسي", "specialty", "speciality", "specialization", "specialisation", "major"] },
  { groups: false, names: ["الدخل", "الدخل الشهري", "الراتب", "income", "monthly income", "salary"] },
  { groups: true, names: ["السكن", "مكان السكن", "محل الإقامة", "مكان الإقامة", "residence", "place of residence"] },
  { groups: true, names: ["الوظيفة", "المسمى الوظيفي", "المهنة", "job", "job title", "position", "occupation"] },
  { groups: true, names: ["القسم", "department"] },
  { groups: true, names: ["الكلية", "faculty", "college"] },
  { groups: true, names: ["الفرقة", "الفرقة الدراسية", "السنة الدراسية", "المستوى الدراسي", "الصف", "الصف الدراسي", "year of study", "study year", "grade"] },
  { groups: true, names: ["الجنسية", "nationality"] },
];
const KNOWN_WORDS = KNOWN.map(({ groups, names }) => ({ groups, names: names.map(nameWords) }));
/** "Women and men" are its answers, also where the file has "m" and "f" or numbers. */
const GENDER = KNOWN_WORDS[0];
const sameWord = (a: NameWord, b: NameWord) => a.some((x) => b.includes(x));
const sameName = (a: NameWord[], b: NameWord[]) => a.length === b.length && a.every((w, i) => sameWord(w, b[i]));

/** The words of a name that tell what it is about, each with its readings. */
export const telling = (name: string): string[][] => nameWords(name).filter((w) => !w.some((s) => NEEDS_MORE.has(s)));

/** What the person said about a name of the plan: the column that measures it, or null when the file has nothing for it. */
export interface Named {
  name: string;
  key: string | null;
}
/** Whether two texts name one thing: "بالرضا الوظيفي" and "الرضا الوظيفي". */
export const isSameName = (a: string, b: string) => plainText(a) === plainText(b) || sameName(nameWords(a), nameWords(b));

/** A column with the names that a sentence may give it. */
export interface Candidate {
  column: DataColumn;
  score: boolean;
  /** Its answers go up in steps, although they are words. */
  ordered: boolean;
  /** The names that the person gave it. They win over every other column with such a name. */
  given: NameWord[][];
  own: NameWord[][];
  other: NameWord[][];
  /** The words of its answers that tell them apart, for a column with a few answers. */
  answers: NameWord[][];
  /** It holds groups: words, named numbers, or numbers that stand for the groups of a known question. */
  group: boolean;
}
const FEW = 12;
/** A longer name is a statement or a question, and a part of it says little. */
const LONG = 6;

/** The answers "ذكر" and "أنثى" are "الذكور والإناث" in a sentence. */
const KINDS = [
  ["ذكر", "ذكور", "رجل", "رجال", "بنين", "male", "males", "man", "men", "boy", "boys"],
  ["أنثى", "إناث", "امرأة", "نساء", "سيدات", "بنات", "female", "females", "woman", "women", "girl", "girls"],
].map((list) => list.map((w) => plainText(w)));

function answersOf(column: DataColumn): NameWord[][] {
  if (column.answers.length < 2 || column.answers.length > FEW) return [];
  const lists = column.answers.map((a) => plainText(a.text).split(" ").filter((w) => w && !/^\p{N}+$/u.test(w)));
  const shared = lists.reduce((a, b) => a.filter((w) => b.includes(w)));
  const own = lists.map((list) => list.filter((w) => !shared.includes(w)).map((w) => KINDS.find((kind) => kind.includes(w))?.map(stem) ?? nameWord(w)));
  // "نعم" and "لا" stand in many sentences without being an answer.
  return own.filter((words) => words.length > 0 && words.length <= 3 && words.every((w) => w.some((x) => x.length > 2)));
}

function namesOf(name: string): string[] {
  const inside = /\(([^()]{3,})\)/.exec(name)?.[1];
  const parts = name.split(/\s*[/|]\s*|\s+[-–—]\s+/).filter((p) => p.length > 1);
  return [name, name.replace(/\([^()]*\)/g, " "), ...(inside ? [inside] : []), ...(parts.length > 1 ? parts : [])];
}

/** Every name that the file has for a column. A short name of one or two letters is too little to look for in a sentence. */
const textsOf = ({ name, description, code }: DataColumn) => [name, description ?? "", code && code.length > 2 ? code : ""].filter(Boolean);

/** The columns that a hypothesis can speak of: the scores of the axes, what is not an item of one, and those that the person named. */
export function candidatesOf(data: DatasetSummary, names: Named[] = []): Candidate[] {
  const items = new Set(data.columns.flatMap((c) => (c.origin?.type === "score" ? c.origin.items : [])));
  const from = (c: DataColumn) => (c.origin?.type === "reversed" || c.origin?.type === "coded" ? c.origin.from : null);
  // An axis takes the place of the score that somebody made of the same items, and a turned copy in the file is an item too.
  const older = olderScores(data);
  for (const key of spareColumns(data)) items.add(key);
  for (const c of data.columns) if (items.has(c.key) && from(c)) items.add(from(c)!);
  // An item that was turned round came from its numbers, and those from its words.
  for (const c of data.columns) if (items.has(c.key) && from(c)) items.add(from(c)!);
  return data.columns.flatMap((column) => {
    const score = column.origin?.type === "score";
    const given = names.filter((n) => n.key === column.key).map((n) => nameWords(n.name));
    if ((given.length === 0 && ((column.origin !== null && !score) || items.has(column.key))) || column.valid === 0 || column.distinct < 2) return [];
    if (column.kind === "text" && column.answers.length === 0) return [];
    const own = [column, older.get(column.key)].flatMap((c) => (c ? textsOf(c) : [])).flatMap(namesOf).map(nameWords).filter((n) => n.length > 0);
    const first = (name: NameWord[], phrase: NameWord[]) => name.length > phrase.length && (phrase.every((w, i) => sameWord(w, name[i])) || phrase.every((w, i) => sameWord(w, name[name.length - phrase.length + i])));
    const known = score ? undefined : KNOWN_WORDS.find((k) => k.names.some((phrase) => own.some((name) => sameName(name, phrase)))) ?? KNOWN_WORDS.find((k) => column.kind === "text" && k.names.some((phrase) => !(phrase.length === 1 && phrase[0].some((w) => NEEDS_MORE.has(w))) && own.some((name) => first(name, phrase))));
    const group = !score && column.distinct <= FEW && (column.kind === "text" || column.labelled || column.distinct === 2 || (known?.groups ?? false));
    const ordered = given.length > 0 && column.distinct > 2 && (data.columns.some((c) => c.origin?.type === "coded" && c.origin.from === column.key) || (column.labelled && column.answers.every((a) => isUsualAnswer(a.text))));
    return [{ column, score, ordered, given, own, other: known?.names ?? [], answers: !group ? [] : known === GENDER ? KINDS.map((kind) => [kind.map(stem)]) : answersOf(column), group }];
  });
}

/** Words that name something only with the next one: "نوع المدرسة" is not "النوع". */
const NEEDS_MORE = new Set(["نوع", "مجموعه", "حاله", "فئه", "مكان", "رقم", "اسم", "قسم", "صف", "جوده", "number", "type", "group", "class", "name", "status", "position", "grade", "quality"].map(stem));

export interface Place {
  candidate: Candidate;
  from: number;
  /** The last word of it. */
  to: number;
  /** The letters joined to its first word, such as "ب". */
  lead: string;
}

/** Where a name stands from this word on. A word such as "مستوى" or "and" may stand between its words. */
function nameAt(words: Word[], start: number, name: NameWord[], free: (i: number) => boolean): number | null {
  let i = start;
  for (let n = 0; n < name.length; n++) {
    if (n > 0 && i < words.length && !says(words[i], name[n]) && isEmptyWord(words[i].plain)) i += 1;
    if (i >= words.length || !free(i) || !says(words[i], name[n])) return null;
    i += 1;
  }
  return i - 1;
}

/** Every column that the sentence names in full. `cue`: words that build the sentence, and name a column only with others. */
export function namedIn(words: Word[], candidates: Candidate[], cue: (i: number) => boolean): Place[] {
  const found: (Place & { size: number; own: number })[] = [];
  for (const candidate of candidates)
    for (const [own, names] of [[3, candidate.given], [1, candidate.own], [0, candidate.other]] as const)
      for (const name of names)
        for (let from = 0; from < words.length; from++) {
          const to = nameAt(words, from, name, () => true);
          if (to === null) continue;
          if (name.length === 1 && (cue(from) || (name[0].some((n) => NEEDS_MORE.has(n)) && goesOn(words, to, cue)))) continue;
          found.push({ candidate, from, to, lead: leadOf(words[from], says(words[from], name[0])!), size: name.length, own });
        }
  // The longest name first; of two that are as long, the one that the person gave, then the column that has the name itself, and then an axis.
  const rank = (p: (typeof found)[number]) => p.size * 8 + p.own * 2 + Number(p.candidate.score);
  found.sort((a, b) => rank(b) - rank(a) || a.from - b.from);
  const places: Place[] = [];
  const taken = new Set<number>();
  for (const p of found) {
    const span = Array.from({ length: p.to - p.from + 1 }, (_, i) => p.from + i);
    if (span.some((i) => taken.has(i))) continue;
    span.forEach((i) => taken.add(i));
    // Two columns with one name: the person says which.
    const rival = found.some((o) => o.candidate !== p.candidate && o.from === p.from && o.to === p.to && rank(o) === rank(p));
    if (!rival) places.push({ candidate: p.candidate, from: p.from, to: p.to, lead: p.lead });
  }
  return places;
}

/** Whether the next word belongs to this one: "نوع المدرسة", and not "النوع والعمر". */
function goesOn(words: Word[], at: number, stop: (i: number) => boolean): boolean {
  const next = words[at + 1];
  return next !== undefined && !words[at].ends && !stop(at + 1) && !/^(?:و|ف|ب|لل)/.test(next.plain) && !isEmptyWord(next.plain) && !(isArabic(next.plain) && /^ال/.test(words[at].plain) && !/^ال/.test(next.plain));
}

/** A shorter name for a column: "الرضا" for "الرضا الوظيفي". Only where one column alone can be meant. */
export function shortenedIn(words: Word[], candidates: Candidate[], stop: (i: number) => boolean, taken: Set<number>): Place[] {
  const found: (Place & { size: number })[] = [];
  const free = (i: number) => !taken.has(i) && !stop(i);
  for (const candidate of candidates)
    for (const name of candidate.own.filter((n) => n.length > 1 && n.length <= LONG)) {
      const runs = name.flatMap((_, a) => name.map((__, b) => [a, b] as const)).filter(([a, b]) => b >= a && b - a + 1 < name.length);
      for (const [a, b] of runs) {
        const part = name.slice(a, b + 1);
        const english = !part.some((w) => w.some(isArabic));
        // One word stands for the name only when it is what the name is about: the first in Arabic, the last in English.
        if (part.length === 1 && (english ? b !== name.length - 1 : a !== 0)) continue;
        if (part.length === 1 && part[0].some((w) => NEEDS_MORE.has(w))) continue;
        if (part.length * 2 < name.length) continue;
        for (let from = 0; from < words.length; from++) {
          const to = nameAt(words, from, part, free);
          if (to === null || (to + 1 < words.length && free(to + 1) && goesOn(words, to, stop))) continue;
          if (english && from > 0 && free(from - 1) && !isEmptyWord(words[from - 1].plain)) continue;
          found.push({ candidate, from, to, lead: leadOf(words[from], says(words[from], part[0])!), size: part.length });
        }
      }
    }
  found.sort((x, y) => y.size - x.size || x.from - y.from);
  const places: Place[] = [];
  const used = new Set<number>();
  for (const p of found) {
    if (Array.from({ length: p.to - p.from + 1 }, (_, i) => p.from + i).some((i) => used.has(i))) continue;
    const others = found.filter((o) => o.candidate !== p.candidate && o.from <= p.to && o.to >= p.from && o.size === p.size);
    for (let i = p.from; i <= p.to; i++) used.add(i);
    if (others.length === 0) places.push(p);
  }
  return places;
}

/** The column whose answers the sentence names: "الذكور والإناث". Two answers at least, and of one column only. */
export function answeredIn(words: Word[], candidates: Candidate[], taken: Set<number>): Place[] {
  const found = candidates.flatMap((candidate) => {
    const spans = candidate.answers.flatMap((answer) => {
      for (let i = 0; i < words.length; i++) {
        const to = nameAt(words, i, answer, (n) => !taken.has(n));
        if (to !== null) return [{ from: i, to, lead: leadOf(words[i], says(words[i], answer[0])!) }];
      }
      return [];
    });
    const apart = spans.filter((s, i) => spans.findIndex((o) => o.from === s.from) === i);
    return apart.length >= 2 ? [{ candidate, spans: apart }] : [];
  });
  return found.length === 1 ? found[0].spans.map((s) => ({ candidate: found[0].candidate, ...s })) : [];
}
