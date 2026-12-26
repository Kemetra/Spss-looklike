import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { ReportFigure } from "../types/dataAnalysis";
import { unitsIn } from "./drawingRoom";
import { ReportFigures } from "./ReportFigures";
import { StructureDiagram } from "./StructureDiagram";

const { svgFile } = vi.hoisted(() => ({ svgFile: vi.fn(async (svg: SVGSVGElement) => svg.getAttribute("viewBox")!) }));
vi.mock("./pictureFile", async (real) => ({ ...(await real<typeof import("./pictureFile")>()), svgFile, keepPicture: async () => "a.svg" }));

const figures: ReportFigure[] = [
  {
    type: "forest",
    title: "The average in each group",
    caption: "Averages",
    x: "Satisfaction",
    none: null,
    rows: [
      { name: "Female", value: 3.2, low: 3, high: 3.5, text: "3.200 [3.000, 3.500]", clear: true },
      { name: "Male", value: 3.8, low: 3.6, high: 4, text: "3.800 [3.600, 4.000]", clear: true },
    ],
  } as ReportFigure,
];
const wide = () => Number(document.querySelector("svg.line-figure")!.getAttribute("viewBox")!.split(" ")[2]);

let tell: (w: number) => void;
const place = (w: number) => {
  vi.stubGlobal("ResizeObserver", class {
    constructor(call: (e: unknown[]) => void) {
      tell = (now) => call([{ contentRect: { width: now, height: 300 } }]);
    }
    observe() {}
    disconnect() {}
  });
  render(<I18nProvider initialLocale="en"><ReportFigures figures={figures} /></I18nProvider>);
  act(() => tell(w));
};

describe("a drawing in the place that it has", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is drawn narrower in a narrow place, with every name and number whole", () => {
    place(470);
    expect(wide()).toBe(460);
    for (const words of ["Female", "Male", "3.200 [3.000, 3.500]"]) expect(within(document.querySelector("svg.line-figure")!).getAllByText(words).length).toBeGreaterThan(0);
    act(() => tell(1100));
    expect(wide()).toBe(720);
  });

  it("never gets narrower than its names, numbers and scale need", () => {
    place(120);
    expect(wide()).toBeGreaterThan(300);
  });

  it("is saved as it is on paper, and stays as it was on the screen", async () => {
    place(470);
    fireEvent.click(screen.getByLabelText(/^Save the drawing/, { selector: "summary" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /SVG/ })));
    expect(svgFile.mock.results.length).toBe(1);
    expect(await svgFile.mock.results[0].value).toMatch(/^0 0 720 /);
    expect(wide()).toBe(460);
  });

  it("counts the place in letters of the chosen size", () => {
    expect(unitsIn(660, 1)).toBe(660);
    expect(unitsIn(660, 1.5)).toBe(440);
  });
});

it("writes a long name of an axis in smaller letters before it cuts it", () => {
  const names = ["Trust", "Demand forecasting accuracy"];
  render(<I18nProvider initialLocale="en"><StructureDiagram label="Model" constructs={names.map((name) => ({ name, note: "R² = 0.433" }))} paths={[{ from: 0, to: 1, text: "0.366", clear: true }]} /></I18nProvider>);
  const lines = [...document.querySelectorAll(".path-construct text:not(.path-note)")].map((x) => [...x.querySelectorAll("tspan")].map((l) => l.textContent).join(" "));
  expect(lines).toEqual(names);
});
