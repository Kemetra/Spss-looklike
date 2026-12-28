import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { loadAiSettings, resultForAi, saveAiSettings } from "../ai";
import { api } from "../api/client";
import { explainAiError } from "../i18n/ai";
import type { AiReply } from "../types/ai";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import type { AnalysisItem } from "../views/outputs";
import sample from "../views/testData/sampleResults.json";
import { AiResult } from "./AiResult";
import { AiSettings } from "./AiSettings";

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

  it("ignores a reply that arrives after the person stopped waiting", async () => {
    let answer: (r: AiReply) => void = () => {};
    vi.spyOn(api, "aiAsk").mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<AiResult settings={on} result={result} source={[]} included={null} onInclude={() => {}} />);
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
    render(<AiResult settings={on} result={result} source={[]} included={null} onInclude={onInclude} />);
    fireEvent.click(screen.getByText("Draft the paragraph"));
    const send = screen.getByRole("button", { name: "Send" });
    await waitFor(() => expect(send).toBeEnabled());
    fireEvent.click(send);
    expect(await screen.findByRole("alert")).toHaveTextContent("0.77");
    expect(onInclude).not.toHaveBeenCalledWith("t = \u200e-1.4, range 1-5, d was 0.77");
    fireEvent.click(screen.getByRole("checkbox"));
    // The draft keeps who wrote it, and that the person changed it since.
    const by = { service: "gemini", model: "gemini-3.8-flash", at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) };
    expect(onInclude).toHaveBeenLastCalledWith("t = \u200e-1.4, range 1-5, d was 0.77", by);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "d was 0.7" } });
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onInclude).toHaveBeenLastCalledWith("d was 0.7", { ...by, edited: true });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  describe("a number of another variable", () => {
    /** Ease has B = 0.476, and interaction 0.137. */
    const regression = { id: "a", kind: "analysis", title: null, addedAt: "", result: (sample as unknown as Record<string, DataAnalysisResult>).regression, aiDraft: null, made: null } as AnalysisItem;
    const said = async (button: string, text: string) => {
      vi.spyOn(api, "aiAsk").mockResolvedValue({ type: "text", segments: [{ text, unverified: false }] });
      render(<AiResult settings={on} result={result} source={[regression]} included={null} onInclude={() => {}} />);
      fireEvent.click(screen.getByText(button));
      const send = screen.getByRole("button", { name: "Send" });
      await waitFor(() => expect(send).toBeEnabled());
      fireEvent.click(send);
      await waitFor(() => expect(screen.queryByText("Waiting for the reply...")).toBeNull());
    };

    it("is told in an explanation, with whose it is", async () => {
      await said("Explain this result", "Mean interaction had a strong effect (B = 0.476).");
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("This does not fit your results.");
      expect(alert).toHaveTextContent(/for “Mean ease” and “Mean satisfaction”, and not for “Mean interaction”/);
    });

    it("is told in a draft until the person corrects it", async () => {
      await said("Draft the paragraph", "Mean interaction had a strong effect (B = 0.476).");
      await screen.findByRole("alert");
      const field = screen.getByRole("textbox");
      fireEvent.change(field, { target: { value: "Mean ease had a strong effect (B = 0.476)." } });
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
      expect(screen.queryByText(/could not check for sure/)).toBeNull();
      fireEvent.change(field, { target: { value: "The effect was strong (B = 0.476)." } });
      expect(await screen.findByText(/could not check for sure.*B = 0.476.*it is for “Mean ease”/)).toBeInTheDocument();
    });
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
    expect(explainAiError("ai_error|offline|", "en", "local")).not.toContain("internet");
    expect(explainAiError("anything", "en")).toContain("works as usual");
  });
});
