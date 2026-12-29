import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { ReportFigures } from "../components/ReportFigures";
import { I18nProvider } from "../i18n";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { EXAMPLES, NO_CHOICES, readChoices, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsOf } from "./findings";
import { markId } from "./moreChoices";
import { NO_PUBLISHED, addMeasure, pairsOf, readPublished, removeMeasure, type PublishedDraft } from "./publishedNumbers";
import { recipeName } from "./strongerReport";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const text = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(r, locale).paragraphs.join("\n").replace(/\u200e/g, "");
function changed(r: DataAnalysisResult, table: string, row: string, cells: Record<string, number | null>): DataAnalysisResult {
  const copy = structuredClone(r);
  const t = copy.tables.find((x) => x.id === table)!;
  const at = t.rows.find((x) => x.label.key === row)!.cells;
  for (const [column, value] of Object.entries(cells)) at[t.columns.findIndex((c) => c.key === column)] = value;
  return copy;
}
const noted = (r: DataAnalysisResult, code: string, key: string): DataAnalysisResult => ({ ...r, notes: [...r.notes, { code, detail: { key, names: [] } }] });

const column = (key: string, usual: [number, number, number] | null, words: string[] = []) =>
  ({ key, name: key, description: null, kind: usual ? "numeric" : "text", valid: 60, missing: 0, distinct: words.length || 30, strayText: [], categorical: words.length > 0, labelled: false, suspectCodes: [], low: usual && 0, high: usual && 100, usual, answers: words.map((w, i) => ({ value: i + 1, text: w, count: 10 })) }) as unknown as DataColumn;
const data = {
  token: "t", fileName: "f.csv", rows: 60, sheet: null, sheets: [], encoding: null, sha256: "x", preview: [],
  columns: [column("V1", [20, 50, 80]), column("V2", [10, 30, 60]), column("V3", [5, 5, 9]), column("V4", null, ["no", "yes"])],
} as unknown as DatasetSummary;
const read = (choices: Partial<Choices>) => readChoices(data, { ...NO_CHOICES, ...choices });

describe("choosing", () => {
  it("asks for a result and what it may need", () => {
    expect(read({ kind: "must_have", outcome: "V1" }).request).toBeNull();
    expect(read({ kind: "must_have", outcome: "V1", chosen: ["V2"] }).request).toMatchObject({ analysis: "must_have", outcome: "V1", variables: ["V2"], more: { task: "high" } });
  });
  it("suggests the marks of a set, and wants them from low to high", () => {
    const start: Partial<Choices> = { kind: "recipes", outcome: "V1", chosen: ["V2", "V4"], members: { V4: "2" } };
    const sets = read(start).request?.more?.sets;
    expect(sets?.map((s) => s.column)).toEqual(expect.arrayContaining(["V1", "V2", "V4"]));
    expect(sets?.find((s) => s.column === "V2")?.marks).toHaveLength(3);
    expect(sets?.find((s) => s.column === "V4")?.member).toBe(2);
    expect(read({ ...start, members: {} }).request).toBeNull();
    expect(read({ ...start, marks: { [markId("V2", 0)]: "90" } }).request).toBeNull();
  });
});

describe("what a result was never seen without", () => {
  const r = results.must_have;
  it("reads only a large and unlikely corner as a must-have", () => {
    expect(text(r)).toMatch(/A high “performance” was not seen without enough of “training”/);
    expect(text(r)).toMatch(/no sufficient evidence that a high “performance” needs: “motivation” \(p = /);
    // Unlikely by chance, but too small to matter.
    expect(text(changed(r, "must_effects", "V2", { steps_d: 0.05 }))).not.toMatch(/was not seen without/);
    expect(findingsOf(r, "en").map((f) => f.clear)).toEqual([true, false]);
  });
  it("draws the corner of each factor, and keeps its points out of the tables", () => {
    const report = buildReport(r, "ar");
    expect(report.figures?.filter((f) => f.type === "corner")).toHaveLength(2);
    expect(report.tables).toHaveLength(2);
    const drawn = renderToStaticMarkup(createElement(I18nProvider, null, createElement(ReportFigures, { figures: report.figures })));
    expect(drawn).toContain("<circle");
    expect(drawn).not.toMatch(/NaN|undefined|Infinity/);
  });
  it("warns when one person carries it", () => {
    expect(text(changed(r, "must_effects", "V2", { without_one: 0.05 }))).toMatch(/rests on few people/);
  });
});

describe("recipes", () => {
  const r = results.recipes;
  it("names absence in words", () => {
    const l = { key: "V2|~V3", names: ["skill", "help"] };
    expect([recipeName(l, "en"), recipeName(l, "ar")]).toEqual(["\u200eskill \u200e+\u200e no help", "\u200fskill \u200f+\u200f غياب help"]);
  });
  it("leaves a name alone as it is, and keeps the ends of a name in the other language", () => {
    const named = (names: string[], locale: "ar" | "en", key = names.map((_, i) => `V${i}`).join("|")) => recipeName({ key, names }, locale);
    for (const name of ["5 years", "I like it.", "(new) Ease", "C++", "رضا (CSAT)", "5 سنوات خبرة"]) expect([named([name], "ar"), named([name], "en")]).toEqual([name, name]);
    expect(named(["Fun", "5 years"], "ar", "V1|~V2")).toBe("\u200fFun \u200f+\u200f غياب \u200e5 years\u200e");
    expect(named(["النوع", "رضا (CSAT)"], "en", "V1|~V2")).toBe("\u200eالنوع \u200e+\u200e no \u2067رضا (CSAT)\u2069");
    expect(named(["5 years", "(new) Ease"], "en")).toBe("\u200e5 years \u200e+\u200e (new) Ease");
  });
  it("tells the recipes, their reach, and the marks they rest on", () => {
    expect(text(r)).toMatch(/2 recipes lead to “success”/);
    expect(text(r)).toMatch(/Recipe 1: “funding \+ mentor”/);
    expect(text(r)).toMatch(/exactly on the middle mark/);
    const parts = buildReport(r, "en").tables.find((t) => t.title.startsWith("What each recipe holds"))!;
    expect(parts.rows[1]).toEqual(["Recipe 2", "●", "•", "", "●"]);
  });
  it("says when it may be chance, and when nothing was found", () => {
    expect(text(changed(r, "recipe_chance", "real_rows", { p: 0.4 }))).toMatch(/may be chance/);
    const none = { ...r, tables: r.tables.filter((t) => !["recipes", "recipe_parts", "recipe_total", "recipe_chance"].includes(t.id)) };
    expect(text(none)).toMatch(/No combination leads to/);
    expect(text(noted(none, "every_row_leads", "1"))).toMatch(/Every combination leads to/);
  });
});

describe("how people choose", () => {
  it("orders the features, and names the best and the worst level", () => {
    const said = text(results.choices);
    expect(said).toMatch(/“delivery” moves the choice most/);
    expect(said).toMatch(/In “delivery”, people like “same day” best and “a week” least/);
    expect(said).toMatch(/no sufficient evidence that the choice depends on: “free return”/);
    expect(said).not.toMatch(/In “free return”/);
    expect(buildReport(results.choices, "en").figures?.map((f) => f.type)).toEqual(["shares", "forest"]);
  });
  it("reads the test of a part from new and from older results", () => {
    const stats = (r: DataAnalysisResult) => findingsOf(r, "en").filter((f) => f.key.startsWith("choice:")).map((f) => f.stat);
    expect(stats(results.choices)[0]).toMatch(/^χ²\(\d+\) = /);
    const tables = results.choices.tables.map((t) => t.id !== "choice_importance" ? t : {
      ...t, columns: ["importance", "f", "df1", "df2", "p"].map((key) => ({ key, names: [] })), rows: t.rows.map((r) => ({ ...r, cells: [50, 4.2, 2, 38, 0.02] })),
    });
    expect(stats({ ...results.choices, tables })[0]).toMatch(/^F\(2, 38\) = 4\.20/);
  });
});

describe("a model on published studies", () => {
  it("judges the fit by the usual limits", () => {
    const r = results.joint_model;
    const count = r.tables.find((x) => x.id === "joint_studies")!.rows.length;
    const tried = (n: number) => buildReport({ ...r, notes: [...r.notes.filter((x) => x.code !== "studies_left_out"), { code: "studies_left_out", detail: { key: String(n), names: [] } }] }, "en").paragraphs.join("\n");
    expect(tried(count)).not.toContain("Leaving out one study at a time");
    expect(tried(count - 1)).toContain(`worked for ${count - 1} of the ${count} studies`);
    expect(text(r)).toMatch(/only in part/);
    let good = changed(r, "joint_fit", "cfi", { value: 0.98 });
    good = changed(good, "joint_fit", "rmsea", { value: 0.03 });
    good = changed(good, "joint_fit", "srmr", { value: 0.03 });
    expect(text(good)).toMatch(/agrees well/);
    expect(text(good)).not.toMatch(/It misses most/);
    const chi = (x: DataAnalysisResult) => buildReport(x, "en").tables.flatMap((t) => t.rows).find((row) => row[0] === "Chi-square");
    expect(chi(r)).toEqual(["Chi-square", "196.42", "2", "< .001", "", ""]);
    // A model that fits exactly: the statistic is written as zero in the table too, and nothing beside it changes.
    expect(chi(changed(r, "joint_fit", "chi_square", { value: 3e-29 }))).toEqual(["Chi-square", "0.000", "2", "< .001", "", ""]);
    expect(buildReport(r, "en").footnotes.join(" ")).toMatch(/typed by the researcher/);
    expect(buildReport(r, "en").title).toMatch(/A model tested on published studies/);
  });

  it("warns that few studies which differ make the intervals too narrow", () => {
    const few = noted(results.joint_model, "few_studies", "6");
    const said = (p: number) => (buildReport(changed(few, "joint_spread", "between", { p }), "en").cautions ?? []).join(" ");
    expect(said(0.001)).toMatch(/there are only 6 of them\. The intervals of the arrows are then somewhat too narrow/);
    expect(said(0.4)).toMatch(/There are only 6 studies/);
    expect(said(0.4)).not.toMatch(/too narrow/);
  });

  const draft: PublishedDraft = {
    ...NO_PUBLISHED, mode: "model", measures: ["a", "b", "c"], arrows: ["0>1", "1>2"],
    tables: [{ name: "x", people: "100", r: [".3", "", ".5"] }, { name: "y", people: "٨٠", r: [".2", ".1", ".4"] }, { name: "", people: "", r: [] }],
  };
  const problem = (patch: Partial<PublishedDraft>) => {
    const got = readPublished({ ...draft, ...patch });
    return "problem" in got ? got.problem : null;
  };
  it("reads the tables with their gaps", () => {
    expect(readPublished(draft)).toEqual({
      request: { source: "", matters: null, numbers: { type: "model", names: ["a", "b", "c"], arrows: [[0, 1], [1, 2]], tables: [{ name: "x", people: 100, correlations: [[0.3], [null, 0.5]] }, { name: "y", people: 80, correlations: [[0.2], [0.1, 0.4]] }] } },
    });
  });
  it("says what is missing", () => {
    expect(problem({ arrows: [] })).toBe("arrows");
    expect(problem({ arrows: ["0>1"] })).toBe("alone");
    expect(problem({ arrows: ["0>1", "1>2", "2>0"] })).toBe("circle");
    expect(problem({ measures: ["a", "b"] })).toBe("three");
    const [x, y] = draft.tables;
    expect(problem({ tables: [x, { ...y, r: [".2", "", ".4"] }] })).toBe("pair");
    expect(problem({ tables: [x, { ...y, r: [".2", "1.2", ".4"] }] })).toBe("r");
    expect(problem({ tables: [x, { ...y, r: [".2", "?", ".4"] }] })).toBe("number");
    expect(problem({ tables: [x, { ...y, people: "3" }] })).toBe("few");
    expect(problem({ tables: [x] })).toBe("names");
  });
  it("keeps every number at its pair when a measure goes or comes", () => {
    const less = { ...draft, ...removeMeasure(draft, 0) };
    expect(less.tables[0].r).toEqual([".5"]);
    expect(less.arrows).toEqual(["0>1"]);
    const more = { ...draft, ...addMeasure(draft) };
    expect(pairsOf(more.measures.length).slice(0, 3)).toEqual(pairsOf(3));
  });
});

it("lets the ready-made question about recipes run with one press", () => {
  const { choices } = EXAMPLES.find((e) => e.id === "recipes")!;
  const words = choices.chosen.filter((key) => choices.roles[key] !== "amount");
  const columns = [choices.outcome, ...choices.chosen].map((key) => (words.includes(key) ? column(key, null, ["f", "m"]) : column(key, [2, 3, 4])));
  expect(words).toEqual(["V1"]);
  expect(readChoices({ ...data, columns }, choices).request?.more?.sets).toContainEqual({ column: "V1", member: 1 });
});
