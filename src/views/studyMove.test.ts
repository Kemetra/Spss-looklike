import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import type { FoundFile } from "../types/studyMove";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "./analysisChoices";
import type { DataEntry, DataShelf } from "./dataShelf";
import { ENGINE } from "./engineRules";
import type { AnalysisItem, OutputItem } from "./outputs";
import { fingerprintOf } from "./planRecord";
import { aboutStudy, asKnown, environmentOf, filesOf, goneOf } from "./studyMove";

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
      { paths: ["/a/answers.csv"], name: "answers.csv", known: ["one", "two"], people: 40, entries: ["d1", "d2"], results: 2, measured: false, far: false },
      { paths: ["/b/answers.csv"], name: "answers.csv", known: ["one"], people: null, entries: ["d3"], results: 0, measured: false, far: false },
      { paths: ["/c/late.sav"], name: "late.sav", known: ["three"], people: 12, entries: [], results: 1, measured: false, far: false },
    ]);
    expect(asKnown(files[0])).toEqual({ path: "/a/answers.csv", known: ["one", "two"] });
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
    expect(files.map((f) => [f.name, f.measured, f.entries])).toEqual([["all.csv", false, ["d1"]], ["old.csv", false, ["d1"]], ["before.csv", true, ["d1"]]]);
  });

  it("has none for the sample, and says which one is on the network", () => {
    const sample = work("", { source: { type: "sample", locale: "ar" } });
    expect(filesOf({ work: sample, data: shelf(entry("d1", sample)), items: [item("1", sample)] })).toEqual([]);
    expect(filesOf({ work: work("\\\\server\\share\\a.csv"), items: [] })[0]).toMatchObject({ far: true, name: "a.csv" });
  });

  it("misses a file only when something was calculated or read from it", () => {
    const [here, gone, measured, far] = ["/a.csv", "/b.csv", "/m.csv", "\\\\s\\f.csv"].flatMap((p) => filesOf({ work: work(p), items: [] }));
    const found = (state: FoundFile["state"]) => ({ state, path: null, sha256: null, size: null });
    expect(goneOf([here, gone, { ...measured, measured: true }, far], [found("here"), found("gone"), found("gone"), found("gone")])).toEqual(["b.csv"]);
    expect(goneOf([here, gone], [])).toEqual([]);
  });
});

describe("the list in the pack", () => {
  it("says with what each result was calculated, and leaves its numbers and its texts to the thesis", async () => {
    const note = (code: string, key: string, names: string[] = []) => ({ code, detail: { key, names } });
    const items = [
      item("1", work("/a.csv"), { aiDraft: "سري", title: "سري", result: result({ notes: [note("boot_seed", "", ["2026"]), note("fold_seed", "7"), note("few", "3")] as unknown as DataAnalysisResult["notes"] }) }),
      item("2", null, { result: result({ engine: undefined, rVersion: "4.1.0" }) }),
      { id: "3", title: null, addedAt: "x", kind: "script", code: "x <- 1", result: { scriptSha256: "old", rVersion: "4.3.3", libraries: ["psych"], fileSha256: null } },
      { id: "4", title: null, addedAt: "x", kind: "script", code: null, result: { scriptSha256: "old", rVersion: "4.3.3", libraries: [], fileSha256: "one" } },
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
