import { describe, expect, it } from "vitest";
import { documentText } from "../i18n/chapter";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, decide, resolve, type Chapter, type Hypothesis, type LinkedResult } from "./chapter";
import { WEAKENING, limitsOf } from "./chapterCautions";
import { NAMED_REASONS, decisionWithReasons, reasonsOf, shortWithReasons } from "./chapterReasons";
import { buildChapter } from "./chapterReport";
import { findingsOf } from "./findings";
import type { AnalysisItem } from "./outputs";
import { NO_PAPERS } from "./papers";
import { buildDeck } from "./slides";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON } from "./thesisVoice";
import { LEAVES_OPEN } from "./unsettled";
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
    // An assistant gets this one in the place of another, and no report has a sentence about it.
    const named = NAMED_REASONS.filter((c) => c !== "doubt_kept_here");
    expect([...new Set([...named, ...noDecision])].sort()).toEqual([...WEAKENING].sort());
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

  it("says of a correlation that one person decides it, for that pair alone", () => {
    const [f, other] = findingsOf(results.correlations, "en");
    const words = { one_person_turns: ["one person alone decides this answer", "يحسم هذه الإجابة شخص واحد وحده"], one_person_pulls: ["the size of this number rests heavily on one person", "حجم هذا الرقم يعتمد كثيرًا على شخص واحد"], one_person_holds: ["one person alone makes this number possible", "وجود هذا الرقم يعتمد على شخص واحد وحده"] };
    for (const [code, said] of Object.entries(words)) for (const [i, locale] of LOCALES.entries()) {
      const r = { ...withNotes("correlations", note(code, f.key, ...f.names)), method: "pearson" as const };
      expect(told(r, [f.key], locale).reasons.said, code).toEqual([said[i]]);
      expect(told(r, [other.key], locale).reasons.said, code).toEqual([]);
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
    expect(told(r, [group.key]).reasons.said[0]).toBe("one person alone decides one of the answers about this factor");
  });

  it("says of a column held constant that it shares answers, for the pair that it is about", () => {
    const [f] = findingsOf(results.partial, "en");
    const [one] = f.key.replace(/^pair:/, "").split("|");
    const words = ["what was held constant shares answers with one of the two", "ما تم تثبيته يشترك في بعض الإجابات مع أحد الاثنين"];
    for (const [i, locale] of LOCALES.entries()) {
      expect(told(withNotes("partial", note("held_shares", `${one}|V99`, f.names[0], "Total")), [f.key], locale).reasons.said[0]).toContain(words[i]);
      // It is held constant for a column of another pair.
      expect(told(withNotes("partial", note("held_shares", `V98|${one}`, "Other", f.names[0])), [f.key], locale).reasons).toEqual({ said: [], more: true });
      // The report says it first of all, with both names, and the slide says it too.
      const r = withNotes("partial", note("held_shares", `${one}|V99`, f.names[0], "Total"));
      const [first] = buildReport(r, locale).paragraphs;
      expect(first).toContain(["What was held constant shares answers", "ما تم تثبيته يشترك"][i]);
      expect(first).toContain("Total");
      expect(first).toContain(f.names[0]);
      // Under a table of several answers too, where no other line of the report stands.
      const many = withNotes("partial_many", note("held_shares", `${one}|V99`, f.names[0], "Total"));
      for (const x of [r, many]) expect(buildDeck([item(x)], NO_PAPERS, locale, { chapter: NEW_CHAPTER, items: [] }).slides.flatMap((s) => s.lines).filter((l) => l.startsWith(["What was held constant shares answers", "ما تم تثبيته يشترك"][i]))).toHaveLength(1);
    }
  });

  it("says last that what was found is small, and never in place of a limit", () => {
    const [f] = findingsOf(results.correlations, "en");
    const weak = (...notes: Note[]) => {
      const r = withNotes("correlations", ...notes);
      const t = r.tables.find((x) => x.id === "correlation_pairs")!;
      const row = t.rows.find((x) => x.label.key === f.key)!;
      for (const [key, v] of [["r", 0.05], ["p", 0.0001], ["p_holm", 0.0002]] as const) row.cells[t.columns.findIndex((c) => c.key === key)] = v;
      return r;
    };
    const { decision, reasons, d } = told(weak(), [f.key]);
    expect(reasons).toEqual({ said: [], small: ["the relationship is very weak"], more: false });
    expect(decisionWithReasons(decision, reasons, d)).toMatch(/^The results support the hypothesis.*, but the relationship is very weak\.$/);
    expect(told(weak(), [f.key], "ar").reasons.small).toEqual(["العلاقة ضعيفة جدًا"]);
    const both = told(weak(note("one_person_turns", f.key, ...f.names)), [f.key]).reasons;
    expect(both).toEqual({ said: ["one person alone decides this answer"], small: ["the relationship is very weak"], more: false });
    // The table of the decisions says it too.
    expect(shortWithReasons("Yes", { said: [], small: ["the relationship is very weak"], more: false }, d)).toContain("the relationship is very weak");
    // The viva room asks for the size apart from the limits.
    const small = item(weak());
    const chapter: Chapter = { ...NEW_CHAPTER, hypotheses: [{ id: "h", kind: "research", text: "x", results: [link([f.key])], comment: "" }] };
    for (const [i, locale] of LOCALES.entries()) {
      const cover = vivaQuestions([small], chapter, locale).flatMap((q) => q.cover);
      expect(cover.filter((c) => c.includes(["the relationship is very weak", "العلاقة ضعيفة جدًا"][i]))).toEqual([["Say yourself how large it is: the relationship is very weak.", "اذكر بنفسك مقدار ما وجدته: العلاقة ضعيفة جدًا."][i]]);
    }
    // Three limits have no room for it, and the third is still pointed to.
    const full = told(weak(note("one_person_turns", f.key, ...f.names), note("scales_look_different", "x", "x"), note("tiny_groups", "x", "x")), [f.key]).reasons;
    expect(full.said).toHaveLength(2);
    expect(full).toEqual({ said: full.said, more: true });
    // Beside two limits that are all named, nothing more is pointed to.
    const two = told(weak(note("one_person_turns", f.key, ...f.names), note("tiny_groups", "x", "x")), [f.key]).reasons;
    expect(two).toEqual({ said: two.said, more: false });
    // Where the decision is no plain yes, it is not called a limit.
    const partly = decisionWithReasons({ ...decision, kind: "partly" }, reasons, d);
    expect(partly).toMatch(/ Beside this, the relationship is very weak\.$/);
    expect(partly).not.toContain("limits");
    // A limit that is about another pair has no words here, and is still pointed to.
    const other = findingsOf(results.correlations, "en")[1];
    expect(told(weak(note("one_person_turns", other.key, ...other.names)), [f.key]).reasons).toEqual({ said: [], small: ["the relationship is very weak"], more: true });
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
        // These results are from before the rule for what is not settled, so they keep their verdict, and say what it would be today.
        const { today, ...own } = decision;
        expect(own, code).toEqual(told(regression, [f.key], locale).decision);
        expect(today?.kind, code).toBe(LEAVES_OPEN.includes(code) ? "unsettled" : undefined);
        const text = decisionWithReasons(decision, reasons, d);
        expect(text.startsWith(d.decided(decision).replace(/\.$/, "")), code).toBe(true);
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
    const rows = told(withNotes("welch", note("rows_not_apart", "V1", "Family"), note("tiny_groups", "x", "x")), null);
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

  it("tells a score from another score beside the same column", () => {
    // Scores that the app made have keys of their own.
    const r = structuredClone(results.correlations);
    const [a, b] = ["V17", "V18"];
    const scores = JSON.parse(JSON.stringify(r).replaceAll(`"${a}|${b}"`, `"V2|S1"`).replaceAll(`"${a}|V19"`, `"V2|S2"`)) as DataAnalysisResult;
    scores.notes.push(note("bent_pair", "V2|S1", "one", "other"));
    expect(told(scores, ["V2|S1"]).reasons.said).toEqual(["the relationship is bent and not a straight line"]);
    expect(told(scores, ["V2|S2"]).reasons).toEqual({ said: [], more: true });
  });

  it("says nothing of a route because of one of its arrows, and does not choose between the total and the direct way", () => {
    const [x, m, y] = findingsOf(results.mediation, "en").find((f) => f.key.startsWith("indirect:"))!.names;
    const said = (key: string, n: Note) => told(withNotes("mediation", n), [key]).reasons.said;
    for (const code of ["one_person_turns", "one_person_pulls", "uneven_arrow"]) {
      for (const key of ["indirect:V17|V18|V19", "total_effect", "direct_effect"]) expect(said(key, note(code, "V18|V17", m, x)), `${code} ${key}`).toEqual([]);
      expect(said("indirect:V17|V18|V19", note(code, "V19|V17", y, x)), code).toEqual([]);
      for (const key of ["total_effect", "direct_effect"]) expect(said(key, note(code, "V19|V17", y, x))[0], code).toContain("the total or the direct relationship");
    }
    // The curve is looked for beside the mediators only.
    expect(said("total_effect", note("bent_arrow", "V19|V17", y, x))).toEqual([]);
    expect(said("direct_effect", note("bent_arrow", "V19|V17", y, x))).toEqual(["the relationship is bent and not a straight line"]);
  });

  it("does not take the arrow between two factors for their interaction", () => {
    const r = results.route_changed_twice;
    const f = findingsOf(r, "en").find((x) => x.key === "moderation:V18|V2|V19")!;
    expect(told(withNotes("route_changed_twice", note("one_person_turns", "V18|V2", f.names[0], f.names[1])), [f.key]).reasons.said).toEqual([]);
    const own = note("curve_or_interaction", "V19|V18|V2", f.names[2], f.names[0], f.names[1]);
    expect(told(withNotes("route_changed_twice", own), [f.key]).reasons.said).toEqual(["this interaction may be only a curve"]);
  });

  it("speaks of groups or answers only where a factor has several numbers", () => {
    const said = (name: string, key: string) => told(withNotes(name, note("one_person_turns", "V3", findingsOf(results[name], "en").find((f) => f.key === key)!.names[0])), [key]).reasons.said;
    expect(said("ordered", "factor:V3")).toEqual(["one person alone decides this answer"]);
    expect(said("unordered", "whole:V3")).toEqual(["one person alone decides one of the answers about this factor"]);
  });

  it("asks the test of each factor whether its relationship is the same everywhere, and the test of all for the whole", () => {
    for (const [name, table] of [["ordered", "same_slopes"], ["waiting_groups", "same_hazards"]]) {
      const r = structuredClone(results[name]);
      const t = r.tables.find((x) => x.id === table)!;
      const p = t.columns.findIndex((c) => c.key === "p");
      for (const row of t.rows) row.cells[p] = row.label.key === "V3" ? 0.4 : 0.001;
      const said = (key: string) => told(r, [key]).reasons.said.length;
      expect([said("factor:V3"), said("factor:V4|V4=2"), said("model")], name).toEqual([0, 1, 1]);
    }
  });

  it("says nothing of a comparison of curves because of the Cox model beside it", () => {
    const by = results.waiting_groups.group!;
    const r = withNotes("waiting_groups", note("few_events", "20", "20"), note("one_person_turns", "V4", by), note("high_vif", "V4", by), note("few_rows_per_predictor", "66", "66"));
    expect(told(r, ["groups"]).reasons).toEqual({ said: [], more: true });
    const few = told(withNotes("waiting_groups", note("few_events", "20", "20")), ["factor:V3"]).reasons.said;
    expect(few).toEqual(["it happened to few people for this many factors"]);
  });

  it("gives no reason that would speak for the decision", () => {
    const [f] = findingsOf(results.correlation, "en");
    const said = (p: number) => {
      const r = withNotes("correlation", note("uneven_pair", f.key, ...f.names));
      const t = r.tables.find((x) => x.id === "correlation_pairs")!;
      t.rows[0].cells[t.columns.findIndex((c) => c.key === "p")] = p;
      return told(r, [f.key]).reasons.said[0];
    };
    expect(said(0.001)).toContain("find a relationship too often");
    expect(said(0.7)).toBe("the spread is not even, so the interval is too narrow");
  });

  it("takes the test of all factors for the only one", () => {
    const r = structuredClone(results.ordered);
    const t = r.tables.find((x) => x.id === "same_slopes")!;
    t.rows = t.rows.slice(0, 1);
    t.rows[0].cells[t.columns.findIndex((c) => c.key === "p")] = 0.001;
    expect(told(r, ["factor:V3"]).reasons.said).toHaveLength(1);
  });

  it("does not take a difference between groups for the arrow that differs", () => {
    const f = findingsOf(results.pls_groups, "en").find((x) => x.key === "group:L1|L2")!;
    const [from, to] = f.names;
    for (const code of ["arrow_from_weights", "arrow_size_unsure"]) {
      const said = told(withNotes("pls_groups", note(code, "L2|L1", to, from)), [f.key]).reasons.said;
      expect(said.filter((x) => x.includes("arrow")), code).toEqual([]);
    }
  });

  it("blames no far value where only the order of the values counts", () => {
    const far = (name: string, column: string, key: string | null) => told(withNotes(name, note("far_value", "V9|V9=900", column, "900")), key ? [key] : null).reasons;
    expect(far("waiting_groups", results.waiting_groups.outcome!, "groups")).toEqual({ said: [], more: false });
    const [f] = findingsOf(results.correlations, "en");
    expect(far("correlations", f.names[0], f.key).said).toEqual([]);
    const [g] = findingsOf(results.correlation, "en");
    expect(far("correlation", g.names[0], g.key).said).toHaveLength(1);
  });

  it("says of rows that stand there twice what it may mean, and the answer stays", () => {
    const [f] = findingsOf(results.correlation, "en");
    const copied = withNotes("correlation", { code: "rows_repeat", detail: { key: "90", names: [] } });
    const { reasons } = told(copied, [f.key]);
    expect(reasons.said).toEqual(["some rows are exact copies of others, so the same people may be counted more than once"]);
    const kind = (result: DataAnalysisResult) => decide("research", resolve([link([f.key])], [item(result)], "x", "en", "research"), "x").kind;
    expect(kind(copied)).toBe(kind(results.correlation));
  });

  it("does not speak of the limits of a result that the decision does not rest on", () => {
    const rows = item(withNotes("welch", note("rows_not_apart", "V1", "Family")));
    const fine = { ...item(results.welch), id: "b" };
    const linked = resolve([link(null), { ...link(null), itemId: "b" }], [rows, fine], "x", "en", "research");
    const decision = decide("research", linked, "x");
    expect(decision.kind).toBe("unsupported");
    expect(reasonsOf(decision, linked, "en", documentText("en", false))).toEqual({ said: [], more: false });
  });
});
