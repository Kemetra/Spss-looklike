import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { loadAiSettings, resultForAi, saveAiSettings } from "../ai";
import { api } from "../api/client";
import { explainAiError } from "../i18n/ai";
import type { AiReply, AiTask } from "../types/ai";
import type { DataColumn } from "../types/dataAnalysis";
import { AiResult } from "./AiResult";
import { AiSettings } from "./AiSettings";
import { AiSuggest } from "./AiSuggest";

const column = (key: string, name: string): DataColumn => ({
  key,
  name,
  description: null,
  kind: "numeric",
  valid: 10,
  missing: 0,
  distinct: 5,
  strayText: ["ROW-MARKER"],
  categorical: false,
  labelled: false,
  suspectCodes: [99], answers: [{ value: 99, text: "99", count: 1 }], origin: null,
});

const on = { ...loadAiSettings(), on: true };
const result = { title: "Result", tables: [{ title: "T", columns: ["t"], rows: [{ label: "x", cells: ["2.13"] }] }], notes: [] };

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.spyOn(api, "aiPreview").mockResolvedValue({ instructions: "rules", content: "data" });
});

describe("AI assistant", () => {
  it("is off at first and asks the backend for nothing", () => {
    const hasKey = vi.spyOn(api, "aiHasKey");
    render(<AiSettings />);
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.queryByLabelText("Service")).toBeNull();
    expect(hasKey).not.toHaveBeenCalled();
  });

  it("never writes the key to browser storage", async () => {
    saveAiSettings(on);
    vi.spyOn(api, "aiHasKey").mockResolvedValue(false);
    const save = vi.spyOn(api, "aiSaveKey").mockResolvedValue(null);
    render(<AiSettings />);
    fireEvent.change(screen.getByLabelText("API key"), { target: { value: "SECRET" } });
    fireEvent.click(screen.getByText("Save the key"));
    await screen.findByText("Delete the key");
    expect(save).toHaveBeenCalledWith("gemini", "SECRET");
    expect(JSON.stringify({ ...localStorage })).not.toContain("SECRET");
  });

  it("sends column names only, and only after Send", async () => {
    const reply: AiReply = { type: "suggestion", analysis: "correlation", outcome: null, group: null, variables: ["V1", "V2"], reason: "why" };
    const ask = vi.spyOn(api, "aiAsk").mockResolvedValue(reply);
    const onSuggestion = vi.fn(() => true);
    render(
      <AiSuggest settings={on} columns={[column("V1", "Age"), column("V2", "Score")]} analyses={[{ id: "correlation", purpose: "p" }]} onSuggestion={onSuggestion} />,
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "related?" } });
    fireEvent.click(screen.getByText("Continue"));
    const send = screen.getByRole("button", { name: "Send" });
    await waitFor(() => expect(send).toBeEnabled());
    expect(ask).not.toHaveBeenCalled();
    fireEvent.click(send);
    await screen.findByText("why");
    const task: AiTask = ask.mock.calls[0][1];
    expect(JSON.stringify(task)).toContain("Age");
    expect(JSON.stringify(task)).not.toMatch(/ROW-MARKER|99/);
    expect(onSuggestion).toHaveBeenCalledWith(reply);
  });

  it("ignores a reply that arrives after the person stopped waiting", async () => {
    let answer: (r: AiReply) => void = () => {};
    vi.spyOn(api, "aiAsk").mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<AiResult settings={on} result={result} included={null} onInclude={() => {}} />);
    fireEvent.click(screen.getByText("Explain this result"));
    const send = screen.getByRole("button", { name: "Send" });
    await waitFor(() => expect(send).toBeEnabled());
    fireEvent.click(send);
    fireEvent.click(await screen.findByText("Stop waiting"));
    answer({ type: "text", segments: [{ text: "late", unverified: false }] });
    await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
    expect(screen.queryByText("late")).toBeNull();
  });

  it("warns about a number that is not in the result, and adds a draft to Word only when asked", async () => {
    const segments = [
      { text: "t = -1.4, range 1-5, d was ", unverified: false },
      { text: "0.77", unverified: true },
    ];
    vi.spyOn(api, "aiAsk").mockResolvedValue({ type: "text", segments });
    const onInclude = vi.fn();
    render(<AiResult settings={on} result={result} included={null} onInclude={onInclude} />);
    fireEvent.click(screen.getByText("Draft the paragraph"));
    const send = screen.getByRole("button", { name: "Send" });
    await waitFor(() => expect(send).toBeEnabled());
    fireEvent.click(send);
    expect(await screen.findByRole("alert")).toHaveTextContent("0.77");
    expect(onInclude).not.toHaveBeenCalledWith("t = \u200e-1.4, range 1-5, d was 0.77");
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onInclude).toHaveBeenLastCalledWith("t = \u200e-1.4, range 1-5, d was 0.77");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "d was 0.7" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("leaves the file name out of what is sent", () => {
    const sent = resultForAi(
      { locale: "ar", title: "ع", paragraphs: ["\u200ep = .03\u200e"], tables: [], footnotes: ["used 20", "File: secret.xlsx, abc"] },
      "secret.xlsx",
    );
    expect(sent.notes).toEqual(["p = .03", "used 20"]);
  });

  it("explains failures in both languages and says the app still works", () => {
    expect(explainAiError("ai_error|quota|", "ar")).toContain("رصيد");
    expect(explainAiError(new Error("ai_error|service|418"), "en")).toContain("418");
    expect(explainAiError("anything", "en")).toContain("works as usual");
  });
});
