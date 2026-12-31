import { describe, expect, it } from "vitest";
import { changeLook, DEFAULT_LOOK, takeLook } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { figureWords } from "./figureWords";
import { allHere, onlyMain } from "./mainTables";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER } from "./chapter";
import { buildChapter } from "./chapterReport";
import { reportsOf } from "./outputExport";
import type { AnalysisItem } from "./outputs";
import { plainTitle } from "./presentation";
import { asHandedIn } from "./publication";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const item = (id: string, result = results[id]): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result });
const of = (items: AnalysisItem[], main: boolean, locale: "ar" | "en" = "en") => reportsOf(items, locale, DEFAULT_LOOK, 0, false, false, main);

describe("the main tables only", () => {
  it.each(["ar", "en"] as const)("holds tables of the result as they are, and names the ones that it leaves out (%s)", (locale) => {
    let fewer = 0;
    for (const id of Object.keys(results)) {
      const [whole] = of([item(id)], false, locale);
      const [main] = of([item(id)], true, locale);
      expect(main.tables.length, id).toBeGreaterThan(0);
      expect(main.paragraphs, id).toEqual(whole.paragraphs);
      expect(main.more ?? main.printout, id).toBeUndefined();
      for (const t of main.tables.filter((t) => t.of)) expect(whole.tables.some((w) => JSON.stringify(w.rows) === JSON.stringify(t.rows)), id).toBe(true);
      const said = main.footnotes.filter((f) => /^(This file holds the main tables only|في هذا الملف الجداول الأساسية فقط)/.test(f));
      const less = main.tables.length < whole.tables.length || (whole.more?.tables.length ?? 0) > 0;
      if (less) expect(said.length, id).toBe(1);
      // Where the numbers come from still stands last.
      expect(main.footnotes.at(-1), id).toBe(whole.footnotes.at(-1));
      if (main.tables.length < whole.tables.length) fewer++;
    }
    expect(fewer).toBeGreaterThan(3);
  });

  it("keeps the same tables as the text of the results chapter", () => {
    for (const id of ["correlations", "regression", "anova"]) {
      const chapter = buildChapter({ ...NEW_CHAPTER, before: [{ itemId: id, findings: null, expected: null, skip: [] }] }, [item(id)], DEFAULT_LOOK, "en").blocks!;
      const end = chapter.findIndex((b) => b.type === "heading" && b.text === "Detailed tables");
      const inText = chapter.slice(0, end < 0 ? undefined : end).flatMap((b) => (b.type === "table" ? [JSON.stringify(b.rows)] : []));
      expect(of([item(id)], true)[0].tables.map((t) => JSON.stringify(t.rows)), id).toEqual(inText);
    }
  });

  it("never says that a table is left out that is there", () => {
    const clash: string[] = [];
    for (const locale of ["ar", "en"] as const)
      for (const id of Object.keys(results)) {
        const [main] = of([item(id)], true, locale);
        const said = main.footnotes.find((f) => /: /.test(f) && /^(This file holds|في هذا الملف)/.test(f));
        const names = (said ?? "").replace(/^[^:]*: /, "").replace(/\.$/, "").split(/, |، /);
        for (const t of main.tables) if (names.includes(plainTitle(t)) || names.includes(plainTitle(t).split(": ")[0])) clash.push(`${locale} ${id}: ${plainTitle(t)}`);
      }
    expect(clash).toEqual([]);
    const note = (id: string) => of([item(id)], true)[0].footnotes.at(-2);
    expect(note("anova")).toBe("This file holds the main tables only. Not in it: Multiple Comparisons: Tukey HSD, Multiple Comparisons: Scheffé.");
    expect(note("mediation")).toBe("This file holds the main tables only. Not in it: The equations of the model, Coefficients.");
    expect(note("cfa")).toContain("HTMT: every pair of axes");
  });

  it("names in full what is left out beside a table of nearly the same name", () => {
    const whole = asHandedIn(buildReport(results.pls, "en"));
    const more = whole.more!.tables.find((t) => t.title.startsWith("Direct relationships: "))!;
    const main = onlyMain({ ...whole, more: { ...whole.more!, tables: [...whole.more!.tables, { ...more, title: "Direct relationships: bootstrap in full" }] } }, item("pls"));
    expect(main.tables.some((t) => t.title.startsWith("Direct relationships ("))).toBe(true);
    expect(main.footnotes.at(-2)).toContain("Direct relationships: from the row to the column, Direct relationships: bootstrap in full");
  });

  it("names the drawings that go with a table that is left out", () => {
    for (const id of Object.keys(results)) {
      const [whole] = of([item(id)], false);
      const [main] = of([item(id)], true);
      const gone = [...(whole.figures ?? []), ...(whole.more?.figures ?? [])].filter((f) => !f.again && !main.figures!.some((m) => figureWords(m, "en").title === figureWords(f, "en").title));
      for (const f of gone) expect(main.footnotes.at(-2), id).toMatch(new RegExp(`Drawings not in it: .*${figureWords(f, "en").title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    }
    expect(of([item("reliability")], true)[0].footnotes.at(-2)).toContain("Drawings not in it: ");
  });

  it("explains no star and no table that is not there", () => {
    changeLook({ stars: true });
    for (const id of ["paired", "studies_means"]) {
      const [main] = of([item(id)], true);
      const stars = main.tables.some((t) => t.rows.some((r) => r.some((c) => /\d\*{1,2}$/.test(c))));
      expect(main.footnotes.some((f) => f.startsWith("* p < .05")), id).toBe(stars);
    }
    takeLook(DEFAULT_LOOK);
    expect(of([item("association")], false)[0].footnotes.some((f) => f.startsWith("Adjusted residuals: "))).toBe(true);
    expect(of([item("association")], true)[0].footnotes.some((f) => f.startsWith("Adjusted residuals: "))).toBe(false);
  });

  it("keeps the numbers of the answers of several questions as numbers, in one table", () => {
    const one = results.descriptives;
    const counted = one.tables.find((t) => t.id === "frequencies")!;
    const two = { ...one, tables: [...one.tables, { ...counted, subject: { key: "V2", names: ["Another question"] } }] } as DataAnalysisResult;
    const [main] = of([item("two", two)], true);
    const table = main.tables.find((t) => t.numbers && t.rows[0].length === 4 && t.rows.some((r) => r[0] === "Another question"))!;
    table.rows.forEach((row, i) => {
      expect(table.numbers![i]).toHaveLength(3);
      expect(table.numbers![i][0]).toBeNull();
      expect(String(table.numbers![i][1])).toBe(row[2]);
      expect(table.numbers![i][2]!.toFixed(1)).toBe(row[3]);
    });
    expect(main.footnotes.at(-2)).toContain("Frequencies");
  });

  it("says that the tables of an opened output of SPSS are all there", () => {
    const table = { type: "table" as const, title: "A table", headers: ["", "N"], rows: [["x", "1"]] };
    expect(allHere({ ...asHandedIn(buildReport(results.anova, "en")), tables: [], footnotes: [], blocks: [table] }).footnotes[0]).toMatch(/^All the tables of this output are here/);
    expect(allHere({ ...asHandedIn(buildReport(results.anova, "en")), tables: [], footnotes: [], blocks: [] }).footnotes).toEqual([]);
  });

  it("says nothing of a table about single people that no file gets unasked", () => {
    const report = asHandedIn(buildReport(results.regression, "en"));
    const [main] = of([item("regression")], true);
    expect(main.tables.some((t) => t.people)).toBe(false);
    expect(main.footnotes.length).toBeGreaterThanOrEqual(report.footnotes.length);
  });

  it("numbers the tables that are there, without a gap", () => {
    const look = { ...DEFAULT_LOOK, style: "thesis" as const };
    const titles = reportsOf([item("regression"), item("correlations")], "en", look, 0, false, false, true).flatMap((r) => r.tables.map((t) => Number(/\((\d+)\)/.exec(t.title)?.[1])));
    expect(titles).toEqual(titles.map((_, i) => i + 1));
  });
});
