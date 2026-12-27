import { codebookText } from "../i18n/codebook";
import type { DataColumn } from "../types/dataAnalysis";
import { openIn, type Codebook, type Definition } from "./codebook";

type Locale = "ar" | "en";

export interface BookAsk {
  book: Codebook;
  /** The same columns, with what people answered. */
  columns: DataColumn[];
  locale: Locale;
  /** Whether words that people wrote in a column of the file may stand in the book. */
  show: (name: string) => boolean;
  hidden: string;
  /** What the person said in the choices of the analyses: see `openIn`. */
  said: { noAnswer: Record<string, boolean>; roles: Record<string, string> };
  /** The results that rest on a column. */
  usedIn: (column: Definition) => string[];
}

const HEADS = ["column", "meaning", "meaning_from", "unit", "holds", "stands_for", "no_answer", "axes", "role", "made", "answers_put_together", "not_said", "used_in"];

/** How the app made a column, in a sentence. */
export function sayMade(made: NonNullable<Definition["made"]>, locale: Locale): string {
  const t = codebookText[locale];
  if ("sum" in made) return t.reversed(made.from, made.sum);
  if ("from" in made) return made.how === "coded" ? t.coded(made.from) : t.theme(made.from);
  if (made.how === "total") return t.total(made.items.join(t.comma));
  return t.score(made.items.map((i) => (made.turned.includes(i) ? t.turned(i) : i)).join(t.comma), made.min, made.max, `${Math.round(100 * made.minAnswered)}%`);
}

/** The codebook as rows, one for each column, for a file that Excel and every program can read. */
export function codebookRows({ book, columns, locale, show, hidden, said, usedIn }: BookAsk): string[][] {
  const t = codebookText[locale];
  const byKey = new Map(columns.map((c) => [c.key, c]));
  /** The column of the file whose words these are. */
  const source = (d: Definition) => (d.made && "from" in d.made ? d.made.from : d.name);
  const row = (d: Definition): string[] => {
    const word = (text: string) => (d.holds === "numbers" && !d.made && d.rewritten.length === 0 ? text : show(source(d)) ? text : hidden);
    const names = d.names.map((n) => (n.value === null ? `${word(n.text)} = ${t.noAnswer}` : `${n.value} = ${word(n.text)}`));
    const open = openIn(d, byKey.get(d.key)!, said);
    return [
      d.name,
      d.meaning,
      d.meaningBy ? t.from[d.meaningBy] : "",
      d.unit,
      t.holds[d.names.length > 0 ? "names" : d.order.length > 0 ? "ordered" : d.holds],
      (names.length > 0 ? names : d.order.map(word)).join(t.semicolon),
      d.noAnswer.join(t.semicolon),
      d.axes.map((a) => (a.turned ? t.turned(a.name) : a.name)).join(t.semicolon),
      d.role ? (d.role.type === "unit" ? t.unit : t.person(word(d.role.people[0]), word(d.role.people[1]))) : "",
      d.made ? sayMade(d.made, locale) : "",
      d.rewritten.map((r) => t.same(r.to === null ? t.noAnswer : typeof r.to === "number" ? String(r.to) : word(r.to), r.texts.map(word).join(t.comma))).join(t.semicolon),
      open.map((o) => t.open[o]).join(t.semicolon),
      usedIn(d).join(" "),
    ];
  };
  return [HEADS, ...book.columns.map(row)];
}
