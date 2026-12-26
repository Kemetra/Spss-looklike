import { describe, expect, it } from "vitest";
import type { Axis, DataAnalysisResult, JoinedRecord } from "../types/dataAnalysis";
import { NO_PREPARATION, type Made } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { axesOf } from "./joinedAxes";
import { firstPick, movedIn, resultOf, sourceOf, whyOut, withNewNumbers } from "./joinedFit";
import { sourcesOfTable } from "./joinedReport";
import { offered } from "./joinedTable";
import { readOutputs, type AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import { NO_WORDS, itemsIn, setName } from "./thesisWords";

/** Real results of the app on invented answers. */
const results = structuredClone(sample) as unknown as Record<string, DataAnalysisResult>;
const COLUMNS = ["q1", "q2", "q3", "q4", "q5", "Mean satisfaction"];
type Of = Partial<Axis> & { items: string[] };

/** A result about the axis `name`, put together from `axis`; from a column of the file when there is none. */
const entry = (id: string, of: DataAnalysisResult, name: string, axis: Of | null, patch: Partial<DataAnalysisResult> = {}): AnalysisItem => {
  const { items, reversed = [], min = 1, max = 5, minAnswered = 0.5 } = axis ?? { items: [] };
  const scores = axis ? [{ name, items: items.length, min, max, minAnswered, total: false, partial: 0, unscored: 0 }] : [];
  const preparation = { ...NO_PREPARATION, axes: axis ? [{ key: "S1", name, items, reversed, min, max, minAnswered }] : [] };
  const made = { work: { v: 1, source: { type: "file", path: "a.csv" }, fileName: "a.csv", sheet: null, encoding: null, sha256: "x", columns: COLUMNS, choices: {}, preparation, showResult: true, autoUpdate: false, savedAt: "" }, request: {}, followUp: null } as unknown as Made;
  return { id, kind: "analysis", title: id, addedAt: "2026-01-01T00:00:00Z", aiDraft: null, made, result: { ...of, preparation: { ...of.preparation, scores }, ...patch } };
};
const recordOf = (items: AnalysisItem[], patch: Partial<JoinedRecord> = {}): JoinedRecord => {
  const sources = items.map(sourceOf);
  return { sources, picked: firstPick(sourcesOfTable({ sources, digits: null }, "en", buildReport)), digits: null, title: "", note: "", ...patch };
};
const noteOf = (items: AnalysisItem[], locale: "ar" | "en" = "en", patch: Partial<JoinedRecord> = {}) => buildReport(resultOf(recordOf(items, patch)), locale).tables[0].note!;

const EASE = "Mean ease";
const three = { items: ["V1", "V2", "V3"] };
const four = { items: ["V1", "V2", "C4"] };
const ease = (id: string, axis: Of | null, patch: Partial<DataAnalysisResult> = {}) => entry(id, results.regression, EASE, axis, patch);

describe("an axis of one name that was not made in one way", () => {
  it("is known by the items of its file, also those that were turned into numbers", () => {
    expect(axesOf(ease("A", { ...four, reversed: ["C4"] }))).toEqual([{ name: EASE, items: ["q1", "q2", "q4"], reversed: ["q4"] }]);
    expect(axesOf(ease("A", null))).toBeUndefined();
    expect(axesOf({ ...ease("A", four), made: null })).toBeUndefined();
  });

  it("is told under the table with the items that are not in every result, when their number is the same too", () => {
    expect(noteOf([ease("A", three), ease("B", four)])).toContain("“Mean ease” is not made of the same items: only in “A”: “q3”; only in “B”: “q4”. A difference between the results can come from that too.");
    expect(noteOf([ease("A", three), ease("B", four)], "ar")).toContain("«Mean ease» ليس من نفس الفقرات في كل النتائج: في «A» فقط: «q3»؛ في «B» فقط: «q4».");
    expect(noteOf([ease("A", three), ease("B", four), ease("C", four)])).toContain("only in “A”: “q3”; only in “B”, “C”: “q4”.");
    const long = { items: ["V1", "V2", "V3", "V4", "V5", "V6"] };
    expect(noteOf([ease("A", long), ease("B", { items: ["V6"] })])).toContain("only in “A”: “q1”, “q2”, “q3”, “q4”, “q5”.");
  });

  it("is told by its numbers of items in a table from before the items were kept", () => {
    const record = recordOf([ease("A", three), ease("B", { items: ["V1", "V2"] })]);
    const older = { ...record, sources: record.sources.map(({ axes: _, ...s }) => s) };
    expect(buildReport(resultOf(older), "en").tables[0].note).toContain("“Mean ease” is not made of the same number of items: “A” 3, “B” 2.");
  });

  it("is told when other items were reversed, or the answers have another scale", () => {
    expect(noteOf([ease("A", { ...three, reversed: ["V3"] }), ease("B", three)])).toContain("Not the same items of “Mean ease” were reversed: only in “A”: “q3”.");
    const note = noteOf([ease("A", three), ease("B", { ...three, max: 7 })]);
    expect(note).toContain("The answers behind “Mean ease” do not have the same scale: “A” from 1 to 5, “B” from 1 to 7. Numbers in its units, such as a mean, B or a difference, cannot be compared.");
    expect(note).not.toContain("not made of the same");
  });

  it("is quiet when nothing differs, or when the table does not speak about the axis", () => {
    const quiet = /not made of|scale:|reversed:|column of the file/;
    expect(noteOf([ease("A", three), ease("B", { items: ["V3", "V1", "V2"] })])).not.toMatch(quiet);
    const items = [ease("A", three), ease("B", four)];
    const { picked } = recordOf(items);
    const without = { ...picked, rows: picked.rows.filter((_, i) => i !== 1) };
    expect(noteOf(items, "en", { picked: without })).not.toMatch(quiet);
    expect(noteOf([ease("A", null), ease("B", null)])).not.toMatch(quiet);
  });

  it("is told where the file has a column of that name, and nothing shows whether that is a sum", () => {
    const [file, made] = [ease("A", null), ease("B", three)];
    expect(whyOut(sourceOf(file), made, "en")).toBeNull();
    expect(noteOf([file, made])).toContain("“Mean ease” is the mean of its items in “B”, and a column of the file as it is in “A”. If that column is a sum, numbers in its units, such as a mean, B or a difference, cannot be compared.");
  });

  it("is refused where the table would hide it: a sum against a mean, and an axis that points the other way", () => {
    const sums = structuredClone(results.welch);
    for (const row of sums.tables.find((t) => t.id === "group_stats")!.rows) row.cells = row.cells.map((x, i) => (i === 1 ? x! * 5 : x));
    const compared = (id: string, of: DataAnalysisResult, axis: Of | null) => entry(id, of, "Mean satisfaction", axis);
    const [sum, mean] = [compared("A", sums, null), compared("B", results.welch, three)];
    const why = /^Other units: the mean of “Mean satisfaction” is 1\d\.\d+ in one of them, and in the other it can only lie between 1 and 5\./;
    expect(whyOut(sourceOf(sum), mean, "en")).toMatch(why);
    expect(whyOut(sourceOf(mean), sum, "en")).toMatch(why);
    expect(whyOut(sourceOf(mean), sum, "ar")).toMatch(/^وحدات مختلفة: /);
    expect(whyOut(sourceOf(compared("A", results.welch, null)), mean, "en")).toBeNull();

    const turned = ease("B", { ...three, reversed: three.items });
    expect(whyOut(sourceOf(ease("A", three)), turned, "en")).toBe("The other direction: the answers of “Mean ease” are reversed in one of them and not in the other.");
    expect(whyOut(sourceOf(ease("A", { ...three, reversed: ["V1"] })), ease("B", { ...three, reversed: ["V2", "V3"] }), "en")).toContain("The other direction");
    expect(whyOut(sourceOf(ease("A", { ...three, reversed: ["V1"] })), ease("B", { ...three, reversed: ["V1"] }), "en")).toBeNull();
    // A result that was turned round after the table was made does not go into it by "take the new numbers".
    const items = [ease("A", three), ease("B", three)];
    const now = [items[0], { ...turned, result: { ...turned.result, tables: results.regression.tables.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c) => c && c * 1.1) })) })) } }];
    expect([...movedIn(recordOf(items), now)]).toEqual([["B", "other"]]);
  });

  it("is told for three models of axes, and for two of them by the marks that their drawings have", () => {
    const other = structuredClone(results.sem);
    other.structure!.constructs[0].items = other.structure!.constructs[0].items.slice(1);
    const [name, gone] = [results.sem.structure!.constructs[0].name, results.sem.structure!.constructs[0].items[0]];
    const model = (id: string, r: DataAnalysisResult): AnalysisItem => ({ ...entry(id, r, "none", null), made: null });
    const models = [model("A", results.sem), model("B", other), model("C", results.sem)];
    const told = `“${name}” is not made of the same items: only in “A”, “C”: “${gone}”.`;
    expect(noteOf(models)).toContain(told);
    expect(noteOf(models.slice(0, 2))).not.toContain("is not made of the same items");
    // One row for each model, such as its fit, comes without drawings.
    const { sources } = recordOf(models.slice(0, 2));
    const columns = offered(sourcesOfTable({ sources, digits: null }, "en", buildReport), { layout: "lines", table: "" }).columns.slice(0, 3).map((c) => c.key);
    expect(columns).toHaveLength(3);
    expect(noteOf(models.slice(0, 2), "en", { picked: { layout: "lines", table: "", columns, rows: [] } })).toContain(`“${name}” is not made of the same items: only in “A”: “${gone}”.`);
  });

  it("follows the names of the thesis, comes back from a file, and is taken with the new numbers", () => {
    const items = [ease("A", three), ease("B", four)];
    const table: AnalysisItem = { id: "t", kind: "analysis", title: null, addedAt: "", aiDraft: null, made: null, result: resultOf(recordOf(items)) };
    const read = readOutputs(JSON.parse(JSON.stringify({ v: 1, items: [...items, table] })));
    expect((read!.items.at(-1) as AnalysisItem).result.joined).toEqual(table.result.joined);
    const [shown] = itemsIn([table], setName(setName(NO_WORDS, EASE, "ar", "سهولة الاستخدام"), "q3", "ar", "السؤال الثالث"), "ar") as AnalysisItem[];
    expect(buildReport(shown.result, "ar").tables[0].note).toContain("«سهولة الاستخدام» ليس من نفس الفقرات في كل النتائج: في «A» فقط: «السؤال الثالث»");

    const now = ease("B", three, { tables: results.regression.tables.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c) => c && c * 1.1) })) })) });
    const taken = withNewNumbers(table.result.joined!, [items[0], now]);
    expect(taken.sources[1].axes).toEqual([{ name: EASE, items: ["q1", "q2", "q3"], reversed: [] }]);
    expect(buildReport(resultOf(taken), "en").tables[0].note).not.toContain("not made of");
  });
});

describe("results that are about one group each", () => {
  const each = (text: string, n: number) => entry(text, results.regression, EASE, null, { only: { column: "Gender", text, groups: 2 }, rowsUsed: n });
  const items = [each("Female", 60), each("Male", 58)].map((i) => ({ ...i, title: null }));
  it("are called by their groups, and the note says what such a table cannot show", () => {
    const report = buildReport(resultOf(recordOf(items)), "en");
    expect(sourcesOfTable(recordOf(items), "en", buildReport).map((s) => s.name)).toEqual(["Female", "Male"]);
    expect(report.title).toBe("Linear regression: Mean satisfaction, for each group of “Gender” (2 results)");
    expect(report.tables[0].note).toContain("Each result is about one group of “Gender”: “Female” (n = 60), “Male” (n = 58). A clear result in one group and none in another does not show that the groups differ");
    expect(report.tables[0].note).not.toContain("do not rest on the same people");
    expect(noteOf(items, "ar")).toContain("كل نتيجة عن مجموعة واحدة من «Gender»: «Female» (n = 60)، «Male» (n = 58).");
  });
  it("keep their usual names where two are about the same group", () => {
    const twice = [items[0], { ...items[0], id: "x" }];
    expect(sourcesOfTable(recordOf(twice), "en", buildReport).map((s) => s.name)).toEqual(["Model 1", "Model 2"]);
  });
});
