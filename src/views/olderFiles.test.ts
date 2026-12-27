import { describe, expect, it } from "vitest";
import { buildReport } from "./analysisReport";
import { isFromNewerVersion, readOutputs, type OutputItem } from "./outputs";

const texts = import.meta.glob<string>("../../src-tauri/crates/core/tests/data/saved/*.tsout", { query: "?raw", import: "default", eager: true });
const byName = new Map(Object.entries(texts).map(([path, text]) => [path.slice(path.lastIndexOf("/") + 1), text]));
const files = [...byName.keys()];
const opened = (name: string) => JSON.parse(byName.get(name)!);
/** Everything that a result says in numbers. */
const numbersOf = (items: OutputItem[]) => items.map((i) => (i.kind === "analysis" ? i.result.tables.map((t) => t.rows.map((r) => r.cells)) : i.kind));

/** README.md in the folder says which version wrote each of them. */
describe("a thesis that an older version saved", () => {
  it("is kept for every form of the file so far", () => {
    expect(files.length).toBeGreaterThanOrEqual(3);
    expect(new Set(files.map((name) => opened(name).v))).toEqual(new Set([1, 2]));
  });

  it.each(files)("%s opens whole, with the same numbers", (name) => {
    const raw = opened(name);
    expect(isFromNewerVersion(raw)).toBe(false);
    const read = readOutputs(raw)!;
    expect(read.unread).toEqual({ items: [], parts: {} });
    expect(read.items.map((i) => i.id)).toEqual(raw.items.map((i: OutputItem) => i.id));
    expect(numbersOf(read.items)).toEqual(numbersOf(raw.items));
    // How a result was made is what repeats it on newer answers. The first version did not write it down.
    for (const [n, item] of read.items.entries()) if (item.kind === "analysis") expect(item.made !== null).toBe(Boolean(raw.items[n].made));
    expect(read.work?.source).toEqual(raw.work.source);
    expect(read.shelf.all.map((e) => e.name)).toEqual(raw.data ? raw.data.all.map((e: { name: string | null }) => e.name) : [null]);
    expect(read.chapter?.hypotheses.length ?? 0).toBe(raw.chapter?.hypotheses.length ?? 0);
  });

  it.each(files)("%s can be read in both languages", (name) => {
    for (const item of readOutputs(opened(name))!.items) {
      if (item.kind !== "analysis") continue;
      for (const locale of ["ar", "en"] as const) expect(buildReport(item.result, locale).tables.length).toBeGreaterThan(0);
    }
  });
});
