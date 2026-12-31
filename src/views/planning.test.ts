import { describe, expect, it } from "vitest";
import type { PlanResult } from "../types/planning";
import { NO_SAMPLE, askedIn, exampleStudy, explainRehearsal, followsFrom, readNumber, readRehearsal, readSample, readStudy, rehearsalReport, sampleReport, twoDesigns, verdictOf, withPeople, without, type Study } from "./planning";

const result = (rows: [string, string, Record<string, number | null>][]): PlanResult => ({ rows: rows.map(([table, row, values]) => ({ table, row, values })), rVersion: "4.3.3", appVersion: "1" });

describe("sample size", () => {
  it("reads both kinds of digits", () => {
    expect([readNumber("٠٫٣"), readNumber("0.3"), readNumber(" 12 "), readNumber("1e5"), readNumber("")]).toEqual([0.3, 0.3, 12, null, null]);
  });
  it("turns the form into a plan with only its own fields", () => {
    expect(readSample({ ...NO_SAMPLE, effect: "-0.5", rows: "x" }).plan).toEqual({ question: "two_groups", alpha: 0.05, power: 0.8, effect: 0.5, share: 0.5, usable: 1 });
    expect(readSample({ ...NO_SAMPLE, question: "relationship", effect: "1.2" }).problem).toBe("effect");
    expect(readSample({ ...NO_SAMPLE, question: "many_groups", groups: "2" }).problem).toBe("groups");
    expect(readSample({ ...NO_SAMPLE, question: "describe", population: "10.5" }).problem).toBe("population");
  });
  it("asks two groups before and after how alike the two scores of a person are, and says in the report what was compared", () => {
    const form = { ...NO_SAMPLE, question: "groups_twice" as const, alike: "٠٫٦", effect: "0.5" };
    const { plan } = readSample(form);
    expect(plan).toEqual({ question: "groups_twice", alpha: 0.05, power: 0.8, effect: 0.5, alike: 0.6, share: 0.5, usable: 1, covariate: false });
    expect([readSample({ ...form, alike: "" }).problem, readSample({ ...form, alike: "1" }).problem]).toEqual(["alike", "alike"]);
    const said = (covariate: boolean) => sampleReport({ ...plan!, covariate }, result([["needed", "own", { effect: 0.5, n: 104, invite: 104, smaller: 52, larger: 52 }]]), "en").footnotes.join(" ");
    expect(said(false)).toContain("interaction of group and time in a mixed design, correlation of the two scores r = 0.6");
    expect(said(true)).toContain("analysis of covariance");
    expect(said(true)).toContain("only close for the analysis of covariance");
    expect(said(false)).not.toContain("only close");
    // A rehearsal knows no second measurement, so nobody is sent there.
    expect(said(true) + said(false)).not.toContain("Rehearse");
  });
  it("leads with the medium size, and with one's own when it is given", () => {
    const plan = readSample({ ...NO_SAMPLE, usable: "80" }).plan!;
    const report = sampleReport(plan, result([["needed", "small", { effect: 0.2, n: 788, invite: 985, smaller: 394, larger: 394 }], ["needed", "medium", { effect: 0.5, n: 128, invite: 160, smaller: 64, larger: 64 }]]), "en");
    expect(report.paragraphs.join(" ")).toMatch(/128.*64.*160/);
    expect(report.tables[0].rows[1]).toEqual(expect.arrayContaining(["128", "160", "64"]));
  });
  it("says when no reachable number is enough", () => {
    const report = sampleReport(readSample({ ...NO_SAMPLE, effect: "0.01" }).plan!, result([["needed", "own", { effect: 0.01, n: null, invite: null }]]), "en");
    expect(report.paragraphs[0]).toMatch(/million/);
  });
});

describe("rehearsal", () => {
  const study = exampleStudy("en");
  it("numbers the rows by hypothesis and factor", () => {
    const { plan, tested } = readRehearsal(study, 3) as Extract<ReturnType<typeof readRehearsal>, { problem: null }>;
    expect(plan.tests.map((t) => t.type)).toEqual(["pair", "factors", "groups"]);
    expect(tested.map((t) => [t.hypothesis, t.factor, t.unit, t.truth])).toEqual([[0, null, "r", "medium"], [1, 0, "beta", "medium"], [1, 1, "beta", "small"], [2, null, "d", "none"]]);
  });
  it("stops at what cannot be rehearsed", () => {
    const problem = (patch: Partial<Study>) => readRehearsal({ ...study, ...patch }, 1).problem?.code;
    expect(problem({ people: "5" })).toBe("people");
    expect(problem({ axes: [{ ...study.axes[0], name: study.axes[1].name }, ...study.axes.slice(1)] })).toBe("axisName");
    expect(problem({ groups: [{ ...study.groups[0], parts: [{ name: "a", percent: "50" }, { name: "b", percent: "20" }] }] })).toBe("groupSum");
    expect(problem({ hypotheses: [study.hypotheses[0], { ...study.hypotheses[0], id: "again" }] })).toBe("repeated");
    expect(problem({})).toBeUndefined();
  });
  it("drops what needed a removed axis", () => {
    const left = without(study, study.axes[1].id);
    expect(left.hypotheses.map((h) => h.type)).toEqual(["factors", "groups"]);
    expect(readRehearsal(left, 1).problem).toBeNull();
  });
  it("knows that a relationship can follow from a regression", () => {
    expect(followsFrom(study, study.hypotheses[0])).toBe(-1);
    expect(followsFrom(study, { id: "x", type: "pair", first: study.axes[0].id, second: study.axes[2].id, truth: "small" })).toBe(1);
  });
  it("reads a saved study, and starts again from a broken one", () => {
    expect(readStudy(JSON.parse(JSON.stringify(study)))).toEqual(study);
    expect(readStudy({ ...study, axes: [{}] }).axes).toEqual([]);
  });
  it("says in every title that the answers were invented", () => {
    const { tested } = readRehearsal(study, 3) as Extract<ReturnType<typeof readRehearsal>, { problem: null }>;
    const row = (truth: number, found: number) => ({ truth, found, wrong: 0, mean: truth, low: 0, high: 1, once: truth, once_p: 0.01 });
    const report = rehearsalReport(study, tested, result([
      ["run", "run", { n: 120, times: 1000 }],
      ["tests", "1", row(0.3, 85)], ["tests", "2", row(0.3, 82)], ["tests", "3", row(0.1, 20)], ["tests", "4", row(0, 5)],
      ["sizes", "240", { n: 240 }], ["size:240", "1", { found: 99 }], ["size:240", "2", { found: 98 }], ["size:240", "3", { found: 81 }], ["size:240", "4", { found: 5 }],
      ["alpha", "1", { typical: 0.8, once: 0.79 }],
    ]), "en");
    for (const t of [report, ...report.tables]) expect(t.title).toMatch(/invented/i);
    expect(report.paragraphs[0]).toContain("1 of the 3");
    expect(report.paragraphs[1]).toContain("240");
    expect(report.tables[2].rows[3]).toContain("False alarm: nothing is there");
    expect(report.tables[0].rows[0]).toContain("85%");
  });
  it("judges by the usual 80", () => {
    expect([verdictOf(0.3, 80), verdictOf(0.3, 79), verdictOf(0.3, 49), verdictOf(0, 5)]).toEqual(["enough", "maybe", "weak", "nothing"]);
  });
});

describe("designs beside each other", () => {
  const base = exampleStudy("en");
  const group = base.groups[0].id;
  const [alone, classes] = twoDesigns("200");
  const study: Study = { ...base, seed: 7, designs: [{ ...classes, whole: [group] }, { ...classes, id: "b", places: "١٠", each: "20", whole: [group], leave: "20", alpha: "0.7" }] };
  type Read = Extract<ReturnType<typeof readRehearsal>, { problem: null }>;

  it("become numbers, and a study without them stays as it was", () => {
    const { plan } = readRehearsal(study, 7) as Read;
    expect(plan.people).toBe(200);
    expect(plan.designs).toEqual([
      { people: 200, places: 20, alike: 0.1, leave: 0, missing: 0, alpha: null, whole: [0] },
      { people: 200, places: 10, alike: 0.1, leave: 0.2, missing: 0, alpha: 0.7, whole: [0] },
    ]);
    expect("designs" in (readRehearsal(base, 7) as Read).plan).toBe(false);
  });
  it("forget the choices of places when people come one by one", () => {
    const { plan } = readRehearsal({ ...study, designs: [{ ...study.designs![0], inPlaces: false, people: "90", alike: "x" }] }, 7) as Read;
    expect(plan.designs).toEqual([{ people: 90, places: null, alike: 0, leave: 0, missing: 0, alpha: null, whole: [] }]);
  });
  it("name the design whose numbers do not fit", () => {
    const problem = (patch: Partial<typeof alone>) => {
      const { problem: p } = readRehearsal({ ...study, designs: [alone, { ...study.designs![0], ...patch }] }, 1);
      return p && [p.code, p.design];
    };
    expect(problem({})).toBeNull();
    for (const patch of [{ places: "4" }, { each: "1" }, { places: "600" }, { each: "" }]) expect(problem(patch)).toEqual(["designPeople", 1]);
    for (const patch of [{ alike: "0.6" }, { leave: "95" }, { missing: "-1" }, { alpha: "1" }, { alpha: "x" }]) expect(problem(patch)).toEqual(["designNumbers", 1]);
  });
  it("are kept with the study, and a removed group leaves them", () => {
    expect(readStudy(JSON.parse(JSON.stringify(study)))).toEqual(study);
    expect(readStudy({ ...study, designs: [{}] }).designs).toBeUndefined();
    expect(readStudy({ ...study, designs: [] }).axes).toEqual([]);
    expect(without(study, group).designs!.map((d) => d.whole)).toEqual([[], []]);
    expect("designs" in without(base, group)).toBe(false);
  });
  it("take a number of people from the sample size as one more design", () => {
    expect(withPeople(base, "84")).toEqual({ ...base, people: "84" });
    const more = withPeople(study, "84")!;
    expect(more.designs!.map(askedIn)).toEqual([200, 200, 84]);
    expect(withPeople(more, "84")!.designs).toHaveLength(3);
    // A full comparison loses none of its designs.
    const full = withPeople(more, "90")!;
    expect(full.designs).toHaveLength(4);
    expect(withPeople(full, "100")).toBeNull();
    expect(withPeople(full, "90")).toEqual({ ...full, people: "90" });
  });

  const { tested } = readRehearsal(study, 7) as Read;
  const cell = (truth: number, found: number, found_error: number) => ({ truth, found, found_error, low: 0.1, high: 0.4, ends_error: 0.02, n: 160.4, failed: 0 });
  const rows = (second: number, clear: number): Parameters<typeof result>[0] => [
    ["designs", "1", { n: 200, times: 1000 }], ["design:1", "1", cell(0.3, 95, 1.4)], ["design:1", "2", cell(0.3, 90, 2)], ["design:1", "3", cell(0.1, 20, 2.5)], ["design:1", "4", cell(0, 5, 1.4)],
    ["designs", "2", { n: 200, times: 1000 }], ["design:2", "1", cell(0.3, second, 3)], ["design:2", "2", cell(0.3, 90, 2)], ["design:2", "3", cell(0.1, 20, 2.5)], ["design:2", "4", { ...cell(0, 5, 1.4), failed: 3 }],
    ["design_change:1:2", "1", { change: second - 95, change_error: 3.3, clear }], ["design_change:1:2", "2", { change: 0, change_error: 2.8, clear: 0 }], ["design_change:1:2", "3", { change: 0, change_error: 3.5, clear: 0 }], ["design_change:1:2", "4", { change: 0, change_error: 2, clear: 1 }],
  ];
  it("stand side by side with the error of each chance, always as invented", () => {
    const report = rehearsalReport(study, tested, result(rows(60, 1)), "en");
    for (const t of [report, ...report.tables]) expect(t.title).toMatch(/invented/i);
    expect(report.paragraphs[0]).toContain("2 of 3 with Design A, 1 of 3 with Design B");
    expect(report.paragraphs[1]).toMatch(/95% \(±1\) of the rehearsals with Design A, and in 60% \(±3\) with Design B/);
    expect(report.paragraphs.at(-1)).toMatch(/^Design B: in up to 3%/);
    expect(report.tables[0].rows[0].slice(2)).toEqual(["95% (±1)", "60% (±3)"]);
    expect(report.tables[1].rows[0]).toEqual([expect.any(String), "−35 (±3)"]);
    expect(report.tables[3].rows).toContainEqual(["How people are reached", "20 places of 10", "10 places of 20"]);
    expect(report.footnotes.join(" ")).toContain("number 7");
  });
  it("say when only chance separates them, and when a chance lies at the limit", () => {
    const report = rehearsalReport(study, tested, result(rows(92, 0)), "en");
    expect(report.paragraphs[0]).toContain("2 of 3 with Design A, 2 of 3 with Design B");
    expect(report.paragraphs[1]).toMatch(/No difference between the designs is clear/);
    expect(report.paragraphs.join(" ")).not.toMatch(/close to 80/);
    expect(rehearsalReport(study, tested, result(rows(81, 1)), "en").paragraphs.join(" ")).toMatch(/close to 80/);
    // The ends are left out where too few rehearsals had a test.
    const few = rows(92, 0).map(([t, r, v]): Parameters<typeof result>[0][number] => [t, r, t === "design:2" ? { ...v, low: null, high: null } : v]);
    expect(rehearsalReport(study, tested, result(few), "en").tables[2].rows[0].slice(3)).toEqual(["0.100 to 0.400", ""]);
    // Eta squared has no range, so the note does not speak of its ends.
    const three = tested.map((x) => ({ ...x, unit: "eta" as const }));
    const notes = rehearsalReport(study, three, result(rows(92, 0)), "en").footnotes.join(" ");
    expect(notes).toMatch(/Eta squared has no range/);
    expect(notes).not.toMatch(/The two ends/);
    // The same count for both, so the difference leads.
    expect(rehearsalReport(study, tested, result(rows(81, 1)), "en").paragraphs[0]).toMatch(/^The clearest difference/);
  });
  it("say of a factor beside another one that it can pass 5%", () => {
    const beside: Study = { ...study, hypotheses: study.hypotheses.map((h) => (h.type === "factors" ? { ...h, factors: [h.factors[0], { ...h.factors[1], truth: "none" }] } : h)) };
    const read = readRehearsal(beside, 7) as Read;
    const cells = rows(60, 1).map(([t, r, v]): Parameters<typeof result>[0][number] => [t, r, t.startsWith("design:") && r === "3" ? { ...v, truth: 0 } : v]);
    const text = (s: Study, c = cells) => rehearsalReport(s, read.tested, result(c), "en").paragraphs.join(" ");
    expect(text(beside)).toMatch(/A factor that does nothing can be found more often/);
    expect(text(beside)).toMatch(/about 5 times out of 100\. That/);
    // A measured number has no error of its items to pass on.
    const measured = { ...beside, axes: beside.axes.map((a) => ({ ...a, items: "1" })) };
    expect(text(measured)).not.toMatch(/A factor that does nothing/);
    expect(text(study, rows(60, 1))).not.toMatch(/A factor that does nothing/);
    const plain = rehearsalReport({ ...beside, designs: undefined }, read.tested, result([["run", "run", { n: 120, times: 1000 }], ["tests", "1", cell(0.3, 85, 2)], ["tests", "2", cell(0.3, 85, 2)], ["tests", "3", cell(0, 13, 2)], ["tests", "4", cell(0, 5, 1)]]), "en");
    expect(plain.tables[0].rows.map((r) => r[3]).slice(2)).toEqual(["False alarm, can pass 5% beside another factor", "False alarm, about 5% is normal"]);
  });
  it("are named when one of them cannot be rehearsed", () => {
    expect(explainRehearsal("data_error|clash_in_places|2", "en")).toMatch(/^Design B: What you supposed/);
    expect(explainRehearsal(new Error("data_error|few_in_design|1"), "ar")).toMatch(/^التصميم أ: عدد الناس/);
    expect(explainRehearsal("data_error|truths_too_strong|3", "en")).toMatch(/hypothesis 3$/);
    expect(explainRehearsal("data_error|r_timeout|", "en")).toMatch(/^The rehearsal took too long/);
  });
});
