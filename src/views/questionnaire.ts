import type { Axis, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";

/** Suggestions for preparing a questionnaire. They fill a form; the person decides. */

/** A text without the differences that a reader does not notice. */
export const plainText = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[\u064b-\u0652\u0640\u200c-\u200f]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();

const western = (digits: string) => Number(digits.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));

/** "3 - Neutral" and "Neutral (3)" carry their own number. "1 - 3 years" does not: its other part has digits too. */
function written(text: string): { words: string; value: number } | null {
  const first = /^\s*([0-9٠-٩]{1,2})\s*[-–—.:=)_/]+\s*(.+)$/su.exec(text);
  const last = /^(.+?)\s*[-–—:=(_/]+\s*([0-9٠-٩]{1,2})\s*\)?\s*$/su.exec(text);
  const [words, digits] = first ? [first[2], first[1]] : last ? [last[1], last[2]] : ["", ""];
  return /\p{L}/u.test(words) && !/\p{N}/u.test(words) ? { words, value: western(digits) } : null;
}
const wordsOf = (text: string) => written(text)?.words ?? text;
/** An answer without the number that the form wrote beside it. */
export const answerWords = (text: string) => wordsOf(text).trim();

/** Answers from the lowest to the highest: five places with the third in the middle, or seven with the fourth. */
const FAMILIES: string[][][] = [
  [
    ["لا أوافق بشدة", "غير موافق بشدة", "غير موافق على الإطلاق", "لا أوافق إطلاقا", "لا أوافق مطلقا", "أعارض بشدة", "معارض بشدة", "غير موافق تماما", "strongly disagree", "completely disagree"],
    ["لا أوافق", "غير موافق", "أعارض", "معارض", "disagree"],
    ["محايد", "موافق إلى حد ما", "أوافق إلى حد ما", "إلى حد ما", "موافق أحيانا", "neutral", "neither agree nor disagree", "undecided", "somewhat agree"],
    ["أوافق", "موافق", "agree"],
    ["أوافق بشدة", "موافق بشدة", "موافق جدا", "أوافق تماما", "موافق تماما", "strongly agree", "completely agree"],
  ],
  [
    ["أبدا", "مطلقا", "إطلاقا", "لا يحدث أبدا", "never"],
    ["نادرا", "rarely", "seldom"],
    ["أحيانا", "sometimes", "occasionally"],
    ["غالبا", "كثيرا", "often", "usually", "frequently"],
    ["دائما", "always"],
  ],
  [
    ["قليلة جدا", "منخفضة جدا", "ضعيفة جدا", "قليل جدا", "منخفض جدا", "ضعيف جدا", "very low", "very poor", "very small"],
    ["قليلة", "منخفضة", "ضعيفة", "قليل", "منخفض", "ضعيف", "low", "poor", "small"],
    ["متوسطة", "متوسط", "medium", "moderate", "average", "fair"],
    ["كبيرة", "عالية", "مرتفعة", "كبير", "عال", "عالي", "مرتفع", "high", "good", "large"],
    ["كبيرة جدا", "عالية جدا", "مرتفعة جدا", "كبير جدا", "عال جدا", "عالي جدا", "مرتفع جدا", "very high", "excellent", "very good", "very large"],
  ],
  [
    ["غير راض تماما", "غير راض بشدة", "غير راض على الإطلاق", "غير راض إطلاقا", "very dissatisfied"],
    ["غير راض", "dissatisfied"],
    ["محايد", "راض إلى حد ما", "neutral", "neither satisfied nor dissatisfied"],
    ["راض", "satisfied"],
    ["راض جدا", "راض تماما", "راض بشدة", "very satisfied"],
  ],
  [
    ["ضعيف", "ضعيفة", "poor"],
    ["مقبول", "مقبولة", "fair"],
    ["جيد", "جيدة", "good"],
    ["جيد جدا", "جيدة جدا", "very good"],
    ["ممتاز", "ممتازة", "excellent"],
  ],
  [[], ["لا", "no"], ["إلى حد ما", "أحيانا", "ربما", "sometimes", "maybe", "to some extent"], ["نعم", "yes"], []],
  // Scales of seven answers, and those of four, five and six that say "somewhat" on both sides.
  [
    ["لا أوافق بشدة", "غير موافق بشدة", "غير موافق على الإطلاق", "لا أوافق إطلاقا", "لا أوافق مطلقا", "أعارض بشدة", "معارض بشدة", "غير موافق تماما", "strongly disagree", "completely disagree"],
    ["لا أوافق", "غير موافق", "أعارض", "معارض", "disagree", "moderately disagree"],
    ["لا أوافق إلى حد ما", "غير موافق إلى حد ما", "غير موافق نوعا ما", "أعارض إلى حد ما", "معارض إلى حد ما", "somewhat disagree", "slightly disagree"],
    ["محايد", "neutral", "neither agree nor disagree", "undecided"],
    ["موافق إلى حد ما", "أوافق إلى حد ما", "موافق نوعا ما", "أوافق نوعا ما", "somewhat agree", "slightly agree"],
    ["أوافق", "موافق", "agree", "moderately agree"],
    ["أوافق بشدة", "موافق بشدة", "موافق جدا", "أوافق تماما", "موافق تماما", "strongly agree", "completely agree"],
  ],
  [
    ["غير راض تماما", "غير راض بشدة", "غير راض على الإطلاق", "غير راض إطلاقا", "very dissatisfied", "completely dissatisfied", "extremely dissatisfied"],
    ["غير راض", "dissatisfied", "moderately dissatisfied"],
    ["غير راض إلى حد ما", "غير راض نوعا ما", "somewhat dissatisfied", "slightly dissatisfied"],
    ["محايد", "neutral", "neither satisfied nor dissatisfied"],
    ["راض إلى حد ما", "راض نوعا ما", "somewhat satisfied", "slightly satisfied"],
    ["راض", "satisfied", "moderately satisfied"],
    ["راض جدا", "راض تماما", "راض بشدة", "very satisfied", "completely satisfied", "extremely satisfied"],
  ],
  [["never"], ["rarely", "seldom"], ["occasionally"], ["sometimes"], ["often", "frequently"], ["usually"], ["always"]],
  [["أبدا", "مطلقا", "إطلاقا", "لا يحدث أبدا"], ["نادرا جدا"], ["نادرا"], ["أحيانا"], ["غالبا", "كثيرا"], ["غالبا جدا", "كثيرا جدا"], ["دائما"]],
  [
    ["قليلة جدا", "منخفضة جدا", "ضعيفة جدا", "قليل جدا", "منخفض جدا", "ضعيف جدا", "very low", "very poor", "very small"],
    ["قليلة", "منخفضة", "ضعيفة", "قليل", "منخفض", "ضعيف", "low", "poor", "small"],
    ["قليلة إلى حد ما", "منخفضة إلى حد ما", "ضعيفة إلى حد ما", "قليل إلى حد ما", "منخفض إلى حد ما", "ضعيف إلى حد ما", "أقل من المتوسط", "somewhat low", "slightly low", "below average"],
    ["متوسطة", "متوسط", "medium", "moderate", "average"],
    ["كبيرة إلى حد ما", "عالية إلى حد ما", "مرتفعة إلى حد ما", "كبير إلى حد ما", "عال إلى حد ما", "مرتفع إلى حد ما", "أعلى من المتوسط", "فوق المتوسط", "somewhat high", "slightly high", "above average"],
    ["كبيرة", "عالية", "مرتفعة", "كبير", "عال", "عالي", "مرتفع", "high", "large"],
    ["كبيرة جدا", "عالية جدا", "مرتفعة جدا", "كبير جدا", "عال جدا", "عالي جدا", "مرتفع جدا", "very high", "very large"],
  ],
];

const NO_ANSWER = [
  "لا أعرف", "لا أعلم", "لا أدري", "لا ينطبق", "غير منطبق", "لا يوجد", "بدون إجابة", "لا إجابة", "غير مبين", "don't know", "i don't know", "not applicable", "no answer", "prefer not to say",
].map(plainText);

/** Whether an answer says "I do not know" or something like it. */
export const isNoAnswer = (text: string) => NO_ANSWER.includes(plainText(wordsOf(text)));

const LEVELS = FAMILIES.map((family) => new Map(family.flatMap((texts, i) => texts.map((t) => [plainText(t), i + 1] as const))));

const withoutDegree = (text: string) => plainText(wordsOf(text)).replace(/^(بدرجه|الي درجه|درجه) /, "");

/** Whether a text is one of the answers that questionnaires offer, such as "أوافق". */
export const isUsualAnswer = (text: string) => isNoAnswer(text) || LEVELS.some((level) => level.has(withoutDegree(text)));

/** Position of an answer in a family from 1 on, "none" for "I don't know", or undefined. */
function place(family: number, text: string): number | "none" | undefined {
  if (isNoAnswer(text)) return "none";
  return LEVELS[family].get(withoutDegree(text));
}

/** Different answers of one column that would get the same number. The app must not merge them by itself. */
function sharing(family: number, column: DataColumn): Set<string> {
  const byPlace = new Map<number, Set<string>>();
  for (const { text } of column.answers) {
    const p = place(family, text);
    if (typeof p === "number") byPlace.set(p, (byPlace.get(p) ?? new Set()).add(withoutDegree(text)));
  }
  return new Set([...byPlace.values()].filter((texts) => texts.size > 1).flatMap((texts) => [...texts]));
}

/** Whether the form itself numbered every answer of the column, each with a number of its own. */
function isNumbered(column: DataColumn): boolean {
  const words = new Map<number, string>();
  return column.answers
    .filter((a) => !isNoAnswer(a.text))
    .every((a) => {
      const own = written(a.text);
      if (!own) return false;
      const known = words.get(own.value) ?? plainText(own.words);
      words.set(own.value, known);
      return known === plainText(own.words);
    });
}

export interface CodingDraft {
  columns: string[];
  /** `undefined`: the person still has to say what this answer means. */
  answers: { text: string; count: number; value: number | null | undefined }[];
  /** Columns where nobody chose the two outer answers; they may have offered fewer options. */
  narrow: string[];
}

/** The places of shorter scales, which get the numbers 1, 2, 3 without a hole. */
const SHORTER = ["234", "135", "235", "1245"];
/** Numbers for the positions seen: 1 to 5, or fewer when the outer or middle answers do not exist. */
function numbersFor(seen: Set<number>): (position: number) => number {
  const order = [...seen].sort();
  const pattern = order.join("");
  if (pattern === "24") return (p) => (p === 4 ? 1 : 0);
  if (SHORTER.includes(pattern)) return (p) => order.indexOf(p) + 1;
  return (p) => p;
}

/** Shorter scales that say "somewhat" on both sides: without the plain answers, without a middle, or without both. */
const SHORTER_THAN_SEVEN = ["13457", "123567", "1357"];
/** Fewer people than this at every question cannot show that a place was never offered. */
const ENOUGH_TO_TELL = 50;
/** The same for the places of seven; null when the answers seen leave it open which ones the question offered. */
function numbersOfSeven(seen: Set<number>, people: number): ((position: number) => number) | null {
  const order = [...seen].sort();
  // Whoever offers an answer on one side offers the same on the other.
  if (new Set(order.flatMap((p) => [p, 8 - p])).size === 7) return (p) => p;
  return SHORTER_THAN_SEVEN.includes(order.join("")) && people >= ENOUGH_TO_TELL ? (p) => order.indexOf(p) + 1 : null;
}

const number = (text: string): number | undefined => {
  const digits = /^\s*(-?)([0-9٠-٩]{1,2})\s*$/.exec(text);
  return digits ? western(digits[2]) * (digits[1] ? -1 : 1) || 0 : undefined;
};

/** "3, 8-10" as row numbers; null when it cannot be read. Both kinds of digits and commas work. */
export function readRows(text: string): number[] | null {
  const rows = new Set<number>();
  for (const part of text.replace(/\s*[-–]\s*/g, "-").split(/[\s,،؛;]+/).filter(Boolean)) {
    const m = /^([0-9٠-٩]{1,7})(?:-([0-9٠-٩]{1,7}))?$/.exec(part);
    if (!m) return null;
    const [from, to] = [western(m[1]), western(m[2] ?? m[1])];
    if (to < from || to - from > 100000) return null;
    for (let r = from; r <= to; r++) rows.add(r);
  }
  return rows.size > 0 ? [...rows].sort((a, b) => a - b) : null;
}

/** All answers of these columns, the most frequent spelling order kept. */
function answersOf(columns: DataColumn[]) {
  const counts = new Map<string, number>();
  for (const a of columns.flatMap((c) => c.answers)) counts.set(a.text, (counts.get(a.text) ?? 0) + a.count);
  return [...counts].map(([text, count]) => ({ text, count }));
}

const isOpenText = (c: DataColumn, done: Set<string>) => !c.origin && c.kind === "text" && c.answers.length > 1 && !done.has(c.key);

const sortDraft = (draft: CodingDraft): CodingDraft => ({
  ...draft,
  answers: draft.answers.sort((a, b) => (b.value ?? -1000) - (a.value ?? -1000) || b.count - a.count),
});

/** The numbers the form itself wrote beside its answers. */
const numberedDraft = (columns: DataColumn[]): CodingDraft =>
  sortDraft({
    columns: columns.map((c) => c.key),
    answers: answersOf(columns).map((a) => ({ ...a, value: isNoAnswer(a.text) ? null : written(a.text)?.value })),
    narrow: [],
  });

const placesOf = (family: number, c: DataColumn) => c.answers.map((a) => place(family, a.text)).filter((p): p is number => typeof p === "number");

/** `sure`: whether the answers show which scale was offered. If not, the person gives every number. */
function draftFor(family: number, columns: DataColumn[], sure: boolean): CodingDraft {
  const seen = new Set(columns.flatMap((c) => placesOf(family, c)));
  const top = FAMILIES[family].length;
  const toNumber = !sure ? null : top === 7 ? numbersOfSeven(seen, Math.max(...columns.map((c) => c.valid))) : numbersFor(seen);
  const shared = new Set(columns.flatMap((c) => [...sharing(family, c)]));
  const outer = seen.has(1) || seen.has(top);
  return sortDraft({
    columns: columns.map((c) => c.key),
    answers: answersOf(columns).map((a) => {
      const p = shared.has(withoutDegree(a.text)) ? undefined : place(family, a.text);
      return { ...a, value: p === "none" ? null : p === undefined ? undefined : toNumber?.(p) };
    }),
    narrow: outer && toNumber ? columns.filter((c) => !placesOf(family, c).some((p) => p === 1 || p === top)).map((c) => c.key) : [],
  });
}

/** Answers in words from the lowest to the highest, when the app knows them all or the form numbered them; otherwise null. */
export function suggestOrder(texts: string[]): string[] | null {
  const ranks = [(t: string) => written(t)?.value, ...FAMILIES.map((_, family) => (t: string) => place(family, t))];
  for (const rank of ranks) {
    const places = texts.map(rank);
    if (places.every((p) => typeof p === "number") && new Set(places).size === texts.length) return [...texts].sort((a, b) => Number(rank(a)) - Number(rank(b)));
  }
  return null;
}

/** The scales of seven, each beside the one of five that shares its words. */
const LONGER: [longer: number, five: number][] = [[6, 0], [7, 3], [8, 1], [9, 1], [10, 2]];
const FIVES = FAMILIES.map((_, f) => f).filter((f) => !LONGER.some(([longer]) => longer === f));

/** Scales of seven whose two sides are not alike, so that only all seven answers together show them. */
const UNEVEN = [8, 9];

/** Words that say nothing about what the items have in common. */
const NUMBERED_ONLY = new Set(
  "item items question statement no number col column var variable part section scale axis factor dimension سؤال فقره عباره بند رقم محور بعد جزء قسم مقياس عامل متغير".split(" "),
);
/** What says that columns offered the same answers: the grid of an online form, or the axis in their names. "" when nothing does. */
function unitOf(c: DataColumn): string {
  const grid = plainText(c.question ?? /^(.+?)\s*\[.+\]$/s.exec(c.name)?.[1] ?? "");
  if (grid) return `grid ${grid}`;
  // Up to the last number: "Part 1 Q1" and "Part 2 Q1" are items of two parts.
  const axis = plainText(/^(.+?)[\s_\-.:]*[0-9٠-٩]+[^0-9٠-٩]*$/s.exec(c.name)?.[1] ?? "");
  // "10" and "11" share no name.
  const tells = (/\p{N}/u.test(axis) && /\p{L}/u.test(axis)) || axis.split(" ").some((word) => word.length > 2 && !NUMBERED_ONLY.has(word.replace(/^ال/, "")));
  return tells ? `axis ${axis}` : "";
}
function byUnit(columns: DataColumn[]) {
  const units = new Map<string, DataColumn[]>();
  for (const c of columns) units.set(unitOf(c), [...(units.get(unitOf(c)) ?? []), c]);
  return units;
}

/** `offered`: columns with other ones are numbered apart. */
type Kind = { family: number; sure: boolean; offered: string };

/** The kind of answers of each column in words. Columns whose words the app does not know are missing. */
function kindsOf(columns: DataColumn[]): Map<DataColumn, Kind> {
  // Most cells must be known answers; a typing mistake may remain and is asked about.
  const fits = (f: number, c: DataColumn) => {
    const places = c.answers.map((a) => ({ count: a.count, place: place(f, a.text) }));
    const known = places.filter((p) => p.place !== undefined).reduce((n, p) => n + p.count, 0);
    return known >= 0.8 * c.valid && new Set(places.map((p) => p.place).filter((p) => typeof p === "number")).size > 1;
  };
  // Of two kinds that fit, the one that keeps all answers apart is the better reading.
  const clear = (f: number, c: DataColumn) => {
    const shared = sharing(f, c);
    return c.answers.filter((a) => place(f, a.text) !== undefined && !shared.has(withoutDegree(a.text))).reduce((n, a) => n + a.count, 0);
  };
  const patternOf = (f: number, list: DataColumn[]) => [...new Set(list.flatMap((c) => placesOf(f, c)))].sort().join("");
  const kinds = new Map<DataColumn, Kind>();
  for (const c of columns) {
    const fitting = FIVES.filter((f) => fits(f, c));
    if (fitting.length > 0) kinds.set(c, { family: fitting.reduce((best, f) => (clear(f, c) > clear(best, c) ? f : best)), sure: true, offered: "" });
  }
  for (const [longer, five] of LONGER) {
    const isFive = (c: DataColumn) => kinds.get(c)?.family === five;
    const better = columns.filter((c) => fits(longer, c) && (!kinds.has(c) || (isFive(c) && clear(longer, c) > clear(five, c))));
    // "Somewhat agree" beside "neutral" is no scale of seven by itself: "somewhat disagree" must be there too.
    const seen = patternOf(longer, better);
    if (!seen.includes("3") || !seen.includes("5")) continue;
    const isWhole = (list: DataColumn[]) => ["12345", "1245"].includes(patternOf(five, list));
    // Only a grid says for sure that a column with all five answers was offered seven. A name that both share does not.
    const mixed = (unit: string) => !unit.startsWith("grid ") && columns.some((c) => unitOf(c) === unit && isFive(c) && !better.includes(c) && isWhole([c]));
    const units = [...byUnit(better)]
      .map(([unit, own]): [string, DataColumn[]] => [unit, unit && !mixed(unit) ? columns.filter((c) => unitOf(c) === unit && (own.includes(c) || (isFive(c) && fits(longer, c)))) : own])
      .filter(([, own]) => !UNEVEN.includes(longer) || patternOf(longer, own) === "1234567");
    if (units.length === 0) continue;
    for (const [unit, own] of units) {
      const all = patternOf(longer, own);
      for (const c of own) {
        const alone = patternOf(longer, [c]);
        const fitsIn = (shorter: string) => shorter !== all && [...alone].every((p) => shorter.includes(p));
        // Nothing says that these columns belong together, and this one could be of a shorter scale.
        const sure = (unit !== "" && !mixed(unit)) || alone === all || (!UNEVEN.includes(longer) && !SHORTER_THAN_SEVEN.some(fitsIn));
        kinds.set(c, { family: longer, sure, offered: all });
      }
    }
    // The same words with five answers elsewhere in the file: only a named part that has them all is surely one of five.
    for (const [unit, own] of byUnit(columns.filter(isFive))) {
      const sure = unit !== "" && isWhole(own) && !units.some(([longerUnit]) => longerUnit === unit);
      for (const c of own) kinds.set(c, { family: five, sure, offered: "" });
    }
  }
  return kinds;
}

/** Text columns whose words the app recognises, grouped by kind of answer. */
export function suggestCodings(data: DatasetSummary, preparation: Preparation): CodingDraft[] {
  const done = new Set(preparation.codings.flatMap((c) => c.columns));
  const groups = new Map<string, { family: number; numbered: boolean; sure: boolean; columns: DataColumn[] }>();
  const numbers: CodingDraft[] = [];
  const open = data.columns.filter((c) => isOpenText(c, done));
  const kinds = kindsOf(open.filter((c) => c.strayText.length === 0));
  for (const c of open) {
    if (c.strayText.length > 0) {
      numbers.push(sortDraft({ columns: [c.key], answers: c.answers.map((a) => ({ text: a.text, count: a.count, value: number(a.text) })), narrow: [] }));
      continue;
    }
    const kind = kinds.get(c);
    if (kind === undefined) continue;
    const { family, sure, offered } = kind;
    const numbered = isNumbered(c);
    const id = numbered ? `${family}` : `${family}:${sure}:${offered}`;
    if (!groups.has(id)) groups.set(id, { family, numbered, sure, columns: [] });
    groups.get(id)!.columns.push(c);
  }
  return [...[...groups.values()].map((g) => (g.numbered ? numberedDraft(g.columns) : draftFor(g.family, g.columns, g.sure))), ...numbers];
}

/** Other text columns with a few answers, which the person can give numbers by hand. */
export const otherTextColumns = (data: DatasetSummary, preparation: Preparation, suggested: CodingDraft[]) => {
  const done = new Set([...preparation.codings, ...suggested].flatMap((c) => c.columns));
  return data.columns.filter((c) => isOpenText(c, done));
};

/** An empty form for one column and every other column with only the same answers. */
export function blankCoding(data: DatasetSummary, preparation: Preparation, key: string): CodingDraft {
  const done = new Set(preparation.codings.flatMap((c) => c.columns));
  const first = data.columns.find((c) => c.key === key)!;
  const texts = new Set(first.answers.map((a) => a.text));
  const alike = data.columns.filter((c) => c === first || (isOpenText(c, done) && c.answers.every((a) => texts.has(a.text))));
  if (alike.every(isNumbered)) return numberedDraft(alike);
  return { columns: alike.map((c) => c.key), answers: answersOf(alike).map((a) => ({ ...a, value: undefined })), narrow: [] };
}

/** The same draft for fewer columns: only their answers, with the numbers already given. */
export function limitCoding(data: DatasetSummary, draft: CodingDraft, columns: string[]): CodingDraft["answers"] {
  const texts = new Set(data.columns.filter((c) => columns.includes(c.key)).flatMap((c) => c.answers.map((a) => a.text)));
  return draft.answers.filter((a) => texts.has(a.text));
}

/** Columns that can be items of an axis: whole numbers with a few different values. */
export const itemColumns = (data: DatasetSummary) =>
  data.columns.filter(
    (c) => c.kind === "numeric" && (!c.origin || c.origin.type === "coded") && c.answers.length > 0 && c.answers.every((a) => Number.isInteger(a.value)),
  );

/** Scores of axes, which a total can average. */
export const axisScores = (data: DatasetSummary) => data.columns.filter((c) => c.origin?.type === "score" && !c.origin.total);

/** The question behind an item, without the note that its answers became numbers. */
export const questionName = (data: DatasetSummary, column: DataColumn) => {
  const from = column.origin?.type === "coded" ? column.origin.from : null;
  return data.columns.find((c) => c.key === from)?.name ?? column.name;
};

/** What can say which axis an item belongs to: "Rate these [The site is clear]" of a form, or `a1` of an SPSS file. */
const wholeName = (data: DatasetSummary, column: DataColumn) => {
  const from = column.origin?.type === "coded" ? column.origin.from : null;
  const { name, question, code } = data.columns.find((c) => c.key === from) ?? column;
  return question ? `${question} [${name}]` : (code ?? name);
};

/** Where the answers of many scales end. */
const TOPS = [3, 5, 7, 10];
/** So many people at the highest answer of one item, and such a share of all answers, leave little room for a higher one that nobody chose. */
const [MANY_AT_TOP, SHARE_AT_TOP] = [50, 0.2];

/** Lowest and highest option, as a starting point: the answers seen need not reach both ends. `beside`: all items of the file. */
export function guessRange(columns: DataColumn[], beside: DataColumn[] = columns): [number, number] {
  const [low, high] = widestRange(columns);
  // Whoever gave the answers their numbers knew the scale.
  if (columns.every((c) => c.origin?.type === "coded")) return [low, high];
  const all = columns.flatMap((c) => c.answers);
  const top = Math.max(...all.map((a) => a.value));
  if (top <= 3 || top >= high) return [low, high];
  // Another item that goes further shows that the questionnaire has a longer scale.
  if (beside.some((c) => c.answers.some((a) => a.value > top && a.value <= high))) return [low, high];
  const there = all.filter((a) => a.value === top).map((a) => a.count);
  const total = (counts: number[]) => counts.reduce((n, c) => n + c, 0);
  // Four answers, or six, are as good a scale as five.
  return Math.max(...there) >= MANY_AT_TOP && total(there) >= SHARE_AT_TOP * total(all.map((a) => a.count)) ? [low, top] : [low, high];
}

/** The same, with every higher option that the scale may have although nobody chose it. */
export function widestRange(columns: DataColumn[]): [number, number] {
  const coded = columns.flatMap((c) => (c.origin?.type === "coded" ? c.origin.answers.map((a) => a.value) : [])).filter((v): v is number => v !== null);
  if (columns.length > 0 && columns.every((c) => c.origin?.type === "coded")) return [Math.min(...coded), Math.max(...coded)];
  const seen = [...coded, ...columns.flatMap((c) => c.answers.map((a) => a.value))];
  if (seen.length === 0) return [1, 5];
  const [low, high] = [Math.min(...seen), Math.max(...seen)];
  return [Math.min(low, 1), TOPS.find((top) => high <= top) ?? high];
}

/** "80%", or "2" where the share is no whole percent: 67% of 3 items would be all of them. */
export const leastShare = (share: number, items: number): string => {
  const percent = Math.round(100 * share);
  return Math.abs(percent - 100 * share) < 1e-6 ? `${percent}%` : String(neededAnswers(share, items));
};
/** How many answers a person needs for a score. `prepare.rs` counts them in the same way. */
export const neededAnswers = (share: number, items: number) => Math.max(1, Math.ceil(share * items - 1e-9));
/** The rules to choose from, each once: with four items, 80% of them are all four, so one that lets a single answer be missing stands beside it. */
export function answerRules(items: number, ...own: number[]): number[] {
  const shares = [1, 0.8, 0.5, ...own, ...(items > 2 && neededAnswers(0.8, items) === items ? [(items - 1) / items] : [])];
  return [...new Set(shares)].sort((a, b) => b - a);
}

export const nextAxisKey = (axes: Axis[]) => `S${1 + Math.max(0, ...axes.map((a) => Number(a.key.slice(1))))}`;
/** The axes with this one among them. `isNew`: another axis can have been saved meanwhile under the key that it was to get. */
export function withAxis(axes: Axis[], axis: Axis, isNew: boolean): Axis[] {
  if (axes.every((a) => a.key !== axis.key)) return [...axes, axis];
  return isNew ? [...axes, { ...axis, key: nextAxisKey(axes) }] : axes.map((a) => (a.key === axis.key ? axis : a));
}

/**
 * "Axis 1 item 2": where a word for an item stands between two numbers, the first number can belong to the name of the axis. In
 * "Trust 1 - Q5" it does not, so it only counts where several columns share it.
 */
const NUMBERED_AXIS = /^(.*[0-9٠-٩])[\s_\-–—.:,،]+(?:items?|questions?|statements?|q|i|(?:ال)?(?:فقرة|عبارة|سؤال|بند))[\s_\-.]*[0-9٠-٩]+(?=$|[\s:.)\-–])/iu;

/** "Ease 1: ...", "Q2_3" and the grid questions of online forms ("Ease [The site is clear]") name their axis. */
function axisName(name: string): string | null {
  const m = /^(.+?)\s*\[.+\]$/s.exec(name) ?? /^(.*[0-9٠-٩])[_\-.][0-9٠-٩]+/.exec(name) ?? /^(.+?)[\s_\-.:]*[0-9٠-٩]+(?![0-9٠-٩])/.exec(name);
  return m ? m[1].trim() || null : null;
}

const numberedAxis = (name: string) => NUMBERED_AXIS.exec(name)?.[1].trim() ?? null;

/** "Rate these [AB1: The site is clear]": the title of the grid, and the code of the item without its number. */
function gridItem(name: string): { title: string; code: string } | null {
  const grid = /^(.+?)\s*\[(.+)\]$/s.exec(name);
  const code = grid && /^\s*(\p{L}[\p{L}_]{0,9}?)[\s_.-]*[0-9٠-٩]+(?=$|[\s:.)\-–])/u.exec(grid[2]);
  return grid && code ? { title: plainText(grid[1]), code: code[1] } : null;
}

/** A question or a long instruction, as the title of a grid often is, is no name for an axis. */
export const isAxisName = (name: string) => name.length <= 40 && !/[?؟:]\s*$/.test(name);

/** The codes that name an axis: those of a grid in which every item has a code, and not all the same one. */
function axisCodes(names: string[]): Set<string> {
  const grids = new Map<string, (string | null)[]>();
  for (const name of names) {
    const title = /^(.+?)\s*\[.+\]$/s.exec(name)?.[1];
    if (title) grids.set(plainText(title), [...(grids.get(plainText(title)) ?? []), gridItem(name)?.code ?? null]);
  }
  const telling = [...grids.values()].filter((codes) => !codes.includes(null) && new Set(codes).size > 1);
  return new Set(telling.flat().filter((c): c is string => c !== null));
}

/** Axes that the column names already show and that the person has not made yet. */
export function suggestAxes(data: DatasetSummary, preparation: Preparation): Axis[] {
  // The scores that the file holds already say more about their items than any name.
  const { scores = [], copies = [] } = data.found ?? {};
  const used = new Set([...preparation.axes.flatMap((a) => a.items), ...scores.flatMap((s) => [s.column, ...s.items]), ...copies.map((c) => c.column)]);
  const turned = new Set(copies.flatMap((c) => (c.turned ? [c.of] : [])));
  const groups = new Map<string, { name: string; coded: boolean; columns: DataColumn[] }>();
  const items = itemColumns(data);
  const codes = axisCodes(items.map((c) => wholeName(data, c)));
  const numbered = new Map<string, number>();
  for (const c of items) {
    const name = numberedAxis(wholeName(data, c));
    if (name) numbered.set(plainText(name), (numbered.get(plainText(name)) ?? 0) + 1);
  }
  const shared = (name: string | null) => (name !== null && numbered.get(plainText(name))! >= 3 ? name : null);
  for (const c of items) {
    const code = gridItem(wholeName(data, c))?.code;
    const coded = code !== undefined && codes.has(code);
    const name = coded ? code : (shared(numberedAxis(wholeName(data, c))) ?? axisName(wholeName(data, c)));
    if (!name || used.has(c.key)) continue;
    const id = plainText(name);
    if (!groups.has(id)) groups.set(id, { name, coded, columns: [] });
    groups.get(id)!.columns.push(c);
  }
  // The code of a form is a clear sign; a shared beginning of two names may be chance.
  return [...groups.values()]
    .filter((g) => g.columns.length >= (g.coded ? 2 : 3))
    .map(({ name, columns }) => {
      const [min, max] = guessRange(columns, items);
      return { key: nextAxisKey(preparation.axes), name, items: columns.map((c) => c.key), reversed: columns.map((c) => c.key).filter((k) => turned.has(k)), min, max, minAnswered: 0.8 };
    });
}
