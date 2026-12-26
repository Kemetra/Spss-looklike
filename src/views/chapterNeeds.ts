import { analysisStart } from "../look";
import type { DataAnalysisRequest, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, questionOf, type Choices } from "./analysisChoices";
import { DESCRIBING, decide, isLinked, isTold, newLink, resolve, type Chapter, type ChapterChange, type Hypothesis } from "./chapter";
import { fileColumnOf, isAgreement, linkedSteps } from "./mapChange";
import type { OutputItem } from "./outputs";
import { plainText, suggestOrder } from "./questionnaire";
import { sameKeys } from "./thesisMap";

/** What a results chapter holds besides its tests, and what is not in it yet. All of it is found here: nothing is sent. */

export type DescribingKind = "sample" | "axes" | "reliability";
/** An analysis that describes the study and tests nothing. */
export interface Describing {
  kind: DescribingKind;
  choices: Choices;
  /** The columns or the axes that it is about. */
  names: string[];
  /** An amount is described too, so it is more than who took part. */
  amounts?: true;
  /** The result of the chapter that it takes the place of: the same axis, with other items. */
  instead?: string;
}
/** A result that is there already. */
export interface Have {
  id: string;
  choices: Choices;
}

/** Every column that a request names, wherever it stands in it. The items of a model are no columns of their own. */
export function keysIn(request: DataAnalysisRequest, data: DatasetSummary): string[] {
  const said = JSON.stringify({ ...request, structure: null });
  return data.columns.map((c) => c.key).filter((k) => said.includes(`"${k}"`));
}

/** The axes behind these columns, each once, and the parts of a total before it. */
function axesBehind(data: DatasetSummary, used: string[]): DataColumn[] {
  const found = new Map<string, DataColumn>();
  const add = (key: string) => {
    const column = data.columns.find((c) => c.key === key);
    const origin = column?.origin;
    if (origin?.type === "pair" || origin?.type === "difference") origin.from.forEach(add);
    if (origin?.type !== "score" || found.has(key)) return;
    if (origin.total) origin.items.forEach(add);
    found.set(key, column!);
  };
  used.forEach(add);
  return [...found.values()];
}
/** The column of the file behind an item, also behind one that was turned round before and is not any more. */
const inFile = (data: DatasetSummary, key: string) => (fileColumnOf(data, key) ?? fileColumnOf(data, questionOf(key, data.columns)))?.key ?? key;
const itemsOf = ({ origin }: DataColumn) => (origin?.type === "score" && !origin.total ? origin.items : []);

const MOST_ANSWERS = 12;
const MOST_COLUMNS = 10;
/** Questions with the same answers are the items of a scale more often than facts about people. */
const ALIKE = 3;

/** The columns that say who took part: those that the study compares, and others with a few answers. No items of an axis. */
export function sampleColumns(data: DatasetSummary, used: string[]): DataColumn[] {
  const items = new Set(data.columns.flatMap(itemsOf).map((k) => inFile(data, k)));
  const asked = new Set(used.map((k) => inFile(data, k)));
  const free = data.columns.filter((c) => c.origin === null && c.valid > 0 && c.distinct > 1 && !items.has(c.key));
  const said = (c: DataColumn) => c.answers.map((a) => plainText(a.text));
  const alike = (a: string[], b: string[]) => b.length > 1 && (a.every((x) => b.includes(x)) || b.every((x) => a.includes(x)));
  const others = free.map((c) => ({ c, answers: said(c) }));
  const ofItems = data.columns.filter((c) => items.has(c.key)).map(said);
  const isFact = (c: DataColumn) => {
    if ((c.kind !== "text" && !c.labelled) || c.answers.length < 2 || c.answers.length > MOST_ANSWERS) return false;
    const own = said(c);
    // Names and codes of people do not repeat, however few people there are.
    if (c.distinct * 2 > c.valid) return false;
    // A question that is answered as the items are is one of them that was left out.
    return !ofItems.some((o) => alike(own, o)) && others.filter((o) => o.c !== c && alike(own, o.answers)).length < (suggestOrder(c.answers.map((a) => a.text)) ? 1 : ALIKE);
  };
  // The study's own columns come first when there are too many. They stay in the order of the file.
  const chosen = [...free.filter((c) => asked.has(c.key)), ...free.filter((c) => !asked.has(c.key) && isFact(c))].slice(0, MOST_COLUMNS);
  return free.filter((c) => chosen.includes(c));
}

/**
 * The analyses that describe a study which uses these columns, without those that are there already. `roles`: what the
 * person said about columns of whole numbers. `sure`: kinds that need no look, because a result of theirs is there and
 * does not say what it is about.
 */
export function describingFor(data: DatasetSummary, used: string[], have: Have[] = [], groups: string[] = [], roles: Choices["roles"] = {}, sure: ReadonlySet<DescribingKind> = new Set()): Describing[] {
  const start = { ...NO_CHOICES, ...analysisStart() };
  const list: Describing[] = [];
  const isScore = (key: string) => data.columns.some((c) => c.key === key && c.origin?.type === "score");

  if (!sure.has("sample") && !have.some((h) => h.choices.kind === "descriptives" && h.choices.chosen.some((k) => !isScore(k)))) {
    const known: Choices["roles"] = { ...roles };
    // A column that people are compared by holds groups, and so does one whose numbers have words.
    for (const c of data.columns) if (c.kind === "numeric" && c.categorical && !known[c.key] && (c.labelled || groups.includes(c.key))) known[c.key] = "code";
    const isAmount = (c: DataColumn) => c.kind === "numeric" && (!c.categorical || known[c.key] === "amount");
    // Whether other whole numbers are amounts is the person's to say, and nothing is asked for a description.
    const columns = sampleColumns(data, used).filter((c) => c.kind === "text" || !c.categorical || known[c.key]);
    if (columns.length > 0)
      list.push({
        kind: "sample",
        choices: { ...start, kind: "descriptives", chosen: columns.map((c) => c.key), roles: Object.fromEntries(columns.flatMap((c) => (known[c.key] ? [[c.key, known[c.key]]] : []))) },
        names: columns.map((c) => c.name),
        ...(columns.some(isAmount) && { amounts: true as const }),
      });
  }

  const axes = axesBehind(data, used);
  const seen = have.filter((h) => h.choices.kind === "item_table" || h.choices.kind === "descriptives").flatMap((h) => h.choices.chosen);
  const unseen = sure.has("axes") ? [] : axes.filter((a) => !seen.includes(a.key));
  if (unseen.length > 0) list.push({ kind: "axes", choices: { ...start, kind: "item_table", chosen: unseen.map((a) => a.key) }, names: unseen.map((a) => a.name) });

  if (!sure.has("reliability")) {
    const checks = have.filter((h) => isAgreement(h.choices));
    const all = data.columns.map(itemsOf).filter((items) => items.length > 0);
    // A check of items that are no axis any more was about an axis before its items changed.
    const old = checks.filter((h) => !all.some((items) => sameKeys(items, h.choices.chosen)));
    const plain = (keys: string[]) => keys.map((k) => inFile(data, k));
    for (const axis of axes) {
      const items = itemsOf(axis);
      if (items.length < 2 || checks.some((h) => sameKeys(h.choices.chosen, items))) continue;
      const shared = (h: Have) => plain(h.choices.chosen).filter((k) => plain(items).includes(k)).length;
      const before = old.filter((h) => !list.some((d) => d.instead === h.id) && shared(h) * 2 > h.choices.chosen.length).sort((a, b) => shared(b) - shared(a))[0];
      list.push({ kind: "reliability", choices: { ...start, kind: "reliability", chosen: items }, names: [axis.name], ...(before && { instead: before.id }) });
    }
  }
  return list;
}

const KIND_OF: Partial<Record<string, DescribingKind>> = { descriptives: "sample", item_table: "axes", reliability: "reliability", steadiness: "reliability" };
/** Analyses that say which columns belong together, before any of them is used. */
const LOOKS: readonly string[] = [...Object.keys(KIND_OF), "find_factors"];

/** What describes the study in a chapter and is not in it yet. null: no result of the chapter comes from the data that are open. */
export function describingLeft(chapter: Chapter, items: OutputItem[], data: DatasetSummary, open: string | null, more: { used: string[]; groups: string[]; roles: Choices["roles"] } = { used: [], groups: [], roles: {} }): Describing[] | null {
  // The first hypotheses of a chapter bring every description that is in Output with them.
  const empty = chapter.hypotheses.length + chapter.before.length === 0;
  const all: Chapter = empty ? { ...chapter, before: items.filter((i) => i.kind === "analysis" && DESCRIBING.includes(i.result.analysis)).map((i) => newLink(i.id)) } : chapter;
  const steps = linkedSteps(all, items, data, open);
  const tests = steps.filter((s) => !LOOKS.includes(s.made.work.choices.kind));
  if (tests.length + more.used.length === 0) return null;
  const used = [...new Set([...tests.flatMap((s) => keysIn(s.made.request, data)), ...more.used])];
  // Of other data, or without its choices: such a result is not judged.
  const sure = new Set(items.flatMap((i) => (i.kind === "analysis" && isLinked(all, i.id) && !steps.some((s) => s.id === i.id) ? (KIND_OF[i.result.analysis] ?? []) : [])));
  const groups = [...steps.flatMap(({ made: { request } }) => [request.group ?? "", request.second ?? ""]), ...more.groups].filter(Boolean);
  const roles: Choices["roles"] = Object.assign({}, ...steps.map((s) => s.made.work.choices.roles), more.roles);
  const have = steps.map((s) => ({ id: s.id, choices: s.made.work.choices }));
  const old = new Set(chapter.before.map((l) => l.itemId));
  // Only a result that stands before the hypotheses can give way to another.
  return describingFor(data, used, have, groups, roles, sure).map(({ instead, ...d }) => ({ ...d, ...(instead && old.has(instead) && { instead }) }));
}

/** What only the person can add to the chapter. */
export interface Yours {
  /** Hypotheses and questions without a result. */
  untested: Hypothesis[];
  /** Their words name a direction that nobody has pointed out beside the result, so there is no decision. */
  direction: Hypothesis[];
  /** Changes after the first results that the chapter tells without a reason. */
  reasons: ChapterChange[];
  /** Results without the person's own words after them. */
  words: Hypothesis[];
}
export function yoursIn(chapter: Chapter, items: OutputItem[], locale: "ar" | "en"): Yours {
  const all = chapter.hypotheses.map((h) => ({ h, linked: resolve(h.results, items, h.text, locale) }));
  const tested = all.filter((x) => x.linked.length > 0);
  return {
    untested: all.filter((x) => x.linked.length === 0).map((x) => x.h),
    direction: tested.filter(({ h, linked }) => decide(h.kind, linked, h.text).kind === "undecided").map((x) => x.h),
    reasons: (chapter.changes ?? []).filter((c) => isTold(c) && !c.why.trim()),
    words: tested.filter(({ h }) => !h.comment.trim()).map((x) => x.h),
  };
}
