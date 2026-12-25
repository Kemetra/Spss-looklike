import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { api } from "../api/client";
import type { DataAnalysisResult, RCode } from "../types/dataAnalysis";
import type { AnalysisItem } from "./outputs";
import { RCodePanel } from "./RCodePanel";

const result = (value: number) => ({ rowsUsed: 9, tables: [{ id: "t", rows: [{ cells: [value] }] }] }) as unknown as DataAnalysisResult;
const work = { source: { type: "file", path: "C:\\data\\a.csv" }, sheet: null, encoding: null, sha256: "abc", preparation: null };
const item = { id: "1", kind: "analysis", result: result(1.5), made: { work, request: { analysis: "correlation" }, followUp: null } } as unknown as AnalysisItem;
const code: RCode = { code: "cor.test(x, y)", numbers: 12, same: 12, readable: true, result: result(1.5) };
const open = (entry = item) => render(<RCodePanel item={entry} title="Result" onClose={() => {}} />);

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("R code of a result", () => {
  it("asks for the file and the choices behind the result, and shows the code that agreed", async () => {
    const ask = vi.spyOn(api, "rCode").mockResolvedValue(code);
    open();
    expect(await screen.findByText(/all 12 numbers are the same/)).toBeInTheDocument();
    expect(screen.getByLabelText("The code")).toHaveTextContent("cor.test(x, y)");
    expect(ask.mock.calls[0][0]).toMatchObject({ path: "C:\\data\\a.csv", sha256: "abc", locale: "en", request: { analysis: "correlation" } });
    expect(screen.queryByText(/calculates other numbers now/)).toBeNull();
    expect(screen.queryByText(/own calculation functions/)).toBeNull();
  });

  it("does not hand over code that missed a number", async () => {
    vi.spyOn(api, "rCode").mockResolvedValue({ ...code, same: 11 });
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent("only 11 of 12");
    expect(screen.queryByLabelText("The code")).toBeNull();
    expect(screen.queryByText("Copy the code")).toBeNull();
  });

  it("says when the saved result holds other numbers than the app gives now", async () => {
    vi.spyOn(api, "rCode").mockResolvedValue({ ...code, result: result(1.6), readable: false });
    open();
    expect(await screen.findByText(/calculates other numbers now/)).toBeInTheDocument();
    expect(screen.getByText(/own calculation functions/)).toBeInTheDocument();
  });

  it("explains a changed file, a missing file and a result without its choices", async () => {
    const ask = vi.spyOn(api, "rCode").mockRejectedValue("data_error|source_changed|");
    open().unmount();
    open();
    expect(await screen.findByText(/has changed since this result/)).toBeInTheDocument();
    ask.mockRejectedValue("data_error|file_not_found|x");
    open();
    expect(await screen.findByText(/not in its place/)).toHaveTextContent("a.csv");
    ask.mockClear();
    open({ ...item, made: null });
    expect(screen.getByText(/before the app kept the choices/)).toBeInTheDocument();
    expect(ask).not.toHaveBeenCalled();
  });

  it("copies the code, and offers saving only in the desktop app", async () => {
    vi.spyOn(api, "rCode").mockResolvedValue(code);
    open();
    await screen.findByLabelText("The code");
    expect(screen.queryByText("Save the code and its data")).toBeNull();
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    fireEvent.click(screen.getByText("Copy the code"));
    expect(await screen.findByText(/The code was copied/)).toBeInTheDocument();
  });
});
