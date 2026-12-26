import type { DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { besideName } from "./analysisChoices";
import { allOf, fitted, freeName, isCode, isScale } from "./axesInText";
import { spareColumns } from "./foundScores";
import { candidatesOf, isSameName, telling, wordsIn } from "./namesInText";
import { itemColumns, nextAxisKey, suggestCodings } from "./questionnaire";
import { readHypothesis } from "./readHypothesis";
import { asStep, askTurns, codedOf, drafting, fitStep, keysOf, rowRead, sameKeys, toAxis, turnedInFile, type Drawing, type MapAxis } from "./thesisMap";

/** Names of the plan that the file has under other names, or not at all. The person says once what each is, and the app reads their hypotheses again. */

/** A column or an axis, several items together, or nothing in the file. */
export type Meaning = { key: string } | { items: string[] } | "none";

export interface AskedName {
  name: string;
  /** How many hypotheses speak of it. */
  rows: number;
  /** What the person said: a column, null when the file has nothing for it, undefined before an answer. */
  key: string | null | undefined;
}

/** A name out of the middle of a sentence as it stands alone: "Study pressure". */
export const titled = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

/** The names to ask about, in the order of the plan. A hypothesis whose analysis the person chose asks nothing. */
export function namesAsked({ rows, names }: Pick<Drawing, "rows" | "names">): AskedName[] {
  const asked: AskedName[] = [];
  for (const row of rows.filter((r) => !r.own)) {
    const own = (row.asked ?? []).filter((n, i, all) => all.findIndex((o) => isSameName(o, n)) === i);
    for (const name of own) {
      const known = asked.find((a) => isSameName(a.name, name));
      if (known) known.rows += 1;
      else asked.push({ name: titled(name), rows: 1, key: names.find((n) => isSameName(n.name, name))?.key });
    }
  }
  return asked;
}

/** What a name can stand for: the axes, and the columns of the file itself. */
export function columnsToName(data: DatasetSummary): DataColumn[] {
  const spare = spareColumns(data);
  return data.columns.filter((c) => c.valid > 0 && c.distinct > 1 && (c.origin === null || c.origin.type === "score") && !spare.has(c.key));
}

/** The questions that can make an axis together, as the file has them. */
export function itemsToChoose(file: DatasetSummary, base: Preparation): DataColumn[] {
  const usable = new Set([...itemColumns(file).map((c) => c.key), ...writtenScales(file, base).flat()]);
  const made = new Set([...spareColumns(file), ...(file.found?.scores ?? []).map((s) => s.column)]);
  return file.columns.filter((c) => usable.has(c.key) && !made.has(c.key));
}
/** The columns whose answers in words have an order that the app knows, by kind of answer. */
const writtenScales = (file: DatasetSummary, base: Preparation) => suggestCodings(file, base).filter((d) => d.answers.every((a) => a.value !== undefined)).map((d) => d.columns);

/** Whether these questions have answers of one kind, so that a mean of them says something. */
export function makeOneAxis(file: DatasetSummary, base: Preparation, items: string[]): boolean {
  if (items.length < 2) return false;
  const { items: ready } = fitted({ name: "", items }, file);
  const columns = file.columns.filter((c) => ready.includes(c.key));
  return ready.length > 1 && columns.every((c) => c.kind === "numeric") ? isScale(columns) : writtenScales(file, base).some((scale) => items.every((k) => scale.includes(k)));
}

/** The items of an axis with those that wait. */
const itemsOf = ({ items, unfit = [] }: MapAxis) => [...new Set([...items, ...unfit.map((u) => u.column)])];

/** What the person said about the names of an earlier drawing, for the same names in this one. An answer goes when its columns did. */
export function saidBefore(before: Drawing, now: Drawing): [string, Meaning][] {
  const asked = namesAsked(now);
  const raw = (map: Drawing, items: string[]) => items.map((k) => map.data.columns.flatMap((c) => (c.key === k && c.origin?.type === "coded" ? [c.origin.from] : []))[0] ?? k);
  const here = (key: string) => columnsToName(now.data).some((c) => c.key === key);
  return before.names.flatMap(({ name, key }): [string, Meaning][] => {
    if (!asked.some((a) => isSameName(a.name, name))) return [];
    if (key === null) return [[name, "none"]];
    const axis = before.axes.find((a) => a.key === key);
    if (!axis || axis.own) return here(key) ? [[name, { key }]] : [];
    const place = (k: string) => before.data.columns.findIndex((c) => c.key === k);
    const items = raw(before, itemsOf(axis)).sort((a, b) => place(a) - place(b));
    if (axis.named?.before === null && isSameName(axis.named.by, name)) return items.every((k) => now.data.columns.some((c) => c.key === k)) ? [[name, { items }]] : [];
    const same = now.axes.find((a) => sameKeys(raw(now, itemsOf(a)), items));
    return same ? [[name, { key: same.key }]] : [];
  });
}

const MOST_CLOSE = 3;
/** The columns that share a telling word with the name, when they are few. */
export function closestTo(name: string, data: DatasetSummary): string[] {
  const wanted = telling(name);
  const label = (key: string) => data.columns.filter((c) => c.key === key).map((c) => `${c.name} ${besideName(c) ?? ""}`).join(" ");
  const scored = columnsToName(data).map((c) => {
    const words = wordsIn([label(c.key), ...(c.origin?.type === "score" ? c.origin.items.map(label) : [])].join(" "));
    return { key: c.key, score: wanted.filter((w) => words.some((word) => w.some((s) => word.stems.has(s)))).length };
  });
  const best = Math.max(...scored.map((s) => s.score));
  const close = scored.filter((s) => s.score === best);
  return best > 0 && close.length <= MOST_CLOSE ? close.map((s) => s.key) : [];
}

/** Whether the name of an axis is only a code: "JS", or the short name of a score that nobody described in the file. */
const hasCode = ({ name, items }: MapAxis, file: DatasetSummary) =>
  isCode(name) || (file.found?.scores ?? []).some((s) => sameKeys(s.items, items) && file.columns.some((c) => c.key === s.column && !c.code && !c.description && /^[\x21-\x7e]+$/.test(c.name) && name.startsWith(c.name)));

/**
 * The map after the person said what a name is. Several items become an axis with this name, and an axis that had only a code takes it.
 * Every hypothesis that waited is read again, except those whose analysis the person chose.
 */
export async function withName(
  file: DatasetSummary,
  base: Preparation,
  map: Drawing,
  name: string,
  means: Meaning,
  words: Preparation["words"],
  look: (preparation: Preparation) => Promise<DatasetSummary>,
  against: (preparation: Preparation) => Promise<Record<string, string[]>> = async () => ({}),
): Promise<Pick<Drawing, "data" | "codings" | "axes" | "rows" | "names" | "unfit">> {
  const { at, show, code } = drafting(file, base, words, look, map);
  const title = titled(name);
  const names = map.names.filter((n) => !isSameName(n.name, name));
  // What an earlier answer made goes, unless something else rests on it.
  const needed = new Set([...names.map((n) => n.key), ...map.rows.filter((r) => r.own).flatMap((r) => r.steps.flatMap((s) => keysOf(s.choices)))]);
  const axes = map.axes.flatMap(({ named, ...axis }) => {
    const own = { ...axis, turn: { ...axis.turn } };
    if (!named || !isSameName(named.by, name)) return [{ ...own, ...(named && { named }) }];
    if (named.before !== null) return [{ ...own, name: named.before }];
    return needed.has(axis.key) ? [own] : [];
  });

  if (means === "none") names.push({ name, key: null });
  else if ("key" in means) {
    const axis = axes.find((a) => a.key === means.key);
    if (axis && !axis.own && hasCode(axis, file)) Object.assign(axis, { named: { by: name, before: axis.name }, name: freeName(title, file, axes) });
    names.push({ name, key: means.key });
    // One written question is read as numbers where the analysis needs them.
    await code([means.key], axes);
  } else {
    await code(means.items, axes);
    // The key of an axis that went is not used again.
    const key = nextAxisKey([...base.axes, ...map.axes.map((a) => toAxis(at.data, a))]);
    const { items, unfit } = fitted({ name, items: means.items.map((k) => codedOf(at.data, k) ?? k) }, at.data);
    axes.push({ key, name: freeName(title, file, [...base.axes, ...axes]), items, turn: turnedInFile(file, items), own: false, named: { by: name, before: null }, ...(unfit && { unfit }) });
    names.push({ name, key });
  }
  const drawn = await show(axes);
  if (typeof means === "object" && "items" in means) askTurns(axes, await against(drawn));

  const read = map.rows.map((r) => (!r.own && r.asked ? readHypothesis(at.data, r.text, r.kind, candidatesOf(at.data, names)) : null));
  const loose = read.flatMap((r) => r?.steps.map(asStep) ?? []).filter((s) => !fitStep(at.data, s));
  await code(loose.flatMap((s) => [s.outcome ?? "", ...s.variables]), axes);
  const rows = map.rows.map((r, i) => {
    const reading = read[i];
    if (!reading) return r;
    const next = rowRead(at.data, { text: r.text, kind: r.kind, section: r.section, lacks: "" }, names, reading);
    return { ...next, id: r.id, asked: [...(r.asked ?? []), ...reading.missing.filter((m) => !r.asked?.some((a) => isSameName(a, m)))] };
  });
  // What kept items out of an axis that went is no matter any more.
  const went = map.axes.filter((a) => !axes.some((o) => o.key === a.key)).flatMap((a) => a.unfit ?? []);
  const unfit = allOf([(map.unfit ?? []).filter((u) => !went.some((w) => w.column === u.column)), ...axes.map((a) => a.unfit ?? [])]);
  return { ...at, axes, rows, names, unfit };
}
