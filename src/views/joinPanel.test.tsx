import React, { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { api } from "../api/client";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { JoinPanel } from "./JoinPanel";
import { JoinedEntry } from "./JoinedEntry";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import { useOutputs } from "./useOutputs";

const results = structuredClone(sample) as unknown as Record<string, DataAnalysisResult>;
const like = (to: string, by = 0.01): DataAnalysisResult =>
  JSON.parse(JSON.stringify(results.welch).replaceAll("Mean satisfaction", to), (key, v) => (key === "cells" ? (v as unknown[]).map((x) => (typeof x === "number" && !Number.isInteger(x) ? x + by : x)) : v)) as DataAnalysisResult;

let outputs: ReturnType<typeof useOutputs>;
const shown = vi.fn();
/** The list of the app with the panel or with the entry that was made. */
const Page: React.FC<{ of?: string }> = ({ of }) => {
  const o = useOutputs();
  useEffect(() => {
    outputs = o;
  });
  const [open, setOpen] = React.useState(true);
  const tables = o.items.filter((i): i is AnalysisItem => i.kind === "analysis" && Boolean(i.result.joined));
  const changing = tables.find((i) => i.id === of) ?? null;
  return (
    <>
      {open && <JoinPanel key={o.items.length > 0 ? "list" : "none"} items={o.items} of={changing} onClose={() => setOpen(false)} onSave={(r) => (o.putTable(r, changing?.id ?? null), setOpen(false))} />}
      {!open && tables.map((i) => <JoinedEntry key={i.id} item={i} items={o.items} report={buildReport(i.result, "en")} tableId={(n) => `t${n}`} onEdit={() => setOpen(true)} onRenew={() => o.renewTable(i.id)} onShow={shown} onCode={() => {}} />)}
    </>
  );
};
async function started(...all: DataAnalysisResult[]) {
  render(<Page />);
  await act(async () => {});
  for (const r of all) act(() => outputs.add(r, "new", null));
}
const box = (name: RegExp) => screen.getByRole("checkbox", { name });
const table = () => within(screen.getByRole("region", { name: "The table" })).getByRole("table");
const names = () => within(table()).getAllByRole("rowheader").map((h) => h.textContent);
const madeTable = () => outputs.items.find((i): i is AnalysisItem => i.kind === "analysis" && Boolean(i.result.joined))!;

beforeEach(() => {
  shown.mockReset();
  vi.spyOn(api, "saveOutputsDraft").mockResolvedValue(undefined);
  vi.spyOn(api, "loadOutputsDraft").mockResolvedValue(null);
});

describe("putting results into one table", () => {
  it("says why a result does not fit the first one, and that the app has a ready way", async () => {
    await started(results.welch, like("Mean ease"), results.anova, results.regression);
    fireEvent.click(box(/Mean satisfaction by Gender/));
    expect(screen.getByRole("status")).toHaveTextContent("Tick at least two results.");
    expect(screen.getAllByText(/^Another test: /)).toHaveLength(1);
    expect(screen.getAllByText(/^Another analysis\. The first one is: /)).toHaveLength(1);
    expect(screen.getAllByRole("checkbox").filter((b) => (b as HTMLInputElement).disabled)).toHaveLength(2);
    fireEvent.click(box(/Mean ease by Gender/));
    expect(screen.getByText(/makes this table in one step/)).toBeInTheDocument();
    expect(names()).toEqual(["Mean satisfaction", "Mean ease"]);
  });

  it("puts the rows in another order with the keyboard, which stays on its button", async () => {
    await started(results.welch, like("Mean ease"), like("Mean order"));
    for (const name of [/Mean satisfaction by/, /Mean ease by/, /Mean order by/]) fireEvent.click(box(name));
    const list = screen.getByRole("list", { name: "Results" });
    const up = within(list).getByRole("button", { name: /^Move up: .*Mean order/ });
    up.focus();
    fireEvent.click(up);
    expect(names()).toEqual(["Mean satisfaction", "Mean order", "Mean ease"]);
    expect(document.activeElement).toHaveAccessibleName(/^Move up: .*Mean order/);
    fireEvent.click(document.activeElement!);
    expect(names()).toEqual(["Mean order", "Mean satisfaction", "Mean ease"]);
    // The first line cannot go further up, so the keyboard goes to a button of the same line that works.
    expect(document.activeElement).toHaveAccessibleName(/^Move down: .*Mean order/);
    expect(within(list).getAllByRole("button", { name: /^Take out/ })).toHaveLength(3);
    fireEvent.click(within(list).getByRole("button", { name: /^Take out: .*Mean satisfaction/ }));
    expect(names()).toEqual(["Mean order", "Mean ease"]);
    for (const b of within(list).getAllByRole("button", { name: /^Take out/ })) expect(b).toBeDisabled();
  });

  it("takes columns out and in, names a row, writes two decimals, and saves an entry of the list", async () => {
    await started(results.welch, like("Mean ease"));
    fireEvent.click(box(/Mean satisfaction by/));
    fireEvent.click(box(/Mean ease by/));
    const columns = () => within(table()).getAllByRole("columnheader").map((h) => h.textContent);
    const before = columns().length;
    fireEvent.click(screen.getByRole("button", { name: "Take out: Equal variances not assumed (Welch): df" }));
    expect(columns()).toHaveLength(before - 1);
    fireEvent.change(screen.getByRole("combobox", { name: "Add a column..." }), { target: { value: "t_test/unequal/df" } });
    expect(columns()).toHaveLength(before);
    fireEvent.change(screen.getByRole("textbox", { name: /^Name in the table: .*Mean ease/ }), { target: { value: "Ease of use" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Decimals" }), { target: { value: "2" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Your own note under the table" }), { target: { value: " Asked in spring. " } });
    expect(names()).toEqual(["Mean satisfaction", "Ease of use"]);
    expect(table()).toHaveTextContent("3.44");
    fireEvent.click(screen.getByRole("button", { name: "Add it to the output" }));
    expect(outputs.items).toHaveLength(3);
    const { joined } = madeTable().result;
    expect(joined).toMatchObject({ digits: 2, title: "", note: "Asked in spring." });
    expect(joined!.sources.map((s) => s.name)).toEqual([null, "Ease of use"]);
    expect(outputs.selected?.id).toBe(madeTable().id);
  });
});

describe("the table on its page", () => {
  async function made() {
    await started(results.welch, like("Mean ease"));
    fireEvent.click(box(/Mean satisfaction by/));
    fireEvent.click(box(/Mean ease by/));
    fireEvent.click(screen.getByRole("button", { name: "Add it to the output" }));
  }

  it("shows the way from a number to its own result", async () => {
    await made();
    const cell = screen.getAllByRole("button", { name: /3\.44/ })[0];
    fireEvent.click(cell);
    expect(cell).toHaveAttribute("aria-pressed", "true");
    const [first] = outputs.items;
    fireEvent.click(screen.getByRole("button", { name: "Open the table" }));
    expect(shown).toHaveBeenCalledWith(first.id, expect.any(String));
  });

  it("says that a result was calculated again, and takes the new numbers when the person wants them", async () => {
    await made();
    const second = outputs.items[1] as AnalysisItem;
    const at = () => buildReport(madeTable().result, "en").tables[0].numbers![1][0];
    const old = at();
    act(() => outputs.add(like("Mean ease", 0.5), "again", null));
    expect(outputs.items).toHaveLength(3);
    expect(outputs.items[1].id).toBe(second.id);
    expect(at()).toBe(old);
    expect(screen.getByText(/^Calculated again since this table was made: “Mean ease”/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Take the new numbers" }));
    expect(at()).not.toBe(old);
    expect(screen.queryByText(/^Calculated again/)).toBeNull();
  });

  it("keeps the numbers of a result that was removed, and says so", async () => {
    await made();
    const old = buildReport(madeTable().result, "en").tables[0].rows;
    act(() => outputs.remove(outputs.items[0].id));
    expect(screen.getByText(/^No longer in the list: “Mean satisfaction”/)).toBeInTheDocument();
    expect(buildReport(madeTable().result, "en").tables[0].rows).toEqual(old);
  });
});
