import { commentsText } from "../i18n/comments";
import type { AnalysisReport, ReportBlock } from "../types/dataAnalysis";
import type { CommentCard, Desk } from "./comments";

const line = (s: string) => s.replace(/\s*\n\s*/g, " ").trim();

/** Whether the table can only say that there is no answer yet. */
export const isUnanswered = (c: CommentCard) => c.reply.trim() === "";

/** Work with a reply is not work that nobody began. */
export const stateIn = (c: CommentCard, locale: "ar" | "en") => (c.state === "todo" && !isUnanswered(c) ? commentsText[locale].begun : commentsText[locale].states[c.state]);

/** The table of comments and replies, as Word receives it: one table for each person who commented. */
export function buildReplies(desk: Desk, locale: "ar" | "en"): AnalysisReport {
  const t = commentsText[locale];
  const [open, close] = locale === "ar" ? ["«", "»"] : ["“", "”"];
  const comma = locale === "ar" ? "، " : ", ";
  const place = (c: CommentCard) => [line(c.heading), c.quote && `${open}${line(c.quote)}${close}`, c.page.trim() && t.pageIn(c.page.trim())].filter(Boolean).join(comma);
  const blocks: ReportBlock[] = [];
  const authors = [...new Set(desk.map((c) => c.author))];
  for (const author of authors) {
    blocks.push({
      type: "table",
      own: true,
      // One table without a name stands under the title of the file.
      title: author ? t.of(author) : authors.length > 1 ? t.sheet : "",
      headers: t.headers,
      rows: desk.filter((c) => c.author === author).map((c, i) => [`${i + 1}. ${line(c.text) || t.noText}`, place(c), isUnanswered(c) ? t.noReply : line(c.reply), stateIn(c, locale)]),
    });
  }
  return { locale, title: t.sheet, paragraphs: [], tables: [], footnotes: [], blocks };
}
