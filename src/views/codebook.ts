import type { DataColumn, DatasetSummary, NoAnswer, Preparation, Rows } from "../types/dataAnalysis";

/** How the app made a column from others, which are called by name. */
export type MadeFrom =
  | { how: "coded"; from: string }
  /** `theme`: what the person called it. */
  | { how: "theme"; from: string; theme: string; second: boolean }
  /** Every answer counts as `sum` minus itself. */
  | { how: "reversed"; from: string; sum: number }
  | { how: "score" | "total"; items: string[]; turned: string[]; min: number; max: number; minAnswered: number };

/** Words of the file that the person gave another meaning: several ways of writing one answer, a group of answers, or a word among numbers. */
export interface Rewritten {
  texts: string[];
  /** null: no answer. */
  to: string | number | null;
  grouped: boolean;
}

/** What is not known about a column until the person says it. */
export type Open = "meaning" | "names" | "code";

/** What one column means, with one person in each row. Nothing here is guessed: what neither the file nor the person said is empty. */
export interface Definition {
  key: string;
  /** As the file calls it, or as the person called what the app made. */
  name: string;
  meaning: string;
  meaningBy: "file" | "person" | null;
  /** What its numbers are counted in. Only the person can say it. */
  unit: string;
  holds: "words" | "numbers";
  made: MadeFrom | null;
  /** What its numbers stand for. A null value counts as no answer. */
  names: { value: number | null; text: string }[];
  /** The answers of a column of words from the first to the last, where the person put them in order. */
  order: string[];
  rewritten: Rewritten[];
  /** What means "no answer": as the person said, and as an SPSS file declares it. */
  noAnswer: NoAnswer[];
  axes: { name: string; turned: boolean }[];
  role: Role | null;
}

/** What a column says about the rows. */
export type Role =
  /** It names what several rows share. `rows`: what that is, where the person said it. */
  | { type: "unit"; rows: Rows | null }
  /** It says which of two people a row is about, or, with `times`, at which of two times the same person answered. */
  | { type: "person"; people: [string, string]; times: boolean };

export interface Codebook {
  columns: Definition[];
  /** Two books say the same when they have the same version, whatever the order of the columns and however many people answered. */
  version: string;
}

type Data = Pick<DatasetSummary, "columns"> & { joined?: Pick<NonNullable<DatasetSummary["joined"]>, "before"> | null };
/** The columns with one person in each row, also where two people share a row now. */
export const columnsAnswered = ({ columns, joined }: Data): DataColumn[] => joined?.before ?? columns;

const PERSON = /[abdg]$/;
/** `V9` for `V9`, `C9`, `R9`, `T9x1` and for one of two people, `V9a`. */
export const fileKey = (key: string) => key.replace(PERSON, "").replace(/^[CRTU](\d+)(x\d+)?$/, "V$1");

const inOrder = <T>(all: T[]) => [...all].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
/** The questions of an axis are the same ones, whichever the person pressed first. */
const madeInOrder = (made: MadeFrom | null) => (made && "items" in made ? { ...made, items: inOrder(made.items), turned: inOrder(made.turned) } : made);
/** Leaves out what is not known, so that a kind of knowledge that comes later changes only the books that have it. */
const known = (_: string, x: unknown) => (x === null || x === "" || x === false || (Array.isArray(x) && x.length === 0) ? undefined : x);

/** The same text gives the same eight letters, on every computer. It tells two books apart and protects nothing. */
function signOf(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i += 1) {
    const unit = text.charCodeAt(i);
    a = Math.imul(a ^ unit, 2654435761);
    b = Math.imul(b ^ unit, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  const hex = (a >>> 0).toString(16).toUpperCase().padStart(8, "0");
  return `${hex.slice(0, 4)}-${hex.slice(4)}`;
}

const isNumber = (code: NoAnswer): code is number => typeof code === "number";
/** Each code once, and the numbers first. Who said it makes no difference to what it means. */
const noAnswerIn = (codes: NoAnswer[]): NoAnswer[] => [...[...new Set(codes.filter(isNumber))].sort((a, b) => a - b), ...inOrder(codes.filter((code) => !isNumber(code)))];
/** Whether this number counts as no answer. */
export const isNoAnswer = (codes: NoAnswer[], value: number) =>
  codes.some((code) => code === value || (typeof code === "object" && "from" in code && (code.from === null || value >= Number(code.from)) && (code.to === null || value <= Number(code.to))));

const NONE: Record<string, boolean> = {};
/** The last book of each data set. A page with many results asks for the same one again and again. */
const lastBooks = new WeakMap<DataColumn[], { preparation: Preparation; noAnswer: Record<string, boolean>; book: Codebook }>();

/**
 * One book from everything that is known about the columns: the file, and what the person decided. `noAnswer`: the
 * answers to "does 99 mean no answer?", as the choices of an analysis hold them.
 */
export function codebookOf(data: Data, preparation: Preparation, noAnswer: Record<string, boolean> = NONE): Codebook {
  const columns = columnsAnswered(data);
  const last = lastBooks.get(columns);
  if (last?.preparation === preparation && last.noAnswer === noAnswer) return last.book;
  const book = bookOf(columns, preparation, noAnswer);
  lastBooks.set(columns, { preparation, noAnswer, book });
  return book;
}

function bookOf(columns: DataColumn[], preparation: Preparation, noAnswer: Record<string, boolean>): Codebook {
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const nameOf = (key: string) => {
    const c = byKey.get(key) ?? byKey.get(key.replace(PERSON, ""));
    return c?.code ?? c?.name ?? key;
  };
  /** The column that a person answered, behind its numbers or its turned copy. */
  const answered = (key: string) => nameOf(fileKey(key));
  const codes = new Map<string, Set<number>>();
  const isCode = (key: string, value: number) => codes.set(fileKey(key), (codes.get(fileKey(key)) ?? new Set()).add(value));
  preparation.missing.forEach((m) => isCode(m.column, m.value));
  // A far number among the differences of two people is no answer to the question itself.
  for (const [id, yes] of Object.entries(noAnswer)) if (yes && !/^\w+[dg]:/.test(id)) isCode(id.split(":")[0], Number(id.slice(id.indexOf(":") + 1)));

  const madeOf = ({ key, origin }: DataColumn): MadeFrom | null => {
    if (!origin || origin.type === "pair" || origin.type === "difference") return null;
    if (origin.type === "coded") return { how: "coded", from: nameOf(origin.from) };
    if (origin.type === "theme") {
      const code = preparation.themes?.find((s) => s.column === origin.from)?.codes.find((x) => key.endsWith(`x${x.id}`));
      return { how: "theme", from: nameOf(origin.from), theme: code?.name ?? nameOf(key), second: origin.second };
    }
    if (origin.type === "reversed") return { how: "reversed", from: answered(origin.from), sum: origin.min + origin.max };
    const items = origin.items.map((k) => (origin.total ? nameOf(k) : answered(k)));
    const turned = origin.total ? [] : (preparation.axes.find((a) => a.key === key)?.reversed ?? []).map(answered);
    return { how: origin.total ? "total" : "score", items, turned, min: origin.min, max: origin.max, minAnswered: origin.minAnswered };
  };
  const namesOf = (c: DataColumn): Definition["names"] => {
    if (c.origin?.type === "coded") return c.origin.answers;
    if (c.kind !== "numeric" || !c.labelled || c.origin?.type === "theme") return [];
    return (c.allNames ?? c.answers).map(({ value, text }) => ({ value, text }));
  };
  const { joined, design } = preparation;
  const roleOf = (key: string): Definition["role"] => {
    if (joined && key === joined.role) return { type: "person", people: [joined.first, joined.second], times: design?.rows === "times" };
    return key === joined?.unit || key === design?.unit ? { type: "unit", rows: key === design?.unit ? design.rows : null } : null;
  };

  const book = columns.map((c): Definition => {
    const own = !c.origin;
    const said = preparation.meanings?.find((m) => own && m.column === c.key);
    const meaning = c.description?.trim() || (own && c.code ? c.name : "") || (own ? c.question?.trim() ?? "" : "");
    const mends = (preparation.mends ?? []).filter((m) => m.column === c.key);
    return {
      key: c.key,
      name: c.code ?? c.name,
      meaning,
      meaningBy: !meaning ? null : said?.text.trim() ? "person" : "file",
      unit: c.unit ?? "",
      // Whether an answer mentions a theme is 1 or 0.
      holds: c.kind === "text" && c.origin?.type !== "theme" ? "words" : "numbers",
      made: madeOf(c),
      names: namesOf(c),
      order: preparation.orders?.find((o) => o.column === c.key)?.answers ?? [],
      rewritten: mends.flatMap((m): Rewritten[] => (m.type === "same" ? [{ texts: m.texts, to: m.to, grouped: m.grouped === true }] : m.type === "names" ? [] : m.answers.map((a) => ({ texts: [a.text], to: a.value, grouped: false })))),
      noAnswer: own ? noAnswerIn([...(codes.get(c.key) ?? []), ...(c.noAnswer ?? [])]) : [],
      axes: own ? preparation.axes.flatMap((a) => (a.items.some((k) => fileKey(k) === c.key) ? [{ name: a.name, turned: a.reversed.some((k) => fileKey(k) === c.key) }] : [])) : [],
      role: own ? roleOf(c.key) : null,
    };
  });
  // The place of a column, and the order in which things were decided, say nothing about what they mean. The app names
  // a column that it made from another one in the language of the screen, so that name says nothing new either.
  const text = book.map(({ key: _, ...d }) => ({
    ...d,
    name: d.made && "from" in d.made ? "" : d.name,
    names: inOrder(d.names),
    rewritten: inOrder(d.rewritten.map((r) => ({ ...r, texts: inOrder(r.texts) }))),
    axes: inOrder(d.axes),
    made: madeInOrder(d.made),
  }));
  return { columns: book, version: signOf(inOrder(text).map((d) => JSON.stringify(d, known)).join("\n")) };
}

/** The columns of the book that a result rests on, by key. `keys`: what its request and its axes name. */
export function usedBy(keys: Set<string>, { axes }: Preparation): Set<string> {
  const turned = axes.filter((a) => keys.has(a.key)).flatMap((a) => a.reversed.map((k) => `R${fileKey(k).slice(1)}`));
  return new Set([...keys].flatMap((k) => [k.replace(PERSON, ""), fileKey(k)]).concat(turned));
}

/** Whether a name says something to a reader, as "Age of the parent" does. "Q7", "Q 7", "Q7 (2)", "Question 3" and "WRK_SAT" do not. */
export const saysSomething = (name: string) => name.split(/\s+/).filter((word) => /[\p{L}\p{M}]{2,}/u.test(word)).length > 1;
/** A number with what it stands for: "1 = public", "public (1)", "public: 1", "1- public". */
const NAMED = /(-?\d+(?:\.\d+)?)\s*(?:[=:)–—-]|means?\s|is\s|تعني|يعني|معناه)|[=:(]\s*(-?\d+(?:\.\d+)?)/g;
/** The same in a list: "1 public, 2 private" or "public 1, private 2". */
const LISTED = /^(-?\d+(?:\.\d+)?)\s+\p{L}|\p{L}\s+(-?\d+(?:\.\d+)?)$/u;
/** Whether the meaning itself says what each number of the column stands for, such as "1 = public, 2 = private". */
function namesEach(meaning: string, { answers }: DataColumn): boolean {
  const text = meaning.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const parts = text.split(/[,،;؛/\n]/).map((part) => LISTED.exec(part.trim()));
  const said = new Set([...text.matchAll(NAMED), ...parts].flatMap((found) => found?.slice(1).filter(Boolean).map(Number) ?? []));
  return answers.length > 0 && answers.every((a) => said.has(a.value));
}
/**
 * What the book cannot say about a column of the file. A short name such as Q7 says nothing to a reader. Numbers without
 * names can be amounts or stand for something, and only the person knows which. `roles`: what the person said about that.
 */
export function openIn(d: Definition, column: DataColumn, { noAnswer, roles }: { noAnswer: Record<string, boolean>; roles: Record<string, string> }): Open[] {
  if (d.made || column.aboutReply) return [];
  const isNumbers = d.holds === "numbers";
  const few = isNumbers && column.categorical && column.distinct > 1 && d.names.length === 0;
  // With two people in one row the person was asked about the column of one of them.
  const keys = ["", "a", "b"].map((side) => d.key + side);
  const waits = column.suspectCodes.some((v) => !isNoAnswer(d.noAnswer, v) && keys.every((key) => noAnswer[`${key}:${v}`] === undefined));
  return [
    ...(!d.meaning && !d.role && !saysSomething(d.name) ? (["meaning"] as const) : []),
    ...(few && !d.unit && d.axes.length === 0 && keys.every((key) => roles[key] !== "amount") && !namesEach(d.meaning, column) ? (["names"] as const) : []),
    ...(isNumbers && waits ? (["code"] as const) : []),
  ];
}

/** What a column says in another way than in an earlier book. */
export type Different = "new" | "gone" | "meaning" | "unit" | "names" | "order" | "rewritten" | "noAnswer" | "axes" | "made" | "role";
const FACETS = ["meaning", "unit", "names", "order", "rewritten", "noAnswer", "axes", "made", "role"] as const;

/** What a column is known by in two books. The name of one that the app made from another can be in two languages. */
const knownBy = ({ name, made }: Definition) => (made && "from" in made ? JSON.stringify([made.how, made.from, "theme" in made && [made.theme, made.second]]) : name);

/** The columns that two books describe in different ways, by name. */
export function differencesIn(before: Codebook, after: Codebook): { name: string; what: Different[] }[] {
  const old = new Map(before.columns.map((d) => [knownBy(d), d]));
  const now = new Set(after.columns.map(knownBy));
  const say = (d: Definition, facet: (typeof FACETS)[number]) => {
    const said = d[facet];
    // Only the answers of a column have an order that says something.
    return JSON.stringify(facet === "made" ? madeInOrder(d.made) : Array.isArray(said) && facet !== "order" ? inOrder<unknown>(said) : said);
  };
  return [
    ...after.columns.flatMap((d) => {
      const was = old.get(knownBy(d));
      const what: Different[] = was ? FACETS.filter((f) => say(was, f) !== say(d, f)) : ["new"];
      return what.length > 0 ? [{ name: d.name, what }] : [];
    }),
    ...before.columns.filter((d) => !now.has(knownBy(d))).map((d) => ({ name: d.name, what: ["gone" as const] })),
  ];
}
