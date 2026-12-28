import { describe, expect, it } from "vitest";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { readableStep } from "./factorWords";
import { findingsOf } from "./findings";
import { pairsOf } from "./pairs";
import { forScale, scaleOf } from "./scaleName";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const all = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => {
  const { paragraphs, footnotes } = buildReport(r, locale);
  return [...paragraphs, ...footnotes].join("\n").replace(/[\u200e\u200f]/g, "");
};
const noted = (name: string, ...notes: [code: string, key: string, ...names: string[]][]): DataAnalysisResult => {
  const copy = structuredClone(results[name]);
  copy.notes.push(...notes.map(([code, key, ...names]) => ({ code, detail: { key, names } })));
  return copy;
};
/** A copy where one table has other cells. */
function change(name: string, table: string, row: number, values: Record<string, number>): DataAnalysisResult {
  const copy = structuredClone(results[name]);
  const t = copy.tables.find((x) => x.id === table)!;
  for (const [k, v] of Object.entries(values)) t.rows[row].cells[t.columns.findIndex((c) => c.key === k)] = v;
  return copy;
}

describe("a category in a regression", () => {
  it("is one factor, tested as a whole before its groups", () => {
    for (const name of ["whole_factor", "steps_category"]) {
      const text = all(results[name]);
      expect(text).toMatch(/“write” differs between the groups of “prog” \(F\(2, 19\d\) = /);
      expect(text).toContain("“write” is lower for “vocational” than for “academic”");
      expect(text).not.toMatch(/higher “(general|vocational)”/);
    }
    expect(findingsOf(results.whole_factor, "en").find((f) => f.about.includes("|prog|"))?.stat).toBe("F(2, 196) = 5.867, sr² = 0.036, p = .003");
  });

  it("gives no pair of groups when the category as a whole is not clear", () => {
    const text = all(change("whole_factor", "factor_shares", 1, { p: 0.4 }));
    expect(text).not.toContain("differs between the groups of “prog”");
    expect(text).not.toContain("“write” is lower for “vocational”");
  });

  it("shows a tiny ratio for a step that people can read", () => {
    expect(readableStep(1.2, 1.1, 1.3).step).toBe(1);
    const income = readableStep(1.00004, 1.00002, 1.00006);
    expect(income.step).toBe(10_000);
    expect(income.ratio).toBeCloseTo(1.4918, 3);
    expect(readableStep(1.001, 0, 1.2).step).toBe(1);
  });
});

describe("pairs of groups", () => {
  const table = (columns: string[], cells: (number | null)[]) => ({ id: "x", subject: null, columns: columns.map((key) => ({ key, names: [] })), rows: [{ label: { key: "V1=1|V1=2", names: ["First", "Second"] }, cells }] }) as ResultTable;

  it("name the higher one first, with its interval turned round", () => {
    expect(pairsOf(table(["diff", "ci_low", "ci_high", "p"], [-2, -3, -1, 0.01]))).toMatchObject([{ higher: { name: "Second" }, lower: { name: "First" }, by: 2, range: [1, 3], clear: true }]);
    expect(pairsOf(table(["diff", "ci_low", "ci_high", "p"], [2, 1, 3, 0.01]))).toMatchObject([{ higher: { name: "First" }, by: 2, range: [1, 3] }]);
  });

  it("follow the adjusted p-value, and give no amount for ranks", () => {
    expect(pairsOf(table(["rank_diff", "p", "p_holm"], [-12, 0.03, 0.09]))).toMatchObject([{ higher: { name: "Second" }, by: null, range: null, p: 0.09, clear: false }]);
  });

  it("stand in the words of a comparison", () => {
    expect(all(results.groups_three)).toContain("“Third” is higher than “First” by 0.581 (95% interval [0.172, 0.991], p = .003)");
    expect(all(results.groups_three, "ar")).toContain("«Third» أعلى من «First» بمقدار 0.581 (فترة الثقة 95% [0.172, 0.991]، p = .003)");
  });
});

describe("the scale that a reliability belongs to", () => {
  const scale = (names: string[], own?: string) => {
    const copy = structuredClone(results.reliability);
    const items = copy.tables.find((t) => t.id === "items")!;
    items.rows = names.map((n, i) => ({ ...items.rows[0], label: { key: `V${i}`, names: [n] } }));
    if (own) copy.tables.find((t) => t.id === "reliability")!.rows[0].label = { key: "scale", names: [own] };
    return scaleOf(copy);
  };

  it("is named by its axis, or by what its items share", () => {
    expect(forScale(scale(["Ease 1", "Ease 2"], "My axis"))[0]).toBe(" for “My axis” (2 items)");
    expect(forScale(scale(["Ease 1: a", "Ease 2: b"]))[0]).toBe(" for “Ease” (2 items)");
    expect(forScale(scale(["السهولة ١", "السهولة ٢"]))[1]).toBe(" لـ«السهولة» (عدد الفقرات 2)");
  });

  it("is given by its first and last item when nothing names it", () => {
    for (const names of [["Item 1", "Item 2"], ["س1", "س2"], ["Ease 1", "Speed 2"]]) {
      expect(forScale(scale(names))[0]).toBe(` for the 2 items from “${names[0]}” to “${names[1]}”`);
    }
    expect(scaleOf(results.welch)).toBeNull();
  });
});

describe("what a result says about its limits", () => {
  it("an outcome that is nearly made of its factors", () => {
    expect(all(noted("regression", ["nearly_exact", "V19", "Mean satisfaction"]))).toContain("“Mean satisfaction”");
    expect(all(noted("regression", ["nearly_exact", "V19", "Mean satisfaction"])).length).toBeGreaterThan(all(results.regression).length);
  });

  it("hidden groups: what was not tried, and numbers in good Arabic", () => {
    const text = all(noted("groups_items", ["profiles_untested", ""], ["profiles_stopped", "4"]));
    expect(text).toContain("More than 4 groups were not tried");
    expect(text).toMatch(/BIC/);
    expect(all(results.groups_items, "ar")).toContain("العدد الأنسب لهذه الإجابات هو نوعان (أقل BIC).");
    expect(all(results.groups_items, "ar")).toContain("التقسيم إلى نوعين يصف الإجابات أفضل من مجموعة واحدة");
  });

  it("people whose weight is zero, and samples without a result", () => {
    expect(all(noted("weighted_groups", ["zero_weights", "7"]))).toMatch(/\b7\b/);
    expect(all(noted("steady_once", ["boot_dropped", "13"]))).toMatch(/\b13\b/);
  });

  it("a number that could have been read in another way", () => {
    for (const locale of ["ar", "en"] as const) {
      const text = dataAnalysisText[locale].doubtfulNumber("Income", "1,200", "1200");
      expect(text).toContain("1,200");
      expect(text).toContain("Income");
    }
  });
});

describe("a covariance model with an arrow left out", () => {
  it("judges its axes by the measures alone, and says so", () => {
    expect(results.sem_left_out.tables.map((t) => t.id)).toContain("sem_measurement");
    expect(all(results.sem_left_out)).toContain("These come from the measurement model, the same axes and items without the arrows");
    expect(all(results.sem)).not.toContain("These come from the measurement model");
    // The row has a name in both languages, and not the word of the code.
    const row = (locale: "ar" | "en") => buildReport(results.sem_left_out, locale).tables.find((t) => t.of?.id === "sem_measurement")!.rows[0][0];
    expect([row("en"), row("ar")]).toEqual(["Measurement model", "نموذج القياس"]);
  });
});

describe("a result that was saved by an earlier version", () => {
  /** The same result as the earlier version saved it: without the number of the rules. */
  const earlier = (r: DataAnalysisResult) => {
    const old = structuredClone(r);
    delete old.engine;
    return old;
  };
  it("is not described by rules that came after it", () => {
    const rules: [string, string][] = [
      ["growth_later", "The start is the first measurement."],
      ["few_choices", "N - 1"],
      ["counts_wide", "observed information"],
      ["find_factors", "again with what each item shares"],
    ];
    for (const [name, words] of rules) {
      expect(all({ ...results[name], engine: 2 }), name).toContain(words);
      expect(all(earlier(results[name])), name).not.toContain(words);
    }
    expect(all(earlier(results.growth_later))).toContain("The start is time 0.");
    const whole = (r: DataAnalysisResult) => JSON.stringify(buildReport(r, "en"));
    const power = structuredClone(results.pls);
    power.tables.push({ id: "pls_power", subject: null, columns: [], rows: [] } as unknown as ResultTable);
    expect(whole({ ...power, engine: 2 })).toContain("for tests to both sides like all the tests here");
    expect(whole(earlier(power))).toContain("for a test to one side");
  });
});
