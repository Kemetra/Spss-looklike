import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import { MeasurementDiagram, columnsOf } from "./MeasurementDiagram";

const model = (axes: number, items = 4) => Array.from({ length: axes }, (_, i) => ({ name: `Axis ${i + 1}`, items: Array.from({ length: items }, (_, j) => ({ name: `Item ${i + 1}.${j + 1}`, text: "0.800" })) }));
const drawn = (props: Partial<React.ComponentProps<typeof MeasurementDiagram>>, locale: "ar" | "en" = "en") => {
  const { container, unmount } = render(
    <I18nProvider initialLocale={locale}>
      <MeasurementDiagram constructs={model(12)} joined={[]} label="x" {...props} />
    </I18nProvider>,
  );
  const [, , width, height] = container.querySelector("svg")!.getAttribute("viewBox")!.split(" ").map(Number);
  const boxes = [...container.querySelectorAll("rect")].map((r) => ["x", "y", "width", "height"].map((a) => Number(r.getAttribute(a))));
  unmount();
  return { width, height, boxes, scale: Math.min(460 / width, 640 / height) };
};

it("draws twelve axes in two columns on a page, with larger letters and nothing on anything else", () => {
  for (const locale of ["en", "ar"] as const) {
    const page = drawn({ onPage: true }, locale);
    expect(page.scale).toBeGreaterThan(1.3 * drawn({}, locale).scale);
    expect(page.boxes).toHaveLength(12 * 5);
    page.boxes.forEach(([x, y, w, h], i) => {
      expect(x >= 0 && y >= 0 && x + w <= page.width && y + h <= page.height).toBe(true);
      page.boxes.slice(i + 1).forEach(([u, v, a, b]) => expect(x + w <= u || u + a <= x || y + h <= v || v + b <= y).toBe(true));
    });
    // The first axis stands where the language starts.
    expect(page.boxes[4][0] < page.width / 2).toBe(locale === "en");
  }
});

it("keeps one column where that is as large, and where curves join the axes", () => {
  expect(drawn({ onPage: true, constructs: model(3) })).toEqual(drawn({ constructs: model(3) }));
  const joined = [{ from: 0, to: 11, text: "0.300", clear: true }];
  expect(drawn({ onPage: true, joined })).toEqual(drawn({ joined }));
  expect(columnsOf([100], 500, true)).toEqual([[0]]);
  expect(columnsOf([900, 900, 100], 500, true)).toEqual([[0], [1, 2]]);
});
