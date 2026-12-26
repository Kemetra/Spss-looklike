import { describe, expect, it } from "vitest";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { axesInText, freeName, meaningOf, misfitsOf } from "./axesInText";

/** All names and sentences here are invented. */
const item = (key: string, name: string, over: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 50, missing: 0, distinct: 5, strayText: [], categorical: true, labelled: false, suspectCodes: [], low: 1, high: 5, usual: null,
  answers: [1, 2, 3, 4, 5].map((value) => ({ value, text: String(value), count: 10 })), origin: null, ...over,
});
const file = (columns: DataColumn[]): DatasetSummary => ({ token: "t", fileName: "f.xlsx", sheet: "s", sheets: ["s"], encoding: null, sha256: "x", rows: 50, preview: [], columns });
const CLIMATE = ["أجواء المدرسة تشجع على العمل", "تتعامل الإدارة معي باحترام", "أشارك في قرارات المدرسة"];
const PRIDE = ["أفخر بعملي في هذه المدرسة", "تهمني سمعة المدرسة"];
const JOB = ["أنا راضٍ عن عملي", "أنصح غيري بهذه المهنة"];
const data = file([...CLIMATE, ...PRIDE, ...JOB].map((name, i) => item(`V${i + 1}`, name)));
const found = (lines: string[], of = data) => axesInText(lines, of, new Set()).map((a) => `${a.name}: ${a.items.join(" ")}`);

describe("the axes of a questionnaire", () => {
  it("takes the heading above the statements", () => {
    expect(
      found(["استبيان لبحث خيالي", "البيانات الأساسية", "النوع", "المحور الأول: المناخ المدرسي", ...CLIMATE.map((q, i) => `${i + 1}- ${q}.`), "المحور الثاني: الالتزام التنظيمي (فقرتان: 2)", ...PRIDE, "ثالثًا: مقياس الرضا الوظيفي", ...JOB]),
    ).toEqual(["المناخ المدرسي: V1 V2 V3", "الالتزام التنظيمي: V4 V5", "الرضا الوظيفي: V6 V7"]);
  });

  it("reads tables, with the name of the axis in a row of its own or beside the answers", () => {
    const head = "م | العبارة | موافق بشدة | موافق | محايد | غير موافق | غير موافق بشدة";
    expect(found(["المحور الأول", "المناخ المدرسي", head, ...CLIMATE.map((q, i) => `${i + 1} | ${q} | | | | |`), "المحور الثاني: الالتزام | المحور الثاني: الالتزام", head, ...PRIDE.map((q, i) => `${i + 1} | ${q}`), "م | الرضا الوظيفي | أوافق | محايد | لا أوافق", ...JOB])).toEqual([
      "المناخ المدرسي: V1 V2 V3",
      "الالتزام: V4 V5",
      "الرضا الوظيفي: V6 V7",
    ]);
  });

  it("makes an axis of each dimension and of the whole", () => {
    expect(found(["المحور الأول: بيئة العمل", "البعد الأول: المناخ", ...CLIMATE, "البعد الثاني: الانتماء", ...PRIDE, "المحور الثاني: الرضا", ...JOB])).toEqual(["المناخ: V1 V2 V3", "الانتماء: V4 V5", "الرضا: V6 V7", "بيئة العمل: V1 V2 V3 V4 V5"]);
  });

  it("knows a statement that was shortened, but not another one", () => {
    expect(found(["Section 1: School climate", "The mood of our school helps me to work well", "The management treats me with respect", "Section 2: Pride", "I am proud of my work", "People admire this school"], file([item("V1", "The mood of our school helps me to work"), item("V2", "Management treats me with respect"), item("V3", "I am proud of my work"), item("V4", "My colleagues help me")]))).toEqual(["School climate: V1 V2"]);
  });

  it("knows a short statement behind the code that the file puts before it", () => {
    const coded = (code: (i: number) => string) => file([...CLIMATE, ...PRIDE].map((q, i) => item(`V${i + 1}`, `${code(i + 1)}${q}`)));
    const short = ["المحور الأول: المناخ", ...CLIMATE.map((q, i) => `${i + 1}. ${q}`), "المحور الثاني: الانتماء", ...PRIDE];
    for (const code of [(i: number) => `المناخ ${i}: `, (i: number) => `Q${i}. `, (i: number) => `SCH_${i} - `, (i: number) => `سؤال ${i}) `]) expect(found(short, coded(code))).toEqual(["المناخ: V1 V2 V3", "الانتماء: V4 V5"]);
    // Two columns with one statement are still neither, or the axis of the first would take the answers of the second.
    expect(found(short, file([...CLIMATE.map((q, i) => item(`V${i + 1}`, `Q${i + 1}. ${q}`)), item("V8", `Q8. ${CLIMATE[0]}`), ...PRIDE.map((q, i) => item(`V${i + 4}`, q))]))).toEqual(["المناخ: V2 V3", "الانتماء: V4 V5"]);
  });

  it("takes the labels of an SPSS file", () => {
    expect(found(["المحور الأول: المناخ المدرسي", ...CLIMATE], file(CLIMATE.map((q, i) => item(`V${i + 1}`, `A${i + 1}`, { description: q }))))).toEqual(["المناخ المدرسي: V1 V2 V3"]);
  });

  it("counts the statements when the columns only have numbers, and only when the count agrees", () => {
    const lines = ["الجزء الأول: البيانات الشخصية", "ما هو مؤهلك العلمي الحالي", "المحور الأول: المناخ", ...CLIMATE, "المحور الثاني: الانتماء", ...PRIDE];
    const columns = (n: number) => file(Array.from({ length: n }, (_, i) => item(`V${i + 1}`, `Q${i + 1}`)));
    expect(found(lines, columns(5))).toEqual(["المناخ: V1 V2 V3", "الانتماء: V4 V5"]);
    expect(found(lines, columns(6))).toEqual([]);
  });

  describe("with an answer that is none", () => {
    const answers = (...list: [number, number][]) => list.map(([value, count]) => ({ value, text: String(value), count }));
    const usual: [number, number][] = [1, 2, 3, 4, 5].map((v) => [v, 100]);
    const wrong = (key: string, name: string, value: number, count = 1, suspectCodes: number[] = []) => item(key, name, { answers: answers(...usual, [value, count]), high: value, suspectCodes });
    const unfit = (of: DatasetSummary, lines: string[]) => axesInText(lines, of, new Set()).map((a) => [a.name, a.items, (a.unfit ?? []).map((u) => `${u.column}=${u.value}`)]);
    const lines = ["المحور الأول: المناخ", ...CLIMATE, "المحور الثاني: الرضا", ...JOB];
    const rest = [item("V6", JOB[0]), item("V7", JOB[1])];

    it("keeps the item apart and says so, for a code, a double key and a number that no other item has", () => {
      for (const [value, bad] of [[99, wrong("V3", CLIMATE[2], 99, 60, [99])], [9, wrong("V3", CLIMATE[2], 9, 60, [9])], [44, wrong("V3", CLIMATE[2], 44)], [6, wrong("V3", CLIMATE[2], 6)]] as const)
        expect(unfit(file([item("V1", CLIMATE[0]), item("V2", CLIMATE[1]), bad, ...rest]), lines)).toEqual([["المناخ", ["V1", "V2"], [`V3=${value}`]], ["الرضا", ["V6", "V7"], []]]);
    });

    it("tells of an axis whose items all wait", () => {
      expect(unfit(file([...CLIMATE.map((q, i) => wrong(`V${i + 1}`, q, 99, 5, [99])), ...rest]), lines)).toEqual([["المناخ", [], ["V1=99", "V2=99", "V3=99"]], ["الرضا", ["V6", "V7"], []]]);
    });

    it("counts the item among the statements when the columns only have numbers", () => {
      const columns = file(Array.from({ length: 5 }, (_, i) => (i === 1 ? wrong("V2", "Q2", 99, 5, [99]) : item(`V${i + 1}`, `Q${i + 1}`))));
      expect(unfit(columns, lines)).toEqual([["المناخ", ["V1", "V3"], ["V2=99"]], ["الرضا", ["V4", "V5"], []]]);
    });

    it("keeps the item apart in the whole and in its part alike", () => {
      const parts = ["المحور الأول: بيئة العمل", "البعد الأول: المناخ", ...CLIMATE, "البعد الثاني: الانتماء", ...PRIDE];
      const of = file([...CLIMATE.map((q, i) => item(`V${i + 1}`, q)), wrong("V4", PRIDE[0], 6), item("V5", PRIDE[1])]);
      expect(unfit(of, parts).map(([name, items, out]) => [name, (items as string[]).length, out])).toEqual([["المناخ", 3, []], ["الانتماء", 1, ["V4=6"]], ["بيئة العمل", 4, ["V4=6"]]]);
    });

    it("does not mistake a real answer for a wrong one", () => {
      const seven = item("V3", "a", { answers: answers(...usual, [6, 40], [7, 30]) });
      expect(misfitsOf([item("V1", "a"), item("V2", "b"), seven])).toEqual([]);
      const ten = (key: string, zero: number) => item(key, key, { answers: answers([0, zero], ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v): [number, number] => [v, 30])) });
      expect(misfitsOf([ten("V1", 1), ten("V2", 3), ten("V3", 8)])).toEqual([]);
      // Two items cannot say which of them is wrong, and years at work are no item with a mistake in it.
      expect(misfitsOf([item("V1", "a"), wrong("V2", "b", 6)])).toEqual([]);
      expect(misfitsOf([item("V1", "a", { answers: answers([1, 5], [8, 5], [15, 9], [30, 4]) })])).toEqual([]);
    });
  });

  describe("in tables with the codes of the columns", () => {
    const coded = file(["CL1", "CL2", "PR_1", "PR_2", "JB1", "JB2"].map((name, i) => item(`V${i + 1}`, name)));
    it("takes the name beside each code, and the variable above the table as the whole", () => {
      const lines = ["3.2.1 Independent Variable: School life", "The scale was translated for this study and reviewed by five experts in the field.", "Table (3.1): Items of the scale", "Code | Dimension | Item", "CL1 | Climate | The mood here is good", "CL2 | Climate | People help each other", "PR1 | Pride | I am proud of my school", "PR2 | I tell others about it", "3.2.2 Results", "Code | Construct | Loading", "JB1 | Joy | 0.81", "JB2 | Joy | 0.77"];
      expect(found(lines, coded)).toEqual(["Climate: V1 V2", "Pride: V3 V4", "School life: V1 V2 V3 V4", "Joy: V5 V6"]);
    });
    it("reads one code for several columns, and a variable that goes over several rows", () => {
      expect(found(["المتغير | البعد | الرمز | عدد الفقرات", "الحياة المدرسية | المناخ | CL | 2", "الانتماء | PR | 2", "الرضا | الرضا عن العمل | JB | 2"], coded)).toEqual(["الحياة المدرسية: V1 V2 V3 V4", "الرضا: V5 V6", "المناخ: V1 V2", "الانتماء: V3 V4"]);
    });
    it("takes no name from a column that holds something else", () => {
      expect(found(["Code | Mean | Level", "CL1 | 4.10 | High", "CL2 | 4.02 | High"], coded)).toEqual([]);
    });
  });

  it("tells the questions about the person from an axis about information", () => {
    expect(found(["المحور الأول: وصول المعلومات", ...CLIMATE, "ثانيًا: البيانات الأولية", ...PRIDE, "Personal growth chances", ...JOB])).toEqual(["وصول المعلومات: V1 V2 V3", "Personal growth chances: V6 V7"]);
    for (const facts of ["البيانات الشخصية", "معلومات عامة", "الخصائص الديموغرافية", "بيانات المستجيب", "Demographic information", "Background information", "General data"]) expect(found([facts, ...CLIMATE])).toEqual([]);
  });

  it("knows the role of a variable from its name", () => {
    expect(found(["المتغير المستقل: المناخ المدرسي", ...CLIMATE, "Dependent variable - Job satisfaction", ...JOB])).toEqual(["المناخ المدرسي: V1 V2 V3", "Job satisfaction: V6 V7"]);
  });

  it("leaves out items that an axis has, and columns that are no scale", () => {
    expect(axesInText(["المحور الأول: المناخ المدرسي", ...CLIMATE], data, new Set(["V1", "V2"]))).toEqual([]);
    const wide = file([...CLIMATE.map((q, i) => item(`V${i + 1}`, q)), item("V9", PRIDE[0], { answers: [{ value: 1, text: "1", count: 5 }, { value: 99, text: "99", count: 5 }] })]);
    expect(found(["المحور الأول: المناخ المدرسي", ...CLIMATE, PRIDE[0]], wide)).toEqual(["المناخ المدرسي: V1 V2 V3"]);
  });

  it("finds nothing in a text without the statements", () => {
    expect(found(["فرضيات البحث", "توجد علاقة بين المناخ المدرسي والرضا الوظيفي"])).toEqual([]);
  });
});

it("knows what a code stands for", () => {
  expect(meaningOf("JS", ["Dimension | Code | Items", "Job satisfaction | JS | 4"])).toBe("Job satisfaction");
  expect(meaningOf("WE", ["The scale of work engagement (WE) has five statements that were translated"])).toBe("work engagement");
  expect(meaningOf("CLM", ["School climate (CLM)"])).toBe("School climate");
  expect(meaningOf("CLM", ["The scale that measures the school climate (CLM) has five statements"])).toBeNull();
  expect(meaningOf("Q", ["Question | Q"])).toBeNull();
});

it("gives an axis a name of its own", () => {
  expect(freeName("الرضا", data, [])).toBe("الرضا");
  expect(freeName(PRIDE[0], data, [{ name: `${PRIDE[0]} (2)` }])).toBe(`${PRIDE[0]} (3)`);
});
