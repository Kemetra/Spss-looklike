import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReportFigures } from "../components/ReportFigures";
import { I18nProvider } from "../i18n";
import type { DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { resultForAi } from "../ai";
import { buildReport } from "./analysisReport";
import { DotsOnScreen, groupDots } from "./groupDots";
import { questionOf } from "./outputs";
import { sameNumbers } from "./repeat";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const old = results.welch;

/** The same result as R writes it now: the people of each group by their value, 3 at one value and 1 at another. */
const withDots = (r: DataAnalysisResult): DataAnalysisResult => {
  const stats = r.tables.find((t) => t.id === "group_stats")!;
  const col = (key: string) => ({ key, names: [] });
  const dots = stats.rows
    .filter((g) => g.label.key !== "total")
    .map((g): ResultTable => ({ id: "group_dots", subject: g.label, columns: [col("value"), col("people")], rows: [[2.125, 3], [4.375, 1]].map((cells, i) => ({ label: col(String(i + 1)), cells })) }));
  return { ...r, tables: [...r.tables, ...dots] };
};
const now = withDots(old);
const groups = old.tables.find((t) => t.id === "group_stats")!.rows.filter((r) => r.label.key !== "total").length;

describe("one dot for each person", () => {
  it("belongs to a group of the comparison, and an older result has none", () => {
    expect(groupDots(now)).toHaveLength(groups);
    expect(groupDots(now)![0]).toEqual([{ value: 2.125, people: 3 }, { value: 4.375, people: 1 }]);
    expect(groupDots(old)).toBeNull();
    expect(groupDots(results.correlation ?? { ...now, analysis: "correlation" })).toBeNull();
  });

  it("is in no table, text or drawing of the report, and asks no other question", () => {
    for (const locale of ["ar", "en"] as const) {
      const report = buildReport(now, locale);
      expect(report).toEqual(buildReport(old, locale));
      expect(JSON.stringify(resultForAi(report, ""))).not.toContain("2.125");
    }
    expect(sameNumbers(old, now)).toBe(true);
    expect(questionOf(now)).toBe(questionOf(old));
  });

  it("stands above the interval of its group on the screen only", () => {
    const figures = buildReport(now, "en").figures!;
    const drawn = (dots: ReturnType<typeof groupDots>, tools = true) =>
      render(
        <I18nProvider>
          <DotsOnScreen.Provider value={dots}>
            <ReportFigures figures={figures} tools={tools} />
          </DotsOnScreen.Provider>
        </I18nProvider>,
      ).container;
    const screen = drawn(groupDots(now));
    expect(screen.querySelectorAll(".forest-dots")).toHaveLength(groups);
    expect(screen.querySelectorAll(".forest-dots circle")).toHaveLength(4 * groups);
    expect(drawn(groupDots(old)).querySelector(".forest-dots")).toBeNull();
    // Dots of one more group than the drawing has cannot be told apart, so they stay away.
    expect(drawn([...groupDots(now)!, []]).querySelector(".forest-dots")).toBeNull();
  });
});
