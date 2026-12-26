import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult, JoinedRecord, ReportFigure } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { firstPick, resultOf, sourceOf, versionsOf } from "./joinedFit";
import { sourcesOfTable } from "./joinedReport";
import { wayBetween } from "./modelEdits";
import { reportsOf } from "./outputExport";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";

type Drawn = Extract<ReportFigure, { type: "structure" }>;
type Arrow = [from: string, to: string];
const results = structuredClone(sample) as unknown as Record<string, DataAnalysisResult>;
const LOCALES = ["en", "ar"] as const;
const KINDS = ["pls", "sem"] as const;
const ALL: Arrow[] = [["Ease", "Interaction"], ["Interaction", "Satisfaction"], ["Ease", "Satisfaction"]];

const itemOf = (result: DataAnalysisResult, id: string, patch: Partial<AnalysisItem> = {}): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "2026-01-01T00:00:00Z", aiDraft: null, made: null, result, ...patch });

/** The model of a sample with other arrows between its axes, each with numbers of its own. */
function version(kind: (typeof KINDS)[number], arrows: Arrow[], by: number): DataAnalysisResult {
  const result = structuredClone(results[kind]);
  const structure = result.structure!;
  for (const name of arrows.flat()) if (!structure.constructs.some((c) => c.name === name)) structure.constructs.push({ name, items: [`${name} 1`, `${name} 2`], formative: false });
  const at = (name: string) => structure.constructs.findIndex((c) => c.name === name);
  structure.paths = arrows.map(([from, to]) => [at(from), at(to)]);
  const table = result.tables.find((t) => t.id === `${kind}_paths`)!;
  const [first] = table.rows;
  table.rows = arrows.map((names, i) => ({ ...first, label: { ...first.label, key: names.map((n) => `L${at(n) + 1}`).join("|"), names: [...names] }, cells: first.cells.map((x) => (x === null ? null : x + by + i / 10)) }));
  return result;
}
const joined = (all: DataAnalysisResult[], patch: Partial<JoinedRecord> = {}) => {
  const sources = all.map((r, i) => sourceOf(itemOf(r, `r${i + 1}`)));
  const picked = firstPick(sourcesOfTable({ sources, digits: null }, "en", buildReport));
  return resultOf({ sources, picked, digits: null, title: "", note: "", ...patch });
};
const drawingsOf = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => (buildReport(r, locale).figures ?? []) as Drawn[];
const arrowOf = (d: Drawn, from: string, to: string) => d.paths.find((p) => d.constructs[p.from].name === from && d.constructs[p.to].name === to);
const clean = (s: string) => s.replace(/[\u200e\u200f]/g, "").replace(/ +/g, " ");

describe("two versions of one model beside each other", () => {
  it.each(KINDS)("shows the numbers of each version of %s as its own drawing has them, and everything in one place", (kind) => {
    const both = [version(kind, ALL, 0), version(kind, ALL.slice(0, 2), 0.03)];
    for (const locale of LOCALES) {
      const drawn = drawingsOf(joined(both), locale);
      expect(drawn).toHaveLength(2);
      expect(drawn[0].constructs.map((c) => c.name)).toEqual(drawn[1].constructs.map((c) => c.name));
      expect(drawn[0].places).toEqual(drawn[1].places);
      both.forEach((r, i) => {
        const own = (buildReport(r, locale).figures ?? []).find((f): f is Drawn => f.type === "structure")!;
        expect(own.paths.length).toBeGreaterThan(1);
        for (const p of own.paths) expect(arrowOf(drawn[i], own.constructs[p.from].name, own.constructs[p.to].name)).toMatchObject({ text: p.text, clear: p.clear });
        expect(drawn[i].constructs.map((c) => c.note)).toEqual(own.constructs.map((c) => c.note));
      });
    }
  });

  it("tells an arrow that only one of them has, by a thick line there and a dotted one without a number in the other", () => {
    const r = joined([version("sem", ALL, 0), version("sem", ALL.slice(0, 2), 0.03)]);
    const [one, two] = drawingsOf(r);
    expect(arrowOf(one, "Ease", "Satisfaction")).toMatchObject({ only: "here" });
    expect(arrowOf(two, "Ease", "Satisfaction")).toMatchObject({ only: "there", text: "" });
    expect(arrowOf(one, "Ease", "Interaction")!.only).toBeUndefined();
    expect(one.caption).toContain("A thick arrow: only in this version.");
    expect(one.caption).not.toContain("dotted");
    expect(two.caption).toContain("only in the other version");
    const { paragraphs, tables } = buildReport(r, "en");
    expect(paragraphs.map(clean)).toContain("Arrows only in “Model 1”: “Ease” → “Satisfaction”.");
    const row = tables[0].rows.find((x) => clean(x[0]).trim() === "Ease → Satisfaction")!;
    expect(row.slice(3)).toEqual(["", ""]);
    expect(buildReport(r, "ar").paragraphs.map(clean)).toContain("أسهم في «النموذج 1» فقط: «Ease» ← «Satisfaction».");
  });

  it("shows a turned arrow in its own direction in each, and lets no circle decide the places", () => {
    const back: Arrow[] = [["Ease", "Interaction"], ["Satisfaction", "Interaction"]];
    const r = joined([version("pls", ALL, 0), version("pls", back, 0.03)]);
    const [one, two] = drawingsOf(r);
    expect(arrowOf(one, "Interaction", "Satisfaction")).toMatchObject({ only: "here" });
    expect(arrowOf(one, "Satisfaction", "Interaction")).toBeUndefined();
    expect(arrowOf(two, "Satisfaction", "Interaction")).toMatchObject({ only: "here" });
    expect(arrowOf(two, "Interaction", "Satisfaction")).toBeUndefined();
    const places = one.places!.map(({ from, to }): [number, number] => [from, to]);
    for (const [from, to] of places) expect(wayBetween(places, to, from)).toBeNull();
    expect(buildReport(r, "en").paragraphs.map(clean)).toContain("The arrow points the other way: “Interaction” → “Satisfaction” in “Model 1”, and “Satisfaction” → “Interaction” in “Model 2”.");
  });

  it("keeps the place of an axis that only one of them has, and says that it is not there", () => {
    const more: Arrow[] = [...ALL, ["Trust", "Satisfaction"]];
    const r = joined([version("pls", ALL, 0), version("pls", more, 0.03)]);
    const [one, two] = drawingsOf(r);
    expect(one.constructs.find((c) => c.name === "Trust")).toMatchObject({ gone: true, note: "not in this version" });
    expect(two.constructs.find((c) => c.name === "Trust")!.gone).toBeUndefined();
    expect(arrowOf(one, "Trust", "Satisfaction")).toMatchObject({ only: "there" });
    expect(buildReport(r, "en").paragraphs).toContain("Axes only in “Model 2”: “Trust”.");
  });

  it("marks the numbers that are not about the same thing, in both drawings and in the table, and says why", () => {
    const other = version("sem", ALL, 0.03);
    const [ease] = other.structure!.constructs;
    ease.items = [...ease.items.slice(1), "Another item"];
    const r = joined([version("sem", ALL, 0), other]);
    for (const d of drawingsOf(r)) {
      expect(arrowOf(d, "Ease", "Interaction")!.text).toMatch(/^-?[\d.]+ †$/);
      expect(arrowOf(d, "Interaction", "Satisfaction")!.text).toMatch(/^-?[\d.]+$/);
      expect(d.caption).toContain("†");
    }
    const [table] = buildReport(r, "en").tables;
    expect(table.rows.map((x) => [clean(x[0]).trim(), x[0].endsWith("†")])).toEqual([["Ease → Interaction †", true], ["Interaction → Satisfaction", false], ["Ease → Satisfaction †", true]]);
    expect(table.note).toContain("†: the two numbers in this row cannot be compared, because each version measures “Ease” in its own way.");
    expect(buildReport(r, "en").paragraphs.join(" ")).toContain("The items of “Ease” differ. Only in “Model 1”: ");
    // An arrow that only one of them has needs no mark: there is nothing beside it.
    const alone = joined([version("sem", ALL, 0), { ...other, structure: { ...other.structure!, paths: other.structure!.paths.slice(0, 2) } }]);
    expect(arrowOf(drawingsOf(alone)[0], "Ease", "Satisfaction")!.text).not.toContain("†");
  });

  it("tells axes that are measured by their items from those that are made up by them", () => {
    const other = version("pls", ALL, 0.03);
    other.structure!.constructs[0].formative = true;
    const r = joined([version("pls", ALL, 0), other]);
    expect(buildReport(r, "en").paragraphs).toContain("“Ease” is made up by its items in one version, and measured by them in the other.");
    expect(arrowOf(drawingsOf(r)[0], "Ease", "Interaction")!.text).toContain("†");
  });

  it("says when nothing in the models differs", () => {
    const r = joined([version("pls", ALL, 0), { ...version("pls", ALL, 0.03), rowsUsed: 90 }]);
    expect(buildReport(r, "en").paragraphs).toContain("Both versions have the same axes, items and arrows.");
    expect(buildReport(r, "en").tables[0].note).toContain("The results do not rest on the same people");
  });

  it("writes the drawings with the decimals of the table, and gives them to the files", () => {
    const r = joined([version("sem", ALL, 0), version("sem", ALL.slice(0, 2), 0.03)], { digits: 2 });
    const report = buildReport(r, "en");
    const beta = report.tables[0].rows[0][1];
    expect(beta).toMatch(/^-?\d\.\d\d$/);
    expect(arrowOf(report.figures![0] as Drawn, "Ease", "Interaction")!.text).toBe(beta);
    const [file] = reportsOf([itemOf(r, "t")], "en", DEFAULT_LOOK);
    expect(file.figures).toHaveLength(2);
  });

  it("draws nothing for three results, for the fit alone, or for another table", () => {
    const both = [version("sem", ALL, 0), version("sem", ALL.slice(0, 2), 0.03)];
    expect(drawingsOf(joined([...both, version("sem", ALL.slice(1), 0.05)]))).toHaveLength(0);
    expect(drawingsOf(joined(both, { picked: { layout: "lines", table: "", columns: ["sem_fit/srmr/value"], rows: [] } }))).toHaveLength(0);
    expect(drawingsOf(joined([results.reliability, results.reliability]))).toHaveLength(0);
  });

  it("finds the newest other version of a model, and none for another kind or another set of axes", () => {
    const strange = JSON.parse(JSON.stringify(version("pls", ALL, 0)).replaceAll("Ease", "A").replaceAll("Interaction", "B").replaceAll("Satisfaction", "C")) as DataAnalysisResult;
    const items = [itemOf(version("pls", ALL, 0), "a"), itemOf(version("pls", ALL.slice(1), 0), "b"), itemOf(version("pls", ALL.slice(0, 2), 0), "c"), itemOf(version("sem", ALL, 0), "d"), itemOf(strange, "e"), itemOf(results.cfa, "f")];
    expect(versionsOf(items[0], items)).toEqual(["a", "c"]);
    expect(versionsOf(items[2], items)).toEqual(["b", "c"]);
    expect(versionsOf(items[3], items)).toBeNull();
    expect(versionsOf(items[4], items)).toBeNull();
    expect(versionsOf(items[5], items)).toBeNull();
  });
});
