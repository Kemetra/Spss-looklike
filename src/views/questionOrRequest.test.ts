import { describe, expect, it } from "vitest";
import { isQuestion, namedIn } from "./questionOrRequest";

describe("a question or a request", () => {
  it.each([
    "ليه الفرضية التالتة مش مدعومة؟",
    "لماذا لم تُدعم الفرضية الثالثة",
    "هل يختلف الرضا بين الذكور والإناث؟",
    "ما أقوى علاقة في نتائجي؟",
    "أيّ المحاور ثباته ضعيف؟",
    "الفرضية الثانية، غير دالة ليه؟",
    "عاوز أعرف ليه النتيجة دي طلعت كده",
    "اشرح لي نتيجة الفرضية الأولى",
    "هل تغيّر شيء بعد استبعاد الموظفين الجدد؟",
    "كم شخصًا في الدراسة",
    "Why is the third hypothesis not supported?",
    "Which test was used for the second hypothesis",
    "Tell me which relationship is the strongest",
    "Did the results change after people were left out?",
  ])("asks: %s", (text) => expect(isQuestion(text)).toBe(true));

  it.each([
    "استبعد من خبرتهم أقل من سنة، وأضف الفروق حسب المؤهل",
    "من فضلك أضف مقارنة بين الذكور والإناث",
    "هل يمكن أن تستبعد من لم يكملوا الاستبيان؟",
    "ممكن تضيف الفروق حسب العمر؟",
    "لماذا لم يُذكر المؤهل؟ أضف الفروق حسب المؤهل.",
    "عاوزك تقارن الرضا بين الأقسام",
    "يجب استبعاد من تقل خبرتهم عن سنة",
    "الفروق حسب المؤهل",
    "Leave out people with less than one year of experience",
    "Can you add the differences by degree?",
    "Why is the degree missing? Please add the differences by degree.",
    "",
  ])("wants a change: %s", (text) => expect(isQuestion(text)).toBe(false));
});

describe("the hypotheses that a question names", () => {
  const of = (texts: string[], kind = "research") => texts.map((text) => ({ h: { text, kind } }));
  const entries = [
    ...of(["توجد علاقة موجبة بين المناخ المدرسي والرضا الوظيفي", "يتوسط الالتزام التنظيمي العلاقة بين المناخ المدرسي والرضا الوظيفي"]),
    ...of(["ما مستوى الرضا الوظيفي؟"], "question"),
    ...of(["توجد فروق في الرضا الوظيفي بين الذكور والإناث", ...Array.from({ length: 9 }, (_, i) => `فرضية أخرى ${i}`)]),
  ];
  const places = (question: string) => namedIn(question, entries).map((e) => entries.indexOf(e));

  it.each([
    ["ليه الفرضية التالتة مش مدعومة؟", [3]],
    ["لماذا لم تُدعم الفرضيتان؟ أقصد الفرضية الأولى والثانية", [0, 1]],
    ["ما نتيجة الفرضية رقم 2؟", [1]],
    ["Why is the third hypothesis not supported?", [3]],
    ["What about H2 and hypothesis 1?", [1, 0]],
    ["ما إجابة السؤال الأول؟", [2]],
    ["الفرضية الثانية عشرة", [12]],
    ["الفرضية العشرون", []],
  ])("by their place: %s", (question, found) => expect(places(question)).toEqual(found));

  it("or by the words that they share with it, when there are enough of them", () => {
    expect(places("هل يختلف رضا الذكور عن الإناث؟")).toEqual([3]);
    expect(places("ما دور الالتزام التنظيمي؟")).toEqual([1]);
    expect(places("ما أقوى نتيجة في الرضا؟")).toEqual([]);
    expect(places("ما أهم ما تقوله نتائجي؟")).toEqual([]);
  });
});
