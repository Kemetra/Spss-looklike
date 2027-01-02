import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Hypothesis } from "../views/chapter";
import type { Yours } from "../views/chapterNeeds";
import { ChapterNeeds, countNeeds } from "./ChapterNeeds";

const NOTHING: Yours = { untested: [], unfit: [], impossible: [], unsettled: [], rows: [], direction: [], open: [], nothing: [], which: [], reread: [], reasons: [], words: [], methods: [] };
const notNeeded = vi.fn();
const show = (old: boolean, yours = NOTHING) =>
  render(<ChapterNeeds found={null} old={old} yours={yours} nameOf={() => "Hypothesis 1"} busy={false} onAdd={vi.fn()} onChoose={vi.fn()} onAsk={null} onReason={vi.fn()} onWrite={vi.fn()} onNotNeeded={notNeeded} onData={vi.fn()} onRows={vi.fn()} />);

describe("a chapter whose results are not of the open data", () => {
  it("asks for their file, and says nothing of what it cannot know", () => {
    show(false);
    expect(screen.getByRole("button", { name: "My data" })).toBeInTheDocument();
    expect(screen.queryByText(/The chapter has all/)).toBeNull();
  });

  it("does not ask for an older file after new answers came", () => {
    const { container } = show(true);
    expect(container).toBeEmptyDOMElement();
  });

  it("still says then what only the person can add", () => {
    show(true, { ...NOTHING, untested: [{ id: "h", text: "x", kind: "research", results: [], comment: "" } satisfies Hypothesis] });
    expect(screen.getByText("Hypothesis 1 has no result")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "My data" })).toBeNull();
  });

  it("names a method that the plan promised, in the words of the plan, until it is not needed", () => {
    show(true, { ...NOTHING, methods: [{ id: "anova", text: "One-way ANOVA compares the regions.", section: "Data analysis", off: false, state: "missing", instead: [] }] });
    expect(screen.getByText(/no result of the chapter is one: One-way analysis of variance/)).toBeInTheDocument();
    expect(screen.getByText("One-way ANOVA compares the regions.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "It is not needed: One-way analysis of variance" }));
    expect(notNeeded).toHaveBeenCalledWith("anova");
  });

  it("names the sentences that may be a null hypothesis, and those that seem to compare", () => {
    const h: Hypothesis = { id: "h", text: "x", kind: "research", results: [], comment: "" };
    const yours = { ...NOTHING, nothing: [h], which: [h] };
    show(true, yours);
    expect(screen.getByText("Is it a null hypothesis? Hypothesis 1")).toBeInTheDocument();
    expect(screen.getByText("Which way does it go? Hypothesis 1")).toBeInTheDocument();
    expect(countNeeds([], yours)).toBe(2);
  });
});
