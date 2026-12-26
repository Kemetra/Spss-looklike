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

/** Answers from the lowest to the highest. The third is the middle. */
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

/** Position 1 to 5 of an answer in a family, "none" for "I don't know", or undefined. */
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

/** Numbers for the positions seen: 1 to 5, or fewer when the outer or middle answers do not exist. */
function numbersFor(seen: Set<number>): (position: number) => number {
  const order = [...seen].sort();
  const pattern = order.join("");
  if (pattern === "24") return (p) => (p === 4 ? 1 : 0);
  if (["234", "135", "235", "1245"].includes(pattern)) return (p) => order.indexOf(p) + 1;
  return (p) => p;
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

function draftFor(family: number, columns: DataColumn[]): CodingDraft {
  const placesOf = (c: DataColumn) => c.answers.map((a) => place(family, a.text)).filter((p): p is number => typeof p === "number");
  const seen = new Set(columns.flatMap(placesOf));
  const toNumber = numbersFor(seen);
  const shared = new Set(columns.flatMap((c) => [...sharing(family, c)]));
  const outer = seen.has(1) || seen.has(5);
  return sortDraft({
    columns: columns.map((c) => c.key),
    answers: answersOf(columns).map((a) => {
      const p = shared.has(withoutDegree(a.text)) ? undefined : place(family, a.text);
      return { ...a, value: p === "none" ? null : p === undefined ? undefined : toNumber(p) };
    }),
    narrow: outer ? columns.filter((c) => !placesOf(c).some((p) => p === 1 || p === 5)).map((c) => c.key) : [],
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

/** Text columns whose words the app recognises, grouped by kind of answer. */
export function suggestCodings(data: DatasetSummary, preparation: Preparation): CodingDraft[] {
  const done = new Set(preparation.codings.flatMap((c) => c.columns));
  const groups = new Map<string, { family: number; numbered: boolean; columns: DataColumn[] }>();
  const numbers: CodingDraft[] = [];
  for (const c of data.columns.filter((x) => isOpenText(x, done))) {
    if (c.strayText.length > 0) {
      numbers.push(sortDraft({ columns: [c.key], answers: c.answers.map((a) => ({ text: a.text, count: a.count, value: number(a.text) })), narrow: [] }));
      continue;
    }
    // Most cells must be known answers; a typing mistake may remain and is asked about.
    // Of two kinds that fit, the one that keeps all answers apart is the better reading.
    const clear = (f: number) => {
      const shared = sharing(f, c);
      return c.answers.filter((a) => place(f, a.text) !== undefined && !shared.has(withoutDegree(a.text))).reduce((n, a) => n + a.count, 0);
    };
    const fitting = FAMILIES.map((_, f) => f).filter((f) => {
      const places = c.answers.map((a) => ({ count: a.count, place: place(f, a.text) }));
      const known = places.filter((p) => p.place !== undefined).reduce((n, p) => n + p.count, 0);
      return known >= 0.8 * c.valid && new Set(places.map((p) => p.place).filter((p) => typeof p === "number")).size > 1;
    });
    if (fitting.length === 0) continue;
    const family = fitting.reduce((best, f) => (clear(f) > clear(best) ? f : best));
    const numbered = isNumbered(c);
    const id = `${family}:${numbered}`;
    if (!groups.has(id)) groups.set(id, { family, numbered, columns: [] });
    groups.get(id)!.columns.push(c);
  }
  return [...[...groups.values()].map((g) => (g.numbered ? numberedDraft(g.columns) : draftFor(g.family, g.columns))), ...numbers];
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

/** Lowest and highest option, as a starting point: the answers seen need not reach both ends. */
export function guessRange(columns: DataColumn[]): [number, number] {
  const coded = columns.flatMap((c) => (c.origin?.type === "coded" ? c.origin.answers.map((a) => a.value) : [])).filter((v): v is number => v !== null);
  if (columns.length > 0 && columns.every((c) => c.origin?.type === "coded")) return [Math.min(...coded), Math.max(...coded)];
  const seen = [...coded, ...columns.flatMap((c) => c.answers.map((a) => a.value))];
  if (seen.length === 0) return [1, 5];
  const [low, high] = [Math.min(...seen), Math.max(...seen)];
  return [Math.min(low, 1), [3, 5, 7, 10].find((top) => high <= top) ?? high];
}

export const nextAxisKey = (axes: Axis[]) => `S${1 + Math.max(0, ...axes.map((a) => Number(a.key.slice(1))))}`;

/** "Ease 1: ...", "Q2_3" and the grid questions of online forms ("Ease [The site is clear]") name their axis. */
function axisName(name: string): string | null {
  const m = /^(.+?)\s*\[.+\]$/s.exec(name) ?? /^(.*[0-9٠-٩])[_\-.][0-9٠-٩]+/.exec(name) ?? /^(.+?)[\s_\-.:]*[0-9٠-٩]+(?![0-9٠-٩])/.exec(name);
  return m ? m[1].trim() || null : null;
}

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
  for (const c of items) {
    const code = gridItem(wholeName(data, c))?.code;
    const coded = code !== undefined && codes.has(code);
    const name = coded ? code : axisName(wholeName(data, c));
    if (!name || used.has(c.key)) continue;
    const id = plainText(name);
    if (!groups.has(id)) groups.set(id, { name, coded, columns: [] });
    groups.get(id)!.columns.push(c);
  }
  // The code of a form is a clear sign; a shared beginning of two names may be chance.
  return [...groups.values()]
    .filter((g) => g.columns.length >= (g.coded ? 2 : 3))
    .map(({ name, columns }) => {
      const [min, max] = guessRange(columns);
      return { key: nextAxisKey(preparation.axes), name, items: columns.map((c) => c.key), reversed: columns.map((c) => c.key).filter((k) => turned.has(k)), min, max, minAnswered: 0.8 };
    });
}
