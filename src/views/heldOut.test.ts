import { describe, expect, it } from "vitest";
import held from "./testData/heldOut.json";
import { savedOf, type Locale } from "./testData/sentences";
import { checkWording } from "./thesisWording";

/**
 * 240 passages of invented theses beside invented results. Somebody who knew nothing of the rules wrote them and said what a supervisor would say of each, before the check read them.
 * The rules may be repaired after the passages with an odd number. Those with an even one are only counted, so that they still say how the check does on a text that nobody had in mind.
 * What came of it is in `docs/plans/2026-12-29-held-out-sentences.md`. When a count gets better, write the new one here and there.
 */
interface Passage {
  id: string;
  results: string;
  text: string;
  label: "right" | "wrong" | "wide" | "open";
}
type Said = "fault" | "wide" | "open" | "fits" | "nothing";
function saidOf({ id, results, text }: Passage): Said {
  const locale = id.slice(0, 2) as Locale;
  const lines = [locale === "ar" ? "# نتائج الدراسة" : "# Results", ...text.split(" // ")].map((t) => {
    const [, marks, said] = /^(#*)\s*([\s\S]*)$/.exec(t)!;
    return { text: said, level: marks.length || null, bold: false, table: false };
  });
  const { remarks, fits } = checkWording(lines, null, savedOf(results, locale), new Set(), locale);
  const states = remarks.map((r) => r.state);
  return states.some((s) => s === "differs" || s === "old") ? "fault" : states.includes("wide") ? "wide" : states.length > 0 ? "open" : fits > 0 ? "fits" : "nothing";
}
const said = (held as Passage[]).map((p) => ({ ...p, says: saidOf(p) }));
const count = (rows: typeof said, label: Passage["label"], ...says: Said[]) => rows.filter((r) => r.label === label && says.includes(r.says)).length;

describe("sentences that nobody wrote for the rules", () => {
  it("are never blamed when they are right", () => {
    expect(said.filter((r) => r.label === "right" && (r.says === "fault" || r.says === "wide")).map((r) => r.id)).toEqual([]);
  });
  it("that claim more than the study can show are counted", () => {
    expect(count(said, "wide", "fault", "wide")).toBe(3);
  });
  it.each([
    ["odd", 1, { caught: 3, open: 20, passed: 24 }],
    ["even", 0, { caught: 3, open: 19, passed: 20 }],
  ])("are counted, those with an %s number", (_, rest, counts) => {
    const rows = said.filter((r) => Number(r.id.slice(3)) % 2 === rest);
    expect({ caught: count(rows, "wrong", "fault", "wide"), open: count(rows, "wrong", "open"), passed: count(rows, "wrong", "fits", "nothing") }).toEqual(counts);
  });
});
