import { documentText, type ChapterWords } from "../i18n/chapter";
import { thesisMapText } from "../i18n/thesisMap";
import { decide, resolve, type Chapter, type Decision, type Hypothesis, type Linked } from "./chapter";
import { partNames } from "./chapterReport";
import type { ReportBlock } from "../types/dataAnalysis";
import type { OutputItem } from "./outputs";

/** A hypothesis or a question of the chapter, with its results and what they decide. */
export interface ChapterEntry {
  h: Hypothesis;
  /** "The third hypothesis", counted among its own kind. */
  name: string;
  linked: Linked[];
  decision: Decision;
}

export function entriesOf(chapter: Chapter, items: OutputItem[], locale: "ar" | "en"): ChapterEntry[] {
  const d = documentText(locale, chapter.feminine);
  const names = partNames(chapter.hypotheses, d);
  return chapter.hypotheses.map((h, i) => {
    const linked = resolve(h.results, items, h.text, locale, h.kind);
    return { h, name: names[i], linked, decision: decide(h.kind, linked, h.text) };
  });
}

/** Whether the data are with it, wholly or in part. Results that go both ways are no yes. */
export const isYes = ({ kind, against }: Decision) => !against && (kind === "supported" || kind === "partly" || kind === "rejected" || kind === "partly_rejected");

/** What the data say, in two or three words. */
export function verdictOf({ decision, linked }: ChapterEntry, feminine: boolean, locale: "ar" | "en"): { yes: boolean; text: string } {
  const t = thesisMapText[locale].results;
  const yes = isYes(decision);
  const d = documentText(locale, feminine);
  if (decision.kind !== "supported") return { yes, text: d.short(decision) };
  // A result that is no evidence gives no direction.
  const found = linked.flatMap((l) => (l.item.result.analysis === "correlation" ? l.chosen : [])).filter((f) => !f.withheld);
  return { yes, text: d.withBeside(found.length === 1 ? (found[0].sign < 0 ? t.negative : t.positive) : t.supported, decision) };
}

/** A part of the chapter: its blocks from its heading to the next one. */
export interface Place {
  id: string;
  from: number;
  /** The first block after it. */
  to: number;
}

/** Where what describes the data stands in the chapter. */
export const BEFORE = "before";

/** Where each part stands in the chapter: what comes before the hypotheses, and each hypothesis by its id. `d`: the words that the chapter was written with. */
export function placesOf(blocks: ReportBlock[], ids: string[], d: ChapterWords): Place[] {
  const heads = blocks.flatMap((b, i) => (b.type === "heading" ? [{ i, level: b.level, text: b.text }] : []));
  const above = (text: string) => heads.find((h) => h.level === 2 && h.text === text)?.i ?? blocks.length;
  const next = (from: number, level: number) => heads.find((h) => h.i > from && h.level <= level)?.i ?? blocks.length;
  const before = above(d.before);
  // Results before the hypotheses have headings of the same level, and so have the tables at the end.
  const own = heads.filter((h) => h.level === 3 && h.i < above(d.details)).slice(-ids.length || heads.length);
  return [...(before < blocks.length ? [{ id: BEFORE, from: before, to: next(before, 2) }] : []), ...(own.length === ids.length ? ids.map((id, n) => ({ id, from: own[n].i, to: next(own[n].i, 3) })) : [])];
}
