import type { DataAnalysisRequest, DataAnalysisResult, Preparation } from "../types/dataAnalysis";
import { NO_PREPARATION, inOrder, isObject, readSession, type SavedSession } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import type { EntryName } from "./dataShelf";
import { columnsOf } from "./repeat";

/** `choices`: chosen but not run yet, kept because the person went back to an earlier step. */
export type StepKind = "open" | "prepare" | "run" | "choices" | "back";
const STEP_KINDS: StepKind[] = ["open", "prepare", "run", "choices", "back"];

/** One moment of the work on a file, complete enough to return to. It holds no rows and no numbers. */
export interface HistoryStep {
  id: string;
  at: string;
  what: StepKind;
  work: SavedSession;
  /** Of a run: what was asked, and the title of its result. Going back keeps the title of the step it went to. */
  request: DataAnalysisRequest | null;
  title: { ar: string; en: string } | null;
  /** The person's own words. */
  reason: string;
  /** The data file of the thesis, or the copy of one, that was open. Missing in older steps. */
  entry?: EntryName;
}

/** Old steps leave the list only beyond this many. */
export const MAX_STEPS = 500;

/** The file and how it is read, its preparation and the choices. Where a box of a drawing stands changes nothing. */
const stateOf = ({ source, sheet, sha256, reading, preparation, choices }: SavedSession) =>
  JSON.stringify([source, sheet, sha256, reading ?? null, preparation ?? NO_PREPARATION, choices], (k, v) =>
    k === "x" || k === "y" ? undefined : inOrder(k, v),
  );
/** The same, whatever ideas the person gave to written answers. */
const besidesReading = (work: SavedSession) => stateOf({ ...work, preparation: { ...(work.preparation ?? NO_PREPARATION), themes: [], words: NO_PREPARATION.words } });
export const sameState = (a: SavedSession, b: SavedSession) => stateOf(a) === stateOf(b);

/** What ran, or the title of the step that was returned to. */
export type Run = { request: DataAnalysisRequest; result: DataAnalysisResult } | { title: HistoryStep["title"] };

/** The list with a new step at the end, unless the last one already says the same. */
export function withStep(steps: HistoryStep[], what: StepKind, work: SavedSession, run?: Run, entry?: EntryName): HistoryStep[] {
  const last = steps.at(-1);
  if (last && sameState(last.work, work) && last.entry?.id === entry?.id && !(what === "run" && last.what !== "run" && last.what !== "back")) return steps;
  // Reading written answers saves after every tick. All of it is one step, or it would push the rest out of the list.
  const before = steps.at(-2);
  const reading = what === "prepare" && last?.what === "prepare" && last.reason === "" && before && new Set([before.work, last.work, work].map(besidesReading)).size === 1;
  const kept = reading ? steps.slice(0, -1) : steps;
  const title = !run ? null : "title" in run ? run.title : { ar: buildReport(run.result, "ar").title, en: buildReport(run.result, "en").title };
  const request = run && "request" in run ? { ...run.request, token: "" } : null;
  return [...kept, { id: crypto.randomUUID(), at: new Date().toISOString(), what, work, request, title, reason: "", ...(entry && { entry }) }].slice(-MAX_STEPS);
}

function readStep(x: unknown): HistoryStep | null {
  if (!isObject(x) || typeof x.id !== "string" || typeof x.at !== "string" || typeof x.reason !== "string" || !STEP_KINDS.some((k) => k === x.what)) return null;
  const work = readSession(x.work);
  if (!work) return null;
  const { request, title } = x;
  const titled = isObject(title) && typeof title.ar === "string" && typeof title.en === "string";
  const asked = isObject(request) && Array.isArray(request.variables);
  const { entry } = x;
  const named = isObject(entry) && typeof entry.id === "string" && (entry.name === null || typeof entry.name === "string");
  return { ...(x as unknown as HistoryStep), work, ...(!named && { entry: undefined }), ...(!asked && { request: null }), ...(!titled && { title: null }) };
}

/** A step that cannot be read is left out; the others stay. */
export const readHistory = (raw: unknown): HistoryStep[] => (Array.isArray(raw) ? raw.map(readStep).filter((s): s is HistoryStep => s !== null) : []);

const PARTS = ["mends", "orders", "excluded", "missing", "codings", "themes", "axes", "joined", "design", "meanings"] as const;
export type PreparationPart = (typeof PARTS)[number];

/** What a step changed since the one before it: columns of an analysis, or parts of the preparation. `columns`: all of them, for another kind of analysis. */
export function changesOf(step: HistoryStep, before: HistoryStep | undefined): { added: string[]; removed: string[]; parts: PreparationPart[]; columns: string[] } {
  const none = { added: [], removed: [], parts: [], columns: [] };
  const compare = (now: string[], then: string[]) => ({ added: now.filter((n) => !then.includes(n)), removed: then.filter((n) => !now.includes(n)) });
  if (step.what === "run" && step.request) {
    const columns = (s: HistoryStep) => (s.request ? columnsOf({ work: s.work, request: s.request, followUp: null }) : []);
    return before?.request?.analysis === step.request.analysis ? { ...none, ...compare(columns(step), columns(before)) } : { ...none, columns: columns(step) };
  }
  if (step.what !== "prepare" || !before) return none;
  const [now, then] = [step.work.preparation ?? NO_PREPARATION, before.work.preparation ?? NO_PREPARATION];
  const said = (p: Preparation, part: PreparationPart) => JSON.stringify(p[part] ?? []);
  const axes = (p: Preparation) => p.axes.map((a) => a.name);
  return { ...none, ...compare(axes(now), axes(then)), parts: PARTS.filter((part) => said(now, part) !== said(then, part)) };
}
