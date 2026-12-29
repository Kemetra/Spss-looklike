import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER, decide, newLink, resolve, type HypothesisKind } from "./chapter";
import { yoursIn } from "./chapterNeeds";
import { asksForNull, asksWhichWay, saysNothing, seemsToCompare, testsAnother } from "./hypothesisWords";
import type { AnalysisItem } from "./outputs";
import samples from "./testData/sampleResults.json";

const NOTHING = [
  "There is no statistically significant relationship between workload and stress",
  "There are no significant differences in satisfaction between men and women.",
  "There will be no effect of training on performance",
  "H01: There is no relationship between climate and job insecurity",
  "At the 0.05 level, there is no relationship between climate and stress",
  "There are no differences between men and women in job satisfaction at the 0.05 level",
  "No significant difference exists between the two groups",
  "Workload does not significantly affect stress",
  "Climate doesn't predict turnover",
  "Workload is not significantly related to stress",
  "Training has no significant effect on performance",
  "لا توجد علاقة ذات دلالة إحصائية بين ضغط العمل والرضا",
  "لا توجد علاقة بين الدعم غير الرسمي والرضا",
  "لا يوجد أثر للتدريب على الأداء",
  "لا يوجد أثر ذو دلالة إحصائية عند مستوى دلالة 0.05 للتدريب على الأداء",
  "لا توجد فروق ذات دلالة إحصائية بين الذكور والإناث في الرضا الوظيفي",
  "لا توجد فروق ذات دلالة إحصائية في الرضا الوظيفي بين الذكور والإناث عند مستوى 0.05",
  "ليس هناك فرق بين المجموعتين",
  "لا يؤثر الدعم غير الرسمي على الرضا",
  "لا يرتبط الدعم بالرضا",
  "ليس للتدريب أثر على الأداء",
  "Work does not affect family life",
  "لا يرتبط الدعم بدرجة الرضا",
];
const SOMETHING = [
  "Job insecurity affects well-being",
  "Not only workload but also climate affects stress",
  "Workload does not only affect stress",
  "There is no doubt that workload affects stress",
  "There is no direct effect of climate on stress, but an indirect one",
  "Employees who do not differ in age report the same stress",
  "Teams in which there is no relationship between the members report more stress",
  "Staff without training report more stress",
  "When there is no difference in pay, satisfaction rises",
  "No-blame culture is related to reporting of errors",
  "Non-financial rewards affect commitment",
  "“There is no difference” as an attitude is related to trust",
  "There is a relationship between lack of support and stress",
  "يؤثر الدعم غير الرسمي على الرضا",
  "توجد علاقة بين عدم الأمان الوظيفي والضغوط",
  "عدم وجود مشرف يؤثر على الأداء",
  "عدم وجود الدعم يزيد من الضغوط",
  "لا يؤثر الدعم فقط على الرضا بل على الأداء أيضًا",
  "لا شك في وجود علاقة بين الدعم والرضا",
  "لا يوجد أثر مباشر للدعم لكن يوجد أثر غير مباشر",
  "توجد فروق بين الذين لا يختلفون في العمر",
  "توجد علاقة بين اللامبالاة والأداء",
  "Training does not affect men and women equally",
  "Leadership styles do not affect performance to the same extent",
  "Study years do not affect satisfaction equally",
  "There is no direct effect of climate on stress; the effect is fully mediated by support",
  "There is no direct effect of climate on stress and support mediates it",
  "Climate affects stress and does not affect turnover",
  "Climate does not affect stress and affects turnover",
  "There is no difference in pay between men and women, yet women are less satisfied",
  "There is no difference in pay between men and women and women are less satisfied",
  "Pay alone does not affect job satisfaction",
  "Pay does not affect satisfaction as much as respect",
  "Teachers feeling their voice does not influence decisions report more burnout",
  "Despite the fact that pay does not affect performance it affects satisfaction",
  "There is no effect of pay on satisfaction until basic needs are met",
  "لا يؤثر التدريب على الذكور والإناث بالدرجة نفسها",
  "لا يؤثر التدريب على الذكور والإناث بالتساوي",
  "لا تؤثر أنماط القيادة على الأداء بنفس الدرجة",
  "لا يوجد أثر مباشر للدعم على الأداء، ويوجد أثر غير مباشر من خلال الرضا",
  "لا يوجد أثر للدعم على الأداء ويوجد أثر على الرضا",
  "لا يؤثر العمر على الرضا ويؤثر الراتب عليه",
  "على الرغم من أن الراتب لا يؤثر على الأداء فإنه يؤثر على الرضا",
  "لا يؤثر الراتب وحده على الرضا الوظيفي",
  "لا يؤثر الراتب على الرضا بقدر ما يؤثر الاحترام",
  "لا توجد فروق بين الذكور والإناث باستثناء الرضا",
  "عدم وجود علاقة جيدة مع المدير يؤثر على الرضا",
  "عدم وجود اختلاف في الرواتب يرتبط بالرضا",
  "توجد فروق بين معلمين لا يختلفون في الخبرة",
  "الموظفون ممن لا يتأثرون بالضغوط أعلى رضا",
  "Training does not affect men and women in similar ways",
  "Training does not affect men and women in a similar way",
  "Training does not affect men and women in equal measure",
  "Pay does not affect satisfaction in isolation",
  "Pay does not affect satisfaction exclusively",
  "Pay does not affect satisfaction per se",
  "Teachers believe technology does not affect learning",
  "Managers think training does not affect performance",
  "Stress does not affect performance linearly",
  "There is no linear relationship between stress and performance",
  "Some leadership styles do not affect performance",
  "لا يؤثر التدريب على الجنسين بدرجة واحدة",
  "لا يؤثر التدريب على الجنسين بصورة متكافئة",
  "لا يؤثر التدريب على الجنسين بصورة متشابهة",
  "لا يؤثر التدريب على الجنسين بشكل موحد",
  "لا يؤثر الدعم على الأداء مباشرة",
  "لا يؤثر الدعم على الأداء بشكل مباشر",
  "لا يوجد أثر للدعم على الأداء بصورة مباشرة",
  "لا يؤثر الراتب على الرضا بمفرده",
  "لا يؤثر الراتب على الرضا لوحده",
  "لا يؤثر الدعم على الرضا فحسب",
  "لا يؤثر الدعم على الرضا وحسب",
  "لا يؤثر الراتب على الرضا منفردًا",
  "لا يؤثر بعض أنماط القيادة على الأداء",
  "لا توجد علاقة بين العمر والرضا والخبرة تحدد الرضا",
  "",
];
const COMPARES = [
  "Satisfaction is higher among women",
  "The relationship of climate with stress is stronger for the deputy",
  "Climate has a stronger effect on stress among managers",
  "علاقة المناخ بالضغوط أقوى عند المديرين منها عند نوابهم",
  "أثر الدعم أقوى لدى الإناث",
  "الرضا أعلى في المدارس الخاصة",
];
const NO_COMPARISON = [
  "Teachers in higher education differ in satisfaction",
  "Stronger leadership is related to trust",
  "Lower secondary pupils differ from others in motivation",
  "The level of satisfaction differs between men and women",
  "Students who are better at maths differ in anxiety from others",
  "Students who are better in maths differ in anxiety from others",
  "تؤثر القيادة الأقوى على الثقة",
  "يختلف طلاب التعليم الأعلى في الدافعية",
  "يرتبط الرضا بأكثر من متغير",
  "يؤثر الالتحاق بتعليم أعلى في الدخل",
  "يؤثر ضغط العمل على الرضا ويعاني أكثر الموظفين منه",
  "",
];

const item = (of: DataAnalysisResult) => ({ id: "i", kind: "analysis", result: of }) as unknown as AnalysisItem;
const results = samples as unknown as Record<string, DataAnalysisResult>;
const linkedTo = (name: string, text: string, patch = {}, kind: HypothesisKind = "research") => resolve([{ ...newLink("i"), ...patch }], [item(results[name])], text, "en", kind);
const yours = (name: string, text: string, kind: HypothesisKind = "research", patch = {}) => yoursIn({ ...NEW_CHAPTER, hypotheses: [{ id: "h", text, kind, results: [{ ...newLink("i"), ...patch }], comment: "" }] }, [item(results[name])], "en");

describe("what the words of a hypothesis seem to say", () => {
  it.each(NOTHING)("sees that there is nothing: %s", (text) => expect(saysNothing(text)).toBe(true));
  it.each(SOMETHING)("does not take a word for the whole sentence: %s", (text) => expect(saysNothing(text)).toBe(false));
  it.each(COMPARES)("sees a comparison without a direction: %s", (text) => expect(seemsToCompare(text)).toBe(true));
  it.each([...NO_COMPARISON, ...NOTHING])("sees no comparison: %s", (text) => expect(seemsToCompare(text)).toBe(false));

  it("asks for a null hypothesis only where the person kept another kind", () => {
    for (const text of NOTHING) expect((["research", "null", "question"] as const).filter((kind) => asksForNull(kind, text))).toEqual(["research"]);
    expect(yours("welch", NOTHING[1]).nothing).toHaveLength(1);
    expect(yours("welch", NOTHING[1], "null").nothing).toEqual([]);
    expect(yours("welch", SOMETHING[0]).nothing).toEqual([]);
  });

  it("asks which way until the person says it, or says that there is none", () => {
    const text = COMPARES[0];
    expect(asksWhichWay("research", linkedTo("welch", text)[0], text)).toBe(true);
    for (const expected of [1, -1, 0] as const) expect(asksWhichWay("research", linkedTo("welch", text, { expected })[0], text)).toBe(false);
    for (const kind of ["null", "question"] as const) expect(asksWhichWay(kind, linkedTo("welch", text, {}, kind)[0], text)).toBe(false);
    expect(yours("anova", text).which).toHaveLength(1);
    expect(yours("anova", text, "research", { expected: 0 }).which).toEqual([]);
    // Nothing is clear there, so no way of it changes anything.
    expect(yours("welch", text).which).toEqual([]);
  });

  it("asks for a direction only where the choices say who is higher, and says that a relationship is tested elsewhere", () => {
    for (const text of COMPARES.slice(1, 5))
      for (const [name, result] of Object.entries(results)) {
        const [linked] = linkedTo(name, text);
        expect(asksWhichWay("research", linked, text), `${name}: ${text}`).toBe(false);
        if (linked.all.some((f) => f.between)) expect(testsAnother("research", linked, text), result.analysis).toBe(false);
      }
    expect(testsAnother("research", linkedTo("correlation", COMPARES[1])[0], COMPARES[1])).toBe(true);
    expect(testsAnother("research", linkedTo("correlation", COMPARES[1], { expected: 0 })[0], COMPARES[1])).toBe(false);
    // A level can be higher; the sign of a relationship cannot say so.
    for (const name of ["correlation", "correlations"]) expect(asksWhichWay("research", linkedTo(name, COMPARES[0])[0], COMPARES[0])).toBe(false);
    for (const name of ["welch", "anova"]) expect(asksWhichWay("research", linkedTo(name, COMPARES[5])[0], COMPARES[5])).toBe(true);
  });

  it("does not ask twice where the decision waits for the direction already", () => {
    const text = "Women are more satisfied than men, and satisfaction is higher among women";
    expect(asksWhichWay("research", linkedTo("welch", text)[0], text)).toBe(false);
    expect(yours("anova", text)).toMatchObject({ which: [], direction: [{ id: "h" }] });
  });
});

describe("the decisions of a chapter", () => {
  /** What stood in a chapter before the app asked these questions: every clear test of a research hypothesis speaks for it. */
  it("are the same with the question and without it", () => {
    let asked = 0;
    for (const text of [...NOTHING, ...COMPARES])
      for (const [name, result] of Object.entries(results)) {
        const linked = linkedTo(name, text);
        if (linked[0].all.some((f) => f.between)) continue;
        const [counted, had] = [linked[0].chosen.filter((f) => !f.withheld), linked[0].chosen.length];
        const good = counted.filter((f) => f.clear).length;
        const kind = had > 0 && counted.length === 0 ? "withheld" : counted.length === 0 ? "untested" : good === counted.length ? "supported" : good > 0 ? "partly" : "unsupported";
        expect(decide("research", linked, text).kind, `${name} (${result.analysis}): ${text}`).toBe(kind);
        if (asksForNull("research", text) || asksWhichWay("research", linked[0], text)) asked += 1;
      }
    expect(asked).toBeGreaterThan(500);
  });
});
