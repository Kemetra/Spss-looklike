import type { DataAnalysisResult, PublishedRequest } from "../types/dataAnalysis";
import { isObject } from "./analysisChoices";
import { resolve, type Chapter } from "./chapter";
import { cell, find, findingsOf, type Finding } from "./findings";
import type { AnalysisItem, OutputItem } from "./outputs";
import { readTyped } from "./publishedNumbers";

/** An earlier study. It is written once and can stand under several questions. */
export interface PriorStudy {
  id: string;
  /** The names of its authors. */
  name: string;
  year: string;
  people: string;
  /** Where, and on whom. */
  sample: string;
  tool: string;
}

/** "up" and "down" are the two directions of the finding; "some" is for a finding that has none. */
export const FOUND = ["up", "down", "some", "none", "mixed"] as const;
export type Found = (typeof FOUND)[number];

export interface PriorEntry {
  studyId: string;
  found: Found | null;
  /** The size of its effect, as typed, on the scale of `sizeOf`. */
  size: string;
  /** People behind that size: all of them, or those of each group. */
  people: [string, string];
  note: string;
  compared: Compared | null;
}

/** What R said about two sizes, and the exact numbers it was asked about. */
export interface Compared {
  key: string;
  mine: [effect: number, low: number, high: number];
  theirs: [effect: number, low: number, high: number];
  q: number;
  p: number;
}

/** A question that one finding of one saved result answers. */
export interface PriorQuestion {
  id: string;
  itemId: string;
  finding: string;
  /** What the finding was about when the studies were judged; see `subjectOf`. */
  subject: string;
  entries: PriorEntry[];
}

export interface PriorBoard {
  studies: PriorStudy[];
  questions: PriorQuestion[];
}
export const NO_BOARD: PriorBoard = { studies: [], questions: [] };

const text = (x: unknown) => (typeof x === "string" ? x : "");
const isRange = (x: unknown): x is [number, number, number] => Array.isArray(x) && x.length === 3 && x.every((n) => typeof n === "number");
const list = (x: unknown) => (Array.isArray(x) ? x.filter(isObject) : []);

function readCompared(x: unknown): Compared | null {
  return isObject(x) && typeof x.key === "string" && isRange(x.mine) && isRange(x.theirs) && typeof x.q === "number" && typeof x.p === "number"
    ? { key: x.key, mine: x.mine, theirs: x.theirs, q: x.q, p: x.p }
    : null;
}

/** A saved board. What cannot be read is left out: it must never keep the results of the list from opening. */
export function readBoard(raw: unknown): PriorBoard {
  if (!isObject(raw)) return NO_BOARD;
  const unique = <T extends { id: string }>(all: T[]) => all.filter((x, i) => x.id && all.findIndex((y) => y.id === x.id) === i);
  const studies = unique(list(raw.studies).map((s) => ({ id: text(s.id), name: text(s.name), year: text(s.year), people: text(s.people), sample: text(s.sample), tool: text(s.tool) })));
  const known = new Set(studies.map((s) => s.id));
  const questions = unique(
    list(raw.questions).map((q) => {
      const seen = new Set<string>();
      const entries = list(q.entries).flatMap((e): PriorEntry[] => {
        const studyId = text(e.studyId);
        if (!known.has(studyId) || seen.has(studyId)) return [];
        seen.add(studyId);
        const [a, b] = Array.isArray(e.people) ? e.people : [];
        return [{ studyId, found: FOUND.find((f) => f === e.found) ?? null, size: text(e.size), people: [text(a), text(b)], note: text(e.note), compared: readCompared(e.compared) }];
      });
      return { id: text(q.id), itemId: text(q.itemId), finding: text(q.finding), subject: text(q.subject), entries };
    }),
  );
  return { studies, questions };
}

export const newEntry = (studyId: string): PriorEntry => ({ studyId, found: null, size: "", people: ["", ""], note: "", compared: null });

/** The names behind a finding, in their order: turned round, "higher" would mean the other group. */
export const subjectOf = (result: DataAnalysisResult, f: Finding) => JSON.stringify([result.analysis, f.names, f.directions !== null]);

export interface Mine {
  item: AnalysisItem;
  finding: Finding;
  /** The saved result is about something else than when the studies were judged. */
  changed: boolean;
}
/** The person's own finding behind a question; null when it is no longer in the list. */
export function mineOf(q: PriorQuestion, items: OutputItem[], locale: "ar" | "en"): Mine | null {
  const item = items.find((i): i is AnalysisItem => i.id === q.itemId && i.kind === "analysis");
  const finding = item && findingsOf(item.result, locale).find((f) => f.key === q.finding);
  return finding ? { item, finding, changed: subjectOf(item.result, finding) !== q.subject } : null;
}

export const newQuestion = (item: AnalysisItem, f: Finding, id: string = crypto.randomUUID()): PriorQuestion => ({ id, itemId: item.id, finding: f.key, subject: subjectOf(item.result, f), entries: [] });

/** The findings that the decisions of the results chapter rest on, but for those on the board. */
export function fromChapter(chapter: Chapter | null, items: OutputItem[], board: PriorBoard): { item: AnalysisItem; finding: Finding }[] {
  const seen = new Set(board.questions.map((q) => `${q.itemId}|${q.finding}`));
  return (chapter?.hypotheses ?? []).flatMap((h) =>
    resolve(h.results, items, h.text, "en", h.kind).flatMap(({ item, chosen }) =>
      chosen.flatMap((finding) => {
        const key = `${item.id}|${finding.key}`;
        if (seen.has(key)) return [];
        seen.add(key);
        return [{ item, finding }];
      }),
    ),
  );
}

/** What a study can have found about this question. */
export const choicesFor = (f: Finding): Found[] => (f.directions && f.sign !== 0 ? ["up", "down", "none", "mixed"] : ["some", "none", "mixed"]);
/** What this study found, in the same words. */
export const foundHere = (f: Finding): Found => (!f.clear ? "none" : choicesFor(f)[0] === "some" ? "some" : f.sign > 0 ? "up" : "down");

/** "neither": both looked and found no sufficient evidence, which is not proof that there is nothing. */
export type Verdict = "agrees" | "neither" | "opposite" | "only_here" | "only_there" | "partly";
export const VERDICTS: Verdict[] = ["agrees", "neither", "partly", "opposite", "only_here", "only_there"];
export const AGREEING: Verdict[] = ["agrees", "neither"];

export function judge(f: Finding, found: Found | null): Verdict | null {
  // What is no evidence neither agrees with another study nor speaks against it.
  if (found === null || f.withheld || !choicesFor(f).includes(found)) return null;
  if (found === "mixed") return "partly";
  const here = foundHere(f);
  if (found === "none") return here === "none" ? "neither" : "only_here";
  if (here === "none") return "only_there";
  return here === found ? "agrees" : "opposite";
}

/** The size of a finding, when it is one that two studies can be compared by. */
export type Size = { kind: "r"; value: number; people: number } | { kind: "d"; value: number; groups: [mean: number, sd: number, people: number][] };

export function sizeOf({ result }: AnalysisItem, f: Finding): Size | null {
  if (result.analysis === "correlation" && result.method === "pearson") {
    const t = find(result, "correlation_pairs");
    const [r, n] = ["r", "n"].map((c) => cell(t, f.key, c));
    return r !== null && n !== null && Math.abs(r) < 1 && n > 3 ? { kind: "r", value: r, people: n } : null;
  }
  if (result.analysis !== "compare_groups" || !find(result, "t_test")) return null;
  const stats = find(result, "group_stats");
  const groups = (stats?.rows ?? []).map((_, i) => ["mean", "sd", "n"].map((c) => cell(stats, i, c)));
  const d = cell(find(result, "effect_size"), "cohen_d", "value");
  if (d === null || groups.length !== 2 || groups.flat().some((v) => v === null)) return null;
  return { kind: "d", value: d, groups: groups as [number, number, number][] };
}

/** `sign`: the size and the direction that was chosen speak against each other. */
export type SizeProblem = "size" | "people" | "sign";
/** What R is asked: do these two sizes differ? Null when nothing was typed. */
export function sizeRequest(mine: Size, entry: PriorEntry, study: PriorStudy): { request: PublishedRequest; key: string } | { problem: SizeProblem } | null {
  if (!entry.size.trim()) return null;
  const size = readTyped(entry.size);
  if (size === null || (mine.kind === "r" ? Math.abs(size) >= 1 : Math.abs(size) > 10)) return { problem: "size" };
  if ((entry.found === "up" && size < 0) || (entry.found === "down" && size > 0)) return { problem: "sign" };
  const people = (mine.kind === "r" ? [entry.people[0].trim() || study.people] : entry.people).map(readTyped);
  if (people.some((n) => n === null || !Number.isInteger(n) || n < (mine.kind === "r" ? 4 : 2))) return { problem: "people" };
  const ask =
    mine.kind === "r"
      ? { kind: "correlations" as const, numbers: [[mine.value, mine.people], [size, people[0]!]] }
      : // A difference of `size` standard deviations between two groups, whatever its unit was.
        { kind: "means" as const, numbers: [mine.groups.flat(), [size, 1, people[0]!, 0, 1, people[1]!]] };
  return {
    request: { source: "", matters: null, numbers: { type: "studies", measure: "size", kind: ask.kind, studies: ask.numbers.map((numbers, i) => ({ name: String(i + 1), numbers })) } },
    key: JSON.stringify(ask),
  };
}

/** Reads R's answer about the two sizes. */
export function readComparison(result: DataAnalysisResult, key: string): Compared | null {
  const [each, spread] = [find(result, "meta_studies"), find(result, "meta_spread")];
  const row = (i: number) => ["effect", "ci_low", "ci_high"].map((c) => cell(each, i, c));
  const [mine, theirs, q, p] = [row(0), row(1), cell(spread, 0, "q"), cell(spread, 0, "p")];
  return isRange(mine) && isRange(theirs) && q !== null && p !== null ? { key, mine, theirs, q, p } : null;
}

/** The comparison of sizes, as long as it is about the numbers that stand there now. */
export function currentComparison(mine: Size | null, entry: PriorEntry, study: PriorStudy): Compared | null {
  const asked = mine && sizeRequest(mine, entry, study);
  return asked && "key" in asked && entry.compared?.key === asked.key ? entry.compared : null;
}
