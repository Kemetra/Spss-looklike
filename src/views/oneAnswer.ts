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
      ...(result.saidByOne && { saidByOne: result.saidByOne.filter((l) => l.key.includes("|")) }),
    },
  };
}

/** What may be read beside a person who stands alone: how many people there are, what share of all that is, and whether a difference is significant. */
const SAFE = /^(n|missing|valid|total|percent|valid_percent|cum_percent|p|p_holm|p_exact|p_bonferroni)$/;
/** With the number of people, the p of a correlation gives the coefficient back. */
const givesCoefficient = (result: DataAnalysisResult, t: Table, column: string) => result.shake?.base === "correlation" && t.id === "shake" && column === "p";
const ANSWER = /^~?[VCRU]\d+(?:x\d+)?[abdg]?=/;
type Table = DataAnalysisResult["tables"][number];
const columnOf = (part: string) => PART.exec(part)?.[1];
const answersIn = (key: string) => key.split("|").filter((p) => ANSWER.test(p));
/** The table of a model: what each column adds to the result. */
const isModel = (t: Table) => t.columns.some((c) => /^(b(_plain)?|estimate)$/.test(c.key));
/** The notes that name the two groups that a model sets beside each other. */
const COMPARED = ["reference_group", "two_groups", "compared"];
/** What everybody has before a column adds anything. */
const START = /^(constant|start|step)$/;

/** Who stands alone in a result: each as the parts of the key that names them, such as a cell of two answers or a column that one person filled in. */
function loneIn(result: DataAnalysisResult): string[][] {
  const lone: string[][] = [];
  const add = (key: string) => {
    const answers = answersIn(key);
    lone.push(answers.length > 0 ? answers : key.split("|"));
  };
  const said = new Set((result.saidByOne ?? []).flatMap(({ key, names }) => names.map((name) => placeOf(key, name))));
  // A result of an older version does not say how many people gave an answer: in a model each of them can be one person's.
  const { more } = result.saidByOne ? { more: null } : countedIn(result);
  const canBeOne = (place: string, inModel: boolean) => said.has(place) || (inModel && more !== null && !more.has(place));
  const look = (label: ResultLabel, inModel: boolean) => {
    const parts = label.key.split("|").filter((p) => PART.test(p));
    for (const { column, at } of answersOf(label) ?? []) if (canBeOne(placeOf(column, label.names[at]), inModel)) add(parts[at]);
  };
  for (const t of [...result.tables, ...(result.printout ?? [])]) {
    const at = t.columns.findIndex((c) => c.key === "n");
    for (const r of t.rows) {
      if (at >= 0 && r.cells[at] === 1) add(r.label.key);
      // The people are counted along a row where the columns are the groups, and in the last row where they are answers.
      t.columns.forEach((c, i) => {
        if (r.cells[i] !== 1) return;
        if (c.key.startsWith("n|")) add(c.key);
        if (r.label.key === "valid" || (r.label.key === "total" && c.key.startsWith("count|"))) add(c.key.replace("count|", ""));
      });
    }
    for (const label of [...t.columns, ...t.rows.map((r) => r.label)]) look(label, isModel(t));
  }
  // The group that the others are compared with has no row of its own.
  for (const n of result.notes) if (COMPARED.includes(n.code)) look(n.detail, true);
  const { question } = result;
  if (question?.groups)
    for (const end of ["from", "to"] as const) if (canBeOne(placeOf(question.factor, question[end]), true) || [...said].some((s) => s.endsWith(`\n${question[end]}`))) lone.push([end], ["difference"]);
  return lone;
}

/** Whether the engine looked for people who tie the columns of a model together: it says so with "|". */
const isLookedAt = (result: DataAnalysisResult) => result.saidByOne?.some((l) => l.key === "|") ?? false;

/** The columns of a model whose groups only one person ties together. Their numbers add up to what this person scored, though many people gave each of the answers. */
function linkedIn(result: DataAnalysisResult, groups: Set<string | undefined>): string[] {
  // The result stands before the factor where an analysis has more models than one.
  const afterResult = result.analysis === "mediation" || result.analysis === "pair_links";
  const noted = result.notes.filter((n) => n.code === "one_person_holds").flatMap((n) => (afterResult ? n.detail.key.split("|").slice(-1) : n.detail.key.split("|")));
  if (!isLookedAt(result)) return groups.size > 1 ? [...noted, ...[...groups].flatMap((g) => g ?? [])] : noted;
  return [...noted, ...(result.saidByOne ?? []).flatMap((l) => (l.key.includes("|") ? l.key.split("|").filter(Boolean) : []))];
}

/** Which rows of the models rest on a person who stands alone, though they do not name this person. Null when none does. */
function restsOnLone(result: DataAnalysisResult, lone: string[][]): { row: (t: Table, key: string) => boolean; linked: boolean } | null {
  const models = [...result.tables, ...(result.printout ?? [])].filter(isModel);
  if (models.length === 0 && !result.question) return null;
  const compared = result.notes.filter((n) => COMPARED.includes(n.code)).flatMap((n) => answersIn(n.detail.key).map((part) => ({ part, code: n.code })));
  const own = new Set(models.flatMap((t) => t.rows.flatMap((r) => answersIn(r.label.key).map(columnOf))));
  /** A column of numbers has its row under its own key. */
  const numbers = new Set(models.flatMap((t) => t.rows.map((r) => columnOf(r.label.key))));
  const groups = new Set([...own, ...compared.map((c) => columnOf(c.part))]);
  /** The groupings in which somebody stands alone, and those in which everybody else is compared with this one person. */
  const people = new Set(lone.filter((one) => one.length === 1).flat().filter((p) => groups.has(columnOf(p))));
  const linked = linkedIn(result, groups);
  const columns = new Set([...[...people].map(columnOf), ...linked]);
  // An older result does not say which numbers are only 0 and 1. Without the start of a model its numbers do not add up to anybody by themselves; T11 of the threat model says what is left.
  /** A column that enters with one coefficient, also within and between places, in a step, or for one of several answers. */
  const isNumber = (key: string) => {
    const last = PART.exec(key.replace(/\|(within|between|time)$/, "").split("|").at(-1) ?? "");
    return last !== null && last[2] === undefined;
  };
  const unsure = !isLookedAt(result) && models.some((t) => {
    const b = t.columns.findIndex((c) => /^(b(_plain)?|estimate)$/.test(c.key));
    // A factor with groups has a row without a coefficient.
    return t.rows.some((r) => r.cells[b] !== null && isNumber(r.label.key));
  });
  if (columns.size === 0 && !unsure) return null;
  const against = new Set([...compared.filter((c) => c.code === "reference_group" && people.has(c.part)).map((c) => columnOf(c.part)), ...linked]);
  /** The columns that a model is about. Where nothing names them, a grouping without a row of its own is one. */
  const about = result.tables.filter((t) => /^(indirect|interaction|turning_point)\b/.test(t.id)).flatMap((t) => t.rows.flatMap((r) => r.label.key.split("|").map(columnOf)));
  /** The factor of a map has this table to itself, also where it is a column of numbers. */
  const ofMap = result.tables.filter((t) => t.id === "overturn").flatMap((t) => t.rows.map((r) => columnOf(r.label.key)));
  const start = against.size > 0 || unsure;
  const main = [...columns].some((c) => (result.analysis === "cause_map" ? ofMap.includes(c) : result.analysis === "shake" && compared.length > 0 ? compared.some(({ part }) => columnOf(part) === c) : about.length > 0 ? about.includes(c) : !own.has(c) && !numbers.has(c)));
  const row = (t: Table, key: string): boolean => {
    // The ends of the lines are what the model expects of each group.
    if (t.id === "growth_lines" || t.id === "surface") return unsure;
    if (t.id === "lines") return main || (unsure && result.analysis === "moderation");
    // With the number of people in each group, the expected counts give the coefficients back. So do the chances of each answer.
    if (t.id === "count_scenes" || t.id === "answer_chances") return unsure || key.split("|").some((p) => linked.includes(columnOf(p) ?? ""));
    if (t.id === "pair_differences") return key.split("|").some((p) => columns.has(columnOf(p)));
    if (!isModel(t)) return false;
    // A model for an answer in steps has a start between each two of them, which is where the people of the first group stand.
    if (t.id === "answer_limits") return start;
    if (START.test(key.split("|").at(-1) ?? "")) return start;
    // The answer that the odds are about, or the person whose factor it is, stands before the factor.
    if (t.id === "unordered_coefficients") return row({ ...t, id: "" }, key.split("|").slice(1).join("|"));
    if (t.id === "pair_links") return columns.has(columnOf(key.split("|").at(-1) ?? ""));
    const answers = answersIn(key);
    if (answers.length > 0) return answers.some((p) => against.has(columnOf(p)));
    const parts = key.split("|").filter((p) => !/^(step\d+|time|within|between)$/.test(p));
    // Whatever else the key says, such as "V4|as_filled", it is a number of this column.
    if (parts.some((p) => columns.has(columnOf(p)))) return true;
    // "V4|x1" is the effect again, beside a hidden cause as strong as this column.
    return !parts.every(columnOf) && main;
  };
  return { row, linked: linked.length > 0 };
}

/**
 * Which cells of a table of relationships say what a person who stands alone scored: where one person holds a column of two values, its coefficient, the averages, the standard deviations and
 * the number of people add up to the score, and so do those of columns that one person ties together. Their p and the number of people give the coefficient. Null when nobody does.
 */
function besideLone(result: DataAnalysisResult): ((t: Table, row: Table["rows"][number], column: string) => boolean) | null {
  if (result.analysis !== "correlation" && result.analysis !== "partial") return null;
  const columns = new Set((result.saidByOne ?? []).flatMap((l) => (l.key.includes("|") ? l.key.split("|").filter(Boolean) : [])));
  // An older result does not name them, but the average and the standard deviation show such a column: one value for all but one person, and another whole number for this one.
  if (!isLookedAt(result)) for (const t of result.tables.filter((t) => t.id === "correlation_descriptives")) {
    const [mean, sd, n] = ["mean", "sd", "n"].map((key) => t.columns.findIndex((c) => c.key === key));
    for (const { label, cells } of t.rows) {
      const [average, spread, people] = [cells[mean], cells[sd], cells[n]];
      if (!spread || !people || average === null || average === undefined) continue;
      const step = spread * Math.sqrt(people);
      const isWhole = (v: number) => Math.abs(v - Math.round(v)) < 1e-6 * Math.max(1, Math.abs(v));
      if (isWhole(step) && [step, -step].some((s) => isWhole(average - s / people))) columns.add(label.key);
    }
  }
  if (columns.size === 0) return null;
  const isTheirs = (key: string) => key.split("|").some((p) => columns.has(columnOf(p) ?? ""));
  // With and without this person: a few such pairs give the scores.
  const isHeld = result.notes.some((n) => n.code === "kept_alike" && isTheirs(n.detail.key));
  return (t, { label: { key: row }, cells }, column) => {
    if (t.id === "correlation_matrix") return row !== column && (isTheirs(row) || isTheirs(column));
    if (!/^(correlation|partial)_pairs$/.test(t.id) || /^(n|df)$/.test(column)) return false;
    if (isHeld || isTheirs(row)) return true;
    // A p that is adjusted for many tests can be taken over from another pair, and is then no whole multiple of its own.
    const [p, adjusted] = ["p", "p_holm"].map((key) => cells[t.columns.findIndex((c) => c.key === key)]);
    return column === "p_holm" && adjusted !== 1 && !(p && adjusted && Math.abs(adjusted / p - Math.round(adjusted / p)) < 1e-9);
  };
}

/**
 * Which cells show the same model once with a person and once without, which together with the averages gives what this person scored: where one way of a shaken result has one person less than
 * another one, its effect stays here, and so do the coefficients of a check that leaves out one person after the other. Null when there are none.
 */
function withoutOne(result: DataAnalysisResult): ((t: Table, row: Table["rows"][number], column: string) => boolean) | null {
  if (result.analysis === "checkup") return (t, _, column) => t.id === "without_one" && /^(b|p)_(lowest|highest)$/.test(column);
  const shaken = result.tables.find((t) => t.id === "shake");
  if (!shaken) return null;
  const at = shaken.columns.findIndex((c) => c.key === "n");
  const kept = new Set<number>();
  const counts = shaken.rows.flatMap((r) => r.cells[at] ?? []);
  // The main way comes first and stays, then the one with the most people.
  for (const n of new Set([...counts.slice(0, 1), ...[...counts].sort((a, b) => b - a)])) if (!kept.has(n + 1) && !kept.has(n - 1)) kept.add(n);
  // A column that one person holds takes this person out of the model, so a way without the column has one person more.
  const held = (result.saidByOne ?? []).flatMap((l) => (l.key.includes("|") ? l.key.split("|").filter(Boolean) : []));
  const isBack = (key: string) => key.includes("|without|") && key.split("|").some((p) => held.includes(p));
  if (counts.every((n) => kept.has(n)) && !shaken.rows.some((r) => isBack(r.label.key))) return null;
  // p and the number of people give the effect.
  return (t, { label, cells }, column) => t.id === "shake" && /^(estimate|ci_low|ci_high|p)$/.test(column) && (isBack(label.key) || !kept.has(cells[at] ?? NaN));
}

/** Another number that also reads as another one, written with about as many digits. */
const otherThan = (v: number | null) => (v === null ? 1.1 : v + (v < 0 ? -1 : 1) * (Math.abs(v) * 0.07 + 1.1));

/**
 * The result with another number in each place that gives away what a person who stands alone answered or scored; the same object when nobody does. No one may read it: it only shows, beside the
 * result itself, which cells and sentences rest on these numbers (`alikeTexts`). A sentence written from a gap would say something else, and could be false.
 */
export function withOtherNumbers(result: DataAnalysisResult): DataAnalysisResult {
  const lone = loneIn(result);
  const rests = restsOnLone(result, lone);
  const found = [besideLone(result), withoutOne(result)];
  const beside = (...cell: [Table, Table["rows"][number], string]) => found.some((is) => is?.(...cell));
  // The question has the name of its column and not the key. The notes name every column that one person holds.
  const { question } = result;
  const held = result.notes.filter((n) => n.code === "one_person_holds").flatMap((n) => n.detail.names);
  // The ends hold the start of the model, whose other columns an older result does not name.
  if (question && !isLookedAt(result)) lone.push(["from"], ["to"]);
  if (question && rests?.linked && (held.length === 0 || held.includes(question.factor))) lone.push(["from"], ["to"], ["difference"]);
  if (lone.length === 0 && !rests && !found.some(Boolean)) return result;
  const tables = (all: DataAnalysisResult["tables"]) =>
    all.map((t) => {
      // Each cell has the same weight in the average of a group here, so that such an average gives the cell of the one person away.
      const evenly = t.id === "adjusted_means" || t.id === "adjusted_pairs";
      const isLone = (row: string, column: string) => {
        const parts = [...row.split("|"), column.replace(/^.*\|/, "")];
        // Another cell of the same group stays.
        const isCell = new Set(parts.flatMap((p) => (ANSWER.test(p) ? [columnOf(p)] : []))).size > 1;
        return lone.some((one) => one.every((p) => parts.includes(p)) || (evenly && !isCell && one.some((p) => parts.includes(p)))) || (rests?.row(t, row) ?? false);
      };
      return {
        ...t,
        rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((v, i) => (beside(t, r, t.columns[i].key) ? otherThan(v) : SAFE.test(r.label.key) || (SAFE.test(t.columns[i].key) && !givesCoefficient(result, t, t.columns[i].key)) || t.columns[i].key.startsWith("n|") || !isLone(r.label.key, t.columns[i].key) ? v : otherThan(v))) })),
      };
    });
  return { ...result, tables: tables(result.tables), ...(result.printout && { printout: tables(result.printout) }) };
}

/**
 * The result without the notes that one person decides a relationship whose coefficient stays here (`besideLone`): they would say whose number that is. They go before anything is
 * written, because a sentence can be about several relationships. That one person holds one is never told: where the others have gaps, nothing else in the result says so.
 * `decided`: for texts about decisions. There a note stays that leaves the question open and does not say why, or the assistant would read "supported" where the app says "not settled".
 */
export function withoutLoneDoubts(result: DataAnalysisResult, decided = false): DataAnalysisResult {
  const pairs = result.analysis === "correlation" ? result.tables.find((t) => t.id === "correlation_pairs") : undefined;
  if (!pairs) return result;
  const isLone = besideLone(result);
  const isTold = ({ code, detail }: DataAnalysisResult["notes"][number]) => {
    if (!code.startsWith("one_person_")) return true;
    const row = pairs.rows.find((r) => r.label.key === detail.key);
    return code !== "one_person_holds" && row !== undefined && !isLone?.(pairs, row, "r");
  };
  if (result.notes.every(isTold)) return result;
  const instead = (n: DataAnalysisResult["notes"][number]) => (decided && ["one_person_holds", "one_person_turns"].includes(n.code) ? [{ ...n, code: "doubt_kept_here" }] : []);
  return { ...result, notes: result.notes.flatMap((n) => (isTold(n) ? [n] : instead(n))) };
}

const sentencesOf = (text: string) => text.split(/(?<=[.!?؟])\s+/);
/** What texts say whatever the numbers of a lone person are: of each the sentences that also stand in `others`, which were written from other numbers. A text can end up empty. */
export function alikeTexts(texts: string[], others: string[]): string[] {
  const [whole, sentences] = [new Set(others), new Set(others.flatMap(sentencesOf))];
  return texts.map((text) => (whole.has(text) ? text : sentencesOf(text).filter((s) => sentences.has(s)).join(" ")));
}
