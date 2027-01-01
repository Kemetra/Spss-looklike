import type { DatasetSummary, Mend } from "../types/dataAnalysis";
import { calledSince, renamed } from "./mends";
import type { Choices } from "./analysisChoices";

/**
 * The texts of the answers that were chosen, as "V2=1". A choice keeps the number of an answer, but the words of a column
 * are numbered in their order, so one word more or less gives the others new numbers.
 */
export type ChosenWords = Record<string, string>;

/** Puts every chosen answer through `now`, which gives its number, or "" when it has to be chosen again. */
function withAnswers(choices: Choices, now: (key: string, code: string) => string): Choices {
  const each = (entries: Record<string, string>) => Object.fromEntries(Object.entries(entries).map(([key, code]) => [key, code && now(key, code)]));
  /** A group of a column is "V2=1"; "V17" is a factor. Two groups that are one now keep only what was said of both. */
  const groups = (entries: Record<string, number>) => {
    const all = Object.entries(entries).flatMap(([id, said]): [string, number][] => {
      const [key, code] = id.split("=");
      if (code === undefined) return [[id, said]];
      const next = now(key, code);
      return next ? [[`${key}=${next}`, said]] : [];
    });
    return Object.fromEntries(all.filter(([id, said]) => all.every(([other, also]) => other !== id || also === said)));
  };
  const about = (choices.kind === "waiting" ? choices.others[0] : choices.outcome) ?? "";
  return {
    ...choices,
    event: choices.event && now(about, choices.event),
    right: each(choices.right),
    members: each(choices.members),
    theories: choices.theories.map((t) => ({ ...t, places: groups(t.places), signs: groups(t.signs) })) as Choices["theories"],
  };
}

export function chosenWords(choices: Choices, data: DatasetSummary): ChosenWords {
  const found: ChosenWords = {};
  withAnswers(choices, (key, code) => {
    const text = data.columns.find((c) => c.key === key)?.answers.find((a) => String(a.value) === code)?.text;
    if (text !== undefined) found[`${key}=${code}`] = text;
    return code;
  });
  return found;
}

/** The same for a file whose columns have other places; `move` returns "" for a column that is gone. */
export const moveWords = (words: ChosenWords, move: (key: string) => string): ChosenWords =>
  Object.fromEntries(
    Object.entries(words).flatMap(([id, text]) => {
      const [key, code] = id.split("=");
      return move(key) ? [[`${move(key)}=${code}`, text]] : [];
    }),
  );

type Same = { column: string; texts: string[]; to: string };
/** Ways of writing one answer that were joined by the last decision, and ways that came apart. */
function changesOf(before: Mend[] = [], after: Mend[] = []) {
  const joins = (mends: Mend[]) => mends.flatMap((m): Same[] => renamed(m).map(({ texts, to }) => ({ column: m.column, texts, to })));
  const without = (mends: Mend[], others: Mend[]) => joins(mends).filter((m) => !joins(others).some((o) => JSON.stringify(o) === JSON.stringify(m)));
  return { joined: without(after, before), apart: without(before, after) };
}

/** The choices with the same answers as before, whatever their numbers are in `data` now. */
export function followWords(choices: Choices, words: ChosenWords, data: DatasetSummary, before?: Mend[], after?: Mend[]): Choices {
  const { joined, apart } = changesOf(before, after);
  const called = (key: string, text: string) =>
    // Of a group that came apart nobody knows which answer was meant. A number that lost its name, or got another one, is the same answer.
    joined.find((m) => m.column === key && m.texts.includes(text))?.to ?? calledSince(before, after, key, text);
  const next = withAnswers(choices, (key, code) => {
    const text = words[`${key}=${code}`];
    const column = data.columns.find((c) => c.key === key);
    // Work that was saved without the words keeps its numbers.
    if (text === undefined || !column) return code;
    const answer = column.answers.find((a) => a.text === called(key, text));
    return answer ? String(answer.value) : "";
  });
  const { accepted } = choices;
  const also = [...joined.filter((m) => m.texts.some((t) => accepted.includes(t))).map((m) => m.to), ...apart.filter((m) => accepted.includes(m.to)).flatMap((m) => m.texts)];
  return {
    ...next,
    against: called(choices.outcome, choices.against),
    // Other columns can still have the other ways.
    accepted: [...new Set([...accepted, ...also])],
    // "V1:99" is a number that means no answer, and in a column of words 99 is one of the words.
    noAnswer: Object.fromEntries(Object.entries(choices.noAnswer).filter(([id]) => data.columns.find((c) => c.key === id.split(":")[0])?.kind !== "text")),
  };
}
