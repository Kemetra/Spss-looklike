import { api } from "../api/client";
import type { AiChanges, AiTask } from "../types/ai";
import type { AnalysisKind, DataColumn, DatasetSummary, Exclusion, Preparation } from "../types/dataAnalysis";
import { isSameData, orderOfSample, type Choices, type Made, type SavedSession } from "./analysisChoices";
import { analysesForAi, byHandForAi, columnsForAi, isToldByParts } from "./assistantPlan";
import type { Chapter, Hypothesis } from "./chapter";
import { chosenWords, followWords } from "./followWords";
import { titleOfResult } from "./outputExport";
import type { OutputItem } from "./outputs";
import { groupable, isJoin, joinOf, nameOfJoin, withMend } from "./mends";
import { itemColumns, plainText } from "./questionnaire";
import { isStep, type Step } from "./repeat";
import { NO_ANSWERS, answered, codedOf, fitStep, isReady, keysOf, newStep, questionsOf, sameChoices, sameKeys, type MapAnswers, type MapQuestions } from "./thesisMap";

/** From a request to a list of changes, and from the list to what it does. Nothing here changes the open data or the chapter. */

export type MapChange = { id: string } & (
  | {
      type: "leave_out";
      /** A column of the file itself. */
      column: string;
      answers: string[];
      below: number | null;
      above: number | null;
      /** Answers that the request names and the column does not have. */
      unknown: string[];
    }
  | { type: "bring_back"; column: string }
  /** Answers of one column that count as one from now on; `to` is what they are called then. */
  | { type: "join"; column: string; texts: string[]; to: string; unknown: string[] }
  /** `turn`: whether an added item runs against the others; null until the person says so. */
  | { type: "scale"; key: string; turn: Record<string, boolean | null>; remove: string[] }
  /** A new question, or an analysis for a hypothesis of the chapter. `instead`: the description in the chapter that it takes the place of. `describes`: it stands before the hypotheses, because the plan names it. */
  | { type: "test"; hypothesis: string | null; text: string; choices: Choices; reason: string; instead?: string; describes?: true }
);
export type ChangeOf<T extends MapChange["type"]> = Extract<MapChange, { type: T }>;
export const isChange = <T extends MapChange["type"]>(type: T) => (c: MapChange): c is ChangeOf<T> => c.type === type;

/** Analyses that describe the data and test no hypothesis. */
const DESCRIBES: readonly string[] = ["descriptives", "item_table", "reliability", "steadiness", "find_factors"];
export const describes = (change: Pick<ChangeOf<"test">, "choices" | "describes">) => change.describes === true || DESCRIBES.includes(change.choices.kind);
/** Checks of how far the items of an axis go together. They name the items, not the axis. */
export const isAgreement = ({ kind }: Pick<Choices, "kind">) => kind === "reliability" || kind === "steadiness";

/** The column of the file behind a column, because people are left out by what they answered. */
export function fileColumnOf(data: DatasetSummary, key: string): DataColumn | null {
  const column = data.columns.find((c) => c.key === key);
  if (!column) return null;
  if (!column.origin) return column;
  return "from" in column.origin && typeof column.origin.from === "string" ? fileColumnOf(data, column.origin.from) : null;
}

/** The answers of a column that a request means. "First year" is said for "First year students" too, when nothing else fits. */
export function answersMeant(column: DataColumn, said: string[]): { answers: string[]; unknown: string[] } {
  const known = column.answers.map((a) => a.text);
  const answers = new Set<string>();
  const unknown: string[] = [];
  for (const words of said) {
    const wanted = plainText(words);
    const same = known.filter((k) => plainText(k) === wanted);
    const near = same.length > 0 ? same : known.filter((k) => plainText(k).length > 0 && (plainText(k).includes(wanted) || wanted.includes(plainText(k))));
    // Two answers that could be meant are the person's to choose between.
    if (near.length === 1) answers.add(near[0]!);
    else unknown.push(words);
  }
  return { answers: known.filter((k) => answers.has(k)), unknown };
}

/** The answers that a request puts together. All ways of writing one answer are meant by its word. */
function textsMeant(column: DataColumn, said: string[]): { texts: string[]; unknown: string[] } {
  const ways = said.map((words) => {
    const same = column.answers.filter((a) => plainText(a.text) === plainText(words)).map((a) => a.text);
    return { words, texts: same.length > 0 ? same : answersMeant(column, [words]).answers };
  });
  const texts = new Set(ways.flatMap((w) => w.texts));
  return { texts: column.answers.map((a) => a.text).filter((t) => texts.has(t)), unknown: ways.filter((w) => w.texts.length === 0).map((w) => w.words) };
}
/** What the answers are called then: the name in the request, as the column writes it when it is one of its answers. */
function calledFor(column: DataColumn, texts: string[], name: string, locale: "ar" | "en"): string {
  const own = texts.includes(name) ? name : nameOfJoin(column, texts.filter((t) => plainText(t) === plainText(name)), locale);
  return own || name || nameOfJoin(column, texts, locale);
}

/** The axes that are a mean of items. A total is made of other axes and follows them. */
export const scalesOf = ({ axes }: Preparation) => axes.filter((a) => !a.items.some((k) => axes.some((o) => o.key === k)));

const id = () => crypto.randomUUID();
/** What the reply asks for, as changes that fit this study. Those that do not are counted. */
export function changesOfReply(
  reply: AiChanges,
  data: DatasetSummary,
  preparation: Preparation,
  hypotheses: Hypothesis[],
  sentence: (choices: Choices) => string,
  locale: "ar" | "en",
): { changes: MapChange[]; dropped: number } {
  let { dropped } = reply;
  const changes: MapChange[] = [];
  const keep = (change: MapChange | null) => {
    if (change) changes.push(change);
    else dropped += 1;
  };
  for (const { column: key, answers, below, above } of reply.leaveOut) {
    const column = fileColumnOf(data, key);
    keep(column && { id: id(), type: "leave_out", column: column.key, below: column.kind === "numeric" ? below : null, above: column.kind === "numeric" ? above : null, ...answersMeant(column, answers) });
  }
  for (const key of reply.bringBack) {
    const column = fileColumnOf(data, key)?.key;
    keep(preparation.excluded?.some((e) => e.type !== "rows" && e.column === column) ? { id: id(), type: "bring_back", column: column! } : null);
  }
  const open = groupable(data, preparation);
  for (const { column: key, answers, name } of reply.join) {
    const column = open.find((c) => c.key === fileColumnOf(data, key)?.key);
    const found = column && textsMeant(column, answers);
    // An answer is in one group only.
    const twice = changes.some((c) => c.type === "join" && c.column === column?.key && c.texts.some((t) => found?.texts.includes(t)));
    keep(column && found && !twice ? { id: id(), type: "join", column: column.key, ...found, to: calledFor(column, found.texts, name, locale) } : null);
  }
  const items = itemColumns(data).map((c) => c.key);
  for (const { key, add, remove } of reply.scales) {
    const axis = scalesOf(preparation).find((a) => a.key === key);
    const as = (k: string) => (axis?.items.includes(k) ? k : (codedOf(data, k) ?? k));
    const added = add.map(as).filter((k) => items.includes(k) && !axis?.items.includes(k));
    const gone = remove.map(as).filter((k) => axis?.items.includes(k));
    // A mean of one item is no scale, and one axis has one change.
    const fits = axis && !changes.some((c) => c.type === "scale" && c.key === key) && added.length + gone.length > 0 && axis.items.length + added.length - gone.length >= 2;
    keep(fits ? { id: id(), type: "scale", key, turn: Object.fromEntries(added.map((k) => [k, null])), remove: gone } : null);
  }
  for (const step of reply.steps) {
    const choices = fitStep(data, step);
    const about = hypotheses[step.hypothesis - 1] ?? null;
    keep(choices && { id: id(), type: "test", hypothesis: about?.id ?? null, text: about?.text ?? sentence(choices), choices, reason: step.reason });
  }
  return { changes, dropped };
}

const columnOf = (data: DatasetSummary, key: string) => data.columns.find((c) => c.key === key);
/** Whether answers can be put together as the change says. */
export function joins(change: ChangeOf<"join">, data: DatasetSummary): boolean {
  return isJoin(columnOf(data, change.column), change);
}

/** The preparation after the changes. The same object when they change nothing in the data. */
export function preparationAfter(before: Preparation, changes: MapChange[], data: DatasetSummary): Preparation {
  const groups = changes.filter(isChange("join")).filter((c) => joins(c, data));
  const base = groups.reduce((p, c) => withMend(p, joinOf(columnOf(data, c.column)!, c.texts, c.to.trim())), before);
  const back = new Set(changes.filter(isChange("bring_back")).map((c) => c.column));
  const scales = new Map(changes.filter(isChange("scale")).map((c) => [c.key, c]));
  const kept = (base.excluded ?? []).filter((e) => e.type === "rows" || !back.has(e.column));
  const known = new Set(kept.map((e) => JSON.stringify(e)));
  const out = changes.filter(isChange("leave_out")).flatMap(({ column, answers, below, above }): Exclusion[] => [
    ...answers.map((text) => ({ type: "answer" as const, column, text })),
    ...(below !== null || above !== null ? [{ type: "range" as const, column, ...(below !== null && { below }), ...(above !== null && { above }) }] : []),
  ]);
  const more = out.filter((e) => !known.has(JSON.stringify(e)));
  if (more.length === 0 && kept.length === (base.excluded?.length ?? 0) && scales.size === 0) return base;
  return {
    ...base,
    excluded: [...kept, ...more],
    axes: base.axes.map((axis) => {
      const change = scales.get(axis.key);
      if (!change) return axis;
      const items = [...axis.items.filter((k) => !change.remove.includes(k)), ...Object.keys(change.turn)];
      return { ...axis, items, reversed: [...axis.reversed.filter((k) => items.includes(k)), ...Object.keys(change.turn).filter((k) => change.turn[k] === true)] };
    }),
  };
}

/** A result of the made-up answers in another order than they stand in now keeps its own. */
const isInOrder = ({ source, reading }: SavedSession, data: DatasetSummary) => orderOfSample({ source, reading }) === orderOfSample({ source, reading: data.reading });

/** The results of the chapter that were made from the open data, each once. `open`: the working copy of the file, because each has a preparation of its own. */
export function linkedSteps(chapter: Chapter, items: OutputItem[], data: DatasetSummary, open: string | null): Step[] {
  const ids = new Set([...chapter.before, ...chapter.hypotheses.flatMap((h) => h.results)].map((l) => l.itemId));
  return items.filter(isStep).filter(({ id, made }) => ids.has(id) && isSameData(made.work, data) && isInOrder(made.work, data) && (!open || !made.entry || made.entry.id === open));
}

/** An axis with every total that it is a part of. */
function withTotals(axes: Preparation["axes"], keys: string[]): string[] {
  const all = new Set(keys);
  for (const a of axes) if (a.items.some((k) => all.has(k))) all.add(a.key);
  return [...all];
}
const namesOne = ({ request }: Made, keys: string[]) => {
  const said = JSON.stringify(request);
  // "V2=1" is one of the groups of a column.
  return keys.some((k) => said.includes(`"${k}"`) || said.includes(`"${k}=`));
};

/**
 * New analyses with the same answers as before: an answer is known by its number, and joined answers give the others new
 * numbers. Null when nothing was joined or came apart in between.
 */
export function followAnswers(changes: MapChange[], was: Pick<Effect, "data" | "preparation">, now: Pick<Effect, "data" | "preparation">): MapChange[] | null {
  const [before, after] = [was.preparation.mends ?? [], now.preparation.mends ?? []];
  if (JSON.stringify(before) === JSON.stringify(after) || !changes.some(isChange("test"))) return null;
  return changes.map((c) => (c.type === "test" ? { ...c, choices: followWords(c.choices, chosenWords(c.choices, was.data), now.data, before, after) } : c));
}

/** The results that the changes make old. A result that another analysis takes the place of stays as it is. */
export function againFor(chapter: Chapter, items: OutputItem[], data: DatasetSummary, base: Preparation, changes: MapChange[], open: string | null): Step[] {
  const replaced = new Set(changes.filter(isChange("test")).map((c) => c.hypothesis));
  const still = { ...chapter, hypotheses: chapter.hypotheses.filter((h) => !replaced.has(h.id)) };
  const steps = linkedSteps(still, items, data, open);
  const joined = changes.filter(isChange("join")).filter((c) => joins(c, data)).map((c) => c.column);
  if (changes.some((c) => c.type === "leave_out" || c.type === "bring_back")) return steps;
  const keys = withTotals(base.axes, [...changes.filter(isChange("scale")).map((c) => c.key), ...joined]);
  return steps.filter((s) => namesOne(s.made, keys));
}

function renewedFor(chapter: Chapter, items: OutputItem[], data: DatasetSummary, next: DatasetSummary, changes: MapChange[], open: string | null): ChangeOf<"test">[] {
  const checks = linkedSteps({ ...chapter, hypotheses: [] }, items, data, open).filter((s) => isAgreement(s.made.work.choices));
  return changes.filter(isChange("scale")).flatMap(({ key }) => {
    const [was, is] = [data, next].map((d) => columnOf(d, key)?.origin);
    if (was?.type !== "score" || is?.type !== "score" || sameKeys(was.items, is.items)) return [];
    const { items: chosen } = is;
    return checks
      .filter((s) => sameKeys(s.made.work.choices.chosen, was.items))
      .map((s) => ({ id: `renewed-${s.id}`, type: "test" as const, hypothesis: null, text: "", reason: "", choices: { ...s.made.work.choices, chosen }, instead: s.id }));
  });
}

export interface Effect {
  preparation: Preparation;
  /** The columns as they would be. */
  data: DatasetSummary;
  people: { before: number; after: number };
  /** How many people each change leaves out, by its id. Somebody can be in two of them. */
  out: Record<string, number>;
  /** How many people have an answer that others were joined to, by the id of the change. */
  joined: Record<string, number>;
  /** Columns of groups that lose or gain a group. */
  groups: { name: string; before: number; after: number }[];
  again: Step[];
  /** Checks of an axis whose items change: made for its new items, in the place of the old ones. */
  renewed: ChangeOf<"test">[];
  /** Results of the chapter that a change in the data does not reach: of another file or copy, or kept without their choices. */
  left: number;
}

/** What the changes would do. `look` says what the data would be, and changes nothing. */
export async function effectOf(chapter: Chapter, items: OutputItem[], data: DatasetSummary, base: Preparation, changes: MapChange[], open: string | null, look = (p: Preparation) => api.tryPreparation(data.token, p)): Promise<Effect> {
  const preparation = preparationAfter(base, changes, data);
  const next = preparation === base ? data : await look(preparation);
  const renewed = preparation === base ? [] : renewedFor(chapter, items, data, next, changes, open);
  const again = preparation === base ? [] : againFor(chapter, items, data, base, changes, open).filter((s) => !renewed.some((r) => r.instead === s.id));
  const nameOf = (key: string) => data.columns.find((c) => c.key === key)?.name;
  const out = Object.fromEntries(
    changes.filter(isChange("leave_out")).map((c) => {
      const said = [...c.answers.map((text) => `${text}|`), ...(c.below === null ? [] : [`${c.below}|below`]), ...(c.above === null ? [] : [`${c.above}|above`])];
      const rules = (next.excluded?.answers ?? []).filter((a) => a.column === nameOf(c.column) && said.includes(`${a.text}|${a.side ?? ""}`));
      return [c.id, rules.reduce((n, a) => n + a.count, 0)];
    }),
  );
  const joined = Object.fromEntries(
    changes.filter(isChange("join")).filter((c) => joins(c, data)).map((c) => [c.id, columnOf(next, c.column)?.answers.find((a) => a.text === c.to.trim())?.count ?? 0]),
  );
  const tests = changes.filter(isChange("test")).map((c) => c.choices.group);
  const keys = [...new Set([...again.flatMap(({ made: { request } }) => [request.group ?? "", request.second ?? ""]), ...tests])].filter(Boolean);
  const groups = keys.flatMap((key) => {
    const [was, is] = [data, next].map((d) => d.columns.find((c) => c.key === key));
    return was && is && was.answers.length > 0 && was.answers.length !== is.answers.length ? [{ name: was.name, before: was.answers.length, after: is.answers.length }] : [];
  });
  const own = new Set(linkedSteps(chapter, items, data, open).map((s) => s.id));
  const linked = new Set([...chapter.before, ...chapter.hypotheses.flatMap((h) => h.results)].map((l) => l.itemId));
  const left = preparation === base ? 0 : items.filter((i) => i.kind === "analysis" && linked.has(i.id) && !own.has(i.id)).length;
  return { preparation, data: next, people: { before: data.rows, after: next.rows }, out, joined, groups, again, renewed, left };
}

/** Whether the person saw a result of these data already, or of an earlier version of the file. */
export const hasSeen = (chapter: Chapter, items: OutputItem[], data: DatasetSummary) =>
  linkedSteps(chapter, items, data, null).length > 0 || items.some((i) => i.kind === "analysis" && (i.result.fileSha256 === data.sha256 || i.result.fileName === data.fileName));

/** The chapter and the results as they were before the last change. */
export function beforeLast(chapter: Chapter, items: OutputItem[]): { chapter: Chapter; items: OutputItem[] } | null {
  const last = chapter.changes?.at(-1);
  if (!last) return null;
  return {
    chapter: { ...chapter, hypotheses: chapter.hypotheses.filter((h) => !last.added.includes(h.id)).map((h) => ({ ...h, results: last.replaced.find((r) => r.hypothesis === h.id)?.results ?? h.results })) },
    items: items.map((i) => {
      const was = i.kind === "analysis" && last.again.includes(i.id) ? i.earlier?.find((e) => e.replacedAt >= last.at) : undefined;
      return was && i.kind === "analysis" ? { ...i, result: was.result, made: was.made } : i;
    }),
  };
}

/** What the person said before about the columns of this file, so that nothing is asked twice. That two groups are different people says nothing about other groups, so it is asked again. */
export function knownAnswers(steps: Step[]): MapAnswers {
  const all = steps.map((s) => s.made.work.choices);
  return {
    ...NO_ANSWERS,
    roles: Object.assign({}, ...all.map((c) => c.roles)),
    noAnswer: Object.assign({}, ...all.map((c) => c.noAnswer)),
  };
}

/** The questions about the new analyses that only the person can answer. */
export function questionsAbout(data: DatasetSummary, changes: MapChange[], answers: MapAnswers): MapQuestions {
  const steps = changes.filter(isChange("test")).map((c) => newStep(c.choices));
  return questionsOf({ data, axes: [], rows: [{ id: "", text: "", kind: "research", section: "", lacks: "", steps }] }, answers);
}
/** Whether a change says everything that it needs. `after`: the columns as they would be, for new analyses. */
export function isWhole(change: MapChange, data: DatasetSummary, answers: MapAnswers, after = data): boolean {
  if (change.type === "join") return joins(change, data);
  if (change.type === "leave_out") return change.answers.length > 0 || change.below !== null || change.above !== null;
  if (change.type === "scale") return change.remove.length + Object.keys(change.turn).length > 0 && Object.values(change.turn).every((t) => t !== null);
  if (change.type === "test") return (change.text.trim() !== "" || describes(change)) && isReady(after, newStep(change.choices), answers);
  return true;
}
export const choicesOf = (change: ChangeOf<"test">, answers: MapAnswers): Choices => answered(change.choices, answers);

/** Whether the study has this very analysis already. */
export const isThere = (steps: Step[], choices: Choices) => steps.some((s) => sameChoices(s.made.work.choices, choices));

/** The open data by one name: another working copy or another file has other columns under the same keys. */
export const fileKey = (data: DatasetSummary | null, entry: string | null): string | null => (data ? `${data.sha256}|${data.sheet}|${entry}` : null);

/** What the study is made of, for a service. No result and no answer of a participant. */
export function studyForAi(chapter: Chapter, items: OutputItem[], data: DatasetSummary, preparation: Preparation, kinds: Record<AnalysisKind, readonly [string, string]>, language: "ar" | "en") {
  const nameOf = (key: string) => data.columns.find((c) => c.key === key)?.name ?? key;
  const said = (itemId: string) => {
    const item = items.find((i) => i.id === itemId);
    if (!item || !isStep(item)) return [];
    const { choices } = item.made.work;
    if (!isToldByParts(choices)) {
      const { shake } = item.result;
      // Which group or which people it is about would be an answer of the participants, and stays here.
      return [titleOfResult({ ...item.result, only: undefined, leftOut: undefined, ...(shake && { shake: { ...shake, focal: shake.base === "correlation" || shake.base === "mediation" ? shake.focal : shake.focal.slice(0, 1) } }) }, language)];
    }
    return [`${kinds[choices.kind]?.[0] ?? choices.kind}: ${keysOf(choices).map(nameOf).join(language === "ar" ? "، " : ", ")}`];
  };
  return {
    language,
    hypotheses: chapter.hypotheses.map((h) => ({ text: h.text, analyses: h.results.flatMap((l) => said(l.itemId)) })),
    scales: scalesOf(preparation).map(({ key, name, items: keys }) => ({ key, name, items: keys })),
    left_out: [...new Set((preparation.excluded ?? []).flatMap((e) => (e.type === "rows" ? [] : [e.column])))],
    columns: columnsForAi(data),
    analyses: analysesForAi(data, kinds),
    by_hand: byHandForAi(kinds),
  };
}
type StudyForAi = ReturnType<typeof studyForAi>;
/** What a service gets to read for one request. */
export const changeTask = (request: string, study: StudyForAi): AiTask => ({ task: "change", request: request.trim(), ...study });
/** The same for the comments of a supervisor, with the words that each marks in the thesis. */
export const commentsTask = (comments: { text: string; quote: string }[], study: StudyForAi): AiTask => ({
  task: "comments",
  comments: comments.map(({ text, quote }) => ({ text: text.trim(), ...(quote.trim() && { marked: quote.trim() }) })),
  ...study,
});
