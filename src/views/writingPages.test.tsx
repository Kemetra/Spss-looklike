import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { assistantText } from "../i18n/assistant";
import type { AiReply } from "../types/ai";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER, newLink, type Chapter } from "./chapter";
import { ChapterView } from "./ChapterView";
import type { AnalysisItem, OutputItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import type { ChangeSession } from "./useMapChange";
import type { useOutputs } from "./useOutputs";
import { vivaQuestions } from "./viva";
import { VivaView } from "./VivaView";

/** Real results of the app's own sample questionnaire, which holds invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
const item = (id: string): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: results[id] });
const ITEMS = [item("welch"), item("anova")];
const none = () => {};

const chapterPage = (chapter: Chapter | null, items = ITEMS) => {
  const outputs = { items, chapter, setChapter: none, shelf: { open: null } } as unknown as ReturnType<typeof useOutputs>;
  return render(<ChapterView outputs={outputs} data={null} change={{} as ChangeSession} busy={false} at={null} onShown={none} onShowResult={none} onBack={none} onChooser={none} onMap={none} onData={none} onRows={none} />).container;
};
const vivaPage = (items: OutputItem[], at: string | null) => {
  const outputs = { items, chapter: null, viva: {}, setViva: none } as unknown as ReturnType<typeof useOutputs>;
  return render(<VivaView outputs={outputs} lines={null} at={at} onGoTo={none} onShowResult={none} onBack={none} />).container;
};
const filled = (page: HTMLElement) => [...page.querySelectorAll(".btn-primary")].map((b) => b.textContent);

beforeEach(() => {
  localStorage.setItem("thesis-studio-locale", "en");
  vi.spyOn(api, "isTauri").mockReturnValue(true);
});

describe("the pages for writing the thesis", () => {
  it("have one head, with the way back above the title", () => {
    const head = chapterPage(null).querySelector(".page-header")!;
    expect(head.querySelector("h1")!.textContent).toBe("Results chapter");
    expect(head.querySelector("button")!.textContent).toBe("Back to Thesis");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("fill one button only: the step that comes next", () => {
    const hypotheses = ["Female and male students differ in satisfaction", "Satisfaction differs between study years"].map((text, i) => ({ id: "ab"[i], text, kind: "research" as const, results: [], comment: "" }));
    expect(filled(chapterPage({ ...NEW_CHAPTER, hypotheses }))).toEqual(["Link the chosen ones (2)"]);
  });

  it("fill the next question of the viva, and saving after the last one", () => {
    expect(filled(vivaPage(ITEMS, null))).toEqual(["Next"]);
    const last = vivaQuestions(ITEMS, null, "en").at(-1)!.id;
    expect(filled(vivaPage(ITEMS, last))).toEqual(["Save in Word"]);
  });

  it("say in the viva room what is missing, under the same head", () => {
    const page = vivaPage([], null);
    expect(page.querySelector(".stack-page > .page-header h1")!.textContent).toBe("Viva room");
    expect(page.querySelector(".callout-warn")).not.toBeNull();
  });

  describe("with the assistant on", () => {
    /** A right number on the wrong variable. */
    const wrong = [{ text: "Mean interaction had an effect (B = 0.476).", unverified: false }];
    const asked = async (button: string, reply: AiReply) => {
      vi.spyOn(api, "aiPreview").mockResolvedValue({ instructions: "", content: "" });
      vi.spyOn(api, "aiAsk").mockResolvedValue(reply);
      fireEvent.click(screen.getByText(button));
      const send = await screen.findByRole("button", { name: "Send" });
      await waitFor(() => expect(send).toBeEnabled());
      fireEvent.click(send);
    };
    beforeEach(() => localStorage.setItem("thesis-studio-ai", JSON.stringify({ on: true })));

    it("hold what it says about a chapter against the results of the chapter", async () => {
      const hypotheses = [{ id: "a", text: "Ease affects satisfaction", kind: "research" as const, results: [newLink("regression")], comment: "" }];
      chapterPage({ ...NEW_CHAPTER, hypotheses }, [...ITEMS, item("regression")]);
      if (!screen.queryByText("Check the text")) fireEvent.click(screen.getByText(assistantText.en.review.title));
      await asked("Check the text", { type: "review", findings: [{ paragraph: 1, quote: "x", kind: "number", why: [], better: wrong }], dropped: 0 });
      await waitFor(() => expect(screen.getAllByRole("alert").map((a) => a.textContent).join()).toContain("and not for “Mean interaction”"));
    });

    it("hold what the examiner says against the results behind the question", async () => {
      const items = [item("regression")];
      const question = vivaQuestions(items, null, "en").find((q) => q.evidence.some((e) => e.source?.id === "regression"))!;
      const outputs = { items, chapter: null, viva: { [question.id]: { text: "Both matter." } }, setViva: none } as unknown as ReturnType<typeof useOutputs>;
      render(<VivaView outputs={outputs} lines={null} at={question.id} onGoTo={none} onShowResult={none} onBack={none} />);
      await asked("Show my answer to the examiner", { type: "examine", comment: wrong, missing: [], next: [] });
      expect(await screen.findByText(/could not check for sure.*B = 0.476/)).toBeInTheDocument();
    });
  });
});
