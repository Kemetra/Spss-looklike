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
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("stats::quade.test(system('whoami'))");
    expect(alert).toHaveTextContent("stats::quade.test(unlink('x'))");
    for (const name of ["Run", "Run the test case", "Save this screen"]) expect(screen.queryByRole("button", { name })).toBeNull();
    // Another choice does not make it known.
    click(/^Another command/);
    fireEvent.click(await screen.findByRole("button", { name: /^From somebody/ }));
    expect(screen.queryByRole("button", { name: "Run" })).toBeNull();
    expect(ran).not.toHaveBeenCalled();
    click("I read the code and want to use it");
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
    expect(screen.getByRole("alert")).not.toHaveTextContent("unlink");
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

  it("whose example ended after the page was loaded again is still no result of the thesis", async () => {
    vi.spyOn(api, "startScript").mockRejectedValue("data_error|r_busy|");
    answers("3.8");
    const { result } = renderHook(() => useScripts({ onResult: results }));
    await act(() => result.current.run("1", null));
    await waitFor(() => expect(result.current.shown?.isCase).toBe(true));
    expect(results).not.toHaveBeenCalled();
  });
});
