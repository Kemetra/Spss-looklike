import type { ChapterWords } from "../i18n/chapter";
import { methodName } from "../i18n/plannedMethods";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { getLook, type Look } from "../look";
import { decide, resolve, type Chapter, type Hypothesis, type Linked } from "./chapter";
import { findingsNamed, testName, type Finding } from "./findings";
import { buildReport } from "./analysisReport";
import { MODEL_DOUBTS } from "./modelChecks";
import type { AnalysisItem, OutputItem } from "./outputs";
import { inThesisVoice } from "./thesisVoice";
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
    for (const f of chosen.filter((x) => !x.withheld)) {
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

/** "own" or "other": whether a test of a pair is about one's own answer or that of the other person. */
const whose = (f: Finding) => f.key.split(/[:|]/)[1];
/**
 * The findings that the hypothesis names and that the person took out of its decision: with them it could be another one.
 * Beside the link of one person of a pair these are always the differences of what it relates, whatever the words are.
 */
export const leftOut = (linked: Linked[], text: string): Finding[] => linked.flatMap(({ link, all, chosen }) => all.some((f) => f.between) ? all.filter((f) => f.between && !f.withheld && !chosen.includes(f) && chosen.some((c) => !c.between && whose(c) === whose(f) && c.names.every((n) => f.names.includes(n)))) : (link.findings && chosen.length > 0 ? findingsNamed(all, text).filter((f) => !f.withheld && !chosen.includes(f)) : []));
const MOST = 5;
/** The same in a sentence of the chapter; "" when nothing was taken out. */
export function leftOutLine(linked: Linked[], text: string, d: ChapterWords, locale: Locale): string {
  const out = leftOut(linked, text);
  const said = out.slice(0, MOST).map((f) => `${inThesisVoice(f.label, locale)} (${f.stat}${locale === "ar" ? "، " : ", "}${f.clear ? d.clear : d.unclear})`);
  if (out.some((f) => f.between)) return d.leftOutPair(said.join(locale === "ar" ? "؛ " : "; "), out.length - said.length);
  return out.length > 0 ? d.leftOut(said.join(locale === "ar" ? "؛ " : "; "), out.length - said.length) : "";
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

/** Notes of a calculation that take weight from its answer: rows that are no separate people, sides that share answers, or too few people. */
export const WEAKENING: readonly string[] = [
  ...["rows_not_apart", "same_for_place", "rows_repeat", "places_ignored", "rows_counted", "rows_may_share", "matched_rows", "one_and_many", "part_of_whole", "same_answers", "held_shares", "nearly_exact", "impossible_table", "scales_look_different"],
  ...["tiny_groups", "tiny_sample", "small_groups", "small_sample", "few_people_used", "small_known", "few_places", "few_places_behind", "few_places_whole", "few_twice", "few_missing", "theory_small_groups"],
  ...["few_rows_per_predictor", "few_people", "few_in_answer", "few_events", "few_people_for_model", "small_model_group", "small_fair_group", "small_for_turn", "short_side", "few_studies"],
  ...["high_vif", "far_value", "many_left_out", "pair_left_out", "many_filled", "file_weight", "negative_variance", "constructs_not_apart", "axes_impossible_together", "errors_impossible_together", "loading_unknown", "narrow_links", "negative_loading", "loading_unclear", "item_against", "no_brant", "no_intervals"],
  ...MODEL_DOUBTS,
  ...["bent_pair", "groups_apart", "uneven_groups", "far_people"],
];

/** Tables that test what an analysis takes for granted. What a report warns of because of them limits its answer. */
const CONDITIONS = ["slopes_check", "same_slopes", "same_hazards", "manova_slopes", "sem_group_sizes"];

/** How a report begins when its model or its answer does not hold yet. */
const NOT_DEPENDABLE = /^(Do not rely on this|The model does not fit well enough|Whether the model fits stays open|This answer is not steady|لا تعتمد على هذه النتيجة|النموذج لا يطابق البيانات بقدر كافٍ|لا يمكن الحكم على مطابقة النموذج|هذه الإجابة غير ثابتة)/;

function readLimits(result: DataAnalysisResult, locale: Locale): string[] {
  const { cautions = [], paragraphs, footnotes } = buildReport(result, locale);
  const isWeak = (n: { code: string }) => WEAKENING.includes(n.code);
  const without = result.notes.some(isWeak) ? new Set(buildReport({ ...result, notes: result.notes.filter((n) => !isWeak(n)) }, locale).paragraphs) : null;
  const conditions = result.tables.some((t) => CONDITIONS.includes(t.id)) ? new Set(buildReport({ ...result, tables: result.tables.filter((t) => !CONDITIONS.includes(t.id)) }, locale).cautions) : null;
  // Rows that were left out are counted in a footnote.
  const others = cautions.filter((c) => footnotes.includes(c) || NOT_DEPENDABLE.test(c) || (conditions && !conditions.has(c)));
  return [...new Set([...(without ? paragraphs.filter((p) => !without.has(p)) : []), ...others])];
}

/** They do not change while the person writes in the chapter, unless the look of the numbers does. */
const known = new WeakMap<DataAnalysisResult, { look: Look; locale: Locale; limits: string[] }>();

/** The sentences of a report that limit what its answer can show, so that they can go wherever the answer goes. */
export function limitsOf(result: DataAnalysisResult, locale: Locale): string[] {
  const look = getLook();
  const old = known.get(result);
  if (old && old.look === look && old.locale === locale) return old.limits;
  const limits = readLimits(result, locale);
  known.set(result, { look, locale, limits });
  return limits;
}

/** Whether a decision rests on a result that has such a limit. */
export const isLimited = (linked: Linked[], locale: Locale) => linked.some((l) => l.chosen.length > 0 && limitsOf(l.item.result, locale).length > 0);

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
  const [before, now] = [then, items].map((all) => resolve(h.results, all, h.text, locale, h.kind));
  const [was, is] = [before, now].map((linked) => decide(h.kind, linked, h.text));
  const decision = was.kind !== is.kind || was.good !== is.good || was.total !== is.total || was.against !== is.against;
  const old = words && (replaced || numbersOf(before) !== numbersOf(now));
  return decision || old ? { words: old, decision } : null;
}
