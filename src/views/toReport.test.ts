import { describe, expect, it } from "vitest";
import { toReportText } from "../i18n/toReport";
import type { DataAnalysisResult, DesignRecord } from "../types/dataAnalysis";
import { NEW_CHAPTER, newLink, type Chapter } from "./chapter";
import type { AnalysisItem } from "./outputs";
import { NO_PLANS, type PlansNow } from "./plansNow";
import { NO_BOARD } from "./priorStudies";
import sample from "./testData/sampleResults.json";
import { POINTS, STANDARDS, lackingPoints, openPoints, readReported, reportPoints, type PointId, type Reported, type Study } from "./toReport";

/** Real results of the app's own sample questionnaire, which holds invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
type Record_ = DataAnalysisResult["preparation"];
const item = (id: string, preparation: Partial<Record_> = {}, more: Partial<DataAnalysisResult> = {}): AnalysisItem => ({
  id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: { ...results[id], ...more, preparation: { ...results[id].preparation, ...preparation } },
});
const NOTHING: Study = { items: [], chapter: null, prior: NO_BOARD, data: null, plans: NO_PLANS };
const design = (rows: DesignRecord["rows"], unit: string | null = null): DesignRecord => ({ rows, unit, units: unit ? 70 : 0, shared: 0 });
const score = (name: string, items = 3): Record_["scores"][number] => ({ name, items, min: 1, max: 5, minAnswered: 1, partial: 0, unscored: 0 });
const points = (study: Partial<Study>, reported: Reported = {}, locale: "ar" | "en" = "en") => reportPoints({ ...NOTHING, ...study }, reported, locale);
const one = (id: PointId, study: Partial<Study>, reported: Reported = {}, locale: "ar" | "en" = "en") => points(study, reported, locale).find((p) => p.id === id)!;
const ids = (study: Partial<Study>) => points(study).map((p) => p.id);
const text = toReportText.en.facts;

describe("what a thesis still has to report", () => {
  it("lists the points of every study before there is a result, says nothing about results, and ticks nothing", () => {
    const all = points({});
    expect(all.map((p) => p.id)).toEqual(Object.keys(POINTS).filter((id) => !["chance", "pairs", "places", "times", "raters"].includes(id)));
    expect(all.flatMap((p) => [...p.found, ...p.lacks])).toEqual([]);
    expect(openPoints(all)).toHaveLength(all.length);
  });

  it("asks first how the answers were collected, and shows the points of a design only where the person said it", () => {
    expect(one("design", { items: [item("welch")] }).lacks).toEqual([text.designUnsaid]);
    // The file alone may look like pairs. That is no answer.
    expect(ids({ items: [item("welch", {}, { notes: [{ code: "matched_rows", detail: { key: "V1", names: ["Branch"] } }] })] })).not.toContain("pairs");
    for (const rows of ["pairs", "places", "times"] as const) {
      const some = ids({ items: [item("welch", { design: design(rows, "Branch") })] });
      expect(["pairs", "places", "times"].filter((id) => some.includes(id as PointId))).toEqual([rows]);
    }
    const apart = { items: [item("welch", { design: design("apart") })] };
    expect(one("design", apart)).toMatchObject({ lacks: [], found: ["Every row of the data is another person, and no two of them belong together."] });
    // The data say it before there is any result.
    expect(ids({ data: { design: design("times", "Code"), joined: null } })).toContain("times");
  });

  it("asks how chance formed the groups only where it did", () => {
    const chance = { decided: true, groups: ["Method"], here: ["Method"] };
    const study = { items: [item("welch", { design: design("apart"), chance })] };
    expect(ids(study)).toContain("chance");
    expect(one("flow", study).from).toContain("CONSORT 22a");
    const not = { items: [item("welch", { design: design("apart"), chance: { decided: false, groups: null, here: [] } })] };
    expect(ids(not)).not.toContain("chance");
    expect(one("flow", not).from).not.toContain("CONSORT");
  });

  it("names the measures without an average or a reliability, and takes them away once a result shows it", () => {
    const scores = [score("Trust"), score("Satisfaction"), score("Years", 1), { ...score("Everything"), total: true }];
    const regression = item("regression", { scores });
    expect(one("reliability", { items: [regression] }).lacks).toEqual([text.noReliability(["Trust", "Satisfaction"])]);
    expect(one("level", { items: [regression] }).lacks).toEqual([text.noAverage(["Trust", "Satisfaction"])]);
    const named = structuredClone(results.reliability);
    named.tables.find((t) => t.id === "reliability")!.rows[0].label.names = ["Trust"];
    const averages = item("three_levels");
    const items = [regression, item("reliability", {}, named), averages];
    expect(one("reliability", { items }).lacks).toEqual([text.noReliability(["Satisfaction", "Ease of use"])]);
    expect(one("level", { items }).lacks).toEqual([text.noAverage(["Trust"])]);
    // A check that does not say its scale is told of, and is not taken for one of them.
    expect(one("reliability", { items: [regression, item("reliability", {}, { tables: results.reliability.tables.map((t) => ({ ...t, rows: t.rows.map((r, i) => ({ ...r, label: { ...r.label, names: t.id === "items" ? [`${"ABCD"[i]} question`] : [] } })) })) })] })).toMatchObject({
      lacks: [text.noReliability(["Trust", "Satisfaction"])], found: [text.nameless(1)],
    });
  });

  it("sees the reliability that a model shows for its own axes", () => {
    const scores = ["Ease", "Interaction", "Other"].map((n) => score(n));
    expect(one("reliability", { items: [item("welch", { scores }), item("pls")] }).lacks).toEqual([text.noReliability(["Other"])]);
  });

  it("names hypotheses without a result, and misses who the people are", () => {
    const hypothesis = (id: string, linked: string[]): Chapter["hypotheses"][number] => ({ id, text: `Hypothesis ${id}`, kind: "research", results: linked.map(newLink), comment: "" });
    const chapter = { ...NEW_CHAPTER, hypotheses: [hypothesis("a", ["welch"]), hypothesis("b", [])] };
    expect(one("questions", { items: [item("welch")], chapter }).lacks).toEqual([text.untested(["Hypothesis b"])]);
    expect(one("people", { items: [item("welch")], chapter }).lacks).toEqual([text.notCounted]);
    // It stands in the output, also where the chapter does not link it.
    expect(one("people", { items: [item("welch"), item("descriptives")], chapter })).toMatchObject({ lacks: [], found: [text.counted(["Gender"])] });
  });

  it("says what is as planned only beside a plan", () => {
    const items = [item("welch"), item("anova"), item("descriptives")];
    expect(one("planned", { items }).found).toEqual([text.noPlan]);
    const plans: PlansNow = { ...NO_PLANS, old: true, standing: (i) => ({ state: i.id === "welch" ? "planned" : "exploratory", differences: [] }) };
    expect(one("planned", { items, plans }).found).toEqual([text.planned(1, 2)]);
  });

  it("keeps a tick, and asks again only when something it rests on was calculated later", () => {
    const at = (ranAt: string) => ({ items: [item("welch", { scores: [score("Trust")] }, { ranAt })] });
    const reported = { tests: "2026-12-20T10:00:00.000Z", money: "2026-12-20T10:00:00.000Z" };
    expect(one("tests", at("2026-12-19T10:00:00Z"), reported)).toMatchObject({ ticked: reported.tests, again: false });
    const later = points(at("2026-12-21T10:00:00Z"), reported);
    expect(later.filter((p) => p.again).map((p) => p.id)).toEqual(["tests"]);
    expect(openPoints(later).some((p) => p.id === "tests")).toBe(true);
    expect(openPoints(later).some((p) => p.id === "money")).toBe(false);
    // What the results do not show is told, whatever the person ticked.
    const reliability = points(at("2026-12-19T10:00:00Z"), { reliability: "2026-12-20T10:00:00.000Z" }).find((p) => p.id === "reliability")!;
    expect(reliability).toMatchObject({ again: false, lacks: [text.noReliability(["Trust"])] });
    expect(lackingPoints([reliability])).toHaveLength(1);
  });

  it("does not take numbers of published studies for people of this one", () => {
    const all = points({ items: [item("studies_means")] });
    expect(all.flatMap((p) => [...p.found, ...p.lacks])).toEqual([]);
  });

  it("tells of an assistant only what the app knows", () => {
    const drafted = { ...item("welch"), aiDraft: "A text", draftBy: { service: "claude_app", model: null, at: "2026-12-20T10:00:00Z" } } as unknown as AnalysisItem;
    expect(one("ai", { items: [item("welch")] }).found).toEqual([]);
    expect(one("ai", { items: [drafted] }).found[0]).toMatch(/^Results with a text that an assistant drafted in the app: 1 \(.+\)\.$/);
  });

  it("reads every kind of result in both languages, without an empty name or an Arabic page in English", () => {
    for (const locale of ["ar", "en"] as const)
      for (const id of Object.keys(results)) {
        const said = points({ items: [item(id, { scores: [score("س")] })] }, {}, locale).flatMap((p) => [...p.found, ...p.lacks]);
        for (const x of said) expect(x, id).not.toMatch(/undefined|null|NaN|“”|«»|\[object/);
        if (locale === "ar") for (const x of said) expect(x, id).toMatch(/[\u0621-\u064a]/);
      }
  });

  it("never says that a thesis is ready, complete or follows a standard", () => {
    const words = (x: unknown): string[] => (typeof x === "string" ? [x] : typeof x === "function" ? [String(x)] : x && typeof x === "object" ? Object.values(x).flatMap(words) : []);
    const en = words(toReportText.en).filter((x) => /\b(ready|completed?|compl(y|ies|iant)|certif\w+|guarantee\w*)\b/i.test(x));
    expect(en).toEqual([toReportText.en.notReady, toReportText.en.sourcesNote]);
    expect(toReportText.en.notReady).toContain("does not make the thesis ready");
    expect(toReportText.ar.notReady).toContain("لا يعني أن الرسالة جاهزة");
  });

  it("names a source for each point, and each source in the list", () => {
    const known = STANDARDS.map((s) => s.short);
    for (const { from } of Object.values(POINTS)) for (const part of from.split(" · ")) expect(known.some((k) => part.startsWith(k)), part).toBe(true);
    for (const short of known) expect(Object.values(POINTS).some((p) => p.from.includes(short)), short).toBe(true);
  });

  it("reads what a file holds, and keeps the points of a later version", () => {
    const at = "2026-12-20T10:00:00.000Z";
    expect(readReported({ tests: at, later_point: at, when: "soon", who: 3, size: null })).toEqual({ tests: at, later_point: at });
    for (const raw of [undefined, null, 5, "x", [at]]) expect(Object.keys(readReported(raw)).filter((k) => k in POINTS)).toEqual([]);
    expect(points({}, { later_point: at }).some((p) => p.ticked)).toBe(false);
    // No word that every object knows is an answer.
    expect(points({}, readReported(JSON.parse(`{"__proto__":{"tests":"${at}"}}`))).some((p) => p.ticked)).toBe(false);
  });
});
