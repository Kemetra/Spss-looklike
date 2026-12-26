import { describe, expect, it } from "vitest";
import type { ColumnOrigin, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { readHypothesis } from "./readHypothesis";

/** All names and sentences here are invented. */
const column = (key: string, name: string, over: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 100, missing: 0, distinct: 60, strayText: [], categorical: false, labelled: false, suspectCodes: [], low: 1, high: 5, usual: null, answers: [], origin: null, ...over,
});
const score = (key: string, name: string, items: string[] = []) => column(key, name, { origin: { type: "score", items, min: 1, max: 5, minAnswered: 0.8, total: false, partial: 0, unscored: 0 } satisfies ColumnOrigin });
const groups = (key: string, name: string, texts: string[], over: Partial<DataColumn> = {}) => column(key, name, { kind: "text", categorical: true, distinct: texts.length, answers: texts.map((text, i) => ({ value: i + 1, text, count: 10 })), ...over });
const file = (columns: DataColumn[]): DatasetSummary => ({ token: "t", fileName: "f.xlsx", sheet: "s", sheets: ["s"], encoding: null, sha256: "x", rows: 100, preview: [], columns });

const school = file([
  groups("V1", "النوع", ["ذكر", "أنثى"]),
  groups("V2", "المؤهل العلمي", ["بكالوريوس", "ماجستير", "دكتوراه"]),
  column("V3", "العمر"),
  groups("V4", "سنوات الخبرة", ["أقل من 5 سنوات", "من 5 إلى 10 سنوات", "أكثر من 10 سنوات"]),
  groups("V5", "نوع المدرسة", ["مدرسة حكومية", "مدرسة خاصة"]),
  groups("V6", "المجموعة", ["التجريبية", "الضابطة"]),
  column("V7", "الاختبار القبلي"),
  column("V8", "الاختبار البعدي"),
  groups("V9", "ترك العمل", ["نعم", "لا"]),
  column("V10", "أفكر في ترك عملي", { distinct: 5 }),
  score("S1", "المناخ المدرسي"),
  score("S2", "الالتزام التنظيمي"),
  score("S3", "الرضا الوظيفي", ["V10"]),
  score("S4", "القيادة التحويلية"),
  score("S5", "الدعم الاجتماعي"),
]);
const firm = file([
  groups("V1", "Gender", ["Male", "Female"]),
  groups("V2", "Education level", ["Bachelor", "Master", "PhD"]),
  column("V3", "Age (years)"),
  groups("V4", "Turnover", ["Yes", "No"]),
  score("S1", "Transformational leadership"),
  score("S2", "Organizational commitment"),
  score("S3", "Job satisfaction"),
  score("S4", "Perceived support"),
]);

/** "compare_groups S3 by V1", "regression S3 < S1 S2" and so on. */
const said = (data: DatasetSummary, text: string, kind: "research" | "question" = "research") => {
  const { steps, guess, missing } = readHypothesis(data, text, kind);
  const line = (s: { analysis: string; outcome: string; group: string; variables: string[] }) => [s.analysis, s.outcome, s.group && `by ${s.group}`, s.variables.length > 0 && `< ${s.variables.join(" ")}`].filter(Boolean).join(" ");
  return [...steps.map(line), ...(guess ? [`? ${line(guess)}`] : []), ...missing.map((m) => `no «${m}»`)];
};

describe("an Arabic hypothesis", () => {
  it.each([
    // Relations
    ["توجد علاقة موجبة بين المناخ المدرسي والرضا الوظيفي", ["correlation < S1 S3"]],
    ["توجد علاقة ارتباطية ذات دلالة إحصائية عند مستوى (0.05) بين المناخ المدرسي والرضا الوظيفي لدى معلمي المرحلة الابتدائية", ["correlation < S1 S3"]],
    ["لا توجد علاقة ذات دلالة إحصائية عند مستوى دلالة (α ≤ 0.05) بين كل من المناخ المدرسي والالتزام التنظيمي والرضا الوظيفي", ["correlation < S1 S2 S3"]],
    ["يرتبط المناخ المدرسي إيجابيًا بالرضا الوظيفي", ["correlation < S1 S3"]],
    ["توجد علاقة بين العمر والرضا الوظيفي", ["correlation < V3 S3"]],
    ["كلما زاد الدعم الاجتماعي زاد الرضا الوظيفي", ["correlation < S5 S3"]],
    ["توجد علاقة بين النوع والمؤهل العلمي", ["association V1 by V2"]],
    ["توجد علاقة طردية بين الدعم الاجتماعي وكل من الرضا الوظيفي والالتزام التنظيمي", ["correlation < S5 S3 S2"]],
    ["لا يوجد ارتباط دال إحصائيًا بين الالتزام التنظيمي وبين الرضا الوظيفي", ["correlation < S2 S3"]],
    // Differences
    ["توجد فروق في الرضا الوظيفي بين الذكور والإناث", ["compare_groups S3 by V1"]],
    ["توجد فروق في الرضا الوظيفي تبعًا للمؤهل العلمي", ["compare_groups S3 by V2"]],
    ["توجد فروق ذات دلالة إحصائية بين متوسطات درجات أفراد العينة في الرضا الوظيفي تعزى لمتغير الجنس", ["compare_groups S3 by V1"]],
    ["لا توجد فروق دالة إحصائيًا في مستوى الالتزام التنظيمي تعزى إلى متغيرات (النوع، المؤهل العلمي، سنوات الخبرة)", ["compare_groups S2 by V1", "compare_groups S2 by V2", "compare_groups S2 by V4"]],
    ["يختلف الرضا الوظيفي باختلاف نوع المدرسة", ["compare_groups S3 by V5"]],
    ["توجد فروق في الرضا الوظيفي بين معلمي المدارس الحكومية والخاصة", ["compare_groups S3 by V5"]],
    ["توجد فروق في الرضا الوظيفي وفقًا للعمر", ["correlation < V3 S3"]],
    ["توجد فروق بين المجموعة التجريبية والمجموعة الضابطة في القياس البعدي لصالح المجموعة التجريبية", ["compare_groups V8 by V6"]],
    ["توجد فروق بين القياسين القبلي والبعدي في التحصيل", ["repeated < V7 V8"]],
    ["الذكور أكثر رضا وظيفيا من الإناث", ["compare_groups S3 by V1"]],
    ["حملة الدكتوراه أكثر التزامًا من حملة البكالوريوس", ["compare_groups S2 by V2"]],
    ["توجد فروق جوهرية في المناخ المدرسي والرضا الوظيفي ترجع إلى النوع", ["compare_groups S1 by V1", "compare_groups S3 by V1"]],
    ["لا يختلف الالتزام التنظيمي لدى المعلمين باختلاف كل من النوع والمؤهل والخبرة", ["compare_groups S2 by V1", "compare_groups S2 by V2", "compare_groups S2 by V4"]],
    ["لا توجد فروق في متوسط العمر بين الذكور والإناث", ["compare_groups V3 by V1"]],
    // Effects
    ["يؤثر المناخ المدرسي في الرضا الوظيفي", ["regression S3 < S1"]],
    ["يوجد أثر إيجابي ذو دلالة إحصائية للقيادة التحويلية على الالتزام التنظيمي", ["regression S2 < S4"]],
    ["تؤثر القيادة التحويلية والمناخ المدرسي تأثيرًا موجبًا على الرضا الوظيفي", ["regression S3 < S4 S1"]],
    ["يتأثر الرضا الوظيفي بالمناخ المدرسي والدعم الاجتماعي", ["regression S3 < S1 S5"]],
    ["يمكن التنبؤ بالرضا الوظيفي من خلال المناخ المدرسي والالتزام التنظيمي", ["regression S3 < S1 S2"]],
    ["يسهم الدعم الاجتماعي في تحسين مستوى الرضا الوظيفي", ["regression S3 < S5"]],
    ["دور القيادة التحويلية في تعزيز الالتزام التنظيمي", ["regression S2 < S4"]],
    ["للمناخ المدرسي أثر على الرضا الوظيفي", ["regression S3 < S1"]],
    ["يؤثر النوع في الرضا الوظيفي", ["compare_groups S3 by V1"]],
    ["يؤثر الرضا الوظيفي في ترك العمل", ["logistic V9 < S3"]],
    ["يقلل الرضا الوظيفي من ترك العمل", ["logistic V9 < S3"]],
    ["تسهم القيادة التحويلية في التنبؤ بالرضا الوظيفي", ["regression S3 < S4"]],
    ["يفسر المناخ المدرسي نسبة من التباين في الرضا الوظيفي", ["regression S3 < S1"]],
    ["يوجد أثر ذو دلالة إحصائية للمتغيرات الديموغرافية (النوع، العمر، المؤهل العلمي) على الرضا الوظيفي", ["regression S3 < V1 V3 V2"]],
    // Paths
    ["يتوسط الالتزام التنظيمي العلاقة بين المناخ المدرسي والرضا الوظيفي", ["mediation S3 by S1 < S2"]],
    ["يلعب الالتزام التنظيمي دورًا وسيطًا في العلاقة بين المناخ المدرسي والرضا الوظيفي", ["mediation S3 by S1 < S2"]],
    ["يؤثر المناخ المدرسي في الرضا الوظيفي من خلال الالتزام التنظيمي كمتغير وسيط", ["mediation S3 by S1 < S2"]],
    ["يوجد أثر غير مباشر للمناخ المدرسي على الرضا الوظيفي عبر الالتزام التنظيمي", ["mediation S3 by S1 < S2"]],
    ["يعدل الدعم الاجتماعي العلاقة بين القيادة التحويلية والرضا الوظيفي", ["moderation S3 by S4 < S5"]],
    ["تختلف العلاقة بين المناخ المدرسي والرضا الوظيفي باختلاف النوع", ["moderation S3 by S1 < V1"]],
    ["يوجد أثر للتفاعل بين النوع والمؤهل العلمي في الرضا الوظيفي", ["factorial S3 by V1 < V2"]],
    ["يوجد أثر للنوع والمؤهل العلمي والتفاعل بينهما على الرضا الوظيفي", ["factorial S3 by V1 < V2"]],
    ["للدعم الاجتماعي دور معدل في العلاقة بين المناخ المدرسي والرضا الوظيفي", ["moderation S3 by S1 < S5"]],
    ["يوجد دور وسيط للالتزام التنظيمي في العلاقة بين القيادة التحويلية والرضا الوظيفي", ["mediation S3 by S4 < S2"]],
    // Shorter names
    ["توجد فروق في الرضا تبعًا للنوع", ["compare_groups S3 by V1"]],
    ["توجد علاقة بين المناخ والالتزام", ["correlation < S1 S2"]],
  ])("%s", (text, wanted) => expect(said(school, text)).toEqual(wanted));

  it.each([
    ["يتأثر الرضا الوظيفي بمستوى الدخل", ["? regression S3", "no «مستوى الدخل»"]],
    ["توجد علاقة بين الثقافة التنظيمية والرضا الوظيفي", ["? correlation < S3", "no «الثقافة التنظيمية»"]],
    ["توجد فروق في الرضا الوظيفي تبعًا للحالة الاجتماعية", ["? compare_groups S3", "no «الحالة الاجتماعية»"]],
    ["توجد فروق في سرعة القراءة تبعًا للنوع", ["? compare_groups by V1", "no «سرعة القراءة»"]],
    ["العلاقات الإنسانية تؤثر في الرضا الوظيفي", ["? regression S3", "no «العلاقات الإنسانية»"]],
    ["يرتبط التفكير الإيجابي بالرضا الوظيفي", ["? correlation < S3", "no «التفكير الإيجابي»"]],
    ["توجد فروق في الرضا الوظيفي تبعًا للنوع والدخل", ["compare_groups S3 by V1", "no «الدخل»"]],
    ["توجد علاقة بين ضغط العمل وجودة النوم", ["? correlation", "no «ضغط العمل»", "no «جودة النوم»"]],
    ["توجد علاقة بين الرضا الوظيفي ونمط السكن", ["? correlation < S3", "no «نمط السكن»"]],
    ["يؤثر وضوح الدور ووقت الراحة في الرضا الوظيفي", ["? regression S3", "no «وضوح الدور»", "no «وقت الراحة»"]],
    ["يرتبط التحصيل الدراسي بدخل الأسرة", ["? correlation", "no «التحصيل الدراسي»", "no «دخل الأسرة»"]],
    ["يتأثر الرضا الوظيفي بدخل الأسرة", ["? regression S3", "no «دخل الأسرة»"]],
    ["يرتبط الأداء البدني بالرضا الوظيفي", ["? correlation < S3", "no «الأداء البدني»"]],
    ["يرتبط صراع الدور بالرضا الوظيفي", ["? correlation < S3", "no «صراع الدور»"]],
    ["ما الدور الذي تلعبه القيادة في الرضا الوظيفي", ["regression S3 < S4"]],
    ["يرتبط الوعي الغذائي بالرضا الوظيفي", ["? correlation < S3", "no «الوعي الغذائي»"]],
    ["تؤثر الأجور في جودة الحياة", ["? regression", "no «الأجور»", "no «جودة الحياة»"]],
  ])("says what it did not find: %s", (text, wanted) => expect(said(school, text)).toEqual(wanted));

  it("reads a question", () => {
    expect(said(school, "ما مستوى الرضا الوظيفي لدى المعلمين؟", "question")).toEqual(["item_table < S3"]);
    expect(said(school, "ما العلاقة بين المناخ المدرسي والرضا الوظيفي؟", "question")).toEqual(["correlation < S1 S3"]);
    expect(said(school, "هل توجد فروق في الرضا الوظيفي بين الذكور والإناث؟", "question")).toEqual(["compare_groups S3 by V1"]);
  });
});

describe("an English hypothesis", () => {
  it.each([
    ["There is a positive relationship between transformational leadership and job satisfaction", ["correlation < S1 S3"]],
    ["Transformational leadership is positively related to organizational commitment", ["correlation < S1 S2"]],
    ["Perceived support has a positive effect on job satisfaction in the private schools of Alexandria", ["regression S3 < S4"]],
    ["Transformational leadership and perceived support positively influence job satisfaction", ["regression S3 < S1 S4"]],
    ["There is a statistically significant effect of transformational leadership on job satisfaction at the 0.05 level", ["regression S3 < S1"]],
    ["Job satisfaction is affected by perceived support", ["regression S3 < S4"]],
    ["Job satisfaction can be predicted from perceived support and transformational leadership", ["regression S3 < S4 S1"]],
    ["Transformational leadership is a significant predictor of job satisfaction", ["regression S3 < S1"]],
    ["Job satisfaction reduces turnover", ["logistic V4 < S3"]],
    ["Organizational commitment mediates the relationship between transformational leadership and job satisfaction", ["mediation S3 by S1 < S2"]],
    ["Organizational commitment mediates the effect of transformational leadership on job satisfaction", ["mediation S3 by S1 < S2"]],
    ["The relationship between transformational leadership and job satisfaction is mediated by organizational commitment", ["mediation S3 by S1 < S2"]],
    ["Transformational leadership affects job satisfaction through organizational commitment", ["mediation S3 by S1 < S2"]],
    ["Perceived support moderates the relationship between transformational leadership and job satisfaction", ["moderation S3 by S1 < S4"]],
    ["There are significant differences in job satisfaction between males and females", ["compare_groups S3 by V1"]],
    ["Job satisfaction differs by education level", ["compare_groups S3 by V2"]],
    ["There are no significant differences in organizational commitment due to gender or age", ["compare_groups S2 by V1", "correlation < V3 S2"]],
    ["Males have higher job satisfaction than females", ["compare_groups S3 by V1"]],
    ["There is an interaction between gender and education in job satisfaction", ["factorial S3 by V1 < V2"]],
    ["Commitment is associated with satisfaction", ["correlation < S2 S3"]],
    ["The more perceived support, the higher the job satisfaction", ["correlation < S4 S3"]],
    ["The effect of transformational leadership on job satisfaction is stronger for men than for women", ["moderation S3 by S1 < V1"]],
    ["Transformational leadership has an indirect effect on job satisfaction via organizational commitment", ["mediation S3 by S1 < S2"]],
    ["Job satisfaction depends on perceived support", ["regression S3 < S4"]],
    ["Perceived support enhances job satisfaction and organizational commitment", ["regression S3 < S4", "regression S2 < S4"]],
  ])("%s", (text, wanted) => expect(said(firm, text)).toEqual(wanted));

  it.each([
    ["Job satisfaction depends on income", ["? regression S3", "no «income»"]],
    ["Organizational culture has an effect on job satisfaction", ["? regression S3", "no «Organizational culture»"]],
    ["Study pressure affects positive thinking", ["? regression", "no «Study pressure»", "no «positive thinking»"]],
    ["Academic achievement is related to family income", ["? correlation", "no «Academic achievement»", "no «family income»"]],
    ["There are differences in reading speed due to gender", ["? compare_groups by V1", "no «reading speed»"]],
  ])("says what it did not find: %s", (text, wanted) => expect(said(firm, text)).toEqual(wanted));
});

it("asks when a measure of the sentence is neither the factor nor the result", () => {
  const branches = file([groups("V1", "Role", ["Manager", "Deputy"]), score("S1", "Decision freedom"), score("S2", "Service quality")]);
  expect(said(branches, "Decision freedom of the manager affects service quality of the deputy")).toEqual(["? regression S2 < S1"]);
  expect(said(branches, "Decision freedom affects service quality")).toEqual(["regression S2 < S1"]);
});

it("knows women and men from the name of the column, whatever its answers are called", () => {
  const letters = file([groups("V1", "Gender", ["m", "f"]), score("S1", "Job satisfaction")]);
  const numbers = file([column("V1", "النوع", { distinct: 2 }), score("S1", "الرضا الوظيفي")]);
  expect(said(letters, "Job satisfaction differs between women and men")).toEqual(["compare_groups S1 by V1"]);
  expect(said(numbers, "توجد فروق بين الذكور والإناث في الرضا الوظيفي")).toEqual(["compare_groups S1 by V1"]);
});

it("proposes nothing where two columns could be meant", () => {
  const two = file([score("S1", "الرضا عن الراتب"), score("S2", "الرضا الوظيفي"), groups("V1", "النوع", ["ذكر", "أنثى"])]);
  expect(readHypothesis(two, "توجد فروق في الرضا تبعًا للنوع", "research").steps).toEqual([]);
  expect(readHypothesis(two, "توجد فروق في الرضا عن الراتب تبعًا للنوع", "research").steps).toHaveLength(1);
});
