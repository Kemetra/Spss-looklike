import type { Printed, PublishedCheck, PublishedRequest } from "../types/dataAnalysis";
import { plain } from "./thesisNumbers";

/** What the person typed from a published study, as text until it is calculated. */
export interface PublishedDraft {
  mode: "groups" | "matrix" | "checks";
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
}

export type PublishedProblem = "measure" | "names" | "same" | "number" | "r" | "sds" | "people" | "lines" | "matters";

const EMPTY_GROUP = { name: "", mean: "", sd: "", people: "" };
export const emptyGroup = () => ({ ...EMPTY_GROUP });
export const NO_PUBLISHED: PublishedDraft = {
  mode: "groups", source: "", measure: "", groups: [EMPTY_GROUP, EMPTY_GROUP], measures: ["", "", ""], r: [[], [""], ["", ""]], sds: ["", "", ""], people: "", lines: "", matters: "",
};
/** Mirrors the limits in `published.rs`. */
export const MAX_GROUPS = 20;
export const MAX_MEASURES = 15;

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

/** The request for what was typed, or the first thing that is missing. */
export function readPublished(draft: PublishedDraft): { request: PublishedRequest } | { problem: PublishedProblem } {
  const source = draft.source.trim();
  const unusable = (names: string[]): PublishedProblem | null => (names.some((n) => !n) ? "names" : new Set(names).size < names.length ? "same" : null);
  if (draft.mode === "checks") {
    const { checks } = readChecks(draft.lines);
    return checks.length > 0 ? { request: { source, matters: null, numbers: { type: "checks", checks } } } : { problem: "lines" };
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

/** The draft with one more measure at the end, or without one of them. */
export const addMeasure = (d: PublishedDraft): Partial<PublishedDraft> => ({
  measures: [...d.measures, ""],
  sds: [...d.sds, ""],
  r: [...d.r, d.measures.map(() => "")],
});
export const removeMeasure = (d: PublishedDraft, gone: number): Partial<PublishedDraft> => {
  const rest = <T,>(list: T[]) => list.filter((_, i) => i !== gone);
  return { measures: rest(d.measures), sds: rest(d.sds), r: rest(d.r).map((row, i) => (i < gone ? row : rest(row))) };
};
