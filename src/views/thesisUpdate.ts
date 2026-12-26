import type { ThesisEdit, ThesisFile } from "../types/dataAnalysis";
import { fixed } from "./analysisReport";
import type { CheckedTable } from "./thesisCheck";
import { Mapped } from "./thesisNumbers";

/** Writes new numbers in the place of old ones, the way the thesis writes them. */

export const P_KEYS = new Set(["p", "p_holm", "p_exact"]);
const EASTERN = [/[\u0660-\u0669]/, /[\u06f0-\u06f9]/] as const;

/** `raw` is the old number as it stands in the thesis. Null when the new one cannot be written with certainty. */
export function rewrite(raw: string, decimals: number, value: number, key: string): string | null {
  if (!Number.isFinite(value) || decimals > 12) return null;
  const isP = P_KEYS.has(key);
  let digits = decimals;
  let bound = "";
  let size = Math.abs(value);
  if (isP && digits > 0) {
    const least = 10 ** -digits;
    if (Number(fixed(size, digits)) === 0) [bound, size] = ["<", least];
    else if (size < 1 && Number(fixed(size, digits)) === 1) [bound, size] = [">", 1 - least];
    // A value just above .05 never becomes .05, as everywhere in the app.
    else while (size > 0.05 && Number(fixed(size, digits)) === 0.05 && digits < 4) digits++;
    if (size > 0.05 && Number(fixed(size, digits)) === 0.05) return null;
  }
  let body = fixed(size, digits);
  const zero = Number(body) === 0;

  const marks = [...raw].filter((c) => /[.,،\u066b\u066c]/.test(c));
  const point = decimals > 0 ? marks.at(-1) : undefined;
  const thousands = decimals > 0 ? marks.at(-2) : marks[0];
  const [first, part] = body.split(".");
  let whole = first;
  if (thousands && whole.length > 3) whole = whole.replace(/\B(?=(\d{3})+$)/g, thousands);
  if (/^[^\d\u0660-\u0669\u06f0-\u06f9]*[.,،\u066b]/.test(raw) && whole === "0") whole = "";
  body = part === undefined ? whole : `${whole}${point ?? "."}${part}`;
  const eastern = EASTERN.findIndex((r) => r.test(raw));
  if (eastern >= 0) body = body.replace(/\d/g, (d) => String.fromCharCode((eastern === 0 ? 0x660 : 0x6f0) + Number(d)));

  const minus = /[-\u2212\u2010\u2011]/.exec(raw);
  if (value < 0 && !zero) {
    // A minus typed after the number, as some do from right to left, stays there.
    if (minus) return minus.index > raw.search(/[\d\u0660-\u0669\u06f0-\u06f9]/) ? `${body}${minus[0]}` : `${minus[0]}${body}`;
    return `\u200e-${body}\u200e`;
  }
  // The marks keep a sign on its side of the number between Arabic words.
  if (bound) return `\u200e${bound} ${body}\u200e`;
  return raw.includes("+") ? `+${body}` : body;
}

/** One number that can be replaced; `id` stays the same as long as the same text would be written. */
export interface Change {
  id: string;
  edit: ThesisEdit;
  /** An old number whose new value is known, not only a number that differs. */
  sure: boolean;
}

/** The changes that the check of one table offers, by row, cell and number. */
export function changesOf(thesis: ThesisFile, tables: CheckedTable[]): Map<string, Change> {
  const all = new Map<string, Change>();
  tables.forEach((table, t) =>
    table.rows.forEach((row, r) =>
      row.forEach((cell, c) =>
        cell.numbers.forEach((n, i) => {
          if (!n.change || (n.state !== "old" && n.state !== "differs")) return;
          const { start, end, text } = n.change;
          const edit: ThesisEdit = { place: { kind: "cell", table: thesis.tables[t].index, row: r, cell: c }, start, end, old: cell.text.slice(start, end), new: text };
          if (edit.old !== edit.new) all.set(`${t}/${r}/${c}/${i}`, { id: `${t}/${r}/${c}/${i}=${text}`, edit, sure: n.state === "old" });
        }),
      ),
    ),
  );
  return all;
}

/** The same old number in a sentence. */
export interface Mention {
  id: string;
  /** Null when only the person can say what belongs here. */
  edit: ThesisEdit | null;
  before: string;
  old: string;
  after: string;
  /** What the number became in the tables. */
  now: string[];
}

const AROUND = 90;
const MARKS = /[\u200e\u200f]/g;
const NUMBER = /\d+(?:\.\d+)?|\.\d+/g;
const only = (text: string) => Mapped.of(text).text;
const sizeOf = (text: string) => /\d+(?:\.\d+)?|\.\d+/.exec(only(text).replace(/(?<=\d),(?=\d)/g, ""))?.[0] ?? "";
const sameAs = (size: string) => (size.startsWith(".") ? `0${size}` : size);

/**
 * Sentences that hold an old number which is about to change in a table. Only numbers with a decimal point and three
 * figures or more are looked for: "12" and "0.5" stand everywhere. The person decides about each one.
 */
export function mentionsOf(thesis: ThesisFile, changes: Change[]): Mention[] {
  const became = new Map<string, Change[]>();
  for (const change of changes) {
    const size = sameAs(sizeOf(change.edit.old));
    if (!size.includes(".") || size.replace(".", "").replace(/^0+/, "").length < (size.startsWith("0.") ? 2 : 3)) continue;
    became.set(size, [...(became.get(size) ?? []), change]);
  }
  if (became.size === 0) return [];
  return thesis.paragraphs.flatMap(({ text }, paragraph) => {
    const mapped = Mapped.of(text);
    return [...mapped.text.matchAll(NUMBER)].flatMap((found): Mention[] => {
      const from = found.index;
      const to = from + found[0].length;
      const here = became.get(sameAs(found[0]));
      // 1.2.3 is a section, and 10.1016/j... an address.
      if (!here || /[\d.\p{L}]/u.test(mapped.text[from - 1] ?? "") || /^(\.?\d|[\p{L}/])/u.test(mapped.text.slice(to))) return [];
      const span = mapped.span(from, to);
      if (!span) return [];
      const [start, end] = span;
      const old = text.slice(start, end);
      const now = [...new Set(here.map((c) => c.edit.new.replace(MARKS, "")))];
      const values = new Set(
        here.map(({ edit }) => {
          const [was, is] = [edit.old, edit.new].map(only);
          // A new sign or "<" changes the words around it too.
          return /[<>]/.test(was + is) || was.includes("-") !== is.includes("-") ? null : is.replace(/[-+]/g, "");
        }),
      );
      const [value] = values;
      const fresh = values.size === 1 && value ? rewrite(old, (value.split(".")[1] ?? "").length, Number(value.replace(/,/g, "")), "") : null;
      const edit = fresh ? { place: { kind: "paragraph" as const, paragraph }, start, end, old, new: fresh } : null;
      return [{ id: `p${paragraph}/${start}=${fresh ?? ""}`, edit, before: (start > AROUND ? "… " : "") + text.slice(Math.max(0, start - AROUND), start), old, after: text.slice(end, end + AROUND) + (end + AROUND < text.length ? " …" : ""), now }];
    });
  });
}
