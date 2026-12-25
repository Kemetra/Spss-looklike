import type { Printed, PublishedCheck, PublishedRequest, StudyKind } from "../types/dataAnalysis";
import { plain } from "./thesisNumbers";

/** What the person typed from a published study, as text until it is calculated. */
export interface PublishedDraft {
  mode: "groups" | "matrix" | "checks" | "studies" | "model";
  source: string;
  measure: string;
  groups: { name: string; mean: string; sd: string; people: string }[];
  measures: string[];
  /** Below the diagonal: `r[2][0]` is the third measure with the first. */
  r: string[][];
  sds: string[];
  people: string;
  lines: string;
  matters: string;
  /** What each study gives; its numbers are kept for each kind apart. */
  kind: StudyKind;
  studies: { name: string; numbers: string[] }[];
  /** For a model: each study with its correlations, in the order of `pairsOf`; empty where it left one out. */
  tables: { name: string; people: string; r: string[] }[];
  /** "0>2": an arrow from the first measure to the third. */
  arrows: string[];
}

/** The numbers that each kind of study needs, in the order of `StudyKind` in `published.rs`. */
export const STUDY_NUMBERS = {
  means: ["mean1", "sd1", "people1", "mean2", "sd2", "people2"],
  correlations: ["r", "people"],
  events: ["events1", "people1", "events2", "people2"],
  differences: ["difference", "low", "high"],
  ratios: ["ratio", "low", "high"],
} as const satisfies Record<StudyKind, readonly string[]>;
export type StudyNumber = (typeof STUDY_NUMBERS)[StudyKind][number];
export const STUDY_KINDS = Object.keys(STUDY_NUMBERS) as StudyKind[];
export const emptyStudy = () => ({ name: "", numbers: [] as string[] });

export const emptyTable = () => ({ name: "", people: "", r: [] as string[] });
/** Each pair of measures once: the second with the first, the third with the first, the third with the second. */
export const pairsOf = (count: number) => Array.from({ length: count }, (_, i) => Array.from({ length: i }, (_, j) => [i, j] as const)).flat();

export type PublishedProblem = "measure" | "names" | "same" | "number" | "r" | "sds" | "people" | "lines" | "matters" | "interval" | "ratio" | "events" | "few" | "three" | "arrows" | "alone" | "circle" | "pair";

const EMPTY_GROUP = { name: "", mean: "", sd: "", people: "" };
export const emptyGroup = () => ({ ...EMPTY_GROUP });
export const NO_PUBLISHED: PublishedDraft = {
  mode: "groups", source: "", measure: "", groups: [EMPTY_GROUP, EMPTY_GROUP], measures: ["", "", ""], r: [[], [""], ["", ""]], sds: ["", "", ""], people: "", lines: "", matters: "", kind: "means", studies: [emptyStudy(), emptyStudy(), emptyStudy()], tables: [emptyTable(), emptyTable(), emptyTable()], arrows: [],
};
/** Mirrors the limits in `published.rs`. */
export const MAX_GROUPS = 20;
export const MAX_MEASURES = 15;
export const MAX_STUDIES = 200;
export const MAX_MODEL_MEASURES = 8;
export const MAX_TABLES = 60;

/** A number in Western or Arabic digits, with a point or a comma; null when it is not one. */
export function readTyped(text: string): number | null {
  const s = plain(text).trim().replace(/^([-+]?\d*)[,،](\d+)$/, "$1.$2");
  return /^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(s) ? Number(s) : null;
}

const isPeople = (n: number | null): n is number => n !== null && Number.isInteger(n) && n > 0;

const printed = (text: string): Printed => ({ value: Number(text), half: 0.5 * 10 ** -(text.split(".")[1]?.length ?? 0) });

const NUMBER = String.raw`[-+]?(?:\d+(?:\.\d+)?|\.\d+)`;
const COMMA = String.raw`\s*[,،;؛]\s*`;
const START = String.raw`(?<![\p{L}\p{N}])`;
/** What may stand between a statistic and its p-value, such as an effect size, but not another test. */
const BETWEEN = String.raw`(?:(?![\p{L}\p{N}]\s*\()[^\n]){0,40}?`;
const TEST = new RegExp(
  `${START}(t|f|r|z|χ2|x2|chi2|chi-square|ت|ف|ر|ز|كا2)\\s*(?:\\(\\s*(\\d+(?:\\.\\d+)?)(?:${COMMA}(n\\s*=\\s*)?(\\d+(?:\\.\\d+)?))?\\s*\\))?\\s*=\\s*(${NUMBER})${BETWEEN}${START}(?:p|sig\\.?|الدلالة|الاحتمالية)\\s*([<>=≤≥])\\s*(\\d*\\.\\d+|[01])(?![.\\d])`,
  "giu",
);
const MEAN = new RegExp(
  `${START}(?:m|mean|م|المتوسط)\\s*=\\s*(${NUMBER})(?:${COMMA}(?:sd|ع|الانحراف المعياري)\\s*=\\s*${NUMBER})?${COMMA}(?:n|ن|العدد)\\s*=\\s*(\\d+)(?:${COMMA}(?:items|الفقرات|فقرات)\\s*=\\s*(\\d+))?`,
  "giu",
);
const STATISTICS: Record<string, Extract<PublishedCheck, { type: "test" }>["statistic"]> = {
  t: "t", ت: "t", f: "f", ف: "f", r: "r", ر: "r", z: "z", ز: "z", χ2: "chi_square", x2: "chi_square", chi2: "chi_square", "chi-square": "chi_square", كا2: "chi_square",
};

/** The results in pasted lines, and the lines that hold none. */
export function readChecks(text: string): { checks: PublishedCheck[]; unread: string[] } {
  const checks: PublishedCheck[] = [];
  const unread: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = plain(raw).replace(/\s+/g, " ").trim();
    if (!line) continue;
    const before = checks.length;
    let left = line;
    for (const m of line.matchAll(TEST)) {
      const statistic = STATISTICS[m[1].toLowerCase()];
      // The second number of a chi-square is the number of people, not degrees of freedom.
      const [df1, df2] = [m[2], m[3] || statistic === "chi_square" ? undefined : m[4]].map((d) => (d === undefined ? null : Number(d)));
      const value = printed(m[5]);
      const degrees = statistic === "z" ? df1 === null : df1 !== null && df1 > 0 && (statistic === "f") === (df2 !== null && df2 > 0);
      const possible = statistic === "r" ? Math.abs(value.value) <= 1 : statistic === "t" || statistic === "z" || value.value >= 0;
      if (!degrees || !possible) continue;
      left = left.replace(m[0], "");
      const relation = "<≤".includes(m[6]) ? -1 : ">≥".includes(m[6]) ? 1 : 0;
      checks.push({ type: "test", text: m[0], statistic, value, df1, df2, p: printed(m[7]), relation });
    }
    for (const m of line.matchAll(MEAN)) {
      left = left.replace(m[0], "");
      if (Number(m[2]) > 0 && Number(m[3] ?? 1) > 0) checks.push({ type: "mean", text: m[0], value: printed(m[1]), people: Number(m[2]), items: Number(m[3] ?? 1) });
    }
    // A line with one result that was read and another that was not is shown too.
    if (checks.length === before || /=\s*[-+]?[\d.]/.test(left)) unread.push(raw.trim());
  }
  return { checks, unread };
}

/** What is wrong with the numbers of one study, if anything. */
function studyProblem(kind: StudyKind, numbers: (number | null)[]): PublishedProblem | null {
  if (numbers.some((n) => n === null)) return "number";
  const n = numbers as number[];
  const people = (v: number, least: number) => Number.isInteger(v) && v >= least;
  switch (kind) {
    case "means":
      return n[1] < 0 || n[4] < 0 ? "number" : people(n[2], 2) && people(n[5], 2) ? null : "people";
    case "correlations":
      return Math.abs(n[0]) >= 1 ? "r" : !people(n[1], 1) ? "people" : n[1] < 4 ? "few" : null;
    case "events":
      return !people(n[1], 1) || !people(n[3], 1) ? "people" : people(n[0], 0) && people(n[2], 0) && n[0] <= n[1] && n[2] <= n[3] ? null : "events";
    default:
      return kind === "ratios" && n[1] <= 0 ? "ratio" : n[1] < n[2] && n[1] <= n[0] && n[0] <= n[2] ? null : "interval";
  }
}

const arrowsOf = (draft: PublishedDraft) => draft.arrows.map((a) => a.split(">").map(Number) as [from: number, to: number]);

/** Every measure takes part, and no arrow leads back to where it came from. */
function arrowProblem(arrows: [from: number, to: number][], count: number): PublishedProblem | null {
  if (arrows.length === 0) return "arrows";
  let left = Array.from({ length: count }, (_, i) => i);
  if (left.some((i) => !arrows.some((a) => a.includes(i)))) return "alone";
  while (left.length > 0) {
    const waits = left.filter((j) => arrows.some(([from, to]) => to === j && left.includes(from)));
    if (waits.length === left.length) return "circle";
    left = waits;
  }
  return null;
}

function readModel(draft: PublishedDraft, names: string[]): Extract<PublishedRequest["numbers"], { type: "model" }> | PublishedProblem {
  if (names.length < 3) return "three";
  const pairs = pairsOf(names.length);
  const typed = draft.tables.filter((s) => s.name.trim() || s.people.trim() || pairs.some((_, p) => s.r[p]?.trim()));
  const studies = typed.map((s) => s.name.trim());
  if (typed.length < 2 || studies.some((n) => !n)) return "names";
  if (new Set(studies).size < studies.length) return "same";
  const tables = [];
  for (const [i, s] of typed.entries()) {
    const values = pairs.map((_, p) => ((s.r[p] ?? "").trim() === "" ? null : (readTyped(s.r[p]) ?? NaN)));
    if (values.some(Number.isNaN) || values.every((v) => v === null)) return "number";
    if (values.some((v) => v !== null && Math.abs(v) >= 1)) return "r";
    const people = readTyped(s.people);
    if (!isPeople(people)) return "people";
    if (people < 4) return "few";
    tables.push({ name: studies[i], people, correlations: names.slice(1).map((_, row) => values.filter((_, p) => pairs[p][0] === row + 1)) });
  }
  // The answer needs one number at least for each pair.
  if (pairs.some((_, p) => typed.every((s) => !s.r[p]?.trim()))) return "pair";
  const arrows = arrowsOf(draft);
  return arrowProblem(arrows, names.length) ?? { type: "model", names, tables, arrows };
}

/** The request for what was typed, or the first thing that is missing. */
export function readPublished(draft: PublishedDraft): { request: PublishedRequest } | { problem: PublishedProblem } {
  const source = draft.source.trim();
  const unusable = (names: string[]): PublishedProblem | null => (names.some((n) => !n) ? "names" : new Set(names).size < names.length ? "same" : null);
  if (draft.mode === "checks") {
    const { checks } = readChecks(draft.lines);
    return checks.length > 0 ? { request: { source, matters: null, numbers: { type: "checks", checks } } } : { problem: "lines" };
  }
  if (draft.mode === "studies") {
    const measure = draft.measure.trim();
    if (!measure) return { problem: "measure" };
    // Rows that were left empty are no studies.
    const typed = draft.studies.filter((s) => s.name.trim() || STUDY_NUMBERS[draft.kind].some((_, i) => s.numbers[i]?.trim()));
    const names = typed.map((s) => s.name.trim());
    const wrong = typed.length < 2 ? "names" : unusable(names);
    if (wrong) return { problem: wrong };
    const studies = [];
    for (const [i, s] of typed.entries()) {
      const numbers = STUDY_NUMBERS[draft.kind].map((_, j) => readTyped(s.numbers[j] ?? ""));
      const found = studyProblem(draft.kind, numbers);
      if (found) return { problem: found };
      studies.push({ name: names[i], numbers: numbers as number[] });
    }
    return { request: { source, matters: null, numbers: { type: "studies", measure, kind: draft.kind, studies } } };
  }
  if (draft.mode === "groups") {
    const measure = draft.measure.trim();
    if (!measure) return { problem: "measure" };
    const names = draft.groups.map((g) => g.name.trim());
    const wrong = unusable(names);
    if (wrong) return { problem: wrong };
    const groups = [];
    for (const [i, g] of draft.groups.entries()) {
      const [mean, sd, people] = [g.mean, g.sd, g.people].map(readTyped);
      if (mean === null || sd === null || sd < 0) return { problem: "number" };
      if (!isPeople(people) || people < 2) return { problem: "people" };
      groups.push({ name: names[i], mean, sd, people });
    }
    const matters = draft.matters.trim() === "" ? null : readTyped(draft.matters);
    if (draft.matters.trim() !== "" && !(matters !== null && matters > 0)) return { problem: "matters" };
    return { request: { source, matters, numbers: { type: "groups", measure, groups } } };
  }
  const names = draft.measures.map((m) => m.trim());
  const wrong = unusable(names);
  if (wrong) return { problem: wrong };
  if (draft.mode === "model") {
    const model = readModel(draft, names);
    return typeof model === "string" ? { problem: model } : { request: { source, matters: null, numbers: model } };
  }
  const correlations: number[][] = [];
  for (const row of draft.r.slice(1)) {
    const values = row.map(readTyped);
    if (values.some((v) => v === null)) return { problem: "number" };
    if (values.some((v) => Math.abs(v!) >= 1)) return { problem: "r" };
    correlations.push(values as number[]);
  }
  const given = draft.sds.filter((s) => s.trim() !== "");
  if (given.length > 0 && given.length < names.length) return { problem: "sds" };
  const sds = given.map(readTyped);
  if (sds.some((s) => s === null || s <= 0)) return { problem: "number" };
  const people = readTyped(draft.people);
  if (!isPeople(people)) return { problem: "people" };
  return { request: { source, matters: null, numbers: { type: "matrix", names, correlations, sds: sds as number[], people } } };
}

/** The draft with one more measure at the end, or without one of them. The new pairs come after the others. */
export const addMeasure = (d: PublishedDraft): Partial<PublishedDraft> => ({
  measures: [...d.measures, ""],
  sds: [...d.sds, ""],
  r: [...d.r, d.measures.map(() => "")],
});
export const removeMeasure = (d: PublishedDraft, gone: number): Partial<PublishedDraft> => {
  const rest = <T,>(list: T[]) => list.filter((_, i) => i !== gone);
  const pairs = pairsOf(d.measures.length);
  return {
    measures: rest(d.measures),
    sds: rest(d.sds),
    r: rest(d.r).map((row, i) => (i < gone ? row : rest(row))),
    tables: d.tables.map((s) => ({ ...s, r: pairs.flatMap((pair, p) => (pair.includes(gone) ? [] : [s.r[p] ?? ""])) })),
    arrows: arrowsOf(d).filter((a) => !a.includes(gone)).map((a) => a.map((i) => (i > gone ? i - 1 : i)).join(">")),
  };
};
