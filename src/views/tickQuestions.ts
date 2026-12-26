import type { DataColumn } from "../types/dataAnalysis";

/** A question where people chose all that apply, with a column for each choice, as survey programs write it. */
export interface TickQuestion {
  question: string;
  keys: string[];
  /** The answers that mean "chosen", where the others have one too. */
  accepted: string[];
}

/** "Which do you use? [Phone]" and "Which do you use?/Phone": the question, and the choice. */
const PARTS = [/^(.*\S)\s*\[([^[\]]+)\]$/u, /^(.*\S)\s*\/\s*([^/]+)$/u];
const isChosen = (text: string) => ["1", "true"].includes(text.toLowerCase());
const isLeft = (text: string) => ["0", "false"].includes(text.toLowerCase());

/** The answers that mean "chosen" in a column of one choice; null when it is no such column. */
function chosenIn({ answers, distinct, origin }: DataColumn): string[] | null {
  const texts = answers.map((a) => a.text);
  if (origin || texts.length !== distinct || distinct === 0 || distinct > 2) return null;
  if (texts.every((x) => isChosen(x) || isLeft(x))) return texts.filter(isChosen);
  // Filled with its own words when the person chose it.
  return distinct === 1 ? [] : null;
}

export function tickQuestions(columns: DataColumn[]): TickQuestion[] {
  const found = new Map<string, TickQuestion>();
  for (const column of columns) {
    const question = PARTS.map((part) => part.exec(column.name)?.[1]).find((q) => q);
    const chosen = question && chosenIn(column);
    if (!chosen) continue;
    const known = found.get(question) ?? { question, keys: [], accepted: [] };
    found.set(question, { question, keys: [...known.keys, column.key], accepted: [...new Set([...known.accepted, ...chosen])] });
  }
  return [...found.values()].filter((q) => q.keys.length > 1);
}

/** Columns where an empty cell says that the person did not choose this, and not that an answer is missing. */
export const emptyMeansNo = (columns: DataColumn[]) => {
  const ticks = new Set(tickQuestions(columns).flatMap((q) => q.keys));
  return new Set(columns.filter((c) => ticks.has(c.key) && c.distinct === 1 && !isLeft(c.answers[0].text)).map((c) => c.key));
};
