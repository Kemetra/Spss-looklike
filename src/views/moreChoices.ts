import type { AnalysisKind, DataColumn, More } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";

/** The choices of the analyses in `more.rs`, each described by what its form asks for. */
export const MORE_KINDS = ["mixed_design", "blocks", "partial", "known_number", "many_choices", "steadiness", "test_items", "preferences", "answer_map", "trend_change", "clusters"] as const satisfies readonly AnalysisKind[];
export type MoreKind = (typeof MORE_KINDS)[number];
export const isMore = (kind: AnalysisKind): kind is MoreKind => MORE_KINDS.some((k) => k === kind);

/** Mirrors the limits in `more.rs`. */
export const MAX_STEPS = 5;
/** The most different answers of a column of ticks. */
const MAX_TICK_ANSWERS = 20;

type Wanted = (c: DataColumn) => boolean;
interface Form {
  /** The one column in question. */
  outcome?: Wanted;
  group?: { wanted: Wanted; optional?: boolean };
  /** The list of columns, and how many it needs and takes. */
  list?: { wanted: Wanted; least: number; most: number };
  /** A second list, of which one is needed. */
  others?: { wanted: Wanted; most: number };
  /** A number that the person writes. */
  number?: boolean;
  /** Columns that can be amounts or codes of categories, so the person says which. */
  asked?: "list" | "others";
}

const amount: Wanted = (c) => c.kind === "numeric";
const factor: Wanted = (c) => c.kind === "numeric" || c.distinct <= 20;
const groups = (most: number): Wanted => (c) => c.distinct >= 2 && c.distinct <= most;
const answered: Wanted = (c) => c.answers.length > 0 && c.distinct <= MAX_TICK_ANSWERS;

/** Places such as 1 to 5, one for each option. */
const place: Wanted = (c) => c.kind === "numeric" && c.distinct <= 12;
const pair: Wanted = (c) => c.answers.length >= 2 && c.distinct <= 4;
const several: Wanted = (c) => c.answers.length > 0 && c.distinct >= 3 && c.distinct <= MAX_TICK_ANSWERS;
const periods: Form = { outcome: (c) => amount(c) && c.distinct > 2, group: { wanted: (c) => amount(c) && c.distinct >= 6, optional: true }, number: true };

/** The forms of an analysis; the first is the usual one. */
export const TASKS: Partial<Record<MoreKind, readonly string[]>> = {
  steadiness: ["once", "twice"],
  known_number: ["mean", "share"],
  many_choices: ["ticks", "list"],
  test_items: ["wrong", "left_out"],
  preferences: ["rank", "rank_last", "pairs"],
  trend_change: ["none", "quarters", "months"],
};

const FORMS: Record<MoreKind, Form | Record<string, Form>> = {
  mixed_design: { group: { wanted: groups(10) }, list: { wanted: amount, least: 2, most: 10 } },
  blocks: { outcome: amount, list: { wanted: factor, least: 2, most: 30 }, asked: "list" },
  partial: { list: { wanted: amount, least: 2, most: 20 }, others: { wanted: factor, most: 20 }, asked: "others" },
  known_number: {
    mean: { list: { wanted: amount, least: 1, most: 60 }, number: true },
    share: { outcome: answered, number: true },
  },
  many_choices: {
    ticks: { list: { wanted: answered, least: 2, most: 40 }, group: { wanted: groups(20), optional: true } },
    list: { outcome: (c) => c.kind === "text", group: { wanted: groups(20), optional: true } },
  },
  steadiness: {
    once: { list: { wanted: (c) => amount(c) && !c.key.startsWith("S"), least: 2, most: 60 } },
    twice: { list: { wanted: amount, least: 2, most: 2 } },
  },
  test_items: Object.fromEntries(["wrong", "left_out"].map((t) => [t, { list: { wanted: answered, least: 2, most: 150 } }])),
  preferences: {
    rank: { list: { wanted: place, least: 2, most: 12 } },
    rank_last: { list: { wanted: place, least: 2, most: 12 } },
    pairs: { list: { wanted: pair, least: 1, most: 66 } },
  },
  answer_map: { outcome: several, group: { wanted: several } },
  trend_change: { none: periods, quarters: periods, months: periods },
  clusters: { list: { wanted: (c) => amount(c) && c.distinct > 1, least: 2, most: 30 } },
};

export const taskOf = (kind: MoreKind, task: string) => {
  const known = TASKS[kind];
  return known ? (known.find((t) => t === task) ?? known[0]) : "";
};

const formOf = (kind: MoreKind, task: string): Form => {
  const form = FORMS[kind];
  return task ? (form as Record<string, Form>)[task] : (form as Form);
};

/** The step of each factor: the one chosen, or the first. */
export const stepOf = (steps: Choices["steps"], key: string) => {
  const step = Number(steps[key] ?? 1);
  return Number.isInteger(step) && step >= 1 && step <= MAX_STEPS ? step : 1;
};

type Answers = DataColumn["answers"];
/** The right answer of an item: the one chosen, or 1 where an item was marked with 0 and 1 already. */
export function rightOf(right: Choices["right"], key: string, answers: Answers): string {
  if (answers.some((a) => String(a.value) === right[key])) return right[key];
  const marked = answers.length > 0 && answers.every((a) => a.value === 0 || a.value === 1) && answers.every((a) => a.text === String(a.value));
  return marked && right[key] === undefined ? "1" : "";
}

/** An answer key such as "b a d c", in the order of the items; null when it does not fit them. */
export function readKey(typed: string, items: { key: string; answers: Answers }[]): Record<string, string> | null {
  const plain = (s: string) => s.trim().toLocaleLowerCase();
  const words = typed.split(/[\s,،;؛]+/).filter(Boolean).map(plain);
  if (words.length !== items.length) return null;
  const found = items.map(({ key, answers }, i) => [key, answers.find((a) => plain(a.text) === words[i]) ?? answers.find((a) => String(a.value) === words[i])] as const);
  return found.every(([, a]) => a) ? Object.fromEntries(found.map(([key, a]) => [key, String(a!.value)])) : null;
}

/** What the form shows for these choices, and whether they are complete. */
export function readMore(columns: DataColumn[], choices: Choices, real: (c: DataColumn) => DataColumn["answers"]) {
  const kind = choices.kind as MoreKind;
  const task = taskOf(kind, choices.task);
  const form = formOf(kind, task);
  const usable = columns.filter((c) => c.valid > 0);
  const byKey = new Map(usable.map((c) => [c.key, c]));
  const choose = (key: string, from: DataColumn[]) => (from.some((c) => c.key === key) ? key : "");
  const outcomes = form.outcome ? usable.filter(form.outcome) : [];
  const outcome = choose(choices.outcome, outcomes);
  const grouped = form.group;
  const groupList = grouped ? usable.filter((c) => c.key !== outcome && grouped.wanted(c)) : [];
  const group = choose(choices.group, groupList);
  const list = form.list;
  const listed = list ? columns.filter((c) => list.wanted(c) && c.key !== outcome && c.key !== group) : [];
  const variables = choices.chosen.filter((k) => listed.some((c) => c.key === k && c.valid > 0));
  const second = form.others;
  const otherOptions = second ? usable.filter((c) => c.distinct > 1 && second.wanted(c) && ![outcome, group, ...variables].includes(c.key)) : [];
  const others = choices.others.filter((k) => otherOptions.some((c) => c.key === k));

  const number = choices.known.trim() === "" ? NaN : Number(choices.known);
  const needsNumber = form.number === true;
  const numberWrong = needsNumber && choices.known.trim() !== "" && !(Number.isFinite(number) && (task !== "share" || (number > 0 && number < 100)));

  /** The answer that a share is about. */
  const answers = task === "share" && outcome ? real(byKey.get(outcome)!) : [];
  const event = answers.find((a) => String(a.value) === choices.event) ?? null;

  const steps = kind === "blocks" ? variables.map((k) => stepOf(choices.steps, k)) : [];
  const last = Math.max(0, ...steps);
  const stepsWrong = kind === "blocks" && variables.length >= 2 && (last < 2 || Array.from({ length: last }, (_, i) => i + 1).some((s) => !steps.includes(s)));

  // A column with one answer that no other column has is chosen wherever it is filled; the rest are asked about.
  const texts = task === "ticks" ? variables.map((k) => real(byKey.get(k)!).map((a) => a.text)) : [];
  const shared = (text: string) => texts.filter((t) => t.includes(text)).length > 1;
  const opinions = [...new Set(texts.flatMap((t) => (t.length === 1 && !shared(t[0]) ? [] : t)))];
  const accepted = opinions.filter((t) => choices.accepted.includes(t));

  /** The items of a test, with the answers to choose the right one from. */
  const items = kind === "test_items" ? variables.map((key) => ({ key, answers: real(byKey.get(key)!) })) : [];
  const right = items.map((i) => rightOf(choices.right, i.key, i.answers));

  const tooMany = (list !== undefined && variables.length > list.most) || (second !== undefined && others.length > second.most);
  const complete =
    !tooMany && !stepsWrong && !numberWrong &&
    (!form.outcome || outcome !== "") &&
    (!grouped || grouped.optional === true || group !== "") &&
    (!list || variables.length >= list.least) &&
    (!second || others.length > 0) &&
    (!needsNumber || Number.isFinite(number)) &&
    (task !== "share" || event !== null) &&
    !right.includes("") &&
    (opinions.length === 0 || accepted.length > 0);
  const record: More = { task, number: needsNumber && Number.isFinite(number) ? number : null, steps, accepted, ...(right.length > 0 && { right: right.map(Number) }) };
  return {
    kind, task, needsNumber, items, right, count: kind === "clusters" ? choices.count : null, hasOutcome: form.outcome !== undefined, outcomes, outcome, hasGroup: grouped !== undefined, groupOptional: grouped?.optional === true, groups: groupList, group,
    many: list !== undefined, exact: list && list.least === list.most ? list.least : null, least: list?.least ?? 0, most: list?.most ?? 0, listed, variables, otherOptions, others, asked: form.asked === "list" ? variables : form.asked === "others" ? others : [],
    answers, event, opinions, accepted, numberWrong, stepsWrong, tooMany, complete, record,
  };
}
export type MoreForm = ReturnType<typeof readMore>;
