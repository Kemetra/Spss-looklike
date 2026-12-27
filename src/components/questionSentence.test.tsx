import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { AnalysisKind, DataColumn } from "../types/dataAnalysis";
import { SENTENCES, namesShown, questionOf } from "../views/questionSentence";
import { DotColumn } from "./DotColumn";
import { QuestionSentence, type Place } from "./QuestionSentence";

const column = (key: string, name: string, more: Partial<DataColumn> = {}): DataColumn => ({ key, name, description: null, kind: "numeric", valid: 10, missing: 0, distinct: 5, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...more });
const COLUMNS = [column("V1", "Satisfaction"), column("V2", "نوع الدراسة"), column("V3", "Age")];
const place = (more: Partial<Place> = {}): Place => ({ label: "The groups", options: COLUMNS, value: [], onChange: () => {}, ...more });
const show = (kind: AnalysisKind, places: Partial<Record<"outcome" | "group" | "chosen", Place>>) =>
  render(
    <I18nProvider initialLocale="en">
      <QuestionSentence words={questionOf(kind, "en")!} places={{ outcome: place({ label: "The number" }), group: place(), chosen: place({ label: "Columns" }), ...places }} />
    </I18nProvider>,
  );

describe("the question as a sentence", () => {
  it("has the same places in both languages, and none for an analysis that needs a form", () => {
    for (const kind of Object.keys(SENTENCES) as AnalysisKind[]) {
      const slots = (["ar", "en"] as const).map((l) => questionOf(kind, l)!.flatMap((w) => ("slot" in w ? [w.slot] : [])).sort());
      expect(slots[0]).toEqual(slots[1]);
      expect(slots[0].length).toBeGreaterThan(0);
    }
    expect(questionOf("compare_groups", "en")).toEqual([{ text: "Does " }, { slot: "outcome" }, { text: " differ by " }, { slot: "group" }, { text: "?" }]);
    expect(questionOf("sem", "ar")).toBeNull();
  });

  it("names three columns, or two and how many more", () => {
    expect(namesShown(["a", "b", "c"])).toEqual({ names: ["a", "b", "c"], more: 0 });
    expect(namesShown(["a", "b", "c", "d", "e", "f"])).toEqual({ names: ["a", "b"], more: 4 });
    show("correlation", { chosen: place({ value: ["V1", "V2", "V3"] }) });
    expect(document.querySelector(".qs")?.textContent).toBe("How are Satisfaction, نوع الدراسة and Age related?");
    expect(document.querySelectorAll(".qs-slot bdi")).toHaveLength(3);
  });

  it("asks for a column, takes it with the keyboard, and gives the focus back", () => {
    const onChange = vi.fn();
    show("compare_groups", { group: place({ onChange }) });
    const slot = screen.getByRole("button", { name: "The groups: choose a column" });
    fireEvent.click(slot);
    const list = screen.getByRole("listbox", { name: "The groups" });
    expect(document.activeElement).toBe(list);
    fireEvent.keyDown(list, { key: "ArrowDown" });
    fireEvent.keyDown(list, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith(["V2"]);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(slot);
  });

  it("closes with Escape and with a press elsewhere, and changes nothing", () => {
    const onChange = vi.fn();
    show("compare_groups", { group: place({ onChange }) });
    const slot = screen.getByRole("button", { name: /^The groups/ });
    fireEvent.click(slot);
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(slot);
    fireEvent.click(slot);
    act(() => void document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("searches a long list", () => {
    const many = Array.from({ length: 12 }, (_, i) => column(`V${i}`, `Question ${i}`));
    const onChange = vi.fn();
    show("compare_groups", { group: place({ options: many, onChange }) });
    fireEvent.click(screen.getByRole("button", { name: /^The groups/ }));
    const box = screen.getByRole("combobox");
    fireEvent.change(box, { target: { value: "11" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith(["V11"]);
  });

  it("ticks several columns, and keeps their list open", () => {
    const onChange = vi.fn();
    show("correlation", { chosen: place({ label: "Columns", value: ["V1"], onChange }) });
    fireEvent.click(screen.getByRole("button", { name: "Columns: Satisfaction" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("checkbox", { name: "Age" }));
    expect(onChange).toHaveBeenCalledWith(["V1", "V3"]);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("the answers before an analysis", () => {
  const drawn = (c: DataColumn) => render(<I18nProvider initialLocale="en"><DotColumn column={c} /></I18nProvider>).container;
  const answers = (n: number, count: number) => Array.from({ length: n }, (_, i) => ({ value: i + 1, text: String(i + 1), count }));
  it("are one dot for each person, and bars for many", () => {
    expect(drawn(column("V1", "A", { answers: answers(5, 4) })).querySelectorAll("circle")).toHaveLength(20);
    const crowd = drawn(column("V1", "A", { answers: answers(5, 100) }));
    expect([crowd.querySelectorAll("circle").length, crowd.querySelectorAll("rect").length]).toEqual([0, 5]);
  });
  it("in words stand under their names, and unknown ones are said by their ends", () => {
    expect(drawn(column("V1", "A", { kind: "text", answers: [{ value: 1, text: "Online", count: 3 }] })).textContent).toContain("Online3");
    expect(drawn(column("V1", "A", { low: 1.5, high: 9 })).textContent).toContain("1.5");
  });
});
