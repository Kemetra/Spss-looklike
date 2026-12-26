import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DataColumn, DatasetSummary, FoundScore, Preparation } from "../types/dataAnalysis";
import { NO_PREPARATION } from "./analysisChoices";
import { isDoubtful, scoresToTake, takeAll } from "./foundScores";
import { suggestAxes } from "./questionnaire";
import { FilterNotice, ScoresInFile } from "./ScoresInFile";

vi.mock("../i18n", () => ({ useI18n: () => ({ locale: "en", tx: (en: string) => en }) }));

const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 50, missing: 0, distinct: 5, strayText: [], categorical: true, labelled: false, suspectCodes: [],
  answers: [1, 2, 3, 4, 5].map((value) => ({ value, text: String(value), count: 10 })), origin: null, ...patch,
});
const score = (at: string, items: string[], patch: Partial<FoundScore> = {}): FoundScore => ({
  column: at, items, reversed: [], ofScores: false, sum: false, min: 1, max: 5, minAnswered: 0.8, short: 0, codesCounted: 0, unturned: [], differing: [], differingTotal: 0, ...patch,
});
const A = score("V8", ["V1", "V2", "V3"], { reversed: ["V3"] });
const B = score("V9", ["V4", "V5", "V6"], { minAnswered: 1 / 3 });
const TOTAL = score("V10", ["V8", "V9"], { ofScores: true });
/** Three items of each axis, a turned copy of the third, the two scores and their total. */
const file = (scores: FoundScore[], change: (columns: DataColumn[]) => void = () => {}): DatasetSummary => {
  const names = ["a1", "a2", "a3", "b1", "b2", "b3", "a3r", "A", "B", "T"];
  const columns = names.map((n, i) => column(`V${i + 1}`, n, i > 6 ? { answers: [] } : {}));
  Object.assign(columns[7], { name: "Satisfaction", code: "A" });
  change(columns);
  return { token: "t", sha256: "s", fileName: "f.sav", sheet: null, sheets: [], encoding: null, rows: 50, preview: [], columns, found: { copies: [{ column: "V7", of: "V3", turned: true }], scores } };
};

describe("scores that the file holds", () => {
  it("become axes with their names, items and rule, and a total comes after its parts", () => {
    const data = file([A, B, TOTAL]);
    const [first, second, ...more] = scoresToTake(data, NO_PREPARATION);
    expect(first.axis).toEqual({ key: "S1", name: "Satisfaction", items: ["V1", "V2", "V3"], reversed: ["V3"], min: 1, max: 5, minAnswered: 0.8 });
    // The column of the file keeps its name, so the axis has another one.
    expect(second.axis).toMatchObject({ name: "B (axis)", minAnswered: 1 / 3 });
    expect(more).toEqual([]);
    const axes = takeAll(data, NO_PREPARATION);
    expect(axes.map((a) => [a.key, a.name, a.items])).toEqual([["S1", "Satisfaction", ["V1", "V2", "V3"]], ["S2", "B (axis)", ["V4", "V5", "V6"]], ["S3", "T (axis)", ["S1", "S2"]]]);
    expect(scoresToTake(data, { ...NO_PREPARATION, axes })).toEqual([]);
  });

  it("give an Arabic name another ending", () => {
    const data = file([B], (columns) => (columns[8].name = "الولاء"));
    expect(scoresToTake(data, NO_PREPARATION)[0].axis.name).toBe("الولاء (محور)");
  });

  it("wait for the person where the file has a mistake", () => {
    const forgotten = { ...A, reversed: [], unturned: ["V3"] };
    const data = file([forgotten, B], (columns) => {
      columns[3].answers.push({ value: 99, text: "99", count: 2 });
      columns[3].suspectCodes = [99];
    });
    const [first, second] = scoresToTake(data, NO_PREPARATION);
    expect([first.careful, first.axis.reversed]).toEqual([true, ["V3"]]);
    expect([second.careful, second.outside]).toEqual([true, [{ column: "V4", value: 99, isCode: true }]]);
    expect(takeAll(data, NO_PREPARATION)).toEqual([]);
    expect([forgotten, B, { ...B, short: 2 }, { ...B, codesCounted: 1 }].map(isDoubtful)).toEqual([true, false, true, true]);
  });

  it("say more about their items than the names do", () => {
    // Without a score the names tell the axis; the turned copy only says that its original is worded in reverse.
    expect(suggestAxes(file([]), NO_PREPARATION).map((a) => [a.name, a.items, a.reversed])).toEqual([["a", ["V1", "V2", "V3"], ["V3"]], ["b", ["V4", "V5", "V6"], []]]);
    expect(suggestAxes(file([A]), NO_PREPARATION).map((a) => a.name)).toEqual(["b"]);
  });

  it("are taken together with one press, and what is wrong is said first", async () => {
    const data = file([{ ...A, reversed: [], unturned: ["V3"], differing: [4, 9], differingTotal: 2 }, B], (columns) => columns[4].answers.push({ value: 99, text: "99", count: 2 }));
    const [onAxes, onLook, onMissing, onAnswers] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const show = (preparation: Preparation) => <ScoresInFile data={data} preparation={preparation} busy={false} onAxes={onAxes} onLook={onLook} onMissing={onMissing} onAnswers={onAnswers} />;
    const view = render(show(NO_PREPARATION));
    expect(view.container.textContent).toContain("counts them without turning: \u2066a3\u2069");
    expect(view.container.textContent).toContain("rows 4, 9");
    expect(screen.queryByRole("button", { name: /Take/ })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Look at “Satisfaction”" })));
    expect(onLook).toHaveBeenCalledWith(expect.objectContaining({ reversed: ["V3"] }), false);
    // Nobody can make the axis before 99 has a meaning.
    expect((screen.getByRole("button", { name: "Look at “B (axis)”" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Yes, 99 means no answer" })));
    expect(onMissing).toHaveBeenCalledWith([{ column: "V5", value: 99 }]);
    data.columns[4].answers.pop();
    view.rerender(show({ ...NO_PREPARATION }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Take the one that needs no look" })));
    expect(onAxes).toHaveBeenCalledWith([expect.objectContaining({ key: "S1", items: ["V4", "V5", "V6"] })]);
  });
});

it("offers to leave out the people that SPSS did not count", async () => {
  const chosen = column("V11", "filter_$", { description: "sex = 1 (FILTER)", answers: [{ value: 0, text: "Not Selected", count: 20 }, { value: 1, text: "Selected", count: 30 }] });
  const data = file([]);
  data.columns.push(chosen);
  const leaveOut = vi.fn();
  const view = render(<FilterNotice data={data} preparation={NO_PREPARATION} busy={false} onLeaveOut={leaveOut} />);
  expect(view.container.textContent).toContain("30 of 50, chosen by \u2066sex = 1\u2069");
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Leave the others out (20)" })));
  expect(leaveOut).toHaveBeenCalledWith([{ type: "answer", column: "V11", text: "Not Selected" }]);
  chosen.answers.shift();
  view.rerender(<FilterNotice data={{ ...data }} preparation={NO_PREPARATION} busy={false} onLeaveOut={leaveOut} />);
  expect(view.container.textContent).toBe("");
});
