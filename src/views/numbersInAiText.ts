import { reasonOf } from "../i18n/thesisWording";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { equationsIn, isNumber, LIMIT, QUOTED, type Equation } from "./equations";
import { asidesIn, checkNumbers, columnsOf, inside, Names, readNames, TAIL } from "./numbersInText";
import type { AnalysisItem } from "./outputs";
import { isCited, readSentences, type Said } from "./thesisSentences";

/**
 * Whose the numbers in a text of the assistant are. Where the reply is read, a number that is nowhere in the result is
 * marked. Here the right number of another variable is found, by the same rules as in a written thesis.
 */

export interface OwnersFound {
  /** Numbers that go against the results, with what the results say. */
  wrong: { said: string; reason: string }[];
  /** Numbers where the text leaves open whose they are. */
  open: string[];
}
export const NO_OWNERS: OwnersFound = { wrong: [], open: [] };

/** `before` stands above the text and is read only for what it speaks of. */
export function ownersIn(text: string, items: AnalysisItem[], locale: "ar" | "en", before = ""): OwnersFound {
  if (items.length === 0) return NO_OWNERS;
  const [above, own] = [before, text].map((part) => readSentences([{ text: "Results", level: 1, bold: false, table: false }, ...part.split("\n").map((line) => ({ text: line, level: null, bold: false, table: false }))]).map((s) => ({ ...s, heading: "" })));
  // The text goes on in the last paragraph of what stands above it.
  const from = (above.at(-1)?.line ?? 1) - 1;
  const said = own.map((s) => ({ ...s, line: s.line + from }));
  // The assistant was not told the numbers of an earlier time.
  const { remarks } = checkNumbers([...above, ...said], items.map((i) => ({ ...i, earlier: undefined })), new Set(), () => null);
  const wrong = remarks.filter((r) => r.state === "differs" && said.includes(r.said));
  const strays = straysIn(items);
  const open = said.flatMap((s, i) => {
    const mine = remarks.filter((r) => r.said === s && r.state !== "differs").map((r) => r.about.said);
    if (isCited(s.read)) return equationsIn(s.read).map((e) => e.text);
    return strays(s, [...above, ...said.slice(0, i)], mine.join(), wrong.some((r) => r.said === s));
  });
  return { wrong: wrong.map((r) => ({ said: r.about.said, reason: reasonOf(r.state, r.about, true, locale) })), open: [...new Set(open)] };
}

/* The line of a table that a number stands in */

interface Row {
  /** The names of the line itself. */
  label: Set<string>;
  /** These with those of its table and its columns. */
  names: Set<string>;
  /** Names that lines of this table have, without the outcome, which stands beside every number of an analysis. */
  rivals: Set<string>;
  /** Other lines of the table have other names, so that a number needs a name to be told apart. */
  isOneOfMany: boolean;
  /** For a line without a name, such as that of the whole model: the names that have a p of their own. */
  apart: Set<string>;
  cells: { value: number; ofP: boolean }[];
}
const isP = (column: { key: string } | undefined) => column !== undefined && /^p(?:_|$)/.test(column.key);
const rowsOf = (r: DataAnalysisResult, { id }: Names): Row[] => {
  const apart = new Set(r.tables.filter((t) => t.columns.some(isP)).flatMap((t) => t.rows.flatMap((row) => (row.label.names.length === 1 && row.label.names[0] !== r.outcome ? [id(row.label.names[0])] : []))));
  return r.tables.flatMap((t) => {
    const labels = t.rows.map((row) => new Set(row.label.names.map(id)));
    const rivals = new Set(labels.flatMap((l) => [...l]).filter((n) => !r.outcome || n !== id(r.outcome)));
    return t.rows.map((row, i) => ({ label: labels[i], names: new Set([...labels[i], ...[...(t.subject?.names ?? []), ...t.columns.flatMap((c) => c.names)].map(id)]), rivals, apart, isOneOfMany: labels[i].size > 0 && new Set(labels.map((l) => [...l].join())).size > 1, cells: row.cells.flatMap((value, c) => (typeof value === "number" ? [{ value, ofP: isP(t.columns[c]) }] : [])) }));
  });
};
/** Whether a line can be what the names speak of, the nearest first: none of them has another line of the same table. */
const isOf = ({ label, names, rivals, apart }: Row, near: Set<string>[], ofP: boolean) => {
  const own = near.map((said) => [...said].filter((n) => rivals.has(n))).find((said) => said.length > 0);
  if (ofP && label.size === 0 && near[0].size === 1 && apart.has([...near[0]][0])) return false;
  return own ? own.every((n) => names.has(n)) : label.size === 0 || near.some((said) => [...said].some((n) => names.has(n)));
};

const BARE = /(?<![\p{L}\p{N}_.])[-+]?\d*\.\d{2,}(?!\.?\d)/gu;
type Read = Pick<Equation, "value" | "decimals" | "bound" | "text" | "from" | "to"> & { statistic: Equation["statistic"] | null };
/** Numbers that no letter and no word tells of, such as that of "a coefficient of 0.41" or the ends of an interval. */
const bareIn = (read: string, equations: Equation[]) =>
  [...read.replace(QUOTED, (name) => "_".repeat(name.length)).matchAll(BARE)]
    .map((m): Read => ({ statistic: null, text: m[0], value: Number(m[0]), decimals: m[0].split(".")[1].length, bound: null, from: m.index, to: m.index + m[0].length }))
    .filter((b) => !equations.some((e) => b.from < e.to && b.to > e.from));

const LIMITS = new RegExp(LIMIT, "u");

/** Finds numbers that stand in a line of something else than the words beside them say. `open`: what the check above could not decide. */
function straysIn(items: AnalysisItem[]): (said: Said, above: Said[], open: string, isWrong: boolean) => string[] {
  const names = new Names(items.flatMap((i) => columnsOf(i.result)));
  const rows = items.flatMap((i) => rowsOf(i.result, names));
  /** "Lower by 0.18" is a right way to write -0.18. */
  const isIn = (e: Read, { cells }: Row) =>
    cells.some(({ value, ofP }) => {
      if (e.statistic !== null && ofP !== (e.statistic === "p")) return false;
      const ways = [value, ...(e.statistic === null && e.value > 0 ? [-value] : []), ...(e.statistic === "r2" ? [value / 100] : [])];
      return ways.some((x) => isNumber(e as Equation, x));
    });
  const namesIn = (read: string) => new Set(readNames(read, [...equationsIn(read), ...bareIn(read, equationsIn(read))], names).mentions.filter((m) => m.strength !== "loose").map((m) => m.id));
  return ({ read }, above, open, isWrong) => {
    const equations = equationsIn(read);
    const bare = bareIn(read, equations);
    const doubted = equations.filter((e) => open.includes(e.text));
    const asked: Read[] = isWrong ? doubted : [...doubted, ...bare].sort((a, b) => a.from - b.from);
    if (asked.length === 0) return [];
    const all: Read[] = [...equations, ...bare].sort((a, b) => a.from - b.from);
    const words = readNames(read, all, names);
    const mentions = words.mentions.filter((m) => m.strength !== "loose");
    const isStrange = words.strange.length + words.dividing.length > 0;
    const asides = asidesIn(read, 0);
    const main = mentions.filter((m) => !asides.some((a) => inside(m, a)));
    const idsIn = (from: number, to: number) => new Set([main, mentions].map((of) => of.filter((m) => inside(m, [from, to]))).find((of) => of.length > 0)?.map((m) => m.id));
    /** The names between two numbers, or before the first and after the last. */
    const parts = [...all, null].map((e, i) => idsIn(all[i - 1]?.to ?? 0, e?.from ?? read.length));
    /** "Above the usual guideline of 0.70." */
    const isLimit = (e: Read) => Number.isInteger(Math.round(e.value * 1e6) / 1e5) && LIMITS.test(read.slice(all[all.indexOf(e) - 1]?.to ?? 0, e.from));
    const isSure = (e: Read) => e.statistic !== "p" && !e.bound && !asked.includes(e);
    return asked
      .filter((e) => {
        const mine = rows.filter((r) => isIn(e, r));
        // A number that stands in no line comes from a note, such as a usual limit. An invented one is marked where the reply is read.
        if (mine.length === 0) return doubted.includes(e as Equation) && e.bound === null && !isLimit(e);
        if (isLimit(e) || mine.some((r) => all.some((o) => isSure(o) && isIn(o, r)))) return false;
        // The check above looks closer at what the sentence says. Its doubt goes only where the line has the names beside the number, or where it is about a p.
        if (doubted.includes(e as Equation) && e.statistic !== "p" && (isStrange || (mentions.length > 0 && mine.every((r) => r.label.size === 0)))) return true;
        const at = all.indexOf(e);
        // Names after a number are its own where a word such as "for" leads to them. Otherwise the nearest before it count.
        const [before, after] = [parts.slice(0, at + 1).reverse(), parts.slice(at + 1)];
        const near = [...(TAIL.test(read.slice(e.to)) ? [after[0], ...before, ...after.slice(1)] : [...before, ...after]), ...[...above].reverse().map((s) => namesIn(s.read))].filter((ids) => ids.size > 0);
        return near.length > 0 ? !mine.some((r) => isOf(r, near, e.statistic === "p")) : mine.every((r) => r.isOneOfMany);
      })
      .map((e) => e.text);
  };
}
