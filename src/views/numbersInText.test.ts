import { describe, expect, it } from "vitest";
import { reasonOf } from "../i18n/thesisWording";
import { changeLook, DEFAULT_LOOK } from "../look";
import type { Look } from "../look";
import type { PlanLine } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, type Chapter } from "./chapter";
import { buildChapter } from "./chapterReport";
import { findingsOf } from "./findings";
import { placesOf } from "./numberPlaces";
import type { AnalysisItem } from "./outputs";
import { AIMED, BETWEEN, FITTING, HARD_IN_THESIS, itemOf, MARKED, NOT_AIMED, OPEN, paragraph, resultOf, RESULTS, RIGHT_BUT_OPEN, savedOf, STUDY, TAKEN_UP, takenUp, type Locale } from "./testData/sentences";
import { checkWording } from "./thesisWording";

const linesOf = (locale: Locale, text: string): PlanLine[] =>
  [`# ${locale === "ar" ? "نتائج الدراسة" : "Results"}`, ...text.split(" // ")].map((t) => {
    const [, marks, said] = /^(#*)\s*(.*)$/.exec(t)!;
    return { text: said, level: marks.length || null, bold: false, table: false };
  });
function check(locale: Locale, items: AnalysisItem[], lines: PlanLine[], chapter: Chapter | null = null, stale: string[] = []) {
  const { fits, remarks } = checkWording(lines, chapter, items, new Set(stale), locale);
  return { fits, remarks: remarks.filter((r) => r.about.kind === "number") };
}
function read(ids: string, text: string) {
  const locale = /[\u0600-\u06ff]/.test(text) ? "ar" : "en";
  const { fits, remarks } = check(locale, savedOf(ids, locale), linesOf(locale, text));
  return { fits, remarks, states: remarks.map((r) => r.state) };
}

describe("a number and the variable it is said of", () => {
  it.each(FITTING)("fits %i: %s, %s", (fits, ids, text) => {
    expect(read(ids, text)).toMatchObject({ fits, states: [] });
  });
  it.each(MARKED)("marks %i: %s, %s", (count, ids, text) => {
    expect(read(ids, text)).toMatchObject({ fits: 0, states: Array(count).fill("differs") });
  });
  it.each(OPEN)("leaves open: %s, %s", (ids, text) => {
    expect(read(ids, text)).toMatchObject({ fits: 0, states: ["unknown"] });
  });
  it.each(RIGHT_BUT_OPEN)("never calls wrong what may be right: %s, %s", (ids, text) => {
    expect(read(ids, text).states).not.toContain("differs");
  });
  describe.each<[string, RegExp]>([["English", /^[^\u0600-\u06ff]*$/], ["Arabic", /[\u0600-\u06ff]/]])("with the results of a whole study beside it, %s", (_, language) => {
    const says = (rows: [string, string][]) => rows.filter(([ids, text]) => STUDY.split(",").includes(ids) && language.test(text)).map(([, text]) => ({ text, ...read(STUDY, text) }));
    it("still calls no right sentence wrong", () => {
      const right = says(FITTING.map(([, ids, text]): [string, string] => [ids, text]));
      expect([...right, ...says(RIGHT_BUT_OPEN)].filter((r) => r.states.includes("differs")).map((r) => r.text)).toEqual([]);
      expect(right.filter((r) => r.fits > 0).length).toBeGreaterThan(right.length * 0.8);
    });
    it("still counts no number of another variable", () => {
      const wrong = says([...MARKED.map(([, ids, text]): [string, string] => [ids, text]), ...OPEN]);
      // True in the study: the correlation has a p below .05, and 0.500 is the total effect.
      const alsoTrue = ["Workload had an effect on commitment (p < .05).", "Trust predicted commitment in a simple regression (B = .500)."];
      expect(wrong.filter((r) => r.fits > 0).map((r) => r.text)).toEqual(alsoTrue.filter((text) => language.test(text)));
    });
  });
  it.each(AIMED)("ties the number to what is acted upon, in %s: %s", (ids, right, wrong) => {
    expect(read(ids, right).remarks.map((r) => r.state)).toEqual([]);
    expect(read(ids, wrong).remarks).toHaveLength(1);
  });
  it.each([...BETWEEN.next.map((t) => [t, "0.182", "0.475"]), ...BETWEEN.report.map((t) => [t, "0.475", "0.182"])])("ties the number to the outcome which the sentence before speaks of: %s", (between, right, wrong) => {
    const isListed = (b: string) => read("mediation", paragraph(between, b)).remarks.some((r) => r.about.kind === "number" && r.about.said.endsWith(b));
    expect([isListed(right), isListed(wrong)]).toEqual([HARD_IN_THESIS.test(between), true]);
  });
  it.each(BETWEEN.either)("leaves both open where the words do not decide: %s", (between) => {
    for (const b of ["0.182", "0.475"]) expect(read("mediation", paragraph(between, b)).states).toEqual(["unknown"]);
  });
  it.each(TAKEN_UP)("leaves both open where the sentence with the number goes on with the name before: %s", (said) => {
    for (const b of ["0.182", "0.475"]) expect(read("mediation", takenUp(said, b)).states).toEqual(["unknown"]);
  });
  it("ties the number to the outcome behind a report and words of contrast", () => {
    for (const [b, states] of [["0.475", []], ["0.182", ["unknown"]]] as const) expect(read("mediation", takenUp("Trust, on the other hand, was significant (B = #).", b)).states).toEqual(states);
  });
  it("leaves both open under a heading, too", () => {
    for (const b of ["0.182", "0.475"]) expect(read("mediation", `## Commitment // Workload was a weak predictor. // It was the outcome of the second model. // Trust was significant (B = ${b}).`).states).toEqual(["unknown"]);

    for (const b of ["0.182", "0.475"]) expect(read("mediation", `## Commitment // Workload was measured with five questions. // Trust was significant (B = ${b}).`).states).toEqual(["unknown"]);
  });
  it.each(NOT_AIMED)("takes no other name for that, in %s: %s", (ids, text) => {
    expect(read(ids, text).remarks.map((r) => r.state)).toEqual([]);
  });
  it("looks for an outcome without a name only behind the last name", () => {
    expect(read("manova", "In this step, the scales were short, and commitment differed by study year, F(2, 117) = 0.97.").states).toEqual(["differs"]);
    expect(read("manova", "In this step, commitment was short, and the third of the scales differed by study year, F(2, 117) = 0.97.").states).toEqual(["unknown"]);
  });
  it("leaves the number of another result open that could be meant", () => {
    expect(read("anova,manova", "Trust differed by study year, F(2, 117) = 5.89, p = .004.").states).toEqual(["unknown"]);
  });
  it("tells right and wrong numbers of one sentence apart", () => {
    expect(read("welch", "Women (M = 3.48, SD = 0.87) and men (M = 3.44, SD = 0.84) did not differ in commitment, t(111.71) = -0.21, p = .831.")).toMatchObject({ fits: 1, states: ["differs", "differs"] });
    expect(read("correlation", "The correlation between trust and commitment was r = .47, p = .271 and r(118) = .60.")).toMatchObject({ fits: 0, states: ["differs", "unknown"] });
    expect(read("anova", "The third year led: M = 3.32 for the first year and M = 3.24 for the second year.")).toMatchObject({ fits: 0, states: ["differs", "unknown"] });
  });
  it("marks the first of two swapped numbers when the second name is only compared with", () => {
    expect(read("regression", "Of the two predictors, workload (B = .476, p < .001) mattered more than trust (B = .137, p = .126).")).toMatchObject({ fits: 0, states: ["differs", "unknown"] });
    expect(read("correlations", "Commitment correlated with workload (r = .453) more than with trust (r = .232).")).toMatchObject({ fits: 0, states: ["differs", "unknown"] });
  });
  it("leaves the sentences about other studies alone", () => {
    expect(read("regression", "Smith (2019) found an effect of workload on commitment (B = 0.476).")).toMatchObject({ fits: 0, states: [] });
  });
});

describe("groups with ordinary names", () => {
  const say = (id: string, names: Record<string, string>, text: string) => {
    const locale = /[\u0600-\u06ff]/.test(text) ? "ar" : "en";
    const { fits, remarks } = check(locale, [itemOf(id, resultOf(id, locale, names))], linesOf(locale, text));
    return { fits, states: remarks.map((r) => r.state) };
  };
  const TREATED = { Female: "Experimental", Male: "Control", Gender: "Group", "Mean satisfaction": "Achievement" };
  const TAUGHT = { First: "Control", Second: "Lecture", Third: "Project", "Study year": "Teaching method", "Mean satisfaction": "Achievement" };
  const TIME = { First: "Less than 5 years", Second: "5 to 10 years", Third: "More than 10 years", "Study year": "Experience" };
  const SMOKERS = { Female: "Yes", Male: "No", Gender: "Smoker" };
  const DEGREES = { First: "بكالوريوس", Second: "ماجستير", Third: "دكتوراه", "Study year": "المؤهل العلمي" };
  const METHODS = { "Mean ease": "Method A", "Mean interaction": "Method B", "Mean satisfaction": "Achievement" };
  const VITAMINS = { "Mean ease": "Vitamin C", "Mean interaction": "Vitamin D", "Mean satisfaction": "Fatigue" };
  const PRODUCTS = { "Mean ease": "Satisfaction with product A", "Mean interaction": "Satisfaction with product B", "Mean satisfaction": "Loyalty" };
  const WAYS = { "Mean ease": "الطريقة أ", "Mean interaction": "الطريقة ب", "Mean satisfaction": "التحصيل" };
  const INTAKE = { "Mean ease": "Vitamin C intake", "Mean interaction": "Vitamin D intake", "Mean satisfaction": "Fatigue" };
  const CELLS = { "Mean ease": "T cells", "Mean interaction": "B cells", "Mean satisfaction": "Fatigue" };
  const ONLINE = { "Mean ease": "Attitude to e-learning", "Mean interaction": "Attitude to m-learning", "Mean satisfaction": "Achievement" };
  const TYPES = { "Mean ease": "Type A behaviour", "Mean interaction": "Type B behaviour", "Mean satisfaction": "Stress" };
  const RATED = { "Mean ease": "Version A rating", "Mean interaction": "Version B rating", "Mean satisfaction": "Intention to buy" };
  const INTAKE_AR = { "Mean ease": "تناول فيتامين ج يوميا", "Mean interaction": "تناول فيتامين د يوميا", "Mean satisfaction": "التعب" };
  const STUDENTS = { First: "Group A students", Second: "Group B students", Third: "Group C students", "Study year": "Group", "Mean satisfaction": "Recall" };
  const RAW = { "Mean ease": "Method_A", "Mean interaction": "Method_B", "Mean satisfaction": "Achievement" };
  const LEARNT = { "Mean ease": "Student e-learning use", "Mean interaction": "Student m-learning use", "Mean satisfaction": "Grades" };
  const DRUGS = { First: "Drug A", Second: "Drug B", Third: "Drugs A and B", "Study year": "Treatment", "Mean satisfaction": "Recall" };
  const LETTERS = { First: "Group A", Second: "Group B", Third: "Group C", "Study year": "Treatment", "Mean satisfaction": "Recall" };
  const CLASSES = { First: "A", Second: "B", Third: "C", "Study year": "Class", "Mean satisfaction": "Recall" };
  const LETTERS_AR = { First: "المجموعة أ", Second: "المجموعة ب", Third: "المجموعة ج", "Study year": "المعالجة" };
  const STUDIED = { First: "Arts", Second: "Science", Third: "Medicine", "Study year": "Faculty" };
  it.each<[string, Record<string, string>, string, string]>([
    ["welch", TREATED, "The means were 3.44 and 3.48 for the experimental group and the control group, respectively.", "The means were 3.48 and 3.44 for the experimental group and the control group, respectively."],
    ["welch", TREATED, "The means were M = 3.44 and M = 3.48 for the experimental and control groups.", "The means were M = 3.48 and M = 3.44 for the experimental and control groups."],
    ["anova", TAUGHT, "The project group stood out with M = 3.82, while the control group and the lecture group had M = 3.24 and M = 3.32.", "The project group stood out with M = 3.24, while the control group and the lecture group had M = 3.82 and M = 3.32."],
    ["anova", TIME, "M = 3.24 for teachers with less than 5 years of experience, M = 3.32 for teachers with 5 to 10 years, and M = 3.82 for teachers with more than 10 years.", "M = 3.24 for teachers with less than 5 years of experience, M = 3.82 for teachers with 5 to 10 years, and M = 3.32 for teachers with more than 10 years."],
    ["welch", SMOKERS, "M = 3.44 in smokers (“Yes”), compared with M = 3.48 in non-smokers (“No”).", "M = 3.48 in smokers (“Yes”), compared with M = 3.44 in non-smokers (“No”)."],
    ["anova", STUDIED, "The means were M = 3.24, M = 3.32 and M = 3.82 for the faculty of arts, the faculty of science and the faculty of medicine.", "The means were M = 3.82, M = 3.32 and M = 3.24 for the faculty of arts, the faculty of science and the faculty of medicine."],
    ["regression", METHODS, "Method A had a strong effect (B = 0.476, p < .001).", "Method B had a strong effect (B = 0.476, p < .001)."],
    ["regression", METHODS, "The coefficients of methods A and B were B = 0.476 and B = 0.137, respectively.", "The coefficients of methods B and A were B = 0.476 and B = 0.137, respectively."],
    ["regression", VITAMINS, "The coefficients of vitamins C and D were B = 0.476 and B = 0.137.", "The coefficients of vitamins D and C were B = 0.476 and B = 0.137."],
    ["anova", LETTERS, "The means of groups C and A were M = 3.82 and M = 3.24.", "The means of groups A and C were M = 3.82 and M = 3.24."],
    ["regression", VITAMINS, "Vitamin C had a strong effect on fatigue (B = 0.476, p < .001).", "Vitamin D had a strong effect on fatigue (B = 0.476, p < .001)."],
    ["regression", PRODUCTS, "Satisfaction with product A was B = 0.476, and satisfaction with product B was B = 0.137.", "Satisfaction with product B was B = 0.476, and satisfaction with product A was B = 0.137."],
    ["regression", WAYS, "بلغ معامل الطريقتين أ وب ب = 0.476 وب = 0.137 على التوالي.", "بلغ معامل الطريقتين ب وأ ب = 0.476 وب = 0.137 على التوالي."],
    ["anova", LETTERS, "Group A had a mean of M = 3.24.", "Group C had a mean of M = 3.24."],
    ["anova", LETTERS, "The means were 3.24, 3.32 and 3.82 for groups A, B and C, respectively.", "The means were 3.24, 3.32 and 3.82 for groups C, B and A, respectively."],
    ["anova", LETTERS, "The B group had a mean of M = 3.32, while C had one of M = 3.82.", "The B group had a mean of M = 3.82, while C had one of M = 3.32."],
    ["anova", LETTERS_AR, "كان متوسط المجموعة ج هو الأعلى (م = 3.82).", "كان متوسط المجموعة أ هو الأعلى (م = 3.82)."],
    ["anova", CLASSES, "Recall was M = 3.24 in class A, M = 3.32 in B and M = 3.82 in C.", "Recall was M = 3.24 in class A, M = 3.82 in B and M = 3.32 in C."],
    // The letter stands inside the name or in front of it.
    ["regression", INTAKE, "Vitamin C intake had a strong effect on fatigue (B = 0.476, p < .001).", "Vitamin D intake had a strong effect on fatigue (B = 0.476, p < .001)."],
    ["regression", INTAKE, "The intake of vitamin C mattered (B = 0.476), that of vitamin D did not (B = 0.137).", "The intake of vitamin D mattered (B = 0.476), that of vitamin C did not (B = 0.137)."],
    ["regression", CELLS, "T cells had an effect on fatigue (B = 0.476).", "B cells had an effect on fatigue (B = 0.476)."],
    ["regression", CELLS, "The coefficients of T and B cells were B = 0.476 and B = 0.137.", "The coefficients of B and T cells were B = 0.476 and B = 0.137."],
    ["regression", ONLINE, "The attitude to e-learning mattered (B = 0.476), the attitude to m-learning did not (B = 0.137).", "The attitude to m-learning mattered (B = 0.476), the attitude to e-learning did not (B = 0.137)."],
    ["regression", TYPES, "Type A behaviour was a strong predictor of stress, B = 0.476.", "Type B behaviour was a strong predictor of stress, B = 0.476."],
    ["regression", RATED, "The coefficients of the rating of version A and the rating of version B were B = 0.476 and B = 0.137.", "The coefficients of the rating of version B and the rating of version A were B = 0.476 and B = 0.137."],
    ["regression", INTAKE_AR, "كان تناول فيتامين ج يوميا منبئا قويا (ب = 0.476).", "كان تناول فيتامين د يوميا منبئا قويا (ب = 0.476)."],
    ["anova", STUDENTS, "Recall was lowest in group A students (M = 3.24).", "Recall was lowest in group C students (M = 3.24)."],
    ["anova", STUDENTS, "Group C had the highest mean (M = 3.82), followed by group B (M = 3.32) and group A (M = 3.24).", "Group A had the highest mean (M = 3.82), followed by group B (M = 3.32) and group C (M = 3.24)."],
    ["regression", RAW, "Method_A had an effect (B = 0.476), Method_B had none (B = 0.137).", "Method_B had an effect (B = 0.476), Method_A had none (B = 0.137)."],
    ["regression", LEARNT, "Use of e-learning by students had an effect (B = 0.476).", "Use of e-learning by students had an effect (B = 0.137)."],
    ["regression", VITAMINS, "Fatigue fell with vitamin C (B = 0.476), not with vitamin D (B = 0.137) at 37 °C.", "Fatigue fell with vitamin D (B = 0.476), not with vitamin C (B = 0.137) at 37 °C."],
    ["anova", STUDENTS, "Group C students had the highest mean (M = 3.82), followed by group B students (M = 3.32) and group A students (M = 3.24).", "Group A students had the highest mean (M = 3.82), followed by group B students (M = 3.32) and group C students (M = 3.24)."],
    ["correlations", { "Mean ease": "X1", "Mean interaction": "X2", "Mean satisfaction": "Y" }, "X1 and Y correlated with r = .453, X2 and Y with r = .232.", "X2 and Y correlated with r = .453."],
    ["anova", DRUGS, "Recall was lowest in drug A (M = 3.24, SD = 0.84).", "Recall was highest in drug A (M = 3.82)."],
    // An article or a bracket beside the letter.
    ["anova", STUDENTS, "In group C a mean of M = 3.82 was found.", "In group A a mean of M = 3.82 was found."],
    ["anova", LETTERS, "In group C a mean of M = 3.82 was found.", "In group A a mean of M = 3.82 was found."],
    ["anova", LETTERS, "Group C, a small group, had a mean of M = 3.82.", "Group B, a small group, had a mean of M = 3.82."],
    ["anova", LETTERS, "Group C had the highest mean (M = 3.82), followed by B (M = 3.32) and A (M = 3.24).", "Group C had the highest mean (M = 3.82), followed by B (M = 3.24) and A (M = 3.32)."],
    ["anova", { ...TAUGHT }, "The project group achieved a mean of M = 3.82.", "The project group achieved a mean of M = 3.24."],
  ])("are known in %s, %o: %s", (id, names, right, wrong) => {
    expect(say(id, names, right).states).toEqual([]);
    expect(say(id, names, wrong).states).toContain("differs");
  });
  it.each<[string, Record<string, string>, string]>([
    ["anova", TIME, "The means were M = 3.24, M = 3.32 and M = 3.82 for teachers with less than 5 years of experience, teachers with 5 to 10 years and teachers with more than 10 years, respectively."],
    ["welch", SMOKERS, "The means were M = 3.44 and M = 3.48 for smokers (“Yes”) and non-smokers (“No”), respectively."],
    ["anova", DEGREES, "تعود المتوسطات م = 3.24، م = 3.32 وم = 3.82 إلى حملة البكالوريوس، حملة الماجستير وحملة الدكتوراه."],
  ])("are never called wrong in %s, %o: %s", (id, names, text) => {
    expect(say(id, names, text).states).not.toContain("differs");
  });
  it.each<[string, Record<string, string>, string]>([
    ["anova", LETTERS, "In each group a mean of M = 3.82 or less was found."],
    ["anova", LETTERS, "Group D had a mean of M = 3.82."],
    ["regression", VITAMINS, "Vitamin E had a strong effect (B = 0.476)."],
    ["regression", INTAKE, "Vitamin E intake had a strong effect (B = 0.476)."],
    ["regression", INTAKE, "Vitamin intake had a strong effect (B = 0.476)."],
    ["regression", CELLS, "The number of cells had a strong effect (B = 0.476)."],
    ["regression", VITAMINS, "A vitamin had a strong effect (B = 0.476)."],
    ["anova", LETTERS, "A group had a mean of M = 3.82."],
    ["anova", LETTERS, "Unlike group C, group D had a mean of M = 3.24."],
    ["anova", LETTERS, "As figure C shows, the mean was M = 3.24."],
    ["correlations", { "Mean ease": "Affective commitment", "Mean interaction": "Normative commitment", "Mean satisfaction": "Workload" }, "The workload was high, but people were committed (M = 3.43)."],
  ])("are not taken for another one in %s, %o: %s", (id, names, text) => {
    expect(say(id, names, text)).toEqual({ fits: 0, states: ["unknown"] });
  });
  it("reads a name without its letter where no other name has it", () => {
    const names = { "Mean ease": "Vitamin C intake", "Mean interaction": "Sleep", "Mean satisfaction": "Fatigue" };
    expect(say("regression", names, "Vitamin intake had a strong effect (B = 0.476).").states).toEqual([]);
    expect(say("regression", names, "Vitamin D intake had a strong effect (B = 0.476).").states).toEqual(["unknown"]);
  });
  it("reads a letter by itself where the word before it was said", () => {
    const names = { "Mean ease": "Vitamin K intake", "Mean interaction": "Vitamin C intake", "Mean satisfaction": "Fatigue" };
    expect(say("regression", names, "Vitamin K intake had an effect, but C had none (B = 0.137).")).toEqual({ fits: 1, states: [] });
    expect(say("regression", names, "Vitamin K intake had an effect, but C had none (B = 0.476).").states).toEqual(["unknown"]);
  });
  it("takes the class of the next average for no aim of the first", () => {
    expect(say("anova", CLASSES, "The mean recall score was 3.24 in class A, 3.32 in class B and 3.82 in class C.")).toEqual({ fits: 1, states: [] });
  });
  it("takes a group without something for no aside", () => {
    expect(say("anova", { First: "Without support" }, "Without support, the mean was lowest, M = 3.24.")).toEqual({ fits: 1, states: [] });
    const TRAINED = { First: "No training", Second: "Short training", Third: "Long training", "Study year": "Training", "Mean satisfaction": "Skill" };
    expect(say("anova", TRAINED, "The group with long training, the group with short training and the group without training had means of 3.24, 3.32 and 3.82, respectively.").states).toEqual(["differs", "unknown"]);
  });
  it("does not take the letter of a statistic for a name", () => {
    expect(say("regression", INTAKE, "The B for vitamin C intake was large, B = 0.476.")).toEqual({ fits: 1, states: [] });
    expect(say("regression", INTAKE, "Vitamin C intake at 37 °C had an effect, B = 0.476.")).toEqual({ fits: 1, states: [] });
    expect(say("regression", VITAMINS, "For vitamin C the d was large, B = 0.476.")).toEqual({ fits: 1, states: [] });
  });
  it("leaves a number of a control group open that no result knows", () => {
    expect(say("regression", { "Mean interaction": "Workload" }, "In the control group, workload had no effect (B = 0.137).").states).toEqual(["unknown"]);
  });
});

describe("names that share their words", () => {
  const say = (id: string, names: [ease: string, interaction: string, satisfaction: string], text: string) => {
    const locale = /[\u0600-\u06ff]/.test(text) ? "ar" : "en";
    const own = { "Mean ease": names[0], "Mean interaction": names[1], "Mean satisfaction": names[2] };
    const { fits, remarks } = check(locale, [itemOf(id, resultOf(id, locale, own))], linesOf(locale, text));
    return { fits, states: remarks.map((r) => r.state) };
  };
  const SHARED: [string, string, string] = ["Satisfaction", "Life satisfaction", "Satisfaction with work"];
  const TWO: [string, string, string] = ["Organizational support", "Workload", "Job satisfaction"];
  const TWO_AR: [string, string, string] = ["الدعم التنظيمي", "عبء العمل", "الرضا الوظيفي"];
  it.each<[string, [string, string, string], string, number, string[]]>([
    ["regression", SHARED, "Satisfaction predicted Satisfaction with work (B = .476), but Life satisfaction did not (B = .137).", 2, []],
    ["regression", SHARED, "Life satisfaction predicted Satisfaction with work (B = .476).", 0, ["differs"]],
    ["correlation", TWO, "Job satisfaction was related to organizational support (r = .505).", 1, []],
    ["correlation", TWO, "Satisfaction was related to support (r = .505).", 1, []],
    ["correlation", TWO, "Customer satisfaction was related to organizational support (r = .505).", 0, ["unknown"]],
    ["correlation", TWO, "Job satisfaction was related to support from the family (r = .505).", 0, ["unknown"]],
    ["correlation", TWO_AR, "ارتبط الرضا الوظيفي بالدعم التنظيمي (ر = 0.505).", 1, []],
    ["correlation", TWO_AR, "ارتبط رضا العملاء بالدعم التنظيمي (ر = 0.505).", 0, ["unknown"]],
    ["correlation", TWO_AR, "ارتبط الرضا الوظيفي بالدعم الحكومي (ر = 0.505).", 0, ["unknown"]],
    ["correlation", TWO_AR, "ارتبط الرضا الوظيفي بالدعم الأسري (ر = 0.505).", 0, ["unknown"]],
    ["welch", TWO, "Job satisfaction did not differ between public and private schools, t(111.71) = -0.21, p = .831.", 0, ["unknown"]],
    ["welch", TWO_AR, "لا توجد فروق في الرضا الوظيفي بين المعلمين والمديرين، حيث بلغت قيمة ت (0.213).", 0, ["unknown"]],
  ])("%s, %s: %s", (id, names, text, fits, states) => {
    expect(say(id, names, text)).toEqual({ fits, states });
  });
});

describe("what is said of a number", () => {
  const why = (ids: string, text: string) => read(ids, text).remarks.map((r) => (["en", "ar"] as const).map((l) => reasonOf(r.state, r.about, true, l).replace(/[\u2066\u2069]/g, "")));
  it("names whose number it is and gives the right one", () => {
    expect(why("regression", "Workload had a strong effect on commitment (B = 0.476, p < .001).")).toEqual([
      [
        "Your results have B = 0.476, p < .001 for “Trust” and “Commitment”, and not for “Workload” and “Commitment”. For “Workload” and “Commitment” your results give: B = 0.137, t(116) = 1.541, p = .126.",
        "B = 0.476, p < .001 في نتائجك خاص بـ«Trust» و«Commitment»، وليس بـ«Workload» و«Commitment». وتعطي نتائجك لـ«Workload» و«Commitment»: B = 0.137, t(116) = 1.541, p = .126.",
      ],
    ]);
    expect(why("regression", "كان لعبء العمل أثر قوي في الالتزام (ب = 0.476).")[0][1]).toBe("ب = 0.476 في نتائجك خاص بـ«الثقة» و«الالتزام»، وليس بـ«عبء العمل» و«الالتزام». وتعطي نتائجك لـ«عبء العمل» و«الالتزام»: B = 0.137, t(116) = 1.541, p = .126.");
  });
  it("says what stays open", () => {
    expect(why("correlation", "Trust was related to motivation, r = 0.505.")[0][0]).toBe("Your results have r = 0.505 for “Trust” and “Commitment”. The sentence does not say clearly that it means this.");
    expect(why("regression", "Trust explained 27.1% of the variance in commitment.")[0][0]).toMatch(/^Your results have 27\.1% for all factors of the model of “Commitment” together\./);
    expect(why("regression", "Workload had an effect on commitment (p < .05).")[0][0]).toMatch(/^The app cannot tell which of your results this belongs to: p < \.05\. For “Workload”/);
    expect(why("regression", "Workload had an effect on commitment (B = 0.777).")[0][0]).toMatch(/^No saved result gives B = 0\.777\..* For “Workload” and “Commitment” your results give: B = 0\.137/);
  });
  it("shows a number in the decimals of the thesis, also after they are changed", () => {
    const text = "Workload had a strong effect on commitment (B = 0.476).";
    expect(why("regression", text)[0][0]).toContain("B = 0.137, t(116) = 1.541");
    changeLook({ digits: 2 });
    expect(why("regression", text)[0][0]).toContain("B = 0.14, t(116) = 1.54");
    changeLook(DEFAULT_LOOK);
    expect(why("regression", text)[0][0]).toContain("B = 0.137, t(116) = 1.541");
  });
  it("writes every reason in both languages", () => {
    for (const [ids, text] of [...MARKED.map(([, ids, text]) => [ids, text]), ...OPEN]) for (const both of why(ids, text)) for (const reason of both) expect(reason).toMatch(/^(?!.*(undefined|null|\[object)).{20,}$/);
  });
});

describe("numbers of data that has changed", () => {
  const now = resultOf("regression", "en");
  const before = structuredClone(now);
  const table = before.tables.find((t) => t.id === "coefficients")!;
  table.rows.find((r) => r.label.names[0] === "Trust")!.cells[table.columns.findIndex((c) => c.key === "b")] = 0.3912;
  const say = (text: string, stale: string[] = []) => check("en", [itemOf("m", now, before)], linesOf("en", text), null, stale).remarks;
  it("knows a number from before, and only for its own variable", () => {
    expect(say("Trust predicted commitment (B = 0.391).")).toMatchObject([{ state: "old", itemId: "m", about: { said: "B = 0.391", now: expect.stringContaining("0.476") } }]);
    expect(say("Workload predicted commitment (B = 0.391).").map((r) => r.state)).not.toContain("old");
    expect(say("Trust predicted commitment (B = 0.476).", ["m"])).toMatchObject([{ state: "old", about: { now: null } }]);
  });
});

describe("long and damaged files", () => {
  const item = itemOf("m", resultOf("regression", "en"));
  it("shows the place of the number in a long sentence", () => {
    const [remark] = check("en", [item], linesOf("en", `${"Before all of this a lot was said about the study, its aim and its method, ".repeat(6)}and workload had a strong effect on commitment (B = 0.476).`)).remarks;
    expect(remark.text).toContain("B = 0.476");
  });
  it("reads a chapter of thousands of sentences without a stop", () => {
    const lines = linesOf("en", Array.from({ length: 2000 }, (_, i) => (i % 2 ? `This was said of case ${i} by the participants.` : `Trust predicted commitment (B = 0.476), and this was number ${i}.`)).join(" // "));
    const start = performance.now();
    expect(check("en", [item], lines).fits).toBe(1000);
    expect(performance.now() - start).toBeLessThan(5000);
  });
  it("reads a result with a line that is cut short", () => {
    const cut = resultOf("regression", "en");
    for (const t of cut.tables) for (const r of t.rows) r.cells.length = Math.min(r.cells.length, 1);
    expect(() => check("en", [itemOf("m", cut)], linesOf("en", "Trust predicted commitment (B = 0.476, p < .001)."))).not.toThrow();
  });
});

/** Every result that has tables, with the sentences that the app itself writes about it. */
const ALL = Object.entries(RESULTS).filter(([, r]) => r.tables);
describe("the results of every analysis", () => {
  it.each(["en", "ar"] as const)("finds no fault in the texts that the app writes itself (%s)", (locale) => {
    const faults: string[] = [];
    const fits = { report: 0, chapter: 0 };
    for (const [id, result] of ALL) {
      const item = itemOf(id, result);
      const hypotheses = [{ id: "h", text: findingsOf(result, locale)[0]?.label ?? id, kind: "research" as const, comment: "", results: [{ itemId: id, findings: null, expected: null, skip: [] }] }];
      const chapter: Chapter = { ...NEW_CHAPTER, hypotheses };
      const { blocks = [] } = buildChapter(chapter, [item], {} as Look, locale);
      const texts = { report: buildReport(result, locale).paragraphs, chapter: blocks.flatMap((b) => (b.type === "heading" ? [`${"#".repeat(b.level + 1)} ${b.text}`] : b.type === "text" ? [b.text] : [])) };
      for (const kind of ["report", "chapter"] as const) {
        const found = check(locale, [item], linesOf(locale, texts[kind].join(" // ")), chapter);
        fits[kind] += found.fits;
        faults.push(...found.remarks.filter((r) => r.state !== "unknown").map((r) => `${id}: ${r.text}`));
      }
    }
    expect(faults).toEqual([]);
    // Not by leaving everything open.
    expect(fits.report).toBeGreaterThan(100);
    expect(fits.chapter).toBeGreaterThan(280);
  }, 20_000);

  it.each(["en", "ar"] as const)("never lets a number fit that is put on another variable (%s)", (locale) => {
    const wrong: string[] = [];
    let [right, tried] = [0, 0];
    for (const [id, result] of ALL) {
      const item = itemOf(id, result);
      const places = placesOf(item, result).filter((p) => ["r", "b", "beta"].includes(p.statistic) && p.kind !== "indirect" && p.kind !== "total" && new Set([...p.names[0], ...p.implied]).size === 2);
      const columns = [...new Set(places.flatMap((p) => [...p.names[0], ...p.implied]))];
      const isOf = (x: string, y: string, number: string) => places.some((p) => [...p.names[0], ...p.implied].includes(x) && [...p.names[0], ...p.implied].includes(y) && p.value.toFixed(3) === number);
      for (const p of places) {
        const [x, y] = [...p.names[0], ...p.implied];
        const number = p.value.toFixed(3);
        const letter = { r: "r", b: "B", beta: "β" }[p.statistic as "r" | "b" | "beta"];
        const say = (name: string) => check(locale, [item], linesOf(locale, locale === "en" ? `“${name}” was related to “${y}” (${letter} = ${number}).` : `ارتبط «${name}» مع «${y}» (${letter} = ${number}).`));
        const own = say(x);
        right += own.fits;
        if (own.remarks.some((r) => r.state !== "unknown")) wrong.push(`${id}: false alarm for ${x}, ${y}, ${letter} = ${number}`);
        for (const other of [...columns, locale === "en" ? "Curiosity" : "الفضول"].filter((n) => n !== y && !isOf(n, y, number))) {
          tried++;
          if (say(other).fits > 0) wrong.push(`${id}: ${other} instead of ${x}, ${y}, ${letter} = ${number}`);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(right).toBeGreaterThan(140);
    expect(tried).toBeGreaterThan(380);
  });
});
