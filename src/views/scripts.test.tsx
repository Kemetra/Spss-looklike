import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import { api } from "../api/client";
import { RText } from "../components/RText";
import { SUGGESTED_LIBRARIES } from "../i18n/scripts";
import type { DatasetSummary } from "../types/dataAnalysis";
import type { JobOutcome, ScriptBlock, ScriptResult } from "../types/scripts";
import { ScriptsView, columnInR, dataInR } from "./ScriptsView";
import { useScripts } from "./useScripts";

const result = (blocks: ScriptBlock[], status: ScriptResult["status"] = "finished"): JobOutcome => ({
  type: "script",
  value: {
    status, blocks, shortened: false, files: [], scriptSha256: "", fileName: null, sheet: null, fileSha256: null,
    rVersion: "4.6.2", libraries: [], ranAt: "2026-12-25T10:00:00Z",
  },
});

const finishWith = (outcome: JobOutcome) =>
  vi.spyOn(api, "getRJob").mockResolvedValue({ id: "1", kind: "script", seconds: 1, output: "", outcome });

const added = vi.fn();
const Page = () => <ScriptsView session={useScripts({ onResult: added })} onShowOutputs={() => {}} data={null} onOpenData={() => {}} />;
const editor = () => EditorView.findFromDOM(screen.getByRole("textbox", { name: /R script/ }))!;
const write = (code: string) =>
  act(() => editor().dispatch({ changes: { from: 0, to: editor().state.doc.length, insert: code } }));

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("R scripts", () => {
  it("runs nothing until Run, then shows the output and marks it old after an edit", async () => {
    const start = vi.spyOn(api, "startScript").mockResolvedValue(null);
    finishWith(result([{ type: "text", text: "[1] 2", leftOut: 0 }]));
    render(<Page />);
    write("1 + 1");
    expect(start).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Run the script"));
    expect(await screen.findByText("[1] 2")).toBeVisible();
    expect(start).toHaveBeenCalledWith("1 + 1", null);
    expect(screen.queryByText(/changed after this result/)).toBeNull();
    write("1 + 2");
    expect(screen.getByText(/changed after this result/)).toBeVisible();
  });

  it("hands each finished result over once, with the code that ran", async () => {
    added.mockClear();
    vi.spyOn(api, "startScript").mockResolvedValue(null);
    finishWith(result([{ type: "text", text: "[1] 3", leftOut: 0 }]));
    render(<Page />);
    write("1 + 2");
    fireEvent.click(screen.getByText("Run the script"));
    write("1 + 9");
    await screen.findByText("[1] 3");
    expect(added.mock.calls.map(([code, r]) => [code, r.status])).toEqual([["1 + 2", "finished"]]);
    expect(screen.getByText("Added to the output list.")).toBeVisible();
  });

  it("keeps the text between sessions", () => {
    const first = render(<Page />);
    write("mean(1:3)");
    first.unmount();
    render(<Page />);
    expect(editor().state.doc.toString()).toBe("mean(1:3)");
  });

  it("begins with a script that runs as it stands, with a file and without one", () => {
    const text = () => editor().state.doc.toString();
    const Opening = ({ data }: { data: DatasetSummary | null }) => <ScriptsView session={useScripts()} onShowOutputs={() => {}} data={data} onOpenData={() => {}} />;
    const page = render(<Opening data={null} />);
    // Without a file `data` is a function of R, and its summary says nothing about anybody.
    expect(text()).toMatch(/^mean\(/m);
    expect(text()).not.toContain("data");
    page.rerender(<Opening data={{ fileName: "a.csv", token: "1", columns: [] } as unknown as DatasetSummary} />);
    expect(text()).toContain("summary(data)");
  });

  it("offers the library a script is missing", async () => {
    vi.spyOn(api, "startScript").mockResolvedValue(null);
    vi.spyOn(api, "listLibraries").mockResolvedValue([]);
    const install = vi.spyOn(api, "startLibraryJob").mockResolvedValue(null);
    finishWith(result([{ type: "error", line: 2, missingLibrary: "psych", text: "there is no package" }], "error"));
    render(<Page />);
    write("x <- 1\nlibrary(psych)");
    fireEvent.click(screen.getByText("Run the script"));
    expect(await screen.findByText("Error in line 2")).toBeVisible();
    expect(screen.getByText("library(psych)", { selector: "pre" })).toBeVisible();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Install .*psych/ }));
    });
    expect(install).toHaveBeenCalledWith("install", ["psych"]);
  });

  it("installs one library, all missing ones, and updates", async () => {
    const own = { name: "psych", version: "2.6", own: true, withApp: false };
    vi.spyOn(api, "listLibraries").mockResolvedValue([own]);
    const start = vi.spyOn(api, "startLibraryJob").mockResolvedValue(null);
    finishWith({ type: "libraries", value: { installed: [], failed: [], unknown: [], stopped: false, log: "" } });
    render(<Page />);
    fireEvent.click(screen.getByRole("tab", { name: "R libraries" }));
    await screen.findByText("2.6");
    const press = async (name: string) => {
      const before = start.mock.calls.length;
      await waitFor(() => expect(screen.getByRole("button", { name })).toBeEnabled());
      fireEvent.click(screen.getByRole("button", { name }));
      await waitFor(() => expect(start.mock.calls.length).toBe(before + 1));
      await screen.findByText("Everything is already up to date.");
    };
    await press("Install lavaan");
    expect(start).toHaveBeenLastCalledWith("install", ["lavaan"]);
    const missing = SUGGESTED_LIBRARIES.map((s) => s.name).filter((n) => n !== "psych");
    await press(`Install all (${missing.length})`);
    expect(start).toHaveBeenLastCalledWith("install", missing);
    await press("Update the libraries");
    expect(start.mock.lastCall?.[0]).toBe("update");
  });

  it("says which libraries came with the app", async () => {
    const all = SUGGESTED_LIBRARIES.map((s) => ({ name: s.name, version: "1.0", own: s.name === "psych", withApp: s.name !== "psych" }));
    const list = vi.spyOn(api, "listLibraries").mockResolvedValue(all);
    const page = render(<Page />);
    fireEvent.click(screen.getByRole("tab", { name: "R libraries" }));
    // A newer copy that the person asked for is theirs.
    expect(await screen.findAllByText("Came with the app")).toHaveLength(all.length - 1);
    expect(screen.getByText(/came with the app and are ready/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Install all/ })).toBeNull();
    page.unmount();

    list.mockResolvedValue(all.map((l) => ({ ...l, own: false, withApp: false })));
    render(<Page />);
    fireEvent.click(screen.getByRole("tab", { name: "R libraries" }));
    expect(await screen.findAllByText("From your own R")).toHaveLength(all.length);
    expect(screen.queryByText(/came with the app/)).toBeNull();
  });

  it("keeps the numbers after an Arabic name in their order", () => {
    const { container } = render(<RText text={"`الرضا الوظيفي`  0.61  0.06\nالعمر  النوع"} />);
    expect([...container.querySelectorAll("bdi")].map((b) => b.textContent)).toEqual(["الرضا الوظيفي", "العمر", "النوع"]);
    expect(container.textContent).toBe("`الرضا الوظيفي`  0.61  0.06\nالعمر  النوع");
  });

  it("calls the columns of an SPSS file as the file does", () => {
    const [asked, plain] = [{ key: "V1", name: "Is it easy?", code: "q1" }, { key: "V2", name: "age", description: "Age now" }];
    const inR = (...columns: object[]) => dataInR({ columns } as never).columns;
    expect(inR(asked, plain)).toEqual([{ ...asked, name: "q1", description: "Is it easy?", code: undefined }, plain]);
    // Another column has that name already, such as an axis.
    expect(inR(asked, { key: "S1", name: "q1" })[0]).toEqual(asked);
  });

  it("writes column names the way R reads them", () => {
    expect(columnInR("age")).toBe("data$age");
    expect(columnInR("الدرجة النهائية")).toBe("data$`الدرجة النهائية`");
    expect(columnInR("a`b")).toBe("data$`a\\`b`");
  });
});
