import type { AiWriter } from "../ai";
import type { AiAxis, AiPlanSection, AiReply, AiStep } from "../types/ai";
import type { AnalysisKind, Axis, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { readChoices, type Choices } from "./analysisChoices";
import { besideStep, needsOf, partsOf, proposedChoices, stepChoices } from "./assistantPlan";
import { allOf, axesInText, fitted, freeName, isScale, meaningOf, withoutPart, type FoundAxis, type Unfit } from "./axesInText";
import { parseHypotheses, type HypothesisKind } from "./chapter";
import { headingOf, hypothesesIn, statementOf, type PlanSection } from "./planText";
import { scoresToTake } from "./foundScores";
import { guessRange, itemColumns, limitCoding, nextAxisKey, suggestAxes, suggestCodings } from "./questionnaire";
import { candidatesOf, isSameName, type Named } from "./namesInText";
import { readHypothesis, type ReadStep, type Why } from "./readHypothesis";
import { statedSign } from "./statedDirection";
import { designOfJoined } from "./studyDesign";

/** From a plan to a drawing: each hypothesis with its columns and its analysis. Nothing here changes the open data. */

/** What came of reading a plan, by the assistant or by the app alone. Its columns are those of the open file. */
export interface MapSource {
  from: "ai" | "app";
  /** Which assistant drew it. */
  by?: AiWriter;
  /** The name of the plan file; empty for text that was pasted. */
  file: string;
  hypotheses: { text: string; kind: HypothesisKind; section: string; lacks: string }[];
  axes: AiAxis[];
  steps: AiStep[];
  /** Steps and hypotheses of the assistant that did not fit. */
  dropped: number;
  lost: number;
  note: string;
  /** The questionnaire and the plan, line by line, for the app's own reading. It stays on this computer. */
  lines?: string[];
}

export interface MapAxis {
  /** Its key in the prepared data, such as "S3". */
  key: string;
  name: string;
  items: string[];
  /** Items that seem to run against the others, and what the person said about it. */
  turn: Record<string, boolean | null>;
  /** The person had made it already, so the map uses it as it is. */
  own: boolean;
  /** Answers that are none, and keep their items out. */
  unfit?: Unfit;
  /** The name of the plan that the person gave it, and the one it had before; null when it was made for that name. */
  named?: { by: string; before: string | null };
}

export interface MapStep {
  choices: Choices;
  reason: string;
  /** Why the app proposed it, when it read the hypothesis itself. */
  why?: Why;
  state: "waiting" | "running" | "done" | "failed";
  itemId: string | null;
  error: unknown;
  /** What the hypothesis had alone, while it is tested together with the others of its outcome. */
  alone?: Pick<MapStep, "choices" | "reason" | "why">;
  /** The person changed it while it was tested with the others, so it goes its own way. */
  apart?: true;
}

export interface MapRow {
  id: string;
  text: string;
  kind: HypothesisKind;
  /** The heading above it in the plan. */
  section: string;
  /** What it speaks of and no column holds. */
  lacks: string;
  steps: MapStep[];
  /** What the app understood of it when that is not enough for a step. */
  guess?: StepForm;
  /** Names in it for which the app found no column. The file may have them under other names. */
  missing?: string[];
  /** Those of the first reading. The person can say what they are, and change that. */
  asked?: string[];
  /** The person chose its analysis, and the app does not read it again. */
  own?: boolean;
}

/** What only the person knows. One answer holds for every step that asks. */
export interface MapAnswers {
  /** Whether everybody answered once. */
  once: boolean | null;
  roles: Choices["roles"];
  noAnswer: Choices["noAnswer"];
  /** By the two columns of a table of categories. */
  twice: Record<string, boolean>;
  /** Where several rows name one unit: "mean" puts its two people in one row, with the mean of both. "apart": they have nothing to do with each other. */
  rows: "mean" | "apart" | null;
  /** The column that says which of the two people a row is. */
  role: string;
}
export const NO_ANSWERS: MapAnswers = { once: null, roles: {}, noAnswer: {}, twice: {}, rows: null, role: "" };

export interface Drawing {
  /** The columns as they would be after the map is approved. */
  data: DatasetSummary;
  codings: Preparation["codings"];
  axes: MapAxis[];
  rows: MapRow[];
  /** What the person said about the names that the app did not find. */
  names: Named[];
  /** Answers such as 99 that keep their questions out of the axes, also of those that could not be made. */
  unfit?: Unfit;
  /** Steps that did not fit the file. */
  dropped: number;
}

/** The sections that were ticked, as they are sent. */
export const sectionsForAi = (sections: PlanSection[]): AiPlanSection[] => sections.map((s) => ({ title: s.title, paragraphs: s.lines }));

/** The reply about these sections. A hypothesis is always the plan's own words. */
export function sourceOfReply(reply: Extract<AiReply, { type: "map" }>, sections: PlanSection[], file: string, by?: AiWriter): MapSource {
  const titles = sections.flatMap((s) => s.lines.map((_, i) => headingOf(s, i)));
  return {
    from: "ai",
    ...(by && { by }),
    file,
    hypotheses: reply.hypotheses.map(({ paragraph, quote, lacks }) => {
      const said = quote.replace(/\s+/g, " ");
      // A row of a table is no sentence, and a thesis prints its hypotheses as sentences.
      const text = said.includes(" | ") ? statementOf(said, sections) : said;
      const [own] = parseHypotheses(text);
      return { text: own?.text ?? text, kind: own?.kind ?? "research", section: titles[paragraph - 1] ?? "", lacks };
    }),
    axes: reply.axes,
    steps: reply.steps,
    dropped: reply.dropped,
    lost: reply.lost,
    note: reply.note,
  };
}

/** Without an assistant: the hypotheses of the plan. The app looks for their axes in `lines` and in the names of the columns. */
export function sourceOfPlan(sections: PlanSection[], file: string, lines: string[] = []): MapSource {
  return { from: "app", file, hypotheses: hypothesesIn(sections).map((h) => ({ ...h, lacks: "" })), axes: [], steps: [], dropped: 0, lost: 0, note: "", lines };
}

export const codedOf = (data: DatasetSummary, key: string) => data.columns.find((c) => c.origin?.type === "coded" && c.origin.from === key)?.key;
export const sameKeys = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));

/** The chapter puts its own full stop after a hypothesis. */
export const newRow = (h: MapSource["hypotheses"][number]): MapRow => ({ id: crypto.randomUUID(), ...h, text: h.text.replace(/[\s.،,؛;]+$/, ""), steps: [] });
export const newStep = (choices: Choices, reason = "", why?: Why): MapStep => ({ choices, reason, ...(why && { why }), state: "waiting", itemId: null, error: null });

export function toAxis(data: DatasetSummary, { key, name, items, turn }: MapAxis): Axis {
  const [min, max] = guessRange(data.columns.filter((c) => items.includes(c.key)), itemColumns(data));
  return { key, name, items, reversed: items.filter((k) => turn[k] === true), min, max, minAnswered: 0.8 };
}

/** The decisions of the person with those of the map after them. */
export const preparationWith = (base: Preparation, { data, codings, axes }: Pick<Drawing, "data" | "codings" | "axes">, words: Preparation["words"]): Preparation => {
  const own = axes.filter((a) => !a.own);
  return codings.length + own.length === 0 ? base : { ...base, codings: [...base.codings, ...codings], axes: [...base.axes, ...own.map((a) => toAxis(data, a))], words };
};

/** A step as the person could have filled the form; null when it does not fit. `own` gives an axis of the reply its key in the data. */
export function fitStep(data: DatasetSummary, step: AiStep, own: (key: string) => string = (key) => key): Choices | null {
  const as = (change: (key: string) => string) => ({ analysis: step.analysis, outcome: step.outcome === null ? null : change(step.outcome), group: step.group === null ? null : change(step.group), variables: step.variables.map(change) });
  const numbered = (key: string) => codedOf(data, own(key)) ?? own(key);
  // The groups stay in words. An outcome or a factor in words is read as numbers where the analysis needs them.
  return proposedChoices(data, as(own)) ?? proposedChoices(data, { ...as(numbered), group: step.group === null ? null : own(step.group) }) ?? proposedChoices(data, as(numbered));
}

export const asStep = ({ why: _, ...s }: ReadStep): AiStep => ({ ...s, hypothesis: 1, outcome: s.outcome || null, group: s.group || null, reason: "" });

/** A hypothesis with what the app reads in its words. What does not fit the file waits in the form for the person. */
export function rowRead(data: DatasetSummary, h: MapSource["hypotheses"][number], names: Named[] = [], { steps, guess, missing } = readHypothesis(data, h.text, h.kind, candidatesOf(data, names))): MapRow {
  const row = newRow(h);
  for (const step of steps) {
    const choices = fitStep(data, asStep(step));
    if (!choices) guess ??= step;
    else if (!row.steps.some((s) => sameChoices(s.choices, choices))) row.steps.push(newStep(choices, "", step.why));
  }
  // The file may have nothing for a name. That is all that is said of a hypothesis without an analysis.
  const gone = row.steps.length > 0 ? [] : missing.filter((m) => names.some((n) => n.key === null && isSameName(n.name, m)));
  const open = missing.filter((m) => !gone.includes(m));
  return { ...row, ...(gone.length > 0 && { lacks: gone.join(/[\u0621-\u064a]/.test(gone[0]) ? "، " : ", ") }), ...(guess && { guess }), ...(open.length > 0 && { missing: open }), ...(missing.length > 0 && { asked: missing }) };
}

/** Items that somebody turned round in the file already. */
export const turnedInFile = (data: DatasetSummary, items: string[]): MapAxis["turn"] => Object.fromEntries((data.found?.copies ?? []).filter((c) => c.turned && items.includes(c.of)).map((c) => [c.of, true]));

/** The scores of the file, which can be axes at once. One with a number such as 99 in its items waits until the person says what it means. */
const scoresOfFile = (data: DatasetSummary, base: Preparation) => scoresToTake(data, base).filter((s) => !s.score.ofScores && s.outside.length === 0);

/**
 * The axes behind the scores that the file holds, then those that the questionnaire shows, and after them those that the names of the
 * columns show. An item that somebody turned round in the file is turned round here too.
 */
function axesOfApp(data: DatasetSummary, base: Preparation, lines: string[]): (FoundAxis & Pick<MapAxis, "turn">)[] {
  const { scores = [], copies = [] } = data.found ?? {};
  // Scores and copies of items are no items themselves.
  const read = axesInText(lines, data, new Set([...base.axes.flatMap((a) => a.items), ...scores.map((s) => s.column), ...copies.map((c) => c.column)]));
  const within = (a: string[], b: string[]) => a.every((k) => b.includes(k));
  const known = scoresOfFile(data, base).map(({ score, axis }) => {
    // The plan speaks of the axis by the name that the questionnaire gives it, also when an item was left out of the score.
    const same = read.find((r) => sameKeys(r.items, axis.items)) ?? read.find((r) => within(axis.items, r.items) && axis.items.length * 2 > r.items.length && !read.some((o) => o !== r && within(o.items, r.items)));
    // The file counts an item as it is although it has a turned copy of it, so the person says which is right.
    const turn = { ...Object.fromEntries(axis.reversed.map((k) => [k, true])), ...Object.fromEntries(score.unturned.map((k) => [k, null])) };
    return { name: same?.name ?? axis.name, items: axis.items, turn, same };
  });
  const more = read.filter((r) => known.every((k) => k.same !== r && (within(k.items, r.items) || within(r.items, k.items) || !k.items.some((i) => r.items.includes(i)))));
  const placed = new Set([...known, ...more].flatMap((a) => a.items));
  const named = suggestAxes(data, base)
    .filter((a) => !a.items.some((k) => placed.has(k)))
    .map(({ name, items }) => fitted({ name, items }, data))
    .filter((a) => (a.items.length < 2 ? a.unfit : isScale(data.columns.filter((c) => a.items.includes(c.key)))));
  return [
    ...known.map(({ name, items, turn }) => ({ name, items, turn })),
    ...more.map((a) => ({ ...a, turn: turnedInFile(data, a.items) })),
    ...named.map((a) => ({ ...a, name: meaningOf(a.name, lines) ?? withoutPart(a.name), turn: turnedInFile(data, a.items) })),
  ];
}

type Look = (preparation: Preparation) => Promise<DatasetSummary>;
/** The data of a map while it is drawn: its columns so far, and the numbers for answers in words. `file` is the open file. */
export function drafting(file: DatasetSummary, base: Preparation, words: Preparation["words"], look: Look, from: Pick<Drawing, "data" | "codings"> = { data: file, codings: [] }) {
  // Only answers whose order the app knows get numbers here. The others are the person's to decide.
  const drafts = suggestCodings(file, base).filter((d) => d.answers.every((a) => a.value !== undefined));
  const at = { data: from.data, codings: from.codings };
  const show = async (axes: MapAxis[]): Promise<Preparation> => {
    const drawn = preparationWith(base, { ...at, axes }, words);
    at.data = drawn === base ? file : await look(drawn);
    return drawn;
  };
  /** Gives the answers of these columns numbers; false when there was nothing to do. */
  const code = async (keys: string[], axes: MapAxis[]): Promise<boolean> => {
    const wanted = keys.filter((k) => !codedOf(at.data, k));
    const more = drafts.flatMap((d) => {
      const columns = d.columns.filter((k) => wanted.includes(k));
      return columns.length > 0 ? [{ columns, answers: limitCoding(file, d, columns).map(({ text, value }) => ({ text, value: value ?? null })) }] : [];
    });
    if (more.length === 0) return false;
    at.codings = [...at.codings, ...more];
    await show(axes);
    return true;
  };
  return { at, texts: drafts.flatMap((d) => d.columns), show, code };
}

/** Marks the items that seem to run against their axis, so that the person is asked. An item of two axes has one answer for both. */
export function askTurns(axes: MapAxis[], found: Record<string, string[]>): void {
  const made = axes.filter((a) => !a.own);
  // The parts of an axis may go different ways, so its items are compared with those of their own part.
  const parts = made.filter((a) => !made.some((o) => o.items.length < a.items.length && o.items.every((k) => a.items.includes(k))));
  const turned = new Map<string, boolean | null>(parts.flatMap((a) => found[a.key] ?? []).map((k) => [k, null]));
  for (const a of made) for (const [k, answer] of Object.entries(a.turn)) turned.set(k, answer ?? turned.get(k) ?? null);
  for (const a of made) for (const k of a.items) if (!(k in a.turn) && turned.has(k)) a.turn[k] = turned.get(k)!;
}

/**
 * Draws a map for the open file. `look` says what the data would be with a preparation, and `against` which items of an axis seem to run
 * against the others. Neither changes anything.
 */
export async function drawMap(
  data: DatasetSummary,
  base: Preparation,
  source: MapSource,
  words: Preparation["words"],
  look: Look,
  against: (preparation: Preparation) => Promise<Record<string, string[]>> = async () => ({}),
): Promise<Drawing> {
  const { at, texts: written, show, code } = drafting(data, base, words, look);
  const isText = (key: string) => data.columns.some((c) => c.key === key && c.kind === "text");

  const axes: MapAxis[] = [];
  const keys = new Map<string, string>();
  const gone = new Map<string, string>();
  const unfit: Unfit[] = [];
  if (source.from === "ai") {
    await code(source.axes.flatMap((a) => a.items).filter(isText), []);
    const usable = new Set(itemColumns(at.data).map((c) => c.key));
    for (const axis of source.axes) {
      const numbered = (list: string[]) => [...new Set(list.map((k) => codedOf(at.data, k) ?? k))].filter((k) => usable.has(k));
      const all = numbered(axis.items);
      const known = base.axes.find((a) => sameKeys(a.items, all));
      const { items, unfit: waits = [] } = fitted({ name: axis.name, items: all }, at.data);
      if (!known) unfit.push(waits);
      if (known) {
        keys.set(axis.key, known.key);
        if (!axes.some((a) => a.key === known.key)) axes.push({ key: known.key, name: known.name, items: known.items, turn: Object.fromEntries(known.reversed.map((k) => [k, true])), own: true });
      } else if (items.length < 2 || !isScale(at.data.columns.filter((c) => items.includes(c.key)))) gone.set(axis.key, axis.name);
      else {
        const key = nextAxisKey([...base.axes, ...axes.filter((a) => !a.own).map((a) => toAxis(at.data, a))]);
        keys.set(axis.key, key);
        axes.push({ key, name: freeName(axis.name, data, [...base.axes, ...axes]), items, turn: { ...Object.fromEntries(numbered(axis.reversed).filter((k) => items.includes(k)).map((k) => [k, null])), ...turnedInFile(at.data, items) }, own: false, ...(waits.length > 0 && { unfit: waits }) });
      }
    }
  } else {
    // The names of the columns are read again once their answers are numbers.
    await code(written, []);
    const seen = axesOfApp(at.data, base, source.lines ?? []);
    unfit.push(...seen.map((a) => a.unfit ?? []));
    const found = seen.filter((a) => a.items.length > 1);
    const items = new Set(found.flatMap((a) => a.items));
    at.codings = at.codings.map((c) => ({ ...c, columns: c.columns.filter((k) => items.has(codedOf(at.data, k) ?? "")) })).filter((c) => c.columns.length > 0);
    // An axis can have the name of its score in an SPSS file, whose column goes back to its short name then (`make_room` in prepare.rs).
    const others = { ...data, columns: data.columns.filter((c) => !(c.code && data.found?.scores.some((s) => s.column === c.key))) };
    found.forEach((a) => axes.push({ key: nextAxisKey([...base.axes, ...axes.map((x) => toAxis(at.data, x))]), name: freeName(a.name, others, [...base.axes, ...axes]), items: a.items, turn: a.turn, own: false, ...(a.unfit && { unfit: a.unfit }) }));
  }
  const drawn = await show(axes);
  if (axes.some((a) => !a.own)) askTurns(axes, await against(drawn));

  const fit = (step: AiStep) => fitStep(at.data, step, (key) => keys.get(key) ?? key);
  const read = source.from === "app" ? source.hypotheses.map((h) => readHypothesis(at.data, h.text, h.kind)) : [];
  const texts = [...source.steps, ...read.flatMap((r) => r.steps.map(asStep))].filter((s) => !fit(s)).flatMap((s) => [s.outcome ?? "", ...s.variables].filter(isText));
  await code(texts, axes);

  const rows = source.hypotheses.map((h, i) => (read[i] ? rowRead(at.data, h, [], read[i]) : newRow(h)));
  let dropped = source.dropped;
  for (const step of source.steps) {
    const row = rows[step.hypothesis - 1];
    const choices = fit(step);
    if (row && choices && !row.steps.some((s) => sameChoices(s.choices, choices))) row.steps.push(newStep(choices, step.reason));
    else if (!choices) dropped += 1;
    // An axis without items in the file is what the hypothesis lacks.
    if (row && !choices && !row.lacks) row.lacks = [step.outcome, step.group, ...step.variables].flatMap((k) => gone.get(k ?? "") ?? [])[0] ?? "";
  }
  // A step and a missing column do not go together: the step would test something else.
  return { ...at, axes, rows: rows.map((r) => (r.steps.length > 0 ? { ...r, lacks: "" } : r)), names: [], dropped, unfit: allOf(unfit) };
}

/** The steps that R runs: hypotheses that share an analysis have one result. */
export const analysesIn = (steps: MapStep[]): MapStep[] => steps.filter((s, i) => steps.findIndex((o) => sameChoices(o.choices, s.choices)) === i);

/** The part of the choices that makes another test of the same columns. */
const testOf = ({ kind, method, ranks, shape }: Choices) => (kind === "correlation" ? method : kind === "compare_groups" || kind === "repeated" ? !!ranks : kind === "descriptives" ? !!shape : null);

/** Whether two steps are one analysis of the same columns. */
export function sameChoices(a: Choices, b: Choices): boolean {
  const [x, y] = [partsOf(a), partsOf(b)];
  if (a.kind === "partial" && b.kind === "partial") return sameKeys([...x.outcome, ...x.group], [...y.outcome, ...y.group]) && sameKeys(x.variables, y.variables) && besideStep(a) === besideStep(b);
  return a.kind === b.kind && testOf(a) === testOf(b) && besideStep(a) === besideStep(b) && sameKeys(x.outcome, y.outcome) && sameKeys(x.group, y.group) && sameKeys(x.variables, y.variables);
}

export const keysOf = (choices: Choices): string[] => {
  const { outcome, group, variables } = partsOf(choices);
  return [...outcome, ...group, ...variables];
};
const twiceKey = (c: Choices) => [c.outcome, c.group].sort().join("|");

/** A step with the answers that the person gave once for the whole map. */
export const answered = (choices: Choices, { once, roles, noAnswer, twice }: MapAnswers): Choices => ({
  ...choices,
  paired: once === null ? null : !once,
  // A description knows itself which of its columns hold groups.
  roles: { ...choices.roles, ...roles },
  noAnswer,
  askedTwice: twice[twiceKey(choices)] ?? null,
});

export interface MapQuestions {
  /** Items to turn round, with their axis. */
  turn: { axis: MapAxis; item: DataColumn; answer: boolean | null }[];
  once: boolean;
  /** Several rows have the same unit, and nobody has said why. `roles`: the columns that could tell its two people apart; `role`: the likely one. */
  pair: { unit: DataColumn; two: boolean; roles: DataColumn[]; role: string } | null;
  twice: { key: string; names: string[]; answer: boolean | null }[];
  askRole: DataColumn[];
  suspects: ReturnType<typeof readChoices>["suspects"];
  /** Questions without an answer. */
  open: number;
}

/** Whether the file looks as if two people answered for one unit, as long as nobody has said how the rows go together. */
export function pairIn(data: DatasetSummary, answers: Pick<MapAnswers, "role">): MapQuestions["pair"] {
  const sign = data.design || data.joined ? undefined : data.designSign;
  const unit = data.columns.find((c) => c.key === sign?.unit);
  if (!sign || !unit) return null;
  const roles = data.columns.filter((c) => c.origin === null && c.key !== unit.key && c.answers.length === 2 && c.distinct === 2);
  // Eight pupils of one school are no two people of it.
  const two = unit.valid <= 2.1 * unit.distinct;
  return { unit, two, roles, role: answers.role || (roles.some((c) => c.key === sign.role) ? sign.role! : "") };
}

/** The preparation with what the person said of rows that name one unit. The two people of a unit are put in one row after the scores of each were made. */
export function withRows(wanted: Preparation, data: DatasetSummary, answers: MapAnswers): Preparation {
  const pair = pairIn(data, answers);
  if (!pair || answers.rows === null) return wanted;
  if (answers.rows === "apart") return { ...wanted, design: { rows: "apart", unit: null } };
  const people = pair.roles.find((c) => c.key === pair.role)?.answers.map((a) => a.text);
  return people ? { ...wanted, joined: { unit: pair.unit.key, role: pair.role, first: people[0], second: people[1] }, design: designOfJoined(wanted.design, pair.unit.key) } : wanted;
}

/** What only the person can say, for the steps that are on the map now. */
export function questionsOf(map: Pick<Drawing, "data" | "axes" | "rows">, answers: MapAnswers): MapQuestions {
  const steps = map.rows.flatMap((r) => r.steps);
  const used = new Set(steps.flatMap((s) => keysOf(s.choices)));
  const column = new Map(map.data.columns.map((c) => [c.key, c]));
  const once = <T,>(list: T[], id: (x: T) => string) => list.filter((x, i) => list.findIndex((y) => id(y) === id(x)) === i);
  const turn = once(
    map.axes.filter((a) => !a.own && used.has(a.key)).flatMap((axis) => axis.items.flatMap((k) => (k in axis.turn && column.has(k) ? [{ axis, item: column.get(k)!, answer: axis.turn[k] }] : []))),
    // An item of an axis and of its part is turned round in both or in neither.
    (q) => q.item.key,
  );
  const forms = steps.map((s) => ({ s, form: readChoices(map.data, answered(s.choices, answers)) }));
  const twice = once(
    forms.filter(({ form }) => form.maybeTwice).map(({ s }) => ({ key: twiceKey(s.choices), names: [s.choices.outcome, s.choices.group].map((k) => column.get(k)?.name ?? ""), answer: answers.twice[twiceKey(s.choices)] ?? null })),
    (x) => x.key,
  );
  const askRole = once(forms.flatMap(({ s, form }) => form.askRole.filter((c) => !s.choices.roles[c.key])), (c) => c.key);
  // My data was told already how the rows of the whole file go together, and only there the answer can be changed.
  const told = map.data.design !== undefined;
  const pair = steps.length > 0 ? pairIn(map.data, answers) : null;
  const asksOnce = !told && !pair && forms.some(({ form }) => form.asGroups);
  return {
    turn,
    once: asksOnce,
    pair,
    twice,
    askRole,
    suspects: once(forms.flatMap(({ form }) => form.suspects), (s) => s.id),
    open: turn.filter((q) => q.answer === null).length + Number(asksOnce && answers.once === null) + Number(pair !== null && (answers.rows === null || (answers.rows === "mean" && !pair.role))) + twice.filter((q) => q.answer === null).length + askRole.filter((c) => !answers.roles[c.key]).length,
  };
}

/** Whether R can run the step with the answers so far. */
export const isReady = (data: DatasetSummary, step: MapStep, answers: MapAnswers) => readChoices(data, answered(step.choices, answers)).request !== null;

/** What the approved map leaves in the preparation: only the axes and the numbers that its steps use. */
export function preparationOf(base: Preparation, map: Drawing, words: Preparation["words"]): Preparation {
  const used = new Set(map.rows.flatMap((r) => r.steps.flatMap((s) => keysOf(s.choices))));
  const axes = map.axes.filter((a) => !a.own && used.has(a.key));
  const wanted = new Set([...used, ...axes.flatMap((a) => a.items)]);
  const codings = map.codings.map((c) => ({ ...c, columns: c.columns.filter((k) => wanted.has(codedOf(map.data, k) ?? "")) })).filter((c) => c.columns.length > 0);
  return preparationWith(base, { data: map.data, codings, axes }, words);
}

const DIRECTED: readonly AnalysisKind[] = ["correlation", "regression", "mediation", "nested"];

/** The direction that a hypothesis states in words. Where they leave a doubt, the person says it in the chapter. */
export function directionOf(text: string, kind: AnalysisKind): 1 | -1 | null {
  return DIRECTED.includes(kind) ? statedSign(text) : null;
}

/** An empty form of an analysis, and what may stand in each of its places. */
export interface StepForm {
  analysis: AnalysisKind;
  outcome: string;
  group: string;
  variables: string[];
}
export const formOf = (choices: Choices): StepForm => {
  const { outcome, group, variables } = partsOf(choices);
  return { analysis: choices.kind, outcome: outcome[0] ?? "", group: group[0] ?? "", variables };
};
export const readForm = (data: DatasetSummary, form: StepForm): Choices | null => {
  const needs = needsOf(form.analysis);
  return needs ? stepChoices(data, { analysis: form.analysis, outcome: form.outcome || null, group: form.group || null, variables: needs.minVariables > 0 ? form.variables : [] }) : null;
};
