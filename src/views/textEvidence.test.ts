import { describe, expect, it } from "vitest";
import { equationsIn, isNumber } from "./equations";
import type { DataAnalysisResult, PlanLine } from "../types/dataAnalysis";
import type { AnalysisItem } from "./outputs";
import type { Standing } from "./planRecord";
import { FITTING, itemOf, resultOf, savedOf, type Locale } from "./testData/sentences";
import { evidenceOf } from "./textEvidence";
import { textReport } from "./textReport";
import { spelled } from "./thesisSentences";
import { checkWording } from "./thesisWording";

const localeOf = (text: string): Locale => (/[\u0600-\u06ff]/.test(text) ? "ar" : "en");
const linesOf = (text: string): PlanLine[] =>
  [`# ${localeOf(text) === "ar" ? "نتائج الدراسة" : "Results"}`, ...text.split(" // ")].map((t) => {
    const [, marks, said] = /^(#*)\s*(.*)$/.exec(t)!;
    return { text: said, level: marks.length || null, bold: false, table: false };
  });
const read = (items: AnalysisItem[], text: string, stale: string[] = []) => checkWording(linesOf(text), null, items, new Set(stale), localeOf(text));
const evidence = (items: AnalysisItem[], text: string) => evidenceOf(read(items, text).numbers, localeOf(text));
/** The numbers of a text with their cells, in one line each. */
const cells = (ids: string, text: string) =>
  evidence(savedOf(ids, localeOf(text)), text).flatMap((s) => s.numbers.map((n) => [n.text, ...n.sources.flatMap((q) => q.cells.map((c) => `${q.item.id}: ${c.table} / ${c.row} / ${c.column} = ${c.shown}`))]));
const noted = (id: string, notes: string[], locale: Locale = "en", detail = {}): DataAnalysisResult => {
  const result = resultOf(id, locale);
  return { ...result, notes: [...result.notes, ...notes.map((code) => ({ code, detail: { key: null, names: [], ...detail } }))] as DataAnalysisResult["notes"] };
};
const states = (items: AnalysisItem[], text: string) => {
  const { fits, numbers, remarks } = read(items, text);
  return { fits, listed: numbers.length, states: remarks.map((r) => r.state) };
};

describe("the cell behind a number of the thesis", () => {
  it.each(FITTING)("is found, and holds that number: %i, %s, %s", (_, ids, text) => {
    const wording = read(savedOf(ids, localeOf(text)), text);
    const found = evidenceOf(wording.numbers, localeOf(text)).flatMap((s) => s.numbers);
    expect(found.length).toBeGreaterThan(0);
    for (const n of found) {
      expect(n.sources.length, n.text).toBeGreaterThan(0);
      const [said] = equationsIn(spelled(n.text));
      for (const { cells } of n.sources) {
        expect(cells.length, n.text).toBeGreaterThan(0);
        // A p that is printed as "<.001" and the p of a text may both be limits.
        for (const { shown } of cells) if (said && !shown.includes("<") && !said.bound) expect(isNumber(said, Number(shown.replace(/[^\d.-]/g, "")), true), `${n.text} ${shown}`).toBe(true);
      }
    }
  });
  it("names the table, the row and the column", () => {
    expect(cells("regression", "Trust predicted commitment (B = 0.476), but workload did not (B = 0.137, p = .126).")).toEqual([
      ["B = 0.476", expect.stringMatching(/^regression: .*Coefficients.* \/ Trust \/ B = 0\.476$/)],
      ["B = 0.137", expect.stringMatching(/ \/ Workload \/ B = 0\.137$/)],
      ["p = .126", expect.stringMatching(/ \/ Workload \/ .* = \.126$/)],
    ]);
    const [[said, cell]] = cells("regression", "أثرت الثقة في الالتزام (ب = 0.476).");
    expect(said).toContain("0.476");
    expect(cell).toMatch(/ \/ الثقة \/ .*B.* = 0\.476$/);
  });
  it("lists both results that have the same number", () => {
    const [n] = evidence(savedOf("correlation,correlations", "en"), "Trust and commitment were related, r = .505.")[0].numbers;
    expect(n.sources.map((s) => s.item.id)).toContain("correlation");
    const twice = [itemOf("one", resultOf("regression", "en")), itemOf("two", resultOf("regression", "en"))];
    expect(evidence(twice, "Trust predicted commitment (B = 0.476).")[0].numbers[0].sources.map((s) => s.item.id)).toEqual(["one", "two"]);
  });
  it("lists every cell of a result that can be meant", () => {
    const [n] = evidence(savedOf("reliability", "en"), "Cronbach's alpha for Interaction was .754.")[0].numbers;
    expect(n.sources[0].cells.length).toBe(2);
  });
  it.each([
    ["another variable", "Workload predicted commitment (B = 0.476)."],
    ["another sign", "Trust predicted commitment (B = -0.476)."],
    ["another p", "Trust predicted commitment (B = 0.476, p = .310)."],
    ["another interval", "Trust predicted commitment (B = 0.476, 95% CI [0.52, 0.91])."],
    ["the opposite in words", "Trust had a negative effect on commitment (B = 0.476, p < .001)."],
    ["الاتجاه في الكلام", "أثرت الثقة تأثيرًا سالبًا في الالتزام (ب = 0.476، مستوى الدلالة 0.000)."],
    ["غياب الدلالة في الكلام", "لم تؤثر الثقة تأثيرًا دالًا إحصائيًا في الالتزام (ب = 0.476، مستوى الدلالة 0.000)."],
    ["no significance in words", "Trust had no significant effect on commitment (B = 0.476, p < .001)."],
    ["متغير آخر", "أثر عبء العمل في الالتزام (ب = 0.476)."],
  ])("gives no cell to %s", (_, text) => {
    expect(states(savedOf("regression", localeOf(text)), text)).toEqual({ fits: 0, listed: 0, states: ["differs"] });
  });
  it("gives no cell of a result that is gone or old", () => {
    const text = "Trust predicted commitment (B = 0.476).";
    expect(states(savedOf("correlation", "en"), text)).toEqual({ fits: 0, listed: 0, states: ["unknown"] });
    const items = savedOf("regression", "en");
    const { numbers, remarks } = read(items, text, [items[0].id]);
    expect([numbers, remarks.map((r) => r.state)]).toEqual([[], ["old"]]);
  });
});

describe("a right number that is no evidence", () => {
  const SEM = { en: "Ease had a direct effect on satisfaction (β = .580, p < .001).", ar: "أثرت Ease في Satisfaction تأثيرًا مباشرًا (بيتا = 0.580)." };
  it("is told where the model came to an impossible solution", () => {
    for (const code of ["negative_variance", "constructs_not_apart", "axes_impossible_together"]) {
      const { remarks, numbers } = read([itemOf("sem", noted("sem", [code]))], SEM.en);
      expect(numbers).toEqual([]);
      expect(remarks).toMatchObject([{ state: "withheld", itemId: "sem", about: { kind: "withheld", why: "impossible", said: "β = .580, p < .001" } }]);
    }
    expect(states([itemOf("sem", noted("sem", ["negative_variance"], "ar"))], SEM.ar)).toEqual({ fits: 0, listed: 0, states: ["withheld"] });
    expect(states([itemOf("sem", resultOf("sem", "en"))], SEM.en)).toEqual({ fits: 1, listed: 1, states: [] });
  });
  it("is told where the rows go together, but not of an average", () => {
    const items = [itemOf("w", noted("welch", ["rows_not_apart"]))];
    expect(states(items, "There was no significant difference between women and men in commitment, t(111.71) = -0.21, p = .83.")).toEqual({ fits: 0, listed: 0, states: ["withheld"] });
    expect(states(items, "Women scored lower (M = 3.44) in commitment than men (M = 3.48).")).toEqual({ fits: 2, listed: 2, states: [] });
  });
  it("is told of the columns that are the same for a whole place, and of no other", () => {
    const items = [itemOf("r", noted("regression", ["same_for_place"], "en", { names: ["Workload"] }))];
    expect(states(items, "Workload had no effect on commitment (B = 0.137, p = .126).").states).toEqual(["withheld"]);
    expect(states(items, "Trust predicted commitment (B = 0.476).")).toEqual({ fits: 1, listed: 1, states: [] });
  });
  it("needs no word where the thesis says it itself", () => {
    const items = [itemOf("sem", noted("sem", ["negative_variance"]))];
    for (const more of ["The model came to an impossible solution, with a negative variance.", "This was a Heywood case.", "These numbers cannot be interpreted."])
      expect(states(items, `${SEM.en} ${more}`), more).toEqual({ fits: 1, listed: 1, states: [] });
    // Said under another heading, it does not reach the reader of this one.
    expect(states(items, `${SEM.en} // ## Another question // This was a Heywood case.`).states).toEqual(["withheld"]);
    expect(states([itemOf("sem", noted("sem", ["negative_variance"], "ar"))], `${SEM.ar} لكن النموذج انتهى إلى حل مستحيل.`).states).toEqual([]);
    const pairs = [itemOf("w", noted("welch", ["rows_not_apart"]))];
    expect(states(pairs, "Commitment did not differ by gender, t(111.71) = .21, p > .05. The answers of one couple are not independent.").states).toEqual([]);
    expect(states(pairs, "Commitment was the dependent variable. It did not differ by gender, t(111.71) = .21, p > .05.").states).toEqual(["withheld"]);
  });
  it("counts where a sound result has it as well", () => {
    const items = [itemOf("bad", noted("sem", ["negative_variance"])), itemOf("good", resultOf("sem", "en"))];
    expect(states(items, SEM.en)).toEqual({ fits: 1, listed: 1, states: [] });
  });
});

describe("the check as a file", () => {
  const standing = () => ({ state: "exploratory", differences: [] }) as Standing;
  it.each(["en", "ar"] as const)("has every remark and every source, in %s", (locale) => {
    const text = "Trust predicted commitment (B = 0.476). // Workload predicted commitment (B = 0.476). // Trust explained a lot (B = 9.99).";
    const report = textReport(read(savedOf("regression", "en"), text), standing, true, locale);
    const tables = report.blocks!.flatMap((b) => (b.type === "table" ? [b] : []));
    expect(tables.map((t) => t.rows.length)).toEqual([1, 1, 1]);
    const [row] = tables[2].rows;
    expect(row[0]).toBe("Trust predicted commitment (B = 0.476).");
    expect(row[2]).toContain(locale === "en" ? "n = 120, Exploratory" : "ن = 120");
    expect(row[3]).toMatch(/ \/ Trust \/ .*B/);
    expect(row[4]).toBe("0.476");
    for (const t of tables) for (const r of t.rows) expect(r).toHaveLength(t.headers.length);
  });
});
