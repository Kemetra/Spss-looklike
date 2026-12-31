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

  it("numbers the three rows of each name in a correlation table of SPSS", () => {
    const rows = axes.flatMap((a) => [[`${a}: Pearson Correlation`, ...numbers], ["Sig. (2-tailed)", ...numbers], ["N", ...axes.map(() => "400")]]);
    const made: ReportTable = onPaper({ title: "", headers: ["", ...axes], rows }, "en");
    expect(made.headers[12]).toBe("12");
    expect(made.rows.slice(0, 4).map((r) => r[0])).toEqual([`1. ${axes[0]}: Pearson Correlation`, "Sig. (2-tailed)", "N", `2. ${axes[1]}: Pearson Correlation`]);
    // The names stand beside their numbers already.
    expect(made.note).toBeUndefined();
  });

  it("means the longer of two names that begin alike", () => {
    const names = ["Trust", "Trust: staff", ...axes];
    const rows = names.map((n) => [`${n}: r`, ...names.map(() => "-0.123")]);
    expect(onPaper({ title: "", headers: ["", ...names], rows }, "en").rows.slice(0, 2).map((r) => r[0])).toEqual(["1. Trust: r", "2. Trust: staff: r"]);
  });

  it("turns a table of a few numbers about many questions, with every number beside its question", () => {
    const names = Array.from({ length: 50 }, (_, i) => `Question number ${i + 1}`);
    const table: ReportTable = { title: "Statistics", headers: ["", ...names], rows: [["N, valid", ...names.map((_, i) => `${300 + i}`)], ["Missing", ...names.map((_, i) => `${100 - i}`)]], numbers: [names.map((_, i) => 300 + i), names.map((_, i) => 100 - i)] };
    const made = onPaper(table, "en");
    expect(made.headers).toEqual(["", "N, valid", "Missing"]);
    expect(made.rows).toEqual(names.map((n, i) => [n, `${300 + i}`, `${100 - i}`]));
    expect(made.numbers).toEqual(names.map((_, i) => [300 + i, 100 - i]));
    expect(made.note).toBeUndefined();
    // What each number is goes with it, for the page that checks a thesis against it.
    const of = { id: "statistics", columns: names.map((_, i) => `q${i}`), rows: ["valid", "missing"], kinds: [names.map((_, i) => `v${i}`), names.map((_, i) => `m${i}`)] };
    expect(onPaper({ ...table, of }, "en").of).toEqual({ id: "statistics", columns: of.rows, rows: of.columns, kinds: names.map((_, i) => [`v${i}`, `m${i}`]) });
  });

  it("does not turn a table whose rows share a name or whose corner says what they are", () => {
    const row = (n: string) => [n, ...numbers];
    expect(onPaper({ title: "", headers: ["", ...axes], rows: [row("N"), row("N")] }, "en").rows).toHaveLength(2);
    expect(onPaper({ title: "", headers: ["Group", ...axes], rows: [row("a"), row("b")] }, "en").rows).toHaveLength(2);
  });

  it("keeps the names where even numbered columns need more than one page", () => {
    const names = Array.from({ length: 40 }, (_, i) => `Question number ${i + 1}`);
    const table = { title: "", headers: ["Group", ...names], rows: [["a", ...names.map(() => "-0.123")]] };
    expect(onPaper(table, "en")).toBe(table);
  });
});
