import { describe, expect, it } from "vitest";
import type { AnalysisReport, DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { reportsOf } from "./outputExport";
import { asHandedIn, newChoice, publication } from "./publication";
import { columnsNamed } from "./resultNames";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON } from "./thesisVoice";
import { getLook } from "../look";

const results = Object.entries(sample as unknown as Record<string, DataAnalysisResult>);
const wordsOf = (r: AnalysisReport) => [r.title, ...r.paragraphs, ...r.footnotes, ...r.tables.map((t) => t.title), ...(r.more?.notes ?? []), ...(r.printout?.notes ?? [])];
const cells = (r: AnalysisReport) => JSON.stringify([...r.tables, ...(r.more?.tables ?? []), ...(r.printout?.tables ?? [])].map((t) => [t.headers, t.rows, t.numbers]));

describe("a file that is handed in", () => {
  it("never talks to the researcher, in the preview, in one file or in a file of the whole list", () => {
    for (const locale of ["ar", "en"] as const) {
      for (const [name, result] of results) {
        const page = publication(asHandedIn(buildReport(result, locale, true)), newChoice("evidence"));
        const [listed] = reportsOf([{ kind: "analysis", id: "1", title: null, addedAt: "", aiDraft: null, made: null, result }], locale, getLook(), 0, true);
        for (const text of [...wordsOf(page), ...wordsOf(listed)]) {
          expect(text, `${name}, ${locale}`).not.toMatch(TO_THE_PERSON);
          expect(text.trim(), `${name}, ${locale}`).not.toBe("");
        }
      }
    }
  });

  it("holds every number and every heading of the page", () => {
    for (const [name, result] of results) {
      const page = buildReport(result, "ar", true);
      expect(cells(asHandedIn(page)), name).toBe(cells(page));
      // An English name inside an Arabic title still stands there, so that it can have a line of its own.
      for (const t of asHandedIn(page).tables) if (t.term) expect(t.title, name).toContain(`(${t.term})`);
    }
  });

  it("keeps the names of the columns as the person wrote them", () => {
    const report = { ...buildReport(results[0][1], "ar"), title: "العلاقة بين الأعمدة: العمود الأول، العامل الثاني" };
    expect(asHandedIn(report).title).toBe("العلاقة بين المتغيرات: العمود الأول، العامل الثاني");
  });
});

describe("the title of a result without a result column", () => {
  const of = (id: string, locale: "ar" | "en" = "en") => buildReport(results.find(([n]) => n === id)![1], locale).title;
  it("names its columns, or the first of many", () => {
    expect(of("correlation")).toBe("Relationship between columns: Mean ease, Mean satisfaction");
    expect(of("shape")).toBe("Means and percentages: Mean ease, Mean interaction and 2 more");
    expect(of("shape", "ar")).toBe("المتوسطات والنسب: Mean ease، Mean interaction و2 غيرها");
    expect(of("known_mean")).toContain("Mean ease");
  });

  it("stays short where the names are long", () => {
    for (const [name, result] of results) expect(columnsNamed(result, "en").length, name).toBeLessThan(110);
  });
});
