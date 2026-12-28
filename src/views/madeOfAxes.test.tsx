import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { ModelExplorer } from "../components/model/ModelExplorer";
import { I18nProvider } from "../i18n";
import type { Construct, DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, readSession, withoutConstruct, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { modelView } from "./modelView";
import { partsOf as partsOfSources } from "./references";
import { StructurePicker } from "./StructurePicker";
import sample from "./testData/sampleResults.json";

const NAMES = ["Speed", "Care", "Price", "Loyalty"];
const columns: DataColumn[] = NAMES.flatMap((a, i) => [1, 2, 3].map((n) => ({
  key: `V${i * 3 + n}`, name: `${a} ${n}`, description: null, kind: "numeric" as const, valid: 40, missing: 0, distinct: 5, strayText: [], categorical: false, labelled: false, suspectCodes: [],
  answers: [1, 2, 3, 4, 5].map((value) => ({ value, text: `${value}`, count: 8 })), origin: null,
})));
const data: DatasetSummary = { token: "t", sha256: "s", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [], columns };
const axis = (i: number): Construct => ({ name: NAMES[i], items: [1, 2, 3].map((n) => `V${i * 3 + n}`), formative: false });
const made = (...parts: number[]): Construct => ({ name: "Quality", items: [], formative: false, parts });
const model = (constructs: Construct[], paths: [number, number][] = [], kind: Choices["kind"] = "sem"): Choices => ({ ...NO_CHOICES, kind, constructs, paths });
const read = (choices: Choices) => readChoices(data, choices);

describe("an axis that is made of axes", () => {
  it("goes into the request without items, and a model without one is asked for as before", () => {
    const { request } = read(model([axis(0), axis(1), axis(2), made(0, 1, 2), axis(3)], [[3, 4]]));
    expect(request?.structure?.constructs[3]).toEqual({ name: "Quality", items: [], formative: false, parts: [0, 1, 2] });
    expect(request?.structure?.paths).toEqual([[3, 4]]);
    expect(JSON.stringify(read(model([axis(0), axis(1)], [[0, 1]])).request)).not.toContain("parts");
  });

  it("waits for two axes, and for a third where nothing else is in the model", () => {
    const three = [axis(0), axis(1), axis(2)];
    expect(read(model([...three, made()])).structure).toMatchObject({ unfinished: true, complete: false });
    expect(read(model([...three, made(1)])).request).toBeNull();
    expect(read(model([axis(0), axis(1), made(0, 1)])).structure).toMatchObject({ twoAlone: "Quality", unfinished: false, complete: false });
    // Another axis beside it is enough.
    expect(read(model([...three, made(0, 1)])).structure).toMatchObject({ twoAlone: "", complete: true });
  });

  it("takes no axis twice, and none that is made of axes itself", () => {
    const twice = read(model([axis(0), axis(1), axis(2), made(0, 1), { ...made(1, 2), name: "Other" }])).structure!;
    expect(twice.constructs.map((c) => c.parts)).toEqual([undefined, undefined, undefined, [0], [2]]);
    expect(twice.complete).toBe(false);
    expect(read(model([axis(0), axis(1), axis(2), made(0, 1, 2), { ...made(3, 4), name: "Other" }])).structure!.constructs[4].parts).toBeUndefined();
  });

  it("goes to PLS-SEM too, without what is not calculated in two stages", () => {
    const answers = [1, 2].map((value) => ({ value, text: `${value}`, count: 20 }));
    const school = { ...columns[0], key: "V99", name: "School", distinct: 2, categorical: true, answers };
    const ask = (constructs: Construct[], paths: [number, number][]) =>
      readChoices({ ...data, columns: [...columns, school] }, { ...model(constructs, paths, "pls"), modelGroup: "V99" });
    const whole = [{ ...axis(0), range: [1, 5] as [number, number] }, axis(1), axis(2), { ...made(0, 1, 2), formative: true }, axis(3)];
    const { request, structure } = ask(whole, [[3, 4]]);
    expect(request?.structure?.constructs[3]).toEqual({ name: "Quality", items: [], formative: true, parts: [0, 1, 2] });
    expect([request?.group ?? null, request?.structure?.constructs[0].range]).toEqual([null, undefined]);
    // The axes inside it need no arrow, but it does.
    expect(structure?.alone).toEqual([]);
    expect(ask(whole, []).structure?.alone).toEqual(["Quality", "Loyalty"]);
    // The same model without it keeps both choices.
    const plain = ask([whole[0], axis(3)], [[0, 1]]).request;
    expect([plain?.group, plain?.structure?.constructs[0].range]).toEqual(["V99", [1, 5]]);
  });

  it("is refused in words where the arrows are not looked at", () => {
    const fair = read(model([axis(0), axis(1), axis(2), made(0, 1, 2)], [], "fairness"));
    expect(fair.structure).toMatchObject({ elsewhere: ["Quality"], complete: false });
    expect(fair.request).toBeNull();
  });

  it("keeps its axes when another one is removed", () => {
    const { constructs, paths } = withoutConstruct({ constructs: [axis(3), axis(0), axis(1), axis(2), made(1, 2, 3)], paths: [[0, 4]] }, 0);
    expect([constructs[3].parts, paths]).toEqual([[0, 1, 2], []]);
    expect(withoutConstruct({ constructs, paths: [] }, 1).constructs[2].parts).toEqual([0, 1]);
  });

  it("is read again from saved work, and work with a place that does not exist is not", () => {
    const saved = (parts: unknown) => ({ v: 1, source: { type: "sample", locale: "en" }, fileName: "f.csv", savedAt: "2026-12-26T00:00:00Z", columns: [], choices: { ...model([axis(0), axis(1), { ...made(), parts: parts as number[] }]) } });
    expect(readSession(saved([0, 1]))?.choices.constructs[2].parts).toEqual([0, 1]);
    expect(readSession(saved([0, 7]))).toBeNull();
  });
});

let now: Choices;
const Page = ({ start }: { start: Choices }) => {
  const [choices, setChoices] = useState(start);
  now = choices;
  return (
    <I18nProvider initialLocale="en">
      <StructurePicker form={read(choices).structure!} choices={choices} change={(patch) => setChoices((c) => ({ ...c, ...patch }))} axes={[]} found={[]} />
    </I18nProvider>
  );
};
const CHOICE = /This axis is made of other axes/;

describe("the choice in the form", () => {
  const empty: Construct = { name: "Quality", items: [], formative: false };

  it("takes the axes instead of items, and moves the arrows to the axis that holds them", () => {
    render(<Page start={model([axis(0), axis(1), axis(2), axis(3), empty], [[0, 3]])} />);
    const [, , , , own] = screen.getAllByRole("group").filter((g) => g.matches("details"));
    fireEvent.click(within(own).getByLabelText(CHOICE));
    expect(within(own).queryByLabelText(/Speed 1/)).toBeNull();
    expect(screen.getByText(/needs at least two of them/)).toBeTruthy();
    for (const name of NAMES.slice(0, 3)) fireEvent.click(within(own).getByLabelText(name));
    expect([now.constructs[4].parts, now.paths]).toEqual([[0, 1, 2], []]);
    // Arrows can only be drawn between the axis that holds them and what is left.
    expect(screen.getAllByText(/^Leads to/).map((e) => e.textContent)).toEqual(["Leads to “Loyalty”:", "Leads to “Quality”:"]);
    expect(screen.getByText("These axes are inside another one, so the arrows go to that axis: Speed, Care, Price")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("group", { name: "Leads to “Loyalty”:" })).getByLabelText("Quality"));
    expect(now.paths).toEqual([[4, 3]]);
    // One thick arrow for the hypothesis, and three thin ones.
    expect([...document.querySelectorAll(".path-diagram path[marker-end]")].map((p) => p.getAttribute("stroke-width"))).toEqual(["2", "1.2", "1.2", "1.2"]);
  });

  it("asks PLS-SEM what the axes are to it, and turns the thin arrows round where they make it up", () => {
    render(<Page start={model([axis(0), axis(1), axis(3), made(0, 1)], [[3, 2]], "pls")} />);
    const [, , , own] = screen.getAllByRole("group").filter((g) => g.matches("details"));
    expect(within(own).getByText(/calculated in two stages/)).toBeTruthy();
    expect(screen.getByText(/the app does not compare two groups/)).toBeTruthy();
    expect(screen.queryByLabelText(/Lowest answer/)).toBeNull();
    const standing = () => [...document.querySelectorAll(".path-diagram path[stroke-width='1.2']")].map((p) => p.getAttribute("d"));
    const before = standing();
    fireEvent.click(within(own).getByLabelText(/These axes make it up/));
    expect(now.constructs[3]).toMatchObject({ parts: [0, 1], formative: true });
    expect(standing()).toHaveLength(2);
    expect(standing()).not.toEqual(before);
  });

  it("is not offered where groups are compared, nor before there are two other axes", () => {
    const { unmount } = render(<Page start={model([axis(0), axis(1), axis(2), empty], [], "fairness")} />);
    expect(screen.queryByLabelText(CHOICE)).toBeNull();
    unmount();
    render(<Page start={model([axis(0), empty])} />);
    expect(screen.queryByLabelText(CHOICE)).toBeNull();
  });

  it("says why it cannot run with two axes alone", () => {
    render(<Page start={model([axis(0), axis(1), made(0, 1)])} />);
    expect(screen.getByText(/With only two axes in “Quality” and nothing else/)).toBeTruthy();
    // Nothing is left to draw an arrow between.
    expect(screen.queryByText("What leads to what")).toBeNull();
  });
});

const word = (key: string) => ({ key, names: [] as string[] });
const named = (key: string, ...names: string[]) => ({ key, names });
type Rows = [{ key: string; names: string[] }, (number | null)[]][];
const table = (id: string, keys: string[], rows: Rows, subject: { key: string; names: string[] } | null = null) => ({ id, subject, columns: keys.map(word), rows: rows.map(([label, cells]) => ({ label, cells })) });

/** Quality is made of three axes and leads to Loyalty. The interval of the last of them holds zero. */
const result: DataAnalysisResult = {
  ...(sample.regression as unknown as DataAnalysisResult),
  analysis: "sem", outcome: null, group: null, printout: undefined,
  structure: { constructs: [0, 1, 2, 3].map((i) => ({ name: NAMES[i], items: [`${NAMES[i]} 1`], formative: false })).concat([{ name: "Quality", items: [], formative: false, parts: [0, 1, 2] } as never]), paths: [[4, 3]], errors: [] },
  tables: [
    table("sem_made", ["parts", "rho_c", "ave"], [[named("L5", "Quality"), [3, 0.62, 0.41]]]),
    table("sem_parts", ["b", "p", "beta", "boot_low", "boot_high"], [
      [named("L1", "Speed"), [1, null, 0.8, 0.7, 0.9]],
      [named("L2", "Care"), [0.9, 0.001, 0.7, 0.6, 0.8]],
      [named("L3", "Price"), [0.2, 0.04, 0.2, -0.1, 0.4]],
    ], named("L5", "Quality")),
    table("sem_r2", ["r2"], [[named("L4", "Loyalty"), [0.25]]]),
    table("sem_paths", ["b", "p", "beta", "boot_low", "boot_high"], [[named("L5|L4", "Quality", "Loyalty"), [0.4, 0.001, 0.5, 0.3, 0.7]]]),
  ],
  notes: [{ code: "parts_not_tested", detail: word("") }],
};

describe("its result", () => {
  it("is told in words, with what is weak and what the data cannot show", () => {
    const text = buildReport(result, "en").paragraphs.join("\n");
    expect(text).toContain("“Quality” is what its axes have in common. The loading of each axis on it: “Speed” 0.800, “Care” 0.700, “Price” 0.200.");
    expect(text).toContain("The axes of “Quality” have little in common: composite reliability 0.620 and AVE 0.410");
    expect(text).toContain("There is not enough evidence that these axes belong to “Quality”: “Price”.");
    expect(text).toContain("The data cannot tell whether an axis that is made of axes is really there");
    expect(buildReport(result, "ar").paragraphs.join("\n")).toContain("محاور «Quality» لا تشترك في الكثير");
  });

  it("stands in both drawings: its axes in the place of items, and thin arrows after those of the hypotheses", () => {
    const figures = buildReport(result, "en").figures!;
    const measured = figures.find((f) => f.type === "measurement")!;
    expect(measured.type === "measurement" && measured.constructs[4]).toEqual({ name: "Quality", axes: true, items: [{ name: "Speed", text: "0.800" }, { name: "Care", text: "0.700" }, { name: "Price", text: "0.200" }] });
    const drawn = figures.find((f) => f.type === "structure")!;
    expect(drawn.type === "structure" && drawn.paths).toEqual([
      { from: 4, to: 3, text: "0.500", clear: true },
      { from: 4, to: 0, text: "0.800", clear: true, part: true },
      { from: 4, to: 1, text: "0.700", clear: true, part: true },
      { from: 4, to: 2, text: "0.200", clear: false, part: true },
    ]);
    expect(drawn.caption).toContain("A thin arrow");
  });

  it("can be looked into: the axis shows its axes, and each of them the axis that holds it", () => {
    const view = modelView(result, buildReport(result, "en"))!;
    expect(view.axes[4]).toMatchObject({ ofAxes: true, items: [{ name: "Speed", loading: { value: 0.8 } }, { name: "Care" }, { name: "Price" }] });
    expect(view.arrows.map((a) => [a.from, a.to, a.part ?? false])).toEqual([[4, 3, false], [4, 0, true], [4, 1, true], [4, 2, true]]);
    render(
      <I18nProvider initialLocale="en">
        <ModelExplorer view={view} name="m" />
      </I18nProvider>,
    );
    // However strong they are, the arrows to its axes are thinner than that of the hypothesis, and the key says why.
    const widths = [...document.querySelectorAll(".xp-line path:not(.xp-reach)")].map((p) => Number(p.getAttribute("stroke-width")));
    expect(widths[0]).toBeGreaterThan(3);
    expect(widths.slice(1)).toEqual([1.2, 1.2, 1.2]);
    expect(screen.getByText("An axis and one that it is made of. This is no hypothesis.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Speed" }));
    expect(screen.getByText("The axis that it is in")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Quality, R²|^Quality$/ }));
    expect(screen.getByText("Its axes and their loadings")).toBeTruthy();
  });
});

/** The same in PLS-SEM, where Quality is what its axes share or what they make up. */
const inStages = (formative: boolean): DataAnalysisResult => ({
  ...result,
  analysis: "pls",
  structure: { ...result.structure!, constructs: result.structure!.constructs.map((c) => (c.parts ? { ...c, formative } : c)) },
  tables: [
    table("pls_quality", ["items", "rho_c", "ave"], [[named("L1", "Speed"), [3, 0.8, 0.6]], ...(formative ? [] : [[named("L5", "Quality"), [3, 0.62, 0.41]] as Rows[number]])]),
    table(formative ? "pls_weights" : "pls_loadings", [formative ? "weight_b" : "loading", "p", "boot_low", "boot_high"], [
      [named("L1", "Speed"), [0.8, 0.001, 0.7, 0.9]],
      [named("L2", "Care"), [0.7, 0.001, 0.6, 0.8]],
      [named("L3", "Price"), [0.2, 0.2, -0.1, 0.4]],
    ], named("L5", "Quality")),
    table("pls_paths", ["b", "p", "boot_low", "boot_high"], [[named("L5|L4", "Quality", "Loyalty"), [0.5, 0.001, 0.3, 0.7]]]),
  ],
  notes: [{ code: "boot_samples", detail: word("5000") }, { code: "boot_seed", detail: word("7") }],
});

describe("its result in PLS-SEM", () => {
  it("says what the axes share, how it was calculated and what was left out", () => {
    const report = buildReport(inStages(false), "en");
    const text = report.paragraphs.join("\n");
    expect(text).toContain("“Quality” is what its axes have in common. The loading of each axis on it: “Speed” 0.800, “Care” 0.700, “Price” 0.200.");
    // The list of all axes holds its reliability, so it is not said twice.
    expect(text.match(/omposite reliability/g)).toHaveLength(1);
    expect(report.footnotes.join("\n")).toMatch(/two stages \(disjoint two-stage approach, Sarstedt and others, 2019\)[^]*Not calculated for a model with such an axis/);
    expect(buildReport({ ...inStages(false), structure: { ...result.structure!, constructs: result.structure!.constructs.slice(0, 4), paths: [] } }, "en").footnotes.join()).not.toContain("two stages");
    expect(partsOfSources(inStages(false)).flatMap((p) => p.sources)).toContain("sarstedtHigher");
  });

  it("gives weights and arrows towards the axis where its axes make it up", () => {
    const report = buildReport(inStages(true), "en");
    expect(report.paragraphs.join("\n")).toContain("“Quality” is made up by its axes. The weight of each, which is what it adds beside the others: “Speed” 0.800");
    expect(report.paragraphs.join("\n")).toContain("not enough evidence that these axes add something of their own to “Quality”: “Price”.");
    expect(report.footnotes.join("\n")).toContain("Made up of other axes (formative), so reliability does not apply: Quality.");
    const drawn = report.figures!.find((f) => f.type === "structure")!;
    expect(drawn.type === "structure" && drawn.paths[3]).toEqual({ from: 2, to: 4, text: "0.200", clear: false, part: true });
    const view = modelView(inStages(true), report)!;
    expect(view.arrows.slice(1).map((a) => [a.from, a.to, a.estimate.value])).toEqual([[0, 4, 0.8], [1, 4, 0.7], [2, 4, 0.2]]);
    render(
      <I18nProvider initialLocale="en">
        <ModelExplorer view={view} name="m" />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Speed" }));
    expect(screen.getByText("The axis that it is in")).toBeTruthy();
    expect(screen.queryByText("What it leads to")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Quality" }));
    expect(screen.queryByText("The axis that it is in")).toBeNull();
    expect(screen.getByText("Its axes and their weights")).toBeTruthy();
  });
});
