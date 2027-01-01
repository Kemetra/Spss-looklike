import { api } from "../api/client";
import { calledNow, calledSince, renamed as namesBy } from "./mends";
import type { DataAnalysisRequest, DataAnalysisResult, DatasetSummary, Design, Mend, OnlyGroup, Preparation, ReadAs, ShakeRecord } from "../types/dataAnalysis";
import {
  NO_PREPARATION,
  isObject,
  isSameData,
  keepKnown,
  keyMover,
  moveChoices,
  orderOfSample,
  movePreparation,
  ownName,
  readChoices,
  requestAgain,
  sessionOf,
  type Choices,
  type DataSource,
  type Made,
  type SavedSession,
  withGroupsAnswered,
} from "./analysisChoices";
import { sameReading } from "./dataShelf";
import { axesToday, changedSince, choicesToday, isOwnOnly, requestToday, withMendsOf, type AxisToday } from "./decisions";
import { NEEDS } from "./studyDesign";
import { followWords, moveWords, type ChosenWords } from "./followWords";
import type { AnalysisItem, OutputItem } from "./outputs";
import { words } from "./thesisNumbers";

/** An entry of the output list that can be made again. */
export type Step = AnalysisItem & { made: Made };
export const isStep = (item: OutputItem): item is Step => item.kind === "analysis" && item.made !== null;
/** Something to calculate on another file. A step of a template has no result yet. */
export interface Asked {
  id: string;
  made: Made;
  result: DataAnalysisResult | null;
}

/** The file that an entry came from. Entries of different files are repeated apart. */
export const placeOf = ({ source, sheet, reading }: Pick<SavedSession, "source" | "sheet" | "reading">) =>
  JSON.stringify(source.type === "file" ? [source.path, sheet, ...(reading && !sameReading(reading, null) ? [reading.header, reading.decimalComma, ...(reading.withoutEnd ? ["without end"] : []), ...(reading.shortNames ? ["short names"] : []), ...(reading.turned ? ["turned"] : []), ...(reading.arabicLetters ? ["arabic letters"] : []), ...(reading.answerOrder ? [reading.answerOrder] : []), ...(reading.asWritten ? ["as written"] : []), ...(reading.namesApart ? ["names apart"] : [])] : [])] : [source.locale, ...(orderOfSample({ source, reading }) ? [orderOfSample({ source, reading })] : [])]);

/** Column names of the old file, and what the same columns are called in the new one. */
export type Renames = Record<string, string>;

/** Why an entry could not be repeated; `code` is a key of the texts. */
export class CannotRepeat extends Error {
  constructor(
    readonly code: "columns_gone" | "answers_gone" | "other_question",
    readonly detail = "",
  ) {
    super(code);
  }
}

/** What differs from the first time without changing the question. */
export type Notice = { code: "rows_kept" | "answer_absent" | "mend_absent" | "names_absent" | "unread_answers" | "new_code" | "own_decisions" | "design_gone" | "by_chance" | `design_${Design["rows"]}`; detail: string };

/** A request with every column key put through `move`. */
/** A row of a regression can be a group of a column ("V2=1"). */
const movedTarget = (target: string, move: (key: string) => string) => {
  const [key, ...value] = target.split("=");
  return [move(key), ...value].join("=");
};
const moveShake = (shake: ShakeRecord, move: (key: string) => string): ShakeRecord => ({ ...shake, focal: shake.focal.map((f) => movedTarget(f, move)), debated: shake.debated.map(move) });

/** What was asked about a result, with every column key put through `move`. */
export const followUpBy = (followUp: Made["followUp"], move: (key: string) => string): Made["followUp"] =>
  followUp && { ...followUp, question: followUp.question && { ...followUp.question, factor: move(followUp.question.factor) }, ...(followUp.shake && { shake: moveShake(followUp.shake, move) }) };

export function withKeys(request: DataAnalysisRequest, move: (key: string) => string): DataAnalysisRequest {
  const all = (keys: string[]) => keys.map(move);
  const one = (key: string | null) => key && move(key);
  const { model, structure, map, question, shake } = request;
  return {
    ...request,
    outcome: one(request.outcome),
    group: one(request.group),
    ...(request.second && { second: move(request.second) }),
    variables: all(request.variables),
    categories: all(request.categories),
    missingCodes: request.missingCodes.map((m) => ({ ...m, column: move(m.column) })),
    model: model && { ...model, focal: move(model.focal), mediators: all(model.mediators), moderator: one(model.moderator) },
    structure: structure && { ...structure, constructs: structure.constructs.map((c) => ({ ...c, items: all(c.items) })), ...(structure.released && { released: all(structure.released) }), ...(structure.errors && { errors: structure.errors.map(([a, b]): [string, string] => [move(a), move(b)]) }) },
    // A theory is about factors ("V2") or about the groups of a column ("V2=1").
    theories: request.theories.map((t) => ({
      ...t,
      claims: t.claims.map((c) => ({ ...c, target: movedTarget(c.target, move) })),
    })),
    map: map && { ...map, nodes: map.nodes.map((n) => (n.hidden ? n : { ...n, name: move(n.name) })) },
    ...(shake && { shake: moveShake(shake, move) }),
    further: { ...request.further, others: all(request.further?.others ?? []) },
    ...(request.more && {
      more: {
        ...request.more,
        ...(request.more.shares && { shares: request.more.shares.map((s) => ({ ...s, column: move(s.column) })) }),
        ...(request.more.sets && { sets: request.more.sets.map((s) => ({ ...s, column: move(s.column) })) }),
        ...(request.more.expected && { expected: all(request.more.expected) }),
      },
    }),
    ...(question && { question: { ...question, factor: move(question.factor) } }),
    ...(request.only && { only: { ...request.only, column: move(request.only.column) } }),
  };
}

/** The keys that a result depends on: in its request, in the scores it uses, and in what decides who takes part. */
export function keysOf(request: DataAnalysisRequest, preparation: Preparation): Set<string> {
  const keys = new Set<string>();
  const add = (key: string) => {
    if (keys.has(key)) return key;
    keys.add(key);
    // "S1a" and "S1b" are the scores of the two people of a unit.
    const axis = preparation.axes.find((a) => a.key === key.replace(/[abdg]$/, ""));
    if (axis) [axis.key, ...axis.items].forEach(add);
    return key;
  };
  withKeys(request, add);
  for (const e of preparation.excluded ?? []) if (e.type !== "rows") add(e.column);
  if (preparation.joined) [preparation.joined.unit, preparation.joined.role].forEach(add);
  return keys;
}

/** Whether a request from a file has every part that is read when its columns are looked for in another file. */
export function isWhole(request: DataAnalysisRequest): boolean {
  const isText = (x: unknown) => typeof x === "string";
  try {
    const { only } = request;
    return [...keysOf(withKeys(request, (key) => key), NO_PREPARATION)].every(isText) && (!only || (isText(only.column) && isText(only.text)));
  } catch {
    return false;
  }
}

export const numberOf = (key: string) => /^[VCRTU](\d+)(?:x\d+)?[abdg]?$/.exec(key)?.[1];

/** The columns of the file that a result needs, by name. */
export function columnsOf({ request, work }: Made): string[] {
  const names = [...keysOf(request, work.preparation ?? NO_PREPARATION)].map((k) => work.columns[Number(numberOf(k)) - 1]);
  return [...new Set(names.filter(Boolean))];
}

const pairs = (text: string) => {
  const joined = words(text).join(" ");
  return new Set(Array.from({ length: Math.max(joined.length - 1, 0) }, (_, i) => joined.slice(i, i + 2)));
};

const readName = (name: string) => ({ name, joined: words(name).join(" "), pairs: pairs(name) });

/** How alike two names are, from 0 to 1: the share of neighbouring letters that both have. */
function likeness(a: ReturnType<typeof readName>, b: ReturnType<typeof readName>): number {
  if (a.joined === b.joined) return 1;
  const [x, y] = [a.pairs, b.pairs];
  let both = 0;
  for (const p of x) if (y.has(p)) both += 1;
  return x.size + y.size === 0 ? 0 : (2 * both) / (x.size + y.size);
}

const LIKE_ENOUGH = 0.6;

/** For each column that is gone, the free column with the most similar name; "" when none is similar. */
export function suggestRenames(gone: string[], free: string[]): Renames {
  const others = free.map(readName);
  const ranked = gone.map(readName).flatMap((from) => others.map((to) => ({ from: from.name, to: to.name, like: likeness(from, to) })).filter((r) => r.like >= LIKE_ENOUGH));
  const found: Renames = Object.fromEntries(gone.map((g) => [g, ""]));
  for (const { from, to } of ranked.sort((a, b) => b.like - a.like)) {
    if (!found[from] && !Object.values(found).includes(to)) found[from] = to;
  }
  return found;
}

/** Only what decides the question. Codes for "no answer", the test after a group comparison and the order in which the questions were asked follow the data. */
const questionOf = (request: DataAnalysisRequest | null) =>
  JSON.stringify(request && { ...request, token: "", missingCodes: [], scheffe: false, ...(request.analysis === "answer_signs" && { variables: [...request.variables].sort() }) }, (k, v) =>
    k === "x" || k === "y"
      ? undefined
      : // Saved results come back with their fields in another order.
        isObject(v) && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
        : v,
  );

/** Replaces texts that are the old name of a column, also with an addition as in "Age (number)". */
export function renamed<T>(x: T, renames: Renames): T {
  if (Object.keys(renames).length === 0) return x;
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      const old = Object.keys(renames).find((n) => v === n || v.startsWith(`${n} (`));
      return old && renames[old] ? renames[old] + v.slice(old.length) : v;
    }
    if (Array.isArray(v)) return v.map(walk);
    return isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, inner]) => [k, walk(inner)])) : v;
  };
  return walk(x) as T;
}

/** What people read as the question. The number behind a text answer can stand for another text in another file. */
const saidIn = ({ question, theories, notes, shake, tables }: DataAnalysisResult): unknown[] => [
  notes.filter((n) => ["event", "right_answer", "compared_with", "set_member"].includes(n.code)).map((n) => n.detail.names),
  // A result of several answers: their names in the order that was asked for, or with the one compared with first.
  tables.filter((t) => t.id === "answer_counts").map((t) => t.rows.map((r) => r.label.names)),
  question && [question.factor, question.from, question.to],
  shake && [shake.focal, shake.debated],
  (theories ?? []).map((t) => [t.name, [...t.claims].sort((a, b) => (a.target < b.target ? -1 : 1)).map((c) => [c.target, c.sign, c.place])]),
];

/** Whether two results answer the same question. Answers that one of `mends` makes one are the same answer, and so is a number with another name. */
export function saySame(a: DataAnalysisResult, b: DataAnalysisResult, mends: Mend[], was: Mend[] = [], is: Mend[] = []): boolean {
  const columns = [...new Set([...was, ...is].flatMap((m) => (m.type === "names" ? m.column : [])))];
  /** Nothing says here which column an answer is of, and two columns can have the same numbers with other names. */
  const isOne = (x: unknown, y: unknown): boolean =>
    Array.isArray(x) && Array.isArray(y)
      ? x.length === y.length && x.every((v, i) => isOne(v, y[i]))
      : x === y || (typeof x === "string" && typeof y === "string" && columns.some((c) => calledSince(was, is, c, x) === y));
  const [before, after] = [saidIn(a), saidIn(b)];
  // The parts of a theory stand in the order of their names, which can be another one now.
  const claims = (r: DataAnalysisResult) => (r.theories ?? []).map((t) => t.claims.map((c) => [c.target, c.sign, c.place]));
  const [first, second] = [claims(a), claims(b)];
  const sameClaims = first.length === second.length && first.every((all, i) => all.length === second[i].length && all.every((c) => second[i].some((d) => isOne(c, d))));
  const names = (r: DataAnalysisResult) => (r.theories ?? []).map((t) => t.name);
  if (columns.length > 0 && isOne(before.slice(0, -1), after.slice(0, -1)) && isOne(names(a), names(b)) && sameClaims) return true;
  const called = (text: string) => mends.reduce((now, m) => namesBy(m).find((r) => r.texts.includes(now))?.to ?? now, text);
  const joined = (v: unknown): unknown => {
    if (typeof v === "string") return called(v);
    if (!Array.isArray(v)) return v;
    const all = v.map(joined);
    // Two rows that are about one answer now.
    return all.filter((x, i) => !Array.isArray(x) || !all.slice(0, i).some((y) => JSON.stringify(y) === JSON.stringify(x)));
  };
  const said = (r: DataAnalysisResult) => JSON.stringify(mends.length > 0 ? joined(saidIn(r)) : saidIn(r));
  return said(a) === said(b);
}

/** The words behind the numbers of the answers that a result is about. */
const wordsIn = ({ notes }: DataAnalysisResult, codes: string[]) =>
  notes.filter((n) => codes.includes(n.code) && n.detail.key.includes("=")).map((n): [string, string] => [n.detail.key, n.detail.names[0] ?? ""]);

/**
 * A request without the numbers of answers, which change when a column gets another word or some words become one answer.
 * `saySame` compares their words.
 */
const withoutCodes = (request: DataAnalysisRequest, isMended: boolean): DataAnalysisRequest => ({
  ...request,
  event: null,
  theories: [],
  ...(isMended && { rating: null }),
  more: request.more && { ...request.more, ...(isMended && { accepted: [], order: undefined }), right: undefined, sets: undefined },
});

/** Whether two requests ask the same, whatever numbers their answers have. */
export const asksTheSame = (a: DataAnalysisRequest, b: DataAnalysisRequest) => questionOf(withoutCodes(a, false)) === questionOf(withoutCodes(b, false));

/** The answers that a result is about, with their words: those that the person chose, and those that the app chose by itself. */
export function answersIn({ made, result }: Pick<Asked, "made" | "result">, choices: Choices): { chosen: Choices; said: ChosenWords } {
  const words = (codes: string[]) => (result ? wordsIn(result, codes) : []);
  return {
    // An answer that the app chose by itself has to stay the same one too.
    chosen: { ...choices, event: choices.event || String(made.request.event ?? ""), against: choices.against || (words(["compared_with"])[0]?.[1] ?? "") },
    said: { ...Object.fromEntries(words(["event", "right_answer", "set_member"])), ...made.work.said },
  };
}

const codeOf = (error: unknown) => String(error instanceof Error ? error.message : error).split("|");

/** A group is called as its answer is written after these decisions. */
export const groupNow = (only: OnlyGroup, mends: Mend[] = []): OnlyGroup => ({
  ...only,
  text: calledNow(mends, only.column, only.text),
});

/** What is kept of a run, so that it can be made again. A version of the app that knows no groups finds the same people by their rows. */
export function ofRun(request: DataAnalysisRequest, result: DataAnalysisResult): Pick<Made, "request" | "leaveOut"> {
  const leaveOut = request.only ? result.leftOut : request.leaveOut;
  const rows = leaveOut && leaveOut.length > 0 && { leaveOut };
  return { request: { ...request, token: "", ...rows }, ...rows };
}

/** A file that is read for repeating. `token` changes each time it is prepared. */
export interface Reopened {
  summary: DatasetSummary;
  source: DataSource;
  token: string;
}

export async function reopen(source: DataSource, as: ReadAs): Promise<Reopened> {
  const summary = await api.openRepeatDataset(source.type === "file" ? source.path : null, as, source.type === "sample" ? source.locale : "en");
  return { summary, source, token: summary.token };
}

/** Prepares the file as before. What cannot be done again but does not touch this result is left out. */
async function prepareAgain(file: Reopened, wanted: Preparation, used: Set<string>, notices: Notice[]) {
  let preparation = wanted;
  let onlyUsed = false;
  for (;;) {
    try {
      const data = await api.prepareDataset(file.token, preparation);
      file.token = data.token;
      return { data, preparation };
    } catch (error) {
      const [, code, ...rest] = codeOf(error);
      const text = rest.join("|").trim();
      const others = (preparation.excluded ?? []).filter((e) => e.type !== "answer" || e.text !== text);
      const nameOf = (key: string) => file.summary.columns.find((c) => c.key === key)?.name;
      const mends = (preparation.mends ?? []).filter((m) => (code === "names_unknown" ? m.type !== "names" || nameOf(m.column) !== text : m.type !== "same" || `${nameOf(m.column)}: ${m.to}` !== text));
      if ((code === "mend_unknown" || code === "names_unknown") && mends.length < (preparation.mends ?? []).length) {
        notices.push({ code: code === "names_unknown" ? "names_absent" : "mend_absent", detail: text });
        preparation = { ...preparation, mends };
      } else if (code === "answer_unknown" && others.length < (preparation.excluded ?? []).length) {
        notices.push({ code: "answer_absent", detail: text });
        preparation = { ...preparation, excluded: others };
      } else if (!onlyUsed) {
        onlyUsed = true;
        const numbers = new Set([...used].map(numberOf));
        const isUsed = (key: string) => numbers.has(numberOf(key));
        preparation = {
          ...preparation,
          mends: preparation.mends?.filter((m) => isUsed(m.column)),
          orders: preparation.orders?.filter((o) => isUsed(o.column)),
          missing: preparation.missing.filter((m) => isUsed(m.column)),
          codings: preparation.codings.map((c) => ({ ...c, columns: c.columns.filter(isUsed) })).filter((c) => c.columns.length > 0),
          themes: preparation.themes?.filter((s) => isUsed(s.column)),
          axes: preparation.axes.filter((a) => used.has(a.key)),
        };
      } else throw error;
    }
  }
}

export interface RepeatOptions {
  /** How the same file is to be prepared from now on. It fails when the file on the disk is a newer one by then. */
  next?: Preparation;
  /** An axis that `next` puts together in another way changes the check of it and the models with it too. Not on the way back, where a result keeps what it asks. */
  followsAxes?: boolean;
  /** The same data with the decisions of today. `whole`: all of them take the place of those behind the result, and not only the mended answers. */
  today?: { work: SavedSession; whole: boolean } | null;
  /** The name by which the calculation can be stopped. */
  run?: string;
}
/** `next` was decided on the open file. Its columns can be others in a newer one, and new answers would come in unseen. */
export const FILE_IS_NEWER = "data_error|file_is_newer|";
export const isNewerFile = (e: unknown) => e instanceof Error && e.message === FILE_IS_NEWER;
const axesWith = (made: Pick<Made, "request" | "work">, next: Preparation) => axesToday(made, { ...made.work, preparation: next });
/** What a result asks when it follows the axes of `next`, as `repeatStep` asks it. */
export const requestWith = (made: Pick<Made, "request" | "work">, next: Preparation) => requestToday(made.request, axesWith(made, next));

/** Makes one result again on `file`, or throws the reason why the same question cannot be asked there. */
export async function repeatStep({ made, result: before }: Pick<Asked, "made" | "result">, file: Reopened, renames: Renames, { next, followsAxes = false, today, run }: RepeatOptions = {}) {
  const { summary } = file;
  const work: SavedSession = { ...made.work, columns: made.work.columns.map((n) => renames[n] || n) };
  const notices: Notice[] = [];
  const same = isSameData(work, summary);
  if (next && !same) throw new Error(FILE_IS_NEWER);
  const present = new Set(summary.columns.map(ownName));
  const gone = columnsOf({ ...made, work }).filter((n) => !present.has(n));
  if (gone.length > 0) throw new CannotRepeat("columns_gone", gone.join("، "));

  const move = same ? (key: string) => key : keyMover(work, summary);
  // A group is found again by its answer. Row numbers say nothing about another file.
  const byRows = made.request.only ? undefined : made.leaveOut;
  const leaveOut = same ? byRows : undefined;
  let asked = withKeys({ ...made.request, leaveOut }, move);
  /** The axes that it names by their items, where these are put together in another way today. */
  let axes: AxisToday[] = [];
  const mine = same ? (work.preparation ?? NO_PREPARATION) : movePreparation(work, summary);
  let wanted = next ?? mine;
  if (!same && (byRows || wanted.excluded?.some((e) => e.type === "rows"))) {
    notices.push({ code: "rows_kept", detail: "" });
    wanted = { ...wanted, excluded: wanted.excluded?.filter((e) => e.type !== "rows") };
  }
  // How another file was collected is a new question. The answer goes along, and the person hears of it.
  const collected = work.preparation?.design;
  if (!same && collected && NEEDS[made.request.analysis].rows !== "own") {
    const nameOf = (key: string) => work.columns[Number(numberOf(key)) - 1];
    const column = collected.unit === null ? "" : nameOf(collected.unit);
    notices.push(wanted.design ? { code: `design_${collected.rows}`, detail: column } : { code: "design_gone", detail: column });
    if (wanted.design?.chance?.decided) notices.push({ code: "by_chance", detail: (collected.chance?.groups ?? []).filter(move).map(nameOf).join("\n") });
  }
  if (next && followsAxes) {
    axes = axesWith({ ...made, work }, next);
    asked = requestToday(asked, axes);
  }
  /** What numbers such as 99 mean, where the decisions of today count. */
  let codes: Choices["noAnswer"] = {};
  if (today) {
    const known = isSameData(today.work, summary);
    const theirs = known ? (today.work.preparation ?? NO_PREPARATION) : movePreparation(today.work, summary);
    const gone = changedSince({ ...made, work }, today.work).find((c) => isOwnOnly([c]));
    if (today.whole && !gone) {
      wanted = { ...theirs, excluded: theirs.excluded?.filter((e) => e.type !== "rows" || e.rows.length > 0) };
      codes = (known ? today.work.choices : moveChoices(today.work, summary)).noAnswer;
      axes = axesToday({ ...made, work }, today.work).map((a) => (known ? a : { ...a, items: a.items.map(keyMover(today.work, summary)) }));
      asked = requestToday(asked, axes);
    } else wanted = withMendsOf(wanted, theirs);
    if (today.whole && gone) notices.push({ code: "own_decisions", detail: gone.name });
  }
  const { data, preparation } = await prepareAgain(file, wanted, keysOf(asked, wanted), notices);
  if (asked.only) asked.only = groupNow({ ...asked.only, text: calledSince(mine.mends, wanted.mends, asked.only.column, asked.only.text) }, wanted.mends);

  const mendsOf = (p: Preparation) => p.mends ?? [];
  const [was, is] = [mendsOf(mine), mendsOf(wanted)];
  const known = (list: Mend[], m: Mend) => list.some((x) => JSON.stringify(x) === JSON.stringify(m));
  /** Decisions about answers that came or went since. */
  const mends = [...is.filter((m) => !known(was, m)), ...was.filter((m) => !known(is, m))];
  const renumbered = mends.length > 0 || JSON.stringify(mine.orders ?? []) !== JSON.stringify(wanted.orders ?? []);
  /** A word more in a column gives its other words new numbers, so chosen answers are followed by their words. */
  const follow = (now: Choices): Choices => {
    const { chosen, said } = answersIn({ made, result: before }, now);
    const followed = followWords(chosen, moveWords(said, move), data, was, is);
    if (chosen.event && !followed.event) throw new CannotRepeat("answers_gone");
    return followed;
  };
  const own = same ? work.choices : moveChoices(work, summary);
  const told = { ...choicesToday(own, axes), noAnswer: { ...own.noAnswer, ...codes } };
  const kept = keepKnown(same && !renumbered ? told : follow(told), data);
  let choices: Choices = data.design ? kept : withGroupsAnswered(kept, collected);
  const open = readChoices(data, choices).askRole.filter((c) => !choices.roles[c.key]);
  // Not asked the first time, so it was an amount then.
  if (open.length > 0) choices = { ...choices, roles: { ...choices.roles, ...Object.fromEntries(open.map((c) => [c.key, "amount" as const])) } };
  const moved = followUpBy(made.followUp, move);
  const all = requestAgain(data, { work: { ...work, choices }, followUp: moved, leaveOut });
  const request = all && asked.only ? { ...all, only: asked.only } : all;
  const question = (r: DataAnalysisRequest | null) => questionOf(r && (!same || renumbered) ? withoutCodes(r, renumbered) : r);
  if (!request || question(request) !== question(asked)) throw new CannotRepeat("other_question");
  if (!same) {
    for (const s of readChoices(data, choices).suspects) if (!choices.noAnswer[s.id]) notices.push({ code: "new_code", detail: `${s.column.name}: ${s.value}` });
    // Nobody has read the new written answers yet, so they count as missing.
    const used = keysOf(request, preparation);
    const unread = new Map(data.columns.flatMap((c) => (used.has(c.key) && c.origin?.type === "theme" && !c.origin.second && c.origin.unread > 0 ? [[c.description ?? c.name, c.origin.unread] as const] : [])));
    for (const [question, n] of unread) notices.push({ code: "unread_answers", detail: `${question}: ${n}` });
  }

  const result = await api.runDataAnalysis(request, run);
  if (before && !saySame(renamed(before, renames), result, mends, was, is)) throw new CannotRepeat("answers_gone");
  const again: Made = {
    work: sessionOf(data, file.source, choices, preparation, true, work.autoUpdate),
    ...ofRun(request, result),
    followUp: moved,
  };
  return { result, made: again, notices };
}

/** Whether every number is the same, to the last digit. */
export const sameNumbers = (a: DataAnalysisResult, b: DataAnalysisResult) => {
  // Drawn from the averages that are compared anyway. Entries of older versions do not have it.
  const numbers = (r: DataAnalysisResult) => JSON.stringify([r.rowsUsed, r.tables.filter((t) => t.id !== "group_ranges" && t.id !== "group_dots").map((t) => [t.id, t.rows.map((row) => row.cells)])]);
  return numbers(a) === numbers(b);
};

