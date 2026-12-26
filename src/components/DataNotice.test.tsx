// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "../views/analysisChoices";
import { DataTodayContext, type DataToday, type FileNow } from "../views/filesNow";
import type { AnalysisItem } from "../views/outputs";
import type { useDataAnalysis } from "../views/useDataAnalysis";
import { DataNotice } from "./DataNotice";
import { OldMark, OldNumbers } from "./OldNumbers";

afterEach(cleanup);

const source = { type: "file", path: "/f.xlsx" } as const;
const work = (sha256: string, preparation: Preparation = NO_PREPARATION) => ({ source, fileName: "f.xlsx", sheet: null, encoding: null, sha256, columns: ["age", "q1", "q2"], choices: NO_CHOICES, preparation }) as unknown as SavedSession;
const item = (id: string, sha256: string, preparation?: Preparation): AnalysisItem => ({
  id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, result: { fileName: "f.xlsx", sheet: null, fileSha256: sha256 },
  made: { work: work(sha256, preparation), request: { variables: ["V1"], categories: [], missingCodes: [], theories: [], outcome: null, group: null }, followUp: null },
}) as unknown as AnalysisItem;
const open = (sha256: string) => ({ data: { fileName: "f.xlsx", sheet: null, encoding: null, sha256, rows: 10 } as unknown as DatasetSummary, source, offer: null, busy: null }) as unknown as ReturnType<typeof useDataAnalysis>;

const again = vi.fn();
const onOpenNew = vi.fn();
const within = (node: React.ReactNode, now: FileNow | null, preparedNow: DataToday["preparedNow"] = () => null, old: AnalysisItem[] = []) => (
  <I18nProvider>
    <DataTodayContext.Provider value={{ files: () => now, old: old as DataToday["old"], preparedNow, again }}>{node}</DataTodayContext.Provider>
  </I18nProvider>
);
const notice = (data: string, items: AnalysisItem[], now: FileNow | null) => within(<DataNotice analysis={open(data)} onCheck={false} onCombine={vi.fn()} onOpenNew={onOpenNew} />, now, undefined, items.filter((i) => now && i.result.fileSha256 !== now.sha256));
const buttons = () => screen.queryAllByRole("button").map((b) => b.textContent);

it("first offers the new version of the file, and then to calculate the results from before", () => {
  const items = [item("1", "old"), item("2", "old")];
  const { rerender } = render(notice("old", items, { sha256: "new", contents: null, rows: 14 }));
  expect(screen.getByRole("status").textContent).toMatch(/“f\.xlsx” was changed.*It had 10 rows, and now it has 14\..*2 saved results/);
  expect(buttons()).toEqual(["Open the new version", "Not now"]);
  fireEvent.click(screen.getByText("Open the new version"));
  expect(onOpenNew).toHaveBeenCalledOnce();

  rerender(notice("new", items, { sha256: "new", contents: null, rows: 14 }));
  expect(buttons()).toEqual(["Calculate again", "Not now"]);
  fireEvent.click(screen.getByText("Calculate again"));
  expect(again).toHaveBeenLastCalledWith(items);

  rerender(notice("new", [item("1", "new"), item("2", "new")], { sha256: "new", contents: null, rows: 14 }));
  expect(screen.queryByRole("status")).toBeNull();
});

it("stays away after \"Not now\" until something else changes", () => {
  const { rerender } = render(notice("old", [], { sha256: "new", contents: null, rows: null }));
  fireEvent.click(screen.getByText("Not now"));
  expect(screen.queryByRole("status")).toBeNull();
  rerender(notice("old", [], { sha256: "newer", contents: null, rows: null }));
  expect(buttons()).toEqual(["Open the new version", "Not now"]);
});

it("says nothing while the file on the disk is the one that was read, or cannot be seen", () => {
  const { rerender } = render(notice("old", [item("1", "old")], { sha256: "old", contents: null, rows: 10 }));
  expect(screen.queryByRole("status")).toBeNull();
  rerender(notice("old", [item("1", "old")], null));
  expect(screen.queryByRole("status")).toBeNull();
});

it("says at the result itself which decisions are others now", () => {
  const now = { ...NO_PREPARATION, missing: [{ column: "V1", value: 9 }] };
  const old = item("1", "a");
  const { container, rerender } = render(within(<OldNumbers item={old} data={null} />, null, () => work("a", now)));
  expect(container.textContent).toContain("Since this result you decided in another way about: what means no answer in “age”.");
  fireEvent.click(screen.getByText("Calculate again"));
  expect(again).toHaveBeenLastCalledWith([old]);
  rerender(within(<OldNumbers item={item("1", "a", now)} data={null} />, null, () => work("a", now)));
  expect(container.textContent).toBe("");
  // The list of results marks it as well.
  rerender(within([old, item("2", "a", now)].map((i) => <OldMark key={i.id} item={i} />), null, () => work("a", now)));
  expect(screen.getAllByRole("img", { name: "Its numbers are old. Calculate it again." })).toHaveLength(1);
  // Old answers come before decisions.
  rerender(within(<OldNumbers item={old} data={null} />, { sha256: "b", contents: null, rows: 3 }, () => work("a", now)));
  expect(container.textContent).not.toContain("you decided");
  expect(buttons()).toEqual(["Calculate again"]);
});
