import { describe, expect, it } from "vitest";
import { evidencePackText } from "../i18n/evidencePack";
import core from "../../src-tauri/crates/core/src/r_code.rs?raw";
import type { DataAnalysisResult, JoinedPick, RCode, ResultTable } from "../types/dataAnalysis";
import type { Made } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, type Chapter, type ChapterChange } from "./chapter";
import { ROW_TABLES, packFiles, whyFailed, whyNoCode, type CodeOf, type PackAsk } from "./evidencePack";
import { firstPick, resultOf, sourceOf } from "./joinedFit";
import { sourcesOfTable } from "./joinedReport";
import { offered, tablesShared } from "./joinedTable";
import type { AnalysisItem, OutputItem } from "./outputs";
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
  named: [{ id: "t", text: "zz-plan", section: "zz-section", off: false }] as unknown as Chapter["named"],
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
    // The scores of a model by covariances are written once for each of three ways.
    const [pls, sem] = ["pls", "sem"].map((model) => personTables(model).flatMap((id) => (id.endsWith("_") ? ["thurstone", "bartlett", "berge"].map((way) => id + way) : [id])).map(person));
    expect([pls.length, sem.length]).toEqual([11, 4]);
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

  it("lists every result, and why one has no code", () => {
    const items = [item("correlation"), item("studies_means", { made: null })];
    const codes = new Map<string, CodeOf>([["correlation", { why: "changed" }], ["studies_means", { why: "published" }]]);
    const files = packFiles(ask(items, { codes }));
    const text = page(files).body.textContent!;
    for (const why of ["changed", "published"] as const) expect(text).toContain(evidencePackText.en.why[why]);
    expect(files.some((f) => f.name.endsWith("code.R"))).toBe(false);
    expect(file(files, "results.csv").split("\r\n").slice(1, 3).map((l) => l.split(",").slice(0, 3))).toEqual([["01", "0", ""], ["02", "0", ""]]);
    // Without a script there is nothing to run, so the page does not speak of running it.
    expect(text).not.toContain("Rscript run-all.R");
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
    expect(whyFailed(new Error("broken"))).toBeNull();
  });
});
