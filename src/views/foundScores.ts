import type { Axis, DataColumn, DatasetSummary, FoundScore, Preparation } from "../types/dataAnalysis";
import { isTotal, ownName } from "./analysisChoices";
import { nextAxisKey } from "./questionnaire";

/** A score that the file holds already, and the axis that the person can make of it. */
export interface ScoreToTake {
  score: FoundScore;
  column: DataColumn;
  axis: Axis;
  /** Numbers in the items that the questionnaire does not offer. No axis can be made before the person says what they mean. */
  outside: { column: string; value: number; isCode: boolean }[];
  /** The items do not count as the file counted them, so the person looks first. */
  careful: boolean;
}

/** SPSS notes in this column whom a choice of cases left in. */
export const FILTER = "filter_$";

const MOST_LETTERS = 120;
const same = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));

/** The name of the score for its axis. A column of the file that keeps this name leaves another one for the axis. */
function axisNameOf(data: DatasetSummary, preparation: Preparation, column: DataColumn): string {
  const name = (column.code ? column.name : (column.description?.trim() || column.name)).slice(0, MOST_LETTERS);
  const isTaken = (n: string) => data.columns.some((c) => c.name === n && !(c === column && c.code)) || preparation.axes.some((a) => a.name === n);
  if (!isTaken(name)) return name;
  const word = /[\u0600-\u06FF]/.test(name) ? "محور" : "axis";
  for (let n = 1; ; n += 1) {
    const other = `${name} (${word}${n > 1 ? ` ${n}` : ""})`;
    if (!isTaken(other)) return other;
  }
}

/** The scores of the file that are no axis yet. One that is made of other scores waits until these are axes. */
export function scoresToTake(data: DatasetSummary, preparation: Preparation): ScoreToTake[] {
  const column = new Map(data.columns.map((c) => [c.key, c]));
  const scores = data.found?.scores ?? [];
  const axisOf = (key: string) => {
    const score = scores.find((s) => s.column === key && !s.ofScores);
    return score && preparation.axes.find((a) => same(a.items, score.items));
  };
  return scores.flatMap((score): ScoreToTake[] => {
    const about = column.get(score.column);
    const parts = score.ofScores ? score.items.map(axisOf) : [];
    if (!about || parts.some((p) => !p || p.min !== parts[0]!.min || p.max !== parts[0]!.max)) return [];
    const items = score.ofScores ? parts.map((p) => p!.key) : score.items;
    if (preparation.axes.some((a) => isTotal(a) === score.ofScores && same(a.items, items))) return [];
    const { min, max, minAnswered, unturned, reversed } = score;
    const outside = score.ofScores ? [] : items.flatMap((k) => {
      const { answers = [], suspectCodes = [] } = column.get(k) ?? {};
      return answers.filter((a) => a.value < min || a.value > max).map(({ value }) => ({ column: k, value, isCode: suspectCodes.includes(value) }));
    });
    const axis = { key: nextAxisKey(preparation.axes), name: axisNameOf(data, preparation, about), items, reversed: score.ofScores ? [] : [...reversed, ...unturned], min, max, minAnswered };
    return [{ score, column: about, axis, outside, careful: unturned.length + outside.length > 0 }];
  });
}

/** The scores of the file that are axes by now: the key of the axis, and the column that the file has for it. */
export function olderScores(data: DatasetSummary): Map<string, DataColumn> {
  const column = new Map(data.columns.map((c) => [c.key, c]));
  const older = new Map<string, DataColumn>();
  for (const { key, origin } of data.columns) {
    if (origin?.type !== "score") continue;
    const items = origin.items.map((k) => {
      const from = column.get(k)?.origin;
      return from?.type === "reversed" ? from.from : k;
    });
    const score = data.found?.scores.find((s) => !s.ofScores && same(s.items, items));
    if (score && column.has(score.column)) older.set(key, column.get(score.column)!);
  }
  return older;
}

/** Columns that nobody means by a name: turned copies of items, scores whose axis is there, and the choice of cases. */
export const spareColumns = (data: DatasetSummary) =>
  new Set([...(data.found?.copies ?? []).map((c) => c.column), ...[...olderScores(data).values()].map((c) => c.key), ...data.columns.filter((c) => ownName(c) === FILTER).map((c) => c.key)]);

/** Axes for all scores that need no look, and then for the totals of these. */
export function takeAll(data: DatasetSummary, preparation: Preparation): Axis[] {
  const axes = [...preparation.axes];
  for (;;) {
    const next = scoresToTake(data, { ...preparation, axes }).find((s) => !s.careful);
    if (!next) return axes;
    axes.push(next.axis);
  }
}

/** Whether the numbers in the column of the file are wrong for some people, or were when it was made. */
export const isDoubtful = ({ unturned, codesCounted, short }: FoundScore) => unturned.length + codesCounted + short > 0;
