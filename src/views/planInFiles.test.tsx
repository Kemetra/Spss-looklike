import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../api/client";
import { entryOf, type OutputItem } from "./outputs";
import type { PlanRecord } from "./planRecord";
import { PlansContext, usePlans } from "./plansNow";
import { PublishView } from "./PublishView";
import { PRESETS, newChoice } from "./publication";
import { AFTER, GROUPS, LATER, locked, ran, real, request } from "./testData/plans";
import { useExport } from "./useExport";
import { useOutputs } from "./useOutputs";
import type { Notice, useTheses } from "./useTheses";

vi.mock("../drawPicture", () => ({ drawPicture: async () => ({ data: "x", width: 7, height: 5 }) }));

const { api } = client;
const RELATED = request("correlation", { variables: ["V3", "V4"] });
const EXPLORATORY = "This analysis was not in the plan of 27 December 2026, so its result is exploratory.";
const PLANNED = "This analysis was approved in a plan on 27 December 2026, before any test of these data.";

const within = (plans: PlanRecord[], items: OutputItem[]) =>
  function Plans({ children }: { children: React.ReactNode }) {
    return <PlansContext.Provider value={usePlans(plans, items, null, () => {})}>{children}</PlansContext.Provider>;
  };
let write: ReturnType<typeof vi.spyOn>;
const footnotes = () => (write.mock.calls.at(-1) as unknown as [string, { footnotes: string[] }[]])[1].map((r) => r.footnotes);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(client, "pickSaveFileDialog").mockResolvedValue("C:\\out\\a.docx");
  vi.spyOn(api, "isTauri").mockReturnValue(true);
  write = vi.spyOn(api, "exportReports").mockResolvedValue(undefined as never) as never;
});

describe("a file of single results", () => {
  it("says beside each result what it is beside the plan, before the note on where the numbers come from", async () => {
    const plan = await locked([GROUPS]);
    const items: OutputItem[] = [real(ran(GROUPS, AFTER)), { id: "n", kind: "text", title: "Note", addedAt: "", text: "Mine" }, real(ran(RELATED, AFTER))];
    const theses = { exporting: false, setExporting: () => {}, setNotice: () => {}, name: null } as unknown as ReturnType<typeof useTheses>;
    const { result } = renderHook(() => useExport(items, theses), { wrapper: within([plan], items) });
    for (const kind of ["docx", "xlsx", "pdf", "html"]) {
      await act(async () => result.current.all().find((a) => a.id === kind)!.run!());
      const [planned, note, exploratory] = footnotes();
      expect(planned.at(-2)).toBe(PLANNED);
      expect(note).toEqual([]);
      expect(exploratory.at(-2)).toBe(EXPLORATORY);
      expect(exploratory.at(-1)).toMatch(/R 4/);
    }
    await act(async () => result.current.one(items[2]).find((a) => a.id === "docx")!.run!());
    expect(footnotes().map((f) => f.at(-2))).toEqual([EXPLORATORY]);
  });

  it("counts the pages of all and of the main tables only, and saves nothing", async () => {
    const items: OutputItem[] = [real(ran(GROUPS, AFTER)), real(ran(RELATED, AFTER))];
    let notice: Notice | null = null;
    const setNotice = vi.fn((next: Notice | null | ((now: Notice | null) => Notice | null)) => void (notice = typeof next === "function" ? next(notice) : next));
    const theses = { exporting: false, setExporting: () => {}, setNotice, name: null } as unknown as ReturnType<typeof useTheses>;
    const said = () => notice?.lines.map((line) => line(null as never, "en")).join(" ");
    const count = vi.spyOn(api, "countPages").mockResolvedValueOnce(80).mockResolvedValueOnce(22).mockResolvedValue(5);
    const { result, rerender } = renderHook(({ list }) => useExport(list, theses), { wrapper: within([], items), initialProps: { list: items } });
    await act(async () => result.current.pages().run());
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(said()).toBe("All the results fill 80 pages as a PDF, and the main tables only 22 pages. Word may differ by a few pages."));
    expect(write).not.toHaveBeenCalled();
    const tables = (n: number) => (count.mock.calls[n][0] as { tables: unknown[] }[]).flatMap((r) => r.tables).length;
    expect(tables(1)).toBeLessThanOrEqual(tables(0));
    // The file of the main tables is the one that was counted.
    await act(async () => result.current.main().find((a) => a.id === "pdf-main")!.run());
    expect((write.mock.calls.at(-1) as unknown as [string, { tables: unknown[] }[]])[1].flatMap((r) => r.tables)).toHaveLength(tables(1));
    // The numbers are of the results of that time.
    await act(async () => result.current.pages().run());
    await waitFor(() => expect(said()).toContain("Word may differ"));
    rerender({ list: [...items] });
    expect(notice).toBeNull();
  });

  it("keeps the line whatever was chosen for the file, on the page and in the file", async () => {
    const plan = await locked([GROUPS]);
    const item = real(ran(RELATED, AFTER));
    for (const preset of PRESETS) {
      const Page = within([plan], [item]);
      const { unmount } = render(
        <Page>
          <PublishView result={item.result} item={item} fresh choice={{ ...newChoice(preset), notes: false, sentences: false }} onChoice={() => {}} />
        </Page>,
      );
      expect(screen.getByText(EXPLORATORY)).toBeInTheDocument();
      write.mockClear();
      fireEvent.click(screen.getByRole("button", { name: /Word/ }));
      await waitFor(() => expect(write).toHaveBeenCalled());
      expect(footnotes()[0]).toContain(EXPLORATORY);
      unmount();
    }
  });

  it("has the line about a draft of an assistant, and who wrote it, from every page that saves it", async () => {
    const item: OutputItem = { ...real(ran(GROUPS, AFTER)), aiDraft: "A draft.", draftBy: { service: "anthropic", model: "a-model", at: AFTER } as never };
    const Page = within([], [item]);
    render(
      <Page>
        <PublishView result={item.result} item={item} draft={item} fresh choice={newChoice("publication")} onChoice={() => {}} />
      </Page>,
    );
    const said = () => (write.mock.calls.at(-1) as unknown as [string, { paragraphs: string[] }[]])[1][0].paragraphs.slice(-3);
    fireEvent.click(screen.getByRole("button", { name: /Word/ }));
    await waitFor(() => expect(write).toHaveBeenCalled());
    const published = said();
    expect(published[0]).toBe("Draft written with AI. Check it before you use it.");
    expect(published[2]).toBe("A draft.");
    const theses = { exporting: false, setExporting: () => {}, setNotice: () => {}, name: null } as unknown as ReturnType<typeof useTheses>;
    const { result } = renderHook(() => useExport([item], theses), { wrapper: within([], [item]) });
    await act(async () => result.current.one(item).find((a) => a.id === "docx")!.run!());
    expect(said()).toEqual(published);
  });

  it("says only what came of the last save, wherever it was started", async () => {
    const item = real(ran(GROUPS, AFTER));
    let notice: Notice | null = null;
    const setNotice = (next: Notice | null | ((now: Notice | null) => Notice | null)) => void (notice = typeof next === "function" ? next(notice) : next);
    const theses = { exporting: false, setExporting: () => {}, setNotice, name: null } as unknown as ReturnType<typeof useTheses>;
    const Page = within([], [item]);
    render(
      <Page>
        <PublishView result={item.result} item={item} fresh choice={newChoice("publication")} onChoice={() => {}} />
      </Page>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Word/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("a.docx");
    // The next save, from Output, fails: the good news of before is about an older file.
    write.mockRejectedValueOnce(new Error("output|disk|full"));
    const { result } = renderHook(() => useExport([item], theses), { wrapper: within([], [item]) });
    await act(async () => result.current.one(item).find((a) => a.id === "docx")!.run!());
    expect(screen.queryByText(/a\.docx/)).toBeNull();
    expect(notice).toMatchObject({ wrong: true, ofSave: true });
    // A save that the person called off says nothing new, so what was said stays.
    write.mockRejectedValueOnce(new Error("output|disk|full"));
    fireEvent.click(screen.getByRole("button", { name: /Word/ }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    vi.mocked(client.pickSaveFileDialog).mockResolvedValueOnce(null);
    await act(async () => result.current.one(item).find((a) => a.id === "docx")!.run!());
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("stays with a result that ran twice with the same outcome, where the output keeps the first", async () => {
    const plan = await locked([GROUPS]);
    const first = real(ran(RELATED, AFTER));
    const { result: outputs } = renderHook(() => useOutputs());
    await waitFor(() => expect(outputs.current.items).toEqual([]));
    act(() => void outputs.current.add(first.result, "new", first.made));
    const second = { ...first.result, ranAt: LATER };
    act(() => void outputs.current.add(second, "new", first.made));
    const { items, liveId } = outputs.current;
    expect(items.map((i) => i.kind === "analysis" && i.result.ranAt)).toEqual([AFTER]);
    const item = entryOf(items, second, liveId);
    expect(item?.id).toBe(items[0].id);
    const Page = within([plan], items);
    render(
      <Page>
        <PublishView result={second} item={item} fresh choice={newChoice("publication")} onChoice={() => {}} />
      </Page>,
    );
    expect(screen.getByText(EXPLORATORY)).toBeInTheDocument();
  });

  it("takes the entry in use where two gave the same numbers, and none where the numbers are others", () => {
    const [a, b] = [real(ran(RELATED, AFTER)), real(ran({ ...RELATED, completeRows: true }, "2026-12-27T11:00:00Z"))];
    const again = { ...a.result, ranAt: LATER };
    expect(entryOf([a, b], again, b.id)?.id).toBe(b.id);
    expect(entryOf([a, b], again, null)?.id).toBe(a.id);
    expect(entryOf([a, b], b.result, a.id)?.id).toBe(b.id);
    expect(entryOf([a, b], { ...again, rowsUsed: again.rowsUsed - 1 }, a.id)).toBeNull();
    expect(entryOf([a, b], null, a.id)).toBeNull();
  });

  it("says that a plan proves nothing when its text was changed outside the app", async () => {
    const plan = await locked([GROUPS]);
    const item = real(ran(GROUPS, AFTER));
    const Page = within([{ ...plan, text: plan.text.replace('"seen": 0', '"seen":  0') }], [item]);
    render(
      <Page>
        <PublishView result={item.result} item={item} fresh choice={newChoice("publication")} onChoice={() => {}} />
      </Page>,
    );
    expect(await screen.findByText(/changed outside the app after it was locked/)).toBeInTheDocument();
    expect(screen.queryByText(PLANNED)).toBeNull();
  });

  it("is as it was in a study without a plan", () => {
    const item = real(ran(RELATED, AFTER));
    const Page = within([], [item]);
    render(
      <Page>
        <PublishView result={item.result} item={item} fresh choice={newChoice("publication")} onChoice={() => {}} />
      </Page>,
    );
    expect(document.body.textContent).not.toMatch(/\bplan\b|exploratory/);
  });
});
