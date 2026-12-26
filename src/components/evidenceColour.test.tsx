import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import { ForestFigure } from "./ForestFigure";
import { ReportFigures } from "./ReportFigures";

describe("what was measured", () => {
  it("has the evidence colour: the estimate and its interval, full where the difference is clear and open where it is not", () => {
    const { container } = render(
      <I18nProvider initialLocale="en">
        <ForestFigure figure={{ type: "forest", caption: "c", x: "Difference", none: 0, rows: [
          { name: "A - B", value: 0.4, low: 0.1, high: 0.7, text: "A - B: 0.4", clear: true },
          { name: "A - C", value: 0.1, low: -0.2, high: 0.4, text: "A - C: 0.1", clear: false },
        ] }} />
      </I18nProvider>,
    );
    const marks = [...container.querySelectorAll('circle[stroke="var(--mark)"]')];
    expect(marks.map((c) => c.getAttribute("fill"))).toEqual(["var(--mark)", "var(--surface-paper)"]);
    expect(container.querySelectorAll('path[stroke="var(--mark)"]')).toHaveLength(2);
    expect(container.innerHTML).not.toContain("var(--accent)");
  });

  it("has it in the bars that show a share too, and the answers that are not counted stay grey", () => {
    const { container } = render(
      <I18nProvider initialLocale="en">
        <ReportFigures tools={false} figures={[{ type: "shares", caption: "c", bars: [
          { name: "Yes", percent: 60, text: "60%", other: false },
          { name: "Neither", percent: 40, text: "40%", other: true },
        ] }]} />
      </I18nProvider>,
    );
    const fills = [...container.querySelectorAll('rect[height="22"]:not([fill="var(--surface-subtle)"])')].map((r) => r.getAttribute("fill"));
    expect(fills).toEqual(["var(--mark)", "var(--border-strong)"]);
  });
});
