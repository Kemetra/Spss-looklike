import { describe, expect, it } from "vitest";
import { sharedHeadings } from "../components/ReportBody";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult, ReportTable, ResultTable, ThesisFile, ThesisTable } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { firstPick, resultOf, sourceOf } from "./joinedFit";
import { sourcesOfTable } from "./joinedReport";
import { NEW_CHAPTER, newLink } from "./chapter";
import { buildChapter } from "./chapterReport";
import type { AnalysisItem } from "./outputs";
import { blocksOnPaper } from "./paper";
import sample from "./testData/sampleResults.json";
import { checkThesis } from "./thesisCheck";
import { agrees, readNumbers, statistics, usesDecimalComma } from "./thesisNumbers";
import { itemsIn, NO_WORDS, sayIn, termsFor, withTerms, type ThesisWords } from "./thesisWords";

// Every name and number here is invented.
type Row = [key: string, names: string[], cells: (number | null)[]];
const table = (id: string, columns: string[], rows: Row[], subject: string | null = null): ResultTable => ({
  id,
  subject: subject === null ? null : { key: "V9", names: [subject] },
  columns: columns.map((key) => ({ key, names: [] })),
  rows: rows.map(([key, names, cells]) => ({ label: { key, names }, cells })),
});
let made = 0;
const saved = (patch: Partial<DataAnalysisResult>): AnalysisItem => ({
  id: `r${++made}`, title: null, addedAt: "", kind: "analysis", aiDraft: null, made: null,
  result: {
    analysis: "descriptives", method: "pearson", outcome: null, group: null, notes: [], completeRows: false, missingCodes: [],
    preparation: { codings: [], reversed: [], scores: [] }, rowsUsed: 120, rowsTotal: 120, fileName: "f.csv", sheet: null, fileSha256: "one",
    rVersion: "4", appVersion: "0", ranAt: "2026-01-01T00:00:00Z", tables: [], ...patch,
  },
});
const D = ["n", "mean", "sd"];
const describeAll = (patch: Partial<DataAnalysisResult> = {}, shift = 0) =>
  saved({
    tables: [table("descriptives", D, [["V1", ["الرضا عن المنصة"], [120, 3.4124 + shift, 0.7218]], ["V2", ["سهولة الاستخدام"], [120, 3.8761 + shift, 0.6643]], ["V3", ["التفاعل"], [120, 2.9517 + shift, 0.9032]]])],
    ...patch,
  });
const compare = (outcome: string, patch: Partial<DataAnalysisResult> = {}) =>
  saved({
    analysis: "compare_groups", outcome, group: "النوع",
    tables: [
      table("group_stats", [...D, "se"], [["V2=1", ["ذكر"], [48, 3.2145, 0.7011, 0.1012]], ["V2=2", ["أنثى"], [72, 3.5443, 0.7102, 0.0837]]]),
      table("t_test", ["t", "df", "p", "diff"], [["welch", [], [-2.5113, 101.33, 0.01361, -0.3298]], ["equal", [], [-2.5046, 118, 0.01363, -0.3298]]]),
      table("levene", ["f", "p"], [["levene", [], [0.31, 0.577]]]),
    ],
    ...patch,
  });
const relate = () =>
  saved({
    analysis: "correlation",
    tables: [table("correlation_pairs", ["r", "p", "n"], [["V1|V2", ["الرضا", "السهولة"], [0.4532, 0.0000012, 120]], ["V1|V3", ["الرضا", "التفاعل"], [0.3871, 0.00001, 120]], ["V2|V3", ["السهولة", "التفاعل"], [0.2915, 0.0012, 120]]])],
  });

const NONE: ReadonlySet<string> = new Set();
const word = (rows: string[][], title = "جدول (1)"): ThesisTable => ({
  index: 0, before: ["كلام سابق", title], after: null,
  rows: rows.map((r) => r.map((text, column) => ({ text, column, span: 1, merged: false }))),
});
const check = (t: ThesisTable, items: AnalysisItem[], stale = NONE) => {
  const thesis: ThesisFile = { fileName: "رسالة.docx", sha256: "s", tables: [t], paragraphs: [] };
  return checkThesis(thesis, items, stale)[0];
};
const kept = sample as unknown as Record<string, DataAnalysisResult>;
/** A table as the Word file has it once it is read again. */
const inWord = (t: ReportTable, index = 0): ThesisTable => {
  const heads = sharedHeadings(t.headers);
  const two = heads.some((h) => h.parts.length > 0);
  let column = 0;
  const top = heads.map(({ text, parts }) => ({ text, column: (column += Math.max(1, parts.length)) - Math.max(1, parts.length), span: Math.max(1, parts.length), merged: false }));
  const under = heads.flatMap(({ text, parts }) => (parts.length > 0 ? parts.map((p) => ({ text: p, merged: false })) : [{ text, merged: true }])).map((c, column) => ({ ...c, column, span: 1 }));
  // The file closes each comma between Arabic and English with marks of direction.
  return { index, before: [t.title], after: t.note?.replaceAll("، ", "\u200f،\u200f ") ?? null, rows: [top, ...(two ? [under] : []), ...t.rows.map((r) => r.map((text, column) => ({ text: text ?? "", column, span: 1, merged: false })))] };
};
/** The chapter that the app writes from these results, read again and checked beside them. */
function checkChapter(names: string[], locale: "ar" | "en", thesisWords = NO_WORDS) {
  const items = names.map((id): AnalysisItem => ({ ...saved({}), id, result: kept[id] }));
  const chapter = buildChapter({ ...NEW_CHAPTER, before: names.map(newLink) }, itemsIn(items, thesisWords, locale), DEFAULT_LOOK, locale);
  const page = withTerms(blocksOnPaper(chapter, locale), termsFor(thesisWords, locale, thesisWords.names.map((n) => sayIn(thesisWords, locale)(n.name))));
  const tables = page.blocks!.flatMap((b) => (b.type === "table" ? [b] : [])).map(inWord);
  return { items, tables, checked: checkThesis({ fileName: "a.docx", sha256: "s", tables, paragraphs: [] }, items, NONE, thesisWords) };
}
/** The states as a small picture of the table. */
const LETTERS = { match: "=", differs: "x", old: "o", unknown: "?" };
const picture = (t: ReturnType<typeof check>) => t.rows.map((r) => r.map((c) => c.numbers.map((n) => LETTERS[n.state]).join("") || ".").join(" "));

describe("numbers", () => {
  const one = (s: string) => readNumbers(s)?.map((n) => [n.bound, n.value, n.decimals]);
  it("reads Arabic and English numbers", () => {
    expect(one("٣٫٤١")).toEqual([[null, 3.41, 2]]);
    expect(one("‎.45**")).toEqual([[null, 0.45, 2]]);
    expect(one("−0.33")).toEqual([[null, -0.33, 2]]);
    expect(one("0.33-")).toEqual([[null, -0.33, 2]]);
    expect(one("1,234.5")).toEqual([[null, 1234.5, 1]]);
    expect(one("3.41 (0.72)")).toEqual([[null, 3.41, 2], [null, 0.72, 2]]);
    expect(one("3.41 ± 0.72")).toHaveLength(2);
    expect(one("< .001")).toEqual([["<", 0.001, 3]]);
    expect(one("0.001>")).toEqual([["<", 0.001, 3]]);
    expect(one("3.41^1")).toEqual([[null, 3.41, 2]]);
    expect(readNumbers("3,41", true)![0].value).toBe(3.41);
    expect(readNumbers("40%")![0].percent).toBe(true);
    expect(usesDecimalComma(["3,41"])).toBe(true);
    expect(usesDecimalComma(["1,234"])).toBe(false);
  });
  it("leaves words, ranges and dates alone", () => {
    for (const s of ["", "18-25", "1.80 – 2.60", "2024/2025", "النموذج 1", "2.1.3", "-", "12:30"]) expect(readNumbers(s), s).toBeNull();
  });
  it("accepts rounding and nothing more", () => {
    const at = (s: string, x: number) => agrees(readNumbers(s)![0], x);
    expect(at("3.41", 3.4124)).toBe(true);
    expect(at("3.42", 3.4124)).toBe(false);
    expect(at("3.45", 3.4449)).toBe(true); // shown as 3.445, then rounded by hand
    expect(at(".000", 0.0000012)).toBe(true);
    expect(at("< .001", 0.0000012)).toBe(true);
    expect(at("< .001", 0.0136)).toBe(false);
    expect(at("0.34", -0.34)).toBe(false);
    expect(at("-2.5", -2.45)).toBe(true);
  });
  it("knows the headings of theses", () => {
    const known: [string, string | null][] = [
      ["المتوسط الحسابي", "mean"], ["م", "mean"], ["ع", "sd"], ["الانحراف المعيارى", "sd"], ["Std. Deviation", "sd"], ["قيمة (ت)", "t"], ["Sig. (2-tailed)", "p"],
      ["مستوى الدلالة", "p"], ["متوسط المربعات", "ms"], ["R²", "r2"], ["R^2", "r2"], ["معامل التحديد المعدل", "adj_r2"], ["Std. Error of the Estimate", "see"], ["الخطأ المعياري", "se"],
      ["النسبة المئوية", "percent"], ["%", "percent"], ["التكرار", "n"], ["الوزن النسبي", "weight"], ["ألفا كرونباخ", "alpha"], ["Cronbach's Alpha if Item Deleted", "alpha_if_deleted"],
      ["درجات الحرية", "df"], ["β", "beta"], ["B", "b"], ["95% CI", "ci"], ["قيمة ت الجدولية", null], ["المحور", null], ["الفرق بين المتوسطين", "diff"], ["Adjusted R Square", "adj_r2"],
    ];
    for (const [heading, key] of known) expect(statistics(heading)?.[0] ?? null, heading).toBe(key);
  });
});

describe("a table of means", () => {
  const head = ["م", "المحور", "المتوسط", "الانحراف المعياري"];
  it("marks what matches and what differs, and says the saved number", () => {
    const t = check(word([head, ["1", "الرضا عن المنصة", "3.41", "0.72"], ["2", "سهولة الاستخدام", "3.78", "0.66"], ["3", "التفاعل", "2.95", "0.90"]]), [describeAll()]);
    expect(picture(t)).toEqual([". . . .", ". . = =", ". . x =", ". . = ="]);
    expect(t.rows[2][2].numbers[0]).toMatchObject({ saved: [3.8761], key: "mean" });
    expect(t.rows[2][2]).toMatchObject({ rowName: "سهولة الاستخدام", columnName: "المتوسط" });
    expect(t.counts).toEqual({ match: 5, differs: 1, old: 0, unknown: 0 });
  });
  it("finds a row whose numbers all changed, by its name", () => {
    const t = check(word([head, ["1", "الرضا عن المنصة", "3.41", "0.72"], ["2", "سهولة الاستخدام", "4.11", "0.51"], ["3", "التفاعل", "2.95", "0.90"]]), [describeAll()]);
    expect(picture(t)[2]).toBe(". . x x");
  });
  it("says so when the names fit and no number does", () => {
    const t = check(word([head, ["1", "الرضا عن المنصة", "4.41", "0.52"], ["2", "سهولة الاستخدام", "4.11", "0.51"], ["3", "التفاعل", "4.95", "0.60"]]), [describeAll()]);
    expect(t.allDiffer).toBe(true);
    expect(t.counts.differs).toBe(6);
  });
  it("does not accept the number of the next row", () => {
    const t = check(word([head, ["1", "الرضا عن المنصة", "3.88", "0.66"], ["2", "سهولة الاستخدام", "3.88", "0.66"], ["3", "التفاعل", "2.95", "0.90"]]), [describeAll()]);
    expect(picture(t)[1]).toBe(". . x x");
  });
  it("does not call the numbers of another study wrong", () => {
    const t = check(word([["الدراسة", "العينة", "المتوسط"], ["دراسة خيالية أولى", "120", "3.41"], ["دراسة خيالية ثانية", "300", "0.72"]]), [describeAll()]);
    expect(t.counts).toEqual({ match: 0, differs: 0, old: 0, unknown: 4 });
    expect(t.rows[1][2].numbers[0].hintItemId).not.toBeNull();
  });
  it("never compares a number under a heading it does not know", () => {
    const t = check(word([["المحور", "المتوسط", "الانحراف المعياري", "درجة القطع"], ["الرضا عن المنصة", "3.41", "0.72", "2.50"]]), [describeAll()]);
    expect(picture(t)[1]).toBe(". = = ?");
  });
  it("reads two numbers in one cell, and tables that stand on their side", () => {
    const both = check(word([["Scale", "M (SD)"], ["التفاعل", "2.95 (0.80)"]]), [describeAll()]);
    expect(picture(both)[1]).toBe(". =x");
    const side = check(word([["", "الرضا عن المنصة", "التفاعل"], ["المتوسط", "3.41", "2.95"], ["الانحراف المعياري", "0.72", "0.91"]]), [describeAll()]);
    expect(picture(side)).toEqual([". . .", ". = =", ". = x"]);
  });
});

describe("a comparison of groups", () => {
  const rows = (t: string, p: string) => [["النوع", "ن", "المتوسط", "الانحراف المعياري", "قيمة ت", "مستوى الدلالة"], ["ذكور", "48", "3.21", "0.70", t, p], ["إناث", "72", "3.54", "0.71", "", ""]];
  it("takes the test beside the means from the same result, whichever group comes first", () => {
    const items = [compare("القلق", { tables: [] }), compare("الرضا")];
    expect(picture(check(word(rows("2.50", "0.014"), "جدول الفروق في الرضا"), items))).toEqual([". . . . . .", ". = = = = =", ". = = = . ."]);
    expect(picture(check(word(rows("2.50", "0.041"), "جدول الفروق في الرضا"), items))[1]).toBe(". = = = = x");
    const wrong = check(word(rows("3.90", "0.014"), "جدول الفروق في الرضا"), items);
    expect(picture(wrong)[1]).toBe(". = = = x =");
    expect(wrong.rows[1][4].numbers[0].saved).toEqual([-2.5113]);
  });
  it("does not compare an outcome that was never saved with one that was", () => {
    const t = check(
      word([["المتغير", "النوع", "المتوسط", "الانحراف المعياري", "العدد"], ["الرضا", "ذكور", "3.21", "0.70", "48"], ["الرضا", "إناث", "3.54", "0.71", "72"], ["القلق", "ذكور", "2.11", "0.55", "48"], ["القلق", "إناث", "2.36", "0.61", "72"]], "جدول الفروق في الرضا والقلق"),
      [compare("الرضا")],
    );
    expect(picture(t)).toEqual([". . . . .", ". . = = =", ". . = = =", ". . ? ? ?", ". . ? ? ?"]);
  });
  it("reads groups side by side under two rows of headings", () => {
    const cell = (text: string, column: number, span = 1, merged = false) => ({ text, column, span, merged });
    const t: ThesisTable = {
      index: 0, before: ["جدول (4)"], after: null,
      rows: [
        [cell("المتغير", 0), cell("ذكور", 1, 2), cell("إناث", 3, 2), cell("ت", 5)],
        [cell("", 0, 1, true), cell("م", 1), cell("ع", 2), cell("م", 3), cell("ع", 4), cell("", 5, 1, true)],
        [cell("الرضا", 0), cell("3.21", 1), cell("0.70", 2), cell("3.45", 3), cell("0.71", 4), cell("2.50", 5)],
      ],
    };
    expect(picture(check(t, [compare("الرضا")]))[2]).toBe(". = = x = =");
  });
});

describe("correlations", () => {
  it("reads a matrix with names or with numbers for its columns", () => {
    const names = word([["المتغير", "الرضا", "السهولة", "التفاعل"], ["الرضا", "1", "", ""], ["السهولة", ".453**", "1", ""], ["التفاعل", ".387**", ".219**", "1"]], "مصفوفة الارتباط");
    expect(picture(check(names, [relate()])).slice(1)).toEqual([". . . .", ". = . .", ". = x ."]);
    const numbered = word([["Variable", "1", "2", "3"], ["1. الرضا", "1", "", ""], ["2. السهولة", ".453**", "1", ""], ["3. التفاعل", ".387**", ".292**", "1"]]);
    expect(picture(check(numbered, [relate()])).slice(1)).toEqual([". . . .", ". = . .", ". = = ."]);
  });
  it("reads the table that SPSS prints", () => {
    const t = word([["", "", "الرضا", "السهولة"], ["الرضا", "Pearson Correlation", "1", ".453**"], ["الرضا", "Sig. (2-tailed)", "", ".000"], ["الرضا", "N", "120", "120"]]);
    expect(picture(check(t, [relate()])).map((r) => r.split(" ")[3])).toEqual([".", "=", "=", "="]);
  });
});

describe("results that were run again", () => {
  const thesis = word([["المحور", "المتوسط", "الانحراف المعياري"], ["الرضا عن المنصة", "3.41", "0.72"], ["التفاعل", "2.95", "0.90"]]);
  const again = () => describeAll({ fileSha256: "two", ranAt: "2026-02-01T00:00:00Z" }, 0.1);
  it("calls a number old when the newer data gives another", () => {
    const t = check(thesis, [describeAll(), again()]);
    expect(picture(t)[1]).toBe(". o =");
    expect(t.rows[1][1].numbers[0].saved[0]).toBeCloseTo(3.5124);
  });
  it("calls it old when something under the result has changed and the analysis was not run again", () => {
    const one = describeAll();
    const t = check(thesis, [one], new Set([one.id]));
    expect(t.counts).toEqual({ match: 0, differs: 0, old: 4, unknown: 0 });
    expect(t.rows[1][1].numbers[0].saved).toEqual([]);
  });
  it("accepts either of two results of the same data", () => {
    expect(check(thesis, [describeAll(), describeAll({ ranAt: "2026-02-01T00:00:00Z" }, 0.1)]).counts.match).toBe(4);
  });
});

it("reads frequencies with several questions in one table", () => {
  const f = saved({
    tables: [
      table("frequencies", ["n", "percent", "valid_percent"], [["V2=1", ["ذكر"], [48, 40, 40]], ["V2=2", ["أنثى"], [72, 60, 60]], ["total", [], [120, 100, 100]]], "النوع"),
      table("frequencies", ["n", "percent", "valid_percent"], [["V4=1", ["18-25"], [81, 67.5, 67.5]], ["V4=2", ["26-35"], [39, 32.5, 32.5]], ["total", [], [120, 100, 100]]], "العمر"),
    ],
  });
  const t = check(word([["المتغير", "الفئة", "العدد", "النسبة %"], ["النوع", "ذكور", "48", "40.0%"], ["النوع", "إناث", "72", "60.0%"], ["العمر", "18-25", "81", "67.5%"], ["العمر", "26-35", "39", "23.5%"]]), [f]);
  expect(picture(t).slice(1)).toEqual([". . = =", ". . = =", ". . = =", ". . = x"]);
});

it("reads a question that is named beside its first answer only, as the sample is usually described", () => {
  const counts = (key: string, name: string, answers: [string, number, number][]) => table("frequencies", ["n", "valid_percent"], answers.map(([a, n, p], i) => [`${key}=${i}`, [a], [n, p]]), name);
  const f = saved({ tables: [counts("V2", "النوع", [["ذكر", 48, 40], ["أنثى", 72, 60]]), counts("V4", "المستوى", [["الأول", 40, 33.3333], ["الثاني", 40, 33.3333], ["الثالث", 40, 33.3333]])] });
  const t = check(word([["المتغير", "الإجابة", "التكرار", "النسبة %"], ["النوع", "ذكر", "48", "40.0"], ["", "أنثى", "72", "60.0"], ["المستوى", "الأول", "40", "33.3"], ["", "الثاني", "40", "33.3"], ["", "الثالث", "40", "35.5"]]), [f]);
  expect(picture(t).slice(1)).toEqual([". . = =", ". . = =", ". . = =", ". . = =", ". . = x"]);
});

describe("the tables that the app itself writes", () => {
  const groups = compare("الرضا", { tables: [table("group_stats", ["n", "mean", "sd", "ci_low", "ci_high"], [["V2=1", ["ذكر"], [48, 3.2145, 0.7011, 3.0109, 3.4181]], ["V2=2", ["أنثى"], [72, 3.5443, 0.7102, 3.3774, 3.7112]]])] });
  it.each([
    ["ar", ["", "العدد\nN", "المتوسط الحسابي", "الانحراف المعياري", "فترة الثقة 95%", "فترة الثقة 95%"], ["من", "إلى"]],
    ["en", ["", "N", "Mean", "Std. Deviation", "95% CI", "95% CI"], ["Lower", "Upper"]],
  ])("have the size of a group and both ends of its interval compared, in %s", (_, head, ends) => {
    const t = check(word([head, ["", "", "", "", ...ends], ["ذكر", "48", "3.215", "0.701", "3.011", "3.418"], ["أنثى", "70", "3.544", "0.710", "3.377", "3.811"]], "جدول (4-9): وصف المجموعات: الرضا حسب النوع"), [groups]);
    expect(picture(t).slice(2)).toEqual([". = = = = =", ". x = = = x"]);
  });
  it("have the answers over their numbers and shares read as headings", () => {
    const counts = saved({ analysis: "item_table", tables: [{ ...table("item_counts", ["count|V3=1", "percent|V3=1", "count|V3=2", "percent|V3=2"], [["V3", ["أثق في زملائي"], [18, 15, 102, 85]], ["V4", ["أصدّق ما يقال"], [33, 27.5, 87, 72.5]]]), columns: ["1", "1", "2", "2"].map((name, i) => ({ key: `${i % 2 ? "percent" : "count"}|V3=${name}`, names: [name] })) }] });
    const t = check(word([["", "1", "1", "2", "2"], ["", "العدد", "%", "العدد", "%"], ["أثق في زملائي", "18", "15.0", "102", "85.0"], ["أصدّق ما يقال", "33", "27.5", "87", "71.5"]]), [counts]);
    expect(picture(t)).toEqual([". . . . .", ". . . . .", ". = = = =", ". = = = x"]);
  });
  it.each(["ar", "en"] as const)("are never called different from their own results, in %s", (locale) => {
    const results = sample as unknown as Record<string, DataAnalysisResult>;
    const items = ["descriptives", "shape", "three_levels", "correlation", "regression", "welch", "reliability"].map((name) => ({ ...saved({}), id: name, result: results[name] }));
    const tables = items.flatMap((i) => buildReport(i.result, locale).tables).map((t, index) => inWord({ ...t, title: `${locale === "ar" ? "جدول" : "Table"} (${index + 1}): ${t.title}` }, index));
    const checked = checkThesis({ fileName: "a.docx", sha256: "s", tables, paragraphs: [] }, items, NONE);
    const count = (state: "match" | "differs" | "unknown") => checked.reduce((n, t) => n + t.counts[state], 0);
    expect(checked.filter((t) => t.counts.differs > 0).map((t) => t.title)).toEqual([]);
    expect(count("match")).toBeGreaterThan(300);
    expect(count("unknown")).toBe(0);
  });
  // Half of these numbers were once said to have no source, because only some headings were known.
  it.each(["ar", "en"] as const)("have a source for every number of a chapter, whatever the analysis, in %s", { timeout: 60_000 }, (locale) => {
    const all = Object.keys(kept).flatMap((name) => {
      const { checked } = checkChapter([name], locale);
      return checked.filter((t) => t.counts.unknown + t.counts.differs + t.counts.old > 0).map((t) => `${name}: ${t.title}`);
    });
    expect(all).toEqual([]);
  });
  it("tell a wrong number at its place, also where the headings are numbers with a key under the table", () => {
    const { tables, items } = checkChapter(["shape", "whole_factor"], "ar");
    for (const [title, from, to, column] of [["الالتواء والتفرطح", /^-?\d\.\d{3}$/, "0.777", "الالتواء"], ["اختبارات التوزيع الطبيعي", /^0\.\d{3}$/, "0.555", "كولموجوروف"], ["كل متغير مستقل ككل", /^\d+\.\d{3}$/, "7.654", "قيمة ف"]] as const) {
      const table = structuredClone(tables.find((t) => t.before[0].includes(title))!);
      expect(table, title).toBeDefined();
      const cell = table.rows.flat().find((c) => c.column > 0 && from.test(c.text))!;
      cell.text = to;
      const t = check(table, items);
      expect({ ...t.counts, match: t.counts.match > 0 }, title).toEqual({ match: true, differs: 1, old: 0, unknown: 0 });
      const wrong = t.rows.flat().find((c) => c.numbers[0]?.state === "differs")!;
      expect(wrong.text).toBe(to);
      expect(wrong.columnName).toContain(column);
    }
  });
  it.each(["ar", "en"] as const)("have a source also in a table that was put together from several results, in %s", (locale) => {
    const second = JSON.parse(JSON.stringify(kept.welch).replaceAll("Mean satisfaction", "Mean ease"), (key, v) => (key === "cells" ? (v as unknown[]).map((x) => (typeof x === "number" && !Number.isInteger(x) ? x + 0.0567 : x)) : v)) as DataAnalysisResult;
    for (const parts of [[kept.welch, second], [kept.regression, { ...kept.robust, robust: false }], [kept.sem, kept.sem_left_out]]) {
      const items = parts.map((result, i): AnalysisItem => ({ ...saved({}), id: `r${i}`, result }));
      const sources = items.map(sourceOf);
      const picked = firstPick(sourcesOfTable({ sources, digits: null }, "en", buildReport));
      const joined: AnalysisItem = { ...saved({}), id: "joined", result: resultOf({ sources, picked, digits: null, title: "", note: "" }) };
      const table = inWord(buildReport(joined.result, locale).tables[0]);
      const { counts } = check(table, [...items, joined]);
      expect({ ...counts, match: counts.match > 5 }).toEqual({ match: true, differs: 0, old: 0, unknown: 0 });
      const wrong = structuredClone(table);
      const cell = wrong.rows.slice(1).flat().find((c) => /^\D*\d\.\d{3}\D*$/.test(c.text))!;
      cell.text = "7.777";
      expect(check(wrong, [...items, joined]).counts).toMatchObject({ match: counts.match - 1, differs: 1 });
    }
  });
  it("are not taken for those of another study with the same rows and columns", () => {
    const { tables } = checkChapter(["shape"], "en");
    const table = structuredClone(tables.find((t) => t.before[0].includes("Skewness"))!);
    table.before = ["Table 9: The second study"];
    for (const c of table.rows.slice(1).flat()) if (/^-?\d\.\d{3}$/.test(c.text)) c.text = (Number(c.text) + 0.313).toFixed(3);
    const counts = check(table, [{ ...saved({}), id: "shape", result: kept.shape }]).counts;
    expect([counts.match, counts.differs]).toEqual([0, 0]);
  });
  it("are old when the data changed, with the new number beside the old one", () => {
    const { tables } = checkChapter(["shape"], "en");
    const table = tables.find((t) => t.before[0].includes("Skewness"))!;
    const later = structuredClone(kept.shape);
    const row = later.tables.find((t) => t.id === "shape")!.rows[0].cells;
    row[0] = 0.4321;
    const item: AnalysisItem = { ...saved({}), id: "shape", result: { ...later, ranAt: "2030-01-01T00:00:00Z" }, earlier: [{ result: kept.shape, made: null, aiDraft: null, replacedAt: "2030-01-01T00:00:00Z" }] };
    const old = check(table, [item]).rows.flat().flatMap((c) => c.numbers).filter((n) => n.state === "old");
    expect(old.map((n) => [n.saved, n.change?.text])).toEqual([[[0.4321], "0.432"]]);
  });
  it("are found under the names and words that the person chose for the files", () => {
    const names: ThesisWords = { ...NO_WORDS, names: [{ name: "Mean satisfaction", ar: "الرضا عن الخدمة", en: "Contentment" }], terms: [{ from: "Mean", to: "Average" }] };
    const { checked } = checkChapter(["welch", "regression"], "en", names);
    expect(checked.some((t) => t.rows.flat().some((c) => c.text === "Average"))).toBe(true);
    expect(checked.flatMap((t) => (t.counts.unknown + t.counts.differs > 0 ? [t.title] : []))).toEqual([]);
  });
  it("have a name of their own for what is left without an item", () => {
    for (const [heading, key] of [["متوسط المجموع عند حذف الفقرة", "scale_mean"], ["Scale Variance if Item Deleted", "scale_var"], ["ألفا عند حذف الفقرة", "alpha_if_deleted"], ["النسبة التراكمية %", "cum_percent"], ["درجات الحرية 1\ndf1", "df1"], ["إحصائي ليفين", "f"]]) expect(statistics(heading)?.[0], heading).toBe(key);
  });
});

it("stays quick with a long thesis and many results", () => {
  const items = Array.from({ length: 60 }, (_, i) => describeAll({}, i / 100));
  const rows = Array.from({ length: 25 }, (_, i) => [`فقرة رقم ${i} من الاستبيان الخيالي`, String(1 + (i % 4) + 0.37), "0.81"]);
  const thesis = { fileName: "x.docx", sha256: "s", paragraphs: [], tables: Array.from({ length: 80 }, () => word([["الفقرة", "المتوسط", "الانحراف المعياري"], ...rows])) };
  const before = performance.now();
  checkThesis(thesis, items, NONE);
  expect(performance.now() - before).toBeLessThan(4000);
});

it("works on an empty list", () => {
  expect(check(word([["المحور", "المتوسط"], ["الرضا", "3.41"]]), []).counts.unknown).toBe(1);
});

describe("numbers that only look like saved ones are not called different", () => {
  const model = saved({
    analysis: "regression", outcome: "الرضا",
    tables: [table("coefficients", ["b", "se", "beta", "t", "p"], [["V2", ["السهولة"], [0.3916, 0.0817, 0.3781, 4.7931, 4.8e-6]], ["V3", ["التفاعل"], [0.2203, 0.0633, 0.2743, 3.4803, 0.0007]]])],
  });
  const none = (t: ThesisTable, items: AnalysisItem[]) => expect(check(t, items).counts.differs).toBe(0);
  it("another kind of mean", () =>
    none(word([["المقياس", "Mean absolute", "Median absolute"], ["الرضا عن المنصة", "0.83", "0.67"], ["التفاعل", "0.84", "0.66"]]), [describeAll()]));
  it("errors of another method", () =>
    none(word([["المتغير", "B", "HC3 SE", "p"], ["السهولة", ".392", ".091", ".0021"], ["التفاعل", ".220", ".071", ".0090"]], "انحدار الرضا"), [model]));
  it("robust errors are compared with a robust result only", () => {
    const robust: AnalysisItem = { ...model, id: "robust", result: { ...model.result, robust: true } };
    const t = (heading: string, p: string) => check(word([["المتغير", "B", heading, "p"], ["السهولة", ".392", ".082", p], ["التفاعل", ".220", ".063", ".001"]], "انحدار الرضا"), [robust]);
    expect(t("HC3 SE", ".000").counts.match).toBe(6);
    expect(t("HC3 SE", ".041").counts.differs).toBe(1);
    expect(t("SE", ".041").counts.differs).toBe(0);
  });
  it("errors by place are not compared with the errors of the model beside them", () => {
    const columns = ["b", "se", "p", "ci_low", "ci_high"];
    const both = (robust: boolean) =>
      saved({
        analysis: "nested", outcome: "الرضا", robust,
        tables: [
          table("nested_coefficients", columns, [["V2", ["السهولة"], [0.3916, 0.0817, 0.0021, 0.2301, 0.5531]], ["V3", ["التفاعل"], [0.2203, 0.0633, 0.0174, 0.0953, 0.3453]]]),
          ...(robust ? [table("nested_by_place", columns, [["V2", ["السهولة"], [0.3916, 0.1244, 0.0312, 0.1414, 0.6418]], ["V3", ["التفاعل"], [0.2203, 0.0951, 0.0826, 0.0302, 0.4104]]])] : []),
        ],
      });
    const t = (heading: string, [one, two]: [string, string], item = both(true)) => picture(check(word([["المتغير", "B", heading], ["السهولة", ".392", one], ["التفاعل", ".220", two]], "الأماكن والرضا"), [item])).slice(1);
    // Its own errors, under each of the two headings.
    expect(t("CR2 SE", [".1244", ".0951"])).toEqual([". = =", ". = ="]);
    expect(t("CR2 p", [".0312", ".0826"])).toEqual([". = =", ". = ="]);
    expect(t("SE", [".0817", ".0633"])).toEqual([". = =", ". = ="]);
    // The errors of the model under a heading that promises the others are not found, and not called wrong either.
    expect(t("CR2 SE", [".0817", ".0633"])).toEqual([". ? ?", ". ? ?"]);
    expect(t("CR2 p", [".0021", ".0174"])).toEqual([". ? ?", ". ? ?"]);
    // Both beside each other: the plain headings are those of the model, and each has its own numbers.
    const beside = (se: string, p: string) =>
      picture(check(word([["المتغير", "B", "SE", "p", "CR2 SE", "CR2 p"], ["السهولة", ".3916", ".0817", ".0021", se, p], ["التفاعل", ".2203", ".0633", ".0174", ".0951", ".0826"]], "الأماكن والرضا"), [both(true)])).slice(1);
    expect(beside(".1244", ".0312")).toEqual([". = = = = =", ". = = = = ="]);
    expect(beside(".0817", ".0021")[0]).toBe(". = = = ? ?");
    // Also where a row has none by place.
    expect(beside("-", "-")).toEqual([". = = = . .", ". = = = = ="]);
    const two = (heading: string, cell: string, other: string, its: string) => picture(check(word([["المتغير", ...heading.split("|"), other], ["السهولة", ...cell.split("|"), its]], "الأماكن والرضا"), [both(true)]))[1];
    expect(two("B (SE)", ".3916 (.0817)", "CR2 SE", ".1244")).toBe(". == =");
    expect(two("B|95% CI", ".3916|[.2301, .5531]", "95% CI CR2", "[.1414, .6418]")).toBe(". = == ==");
    expect(two("B|95% CI", ".3916|[.2301, .5531]", "95% CI CR2", "[.2301, .5531]")).toBe(". = == ??");
    // A plain p beside the errors by place alone has to be theirs.
    const alone = (p: string) => picture(check(word([["المتغير", "B", "CR2 SE", "p"], ["السهولة", ".3916", ".1244", p]], "الأماكن والرضا"), [both(true)]))[1];
    expect([alone(".0312"), alone(".0021")]).toEqual([". = = =", ". = = ?"]);
  });
  it("ordinary and robust errors beside each other come from two results", () => {
    const robust = structuredClone(model);
    Object.assign(robust, { id: "robust" });
    robust.result.robust = true;
    robust.result.tables[0].rows.forEach((r) => (r.cells = r.cells.map((c, i) => (i === 1 ? c! + 0.0111 : c))));
    const t = check(word([["المتغير", "B", "OLS SE", "HC3 SE"], ["السهولة", ".3916", ".0817", ".0928"], ["التفاعل", ".2203", ".0633", ".0999"]], "انحدار الرضا"), [model, robust]);
    expect(picture(t).slice(1)).toEqual([". = = =", ". = = ?"]);
  });
  it("a model of another outcome", () =>
    none(word([["المتغير التابع", "المتغير", "B", "بيتا"], ["سهولة الاستخدام", "السهولة", ".392", ".101"], ["سهولة الاستخدام", "التفاعل", ".111", ".102"]], "انحدار الرضا وغيره"), [model, describeAll()]));
  it("differences between two variables that also have a correlation", () =>
    none(word([["المقارنة", "الفرق", "p"], ["الرضا - السهولة", "-0.048", "0.629"], ["الرضا - التفاعل", "-0.024", "0.797"]]), [relate()]));
  it("very small p-values are read and compared", () => {
    const t = (p: string) => check(word([["المتغير", "B", "بيتا", "p"], ["السهولة", ".392", ".378", p]], "انحدار الرضا"), [model]);
    expect(t("4.80e-06").counts.match).toBe(3);
    expect(t("4.8 × 10^-6").counts.match).toBe(3);
    expect(t("9.10e-06").counts.differs).toBe(0); // both are "< .001"
    expect(t("9.10e-03").counts.differs).toBe(1);
  });
});

describe("one wrong number in a correct thesis", () => {
  const model = saved({
    analysis: "regression", outcome: "الرضا",
    tables: [
      table("model", ["r", "r2", "adj_r2", "see", "n"], [["model", [], [0.5431, 0.295, 0.2829, 0.6112, 120]]]),
      table("anova", ["ss", "df", "ms", "f", "p"], [["regression", [], [18.2911, 2, 9.1456, 24.4811, 2e-9]], ["residual", [], [43.7088, 117, 0.3736, null, null]], ["total", [], [61.9999, 119, null, null, null]]]),
      table("coefficients", ["b", "se", "beta", "t", "p", "vif"], [["constant", [], [1.2214, 0.3127, null, 3.906, 0.00016, null]], ["V2", ["السهولة"], [0.3916, 0.0817, 0.3781, 4.7931, 0.0000048, 1.093]], ["V3", ["التفاعل"], [0.2203, 0.0633, 0.2743, 3.4803, 0.0007, 1.093]]]),
    ],
  });
  const items = [describeAll(), compare("الرضا"), relate(), model];
  const correct: [string, ThesisTable][] = [
    ["means", word([["م", "المحور", "المتوسط", "الانحراف المعياري"], ["1", "الرضا عن المنصة", "3.41", "0.72"], ["2", "سهولة الاستخدام", "3.88", "0.66"], ["3", "التفاعل", "2.95", "0.90"]])],
    ["groups", word([["النوع", "ن", "المتوسط", "الانحراف المعياري", "ت", "الدلالة"], ["ذكور", "48", "3.21", "0.70", "2.50", "0.014"], ["إناث", "72", "3.54", "0.71", "", ""]], "الفروق في الرضا")],
    ["matrix", word([["المتغير", "الرضا", "السهولة", "التفاعل"], ["الرضا", "1", "", ""], ["السهولة", ".453**", "1", ""], ["التفاعل", ".387**", ".292**", "1"]], "مصفوفة الارتباط")],
    ["anova", word([["المصدر", "مجموع المربعات", "درجات الحرية", "متوسط المربعات", "ف", "الدلالة"], ["الانحدار", "18.291", "2", "9.146", "24.481", ".000"], ["البواقي", "43.709", "117", ".374", "", ""], ["المجموع", "62.000", "119", "", "", ""]], "تباين انحدار الرضا")],
    ["coefficients", word([["المتغير", "B", "الخطأ المعياري", "بيتا", "ت", "الدلالة"], ["الثابت", "1.221", ".313", "", "3.906", ".000"], ["السهولة", ".392", ".082", ".378", "4.793", ".000"], ["التفاعل", ".220", ".063", ".274", "3.480", ".001"]], "معاملات انحدار الرضا")],
  ];
  it.each(correct)("is found in a table of %s, and no other number is blamed", (_, t) => {
    const clean = check(t, items);
    expect(clean.counts).toMatchObject({ differs: 0, old: 0, unknown: 0 });
    const missed: string[] = [];
    clean.rows.forEach((row, r) =>
      row.forEach((cell, c) => {
        if (cell.numbers.length === 0) return;
        const [number] = readNumbers(cell.text)!;
        const wrong = structuredClone(t);
        wrong.rows[r][c].text = (number.value + (number.decimals === 0 ? 7 : 0.23)).toFixed(number.decimals);
        const result = check(wrong, items);
        expect(result.counts.differs + result.counts.unknown, cell.text).toBe(1);
        if (result.rows[r][c].numbers[0].state !== "differs") missed.push(cell.text);
      }),
    );
    expect(missed).toEqual([]);
  });
});

describe("results added after these rules were written", () => {
  const ranks = saved({
    analysis: "compare_groups", outcome: "الرضا", group: "النوع",
    tables: [
      table("group_ranks", ["n", "mean_rank"], [["V2=1", ["ذكر"], [20, 14.25]], ["V2=2", ["أنثى"], [22, 28.1]]]),
      table("mann_whitney", ["u", "z", "p", "p_exact"], [["mann_whitney", [], [75, -3.6512, 0.0261, 0.0214]]]),
    ],
  });
  it("accepts the exact or the usual p-value of a rank test, and calls no other one wrong", () => {
    const p = (text: string) => picture(check(word([["المتغير", "Sig."], ["الرضا", text]], "جدول: الرضا حسب النوع"), [ranks]))[1];
    expect(p("0.0214")).not.toContain("x");
    expect(p("0.0333")).toBe(". ?");
  });

  it("never calls a number wrong because of a check for common-method bias", () => {
    const bias = saved(sample.method_bias as unknown as DataAnalysisResult);
    const overlap = word([["Predictor", "VIF"], ["Ease", "1.45"], ["Interaction", "1.09"], ["Satisfaction", "1.29"]], "Table 1: VIF of the predictors");
    const pairs = word([["Variables", "r", "p"], ["Ease and Interaction", "0.31", "0.001"], ["Ease and Satisfaction", "0.47", "<0.001"], ["Interaction and Satisfaction", "0.22", "0.015"]], "Table 2: Pearson correlation between the axes");
    for (const t of [overlap, pairs]) expect(JSON.stringify(check(t, [bias]))).not.toContain('"state":"differs"');
    // Under the title that the app gives it, a changed number is still found.
    const own = buildReport(bias.result, "en").tables.find((t) => t.rows[0].includes("1.328") && t.rows[0][0] === "Ease")!;
    const copied = word([own.headers, ...own.rows.map((r) => r.map((c) => (c === "1.328" ? "1.828" : c)))], own.title);
    expect(JSON.stringify(check(copied, [bias]))).toContain('"state":"differs"');
  });
});

describe("an interval that the page leaves out", () => {
  /** The ends of the interval of the same mark, for one rater and for the average, as R saved them and as the thesis prints them. */
  const states = (id: "raters_amounts" | "steady_twice", low: number, from: number, to: number, today?: AnalysisItem["result"]) => {
    const result = structuredClone(kept[id]);
    const printed = buildReport(result, "en").tables.find((t) => ["icc", "twice_icc"].includes(t.of?.id ?? ""))!;
    const icc = result.tables.find((t) => ["icc", "twice_icc"].includes(t.id))!;
    const at = (key: string) => icc.columns.findIndex((c) => c.key === key);
    [icc.rows[0].cells[at("ci_low")], icc.rows[1].cells[at("ci_low")], icc.rows[1].cells[at("ci_high")]] = [low, from, to];
    const rows = [printed.headers, ...printed.rows].map((r) => [...r]);
    [rows[1][2], rows[2][2], rows[2][3]] = [low, from, to].map((v) => v.toFixed(3));
    const now = today && { ...structuredClone(today), ranAt: "2030-01-01T00:00:00Z" };
    const item: AnalysisItem = now ? { ...saved({}), result: now, earlier: [{ result, made: null, aiDraft: null, replacedAt: "2030-01-01T00:00:00Z" }] } : { ...saved({}), result };
    if (now) for (const row of now.tables.find((t) => t.id === icc.id)!.rows) row.cells[at("ci_low")]! += 0.0137;
    return checkThesis({ fileName: "a.docx", sha256: "s", tables: [word(rows, printed.title)], paragraphs: [] }, [item], NONE)[0].rows.slice(1).map((r) => r.slice(2, 4).flatMap((c) => c.numbers.map((n) => n.state)));
  };

  it.each(["raters_amounts", "steady_twice"] as const)("is not confirmed by the saved numbers of %s", (id) => {
    const [one, average, ...order] = states(id, -1.0921, 23.7612, 0.9078);
    expect([...one, ...average]).toEqual(Array(4).fill("unknown"));
    expect(order.flat()).toEqual(Array(4).fill("match"));
    // A sound one is confirmed as before.
    expect(states(id, -0.1213, -0.4312, 0.9078).flat()).toEqual(Array(8).fill("match"));
  });

  it.each(["raters_amounts", "steady_twice"] as const)("is old, not wrong, when %s was run again", (id) => {
    const [one, average] = states(id, -1.0921, 23.7612, 0.9078, kept[id]);
    expect([one[0], average[0]]).toEqual(["old", "old"]);
    // Neither is it confirmed when the interval of today cannot be right either.
    const turned = structuredClone(kept[id]);
    const icc = turned.tables.find((t) => ["icc", "twice_icc"].includes(t.id))!;
    icc.rows[1].cells[icc.columns.findIndex((c) => c.key === "ci_low")] = 23.7475;
    expect(states(id, -1.0921, 23.7612, 0.9078, turned)[1]).not.toContain("match");
  });

  it("is old too when a newer file under the same name has one that is left out", () => {
    const before = structuredClone(kept.raters_amounts);
    const today = { ...structuredClone(before), ranAt: "2030-01-01T00:00:00Z", fileSha256: "another" };
    const icc = today.tables.find((t) => t.id === "icc")!;
    const at = (key: string) => icc.columns.findIndex((c) => c.key === key);
    [icc.rows[0].cells[at("ci_low")], icc.rows[1].cells[at("ci_low")]] = [-1.0921, 23.7612];
    const printed = buildReport(before, "en").tables.find((t) => t.of?.id === "icc")!;
    const items: AnalysisItem[] = [{ ...saved({}), id: "before", result: before }, { ...saved({}), id: "today", result: today }];
    const rows = checkThesis({ fileName: "a.docx", sha256: "s", tables: [word([printed.headers, ...printed.rows], printed.title)], paragraphs: [] }, items, NONE)[0].rows.slice(1, 3);
    expect(rows.map((r) => r.slice(2, 4).flatMap((c) => c.numbers.map((n) => n.state)))).toEqual(Array(2).fill(["old", "old"]));
  });
});
