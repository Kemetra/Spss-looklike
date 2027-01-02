import { samePlace } from "../recentTheses";
import type { DatasetSummary } from "../types/dataAnalysis";
import { NO_PREPARATION, fileColumnNames, inOrder, isObject, isSameData, isSameSample, keepKnown, moveChoices, readSession, type Choices, type Read, type SavedSession } from "./analysisChoices";
import { linkTo, withDescription, type Chapter } from "./chapter";
import { entryFor, isPrepared, type DataShelf } from "./dataShelf";
import { ENGINE } from "./engineRules";
import { followWords } from "./followWords";
import { calledAs } from "./otherNames";
import type { AnalysisItem, OutputItem } from "./outputs";
import { differencesOf, readPlan, type Asked, type Difference, type LockedPlan, type PlanRecord } from "./planRecord";
import { sameHypothesis } from "./planText";
import type { Renames } from "./repeat";
import { directionOf } from "./thesisMap";

/** What an approved plan still needs to go on. It stands beside the locked text until the plan has come to its end, and nobody approved it, so it proves nothing. */
export interface PlanRest {
  /** The rules that the results were to be calculated by. */
  engine: number;
  /** Whether each result goes to its hypothesis in the chapter. */
  inChapter: boolean;
  /** For each hypothesis of the plan, the ones of the chapter that stood for it when it was approved. They can have other words by now. */
  places: string[][];
  /** New names that the person has given to columns since. */
  names: Renames;
  /** The person pressed Stop, which took their approval back. */
  stopped?: true;
  /** The data as they were prepared, and where they are. */
  work: SavedSession;
  /** The place of the data in the list of data files. */
  entry: string | null;
  /** For each analysis of the plan, in its order: the filled form, and the entry of its result once it ran. `own`: for each hypothesis that it answers, the columns that only this one asks about. */
  steps: { choices: Choices; result: string | null; own?: string[][] }[];
}

/** What is kept with a new plan. */
export const restFor = (choices: Choices[], rest: Pick<PlanRest, "inChapter" | "places" | "work" | "entry">, own: string[][][] = []): PlanRest => ({
  engine: ENGINE,
  names: {},
  ...rest,
  steps: choices.map((c, i) => ({ choices: c, result: null, ...(own[i]?.some((keys) => keys.length > 0) && { own: own[i] }) })),
});
const textsOf = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((x) => typeof x === "string") : []);

const known = new WeakMap<PlanRecord, PlanRest | null>();
/** What a plan still needs; null when it came to its end, or when this version cannot read it. */
export function restOf(record: PlanRecord): PlanRest | null {
  let rest = known.get(record);
  if (rest === undefined) known.set(record, (rest = readRest(record)));
  return rest;
}
function readRest(record: PlanRecord): PlanRest | null {
  const { rest } = record;
  const plan = readPlan(record);
  if (!plan || !isObject(rest) || !Array.isArray(rest.steps) || rest.steps.length !== plan.analyses.length) return null;
  const work = readSession(rest.work);
  if (!work) return null;
  const steps = rest.steps.map((step: unknown) => {
    const read = isObject(step) ? readSession({ ...work, choices: step.choices }) : null;
    return read && isObject(step) && { choices: read.choices, result: typeof step.result === "string" ? step.result : null, ...(Array.isArray(step.own) && { own: step.own.map(textsOf) }) };
  });
  if (!steps.every((s) => s !== null && s !== false)) return null;
  const places = (Array.isArray(rest.places) ? rest.places : []).map(textsOf);
  const names = Object.fromEntries(Object.entries(isObject(rest.names) ? rest.names : {}).filter((e): e is [string, string] => typeof e[1] === "string"));
  return { engine: typeof rest.engine === "number" ? rest.engine : 0, inChapter: rest.inChapter === true, places, names, ...(rest.stopped === true && { stopped: true }), work, entry: typeof rest.entry === "string" ? rest.entry : null, steps };
}

/** The plan with a change of what is left. What a newer version keeps there stays. */
const withRest = (record: PlanRecord, change: (rest: Record<string, unknown>) => Record<string, unknown>): PlanRecord => (isObject(record.rest) ? { ...record, rest: change(record.rest) } : record);
export const withResult = (record: PlanRecord, place: number, itemId: string) =>
  withRest(record, (rest) => ({ ...rest, steps: (rest.steps as unknown[]).map((s, i) => (i === place && isObject(s) ? { ...s, result: itemId } : s)) }));
export const asStopped = (record: PlanRecord) => withRest(record, (rest) => ({ ...rest, stopped: true }));
/** The person approved what is left once more. */
export const asApproved = (record: PlanRecord) => withRest(record, ({ stopped: _, ...rest }) => ({ ...rest, engine: ENGINE }));
export const withNames = (record: PlanRecord, names: Renames) => withRest(record, (rest) => ({ ...rest, names: { ...(isObject(rest.names) && rest.names), ...names } }));
/** The data of the plan are in another place now. */
export function withDataAt(record: PlanRecord, from: string, to: string): PlanRecord {
  const source = restOf(record)?.work.source;
  return source?.type === "file" && samePlace(source.path, from) ? withRest(record, (rest) => ({ ...rest, work: { ...(rest.work as SavedSession), source: { type: "file", path: to } } })) : record;
}
/** Nothing of the plan is offered any more. The plan itself stays. */
export const asFinished = ({ rest: _, ...record }: PlanRecord): PlanRecord => record;

/** How far an approved plan came that has not come to its end. */
export interface Progress {
  record: PlanRecord;
  plan: LockedPlan;
  rest: PlanRest;
  /** The entry of each analysis that ran, also when the person ran the very same one by hand since; null for one that is left. */
  results: (string | null)[];
}

export function progressOf(record: PlanRecord, items: OutputItem[]): Progress | null {
  const rest = restOf(record);
  const plan = rest && readPlan(record);
  if (!plan) return null;
  const taken = new Set(rest.steps.map((s) => s.result));
  const results = rest.steps.map(({ result }, place) => {
    if (result !== null) return result;
    const own = items.find((i) => i.kind === "analysis" && !taken.has(i.id) && i.made !== null && (i.made.work.source.type === "sample") === plan.data.sample && (!plan.data.sample || isSameSample(i.made.work, rest.work)) && Date.parse(i.result.ranAt) >= Date.parse(plan.at) && differencesOf(plan, plan.analyses[place], i)?.length === 0);
    if (own) taken.add(own.id);
    return own?.id ?? null;
  });
  return { record, plan, rest, results };
}
/** Whether something of it is left. */
export const isUnfinished = ({ results }: Progress) => results.includes(null);

/**
 * The work to open for a plan. `waits`: the one that waits on the page. The made-up answers are in no list of data files,
 * so what was decided about them since the plan is only there. Made-up answers that were opened afresh are other work,
 * without the scales of the plan.
 */
export function workFor({ work }: PlanRest, waits: SavedSession | null): SavedSession {
  if (!waits || !isSameSample(waits, work)) return work;
  const goesOn = (work.preparation?.axes ?? []).every((a) => waits.preparation?.axes.some((x) => x.key === a.key)) && (isPrepared(waits) || !isPrepared(work));
  return goesOn ? waits : work;
}

/** Whether the data of a plan are the open ones, also when their file has other answers now. */
export function isOpenData({ work, entry }: PlanRest, open: Read, shelf: DataShelf): boolean {
  if (work.source.type === "sample" || open.source.type === "sample") return isSameSample(work, open);
  const own = shelf.all.find((e) => e.id === entry) ?? entryFor(shelf, work);
  return own !== undefined && own.id === shelf.open;
}

/** What this column is called in the open file, one new name after another; null when it is not there. In the first file it still has its first name. */
function nameNow(name: string, names: Renames, columns: string[], seen = new Set<string>()): string | null {
  if (columns.includes(name)) return name;
  return Object.hasOwn(names, name) && !seen.has(name) ? nameNow(names[name], names, columns, seen.add(name)) : null;
}
/** The columns of a plan that have another name in the open file. */
const renamedIn = ({ work, names }: PlanRest, data: DatasetSummary): Renames => {
  const columns = fileColumnNames(data);
  return Object.fromEntries(work.columns.map((n) => [n, nameNow(n, names, columns) ?? n]).filter(([was, is]) => was !== is));
};
/** The names among these that a column of the plan has in the open file, and that the plan does not know yet; null for none. */
export function newNames({ work, names }: PlanRest, called: Renames, data: DatasetSummary): Renames | null {
  const now = fileColumnNames(data);
  const known = [...work.columns, ...Object.values(names)];
  const fresh = Object.entries(called).filter(([was, is]) => known.includes(was) && !now.includes(was) && now.includes(is) && names[was] !== is);
  return fresh.length > 0 ? Object.fromEntries(fresh) : null;
}

const textOf = (x: unknown) => JSON.stringify(x, inOrder);

/** The filled form for the data as they are now. A column that is gone leaves its place empty. */
function choicesNow(saved: SavedSession, data: DatasetSummary, preparation: SavedSession["preparation"]): Choices {
  const same = isSameData(saved, data);
  if (same && textOf(saved.preparation ?? NO_PREPARATION) === textOf(preparation ?? NO_PREPARATION)) return saved.choices;
  // No analysis of a plan names an answer by its number, so there are no words to follow.
  return keepKnown(followWords(same ? saved.choices : moveChoices(saved, data), {}, data), data);
}

/** One analysis that is left, beside what was approved. */
export interface StepNow {
  choices: Choices;
  /** null: it does not fit the data any more. */
  differences: Difference[] | null;
}
/** What the analyses of a plan would be today. `planned`: what R would be asked now. */
export function stepsNow({ plan, rest }: Progress, data: DatasetSummary, planned: (choices: Choices[]) => { work: SavedSession; asked: (Asked | null)[] } | null): StepNow[] | null {
  const now = planned([])?.work;
  if (!now) return null;
  const names = renamedIn(rest, data);
  const choices = rest.steps.map((s) => choicesNow({ ...calledAs(rest.work, names), choices: s.choices }, data, now.preparation));
  const asked = planned(choices)?.asked ?? [];
  // The names that a column had are read from the earlier numbers of a result.
  const earlier = [{ names }] as AnalysisItem["earlier"];
  return choices.map((c, place) => {
    const request = asked[place];
    if (!request) return { choices: c, differences: null };
    // Held against the plan like a result, before there is one.
    const result = { analysis: request.analysis, fileSha256: now.sha256, rowsTotal: data.rows } as AnalysisItem["result"];
    const item: AnalysisItem = { id: "", kind: "analysis", title: null, addedAt: "", aiDraft: null, result, made: { work: now, request: { ...request, token: "" }, followUp: null }, earlier };
    return { choices: c, differences: differencesOf(plan, plan.analyses[place], item) };
  });
}

/** Whether a new result answers the very question that an earlier one did. */
const isSameQuestion = (a: OutputItem | undefined, b: OutputItem | undefined) =>
  a?.kind === "analysis" && b?.kind === "analysis" && a.made !== null && b.made !== null && JSON.stringify(a.made.request) === JSON.stringify(b.made.request);

/** The hypotheses of the chapter that have the words of this one of the plan. */
function sameWords(chapter: Chapter, { from, hypotheses }: LockedPlan, n: number): string[] {
  const { text } = hypotheses[n];
  if (from === "map") return chapter.hypotheses.filter((h) => sameHypothesis(h.text, text)).map((h) => h.id);
  return chapter.hypotheses.filter((h) => h.text.trim() === text).slice(0, 1).map((h) => h.id);
}
/** The plan with the hypotheses of the chapter that it is about, so that other words later do not part them. */
export function withPlaces(record: PlanRecord, chapter: Chapter): PlanRecord {
  const plan = readPlan(record);
  return plan ? withRest(record, (rest) => ({ ...rest, places: plan.hypotheses.map((_, n) => sameWords(chapter, plan, n)) })) : record;
}

/** The hypotheses of the chapter that this one of the plan became. One that was taken out and written again has its words, but not its name. */
const placesNow = (chapter: Chapter, { plan, rest }: Pick<Progress, "plan" | "rest">, n: number): string[] =>
  rest.places[n]?.some((id) => chapter.hypotheses.some((h) => h.id === id)) ? rest.places[n] : sameWords(chapter, plan, n);

/** For each hypothesis of the plan, the other words that the chapter has for it now: none when they are the same, null when it is not there any more. */
export function wordsNow(chapter: Chapter, of: Progress): (string[] | null)[] {
  return of.plan.hypotheses.map(({ text }, n) => {
    if (!of.rest.inChapter) return [];
    const ids = placesNow(chapter, of, n);
    return ids.length === 0 ? null : chapter.hypotheses.filter((h) => ids.includes(h.id) && !sameHypothesis(h.text, text)).map((h) => h.text);
  });
}

/** The columns of a result that one hypothesis of its analysis asks about. In the file of today they can have other keys, and the same places. */
function ownNow({ plan, rest }: Pick<Progress, "plan" | "rest">, place: number, at: number, item: OutputItem | undefined): string[] {
  const own = rest.steps[place]?.own?.[at] ?? [];
  const [was, is] = [plan.analyses[place].request.variables, item?.kind === "analysis" ? item.made?.request.variables : undefined];
  return is && is.length === was.length ? own.flatMap((key) => is[was.indexOf(key)] ?? []) : [];
}

/** The chapter with the result of a planned analysis beside each hypothesis that it answers. `isSame`: only where the words are still those of the plan, because the person did not see the others beside it. */
export function withPlanned(chapter: Chapter, items: OutputItem[], of: Pick<Progress, "plan" | "rest">, place: number, itemId: string, isSame = false): Chapter {
  const { plan } = of;
  const isMap = plan.from === "map";
  // Both hold analyses that only describe the study. Of an assistant's plan nobody knows where such a result belongs.
  const describes = isMap || plan.template !== undefined;
  const { hypotheses: about, request } = plan.analyses[place];
  if (describes && about.length === 0) return withDescription(chapter, itemId, items);
  const places = about.map((n) => placesNow(chapter, of, n));
  const itemOf = (id: string) => items.find((i) => i.id === id);
  return {
    ...chapter,
    hypotheses: chapter.hypotheses.map((h) => {
      const n = about[places.findIndex((ids) => ids.includes(h.id))];
      if (n === undefined || h.results.some((l) => l.itemId === itemId) || (isSame && !sameHypothesis(h.text, plan.hypotheses[n].text))) return h;
      const link = linkTo(itemId, items, h.text, ownNow(of, place, about.indexOf(n), itemOf(itemId)), h.kind !== "question" && about.length > 1);
      if (!isMap) return { ...h, results: [...h.results, link] };
      // An older answer to the same question gives way. It stays in Output.
      const others = h.results.filter((l) => !isSameQuestion(itemOf(l.itemId), itemOf(itemId)));
      return { ...h, results: [...others, { ...link, expected: directionOf(h.text, request.analysis) }] };
    }),
  };
}
