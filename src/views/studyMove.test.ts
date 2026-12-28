import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import type { FoundFile } from "../types/studyMove";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "./analysisChoices";
import type { DataEntry, DataShelf } from "./dataShelf";
import { ENGINE } from "./engineRules";
import type { AnalysisItem, OutputItem } from "./outputs";
import { fingerprintOf, lock } from "./planRecord";
import { restFor, restOf, withDataAt } from "./planRest";
import { aboutStudy, asKnown, environmentOf, filesOf, goneOf, hasPrinted } from "./studyMove";

const work = (path: string, patch: Partial<SavedSession> = {}): SavedSession => ({
  v: 1, source: { type: "file", path }, fileName: path, sheet: null, encoding: "UTF-8", sha256: "one", columns: ["a"], rows: 40,
  choices: NO_CHOICES, preparation: NO_PREPARATION, showResult: true, autoUpdate: true, savedAt: "x", ...patch,
});
const result = (patch: Partial<DataAnalysisResult> = {}): DataAnalysisResult => ({
  analysis: "correlation", method: "pearson", outcome: null, group: null, notes: [], completeRows: false, missingCodes: [], preparation: { codings: [], reversed: [], scores: [] }, rowsUsed: 9, rowsTotal: 9,
  fileName: "f.csv", sheet: null, fileSha256: "one", rVersion: "4.3.3", appVersion: "0.1.0", engine: ENGINE, ranAt: "2026-01-01T00:00:00Z", tables: [], ...patch,
});
const item = (id: string, from: SavedSession | null, patch: Partial<AnalysisItem> = {}): AnalysisItem => ({
  id, title: null, addedAt: "x", kind: "analysis", aiDraft: null, result: result(), made: from && ({ work: from, request: {}, followUp: null } as unknown as AnalysisItem["made"]), ...patch,
});
const entry = (id: string, w: SavedSession, patch: Partial<DataEntry> = {}): DataEntry => ({ id, name: null, from: null, madeAt: "x", work: w, ...patch });
const shelf = (...all: DataEntry[]): DataShelf => ({ open: all[0]?.id ?? null, all });

describe("the data files of a thesis", () => {
  it("names each file once, with everything that was read from it", () => {
    const first = work("/a/answers.csv");
    const files = filesOf({
      work: first,
      data: shelf(entry("d1", first), entry("d2", work("/a/answers.csv", { sha256: "two" })), entry("d3", work("/b/answers.csv", { rows: undefined }))),
      items: [item("1", first), item("2", first), item("3", work("/c/late.sav", { sha256: "three", rows: 12 })), item("4", null)],
    });
    expect(files).toEqual([
      { paths: ["/a/answers.csv"], name: "answers.csv", known: ["one", "two"], last: "one", tables: [], people: 40, entries: ["d1", "d2"], results: 2, measured: false, before: false, moved: false, far: false },
      { paths: ["/b/answers.csv"], name: "answers.csv", known: ["one"], last: "one", tables: [], people: null, entries: ["d3"], results: 0, measured: false, before: false, moved: false, far: false },
      { paths: ["/c/late.sav"], name: "late.sav", known: ["three"], last: "three", tables: [], people: 12, entries: [], results: 1, measured: false, before: false, moved: false, far: false },
    ]);
    expect(asKnown(files[0])).toEqual({ path: "/a/answers.csv", known: ["one"], tables: [] });
  });

  it("knows the tables that were read last, so that a file that was only saved again is the same one", () => {
    const reading = { header: null, decimalComma: false, asWritten: true };
    const page = (sheet: string, contents: string, sha256 = "one") => work("/a.xlsx", { sheet, contents, sha256, reading });
    const items = [item("1", page("May", "m")), item("2", page("May", "m")), item("3", page("June", "j")), item("4", work("/a.xlsx")), item("5", page("May", "old", "zero"), { result: result({ ranAt: "2025-01-01T00:00:00Z" }) })];
    const table = (sheet: string, contents: string) => ({ sheet, encoding: "UTF-8", reading, contents });
    expect(asKnown(filesOf({ work: null, items })[0]).tables).toEqual([table("May", "m"), table("June", "j")]);
    const combined = { times: [{ path: "/m/before.csv", sheet: null, encoding: "UTF-8" }], read: [{ sha256: "b", contents: "c" }] } as unknown as DataEntry["combined"];
    expect(filesOf({ work: null, data: shelf(entry("d1", work("/a/all.csv"), { combined })), items: [] })[1].tables).toEqual([{ sheet: null, encoding: "UTF-8", contents: "c" }]);
  });

  it("goes on with the contents that were read last, and never takes an older copy for them", () => {
    const at = (day: number) => `2026-01-0${day}T00:00:00Z`;
    const ran = (id: string, sha256: string, day: number, patch: Partial<AnalysisItem> = {}) => item(id, work("/a.csv", { sha256 }), { result: result({ fileSha256: sha256, ranAt: at(day) }), ...patch });
    const before = (sha256: string, day: number) => ({ earlier: [{ result: result({ ranAt: at(day) }), made: { work: work("/a.csv", { sha256 }) } }] }) as unknown as Partial<AnalysisItem>;
    const lastOf = (open: SavedSession | null, ...items: AnalysisItem[]) => asKnown(filesOf({ work: open, items })[0]).known;
    // Calculated again after new answers. The open data were only saved again since, not read again.
    expect(lastOf(null, ran("1", "new", 2, before("old", 1)))).toEqual(["new"]);
    expect(lastOf(work("/a.csv", { sha256: "old", savedAt: at(5) }), ran("1", "new", 2, before("old", 1)))).toEqual(["new"]);
    // One result was not calculated again yet.
    expect(lastOf(null, ran("1", "new", 2), ran("2", "old", 1))).toEqual(["new"]);
    // The new answers were opened, and nothing was calculated from them.
    expect(lastOf(work("/a.csv", { sha256: "new", savedAt: at(3) }), ran("1", "old", 1))).toEqual(["new"]);
    // A copy that nobody opened since.
    expect(lastOf(work("/a.csv", { sha256: "old", savedAt: at(1) }), ran("1", "new", 2))).toEqual(["new"]);
  });

  it("knows one place of Windows in all its spellings, and keeps each for the file that goes along", () => {
    const [file, ...others] = filesOf({ work: work("C:\\Thesis\\a.csv"), items: [item("1", work("c:/thesis/A.csv"))] });
    expect([file.paths, others]).toEqual([["C:\\Thesis\\a.csv", "c:/thesis/A.csv"], []]);
  });

  it("does not forget the file behind the numbers from before, or the ones that were put together", () => {
    const now = work("/a/all.csv");
    const before = item("1", now, { earlier: [{ result: result(), made: { work: work("/a/old.csv", { sha256: "old" }) } }] as unknown as AnalysisItem["earlier"] });
    const combined = { times: [{ path: "/m/before.csv" }, { path: "/a/old.csv" }], read: [{ sha256: "b" }, { sha256: "old" }] } as unknown as DataEntry["combined"];
    const files = filesOf({ work: now, data: shelf(entry("d1", now, { combined })), items: [before] });
    expect(files.map((f) => [f.name, f.measured, f.before, f.entries])).toEqual([["all.csv", false, false, ["d1"]], ["before.csv", true, false, ["d1"]], ["old.csv", false, false, ["d1"]]]);
    expect(filesOf({ work: null, items: [before] }).map((f) => [f.name, f.before, f.results])).toEqual([["all.csv", false, 1], ["old.csv", true, 0]]);
  });

  it("counts the data that an interrupted plan goes on with, until the plan is finished", async () => {
    const waits = work("/a/planned.csv", { savedAt: "2026-01-01T00:00:00Z" });
    const plan = await lock({ from: "request", by: null, request: "", hypotheses: [], analyses: [], at: "2026-01-01T00:00:00Z", columns: [], preparation: NO_PREPARATION, data: { sha256: "one", contents: null, rows: 40, sample: false }, seen: 0 } as unknown as Parameters<typeof lock>[0]);
    const kept = { ...plan, rest: restFor([], { inChapter: false, places: [], work: waits, entry: null }) };
    expect(filesOf({ work: null, items: [], plans: [plan, kept] }).map((f) => [f.name, f.measured, f.before, f.results])).toEqual([["planned.csv", false, false, 0]]);
    const at = (p: typeof kept) => restOf(withDataAt(p, "/a/planned.csv", "/new/planned.csv"))?.work.source;
    expect(at(kept)).toEqual({ type: "file", path: "/new/planned.csv" });
    expect([withDataAt(kept, "/b.csv", "/c.csv") === kept, withDataAt(plan, "/a/planned.csv", "/c.csv") === plan, withDataAt(kept, "/a/planned.csv", "/c.csv").text === plan.text]).toEqual([true, true, true]);
  });

  it("has none for the sample, and says which one is on the network", () => {
    const sample = work("", { source: { type: "sample", locale: "ar" } });
    expect(filesOf({ work: sample, data: shelf(entry("d1", sample)), items: [item("1", sample)] })).toEqual([]);
    expect(filesOf({ work: work("\\\\server\\share\\a.csv"), items: [] })[0]).toMatchObject({ far: true, name: "a.csv" });
    // The thesis itself was opened from there, so the app is there already.
    const on = (thesis: string) => filesOf({ work: work("\\\\server\\share\\a.csv"), items: [] }, thesis)[0].far;
    expect([on("\\\\SERVER\\other\\mine.tsout"), on("\\\\another\\share\\mine.tsout"), on("C:\\mine.tsout")]).toEqual([false, true, true]);
  });

  it("misses a file only when something was calculated or read from it", () => {
    const [here, gone, other, far] = ["/a.csv", "/b.csv", "/m.csv", "\\\\s\\f.csv"].flatMap((p) => filesOf({ work: work(p), items: [] }));
    const found = (state: FoundFile["state"]) => ({ state, path: null, sha256: null, size: null });
    expect(goneOf([here, gone, { ...other, measured: true }, { ...other, before: true }, far], [found("here"), ...Array(4).fill(found("gone"))])).toEqual([{ name: "b.csv", people: null, other: false }]);
    expect(goneOf([here, gone], [])).toEqual([]);
    expect(goneOf([here, gone], [found("other"), found("changed")])).toEqual([{ name: "a.csv", people: null, other: true }]);
  });

  it("does not ask for a file twice when its older results name the place that it left", () => {
    const now = work("/new/a.csv");
    const files = filesOf({ work: now, data: shelf(entry("d1", now)), items: [item("1", now), item("2", work("/old/A.csv", { sha256: "old" })), item("3", work("/old/b.csv"))] });
    expect(files.map((f) => [f.paths[0], f.moved])).toEqual([["/new/a.csv", false], ["/old/A.csv", true], ["/old/b.csv", false]]);
    const gone = { state: "gone", path: null, sha256: null, size: null } as const;
    expect(goneOf(files, [{ ...gone, state: "here" }, gone, gone]).map((f) => f.name)).toEqual(["b.csv"]);
  });

  it("asks for a file that only shares its name with another one of the thesis", () => {
    const now = work("/new/a.csv", { columns: ["score", "sex"] });
    const moved = (old: SavedSession) => filesOf({ work: now, data: shelf(entry("d1", now)), items: [item("1", old)] }).map((f) => f.moved);
    // The same answers under other names, newer answers to the same questions, and another file.
    expect(moved(work("/old/a.csv", { columns: ["V1", "V2"] }))).toEqual([false, true]);
    expect(moved(work("/old/a.csv", { columns: ["score", "sex"], sha256: "old" }))).toEqual([false, true]);
    expect(moved(work("/old/a.csv", { columns: ["age"], sha256: "old" }))).toEqual([false, false]);
  });

  it("says how many people stood in each of two files with one name", () => {
    const [first, second, third] = ["/a/x.csv", "/b/x (2).csv", "/b/y.csv"].map((p, i) => work(p, { rows: 10 + i, sha256: p }));
    const files = filesOf({ work: null, data: shelf(entry("1", first), entry("2", second), entry("3", third)), items: [] });
    expect(goneOf(files, files.map(() => ({ state: "gone", path: null, sha256: null, size: null })))).toEqual([
      { name: "x.csv", people: 10, other: false }, { name: "x (2).csv", people: 11, other: false }, { name: "y.csv", people: null, other: false },
    ]);
  });

  it("passes over entries that this version cannot show", async () => {
    const odd = [null, { id: "x", kind: "analysis", made: {} }, { ...item("y", work("/b.csv")), result: null }, { id: "z", kind: "script" }, { kind: "later" }] as unknown as OutputItem[];
    const items = [item("1", work("/a.csv")), ...odd];
    expect(filesOf({ work: null, items }).map((f) => f.name)).toEqual(["a.csv"]);
    expect(environmentOf(items, "4.3.3").r).toEqual([]);
    expect(await aboutStudy({ savedAt: "now", v: 1, items })).toMatchObject({ results: [{ id: "1" }], scripts: [] });
    expect([hasPrinted(items), hasPrinted([items[0], null as never])]).toEqual([true, false]);
  });
});

describe("the list in the pack", () => {
  it("says with what each result was calculated, and leaves its numbers and its texts to the thesis", async () => {
    const note = (code: string, key: string, names: string[] = []) => ({ code, detail: { key, names } });
    const script = { status: "finished", blocks: [], shortened: false, files: [], scriptSha256: "old", fileName: null, sheet: null, fileSha256: null, rVersion: "4.3.3", libraries: [], ranAt: "x" };
    const items = [
      item("1", work("/a.csv"), { aiDraft: "سري", title: "سري", result: result({ notes: [note("boot_seed", "", ["2026"]), note("fold_seed", "7"), note("few", "3")] as unknown as DataAnalysisResult["notes"] }) }),
      item("2", null, { result: result({ engine: undefined, rVersion: "4.1.0" }) }),
      { id: "3", title: null, addedAt: "x", kind: "script", code: "x <- 1", result: { ...script, libraries: ["psych"] } },
      { id: "4", title: null, addedAt: "x", kind: "script", code: null, result: { ...script, fileSha256: "one" } },
      { id: "5", title: null, addedAt: "x", kind: "text", text: "سري" },
    ] as unknown as OutputItem[];
    const about = await aboutStudy({ savedAt: "now", v: 2, items, plans: [{ id: "p", fingerprint: "f", text: "سري" }] as never });
    expect(about).toEqual({
      savedAt: "now",
      thesisVersion: 2,
      results: [
        { id: "1", analysis: "correlation", at: "2026-01-01T00:00:00Z", app: "0.1.0", engine: ENGINE, r: "4.3.3", seeds: { boot_seed: "2026", fold_seed: "7" }, dataSha256: "one" },
        { id: "2", analysis: "correlation", at: "2026-01-01T00:00:00Z", app: "0.1.0", engine: 1, r: "4.1.0", seeds: {}, dataSha256: "one" },
      ],
      scripts: [
        { id: "3", sha256: await fingerprintOf("x <- 1"), r: "4.3.3", libraries: ["psych"], dataSha256: null },
        { id: "4", sha256: "old", r: "4.3.3", libraries: [], dataSha256: "one" },
      ],
      plans: [{ id: "p", fingerprint: "f" }],
    });
    expect(JSON.stringify(about)).not.toContain("سري");
  });
});

it("compares the versions behind the results with this computer", () => {
  const of = (...all: Partial<DataAnalysisResult>[]) => all.map((r, i) => item(String(i), null, { result: result(r) }));
  expect(environmentOf(of({}, {}), "4.3.3")).toEqual({ r: [], here: "4.3.3", newer: false });
  expect(environmentOf(of({}, { rVersion: "4.1.0" }, { rVersion: "4.0.2" }, { rVersion: "4.1.0" }), "4.3.3")).toEqual({ r: ["4.0.2", "4.1.0"], here: "4.3.3", newer: false });
  expect(environmentOf(of({}), null)).toEqual({ r: ["4.3.3"], here: null, newer: false });
  expect(environmentOf(of({ engine: ENGINE + 1 }), "4.3.3").newer).toBe(true);
});
