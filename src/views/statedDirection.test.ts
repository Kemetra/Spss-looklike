import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { decide, readChapter, resolve, type LinkedResult } from "./chapter";
import type { AnalysisItem } from "./outputs";
import { statesDirection } from "./statedDirection";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;

describe("words that name a direction", () => {
  it.each([
    "Ease of use has a positive effect on satisfaction",
    "There is a statistically significant negative relationship between stress and sleep",
    "The relationship between ease and satisfaction is positive",
    "Ease positively affects satisfaction",
    "Males write better than females",
    "Vocational students score higher in reading than academic students",
    "There are differences between the groups in favour of the experimental group",
    "The more people exercise, the less they worry",
    "Training improves achievement",
    "Support will reduce burnout",
    "يوجد أثر إيجابي لسهولة الاستخدام على الرضا",
    "توجد علاقة ارتباطية موجبة ذات دلالة إحصائية بين الدافعية والتحصيل",
    "توجد علاقة ارتباطية ذات دلالة إحصائية سالبة بين القلق والنوم",
    "توجد علاقة طردية بين الثقة والولاء",
    "تؤثر القيادة إيجابيًا في الأداء",
    "الأثر الإيجابي للتدريب على الأداء",
    "توجد فروق ذات دلالة إحصائية بين الذكور والإناث لصالح الإناث",
    "درجات الذكور أعلى في الكتابة من درجات الإناث",
    "كلما زادت الثقة قل القلق",
    "يزيد الدعم من الرضا",
    "يسهم البرنامج في تحسين مهارات القراءة",
  ])("%s", (text) => expect(statesDirection(text)).toBe(true));

  it.each([
    "Ease affects satisfaction",
    "There is a relationship between ease and satisfaction at a level of less than 0.05",
    "Higher education is related to income",
    "Positive thinking is related to academic achievement",
    "The groups differ in satisfaction",
    "More than one factor is related to satisfaction",
    "There is an increase in interest",
    "توجد علاقة بين سهولة الاستخدام والرضا",
    "توجد فروق ذات دلالة إحصائية عند مستوى دلالة أقل من 0.05 بين الذكور والإناث",
    "توجد فروق عند مستوى دلالة (0.05) فأقل حسب السنة",
    "توجد علاقة بين التفكير الإيجابي والتحصيل",
    "يؤثر التعليم العالي في الدخل",
    "توجد علاقة بين الاتجاهات الإيجابية نحو التعلم والتحصيل",
    "توجد علاقة بين تنمية الموارد البشرية والأداء",
    "يرتبط الرضا بأكثر من متغير",
  ])("not: %s", (text) => expect(statesDirection(text)).toBe(false));
});

describe("the decision on a hypothesis that names a direction", () => {
  const items = Object.keys(results).map((id): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: results[id] }));
  const of = (text: string, id: string, patch: Partial<LinkedResult> = {}, from = items) => decide("research", resolve([{ itemId: id, findings: null, expected: null, skip: [], ...patch }], from, text, "en", "research"), text);
  const positive = "Ease has a positive effect on satisfaction";

  it("waits until the person says which one it is", () => {
    expect(of(positive, "correlation").kind).toBe("undecided");
    expect(of(positive, "correlation", { expected: 1 }).kind).toBe("supported");
    expect(of(positive, "correlation", { expected: -1 }).kind).toBe("opposite");
    expect(of(positive, "correlation", { expected: 0 }).kind).toBe("supported");
    expect(of("Ease affects satisfaction", "correlation").kind).toBe("supported");
  });

  it("needs no direction where nothing was found", () => {
    expect(of("Males are more satisfied than females", "welch").kind).toBe("unsupported");
  });

  it("compares the group that should be higher with the pairs", () => {
    const text = "Third year students are more satisfied than first year students";
    for (const id of ["anova", "kruskal", "ancova"]) {
      expect(of(text, id).kind, id).toBe("undecided");
      expect(of(text, id, { order: { higher: "V3=3", lower: "V3=1" } }), id).toEqual({ kind: "supported", good: 1, total: 1 });
      expect(of(text, id, { order: { higher: "V3=1", lower: "V3=3" } }).kind, id).toBe("opposite");
    }
    expect(of(text, "anova", { order: { higher: "V3=1", lower: "V3=2" } }).kind).toBe("unsupported");
    expect(of(text, "anova", { order: { higher: "V3=3", lower: null } })).toEqual({ kind: "supported", good: 2, total: 2 });
    // The second year is above nobody, and the third is above it.
    expect(of(text, "anova", { order: { higher: "V3=2", lower: null } }).kind).toBe("opposite");
    // A group that this result does not have answers nothing.
    expect(of(text, "anova", { order: { higher: "V9=1", lower: null } }).kind).toBe("undecided");
  });

  it("asks the person about a test that has no direction", () => {
    const text = "Females choose the first year more than males";
    const clear = structuredClone(results.association);
    const chi = clear.tables.find((t) => t.id === "chi_square")!;
    chi.rows[0].cells[chi.columns.findIndex((c) => c.key === "p")] = 0.001;
    const from = [{ ...items[0], id: "clear", result: clear }];
    expect(of(text, "clear", {}, from).kind).toBe("undecided");
    expect(of(text, "clear", { expected: 1 }, from).kind).toBe("supported");
    expect(of(text, "clear", { expected: -1 }, from).kind).toBe("opposite");
  });

  it("is saved with the chapter", () => {
    const results = [{ itemId: "a", findings: null, expected: 0, order: { higher: "V3=1", lower: null }, skip: [] }, { itemId: "b", findings: null, expected: null, order: { higher: 4 }, skip: [] }];
    expect(readChapter({ hypotheses: [{ id: "1", text: "t", kind: "research", results }] })!.hypotheses[0].results).toEqual([results[0], { itemId: "b", findings: null, expected: null, skip: [] }]);
  });
});
