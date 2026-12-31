import { planRecordText } from "../i18n/planRecord";
import { reasonOf, wordingText } from "../i18n/thesisWording";
import type { AnalysisReport, ReportBlock } from "../types/dataAnalysis";
import { noEvidence, peopleOf } from "./findings";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import type { Standing } from "./planRecord";
import { evidenceOf, type CellNow } from "./textEvidence";
import type { Remark, Wording } from "./thesisWording";

type Locale = "ar" | "en";
type StandingOf = (item: OutputItem) => Standing | null;

export const sayCell = ({ table, row, column }: CellNow) => [table, row, column].filter(Boolean).join(" / ");
/** How many people a result rests on, and what it is beside the plan of the thesis. */
export const sayBasis = (item: AnalysisItem, standing: StandingOf, locale: Locale) => {
  const state = standing(item)?.state;
  return [wordingText[locale].counted(peopleOf(item.result, locale)), ...(state ? [planRecordText[locale].state[state]] : [])].join(wordingText[locale].comma);
};

/** The check of the text as Word receives it: what to review, what could not be checked, and where each number that fits comes from. */
export function textReport(wording: Wording, standing: StandingOf, feminine: boolean, locale: Locale): AnalysisReport {
  const t = wordingText[locale];
  const blocks: ReportBlock[] = [];
  const remarks = (title: string, some: Remark[]) => {
    if (some.length > 0) blocks.push({ type: "table", own: true, title, headers: Object.values(t.reviewColumns), rows: some.map((r) => [r.text, t.states[r.state], reasonOf(r.state, r.about, feminine, locale)]) });
  };
  const review = wording.remarks.filter((r) => r.state !== "unknown");
  if (review.length === 0) blocks.push({ type: "text", text: t.nothing });
  remarks(t.toReview, review);
  for (const a of wording.admitted) blocks.push({ type: "text", text: t.admitted(a.text, noEvidence(a.why, locale)) });
  remarks(t.unread(wording.remarks.length - review.length), wording.remarks.filter((r) => r.state === "unknown"));
  const sentences = evidenceOf(wording.numbers, locale);
  const items = [...new Set(sentences.flatMap((x) => x.numbers.flatMap((n) => n.sources.map((q) => q.item))))];
  /** Two results with one title are told apart by when they were calculated. */
  const nameOf = (item: AnalysisItem) => {
    const title = titleOf(item, locale);
    const ran = new Date(item.result.ranAt);
    const isShared = items.some((i) => i !== item && titleOf(i, locale) === title) && !Number.isNaN(ran.getTime());
    return isShared ? `${title}, ${ran.toLocaleString("sv-SE")}` : title;
  };
  if (sentences.length > 0) {
    blocks.push({
      type: "table",
      own: true,
      title: t.where(sentences.reduce((n, s) => n + s.numbers.length, 0)),
      headers: Object.values(t.columns),
      rows: sentences.flatMap((s) =>
        s.numbers.flatMap((n, i) =>
          n.sources.map(({ item, cells, why }, k) => [
            i + k === 0 ? s.text : "",
            k === 0 ? n.text : "",
            `${nameOf(item)} (${sayBasis(item, standing, locale)})${why ? ` ${t.sourceWithheld(noEvidence(why, locale))}` : ""}`,
            cells.length > 0 ? cells.map(sayCell).join("\n") : t.noCell,
            [...new Set(cells.map((c) => c.shown))].join(" / "),
          ]),
        ),
      ),
    });
    blocks.push({ type: "text", tone: "note", text: t.whereHint });
  }
  blocks.push({ type: "text", tone: "note", text: t.read(wording.parts.map((p) => t.parts[p]).join(t.comma)) });
  return { locale, title: t.file, paragraphs: [], tables: [], footnotes: [], blocks };
}
