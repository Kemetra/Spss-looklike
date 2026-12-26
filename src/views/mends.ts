import type { DataColumn, Mend, Preparation } from "../types/dataAnalysis";

/** The words among the numbers of a column, when the app can list them all and nothing else was decided about them. */
export function strayWords(column: DataColumn, preparation: Preparation): DataColumn["strayText"] {
  const listed = column.strayText.reduce((n, s) => n + s.count, 0);
  const decided = preparation.codings.some((c) => c.columns.includes(column.key)) || preparation.themes?.some((s) => s.column === column.key);
  return listed > 0 && listed === column.strayCells && !decided ? column.strayText : [];
}

/** Written answers that were read are known by their words, so the words of such a column are neither joined nor taken apart. */
export const canJoin = (key: string, preparation: Preparation) => !preparation.themes?.some((s) => s.column === key);

/** Adds a decision. The number of the answer that stays counts for all of its ways. People who were left out stay out by the words that they wrote. */
export function withMend(preparation: Preparation, mend: Mend): Preparation {
  const next = { ...preparation, mends: [...(preparation.mends ?? []), mend] };
  if (mend.type === "numbers") return next;
  const { column, texts, to } = mend;
  return {
    ...next,
    // Other columns with the same numbers can still have the other ways.
    codings: preparation.codings.map((c) => (c.columns.length === 1 && c.columns[0] === column ? { ...c, answers: c.answers.filter((a) => a.text === to || !texts.includes(a.text)) } : c)),
  };
}

/** Takes a decision back. What was decided about the answer goes on for each of the words that come back. */
export function withoutMend(preparation: Preparation, mend: Mend): Preparation {
  const mends = (preparation.mends ?? []).filter((m) => m !== mend);
  /** The words behind an answer that people were left out by. */
  const wordsOf = (text: string) => (mend.type === "same" ? (text === mend.to ? mend.texts : []) : mend.answers.filter((a) => a.value !== null && String(a.value) === text).map((a) => a.text));
  const excluded = preparation.excluded?.flatMap((e) => (e.type === "answer" && e.column === mend.column ? [...new Set([e.text, ...wordsOf(e.text)])].map((text) => ({ ...e, text })) : [e]));
  const next = { ...preparation, mends, ...(excluded && { excluded: excluded.filter((e, i) => !excluded.slice(0, i).some((o) => JSON.stringify(o) === JSON.stringify(e))) }) };
  // A number that means "no answer" says nothing about a column that has words again.
  if (mend.type === "numbers") return { ...next, missing: preparation.missing.filter((m) => m.column !== mend.column) };
  const { column, texts, to } = mend;
  const withWays = (answers: { text: string; value: number | null }[]) => {
    const kept = answers.find((a) => a.text === to);
    return kept ? [...answers, ...texts.filter((t) => !answers.some((a) => a.text === t)).map((text) => ({ text, value: kept.value }))] : answers;
  };
  return {
    ...next,
    mends: mends.map((m) => (m.type === "numbers" && m.column === column ? { ...m, answers: withWays(m.answers) } : m)),
    codings: preparation.codings.map((c) => (c.columns.includes(column) ? { ...c, answers: withWays(c.answers) } : c)),
  };
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
/** Whether a saved decision can be read. */
export const isMend = (m: unknown): m is Mend =>
  isRecord(m) &&
  typeof m.column === "string" &&
  (m.type === "same"
    ? typeof m.to === "string" && Array.isArray(m.texts) && m.texts.every((t) => typeof t === "string")
    : m.type === "numbers" && Array.isArray(m.answers) && m.answers.every((a) => isRecord(a) && typeof a.text === "string" && (a.value === null || Number.isFinite(a.value))));
