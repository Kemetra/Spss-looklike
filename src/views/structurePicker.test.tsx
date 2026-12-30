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

  it("stands before the lists, marks there the axis that is chosen, and leads to its items", () => {
    const { container } = render(<Page start={model([])} />);
    const [drawing, lists] = [container.querySelector(".model-canvas")!, container.querySelector(".model-parts")!];
    expect(drawing.compareDocumentPosition(lists) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const marked = () => [...container.querySelectorAll(".da-construct.is-on input:not([type])")].map((e) => (e as HTMLInputElement).value);
    expect(marked()).toEqual([]);
    fireEvent.click(axis("Trust"));
    expect(marked()).toEqual(["Trust"]);
    fireEvent.click(button("Choose its items"));
    const list = container.querySelector<HTMLDetailsElement>(".da-construct.is-on details")!;
    expect(list.open).toBe(true);
    expect(list.contains(document.activeElement)).toBe(true);
  });

  it("marks what the drawing shows as chosen after the axes have changed, and nothing without a drawing", () => {
    const whole = { name: "Whole", items: [], formative: false, parts: [] as number[] };
    const three = model([], AXES.slice(0, 3));
    const { container } = render(<Page start={{ ...three, constructs: [...three.constructs!, whole] }} />);
    const marked = () => [...container.querySelectorAll(".da-construct.is-on input:not([type])")].map((e) => (e as HTMLInputElement).value);
    const chosen = () => [...container.querySelectorAll(".model-axis[aria-pressed=true]")].map((e) => /“(.+)”/.exec(e.getAttribute("aria-label")!)![1]);
    fireEvent.click(axis("Trust"));
    expect(marked()).toEqual(["Trust"]);
    // Two axes go inside another one, and the drawing has fewer.
    act(() => put({ constructs: [...three.constructs!, { ...whole, parts: [0, 2] }] }));
    expect(chosen()).toHaveLength(1);
    expect(marked()).toEqual(chosen());
    // One axis is no drawing.
    act(() => put(model([], AXES.slice(0, 2))));
    fireEvent.click(axis("Support"));
    expect(marked()).toEqual(["Support"]);
    act(() => put(model([], AXES.slice(0, 1))));
    expect(container.querySelector(".model-canvas")).toBeNull();
    expect(marked()).toEqual([]);
  });

  it("says that arrows are proposed and no result, once there are any", () => {
    render(<Page start={model([])} />);
    expect(screen.queryByText(/This drawing shows no result/)).toBeNull();
    act(() => put(model([[0, 1]])));
    expect(screen.getByText("These arrows are what you propose. This drawing shows no result.")).toBeTruthy();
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
    expect(screen.getByText("This arrow would close a circle, which this method cannot calculate: Support \u200e→\u200e Trust \u200e→\u200e Ease \u200e→\u200e Support.")).toBeTruthy();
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
  /** Support, Trust and Ease; Service is the fourth and Loyalty the fifth. */
  const model = (parts: number[], paths: Choices["paths"] = []): Partial<Choices> => ({ kind: "sem", constructs: [items(0), items(1), items(2), { name: "Service", items: [], formative: false, parts }, items(4)], paths });
  const axes = () => screen.getAllByRole("button", { name: /^(Axis|محور) / }).map((b) => b.getAttribute("aria-label"));
  const button = (name: string) => screen.getByRole("button", { name });

  it("stands there alone, and the arrows are drawn with it", () => {
    render(<Page start={model([0, 1, 2])} />);
    expect(axes()).toEqual(["Axis “Service”", "Axis “Loyalty”"]);
    fireEvent.click(button("Axis “Service”"));
    fireEvent.click(button("Arrow to..."));
    fireEvent.click(button("Axis “Loyalty”"));
    expect(now.paths).toEqual([[3, 4]]);
    fireEvent.click(button("Arrow from “Service” to “Loyalty”"));
    fireEvent.click(button("Turn it"));
    expect(now.paths).toEqual([[4, 3]]);
    expect(readChoices(data, now).request!.structure).toMatchObject({ constructs: [{}, {}, {}, { parts: [0, 1, 2] }, {}], paths: [[4, 3]] });
  });

  it("counts as having what it needs with two axes, and says what is missing before", () => {
    render(<Page start={model([0])} />);
    fireEvent.click(button("Axis “Service”, needs two axes"));
    expect(screen.getByText(/^“Service” is to be made of other axes and needs at least two of them/)).toBeTruthy();
    fireEvent.click(button("Choose its axes"));
    const parts = screen.getByRole("group", { name: /^The axes that it is made of/ });
    expect(parts.contains(document.activeElement)).toBe(true);
    fireEvent.click(within(parts).getByLabelText("Ease"));
    expect(axes()).toEqual(["Axis “Trust”", "Axis “Service”", "Axis “Loyalty”"]);
  });

  it("is taken back in one step, with the arrows that ended at the axes inside it", () => {
    render(<Page start={model([1, 2], [[0, 4], [3, 4]])} />);
    fireEvent.click(within(screen.getByRole("group", { name: /^The axes that it is made of/ })).getByLabelText("Support"));
    expect([now.constructs[3].parts, now.paths]).toEqual([[1, 2, 0], [[3, 4]]]);
    fireEvent.click(button("Undo"));
    expect([now.constructs[3].parts, now.paths]).toEqual([[1, 2], [[0, 4], [3, 4]]]);
    expect(axes()).toContain("Axis “Support”");
  });

  it("keeps the arrows of another analysis that end at an axis inside it, and does not draw them", () => {
    render(<Page start={model([1, 2], [[1, 4], [0, 4]])} />);
    expect(screen.queryByRole("button", { name: "Arrow from “Trust” to “Loyalty”" })).toBeNull();
    fireEvent.click(button("Arrow from “Support” to “Loyalty”"));
    fireEvent.click(button("Turn it"));
    expect(now.paths).toEqual([[4, 0], [1, 4]]);
    expect(readChoices(data, now).request!.structure!.paths).toEqual([[4, 0]]);
  });

  it("speaks Arabic too", () => {
    render(<Page start={model([0])} locale="ar" />);
    fireEvent.click(button("محور «Service»، يحتاج إلى محورين"));
    expect(screen.getByText(/^«Service» يتكوّن من محاور أخرى ويحتاج إلى محورين على الأقل/)).toBeTruthy();
    expect(button("اختر محاوره")).toBeTruthy();
  });
});

describe("an axis that changes an arrow (a moderator), on the drawing", () => {
  const constructs = [0, 1, 2].map((i) => ({ name: AXES[i], items: [`V${i * 3 + 1}`, `V${i * 3 + 2}`], formative: false }));
  const asked = () => readChoices(data, now).request?.structure?.moderations;

  it("is drawn to the arrow that it changes, and goes and comes back with that arrow", () => {
    const { container } = render(<Page start={{ constructs, paths: [[0, 2], [1, 2]], moderations: [[0, 1, 2]] }} />);
    const lines = () => container.querySelectorAll(".path-change").length;
    expect([lines(), asked()]).toEqual([1, [[0, 1, 2]]]);
    fireEvent.click(screen.getByRole("button", { name: "Arrow from “Support” to “Ease”" }));
    fireEvent.click(screen.getByRole("button", { name: "Turn it" }));
    // No arrow of that direction is left for it to change.
    expect([lines(), asked()]).toEqual([0, undefined]);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect([lines(), asked()]).toEqual([1, [[0, 1, 2]]]);
  });

  it("names its arrows with marks, so that names in the other language keep their order", () => {
    const names = (locale: "ar" | "en") => {
      const { container, unmount } = render(<Page start={{ constructs, paths: [[0, 2]] }} locale={locale} />);
      const found = [...container.querySelectorAll("option")].map((o) => o.textContent).filter((x) => /[→←]/.test(x ?? ""));
      unmount();
      return found;
    };
    expect(names("en")).toEqual(["Support \u200e→\u200e Ease"]);
    expect(names("ar")).toEqual(["Support \u200f←\u200f Ease"]);
  });
});
