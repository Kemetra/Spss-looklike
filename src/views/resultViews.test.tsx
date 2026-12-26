import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ModelExplorer } from "../components/model/ModelExplorer";
import { withDpi } from "../components/pictureFile";
import { I18nProvider } from "../i18n";
import type { AnalysisReport, DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { findingsOf } from "./findings";
import { modelView } from "./modelView";
import { keyNumbers, partsOfReport } from "./presentation";
import { newChoice, publication, tableKey, tablesIn } from "./publication";
import sample from "./testData/sampleResults.json";

const RESULTS = Object.entries(sample as unknown as Record<string, DataAnalysisResult>);
const LOCALES = ["ar", "en"] as const;
const tablesOf = (r: AnalysisReport) => [...r.tables, ...(r.more?.tables ?? [])];

describe.each(RESULTS)("the four views of %s", (_, result) => {
  it.each(LOCALES)("show the same numbers as the tables (%s)", (locale) => {
    const report = buildReport(result, locale);
    const cells = new Set(tablesOf(report).flatMap((t) => t.rows.flat()));
    // A kind without numbers of its own shows what its tests say, in the words that the chapter uses.
    const said = [String(result.rowsUsed), ...findingsOf(result, locale).map((f) => f.stat)];
    for (const k of keyNumbers(result, report)) expect(cells.has(k.value) || said.includes(k.value), `${k.name}: ${k.value}`).toBe(true);
    // Each table stands in the details once.
    const placed = partsOfReport(report).flatMap((p) => p.cards.flatMap((c) => c.tables));
    expect(placed).toHaveLength(tablesOf(report).length);
    expect(new Set(placed)).toEqual(new Set(tablesOf(report)));
  });

  it("go into a file without a change to a number, and with what the reader has to know", () => {
    const report = buildReport(result, "en");
    for (const preset of ["publication", "review", "evidence"] as const) {
      const page = publication(report, newChoice(preset));
      expect(page.tables.map((t) => [t.rows, t.numbers, t.marks])).toEqual(tablesIn(report, preset).map((t) => [t.rows, t.numbers, t.marks]));
      expect(page.paragraphs).toEqual(report.paragraphs);
      const bare = publication(report, { ...newChoice(preset), sentences: false, drawings: false, notes: false });
      expect(bare.paragraphs).toEqual(report.cautions ?? []);
    }
  });
});

describe("the page as it is handed in", () => {
  it("leaves a column out with its numbers and its marks", () => {
    const report = buildReport(sample.regression as unknown as DataAnalysisResult, "en");
    const at = report.tables.findIndex((t) => (t.numbers?.[0]?.length ?? 0) > 2);
    const [was, key] = [report.tables[at], tableKey(report.tables[at], at)];
    const now = publication(report, { ...newChoice("publication"), hidden: { [key]: [0] }, titles: { [key]: "My title" } }).tables[at];
    expect(now.title).toBe("My title");
    expect(now.headers).toEqual([was.headers[0], ...was.headers.slice(2)]);
    expect(now.rows).toEqual(was.rows.map((r) => [r[0], ...r.slice(2)]));
    expect(now.numbers).toEqual(was.numbers?.map((r) => r.slice(1)));
  });

  it("holds the answers of people only after they were allowed", () => {
    const report = buildReport(sample.pls as unknown as DataAnalysisResult, "en", true);
    const answers = { ...report, printout: { title: "", figures: [], notes: [], ...report.printout, tables: [{ ...report.tables[0], onePerRow: true }, { ...report.tables[0], onePerRow: false }] } } as unknown as AnalysisReport;
    const inFile = (part: object) => publication(answers, { ...newChoice("evidence"), ...part }).printout?.tables.map((t) => t.onePerRow);
    expect(inFile({})).toEqual([false]);
    expect(inFile({ people: true })).toEqual([true, false]);
    expect(publication(answers, { ...newChoice("review"), people: true }).printout).toBeUndefined();
  });
});

describe.each(["pls", "sem", "cfa"] as const)("the model of %s", (name) => {
  const result = sample[name] as unknown as DataAnalysisResult;

  it.each(LOCALES)("takes every number from the tables, letter for letter (%s)", (locale) => {
    const report = buildReport(result, locale);
    const view = modelView(result, report)!;
    const cells = new Set(report.tables.flatMap((t) => t.rows.flat()));
    const shown = [
      ...view.arrows.flatMap((a) => [a.estimate.text, a.estimate.low?.text, a.estimate.high?.text, a.p, a.t, ...a.facts.map((f) => f.value)]),
      ...view.axes.flatMap((a) => [a.r2, ...a.facts.map((f) => f.value), ...a.items.map((x) => x.loading.text)]),
      ...view.routes.map((r) => r.estimate.text),
      ...view.fit.map((f) => f.value),
    ].filter((x): x is string => Boolean(x));
    expect(shown.length).toBeGreaterThan(10);
    for (const text of shown) expect(cells.has(text), text).toBe(true);
    expect(view.axes.map((a) => a.items.length)).toEqual(result.structure!.constructs.map((c) => c.items.length));
    expect(view.arrows.map((a) => [a.from, a.to])).toEqual(result.structure!.paths);
  });
});

describe("the drawing to look into", () => {
  const open = (locale: "ar" | "en", name: "pls" | "sem" = "pls") => {
    const result = sample[name] as unknown as DataAnalysisResult;
    const view = modelView(result, buildReport(result, locale))!;
    render(
      <I18nProvider initialLocale={locale}>
        <ModelExplorer view={view} name="A model" />
      </I18nProvider>,
    );
    return view;
  };

  it("shows the numbers of an arrow that is pressed, also from the keyboard", () => {
    const view = open("en");
    const panel = screen.getByRole("complementary", { name: "Numbers of what is chosen" });
    const [a] = view.arrows;
    const arrow = screen.getByRole("button", { name: new RegExp(`^${view.axes[a.from].name} to ${view.axes[a.to].name}`) });
    expect(within(panel).queryByText(a.estimate.text)).toBeNull();
    fireEvent.keyDown(arrow, { key: "Enter" });
    expect(arrow).toHaveAttribute("aria-pressed", "true");
    expect(within(panel).getByText(a.estimate.text)).toBeInTheDocument();
    expect(panel).toHaveTextContent(`95% CI [${a.estimate.low?.text}, ${a.estimate.high?.text}]`);
    fireEvent.click(within(panel).getByRole("button", { name: "Back to the whole model" }));
    expect(panel).toHaveTextContent("Press an axis or an arrow");
  });

  it("does not call a wide interval proof that there is nothing", () => {
    const view = open("en");
    const i = view.arrows.findIndex((a) => !a.clear);
    expect(i).toBeGreaterThanOrEqual(0);
    const { from, to } = view.arrows[i];
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${view.axes[from].name} to ${view.axes[to].name}`) }));
    expect(screen.getByRole("complementary")).toHaveTextContent("This does not prove that there is none.");
  });

  it("shows the items in the view of the measurement", () => {
    const view = open("ar", "sem");
    fireEvent.click(screen.getByRole("radio", { name: "القياس" }));
    for (const x of view.axes[0].items) expect(x.loading.text && screen.getByText(x.loading.text, { selector: "svg text" })).toBeInTheDocument();
  });
});

it("writes the size on paper into a PNG file", () => {
  // The signature, the first part of a picture of 1 by 1, and the end.
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
  const out = withDpi(png, 300);
  const view = new DataView(out.buffer);
  expect(out.length).toBe(png.length + 21);
  expect(String.fromCharCode(...out.slice(37, 41))).toBe("pHYs");
  expect(view.getUint32(41)).toBe(11811);
  expect(out.slice(-12)).toEqual(png.slice(-12));
});
