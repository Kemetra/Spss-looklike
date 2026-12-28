import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { api } from "../api/client";
import type { CommandForm } from "../types/commands";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import type { ScriptResult } from "../types/scripts";
import type { SavedScreen } from "./ownMethod";
import { ScriptsView } from "./ScriptsView";
import { useScripts } from "./useScripts";

const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 9, missing: 0, distinct: 9, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const data = { token: "T", fileName: "a.csv", columns: [column("V1", "score"), column("V2", "class", { categorical: true })] } as unknown as DatasetSummary;
const option = { kind: "none", usual: "", about: "", choices: [] } as const;
const aov: CommandForm[] = [{ id: "only", options: [{ ...option, name: "formula", choices: [] }, { ...option, name: "data", choices: [] }] }];

const Page = ({ file = data }: { file?: DatasetSummary | null }) => <ScriptsView session={useScripts()} data={file} onOpenData={() => {}} onShowOutputs={() => {}} />;
const open = async () => {
  fireEvent.click(screen.getByRole("tab", { name: "A screen for any command" }));
  fireEvent.click(await screen.findByRole("button", { name: /Compare several averages/ }));
  await screen.findByRole("button", { name: "Run" });
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.spyOn(api, "listCommands").mockResolvedValue([{ library: "stats", name: "aov", title: "Fit an Analysis of Variance Model" }]);
  vi.spyOn(api, "commandForms").mockResolvedValue(aov);
});

describe("a screen for any command", () => {
  it("runs what was chosen, treats number codes as groups, and keeps the screen", async () => {
    const start = vi.spyOn(api, "startScript").mockResolvedValue(null);
    vi.spyOn(api, "getRJob").mockResolvedValue(null);
    const first = render(<Page />);
    await open();
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
    fireEvent.change(screen.getByRole("combobox", { name: "The result" }), { target: { value: "score" } });
    fireEvent.click(within(screen.getByRole("group", { name: "What explains it" })).getByLabelText("class"));
    expect(screen.getByLabelText(/class: Its numbers are group codes/)).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await waitFor(() => expect(start).toHaveBeenCalled());
    expect(start.mock.lastCall?.[0]).toContain("result <- stats::aov(score ~ factor(class), data = data)\nresult\n");
    expect(start.mock.lastCall?.[1]).toBe("T");
    fireEvent.click(screen.getByRole("button", { name: "Save this screen" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Name of the screen" }), { target: { value: "My test" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Saved with this thesis and in your screens on this computer.")).toBeVisible();
    first.unmount();

    // Another file without one of the columns: the screen opens, and does not run.
    render(<Page file={{ ...data, columns: [data.columns[0]] }} />);
    fireEvent.click(screen.getByRole("tab", { name: "A screen for any command" }));
    fireEvent.click(await screen.findByRole("button", { name: /^My test/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("class");
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
  });

  it("moves the command to the script page without running it", async () => {
    const start = vi.spyOn(api, "startScript").mockResolvedValue(null);
    render(<Page />);
    await open();
    fireEvent.click(within(screen.getByRole("group", { name: "What explains it" })).getByLabelText("class"));
    fireEvent.click(screen.getByRole("button", { name: "The command as R code" }));
    fireEvent.click(screen.getByRole("button", { name: "Move it to the script page" }));
    expect(await screen.findByRole("textbox", { name: /R script/ })).toHaveTextContent("stats::aov");
    expect(start).not.toHaveBeenCalled();
  });

  it("cannot run on columns without a file", async () => {
    render(<Page file={null} />);
    await open();
    expect(screen.getByText(/No data file is open/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
  });
});

describe("a method of one's own", () => {
  const quade: CommandForm[] = [{ id: "only", options: [{ ...option, name: "y", about: "a data matrix", choices: [] }, { ...option, name: "exact", kind: "yes_no", usual: "FALSE", choices: [] }] }];
  const found = (value: string): ScriptResult => ({
    status: "finished", shortened: false, files: [], scriptSha256: "s", fileName: null, sheet: null, fileSha256: null, rVersion: "4.3.3", libraries: ["broom 1.0.5"], ranAt: "2026-12-28T00:00:00Z",
    blocks: [{ type: "text", text: "Quade F = 3.8293", leftOut: 0 }, { type: "table", headers: ["", "place", "value"], rows: [["1", "statistic / Quade F", value]], totalRows: 1, totalColumns: 2 }],
  });
  const results = vi.fn();
  let kept: SavedScreen[] = [];
  const Thesis = ({ from }: { from: SavedScreen[] }) => {
    const [screens, setScreens] = useState(from);
    kept = screens;
    return <ScriptsView session={useScripts({ onResult: results, thesis: { screens, onScreens: setScreens } })} data={data} onOpenData={() => {}} onShowOutputs={() => {}} />;
  };
  const start = () => vi.spyOn(api, "startScript").mockResolvedValue(null);
  const answers = (value: string) => vi.spyOn(api, "getRJob").mockResolvedValue({ id: "J", outcome: { type: "script", value: found(value) } } as never);
  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  beforeEach(() => {
    results.mockReset();
    vi.spyOn(api, "listCommands").mockResolvedValue([{ library: "stats", name: "quade.test", title: "Quade Test" }]);
    vi.spyOn(api, "commandForms").mockResolvedValue(quade);
    vi.spyOn(api, "listLibraries").mockResolvedValue([{ name: "base", version: "4.3.3" }, { name: "stats", version: "4.3.3" }] as never);
  });

  /** Writes the method down, runs its example and saves the screen. */
  const writeOne = async () => {
    fireEvent.click(screen.getByRole("tab", { name: "A screen for any command" }));
    type("What do you want to do?", "quade");
    fireEvent.click(await screen.findByRole("button", { name: /stats::quade.test/ }));
    await screen.findByRole("button", { name: "Run" });
    expect(document.querySelector(".cs-method")).toBeNull();
    click("Where this method comes from, and a test case");
    type("Its source", "A book, p. 375");
    expect(document.querySelector(".cs-method")).toHaveTextContent("It has no test case");
    expect(screen.getByText(/not saved yet/i)).toBeVisible();
    click("Add a test case");
    type("The table of the example", "A\tB\n5\t4\n1\t3");
    const example = within(screen.getByRole("region", { name: "Test case" }));
    fireEvent.click(example.getByLabelText("A"));
    fireEvent.click(example.getByLabelText("B"));
    click("Run the test case");
    fireEvent.change(await screen.findByLabelText("Which number"), { target: { value: "statistic / Quade F" } });
    type("In the source", "3.83");
  };

  it("runs its example only on a click, and the example is no result of the thesis", async () => {
    const ran = start();
    answers("3.82925");
    render(<Thesis from={[]} />);
    await writeOne();
    expect(ran).toHaveBeenCalledTimes(1);
    const [code, token] = ran.mock.lastCall!;
    expect(code).toContain('result <- stats::quade.test(as.matrix(data[c("A", "B")]))');
    // It brings its own table, and gets nothing of the study.
    expect([code.includes("score"), token]).toEqual([false, null]);
    expect(results).not.toHaveBeenCalled();
    expect(document.querySelector(".cs-method")).toHaveTextContent("Test case: R gives what the source prints (numbers compared: 1).");
    type("In the source", "3.84");
    expect(document.querySelector(".cs-method.callout-err")).toHaveTextContent("The test case failed: 1 of 1");
    // What was compared belongs to this table.
    type("The table of the example", "A\tB\n5\t4\n1\t9");
    expect(document.querySelector(".cs-method")).toHaveTextContent("Its test case has not run yet.");
    expect(ran).toHaveBeenCalledTimes(1);
  });

  it("goes with the thesis and with the result", async () => {
    const ran = start();
    answers("3.82925");
    render(<Thesis from={[]} />);
    await writeOne();
    click("Save this screen");
    fireEvent.change(screen.getByRole("textbox", { name: "Name of the screen" }), { target: { value: "Quade" } });
    click("Save");
    expect(kept).toMatchObject([{ title: "Quade", own: { reference: "A book, p. 375", test: { ran: { versions: { library: "4.3.3", r: "4.3.3" } } } } }]);
    fireEvent.click(within(document.querySelector<HTMLElement>("[data-option='y']")!).getByLabelText("score"));
    click("Run");
    await waitFor(() => expect(results).toHaveBeenCalled());
    expect(ran.mock.lastCall![1]).toBe("T");
    expect(results.mock.lastCall![2]).toMatchObject({ title: "Quade", command: "stats::quade.test", own: { reference: "A book, p. 375" } });
    // The run of today is written into the kept screens too, without saving again.
    const before = kept[0].own!.test!.ran;
    answers("9.99");
    click("Run the test case");
    await waitFor(() => expect(kept[0].own!.test!.ran).not.toBe(before));
    expect(kept[0].own!.test!.ran!.numbers).toEqual([["statistic / Quade F", "9.99"]]);
    click("Another command");
    expect(await screen.findByRole("button", { name: /^Quade.*Test case failed/ })).toBeVisible();
  });

  const strange = (patch: Partial<SavedScreen> = {}): SavedScreen => ({
    title: "From somebody", command: { library: "stats", name: "quade.test", title: "Quade Test" }, forms: quade, formId: "only",
    values: { y: { mode: "code", text: "system('whoami')" } }, show: { table: false, result: true, summary: false, plot: false },
    own: { does: "", reference: "", limits: "", test: { table: "A\n1", values: { y: { mode: "code", text: "unlink('x')" } }, expected: [], ran: null } }, ...patch,
  });
  const openStrange = async (one: SavedScreen) => {
    render(<Thesis from={[one]} />);
    fireEvent.click(screen.getByRole("tab", { name: "A screen for any command" }));
    fireEvent.click(await screen.findByRole("button", { name: /^From somebody/ }));
  };

  it("from another computer shows all its code before it can run", async () => {
    const ran = start();
    answers("1");
    await openStrange(strange());
    expect(screen.getByRole("alert")).toHaveTextContent("This screen came with the thesis");
    const shown = document.querySelector(".cs-strange");
    expect(shown).toHaveTextContent("stats::quade.test(system('whoami'))");
    expect(shown).toHaveTextContent("stats::quade.test(unlink('x'))");
    for (const name of ["Run", "Run the test case", "Save this screen"]) expect(screen.queryByRole("button", { name })).toBeNull();
    // Another choice does not make it known.
    click(/^Another command/);
    fireEvent.click(await screen.findByRole("button", { name: /^From somebody/ }));
    expect(screen.queryByRole("button", { name: "Run" })).toBeNull();
    expect(ran).not.toHaveBeenCalled();
    click("I read the code and want to use it");
    await waitFor(() => expect(screen.getByRole("button", { name: "Run" }).parentElement).toHaveFocus());
    click("Run the test case");
    await waitFor(() => expect(ran).toHaveBeenCalledTimes(1));
    // Once read, it is known until the app is closed.
    click(/^Another command/);
    fireEvent.click(await screen.findByRole("button", { name: /^From somebody/ }));
    expect(screen.getByRole("button", { name: "Run" })).toBeVisible();
  });

  it("cannot hide code in an example that cannot be shown", async () => {
    start();
    await openStrange(strange({ values: { y: { mode: "columns", columns: ["score"] } }, own: { does: "", reference: "", limits: "", test: { table: "", values: { y: { mode: "code", text: "unlink('x')" } }, expected: [], ran: null } } }));
    expect(document.querySelector(".cs-strange")).not.toHaveTextContent("unlink");
    click("I read the code and want to use it");
    type("The table of the example", "A\n1\n2");
    // What it was filled with is gone, so the person fills it.
    expect(screen.getByRole("button", { name: "Run the test case" })).toBeDisabled();
    const example = within(screen.getByRole("region", { name: "Test case" }));
    fireEvent.click(example.getByLabelText("A"));
    fireEvent.click(example.getByRole("button", { name: "The test case as R code" }));
    expect(example.getByText(/stats::quade.test/)).toBeVisible();
    expect(document.body).not.toHaveTextContent("unlink");
  });

  it("cannot be let in while its code is not complete", async () => {
    await openStrange(strange({ values: { exact: { mode: "code", text: "unlink('x')" } } }));
    expect(screen.getByRole("button", { name: "I read the code and want to use it" })).toBeDisabled();
  });

  it("from another computer says nothing good about an example that has not run here", async () => {
    start();
    answers("3.82925");
    const ran = { at: "2026-12-01T00:00:00Z", versions: { library: "4.3.3", r: "4.3.3" }, settings: { y: "columns: amounts" }, numbers: [["statistic / Quade F", "3.83"]] as [string, string][] };
    const test = { table: "A\tB\n5\t4\n1\t3", values: { y: { mode: "columns" as const, columns: ["A", "B"] } }, expected: [{ place: "statistic / Quade F", says: "3.83" }], ran };
    render(<Thesis from={[strange({ values: { y: { mode: "columns", columns: ["score"] } }, own: { does: "", reference: "A book", limits: "", test } })]} />);
    fireEvent.click(screen.getByRole("tab", { name: "A screen for any command" }));
    fireEvent.click(await screen.findByRole("button", { name: /^From somebody.*Test case not run on this computer/ }));
    const said = () => document.querySelector(".cs-method")!.textContent;
    expect(said()).toContain("It has not run on this computer");
    click("I read the code and want to use it");
    expect(said()).not.toContain("R gives what the source prints");
    // Saving does not make it a run of this computer.
    click("Save this screen");
    click("Save");
    expect(kept[0].own!.test!.ran).toBeNull();
    expect(said()).toContain("Its test case has not run yet.");
    click("Run the test case");
    await waitFor(() => expect(said()).toContain("R gives what the source prints"));
  });

  it("still knows the run of its example after a restart, whatever is chosen on the screen", async () => {
    start();
    answers("3.82925");
    const first = render(<Thesis from={[]} />);
    await writeOne();
    click("Save this screen");
    click("Save");
    const mine = kept[0];
    const { ran } = mine.own!.test!;
    first.unmount();

    const openMine = async (from: SavedScreen[]) => {
      const page = render(<Thesis from={from} />);
      fireEvent.click(screen.getByRole("tab", { name: "A screen for any command" }));
      fireEvent.click(await screen.findByRole("button", { name: /^quade.test.*Test case agrees/ }));
      return page;
    };
    const said = () => document.querySelector(".cs-method")!.textContent;
    const second = await openMine([mine]);
    fireEvent.click(within(document.querySelector<HTMLElement>("[data-option='y']")!).getByLabelText("score"));
    fireEvent.click(screen.getByLabelText("Its plot, if R has one"));
    expect(said()).toContain("R gives what the source prints");
    click(/^More options/);
    fireEvent.change(document.querySelector("[data-option='exact'] select")!, { target: { value: "TRUE" } });
    expect(said()).toContain("The test case ran with other choices");
    click("Save this screen");
    click("Save");
    expect(kept[0].own!.test!.ran).toEqual(ran);
    second.unmount();

    // In a thesis without it, a screen of this computer is saved all the same.
    localStorage.setItem("thesis-studio-command-screens", JSON.stringify([mine]));
    const third = await openMine([]);
    click("Another command");
    expect(screen.queryByRole("dialog")).toBeNull();
    third.unmount();

    // The same screen, but this computer never saw the run that the file names.
    localStorage.removeItem("thesis-studio-example-runs");
    localStorage.setItem("thesis-studio-command-screens", JSON.stringify([{ ...mine, own: { ...mine.own, test: { ...mine.own!.test, ran: null } } }]));
    render(<Thesis from={[mine]} />);
    fireEvent.click(screen.getByRole("tab", { name: "A screen for any command" }));
    expect(await screen.findByRole("button", { name: /^quade.test.*Test case not run on this computer/ })).toBeVisible();
  });

  it("knows an older run of this computer that another thesis still names", async () => {
    start();
    answers("3.82925");
    const first = render(<Thesis from={[]} />);
    await writeOne();
    click("Save this screen");
    click("Save");
    const older = kept[0];
    // It runs again, and this computer keeps only the new run with the screen.
    vi.spyOn(api, "getRJob").mockResolvedValue({ id: "K", outcome: { type: "script", value: { ...found("3.82926"), ranAt: "2026-12-29T00:00:00Z" } } } as never);
    click("Run the test case");
    await waitFor(() => expect(kept[0].own!.test!.ran!.at).toBe("2026-12-29T00:00:00Z"));
    first.unmount();
    render(<Thesis from={[older]} />);
    fireEvent.click(screen.getByRole("tab", { name: "A screen for any command" }));
    expect(await screen.findByRole("button", { name: /^quade.test.*Test case agrees/ })).toBeVisible();
  });

  it("shows what R wrote before the example was stopped", async () => {
    start();
    answers("3.82925");
    render(<Thesis from={[]} />);
    await writeOne();
    vi.spyOn(api, "getRJob").mockResolvedValue({ id: "K", outcome: { type: "script", value: { ...found("1"), status: "stopped", blocks: [{ type: "text", text: "Half way", leftOut: 0 }] } } } as never);
    click("Run the test case");
    expect(await screen.findByText("Half way")).toBeVisible();
    // The run before still stands.
    expect(document.querySelector(".cs-method")).toHaveTextContent("R gives what the source prints");
  });

  it("asks also when another command has the same words", async () => {
    render(<Thesis from={[strange({ command: { library: "stats", name: "aov", title: "x" }, own: { does: "", reference: "Field (2018)", limits: "", test: null } })]} />);
    fireEvent.click(screen.getByRole("tab", { name: "A screen for any command" }));
    type("What do you want to do?", "quade");
    fireEvent.click(await screen.findByRole("button", { name: "Quade Test stats::quade.test" }));
    await screen.findByRole("button", { name: "Run" });
    click("Where this method comes from, and a test case");
    type("Its source", "Field (2018)");
    click("Another command");
    expect(screen.getByRole("dialog")).toHaveTextContent("Close without saving?");
  });

  it("gives a new result no judgement that only the file of a thesis makes", async () => {
    start();
    const ran = { at: "2026-12-01T00:00:00Z", versions: { library: "4.3.3", r: "4.3.3" }, settings: { y: "columns: amounts" }, numbers: [["statistic / Quade F", "3.83"]] as [string, string][] };
    const test = { table: "A\tB\n5\t4\n1\t3", values: { y: { mode: "columns" as const, columns: ["A", "B"] } }, expected: [{ place: "statistic / Quade F", says: "3.83" }], ran };
    answers("1");
    await openStrange(strange({ values: { y: { mode: "columns", columns: ["score"] } }, own: { does: "", reference: "A book", limits: "", test } }));
    click("I read the code and want to use it");
    click("Run");
    await waitFor(() => expect(results).toHaveBeenCalled());
    expect(results.mock.lastCall![2].own).toMatchObject({ reference: "A book", test: { ran: null } });
  });

  it("shows what R printed when the result has no number", async () => {
    start();
    vi.spyOn(api, "getRJob").mockResolvedValue({ id: "J", outcome: { type: "script", value: { ...found("1"), blocks: [{ type: "text", text: "Only words", leftOut: 0 }] } } } as never);
    await openStrange(strange({ values: { y: { mode: "columns", columns: ["score"] } }, own: { does: "", reference: "", limits: "", test: { table: "A\n1", values: { y: { mode: "columns", columns: ["A"] } }, expected: [], ran: null } } }));
    click("I read the code and want to use it");
    click("Run the test case");
    fireEvent.click(await screen.findByRole("button", { name: "What R printed for the test case" }));
    expect(screen.getByText("Only words")).toBeVisible();
    expect(document.querySelector(".cs-method")).toHaveTextContent("R gave no number that can be compared");
  });

  it("asks before what was written about a method is lost", async () => {
    start();
    answers("3.82925");
    render(<Thesis from={[]} />);
    await writeOne();
    click("Another command");
    expect(screen.getByRole("dialog")).toHaveTextContent("Close without saving?");
    click("Cancel");
    const saveAs = (name: string) => {
      click("Save this screen");
      fireEvent.change(screen.getByRole("textbox", { name: "Name of the screen" }), { target: { value: name } });
      click("Save");
    };
    saveAs("Quade");
    // The same screen again takes its own place, also after a change.
    type("Its source", "A book, p. 376");
    saveAs("Quade");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(kept.map((s) => s.own!.reference)).toEqual(["A book, p. 376"]);
    click("Another command");

    // A new screen under the same name would take the old one away.
    fireEvent.click(await screen.findByRole("button", { name: "Quade Test stats::quade.test" }));
    await screen.findByRole("button", { name: "Run" });
    saveAs("Quade");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Replace");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(kept.map((s) => s.own?.reference)).toEqual(["A book, p. 376"]);
    fireEvent.change(screen.getByRole("textbox", { name: "Name of the screen" }), { target: { value: "Two" } });
    click("Save");
    expect(kept.map((s) => s.title)).toEqual(["Quade", "Two"]);
    click("Another command");

    // This computer has it too, so taking it out of the thesis loses nothing. After that it is the only one.
    fireEvent.click(await screen.findByRole("button", { name: "Take Quade out of the thesis" }));
    expect(kept.map((s) => s.title)).toEqual(["Two"]);
    fireEvent.click(document.querySelector<HTMLElement>(".cs-saved .btn-sm[aria-label*='Quade']")!);
    expect(screen.getByRole("dialog")).toHaveTextContent("are kept nowhere else");
    click("Delete it");
    expect(screen.queryByText("Quade")).toBeNull();
  });

  it("whose example ended after the page was loaded again is still no result of the thesis, also when it failed", async () => {
    const ran = start();
    vi.spyOn(api, "getRJob").mockResolvedValue({ id: "J", outcome: null } as never);
    const before = renderHook(() => useScripts({ onResult: results }));
    await act(() => before.result.current.runCase("the example"));
    before.unmount();
    ran.mockRejectedValue("data_error|r_busy|");
    vi.spyOn(api, "getRJob").mockResolvedValue({ id: "J", outcome: { type: "script", value: { ...found("3.8"), status: "error", blocks: [{ type: "text", text: "Half of it", leftOut: 0 }] } } } as never);
    const { result } = renderHook(() => useScripts({ onResult: results }));
    await act(() => result.current.run("1", null));
    await waitFor(() => expect(result.current.shown).toMatchObject({ isCase: true, code: "the example" }));
    expect(results).not.toHaveBeenCalled();
  });
});
