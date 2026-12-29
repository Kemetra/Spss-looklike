import { describe, expect, it } from "vitest";
import { documentText } from "../i18n/chapter";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER, decide, resolve, type Chapter, type Hypothesis, type LinkedResult } from "./chapter";
import { WEAKENING, limitsOf } from "./chapterCautions";
import { NAMED_REASONS, decisionWithReasons, reasonsOf } from "./chapterReasons";
import { buildChapter } from "./chapterReport";
import { findingsOf } from "./findings";
import type { AnalysisItem } from "./outputs";
import { NO_PAPERS } from "./papers";
import { buildDeck } from "./slides";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON } from "./thesisVoice";
import { vivaQuestions } from "./viva";

/** Real results of the app's own sample questionnaire, which holds invented answers, with notes put in. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
type Note = DataAnalysisResult["notes"][number];
const note = (code: string, key: string, ...names: string[]): Note => ({ code, detail: { key, names } });
const withNotes = (name: string, ...notes: Note[]) => {
  const r = structuredClone(results[name]);
  r.notes.push(...notes);
  return r;
};
const item = (result: DataAnalysisResult): AnalysisItem => ({ id: "a", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result });
const link = (findings: string[] | null, patch: Partial<LinkedResult> = {}): LinkedResult => ({ itemId: "a", findings, expected: null, skip: [], ...patch });
const LOCALES = ["en", "ar"] as const;

const told = (result: DataAnalysisResult, findings: string[] | null, locale: "en" | "ar" = "en", text = "x") => {
  const linked = resolve([link(findings)], [item(result)], text, locale, "research");
  const decision = decide("research", linked, text);
  const d = documentText(locale, false);
  return { decision, d, reasons: reasonsOf(decision, linked, locale, d) };
};
const regression = results.regression;
const factors = findingsOf(regression, "en").filter((f) => f.key.startsWith("factor:"));
const columnOf = (key: string) => key.replace(/^factor:/, "").replace(/=.*/, "");

describe("the reason beside a decision", () => {
  it("has words for every note that takes weight from an answer, or the note leaves no decision", () => {
    const noDecision = ["rows_not_apart", "same_for_place", "negative_variance", "constructs_not_apart", "axes_impossible_together", "errors_impossible_together"];
    expect([...new Set([...NAMED_REASONS, ...noDecision])].sort()).toEqual([...WEAKENING].sort());
    expect(NAMED_REASONS.filter((c) => noDecision.includes(c))).toEqual([]);
  });

  it("is said of the factor that the note is about, and of no other one", () => {
    const [first, second] = factors;
    const r = withNotes("regression", note("one_person_turns", columnOf(first.key), first.names[0]));
    for (const locale of LOCALES) {
      const about = told(r, [first.key], locale);
      expect(about.reasons.said).toHaveLength(1);
      const other = told(r, [second.key], locale);
      expect(other.reasons).toEqual({ said: [], more: true });
      // The limits stand above, and the sentence says no more than that.
      expect(decisionWithReasons(other.decision, other.reasons, other.d)).toContain(other.d.limitsAbove);
      expect(decisionWithReasons(other.decision, other.reasons, other.d, false)).toBe(other.d.decision(other.decision));
    }
  });

  it("says for how many of the results it holds", () => {
    const [first, second] = factors;
    const r = withNotes("regression", note("one_person_turns", columnOf(first.key), first.names[0]));
    const said = (locale: "en" | "ar") => told(r, [first.key, second.key], locale).reasons.said[0].replace(/[\u00a0\u200e\u200f]/g, (c) => (c === "\u00a0" ? " " : ""));
    expect(said("en")).toMatch(/^one person alone .* \(1 of 2 results\)$/);
    expect(said("ar")).toMatch(/شخص واحد وحده.* \(في 1 من 2 من النتائج\)$/);
    expect(told(withNotes("regression", note("tiny_groups", "x", "x")), [first.key, second.key]).reasons.said).toEqual(["a group has fewer than 5 people"]);
  });

  it("does not say of one group what is known of the factor only", () => {
    const [first] = factors;
    const v = columnOf(first.key);
    const r = withNotes("regression", note("one_person_turns", v, first.names[0]), note("reference_group", `${v}=1`, "A"));
    const table = r.tables.find((t) => t.rows.some((x) => x.label.key.startsWith(v)))!;
    const row = table.rows.find((x) => x.label.key.startsWith(v))!;
    row.label.key = `${v}=2`;
    table.rows.push({ ...structuredClone(row), label: { key: `${v}=3`, names: ["C"] } });
    const group = findingsOf(r, "en").find((f) => f.key === `factor:${v}=3`)!;
    expect(told(r, [group.key]).reasons.said[0]).toBe("one person alone decides the answer about a group of this factor");
  });

  it("puts the gravest first and stops at two", () => {
    const f = factors[0];
    const v = columnOf(f.key);
    const { reasons, decision, d } = told(withNotes("regression", note("tiny_groups", "x", "x"), note("uneven_spread", v, f.names[0]), note("one_person_turns", v, f.names[0])), [f.key]);
    expect(reasons.said.map((x) => x.slice(0, 16))).toEqual(["one person alone", "the results are "]);
    expect(reasons.more).toBe(true);
    expect(decisionWithReasons(decision, reasons, d)).toContain(d.otherLimits);
  });

  it("changes no decision, addresses nobody and names no person, value or group", () => {
    const f = factors[0];
    for (const code of NAMED_REASONS) {
      const r = withNotes("regression", note(code, columnOf(f.key), f.names[0], "Zed 77"));
      for (const locale of LOCALES) {
        const { decision, reasons, d } = told(r, [f.key], locale);
        expect(decision, code).toEqual(told(regression, [f.key], locale).decision);
        const text = decisionWithReasons(decision, reasons, d);
        expect(text.startsWith(d.decision(decision).replace(/\.$/, "")), code).toBe(true);
        expect(text, code).not.toMatch(TO_THE_PERSON);
        expect(text, code).not.toContain("Zed");
        expect(text, code).not.toContain("77");
        expect(text, code).not.toMatch(/undefined|\.\.|\.,/);
      }
    }
  });

  it("is silent where nothing limits the result", () => {
    for (const [name, r] of Object.entries(results)) {
      if (limitsOf(r, "en").length > 0) continue;
      for (const f of findingsOf(r, "en")) expect(told(r, [f.key]).reasons, `${name} ${f.key}`).toEqual({ said: [], more: false });
    }
  });

  it("is silent where there is no decision", () => {
    const rows = told(withNotes("welch", note("rows_not_apart", "V1", "Branch"), note("tiny_groups", "x", "x")), null);
    expect(rows.decision.kind).toBe("withheld");
    expect(rows.reasons.said).toEqual([]);
  });

  it("is the same in the chapter, its table, the slides and the viva room", () => {
    const f = factors.find((x) => x.clear)!;
    const r = withNotes("regression", note("one_person_turns", columnOf(f.key), f.names[0]));
    for (const locale of LOCALES) {
      const h: Hypothesis = { id: "h", text: `${f.names[0]} matters`, kind: "research", results: [link([f.key])], comment: "" };
      const chapter: Chapter = { ...NEW_CHAPTER, hypotheses: [h] };
      const items = [item(r)];
      const [reason] = told(r, [f.key], locale).reasons.said;
      expect(reason).toBeTruthy();
      const blocks = buildChapter(chapter, items, DEFAULT_LOOK, locale).blocks!;
      expect(blocks.some((b) => b.type === "text" && b.tone === "strong" && b.text.includes(reason))).toBe(true);
      expect(blocks.some((b) => b.type === "table" && b.rows.some((row) => row.at(-1)?.endsWith(`${reason} *`)))).toBe(true);
      expect(JSON.stringify(buildDeck(items, NO_PAPERS, locale, { chapter, items }).slides)).toContain(`${reason} *`);
      const asked = vivaQuestions(items, chapter, locale);
      expect(asked.filter((q) => q.cover.some((c) => c.includes(reason)))).toHaveLength(1);
    }
  });

  it("puts no more decisions with reasons on a slide than it has room for", () => {
    const f = factors[0];
    const r = withNotes("regression", note("uneven_spread", columnOf(f.key), f.names[0]), note("one_person_turns", columnOf(f.key), f.names[0]));
    const hypotheses = Array.from({ length: 9 }, (_, i): Hypothesis => ({ id: `h${i}`, text: "This one matters", kind: "research", results: [link([f.key])], comment: "" }));
    const { slides } = buildDeck([item(r)], NO_PAPERS, "en", { chapter: { ...NEW_CHAPTER, hypotheses }, items: [item(r)] });
    const rows = slides.flatMap((s) => (s.table?.rows.some((x) => x[2].endsWith(" *")) ? [s.table.rows.length] : []));
    expect(rows.reduce((a, b) => a + b, 0)).toBe(9);
    expect(Math.max(...rows)).toBeLessThanOrEqual(4);
  });
});
