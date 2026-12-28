import type { DataAnalysisResult } from "../types/dataAnalysis";
import { isObject } from "./analysisChoices";
import { peopleOfStudy } from "./apartReport";
import { findingsOf } from "./findings";
import type { AnalysisItem, OutputItem } from "./outputs";

/** What the papers of a thesis need beside the results. It is saved with the output list. */
export interface Papers {
  /** Results that the person took out. A new result is in until then. */
  without: string[];
  study: string;
  author: string;
  place: string;
  /** Results that have a slide of their own; null: those that the hypotheses rest on, or else the first ones. */
  slides: string[] | null;
}
export const NO_PAPERS: Papers = { without: [], study: "", author: "", place: "", slides: null };

export const MOST_RESULT_SLIDES = 8;
/** Without hypotheses that say what matters, only the first ones. */
const FIRST_RESULT_SLIDES = 4;

const texts = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);
const text = (x: unknown) => (typeof x === "string" ? x : "");

export const readPapers = (raw: unknown): Papers =>
  isObject(raw) ? { without: texts(raw.without), study: text(raw.study), author: text(raw.author), place: text(raw.place), slides: Array.isArray(raw.slides) ? texts(raw.slides) : null } : NO_PAPERS;

/** A table that is put together only shows numbers of the others again, so the papers do not count it as an analysis. */
export const analysesIn = (items: OutputItem[]) => items.filter((i): i is AnalysisItem => i.kind === "analysis" && !i.result.joined);

/** The chosen results, in the order in which they were first made. */
export const chosenIn = (items: OutputItem[], papers: Papers) =>
  analysesIn(items)
    .filter((i) => !papers.without.includes(i.id))
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt));

/** The results that get a slide. `tested`: those that the hypotheses rest on, in the order of the hypotheses. */
export function onSlides(chosen: AnalysisItem[], papers: Papers, tested: string[] = []): AnalysisItem[] {
  const picked = papers.slides?.flatMap((id) => chosen.find((i) => i.id === id) ?? []);
  if (picked) return picked.slice(0, MOST_RESULT_SLIDES);
  const own = [...new Set(tested)].flatMap((id) => chosen.find((i) => i.id === id) ?? []);
  if (own.length > 0) return own.slice(0, MOST_RESULT_SLIDES);
  const answering = chosen.filter((i) => findingsOf(i.result, "en").length > 0);
  return (answering.length > 0 ? answering : chosen).slice(0, FIRST_RESULT_SLIDES);
}

/** Results that rest on the same answers, prepared in the same way. */
export interface SameWork {
  items: AnalysisItem[];
  /** The people in the analyses. */
  people: number;
  missingCodes: DataAnalysisResult["missingCodes"];
  preparation: DataAnalysisResult["preparation"];
}

type Record_ = DataAnalysisResult["preparation"];
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const union = <T,>(a: T[], b: T[]) => [...a, ...b.filter((x) => !a.some((y) => same(x, y)))];

/** The names of columns and answers that a result shows. */
export const namesOf = (r: DataAnalysisResult): (string | null | undefined)[] => [
  r.outcome, r.group, r.second, r.model?.focal, r.model?.moderator, ...(r.model?.mediators ?? []),
  ...(r.structure?.constructs.flatMap((c) => [c.name, ...c.items]) ?? []),
  ...(r.map?.nodes.map((n) => n.name) ?? []),
  ...(r.theories?.map((t) => t.name) ?? []),
  ...(r.factors?.flatMap((f) => [f.name, ...f.groups.map((g) => g.text)]) ?? []),
  ...r.tables.flatMap((t) => [...(t.subject?.names ?? []), ...t.columns.flatMap((c) => c.names), ...t.rows.flatMap((row) => row.label.names)]),
  ...r.notes.flatMap((n) => n.detail.names),
  ...r.preparation.scores.map((s) => s.name),
  ...r.preparation.reversed.map((s) => s.name),
];

/** Whether a column that both results use was read in the same way. A result from before an answer was mended has no word about it. */
function readAlike(a: DataAnalysisResult, b: DataAnalysisResult): boolean {
  const said = (r: DataAnalysisResult, column: string) => (r.preparation.mended ?? []).filter((m) => m.column === column);
  const uses = (r: DataAnalysisResult, column: string) => said(r, column).length > 0 || namesOf(r).includes(column);
  const mended = [a, b].flatMap((r) => (r.preparation.mended ?? []).map((m) => m.column));
  return mended.every((column) => same(said(a, column), said(b, column)) || !uses(a, column) || !uses(b, column));
}

/** Whether nothing in the two records speaks against the other. Each result records only what its own columns went through. */
function agree(a: SameWork, r: DataAnalysisResult): boolean {
  const [x, y] = [a.preparation, r.preparation];
  const clash = <T extends { name: string }>(p: T[], q: T[]) => p.some((v) => q.some((w) => v.name === w.name && !same(v, w)));
  const names = (p: Record_) => p.scores.map((s) => s.name);
  const reversed = (p: Record_) => p.reversed.map((v) => v.name);
  const covers = (p: string[], q: string[]) => q.every((n) => p.includes(n));
  // The items behind the same scores were turned in one and not in the other.
  const turned = (p: Record_, q: Record_) => names(q).length > 0 && covers(names(p), names(q)) && !covers(reversed(p), reversed(q));
  return (
    a.people === peopleOfStudy(r) && a.items.every((i) => readAlike(i.result, r)) && same(x.excluded, y.excluded) && same(x.joined, y.joined) &&
    !clash(x.scores, y.scores) && !clash(x.reversed, y.reversed) && !turned(x, y) && !(names(x).length > 0 && turned(y, x))
  );
}

/** A row of these is a point in time, and not a person. */
export const overTime = (item: AnalysisItem) => item.result.analysis === "trend_change";

/** Puts together the results that share one state of the data. Numbers of a published study belong to no file. */
export function sameWork(items: AnalysisItem[]): SameWork[] {
  const all: (SameWork & { file: string })[] = [];
  for (const item of items) {
    const r = item.result;
    if (r.analysis === "published") continue;
    const file = `${r.fileSha256}|${r.sheet ?? ""}`;
    const found = all.find((g) => g.file === file && agree(g, r));
    if (!found) {
      all.push({ file, items: [item], people: peopleOfStudy(r), missingCodes: r.missingCodes, preparation: r.preparation });
      continue;
    }
    const [x, y] = [found.preparation, r.preparation];
    found.items.push(item);
    found.missingCodes = union(found.missingCodes, r.missingCodes);
    found.preparation = {
      ...x,
      codings: union(x.codings, y.codings),
      themes: union(x.themes ?? [], y.themes ?? []),
      reversed: union(x.reversed, y.reversed),
      scores: union(x.scores, y.scores),
      differences: union(x.differences ?? [], y.differences ?? []),
      mended: union(x.mended ?? [], y.mended ?? []),
      // A fact about the data, so what was said last counts for all of them.
      design: y.design ?? x.design,
      chance: y.chance ?? x.chance,
    };
  }
  return all;
}

/** Whether two results come from different contents of one file. */
export function mixesCopies(items: AnalysisItem[]): boolean {
  const copies = new Map<string, string>();
  return items.some(({ result: r }) => {
    const file = `${r.fileName}|${r.sheet ?? ""}`;
    const known = copies.get(file);
    copies.set(file, r.fileSha256);
    return known !== undefined && known !== r.fileSha256;
  });
}
