import type { AnswerOrder, DataColumn, DatasetSummary, Mend, Preparation } from "../types/dataAnalysis";
import { plainText } from "./questionnaire";

/** The words among the numbers of a column, when the app can list them all and nothing else was decided about them. */
export function strayWords(column: DataColumn, preparation: Preparation): DataColumn["strayText"] {
  const listed = column.strayText.reduce((n, s) => n + s.count, 0);
  return listed > 0 && listed === column.strayCells && canBeNumbers(column, preparation) ? column.strayText : [];
}

/** Whether nothing was decided about the words of a column that goes by them. */
export const canBeNumbers = ({ key }: DataColumn, preparation: Preparation) =>
  !preparation.codings.some((c) => c.columns.includes(key)) && !preparation.themes?.some((s) => s.column === key);

/** Written answers that were read are known by their words, so the words of such a column are neither joined nor taken apart. */
export const canJoin = (key: string, preparation: Preparation) => !preparation.themes?.some((s) => s.column === key);

/**
 * Columns whose answers can be put together in a group. The answers to an item, and answers that have numbers already,
 * stand at a distance from each other, so a group of them would need a number that nobody gave.
 */
export const groupable = (data: DatasetSummary, preparation: Preparation): DataColumn[] =>
  preparation.joined
    ? []
    : data.columns.filter(
        (c) =>
          !c.origin && c.answers.length > 2 && (c.kind === "text" ? !c.strayCells : c.labelled) && canJoin(c.key, preparation) &&
          !preparation.codings.some((x) => x.columns.includes(c.key)) && !preparation.axes.some((a) => a.items.includes(c.key)),
      );

/** Different numbers that a person can still name one by one. */
const MOST_NAMES = 10;
/** Columns whose whole numbers can stand for answers, such as 1 and 2 for two groups, those with the fewest first. The items of an axis are left out: their numbers count. */
export const nameable = (data: DatasetSummary, preparation: Preparation): DataColumn[] =>
  preparation.joined
    ? []
    : data.columns
        .filter(
          (c) =>
            !c.origin && c.kind === "numeric" && !c.labelled && c.answers.length > 1 && c.answers.length <= MOST_NAMES && c.answers.every((a) => Number.isInteger(a.value)) &&
            !preparation.axes.some((a) => a.items.includes(c.key)),
        )
        .sort((a, b) => a.answers.length - b.answers.length);

/** What an answer is called after a decision: the texts that it had, and its text now. */
export const renamed = (m: Mend): { texts: string[]; to: string }[] => (m.type === "same" ? [m] : m.type === "names" ? m.answers.map((a) => ({ texts: [String(a.value)], to: a.text })) : []);
/** An answer of a column as it is called after these decisions. */
export const calledNow = (mends: Mend[] = [], column: string, answer: string): string =>
  mends.reduce((said, m) => (m.column === column ? (renamed(m).find((r) => r.texts.includes(said))?.to ?? said) : said), answer);

/** An answer as it is called after `is`, where it was called `answer` after `was`. A name goes by its number, so another name for it is the same answer. */
export function calledSince(was: Mend[] = [], is: Mend[] = [], column: string, answer: string): string {
  const number = was.flatMap((m) => (m.type === "names" && m.column === column ? m.answers : [])).find((a) => a.text === answer)?.value;
  return calledNow(is, column, number === undefined ? answer : String(number));
}

/**
 * What the answers of two columns are called when they are put side by side, as the engine does it (`side_by_side`): names that the person
 * gave change nothing about which answers belong together, unless one name stands at other numbers in the two columns. `counts`: the answers
 * that are not left out.
 */
export function calledBeside(a: DataColumn, b: DataColumn, counts: (column: DataColumn, value: number) => boolean = () => true): (column: DataColumn, answer: { text: string; value: number }) => string {
  const bare = (c: DataColumn) => c.kind === "numeric" && !c.origin && !c.labelled;
  const isNamed = Boolean(a.named || b.named) && [a, b].every((c) => c.named || bare(c));
  const nameIn = (c: DataColumn, value: number) => c.answers.find((x) => x.value === value && x.text !== String(value))?.text;
  const names = (c: DataColumn) => c.answers.filter((x) => counts(c, x.value) && nameIn(c, x.value) !== undefined);
  const isCrossed = names(a).some((x) => names(b).some((y) => y.text === x.text && y.value !== x.value));
  return (column, { text, value }) => {
    if (!isNamed) return text;
    if (!isCrossed) return String(value);
    const other = nameIn(column === a ? b : a, value);
    return other !== undefined && nameIn(column, value) === undefined && !names(column).some((x) => x.text === other) ? other : text;
  };
}

/** A group was made of these names, so they cannot go before it does. */
export const isUnderGroup = (mend: Mend, mends: Mend[]) => mend.type === "names" && mends.some((m) => m.type === "same" && m.column === mend.column);

/** Columns of words whose answers are all listed, so that the person can put them in another order. */
export const orderable = (data: DatasetSummary, preparation: Preparation): DataColumn[] =>
  preparation.joined
    ? []
    : data.columns.filter(
        (c) =>
          !c.origin && c.kind === "text" && !c.strayCells && c.answers.length > 1 && c.answers.length === c.distinct && canJoin(c.key, preparation) &&
          // The numbers of these answers say their order already.
          !preparation.codings.some((x) => x.columns.includes(c.key)),
      );

/** `answers`: the texts from the first to the last; null for the order that the app gives them. */
export function withOrder({ orders: before = [], ...preparation }: Preparation, column: string, answers: string[] | null): Preparation {
  const orders = [...before.filter((o) => o.column !== column), ...(answers ? [{ column, answers }] : [])];
  return orders.length > 0 ? { ...preparation, orders } : preparation;
}

/** The orders with `now` in the place of each answer of a column. */
const inPlace = (orders: AnswerOrder[] | undefined, column: string, now: (text: string) => string[]) =>
  orders && { orders: orders.map((o) => (o.column === column ? { ...o, answers: [...new Set(o.answers.flatMap(now))] } : o)) };

const signs = (text: string) => (text.match(/[-+<>≤≥%]/g) ?? []).join("");
/** Whether the answers are one answer, written in several ways. A+ is not A. */
export const isOneAnswer = (texts: string[]) => texts.every((t) => plainText(t) === plainText(texts[0]) && signs(t) === signs(texts[0]));

/** The decision that these answers count as one from now on. What is written about it tells ways of writing from a group. */
export function joinOf(column: DataColumn, texts: string[], to: string): Mend {
  const ways = column.kind === "text" && texts.includes(to) && isOneAnswer(texts);
  return { type: "same", column: column.key, texts, to, ...(!ways && { grouped: true }) };
}
/** Whether somebody else gave the name of the group as an answer. */
export const isTaken = (column: DataColumn, texts: string[], to: string) => !texts.includes(to) && column.answers.some((a) => a.text === to);

/** Answers of a column that a person puts together. */
export interface Join {
  column: string;
  texts: string[];
  to: string;
}
/** Whether these answers can become one of the column. */
export const isJoin = (column: DataColumn | undefined, { texts, to }: Pick<Join, "texts" | "to">) => column !== undefined && texts.length > 1 && to.trim() !== "" && !isTaken(column, texts, to.trim());

/** A name for answers that become one: the way that most people wrote, or all of them in one line. */
export function nameOfJoin(column: DataColumn, texts: string[], locale: "ar" | "en"): string {
  if (texts.length === 0) return "";
  const most = column.answers.filter((a) => texts.includes(a.text)).sort((a, b) => b.count - a.count)[0];
  return isOneAnswer(texts) ? (most?.text ?? texts[0]) : texts.join(locale === "ar" ? " و" : " and ");
}

/** Adds a decision. The number of the answer that stays counts for all of its ways. People who were left out stay out by the words that they wrote. */
export function withMend(preparation: Preparation, mend: Mend): Preparation {
  const next = { ...preparation, mends: [...(preparation.mends ?? []), mend] };
  // Numbers have their own order.
  if (mend.type === "numbers") return { ...next, ...(next.orders && { orders: next.orders.filter((o) => o.column !== mend.column) }) };
  // The numbers stay, so what was said about them stays too.
  if (mend.type === "names") return next;
  const { column, texts, to } = mend;
  return {
    ...next,
    ...inPlace(next.orders, column, (text) => [texts.includes(text) ? to : text]),
    // Other columns with the same numbers can still have the other ways.
    codings: preparation.codings.map((c) => (c.columns.length === 1 && c.columns[0] === column ? { ...c, answers: c.answers.filter((a) => a.text === to || !texts.includes(a.text)) } : c)),
  };
}

/** Takes a decision back. What was decided about the answer goes on for each of the words that come back. */
export function withoutMend(preparation: Preparation, mend: Mend): Preparation {
  const mends = (preparation.mends ?? []).filter((m) => m !== mend);
  /** The words behind an answer that people were left out by. */
  const wordsOf = (text: string) => (mend.type !== "numbers" ? renamed(mend).filter((r) => r.to === text).flatMap((r) => r.texts) : mend.answers.filter((a) => a.value !== null && String(a.value) === text).map((a) => a.text));
  /** The name of a group is nobody's own answer. */
  const isName = (text: string) => renamed(mend).some((r) => r.to === text && !r.texts.includes(text));
  const excluded = preparation.excluded?.flatMap((e) => (e.type === "answer" && e.column === mend.column ? [...new Set([...(isName(e.text) ? [] : [e.text]), ...wordsOf(e.text)])].map((text) => ({ ...e, text })) : [e]));
  const next = { ...preparation, mends, ...(excluded && { excluded: excluded.filter((e, i) => !excluded.slice(0, i).some((o) => JSON.stringify(o) === JSON.stringify(e))) }) };
  // A number that means "no answer" says nothing about a column that has words again.
  if (mend.type === "numbers") return { ...next, missing: preparation.missing.filter((m) => m.column !== mend.column) };
  if (mend.type === "names") return next;
  const { column, texts, to } = mend;
  const withWays = (answers: { text: string; value: number | null }[]) => {
    const kept = answers.find((a) => a.text === to);
    return kept ? [...answers, ...texts.filter((t) => !answers.some((a) => a.text === t)).map((text) => ({ text, value: kept.value }))] : answers;
  };
  return {
    ...next,
    ...inPlace(next.orders, column, (text) => (text === to ? texts : [text])),
    mends: mends.map((m) => {
      if (m.column !== column) return m;
      if (m.type === "numbers") return { ...m, answers: withWays(m.answers) };
      // A group inside another group: its answers are in the other one by themselves then.
      if (m.type === "names") return m;
      return isName(to) && m.texts.includes(to) ? { ...m, texts: [...new Set([...m.texts.filter((t) => t !== to), ...texts])] } : m;
    }),
    codings: preparation.codings.map((c) => (c.columns.includes(column) ? { ...c, answers: withWays(c.answers) } : c)),
  };
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
/** Whether a saved decision can be read. */
export const isMend = (m: unknown): m is Mend =>
  isRecord(m) &&
  typeof m.column === "string" &&
  (m.type === "same"
    ? typeof m.to === "string" && [undefined, true, false].includes(m.grouped as boolean | undefined) && Array.isArray(m.texts) && m.texts.every((t) => typeof t === "string")
    : (m.type === "numbers" || m.type === "names") && Array.isArray(m.answers) && m.answers.every((a) => isRecord(a) && typeof a.text === "string" && ((a.value === null && m.type === "numbers") || Number.isFinite(a.value))));
