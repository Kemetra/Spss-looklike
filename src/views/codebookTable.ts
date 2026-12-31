import { leastShare } from "./questionnaire";
import { codebookText } from "../i18n/codebook";
import type { DataColumn, NoAnswer } from "../types/dataAnalysis";
import { openIn, type Codebook, type Definition, type Role } from "./codebook";

type Locale = "ar" | "en";

export interface BookAsk {
  book: Codebook;
  /** The same columns, with what people answered. */
  columns: DataColumn[];
  locale: Locale;
  /** Whether words that people wrote in a column of the file may stand in the book. */
  show: (name: string) => boolean;
  /** The same for the names that a file gives to its numbers. They can be the names of the people themselves. */
  showNames: (column: DataColumn, role: Role | null) => boolean;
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
  return t.score(made.items.map((i) => (made.turned.includes(i) ? t.turned(i) : i)).join(t.comma), made.min, made.max, leastShare(made.minAnswered, made.items.length));
}

/** What a column says about the rows. `word`: how a name from the file may be told. */
export function sayRole(role: Role, locale: Locale, word: (text: string) => string = (text) => text): string {
  const t = codebookText[locale];
  return role.type === "unit" ? t.unit[role.rows ?? "apart"] : t.person(word(role.people[0]), word(role.people[1]), role.times);
}

/** `word`: how a word of the file may be told. `code`: how a number or a day stands in the text. */
export function sayNoAnswer(what: NoAnswer, locale: Locale, word: (text: string) => string, code: (text: string) => string = (text) => text): string {
  const t = codebookText[locale];
  if (typeof what === "number") return code(String(what));
  if ("text" in what) {
    // A code with a letter in it can be a word that people wrote. Where both are hidden, that is said once.
    const [text, name] = [/\p{L}/u.test(what.text) ? word(what.text) : what.text, what.name && word(what.name)];
    return name && name !== text ? `${text} (${name})` : text;
  }
  return t.between(what.from && code(what.from), what.to && code(what.to));
}

/** The codebook as rows, one for each column, for a file that Excel and every program can read. */
export function codebookRows({ book, columns, locale, show, showNames, hidden, said, usedIn }: BookAsk): string[][] {
  const t = codebookText[locale];
  const byKey = new Map(columns.map((c) => [c.key, c]));
  /** The column of the file whose words these are. */
  const source = (d: Definition) => (d.made && "from" in d.made ? d.made.from : d.name);
  const byName = new Map(book.columns.map((d) => [d.name, d]));
  const row = (d: Definition): string[] => {
    const word = (text: string) => (show(source(d)) ? text : hidden);
    const from = byName.get(source(d)) ?? d;
    const isFile = from.holds === "numbers" && from.names.length > 0;
    const canName = isFile ? showNames(byKey.get(from.key)!, from.role) : show(source(d));
    const names = d.names.map(({ value, text }) => `${value ?? (canName ? text : hidden)} = ${value === null ? t.noAnswer : canName ? text : hidden}`);
    const open = openIn(d, byKey.get(d.key)!, said);
    return [
      d.name,
      d.meaning,
      d.meaningBy ? t.from[d.meaningBy] : "",
      d.unit,
      t.holds[d.names.length > 0 ? "names" : d.order.length > 0 ? "ordered" : byKey.get(d.key)!.codes ? "codes" : d.holds],
      (names.length > 0 ? names : d.order.map(word)).join(t.semicolon),
      d.noAnswer.map((what) => sayNoAnswer(what, locale, word)).join(t.semicolon),
      d.axes.map((a) => (a.turned ? t.turned(a.name) : a.name)).join(t.semicolon),
      d.role ? sayRole(d.role, locale, word) : "",
      d.made ? sayMade(d.made, locale) : "",
      d.rewritten.map((r) => t.same(r.to === null ? t.noAnswer : typeof r.to === "number" ? String(r.to) : word(r.to), r.texts.map(word).join(t.comma))).join(t.semicolon),
      open.map((o) => t.open[o]).join(t.semicolon),
      usedIn(d).join(" "),
    ];
  };
  return [HEADS, ...book.columns.map(row)];
}
