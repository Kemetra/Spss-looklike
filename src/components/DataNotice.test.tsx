// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "../views/analysisChoices";
import { ENGINE } from "../views/engineRules";
import { DataTodayContext, type DataToday, type FileNow } from "../views/filesNow";
import type { AnalysisItem } from "../views/outputs";
import type { Touched } from "../views/touched";
import type { useDataAnalysis } from "../views/useDataAnalysis";
import { DataNotice } from "./DataNotice";
import { OldMark, OldNumbers, useStale } from "./OldNumbers";
import { Reaches } from "./Reaches";

afterEach(cleanup);

const source = { type: "file", path: "/f.xlsx" } as const;
const work = (sha256: string, preparation: Preparation = NO_PREPARATION) => ({ source, fileName: "f.xlsx", sheet: null, encoding: null, sha256, columns: ["age", "q1", "q2"], choices: NO_CHOICES, preparation }) as unknown as SavedSession;
const item = (id: string, sha256: string, preparation?: Preparation): AnalysisItem => ({
  id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, result: { analysis: "descriptives", engine: ENGINE, fileName: "f.xlsx", sheet: null, fileSha256: sha256 },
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

it("says after a change of the data which results it reached, and calculates only those", () => {
  const steps = [item("1", "a"), item("2", "a")] as unknown as Touched["step"][];
  const touched: Touched[] = [{ step: steps[1], changed: [{ what: "axis", name: "Trust" }] }];
  const at = (page: { onCheck: boolean; onResults?: boolean }, some = touched, now: FileNow | null = null) => (
    <I18nProvider>
      <DataTodayContext.Provider value={{ files: () => now, old: [], preparedNow: () => null, again, touched: some, results: 15, hypothesesOf: () => [3] }}>
        <DataNotice analysis={open("a")} onCombine={vi.fn()} onOpenNew={onOpenNew} {...page} />
      </DataTodayContext.Provider>
    </I18nProvider>
  );
  const { rerender } = render(at({ onCheck: true }));
  expect(screen.getByRole("status").textContent).toMatch(/another way about: the axes “Trust”\. Saved results from before that: 1 of 15\. The others stay as they are\.Hypotheses that rest on them: 3\./);
  fireEvent.click(screen.getByText("Calculate only this one again"));
  expect(again).toHaveBeenLastCalledWith([steps[1]], true);
  // Other pages have marks of their own, and a file that changed comes first.
  rerender(at({ onCheck: false }));
  expect(screen.queryByRole("status")).toBeNull();
  rerender(at({ onCheck: false, onResults: true }, touched, { sha256: "b", contents: null, rows: 3 }));
  expect(screen.getByRole("status").textContent).toContain("was changed after the app read it");
  // "Not now" holds until another decision.
  rerender(at({ onCheck: false, onResults: true }));
  fireEvent.click(screen.getByText("Not now"));
  expect(screen.queryByRole("status")).toBeNull();
  rerender(at({ onCheck: true }, [...touched, { step: steps[0], changed: [{ what: "people", name: "" }] }]));
  expect(buttons()).toEqual(["Calculate only these 2 again", "Not now"]);
  // Without its axis a result can only be calculated as it was, so that is not offered.
  const gone: Touched = { step: steps[0], changed: [{ what: "axis_gone", name: "Way" }] };
  rerender(at({ onCheck: true }, [...touched, gone]));
  expect(buttons()).toEqual(["Calculate only this one again", "Not now"]);
  expect(screen.getByRole("status").textContent).toContain("1 of them asks for something that is no longer in your data");
  rerender(at({ onCheck: true }, [gone]));
  expect(buttons()).toEqual(["Not now"]);
});

it("says before a change what it reaches", () => {
  const steps = [item("1", "a"), item("2", "a")] as unknown as Touched["step"][];
  const wouldTouch = vi.fn((next: Preparation): Touched[] => (next.missing.length > 0 ? [{ step: steps[0], changed: [] }] : []));
  const at = (results: number, next: Preparation) => (
    <I18nProvider>
      <DataTodayContext.Provider value={{ files: () => null, old: [], preparedNow: () => null, again, results, wouldTouch, hypothesesOf: (some) => (some.length > 0 ? [1, 4] : []) }}>
        <Reaches next={next} />
      </DataTodayContext.Provider>
    </I18nProvider>
  );
  const { container, rerender } = render(at(2, { ...NO_PREPARATION, missing: [{ column: "V1", value: 9 }] }));
  expect(container.textContent).toBe("Saved results that this reaches: 1 of 2. Their numbers stay until you calculate them again. Hypotheses that rest on them: 1, 4.");
  rerender(at(2, NO_PREPARATION));
  expect(container.textContent?.trim()).toBe("This reaches none of your saved results.");
  // Before the first result there is nothing to reach.
  rerender(at(0, NO_PREPARATION));
  expect(container.textContent).toBe("");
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

describe("a model with questions of a changed axis", () => {
  const axis = (items: string[]) => ({ ...NO_PREPARATION, axes: [{ key: "S1", name: "Trust", items, reversed: [], min: 1, max: 5, minAnswered: 1 }] }) as Preparation;
  const [before, now] = [axis(["V1", "V2", "V3"]), () => work("a", axis(["V1", "V2"]))];
  const model = (id: string, items: string[]) => {
    const { made, ...rest } = item(id, "a", before);
    return { ...rest, made: { ...made!, request: { ...made!.request, analysis: "sem", variables: [], structure: { constructs: [{ name: "Belief", items }], paths: [] } } } } as unknown as AnalysisItem;
  };
  const [renamed, own, control] = [model("1", ["V1", "V2", "V3"]), model("2", ["V2", "V3"]), item("3", "a", before)];

  it("is called old under both names, or says that nobody can know", () => {
    const { container, rerender } = render(within(<OldNumbers item={renamed} data={null} />, null, now));
    expect(container.textContent).toContain("in another way about: the axes “Trust” (“Belief” in the model).");
    expect(buttons()).toEqual(["Calculate again"]);
    rerender(within(<OldNumbers item={own} data={null} />, null, now));
    expect(container.textContent).toContain("The axis “Trust” was changed or taken away since. “Belief” in this model has questions of it");
    expect(container.textContent).not.toContain("from before that");
    fireEvent.click(screen.getByText("Keep its questions and calculate again"));
    expect(again).toHaveBeenLastCalledWith([own], true);
    rerender(within(<OldNumbers item={control} data={null} />, null, now));
    expect(container.textContent).toBe("");
  });

  it("has a mark of its own in the list, and is not among the old ones", () => {
    render(within([renamed, own, control].map((i) => <OldMark key={i.id} item={i} />), null, now));
    expect(screen.getAllByRole("img").map((m) => m.getAttribute("aria-label"))).toEqual(["Its numbers are old. Calculate it again.", "The app does not know whether a changed axis belongs in this result."]);
    const { result } = renderHook(() => useStale([renamed, own, control]), { wrapper: ({ children }) => within(children, null, now) });
    expect([...result.current]).toEqual(["1"]);
  });

  it("has both marks when both hold, and gives no advice that cannot be followed", () => {
    const two = (preparation: Preparation) => {
      const both = model("4", ["V1", "V2", "V3"]);
      return { ...both, made: { ...both.made!, work: work("a", preparation), request: { ...both.made!.request, variables: ["S2"], structure: { constructs: [{ name: "Mine", items: ["V2", "V3"] }], paths: [] } } } } as unknown as AnalysisItem;
    };
    const other = { ...before.axes[0], key: "S2", name: "Way", items: ["V1"] };
    const item = two({ ...before, axes: [...before.axes, other] });
    const { container } = render(within([<OldMark key="m" item={item} />, <OldNumbers key="n" item={item} data={null} />], null, now));
    expect(screen.getAllByRole("img")).toHaveLength(2);
    expect(container.textContent).toContain("“Mine” in this model has questions of it");
    expect(container.textContent).not.toContain("this message goes away");
    expect(buttons()).toEqual([]);
  });

  it("is told on the page of the data, before and after the change", () => {
    const unsure = [{ step: own, axes: [{ name: "Trust", as: "Belief" }] }] as unknown as NonNullable<DataToday["unsure"]>;
    const { container } = render(
      <I18nProvider>
        <DataTodayContext.Provider value={{ files: () => null, old: [], preparedNow: () => null, again, unsure, results: 3, wouldTouch: () => [], wouldBeUnsure: () => unsure }}>
          <DataNotice analysis={open("a")} onCheck onCombine={vi.fn()} onOpenNew={onOpenNew} />
          <p>
            <Reaches next={NO_PREPARATION} />
          </p>
        </DataTodayContext.Provider>
      </I18nProvider>,
    );
    expect(container.querySelector(".data-notice")!.textContent).toMatch(/^1 result has questions of a changed axis in a list of its own/);
    expect(container.querySelector("p > span")!.textContent!.trim()).toBe("Saved results where the app cannot know whether this belongs in them: 1.");
    expect(buttons()).toEqual(["Not now"]);
  });
});

it("marks a result that older rules calculated, and offers to calculate it again only where its numbers can differ", () => {
  const by = (analysis: string, engine: number) => ({ ...item("1", "a"), result: { ...item("1", "a").result, analysis, engine } }) as AnalysisItem;
  const now = () => work("a");
  const { container, rerender } = render(within(<OldNumbers item={by("sem", 5)} data={null} />, null, now));
  expect(container.textContent).toContain(`by other rules (rules 5, today ${ENGINE})`);
  fireEvent.click(screen.getByText("Calculate again"));
  expect(again).toHaveBeenLastCalledWith([by("sem", 5)]);
  rerender(within(<OldNumbers item={by("regression", 5)} data={null} />, null, now));
  expect(container.textContent).toContain("changes none of these numbers");
  expect(buttons()).toEqual([]);
  rerender(within([by("sem", 5), by("regression", 5)].map((i, k) => <OldMark key={k} item={i} />), null, now));
  expect(screen.getAllByRole("img")).toHaveLength(1);
});

it("says in the list that only the check is old where the numbers stay", () => {
  const by = (engine: number, preparation = {}) => {
    const made = item("1", "a", { ...NO_PREPARATION, ...preparation });
    return { ...made, result: { ...made.result, analysis: "fairness", engine } } as unknown as AnalysisItem;
  };
  const now = () => work("a");
  const markOf = (i: AnalysisItem, old: AnalysisItem[] = [], data: string | null = null) => {
    const { unmount } = render(within(<OldMark item={i} data={data === null ? null : open(data).data} />, null, now, old));
    const names = screen.queryAllByRole("img").map((m) => m.getAttribute("aria-label"));
    unmount();
    return names;
  };
  expect(markOf(by(13))).toEqual(["The check of its model is old, and its numbers are not. Calculate it again."]);
  expect(markOf(by(ENGINE))).toEqual([]);
  // One that does not know what it was made of goes by the open file, as its page does.
  const unknown = { ...by(13), made: null };
  expect(markOf(unknown, [], "a")).toEqual(["The check of its model is old, and its numbers are not. Calculate it again."]);
  expect(markOf(unknown, [], "b")).toEqual(["Its numbers are old. Calculate it again."]);
  // The numbers are old as well.
  expect(markOf(by(13), [by(13)])).toEqual(["Its numbers are old. Calculate it again."]);
  expect(markOf(by(13, { missing: [{ column: "V1", value: 9 }] }))).toEqual(["Its numbers are old. Calculate it again."]);
});

it("calls the same results old for the checks of a thesis as the list of results does", () => {
  const now = { ...NO_PREPARATION, missing: [{ column: "V1", value: 9 }] };
  const by = (id: string, engine: number) => ({ ...item(id, "a", now), result: { ...item(id, "a").result, analysis: "sem", engine } }) as AnalysisItem;
  const staleOf = (items: AnalysisItem[], old: AnalysisItem[] = [], data: DatasetSummary | null = null) =>
    [...renderHook(() => useStale(items, data), { wrapper: ({ children }) => within(children, null, () => work("a", now), old) }).result.current];
  const fresh = item("fresh", "a", now);
  expect(staleOf([fresh, by("today", ENGINE)])).toEqual([]);
  // Something was decided in another way, older rules calculated it, or its file changed.
  expect(staleOf([fresh, item("decided", "a"), by("rules", 5)])).toEqual(["decided", "rules"]);
  expect(staleOf([fresh], [fresh])).toEqual(["fresh"]);
  // A result that does not know what it was made of goes by the open file.
  expect(staleOf([{ ...fresh, made: null }], [], open("b").data)).toEqual(["fresh"]);
});
