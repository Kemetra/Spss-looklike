import { describe, expect, it } from "vitest";
import { toReportText } from "../i18n/toReport";
import type { DataAnalysisResult, DesignRecord } from "../types/dataAnalysis";
import { NEW_CHAPTER, newLink, type Chapter } from "./chapter";
import { resultOf, sourceOf } from "./joinedFit";
import type { AnalysisItem } from "./outputs";
import type { Standing } from "./planRecord";
import { NO_PLANS, type PlansNow } from "./plansNow";
import { NO_BOARD } from "./priorStudies";
import sample from "./testData/sampleResults.json";
import { NO_WORDS } from "./thesisWords";
import { POINTS, STANDARDS, lackingPoints, openPoints, readReported, reportPoints, unreadReported, type PointId, type Reported, type Study } from "./toReport";

/** Real results of the app's own sample questionnaire, which holds invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
type Record_ = DataAnalysisResult["preparation"];
const item = (id: string, preparation: Partial<Record_> = {}, more: Partial<DataAnalysisResult> = {}): AnalysisItem => ({
  id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: { ...results[id], ...more, preparation: { ...results[id].preparation, ...preparation } },
});
const NOTHING: Study = { items: [], words: NO_WORDS, chapter: null, prior: NO_BOARD, data: null, plans: NO_PLANS };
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

  it("counts nothing twice for a table that is put together from results, and asks for no other look because of it", () => {
    const items = ["welch", "regression", "reliability"].map((id) => item(id, { scores: [score("Trust"), score("Satisfaction")] }));
    const table = { ...item("welch"), id: "table", result: resultOf({ sources: items.slice(0, 2).map(sourceOf), picked: { layout: "lines", table: "", columns: [], rows: [] }, digits: null, title: "", note: "" }) };
    const ticks = Object.fromEntries(Object.keys(POINTS).map((id) => [id, "2026-12-28T12:00:00Z"]));
    const early = items.map((i) => ({ ...i, result: { ...i.result, ranAt: "2026-12-28T10:00:00Z" } }));
    const late = { ...table, result: { ...table.result, ranAt: "2026-12-28T14:00:00Z" } };
    for (const chapter of [null, { ...NEW_CHAPTER, before: ["welch", "table"].map((id) => newLink(id)) }])
      for (const locale of ["ar", "en"] as const) expect(points({ items: [...early, late], chapter }, ticks, locale)).toEqual(points({ items: early, chapter }, ticks, locale));
    expect(points({ items: [...early, late] }, ticks).filter((p) => p.again)).toEqual([]);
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
    // The table of a test holds the size of each group, but only of those whom it could use.
    expect(one("people", { items: [item("welch")], chapter }).lacks).toEqual([text.notDescribed]);
    // It stands in the output, also where the chapter does not link it.
    expect(one("people", { items: [item("welch"), item("descriptives")], chapter })).toMatchObject({ lacks: [], found: [text.described(["Mean satisfaction", "Gender"])] });
  });

  it("decides by the words that were written, and only shows the other language", () => {
    // Which of the correlations the hypothesis is about is found by the names in it. In another language none would be.
    const hypotheses = [{ id: "a", text: "There is a positive relationship between Age and Mean ease", kind: "research" as const, results: [newLink("correlations")], comment: "" }];
    const chapter = { ...NEW_CHAPTER, hypotheses };
    const items = [item("correlations", { scores: [score("Mean ease"), score("Trust")] })];
    const names = ["Mean ease", "Mean satisfaction", "Mean interaction", "Trust", "Age"].map((name, i) => ({ name, ar: `مقياس ${i}`, en: "" }));
    const plain = points({ items, chapter }, {}, "ar");
    const said = points({ items, chapter, words: { ...NO_WORDS, names } }, {}, "ar");
    const lacks = (all: typeof plain) => all.filter((p) => p.lacks.length > 0).map((p) => [p.id, p.lacks.length]);
    expect(lacks(said)).toEqual(lacks(plain));
    expect(lacks(said).map(([id]) => id)).not.toContain("questions");
    expect(said.find((p) => p.id === "reliability")!.lacks).toEqual([toReportText.ar.facts.noReliability(["مقياس 0", "مقياس 3"])]);
    expect(said.find((p) => p.id === "level")!.lacks).toEqual([toReportText.ar.facts.noAverage(["مقياس 3"])]);
    // Two scales that would read the same keep the names that were written.
    const same = names.map((n) => ({ ...n, ar: "مقياس" }));
    expect(points({ items, chapter, words: { ...NO_WORDS, names: same } }, {}, "ar").find((p) => p.id === "reliability")!.lacks).toEqual([toReportText.ar.facts.noReliability(["Mean ease", "Trust"])]);
  });

  it("knows the other ways in which a result shows a reliability or an average, and no false ones", () => {
    const of = (id: PointId, names: string[], ...others: string[]) => one(id, { items: [item("welch", { scores: names.map((n) => score(n)) }, { outcome: "x", tables: [] }), ...others.map((o) => item(o))] });
    // The same scale at two times.
    expect(of("reliability", ["Before", "After", "Other"], "steady_twice").lacks).toEqual([text.noReliability(["Other"])]);
    // A test has one coefficient, and no name for it.
    expect(of("reliability", ["Knowledge"], "test_items")).toMatchObject({ lacks: [text.noReliability(["Knowledge"])], found: [text.nameless(1)] });
    expect(of("level", ["Trust", "Other"], "who_left").lacks).toEqual([text.noAverage(["Other"])]);
    expect(of("level", ["After 1", "Other"], "missing_what_if").lacks).toEqual([text.noAverage(["Other"])]);
    // Its only average is the number of people in a place.
    expect(of("level", ["distance"], "nested").lacks).toEqual([text.noAverage(["distance"])]);
    // An average of ranks is none of the answers.
    expect(of("level", ["tea"], "prefer_ranks").lacks).toEqual([text.noAverage(["tea"])]);
  });

  it("sees who the people are also in a table of two columns", () => {
    expect(one("people", { items: [item("association")] })).toMatchObject({ lacks: [], found: [text.described(["Study year", "Gender"])] });
    expect(one("people", { items: [item("welch"), item("weighted_groups")] }).found).toEqual([text.described(["Gender"])]);
    // The level of a scale does not say who the people are.
    const level = item("descriptives", { scores: [score("Gender"), score("Mean satisfaction")] });
    expect(one("people", { items: [item("welch"), level] }).lacks).toEqual([text.notDescribed]);
    // Neither does its mean or its difference in a pair.
    const ofPairs = { joined: { unit: "Branch", roles: ["manager", "deputy"], units: 60, leftOut: 0, otherRows: 0 }, scores: [score("Gender (manager)"), score("Gender (deputy)")], differences: [{ name: "Mean satisfaction", absolute: false }] };
    expect(one("people", { items: [item("welch"), item("descriptives", ofPairs)] }).lacks).toEqual([text.notDescribed]);
  });

  it("does not take the two people of a pair for raters", () => {
    const joined = { unit: "Branch", roles: ["manager", "deputy"], units: 60, leftOut: 3, otherRows: 0 };
    expect(ids({ items: [item("raters_amounts")] })).toContain("raters");
    const items = [item("raters_amounts", { joined, design: design("pairs", "Branch") })];
    expect(ids({ items })).not.toContain("raters");
    // Tests can use fewer pairs than there are, so the number is said of the data.
    expect(one("pairs", { items }).found).toEqual(["One pair is one “Branch”, with manager and deputy. Pairs in the data: 60."]);
    expect(one("flow", { items }).found).toEqual([text.unpaired("Branch", ["manager", "deputy"], 3)]);
    // The same people at two times are no pairs, and the text holds for them too.
    expect(text.unpaired("Code", ["before", "after"], 3)).toBe("“Code” left out, because it did not have exactly one row for “before” and one for “after”: 3.");
    const asked = (...variables: string[]) => ids({ items: [{ ...items[0], made: { request: { variables } } as AnalysisItem["made"] }] }).includes("raters");
    expect(asked("S1a", "S1b")).toBe(false);
    // Two raters can have judged each pair.
    expect(asked("V7", "V8")).toBe(true);
    expect(asked("V7a", "V8a", "V9a")).toBe(true);
  });

  it("says what is as planned only beside a plan", () => {
    const items = [item("welch"), item("anova"), item("descriptives")];
    expect(one("planned", { items }).found).toEqual([text.noPlan]);
    const record = { id: "p", at: "x", text: "{}", fingerprint: "", note: null } as unknown as PlansNow["plans"][number];
    const plans = (...states: (Standing["state"] | null)[]): PlansNow => ({ ...NO_PLANS, plans: [record], standing: (i) => { const state = states[i.id === "welch" ? 0 : 1]; return state && { state, differences: [] }; } });
    const found = (...states: (Standing["state"] | null)[]) => one("planned", { items, plans: plans(...states) }).found;
    expect(found("planned", "exploratory")).toEqual([text.planned(1, 2)]);
    expect(found("late", "changed")).toEqual([text.planned(0, 2)]);
    // Where nobody can tell, it is no result against the plan.
    expect(found("unknown", "unknown")).toEqual([text.plannedUnknown(2)]);
    expect(found("planned", "broken")).toEqual([text.planned(1, 2), text.plannedUnknown(1)]);
    // Only a change of the data is locked, which is no plan of analyses.
    expect(found(null, null)).toEqual([text.planSilent]);
    expect(one("planned", { items: [item("descriptives")], plans: plans(null) }).found).toEqual([]);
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
    // What it cannot read is kept apart, for the file.
    expect(unreadReported({ tests: at, when: "soon", who: 3, later_point: { at } })).toEqual({ when: "soon", who: 3, later_point: { at } });
    expect(unreadReported(null)).toEqual({});
    for (const raw of [undefined, null, 5, "x", [at]]) expect(Object.keys(readReported(raw)).filter((k) => k in POINTS)).toEqual([]);
    expect(points({}, { later_point: at }).some((p) => p.ticked)).toBe(false);
    // No word that every object knows is an answer.
    expect(points({}, readReported(JSON.parse(`{"__proto__":{"tests":"${at}"}}`))).some((p) => p.ticked)).toBe(false);
  });
});
