import type { AiWriter } from "../ai";
import { assistantText } from "../i18n/assistant";
import type { AnalysisKind, Axis, DataAnalysisRequest, DataAnalysisResult, Details, Factoring, Further, More, Preparation, Rating, Structure } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, contentsOf, inOrder, isObject, sameContents, type Made, type SavedSession } from "./analysisChoices";
import { PLANNED_KINDS } from "./assistantPlan";
import { sameQuestions } from "./dataShelf";
import { DESCRIBING, type Chapter, type Hypothesis } from "./chapter";
import { changedSince, type Changed } from "./decisions";
import type { AnalysisItem, OutputItem } from "./outputs";
import { samePlace } from "../recentTheses";
import { withKeys } from "./repeat";

/** What R was to be asked, without the file it was asked about. */
export type Asked = Omit<DataAnalysisRequest, "token">;
export const withoutToken = ({ token: _, ...asked }: DataAnalysisRequest): Asked => asked;

/** The ready plans of the app: `studyTemplate.ts`. */
export type Template = "pairs";

/** What a person approved before the analyses ran. */
export interface LockedPlan {
  format: "thesis-studio-plan";
  v: 1;
  /** By the clock of this computer. */
  at: string;
  /** "change": something that was asked for when results were there already. */
  from: "request" | "hypotheses" | "claude" | "map" | "change";
  /** The assistant that proposed the analyses; null when they came from the app and the person. */
  by: AiWriter | null;
  /** The ready plan of the app that the hypotheses and the analyses came from. Missing for all others. */
  template?: Template;
  /** In the person's own words. */
  request: string;
  hypotheses: Pick<Hypothesis, "text" | "kind">[];
  /** `hypotheses`: the places of the ones that it answers, from 0. `again`: a change of the data calculates it again; nobody chose it here. */
  analyses: { hypotheses: number[]; request: Asked; again?: true }[];
  /** The columns of the file in order: the "V2" of a request is the second one. */
  columns: string[];
  preparation: Preparation;
  /** Which answers were there, and never where the file is. */
  data: { sha256: string; contents: string | null; rows: number | null; sample: boolean };
  /** Tests of the same data that were in the list when the plan was approved. */
  seen: number;
  /** Tests of another file with the same questions that were in the list then. It can be the same people under another name, which only the person knows. */
  near?: number;
  /** The kinds of analysis that a plan of that version of the app could hold. Without it, the first ones. */
  holds?: string[];
}
/** What a plan could hold before plans kept a list of it. */
const FIRST_KINDS: readonly string[] = ["descriptives", "compare_groups", "repeated", "association", "correlation", "regression", "logistic", "factorial", "mediation", "moderation", "outcomes", "importance", "reliability", "find_factors", "item_table"] satisfies AnalysisKind[];
/** Whether an analysis could have stood in this plan, so that its absence says something. */
const couldHold = ({ holds }: LockedPlan, kind: AnalysisKind) => (Array.isArray(holds) ? holds : FIRST_KINDS).includes(kind);

/** A plan as it is kept. `text` is the very text that the fingerprint was taken of, so nothing in it changes afterwards. */
export interface PlanRecord {
  id: string;
  text: string;
  /** SHA-256 of `text`. */
  fingerprint: string;
  /** The note in Output that says the same for people. */
  note: string | null;
  /** What is needed to go on with it, until it has come to its end: `restOf` in planRest.ts. */
  rest?: unknown;
}

export async function fingerprintOf(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function lock(plan: Omit<LockedPlan, "format" | "v" | "holds">, note: string | null = null, id: string = crypto.randomUUID()): Promise<PlanRecord> {
  const text = JSON.stringify({ format: "thesis-studio-plan", v: 1, ...plan, holds: PLANNED_KINDS } satisfies LockedPlan, inOrder, 1);
  return { id, text, fingerprint: await fingerprintOf(text), note };
}

const FROM: unknown[] = ["request", "hypotheses", "claude", "map", "change"] satisfies LockedPlan["from"][];
const parsed = new WeakMap<PlanRecord, LockedPlan | null>();
/** What a kept plan says; null when a later version of the app wrote it, or something else changed it beyond reading. */
export function readPlan(record: PlanRecord): LockedPlan | null {
  let plan = parsed.get(record);
  if (plan === undefined) {
    plan = null;
    try {
      const x = JSON.parse(record.text) as LockedPlan;
      const isWhole =
        x.v === 1 && FROM.includes(x.from) && !Number.isNaN(Date.parse(x.at)) && typeof x.request === "string" && typeof x.seen === "number" && isObject(x.data) && isObject(x.preparation) && Array.isArray(x.preparation.axes) &&
        [x.hypotheses, x.analyses, x.columns].every(Array.isArray) && x.analyses.every((a) => Array.isArray(a.hypotheses) && isObject(a.request) && typeof a.request.analysis === "string" && Array.isArray(a.request.variables));
      if (isWhole) plan = x;
    } catch {
      // It stays in the file as it is, and the page says that it cannot be read.
    }
    parsed.set(record, plan);
  }
  return plan;
}

/** The plans of a file. What is no plan any more stays there too, so that nobody loses the trace of it. */
export const readPlans = (raw: unknown): PlanRecord[] =>
  (Array.isArray(raw) ? raw : []).map((x: unknown) => {
    // A newer version may keep more beside a plan.
    const { id, text, fingerprint, note, ...more } = isObject(x) ? x : {};
    const isText = (v: unknown): v is string => typeof v === "string";
    return { ...(isText(text) && more), id: isText(id) ? id : crypto.randomUUID(), text: isText(text) ? text : JSON.stringify(x), fingerprint: isText(fingerprint) ? fingerprint : "", note: isText(note) ? note : null };
  });

/** Results that describe the people or the measurements, or that check them. They say nothing about a hypothesis. */
const NO_TEST: ReadonlySet<string> = new Set([...DESCRIBING, ...(["steadiness", "test_items", "missing_answers", "answer_signs", "raters", "readers", "fairness", "method_bias", "prediction", "checkup", "shake", "published", "joined"] satisfies AnalysisKind[])]);
export const isTest = ({ analysis }: Pick<DataAnalysisResult, "analysis">) => !NO_TEST.has(analysis);

const testsIn = (items: OutputItem[]) => items.filter((i): i is AnalysisItem => i.kind === "analysis" && isTest(i.result));
/** A newer version that the person named as one takes the place of the older file, also when it has another name. */
const isOf = (item: AnalysisItem, work: SavedSession) => {
  const from = item.made?.work;
  const isPlace = from?.source.type === "file" && work.source.type === "file" && samePlace(from.source.path, work.source.path) && (from.sheet ?? null) === (work.sheet ?? null);
  return isPlace || sameContents(contentsOf(item), work) || (item.result.fileName === work.fileName && item.result.sheet === work.sheet);
};
/** How many tests of these data, or of an earlier version of the file, are in the list. */
export const testsSeen = (items: OutputItem[], work: SavedSession) => testsIn(items).filter((i) => isOf(i, work)).length;
/** How many tests of another file with the same questions are there. */
export const testsNear = (items: OutputItem[], work: SavedSession) =>
  testsIn(items).filter((i) => i.made?.work.source.type === "file" && work.source.type === "file" && !isOf(i, work) && sameQuestions(i.made.work.columns, work.columns)).length;

type Under<Name extends string, T> = `${Name}.${string & keyof T}`;
/** The choices of an analysis that are held against the plan. A new one needs its name in the texts of the plan. */
export type Setting =
  | "method" | "completeRows" | "robust" | "byPlace" | "ranks" | "scheffe" | "paired" | "matters" | "event" | "categories" | "missingCodes" | "theories"
  | Under<"factoring", Omit<Factoring, "hideBelow">> | Under<"details", Details> | Under<"rating", Rating> | Under<"more", More> | Under<"further", Omit<Further, "others">>;

/** One way in which an analysis is not the one of the plan. */
export type Difference =
  | { what: "analysis"; planned: AnalysisKind; done: AnalysisKind }
  | { what: "columns"; added: string[]; gone: string[] }
  /** The same columns in other places, or another drawing of what leads to what. */
  | { what: "model" }
  | { what: "setting"; setting: Setting; planned: unknown; done: unknown }
  /** Without some people, or for one group alone. */
  | { what: "group"; name: string; text: string }
  | { what: "without"; count: number }
  | { what: "prepared"; changed: Changed[] }
  | { what: "answers"; planned: number | null; done: number };

type Session = Pick<SavedSession, "columns" | "preparation">;
const SCORE = /^S\d+/;
export const labelIn = ({ columns }: Session) => (key: string) => {
  const [, kind, place, rest] = /^([A-Z])(\d+)(.*)$/.exec(key) ?? [];
  return !place || kind === "S" ? key : `${kind}\t${columns[Number(place) - 1] ?? key}\t${rest}`;
};

/** The same axis has the same key as in the plan, also when it was made again or got other items. */
export function withAxesOf(plan: SavedSession, made: Made): Made {
  const planned = plan.preparation?.axes ?? [];
  const own = made.work.preparation?.axes ?? [];
  const itemsOf = ({ items }: Axis, of: Session) => items.map(labelIn(of));
  const isOne = (a: Axis, b: Axis) => {
    const [x, y] = [itemsOf(a, plan), itemsOf(b, made.work)];
    return a.name === b.name || x.filter((i) => y.includes(i)).length * 2 >= Math.max(x.length, y.length);
  };
  const keys = new Map<string, string>();
  const take = (axis: Axis, was: Axis | undefined) => was && keys.set(axis.key, was.key);
  for (const axis of own) take(axis, planned.find((a) => a.key === axis.key && isOne(a, axis)));
  for (const axis of own) if (!keys.has(axis.key)) take(axis, planned.find((a) => ![...keys.values()].includes(a.key) && isOne(a, axis)));
  own.forEach((axis, i) => keys.has(axis.key) || keys.set(axis.key, `S${1000 + i}`));
  if ([...keys].every(([is, was]) => is === was)) return made;
  const move = (key: string) => key.replace(SCORE, (score) => keys.get(score) ?? score);
  const { preparation = NO_PREPARATION } = made.work;
  return {
    ...made,
    request: withKeys(made.request, move),
    work: { ...made.work, preparation: { ...preparation, axes: own.map((a) => ({ ...a, key: move(a.key), items: a.items.map(move), reversed: a.reversed.map(move) })) } },
  };
}

/** Columns that have another name now: the person said so, or the only difference between the two files is the name in one place. */
export function columnsToday(columns: string[], item: AnalysisItem): string[] {
  const { columns: now } = item.made!.work;
  const said = (item.earlier ?? []).map((e) => e.names ?? {});
  const called = columns.map((name) => said.reduce((n, names) => names[n] || n, name));
  return called.length !== now.length ? called : called.map((name, i) => (now.includes(name) || called.includes(now[i]) ? name : now[i]));
}

/** What says the same as leaving it out is left out, because an older or newer version may do that. */
const isEmpty = (v: unknown) => v === null || v === undefined || v === false || v === "" || (Array.isArray(v) ? v.length === 0 : isObject(v) && Object.keys(v).length === 0);
const tidy = (v: unknown): unknown => (Array.isArray(v) ? v.map(tidy) : isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)] as const).filter(([, x]) => !isEmpty(x))) : v);
const textOf = (v: unknown) => (isEmpty(tidy(v)) ? "" : JSON.stringify(tidy(v), inOrder));
const sorted = (list: string[]) => [...list].sort();

/** The columns of a pair stand two by two, and which of the two comes first says whose answer it is. */
const twoByTwo = (list: string[]) => sorted(list.flatMap((v, i) => (i % 2 === 0 ? [JSON.stringify([v, list[i + 1] ?? null])] : [])));

/** Where the order of the columns is part of the question. */
const IN_ORDER: ReadonlySet<string> = new Set<AnalysisKind>(["repeated", "mixed_design", "growth", "trend_change", "blocks"]);

/** Two columns that change places in the same test: the groups of a table that is counted, and the two factors of a two-way analysis. */
function inNoOrder(request: Asked): Pick<Asked, "outcome" | "group" | "second"> {
  const { analysis, outcome, group, second } = request;
  const pair = (a: string | null | undefined, b: string | null | undefined) => (a && b && b < a ? ([b, a] as const) : ([a ?? null, b ?? null] as const));
  if (analysis === "association") {
    const [first, last] = pair(outcome, group);
    return { outcome: first, group: last, second };
  }
  if (analysis !== "factorial") return { outcome, group, second };
  const [first, last] = pair(group, second);
  return { outcome, group: first, second: last };
}

/** A model by what its axes hold, whatever the order in which they were drawn. Their names are no part of the calculation. */
function modelOf({ constructs, paths, moderations, errors, rests, released, ...rest }: Structure) {
  const holds = (at: number, above: number[] = []): string => {
    const { items, formative, parts, range } = constructs[at];
    const made = (parts ?? []).filter((p) => p !== at && !above.includes(p) && constructs[p]).map((p) => holds(p, [...above, at]));
    return JSON.stringify([sorted(items), formative, sorted(made), range ?? null]);
  };
  const axes = constructs.map((_, i) => holds(i));
  // Two axes with the same items can only be told apart by where they stand.
  const isPlain = new Set(axes).size === axes.length;
  const name = (at: number) => (isPlain ? axes[at] : `${at} ${axes[at]}`);
  const arrows = (all: number[][] | undefined) => sorted((all ?? []).map((ends) => JSON.stringify(ends.map(name))));
  return { ...rest, axes: sorted(constructs.map((_, i) => name(i))), paths: arrows(paths), moderations: arrows(moderations), errors: sorted((errors ?? []).map((pair) => JSON.stringify(sorted(pair)))), rests: sorted((rests ?? []).map((pair) => JSON.stringify(sorted(pair.map(name))))), released: sorted(released ?? []) };
}

/** A request in its parts, by the names of its columns, which hold in every version of the file. */
function partsOf(request: Asked, of: Session) {
  const label = labelIn(of);
  const used = new Set<string>();
  const { missingCodes, only, leaveOut, ...rest } = request;
  withKeys({ ...rest, missingCodes: [], token: "" }, (key) => (key && used.add(label(key)), key));
  const asked = withKeys({ ...rest, missingCodes, token: "" }, label);
  const { outcome, group, second } = inNoOrder(asked);
  const { variables, categories, model, structure, map, further, question, details, factoring, rating, more, theories } = asked;
  const under = (name: string, all: object | null | undefined, without: string[] = []) => Object.entries(all ?? {}).filter(([k]) => !without.includes(k)).map(([k, v]) => [`${name}.${k}` as Setting, v] as const);
  return {
    used, outcome, group: group ?? null, only: only && { ...only, column: label(only.column) }, leaveOut: leaveOut ?? [],
    places: textOf([
      outcome, group, second, request.analysis === "pair_links" ? twoByTwo(variables) : IN_ORDER.has(request.analysis) ? variables : sorted(variables), sorted(further?.others ?? []), model && { ...model, mediators: model.serial ? model.mediators : sorted(model.mediators), moderates: sorted(model.moderates ?? []) }, question,
      structure && modelOf(structure),
      map && { ...map, nodes: map.nodes.map((n) => [n.name, n.hidden]) },
    ]),
    settings: new Map<Setting, unknown>([
      // The form keeps the kind of correlation while other analyses are chosen, which do not use it.
      ["method", request.analysis === "correlation" ? asked.method : null],
      ...(["completeRows", "ranks", "scheffe", "paired", "matters", "event"] as const).map((k) => [k, asked[k]] as const),
      // One choice of the form, which stands for another way in each of them.
      ["robust", request.analysis !== "nested" && asked.robust], ["byPlace", request.analysis === "nested" && asked.robust],
      ["categories", sorted(categories)], ["missingCodes", sorted(asked.missingCodes.map((m) => `${m.column}${m.value}`))],
      ["theories", (theories ?? []).map(({ claims, tiedEqual }) => ({ claims, tiedEqual }))],
      // How the table looks is no decision about the numbers.
      ...under("factoring", factoring, ["hideBelow"]), ...under("details", details), ...under("rating", rating), ...under("more", more), ...under("further", further, ["others"]),
    ]),
  };
}
type Parts = ReturnType<typeof partsOf>;
/** The choices of a run that can differ while it is still about the same question. */
export const settingsOf = ({ request, work }: Made): Map<Setting, unknown> => new Map([...partsOf(request, work).settings].map(([k, v]) => [k, tidy(v) || null]));

const nameOf = (label: string, axes: Axis[]) => axes.find((a) => a.key === SCORE.exec(label)?.[0])?.name ?? label.split("\t")[1] ?? label;

/** Whether two analyses of one kind are about the same question: the same result by the same groups, and most of the other columns. */
function isNear(planned: Parts, done: Parts): boolean {
  if (planned.outcome !== done.outcome || (planned.group !== null && done.group !== null && planned.group !== done.group)) return false;
  const others = ({ used, outcome }: Parts) => [...used].filter((k) => k !== outcome);
  const [a, b] = [others(planned), others(done)];
  const both = a.filter((k) => b.includes(k)).length;
  return both > 0 ? both === a.length || both === b.length || both * 2 > Math.max(a.length, b.length) : a.length + b.length === 0;
}

/** In which ways a result is not the planned analysis; null when it is about something else. */
export function differencesOf(plan: LockedPlan, { request }: Pick<LockedPlan["analyses"][number], "request">, item: AnalysisItem): Difference[] | null {
  // A question about a result that is there is no analysis of a plan.
  if (!item.made || item.made.followUp) return null;
  const { data } = plan;
  const contents = { sha256: data.sha256, contents: data.contents ?? undefined };
  // Which numbers mean no answer is in the request already.
  const bare = (work: SavedSession): SavedSession => ({ ...work, choices: { ...NO_CHOICES, noAnswer: {} } });
  const work = bare({ ...item.made.work, ...contents, columns: columnsToday(plan.columns, item), preparation: plan.preparation });
  const made = withAxesOf(work, item.made);
  const [planned, done] = [partsOf(request, work), partsOf(made.request, made.work)];
  const isSame = [...planned.used].every((k) => done.used.has(k)) && planned.used.size === done.used.size;
  const other = request.analysis !== made.request.analysis;
  // Means of two columns are no plan for their correlation, and nothing in a test replaces a description.
  if (other && !(isTest(request) && isTest(made.request))) return null;
  if (other ? !isSame : !isNear(planned, done)) return null;

  const found: Difference[] = [];
  if (other) found.push({ what: "analysis", planned: request.analysis, done: made.request.analysis });
  const names = (from: Parts, not: Parts, { preparation }: Session) => [...new Set([...from.used].filter((k) => !not.used.has(k)).map((k) => nameOf(k, preparation?.axes ?? [])))];
  // This holds for a table of correlations too: the p of a pair is corrected for the number of pairs in the table.
  if (!isSame) found.push({ what: "columns", added: names(done, planned, made.work), gone: names(planned, done, work) });
  if (!other && isSame && planned.places !== done.places) found.push({ what: "model" });
  if (!other) {
    // Answers taken as an order, and a model that keeps everybody, draw no samples, so nothing about samples can differ there.
    const drawn = [request, made.request].every(({ details }) => !details?.ordered && !details?.everyone);
    for (const setting of new Set([...planned.settings.keys(), ...done.settings.keys()])) {
      const [was, is] = [planned.settings.get(setting), done.settings.get(setting)];
      if (!drawn && ["details.samples", "details.corrected", "details.seed"].includes(setting)) continue;
      // A column that is not there can have no numbers that mean no answer.
      if (textOf(was) !== textOf(is) && !(!isSame && ["missingCodes", "categories"].includes(setting))) found.push({ what: "setting", setting, planned: was, done: is });
    }
  }
  if (done.only && textOf(done.only) !== textOf(planned.only)) found.push({ what: "group", name: nameOf(done.only.column, []), text: done.only.text });
  // The rows of one group alone are said by its name.
  else if (!done.only && textOf(done.leaveOut) !== textOf(planned.leaveOut)) found.push({ what: "without", count: done.leaveOut.length });
  // Whoever said only after the plan how the answers were collected has changed nothing in it: the app asks for it at any time.
  const isNewAnswer = plan.preparation.design === undefined;
  // An axis under a name of the model's own is asked by its items, which are compared above.
  const changed = changedSince({ ...made, request: { ...request, token: "" }, work }, bare(made.work)).filter((c) => c.as === undefined && (c.what !== "design" || !isNewAnswer));
  if (changed.length > 0) found.push({ what: "prepared", changed });
  if (!sameContents(contents, contentsOf(item))) found.push({ what: "answers", planned: data.rows, done: item.result.rowsTotal });
  return found;
}

/**
 * What a result is beside the plans of the thesis. "planned": as it was approved, before any test of these data.
 * "late": as it was approved, when tests of these data were there already. "changed": something is not as approved.
 * "exploratory": a plan was there, and this is not in it. "outside": the same, for a kind of analysis that no plan of the
 * app can hold. "before": it was there before any plan. "unknown": a plan of an older version is only a note, so nobody
 * can tell. "broken": the text of a plan was changed outside the app, so what it says of this result proves nothing.
 */
export interface Standing {
  state: "planned" | "late" | "changed" | "exploratory" | "outside" | "before" | "unknown" | "broken";
  /** The plan that has it, and the place of the analysis there. */
  plan?: PlanRecord;
  place?: number;
  differences: Difference[];
  /** What it is now was approved in this later plan: another choice, or a change of the data. */
  approved?: PlanRecord;
  /** The plan of the hypotheses that was there, or came later. Without one, the thesis says nothing about plans. */
  study?: PlanRecord;
}

const TITLES: (string | null)[] = [assistantText.ar.plan.recordTitle, assistantText.en.plan.recordTitle];
/** Whether a plan was approved in an older version, which kept only a note that anyone can change. */
export const hasOldPlan = (plans: PlanRecord[], items: OutputItem[], chapter: Pick<Chapter, "hypotheses"> | null) =>
  items.some((i) => i.kind === "text" && TITLES.includes(i.title) && !plans.some((p) => p.note === i.id)) || (plans.length === 0 && (chapter?.hypotheses.some((h) => h.source) ?? false));

/** When this result was calculated for the first time, as far as the list knows. */
export const firstRun = (item: AnalysisItem) => Math.min(...[item, ...(item.earlier ?? [])].map((x) => Date.parse(x.result.ranAt)).filter((t) => !Number.isNaN(t)));

/** When the present numbers were calculated. */
const lastRun = ({ result }: AnalysisItem) => Date.parse(result.ranAt) || 0;
const hasTest = ({ analyses }: LockedPlan) => analyses.some((a) => isTest(a.request));
/** Whether a plan says how the hypotheses of the thesis are tested. A change, and one question to the assistant, do not. */
export const isOfStudy = (plan: LockedPlan) => plan.from !== "change" && plan.hypotheses.length > 0 && hasTest(plan);
/** Whether it is one question to the assistant. In a thesis with a plan of its hypotheses, no result is held against it. */
export const isQuestion = (plan: LockedPlan) => plan.from !== "change" && !isOfStudy(plan) && hasTest(plan);
/** Whether another plan of the same data has the hypotheses, so that this one is only a question. */
export const isBesideStudy = (plan: LockedPlan, plans: PlanRecord[]) => isQuestion(plan) && plans.map(readPlan).some((p) => !!p && isOfStudy(p) && p.data.sample === plan.data.sample);

/** Whether a change found this result in the list. It approved the new numbers, and did not choose the test. */
const isAgain = (plan: LockedPlan, item: AnalysisItem) => plan.from === "change" && firstRun(item) < Date.parse(plan.at);

/** `broken`: the ids of the plans whose text does not fit its fingerprint any more. */
export function standingOf(item: OutputItem, plans: PlanRecord[], old: boolean, broken: ReadonlySet<string> = new Set()): Standing | null {
  const intact = plans.filter((p) => !broken.has(p.id));
  const all = compared(item, plans, old);
  if (intact.length === plans.length) return all;
  // A plan that is as it was locked, and has exactly this, keeps its word. What the changed one was before, nobody can tell: whether it was
  // the plan of the hypotheses, had this analysis, or was nearer to it than another. So everything else rests on it too.
  const kept = compared(item, intact, old);
  if (kept?.study && (kept.state === "planned" || kept.state === "late")) return kept;
  if (item.kind !== "analysis" || !isTest(item.result) || !item.made) return null;
  const own = all?.plan ? { plan: all.plan, place: all.place } : {};
  return { state: "broken", ...own, differences: [], ...(all?.study && { study: all.study }) };
}

/** The same, when the text of every plan is what was locked. */
function compared(item: OutputItem, plans: PlanRecord[], old: boolean): Standing | null {
  if (item.kind !== "analysis" || !isTest(item.result) || !item.made) return null;
  const isSample = item.made.work.source.type === "sample";
  const [first, last] = [firstRun(item), lastRun(item)];
  const known = plans
    .flatMap((record) => {
      const plan = readPlan(record);
      // A plan for the made-up answers of the app says nothing about real ones.
      return plan && plan.data.sample === isSample ? [{ record, plan, at: Date.parse(plan.at) }] : [];
    })
    .sort((a, b) => a.at - b.at);
  const ofStudy = known.filter((p) => isOfStudy(p.plan));
  // Beside a plan of the hypotheses, one question to the assistant is no plan of the thesis.
  const all = ofStudy.length > 0 ? known.filter((p) => !isQuestion(p.plan)) : known;
  // A change says what is done with results that are there. It is no plan that a test could be missing from.
  const full = all.filter((p) => p.plan.from !== "change" && hasTest(p.plan));
  if (full.length === 0 && !old) return null;
  const study = (ofStudy.filter((p) => p.at <= first).at(-1) ?? ofStudy[0])?.record;

  // The first numbers say whether a test was planned. Numbers that came later can still be those of a later plan.
  const found = all.filter((p) => p.at <= last).flatMap(({ record, plan, at }) =>
    plan.analyses.flatMap(({ request, again = false }, place) => {
      const differences = differencesOf(plan, { request }, item);
      return differences ? [{ record, place, differences, again: again || isAgain(plan, item), at, isStudy: isOfStudy(plan), isAhead: at <= first, isFirm: at <= first && plan.seen === 0 }] : [];
    }),
  );
  type Found = (typeof found)[number];
  const exact = (list: Found[]) => list.find((f) => f.differences.length === 0);
  const nearest = (list: Found[]) => list.reduce<Found | undefined>((best, f) => (best && best.differences.length <= f.differences.length ? best : f), undefined);
  const is = (state: Standing["state"], of?: Found): Standing => {
    // Whoever approved a change of the data approved these numbers, and did not choose the test.
    const approved = state === "planned" || state === "late" ? undefined : exact(found.filter((f) => f.at > (of?.at ?? (f.again ? 0 : Infinity))).reverse())?.record;
    return { state, ...(of && { plan: of.record, place: of.place }), differences: of?.differences ?? [], ...(approved && { approved }), ...(study && { study }) };
  };

  const chosen = found.filter((f) => !f.again);
  const planned = exact(chosen.filter((f) => f.isFirm && f.isStudy)) ?? exact(chosen.filter((f) => f.isFirm));
  if (planned) return is("planned", planned);
  // The plan of the hypotheses counts before a change that was asked for later.
  for (const list of [chosen.filter((f) => f.isStudy), chosen.filter((f) => !f.isStudy)]) {
    const base = nearest(list.filter((f) => f.isFirm));
    if (base) return is("changed", base);
    const late = exact(list);
    if (late) return is("late", late);
    const near = nearest(list.filter((f) => f.isAhead));
    if (near) return is("changed", near);
  }
  if (old) return is("unknown");
  const before = (ofStudy.length > 0 ? ofStudy : full).filter((p) => p.at <= first);
  if (before.length === 0) return is("before");
  return is(before.some((p) => couldHold(p.plan, item.result.analysis)) ? "exploratory" : "outside");
}

/** The columns of a planned analysis by their names, each kind of them together. An axis is one of them, and not its items. */
export function namesIn(plan: LockedPlan, request: Asked): Record<"outcome" | "group" | "second" | "variables" | "mediators" | "moderator", string[]> {
  const axes = plan.preparation.axes;
  const names = (keys: (string | null | undefined)[]) => keys.filter((k): k is string => !!k).map((k) => nameOf(labelIn(plan)(k), axes));
  const { outcome, group, second, variables, model, structure, map } = request;
  return {
    outcome: names([outcome]),
    group: names([group, model?.focal]),
    second: names([second]),
    variables: [...names(variables), ...(structure?.constructs.map((c) => c.name) ?? []), ...(map?.nodes.map((n) => (n.hidden ? n.name : names([n.name])[0])) ?? [])],
    mediators: names(model?.mediators ?? []),
    moderator: names([model?.moderator]),
  };
}

/** A result of a planned analysis; without a state for one that is not held against the plan, or where a changed plan leaves that open. */
export interface PlannedResult {
  item: AnalysisItem;
  state: "planned" | "late" | "changed" | null;
  differences: Difference[];
}
/** The results of each analysis of a plan, by its place. One that differs stands where `standing` found it, so it is named once and not under every plan. */
export function resultsOf(record: PlanRecord, items: OutputItem[], standing: (item: OutputItem) => Standing | null, isBroken = false): PlannedResult[][] {
  const plan = readPlan(record);
  if (!plan) return [];
  const all: PlannedResult[][] = plan.analyses.map(() => []);
  const at = Date.parse(plan.at);
  for (const item of items) {
    if (item.kind !== "analysis" || !item.made || (item.made.work.source.type === "sample") !== plan.data.sample || lastRun(item) < at) continue;
    const found = plan.analyses.flatMap(({ request, again = false }, place) => {
      const differences = differencesOf(plan, { request }, item);
      return differences ? [{ place, differences, again: again || isAgain(plan, item) }] : [];
    });
    const exact = found.filter((f) => f.differences.length === 0);
    if (!isTest(item.result)) {
      for (const { place } of exact.length > 0 ? exact : found.slice(0, 1)) all[place].push({ item, state: null, differences: [] });
      continue;
    }
    const is = standing(item);
    const isOpen = isBroken || is?.state === "broken";
    for (const { place, again } of exact) all[place].push({ item, state: isOpen || again || (isQuestion(plan) && is?.study) ? null : plan.seen > 0 || firstRun(item) < at ? "late" : "planned", differences: [] });
    if (exact.length === 0 && is?.plan === record && is.place !== undefined) all[is.place].push({ item, state: isOpen ? null : "changed", differences: is.differences });
  }
  return all;
}
