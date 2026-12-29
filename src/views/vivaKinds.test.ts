import { describe, expect, it } from "vitest";
import { doubtText, kindsIn, vivaText } from "../i18n/viva";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER, type Chapter } from "./chapter";
import type { AnalysisItem } from "./outputs";
import { agreesWeakly } from "./ratersReport";
import { fitsPoorly } from "./semReport";
import sample from "./testData/sampleResults.json";
import { vivaQuestions, type VivaQuestion } from "./viva";
import { buildVivaSheet } from "./vivaReport";
import { wideClaimsIn } from "./wideClaims";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const LANGUAGES = ["en", "ar"] as const;
const item = (id: string, result = results[id]): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result });
const noted = (id: string, code: string, key = "", names = ["Ease", "Q1"]): DataAnalysisResult => ({ ...results[id], notes: [...results[id].notes, { code, detail: { key, names } }] });
const change = (id: string, table: string, row: number, column: string, value: number): DataAnalysisResult => {
  const result = structuredClone(results[id]);
  const t = result.tables.find((x) => x.id === table)!;
  t.rows[row].cells[t.columns.findIndex((c) => c.key === column)] = value;
  return result;
};
const linked = (id: string, text: string): Chapter => ({ ...NEW_CHAPTER, hypotheses: [{ id: "h", text, kind: "research", comment: "", results: [{ itemId: id, findings: null, expected: 1, skip: [] }] }] });
const kindOf = (questions: VivaQuestion[], id: string) => questions.find((q) => q.id === id)?.kind;
const pointed = (questions: VivaQuestion[]) => questions.filter((q) => ["defect", "unsupported", "limitation"].includes(q.kind)).map((q) => q.id);

describe("the kind of a question", () => {
  it("raises no objection to a sound study", () => {
    for (const locale of LANGUAGES) for (const id of ["welch", "correlation", "regression", "sem", "raters_two", "reliability"].filter((x) => results[x])) {
      const questions = vivaQuestions([item(id)], null, locale);
      expect(pointed(questions), id).toEqual([]);
      expect(questions.filter((q) => q.kind === "unassessed").map((q) => q.id), id).toEqual(["weakest", "new"]);
      expect(questions.flatMap((q) => q.evidence).some((e) => e.doubt), id).toBe(false);
    }
  });

  it("calls an inadmissible model a critical defect once, with or without a hypothesis, and none of its numbers evidence", () => {
    for (const code of ["negative_variance", "constructs_not_apart", "axes_impossible_together", "errors_impossible_together"]) for (const locale of LANGUAGES) {
      const failed = [item("sem", noted("sem", code))];
      const alone = vivaQuestions(failed, null, locale);
      const said = alone.find((q) => q.id === "impossible")!;
      expect(said.kind, code).toBe("defect");
      expect(said.evidence.map((e) => e.doubt), code).toEqual([undefined, "impossible"]);
      expect(said.evidence[0].texts, code).toHaveLength(1);
      expect(kindOf(alone, "method:fit")).toBe("unassessed");
      const through = vivaQuestions(failed, linked("sem", "Ease raises satisfaction"), locale);
      expect(through.filter((q) => q.kind === "defect").map((q) => q.id)).toEqual(["hypothesis:h:impossible"]);
      for (const q of [...alone, ...through]) for (const e of q.evidence) {
        if (e.texts.some((x) => /β|χ²|CFI|AVE/.test(x))) expect(e.doubt, q.id).toBe("impossible");
        // The reason stands once above the numbers.
        if (e.doubt) expect(e.texts.join(), q.id).not.toMatch(/no evidence|ليست دليلًا/);
      }
    }
  });

  it("limits only the part that is impossible", () => {
    for (const locale of LANGUAGES) for (const result of [noted("sem", "measures_impossible"), noted("fair_released", "impossible_step", "errors")]) {
      const questions = vivaQuestions([item("x", result)], null, locale);
      expect(pointed(questions)).toEqual(["impossible_part"]);
      expect(questions.find((q) => q.id === "impossible_part")!.evidence[0].texts).toHaveLength(1);
    }
  });

  it("tells a test that does not suit the rows from one that only may not", () => {
    const kind = (code: string) => kindOf(vivaQuestions([item("welch", noted("welch", code, "", ["Branch"]))], null, "en"), "method:rows_together");
    expect(["rows_not_apart", "places_ignored", "rows_counted", "rows_may_share"].map(kind)).toEqual(["defect", "limitation", "limitation", "unassessed"]);
    const questions = vivaQuestions([item("welch", noted("welch", "rows_not_apart", "", ["Branch"]))], null, "en");
    // How many people there were is a fact, whatever the test is worth.
    expect(questions.find((q) => q.id === "sample")).toMatchObject({ kind: "question", evidence: [{ texts: [expect.any(String)] }] });
    expect(questions.find((q) => q.id === "sample")!.evidence[0].doubt).toBeUndefined();
    expect(questions.find((q) => q.id === "method:welch")!.evidence.every((e) => e.doubt === "rows")).toBe(true);
  });

  it("calls weak agreement and poor fit limits, and not faults", () => {
    const kappa = (value: number, same = 60) => {
      const t = change("raters_two", "kappa", 0, "kappa", value);
      const table = t.tables.find((x) => x.id === "kappa")!;
      table.rows[0].cells[table.columns.findIndex((c) => c.key === "agree_percent")] = same;
      return t;
    };
    expect([kappa(0.4), kappa(0.41), kappa(0.2, 92)].map(agreesWeakly)).toEqual([true, false, false]);
    expect(agreesWeakly(change("raters_two", "kappa", 0, "p", 0.05))).toBe(true);
    const misfit = change("sem", "sem_fit", results.sem.tables.find((t) => t.id === "sem_fit")!.rows.findIndex((r) => r.label.key === "cfi"), "value", 0.8);
    expect([fitsPoorly(misfit), fitsPoorly(results.sem)]).toEqual([true, false]);
    for (const locale of LANGUAGES) {
      const weak = vivaQuestions([item("raters", kappa(0.3))], null, locale);
      expect(pointed(weak)).toEqual(["method:raters"]);
      expect(weak.find((q) => q.id === "method:raters")).toMatchObject({ kind: "limitation", ask: expect.stringMatching(/weak|ضعيف/) });
      expect(pointed(vivaQuestions([item("sem", misfit)], null, locale))).toEqual(["method:fit"]);
    }
  });

  it("calls a sentence that goes further than the study unsupported, and an open question not assessed", () => {
    const items = [item("regression")];
    const lines = ["Discussion", "Mean ease causes higher Mean satisfaction.", "These results apply to every student in the country."].map((text, i) => ({ text, level: i ? null : 1, bold: false, table: false }));
    for (const locale of LANGUAGES) {
      const questions = vivaQuestions(items, null, locale, wideClaimsIn(lines, null, items));
      expect(questions.filter((q) => q.kind === "unsupported").map((q) => [q.id, q.eye])).toEqual([["wide:cause:regression:factor:V17", "reviewer"], ["wide:everyone", "reviewer"]]);
      expect(pointed(questions)).toHaveLength(2);
    }
    const open: Chapter = { ...NEW_CHAPTER, hypotheses: [{ id: "h", text: "Ease raises trust", kind: "research", comment: "", results: [] }] };
    expect(kindOf(vivaQuestions(items, open, "en"), "hypothesis:h:test")).toBe("unassessed");
  });

  it("does not ask raters or repeated measures about causes", () => {
    for (const id of ["raters_two", "raters_amounts", "steady_twice", "known_mean"]) expect(vivaQuestions([item(id)], null, "en").some((q) => q.id === "cause"), id).toBe(false);
    expect(vivaQuestions([item("raters_two"), item("correlation")], null, "en").find((q) => q.id === "cause")!.evidence.map((e) => e.source?.id)).toEqual(["correlation"]);
  });

  it("stands in the Word sheet, with the reason above numbers that are no evidence", () => {
    for (const locale of LANGUAGES) {
      const texts = (result: DataAnalysisResult) => {
        const questions = vivaQuestions([item("sem", result)], null, locale);
        return { questions, texts: buildVivaSheet(questions, {}, locale).blocks!.flatMap((b) => (b.type === "text" ? [b.text] : [])) };
      };
      const failed = texts(noted("sem", "negative_variance"));
      const [name, means] = vivaText[locale].kinds.defect;
      expect(failed.texts[0]).toBe(kindsIn(failed.questions, locale));
      expect(failed.texts[0]).toMatch(new RegExp(`^${name}: 1`));
      expect(failed.texts).toContain(`${name}. ${means}`);
      expect(failed.texts).toContain(doubtText("impossible", locale));
      expect(texts(results.sem).texts).not.toContain(doubtText("impossible", locale));
    }
  });
});
