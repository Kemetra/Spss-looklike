// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { DataColumn } from "../types/dataAnalysis";
import { StrayWords } from "./MendAnswers";

afterEach(cleanup);

const onMend = vi.fn();
const show = (words: DataColumn["strayText"], before?: { text: string; value: number | null }[]) =>
  render(
    <I18nProvider>
      <StrayWords column={{ key: "V1", name: "age" } as DataColumn} words={words} before={before} busy={false} onMend={onMend} />
    </I18nProvider>,
  );

it("offers the numbers that the app read beside their unit, and keeps what the person types instead", () => {
  show([{ text: "39 years", count: 2, number: 39 }, { text: "4O years", count: 1 }]);
  const [first, second] = screen.getAllByRole("textbox") as HTMLInputElement[];
  expect([first.value, second.value]).toEqual(["39", ""]);
  fireEvent.change(first, { target: { value: "" } });
  expect(first.value).toBe("");
  fireEvent.change(second, { target: { value: "40" } });
  fireEvent.click(screen.getByRole("button"));
  expect(onMend).toHaveBeenLastCalledWith({ type: "numbers", column: "V1", answers: [{ text: "39 years", value: null }, { text: "4O years", value: 40 }] });
});

it("folds a long list in which every number was read, so that one press is enough", () => {
  show(Array.from({ length: 30 }, (_, i) => ({ text: `${20 + i} years`, count: 1, number: 20 + i })));
  expect(document.querySelector("details")?.open).toBe(false);
  fireEvent.click(screen.getByRole("button"));
  const { answers } = onMend.mock.lastCall![0];
  expect([answers.length, answers[0]]).toEqual([30, { text: "20 years", value: 20 }]);
});

it("asks first about the words that came with new answers, and keeps the numbers from before", () => {
  show([{ text: "thirty", count: 3 }, { text: "none", count: 1 }, { text: "fifty", count: 1 }], [{ text: "thirty", value: 30 }, { text: "none", value: null }]);
  expect((screen.getAllByRole("textbox") as HTMLInputElement[]).map((b) => b.value)).toEqual(["", "30", ""]);
  expect(screen.getByText(/The numbers that you gave before are in their places\. New:/).textContent).toContain("fifty");
  fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "50" } });
  fireEvent.click(screen.getByRole("button"));
  expect(onMend).toHaveBeenLastCalledWith({ type: "numbers", column: "V1", answers: [{ text: "fifty", value: 50 }, { text: "thirty", value: 30 }, { text: "none", value: null }] });
});
