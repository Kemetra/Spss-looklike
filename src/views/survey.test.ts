import { renderToStaticMarkup } from "react-dom/server";
import React, { createElement } from "react";
import { describe, expect, it } from "vitest";
import { EffectForest } from "../components/EffectForest";
import { ReportFigures } from "../components/ReportFigures";
import { I18nProvider } from "../i18n";
import type { DataAnalysisResult, DataColumn, DatasetSummary, StudyKind } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { effectForests } from "./effectForest";
import { findingsOf, testName } from "./findings";
import { readKey } from "./moreChoices";
import type { OutputItem } from "./outputs";
import { NO_PUBLISHED, STUDY_KINDS, readPublished, type PublishedDraft } from "./publishedNumbers";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const text = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(r, locale).paragraphs.join("\n").replace(/\u200e/g, "");
/** The same result with some cells changed. */
function changed(r: DataAnalysisResult, table: string, row: string, cells: Record<string, number | null>): DataAnalysisResult {
  const copy = structuredClone(r);
  const t = copy.tables.find((x) => x.id === table)!;
  const at = t.rows.find((x) => x.label.key === row)!.cells;
  for (const [column, value] of Object.entries(cells)) at[t.columns.findIndex((c) => c.key === column)] = value;
  return copy;
}

const column = (key: string, words: string[], distinct = 40): DataColumn => ({
  key, name: key, description: null, kind: words.length > 0 && Number.isNaN(Number(words[0])) ? "text" : "numeric", valid: 60, missing: 0, distinct: words.length || distinct, strayText: [], categorical: words.length > 0, labelled: false, suspectCodes: [], origin: null,
  answers: words.map((w, i) => ({ value: Number.isNaN(Number(w)) ? i + 1 : Number(w), text: w, count: 10 })),
}) as DataColumn;
const data = {
  token: "t", fileName: "f.csv", rows: 60, sheet: null, sheets: [], encoding: null, sha256: "x", preview: [],
  columns: [column("V1", ["a", "b", "c"]), column("V2", ["a", "b", "d"]), column("V3", ["0", "1"]), column("V4", []), column("V5", []), column("V6", ["1", "2", "3"]), column("V7", ["1", "2", "3"]), column("V8", ["tea", "coffee"])],
} as unknown as DatasetSummary;
const read = (choices: Partial<Choices>) => readChoices(data, { ...NO_CHOICES, ...choices });

describe("choosing", () => {
  it("needs the right answer of every item, and knows it where items hold 0 and 1", () => {
    const start: Partial<Choices> = { kind: "test_items", chosen: ["V1", "V2", "V3"] };
    expect(read(start).more?.right).toEqual(["", "", "1"]);
    expect(read(start).request).toBeNull();
    expect(read({ ...start, right: { V1: "2", V2: "3" } }).request).toMatchObject({ variables: ["V1", "V2", "V3"], more: { task: "wrong", right: [2, 3, 1] } });
    // An answer that the column does not have is no right answer.
    expect(read({ ...start, right: { V1: "9", V2: "3" } }).request).toBeNull();
  });

  it("reads an answer key by the words of each item", () => {
    const items = ["V1", "V2", "V3"].map((key) => ({ key, answers: data.columns.find((c) => c.key === key)!.answers }));
    expect(readKey("B، d 1", items)).toEqual({ V1: "2", V2: "3", V3: "1" });
    expect(readKey("b d", items)).toBeNull();
    expect(readKey("b c 1", items)).toBeNull();
  });

  it("takes places for a ranking and words for paired questions", () => {
    expect(read({ kind: "preferences", chosen: ["V6"] }).request).toBeNull();
    expect(read({ kind: "preferences", chosen: ["V6", "V7", "V8"] }).request).toMatchObject({ variables: ["V6", "V7"], more: { task: "rank" } });
    expect(read({ kind: "preferences", task: "pairs", chosen: ["V8"] }).request).toMatchObject({ variables: ["V8"], more: { task: "pairs" } });
  });

  it("needs two columns of three answers for a map, and the time of a change for a trend", () => {
    expect(read({ kind: "answer_map", outcome: "V1" }).request).toBeNull();
    expect(read({ kind: "answer_map", outcome: "V1", group: "V2" }).request).toMatchObject({ outcome: "V1", group: "V2", variables: [] });
    expect(read({ kind: "answer_map", outcome: "V1", group: "V8" }).request).toBeNull();
    expect(read({ kind: "trend_change", outcome: "V4" }).request).toBeNull();
    expect(read({ kind: "trend_change", outcome: "V4", known: "20" }).request).toMatchObject({ outcome: "V4", group: null, more: { task: "none", number: 20 } });
  });

  it("lets the program suggest the number of groups, or takes one", () => {
    expect(read({ kind: "clusters", chosen: ["V4"] }).request).toBeNull();
    expect(read({ kind: "clusters", chosen: ["V4", "V5"] }).request?.further?.count ?? null).toBeNull();
    expect(read({ kind: "clusters", chosen: ["V4", "V5"], count: 3 }).request).toMatchObject({ further: { count: 3 } });
  });
});

describe("the words of the results", () => {
  it("name weak items, and an item that low scorers get right more often", () => {
    expect(text(results.test_items)).toContain("KR-20) is 0.694");
    expect(text(results.test_items)).toContain("No item stands out");
    const odd = text(changed(results.test_items, "test_items", "V1", { discrimination: -0.1, right_percent: 95 }));
    expect(odd).toContain("“q1”");
    expect(odd).not.toContain("No item stands out");
  });

  it("say which preferences are clear, and do not call a chance order an order", () => {
    expect(text(results.prefer_ranks)).toContain("“coffee” before “water” (85.0%)");
    expect(text(results.prefer_pairs)).toContain("F(2, 43) = 6.957, p = .002");
    const flat = text(changed(results.prefer_ranks, "prefer_test", "friedman", { p: 0.4 }));
    expect(flat).toContain("no sufficient evidence");
    expect(testName(results.prefer_pairs, "en")).toContain("Bradley-Terry");
    // An option exactly at the average has the strength zero.
    expect(buildReport(results.prefer_pairs, "en").tables.flatMap((t) => t.rows.flat()).filter((c) => /0\.0{6}/.test(c))).toEqual([]);
  });

  it("warn that groups may be one crowd, whether or not a number was asked for", () => {
    expect(text(results.clusters)).toContain("no sufficient evidence that real groups exist");
    expect(text(results.clusters_three)).toContain("set beforehand");
    const real = text(changed(results.clusters, "cluster_check", "real_groups", { p: 0.01 }));
    expect(real).not.toContain("no sufficient evidence");
  });

  it("tell the jump and the change of the slope apart", () => {
    expect(text(results.trend_change)).toContain("jumped up by 11.706");
    expect(findingsOf(results.trend_change, "en").map((f) => [f.key, f.main, f.sign])).toEqual([["trend:jump", true, 1], ["trend:slope_change", false, 1]]);
    expect(text(changed(results.trend_change, "trend_coefficients", "jump", { p: 0.3 }))).toContain("no sufficient evidence");
  });

  it("read a ratio against 1, not against 0", () => {
    const [odds] = findingsOf(results.studies_events, "en");
    expect(odds).toMatchObject({ clear: true, sign: -1, directions: ["Below 1", "Above 1"] });
    expect(findingsOf(results.studies_means, "en")[0]).toMatchObject({ sign: 1, directions: ["Below 0", "Above 0"] });
    expect(text(results.studies_events)).toContain("below 1 (OR = 0.475");
    expect(text(results.studies_means)).toContain("fewer than 10 studies");
    expect(buildReport(results.studies_means, "en").footnotes.join()).not.toContain("not named");
  });
});

const item = (id: string, result: DataAnalysisResult): OutputItem => ({ id, title: null, kind: "analysis", result, aiDraft: null, made: null }) as unknown as OutputItem;
const draw = (node: React.ReactElement) => renderToStaticMarkup(createElement(I18nProvider, null, node));

describe("the drawings", () => {
  it("hold only real numbers", () => {
    for (const name of ["prefer_ranks", "answer_map", "trend_change", "clusters", "clusters_three", "studies_events", "studies_means"]) {
      const { figures } = buildReport(results[name], "en");
      expect(figures?.length, name).toBeGreaterThan(0);
      const html = draw(createElement(ReportFigures, { figures }));
      expect(html, name).toContain("<figure");
      expect(html, name).not.toMatch(/NaN|Infinity|undefined/);
    }
  });

  it("put every saved effect on the drawing of its own kind, once", () => {
    const items = ["welch", "anova", "correlation", "correlation", "outcomes_two", "logistic", "descriptives", "studies_means", "paired", "sem"].map((name, i) => item(`${i}`, results[name]));
    const { figures, without } = effectForests(items, "en");
    expect(figures.map((f) => [f.x.split(" ")[0], f.rows.length, f.none, f.ratio])).toEqual([
      ["Difference", 4, 0, false], ["Difference", 1, 0, false], ["Share", 1, 0, false], ["Correlation", 1, 0, false], ["Odds", 2, 1, true], ["Paths", 3, 0, false],
    ]);
    expect(figures[0].rows[0]).toMatchObject({ name: '"Mean satisfaction", "Female" minus "Male"', clear: false });
    expect(figures[0].rows[1]).toMatchObject({ name: '"reading" by "way"', clear: true });
    // Studies of other people are no results of this thesis, and are not called missing.
    expect(without).toEqual([buildReport(results.descriptives, "en").title]);
    const html = draw(createElement(EffectForest, { items, onClose: () => {} }));
    expect(html).not.toMatch(/NaN|Infinity|undefined/);
    expect(effectForests([], "ar")).toEqual({ figures: [], without: [] });
  });
});

describe("typing published studies", () => {
  const study = (name: string, numbers: string[]) => ({ name, numbers });
  const typed = (kind: StudyKind, ...numbers: string[][]): PublishedDraft => ({ ...NO_PUBLISHED, mode: "studies", measure: "Joy", kind, studies: numbers.map((n, i) => study(`S${i}`, n)) });
  it("reads each kind of number and skips empty rows", () => {
    const draft = typed("correlations", ["٠٫٣", "100"], [".5", "50"]);
    expect(readPublished({ ...draft, studies: [...draft.studies, study("", ["", ""])] })).toEqual({
      request: { source: "", matters: null, numbers: { type: "studies", measure: "Joy", kind: "correlations", studies: [{ name: "S0", numbers: [0.3, 100] }, { name: "S1", numbers: [0.5, 50] }] } },
    });
    expect(STUDY_KINDS).toHaveLength(5);
  });

  it("says what is wrong", () => {
    const good = { correlations: [".5", "50"], events: ["3", "20", "5", "20"], ratios: ["1.5", "1.1", "2"], differences: ["1", "0", "2"], means: ["3", "1", "20", "2", "1", "20"] };
    const problem = (kind: StudyKind, wrong: string[]) => readPublished(typed(kind, good[kind], wrong));
    expect(problem("correlations", ["1", "50"])).toEqual({ problem: "r" });
    expect(problem("correlations", [".2", "3"])).toEqual({ problem: "few" });
    expect(problem("events", ["30", "20", "5", "20"])).toEqual({ problem: "events" });
    expect(problem("ratios", ["1.5", "0", "2"])).toEqual({ problem: "ratio" });
    expect(problem("differences", ["3", "0", "2"])).toEqual({ problem: "interval" });
    expect(problem("means", ["3", "1", "20", "2", "1", ""])).toEqual({ problem: "number" });
    expect(problem("means", ["3", "1", "20", "2", "1", "1"])).toEqual({ problem: "people" });
    expect(readPublished(typed("ratios", good.ratios))).toEqual({ problem: "names" });
    for (const kind of STUDY_KINDS) expect(problem(kind, good[kind])).toHaveProperty("request");
  });
});
