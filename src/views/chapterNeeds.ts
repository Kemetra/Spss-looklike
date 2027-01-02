import { analysisStart } from "../look";
import type { DataAnalysisRequest, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, questionOf, type Choices } from "./analysisChoices";
import { DESCRIBING, decide, isLinked, isTold, newLink, resolve, type Chapter, type ChapterChange, type Hypothesis } from "./chapter";
import { rereadOf } from "./chapterCautions";
import { rowsUnsaid } from "./engineRules";
import { fileColumnOf, isAgreement, linkedSteps } from "./mapChange";
import { asksForNull, asksWhichWay } from "./hypothesisWords";
import type { OutputItem } from "./outputs";
import { compareMethods, extrasOf, isUsual, keysOfResult, type Compared, type Extra, type Named } from "./plannedMethods";
import { plainText, suggestOrder } from "./questionnaire";
import { NO_ANSWERS, isReady, newStep, sameKeys } from "./thesisMap";

/** What a results chapter holds besides its tests, and what is not in it yet. All of it is found here: nothing is sent. */

export type DescribingKind = "sample" | "axes" | "reliability" | Extra;
/** In the order of a chapter. */
export const DESCRIBING_KINDS: readonly DescribingKind[] = ["sample", "axes", "shape", "reliability", "omega", "factors", "relations", "ranks"];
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

/** What the plan names besides: the shape of the answers, omega, the factors of the items, and the correlations. */
function extrasFor(data: DatasetSummary, used: string[], axes: DataColumn[], extras: ReadonlySet<Extra>): Describing[] {
  const start = { ...NO_CHOICES, ...analysisStart() };
  const items = axes.map((axis) => ({ axis, items: itemsOf(axis) })).filter((a) => a.items.length > 0);
  const amounts = data.columns.filter((c) => used.includes(c.key) && c.kind === "numeric" && !c.categorical && c.origin?.type !== "score");
  const measured = [...axes, ...amounts];
  // A total and its own parts hold the same answers.
  const parts = measured.filter((c) => !(c.origin?.type === "score" && c.origin.total));
  const names = (list: DataColumn[]) => list.map((c) => c.name);
  const keys = (list: DataColumn[]) => list.map((c) => c.key);
  const all: Describing[] = [
    { kind: "shape", choices: { ...start, kind: "descriptives", chosen: keys(measured), shape: true }, names: names(measured) },
    ...items.map(({ axis, items: own }): Describing => ({ kind: "omega", choices: { ...start, kind: "steadiness", task: "once", chosen: own }, names: [axis.name] })),
    { kind: "factors", choices: { ...start, kind: "find_factors", chosen: [...new Set(items.flatMap((a) => a.items))] }, names: items.map((a) => a.axis.name) },
    ...(["pearson", "spearman"] as const).map((method): Describing => ({ kind: method === "pearson" ? "relations" : "ranks", choices: { ...start, kind: "correlation", method, chosen: keys(parts) }, names: names(parts) })),
  ];
  // What the form would not take, such as a correlation of one column, is not offered.
  return all.filter((d) => extras.has(d.kind as Extra) && d.choices.chosen.length > 0 && isReady(data, newStep(d.choices), NO_ANSWERS));
}

/**
 * The analyses that describe a study which uses these columns, without those that are there already. `roles`: what the
 * person said about columns of whole numbers. `sure`: kinds that need no look, because a result of theirs is there and
 * does not say what it is about. `extras`: what only this plan asks for.
 */
export function describingFor(data: DatasetSummary, used: string[], have: Have[] = [], groups: string[] = [], roles: Choices["roles"] = {}, sure: ReadonlySet<DescribingKind> = new Set(), extras: ReadonlySet<Extra> = new Set()): Describing[] {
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
  const more = extrasFor(data, used, axes, extras);
  return DESCRIBING_KINDS.flatMap((kind) => [...list, ...more].filter((d) => d.kind === kind));
}

const KIND_OF: Partial<Record<string, DescribingKind>> = { descriptives: "sample", item_table: "axes", reliability: "reliability", steadiness: "reliability" };
/** Analyses that say which columns belong together, before any of them is used. */
const LOOKS: readonly string[] = [...Object.keys(KIND_OF), "find_factors"];

/** What a map brings to a chapter before its analyses have run. */
export interface Coming {
  used: string[];
  groups: string[];
  roles: Choices["roles"];
  /** The methods that its plan names. */
  named: Named[];
  /** What its analyses will be, by the keys of `plannedMethods.ts`. */
  keys: string[];
}

/** The methods that the results of a chapter are. */
export const keysOfChapter = (chapter: Chapter, items: OutputItem[]) => items.flatMap((i) => (i.kind === "analysis" && isLinked(chapter, i.id) ? keysOfResult(i.result) : []));

/** The chapter as its first hypotheses make it: they bring every description that is in Output with them. */
const withEarlier = (chapter: Chapter, items: OutputItem[]): Chapter =>
  chapter.hypotheses.length + chapter.before.length > 0 ? chapter : { ...chapter, before: items.filter((i) => i.kind === "analysis" && DESCRIBING.includes(i.result.analysis)).map((i) => newLink(i.id)) };

/** What a chapter tells of these pairs already. A result from before two people stood in one row counts people, and not pairs. */
export const haveOfPairs = (chapter: Chapter, items: OutputItem[], data: DatasetSummary, open: string | null): Have[] =>
  linkedSteps(withEarlier(chapter, items), items, data, open).filter((s) => s.made.work.preparation?.joined).map((s) => ({ id: s.id, choices: s.made.work.choices }));

/** What describes the study in a chapter and is not in it yet. null: no result of the chapter comes from the data that are open. */
export function describingLeft(chapter: Chapter, items: OutputItem[], data: DatasetSummary, open: string | null, more: Coming = { used: [], groups: [], roles: {}, named: [], keys: [] }): Describing[] | null {
  const all = withEarlier(chapter, items);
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
  const extras = extrasOf(more.named.length > 0 ? more.named : (chapter.named ?? []), new Set([...keysOfChapter(all, items), ...more.keys]));
  return describingFor(data, used, have, groups, roles, sure, extras).map(({ instead, ...d }) => ({ ...d, ...(instead && old.has(instead) && { instead }) }));
}

/** What only the person can add to the chapter. */
export interface Yours {
  /** Hypotheses and questions without a result. */
  untested: Hypothesis[];
  /** Their results are no evidence, because the tests do not suit the way the answers were collected. */
  unfit: Hypothesis[];
  /** Their model came to an impossible solution. */
  impossible: Hypothesis[];
  /** Their results name themselves why they leave the question open. */
  unsettled: Hypothesis[];
  /** Those that are not settled because nobody has said whether rows of the file go together. */
  rows: Hypothesis[];
  /** Their words name a direction that nobody has pointed out beside the result, so there is no decision. */
  direction: Hypothesis[];
  /** Nobody has said which test of a pair decides on them. */
  open: Hypothesis[];
  /** The sentence says that there is nothing, and it stands as one that says that there is something. */
  nothing: Hypothesis[];
  /** The words seem to say where something is stronger or higher, a test is clear, and nobody has said which way beside the result. */
  which: Hypothesis[];
  /** Their numbers were calculated again, and the words or the decision rest on the older ones. */
  reread: Hypothesis[];
  /** Changes after the first results that the chapter tells without a reason. */
  reasons: ChapterChange[];
  /** Results without the person's own words after them. */
  words: Hypothesis[];
  /** Methods that the plan names and no result is, where the person has to choose whom or what they are about. */
  methods: Compared[];
}
export function yoursIn(chapter: Chapter, items: OutputItem[], locale: "ar" | "en"): Yours {
  const all = chapter.hypotheses.map((h) => ({ h, linked: resolve(h.results, items, h.text, locale, h.kind) }));
  const tested = all.filter((x) => x.linked.length > 0);
  const judged = tested.map((x) => ({ ...x, decision: decide(x.h.kind, x.linked, x.h.text) }));
  const withheld = judged.filter((x) => x.decision.kind === "withheld");
  const unsettled = judged.filter((x) => x.decision.kind === "unsettled");
  const rows = unsettled.filter((x) => x.linked.some((l) => rowsUnsaid(l.item.result)));
  return {
    untested: all.filter((x) => x.linked.length === 0).map((x) => x.h),
    unfit: withheld.filter((x) => x.decision.why !== "impossible").map((x) => x.h),
    impossible: withheld.filter((x) => x.decision.why !== "rows").map((x) => x.h),
    unsettled: unsettled.filter((x) => !rows.includes(x)).map((x) => x.h),
    rows: rows.map((x) => x.h),
    direction: judged.filter((x) => x.decision.kind === "undecided").map((x) => x.h),
    open: judged.filter((x) => x.decision.open === true).map((x) => x.h),
    nothing: chapter.hypotheses.filter((h) => asksForNull(h.kind, h.text)),
    which: tested.filter(({ h, linked }) => linked.some((l) => l.chosen.some((f) => f.clear) && asksWhichWay(h.kind, l, h.text))).map((x) => x.h),
    reread: tested.filter(({ h }) => rereadOf(h, chapter, items, locale) !== null).map((x) => x.h),
    reasons: (chapter.changes ?? []).filter((c) => isTold(c) && !c.why.trim()),
    words: tested.filter(({ h }) => !h.comment.trim()).map((x) => x.h),
    methods: compareMethods(chapter.named ?? [], new Set(keysOfChapter(chapter, items))).filter((m) => m.state === "missing" && !m.extra && !m.off && !isUsual(m.id)),
  };
}
