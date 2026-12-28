import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { damagedText, sayDamaged } from "../i18n/damaged";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { DAMAGED_PARTS, damagedIn, readOutputs, type AnalysisItem } from "./outputs";
import { request, work } from "./testData/plans";
import sample from "./testData/sampleResults.json";
import { useOutputs } from "./useOutputs";

/** Real results of the app on invented answers. */
const results = Object.entries(sample as unknown as Record<string, DataAnalysisResult>);
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const entry = (id: string, result: unknown, more: object = {}) => ({ id, kind: "analysis", title: null, addedAt: "", aiDraft: null, made: null, result, ...more });
const file = (items: unknown[], more: object = {}) => copy({ format: "thesis-studio-output", v: 1, savedAt: "2026-12-28T00:00:00Z", work: null, items, ...more });
const made = { work: work(), request: request("descriptives"), followUp: null };
const chapter = { title: "Results", number: "4", feminine: false, before: [], hypotheses: [{ id: "h1", text: "First", kind: "research", results: [], comment: "" }, { id: "h2", text: "Second", kind: "research", results: [], comment: "" }] };

type Damage = (r: Record<string, unknown>) => void;
const damages: [string, Damage][] = [
  ...["map", "model", "structure", "theories", "factors"].flatMap((part): [string, Damage][] => [[`${part} is a number`, (r) => (r[part] = 5)], [`${part} holds nothing`, (r) => (r[part] = [null])], [`${part} is empty`, (r) => (r[part] = {})]]),
  ["themes is nothing", (r) => (r.preparation = { codings: [], reversed: [], scores: [], ...(r.preparation as object), themes: null })],
  ["the first table is gone", (r) => (r.tables as unknown[]).shift()],
  ["the last table is gone", (r) => (r.tables as unknown[]).pop()],
  ["a list of others is a number", (r) => (r.further = { ...(r.further as object), others: 5 })],
];

describe("a file that was damaged in one place", () => {
  it.each(damages)("shows the rest, and never a result that cannot be said: %s", (_, damage) => {
    const hurt = results.map(([name, r]) => {
      const result = copy(r) as unknown as Record<string, unknown>;
      damage(result);
      return entry(name, result);
    });
    const read = readOutputs(file([{ id: "note", kind: "text", title: null, text: "A note", addedAt: "" }, ...hurt]))!;
    expect(read.items[0].id).toBe("note");
    expect(read.items.length + read.unread.items.length).toBe(hurt.length + 1);
    for (const item of read.items) if (item.kind === "analysis") for (const locale of ["en", "ar"] as const) expect(() => buildReport(item.result, locale), item.id).not.toThrow();
  });

  it("opens every whole result", () => {
    const read = readOutputs(file(results.map(([name, r]) => entry(name, r))))!;
    expect(read.unread).toEqual({ items: [], parts: {} });
    expect(read.items).toHaveLength(results.length);
  });

  it.each([
    ["no codes for no answer", ({ missingCodes: _, ...rest }: Record<string, unknown>) => rest],
    ["no list of theories", (r: Record<string, unknown>) => ({ ...r, theories: null })],
    ["a number as its columns", (r: Record<string, unknown>) => ({ ...r, variables: 5 })],
  ])("shows a result whose request has %s, does not offer to repeat it, and keeps what came", (_, damage) => {
    const raw = entry("1", results[0][1], { made: { ...made, request: damage(copy(made.request) as unknown as Record<string, unknown>) } });
    const read = readOutputs(file([raw, entry("2", results[0][1], { made })]))!;
    expect(read.items.map((i) => [i.id, (i as AnalysisItem).made !== null])).toEqual([["1", false], ["2", true]]);
    expect(read.unread.damaged).toEqual({ results: [copy(raw)] });
  });

  it.each([
    ["the hypotheses are no list", { ...chapter, hypotheses: "First" }],
    ["one hypothesis has a wrong id", { ...chapter, hypotheses: [{ ...chapter.hypotheses[0], id: 7 }, chapter.hypotheses[1]] }],
  ])("says that the chapter lost something and writes it back: %s", async (_, hurt) => {
    const writeFile = vi.spyOn(api, "saveOutputFile").mockResolvedValue(undefined);
    vi.spyOn(api, "saveOutputsDraft").mockResolvedValue(undefined);
    vi.spyOn(api, "loadOutputsDraft").mockResolvedValue(null);
    const readFile = vi.spyOn(api, "openOutputFile").mockResolvedValue(file([], { chapter: hurt }));
    const { result: o } = renderHook(() => useOutputs());
    await act(async () => undefined);
    await act(() => o.current.openFrom("/a.tsout"));
    expect(o.current.damaged).toEqual(["chapter"]);
    await act(() => o.current.saveTo("/b.tsout", null));
    const written = copy(writeFile.mock.lastCall![1]) as object;
    expect(written).toMatchObject({ damaged: { chapter: [hurt] } });
    // It is there after any number of times, once.
    readFile.mockResolvedValue(written);
    await act(() => o.current.openFrom("/b.tsout"));
    await act(() => o.current.saveTo("/c.tsout", null));
    expect(copy(writeFile.mock.lastCall![1])).toMatchObject({ damaged: { chapter: [hurt] } });
    expect(o.current.damaged).toEqual(["chapter"]);
  });

  it("names every part in both languages", () => {
    for (const locale of ["en", "ar"] as const) for (const part of DAMAGED_PARTS) expect(sayDamaged([part], locale)).toContain(damagedText[locale].parts[part]);
    expect(damagedIn(readOutputs(file([], { chapter: 5, words: 5, prior: 5 }))!.unread)).toEqual(["chapter", "prior", "words"]);
  });
});
