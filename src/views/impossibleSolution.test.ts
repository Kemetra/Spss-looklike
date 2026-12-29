import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, newLink } from "./chapter";
import { entriesOf } from "./chapterEntries";
import { documentText } from "../i18n/chapter";
import { canDiffer, canProveImpossible, numbersCanDiffer } from "./engineRules";
import { fairSteps } from "./fairReport";
import { findingsOf } from "./findings";
import type { AnalysisItem } from "./outputs";
import { hasImpossibleSolution, isImpossiblePart } from "./semReport";
import { whyWithheld } from "./textEvidence";
import samples from "./testData/sampleResults.json";

const results = samples as unknown as Record<string, DataAnalysisResult>;
const saying = (name: string, ...notes: [code: string, key?: string, names?: string[]][]): DataAnalysisResult => ({ ...results[name], notes: [...results[name].notes, ...notes.map(([code, key = "", names = []]) => ({ code, detail: { key, names } }))] });
const plain = (r: DataAnalysisResult, locale: "en" | "ar" = "en") => buildReport(r, locale).paragraphs.join(" ").replace(/\u200e/g, "");
/** The sample with averages that may be compared. */
const FAIR = Object.keys(results).find((k) => results[k].analysis === "fairness" && fairSteps(results[k]).averages)!;
const decision = (r: DataAnalysisResult, text: string) => {
  const item = { id: "i", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: r } as AnalysisItem;
  return entriesOf({ ...NEW_CHAPTER, hypotheses: [{ id: "h", text, kind: "research", results: [newLink("i")], comment: "" }] }, [item], "en")[0].decision;
};

describe("a comparison of groups that came to an impossible solution", () => {
  it("decides nothing, at whichever of the first three steps it happened", () => {
    expect(FAIR).toBeDefined();
    const axis = findingsOf(results[FAIR], "en")[0].names[0];
    const text = `${axis} differs between the groups`;
    expect(decision(results[FAIR], text).kind).not.toMatch(/withheld|untested/);
    for (const [step, words] of [["pattern", "in one of the groups, which"], ["loadings", "when the loadings are held equal, which"], ["intercepts", "when the starting points of the items are held equal, which"]]) {
      const failed = saying(FAIR, ["negative_variance", "V1", ["Item one"]], ["impossible_step", step]);
      expect(hasImpossibleSolution(failed)).toBe(true);
      expect(findingsOf(failed, "en").every((f) => f.withheld === "impossible")).toBe(true);
      expect(decision(failed, text)).toMatchObject({ kind: "withheld", why: "impossible" });
      expect(documentText("en", false).short(decision(failed, text))).toBe("Cannot be judged from this result");
      expect(plain(failed)).toContain(words);
      expect(plain(failed)).not.toMatch(/the comparison is fair|standard deviations \(/);
      expect(plain(failed, "ar")).not.toContain("المقارنة عادلة:");
      // Neither the step itself nor the one that is compared with it is called supported.
      const all = ["pattern", "loadings", "intercepts", "errors"];
      const at = all.indexOf(step);
      const [en, ar] = [plain(failed), plain(failed, "ar")];
      const [names, arabic] = [["", "Equal loadings", "Equal starting points of the items", "Equal errors"], ["", "تساوي التشبعات", "تساوي نقاط بداية الفقرات", "تساوي الأخطاء"]];
      for (const i of [at, at + 1].filter((x) => x > 0)) {
        expect(en).toMatch(new RegExp(`${names[i]}: this step [^.]*so it says nothing`));
        expect(en).not.toMatch(new RegExp(`${names[i]}: (not )?supported`));
        expect(ar).not.toMatch(new RegExp(`${arabic[i]}: (غير )?مدعوم`));
      }
      expect(buildReport(failed, "en").cautions?.join(" ")).toContain("so it says nothing");
    }
    for (const code of ["constructs_not_apart", "axes_impossible_together", "errors_impossible_together"]) {
      const failed = saying(FAIR, [code], ["impossible_step", "intercepts"]);
      expect(decision(failed, text).kind, code).toBe("withheld");
      expect(plain(failed), code).toContain("cannot all be true at once");
    }
  });

  it("keeps its averages where only the step of the errors is impossible, and says so of that step", () => {
    const last = saying(FAIR, ["impossible_step", "errors"]);
    expect(findingsOf(last, "en")).toEqual(findingsOf(results[FAIR], "en"));
    expect(plain(last)).toContain("Equal errors: this step came to numbers that cannot be right together");
    expect(plain(last)).not.toMatch(/Equal errors: (not )?supported/);
    expect(plain(last, "ar")).toContain("تساوي الأخطاء: انتهت هذه الخطوة");
  });
});

describe("a comparison of groups that stops before the averages", () => {
  it("cannot be judged either when a step was impossible, and stays untested when none was", () => {
    const text = "The groups differ in trust";
    const stopped = (r: DataAnalysisResult) => ({ ...r, tables: r.tables.filter((t) => t.id !== "fair_means") });
    expect(decision(stopped(saying(FAIR, ["negative_variance", "V1", ["Item one"]], ["impossible_step", "pattern"], ["fair_step_missing", "intercepts"])), text)).toMatchObject({ kind: "withheld", why: "impossible" });
    expect(decision(stopped(saying(FAIR, ["fair_step_missing", "intercepts"])), text).kind).toBe("untested");
  });
});

describe("a part of a result that is impossible while the rest is sound", () => {
  it("is told apart, for the checker of the thesis", () => {
    const measures = saying("sem", ["measures_impossible"]);
    expect([isImpossiblePart(measures, "fornell_larcker", "A"), isImpossiblePart(measures, "sem_measurement", "measurement"), isImpossiblePart(measures, "sem_paths", "A|B"), isImpossiblePart(results.sem, "fornell_larcker", "A")]).toEqual([true, true, false, false]);
    const errors = saying(FAIR, ["impossible_step", "errors"]);
    expect([isImpossiblePart(errors, "fair_changes", "errors"), isImpossiblePart(errors, "fair_changes", "loadings"), isImpossiblePart(errors, "fair_means", "A")]).toEqual([true, false, false]);
    const place = (r: DataAnalysisResult, table: string, row: string) => ({ item: { id: "i", kind: "analysis", result: r }, names: [[]], implied: [], around: [], statistic: "cfi", cell: { table, row, column: "cfi" } }) as unknown as Parameters<typeof whyWithheld>[0];
    expect([whyWithheld(place(measures, "sem_measurement", "measurement")), whyWithheld(place(measures, "sem_fit", "cfi")), whyWithheld(place(errors, "fair_steps", "errors")), whyWithheld(place(errors, "fair_steps", "loadings"))]).toEqual(["impossible", null, "impossible", null]);
  });
});

describe("a model of axes", () => {
  it("is no evidence where the errors of its items cannot be right together", () => {
    for (const name of ["sem", "sem_ordered"]) {
      const failed = saying(name, ["errors_impossible_together", "V1|V2", ["Item one", "Item two"]]);
      expect(findingsOf(failed, "en").every((f) => f.withheld === "impossible")).toBe(true);
      expect(plain(failed)).toMatch(/most of all for “Item one” and “Item two”/);
      expect(plain(failed)).toContain("Do not rely on this as a finding");
    }
  });

  it("keeps its arrows where only the measures alone are impossible, and does not praise the axes by them", () => {
    const failed = saying("sem", ["measures_impossible"]);
    expect(hasImpossibleSolution(failed)).toBe(false);
    expect(findingsOf(failed, "en")).toEqual(findingsOf(results.sem, "en"));
    expect(plain(failed)).toContain("The arrows do not come from it");
    // It stays where a saved file leaves the sentences out.
    for (const locale of ["en", "ar"] as const) expect(buildReport(failed, locale).cautions?.some((c) => /^(The measurement model alone|نموذج القياس وحده)/.test(c))).toBe(true);
    expect(plain(failed)).not.toContain("each axis shares more with its own items");
    const marks = (r: DataAnalysisResult) => buildReport(r, "en").tables.find((t) => t.of?.id === "fornell_larcker")?.marks;
    expect(marks(failed)).toBeUndefined();
  });
});

describe("a result from before the app looked at every solution", () => {
  const old = (name: string, patch: Partial<DataAnalysisResult> = {}) => ({ ...results[name], engine: 13, ...patch });
  const three = { constructs: [1, 2, 3].map((i) => ({ name: `A${i}`, items: [`V${i}`, `V${i + 3}`] })), paths: [] } as unknown as DataAnalysisResult["structure"];
  it("can turn out to be impossible, with the same numbers", () => {
    for (const r of [old(FAIR), old("sem", { structure: three })]) expect([canDiffer(r), numbersCanDiffer(r), canProveImpossible(r)]).toEqual([true, false, true]);
    // With more changes behind it, both are said.
    expect([numbersCanDiffer(old("sem", { structure: three, engine: 5 })), canProveImpossible(old("sem", { structure: three, engine: 5 }))]).toEqual([true, true]);
  });
  it("is not called old where the older version saw everything", () => {
    const two = { ...three!, constructs: three!.constructs.slice(0, 2) };
    const said = { notes: [{ code: "negative_variance", detail: { key: "V1", names: ["V1"] } }] };
    for (const r of [old("sem", { structure: two }), old("sem", { structure: three, ...said }), old(FAIR, said), old("sem", { structure: three, details: { ordered: true } as never }), old("welch"), old("pls"), { ...results[FAIR], engine: 14 }]) expect([canDiffer(r), canProveImpossible(r)]).toEqual([false, false]);
    expect(canDiffer(old("sem", { structure: { ...two, errors: [["V1", "V4"]] } as never }))).toBe(true);
  });
});
