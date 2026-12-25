import { ARABIC_RUN } from "../components/RText";
import { outputsText } from "../i18n/outputs";
import { scriptFacts, scriptText } from "../i18n/scripts";
import { numberTables, type Look } from "../look";
import type { AnalysisReport, ReportBlock } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import type { OutputItem, ScriptItem } from "./outputs";

type Locale = "ar" | "en";

const STARTERS = [scriptText.en.starter, scriptText.ar.starter].map((s) => s.split("\n")[0]);

/** The first line of a script, which is often its name in a comment. */
function firstLine(code: string | null): string {
  const lines = (code ?? "").split("\n").filter((line) => !STARTERS.includes(line.trim()));
  return lines.map((line) => line.replace(/^[#\s'-]+/, "").trim()).find(Boolean)?.slice(0, 60) ?? "";
}

export function titleOf(item: OutputItem, locale: Locale): string {
  if (item.title) return item.title;
  if (item.kind === "analysis") return buildReport(item.result, locale).title;
  if (item.kind === "script") {
    const line = firstLine(item.code);
    return `${outputsText[locale].script}${line && `: ${line}`}`;
  }
  return item.text.trim().split("\n")[0].slice(0, 60) || outputsText[locale].note;
}

/** A title as the name of a file, on Windows too; empty when nothing of it can be used. */
export const cleanFileName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);

// eslint-disable-next-line no-control-regex
const TERMINAL_COLOURS = /\u001b\[[0-9;]*m/g;
/** R's text as Word and Excel show it in the right order: the marks close each Arabic name. */
const printed = (text: string) => text.replace(TERMINAL_COLOURS, "").replace(ARABIC_RUN, "\u200e$&\u200e");

/** The number in a cell that R wrote; null for text, and for codes such as 007 or longer than Excel can hold. */
function numberIn(cell: string): number | null {
  if (!/^-?(0|[1-9]\d*)?(\.\d+)?(e[+-]?\d+)?$/i.test(cell) || !/^-?\.?\d/.test(cell)) return null;
  return cell.replace(/\D/g, "").length > 15 ? null : Number(cell);
}

function scriptReport({ code, result }: ScriptItem, title: string, locale: Locale): AnalysisReport {
  const t = scriptText[locale];
  const blocks: ReportBlock[] = [];
  const say = (text: string) => blocks.push({ type: "text", text });
  if (code) {
    say(outputsText[locale].scriptCode);
    // Without the marks: this text may be copied back into R.
    blocks.push({ type: "code", text: code.trimEnd() });
    say(t.result);
  }
  let plots = 0;
  for (const block of result.blocks) {
    if (block.type === "text") {
      blocks.push({ type: "code", text: printed(block.text) });
      if (block.leftOut > 0) say(t.leftOut(block.leftOut));
    } else if (block.type === "table") {
      const { headers, rows, totalRows, totalColumns } = block;
      blocks.push({ type: "table", title: "", headers, rows, numbers: rows.map((r) => r.slice(1).map(numberIn)) });
      if (totalRows > rows.length || totalColumns > headers.length - 1) say(t.tableCut(totalRows, totalColumns));
    } else if (block.type === "plot") {
      blocks.push({ type: "image", data: block.image, alt: t.plot(++plots) });
    } else {
      say(block.line ? t.errorAt(block.line) : t.error);
      blocks.push({ type: "code", text: printed(block.text) });
    }
  }
  if (result.shortened) say(t.shortened);
  const paragraphs = [t.fromScript, ...(result.status === "finished" ? [] : [t.status[result.status]])];
  return { locale, title, paragraphs, tables: [], blocks, footnotes: scriptFacts(result, locale) };
}

/** How many numbered tables stand before an entry. The tables of a script have no titles, so no numbers. */
export function tablesBefore(items: OutputItem[], id: string, locale: Locale): number {
  const before = items.slice(0, Math.max(0, items.findIndex((i) => i.id === id)));
  return before.reduce((n, item) => n + (item.kind === "analysis" ? buildReport(item.result, locale).tables.length : 0), 0);
}

/** The entries as Word and Excel receive them: what the page shows, in the same order. `before`: the tables that stand before the first. */
export function reportsOf(items: OutputItem[], locale: Locale, look: Look, before = 0): AnalysisReport[] {
  return items.map((item) => {
    const title = titleOf(item, locale);
    if (item.kind === "text") {
      return { locale, title, paragraphs: item.text.split("\n").filter((line) => line.trim()), tables: [], footnotes: [] };
    }
    if (item.kind === "script") return scriptReport(item, title, locale);
    const report = numberTables(buildReport(item.result, locale), look, before);
    before += report.tables.length;
    const draft = item.aiDraft ? [outputsText[locale].aiDraft, ...item.aiDraft.split("\n").filter((line) => line.trim())] : [];
    return { ...report, title, paragraphs: [...report.paragraphs, ...draft] };
  });
}
