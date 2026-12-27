import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { I18nProvider, type Locale } from "../i18n";
import type { DataAnalysisResult, DesignRecord } from "../types/dataAnalysis";
import type { AnalysisItem } from "../views/outputs";
import sample from "../views/testData/sampleResults.json";
import { NumberRoad } from "./NumberRoad";

const { welch } = sample as unknown as Record<string, DataAnalysisResult>;
const road = (design: DesignRecord | undefined, locale: Locale) => {
  const item = { id: "t", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: { ...welch, preparation: { ...welch.preparation, design } } } as AnalysisItem;
  const { unmount } = render(
    <I18nProvider initialLocale={locale}>
      <NumberRoad number="0.4" place={{ itemId: "t", table: "Group Statistics", row: "1", column: "Mean", at: [0, 0] }} about={null} item={item} onTable={vi.fn()} onCode={vi.fn()} />
    </I18nProvider>,
  );
  const text = screen.getAllByRole("listitem")[0].textContent!.replace(/[\u2066-\u2069\u200e\u200f]/g, "");
  unmount();
  return text;
};

it("says on the road of a number how the answers were collected, once the person has said it", () => {
  const pairs: DesignRecord = { rows: "pairs", unit: "Branch", units: 60, shared: 120 };
  expect(road(pairs, "en")).toContain("The answers were collected in pairs, by “Branch” (60 in all)");
  expect(road(pairs, "ar")).toContain("جُمعت الإجابات في أزواج، حسب «Branch»");
  expect(road(undefined, "en")).not.toMatch(/collected/);
});
