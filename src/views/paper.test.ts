import { describe, expect, it } from "vitest";
import type { ReportTable } from "../types/dataAnalysis";
import { onPaper } from "./paper";

const axes = ["القيادة التحويلية", "الثقافة التنظيمية", "الدعم التنظيمي المدرك", "التمكين الإداري", "العدالة التنظيمية", "جودة الحياة الوظيفية", "الرضا الوظيفي", "الالتزام التنظيمي", "سلوك المواطنة", "الأداء الوظيفي", "نية ترك العمل", "الاحتراق الوظيفي"];
const numbers = axes.map((_, i) => `-0.${100 + i}`);

describe("a wide table on a printed page", () => {
  it("numbers the columns of a square, and the rows with them", () => {
    const table: ReportTable = { title: "ف", headers: ["", ...axes], rows: axes.map((a) => [a, ...numbers]) };
    const made = onPaper(table, "ar");
    expect(made.headers).toEqual(["", ...axes.map((_, i) => `${i + 1}`)]);
    expect(made.rows.map((r) => r[0])).toEqual(axes.map((a, i) => `${i + 1}. ${a}`));
    expect(made.rows.map((r) => r.slice(1))).toEqual(table.rows.map((r) => r.slice(1)));
    expect(made.note).toBeUndefined();
  });

  it("says under the table what each number stands for, where the rows are other things", () => {
    const table: ReportTable = { title: "ف", headers: ["", ...axes], rows: [["فقرة 1", ...numbers]] };
    const ar = onPaper(table, "ar");
    expect(ar.rows).toEqual(table.rows);
    axes.forEach((a, i) => expect(ar.note).toContain(`${i + 1} = ${a}`));
    expect(onPaper({ ...table, note: "First." }, "en").note).toMatch(/^First\. Columns: 1 = /);
  });

  it("leaves a table alone where its columns have room or headings of two rows", () => {
    const few = { title: "", headers: ["", ...axes.slice(0, 5)], rows: [["أ", ...numbers.slice(0, 5)]] };
    const short = { title: "", headers: ["", ..."ABCDEFGHI"], rows: [["x", ...numbers.slice(0, 9)]] };
    expect(onPaper(few, "ar")).toBe(few);
    expect(onPaper(short, "en")).toBe(short);
    const two = { title: "", headers: ["", ...axes.slice(0, 5).flatMap((a) => [`${a} (العدد)`, `${a} %`])], rows: [["أ", ...numbers.slice(0, 10)]] };
    expect(onPaper(two, "ar")).toBe(two);
  });
});
