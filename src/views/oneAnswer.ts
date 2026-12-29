import type { DataAnalysisResult, ResultLabel } from "../types/dataAnalysis";

/** The answers that only one person gave, such as a rare job: the same result with other words in their place, before anything is written from it. */

/** A part of a key that has a name: a column ("V3"), an answer of it ("V3=7", "~V3=7") or an axis ("L1"). */
const PART = /^~?([VCRU]\d+(?:x\d+)?[abdg]?|L\d+)(=.+)?$/;

/** The columns and answers in a label, and which name each has. Null where the names do not stand beside the parts of the key. */
export function partsOf({ key, names }: ResultLabel): { column: string; answer: boolean; at: number }[] | null {
  const parts = key.split("|").flatMap((p) => {
    const found = PART.exec(p);
    return found ? [{ column: found[1], answer: found[2] !== undefined }] : [];
  });
  return parts.length === names.length ? parts.map((p, at) => ({ ...p, at })) : null;
}
/** The answers alone. */
export const answersOf = (label: ResultLabel) => partsOf(label)?.filter((p) => p.answer) ?? null;

const placeOf = (column: string, name: string) => `${column}\n${name}`;

/** What the tables say about how many people gave an answer: the answers that one gave, and those that more gave. */
function countedIn(result: DataAnalysisResult): { one: Set<string>; more: Set<string> } {
  const [one, more] = [new Set<string>(), new Set<string>()];
  const count = (label: ResultLabel, n: number | null | undefined) => {
    const answers = answersOf(label);
    // A row for two answers together counts the people who gave both.
    if (!n || answers?.length !== 1 || label.names.length !== 1) return;
    (n === 1 ? one : more).add(placeOf(answers[0].column, label.names[0]));
  };
  for (const t of result.tables) {
    const at = t.columns.findIndex((c) => c.key === "n");
    if (at >= 0) for (const r of t.rows) count(r.label, r.cells[at]);
    // Two questions beside each other: the answers of the second one are columns, and the last row adds them up.
    const all = t.rows.find((r) => r.label.key === "total");
    if (all) t.columns.forEach((c, i) => c.key.startsWith("count|") && count(c, all.cells[i]));
  }
  return { one, more };
}

export interface Instead {
  /** What stands for an answer of one person; with a number where the result has more of them. */
  one: (number: number | null) => string;
  /** What stands for an answer in a result of an older version, which does not say how many gave it. */
  unknown: (number: number | null) => string;
  /** What stands for every answer of a column that holds people's own words. */
  own: (number: number | null) => string;
}

/**
 * The result with other words for each answer that one person gave. `leave`: columns that stay as they are, by key, or by name where a result has no more. `unknown`: whether an answer was
 * taken out because nobody knows how many people gave it. `names`: the answers that got other words.
 */
export function withoutOneAnswers(result: DataAnalysisResult, leave: (column: string) => boolean, instead: Instead, isOwn: (column: string) => boolean = () => false): { result: DataAnalysisResult; hidden: boolean; unknown: boolean; names: string[] } {
  const { one, more } = countedIn(result);
  for (const { key, names } of result.saidByOne ?? []) for (const name of names) one.add(placeOf(key, name));
  const factors = result.factors ?? [];
  const labels = [...result.tables, ...(result.printout ?? [])].flatMap((t) => [...(t.subject ? [t.subject] : []), ...t.columns, ...t.rows.map((r) => r.label)]).concat(result.notes.map((n) => n.detail));
  const named = [
    ...labels.flatMap((label) => (answersOf(label) ?? []).map(({ column, at }) => [column, label.names[at]] as const)),
    ...factors.flatMap((f) => f.groups.map((g) => [f.key, g.text] as const)),
    // An answer whose people were left out has no key.
    ...(result.saidByOne ?? []).flatMap(({ key, names }) => names.map((name) => [key, name] as const)),
  ].filter(([column]) => !leave(column));
  // An older answer to a question can name its two groups in the question alone, without their column.
  const { question } = result;
  if (!result.saidByOne && question?.groups && !leave(question.factor))
    for (const name of [question.from, question.to]) if (!labels.some((l) => l.names.includes(name) && answersOf(l)?.length)) named.push(["", name]);
  const places = [...new Map(named.map(([column, name]) => [placeOf(column, name), name] as const))];
  const written = new Set(named.filter(([column]) => isOwn(column)).map(([column, name]) => placeOf(column, name)));
  const own = places.filter(([place]) => written.has(place));
  const alone = places.filter(([place]) => one.has(place) && !written.has(place));
  const unsure = result.saidByOne ? [] : places.filter(([place]) => !one.has(place) && !more.has(place) && !written.has(place));
  if (own.length + alone.length + unsure.length === 0) return { result, hidden: false, unknown: false, names: [] };

  const said = (all: typeof places, word: Instead["one"]) => all.map(([place, name], i) => [place, name, word(all.length > 1 ? i + 1 : null)] as const);
  const changed = [...said(own, instead.own), ...said(alone, instead.one), ...said(unsure, instead.unknown)];
  const byPlace = new Map(changed.map(([place, , word]) => [place, word]));
  /** Where a result names an answer and not its column. */
  const byName = new Map(changed.map(([, name, word]) => [name, word]));
  const other = (name: string) => byName.get(name) ?? name;
  const label = <T extends ResultLabel>(l: T): T => {
    const answers = answersOf(l);
    if (!answers) return { ...l, names: l.names.map(other) };
    return { ...l, names: l.names.map((name, at) => byPlace.get(placeOf(answers.find((a) => a.at === at)?.column ?? "", name)) ?? name) };
  };
  const tables = (all: DataAnalysisResult["tables"]) => all.map((t) => ({ ...t, subject: t.subject && label(t.subject), columns: t.columns.map(label), rows: t.rows.map((r) => ({ ...r, label: label(r.label) })) }));
  return {
    hidden: true,
    unknown: unsure.length > 0,
    names: changed.map(([, name]) => name),
    result: {
      ...result,
      tables: tables(result.tables),
      ...(result.printout && { printout: tables(result.printout) }),
      notes: result.notes.map((n) => ({ ...n, detail: label(n.detail) })),
      ...(result.factors && { factors: factors.map((f) => ({ ...f, groups: f.groups.map((g) => ({ ...g, text: byPlace.get(placeOf(f.key, g.text)) ?? g.text })) })) }),
      ...(result.question && { question: { ...result.question, from: other(result.question.from), to: other(result.question.to) } }),
      ...(result.shake && { shake: { ...result.shake, focal: result.shake.focal.map((name, i) => (i > 0 ? other(name) : name)) } }),
      ...(result.only && { only: { ...result.only, text: other(result.only.text) } }),
      ...(result.saidByOne && { saidByOne: [] }),
    },
  };
}

/** What a table says about the numbers of the people in a row. For a row of one person each of these is what that person answered or scored. */
const VALUES = new Set(["mean", "plain_mean", "weighted_mean", "median", "min", "max", "q1", "q3", "mean_rank", "sum_ranks"]);

/** The result without the numbers of a row that has only one person in it. How many people it has stays. */
export function withoutLoneValues(result: DataAnalysisResult): { result: DataAnalysisResult; hidden: boolean } {
  let hidden = false;
  const tables = (all: DataAnalysisResult["tables"]) =>
    all.map((t) => {
      const at = t.columns.findIndex((c) => c.key === "n");
      if (at < 0) return t;
      const rows = t.rows.map((r) => {
        const cells = r.cells[at] === 1 ? r.cells.map((v, i) => (VALUES.has(t.columns[i].key) ? null : v)) : r.cells;
        if (cells.every((v, i) => v === r.cells[i])) return r;
        hidden = true;
        return { ...r, cells };
      });
      return { ...t, rows };
    });
  const changed = { ...result, tables: tables(result.tables), ...(result.printout && { printout: tables(result.printout) }) };
  return hidden ? { result: changed, hidden } : { result, hidden };
}
