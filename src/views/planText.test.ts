import { describe, expect, it } from "vitest";
import type { PlanLine } from "../types/dataAnalysis";
import { hypothesesIn, leftOut, linesOfText, sectionsOf, statementOf, tickedFirst, type PlanSection } from "./planText";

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

  it("may be as short as three words, and a short heading between them is none", () => {
    const short = sectionsOf([
      line("فرضيات البحث", 1),
      line("أولا الفروق الفردية"),
      line("يؤثر المناخ المدرسي"),
      line("الضغط يخفض الرضا."),
      line("H3: Stress predicts burnout"),
      line("Group differences test"),
    ]);
    expect(hypothesesIn(short).map((h) => h.text)).toEqual(["يؤثر المناخ المدرسي", "الضغط يخفض الرضا.", "Stress predicts burnout"]);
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

describe("a whole thesis instead of a plan", () => {
  const read = (lines: PlanLine[]) => {
    const sections = sectionsOf(lines);
    const ticked = sections.filter((s) => tickedFirst(sections).includes(s.id));
    return { ticked: ticked.map((s) => s.title), found: hypothesesIn(ticked).map((h) => h.text) };
  };
  const results = [
    line("4.8 Research hypotheses and their tests", 2),
    line("The first hypothesis of the study was tested with one regression model."),
    line("Hypothesis | B | p", null, false, true),
    line("H1 Climate | 0.412 | 0.004", null, false, true),
    line("H1a Pay | 0.371 | 0.021", null, false, true),
  ];
  const scattered = [
    line("1.6 Research questions", 2),
    line("How is school climate related to job satisfaction?"),
    line("2.3 Conceptual framework", 2),
    line("Earlier work links the climate of a school to the satisfaction of its teachers."),
    line("H1. School climate is positively related to job satisfaction."),
    line("2.4 Pay", 2),
    line("H1a. Pay is positively related to job satisfaction."),
  ];

  it("finds hypotheses that stand one by one between the paragraphs, and not the tables of results", () => {
    expect(read([...scattered, ...results])).toEqual({
      ticked: ["1.6 Research questions", "Hypotheses (H1 – H1a)"],
      found: ["School climate is positively related to job satisfaction.", "Pay is positively related to job satisfaction."],
    });
  });

  it("says under which heading each of them stands, and names one hypothesis once", () => {
    const sections = sectionsOf([...scattered, line("Research hypotheses", 2), line("H1a: Pay is positively related to job satisfaction")]);
    const found = hypothesesIn(sections);
    expect(found.map((h) => [h.text.slice(0, 6), h.section])).toEqual([
      ["School", "2.3 Conceptual framework"],
      ["Pay is", "Research hypotheses"],
    ]);
  });

  it("leaves the summary in the other language alone", () => {
    const summary = [line("فرضيات البحث", 2), line("H1 يرتبط مناخ المدرسة إيجابًا بالرضا الوظيفي."), line("أسئلة البحث", 2), line("ما علاقة مناخ المدرسة بالرضا الوظيفي؟")];
    expect(read([...scattered, ...summary]).ticked).toEqual(["1.6 Research questions", "Hypotheses (H1 – H1a)"]);
    // Alone, it is all there is.
    expect(read(summary).found).toEqual(["يرتبط مناخ المدرسة إيجابًا بالرضا الوظيفي."]);
  });

  it("does not take the test of a hypothesis for a hypothesis", () => {
    const plan = [
      line("Hypotheses", 1),
      line("School climate is related to job satisfaction."),
      line("There is a difference in satisfaction between men and women."),
      line("Analysis", 1),
      line("H1: Pearson correlation will be used here."),
      line("H2: Welch's t-test will be used here."),
    ];
    expect(read(plan).found).toHaveLength(2);
    expect(read(plan).ticked).toEqual(["Hypotheses"]);
  });

  it("adds a numbered hypothesis that its section leaves out", () => {
    const plan = [line("الفرضية الرئيسة", 1), line("H1: يرتبط مناخ المدرسة بالرضا الوظيفي."), line("الأجر", 1), line("H1a: يرتبط الأجر بالرضا الوظيفي.")];
    expect(read(plan).found).toEqual(["يرتبط مناخ المدرسة بالرضا الوظيفي.", "يرتبط الأجر بالرضا الوظيفي."]);
  });

  it("keeps the usual levels, and reads a table of hypotheses", () => {
    const levels = ["النوع", "العمر", "الخبرة"].map((x) => line(`توجد فروق دالة إحصائيًا عند مستوى 0.05 في الرضا تبعًا لمتغير ${x}`));
    expect(read([line("الفرضيات", 1), line("جدول (1): فرضيات الدراسة"), ...levels]).found).toHaveLength(3);
    expect(read([line("الفرضيات", 1), line("م | الفرضية | الاختبار", null, false, true), line("1 | توجد علاقة بين المناخ والرضا | بيرسون", null, false, true)]).found).toEqual(["توجد علاقة بين المناخ والرضا"]);
  });
});

describe("hypotheses in a table", () => {
  const table = ["Code | Aspect | Items | Hypothesis", "QU | Quiet of the rooms | QU1–QU4 | H1a", "LI | Light of the rooms | LI1–LI3 | H1b", "AI | Fresh air | AI1–AI3 | H1c"];
  const range = "H1a–c: Each aspect has a positive effect on focus (FO).";
  const sections: PlanSection[] = [{ id: 1, title: "Hypotheses", kind: "hypotheses", lines: [...table, range] }];
  const each = ["Quiet of the rooms (QU): Each aspect has a positive effect on focus (FO).", "Light of the rooms (LI): Each aspect has a positive effect on focus (FO).", "Fresh air (AI): Each aspect has a positive effect on focus (FO)."];
  it("are what one sentence says of them, with the name of each", () => {
    expect(hypothesesIn(sections).map((h) => h.text)).toEqual(each);
    expect(statementOf(table[1], sections)).toBe(each[0]);
  });
  it("have a sentence of their own where the plan gives one", () => {
    const own: PlanSection[] = [...sections, { id: 2, title: "Hypotheses in full", kind: "hypotheses", lines: ["H1b: Brighter rooms lead to more focus."] }];
    expect(statementOf(table[2], own)).toBe("Brighter rooms lead to more focus.");
    expect(statementOf("1 | Brighter rooms improve focus | H9", own)).toBe("Brighter rooms improve focus");
  });
  it("are read in Arabic too, and by numbers", () => {
    const lines = ["الهدوء | H1", "الإضاءة | H2", "H1 إلى H2: يوجد أثر إيجابي لكل جانب في التركيز"];
    expect(hypothesesIn([{ id: 1, title: "الفرضيات", kind: "hypotheses", lines }]).map((h) => h.text)).toEqual(["الهدوء: يوجد أثر إيجابي لكل جانب في التركيز", "الإضاءة: يوجد أثر إيجابي لكل جانب في التركيز"]);
  });
  it("take their name from what differs between the rows, and from their own table", () => {
    const says = "H1–H2: There is an effect on beauty (see the table).";
    const rows = ["H1 | Water | Garden beauty", "H2 | Plants | Garden beauty"];
    const read = (lines: string[]) => hypothesesIn([{ id: 1, title: "Hypotheses", kind: "hypotheses", lines }]).map((h) => h.text);
    const wanted = ["Water: There is an effect on beauty (see the table).", "Plants: There is an effect on beauty (see the table)."];
    expect(read([says, ...rows])).toEqual(wanted);
    expect(read(["Miller et al. | 2014 | H1", says, ...rows])).toEqual(wanted);
    expect(read([says, "H1 | Garden beauty", "H2 | Garden beauty"])).toEqual([says]);
    const crossed = "H1-3: Each has an effect.";
    expect(read([crossed, "H1 | Water | Garden beauty", "H2 | Plants | Garden beauty", "H3 | Water | Visitor happiness"])).toEqual(["Water, Garden beauty", "Plants, Garden beauty", "Water, Visitor happiness"].map((n) => `${n}: Each has an effect.`));
    const alone = ["H1 | Water | Garden beauty", "H2 | Plants | Garden beauty", "H3 | Water | Visitor happiness"];
    expect(alone.map((r) => statementOf(r, [{ id: 1, title: "Hypotheses", kind: "hypotheses", lines: alone }]))).toEqual(["Water, Garden beauty", "Plants, Garden beauty", "Water, Visitor happiness"]);
    for (const [a, b] of [["Regression with two factors", "Correlation by ranks"], ["W1–W4 | positive", "P1–P3 | no effect"]]) expect(read(["H1-2: Each has an effect on beauty.", `H1 | Water | ${a}`, `H2 | Plants | ${b}`])).toEqual(["Water", "Plants"].map((n) => `${n}: Each has an effect on beauty.`));
    expect(read(["H1-3: Each has an effect on beauty.", "H1 | Water | Smith 2014 and others", "H2 | Plants | Miller and colleagues 2015", "H3 | Light | Smith 2014 and others"])).toEqual(["Water", "Plants", "Light"].map((n) => `${n}: Each has an effect on beauty.`));
  });
  it("keep a sentence about several where no table names them, and never show a raw row", () => {
    expect(hypothesesIn([{ ...sections[0], lines: [range] }])).toHaveLength(1);
    expect(statementOf(table[1], [{ ...sections[0], lines: table }])).toBe("Quiet of the rooms (QU)");
  });
});
