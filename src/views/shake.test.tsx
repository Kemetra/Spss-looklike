import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, readMade, sessionOf } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsOf } from "./findings";
import { readOutputs } from "./outputs";
import { ShakePanel, canShake, relationshipsOf } from "./ShakePanel";
import sample from "./testData/sampleResults.json";
import { useDataAnalysis } from "./useDataAnalysis";
import { vivaQuestions } from "./viva";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const word = (key: string) => ({ key, names: [] as string[] });

type Way = [key: string, estimate: number | null, low: number | null, high: number | null, p: number | null, same: 0 | 1 | null];
/** A comparison of two groups with the numbers that a test needs. */
function shaken(ways: Way[], notes: [string, string][] = []): DataAnalysisResult {
  const table = (id: string, columns: string[], rows: [string, (number | null)[]][]): ResultTable => ({ id, subject: null, columns: columns.map(word), rows: rows.map(([k, cells]) => ({ label: word(k), cells })) });
  const count = (key: string, these: Way[]): [string, number[]] => [key, [these.length, these.filter((w) => w[5] === 1).length, these.filter((w) => w[5] === 0).length, these.filter((w) => w[5] === null).length]];
  const having = (part: string) => ways.filter((w) => w[0].split("|").includes(part));
  return {
    ...results.shakeGroups,
    outcome: "Score",
    group: "Group",
    tables: [
      table("shake", ["estimate", "ci_low", "ci_high", "p", "n", "same"], ways.map(([k, e, l, h, p, s]) => [k, [e, l, h, p, 50, s]])),
      table("shake_choices", ["ways", "same_result", "other_result", "not_calculated"], [count("all_ways", ways), ...["welch", "equal", "ranks", "all", "no_far"].map((k) => count(k, having(k)))]),
    ],
    notes: [{ code: "compared", detail: { key: "V1=1|V1=2", names: ["A", "B"] } }, { code: "far_no_extreme", detail: word("2") }, { code: "far_no_far", detail: word("4") }, ...notes.map(([code, key]) => ({ code, detail: word(key) }))],
  };
}
const text = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(r, locale).paragraphs.join("\n");

describe("the result under other choices", () => {
  const mixed = shaken([
    ["welch|all", 2, 0.5, 3.5, 0.01, 1],
    ["ranks|all", 1.8, 0.4, 3.2, 0.012, 1],
    ["welch|no_far", 0.4, -1, 1.8, 0.6, 0],
    ["ranks|no_far", null, null, null, null, null],
  ]);

  it("shows every way, contrary and uncalculated ones too, in the order of the calculation", () => {
    for (const locale of ["ar", "en"] as const) {
      const report = buildReport(mixed, locale);
      const figure = report.figures!.find((f) => f.type === "ways")!;
      expect(report.tables[0].rows).toHaveLength(4);
      expect(figure.type === "ways" && figure.ways.map((w) => w.estimate)).toEqual([2, 1.8, 0.4, null]);
      expect(report.tables.map((t) => t.title).join()).not.toContain("shake");
    }
    const rows = buildReport(mixed, "en").tables[0].rows;
    expect(rows[0][0]).toBe("Welch's t-test, everyone (main analysis)");
    expect(rows.map((r) => r[r.length - 1])).toEqual(["Main", "Same result", "Another result", "Not calculated"]);
  });

  it("says where the result changes and that the main analysis stays", () => {
    const said = text(mixed);
    expect(said).toContain("“Score” is higher in “A” than in “B”");
    expect(said).toContain("The same result: 2. Another result: 1. Not calculated: 1.");
    expect(said).toContain("Without far values (1 of 2)");
    expect(said).toContain("the result depends on these choices");
    expect(said).toContain("not a probability");
    expect(said).toContain("The main analysis stays the one that was chosen first.");
  });

  it("does not let a small p from another way replace an unclear main result", () => {
    const said = text(shaken([["welch|all", 1, -0.2, 2.2, 0.09, 1], ["ranks|all", 1.1, 0.1, 2.1, 0.03, 0]]));
    expect(said).toContain("no sufficient evidence of a difference");
    expect(said).toContain("can happen by chance when many ways are tried, so they do not replace the main result");
    expect(said).not.toContain("the result depends on these choices");
  });

  it("points out a clear result in the opposite direction", () => {
    const against = shaken([["welch|all", 1, 0.2, 1.8, 0.01, 1], ["welch|no_far", -1, -1.8, -0.2, 0.01, 0]], [["opposite_ways", "1"]]);
    expect(text(against)).toContain("opposite direction: 1");
    expect(text(against, "ar")).toContain("الاتجاه المعاكس: 1");
  });

  it("gives a chapter no finding of its own to pick", () => {
    expect(findingsOf(mixed, "en")).toEqual([]);
  });

  it("is saved and read again with its reason, and a damaged one is refused", () => {
    const saved = (result: unknown) => readOutputs({ v: 1, items: [{ id: "1", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result }] });
    expect(JSON.stringify(saved(mixed))).toContain(mixed.shake!.reason);
    expect(saved({ ...mixed, shake: null })?.items).toEqual([]);
    const work = sessionOf({ token: "t", sha256: "s", fileName: "f", sheet: null, sheets: [], encoding: null, rows: 9, preview: [], columns: [] }, { type: "sample", locale: "en" }, NO_CHOICES, NO_PREPARATION, true, true);
    const made = { work, request: { analysis: "shake", variables: [] }, followUp: { kind: "shake", question: null, shake: mixed.shake } };
    expect(readMade(made)?.followUp?.shake).toEqual(mixed.shake);
    expect(readMade({ ...made, followUp: { ...made.followUp, shake: { base: "ask" } } })).toBeNull();
  });
});

describe("two measurements of the same people", () => {
  /** "After" against "before", with three people who have one of the two. */
  const twice = (oneSided = false): DataAnalysisResult => {
    const base = shaken([
      ["paired|all", 2, 0.5, 3.5, 0.01, 1],
      ["signed|all", 1.8, 0.4, 3.2, 0.012, 1],
      ["paired|no_far", 0.4, -1, 1.8, 0.6, 0],
      ["paired|with_gaps", 1.9, 0.3, 3.4, 0.02, 1],
    ]);
    const beside: ResultTable = { id: "shake_beside", subject: null, columns: ["percent", "low_percent", "high_percent", "p", "n"].map(word), rows: [{ label: word("sign"), cells: [80, 51.9, 95.7, 0.035, 15] }] };
    const notes = base.notes.map((n) => (n.code === "compared" ? { code: "compared", detail: { key: "V2|V1", names: ["After", "Before"] } } : n));
    return { ...base, outcome: null, group: null, shake: { base: "repeated", focal: [], debated: [], reason: "The question is about the average." }, tables: [...base.tables, beside], notes: [...notes, { code: "far_with_gaps", detail: word("3") }], details: { ...base.details, oneSided } as DataAnalysisResult["details"] };
  };

  it("names the ways and the direction, and says how those with one measurement count", () => {
    const report = buildReport(twice(), "en");
    const said = report.paragraphs.join("\n");
    expect(report.tables[0].rows.map((r) => r[0])).toEqual([
      "Paired t-test, everyone (main analysis)",
      "Wilcoxon, by ranks, everyone",
      "Paired t-test, without far values",
      "Paired t-test, also those with one of the two measurements",
    ]);
    expect(said).toContain("“After” is higher than “Before” for the same people");
    expect(said).toContain("The ways share most of their people");
    expect(said).not.toContain("All the ways use the same people");
    expect(JSON.stringify(report)).toContain("People with one of the two measurements: 3.");
    expect(text(twice(), "ar")).toContain("«After» أعلى من «Before» عند الأشخاص أنفسهم");
  });

  it("keeps the count of people out of the ways, because it asks something else", () => {
    const report = buildReport(twice(), "en");
    expect(report.tables[0].rows).toHaveLength(4);
    expect(report.paragraphs.join("\n")).toContain("The same result: 3. Another result: 1.");
    expect(report.paragraphs.join("\n")).toContain("Another question, which is not one of the ways: of the 15 people who changed, 80.0% are higher in “After”");
    const figure = report.figures!.find((f) => f.type === "ways")!;
    expect(figure.type === "ways" && figure.ways.length).toBe(4);
  });

  it("does not speak of people with one measurement where nobody misses one", () => {
    const all = twice();
    const none = { ...all, tables: all.tables.map((t) => (t.id === "shake" ? { ...t, rows: t.rows.slice(0, 3) } : t)), notes: all.notes.map((n) => (n.code === "far_with_gaps" ? { ...n, detail: word("0") } : n)) };
    expect(JSON.stringify(buildReport(none, "en")).toLowerCase()).not.toContain("one of the two measurements");
    expect(text(none)).toContain("All the ways use the same people");
  });

  it("says that every way asks about one side where the main one did", () => {
    expect(JSON.stringify(buildReport(twice(true), "en"))).toContain("Every way asks about the same side");
    expect(JSON.stringify(buildReport(twice(), "en"))).not.toContain("Every way asks about the same side");
  });

  it("is offered for two measurements and not for three", () => {
    const has = (id: string) => ({ ...results.welch, analysis: "repeated", tables: [{ ...results.welch.tables[0], id }] }) as DataAnalysisResult;
    expect([has("paired_test"), has("wilcoxon"), has("repeated_anova")].map(canShake)).toEqual([true, true, false]);
  });

  it("is read again from a saved study", () => {
    const file = { v: 1, items: [{ id: "1", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: twice() }] };
    expect(JSON.stringify(readOutputs(file))).toContain("The question is about the average.");
  });
});

describe("an indirect relationship", () => {
  /** One route of a mediation. Its ways have no p, and the third one takes zero in. */
  const route = (low = 0.02, focal = ["Ease", "Interaction", "Satisfaction"]): DataAnalysisResult => {
    const table = (id: string, columns: string[], rows: [string, (number | null)[]][]): ResultTable => ({ id, subject: null, columns: columns.map(word), rows: rows.map(([k, cells]) => ({ label: word(k), cells })) });
    return {
      ...results.mediation, analysis: "shake", outcome: "Satisfaction",
      model: { ...results.mediation.model!, focal: "Ease", mediators: ["Interaction"] },
      shake: { base: "mediation", focal, debated: ["Age"], reason: "The usual interval." },
      tables: [
        table("shake", ["estimate", "ci_low", "ci_high", "n", "same"], [["percentile|all", [0.2, low, 0.4, 90, 1]], ["corrected|all", [0.2, 0.03, 0.42, 90, 1]], ["monte_carlo|all", [0.2, -0.01, 0.41, 90, 0]], ["percentile|all|without|V2", [null, null, null, 90, null]]]),
        table("shake_choices", ["ways", "same_result", "other_result", "not_calculated"], [["all_ways", [4, 2, 1, 1]]]),
        table("shake_effects", ["estimate", "ci_low", "ci_high", "p"], [["total_effect", [0.1, -0.1, 0.3, 0.31]], ["direct_effect", [-0.1, -0.3, 0.1, 0.32]]]),
      ],
      notes: [{ code: "far_no_residual", detail: word("2") }, { code: "far_no_pull", detail: word("5") }, { code: "boot_samples", detail: word("5000") }, { code: "boot_seed", detail: word("20251225") }, { code: "coefficient_draws", detail: word("100000") }],
    };
  };

  it("goes by the interval, and shows no p that nobody calculated", () => {
    const report = buildReport(route(), "en");
    const said = report.paragraphs.join("\n");
    expect(said).toContain("“Ease” has a positive indirect relationship with “Satisfaction” through “Interaction” (Indirect relationship = 0.200, 95% interval 0.020 to 0.400).");
    expect(report.tables[0].headers.join()).not.toContain("Sig.");
    const figure = report.figures!.find((f) => f.type === "ways")!;
    expect(figure.type === "ways" && figure.ways.map((w) => w.clear)).toEqual([true, true, false, false]);
    expect(text(route(), "ar")).toContain("العلاقة غير المباشرة بين «Ease» و«Satisfaction» من خلال «Interaction» موجبة");
  });

  it("says that the evidence is not enough where the main interval has zero in it, whatever the other ways say", () => {
    const said = text(route(-0.02));
    expect(said).toContain("There is no sufficient evidence of an indirect relationship between “Ease” and “Satisfaction” through “Interaction”");
    expect(said).toContain("Some ways have an interval without zero. This can happen by chance");
  });

  it("counts the samples that each way lost, and marks the intervals that stand on too few", () => {
    const lost = (at: number, n: number, robust = false) => ({ ...route(), robust, notes: [...route().notes, { code: `lost_in_${at}`, detail: word(String(n)) }] });
    const verdicts = (r: DataAnalysisResult) => buildReport(r, "en").tables[0].rows.map((x) => x.at(-1));
    // The three kinds of interval stand on one drawing, and Monte Carlo on none.
    expect(verdicts(lost(1, 1798))).toEqual(["Unsure: Main", "Unsure: Same result", "Another result", "Not calculated"]);
    expect(text(lost(1, 1798))).toContain("Many of the 5000 repeated samples could not be calculated here: Everyone (1798).");
    expect(text(lost(1, 1798), "ar")).toContain("كل الأشخاص (1798)");
    const figure = buildReport(lost(1, 1798), "en").figures!.find((f) => f.type === "ways")!;
    expect(figure.type === "ways" && figure.ways.map((w) => w.name.startsWith("Unsure: "))).toEqual([true, true, false, false]);
    const asked = (r: DataAnalysisResult) => JSON.stringify(vivaQuestions([{ id: "1", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: r }], null, "en"));
    expect(asked(lost(1, 1798))).toContain("The main way (unsure): ");
    expect(asked(lost(1, 1798))).toContain("because many repeated samples could not be calculated");
    expect(asked(lost(1, 12))).not.toContain("nsure");
    const few = buildReport(lost(1, 12), "en");
    expect(verdicts(lost(1, 12))[0]).toBe("Main");
    expect(few.footnotes.join(" ")).toContain("left out: Everyone (12).");
    expect(JSON.stringify(buildReport(route(), "en"))).not.toMatch(/could not be calculated and|HC3/);
    expect(buildReport(lost(1, 12, true), "en").footnotes.join(" ")).toContain("robust errors (HC3)");
  });

  it("keeps the total and the direct relationship out of the ways", () => {
    const report = buildReport(route(), "en");
    expect(report.tables[0].rows).toHaveLength(4);
    expect(report.paragraphs.join("\n")).toContain("Two other questions, which are not among the ways: the total relationship of “Ease” with “Satisfaction” (B = 0.100, 95% interval -0.100 to 0.300, p = .310)");
    expect(report.tables.at(-1)!.rows.map((r) => r[0])).toEqual(["Total", "Direct"]);
    expect(text(route(0.02, []))).toContain("through all the routes together");
  });

  it("is offered for each route, but not where a moderator changes it", () => {
    const { mediation, route_contrasts: several, route_changed: changed } = results;
    expect([mediation, several, changed].map(canShake)).toEqual([true, true, false]);
    expect(relationshipsOf(several).map((r) => r.name)).toEqual(expect.arrayContaining(["All the routes together", expect.stringContaining("Mean ease → Age → Mean satisfaction")]));
  });

  it("sends the columns of the route, and the held factors that could stay or go", async () => {
    const base = results.mediation;
    const held = { ...base, tables: base.tables.map((t, i) => (i === 2 ? { ...t, rows: [...t.rows, { label: { key: "V1=2", names: ["Male"] }, cells: t.rows[0].cells }, { label: { key: "V2", names: ["Age"] }, cells: t.rows[0].cells }] } : t)) };
    const s = { shake: vi.fn(async () => true), shaken: null, shakeError: null, busy: null, fresh: true, data: { columns: [{ key: "V1", name: "Gender" }] } } as unknown as ReturnType<typeof useDataAnalysis>;
    render(<ShakePanel result={held as DataAnalysisResult & { analysis: "mediation" }} session={s} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Gender" }));
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "The usual interval" } });
    await act(async () => fireEvent.click(screen.getByRole("button")));
    expect(s.shake).toHaveBeenCalledWith({ base: "mediation", focal: ["V17", "V18", "V19"], debated: ["V1"], reason: "The usual interval" });
  });
});

describe("the panel", () => {
  const session = (patch: object) => ({ shake: vi.fn(async () => true), shaken: null, shakeError: null, busy: null, fresh: true, ...patch }) as unknown as ReturnType<typeof useDataAnalysis>;
  const regression = results.regression as DataAnalysisResult & { analysis: "regression" };

  it("lists the relationships of a regression without its constant", () => {
    expect(relationshipsOf(regression).map((r) => r.key)).not.toContain("constant");
    expect(relationshipsOf(regression).length).toBeGreaterThan(1);
  });

  it("asks for the reason first and sends it with the choices", async () => {
    const s = session({});
    render(<ShakePanel result={regression} session={s} />);
    const run = screen.getByRole("button") as HTMLButtonElement;
    expect(run.disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "   " } });
    expect(run.disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: " From theory " } });
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    await act(async () => fireEvent.click(run));
    const [first, second] = relationshipsOf(regression).map((r) => r.key);
    expect(s.shake).toHaveBeenCalledWith({ base: "regression", focal: [first], debated: [second], reason: "From theory" });
  });

  it("offers nothing that could change the reason or the main analysis afterwards", () => {
    render(<ShakePanel result={results.welch as DataAnalysisResult & { analysis: "compare_groups" }} session={session({ shaken: results.shakeGroups })} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    // Only the fold that says how the numbers were made, and what enlarges and saves a drawing.
    const buttons = screen.queryAllByRole("button").filter((b) => !b.closest(".fig-tools"));
    expect(buttons.map((b) => b.textContent)).toEqual(["How this was calculated"]);
  });

  it("does nothing without a result on the page", async () => {
    const run = vi.spyOn(api, "runDataAnalysis");
    const { result } = renderHook(() => useDataAnalysis());
    await act(async () => expect(await result.current.shake({ base: "correlation", focal: [], debated: [], reason: "x" })).toBe(false));
    expect(run).not.toHaveBeenCalled();
  });
});
