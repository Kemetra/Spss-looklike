import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { waysText } from "../i18n/ways";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisRequest } from "../types/dataAnalysis";
import { reportsOf, titleOf } from "./outputExport";
import { readOutputs, type AnalysisItem, type OutputItem } from "./outputs";
import { AFTER, BEFORE, GROUPS, LATER, ran, real, request, work } from "./testData/plans";
import { itemsIn, NO_WORDS } from "./thesisWords";
import { useOutputs } from "./useOutputs";
import { vivaQuestions } from "./viva";
import { namesApart, wayBeside, waysOf } from "./ways";

vi.spyOn(api, "loadOutputsDraft").mockResolvedValue(null);
vi.spyOn(api, "saveOutputsDraft").mockResolvedValue(undefined);

/** A real result with other numbers in it, as another choice gives them. */
const by = (patch: Partial<DataAnalysisRequest>, at: string, p: number, from = work()): AnalysisItem => {
  const item = real(ran({ ...GROUPS, ...patch }, at, from));
  const { result } = item;
  return { ...item, result: { ...result, tables: result.tables.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c, i) => (t.columns[i].key === "p" && c !== null ? p : c)) })) })) } };
};
const MEANS = by({}, BEFORE, 0.021);
const RANKS = by({ ranks: true }, AFTER, 0.038);

async function list() {
  const { result } = renderHook(() => useOutputs());
  await waitFor(() => expect(result.current.items).toEqual([]));
  return result;
}
const only = (o: { items: OutputItem[] }) => {
  expect(o.items).toHaveLength(1);
  return o.items[0] as AnalysisItem;
};

describe("a result that another choice takes the place of", () => {
  it("stays under the new one with its draft, and is the result again when the choice goes back", async () => {
    const o = await list();
    act(() => void o.current.add(MEANS.result, "new", MEANS.made));
    act(() => o.current.setDraft("By means", { service: "anthropic", model: "x", at: AFTER } as never));
    act(() => void o.current.add(RANKS.result, "update", RANKS.made));
    expect(only(o.current)).toMatchObject({ aiDraft: null, result: { ranAt: AFTER }, earlier: [{ result: { ranAt: BEFORE }, aiDraft: "By means" }] });
    expect(waysOf(only(o.current), "en")).toEqual({ count: 2, named: ["means", "ranks"] });
    expect(waysText.en.said(2, ["means", "ranks"])).toBe("Calculated in two ways: means, then ranks. Say so in your thesis.");

    // Back to the means: they have their draft again, and the ranks are still told of.
    act(() => void o.current.add(MEANS.result, "update", MEANS.made));
    expect(only(o.current)).toMatchObject({ aiDraft: "By means", result: { ranAt: BEFORE }, earlier: [{ result: { ranAt: AFTER } }] });
    expect(waysOf(only(o.current), "ar").named).toEqual(["المتوسطات", "الرتب"]);
    // The file holds both.
    const file = readOutputs(JSON.parse(JSON.stringify(o.current.asFile())));
    expect((file?.items[0] as AnalysisItem).earlier).toHaveLength(1);
  });

  it("is not kept twice, and a third way is counted", async () => {
    const o = await list();
    const level = by({ ranks: true, details: { level: 90 } } as never, LATER, 0.03);
    for (const x of [MEANS, RANKS, MEANS, RANKS, level]) act(() => void o.current.add(x.result, "update", x.made));
    expect(only(o.current).earlier).toHaveLength(2);
    expect(waysOf(only(o.current), "en").count).toBe(3);
    expect(waysOf(only(o.current), "en").named[2]).toMatch(/ranks, .?90% confidence/);
    // Each of the two headings names only what those two do not share.
    const now = only(o.current);
    expect(now.earlier!.map((e) => wayBeside(e, now, "en").join(" | "))).toEqual(["means, 95% confidence | ranks, 90% confidence", "95% confidence | 90% confidence"]);
  });

  it("keeps the draft when the numbers stay the same, and tells of no second way", async () => {
    const o = await list();
    act(() => void o.current.add(MEANS.result, "new", MEANS.made));
    act(() => o.current.setDraft("Words"));
    act(() => void o.current.add({ ...MEANS.result, ranAt: LATER }, "update", { ...MEANS.made!, request: { ...MEANS.made!.request, completeRows: true } }));
    expect(only(o.current)).toMatchObject({ aiDraft: "Words" });
    expect(only(o.current).earlier).toBeUndefined();
  });

  it("does not take its earlier ways to another question", async () => {
    const o = await list();
    act(() => void o.current.add(MEANS.result, "update", MEANS.made));
    act(() => void o.current.add(RANKS.result, "update", RANKS.made));
    const other = by({ group: "V1" }, LATER, 0.5);
    act(() => void o.current.add({ ...other.result, group: "Age" }, "update", other.made));
    expect(o.current.items.map((i) => (i as AnalysisItem).earlier?.length ?? 0)).toEqual([1, 0]);
  });

  it("is told apart from numbers of other data", () => {
    const newer = by({}, LATER, 0.04, work({ sha256: "two", contents: "more answers" }));
    const repeated: AnalysisItem = { ...newer, earlier: [{ result: MEANS.result, made: MEANS.made, aiDraft: null, replacedAt: LATER }] };
    expect(waysOf(repeated, "en").count).toBe(1);
    const chosen: AnalysisItem = { ...RANKS, earlier: [{ result: MEANS.result, made: MEANS.made, aiDraft: null, replacedAt: LATER }] };
    const asks = (item: AnalysisItem) => vivaQuestions([item], null, "en").some((q) => /data changed after a first analysis/.test(q.ask));
    expect([asks(repeated), asks(chosen)]).toEqual([true, false]);
  });
});

describe("two results with one title", () => {
  const named = (items: OutputItem[], locale: "ar" | "en" = "en") => itemsIn(items, NO_WORDS, locale).map((i) => titleOf(i, locale));

  it("say what is not the same in them, in the list and in a file", () => {
    const plain = titleOf(MEANS, "en");
    expect(named([MEANS, RANKS])).toEqual([`${plain} (means)`, `${plain} (ranks)`]);
    expect(named([MEANS, RANKS], "ar").map((t) => /\(.*\)$/.exec(t)?.[0])).toEqual(["(المتوسطات)", "(الرتب)"]);
    const files = reportsOf(itemsIn([RANKS], NO_WORDS, "en", [MEANS, RANKS]), "en", DEFAULT_LOOK);
    expect([files[0].title, files[0].heading?.about]).toEqual([`${plain} (ranks)`, expect.stringMatching(/ \(ranks\)$/)]);
    // A result alone, and one that the person has named, are as they were.
    expect(named([MEANS])).toEqual([plain]);
    expect(named([{ ...MEANS, title: "Mine" }, RANKS])).toEqual(["Mine", plain]);
  });

  it("never by their p, and by the file or the time where the choices are the same", () => {
    const again = by({}, LATER, 0.9);
    const [a, b] = namesApart([MEANS, again], "en").values();
    expect(a).not.toBe(b);
    expect(`${a}${b}`).not.toMatch(/0?\.9\b|\.021/);
    const copy = { ...again, result: { ...again.result, dataName: "Without the pilot" } };
    expect([...namesApart([MEANS, copy], "en").values()]).toEqual([MEANS.result.fileName, "Without the pilot"]);
    // A table of older versions does not say how it was made.
    const old = { ...MEANS, made: null };
    expect(new Set(namesApart([old, RANKS], "en").values()).size).toBe(2);
  });

  it("have a name for the kind of correlation", () => {
    const pairs = (method: "pearson" | "spearman", at: string) => real(ran(request("correlation", { variables: ["V3", "V4"], method }), at));
    expect([...namesApart([pairs("pearson", AFTER), pairs("spearman", LATER)], "en").values()]).toEqual(["Pearson", "Spearman"]);
  });
});
