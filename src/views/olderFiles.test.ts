import { describe, expect, it } from "vitest";
import { buildReport } from "./analysisReport";
import { isFromNewerVersion, readOutputs } from "./outputs";
import { hasOldPlan, isTest, readPlan, standingOf } from "./planRecord";
import { progressOf } from "./planRest";

const texts = import.meta.glob<string>("../../src-tauri/crates/core/tests/data/saved/*.tsout", { query: "?raw", import: "default", eager: true });
const byName = new Map(Object.entries(texts).map(([path, text]) => [path.slice(path.lastIndexOf("/") + 1), text]));
const files = [...byName.keys()];
/** The versions from here on keep the plans themselves. */
const withPlans = files.filter((name) => /before-going-on|before-own-methods|before-more-kinds|before-chance|before-templates|before-joined-tables|before-names-apart/.test(name));
/** A new copy each time: what the app reads from one must not be compared with itself. */
const opened = (name: string) => JSON.parse(byName.get(name)!);

/** The places where something that the old file said is gone or says something else. A newer version may say more. */
function lost(old: unknown, now: unknown, at = ""): string[] {
  if (Array.isArray(old)) return Array.isArray(now) && now.length === old.length ? old.flatMap((x, i) => lost(x, now[i], `${at}[${i}]`)) : [at];
  if (typeof old === "object" && old !== null) {
    if (typeof now !== "object" || now === null) return [at];
    return Object.entries(old).flatMap(([key, x]) => lost(x, (now as Record<string, unknown>)[key], `${at}.${key}`));
  }
  return Object.is(old, now) ? [] : [at];
}

/** README.md in the folder says which version wrote each of them. */
describe("a thesis that an older version saved", () => {
  it("is kept for every form of the file so far", () => {
    expect(files.length).toBeGreaterThanOrEqual(3);
    expect(new Set(files.map((name) => opened(name).v))).toEqual(new Set([1, 2]));
    // Preparation is what a person cannot see missing, so one file has to hold some.
    expect(files.some((name) => opened(name).data?.all.some((e: { work: { preparation: { excluded?: unknown } } }) => e.work.preparation.excluded))).toBe(true);
    expect(files.some((name) => opened(name).data?.all.some((e: { work: { preparation: { axes: unknown[] } } }) => e.work.preparation.axes.length > 0))).toBe(true);
  });

  it.each(files)("%s opens with everything that it said", (name) => {
    expect(isFromNewerVersion(opened(name))).toBe(false);
    const read = readOutputs(opened(name))!;
    expect(read.unread).toEqual({ items: [], parts: {} });
    // The look goes its own way (look.test.ts), and the page writes the other two by itself when it saves.
    const { data, ...said } = opened(name);
    for (const part of ["look", "format", "v"]) delete said[part];
    expect(lost({ ...said, ...(data && { shelf: data }) }, read)).toEqual([]);
  });

  it.each(files.filter((name) => !withPlans.includes(name)))("%s says that nobody knows when its plan was made, and nothing about a plan where there was none", (name) => {
    const { items, chapter, plans } = readOutputs(opened(name))!;
    expect(plans).toEqual([]);
    const old = hasOldPlan(plans, items, chapter);
    expect(old).toBe(/approved-plan|asked-and-drafted/.test(name));
    const tests = items.filter((i) => i.kind === "analysis" && i.made && isTest(i.result));
    if (old) expect(tests.length).toBeGreaterThan(0);
    for (const item of tests) expect(standingOf(item, plans, old)?.state).toBe(old ? "unknown" : undefined);
    // The draft of an assistant is there without its writer.
    for (const item of items) if (item.kind === "analysis") expect(item.draftBy).toBeUndefined();
  });

  it.each(withPlans)("%s keeps its plans, says of each result whether it was planned, and offers nothing again", (name) => {
    const { items, chapter, plans } = readOutputs(opened(name))!;
    expect(plans).toEqual(opened(name).plans);
    expect(plans.map((p) => readPlan(p)?.from)).toEqual(["map", "request"]);
    expect(hasOldPlan(plans, items, chapter)).toBe(false);
    // That version did not write down what was left of a plan, so nobody can say that something is.
    expect(plans.map((p) => progressOf(p, items))).toEqual([null, null]);
    const states = items.flatMap((i) => (i.kind === "analysis" && isTest(i.result) ? [standingOf(i, plans, false)?.state] : []));
    expect(states).toContain("planned");
  });

  it.each(files)("%s can be read in both languages", (name) => {
    for (const item of readOutputs(opened(name))!.items) {
      if (item.kind !== "analysis") continue;
      for (const locale of ["ar", "en"] as const) expect(buildReport(item.result, locale).tables.length).toBeGreaterThan(0);
    }
  });
});
