import { describe, expect, it } from "vitest";
import type { ColumnOrigin, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import type { PlanSection } from "./planText";
import { eachAlone, ownFactors, saysTogether, sharedOutcomes, withShared } from "./sharedOutcome";
import { analysesIn, readForm, type MapRow, type MapStep } from "./thesisMap";

const column = (key: string, name: string, origin: ColumnOrigin | null = null): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 100, missing: 0, distinct: 60, strayText: [], categorical: false, labelled: false, suspectCodes: [], low: 1, high: 5, usual: null, answers: [], origin,
});
const axis = (key: string, name: string, items: string[]) => column(key, name, { type: "score", items, min: 1, max: 5, minAnswered: 0.8, total: false, partial: 0, unscored: 0 });
const data: DatasetSummary = {
  token: "t", fileName: "f.csv", sheet: null, sheets: [], encoding: null, sha256: "x", rows: 100, preview: [],
  columns: [
    ...["V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8"].map((k) => column(k, k)),
    axis("S1", "Rest", ["V1", "V2"]), axis("S2", "Light", ["V3", "V4"]), axis("S3", "Surroundings", ["V1", "V2", "V3", "V4"]), axis("S4", "Focus", ["V5", "V6"]), axis("S5", "Mood", ["V7", "V8"]),
  ],
};
const step = (analysis: "regression" | "correlation", outcome: string, variables: string[]): MapStep => ({ choices: readForm(data, { analysis, outcome, group: "", variables })!, reason: "", why: "effect", state: "waiting", itemId: null, error: null });
const row = (id: string, ...steps: MapStep[]): MapRow => ({ id, text: id, kind: "research", section: "", lacks: "", steps });
const mapOf = (...rows: MapRow[]) => ({ data, axes: [], rows });
const causes = (r: MapRow) => r.steps.map((s) => s.choices.chosen);

const rows = [row("all", step("regression", "S4", ["S3"])), row("rest", step("regression", "S4", ["S1"])), row("light", step("regression", "S4", ["S2"])), row("mood", step("regression", "S5", ["S1"]))];

describe("hypotheses with one outcome", () => {
  it("are found with their factors, and a total stays apart from its own parts", () => {
    expect(sharedOutcomes(mapOf(...rows))).toMatchObject([{ outcome: "S4", rows: ["rest", "light"], factors: ["S1", "S2"], apart: ["S3"], choices: { kind: "regression", outcome: "S4", chosen: ["S1", "S2"] } }]);
  });

  it("are no choice where there is one hypothesis, one factor, a total with one part, or another analysis", () => {
    const none = (...r: MapRow[]) => expect(sharedOutcomes(mapOf(...r))).toEqual([]);
    none(rows[1]);
    none(rows[1], row("again", step("regression", "S4", ["S1"])));
    none(rows[0], rows[1]);
    none(rows[1], rows[3]);
    none(rows[1], row("goes with", step("correlation", "", ["S4", "S2"])));
    // The assistant or the plan has put all factors in both already.
    none(row("a", step("regression", "S4", ["S1", "S2"])), row("b", step("regression", "S4", ["S2", "S1"])));
  });

  it("follow the items that an axis has on the map now", () => {
    const axes = [{ key: "S3", name: "Surroundings", items: ["V7", "V8"], turn: {}, own: false }];
    expect(sharedOutcomes({ data, axes, rows })[0]).toMatchObject({ rows: ["all", "rest", "light"], factors: ["S3", "S1", "S2"], apart: [] });
  });

  it("share one analysis after a yes, and go back to their own", () => {
    const shared = withShared(mapOf(...rows), { S4: true });
    expect(shared.map(causes)).toEqual([[["S3"]], [["S1", "S2"]], [["S1", "S2"]], [["S1"]]]);
    expect(shared[1].steps[0]).toMatchObject({ why: "held", alone: { why: "effect", choices: { chosen: ["S1"] } } });
    expect(analysesIn(shared.flatMap((r) => r.steps))).toHaveLength(3);
    // The same question is still there, to change the answer.
    expect(sharedOutcomes(mapOf(...shared))).toHaveLength(1);
    expect(withShared(mapOf(...shared), { S4: true })).toEqual(shared);
    expect(withShared(mapOf(...shared), { S4: false })).toEqual(rows);
    expect(eachAlone(shared)).toEqual(rows);
  });

  it("take in a hypothesis that comes later, and let go of one that the person changed", () => {
    const shared = withShared(mapOf(...rows, row("mood too", step("regression", "S4", ["S5"]))), { S4: true });
    expect(causes(shared[1])).toEqual([["S1", "S2", "S5"]]);
    const own = shared.map((r) => (r.id === "rest" ? { ...r, steps: [{ ...step("regression", "S4", ["S1"]), apart: true as const }] } : r));
    expect(withShared(mapOf(...own), { S4: true }).map(causes)).toEqual([[["S3"]], [["S1"]], [["S2", "S5"]], [["S1"]], [["S2", "S5"]]]);
  });
});

describe("what the plan says about it", () => {
  const section = (title: string, ...lines: string[]): PlanSection => ({ id: 1, title, kind: "other", lines });
  it("is quoted from the methods, in the words of the plan", () => {
    expect(saysTogether([section("3.4 Statistical analysis", "The data were cleaned first. Multiple linear regression tests the two factors. Tables follow.")])).toEqual({ text: "Multiple linear regression tests the two factors.", section: "3.4 Statistical analysis" });
    expect(saysTogether([section("الأساليب الإحصائية", "يستخدم الباحث الانحدار الخطي المتعدد لاختبار الفرضيات.")])?.text).toContain("المتعدد");
    expect(saysTogether([section("إجراءات التحليل", "يُختبر كل عامل بتثبيت باقي العوامل.")])?.section).toBe("إجراءات التحليل");
  });
  it("is not taken from earlier studies, nor from another analysis", () => {
    expect(saysTogether([section("2.3 Previous studies and their analysis", "They used multiple regression."), section("Introduction", "Multiple regression is common."), section("Data analysis", "Simple regression tests each factor.")])).toBeNull();
    expect(saysTogether([section("الدراسات السابقة", "استخدمت الدراسة الانحدار المتعدد.")])).toBeNull();
  });
  it("is shortened around its telling words when the sentence is long", () => {
    const said = saysTogether([section("Method", `${"long ".repeat(60)}multiple regression ${"tail ".repeat(60)}.`)])!;
    expect(said.text).toMatch(/^…long .*multiple regression.*tail…$/);
    expect(said.text.length).toBeLessThan(210);
    expect(saysTogether([section("Method", `${"long ".repeat(60)}multiple regression of both factors.`)])!.text).toMatch(/^…long .*multiple regression of both factors\.$/);
  });
});

describe("what each hypothesis of a shared analysis asks about", () => {
  it("is its own factor, without what all of them hold constant", () => {
    const place = [row("rest", step("regression", "S4", ["S1", "S5"])), row("light", step("regression", "S4", ["S2", "S5"]))];
    const shared = withShared(mapOf(...place), { S4: true });
    expect(ownFactors(shared, shared[0].steps[0])).toEqual([["S1"], ["S2"]]);
    expect(ownFactors(place.slice(0, 1), place[0].steps[0])).toEqual([[]]);
  });
  it("stays its own where another hypothesis asks about it too", () => {
    const nested = withShared(mapOf(row("rest", step("regression", "S4", ["S1"])), row("both", step("regression", "S4", ["S1", "S2"]))), { S4: true });
    expect(ownFactors(nested, nested[0].steps[0])).toEqual([["S1"], ["S1", "S2"]]);
  });
});
