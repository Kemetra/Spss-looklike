import { describe, expect, it } from "vitest";
import { evidencePackText } from "../i18n/evidencePack";
import type { DataAnalysisResult, RCode } from "../types/dataAnalysis";
import type { Made } from "./analysisChoices";
import { NEW_CHAPTER, type Chapter, type ChapterChange } from "./chapter";
import { packFiles, whyFailed, whyNoCode, type CodeOf, type PackAsk } from "./evidencePack";
import type { AnalysisItem, OutputItem } from "./outputs";
import sample from "./testData/sampleResults.json";

/** Real results of the app on invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
const HASH = "ab".repeat(32);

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
