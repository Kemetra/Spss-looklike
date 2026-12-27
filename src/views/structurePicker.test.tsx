import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, readChoices, type Choices } from "./analysisChoices";
import { suggestAxes } from "./questionnaire";
import { StructurePicker } from "./StructurePicker";

const AXES = ["Support", "Trust", "Ease", "Quality", "Loyalty", "Fairness"];
const columns: DataColumn[] = AXES.flatMap((a, i) => [1, 2, 3].map((n) => ({
  key: `V${i * 3 + n}`, name: `${a} ${n}`, description: null, kind: "numeric" as const, valid: 40, missing: 0, distinct: 5, strayText: [], categorical: false, labelled: false, suspectCodes: [],
  answers: [1, 2, 3, 4, 5].map((value) => ({ value, text: `${value}`, count: 8 })), origin: null,
})));
const data: DatasetSummary = { token: "t", sha256: "s", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [], columns };

let now: Choices;
/** Another model from outside, as an opened thesis brings it. */
let put: (patch: Partial<Choices>) => void;
const Page = ({ start = {}, locale = "en" }: { start?: Partial<Choices>; locale?: "ar" | "en" }) => {
  const [choices, setChoices] = useState<Choices>({ ...NO_CHOICES, kind: "pls", ...start });
  now = choices;
  put = (patch) => setChoices((c) => ({ ...c, ...patch }));
  const found = suggestAxes(data, NO_PREPARATION).map(({ name, items }) => ({ name, items, range: null }));
  return (
    <I18nProvider initialLocale={locale}>
      <StructurePicker form={readChoices(data, choices).structure!} choices={choices} change={(patch) => setChoices((c) => ({ ...c, ...patch }))} axes={[]} found={found} />
    </I18nProvider>
  );
};

describe("building a model of many axes", () => {
  it("makes the axes that the names of the columns show, once", () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Make the axes from the column names (6)" }));
    expect(now.constructs.map((c) => c.name)).toEqual(AXES);
    expect(now.constructs[1].items).toEqual(["V4", "V5", "V6"]);
    expect(screen.queryByRole("button", { name: /from the column names/ })).toBeNull();
  });

  it("offers no axis whose items are in the model already", () => {
    render(<Page start={{ constructs: [{ name: "Mine", items: ["V1"], formative: false }] }} />);
    expect(screen.getByRole("button", { name: "Make the axes from the column names (5)" })).toBeTruthy();
    expect(screen.getByText(/suggest these axes: Trust, Ease/)).toBeTruthy();
  });

  it("folds what leads to each axis into a line that says what is chosen", () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: /from the column names/ }));
    const line = screen.getByText("Leads to “Ease”:").closest("details")!;
    expect(line.open).toBe(false);
    expect(within(line).getByText("nothing yet")).toBeTruthy();
    fireEvent.click(within(line).getByLabelText("Support"));
    fireEvent.click(within(line).getByLabelText("Trust"));
    expect(now.paths).toEqual([[0, 2], [1, 2]]);
    expect(within(line).getByText("Support, Trust")).toBeTruthy();
  });
});

describe("the model on its drawing", () => {
  const model = (paths: Choices["paths"], names = AXES.slice(0, 4)): Partial<Choices> => ({ constructs: names.map((name, i) => ({ name, items: [`V${i * 3 + 1}`, `V${i * 3 + 2}`], formative: false })), paths });
  const axis = (name: string) => screen.getByRole("button", { name: `Axis “${name}”` });
  const arrow = (from: string, to: string) => screen.queryByRole("button", { name: `Arrow from “${from}” to “${to}”` });
  const button = (name: string) => screen.getByRole("button", { name });

  it("draws an arrow with the mouse, and the lists show it", () => {
    render(<Page start={model([])} />);
    fireEvent.click(axis("Support"));
    fireEvent.click(button("Arrow to..."));
    expect(screen.getByText("Now choose the axis that “Support” leads to.")).toBeTruthy();
    fireEvent.click(axis("Trust"));
    expect(now.paths).toEqual([[0, 1]]);
    expect(arrow("Support", "Trust")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Leads to “Trust”:" })).getByLabelText<HTMLInputElement>("Support").checked).toBe(true);
    // And the other way round: an arrow of the lists is on the drawing.
    fireEvent.click(within(screen.getByRole("group", { name: "Leads to “Ease”:" })).getByLabelText("Trust"));
    expect(arrow("Trust", "Ease")).toBeTruthy();
  });

  it("does all of it with the keyboard, which stays where the work is", () => {
    render(<Page start={model([[0, 1]])} />);
    const key = (name: string) => fireEvent.keyDown(document.activeElement!, { key: name });
    axis("Trust").focus();
    key("Enter");
    expect(document.activeElement).toBe(button("Arrow to..."));
    fireEvent.click(document.activeElement!);
    expect(document.activeElement).toBe(axis("Trust"));
    // From the drawing to the rows under it, where the axes without an arrow stand.
    key("ArrowDown");
    const target = document.activeElement!.getAttribute("aria-label")!;
    expect(target).toMatch(/“(Ease|Quality)”/);
    key("Enter");
    expect(now.paths).toHaveLength(2);
    expect(document.activeElement).toHaveAttribute("aria-label", target);
    arrow("Support", "Trust")!.focus();
    key("Enter");
    expect(document.activeElement).toBe(button("Turn it"));
    fireEvent.click(document.activeElement!);
    expect(now.paths[0]).toEqual([1, 0]);
    expect(document.activeElement).toBe(arrow("Trust", "Support"));
    key("Delete");
    expect(now.paths).toHaveLength(1);
    expect(document.activeElement).toBe(axis("Trust"));
    fireEvent.keyDown(document.activeElement!, { key: "z", code: "KeyZ", ctrlKey: true });
    expect(now.paths[0]).toEqual([1, 0]);
  });

  it("says at once why an arrow cannot be drawn, and changes nothing", () => {
    render(<Page start={model([[0, 1], [1, 2]])} />);
    const draw = (from: string, to: string) => {
      fireEvent.click(axis(from));
      fireEvent.click(button("Arrow to..."));
      fireEvent.click(axis(to));
    };
    draw("Ease", "Support");
    expect(screen.getByText("This arrow would close a circle, which this method cannot calculate: Support → Trust → Ease → Support.")).toBeTruthy();
    draw("Trust", "Trust");
    expect(screen.getByText("An axis cannot lead to itself. Choose another one.")).toBeTruthy();
    draw("Support", "Trust");
    expect(screen.getByText("“Support” leads to “Trust” already.")).toBeTruthy();
    draw("Trust", "Support");
    expect(now.paths).toEqual([[0, 1], [1, 2]]);
    // The arrow that is in the way can be turned from here.
    fireEvent.click(button("Turn it"));
    expect(now.paths).toEqual([[1, 0], [1, 2]]);
  });

  it("does not turn an arrow into a circle", () => {
    render(<Page start={model([[0, 1], [1, 2], [0, 2]])} />);
    fireEvent.click(arrow("Support", "Ease")!);
    fireEvent.click(button("Turn it"));
    expect(screen.getByText(/would close a circle/)).toBeTruthy();
    expect(now.paths).toHaveLength(3);
  });

  it("shows an axis without items, says what it lacks, and leads to its list", () => {
    render(<Page start={{ constructs: [{ name: "Trust", items: ["V1"], formative: false }, { name: "Loyalty", items: [], formative: false }], paths: [[0, 1]] }} />);
    fireEvent.click(screen.getByRole("button", { name: "Axis “Loyalty”, no items yet" }));
    expect(screen.getByText("“Loyalty” has no items yet. The model can be calculated once it has some.")).toBeTruthy();
    fireEvent.click(button("Choose its items"));
    expect(document.activeElement).toHaveTextContent("Its items (0 chosen)");
  });

  it("takes back what was changed in the drawing and in the lists, one after the other", () => {
    render(<Page start={model([[0, 1]])} />);
    const undo = button("Undo");
    expect(undo).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(arrow("Support", "Trust")!);
    fireEvent.click(button("Take it away"));
    fireEvent.click(button("Remove “Quality”"));
    expect([now.constructs.length, now.paths]).toEqual([3, []]);
    fireEvent.click(undo);
    expect(now.constructs.map((c) => c.name)).toEqual(AXES.slice(0, 4));
    fireEvent.click(undo);
    expect(now.paths).toEqual([[0, 1]]);
    expect(undo).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(undo);
    expect(now.paths).toEqual([[0, 1]]);
    // A model from elsewhere has a history of its own.
    fireEvent.click(arrow("Support", "Trust")!);
    fireEvent.click(button("Turn it"));
    act(() => put(model([[2, 3]])));
    expect(undo).toHaveAttribute("aria-disabled", "true");
  });

  it("reads from the right in Arabic: what leads stands on the right, and its keys go that way", () => {
    render(<Page start={model([[0, 1]])} locale="ar" />);
    const x = (name: string) => Number(screen.getByRole("button", { name: `محور «${name}»` }).querySelector("rect")!.getAttribute("x"));
    expect(x("Support")).toBeGreaterThan(x("Trust"));
    screen.getByRole("button", { name: "محور «Support»" }).focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(document.activeElement).toHaveAttribute("aria-label", "سهم من «Support» إلى «Trust»");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(document.activeElement).toHaveAttribute("aria-label", "محور «Trust»");
  });

  it("asks R for the arrows as they were drawn", () => {
    render(<Page start={model([[0, 1], [1, 2], [2, 3]])} />);
    fireEvent.click(arrow("Trust", "Ease")!);
    fireEvent.click(button("Turn it"));
    const { request } = readChoices(data, now);
    expect(request!.structure!.paths.map(([a, b]) => [request!.structure!.constructs[a].name, request!.structure!.constructs[b].name])).toEqual([["Support", "Trust"], ["Ease", "Trust"], ["Ease", "Quality"]]);
  });
});

describe("an axis that is made of axes, on its drawing", () => {
  const items = (i: number) => ({ name: AXES[i], items: [`V${i * 3 + 1}`, `V${i * 3 + 2}`], formative: false });
  const WHOLE = { name: "Service", items: [], formative: false };
  /** Support, Trust and Ease; Service is the fourth and Loyalty the fifth. */
  const model = (parts: number[] | undefined, paths: Choices["paths"] = []): Partial<Choices> => ({ kind: "sem", constructs: [items(0), items(1), items(2), { ...WHOLE, ...(parts && { parts }) }, items(4)], paths });
  const axis = (name: string) => screen.getByRole("button", { name: `Axis “${name}”` });
  const thin = (name: string) => screen.queryByRole("button", { name: `Thin arrow: “Service” is made of “${name}”` });
  const button = (name: string) => screen.getByRole("button", { name });
  const widthOf = (e: Element) => e.querySelector("path[marker-end]")!.getAttribute("stroke-width");
  const draw = (from: string, to: string) => {
    fireEvent.click(axis(from));
    fireEvent.click(button("Arrow to..."));
    fireEvent.click(axis(to));
  };

  it("has thin arrows that say what they are, and are neither turned nor taken away", () => {
    render(<Page start={model([0, 1, 2], [[3, 4]])} />);
    expect(screen.getByText(/A thin arrow goes from an axis to one that it is made of\.$/)).toBeTruthy();
    expect([widthOf(thin("Trust")!), widthOf(button("Arrow from “Service” to “Loyalty”"))]).toEqual(["1.2", "2"]);
    const before = JSON.stringify(now);
    fireEvent.click(thin("Trust")!);
    expect(screen.getByText(/^“Trust” is one of the axes that “Service” is made of\. This thin arrow is no hypothesis/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Turn it" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Take it away" })).toBeNull();
    // It stays as thin as it was, so that nobody takes it for a hypothesis.
    expect(widthOf(thin("Trust")!)).toBe("1.2");
    thin("Trust")!.focus();
    fireEvent.keyDown(document.activeElement!, { key: "Delete" });
    expect(screen.getByText(/cannot be turned or taken away here/)).toBeTruthy();
    expect(JSON.stringify(now)).toBe(before);
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    expect(document.activeElement).toBe(button("Choose its axes"));
    fireEvent.click(document.activeElement!);
    expect(document.activeElement).toHaveTextContent("The axes that it is made of (3 chosen)");
    expect(document.activeElement!.closest("details")).toHaveProperty("open", true);
  });

  it("refuses an arrow to or from an axis inside it at once, with the reason", () => {
    render(<Page start={model([0, 1, 2])} />);
    draw("Loyalty", "Trust");
    expect(screen.getByText("“Trust” is inside “Service”, so no arrow can start or end at it. Draw the arrow with “Service”.")).toBeTruthy();
    draw("Service", "Ease");
    expect(screen.getByText(/^“Ease” is one of the axes that “Service” is made of\. The thin arrow between them says so/)).toBeTruthy();
    // From such an axis nothing is aimed at all.
    fireEvent.click(axis("Support"));
    expect(screen.getByText(/^“Support” is inside “Service”/)).toBeTruthy();
    fireEvent.click(button("Arrow to..."));
    expect(button("Arrow to...")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(axis("Loyalty"));
    expect(now.paths).toEqual([]);
    draw("Service", "Loyalty");
    expect(now.paths).toEqual([[3, 4]]);
  });

  it("shows while aiming which axes cannot be reached", () => {
    render(<Page start={model([0, 1, 2])} />);
    fireEvent.click(axis("Loyalty"));
    fireEvent.click(button("Arrow to..."));
    expect(["Support", "Trust", "Ease", "Service"].map((n) => axis(n).getAttribute("aria-disabled"))).toEqual(["true", "true", "true", null]);
  });

  it("counts as having what it needs with two axes, and says what is missing before", () => {
    render(<Page start={model([0])} />);
    fireEvent.click(button("Axis “Service”, needs two axes"));
    expect(screen.getByText(/^“Service” is to be made of other axes and needs at least two of them/)).toBeTruthy();
    fireEvent.click(button("Choose its axes"));
    fireEvent.click(within(screen.getByRole("group", { name: "The axes that it is made of" })).getByLabelText("Ease"));
    expect(axis("Service")).toBeTruthy();
    expect(thin("Ease")).toBeTruthy();
  });

  it("is taken back in one step, with the arrows that ended at the axes inside it", () => {
    render(<Page start={model([1, 2], [[0, 4], [3, 4]])} />);
    const list = screen.getByRole("group", { name: "The axes that it is made of" });
    fireEvent.click(within(list).getByLabelText("Support"));
    expect([now.constructs[3].parts, now.paths]).toEqual([[0, 1, 2], [[3, 4]]]);
    fireEvent.click(button("Undo"));
    expect([now.constructs[3].parts, now.paths]).toEqual([[1, 2], [[0, 4], [3, 4]]]);
    expect(thin("Support")).toBeNull();
  });

  it("gives an axis its items back, when the choice that took them away is taken back", () => {
    render(<Page start={model(undefined)} />);
    fireEvent.click(screen.getAllByLabelText(/This axis is made of other axes/).at(-1)!);
    expect(now.constructs[4]).toMatchObject({ items: [], parts: [] });
    fireEvent.click(button("Undo"));
    expect(now.constructs[4]).toEqual(items(4));
  });

  it("keeps the arrows of another analysis that end at an axis inside it, and does not draw them", () => {
    render(<Page start={model([1, 2], [[1, 4], [0, 4]])} />);
    expect(screen.queryByRole("button", { name: "Arrow from “Trust” to “Loyalty”" })).toBeNull();
    fireEvent.click(button("Arrow from “Support” to “Loyalty”"));
    fireEvent.click(button("Turn it"));
    expect(now.paths).toEqual([[4, 0], [1, 4]]);
    expect(readChoices(data, now).request!.structure!.paths).toEqual([[4, 0]]);
  });

  /** The axes whose boxes are nearest to where a line begins and ends. */
  const endsOf = (line: Element) => {
    const [x, y, , , toX, toY] = line.querySelector("path[marker-end]")!.getAttribute("d")!.match(/-?[\d.]+/g)!.map(Number);
    const boxes = [...document.querySelectorAll(".model-axis rect")].map((r) => ["x", "y", "width", "height"].map((k) => Number(r.getAttribute(k))));
    const far = (i: number, [a, b]: number[]) => Math.hypot(boxes[i][0] + boxes[i][2] / 2 - a, boxes[i][1] + boxes[i][3] / 2 - b);
    return [[x, y], [toX, toY]].map((end) => now.constructs[boxes.map((_, i) => i).sort((i, j) => far(i, end) - far(j, end))[0]].name);
  };

  it("points its thin arrows the other way in PLS-SEM where these axes make it up, and says so", () => {
    render(<Page start={{ ...model([0, 1, 2], [[3, 4]]), kind: "pls" }} />);
    expect(endsOf(thin("Trust")!)).toEqual(["Service", "Trust"]);
    fireEvent.click(thin("Trust")!);
    expect(screen.getByText(/^“Trust” is one of the axes that “Service” is made of\. .* What an axis is made of, and whether its axes make it up, is chosen in the list above\.$/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/These axes make it up/));
    expect(thin("Trust")).toBeNull();
    const up = button("Thin arrow: “Trust” helps to make up “Service”");
    expect(endsOf(up)).toEqual(["Trust", "Service"]);
    expect(endsOf(button("Arrow from “Service” to “Loyalty”"))).toEqual(["Service", "Loyalty"]);
    fireEvent.click(up);
    expect(screen.getByText(/^“Trust” is one of the axes that make up “Service”\. This thin arrow is no hypothesis/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Turn it" })).toBeNull();
    fireEvent.click(document.querySelector("svg.path-diagram")!);
    expect(screen.getByText(/A thin arrow goes to an axis from one that helps to make it up\.$/)).toBeTruthy();
    draw("Service", "Trust");
    expect(screen.getByText(/^“Trust” is one of the axes that make up “Service”\. The thin arrow between them says so/)).toBeTruthy();
    // The tick is a change of the model like any other.
    fireEvent.click(button("Undo"));
    expect(now.constructs[3].formative).toBe(false);
    expect(endsOf(thin("Trust")!)).toEqual(["Service", "Trust"]);
  });

  it("says what PLS-SEM leaves out for such a model, whatever is changed on the drawing", () => {
    render(<Page start={{ ...model([0, 1], [[3, 4]]), kind: "pls" }} />);
    const said = () => screen.queryByText(/the app does not compare two groups, predict new people, or rate importance and performance/);
    draw("Ease", "Service");
    expect([now.paths, said() !== null]).toEqual([[[3, 4], [2, 3]], true]);
    fireEvent.click(button("Arrow from “Ease” to “Service”"));
    fireEvent.click(button("Turn it"));
    fireEvent.click(button("Take it away"));
    expect([now.paths, said() !== null, now.constructs[3].parts]).toEqual([[[3, 4]], true, [0, 1]]);
    // A thin arrow is the reason for the sentence, and no key and no button of the drawing takes it away.
    fireEvent.click(thin("Trust")!);
    thin("Trust")!.focus();
    fireEvent.keyDown(document.activeElement!, { key: "Delete" });
    expect([now.constructs[3].parts, said() !== null]).toEqual([[0, 1], true]);
    fireEvent.click(screen.getAllByLabelText(/This axis is made of other axes/).find((e) => (e as HTMLInputElement).checked)!);
    expect(said()).toBeNull();
    fireEvent.click(button("Undo"));
    expect(said()).toBeTruthy();
  });

  it("speaks Arabic too", () => {
    render(<Page start={model([0, 1, 2])} locale="ar" />);
    fireEvent.click(screen.getByRole("button", { name: "سهم رفيع: «Service» يتكوّن من «Trust»" }));
    expect(screen.getByText(/هذا السهم الرفيع ليس فرضية/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "اختر محاوره" })).toBeTruthy();
    act(() => put({ kind: "pls", constructs: now.constructs.map((c) => (c.parts ? { ...c, formative: true } : c)) }));
    fireEvent.click(screen.getByRole("button", { name: "سهم رفيع: «Trust» يساهم في تكوين «Service»" }));
    expect(screen.getByText(/^«Trust» من المحاور التي تكوّن «Service»\. .* وهل محاوره هي التي تكوّنه، من القائمة بالأعلى\.$/)).toBeTruthy();
  });
});
