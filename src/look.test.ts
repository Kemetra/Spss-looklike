import { describe, expect, it } from "vitest";
import { DEFAULT_SAVED, NEW_SETUP, keepTogether, listInOrder, lookOf, numberTables, readLook, setText, type Look } from "./look";
import type { AnalysisReport } from "./types/dataAnalysis";

const report: AnalysisReport = {
  locale: "ar", title: "r", paragraphs: ["p"], footnotes: [],
  tables: ["أ", "ب"].map((title) => ({ title, headers: ["", "p"], rows: [["x", ".035"]], numbers: [[0.0351]] })),
};
const look = (change: Partial<Look>): Look => ({ ...lookOf(DEFAULT_SAVED), ...change });
const titles = (r: AnalysisReport) => r.tables.map((t) => t.title);

describe("the look of the tables", () => {
  it("numbers the tables only where the look has numbers, and goes on from the tables before", () => {
    expect(numberTables(report, look({ style: "spss" }), 3)).toBe(report);
    expect(titles(numberTables(report, look({ style: "thesis" }), 3))).toEqual(["جدول (4): أ", "جدول (5): ب"]);
    expect(titles(numberTables({ ...report, locale: "en" }, look({ style: "apa", firstTable: 7 })))).toEqual(["Table 7\nأ", "Table 8\nب"]);
  });

  it("changes nothing in a table but its title", () => {
    const numbered = numberTables(report, look({ style: "thesis" }));
    expect(numbered.tables.map((t, i) => ({ ...t, title: report.tables[i].title }))).toEqual(report.tables);
  });

  it("keeps a setup for each thesis, and uses the chosen one", () => {
    const setups = [{ name: "MA", font: "Sakkal Majalla", textSize: 16, tableSize: 11 }, { name: "PhD", font: "Arial", textSize: 13, tableSize: 10 }];
    const saved = readLook({ style: "thesis", firstTable: 5, setups, chosen: 1 });
    expect(saved.setups).toEqual(setups);
    expect(lookOf(saved)).toEqual({ style: "thesis", firstTable: 5, font: "Arial", textSize: 13, tableSize: 10 });
  });

  it("falls back to the default for a saved choice that cannot be used", () => {
    expect(readLook(null)).toEqual(DEFAULT_SAVED);
    expect(readLook({ setups: [], chosen: 3 })).toEqual(DEFAULT_SAVED);
    expect(readLook({ style: "x", firstTable: 2.5, chosen: 1, setups: [{ font: 'A"; }', textSize: 0, tableSize: "9" }] })).toEqual({
      ...DEFAULT_SAVED, setups: [{ ...NEW_SETUP, font: "A" }],
    });
  });

  it("keeps a p-value on one line", () => {
    expect(keepTogether("x (p < .001) y")).toBe("x (p\u00a0<\u00a0.001) y");
  });

  it("keeps a bracket of numbers in one piece from left to right, and leaves brackets of words alone", () => {
    expect(setText("موجبة (\u200eB = 0.480\u200e، \u200ep < .001\u200e).")).toBe("موجبة \u2066(B\u00a0=\u00a00.480,\u00a0p\u00a0<\u00a0.001)\u2069.");
    expect(setText("صف «دون افتراض تساوي التباين (ولش)»")).toBe("صف «دون افتراض تساوي التباين (ولش)»");
    expect(setText("من \u200e-0.346\u200e إلى \u200e0.279\u200e")).toBe("من\u00a0\u200e-0.346\u200e إلى\u00a0\u200e0.279\u200e");
  });

  it("keeps Arabic names in an English list in their order", () => {
    expect(listInOrder("Moderation: النوع, الرضا", "en")).toBe("Moderation: النوع,\u200e الرضا");
    expect(listInOrder("النوع, الرضا", "ar")).toBe("النوع, الرضا");
    expect(listInOrder("“الأول” and “الثالث”; “Third” and “السنة 2”.", "en")).toBe("“الأول”\u200e and “الثالث”\u200e; “Third” and “السنة 2”\u200e.");
  });
});
