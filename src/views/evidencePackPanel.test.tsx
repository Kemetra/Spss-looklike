import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as client from "../api/client";
import type { DataAnalysisResult, RCode } from "../types/dataAnalysis";
import { EvidencePackPanel } from "./EvidencePackPanel";
import type { AnalysisItem } from "./outputs";
import { PlansContext, usePlans } from "./plansNow";
import type { PlanRecord } from "./planRecord";
import { AFTER, GROUPS, LINE, locked, ran, real } from "./testData/plans";
import sample from "./testData/sampleResults.json";

const { api } = client;
const results = sample as unknown as Record<string, DataAnalysisResult>;
const made = { work: { source: { type: "file", path: "C:\\a.csv" }, sheet: null, encoding: null, sha256: "abc", columns: [], preparation: null }, request: { analysis: "correlation", variables: [], categories: [], missingCodes: [], theories: [] }, followUp: null };
const item = (id: string, patch = {}) => ({ id, kind: "analysis", title: id, addedAt: "", aiDraft: null, result: results[id], made, ...patch }) as unknown as AnalysisItem;
const items = [item("correlation"), item("welch"), item("anova", { made: null })];
const code = (id: string): RCode => ({ code: "x <- 1", numbers: 3, same: 3, readable: true, result: results[id], pack: { data: null, dataSha256: "ef", written: [] } });
const open = (onClose = () => {}) => render(<EvidencePackPanel items={items} chapter={null} onClose={onClose} />);
const press = () => fireEvent.click(screen.getByText("Save the pack"));

let where: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.restoreAllMocks();
  where = vi.spyOn(client, "pickSaveFileDialog").mockResolvedValue("C:\\out\\Evidence pack.zip") as never;
});

describe("saving a pack of evidence", () => {
  it("asks for no answers by itself, runs the code of every result, and says which has none and why", async () => {
    const run = vi.spyOn(api, "rCode").mockResolvedValueOnce(code("correlation")).mockResolvedValueOnce({ ...code("welch"), same: 2 });
    const save = vi.spyOn(api, "saveEvidencePack").mockResolvedValue(undefined);
    open();
    press();
    expect(await screen.findByText("Results with R code that gives the same numbers: 1 of 3.")).toBeInTheDocument();
    expect(where).toHaveBeenCalledWith(expect.any(String), "Evidence pack.zip", "zip", "ZIP");
    expect(run.mock.calls.map(([ask]) => ask.answers)).toEqual([false, false]);
    const [dest, files, locale] = save.mock.calls[0];
    expect([dest, locale]).toEqual(["C:\\out\\Evidence pack.zip", "en"]);
    expect(files.map((f) => f.name).filter((n) => n.endsWith("code.R"))).toEqual(["results/01/code.R"]);
    expect(screen.getByText(/^: The code did not give every number|did not give every number/)).toBeInTheDocument();
    expect(screen.getByText(/older version of the app/)).toBeInTheDocument();
  });

  it("warns before the answers go in, and only then asks for them", async () => {
    const run = vi.spyOn(api, "rCode").mockResolvedValue(code("correlation"));
    vi.spyOn(api, "saveEvidencePack").mockResolvedValue(undefined);
    open();
    expect(screen.queryByText(/holds the answers of every person/)).toBeNull();
    fireEvent.click(screen.getByLabelText("Put everyone's answers in the pack too"));
    expect(screen.getByText(/holds the answers of every person/)).toBeInTheDocument();
    press();
    await waitFor(() => expect(run).toHaveBeenCalledTimes(2));
    expect(run.mock.calls.every(([ask]) => ask.answers === true)).toBe(true);
  });

  it("writes nothing when it is stopped, when no place is chosen, or when R is missing", async () => {
    const save = vi.spyOn(api, "saveEvidencePack").mockResolvedValue(undefined);
    let finish: (code: RCode) => void = () => {};
    const run = vi.spyOn(api, "rCode").mockImplementation(() => new Promise((done) => (finish = done)));
    open();
    press();
    fireEvent.click(await screen.findByText("Stop"));
    finish(code("correlation"));
    await waitFor(() => expect(screen.getByText("Save the pack")).toBeEnabled());
    expect(run).toHaveBeenCalledTimes(1);

    where.mockResolvedValueOnce(null as never);
    press();
    await Promise.resolve();
    expect(run).toHaveBeenCalledTimes(1);

    run.mockRejectedValue("data_error|r_missing|");
    press();
    expect(await screen.findByRole("alert")).not.toBeEmptyDOMElement();
    expect(save).not.toHaveBeenCalled();
  });

  it("holds each plan against its fingerprint itself, and calls nothing planned on the word of a changed one", async () => {
    vi.spyOn(api, "rCode").mockResolvedValue(code("welch"));
    const save = vi.spyOn(api, "saveEvidencePack").mockResolvedValue(undefined);
    const tested = [real(ran(GROUPS, AFTER))];
    const Pack = ({ plans }: { plans: PlanRecord[] }) => (
      // What the page knew before has nothing of the change, so only the look at the moment of saving can find it.
      <PlansContext.Provider value={{ ...usePlans(plans, tested, null, () => {}), broken: new Set() }}>
        <EvidencePackPanel items={tested} chapter={null} onClose={() => {}} />
      </PlansContext.Provider>
    );
    const saved = async (plans: PlanRecord[]) => {
      const { unmount } = render(<Pack plans={plans} />);
      press();
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
      const files = save.mock.calls[0][1];
      save.mockClear();
      unmount();
      return files.find((f) => f.name === "results.csv")!.text;
    };
    const [plan, other] = [await locked([GROUPS]), await locked([LINE])];
    expect(await saved([plan])).toMatch(/\bplanned\b/);
    // A second plan under the same name does not hide the change of the first.
    for (const plans of [[{ ...plan, text: other.text }], [{ ...plan, text: other.text }, plan]]) {
      const table = await saved(plans);
      expect(table).toContain("broken");
      expect(table).not.toMatch(/\bplanned\b/);
    }
  });
});
