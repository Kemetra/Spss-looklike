import { describe, expect, it } from "vitest";
import { evidencePackText } from "../i18n/evidencePack";
import { planRecordText, sayWriter } from "../i18n/planRecord";
import { methodName } from "../i18n/plannedMethods";
import core from "../../src-tauri/crates/core/src/r_code.rs?raw";
import type { DataAnalysisResult, JoinedPick, RCode, ResultTable } from "../types/dataAnalysis";
import { NO_CHOICES, type Made } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, type Chapter, type ChapterChange } from "./chapter";
import { packFiles, whyFailed, whyNoCode, type CodeOf, type PackAsk } from "./evidencePack";
import { ROW_TABLES } from "./ownWords";
import { firstPick, resultOf, sourceOf } from "./joinedFit";
import { sourcesOfTable } from "./joinedReport";
import { offered, tablesShared } from "./joinedTable";
import type { AnalysisItem, OutputItem } from "./outputs";
import { standingOf, type PlanRecord } from "./planRecord";
import { restFor, restOf } from "./planRest";
import { AFTER, GROUPS, LINE, locked, ran as planned, real, request, work } from "./testData/plans";
import sample from "./testData/sampleResults.json";

/** Real results of the app on invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
const HASH = "ab".repeat(32);

/** What R writes, so that a table for each person that is added there is looked at here. */
const written = import.meta.glob("../../src-tauri/resources/r_bridge/{pls,sem}*.R", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const personTables = (model: string) => Object.values(written).flatMap((text) => text.split("\n")).filter((line) => /^\s*rows\(|, (rows = )?people[),]/.test(line)).flatMap((line) => new RegExp(`"(${model}_\\w+)"`).exec(line)?.[1] ?? []);

/** Words that a pack without answers must never hold, in every place where the app keeps such a word. */
const SECRETS = ["Zahraa", "Mirfat", "C:\\Users\\zz-home", "zz-file", "zz-sheet", "zz-plan", "zz-thesis", "zz-note", "zz-why", "zz-comment", "zz-draft", "zz-request", "zz-reason", "zz-script", "zz-spss", "zz-lacks", "zz-section", "zz-earlier"];

const columns = ["Name", "City", ...Array.from({ length: 40 }, (_, i) => `Column ${i + 3}`)];
const made = (preparation: object = {}, request: object = {}): Made =>
  ({
    work: {
      v: 1,
      source: { type: "file", path: "C:\\Users\\zz-home\\zz-file.csv" },
      fileName: "zz-file.csv",
      sheet: "zz-sheet",
      encoding: null,
      sha256: HASH,
      columns,
      choices: { note: "zz-note" },
      said: { V1: ["Zahraa"] },
      preparation: { missing: [], codings: [], axes: [], words: { coded: "coded", reversed: "reversed" }, ...preparation },
      savedAt: "",
    },
    request: { analysis: "correlation", token: "zz-file", outcome: null, group: null, variables: ["V3", "V4"], categories: [], missingCodes: [], theories: [], ...request },
    followUp: null,
  }) as unknown as Made;

const item = (id: string, patch: Partial<AnalysisItem> = {}): AnalysisItem => ({
  id,
  kind: "analysis",
  title: null,
  addedAt: "",
  aiDraft: "zz-draft",
  why: "zz-why",
  made: made(),
  result: { ...results[id], fileName: "zz-file.csv", sheet: "zz-sheet", dataName: "zz-thesis" },
  earlier: [{ result: { ...results.welch, fileName: "zz-earlier" }, made: made(), aiDraft: "zz-draft", replacedAt: "" }],
  ...patch,
});
/** The same result with the version of the codebook that was saved with it. */
const withVersion = (one: AnalysisItem, codebook: string): AnalysisItem => ({ ...one, made: { ...one.made!, work: { ...one.made!.work, codebook } } });
const others = [
  { id: "n", kind: "text", title: null, addedAt: "", text: "zz-note" },
  { id: "s", kind: "script", title: "zz-script", addedAt: "", code: "# zz-script", result: { blocks: [{ type: "text", text: "zz-script" }] } },
  { id: "p", kind: "spss", title: "zz-spss", addedAt: "", output: { fileName: "zz-spss", parts: [] } },
] as unknown as OutputItem[];

const ran = (item: AnalysisItem, answers: boolean, written: string[] = [], patch: Partial<RCode> = {}): CodeOf => ({
  code: { code: "set.seed(20251225)\ndata_file <- \"data.csv\"", numbers: 12, same: 12, readable: true, result: item.result, pack: { data: answers ? "Name,City\nZahraa,Luxor\n" : null, dataSha256: "cd".repeat(32), written }, ...patch },
});
const change = (patch: Partial<ChapterChange> = {}): ChapterChange => ({
  id: "c", at: "2026-03-02T10:00:00Z", data: null, request: "zz-request", why: "zz-reason", seen: true, people: { before: 40, after: 38 }, before: made().work.preparation!, after: made({ words: { coded: "zz-note", reversed: "" } }).work.preparation!, out: [], back: [], scales: [], joined: [], added: [], replaced: [], described: [], again: [], ...patch,
});
const chapterOf = (results: string[], changes: ChapterChange[] = []): Chapter => ({
  ...NEW_CHAPTER,
  hypotheses: [
    { id: "h1", text: "Ease goes with satisfaction", kind: "research", results: results.map((itemId) => ({ itemId, findings: null, expected: 1, skip: [] })), comment: "zz-comment", source: { file: "zz-plan", section: "zz-section" }, lacks: "zz-lacks" },
    { id: "h2", text: "Women rate the site higher", kind: "research", results: [], comment: "" },
  ],
  changes,
  named: [{ id: "spearman", text: "zz-plan", section: "zz-section", off: false }] as unknown as Chapter["named"],
});
const ask = (items: AnalysisItem[], patch: Partial<PackAsk> = {}): PackAsk => ({
  items: [...items, ...others], chapter: chapterOf([items[0].id]), codes: new Map(items.map((i) => [i.id, ran(i, false)])), answers: false, locale: "en", ...patch,
});
const file = (files: ReturnType<typeof packFiles>, name: string) => files.find((f) => f.name === name)?.text ?? "";
const page = (files: ReturnType<typeof packFiles>) => new DOMParser().parseFromString(file(files, "README.html"), "text/html");

/** The result with a table that lists the names of people, as a description of the column "Name" does. */
const named = (id: string): AnalysisItem => {
  const list = { id: "frequencies", subject: { key: "V1", names: ["Name"] }, columns: [{ key: "count", names: [] }, { key: "percent", names: [] }], rows: [{ label: { key: "V1=1", names: ["Zahraa"] }, cells: [1, 50] }, { label: { key: "V1=2", names: ["Mirfat"] }, cells: [1, 50] }] };
  const one = item(id);
  return { ...one, result: { ...one.result, tables: [...one.result.tables, list] }, made: made({}, { analysis: "descriptives", variables: ["V1", "V2"] }) };
};

describe("a pack of evidence", () => {
  it("holds nothing private unless the researcher asks for it, whatever the results are", () => {
    for (const locale of ["en", "ar"] as const) {
      const items = Object.keys(results).map((id) => item(id));
      const files = packFiles(ask(items, { locale }));
      const all = files.map((f) => `${f.name}\n${f.text}`).join("\n");
      for (const secret of SECRETS) expect(all.includes(secret) ? secret : "", locale).toBe("");
      expect(files.some((f) => f.name.endsWith("data.csv"))).toBe(false);
      expect(files.every((f) => /^[A-Za-z0-9/_.-]+$/.test(f.name))).toBe(true);
      // Tables about single people are named and not shown.
      expect(all).not.toMatch(/"?,?(signed_people|pulling_people|disputed_rows)/);
      expect(page(files).body.textContent).toContain(evidencePackText[locale].page.leftScripts(1));
    }
  }, 20_000);

  it("keeps every part of a statistic on one line, and changes no letter of it", () => {
    for (const locale of ["en", "ar"] as const) {
      const files = packFiles(ask(["anova", "correlation"].map((id) => item(id)), { locale, chapter: chapterOf(["anova", "correlation"]) }));
      const told = (JSON.parse(file(files, "study.json")) as { hypotheses: { found: { numbers: string[] }[] }[] }).hypotheses.flatMap((h) => h.found.flatMap((f) => f.numbers));
      const parts = [...page(files).querySelectorAll(".part")].map((x) => x.textContent!);
      const read = (text: string) => text.replace(/\u200e/g, "").replace(/\u00a0/g, " ");
      expect(read(parts.join(" "))).toBe(told.join(" "));
      // "p =" is never apart from its number, and the two numbers of "F(2, 57)" are one part.
      expect(parts.filter((x) => / [=<>] /.test(x))).toEqual([]);
      expect(parts.some((x) => /^\W*F\(\d+, [\d.]+\)\u00a0=/.test(x))).toBe(true);
      expect(parts.filter((x) => /CI/.test(x)).every((x) => /95%\u00a0CI \[\S+,\u00a0\S+\]/.test(x))).toBe(true);
      expect(parts.every((x) => (x.match(/[=<>[]/g) ?? []).length === 1)).toBe(true);
    }
  });

  it("holds no table that tells what one row of the file holds, in any kind of analysis", () => {
    // The app names such a row by its place in the file. A pack with the answers has them.
    const rows = (answers: boolean) => {
      const items = Object.keys(results).map((id) => item(id));
      return packFiles(ask(items, { answers })).filter((f) => f.name.endsWith("tables.csv")).flatMap((f) => f.text.match(/,(?:row|period)\d+,/g) ?? []);
    };
    expect(rows(true).length).toBeGreaterThan(40);
    expect(rows(false)).toEqual([]);
    // The scripts are written by the core, which has to leave out the same tables.
    const list = /ROW_TABLES: \[&str; \d+\] = \[([^\]]*)\]/.exec(core)![1];
    expect([...list.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort()).toEqual([...ROW_TABLES].sort());
  }, 20_000);

  it("tells nothing about single people by a table that is put together from other results", () => {
    const table = (all: AnalysisItem[], picked?: JoinedPick): AnalysisItem => {
      const sources = all.map(sourceOf);
      return { id: "joined", kind: "analysis", title: null, addedAt: "", aiDraft: null, made: null, result: resultOf({ sources, picked: picked ?? firstPick(sourcesOfTable({ sources, digits: null }, "en", buildReport)), digits: null, title: "", note: "" }) };
    };
    const pack = (all: AnalysisItem[], of: AnalysisItem, answers: boolean) => {
      const codes = new Map<string, CodeOf>([...all.map((i): [string, CodeOf] => [i.id, ran(i, answers)]), ["joined", { why: "joined" }]]);
      return packFiles(ask([...all, of], { answers, codes }));
    };
    const own = (files: ReturnType<typeof packFiles>) => `${page(files).querySelector("#r03")!.textContent}\n${file(files, "results/03/tables.csv")}`;
    const two = (one: AnalysisItem) => [one, { ...one, id: `${one.id}-2`, result: { ...one.result, rowsUsed: 118 } }];

    // A far value is the answer of one person.
    const far = item("welch");
    far.result.notes = [...far.result.notes, { code: "far_value", detail: { key: "V6", names: ["Mean satisfaction", "97.31"] } }];
    // A column where nearly everybody wrote something else, such as a village, as the groups of a comparison.
    const written = item("anova");
    const stats = written.result.tables.find((t) => t.id === "group_stats")!;
    const rows = Array.from({ length: 17 }, (_, i) => ({ label: { key: `V9=${i}`, names: [`Zahraa ${i}`] }, cells: stats.rows[0].cells }));
    written.result = { ...written.result, tables: [{ ...stats, rows }, ...written.result.tables.filter((t) => t.id === "effect_size")] };
    const groups = offered(sourcesOfTable({ sources: two(written).map(sourceOf), digits: null }, "en", buildReport), { layout: "beside", table: "group_stats" });
    const cases: [AnalysisItem[], AnalysisItem, RegExp][] = [
      [two(far), table(two(far)), /97\.31/],
      [two(written), table(two(written), { layout: "beside", table: "group_stats", columns: groups.columns.map((c) => c.key), rows: groups.rows.map((r) => r.key) }), /Zahraa/],
    ];
    for (const [all, joined, told] of cases) {
      expect(own(pack(all, joined, true))).toMatch(told);
      expect(own(pack(all, joined, false))).not.toMatch(told);
    }
    // What tells about single rows of the file is never offered for such a table.
    for (const id of Object.keys(results)) {
      const { sources } = table([item(id), item(id)], { layout: "lines", table: "", columns: [], rows: [] }).result.joined!;
      expect(tablesShared(sourcesOfTable({ sources, digits: null }, "en", buildReport)).filter((t) => ROW_TABLES.includes(t.key.split("#")[0])), id).toEqual([]);
    }
    const files = pack(two(item("welch")), table(two(item("welch"))), false);
    expect(own(files)).toContain("Result 1,Female: Mean,3.443,");
    expect(JSON.parse(file(files, "results/03/settings.json"))).toMatchObject({ analysis: "joined", made_of_results: ["01", "02"] });
    expect(page(files).body.textContent).toContain("120 of 120, 118 of 120");
    expect(page(files).body.textContent).not.toContain("0 of 0");
  });

  it("holds no answer of a person from everything behind a model, or from the periods of a trend", () => {
    // No two answers are the same, also with the three decimals of a printout, so each can be looked for.
    let next = 0;
    const own: string[] = [];
    const answer = () => {
      const value = Number(`${7 + Math.floor(next / 100)}.${String(next++ % 100).padStart(2, "0")}7`);
      own.push(String(value));
      return value;
    };
    const person = (id: string): ResultTable =>
      ({ id, subject: null, columns: ["V4", "V5"].map((key) => ({ key, names: [key] })), rows: [2, 3, 4].map((n) => ({ label: { key: `row${n}`, names: [`${n}`] }, cells: [answer(), answer()] })) });
    // The scores of a model by covariances are written once for each of three ways, and its answers by sem.R and by sem_ordered.R.
    const [pls, sem] = ["pls", "sem"].map((model) => personTables(model).flatMap((id) => (id.endsWith("_") ? ["thurstone", "bartlett", "berge"].map((way) => id + way) : [id])).map(person));
    expect([pls.length, sem.length]).toEqual([11, 5]);
    const trend = results.trend_change;
    const periods = trend.tables.find((t) => t.id === "trend_points")!;
    const items = [
      item("pls", { result: { ...item("pls").result, printout: pls } }),
      item("sem", { result: { ...item("sem").result, printout: sem } }),
      item("trend_change", { result: { ...trend, tables: trend.tables.map((t) => (t === periods ? { ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((v) => (v === null ? null : answer())) })) } : t)) } }),
      item("correlation", { result: { ...results.correlation, notes: [{ code: "far_value", detail: { key: "V3|V3=1", names: ["Score", String(answer())] } }] } }),
    ];
    for (const locale of ["en", "ar"] as const) {
      const text = (answers: boolean) => packFiles(ask(items, { answers, locale, codes: new Map(items.map((i) => [i.id, ran(i, answers)])) })).map((f) => f.text).join("\n");
      const [whole, bare] = [text(true), text(false)];
      const [all, some] = [whole, bare].map((x) => new Set(x.match(/\d+\.\d+/g)));
      expect(own.filter((a) => !all.has(a))).toEqual([]);
      expect(own.filter((a) => some.has(a))).toEqual([]);
      // The reader is told which tables are missing, and still warned of the value.
      expect(bare).toContain(locale === "en" ? "Answers of each person" : "إجابات كل شخص");
      expect(bare).toContain(`Score: ${evidencePackText[locale].page.hidden}`);
    }
  });

  it("leaves out words that people wrote themselves, with the tables, the code and the decisions that show them", () => {
    const names = named("descriptives");
    const preparation = {
      excluded: [{ type: "answer", column: "V1", text: "Zahraa" }, { type: "answer", column: "V2", text: "Luxor" }],
      mends: [{ type: "same", column: "V1", texts: ["Zahraa", "Mirfat"], to: "Zahraa" }, { type: "same", column: "V40", texts: ["zz-note"], to: "zz-note" }],
    };
    const other = item("correlation", { made: made(preparation) });
    const chapter = chapterOf(["correlation"], [
      change({ out: [{ column: "Name", text: "Zahraa", count: 1 }, { column: "City", text: "Luxor", count: 1 }], joined: [{ column: "Name", texts: ["Zahraa", "Mirfat"], to: "Zahraa" }] }),
    ]);
    const codes = new Map([["descriptives", { why: "written" } as CodeOf], ["correlation", ran(other, false, ["V1"])]]);
    const files = packFiles(ask([names, other], { chapter, codes }));
    const all = files.map((f) => f.text).join("\n");
    expect(all).not.toMatch(/Zahraa|Mirfat|zz-/);
    // A city is an answer that many people share, and the change is still told.
    expect(all).toContain("Luxor");
    expect(page(files).body.textContent).toMatch(/2026-03-02.*from 40 to 38/);
    expect(file(files, "results/01/tables.csv")).toContain("Descriptive Statistics");
    expect(page(files).body.textContent).toContain(evidencePackText.en.page.leftWritten("Name"));

    // Without any code nobody knows which words are private, so a table with nearly as many answers as people stays out.
    const alone = packFiles(ask([{ ...names, made: null, result: { ...names.result, rowsUsed: 3 } }], { chapter: null, codes: new Map([["descriptives", { why: "old" } as CodeOf]]) }));
    expect(alone.map((f) => f.text).join("\n")).not.toMatch(/Zahraa|Mirfat/);
  });

  it("holds the answers and everything about them when the researcher asks for it, and says so first", () => {
    const names = named("descriptives");
    const files = packFiles(ask([names], { answers: true, codes: new Map([["descriptives", ran(names, true, ["V1"])]]) }));
    expect(file(files, "results/01/data.csv")).toContain("Zahraa,Luxor");
    expect(file(files, "results/01/tables.csv")).toContain("Zahraa");
    expect(page(files).querySelector(".note")?.textContent).toBe(evidencePackText.en.page.kindAnswers);
    expect(files.map((f) => f.text).join("\n")).not.toMatch(/zz-/);
  });

  it("is the same each time, also after the thesis was saved and opened", () => {
    const items = ["correlation", "welch", "regression"].map((id) => item(id));
    const turned = (value: unknown): unknown =>
      Array.isArray(value) ? value.map(turned) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, turned(v)])) : value;
    const again = turned(items) as AnalysisItem[];
    expect(packFiles(ask(again))).toEqual(packFiles(ask(items)));
  });

  it("never names a file after a title, so none is one that a system cannot unpack", () => {
    const files = packFiles(ask(["CON", "NUL.csv", "../../out", "a:b"].map((title, i) => ({ ...item("welch"), id: String(i), title }))));
    expect(files.length).toBeGreaterThan(8);
    for (const f of files) expect(f.name).toMatch(/^(README\.html|study\.json|results\.csv|results\/\d\d\/(tables\.csv|settings\.json|code\.R|data\.csv))$/);
  });
  it("tells every cell twice: as it is shown and as a full number", () => {
    const files = packFiles(ask([item("welch")]));
    const lines = file(files, "results/01/tables.csv").split("\r\n");
    const cells = results.welch.tables.flatMap((t) => t.rows.flatMap((r) => r.cells)).filter((v) => v !== null);
    for (const value of cells) expect(lines.some((l) => l.split(",").includes(String(value))), String(value)).toBe(true);
    expect(lines[0]).toBe("\ufefftable,title,row,column,shown,number,row_key,column_key");
    expect(JSON.parse(file(files, "results/01/settings.json"))).toMatchObject({ analysis: "compare_groups", people: { used: results.welch.rowsUsed }, code: { file: "code.R", same: 12, seeds: ["20251225"] }, data_file: { sha256: results.welch.fileSha256 } });
  });

  it("tells how the answers were collected, and whether the person said so before the calculation", () => {
    const collected = (own: object | undefined, record: object | undefined) => {
      const result = { ...results.welch, preparation: { ...results.welch.preparation, ...(record && { design: record }) } } as DataAnalysisResult;
      const one = item("welch", { made: made(own && { design: own }), result });
      return JSON.parse(file(packFiles(ask([one], { chapter: null })), "results/01/settings.json")).collected;
    };
    const pairs = { rows: "pairs", unit: "Column 5", units: 60, shared: 120 };
    expect(collected({ rows: "pairs", unit: "V5" }, pairs)).toEqual({ rows: "pairs", by: "Column 5", said: "before the calculation" });
    // A file of SPSS can give its questions as names.
    expect(collected({ rows: "pairs", unit: "V5" }, { ...pairs, unit: "Which branch do you work in?" })).toMatchObject({ by: "Which branch do you work in?", said: "before the calculation" });
    expect(collected(undefined, { ...pairs, later: true })).toMatchObject({ rows: "pairs", said: "after the calculation" });
    expect(collected(undefined, undefined)).toBeNull();
  });

  it("says what the columns meant behind each result, and what changed between two of them", () => {
    const columns = ["Name", "Age", "I like it"].map((name, i) => ({ key: `V${i + 1}`, name, kind: i ? "numeric" : "text", valid: 2, missing: 0, distinct: 2, answers: i ? [] : [{ value: 1, text: "Zahraa", count: 1 }, { value: 2, text: "Mirfat", count: 1 }], suspectCodes: [] }));
    const one = (id: string, preparation: object) => item(id, { made: made(preparation, { variables: ["V2"] }) });
    const axes = [{ name: "Liking", items: ["V3"], reversed: ["V3"], minAnswered: 0.8 }];
    const items = [one("correlation", { axes }), one("reliability", { axes }), one("welch", { axes, missing: [{ column: "V2", value: 99 }] })];
    const codes = new Map(items.map((i) => [i.id, ran(i, false, [], { pack: { data: null, dataSha256: "cd".repeat(32), written: [], columns } } as unknown as Partial<RCode>)]));
    const files = packFiles(ask(items, { codes }));
    const books = JSON.parse(file(files, "study.json")).codebooks as { version: string; file: string; results: string[]; different: object[] }[];
    expect(books.map((b) => [b.results, b.different])).toEqual([[["01", "02"], []], [["03"], [{ name: "Age", what: ["noAnswer"] }]]]);
    expect(books[0].version).not.toBe(books[1].version);
    items.forEach((_, i) => expect(JSON.parse(file(files, `results/0${i + 1}/settings.json`)).codebook).toEqual({ version: books[i < 2 ? 0 : 1].version, file: books[i < 2 ? 0 : 1].file, when_calculated: null }));
    const [heads, ...rows] = file(files, "results.csv").trim().split("\r\n").map((l) => l.split(","));
    expect(heads.at(-4)).toBe("codebook");
    expect(rows.map((r) => r.at(-4))).toEqual([books[0].version, books[0].version, books[1].version]);
    const [first, second] = books.map((b) => file(files, b.file));
    expect(first).toMatch(/\r\nAge,.*,01 02\r\n/);
    expect(second).toMatch(/\r\nAge,[^\r]*,99,[^\r]*,03\r\n/);
    // The item is reversed in both, and no answer of a person is there.
    for (const text of [first, second]) {
      expect(text).toContain("Liking (turned round)");
      expect(text).not.toMatch(/Zahraa|Mirfat/);
    }
    const shown = page(files).body.textContent!.replace(/[\u2066-\u2069\u200e\u200f]/g, "");
    expect(shown).toContain(evidencePackText.en.page.codebookSeveral);
    expect(shown).toContain(`${books[1].version}: `);
    expect(shown).toContain("Age: which numbers mean “no answer”");
    for (const b of books) expect(page(files).querySelector(`a[href="${b.file}"]`)?.textContent).toContain(b.version);
    // Without a script nothing is said about the columns of a result, only the version that was saved with it, if any.
    const none = (one: AnalysisItem) => {
      const files = packFiles(ask([one], { codes: new Map([[one.id, { why: "changed" as const }]]) }));
      expect(files.some((f) => f.name.startsWith("codebook/"))).toBe(false);
      expect(page(files).body.textContent).not.toContain(evidencePackText.en.page.codebookLead);
      return { codebook: JSON.parse(file(files, "results/01/settings.json")).codebook, text: page(files).body.textContent };
    };
    expect(none(items[0]).codebook).toEqual({ version: null, file: null, when_calculated: null });
    const saved = none(withVersion(items[0], "1111-2222"));
    expect(saved.codebook).toEqual({ version: "1111-2222", file: null, when_calculated: "1111-2222" });
    expect(saved.text).toContain("Version of the codebook when this was calculated: 1111-2222.");
    // The app saved one version and the pack finds another one: both are told.
    const read = (version: string) => page(packFiles(ask([withVersion(items[0], version)], { codes }))).body.textContent;
    expect(read("1111-2222")).toContain(`the app noted version 1111-2222 of the codebook. The data and the decisions, read again for this pack, give version ${books[0].version}.`);
    expect(read(books[0].version)).not.toContain("the app noted version");
    // Another result has a script and the same version, so its codebook is there for both.
    const two = [items[0], withVersion(items[1], books[0].version)];
    const both = packFiles(ask(two, { codes: new Map([[two[0].id, codes.get(two[0].id)!], [two[1].id, { why: "changed" as const }]]) }));
    expect(JSON.parse(file(both, "results/02/settings.json")).codebook).toEqual({ version: books[0].version, file: books[0].file, when_calculated: books[0].version });
    expect(page(both).body.textContent).not.toContain("The codebook itself is not in this pack");
    expect(file(both, books[0].file)).toMatch(/\r\nAge,.*,01 02\r\n/);
  });

  it("compares two versions only where they describe the same file", () => {
    const column = (name: string) => [{ key: "V1", name, kind: "numeric", valid: 9, missing: 0, distinct: 9, answers: [], suspectCodes: [] }];
    const names = ["Age", "Pay", "Age"];
    const items = ["correlation", "reliability", "welch"].map((id, i) => {
      const own = made(i === 2 ? { missing: [{ column: "V1", value: 99 }] } : {}, { variables: ["V1"] });
      return item(id, { made: { ...own, work: { ...own.work, fileName: i === 1 ? "other.csv" : "one.csv" } } });
    });
    const codes = new Map(items.map((x, i) => [x.id, ran(x, false, [], { pack: { data: null, dataSha256: "cd".repeat(32), written: [], columns: column(names[i]) } } as unknown as Partial<RCode>)]));
    const books = JSON.parse(file(packFiles(ask(items, { codes })), "study.json")).codebooks as { different: object[] }[];
    expect(books.map((b) => b.different)).toEqual([[], [], [{ name: "Age", what: ["noAnswer"] }]]);
  });

  it("leaves out the names that a file gives to numbers where they can be the names of people", () => {
    const named = (n: number, text: string) => Array.from({ length: n }, (_, i) => ({ value: i + 1, text: `${text} ${i + 1}`, count: 1 }));
    const about = (key: string, name: string, texts: ReturnType<typeof named>, valid = 60) => ({ key, name, kind: "numeric", valid, missing: 0, distinct: texts.length, labelled: true, answers: texts, allNames: texts, suspectCodes: [] });
    const columns = [about("V1", "Name", named(40, "Mirfat")), about("V2", "City", named(4, "Governorate")), about("V3", "Column 3", named(9, "Zahraa"), 12), about("V4", "Column 4", named(3, "Family"))];
    const one = item("correlation", { made: made({ design: { rows: "pairs", unit: "V4" } }, { variables: ["V4"] }) });
    const book = (answers: boolean) => {
      const codes = new Map([[one.id, ran(one, answers, [], { pack: { data: null, dataSha256: "cd".repeat(32), written: [], columns } } as unknown as Partial<RCode>)]]);
      const files = packFiles(ask([one], { answers, codes }));
      return files.find((f) => f.name.startsWith("codebook/"))!.text;
    };
    expect(book(false)).toContain("1 = Governorate 1; 2 = Governorate 2");
    expect(book(false)).not.toMatch(/Mirfat|Zahraa|Family \d/);
    for (const text of ["Mirfat 40", "Zahraa 9", "Family 3"]) expect(book(true)).toContain(text);
    // A result that uses such a column does not make its names less personal, and neither does a teacher with many pupils.
    const uses = (key: string, request: object = {}) => {
      const other = item("correlation", { made: made({}, { variables: [key], ...request }) });
      const codes = new Map([[other.id, ran(other, false, [], { pack: { data: null, dataSha256: "cd".repeat(32), written: [], columns } } as unknown as Partial<RCode>)]]);
      return packFiles(ask([other], { codes })).find((f) => f.name.startsWith("codebook/"))!.text;
    };
    expect(uses("V1")).not.toContain("Mirfat");
    expect(uses("V2")).toContain("1 = Governorate 1");
    expect(uses("V3", { analysis: "nested", group: "V2" })).not.toContain("Governorate");
    // The person says it after one of the results, or only one result knows it: no version of the codebook tells the names.
    const unit = { missing: [{ column: "V4", value: 9 }] };
    const told: [string, object, object, object | undefined][] = [
      ["an analysis inside places", unit, { analysis: "nested", group: "V2" }, undefined],
      ["the answer of the person", { ...unit, design: { rows: "places", unit: "V2" } }, {}, undefined],
      ["an answer that came later", unit, {}, { rows: "places", unit: "City", units: 4, shared: 60, later: true }],
    ];
    for (const [how, preparation, request, design] of told) {
      const early = item("correlation", { made: made({}, { variables: ["V3"] }) });
      const late = item("welch", { made: made(preparation, { variables: ["V3"], ...request }) });
      if (design) late.result = { ...late.result, preparation: { ...late.result.preparation, design } } as DataAnalysisResult;
      const codes = new Map([early, late].map((x) => [x.id, ran(x, false, [], { pack: { data: null, dataSha256: "cd".repeat(32), written: [], columns } } as unknown as Partial<RCode>)]));
      const books = packFiles(ask([early, late], { codes })).filter((f) => f.name.startsWith("codebook/"));
      expect(books, how).toHaveLength(2);
      for (const { text } of books) expect(text, how).not.toContain("Governorate");
    }
  });

  it("lists every result, and why one has no code", () => {
    const items = [item("correlation"), item("studies_means", { made: null })];
    const codes = new Map<string, CodeOf>([["correlation", { why: "changed" }], ["studies_means", { why: "published" }]]);
    const files = packFiles(ask(items, { codes }));
    const text = page(files).body.textContent!;
    for (const why of ["changed", "published"] as const) expect(text).toContain(evidencePackText.en.why[why]);
    expect(files.some((f) => f.name.endsWith("code.R"))).toBe(false);
    expect(file(files, "results.csv").split("\r\n").slice(1, 3).map((l) => l.split(",").slice(0, 3))).toEqual([["01", "0", ""], ["02", "0", ""]]);
    // Without a script there is nothing to run, so the page does not speak of running it.
    expect(text).not.toContain("Rscript --vanilla run-all.R");
  });

  it("ties each hypothesis to its results and says which were added after the first results were seen", () => {
    const files = packFiles(ask([item("correlation")], { chapter: chapterOf(["correlation"], [change({ added: ["h2"] })]) }));
    const study = JSON.parse(file(files, "study.json"));
    expect(study.hypotheses[0]).toMatchObject({ text: "Ease goes with satisfaction", note: "", found: [{ n: "01" }] });
    expect(study.hypotheses[0].found[0].numbers[0]).toMatch(/r\(\d+\) = /);
    expect(study.hypotheses[1]).toMatchObject({ decision: "Not tested yet", found: [] });
    expect(study.hypotheses[1].note).toContain("exploratory");
    expect(page(files).querySelector('a[href="#r01"]')).not.toBeNull();
  });

  it("reads from the right in Arabic, and shows names as text and never as code", () => {
    const files = packFiles(ask([item("correlation", { title: "<img src=x onerror=alert(1)>" })], { locale: "ar" }));
    const doc = page(files);
    expect(doc.documentElement.getAttribute("dir")).toBe("rtl");
    expect(doc.querySelector("img, script")).toBeNull();
    expect(doc.body.textContent).toContain("<img src=x onerror=alert(1)>");
    // Every link leads to a place on the page or to a file of the pack.
    const names = new Set(files.map((f) => f.name));
    for (const a of doc.querySelectorAll("a")) {
      const to = a.getAttribute("href")!;
      expect(to.startsWith("#") ? doc.getElementById(to.slice(1)) !== null : names.has(to), to).toBe(true);
    }
  });
});

describe("why a result has no code", () => {
  const one = item("correlation");
  const { code } = ran(one, false) as { code: RCode };
  it("is told apart", () => {
    expect(whyNoCode(one, code, false)).toBeNull();
    expect(whyNoCode(one, { ...code, same: 11 }, false)).toBe("differs");
    expect(whyNoCode(one, { ...code, result: results.welch }, false)).toBe("older");
    const names = { ...code, pack: { ...code.pack!, written: ["V1"] } };
    expect([whyNoCode(one, names, false), whyNoCode(one, names, true)]).toEqual(["written", null]);
    expect(["source_changed", "file_not_found", "r_failed"].map((c) => whyFailed(`data_error|${c}|`))).toEqual(["changed", "gone", "failed"]);
  });

  it("is a fault of the whole computer when R is missing", () => {
    expect(whyFailed("data_error|r_missing|")).toBeNull();
    expect(whyFailed("data_error|disk_full|")).toBeNull();
    expect(whyFailed(new Error("broken"))).toBeNull();
  });
});

describe("the locked plans in a pack of evidence", () => {
  const packed = (plans: PlanRecord[], items: AnalysisItem[], patch: Partial<PackAsk> = {}, same = plans.map((p) => p.id)) =>
    packFiles(ask(items, { chapter: null, plans: { plans, old: false, standing: (item) => standingOf(item, plans, false, new Set(plans.map((p) => p.id).filter((id) => !same.includes(id)))), same: new Set(same) }, ...patch }));
  const RELATED = request("correlation", { variables: ["V3", "V4"] });

  it("are their exact words, and each result says in both languages whether it was planned", async () => {
    const plan = await locked([GROUPS, LINE]);
    const items = [planned(GROUPS, AFTER), planned({ ...LINE, robust: true }, AFTER), planned(RELATED, AFTER)].map(real);
    for (const locale of ["en", "ar"] as const) {
      const files = packed([plan], items, { locale });
      const t = evidencePackText[locale].page.planState;
      expect(file(files, "plans/01.json")).toBe(plan.text);
      const [heads, ...rows] = file(files, "results.csv").trim().split("\r\n").map((l) => l.split(","));
      expect(heads.at(-3)).toBe("plan");
      expect(rows.map((r) => r.at(-3))).toEqual(["planned", "changed", "exploratory"]);
      const settings = JSON.parse(file(files, "results/02/settings.json"));
      expect(settings.plan).toMatchObject({ state: "changed", number: 1 });
      expect(settings.plan.differences).toHaveLength(1);
      expect(JSON.parse(file(files, "study.json")).plans).toMatchObject([{ file: "plans/01.json", fingerprint: plan.fingerprint, isSame: true }]);
      const text = page(files).body.textContent!;
      for (const words of [plan.fingerprint, t.planned, t.changed, t.exploratory]) expect(text).toContain(words);
      expect(text).not.toContain(evidencePackText[locale].page.planChanged);
    }
  });

  it("say nothing of what the app keeps to go on with a plan, such as the place of the file", async () => {
    const plan = await locked([GROUPS]);
    const items = [real(planned(GROUPS, AFTER))];
    const text = (p: PlanRecord) => packed([p], items, { answers: true }).map((f) => `${f.name}\n${f.text}`);
    const waits = { ...plan, rest: restFor([NO_CHOICES], { inChapter: true, places: [], work: work(), entry: "zz-entry" }) };
    expect(restOf(waits)?.work.source).toEqual({ type: "file", path: "/secret/f.csv" });
    expect(text(waits)).toEqual(text(plan));
  });

  it("stay out of a pack without answers where they name what people answered, and the numbers of the others do not move", async () => {
    // The names of people were joined, so the exact text of the first plan names them.
    // The words of a request can say anything, so no pack has them, also not one with the answers.
    const [telling, bare] = [
      await locked([{ ...GROUPS, only: { column: "V1", text: "Zahraa", groups: 2 } }], {}, work({}, { mends: [{ type: "same", column: "V1", texts: ["Zahraa"], to: "Mirfat" }] } as object)),
      await locked([GROUPS]),
    ];
    const items = [real(planned(GROUPS, AFTER))];
    const asked = await locked([GROUPS], { from: "request", request: "zz-request: Dr Mirfat says, leave out Zahraa" });
    for (const answers of [true, false]) {
      const files = packed([asked], items, { answers });
      expect(files.map((f) => `${f.name}\n${f.text}`).join("\n")).not.toMatch(/zz-request|Dr Mirfat|plans\/01/);
      expect(page(files).querySelector("#p1")!.textContent).toContain(asked.fingerprint);
    }
    const files = packed([telling, bare], items);
    expect(files.map((f) => f.name).filter((n) => n.startsWith("plans/"))).toEqual(["plans/02.json"]);
    expect(files.map((f) => f.text).join("\n")).not.toMatch(/Zahraa|Mirfat/);
    // The fingerprint is still there, so the researcher can show the text to someone who may see it.
    expect(page(files).querySelector("#p1")!.textContent).toContain(telling.fingerprint);
    expect(page(files).querySelector("#p1")!.textContent).toContain(evidencePackText.en.page.noExact);
    // How the answers were collected, and whether chance formed the groups, name columns and nobody's answer.
    const design = await locked([GROUPS], {}, work({}, { design: { rows: "pairs", unit: "V2", chance: { decided: true, groups: ["V1"] } } } as object));
    expect(packed([design], items).map((f) => f.name)).toContain("plans/01.json");
    expect(packed([telling, bare], items, { answers: true }).map((f) => f.name).filter((n) => n.startsWith("plans/"))).toEqual(["plans/01.json", "plans/02.json"]);
  });

  it("tell a question to the assistant from the plan of the thesis", async () => {
    const question = await locked([RELATED], { at: "2026-12-27T08:00:00.000Z", from: "request", request: "zz-request", hypotheses: [] });
    const items = [real(planned(RELATED, AFTER))];
    for (const locale of ["en", "ar"] as const) {
      const [words, t] = [planRecordText[locale].question, evidencePackText[locale].page.planState];
      const both = page(packed([question, await locked([GROUPS])], items, { locale }));
      expect(both.querySelector("#p1")!.textContent).toContain(words);
      expect(both.querySelector("#p1")!.textContent).not.toContain(t.planned);
      expect(both.querySelector("#p2")!.textContent).not.toContain(words);
      expect(both.body.textContent).toContain(t.exploratory);
      // Alone, it is all there is to compare with.
      const alone = page(packed([question], items, { locale })).body.textContent;
      expect(alone).toContain(t.planned);
      expect(alone).not.toContain(words);
    }
  });

  it("say when one was changed outside the app, cannot be read, or has no known time", async () => {
    const plan = await locked([GROUPS]);
    const items = [real(planned(GROUPS, AFTER))];
    const t = evidencePackText.en.page;
    const forged = packed([plan], [...items, real(planned(RELATED, AFTER))], {}, []);
    expect(page(forged).body.textContent).toContain(t.planChanged);
    // No part of the pack calls a result anything on its word.
    expect(page(forged).body.textContent).toContain(t.planState.broken);
    for (const state of [t.planState.planned, t.planState.exploratory]) expect(page(forged).body.textContent).not.toContain(state);
    expect(file(forged, "results.csv")).toContain("broken");
    for (const { name, text } of forged) if (!name.startsWith("plans/")) expect(text, name).not.toMatch(/\bplanned\b|\bexploratory\b/);
    expect(page(packed([{ ...plan, text: '{"v":9}' }], items)).body.textContent).toContain(t.planUnread(1));
    // A result stays with the plan that is as it was locked, and the table does not name that one as the changed one.
    const other = await locked([RELATED], { at: "2026-12-27T10:00:00.500Z" });
    const beside = packed([plan, { ...other, text: `${other.text} ` }], [real(planned({ ...GROUPS, robust: true }, AFTER))], {}, [plan.id]);
    expect(page(beside).querySelector("#p1")!.textContent).not.toContain(t.noCame);
    expect(JSON.parse(file(beside, "results/01/settings.json")).plan).toEqual({ state: "broken", number: null, differences: [] });
    const lost = page(packed([{ ...plan, text: "{" }], items, {}, [])).body.textContent;
    expect(lost).toContain(t.planLost(1));
    expect(lost).not.toContain(t.planUnread(1));
    const old = packFiles(ask(items, { chapter: null, plans: { plans: [], old: true, standing: (item) => standingOf(item, [], true), same: new Set() } }));
    expect(page(old).body.textContent).toContain(t.planOld);
    expect(file(old, "results.csv")).toContain("unknown");
    // A thesis without a plan gets no part about one.
    const none = packed([], items);
    expect(none.some((f) => f.name.startsWith("plans/"))).toBe(false);
    expect(page(none).body.textContent).not.toMatch(/\bplan\b/i);
  });
});

describe("the methods of the written research plan in a pack of evidence", () => {
  const promised = (ids: string[], off: string[] = []) => ids.map((id) => ({ id, text: "zz-plan", section: "zz-section", off: off.includes(id) })) as Chapter["named"];
  const packed = (ids: string[], items: AnalysisItem[], patch: Partial<PackAsk> = {}, off: string[] = []) => packFiles(ask(items, { chapter: { ...chapterOf([items[0].id]), named: promised(ids, off) }, ...patch }));
  const inStudy = (files: ReturnType<typeof packFiles>) => JSON.parse(file(files, "study.json")).research_plan_methods;

  it("say what was used, what another method replaced and what is not there, without the words of the plan", () => {
    // Pearson's correlation is there, and a t-test. The plan has ranks, a t-test, and a logistic regression that is not needed.
    const items = [item("correlation"), item("welch")];
    for (const locale of ["en", "ar"] as const) {
      const files = packed(["spearman", "t_two", "logistic"], items, { locale }, ["logistic"]);
      expect(inStudy(files)).toMatchObject({
        list: [
          { id: "spearman", state: "other", results: ["01"], notNeeded: false },
          { id: "t_two", state: "there", results: ["02"], notNeeded: false },
          { id: "logistic", state: "missing", results: [], notNeeded: true },
        ],
        unnamed: [],
        unread: [],
      });
      const t = evidencePackText[locale].page;
      const text = page(files).body.textContent!;
      for (const words of [t.methods, t.methodState.other, t.methodState.missing, t.notNeeded, methodName("logistic", locale)]) expect(text).toContain(words);
      // The hypothesis rests on another method than the one that was promised for it, so its result says so too.
      expect(page(files).querySelector("#r01")!.textContent).toContain(t.insteadOf(methodName("spearman", locale)));
      expect(page(files).querySelector("#r02")!.textContent).not.toContain(t.insteadOf(methodName("spearman", locale)));
      expect(JSON.parse(file(files, "results/01/settings.json")).research_plan_names).toEqual([methodName("spearman", locale)]);
      expect(files.map((f) => f.text).join("\n")).not.toMatch(/zz-plan|zz-section/);
    }
  });

  it("name the tests that the plan does not, and say where the app cannot know", () => {
    const files = packed(["pearson"], [item("correlation"), item("welch"), item("trend_change"), item("descriptives")]);
    // A description tests nothing, so it is held against no plan.
    expect(inStudy(files)).toMatchObject({ unnamed: ["02"], unread: ["03"] });
    const t = evidencePackText.en.page;
    expect(page(files).body.textContent).toContain(`${t.unnamed} Result 2`);
    expect(page(files).body.textContent).toContain(`${t.unread} Result 3`);
  });

  it("list a test by another method also where the promised one is there", () => {
    const items = [item("correlation"), item("correlation", { result: { ...results.correlation, method: "spearman" } })];
    for (const locale of ["en", "ar"] as const) {
      // No hypothesis rests on either of them.
      const files = packed(["spearman"], items, { locale, chapter: { ...chapterOf([]), named: promised(["spearman"]) } });
      expect(inStudy(files)).toMatchObject({ list: [{ id: "spearman", state: "there", results: ["02"], others: ["01"] }], unnamed: [] });
      const t = evidencePackText[locale].page;
      const said = page(files).body.textContent!;
      expect(said).toContain(t.methodState.there);
      expect(said).toContain(t.methodState.other);
    }
  });

  it("call no model a mediation analysis that has no route over a third concept", () => {
    expect(inStudy(packed(["mediation"], [item("sem")]))).toMatchObject({ list: [{ state: "there", results: ["01"] }] });
    const { structure } = results.pls;
    const oneArrow = item("pls", { result: { ...results.pls, structure: { ...structure!, paths: [[0, 1]] } } });
    expect(inStudy(packed(["mediation"], [item("pls")]))).toMatchObject({ list: [{ state: "there", results: ["01"] }] });
    expect(inStudy(packed(["mediation"], [oneArrow]))).toMatchObject({ list: [{ state: "missing", results: [] }] });
    // The part of the result says the same as the table.
    const files = packed(["mediation", "moderation"], [oneArrow]);
    expect(inStudy(files)).toMatchObject({ list: [{ state: "missing" }, { state: "other", results: ["01"] }] });
    expect(page(files).querySelector("#r01")!.textContent).toContain(evidencePackText.en.page.insteadOf(methodName("moderation", "en")));
  });

  it("are not made up where no plan was read, and are left out without hypotheses", () => {
    const t = evidencePackText.en.page;
    const none = packed([], [item("correlation"), item("welch")]);
    expect(page(none).body.textContent).toContain(t.methodsNone);
    expect(inStudy(none)).toEqual({ list: [], unnamed: [], unread: [] });
    const bare = packFiles(ask([item("correlation")], { chapter: null }));
    expect(inStudy(bare)).toBeNull();
    expect(page(bare).body.textContent).not.toContain(t.methods);
  });
});

describe("the part of the assistant in a pack of evidence", () => {
  const by = { service: "openai" as const, model: "zeta-9", at: "2026-12-27T09:30:00.000Z" };
  const packed = (plans: PlanRecord[], items: AnalysisItem[], locale: "en" | "ar" = "en", old = false, same = plans.map((p) => p.id)) =>
    packFiles(ask(items, { locale, chapter: null, plans: { plans, old, standing: (i) => standingOf(i, plans, false), same: new Set(same) } }));
  const plain = { aiDraft: null, earlier: [] };

  it("is told with the service and the model, for each plan and each draft, and never as an author", async () => {
    const plans = [await locked([LINE]), await locked([GROUPS], { by })];
    const items = [real(planned(LINE, AFTER)), { ...real(planned(GROUPS, AFTER)), aiDraft: "zz-draft", draftBy: { ...by, edited: true } }, { ...real(planned(GROUPS, AFTER)), aiDraft: "zz-draft" }];
    for (const locale of ["en", "ar"] as const) {
      const files = packed(plans, items, locale);
      const t = evidencePackText[locale].page;
      const { assistant } = JSON.parse(file(files, "study.json"));
      expect(assistant.plans.map((x: { number: number }) => x.number)).toEqual([2]);
      expect(assistant.drafts.map((x: { result: string }) => x.result)).toEqual(["02", "03"]);
      const text = page(files).body.textContent!;
      for (const words of [t.assistant, t.assistantLead, t.assistantDraft.edited, t.assistantDraft.unknown, t.assistantLimit, sayWriter(by, locale)]) expect(text).toContain(words);
      expect(text).not.toContain(t.assistantDraft.asItWas);
      expect(files.map((f) => f.text).join("\n")).not.toContain("zz-draft");
    }
  });

  it("says that nobody can tell where a plan is only a note or cannot be read, also beside what is known", async () => {
    const unreadable = { ...(await locked([GROUPS])), text: "{" };
    const known = { ...real(planned(GROUPS, AFTER)), aiDraft: "zz-draft", draftBy: { ...by, edited: true } };
    for (const locale of ["en", "ar"] as const) {
      const t = evidencePackText[locale].page;
      for (const [plans, old] of [[[], true], [[unreadable], false]] as [PlanRecord[], boolean][]) {
        for (const one of [item("correlation", plain), known]) {
          const files = packed(plans, [one], locale, old);
          expect(JSON.parse(file(files, "study.json")).assistant.unknown).toBe(true);
          const text = page(files).body.textContent!;
          expect(text).toContain(t.assistantUnknown);
          expect(text).toContain(t.assistantLimit);
          expect(text).not.toContain(t.assistantNone);
        }
      }
      expect(page(packed([], [known], locale)).body.textContent).not.toContain(t.assistantUnknown);
      // Somebody can have taken the assistant out of a plan.
      const taken = await locked([GROUPS]);
      expect(page(packed([taken], [item("correlation", plain)], locale)).body.textContent).toContain(t.assistantNone);
      const text = page(packed([taken], [item("correlation", plain)], locale, false, [])).body.textContent;
      expect(text).toContain(t.assistantUnknown);
      expect(text).not.toContain(t.assistantNone);
    }
  });

  it("prints no broken word for a service or a time that this version cannot read", () => {
    const odd = item("correlation", { ...plain, aiDraft: "zz-draft", draftBy: { service: "newer" as never, model: "zeta-9", at: "2026-12-27T09:30:00.000Z", edited: false } });
    const undated = item("welch", { ...plain, aiDraft: "zz-draft", draftBy: { ...by, at: "soon", edited: false } });
    for (const locale of ["en", "ar"] as const) {
      const text = page(packed([], [odd, undated], locale)).body.textContent!;
      expect(text).toContain("newer");
      expect(text).toContain(evidencePackText[locale].page.assistantDraft.unknown);
      expect(text).not.toMatch(/undefined|Invalid Date/);
    }
  });

  it("counts the drafts beside earlier numbers, and says when nothing was kept", () => {
    const t = evidencePackText.en.page;
    const early = page(packed([], [item("correlation", { aiDraft: null })])).body.textContent;
    expect(early).toContain(t.assistantEarlier(1));
    const none = page(packed([], [item("correlation", plain)])).body.textContent;
    expect(none).toContain(t.assistantNone);
    // That nothing was kept is no proof that nobody asked one.
    expect(none).toContain(t.assistantLimit);
    expect(none).not.toContain(t.assistantLead);
  });
});
