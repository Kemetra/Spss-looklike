import { SOURCES, citeR, inOrder, partsOf, sourcesOf } from "./references";
import { ARABIC_RUN } from "../components/RText";
import { sayDraft } from "../i18n/planRecord";
import { outputsText } from "../i18n/outputs";
import { STARTERS, scriptFacts, scriptText } from "../i18n/scripts";
import { spssFilesText } from "../i18n/spssFiles";
import { getLook, numberTables, type Look } from "../look";
import type { AnalysisReport, DataAnalysisResult, ReportBlock } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { isOfPeople } from "./furtherReport";
import { allHere, onlyMain } from "./mainTables";
import { methodLines } from "./methodLines";
import { usedOf, type AnalysisItem, type OutputItem, type ScriptItem, type SpssItem } from "./outputs";
import { asHandedIn, withoutPeople } from "./publication";

type Locale = "ar" | "en";

const FIRST_LINES = STARTERS.map((s) => s.split("\n")[0]);

/** The first line of a script, which is often its name in a comment. */
function firstLine(code: string | null): string {
  const lines = (code ?? "").split("\n").filter((line) => !FIRST_LINES.includes(line.trim()));
  return lines.map((line) => line.replace(/^[#\s'-]+/, "").trim()).find(Boolean)?.slice(0, 60) ?? "";
}

/** Whether everything behind a model holds the answers of each person. */
export const hasAnswers = (result: DataAnalysisResult) => result.printout?.some((t) => t.id === "pls_answers" || t.id === "sem_answers") ?? false;
/** Whether one of the results holds something about single people, for a page in a browser that has it. */
export const hasPeople = (items: OutputItem[]) => items.some((i) => i.kind === "analysis" && (hasAnswers(i.result) || i.result.tables.some((t) => isOfPeople(t.id))));

/** Every list asks for the titles, and the title of a result needs its whole report. */
const titles = new WeakMap<DataAnalysisResult, { look: Look } & Partial<Record<Locale, string>>>();
export function titleOfResult(result: DataAnalysisResult, locale: Locale): string {
  const look = getLook();
  const before = titles.get(result);
  const known = before?.look === look ? before : { look };
  titles.set(result, known);
  return (known[locale] ??= buildReport(result, locale).title);
}

const withApart = (title: string, { apart }: Pick<AnalysisItem, "apart">) => (apart ? `${title} (${apart})` : title);

/** The accepted draft of an assistant under the sentences of a result, in every file: what it is, who wrote it, and its words. */
export const draftLines = ({ aiDraft, draftBy }: Pick<AnalysisItem, "aiDraft" | "draftBy">, locale: Locale): string[] =>
  aiDraft ? [outputsText[locale].aiDraft, ...(draftBy ? [sayDraft(draftBy, locale)] : []), ...aiDraft.split("\n").filter((line) => line.trim())] : [];

export function titleOf(item: OutputItem, locale: Locale): string {
  if (item.title) return item.title;
  if (item.kind === "analysis") return withApart(titleOfResult(item.result, locale), item);
  if (item.kind === "script") {
    const line = usedOf(item)?.title ?? firstLine(item.code);
    return `${outputsText[locale].script}${line && `: ${line}`}`;
  }
  if (item.kind === "spss") return item.output.fileName.replace(/\.spv$/i, "") || spssFilesText[locale].opened;
  return item.text.trim().split("\n")[0].slice(0, 60) || outputsText[locale].note;
}

/** Windows keeps these names for devices, also with an ending: a result called "CON" could not be saved as "CON.docx". */
const DEVICES = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)(?= *(\.|$))/i;
/** A title as the name of a file, on Windows too; empty when nothing of it can be used. */
export const cleanFileName = (name: string) =>
  [...name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ").replace(/\s+/g, " ").trim()].slice(0, 80).join("").replace(/[. ]+$/, "").replace(DEVICES, "$1_");

// eslint-disable-next-line no-control-regex
const TERMINAL_COLOURS = /\u001b\[[0-9;]*m/g;
/** R's text as Word and Excel show it in the right order: the marks close each Arabic name. */
const printed = (text: string) => text.replace(TERMINAL_COLOURS, "").replace(ARABIC_RUN, "\u200e$&\u200e");

/** The number in a cell that R wrote; null for text, and for codes such as 007 or longer than Excel can hold. */
function numberIn(cell: string): number | null {
  if (!/^-?(0|[1-9]\d*)?(\.\d+)?(e[+-]?\d+)?$/i.test(cell) || !/^-?\.?\d/.test(cell)) return null;
  return cell.replace(/\D/g, "").length > 15 ? null : Number(cell);
}

function scriptReport(item: ScriptItem, title: string, locale: Locale): AnalysisReport {
  const { code, result } = item;
  const used = usedOf(item);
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
  const paragraphs = [t.fromScript, ...(used ? methodLines(used, result, locale).map((l) => l.text) : []), ...(result.status === "finished" ? [] : [t.status[result.status]])];
  return { locale, title, paragraphs, tables: [], blocks, footnotes: scriptFacts(result, locale) };
}

/** SPSS's own look of a number that Excel can also show, with the small letters of its notes. */
const SPSS_NUMBER = /^-?(\d+|\d*\.\d+)(E[+-]\d+|%?[\p{Lm}*,⁰-⁹]*)$/u;

function spssReport({ output }: SpssItem, title: string, locale: Locale): AnalysisReport {
  const t = spssFilesText[locale];
  const blocks: ReportBlock[] = [];
  for (const part of output.parts) {
    if (part.type === "heading") blocks.push({ type: "heading", level: 2, text: part.text });
    else if (part.type === "missing") blocks.push({ type: "text", text: t.missing[part.what](part.title), tone: "note" });
    else if (part.type === "table") {
      const { headers, rows, numbers, labelColumns } = part;
      // Word and Excel take one column of names; the other names are text without a number.
      const all = rows.map((row, r) => {
        const values = [...Array<null>(labelColumns).fill(null), ...numbers[r]];
        return row.map((cell, i) => (SPSS_NUMBER.test(cell) ? (values[i] ?? null) : null)).slice(1);
      });
      blocks.push({ type: "table", title: part.title, headers, rows, numbers: all });
      for (const note of part.footnotes) blocks.push({ type: "text", text: note, tone: "note" });
    } else if (!part.log) blocks.push({ type: "text", text: part.text });
  }
  return { locale, title, paragraphs: [t.from(output.fileName, output.version)], tables: [], blocks, footnotes: [] };
}

/** The tables that have a number: those that every file holds. */
const numberedIn = (report: AnalysisReport) => report.tables.filter((t) => !t.people).length;

/** How many numbered tables stand before an entry. The tables of a script have no titles, so no numbers. */
export function tablesBefore(items: OutputItem[], id: string, locale: Locale): number {
  const before = items.slice(0, Math.max(0, items.findIndex((i) => i.id === id)));
  return before.reduce((n, item) => n + (item.kind === "analysis" ? numberedIn(buildReport(item.result, locale)) : 0), 0);
}

/** How many drawings stand before an entry. */
export function figuresBefore(items: OutputItem[], id: string, locale: Locale): number {
  const before = items.slice(0, Math.max(0, items.findIndex((i) => i.id === id)));
  return before.reduce((n, item) => n + (item.kind === "analysis" ? (buildReport(item.result, locale).figures?.length ?? 0) : 0), 0);
}

/** The entries as Word and Excel receive them: what the page shows, in the same order. `before`: the tables that stand before the first. `all`: with what only the page for a browser has room for. `people`: also the tables with a row for each person. `main`: only the tables that a results chapter keeps in its text. */
export function reportsOf(items: OutputItem[], locale: Locale, look: Look, before = 0, all = false, people = false, main = false): AnalysisReport[] {
  return items.map((item) => {
    const title = titleOf(item, locale);
    if (item.kind === "text") {
      return { locale, title, paragraphs: item.text.split("\n").filter((line) => line.trim()), tables: [], footnotes: [] };
    }
    if (item.kind === "script" || item.kind === "spss") {
      const report = item.kind === "script" ? scriptReport(item, title, locale) : spssReport(item, title, locale);
      return main ? allHere(report) : report;
    }
    const built = asHandedIn(buildReport(item.result, locale, all));
    const report = numberTables(main ? onlyMain(built, item) : people ? built : withoutPeople(built), look, before);
    before += numberedIn(report);
    const heading = item.title ? { name: item.title, about: report.title } : report.heading && { ...report.heading, about: withApart(report.heading.about, item) };
    const sources = all && sourcesOf(item.result);
    return {
      ...report,
      title: item.title || withApart(report.title, item),
      // A result that the person has named keeps what it is about under its name.
      ...(heading ? { heading } : {}),
      paragraphs: [...report.paragraphs, ...draftLines(item, locale)],
      ...(sources ? { sources: inOrder([...[...sources, ...partsOf(item.result).flatMap((p) => p.sources)].map((id) => SOURCES[id]), citeR(item.result.rVersion, item.result.ranAt.slice(0, 4))]) } : {}),
    };
  });
}
