import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { DataAnalysisRequest, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, choicesBy, keepKnown } from "./analysisChoices";
import { isWhole, knownAnswers, questionsAbout, type MapChange } from "./mapChange";
import { questionOf, type AnalysisItem } from "./outputs";
import type { Step } from "./repeat";
import { AFTER, BEFORE, GROUPS, LATER, ran, real, request, work } from "./testData/plans";
import { useOutputs } from "./useOutputs";
import { vivaQuestions } from "./viva";
import { namesApart, waysOf } from "./ways";

vi.spyOn(api, "loadOutputsDraft").mockResolvedValue(null);
vi.spyOn(api, "saveOutputsDraft").mockResolvedValue(undefined);

/** A run with a P-value of its own, so that no two of them have the same answer. */
const by = (patch: Partial<DataAnalysisRequest>, at: string, p: number, from = work()): AnalysisItem => {
  const item = real(ran({ ...GROUPS, ...patch }, at, from));
  const tables = item.result.tables.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c, i) => (t.columns[i].key === "p" && c !== null ? p : c)) })) }));
  return { ...item, result: { ...item.result, tables, ...(patch.group && { group: patch.group }) } };
};
const MEANS = by({}, BEFORE, 0.021);

async function list() {
  const { result } = renderHook(() => useOutputs());
  await waitFor(() => expect(result.current.items).toEqual([]));
  return result;
}
const drafts = (o: Awaited<ReturnType<typeof list>>) => (o.current.items as AnalysisItem[]).map((i) => i.aiDraft);

describe("a result with an accepted draft", () => {
  it("stays when the person goes on to other groups, or back to the first ones", async () => {
    const o = await list();
    const [b, c] = [by({ group: "V1" }, AFTER, 0.5), by({ group: "V3" }, LATER, 0.6)];
    act(() => void o.current.add(MEANS.result, "new", MEANS.made));
    act(() => void o.current.add(b.result, "update", b.made));
    act(() => o.current.setDraft("Draft of the second"));
    act(() => void o.current.add(MEANS.result, "update", MEANS.made));
    expect(drafts(o)).toEqual([null, "Draft of the second"]);
    act(() => void o.current.add(b.result, "update", b.made));
    act(() => void o.current.add(c.result, "update", c.made));
    expect(drafts(o)).toEqual([null, "Draft of the second", null]);
  });

  it("stays when its table gets one more column", async () => {
    const o = await list();
    const table = (names: string[], at: string, more: number) => {
      const item = real(ran(request("correlation", { variables: names }), at));
      const [first, ...rest] = item.result.tables;
      const rows = first.rows.map((r) => ({ ...r, label: { ...r.label, names }, cells: r.cells.map((c) => (typeof c === "number" ? c + more : c)) }));
      return { ...item, result: { ...item.result, tables: [{ ...first, rows }, ...rest] } };
    };
    const [a, b] = [table(["V3", "V4"], BEFORE, 0), table(["V3", "V4", "V5"], AFTER, 0.1)];
    act(() => void o.current.add(a.result, "new", a.made));
    act(() => o.current.setDraft("Draft of the table"));
    act(() => void o.current.add(b.result, "update", b.made));
    const all = o.current.items as AnalysisItem[];
    expect(all.map((i) => [i.aiDraft, i.earlier?.length ?? 0])).toEqual([["Draft of the table", 0], [null, 0]]);
    expect(vivaQuestions(all, null, "en").filter((q) => /data changed after/.test(q.ask))).toEqual([]);
  });
});

describe("ranks in place of means, whose tables are others", () => {
  const other = by({ ranks: true }, AFTER, 0.038);
  const ranks = { ...other, result: { ...other.result, tables: other.result.tables.map((t) => ({ ...t, subject: { key: "r", names: ["ranks"] } })) } } as AnalysisItem;
  const seen = (o: Awaited<ReturnType<typeof list>>) => (o.current.items as AnalysisItem[]).map((i) => [i.made?.request.ranks ?? false, i.aiDraft, ...(i.earlier ?? []).map((e) => [e.made?.request.ranks ?? false, e.aiDraft])]);

  it("keep the means and their draft under them, and going back keeps the ranks", async () => {
    expect(questionOf(MEANS.result)).not.toBe(questionOf(ranks.result));
    const o = await list();
    act(() => void o.current.add(MEANS.result, "new", MEANS.made));
    act(() => o.current.setDraft("Draft"));
    act(() => void o.current.add(ranks.result, "update", ranks.made));
    expect(seen(o)).toEqual([[true, null, [false, "Draft"]]]);
    act(() => void o.current.add(MEANS.result, "update", MEANS.made));
    expect(seen(o)).toEqual([[false, "Draft", [true, null]]]);
  });

  it("stay beside means that the person wrote about", async () => {
    const o = await list();
    act(() => void o.current.add(MEANS.result, "new", MEANS.made));
    act(() => o.current.setWhy(o.current.items[0].id, "My reason"));
    act(() => void o.current.add(ranks.result, "update", ranks.made));
    act(() => void o.current.add(MEANS.result, "update", MEANS.made));
    expect(seen(o).map((i) => i[0])).toEqual([false, true]);
    // Going on from the ranks to other groups keeps them too.
    act(() => void o.current.add(ranks.result, "update", ranks.made));
    const next = by({ group: "V3" }, LATER, 0.6);
    act(() => void o.current.add(next.result, "update", next.made));
    expect(seen(o)).toHaveLength(3);
  });

  it("stay beside them also when the person goes on from the ranks at once", async () => {
    const o = await list();
    act(() => void o.current.add(MEANS.result, "new", MEANS.made));
    act(() => o.current.setWhy(o.current.items[0].id, "My reason"));
    act(() => void o.current.add(ranks.result, "update", ranks.made));
    const next = by({ group: "V3" }, LATER, 0.6);
    act(() => void o.current.add(next.result, "update", next.made));
    expect(seen(o).map((i) => i[0])).toEqual([false, true, false]);
  });
});

it("the answer about the same people goes with its column", () => {
  const asked = { ...NO_CHOICES, kind: "compare_groups" as const, outcome: "V1", group: "C2", paired: false, askedTwice: false };
  const data = { columns: ["V1", "V3"].map((key) => ({ key })) } as unknown as DatasetSummary;
  expect(keepKnown(asked, data)).toMatchObject({ group: "", paired: null, askedTwice: null });
  expect(choicesBy(asked, (k) => (k === "C2" ? "" : k))).toMatchObject({ group: "", paired: null, askedTwice: null });
  expect(choicesBy(asked, (k) => (k === "V1" ? "" : k))).toMatchObject({ outcome: "", paired: false, askedTwice: null });
  // The chooser asks before any column is there.
  expect(keepKnown({ ...asked, outcome: "", group: "" }, data)).toMatchObject({ paired: false, askedTwice: false });
});

describe("another option", () => {
  const unused = { key: "S1", name: "Unused", items: ["V1", "V5"], reversed: [], min: 1, max: 5, minAnswered: 2 };
  it("is still told when something was prepared meanwhile that neither result uses, and nobody asks why the data changed", async () => {
    const o = await list();
    const ranks = by({ ranks: true }, AFTER, 0.038, work({}, { axes: [unused] }));
    act(() => void o.current.add(MEANS.result, "new", MEANS.made));
    act(() => void o.current.add(ranks.result, "update", ranks.made));
    const [item] = o.current.items as AnalysisItem[];
    expect(waysOf(item, "en").count).toBe(2);
    expect(vivaQuestions([item], null, "en").filter((q) => /data changed after/.test(q.ask))).toEqual([]);
  });
});

it("two runs of the same choices in one second have two names", () => {
  const names = [...namesApart([by({}, "2026-12-27T10:00:00.100Z", 0.1), by({}, "2026-12-27T10:00:00.700Z", 0.2)], "en").values()];
  expect(new Set(names).size).toBe(2);
});

it("a change of the map asks about the people of its own groups, also when others were answered before", () => {
  const column = (key: string, answers: string[] = []) => ({ key, name: key, description: null, kind: "numeric", valid: 40, missing: 0, distinct: answers.length || 30, strayText: [], categorical: answers.length > 0, labelled: answers.length > 0, suspectCodes: [], answers: answers.map((text, i) => ({ value: i + 1, text, count: 20 })), origin: null });
  const data = { token: "t", sha256: "one", fileName: "f.csv", sheets: [], rows: 40, columns: [column("V1"), column("V2", ["Men", "Women"]), column("V3", ["Before", "After"])] } as unknown as DatasetSummary;
  const choices = { ...NO_CHOICES, kind: "compare_groups" as const, outcome: "V1", group: "V2", paired: false };
  const answers = knownAnswers([{ id: "a", made: { work: { choices } } } as unknown as Step]);
  const change = { id: "c", type: "test", text: "Scores differ by time", kind: "research", choices: { ...choices, group: "V3", paired: null, roles: { V1: "amount" } } } as unknown as MapChange;
  expect(questionsAbout(data, [change], answers).open).toBe(1);
  expect(isWhole(change, data, answers)).toBe(false);
});
