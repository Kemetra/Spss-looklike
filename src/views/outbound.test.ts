import { describe, expect, it } from "vitest";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { DEFAULT_LOOK } from "../look";
import type { AiTask } from "../types/ai";
import type { DataAnalysisResult, DataColumn, DatasetSummary, JoinedRecord, Preparation, ReportTable } from "../types/dataAnalysis";
import { analysesForAi, byHandForAi, columnsForAi } from "./assistantPlan";
import { NO_CHOICES } from "./analysisChoices";
import { answerTask } from "./askStudy";
import { NEW_CHAPTER, type Chapter } from "./chapter";
import { chapterForAi } from "./chapterFile";
import { answerCall, type ClaudeContext } from "./claudeTools";
import { resultOf } from "./joinedFit";
import { changeTask, commentsTask, studyForAi } from "./mapChange";
import type { AnalysisItem } from "./outputs";
import { tellsOne } from "./ownWords";
import { paragraphsOf } from "./ReviewPanel";
import { questionsForAi } from "./questionsForAi";
import { resultForAi, resultsForAi } from "./resultsForAi";
import type { NamePair } from "./thesisWords";
import one from "./testData/oneAnswer.json";
import sample from "./testData/sampleResults.json";

/**
 * Everything that can leave the computer, built from results and a file with secrets in every place that must stay: names of files and sheets, rows, answers of single people, stray
 * words, cells that were mended. A new request or tool belongs in `leaving`.
 */
const SECRET = /ZZ[A-Z]+|Imam/g;
const LOCALES = ["en", "ar"] as const;
const kinds = dataAnalysisText.en.kinds;

/** A real result with secrets planted in it. */
function planted(result: DataAnalysisResult): DataAnalysisResult {
  const tables = result.tables.map((t) =>
    tellsOne({ of: { id: t.id } } as unknown as ReportTable) ? { ...t, rows: t.rows.map((r) => ({ ...r, label: { ...r.label, names: r.label.names.map(() => "ZZPERSON") } })) } : t,
  );
  return { ...result, tables, fileName: "ZZFILE study.xlsx", sheet: "ZZSHEET", dataName: "ZZCOPY", preparation: { ...result.preparation, mended: [{ type: "same", column: "Job", texts: ["ZZMENDED"], to: "Other", grouped: true }] } } as unknown as DataAnalysisResult;
}
const all = Object.entries({ ...sample, ...one } as unknown as Record<string, DataAnalysisResult>);
const single = all.map(([id, result]) => ({
  id, kind: "analysis", addedAt: "2026-12-29T00:00:00Z", aiDraft: null,
  // What the app writes into a title when a result is repeated on another file, and what is left when a person adds a word to the title of the app.
  title: id in one ? "Imam and the others, again" : "Averages (ZZFILE study.xlsx)",
  result: planted(result),
  earlier: [{ result: { ...planted(result), fileName: "ZZBEFORE.sav" }, replacedAt: "2026-12-28T00:00:00Z" }],
  made: id === "shake" ? { work: { choices: { ...NO_CHOICES, kind: "shake" }, columns: ["Job", "Smokes"], preparation: {} }, request: {} } : null,
})) as unknown as AnalysisItem[];
/** A table put together of two results, which keeps their titles and has a copy of each. */
const behind = (id: string, name: string) => ({ id, name, result: { ...planted((one as unknown as Record<string, DataAnalysisResult>).regression), fileName: `${name}.xlsx`, fileSha256: id } });
const joined = {
  ...single[0], id: "joined", title: "Both models (ZZGONE.sav)",
  result: { ...resultOf({ sources: [behind("one", "Model (ZZWARD.xlsx)"), behind("two", "Imam alone")], picked: { layout: "lines", table: "", columns: [], rows: [] }, digits: null, title: "", note: "" } as unknown as JoinedRecord) },
} as unknown as AnalysisItem;
const items = [...single, joined];

const column = (key: string, name: string): DataColumn =>
  ({
    key, name, description: null, kind: "numeric", valid: 40, missing: 0, distinct: 30, strayText: [{ text: "ZZSTRAY", count: 1 }], strayCells: 1, doubtfulNumber: { text: "ZZNUMBER", value: 1 }, categorical: false, labelled: true,
    suspectCodes: [], answers: [{ value: 1, text: "ZZANSWER", count: 1 }], allNames: [{ value: 1, text: "ZZNAMED" }], noAnswer: [{ text: "ZZNONE" }], codes: "ZZCODE", origin: null,
  }) as unknown as DataColumn;
const data = { token: "ZZTOKEN", sha256: "ZZHASH", fileName: "ZZFILE study.xlsx", sheet: "ZZSHEET", sheets: ["ZZSHEET"], encoding: null, rows: 40, preview: [["ZZROW"]], columns: [column("V1", "Score"), column("V2", "Age")] } as unknown as DatasetSummary;
const link = (itemId: string) => ({ itemId, findings: null, expected: null, skip: [] });
const chapter = {
  ...NEW_CHAPTER,
  hypotheses: items.map(({ id }) => ({ id, text: `There is an effect in ${id}`, kind: "research", results: [link(id)], comment: "" })),
  changes: [{ id: "c", at: "2026-12-29T00:00:00Z", data: null, request: "", why: "", seen: true, people: { before: 121, after: 120 }, back: [], scales: [], added: [], replaced: [], described: [], again: [], before: null, after: null, out: [{ column: "Job", text: "ZZOUT", count: 1 }], joined: [{ column: "Job", texts: ["ZZJOINED"], to: "Other" }] }],
} as unknown as Chapter;
const preparation = { missing: [], codings: [], axes: [], words: { coded: "", reversed: "" }, excluded: [{ type: "answer", column: "V1", text: "ZZEXCLUDED" }] } as unknown as Preparation;

/** Every request to a service and every answer to a tool, by name. */
function leaving(locale: "en" | "ar"): [string, unknown][] {
  const known = studyForAi(chapter, items, data, preparation, kinds, locale);
  const results = resultsForAi(items, locale);
  const chosen = { columns: columnsForAi(data), analyses: analysesForAi(data, kinds), by_hand: byHandForAi(kinds) };
  const tasks: [string, AiTask | object][] = [
    // A table that is put together has no button for these.
    ...single.flatMap((i): [string, object][] => [[`explain and draft ${i.id}`, resultForAi(i, locale)]]),
    ["plan", { task: "plan", ...chosen }],
    ["map", { task: "map", ...chosen }],
    ["change", changeTask("Leave out the youngest", known)],
    ["comments", commentsTask([{ text: "Why?", quote: "" }], known)],
    ["answer", answerTask("Why?", results, chapter, items, data, kinds, locale)],
    ["review", { task: "review", paragraphs: paragraphsOf(chapterForAi(chapter, items, { language: "screen", names: [], terms: [] } as never, DEFAULT_LOOK, locale, { standing: () => null, stale: new Set() })), results: results.map((r) => r.text) }],
    ["examine", questionsForAi(chapter, items, locale)],
  ];
  const proposal = { id: "p", state: "finished", steps: items.map((i) => ({ choices: { kind: "descriptives" }, wanted: true, state: "failed", error: "data_error|group_too_small|ZZERROR", itemId: i.id })) };
  const context = { data, items, locale, plan: { current: () => proposal, propose: () => ({ id: "q" }) } } as unknown as ClaudeContext;
  const call = (tool: string, args: unknown = {}, only = items): [string, unknown] => [`${tool} ${JSON.stringify(args)}`, answerCall(tool, args, { ...context, items: only })];
  return [
    ...tasks,
    ...["list_columns", "list_analyses", "list_results"].map((t) => call(t)),
    ...items.map((i) => call("read_result", { result: i.id }, items.filter((x) => x === i || x.id === "factorial"))),
    call("read_result", { result: "../ZZ" }),
    call("propose_analyses", { request: "x", steps: [{ analysis: "descriptives", variables: ["V1"], reason: "r" }] }),
    call("propose_analyses", { request: "x", steps: [{ analysis: "descriptives", variables: ["V9"], reason: "r" }] }),
    call("check_proposal", { proposal: "p" }),
    call("check_proposal", { proposal: "other" }),
    call("read_rows"),
  ];
}

describe("what leaves the computer", () => {
  it("holds none of the secrets in the file and in the results, in any request and any tool", () => {
    // The secrets are where a mistake would find them.
    expect(JSON.stringify([items, data, chapter]).match(SECRET)!.length).toBeGreaterThan(500);
    for (const locale of LOCALES) {
      const found = leaving(locale).flatMap(([name, content]) => (JSON.stringify(content).match(SECRET) ?? []).map((secret) => `${locale} ${name}: ${secret}`));
      expect([...new Set(found)]).toEqual([]);
    }
  }, 60_000);

  it("names a repeated result without its file, and keeps the rest of the title", () => {
    const [{ text }] = resultsForAi(items.filter((i) => i.id === "welch"), "en");
    expect(text.title).toBe("Averages ([data file])");
  });

  it("knows the name of a file inside another one, and of a file that is behind no result any more", () => {
    const [a, b] = ["survey.xlsx", "Ward 7 Dr Sami survey.xlsx"].map((fileName, i) => ({ ...single[0], id: `f${i}`, earlier: [], title: `Averages (${fileName})`, result: { ...single[0].result, fileName } }));
    for (const list of [[a, b], [b, a]]) expect(resultsForAi(list, "en").map((r) => r.text.title)).toEqual(["Averages ([data file])", "Averages ([data file])"]);
    // A bracket in the name, and a name that the person wrote into the title: nobody can tell where that begins.
    expect(resultsForAi([{ ...a, title: "Averages (Sami ward :).xlsx)" }], "en")[0].text.title).toBe("Averages ([data file])");
    expect(resultsForAi([{ ...a, title: "Dr Sami ward.xlsx again" }], "en")[0].text.title).toBe(resultsForAi([{ ...a, title: null }], "en")[0].text.title);
    const twice = { ...a, title: "Averages (Dr Sami (2).xlsx) (survey.xlsx)" };
    expect(resultsForAi([twice], "en")[0].text.title).toBe("Averages ([data file]) ([data file])");
    expect(resultsForAi([{ ...a, title: "Trust (before) and pay" }], "en")[0].text.title).toBe("Trust (before) and pay");
  });

  it("leaves out a title that repeats an answer of one person, as people write it, and no other title", () => {
    const { factorial } = one as unknown as Record<string, DataAnalysisResult>;
    const said = (answer: string, title: string, names: NamePair[] = []) => {
      const result = JSON.parse(JSON.stringify(factorial).replaceAll('"Imam"', JSON.stringify(answer))) as DataAnalysisResult;
      return resultsForAi([{ ...single[0], earlier: [], title, result }], "en", names)[0].text.title === title;
    };
    for (const [answer, title] of [
      ["Imam", "The Imam, alone"], ["Imam", "the imam alone"], ["إمام", "الموظف والإمام"], ["إمام", "الإمام وإمام"], ["إمام", "ما يخص للإمام"], ["الإمام", "إمام واحد"], ["IT", "Averages of IT and others"], ["Head  nurse", "Score of Head nurse alone"], ["ممرضة", "درجة الممرضه"], ["مدير عام", "درجة المدير العام"],
    ]) expect(said(answer, title), `${answer}: ${title}`).toBe(false);
    for (const [answer, title] of [["Imam", "Imams of the region"], ["إمام", "الأعمال"], ["إمام", "إمامة المسجد"], ["IT", "What it says"], ["Other", "Other factors and result"], ["No", "No difference by job"], ["أخرى", "عوامل أخرى"]]) expect(said(answer, title), `${answer}: ${title}`).toBe(true);
    // The results are read in Arabic, and the title is as it was written.
    expect(said("إمام", "The Imam alone", [{ name: "Imam", ar: "إمام", en: "" }])).toBe(false);
    // The tools for Claude know these names too.
    const result = JSON.parse(JSON.stringify(factorial).replaceAll('"Imam"', '"إمام"')) as DataAnalysisResult;
    const asked = { data, items: [{ ...single[0], earlier: [], title: "The Imam alone", result }], locale: "en", names: [{ name: "Imam", ar: "إمام", en: "" }], plan: null } as unknown as ClaudeContext;
    for (const [tool, args] of [["list_results", {}], ["read_result", { result: single[0].id }]] as const) expect(JSON.stringify(answerCall(tool, args, asked)), tool).not.toContain("Imam");
  });

  it("does not tell the score of the only person in a group", () => {
    const factorial = (one as unknown as Record<string, DataAnalysisResult>).factorial;
    const cells = factorial.tables.find((t) => t.id === "cell_stats")!;
    const alone = cells.rows.find((r) => r.cells[0] === 1)!;
    expect(alone.cells[1]).toBe(2.5);
    for (const locale of LOCALES) {
      const { tables } = resultForAi({ result: factorial, made: null }, locale);
      const row = tables[0].rows.find((r) => r.cells[0] === "1")!;
      expect(row.cells).toEqual(["1", "", ""]);
      expect(tables[0].rows[0].cells[1]).toBe("7.485");
    }
    expect(alone.cells[1]).toBe(2.5);
  });
});
