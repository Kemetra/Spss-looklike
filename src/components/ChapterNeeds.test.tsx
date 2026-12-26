import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Hypothesis } from "../views/chapter";
import type { Yours } from "../views/chapterNeeds";
import { ChapterNeeds } from "./ChapterNeeds";

const NOTHING: Yours = { untested: [], direction: [], reasons: [], words: [] };
const show = (old: boolean, yours = NOTHING) =>
  render(<ChapterNeeds found={null} old={old} yours={yours} nameOf={() => "Hypothesis 1"} busy={false} onAdd={vi.fn()} onChoose={vi.fn()} onAsk={null} onReason={vi.fn()} onWrite={vi.fn()} onData={vi.fn()} />);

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
});
