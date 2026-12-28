import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../api/client";
import type { OutputItem } from "./outputs";
import type { PlanRecord } from "./planRecord";
import { PlansContext, usePlans } from "./plansNow";
import { PublishView } from "./PublishView";
import { PRESETS, newChoice } from "./publication";
import { AFTER, GROUPS, locked, ran, real, request } from "./testData/plans";
import { useExport } from "./useExport";
import type { useTheses } from "./useTheses";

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
