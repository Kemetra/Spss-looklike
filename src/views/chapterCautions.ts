import type { ChapterWords } from "../i18n/chapter";
import { methodName } from "../i18n/plannedMethods";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { decide, resolve, type Chapter, type Hypothesis, type Linked } from "./chapter";
import { testName, type Finding } from "./findings";
import type { AnalysisItem, OutputItem } from "./outputs";
import { isCorrected, plannedInstead } from "./plannedMethods";

/** What a reader has to know beside a decision: found in the saved results alone, and said in the voice of a thesis. */

type Locale = "ar" | "en";
interface Told {
  item: AnalysisItem;
  f: Finding;
}

const sameWay = (a: Finding, b: Finding) => !a.directions || !b.directions || a.directions.join() !== b.directions.join() || a.sign === b.sign;

/** Linked results about the same variables that do not say the same, such as one correlation that is significant and one by ranks that is not. */
export function disagreeing(linked: Linked[], d: ChapterWords, locale: Locale): string[] {
  const about = new Map<string, Told[]>();
  for (const { item, chosen } of linked)
    for (const f of chosen) {
      const key = [...f.names].sort().join("|");
      about.set(key, [...(about.get(key) ?? []), { item, f }]);
    }
  const said = (all: Told[]) => all.map(({ item, f }) => `${testName(item.result, locale) ?? f.label}${locale === "ar" ? "، " : ", "}${f.stat}`).join(locale === "ar" ? "؛ " : "; ");
  return [...about.values()].flatMap((all) => {
    if (new Set(all.map((x) => x.item.id)).size < 2) return [];
    const [clear, unclear] = [all.filter((x) => x.f.clear), all.filter((x) => !x.f.clear)];
    const other = clear.filter((x) => !sameWay(clear[0].f, x.f));
    return [
      // Several numbers of one result, such as the steps of a model, are no two answers.
      ...(clear.some((x) => unclear.some((y) => y.item.id !== x.item.id)) ? [d.disagree(said(clear), said(unclear))] : []),
      ...(other.length > 0 ? [d.opposed(said(clear.filter((x) => !other.includes(x))), said(other))] : []),
    ];
  });
}

/** The methods that the plan names where this result used another one, in words. "" when it kept to the plan. */
export const plannedFor = (chapter: Chapter, { result }: AnalysisItem, locale: Locale): string =>
  plannedInstead(chapter.named ?? [], result).map((id) => methodName(id, locale)).join(locale === "ar" ? "، " : ", ");

/** Whether every one of these tests stands in one table whose p-values were adjusted for all of them already. */
function adjustedTogether(linked: Linked[]): boolean {
  const results = new Set(linked.filter((l) => l.chosen.length > 0).map((l) => l.item.result));
  const [one] = results;
  return results.size === 1 && ["correlation", "outcomes"].includes(one.analysis) && isCorrected(one);
}

/** How many hypotheses were tested without a correction for their number; 0 when there is nothing to say. */
export function testedTogether(parts: { h: Hypothesis; linked: Linked[] }[]): number {
  const tested = parts.filter(({ h, linked }) => h.kind !== "question" && linked.some((l) => l.chosen.length > 0));
  return tested.length > 1 && !adjustedTogether(tested.flatMap((p) => p.linked)) ? tested.length : 0;
}

/** Numbers that changed under a hypothesis since the person last looked at it. */
export interface Reread {
  /** Its words were written about other numbers. */
  words: boolean;
  /** The decision is another one. */
  decision: boolean;
}

const numbersOf = (linked: Linked[]) => linked.map((l) => l.chosen.map((f) => [f.key, f.stat, f.size, f.interval].join(" ")).join("\n")).join("\n\n");

/** The numbers that an entry had at a moment. Those that were put back later were there before it too. */
function resultAt(item: AnalysisItem, at: number): DataAnalysisResult {
  const ran = (r: DataAnalysisResult) => Date.parse(r.ranAt) || 0;
  const all = [item.result, ...(item.earlier ?? []).filter((e) => Date.parse(e.replacedAt) > at).map((e) => e.result)].sort((a, b) => ran(a) - ran(b));
  return all.filter((r) => ran(r) <= at).at(-1) ?? all[0];
}

/** What has to be read again; null when the words and the decision still rest on the same numbers. */
export function rereadOf(h: Hypothesis, chapter: Pick<Chapter, "changes">, items: OutputItem[], locale: Locale): Reread | null {
  const seen = h.seen ? Date.parse(h.seen) || 0 : 0;
  const words = h.comment.trim() !== "";
  // Another analysis took the place of the one that the words are about.
  const replaced = (chapter.changes ?? []).some((c) => Date.parse(c.at) > seen && c.replaced.some((r) => r.hypothesis === h.id && r.results.length > 0));
  const own = new Set(h.results.map((l) => l.itemId));
  let changed = false;
  const then = items.map((i): OutputItem => {
    if (i.kind !== "analysis" || !own.has(i.id)) return i;
    const result = resultAt(i, seen);
    changed ||= result !== i.result;
    return { ...i, result };
  });
  if (!changed) return replaced && words ? { words, decision: false } : null;
  const [before, now] = [then, items].map((all) => resolve(h.results, all, h.text, locale));
  const [was, is] = [before, now].map((linked) => decide(h.kind, linked, h.text));
  const decision = was.kind !== is.kind || was.good !== is.good || was.total !== is.total || was.against !== is.against;
  const old = words && (replaced || numbersOf(before) !== numbersOf(now));
  return decision || old ? { words: old, decision } : null;
}
