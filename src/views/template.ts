import type { Axis, DataAnalysisRequest, DatasetSummary, Mend, Preparation, Reading } from "../types/dataAnalysis";
import type { KeptLook } from "../look";
import {
  NO_CHOICES, NO_PREPARATION, choicesBy, fileColumnNames, fileColumns, isObject, isSameData, isTotal, keyMover, moveChoices, ownName, proposed, readMade,
  movePreparation, readChoices, requestAgain, sessionOf, withGroupsAnswered, type Choices, type Made, type SavedSession,
} from "./analysisChoices";
import { NEW_CHAPTER, type Chapter, type HypothesisKind, type LinkedResult } from "./chapter";
import { axesToday, changedSince, choicesToday, isOwnOnly, requestToday } from "./decisions";
import { chosenWords, followWords, moveWords, type ChosenWords } from "./followWords";
import { isTable } from "./joinedFit";
import { titleOf } from "./outputExport";
import type { OutputItem } from "./outputs";
import { guessRange } from "./questionnaire";
import { answersIn, asksTheSame, followUpBy, groupNow, isStep, isWhole, keysOf, numberOf, withKeys, type Asked, type Renames, type Reopened, type Step } from "./repeat";
import { applyEach, decisionsIn, type Decided } from "./replay";

type InBoth = Record<"ar" | "en", string>;
type Kind = "numeric" | "text";

/** One analysis with its choices, and no result. */
interface TemplateStep {
  id: string;
  title: InBoth;
  choices: Partial<Choices>;
  said: ChosenWords;
  request: DataAnalysisRequest;
  followUp: Made["followUp"];
}
type Link = { step: string; expected: LinkedResult["expected"] };

/**
 * What a thesis asks and how it prepares its answers, to do the same with other data. Everything in it is picked one by one,
 * so that something new in a thesis stays out until somebody decides that it belongs here.
 */
export interface TemplateFile {
  format: "thesis-studio-template";
  v: 1;
  /** For someone who opens the file in another program. */
  about: InBoth;
  /** In the order of the file, so that the keys of the choices hold. A column that nothing here uses has no name. */
  columns: { name: string; kind: Kind }[];
  reading: Reading;
  preparation: Preparation;
  /** Numbers such as 99 that mean no answer, as "V2:99". */
  noAnswer: Record<string, boolean>;
  steps: TemplateStep[];
  chapter: { number: string; feminine: boolean; before: Link[]; hypotheses: { text: string; kind: HypothesisKind; results: Link[] }[] } | null;
  look: KeptLook;
}
export const TEMPLATE_EXTENSION = "tstemplate";
const FORMAT: TemplateFile["format"] = "thesis-studio-template";
const ABOUT: InBoth = {
  en: "A template of Thesis Studio: the analyses of a study with their choices, how its answers are prepared, and its hypotheses. It holds no answers of people, no results and no places of files. Open it in Thesis Studio and choose the data.",
  ar: "قالب من Thesis Studio: تحليلات دراسة واختياراتها، وطريقة تجهيز إجاباتها، وفرضياتها. ليس فيه إجابات أشخاص ولا نتائج ولا أماكن ملفات. افتحه في Thesis Studio واختر البيانات.",
};

/** Why a result of the list gives no step of the template. */
export type WhyLeft = "no_choices" | "joined" | "other_data" | "old_axis" | "pairs" | "rows" | "written" | "cannot";

const text = (x: unknown) => JSON.stringify(x);
const pick = <T extends object>(from: T, names: (keyof T)[]) => Object.fromEntries(names.map((n) => [n, from[n]])) as Partial<T>;
const fields = Object.keys(NO_CHOICES) as (keyof Choices)[];

/** The choices without what other analyses left in the form: whatever changes nothing about this one goes. */
function lean(choices: Choices, keeps: (keyof Choices)[], isSame: (choices: Choices) => boolean): Partial<Choices> {
  const now = fields.reduce((kept, field) => {
    // A yes or no holds no words of the person, and can matter in other data.
    if (keeps.includes(field) || ["boolean", "number"].includes(typeof kept[field])) return kept;
    const without = { ...kept, [field]: NO_CHOICES[field] };
    return isSame(without) ? without : kept;
  }, choices);
  return pick(now, fields.filter((f) => f === "kind" || text(now[f]) !== text(NO_CHOICES[f])));
}

/** A result as a question to the data as they are prepared today, or why it is none. */
function stepOf(item: Step, now: SavedSession | null, data: DatasetSummary, id: string): { step: TemplateStep; noAnswer: Choices["noAnswer"] } | WhyLeft {
  const { made } = item;
  if (!now) return "other_data";
  const group = made.request.only;
  // Row numbers say nothing about another file. A group is found there by its answer.
  if (made.leaveOut && !group) return "rows";
  const preparation = now.preparation ?? NO_PREPARATION;
  if (preparation.joined) return "pairs";
  if (isOwnOnly(changedSince(made, now))) return "old_axis";
  const isHere = isSameData(made.work, data);
  const move = isHere ? (key: string) => key : keyMover(made.work, data);
  // The check of an axis, and a model with it, are about the axis as it is today.
  const axes = axesToday(made, now);
  const asked = requestToday(withKeys({ ...made.request, leaveOut: undefined }, move), axes);
  const only = asked.only && groupNow(asked.only, preparation.mends);
  // The ideas in written answers are found by reading them, and other people wrote other answers.
  if ([...keysOf(asked, { ...preparation, excluded: [] })].some((key) => /^[TU]/.test(key))) return "written";
  const { chosen, said } = answersIn(item, isHere ? made.work.choices : moveChoices(made.work, data));
  const words = followWords({ ...choicesToday(chosen, axes), noAnswer: noAnswerOf(chosen, now.choices) }, moveWords(said, move), data, made.work.preparation?.mends, preparation.mends);
  // How the answers were collected stays behind, so a comparison of groups takes along what it said of them.
  const followed = readChoices(data, words).asGroups ? withGroupsAnswered(words, preparation.design) : words;
  if (chosen.event && !followed.event) return "cannot";
  const about = followUpBy(made.followUp, move);
  // The reason that the person wrote is theirs.
  const followUp = about?.shake ? { ...about, shake: { ...about.shake, reason: "" } } : about;
  const requestOf = (choices: Choices) => {
    const all = requestAgain(data, { work: { ...now, choices }, followUp });
    return all && only ? { ...all, only } : all;
  };
  const request = requestOf(followed);
  const same = { ...asked, ...(only && { only }), ...(followUp?.shake && { shake: followUp.shake }) };
  if (!request || !asksTheSame(request, same)) return "cannot";
  // The answers that the app chose by itself stay chosen: in other data it could choose others.
  const keeps: (keyof Choices)[] = ["kind", "noAnswer", ...(request.event !== null && request.event !== undefined ? ["event" as const] : []), ...(request.more?.order ? ["against" as const] : [])];
  const { noAnswer = {}, ...choices } = lean(followed, keeps, (c) => text(requestOf(c)) === text(request));
  const titles = { ...item, title: null };
  return {
    step: {
      id,
      title: { ar: titleOf(titles, "ar"), en: titleOf(titles, "en") },
      choices,
      said: chosenWords({ ...NO_CHOICES, ...choices }, data),
      request: { ...request, token: "", missingCodes: [] },
      followUp,
    },
    noAnswer,
  };
}

/** Numbers that mean no answer, for this result and today. Those of today count where both say something. */
const noAnswerOf = (own: Choices, today: Choices): Choices["noAnswer"] => Object.fromEntries(Object.entries({ ...own.noAnswer, ...today.noAnswer }).filter(([, isCode]) => isCode));

/** What else of the preparation stays behind. */
export type Behind = "people" | "words" | "written" | "pairs" | "collected" | "meanings";

/**
 * The template of a thesis, and what of it stays behind. `now`: the data of a result as they are prepared today; null when they are not open.
 * `work`: the open data, which are the data of the template.
 */
export function templateOf({ items, chapter, look, work, data, now }: { items: OutputItem[]; chapter: Chapter | null; look: KeptLook; work: SavedSession; data: DatasetSummary; now: (made: Made) => SavedSession | null }) {
  const left: { item: OutputItem; why: WhyLeft }[] = [];
  const steps: TemplateStep[] = [];
  /** The step that each result became. Two results of one question are one step. */
  const placed = new Map<string, string>();
  let noAnswer = noAnswerOf(NO_CHOICES, work.choices);
  for (const item of items) {
    if (item.kind === "text") continue;
    const found = isTable(item) ? "joined" : isStep(item) ? stepOf(item, now(item.made), data, String(steps.length + 1)) : "no_choices";
    if (typeof found === "string") {
      left.push({ item, why: found });
      continue;
    }
    const { step } = found;
    noAnswer = { ...found.noAnswer, ...noAnswer };
    const twin = steps.find((s) => text([s.request, s.followUp]) === text([step.request, step.followUp]));
    if (!twin) steps.push(step);
    placed.set(item.id, (twin ?? step).id);
  }
  const p = work.preparation ?? NO_PREPARATION;
  const axes = p.joined ? [] : p.axes.filter((a) => !a.items.some((key) => /^[TU]/.test(key)));
  const used = new Set([...steps.flatMap((s) => [...keysOf(s.request, { ...p, excluded: [], joined: null })]), ...axes.flatMap((a) => a.items)].map(numberOf).filter(Boolean));
  const isUsed = (key: string) => used.has(numberOf(key));
  const only = (key: string) => (key.startsWith("S") || isUsed(key) ? key : "");
  const kinds = new Map(fileColumns(data).map((c) => [ownName(c), c.kind]));
  const links = (all: LinkedResult[]): Link[] =>
    all.flatMap(({ itemId, expected, order }) => (placed.has(itemId) ? [{ step: placed.get(itemId)!, expected: order ? null : expected }] : []));
  const file: TemplateFile = {
    format: FORMAT,
    v: 1,
    about: ABOUT,
    columns: fileColumnNames(data).map((name, i) => (isUsed(`V${i + 1}`) ? { name, kind: kinds.get(name) ?? "numeric" } : { name: "", kind: "numeric" })),
    reading: proposed(work.reading),
    preparation: {
      mends: (p.mends ?? []).flatMap((m): Mend[] => (m.type === "same" && m.grouped && isUsed(m.column) ? [{ type: "same" as const, column: m.column, texts: m.texts, to: m.to, grouped: true }] : m.type === "names" && isUsed(m.column) ? [{ type: "names" as const, column: m.column, answers: m.answers.map(({ text, value }) => ({ text, value })) }] : [])),
      orders: (p.orders ?? []).filter((o) => isUsed(o.column)).map(({ column, answers }) => ({ column, answers })),
      missing: p.missing.filter((m) => isUsed(m.column)).map(({ column, value }) => ({ column, value })),
      codings: p.codings.map((c) => ({ columns: c.columns.filter(isUsed), answers: c.answers.map(({ text, value }) => ({ text, value })) })).filter((c) => c.columns.length > 0),
      axes: axes.map(({ key, name, items, reversed, min, max, minAnswered }) => ({ key, name, items, reversed, min, max, minAnswered })),
      words: { coded: p.words.coded, reversed: p.words.reversed },
    },
    noAnswer: choicesBy({ ...NO_CHOICES, noAnswer }, only).noAnswer,
    steps: steps.map((s) => ({ ...s, choices: pick(choicesBy({ ...NO_CHOICES, ...s.choices }, only), Object.keys(s.choices) as (keyof Choices)[]) })),
    chapter: chapter && {
      number: chapter.number,
      feminine: chapter.feminine,
      before: links(chapter.before),
      hypotheses: chapter.hypotheses.map((h) => ({ text: h.text, kind: h.kind, results: links(h.results) })),
    },
    look,
  };
  const behind: Behind[] = [
    ...((p.excluded ?? []).length > 0 ? ["people" as const] : []),
    ...((p.mends ?? []).some((m) => m.type === "numbers" || (m.type === "same" && !m.grouped)) ? ["words" as const] : []),
    ...((p.themes ?? []).length > 0 ? ["written" as const] : []),
    ...(p.joined ? ["pairs" as const] : []),
    ...(p.design ? ["collected" as const] : []),
    ...((p.meanings ?? []).length > 0 ? ["meanings" as const] : []),
  ];
  return { file, left, behind };
}

/** Every answer in words that stands in the template, for the person to read before it goes to somebody. */
export function wordsIn({ preparation: p, steps }: Pick<TemplateFile, "preparation" | "steps">): string[] {
  const chosen = steps.flatMap(({ choices, said, request }) => [...Object.values(said), request.only?.text ?? "", ...(choices.accepted ?? []), ...(choices.order ?? []), choices.against ?? ""]);
  const prepared = [...p.codings.flatMap((c) => c.answers.map((a) => a.text)), ...(p.orders ?? []).flatMap((o) => o.answers), ...(p.mends ?? []).flatMap((m) => (m.type === "same" ? [m.to, ...m.texts] : m.type === "names" ? m.answers.map((a) => a.text) : []))];
  return [...new Set([...prepared, ...chosen])].filter(Boolean);
}

/** A template that was opened, ready to be matched with data. */
export interface Template extends Pick<TemplateFile, "columns" | "reading" | "preparation" | "noAnswer" | "chapter"> {
  steps: { id: string; title: InBoth; made: Made }[];
  look: unknown;
  /** Analyses that this version of the app does not know. */
  unread: number;
}

const isText = (x: unknown): x is string => typeof x === "string";
const list = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter(isObject) : []);

/** The contents of a template file; null when it is none. */
export function readTemplate(raw: unknown): Template | null {
  if (!isObject(raw) || raw.format !== FORMAT || !Array.isArray(raw.columns) || !Array.isArray(raw.steps) || !raw.columns.every((c) => isObject(c) && isText(c.name))) return null;
  const columns = list(raw.columns).map((c) => ({ name: String(c.name), kind: c.kind === "text" ? ("text" as const) : ("numeric" as const) }));
  const noAnswer = isObject(raw.noAnswer) ? raw.noAnswer : {};
  // The same reader as for a thesis decides what this version can calculate.
  const work = (choices: unknown, said: unknown) => ({
    v: 1, source: { type: "file", path: "" }, fileName: "", sheet: null, encoding: null, sha256: "", columns: columns.map((c) => c.name), savedAt: "", showResult: false, autoUpdate: true,
    choices: { ...NO_CHOICES, ...(isObject(choices) && choices), noAnswer }, said, preparation: raw.preparation,
  });
  const steps = list(raw.steps).flatMap((s) => {
    const made = readMade({ work: work(s.choices, s.said), request: s.request, followUp: s.followUp ?? null });
    const title = isObject(s.title) && isText(s.title.ar) && isText(s.title.en) ? { ar: s.title.ar, en: s.title.en } : null;
    return made && title && isText(s.id) && isWhole(made.request) ? [{ id: s.id, title, made }] : [];
  });
  const plain = readMade({ work: work({}, undefined), request: { analysis: "descriptives", variables: [] }, followUp: null });
  if (!plain) return null;
  const links = (x: unknown): Link[] => list(x).flatMap((l) => (isText(l.step) ? [{ step: l.step, expected: ([1, -1, 0] as const).find((v) => v === l.expected) ?? null }] : []));
  const c = raw.chapter;
  const reading = isObject(raw.reading) ? (raw.reading as unknown as Reading) : null;
  return {
    columns,
    reading: proposed(reading),
    preparation: plain.work.preparation ?? NO_PREPARATION,
    noAnswer: plain.work.choices.noAnswer,
    steps,
    chapter: isObject(c)
      ? {
          number: isText(c.number) ? c.number : NEW_CHAPTER.number,
          feminine: c.feminine === true,
          before: links(c.before),
          hypotheses: list(c.hypotheses).flatMap((h) => (isText(h.text) ? [{ text: h.text, kind: (["null", "question"] as const).find((k) => k === h.kind) ?? "research", results: links(h.results) }] : [])),
        }
      : null,
    look: raw.look,
    unread: raw.steps.length - steps.length,
  };
}

/** Something that the template decides about the data. Nothing of it counts before the person agrees. */
export interface Proposal {
  id: string;
  decided: Decided;
  /** An axis, with the range that the person can correct. */
  axis?: Axis;
  /** Items of the axis that the file does not have. */
  lacks: string[];
  /** The lowest and the highest answer in the file, when they speak for another range than that of the template. */
  seen?: [number, number];
  /** Names of its reversed items. */
  turned?: string[];
  /** Fewer than two of its items are there. */
  isGone?: boolean;
  /** "V2:99", for a number that means no answer. */
  code?: string;
}
export type Ranges = Record<string, [number, number]>;

/** That a number such as 99 means no answer. It stands among the choices, and not in the preparation. */
const codeDecided = (id: string, nameOf: (key: string) => string): Decided => ({ what: "missing", names: [nameOf(id.split(":")[0])], detail: id.split(":")[1], put: (p) => p, isSettled: () => false });

/** What the template says about the answers, one by one. */
export const decisionsOf = ({ noAnswer, preparation }: Pick<TemplateFile, "noAnswer" | "preparation">, data: DatasetSummary): Decided[] => [
  ...Object.keys(noAnswer).map((id) => codeDecided(id, (key) => data.columns.find((c) => c.key === key)?.name ?? key)),
  ...decisionsIn(preparation, data),
];

/** The keys of the template that the file has: columns, their numbers, and what is made from them as far as it was agreed. */
function present(t: Template, file: DatasetSummary, renames: Renames) {
  const here = new Set(fileColumnNames(file));
  const nameOf = (key: string) => {
    const name = t.columns[Number(numberOf(key)) - 1]?.name ?? "";
    return renames[name] || name;
  };
  return { nameOf, has: (key: string) => here.has(nameOf(key)) };
}

/**
 * The lowest and the highest answer to an axis in the new file, when they lie outside its range or look like those of a shorter scale;
 * null when they fit it. A wrong range turns the reversed items round the wrong middle.
 */
function rangeSeen(t: Template, axis: Axis, columnOf: (key: string) => DatasetSummary["columns"][number] | undefined): [number, number] | null {
  const isNone = (key: string, value: number) => t.noAnswer[`${key}:${value}`] || t.preparation.missing.some((m) => m.column === key && m.value === value);
  const columns = axis.items.flatMap((key) => {
    const column = key.startsWith("V") ? columnOf(key) : undefined;
    return column?.kind === "numeric" ? [{ ...column, answers: column.answers.filter((a) => !isNone(key, a.value)) }] : [];
  });
  const values = columns.flatMap((c) => c.answers.map((a) => a.value));
  if (values.length === 0) return null;
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const [usualLow, usualHigh] = guessRange(columns);
  return low < axis.min || high > axis.max || usualLow > axis.min || usualHigh < axis.max ? [low, high] : null;
}

/** Each decision of the template under the names of the new file. Columns that are not there take theirs with them. */
export function proposalsIn(t: Template, file: DatasetSummary, renames: Renames, ranges: Ranges = {}): Proposal[] {
  const { nameOf, has } = present(t, file, renames);
  const { preparation: p } = t;
  const columnOf = (key: string) => file.columns.find((c) => !c.origin && ownName(c) === nameOf(key));
  const named = { columns: t.columns.map((_, i) => ({ key: `V${i + 1}`, name: nameOf(`V${i + 1}`) })) } as DatasetSummary;
  const axes = p.axes.map((a) => {
    const [min, max] = ranges[a.key] ?? [a.min, a.max];
    const isThere = (key: string) => isTotal(a) || has(key);
    return { axis: { ...a, min, max, items: a.items.filter(isThere), reversed: a.reversed.filter(isThere) }, all: a };
  });
  const wanted: Preparation = {
    ...p,
    mends: p.mends?.filter((m) => has(m.column)),
    orders: p.orders?.filter((o) => has(o.column)),
    missing: p.missing.filter((m) => has(m.column)),
    codings: p.codings.map((c) => ({ ...c, columns: c.columns.filter(has) })).filter((c) => c.columns.length > 0),
    axes: axes.map((a) => a.axis),
  };
  // A number that nobody wrote needs no decision.
  const inFile = Object.keys(t.noAnswer).filter((id) => columnOf(id.split(":")[0])?.suspectCodes.includes(Number(id.split(":")[1])));
  const codes = inFile.map((id): Proposal => ({ id: `code ${id}`, code: id, lacks: [], decided: codeDecided(id, nameOf) }));
  const decided = decisionsIn(wanted, named).map((d, i): Proposal => {
    const about = d.what === "axis" ? axes.find((a) => a.axis.name === d.names[0]) : undefined;
    if (!about) return { id: `${d.what} ${i}`, decided: d, lacks: [] };
    const { axis, all } = about;
    const seen = rangeSeen(t, axis, columnOf);
    return { id: `axis ${axis.key}`, decided: d, axis, lacks: all.items.filter((i) => !axis.items.includes(i)).map(nameOf), turned: axis.reversed.map(nameOf), isGone: axis.items.length < 2, ...(seen && { seen }) };
  });
  return [...codes, ...decided];
}

/** What the person agreed to, still in the keys of the template. */
export function agreed(t: Template, proposals: Proposal[], isOn: (p: Proposal) => boolean): Pick<Template, "preparation" | "noAnswer"> {
  const on = proposals.filter((p) => isOn(p) && !p.isGone);
  return {
    preparation: on.reduce((all, p) => p.decided.put(all), { ...NO_PREPARATION, words: t.preparation.words }),
    noAnswer: Object.fromEntries(on.flatMap((p) => (p.code ? [[p.code, true]] : []))),
  };
}

/** What an analysis needs and does not have: names of columns, of axes that were not agreed to, or the answer of the only group that it is about. */
export function lacksOf({ made }: Pick<Asked, "made">, t: Template, { preparation }: Pick<Template, "preparation">, file: DatasetSummary, renames: Renames): string[] {
  const { nameOf, has } = present(t, file, renames);
  const isThere = (key: string): boolean => {
    if (key.startsWith("S")) {
      const axis = preparation.axes.find((a) => a.key === key);
      return axis !== undefined && axis.items.every(isThere);
    }
    const beside = (letter: string) => letter + key.slice(1);
    if (key.startsWith("R")) return preparation.axes.some((a) => a.reversed.some((r) => r.slice(1) === key.slice(1) && isThere(r)));
    return has(key) && (key.startsWith("V") || preparation.codings.some((c) => c.columns.includes(beside("V"))));
  };
  const keys = new Set<string>();
  withKeys(made.request, (key) => (keys.add(key), key));
  const { only } = made.request;
  const column = only?.column.startsWith("V") && file.columns.find((c) => !c.origin && c.categorical && ownName(c) === nameOf(only.column));
  const isGroup = !only || !column || column.answers.some((a) => groupNow({ ...only, text: a.text }, preparation.mends).text === only.text);
  const names = [...keys].filter((key) => !isThere(key)).map((key) => (key.startsWith("S") ? t.preparation.axes.find((a) => a.key === key)?.name ?? key : nameOf(key)));
  return [...new Set([...names, ...(isGroup ? [] : [`${nameOf(only.column)}: ${only.text}`])])];
}

/** Columns that held words in the study of the template and hold numbers here, or the other way round. */
export const otherKinds = (t: Template, file: DatasetSummary, renames: Renames) =>
  t.columns.flatMap(({ name, kind }) => {
    const now = name && fileColumns(file).find((c) => ownName(c) === (renames[name] || name));
    return now && now.kind !== kind ? [{ name: ownName(now), kind: now.kind }] : [];
  });

/** The new data as the person agreed to prepare them, and the decisions that do not fit them. The file stays as it is. */
export async function prepareAs(t: Template, agreedTo: Pick<Template, "preparation" | "noAnswer">, file: Reopened, renames: Renames) {
  const { summary, source } = file;
  const plain = sessionOf(summary, source, { ...NO_CHOICES, noAnswer: agreedTo.noAnswer }, agreedTo.preparation, false, true);
  const moved = { ...plain, columns: t.columns.map((c) => renames[c.name] || c.name) };
  const { data, preparation, lost } = await applyEach({ ...summary, token: file.token }, { ...NO_PREPARATION, words: t.preparation.words }, decisionsIn(movePreparation(moved, summary), summary));
  file.token = data.token;
  return { work: sessionOf(data, source, { ...NO_CHOICES, noAnswer: moveChoices(moved, summary).noAnswer }, preparation, false, true), lost };
}

/** The analyses on the new file, as steps of a repeat that have no earlier result. `session`: the new data as they were agreed to. */
export function stepsOn(steps: Template["steps"], agreedTo: Pick<Template, "preparation" | "noAnswer">, session: SavedSession): (Asked & { step: string })[] {
  // The place of the new file with the columns of the template: that is how a repeat follows each column by its name.
  const work: SavedSession = { ...session, sha256: "", contents: undefined, columns: [], preparation: agreedTo.preparation };
  return steps.map(({ id, made }) => ({
    step: id,
    id: crypto.randomUUID(),
    result: null,
    made: { ...made, work: { ...work, columns: made.work.columns, choices: { ...made.work.choices, noAnswer: agreedTo.noAnswer }, said: made.work.said } },
  }));
}

/** The chapter that the new thesis begins with: the same hypotheses, each tied to the analysis that will answer it. */
export function chapterOf(t: Template, steps: { step: string; id: string }[]): Chapter | null {
  if (!t.chapter) return null;
  const links = (all: Link[]): LinkedResult[] =>
    all.flatMap(({ step, expected }) => {
      const itemId = steps.find((s) => s.step === step)?.id;
      // The tests are chosen again in the new thesis, and for a pair a direction means something only beside its test.
      const isPair = t.steps.find((s) => s.id === step)?.made.request.analysis === "pair_links";
      return itemId ? [{ itemId, findings: null, expected: isPair ? null : expected, skip: [] }] : [];
    });
  const { number, feminine, before, hypotheses } = t.chapter;
  return { ...NEW_CHAPTER, number, feminine, before: links(before), hypotheses: hypotheses.map((h) => ({ id: crypto.randomUUID(), text: h.text, kind: h.kind, results: links(h.results), comment: "" })) };
}
