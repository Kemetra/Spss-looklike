import type { Axis, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import type { Scale } from "../types/planning";
import { isTotal } from "./analysisChoices";
import { answerWords, isNoAnswer, itemColumns, nextAxisKey, plainText, questionName } from "./questionnaire";

/** The library of questionnaire scales: making one, finding its items in a file, and using it there. */

export const newId = () => crypto.randomUUID();

export const blankScale = (): Scale => ({ id: newId(), name: "", source: "", min: 1, max: 5, answers: [], minAnswered: 0.8, axes: [{ name: "", items: [] }], total: null });

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** The saved library, without entries that cannot be read. */
export function readLibrary(raw: unknown): Scale[] {
  const list = isRecord(raw) && Array.isArray(raw.scales) ? raw.scales : [];
  return list.filter(
    (s): s is Scale =>
      isRecord(s) &&
      [s.id, s.name, s.source].every((x) => typeof x === "string") &&
      [s.min, s.max, s.minAnswered].every((x) => typeof x === "number") &&
      Array.isArray(s.answers) &&
      s.answers.every((a) => isRecord(a) && typeof a.text === "string" && typeof a.value === "number") &&
      Array.isArray(s.axes) &&
      s.axes.every((a) => isRecord(a) && typeof a.name === "string" && Array.isArray(a.items) && a.items.every((i) => isRecord(i) && typeof i.text === "string" && typeof i.reversed === "boolean")) &&
      (s.total === null || typeof s.total === "string"),
  );
}

/** Pasted items, one on each line, without the numbers that a document puts before them. */
export const readItems = (text: string): string[] => [
  ...new Set(
    text
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*(?:[0-9٠-٩]{1,3}\s*[-–.):/]+|[-•*])\s*/u, "").trim())
      .filter(Boolean),
  ),
];

export type ScaleProblem = "name" | "taken" | "range" | "answers" | "axisName" | "items" | "twice" | "total";

/** What still keeps a scale from being saved. */
export function scaleProblem(scale: Scale, others: Scale[]): ScaleProblem | null {
  const name = plainText(scale.name);
  const axes = scale.axes.map((a) => plainText(a.name));
  const items = scale.axes.flatMap((a) => a.items.map((i) => plainText(i.text)));
  if (!name) return "name";
  if (others.some((s) => s.id !== scale.id && plainText(s.name) === name)) return "taken";
  if (!Number.isInteger(scale.min) || !Number.isInteger(scale.max) || scale.max <= scale.min || scale.max - scale.min > 10) return "range";
  const words = scale.answers.map((a) => plainText(a.text));
  if (words.length > 0 && (words.includes("") || new Set(words).size !== scale.max - scale.min + 1)) return "answers";
  if (axes.length === 0 || axes.includes("") || new Set(axes).size < axes.length) return "axisName";
  if (scale.axes.some((a) => a.items.length < 2)) return "items";
  if (new Set(items).size < items.length) return "twice";
  if (scale.total !== null && (!plainText(scale.total) || axes.includes(plainText(scale.total)))) return "total";
  return null;
}

/** The question of a column: its label when the name is only a code. */
const itemText = (data: DatasetSummary, key: string): string => {
  const column = data.columns.find((c) => c.key === key)!;
  const file = fileColumnOf(data, column);
  const text = file.description?.trim() || questionName(data, column);
  return /^.+?\s*\[(.+)\]$/s.exec(text)?.[1].trim() ?? text.trim();
};

const fileColumnOf = (data: DatasetSummary, column: DataColumn): DataColumn => {
  const from = column.origin?.type === "coded" ? column.origin.from : null;
  return data.columns.find((c) => c.key === from) ?? column;
};

/** The axes of an open file that can become one scale: those that offer the same answers. */
export const axesForScale = (preparation: Preparation): Axis[] => {
  const axes = preparation.axes.filter((a) => !isTotal(a));
  return axes.filter((a) => a.min === axes[0].min && a.max === axes[0].max);
};

/** A scale made from axes that the person already built in an open file. */
export function scaleFromAxes(data: DatasetSummary, preparation: Preparation, keys: string[]): Scale {
  const axes = preparation.axes.filter((a) => keys.includes(a.key));
  const used = new Set(axes.flatMap((a) => a.items));
  const words = new Map<number, string>();
  for (const coding of preparation.codings.filter((c) => c.columns.some((k) => used.has(`C${k.slice(1)}`)))) {
    for (const a of coding.answers) if (a.value !== null && !words.has(a.value)) words.set(a.value, answerWords(a.text));
  }
  const { min, max } = axes[0];
  const total = preparation.axes.find((a) => isTotal(a) && a.items.length === keys.length && a.items.every((k) => keys.includes(k)));
  return {
    ...blankScale(),
    min,
    max,
    minAnswered: axes[0].minAnswered,
    // Answers that nobody gave are missing here; the person can add them.
    answers: words.size === 0 ? [] : Array.from({ length: max - min + 1 }, (_, i) => ({ value: min + i, text: words.get(min + i) ?? "" })),
    axes: axes.map((a) => ({ name: a.name, items: a.items.map((k) => ({ text: itemText(data, k), reversed: a.reversed.includes(k) })) })),
    total: total?.name ?? null,
  };
}

const withoutCode = (text: string) => text.replace(/^\s*(?:\p{L}[\p{L}_]{0,9}?)?[\s_.-]*[0-9٠-٩]{1,3}\s*[:.)\-–]\s*/u, "");

/** Every way to read the question behind a column. */
function labelsOf(column: DataColumn): string[] {
  const texts = [column.name, column.description ?? ""];
  const inner = texts.flatMap((t) => /^.+?\s*\[(.+)\]$/s.exec(t)?.[1] ?? []);
  return [...new Set([...texts, ...inner].flatMap((t) => [t, withoutCode(t)]).map(plainText).filter(Boolean))];
}

/** The letters before the number of a question: "B" in "B3: We talk". Questions of one scale have the same ones. */
const seriesOf = (name: string) => /^\s*(\p{L}[\p{L}_]{0,9}?)[\s_.-]*[0-9٠-٩]{1,3}\s*[:.)\-–]/u.exec(name)?.[1] ?? "";

/** A second column of one name is called "name (2)" when a file is opened. */
const withoutCopy = (name: string) => plainText(name.replace(/ \(\d+\)$/, ""));

const NEGATIONS = new Set(["لا", "لم", "لن", "ليس", "ليست", "لست", "غير", "عدم", "بدون", "دون", "مش", "ما", "not", "no", "never", "don", "doesn", "isn", "without", "hardly"]);

/** How alike two questions are, from 0 to 1. One that denies what the other says is another question. */
export function likeness(a: string, b: string): number {
  if (a === b) return 1;
  const [x, y] = [new Set(a.split(" ")), new Set(b.split(" "))];
  const negations = (s: Set<string>) => [...s].filter((w) => NEGATIONS.has(w)).sort().join();
  if (Math.min(x.size, y.size) < 3 || negations(x) !== negations(y)) return 0;
  return (2 * [...x].filter((w) => y.has(w)).length) / (x.size + y.size);
}
const ALIKE = 0.8;

/** Columns of the file that can hold the answers to an item and belong to no axis yet. */
export function openColumns(data: DatasetSummary, preparation: Preparation): DataColumn[] {
  const taken = new Set(preparation.axes.flatMap((a) => a.items.map((k) => k.slice(1))));
  const numbers = new Set(itemColumns(data).map((c) => c.key));
  return data.columns.filter((c) => !c.origin && !taken.has(c.key.slice(1)) && (numbers.has(c.key) || (c.kind === "text" && c.answers.length > 1)));
}

export interface ItemMatch {
  /** The column of the file, or "" when none was found. */
  column: string;
  /** Alike, but not the same words: the person should look. */
  unsure: boolean;
}

/** Finds the column of each item by its text. The result has the shape of `scale.axes`. */
export function matchScale(data: DatasetSummary, preparation: Preparation, scale: Scale): ItemMatch[][] {
  const columns = openColumns(data, preparation).map((c) => ({ key: c.key, name: withoutCopy(c.name), series: seriesOf(c.name), labels: labelsOf(c) }));
  const pairs = scale.axes.flatMap((axis, a) =>
    axis.items.flatMap((item, i) => {
      const texts = [...new Set([plainText(item.text), plainText(withoutCode(item.text))])].filter(Boolean);
      return columns.map((c) => ({ a, i, key: c.key, series: c.series, score: Math.max(0, ...c.labels.flatMap((l) => texts.map((t) => likeness(l, t)))) }));
    }),
  );
  const found = scale.axes.map((axis) => axis.items.map((): ItemMatch => ({ column: "", unsure: false })));
  const taken = new Set<string>();
  // Two scales of one file can hold the same sentence. It is taken from the columns that hold more of this scale, and
  // then from those that hold less beside it.
  const held = new Map<string, Set<string>>();
  for (const p of pairs) if (p.score === 1) held.set(p.series, (held.get(p.series) ?? new Set()).add(`${p.a} ${p.i}`));
  const own = new Set(pairs.filter((p) => p.score === 1).map((p) => p.key));
  const beside = new Map<string, number>();
  for (const c of columns) if (!own.has(c.key)) beside.set(c.series, (beside.get(c.series) ?? 0) + 1);
  const fits = (series: string) => (held.get(series)?.size ?? 0) - (beside.get(series) ?? 0) / (columns.length + 1);
  // Columns with other letters that hold the sentence too, and nothing but this scale, can be the right ones: then it is a guess.
  // The best pairs first, so that a similar question does not take the column of the exact one.
  for (const p of pairs.filter((x) => x.score >= ALIKE).sort((x, y) => y.score - x.score || fits(y.series) - fits(x.series))) {
    if (taken.has(p.key) || found[p.a][p.i].column) continue;
    taken.add(p.key);
    found[p.a][p.i] = { column: p.key, unsure: p.score < 1 || pairs.some((x) => x.a === p.a && x.i === p.i && x.key !== p.key && x.score === 1 && (fits(x.series) === fits(p.series) || (x.series !== p.series && !beside.has(x.series)))) };
  }
  // When the own column of a sentence is not in the file, the same sentence of another scale takes its place. The columns of
  // that scale have other letters, and hold questions that this one does not have.
  const at = new Map(columns.map((c) => [c.key, c]));
  const several = new Set([...taken].map((key) => at.get(key)!.series)).size > 1;
  const isForeign = (series: string) => several && columns.some((c) => c.series === series && !taken.has(c.key));
  const isTwin = (key: string) => columns.some((c) => c.key !== key && c.name === at.get(key)!.name);
  return found.map((axis) => axis.map((m) => (m.column && (isForeign(at.get(m.column)!.series) || isTwin(m.column)) ? { ...m, unsure: true } : m)));
}

/** Gives the items the columns that follow one another from `first`, for files with short names. */
export function matchInOrder(data: DatasetSummary, preparation: Preparation, scale: Scale, first: string): ItemMatch[][] {
  const columns = openColumns(data, preparation).map((c) => c.key);
  let at = columns.indexOf(first);
  return scale.axes.map((axis) => axis.items.map(() => ({ column: (at < 0 ? undefined : columns[at++]) ?? "", unsure: false })));
}

export const countMatched = (found: ItemMatch[][]) => found.flat().filter((m) => m.column).length;

/** The scale of the library that this file seems to use, if most of its items are there. */
export function findScale(data: DatasetSummary, preparation: Preparation, library: Scale[]) {
  const fits = library.map((scale) => {
    const found = matchScale(data, preparation, scale);
    return { scale, found, matched: countMatched(found), of: found.flat().length };
  });
  return fits.filter((f) => f.matched >= 2 && f.matched >= 0.6 * f.of).sort((a, b) => b.matched - a.matched);
}

/** Every answer in words among the matched columns, with its number in the scale; `undefined` when the scale does not know it. */
export function answersToCode(data: DatasetSummary, preparation: Preparation, scale: Scale, found: ItemMatch[][]) {
  const coded = new Set(preparation.codings.flatMap((c) => c.columns));
  const columns = found
    .flat()
    .map((m) => data.columns.find((c) => c.key === m.column))
    .filter((c): c is DataColumn => c !== undefined && c.kind === "text" && !coded.has(c.key));
  const known = new Map(scale.answers.map((a) => [plainText(a.text), a.value]));
  const counts = new Map<string, number>();
  for (const a of columns.flatMap((c) => c.answers)) counts.set(a.text, (counts.get(a.text) ?? 0) + a.count);
  return {
    columns: columns.map((c) => c.key),
    answers: [...counts].map(([text, count]) => {
      const value: number | null | undefined = known.get(plainText(text)) ?? known.get(plainText(answerWords(text))) ?? (isNoAnswer(text) ? null : undefined);
      return { text, count, value };
    }),
  };
}

/** Columns that got numbers earlier which the scale would not give, so the scores would mean something else. */
export function numberedOtherwise(data: DatasetSummary, preparation: Preparation, scale: Scale, found: ItemMatch[][]): DataColumn[] {
  const known = new Map(scale.answers.map((a) => [plainText(a.text), a.value]));
  return data.columns.filter((column) => {
    const coding = found.flat().some((m) => m.column === column.key) && preparation.codings.find((c) => c.columns.includes(column.key));
    return (
      coding &&
      coding.answers.some((a) => {
        const wanted = known.get(plainText(a.text)) ?? known.get(plainText(answerWords(a.text)));
        return a.value !== null && (a.value < scale.min || a.value > scale.max || (wanted !== undefined && wanted !== a.value));
      })
    );
  });
}

/** The preparation with the scale added: its numbers, its axes and its total. Items without a column are left out. */
export function applyScale(data: DatasetSummary, preparation: Preparation, scale: Scale, found: ItemMatch[][], answers: { text: string; value: number | null }[]): Pick<Preparation, "codings" | "axes"> {
  const { columns } = answersToCode(data, preparation, scale, found);
  const codings = columns.length > 0 ? [...preparation.codings, { columns, answers }] : preparation.codings;
  const coded = new Set(codings.flatMap((c) => c.columns));
  const keyOf = (column: string) => (coded.has(column) ? `C${column.slice(1)}` : column);
  const axes = [...preparation.axes];
  const made: string[] = [];
  scale.axes.forEach((axis, a) => {
    const items = axis.items.map((item, i) => ({ ...item, column: found[a][i].column })).filter((i) => i.column);
    if (items.length < 2) return;
    const key = nextAxisKey(axes);
    made.push(key);
    axes.push({
      key,
      name: axis.name,
      items: items.map((i) => keyOf(i.column)),
      reversed: items.filter((i) => i.reversed).map((i) => keyOf(i.column)),
      min: scale.min,
      max: scale.max,
      minAnswered: scale.minAnswered,
    });
  });
  // A total of some of the axes would not be the total of the scale.
  if (scale.total !== null && made.length > 1 && made.length === scale.axes.length) {
    axes.push({ key: nextAxisKey(axes), name: scale.total, items: made, reversed: [], min: scale.min, max: scale.max, minAnswered: 1 });
  }
  return { codings, axes };
}
