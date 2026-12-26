import { describe, expect, it } from "vitest";
import { documentText } from "../i18n/chapter";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER, decide, readChapter, resolve, type Chapter, type Hypothesis, type LinkedResult } from "./chapter";
import { rereadOf } from "./chapterCautions";
import { entriesOf, isYes } from "./chapterEntries";
import { yoursIn } from "./chapterNeeds";
import { buildChapter } from "./chapterReport";
import type { AnalysisItem, OutputItem } from "./outputs";
import type { MethodId } from "./plannedMethods";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON } from "./thesisVoice";

/** Real results of the app's own sample questionnaire, which holds invented answers, and some with one number changed. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
type Change = (r: DataAnalysisResult) => void;
const cell = (table: string, column: string, value: number): Change => (r) => {
  const t = r.tables.find((x) => x.id === table)!;
  t.rows[0].cells[t.columns.findIndex((c) => c.key === column)] = value;
};
const changed = (name: string, ...changes: Change[]) => {
  const r = structuredClone(results[name]);
  changes.forEach((c) => c(r));
  return r;
};
const item = (id: string, result: DataAnalysisResult = results[id], patch: Partial<AnalysisItem> = {}): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result, ...patch });
const link = (itemId: string, patch: Partial<LinkedResult> = {}): LinkedResult => ({ itemId, findings: null, expected: null, skip: [], ...patch });
const hypothesis = (text: string, linked: LinkedResult[], patch: Partial<Hypothesis> = {}): Hypothesis => ({ id: text, text, kind: "research", results: linked, comment: "", ...patch });
const chapterOf = (hypotheses: Hypothesis[], patch: Partial<Chapter> = {}): Chapter => ({ ...NEW_CHAPTER, hypotheses, ...patch });
const textsOf = (chapter: Chapter, items: OutputItem[], locale: "ar" | "en" = "en") => buildChapter(chapter, items, DEFAULT_LOOK, locale).blocks!.flatMap((b) => (b.type === "text" ? [b.text.replace(/\u00a0/g, " ")] : []));

const POSITIVE = "The more the ease, the more the satisfaction";
const DIFFER = "Men and women differ in satisfaction";
/** The t-test is not significant, and this Mann-Whitney test is. */
const clearRanks = item("ranks", changed("mann_whitney", cell("mann_whitney", "p", 0.01)));
const against = item("against", changed("correlation", cell("correlation_pairs", "r", -0.4)));

describe("several results behind one hypothesis", () => {
  it("say so when some go against its direction, and are no yes", () => {
    const h = hypothesis(POSITIVE, [link("correlation", { expected: 1 }), link("against", { expected: 1 })]);
    const items = [item("correlation"), against];
    const decision = decide(h.kind, resolve(h.results, items, h.text, "en"), h.text);
    expect(decision).toEqual({ kind: "partly", good: 1, total: 2, against: 1 });
    expect(isYes(decision)).toBe(false);
    expect(textsOf(chapterOf([h]), items).join("\n")).toMatch(/do not agree with one another at the 0\.05 level: 1 of 2 support the hypothesis, and 1 of 2 are statistically significant in the opposite direction/);
    expect(textsOf(chapterOf([h]), items, "ar").join("\n")).toContain("والنتائج الدالة في عكس الاتجاه المتوقع 1 من 2");
    expect(documentText("en", false).short(decision).replace(/\u00a0/g, " ")).toBe("Results disagree (for: 1 of 2, against: 1 of 2)");
  });

  it("never call a hypothesis opposite without saying how many results are", () => {
    const h = hypothesis(POSITIVE, [link("weak", { expected: 1 }), link("against", { expected: 1 })]);
    const items = [item("weak", changed("correlation", cell("correlation_pairs", "p", 0.4))), against];
    expect(decide(h.kind, resolve(h.results, items, h.text, "en"), h.text)).toEqual({ kind: "opposite", good: 0, total: 2, against: 1 });
    expect(textsOf(chapterOf([h]), items).join("\n")).toContain("No result supports the hypothesis at the 0.05 level, and 1 of 2 are statistically significant in the opposite direction.");
  });

  it("name the tests about the same variables that do not agree", () => {
    const h = hypothesis(DIFFER, [link("welch"), link("ranks")]);
    const items = [item("welch"), clearRanks];
    for (const locale of ["en", "ar"] as const) {
      const told = textsOf(chapterOf([h]), items, locale).find((x) => /These results concern the same|تتناول هذه النتائج المتغيرات نفسها/.test(x))!;
      const [clear, unclear] = told.split(/Not statistically significant|وغير الدالة/);
      expect(clear).toContain("p = .010");
      expect(unclear).toContain("p = .831");
      expect(told).not.toMatch(TO_THE_PERSON);
    }
  });

  it("say when two significant ones point in opposite directions", () => {
    const h = hypothesis("Ease is related to satisfaction", [link("correlation"), link("against")]);
    expect(textsOf(chapterOf([h]), [item("correlation"), against]).join("\n")).toContain("point in opposite directions");
  });

  it("add nothing when they agree, or when one result has several numbers", () => {
    const agree = hypothesis(DIFFER, [link("welch"), link("mann_whitney")]);
    const one = hypothesis("Ease is related to satisfaction", [link("regression", { findings: ["factor:V17", "factor:V18"] })]);
    expect(textsOf(chapterOf([agree, one]), [item("welch"), item("mann_whitney"), item("regression")]).join("\n")).not.toContain("These results concern the same");
  });
});

describe("a method that the plan does not name", () => {
  const named = (...ids: MethodId[]) => ids.map((id) => ({ id, text: "x", section: "", off: false }));
  const h = hypothesis(DIFFER, [link("welch")]);
  it("is told beside its result", () => {
    expect(textsOf(chapterOf([h], { named: named("mann_whitney", "alpha") }), [item("welch")]).join("\n")).toContain("The research plan names this method: Mann-Whitney test. Another one was used here.");
  });
  it("is not looked for when the plan names this one too, or the person said that it is not needed", () => {
    for (const plan of [named("mann_whitney", "t_two"), named("alpha"), named("mann_whitney").map((n) => ({ ...n, off: true }))])
      expect(textsOf(chapterOf([h], { named: plan }), [item("welch")]).join("\n")).not.toContain("The research plan names");
  });
});

describe("several hypotheses tested together", () => {
  const items = ["welch", "correlation", "kendall", "anova"].map((id) => item(id));
  const said = (...hypotheses: Hypothesis[]) => textsOf(chapterOf(hypotheses), items).find((x) => x.startsWith("The significance level"))!;
  it("bring a word about their number, which was not corrected for", () => {
    expect(said(hypothesis(DIFFER, [link("welch")]), hypothesis("Ease is related to satisfaction", [link("correlation")]))).toMatch(/2 hypotheses were tested, each at this level\. The level was not adjusted for their number/);
    expect(said(hypothesis(DIFFER, [link("welch")]), hypothesis("Which one is higher?", [link("anova")], { kind: "question" }))).toBe("The significance level is 0.05.");
  });
  it("bring none where one table adjusted for all of them", () => {
    expect(said(hypothesis("Mean ease is related to Mean satisfaction", [link("kendall")]), hypothesis("Mean interaction is related to Mean satisfaction", [link("kendall")]))).toBe("The significance level is 0.05.");
  });
});

describe("a hypothesis that the data have no measure of", () => {
  it("says what is missing instead of an empty place", () => {
    expect(textsOf(chapterOf([hypothesis("Sleep is related to stress", [], { lacks: "stress" })]), []).join("\n")).toContain("[The data have no measure of this: stress]");
  });
});

describe("words and decisions about older numbers", () => {
  const [early, seen, later] = ["2026-01-01T10:00:00.000Z", "2026-01-02T10:00:00.000Z", "2026-01-03T10:00:00.000Z"];
  const at = (r: DataAnalysisResult, ranAt: string) => ({ ...r, ranAt });
  const first = at(results.welch, early);
  const kept = (result: DataAnalysisResult, replacedAt: string) => ({ result, made: null, aiDraft: null, replacedAt });
  const again = at(changed("welch", cell("t_test", "p", 0.02)), later);
  const close = at(changed("welch", cell("t_test", "p", 0.7)), later);
  const h = hypothesis(DIFFER, [link("w")], { comment: "They do not differ here", seen });
  const of = (one: Hypothesis, entry: AnalysisItem, changes?: Chapter["changes"]) => rereadOf(one, { changes }, [entry], "en");

  it("are to be read again until the person has looked", () => {
    const now = item("w", again, { earlier: [kept(first, later)] });
    expect(of(h, now)).toEqual({ words: true, decision: true });
    expect(of({ ...h, comment: "" }, now)).toEqual({ words: false, decision: true });
    expect(of(h, item("w", close, { earlier: [kept(first, later)] }))).toEqual({ words: true, decision: false });
    expect(of({ ...h, comment: "" }, item("w", close, { earlier: [kept(first, later)] }))).toBeNull();
    expect(of({ ...h, seen: "2026-01-04T10:00:00.000Z" }, now)).toBeNull();
    // Written before the app kept the time.
    expect(of({ ...h, seen: undefined }, now)).toEqual({ words: true, decision: true });
  });

  it("are fine again when the older numbers are put back", () => {
    expect(of(h, item("w", first, { earlier: [kept(again, "2026-01-05T10:00:00.000Z")] }))).toBeNull();
    // The person looked at the newer ones in between.
    expect(of({ ...h, seen: "2026-01-04T10:00:00.000Z" }, item("w", first, { earlier: [kept(again, "2026-01-05T10:00:00.000Z")] }))).toEqual({ words: true, decision: true });
  });

  it("stand in the chapter with a line to the person, and in the list of what it needs", () => {
    const entry = item("w", again, { earlier: [kept(first, later)] });
    const chapter = chapterOf([h]);
    const lines = textsOf(chapter, [entry]);
    expect(lines[lines.indexOf("They do not differ here") - 1]).toMatch(/^\[The words below were written before/);
    expect(yoursIn(chapter, [entry], "en").reread).toHaveLength(1);
    expect(yoursIn(chapterOf([{ ...h, seen: "2026-01-04T10:00:00.000Z" }]), [entry], "en").reread).toEqual([]);
    expect(entriesOf(chapter, [entry], "en")[0].decision.kind).toBe("supported");
  });

  it("keep the time with the thesis", () => {
    expect(readChapter(JSON.parse(JSON.stringify(chapterOf([h]))))!.hypotheses[0].seen).toBe(seen);
  });
});
