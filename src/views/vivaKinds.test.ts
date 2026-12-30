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
    const kind = (code: string) => kindOf(vivaQuestions([item("welch", noted("welch", code, "", ["Family"]))], null, "en"), "method:rows_together");
    expect(["rows_not_apart", "places_ignored", "rows_counted", "rows_may_share"].map(kind)).toEqual(["defect", "limitation", "limitation", "unassessed"]);
    const questions = vivaQuestions([item("welch", noted("welch", "rows_not_apart", "", ["Family"]))], null, "en");
    // How many people there were is a fact, whatever the test is worth.
    expect(questions.find((q) => q.id === "sample")).toMatchObject({ kind: "question", evidence: [{ texts: [expect.any(String)] }] });
    expect(questions.find((q) => q.id === "sample")!.evidence[0].doubt).toBeUndefined();
    const welch = questions.find((q) => q.id === "method:welch")!;
    expect(welch.kind).toBe("unassessed");
    for (const e of welch.evidence) for (const text of e.texts) expect(e.doubt, text).toBe(/^“/.test(text) ? undefined : "rows");
    // Said by the person, with a column that counts how many go together, or without one.
    const said = (unit: string | null) => {
      const result = noted("welch", "rows_may_share", "", ["Family"]);
      return { ...result, preparation: { ...result.preparation, design: { rows: "pairs" as const, unit, units: 60, shared: unit ? 6 : 0 } } };
    };
    const asked = (...of: DataAnalysisResult[]) => kindOf(vivaQuestions(of.map((r, i) => item(`${i}`, r)), null, "en"), "method:rows_together");
    expect([asked(said("Family")), asked(said(null)), asked(said("Family"), noted("welch", "rows_may_share"))]).toEqual(["limitation", "unassessed", "limitation"]);
  });

  /** A test that compares places, and the other tests of the same result. */
  const places = (id: string, names: string[]): DataAnalysisResult => {
    const result = noted(id, "same_for_place", "", names);
    return { ...result, notes: [...result.notes, { code: "places_ignored", detail: { key: "", names: ["School"] } }], preparation: { ...result.preparation, design: { rows: "places", unit: "School", units: 12, shared: 120 } } };
  };

  it("marks what a column that belongs to the places leaves without evidence, all of it or a part", () => {
    for (const locale of LANGUAGES) {
      const group = results.welch.group!;
      const all = item("welch", places("welch", [group]));
      const ranks = item("ranks", places("mann_whitney", [group]));
      const alone = vivaQuestions([all, ranks], null, locale);
      expect(kindOf(alone, "method:rows_together")).toBe("defect");
      const through = vivaQuestions([all], linked("welch", "Men and women differ in satisfaction"), locale);
      expect(through.filter((q) => q.kind === "defect" && !q.again).map((q) => q.id)).toEqual(["hypothesis:h:rows"]);
      expect(through.find((q) => q.id === "method:rows_together")).toMatchObject({ kind: "defect", again: true });
      expect(buildVivaSheet(through, {}, locale).blocks!.filter((b) => b.type === "text" && b.text.endsWith(vivaText[locale].again))).toHaveLength(1);
      expect(kindsIn(through, locale)).toContain(`${vivaText[locale].kinds.defect[0]}: 1`);
      for (const q of [...alone, ...through]) for (const e of q.evidence) for (const text of e.texts) if (/\bp [=<]|d: |95% CI/.test(text)) expect(e.doubt, `${q.id} ${text}`).toBe("rows");
      // Of several predictors only one belongs to the places.
      const some = vivaQuestions([item("regression", places("regression", [results.regression.tables.find((t) => t.id === "coefficients")!.rows[1].label.names[0]]))], null, locale);
      expect(kindOf(some, "method:rows_together")).toBe("limitation");
      expect(some.find((q) => q.id === "method:r2")!.evidence.map((e) => e.doubt)).toEqual(["rows"]);
      // The sound factor of the same model keeps its evidence.
      const other = results.regression.tables.find((t) => t.id === "coefficients")!.rows[2].label;
      const about: Chapter = { ...NEW_CHAPTER, hypotheses: [{ ...linked("regression", "Interaction raises satisfaction").hypotheses[0], results: [{ itemId: "regression", findings: [`factor:${other.key}`], expected: 1, skip: [] }] }] };
      const sound = vivaQuestions([item("regression", places("regression", ["Mean ease"]))], about, locale).find((q) => q.id.startsWith("hypothesis:"))!;
      expect(sound.evidence.flatMap((e) => e.texts).join()).toContain(other.names[0]);
      expect(sound.evidence.every((e) => !e.doubt)).toBe(true);
      // Tables without a single finding are marked too.
      for (const id of ["theories", "prediction", "checkup", "who_late"]) {
        const result = results[id];
        const own = vivaQuestions([item(id, places(id, [(result.group ?? result.outcome)!]))], null, locale).filter((q) => q.topic === "method");
        for (const q of own) for (const e of q.evidence) if (e.texts.some((x) => /R²|\bp [=<>]|t\(|< 0/.test(x))) expect(e.doubt, `${id} ${q.id}`).toBe("rows");
        expect(own.some((q) => q.evidence.some((e) => e.doubt)), id).toBe(true);
      }
      // An ordinary step without clear support is no impossible solution.
      const steps = vivaQuestions([item("unfair", places("unfair", [results.unfair.group!]))], null, locale);
      expect(steps.some((q) => q.id === "impossible_part")).toBe(false);
    }
  });

  it("says what each of two versions of a result is worth", () => {
    const [sound, failed] = [results.sem, noted("sem", "negative_variance")];
    for (const locale of LANGUAGES) for (const [now, before, bad] of [[sound, failed, 0], [failed, sound, 1]] as const) {
      const one = { ...item("sem", now), earlier: [{ result: before }] } as unknown as AnalysisItem;
      const texts = vivaQuestions([one], null, locale).find((q) => q.id === "changed")!.evidence.flatMap((e) => (expect(e.doubt).toBeUndefined(), e.texts));
      for (const text of texts) expect(text.split(/Now: |الآن: /).map((x) => /no evidence|ليست دليلًا/.test(x))).toEqual([bad === 0, bad === 1]);
    }
  });

  it("asks once about one defect, and loses neither of two", () => {
    const question: Chapter = { ...NEW_CHAPTER, hypotheses: [{ ...linked("sem", "Does ease raise satisfaction?").hypotheses[0], kind: "question" }] };
    const defects = (result: DataAnalysisResult, chapter: Chapter | null) => vivaQuestions([item("sem", result)], chapter, "en").filter((q) => q.kind === "defect" && !q.again).map((q) => q.id);
    expect(defects(noted("sem", "negative_variance"), question)).toHaveLength(1);
    const both = noted("sem", "negative_variance");
    both.notes = [...both.notes, { code: "rows_not_apart", detail: { key: "", names: ["Family"] } }];
    expect(defects(both, null)).toEqual(["impossible", "method:rows_together"]);
    expect(defects(both, linked("sem", "Ease raises satisfaction"))).toEqual(["hypothesis:h:impossible", "hypothesis:h:rows"]);
    const part = noted("sem", "measures_impossible");
    part.notes = [...part.notes, { code: "rows_not_apart", detail: { key: "", names: ["Family"] } }];
    expect(vivaQuestions([item("sem", part)], null, "en").some((q) => q.id === "impossible_part")).toBe(true);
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
    const icc = (single: number, average: number | null) => {
      const t = change("raters_amounts", "icc", 0, "ci_low", single).tables;
      const rows = t.find((x) => x.id === "icc")!;
      rows.rows[1].cells[rows.columns.findIndex((c) => c.key === "ci_low")] = average;
      return { ...results.raters_amounts, tables: t };
    };
    // Whether the study uses one rater or their average, only the person knows.
    expect([icc(0.45, 0.77), icc(0.3, 0.45), icc(0.1, null)].map(agreesWeakly)).toEqual([false, true, true]);
    // Raters who contradict each other: the page then shows no interval.
    const none = icc(0, null);
    const table = none.tables.find((x) => x.id === "icc")!;
    for (const row of table.rows) for (const [key, v] of [["ci_low", null], ["ci_high", null], ["icc", -0.2]] as const) row.cells[table.columns.findIndex((c) => c.key === key)] = v;
    expect(agreesWeakly(none)).toBe(true);
    // The value looks good, and yet no interval could be had. Marks that are all alike need none.
    const values = (single: number, average: number) => {
      const t = structuredClone(table);
      [single, average].forEach((v, i) => (t.rows[i].cells[t.columns.findIndex((c) => c.key === "icc")] = v));
      return { ...none, tables: none.tables.map((x) => (x.id === "icc" ? t : x)) };
    };
    expect([values(0.3, 0.63), values(1, 1)].map(agreesWeakly)).toEqual([true, false]);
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

  it("names the limit of errors by place that rest on few places, and of a shaken result with unsure intervals", () => {
    const model = results.nested.tables.find((t) => t.id === "nested_coefficients")!;
    const [se, df] = ["se", "df"].map((key) => model.columns.findIndex((c) => c.key === key));
    const rows = model.rows.map((r) => ({ ...r, cells: r.cells.map((c, i) => (i === se ? 0.75 : i === df ? 7.5 : c)) }));
    const byPlace: DataAnalysisResult = { ...results.nested, tables: [...results.nested.tables, { ...model, id: "nested_by_place", rows }] };
    const few = (code: string): DataAnalysisResult => ({ ...byPlace, notes: [...byPlace.notes, { code, detail: { key: "V3", names: ["age"] } }] });
    const unfit = (result: DataAnalysisResult): DataAnalysisResult => ({ ...result, notes: [...result.notes, { code: "rows_not_apart", detail: { key: "", names: [] } }] });
    const lost = (n: number): DataAnalysisResult => ({ ...results.shakeRegression, notes: [...results.shakeRegression.notes, { code: "boot_samples", detail: { key: "1000", names: [] } }, { code: "lost_in_1", detail: { key: `${n}`, names: [] } }] });
    for (const locale of LANGUAGES) {
      const kind = (result: DataAnalysisResult, id: string) => kindOf(vivaQuestions([item("x", result)], null, locale), id);
      expect(kind(byPlace, "method:by_place")).toBe("question");
      const texts = (result: DataAnalysisResult) => vivaQuestions([item("x", result)], null, locale).find((q) => q.id === "method:by_place")!.evidence[0].texts;
      expect(texts(byPlace)[1]).toMatch(/0\.750.*(degrees of freedom|درجات الحرية): .*7\.5/);
      for (const code of ["few_places_behind", "few_places_whole"]) {
        expect(kind(few(code), "method:by_place"), code).toBe("limitation");
        // The limit itself stands first, also where no line of a single factor shows it.
        expect(texts(few(code)), code).toHaveLength(texts(byPlace).length + 1);
        expect(texts(few(code))[0], code).toMatch(/age.*(fewer than 4 degrees of freedom|أقل من 4)/);
        expect(kind(unfit(few(code)), "method:by_place"), code).toBe("unassessed");
        // Many lines of other results do not hide it.
        const many = { ...byPlace, tables: byPlace.tables.map((t) => (t.id === "nested_by_place" ? { ...t, rows: Array.from({ length: 14 }, (_, i) => ({ ...t.rows[1], label: { key: `V${i}`, names: [`f${i}`] } })) } : t)) };
        const both = vivaQuestions([item("many", many), item("few", few(code))], null, locale).find((q) => q.id === "method:by_place")!;
        expect(both.kind).toBe("limitation");
        expect(both.evidence[0], code).toMatchObject({ source: { id: "few" }, texts: [texts(few(code))[0]] });
      }
      expect(kind(lost(20), "method:shake")).toBe("question");
      expect(kind(lost(30), "method:shake")).toBe("limitation");
      expect(kind(unfit(lost(30)), "method:shake")).not.toBe("limitation");
      const shaken = vivaQuestions([...["a", "b", "c", "d", "e", "f", "g"].map((id) => item(id, { ...results.shakeRegression })), item("few", lost(30))], null, locale).find((q) => q.id === "method:shake")!;
      expect(shaken.evidence[0].source?.id).toBe("few");
      expect(vivaQuestions([item("x", lost(30))], null, locale).find((q) => q.id === "method:shake")!.evidence.flatMap((e) => e.texts).join("\n")).toMatch(/The main way \(unsure\): 0\.476|الطريقة الأساسية \(غير مؤكدة\): .?0\.476/);
    }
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
