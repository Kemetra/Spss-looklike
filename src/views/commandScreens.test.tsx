import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { api } from "../api/client";
import type { CommandForm } from "../types/commands";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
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
