import { describe, expect, it } from "vitest";
import { isAnswer, sharedHeadings } from "../components/ReportBody";
import type { ReportFigure } from "../types/dataAnalysis";
import { figureWords } from "./figureWords";

const forest = (over: Partial<Extract<ReportFigure, { type: "forest" }>>): ReportFigure => ({ type: "forest", caption: "Score", x: "Score", none: 0, rows: [], ...over });

describe("the words of a drawing", () => {
  it("explains the averages of groups without calling an overlap proof", () => {
    const { title, reading } = figureWords(forest({ none: null }), "en");
    expect(title).toBe("Score in each group");
    expect(reading.join(" ")).toContain("Lines that overlap do not prove that there is no difference");
  });

  it("says where there is no effect, and explains filled circles once", () => {
    expect(figureWords(forest({ none: 1 }), "en").reading.join(" ")).toMatch(/dashed line at 1 .* A filled circle/);
    expect(figureWords(forest({ caption: "Filled dots are clear after the correction." }), "en").reading.join(" ").match(/illed/g)).toHaveLength(1);
  });

  it("makes a title of the first sentence, and does not stop inside a number", () => {
    const shares = (caption: string): ReportFigure => ({ type: "shares", caption, bars: [] });
    expect(figureWords(shares("How 2.5 parts share it. All add up to 100%."), "en")).toEqual({ title: "How 2.5 parts share it", reading: ["All add up to 100%."] });
    expect(figureWords(shares("فرصة كل تفسير بعد البيانات"), "ar")).toEqual({ title: "فرصة كل تفسير بعد البيانات", reading: [] });
  });
});

describe("the answer of a result", () => {
  it("stands out, but not when it is the first line of a list", () => {
    expect(isAnswer(["There is no sufficient evidence (p = .831).", "The real difference could be anywhere."])).toBe(true);
    expect(isAnswer(["متوسط «العمر» هو 21.256 بانحراف معياري 1.753.", "متوسط «الرضا» هو 3.458 بانحراف معياري 0.853."])).toBe(false);
    expect(isAnswer(["One sentence."])).toBe(true);
    expect(isAnswer([])).toBe(false);
    expect(isAnswer(["متوسط «العمر» هو 21.256 بانحراف معياري 1.753.", "أكثر إجابة في «النوع» هي «أنثى» (120 من 228، أي 52.6%)."])).toBe(false);
  });
});

describe("headings of a table", () => {
  it("puts the two columns of Levene's test under its name", () => {
    expect(sharedHeadings(["", "قيمة ف (ليفين)", "القيمة الاحتمالية (ليفين)", "قيمة ت (t)"])).toEqual([
      { text: "", parts: [] }, { text: "اختبار ليفين", parts: ["قيمة ف", "القيمة الاحتمالية"] }, { text: "قيمة ت (t)", parts: [] },
    ]);
  });

  it("puts one heading over the two ends of an interval", () => {
    expect(sharedHeadings(["", "Mean", "95% CI, Lower", "95% CI, Upper", "Sig."])).toEqual([
      { text: "", parts: [] }, { text: "Mean", parts: [] }, { text: "95% CI", parts: ["Lower", "Upper"] }, { text: "Sig.", parts: [] },
    ]);
    expect(sharedHeadings(["فترة الثقة 95%: من", "فترة الثقة 95%: إلى", "الكلي، فترة الثقة 95%: من", "الكلي، فترة الثقة 95%: إلى"]).map((h) => h.text)).toEqual(["فترة الثقة 95%", "الكلي، فترة الثقة 95%"]);
  });

  it("puts one heading over a count and its percentage, and leaves the others alone", () => {
    expect(sharedHeadings(["", "الأول (العدد)", "الأول %", "العدد (N)", "النسبة %"])).toEqual([
      { text: "", parts: [] }, { text: "الأول", parts: ["العدد", "%"] }, { text: "العدد (N)", parts: [] }, { text: "النسبة %", parts: [] },
    ]);
  });
});
