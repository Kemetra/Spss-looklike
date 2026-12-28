import type { AnalysisKind, DataColumn, More } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";
import { suggestOrder } from "./questionnaire";

/** The choices of the analyses in `more.rs`, each described by what its form asks for. */
export const MORE_KINDS = ["mixed_design", "manova", "blocks", "partial", "known_number", "many_choices", "steadiness", "many_answers", "counts", "waiting", "weighted", "who_missing", "test_items", "preferences", "answer_map", "trend_change", "clusters", "must_have", "recipes", "choices"] as const satisfies readonly AnalysisKind[];
export type MoreKind = (typeof MORE_KINDS)[number];
export const isMore = (kind: AnalysisKind): kind is MoreKind => MORE_KINDS.some((k) => k === kind);

/** Mirrors the limits in `more.rs`. */
export const MAX_STEPS = 5;
/** The most different answers of a column of ticks. */
const MAX_TICK_ANSWERS = 20;
/** The fewest and the most answers of a result with several answers. */
export const MANY_ANSWERS = [3, 10] as const;
const MAX_RAKED = 6;
/** Rounded percentages may miss 100 by this much. */
const NEAR_WHOLE = 1;

type Wanted = (c: DataColumn) => boolean;
interface Form {
  /** The one column in question. */
  outcome?: Wanted;
  group?: { wanted: Wanted; optional?: boolean };
  /** The list of columns, and how many it needs and takes. */
  list?: { wanted: Wanted; least: number; most: number };
  /** A second list, of which one is needed. With `one` it is a single choice; `again` allows columns chosen elsewhere. */
  others?: { wanted: Wanted; most: number; one?: boolean; optional?: boolean; again?: boolean };
  /** A number that the person writes. "maybe": the analysis runs without it too. */
  number?: true | "maybe";
  /** Columns that can be amounts or codes of categories, so the person says which. */
  asked?: "list" | "others";
}

const amount: Wanted = (c) => c.kind === "numeric";
/** Words with more different answers than this make no groups. */
export const MOST_GROUPS = 20;
const factor: Wanted = (c) => c.kind === "numeric" || c.distinct <= MOST_GROUPS;
const groups = (most: number): Wanted => (c) => c.distinct >= 2 && c.distinct <= most;
const answered: Wanted = (c) => c.answers.length > 0 && c.distinct <= MAX_TICK_ANSWERS;
const manyAnswers: Wanted = (c) => c.answers.length >= MANY_ANSWERS[0] && c.distinct <= MAX_TICK_ANSWERS;
const MANY_ANSWERS_FORM: Form = { outcome: manyAnswers, list: { wanted: factor, least: 1, most: 30 }, asked: "list" };

/** Places such as 1 to 5, one for each option. */
const place: Wanted = (c) => c.kind === "numeric" && c.distinct <= 12;
const pair: Wanted = (c) => c.answers.length >= 2 && c.distinct <= 4;
/** The options of a choice question stand in its title. */
const holdsOptions: Wanted = (c) => c.name.includes("|") && c.name.includes("=");
const several: Wanted = (c) => c.answers.length > 0 && c.distinct >= 3 && c.distinct <= MAX_TICK_ANSWERS;
/** A number, or words with digits in them, as written dates have. R is asked about them, so what is no date is told. */
const inTime: Wanted = (c) => c.distinct >= 2 && (amount(c) || c.answers.length === 0 || /\d/.test(c.answers[0].text));
/** What those who are missing can be compared on. */
export const COMPARED = { wanted: factor, least: 1, most: 40 };
const periods: Form = { outcome: (c) => amount(c) && c.distinct > 2, group: { wanted: (c) => amount(c) && c.distinct >= 6, optional: true }, number: true };

/** The forms of an analysis; the first is the usual one. */
export const TASKS: Partial<Record<MoreKind, readonly string[]>> = {
  steadiness: ["once", "twice"],
  known_number: ["mean", "share"],
  many_choices: ["ticks", "list"],
  many_answers: ["ordered", "unordered"],
  weighted: ["shares", "column"],
  who_missing: ["left", "late", "asked", "population"],
  test_items: ["wrong", "left_out"],
  preferences: ["rank", "rank_last", "pairs"],
  trend_change: ["none", "quarters", "months"],
  must_have: ["high", "low"],
  recipes: ["high", "low"],
  choices: ["titles", "rows"],
};

const MUST_FORM: Form = { outcome: (c) => amount(c) && c.distinct > 2, list: { wanted: (c) => amount(c) && c.distinct > 2, least: 1, most: 10 } };
const RECIPE_FORM: Form = { outcome: factor, list: { wanted: factor, least: 2, most: 7 }, asked: "list" };

const FORMS: Record<MoreKind, Form | Record<string, Form>> = {
  mixed_design: { group: { wanted: groups(10) }, list: { wanted: amount, least: 2, most: 10 } },
  manova: { group: { wanted: groups(10) }, list: { wanted: amount, least: 2, most: 10 }, others: { wanted: factor, most: 5, optional: true }, asked: "others" },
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
  many_answers: { ordered: MANY_ANSWERS_FORM, unordered: MANY_ANSWERS_FORM },
  counts: { outcome: amount, list: { wanted: factor, least: 1, most: 30 }, others: { wanted: amount, most: 1, one: true, optional: true }, asked: "list" },
  waiting: { outcome: amount, group: { wanted: groups(10), optional: true }, list: { wanted: factor, least: 0, most: 30 }, others: { wanted: answered, most: 1, one: true }, asked: "list" },
  weighted: {
    shares: { list: { wanted: factor, least: 1, most: 60 }, group: { wanted: groups(20), optional: true }, others: { wanted: answered, most: MAX_RAKED, again: true }, asked: "list" },
    column: { list: { wanted: factor, least: 1, most: 60 }, group: { wanted: groups(20), optional: true }, others: { wanted: amount, most: 1, one: true }, asked: "list" },
  },
  who_missing: {
    left: { list: COMPARED, others: { wanted: (c) => c.missing > 0, most: 60, again: true }, asked: "list" },
    late: { list: COMPARED, group: { wanted: inTime, optional: true }, number: "maybe", asked: "list" },
    asked: { others: { wanted: answered, most: MAX_RAKED, optional: true }, number: "maybe" },
    population: { others: { wanted: answered, most: MAX_RAKED } },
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
  must_have: { high: MUST_FORM, low: MUST_FORM },
  recipes: { high: RECIPE_FORM, low: RECIPE_FORM },
  choices: {
    titles: { list: { wanted: holdsOptions, least: 1, most: 30 } },
    rows: { outcome: answered, group: { wanted: (c) => c.distinct >= 2 }, others: { wanted: (c) => c.distinct >= 1, most: 1, one: true }, list: { wanted: (c) => c.distinct >= 2 && c.distinct <= 12, least: 1, most: 8 } },
  },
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

/** Where the marks of a set are kept: fully out, in the middle, fully in. */
export const markId = (column: string, place: number) => `${column}:${place}`;

const short = (x: number) => Number(x.toPrecision(6));
/** Marks to start from. The meaning of the numbers is a better guide than these people are. */
export function suggestMarks(c: DataColumn, answers: Answers): string[] {
  const values = [...answers].sort((a, b) => a.value - b.value);
  const people = values.reduce((n, a) => n + a.count, 0);
  let marks: number[] = [...(c.usual ?? [])];
  if (values.length > 1) {
    // Between two answers, so that nobody stands exactly in the middle: the cut that halves people best.
    let below = 0;
    const cuts = values.slice(0, -1).map((a, i) => ({ at: (a.value + values[i + 1].value) / 2, off: Math.abs((below += a.count) / people - 0.5) }));
    const middle = cuts.reduce((best, x) => (x.off < best.off ? x : best)).at;
    marks = [values[0].value, middle, values[values.length - 1].value];
  } else if (marks.length === 3 && !(marks[0] < marks[1] && marks[1] < marks[2])) {
    marks = [c.low ?? 0, ((c.low ?? 0) + (c.high ?? 0)) / 2, c.high ?? 0];
  }
  return marks.length === 3 && marks[0] < marks[1] && marks[1] < marks[2] ? marks.map((m) => String(short(m))) : ["", "", ""];
}

/** The fewest people of a combination: one in a small study, more in a large one. */
export const usualLeast = (people: number) => (people < 50 ? 1 : people < 150 ? 2 : Math.ceil(people * 0.015));
export const USUAL_CUT = 80;

/** Where the share of a group is kept. By its text, because the number behind a text belongs to one file. */
export const shareId = (column: string, answer: string) => `${column}:${answer}`;
/** The same for the groups that have nobody in the file. No answer is empty, so no group has this place. */
export const nobodyId = (column: string) => shareId(column, "");

/** The answers from the lowest to the highest: as chosen, as the app knows them, or as their numbers go. */
function readOrder(column: DataColumn, answers: DataColumn["answers"], { order, orderSure }: Choices) {
  const byText = (texts: string[]) => {
    const found = texts.map((t) => answers.find((a) => a.text === t));
    return new Set(texts).size === answers.length && found.every(Boolean) ? (found as typeof answers) : null;
  };
  const chosen = byText(order);
  const known = column.kind === "text" ? byText(suggestOrder(answers.map((a) => a.text)) ?? []) : [...answers].sort((a, b) => a.value - b.value);
  // The alphabet says nothing about what is higher, so the person has to look.
  return { ordered: chosen ?? known ?? answers, sure: known !== null || (chosen !== null && orderSure), known: known !== null };
}

/** What the form shows for these choices, and whether they are complete. `kept` also holds codes that look like "no answer". */
export function readMore(columns: DataColumn[], choices: Choices, real: (c: DataColumn) => DataColumn["answers"], kept = real) {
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
  /** What the missing people left empty says nothing about them, so it is not among what they are compared on. */
  const emptied = task === "left" ? choices.others : [];
  const listed = list ? columns.filter((c) => list.wanted(c) && c.key !== outcome && c.key !== group && !emptied.includes(c.key)) : [];
  const variables = choices.chosen.filter((k) => listed.some((c) => c.key === k && c.valid > 0));
  const second = form.others;
  const otherOptions = second ? usable.filter((c) => c.distinct > 1 && second.wanted(c) && (second.again || ![outcome, group, ...variables].includes(c.key))) : [];
  const others = choices.others.filter((k) => otherOptions.some((c) => c.key === k)).slice(0, second?.one ? 1 : undefined);

  /** Among written dates, late answers begin on a day and not at a number. */
  const byDay = task === "late" && byKey.get(group)?.kind === "text";
  const number = choices.known.trim() === "" ? NaN : Number(choices.known);
  const day = new Date(`${choices.known}T00:00:00Z`);
  // The 31st of February would come back as a day of March.
  const isDay = !Number.isNaN(day.getTime()) && day.toISOString().startsWith(`${choices.known}T`);
  // Without a column of times nothing begins there, whatever was typed for another column.
  const needsNumber = form.number !== undefined && !byDay && (task !== "late" || group !== "");
  const isPeople = (n: number) => Number.isInteger(n) && n > 0;
  const numberWrong = needsNumber && choices.known.trim() !== "" && !(Number.isFinite(number) && (task !== "share" || (number > 0 && number < 100)) && (task !== "asked" || isPeople(number)));
  const dayWrong = byDay && choices.known.trim() !== "" && !isDay;

  /** The column with the answer that a share, or a waiting time, is about. */
  const about = task === "share" || task === "rows" ? outcome : kind === "waiting" ? others[0] : "";
  const answers = about ? real(byKey.get(about)!) : [];
  const event = answers.find((a) => String(a.value) === choices.event) ?? null;

  const steps = kind === "blocks" ? variables.map((k) => stepOf(choices.steps, k)) : [];
  const last = Math.max(0, ...steps);
  const stepsWrong = kind === "blocks" && variables.length >= 2 && (last < 2 || Array.from({ length: last }, (_, i) => i + 1).some((s) => !steps.includes(s)));

  // A column with one answer that no other column has is chosen wherever it is filled; the rest are asked about.
  const texts = task === "ticks" ? variables.map((k) => real(byKey.get(k)!).map((a) => a.text)) : [];
  const shared = (text: string) => texts.filter((t) => t.includes(text)).length > 1;
  const opinions = [...new Set(texts.flatMap((t) => (t.length === 1 && !shared(t[0]) ? [] : t)))];
  const accepted = opinions.filter((t) => choices.accepted.includes(t));

  /** The answers of the result, from the lowest, or with the one that the others are compared with first. */
  const many = kind === "many_answers" && outcome ? kept(byKey.get(outcome)!) : [];
  const order = task === "ordered" && many.length > 0 ? readOrder(byKey.get(outcome)!, many, choices) : null;
  const common = many.reduce<(typeof many)[number] | null>((most, a) => (most === null || a.count > most.count ? a : most), null);
  const against = many.find((a) => a.text === choices.against) ?? common;
  const ranked = order ? order.ordered : against ? [against, ...many.filter((a) => a !== against)] : [];
  const wrongNumber = many.length > 0 && (many.length < MANY_ANSWERS[0] || many.length > MANY_ANSWERS[1]);

  /** What the population looks like, beside the sample. */
  const counted = task === "asked";
  const raked = task === "shares" || task === "population" || counted ? others.map((key) => {
    const groups = kept(byKey.get(key)!);
    const people = groups.reduce((n, a) => n + a.count, 0);
    const parts = groups.map((a) => ({ value: a.value, text: a.text, id: shareId(key, a.text), count: a.count, sample: (100 * a.count) / people, typed: choices.shares[shareId(key, a.text)] ?? "" }));
    const percents = parts.map((p) => (p.typed.trim() === "" ? NaN : Number(p.typed)));
    // Only a question about who is missing asks for the groups that nobody came from, and there may be none.
    const typed = kind === "who_missing" ? (choices.shares[nobodyId(key)] ?? "") : "";
    const nobody = typed.trim() === "" ? null : Number(typed);
    const all = nobody === null ? percents : [...percents, nobody];
    const sum = all.reduce((n, p) => n + (Number.isFinite(p) ? p : 0), 0);
    const filled = all.every(Number.isFinite);
    /** Groups with more people in the file than were asked, as it is typed. */
    const few = counted ? parts.filter((p, i) => percents[i] < p.count).map((p) => p.text) : [];
    const right = filled && (counted ? all.every(isPeople) && few.length === 0 : all.every((p) => p > 0) && Math.abs(sum - 100) <= NEAR_WHOLE);
    return { key, parts, percents, nobody, typedNobody: typed, sum, filled, few, right };
  }) : [];

  /** The items of a test, with the answers to choose the right one from. */
  const items = kind === "test_items" ? variables.map((key) => ({ key, answers: real(byKey.get(key)!) })) : [];
  const right = items.map((i) => rightOf(choices.right, i.key, i.answers));

  /** Who belongs to the set of the result and of each factor. */
  const sets = kind === "recipes" ? [outcome, ...variables].filter(Boolean).map((key) => {
    const c = byKey.get(key)!;
    const own = real(c);
    if (c.kind === "text" || choices.roles[key] === "code") {
      const member = own.find((a) => String(a.value) === choices.members[key]);
      return { key, answers: own, member: member?.value ?? null, typed: [], marks: [], right: member !== undefined };
    }
    const usual = suggestMarks(c, own);
    const typed = usual.map((u, i) => choices.marks[markId(key, i)] ?? u);
    const marks = typed.map((m) => (m.trim() === "" ? NaN : Number(m)));
    const [out, middle, inside] = marks;
    return { key, answers: null, member: null, typed, marks, right: marks.every(Number.isFinite) && ((out < middle && middle < inside) || (out > middle && middle > inside)) };
  }) : [];
  const people = Math.max(0, ...sets.map((s) => byKey.get(s.key)!.valid));
  const cut = choices.cut.trim() === "" ? USUAL_CUT : Number(choices.cut);
  const least = choices.least.trim() === "" ? usualLeast(people) : Number(choices.least);
  const limitsWrong = kind === "recipes" && !(cut >= 50 && cut <= 100 && Number.isInteger(least) && least >= 1);
  const expected = kind === "recipes" ? variables.filter((k) => choices.expected[k] !== false) : [];

  /** One more column of groups is crossed with the first. More than that leaves too few people in each group. */
  const crossed = kind === "manova" ? others.filter((k) => byKey.get(k)!.kind === "text" || choices.roles[k] === "code") : [];

  const tooMany = (list !== undefined && variables.length > list.most) || (second !== undefined && others.length > second.most);
  const complete =
    !tooMany && crossed.length < 2 && !stepsWrong && !numberWrong && !dayWrong &&
    (!form.outcome || outcome !== "") &&
    (!grouped || grouped.optional === true || group !== "") &&
    (!list || variables.length >= list.least) &&
    (!second || second.optional === true || others.length > 0) &&
    (form.number !== true || Number.isFinite(number)) &&
    (!counted || others.length > 0 || Number.isFinite(number)) &&
    ((task !== "share" && task !== "rows" && kind !== "waiting") || event !== null) &&
    !limitsWrong && sets.every((s) => s.right) &&
    !wrongNumber && (order === null || order.sure) && raked.every((r) => r.right) &&
    !right.includes("") &&
    (opinions.length === 0 || accepted.length > 0);
  const record: More = { task, number: needsNumber && Number.isFinite(number) ? number : null, steps, accepted,
    ...(byDay && isDay && { day: choices.known }),
    ...(ranked.length > 0 && { order: ranked.map((a) => a.value) }),
    ...(raked.length > 0 && { shares: raked.flatMap((r) => [...r.parts.map((p, i) => ({ column: r.key, value: p.value, percent: r.percents[i] })), ...(r.nobody === null ? [] : [{ column: r.key, value: 0, percent: r.nobody, nobody: true as const }])]) }),
    ...(right.length > 0 && { right: right.map(Number) }),
    ...(sets.length > 0 && { sets: sets.map((s) => ({ column: s.key, ...(s.answers ? { member: s.member } : { marks: s.marks }) })), expected, cut: cut / 100, least }),
  };
  return {
    kind, task, needsNumber, byDay, items, sets, expected, cut, leastPeople: least, limitsWrong, right, count: kind === "clusters" ? choices.count : null, hasOutcome: form.outcome !== undefined, outcomes, outcome, hasGroup: grouped !== undefined, groupOptional: grouped?.optional === true, groups: groupList, group,
    many: list !== undefined, exact: list && list.least === list.most ? list.least : null, least: list?.least ?? 0, most: list?.most ?? 0, listed, variables, otherOptions, others, one: second?.one === true, otherOptional: second?.optional === true, asked: form.asked === "list" ? variables : form.asked === "others" ? others : [],
    crossed, answers, event, opinions, accepted, numberWrong, stepsWrong, order, ranked, against, wrongNumber, raked, tooMany, complete, record,
  };
}
export type MoreForm = ReturnType<typeof readMore>;
