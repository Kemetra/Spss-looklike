import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK, earlierSetups, inOnePiece, keepTogether, keptLook, listInOrder, numberTables, readLook, setText, takeLook, type Look } from "./look";
import type { AnalysisReport } from "./types/dataAnalysis";

const report: AnalysisReport = {
  locale: "ar", title: "r", paragraphs: ["p"], footnotes: [],
  tables: ["أ", "ب"].map((title) => ({ title, headers: ["", "p"], rows: [["x", ".035"]], numbers: [[0.0351]] })),
};
const look = (change: Partial<Look>): Look => ({ ...DEFAULT_LOOK, ...change });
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

  it("comes back from a file as it was, also from the list of setups of older versions", () => {
    const mine = look({ style: "thesis", font: "Sakkal Majalla", textSize: 16, tableSize: 11, firstTable: 5, digits: 2, zero: true, stars: true, levels: "3", manySamples: true, level: 90 });
    expect(readLook(JSON.parse(JSON.stringify(keptLook(mine))))).toEqual(mine);
    const setups = [{ name: "MA", font: "Sakkal Majalla", textSize: 16, tableSize: 11 }, { name: "PhD", font: "Arial", textSize: 13, tableSize: 10 }];
    expect(readLook({ style: "thesis", firstTable: 5, setups, chosen: 1 })).toEqual(look({ style: "thesis", firstTable: 5, font: "Arial", textSize: 13, tableSize: 10 }));
  });

  it("puts the other setups of an older version aside instead of losing them", () => {
    const setups = [{ name: "MA", font: "Sakkal Majalla", textSize: 16, tableSize: 11 }, { name: "PhD", font: "Arial", textSize: 13, tableSize: 10 }];
    takeLook({ style: "thesis", firstTable: 1, setups, chosen: 1 });
    takeLook({ style: "thesis", firstTable: 1, setups, chosen: 0 });
    expect(earlierSetups()).toEqual(setups);
    takeLook({ style: "thesis", firstTable: 1, setups: setups.slice(1), chosen: 0 });
    expect(earlierSetups()).toEqual(setups);
    takeLook(null);
    localStorage.clear();
    expect(earlierSetups()).toEqual([]);
  });

  it("falls back to the default for a saved choice that cannot be used", () => {
    expect(readLook(null)).toEqual(DEFAULT_LOOK);
    expect(readLook({ setups: [], chosen: 3 })).toEqual(DEFAULT_LOOK);
    expect(readLook({ style: "x", firstTable: 2.5, setup: { font: 'A"; }', textSize: 0, tableSize: "9" }, numbers: { digits: 1, zero: "yes", stars: 1 }, analyses: { levels: "8", manySamples: "yes", level: 80 } })).toEqual({ ...DEFAULT_LOOK, font: "A" });
  });

  it("keeps a p-value on one line", () => {
    expect(keepTogether("x (p < .001) y")).toBe("x (p\u00a0<\u00a0.001) y");
    expect(keepTogether("F(2, 76.772) = 6.960, p = .002, d = -0.039")).toBe("F(2,\u00a076.772)\u00a0=\u00a06.960, p\u00a0=\u00a0.002, d\u00a0=\u00a0-0.039");
    // Alone in a cell. A name that begins with such a sign and other cells stay as they are.
    expect(["< .001", "\u200e< 0.001\u200e", "> .999", "0.5 (0.1)", "< five years"].map(inOnePiece)).toEqual(["<\u00a0.001", "\u200e<\u00a00.001\u200e", ">\u00a0.999", "0.5 (0.1)", "< five years"]);
    expect(keepTogether("d = 0.3, 95% CI [-0.346, 0.279]")).toBe("d\u00a0=\u00a00.3, 95%\u00a0CI\u00a0[-0.346,\u00a00.279]");
    expect(keepTogether("people < 30 or a, b")).toBe("people\u00a0<\u00a030 or a, b");
  });

  it("keeps a bracket of numbers in one piece from left to right, and leaves brackets of words alone", () => {
    expect(setText("موجبة (\u200eB = 0.480\u200e، \u200ep < .001\u200e).")).toBe("موجبة \u2066(B\u00a0=\u00a00.480,\u00a0p\u00a0<\u00a0.001)\u2069.");
    // A line of code is longer than a line of the page, so it has to break.
    expect(setText("في R: \u200esem(model, data, ordered = TRUE)\u200e")).toBe("في R: \u200esem(model, data, ordered = TRUE)\u200e");
    expect(setText("صف «دون افتراض تساوي التباين (ولش)»")).toBe("صف «دون افتراض تساوي التباين (ولش)»");
    expect(setText("من \u200e-0.346\u200e إلى \u200e0.279\u200e")).toBe("من\u00a0\u200e-0.346\u200e إلى\u00a0\u200e0.279\u200e");
  });

  it("keeps Arabic names in an English list in their order", () => {
    expect(listInOrder("Moderation: النوع, الرضا", "en")).toBe("Moderation: النوع,\u200e الرضا");
    expect(listInOrder("النوع, الرضا", "ar")).toBe("النوع, الرضا");
    expect(listInOrder("“الأول” and “الثالث”; “Third” and “السنة 2”.", "en")).toBe("“الأول”\u200e and “الثالث”\u200e; “Third” and “السنة 2”\u200e.");
  });
});
