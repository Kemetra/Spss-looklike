import type { AnalysisReport } from "../types/dataAnalysis";
import type { PlanResult, PlannedDesign, PlannedTest, RehearsalPlan, SamplePlan, SampleQuestion, Scale } from "../types/planning";
import { explainError } from "../i18n/dataAnalysis";
import { planningText } from "../i18n/planning";
import { formatNumber, formatP } from "./analysisReport";
import type { DesignDecision } from "./decisionPaper";
import { newId } from "./scales";

type Locale = "ar" | "en";

/** The number a person wrote, in either kind of digits; null when it is none. */
export function readNumber(text: string): number | null {
  const western = text.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[٫،]/g, ".");
  return /^-?(\d+\.?\d*|\.\d+)$/.test(western) ? Number(western) : null;
}
const whole = (text: string) => {
  const n = readNumber(text);
  return n !== null && Number.isInteger(n) ? n : null;
};

/** The people of the main sentence: for one's own size of effect, or else the medium one. */
export function mainNumber(result: PlanResult | null): number | null {
  const needed = result?.rows.filter((r) => r.table === "needed") ?? [];
  return (needed.find((r) => r.row === "own") ?? needed.find((r) => r.row === "medium"))?.values.n ?? null;
}

// ---- How many people ----------------------------------------------------------------------------

export const QUESTIONS: SampleQuestion[] = ["describe", "two_groups", "paired", "groups_twice", "many_groups", "relationship", "regression", "categories"];

/** What the person wrote. Kept as text, so that a half-written number is not lost. */
export interface SampleForm {
  question: SampleQuestion;
  effect: string;
  /** Percent of the people in the smaller of two groups. */
  share: string;
  alike: string;
  covariate: boolean;
  groups: string;
  predictors: string;
  single: boolean;
  rows: string;
  cols: string;
  population: string;
  margin: string;
  usable: string;
  available: string;
  power: string;
  alpha: string;
}

export const NO_SAMPLE: SampleForm = {
  question: "two_groups", effect: "", share: "50", alike: "0.5", covariate: false, groups: "3", predictors: "3", single: true, rows: "2", cols: "2",
  population: "", margin: "5", usable: "100", available: "", power: "80", alpha: "5",
};

/** Lowest and highest value of each field that the calculation accepts, as the person writes it. */
const LIMITS: Partial<Record<keyof SampleForm, [low: number, high: number, whole: boolean]>> = {
  share: [5, 50, false], alike: [0, 0.95, false], groups: [3, 20, true], predictors: [1, 50, true], rows: [2, 20, true], cols: [2, 20, true],
  population: [2, 4e9, true], margin: [0.5, 30, false], usable: [5, 100, false], available: [2, 1e6, true],
};

const FIELDS: Record<SampleQuestion, (keyof SampleForm)[]> = {
  describe: ["population", "margin", "usable", "available"],
  two_groups: ["effect", "share", "usable", "available"],
  paired: ["effect", "usable", "available"],
  groups_twice: ["effect", "alike", "share", "usable", "available"],
  many_groups: ["effect", "groups", "usable", "available"],
  relationship: ["effect", "usable", "available"],
  regression: ["effect", "predictors", "usable", "available"],
  categories: ["effect", "rows", "cols", "usable", "available"],
};
const OPTIONAL: (keyof SampleForm)[] = ["effect", "population", "available"];
export const fieldsOf = (question: SampleQuestion) => FIELDS[question];

/** The plan behind the form, or the field that needs another number. */
export function readSample(form: SampleForm): { plan: SamplePlan; problem: null } | { plan: null; problem: keyof SampleForm } {
  const { question } = form;
  const plan: SamplePlan = { question, alpha: Number(form.alpha) / 100, power: Number(form.power) / 100 };
  for (const field of FIELDS[question]) {
    const text = String(form[field]);
    if (text.trim() === "" && OPTIONAL.includes(field)) continue;
    const value = readNumber(text);
    const [low, high, mustBeWhole] = field === "effect" ? [0.01, ["two_groups", "paired", "groups_twice"].includes(question) ? 5 : 0.95, false] : LIMITS[field]!;
    // The direction of an expected effect does not change the number of people.
    const size = field === "effect" && value !== null ? Math.abs(value) : value;
    if (size === null || size < low || size > high || (mustBeWhole && !Number.isInteger(size))) return { plan: null, problem: field };
    const percent = field === "share" || field === "margin" || field === "usable";
    Object.assign(plan, { [field]: percent ? size / 100 : size });
  }
  if (question === "regression") plan.single = form.single;
  if (question === "groups_twice") plan.covariate = form.covariate;
  return { plan, problem: null };
}

const valueOf = (result: PlanResult, table: string, row: string, name: string) => result.rows.find((r) => r.table === table && r.row === row)?.values[name] ?? null;

/** The finished calculation in words and tables. Word shows the same. */
export function sampleReport(plan: SamplePlan, result: PlanResult, locale: Locale): AnalysisReport {
  const t = planningText[locale].sample;
  const percent = (x: number) => `${Number((100 * x).toFixed(1))}%`;
  const get = (row: string, name: string, table = "needed") => valueOf(result, table, row, name);
  const effect = (x: number | null) => (x === null ? "" : plan.question === "describe" ? `±${percent(x)}` : formatNumber("value", x));
  const rows = result.rows.filter((r) => r.table === "needed").map((r) => r.row);
  const describe = plan.question === "describe";
  const mainRow = rows.includes("own") ? "own" : describe ? "usual" : "medium";
  const n = get(mainRow, "n");
  const invite = get(mainRow, "invite");
  const spare = (plan.usable ?? 1) < 1;
  const each = get(mainRow, "each");
  const smaller = get(mainRow, "smaller");
  const larger = get(mainRow, "larger");
  const parts = each !== null ? t.each(each) : smaller !== null && larger !== null ? (smaller === larger ? t.each(smaller) : t.uneven(smaller, larger)) : "";
  const size = `${mainRow === "own" ? t.ownSize : t.sizes[mainRow]} (${t.unit(plan)} = ${effect(get(mainRow, "effect"))})`;
  const paragraphs: string[] = [];
  if (n === null) paragraphs.push(t.tooMany);
  else if (describe) paragraphs.push(t.describeAnswer(n, effect(get(mainRow, "effect")), percent(1 - plan.alpha), plan.population ?? null));
  else paragraphs.push(t.answer(n, parts, size, Math.round(plan.power * 100)));
  if (n !== null && invite !== null && spare) paragraphs.push(t.invite(invite, percent(plan.usable!)));
  if (!describe && mainRow === "medium") paragraphs.push(t.convention);

  const people = [t.people, ...(spare ? [t.toInvite] : [])];
  const groupHeads = each !== null ? [t.inEach] : smaller !== null && smaller !== larger ? [t.inSmaller, t.inLarger] : smaller !== null ? [t.inEach] : [];
  const cell = (x: number | null) => (x === null ? t.moreThan : String(x));
  const tables: AnalysisReport["tables"] = [
    {
      title: describe ? t.tables.describe : t.tables.needed,
      headers: [describe ? t.margin : t.size, ...(describe ? [] : [t.unit(plan)]), ...people, ...groupHeads],
      rows: rows.map((r) => [
        describe ? effect(get(r, "effect")) : t.sizes[r],
        ...(describe ? [] : [effect(get(r, "effect"))]),
        cell(get(r, "n")),
        ...(spare ? [cell(get(r, "invite"))] : []),
        ...(groupHeads.length === 0 ? [] : each !== null ? [cell(get(r, "each"))] : groupHeads.length === 1 ? [cell(get(r, "smaller"))] : [cell(get(r, "smaller")), cell(get(r, "larger"))]),
      ]),
    },
  ];
  if (plan.available !== undefined) {
    const seen = valueOf(result, "available", "available", "effect");
    if (describe) paragraphs.push(t.reachDescribe(plan.available, effect(seen)));
    else {
      paragraphs.push(seen === null ? t.reachNothing(plan.available) : t.reach(plan.available, `${t.unit(plan)} = ${effect(seen)}`, Math.round(plan.power * 100)));
      tables.push({
        title: t.tables.chance(plan.available),
        headers: [t.size, t.unit(plan), t.chance],
        rows: result.rows.filter((r) => r.table === "chance").map((r) => [t.sizes[r.row], effect(r.values.effect), percent(r.values.power ?? 0)]),
      });
    }
  }
  const twice = plan.question === "groups_twice";
  const footnotes = [
    describe ? t.notes.describe : t.notes.test(t.tests[plan.question](plan), percent(plan.alpha)),
    ...(describe ? [] : twice ? [t.notes.error, t.notes.twice, ...(plan.covariate ? [t.notes.covariate] : [])] : [t.notes.measurement]),
    twice ? t.notes.placesTwice : t.notes.places,
    t.notes.made(result.rVersion, result.appVersion),
  ];
  return { locale, title: t.reportTitle(t.questions[plan.question][0]), paragraphs, tables, footnotes };
}

// ---- Rehearsal ----------------------------------------------------------------------------------

/** What the person supposes to be true. The minus sign turns the direction. */
export type Truth = "none" | "small" | "medium" | "large" | "-small" | "-medium" | "-large";
export const TRUTHS: Truth[] = ["large", "medium", "small", "none", "-small", "-medium", "-large"];

export interface StudyAxis {
  id: string;
  name: string;
  /** One item stands for a measured number, such as a grade. */
  items: string;
  points: string;
  alpha: string;
}
export interface StudyGroup {
  id: string;
  name: string;
  parts: { name: string; percent: string }[];
}
export type Hypothesis =
  | { id: string; type: "pair"; first: string; second: string; truth: Truth }
  | { id: string; type: "groups"; axis: string; group: string; truth: Truth }
  | { id: string; type: "factors"; outcome: string; factors: { axis: string; truth: Truth }[] };

/** One way to collect the answers, as the person wrote it. What one choice does not use stays for when it is chosen again. */
export interface StudyDesign {
  id: string;
  inPlaces: boolean;
  people: string;
  places: string;
  each: string;
  alike: string;
  /** The questions that divide whole places, such as classes with and without a program. */
  whole: string[];
  leave: string;
  missing: string;
  /** Empty: the alpha of each axis. */
  alpha: string;
}

export interface Study {
  people: string;
  axes: StudyAxis[];
  groups: StudyGroup[];
  hypotheses: Hypothesis[];
  /** Ways to collect that are compared. Without them only `people` counts. */
  designs?: StudyDesign[];
  /** Where the chance of a comparison starts, so that the same designs give the same numbers again. */
  seed?: number;
  /** Which of the designs was chosen, and why. */
  decision?: DesignDecision;
}

export const NO_STUDY: Study = { people: "150", axes: [], groups: [], hypotheses: [] };
export const MAX_REHEARSED = 5000;
export const MAX_DESIGNS = 4;

export const newAxis = (name = "", items = 5, points = 5): StudyAxis => ({ id: newId(), name, items: String(items), points: String(points), alpha: "0.80" });

export const newDesign = (people: string): StudyDesign => ({ id: newId(), inPlaces: false, people, places: "20", each: "10", alike: "0.10", whole: [], leave: "0", missing: "0", alpha: "" });

/** A first comparison: about the same people one by one, and in places of ten. */
export const twoDesigns = (people: string): StudyDesign[] => [newDesign(people), { ...newDesign(people), inPlaces: true, places: String(Math.max(5, Math.round((whole(people) ?? 200) / 10))) }];

/** Everybody who is asked in a design; null while a number is missing. */
export function askedIn(design: StudyDesign): number | null {
  if (!design.inPlaces) return whole(design.people);
  const [places, each] = [whole(design.places), whole(design.each)];
  return places === null || each === null ? null : places * each;
}

/** The study with this number of people. A comparison keeps its designs, and gets one more with this number; null when it is full. */
export function withPeople(study: Study, people: string): Study | null {
  const { designs } = study;
  if (!designs || designs.some((d) => !d.inPlaces && d.people === people)) return { ...study, people };
  return designs.length < MAX_DESIGNS ? { ...study, people, designs: [...designs, newDesign(people)] } : null;
}

/** The axes of a saved scale, as part of a study. */
export const axesOfScale = (scale: Scale): StudyAxis[] => scale.axes.map((a) => newAxis(a.name, a.items.length, scale.max - scale.min + 1));

const isDesign = (d: Record<string, unknown>) =>
  [d.id, d.people, d.places, d.each, d.alike, d.leave, d.missing, d.alpha].every(isText) && typeof d.inPlaces === "boolean" && Array.isArray(d.whole) && d.whole.every(isText);
const isList = (x: unknown): x is Record<string, unknown>[] => Array.isArray(x) && x.every((i) => typeof i === "object" && i !== null);
const isText = (x: unknown): x is string => typeof x === "string";
const isTruth = (x: unknown): x is Truth => TRUTHS.includes(x as Truth);

/** The saved study; a new one when it cannot be read. */
export function readStudy(raw: unknown): Study {
  const s = raw as Partial<Study> | null;
  const fine =
    typeof s === "object" && s !== null && isText(s.people) &&
    isList(s.axes) && s.axes.every((a) => [a.id, a.name, a.items, a.points, a.alpha].every(isText)) &&
    isList(s.groups) && s.groups.every((g) => isText(g.id) && isText(g.name) && isList(g.parts) && g.parts.every((p) => isText(p.name) && isText(p.percent))) &&
    (s.seed === undefined || Number.isInteger(s.seed)) &&
    (s.designs === undefined || (isList(s.designs) && s.designs.length > 0 && s.designs.length <= MAX_DESIGNS && s.designs.every(isDesign))) &&
    isList(s.hypotheses) &&
    s.hypotheses.every(
      (h) =>
        isText(h.id) &&
        ((h.type === "pair" && isText(h.first) && isText(h.second) && isTruth(h.truth)) ||
          (h.type === "groups" && isText(h.axis) && isText(h.group) && isTruth(h.truth)) ||
          (h.type === "factors" && isText(h.outcome) && isList(h.factors) && h.factors.every((f) => isText(f.axis) && isTruth(f.truth)))),
    );
  if (!fine) return NO_STUDY;
  // A damaged decision goes alone.
  const { decision, ...plain } = s as Study;
  const isWhole = typeof decision === "object" && decision !== null && [decision.design, decision.why, decision.about, decision.whyAbout].every(isText);
  return isWhole ? { ...plain, decision } : plain;
}

/** The study without one axis or group; hypotheses that need it go too. */
export function without(study: Study, id: string): Study {
  return {
    ...study,
    axes: study.axes.filter((a) => a.id !== id),
    groups: study.groups.filter((g) => g.id !== id),
    ...(study.designs && { designs: study.designs.map((d) => ({ ...d, whole: d.whole.filter((g) => g !== id) })) }),
    hypotheses: study.hypotheses.flatMap((h): Hypothesis[] => {
      if (h.type === "pair") return h.first === id || h.second === id ? [] : [h];
      if (h.type === "groups") return h.axis === id || h.group === id ? [] : [h];
      const factors = h.factors.filter((f) => f.axis !== id);
      return h.outcome === id || factors.length === 0 ? [] : [{ ...h, factors }];
    }),
  };
}

const SIZES = { r: { small: 0.1, medium: 0.3, large: 0.5 }, d: { small: 0.2, medium: 0.5, large: 0.8 }, eta: { small: 0.01, medium: 0.06, large: 0.14 } };
export function sizeOf(truth: Truth, unit: keyof typeof SIZES): number {
  if (truth === "none") return 0;
  const size = truth.replace("-", "") as "small" | "medium" | "large";
  return SIZES[unit][size] * (truth.startsWith("-") ? -1 : 1);
}

/** A relationship whose size already follows from a regression in the study. */
export const followsFrom = (study: Study, h: Hypothesis) =>
  h.type === "pair" ? study.hypotheses.findIndex((o) => o.type === "factors" && (o.outcome === h.first || o.outcome === h.second)) : -1;

export type StudyProblem = { code: "people" | "axes" | "axisName" | "axisNumbers" | "groupName" | "groupParts" | "groupSum" | "hypotheses" | "sameTwice" | "repeated" | "designPeople" | "designNumbers"; design?: number; name?: string };

/** What each row of the result is about: a hypothesis and, for a regression, one of its factors. */
export interface Tested {
  hypothesis: number;
  factor: number | null;
  unit: "r" | "beta" | "d" | "eta";
  /** Nothing was supposed, or it follows from another hypothesis. */
  truth: Truth | null;
}

/** A design as numbers, or what is wrong with it. */
function readDesign(study: Study, d: StudyDesign): PlannedDesign | "designPeople" | "designNumbers" {
  const people = askedIn(d);
  const places = d.inPlaces ? whole(d.places) : null;
  if (people === null || people < 10 || people > MAX_REHEARSED || (places !== null && (places < 5 || places > 1000 || people / places < 2))) return "designPeople";
  const [alike, leave, missing] = [d.inPlaces ? readNumber(d.alike) : 0, readNumber(d.leave), readNumber(d.missing)];
  const alpha = d.alpha.trim() === "" ? null : readNumber(d.alpha);
  const fine = alike !== null && alike >= 0 && alike <= 0.5 && leave !== null && leave >= 0 && leave <= 90 && missing !== null && missing >= 0 && missing <= 50;
  if (!fine || (d.alpha.trim() !== "" && (alpha === null || alpha < 0.3 || alpha > 0.97))) return "designNumbers";
  return { people, places, alike, leave: leave / 100, missing: missing / 100, alpha, whole: d.inPlaces ? study.groups.flatMap((g, i) => (d.whole.includes(g.id) ? [i] : [])) : [] };
}

/** The plan behind the study, or what is still missing. */
export function readRehearsal(study: Study, seed: number): { plan: RehearsalPlan; tested: Tested[]; problem: null } | { plan: null; problem: StudyProblem } {
  const stop = (code: StudyProblem["code"], name?: string) => ({ plan: null, problem: { code, name } });
  const { designs } = study;
  const people = designs ? askedIn(designs[0]) : whole(study.people);
  if (!designs && (people === null || people < 10 || people > MAX_REHEARSED)) return stop("people");
  if (study.axes.length === 0) return stop("axes");
  const axes = [];
  for (const [i, a] of study.axes.entries()) {
    const [items, points, alpha] = [whole(a.items), whole(a.points), readNumber(a.alpha)];
    if (!a.name.trim() || study.axes.some((o, j) => j < i && o.name.trim() === a.name.trim())) return stop("axisName", a.name);
    if (items === null || items < 1 || items > 80) return stop("axisNumbers", a.name);
    // A measured number has no answer options and no reliability of its items.
    if (items === 1) {
      axes.push({ items, points: 5, alpha: 0.8 });
      continue;
    }
    if (points === null || points < 2 || points > 11 || alpha === null || alpha < 0.3 || alpha > 0.97) return stop("axisNumbers", a.name);
    axes.push({ items, points, alpha });
  }
  const groups = [];
  for (const g of study.groups) {
    const shares = g.parts.map((p) => readNumber(p.percent));
    if (!g.name.trim()) return stop("groupName");
    if (g.parts.length < 2 || g.parts.some((p) => !p.name.trim()) || shares.some((s) => s === null || s < 1)) return stop("groupParts", g.name);
    const sum = shares.reduce<number>((n, s) => n + s!, 0);
    if (Math.abs(sum - 100) > 1) return stop("groupSum", g.name);
    groups.push(shares.map((s) => s! / sum));
  }
  if (study.hypotheses.length === 0) return stop("hypotheses");
  const at = (id: string) => study.axes.findIndex((a) => a.id === id);
  const tests: PlannedTest[] = [];
  const tested: Tested[] = [];
  const seen = new Set<string>();
  for (const [i, h] of study.hypotheses.entries()) {
    const name = String(i + 1);
    let id: string;
    if (h.type === "pair") {
      if (h.first === h.second) return stop("sameTwice", name);
      const follows = followsFrom(study, h) >= 0;
      tests.push({ type: "pair", first: at(h.first), second: at(h.second), size: sizeOf(h.truth, "r") });
      tested.push({ hypothesis: i, factor: null, unit: "r", truth: follows ? null : h.truth });
      id = `pair:${[h.first, h.second].sort().join()}`;
    } else if (h.type === "groups") {
      const group = study.groups.findIndex((g) => g.id === h.group);
      const unit = groups[group].length === 2 ? "d" : "eta";
      tests.push({ type: "groups", axis: at(h.axis), group, size: sizeOf(h.truth, unit) });
      tested.push({ hypothesis: i, factor: null, unit, truth: h.truth });
      id = `groups:${h.axis}:${h.group}`;
    } else {
      const factors = h.factors.map((f) => f.axis);
      if (factors.includes(h.outcome) || new Set(factors).size < factors.length) return stop("sameTwice", name);
      tests.push({ type: "factors", outcome: at(h.outcome), factors: factors.map(at), sizes: h.factors.map((f) => sizeOf(f.truth, "r")) });
      h.factors.forEach((f, n) => tested.push({ hypothesis: i, factor: n, unit: "beta", truth: f.truth }));
      // One axis cannot get its truth from two regressions.
      id = `factors:${h.outcome}`;
    }
    if (seen.has(id)) return stop("repeated", name);
    seen.add(id);
  }
  const planned: PlannedDesign[] = [];
  for (const [i, d] of (designs ?? []).entries()) {
    const read = readDesign(study, d);
    if (typeof read === "string") return { plan: null, problem: { code: read, design: i } };
    planned.push(read);
  }
  return { plan: { people: people!, seed, axes, groups, tests, ...(designs && { designs: planned }) }, tested, problem: null };
}

/** A hypothesis in words, such as "Satisfaction differs by gender". */
export function sayTested(study: Study, tested: Tested, locale: Locale): string {
  const t = planningText[locale].rehearsal;
  const axis = (id: string) => study.axes.find((a) => a.id === id)?.name.trim() ?? "";
  const h = study.hypotheses[tested.hypothesis];
  const text =
    h.type === "pair" ? t.say.pair(axis(h.first), axis(h.second))
    : h.type === "groups" ? t.say.groups(axis(h.axis), study.groups.find((g) => g.id === h.group)?.name.trim() ?? "")
    : t.say.factor(axis(h.factors[tested.factor ?? 0].axis), axis(h.outcome));
  return `${tested.hypothesis + 1}. ${text}`;
}

/** A factor without an effect of its own, beside one that has an effect and is measured with error: part of that effect goes to it. */
function besideAnother(study: Study, tested: Tested): boolean {
  const h = study.hypotheses[tested.hypothesis];
  return h.type === "factors" && h.factors.some((f, i) => i !== tested.factor && f.truth !== "none" && whole(study.axes.find((a) => a.id === f.axis)?.items ?? "") !== 1);
}
/** What to expect where nothing was supposed. */
const falseAlarms = (study: Study, nothing: Tested[], t: { falseAlarm: string; falseAlarmBeside: string }) => [
  ...(nothing.some((x) => !besideAnother(study, x)) ? [t.falseAlarm] : []),
  ...(nothing.some((x) => besideAnother(study, x)) ? [t.falseAlarmBeside] : []),
];

export type Verdict = "enough" | "maybe" | "weak" | "nothing" | "beside";
export const verdictOf = (truth: number, found: number): Verdict => (Math.abs(truth) < 1e-9 ? "nothing" : found >= 80 ? "enough" : found >= 50 ? "maybe" : "weak");

const about = (x: number) => `${Math.round(x)}%`;
/** A share with what repeated chance adds or takes. The error is never shown as nothing. */
const aboutWith = (x: number, error: number | null) => (error === null ? about(x) : `${about(x)} (±${Math.max(1, Math.round(error))})`);
const inUnit = (x: number | null, unit: Tested["unit"]) => (x === null ? "" : formatNumber(unit, unit === "eta" ? Math.abs(x) : x));

/** The designs side by side: what differs between them, how often each finds what was supposed, and how exactly. */
function designsReport(study: Study, tested: Tested[], result: PlanResult, locale: Locale): AnalysisReport {
  const t = planningText[locale].rehearsal;
  const w = t.designs;
  const designs = study.designs!;
  const get = (table: string, row: string | number, name: string) => valueOf(result, table, String(row), name);
  const at = (d: number, row: number, name: string) => get(`design:${d + 1}`, row + 1, name);
  const names = designs.map((_, d) => w.name(d));
  const lines = tested.map((x, i) => ({ x, i, name: sayTested(study, x, locale), truth: at(0, i, "truth") ?? 0 }));
  const real = lines.filter((l) => Math.abs(l.truth) >= 1e-9);
  const found = (d: number, i: number) => at(d, i, "found") ?? 0;
  const enough = designs.map((_, d) => real.filter((l) => found(d, l.i) >= 80).length);
  const pairs = designs.flatMap((_, b) => designs.slice(0, b).map((_, a) => [a, b] as const));
  const change = (a: number, b: number, i: number, name: string) => get(`design_change:${a + 1}:${b + 1}`, i + 1, name);
  const clear = real
    .flatMap((l) => pairs.filter(([a, b]) => change(a, b, l.i, "clear") === 1).map(([a, b]) => ({ l, a, b, by: change(a, b, l.i, "change") ?? 0 })))
    .sort((p, q) => Math.abs(q.by) - Math.abs(p.by))[0];
  const paragraphs: string[] = [];
  if (real.length === 0) paragraphs.push(w.onlyNothing);
  else {
    const reached = w.enough(names.map((name, d) => ({ name, found: enough[d] })), real.length);
    paragraphs.push(reached);
    if (clear) {
      const [more, less] = clear.by > 0 ? [clear.b, clear.a] : [clear.a, clear.b];
      const share = (d: number) => aboutWith(found(d, clear.l.i), at(d, clear.l.i, "found_error"));
      const clearest = w.clearest(clear.l.name, names[more], share(more), names[less], share(less));
      // The same count for every design says nothing about which one to take, so it comes second.
      if (enough.every((n) => n === enough[0])) paragraphs.unshift(clearest);
      else paragraphs.push(clearest);
    } else if (designs.length > 1) paragraphs.push(w.same);
    if (designs.some((_, d) => real.some((l) => Math.abs(found(d, l.i) - 80) <= (at(d, l.i, "found_error") ?? 0)))) paragraphs.push(w.near);
  }
  paragraphs.push(...falseAlarms(study, lines.filter((l) => !real.includes(l)).map((l) => l.x), t.result));
  designs.forEach((_, d) => {
    const failed = Math.max(...lines.map((l) => at(d, l.i, "failed") ?? 0));
    if (failed >= 1) paragraphs.push(w.failed(names[d], about(failed)));
  });

  const percent = (text: string) => `${readNumber(text)}%`;
  const left = (d: number) => {
    const n = lines.map((l) => Math.round(at(d, l.i, "n") ?? 0));
    const [low, high] = [Math.min(...n), Math.max(...n)];
    return low === high ? String(low) : t.result.between(String(low), String(high));
  };
  const inPlaces = designs.some((d) => d.inPlaces);
  const differs = [
    [w.reach, ...designs.map((d) => (d.inPlaces ? w.placesOf(whole(d.places)!, whole(d.each)!) : w.alone))],
    [w.people, ...designs.map((d) => String(askedIn(d)))],
    ...(inPlaces ? [[w.alike, ...designs.map((d) => (d.inPlaces ? formatNumber("alpha", readNumber(d.alike)) : ""))]] : []),
    ...(inPlaces ? study.groups.map((g) => [w.divides(g.name.trim()), ...designs.map((d) => (!d.inPlaces ? "" : d.whole.includes(g.id) ? w.whole : w.inside))]) : []),
    ...(designs.some((d) => readNumber(d.leave)) ? [[w.leave, ...designs.map((d) => percent(d.leave))]] : []),
    ...(designs.some((d) => readNumber(d.missing)) ? [[w.missing, ...designs.map((d) => percent(d.missing))]] : []),
    ...(designs.some((d) => d.alpha.trim()) ? [[w.alpha, ...designs.map((d) => (d.alpha.trim() ? formatNumber("alpha", readNumber(d.alpha)) : w.asWritten))]] : []),
    [w.left, ...designs.map((_, d) => left(d))],
    [w.times, ...designs.map((_, d) => String(get("designs", d + 1, "times") ?? ""))],
  ];
  const supposed = (l: (typeof lines)[number]) => (l.x.truth === null ? t.result.follows(inUnit(l.truth, l.x.unit)) : t.truths[l.x.truth]);
  const range = (d: number, l: (typeof lines)[number]) => {
    const [low, high] = [at(d, l.i, "low"), at(d, l.i, "high")];
    // The two ends of eta squared have no order once the direction is dropped.
    return l.x.unit === "eta" || low === null || high === null ? "" : t.result.between(inUnit(low, l.x.unit), inUnit(high, l.x.unit));
  };
  const signed = (x: number) => (Math.round(x) === 0 ? "0" : `${x > 0 ? "+" : "−"}${Math.abs(Math.round(x))}`);
  const ranged = lines.filter((l) => l.x.unit !== "eta");
  const ends = Math.max(...designs.flatMap((_, d) => ranged.map((l) => at(d, l.i, "ends_error") ?? 0)));
  return {
    locale,
    title: t.result.title,
    paragraphs,
    tables: [
      { title: w.foundTitle, headers: [t.result.hypothesis, t.result.supposed, ...names], rows: lines.map((l) => [l.name, supposed(l), ...designs.map((_, d) => aboutWith(found(d, l.i), at(d, l.i, "found_error")))]) },
      ...(designs.length > 1
        ? [{
            title: w.changeTitle(names[0]),
            headers: [t.result.hypothesis, ...names.slice(1)],
            rows: lines.map((l) => [l.name, ...names.slice(1).map((_, d) => `${signed(change(0, d + 1, l.i, "change") ?? 0)} (±${Math.max(1, Math.round(change(0, d + 1, l.i, "change_error") ?? 0))})`)]),
          }]
        : []),
      {
        title: w.exactTitle,
        headers: [t.result.hypothesis, t.result.unit, t.result.truth, ...names],
        rows: lines.map((l) => [l.name, t.units[l.x.unit], inUnit(l.truth, l.x.unit), ...designs.map((_, d) => range(d, l))]),
      },
      { title: w.differTitle, headers: [w.what, ...names], rows: differs },
    ],
    footnotes: [t.result.rounding, ...(ranged.length > 0 ? [w.ends(formatNumber("r", ends))] : []), ...(ranged.length < lines.length ? [w.noEnds] : []), w.how, ...(inPlaces ? [w.howPlaces] : []), ...(study.seed === undefined ? [] : [w.start(study.seed)])],
  };
}

/** Why a rehearsal could not be made. What is wrong with one design names it. */
export function explainRehearsal(error: unknown, locale: Locale): string {
  const { errors, rehearsal } = planningText[locale];
  const [, code, detail] = (error instanceof Error ? error.message : String(error)).split("|");
  if (code === "r_timeout") return errors.rehearsal_timeout;
  const design = ["few_in_design", "too_alike", "clash_in_places", "clash_inside"].includes(code) ? Number(detail) : 0;
  return (design >= 1 ? `${rehearsal.designs.name(design - 1)}: ` : "") + explainError(error, locale);
}

/** What the rehearsals showed. Every title says that the answers were invented. There is no way to save it. */
export function rehearsalReport(study: Study, tested: Tested[], result: PlanResult, locale: Locale): AnalysisReport {
  if (study.designs) return designsReport(study, tested, result, locale);
  const t = planningText[locale].rehearsal;
  const get = (table: string, row: string | number, name: string) => valueOf(result, table, String(row), name);
  const people = get("run", "run", "n") ?? 0;
  const times = get("run", "run", "times") ?? 0;
  const lines = tested.map((x, i) => {
    const at = i + 1;
    const truth = get("tests", at, "truth") ?? 0;
    const found = get("tests", at, "found") ?? 0;
    const verdict = verdictOf(truth, found);
    return { x, at, name: sayTested(study, x, locale), truth, found, verdict, meaning: t.verdicts[verdict === "nothing" && besideAnother(study, x) ? "beside" : verdict] };
  });
  const sizes = result.rows.filter((r) => r.table === "sizes").map((r) => Number(r.row));
  const sizeTable = (n: number) => (n === people ? "tests" : `size:${n}`);
  const foundAt = (n: number, at: number) => get(sizeTable(n), at, "found") ?? 0;
  const columns = [...sizes, people].sort((a, b) => a - b);
  const real = lines.filter((l) => l.verdict !== "nothing");
  const enoughAt = columns.find((n) => real.every((l) => foundAt(n, l.at) >= 80));
  const short = real.filter((l) => l.verdict !== "enough");
  const number = inUnit;
  const paragraphs = [
    real.length === 0 ? t.result.onlyNothing(people) : short.length === 0 ? t.result.enough(people) : t.result.short(people, short.length, real.length),
    ...(short.length > 0 ? [enoughAt === undefined ? t.result.never(columns[columns.length - 1]) : t.result.enoughAt(enoughAt)] : []),
    ...falseAlarms(study, lines.filter((l) => l.verdict === "nothing").map((l) => l.x), t.result),
  ];
  const alphas = study.axes.flatMap((a, i) => {
    const typical = get("alpha", i + 1, "typical");
    return typical === null ? [] : [[a.name, formatNumber("alpha", typical), formatNumber("alpha", get("alpha", i + 1, "once"))]];
  });
  return {
    locale,
    title: t.result.title,
    paragraphs,
    tables: [
      {
        title: t.result.main(people, times),
        headers: [t.result.hypothesis, t.result.supposed, t.result.found, t.result.verdict],
        rows: lines.map((l) => [l.name, l.x.truth === null ? t.result.follows(number(l.truth, l.x.unit)) : t.truths[l.x.truth], aboutWith(l.found, get("tests", l.at, "found_error")), l.meaning]),
      },
      {
        title: t.result.others,
        headers: [t.result.hypothesis, ...columns.map((n) => t.result.withPeople(n))],
        rows: lines.map((l) => [l.name, ...columns.map((n) => aboutWith(foundAt(n, l.at), get(sizeTable(n), l.at, "found_error")))]),
      },
      {
        title: t.result.once,
        headers: [t.result.hypothesis, t.result.unit, t.result.truth, t.result.foundOnce, "p", t.result.decision, t.result.usual],
        rows: lines.map((l) => {
          const [estimate, p] = [get("tests", l.at, "once"), get("tests", l.at, "once_p")];
          const clear = p !== null && p < 0.05;
          const right = l.verdict === "nothing" ? !clear : clear && Math.sign(estimate ?? 0) === Math.sign(l.truth);
          return [
            l.name, t.units[l.x.unit], number(l.truth, l.x.unit), number(estimate, l.x.unit), p === null ? "" : formatP(p),
            clear ? (right ? t.result.right : l.verdict === "nothing" ? t.result.alarm : t.result.opposite) : right ? t.result.rightlyNot : t.result.missed,
            // The two ends of eta squared have no order once the direction is dropped.
            l.x.unit === "eta" ? "" : t.result.between(number(get("tests", l.at, "low"), l.x.unit), number(get("tests", l.at, "high"), l.x.unit)),
          ];
        }),
      },
      ...(alphas.length > 0 ? [{ title: t.result.alpha, headers: [t.result.axis, t.result.typical, t.result.foundOnce], rows: alphas }] : []),
    ],
    footnotes: [t.result.weaker, t.result.how, t.result.rounding],
  };
}

/** An axis of one item is a number that was measured, and has no alpha. */
export const isScale = (axis: StudyAxis) => whole(axis.items) !== 1;

/** A complete example, so that the first rehearsal is one press away. */
export function exampleStudy(locale: Locale): Study {
  const w = planningText[locale].rehearsal.example;
  const [a, b, c] = [newAxis(w.axes[0], 8), newAxis(w.axes[1], 6), newAxis(w.axes[2], 10)];
  const group: StudyGroup = { id: newId(), name: w.group, parts: [{ name: w.parts[0], percent: "50" }, { name: w.parts[1], percent: "50" }] };
  return {
    people: "120",
    axes: [a, b, c],
    groups: [group],
    hypotheses: [
      { id: newId(), type: "pair", first: a.id, second: b.id, truth: "medium" },
      { id: newId(), type: "factors", outcome: c.id, factors: [{ axis: a.id, truth: "medium" }, { axis: b.id, truth: "small" }] },
      { id: newId(), type: "groups", axis: a.id, group: group.id, truth: "none" },
    ],
  };
}
