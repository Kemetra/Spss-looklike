import { describe, expect, it } from "vitest";
import type { PlanLine } from "../types/dataAnalysis";
import { hypothesesIn, leftOut, linesOfText, sectionsOf } from "./planText";

const line = (text: string, level: number | null = null, bold = false, table = false): PlanLine => ({ text, level, bold, table });
const shape = (lines: PlanLine[]) => sectionsOf(lines).map((s) => [s.title, s.kind, s.lines.length]);

describe("the sections of a plan", () => {
  it("finds them by the headings of Word", () => {
    expect(
      shape([
        line("خطة بحث مقدمة إلى الكلية"),
        line("1- مقدمة", 1),
        line("تهدف الدراسة إلى فهم الرضا."),
        line("1-2 أهدافُ البحث:", 2),
        line("التعرف على العلاقة بين المناخ والرضا."),
        line("ثانيًا: فرضيات الدراسة", 1),
        line("الفرضية الرئيسة الأولى:", 2),
        line("توجد علاقة بين المناخ والرضا."),
        line("الفرضية الرئيسة الثانية", 2),
        line("توجد فروق في الرضا تبعًا للنوع."),
        line("حدود الدراسة", 1),
        line("المدارس الثانوية فقط."),
        line("المراجع", 1),
      ]),
    ).toEqual([
      ["", "other", 1],
      ["1- مقدمة", "other", 1],
      ["1-2 أهدافُ البحث", "goals", 1],
      ["ثانيًا: فرضيات الدراسة", "hypotheses", 4],
      ["حدود الدراسة", "other", 1],
    ]);
  });

  it("finds them when the headings are only bold, or plain and short", () => {
    expect(
      shape([
        line("أسئلة الدراسة", null, true),
        line("ما مستوى الرضا لدى المعلمين؟"),
        line("Research hypotheses:"),
        line("H1: Climate is related to satisfaction."),
        line("There is a difference between men and women in satisfaction", null, true),
        line("متغيرات الدراسة"),
        line("المتغير | النوع", null, false, true),
        line("أداة الدراسة", null, true),
        line("استبانة من ثلاثة محاور."),
      ]),
    ).toEqual([
      ["أسئلة الدراسة", "questions", 1],
      ["Research hypotheses", "hypotheses", 2],
      ["متغيرات الدراسة", "variables", 1],
      ["أداة الدراسة", "tools", 1],
    ]);
  });

  it("does not take a sentence for a heading", () => {
    expect(shape([line("الفروض", 1), line("توجد علاقة بين الهدف والرضا"), line("هدف الدراسة هو معرفة الفروق بين المدارس الحكومية والخاصة")])).toEqual([["الفروض", "hypotheses", 2]]);
  });
});

describe("the hypotheses of a plan", () => {
  const sections = sectionsOf([
    line("الفرضيات", 1),
    line("تختبر الدراسة الفرضيات الآتية:"),
    line("H1: توجد علاقة بين المناخ والرضا."),
    line("2- لا توجد فروق في الرضا تبعًا للنوع."),
    line("التعريفات"),
  ]);

  it("are the lines that say something", () => {
    expect(hypothesesIn(sections)).toEqual([
      { text: "توجد علاقة بين المناخ والرضا.", kind: "research", section: "الفرضيات" },
      { text: "لا توجد فروق في الرضا تبعًا للنوع.", kind: "null", section: "الفرضيات" },
    ]);
  });

  it("give way to the questions when there are none", () => {
    expect(hypothesesIn(sectionsOf([line("أسئلة البحث", 1), line("ما علاقة المناخ برضا المعلمين")]))).toEqual([{ text: "ما علاقة المناخ برضا المعلمين", kind: "question", section: "أسئلة البحث" }]);
  });

  it("are named when the map has no row for them", () => {
    expect(leftOut(sections, ["توجد عَلاقة بين المناخ والرضا"]).map((h) => h.text)).toEqual(["لا توجد فروق في الرضا تبعًا للنوع."]);
  });

  it("can be pasted without a heading", () => {
    const pasted = sectionsOf(linesOfText("الفرضيات\n\n1. توجد علاقة بين المناخ والرضا\n2. توجد فروق في الرضا حسب الخبرة"));
    expect(hypothesesIn(pasted)).toHaveLength(2);
  });
});
