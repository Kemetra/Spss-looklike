import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, ResultTable, ThesisFile } from "../types/dataAnalysis";
import type { AnalysisItem, EarlierResult } from "./outputs";
import { checkThesis } from "./thesisCheck";
import { readNumbers } from "./thesisNumbers";
import { changesOf, mentionsOf, rewrite } from "./thesisUpdate";

const NONE: ReadonlySet<string> = new Set();

// Every name and number here is invented.
type Row = [key: string, names: string[], cells: (number | null)[]];
const table = (id: string, columns: string[], rows: Row[]): ResultTable => ({
  id, subject: null, columns: columns.map((key) => ({ key, names: [] })), rows: rows.map(([key, names, cells]) => ({ label: { key, names }, cells })),
});
const result = (patch: Partial<DataAnalysisResult>): DataAnalysisResult => ({
  analysis: "descriptives", method: "pearson", outcome: null, group: null, notes: [], completeRows: false, missingCodes: [],
  preparation: { codings: [], reversed: [], scores: [] }, rowsUsed: 120, rowsTotal: 120, fileName: "f.csv", sheet: null, fileSha256: "one",
  rVersion: "4", appVersion: "0", ranAt: "2026-01-01T00:00:00Z", tables: [], ...patch,
});
/** An entry that was repeated: `versions` from the oldest to the one of today. */
const entry = (id: string, versions: DataAnalysisResult[], names?: Record<string, string>): AnalysisItem => ({
  id, title: null, addedAt: "", kind: "analysis", aiDraft: null, made: null, result: versions.at(-1)!,
  ...(versions.length > 1 && { earlier: versions.slice(0, -1).map((r): EarlierResult => ({ result: r, made: null, aiDraft: null, replacedAt: "2026-02-01", names })) }),
});
const thesis = (cells: string[][], paragraphs: string[] = []): ThesisFile => ({
  fileName: "رسالة.docx", sha256: "s", paragraphs: paragraphs.map((text) => ({ text })),
  tables: [{ index: 3, before: ["جدول (1)"], after: null, rows: cells.map((r) => r.map((text, column) => ({ text, column, span: 1, merged: false }))) }],
});
/** The table as it would stand in the copy, and "-" for a number that needs a hand. */
const updated = (file: ThesisFile, items: AnalysisItem[]) => {
  const checked = checkThesis(file, items, NONE);
  const all = [...changesOf(file, checked).values()].map((c) => c.edit);
  return file.tables[0].rows.map((row, r) =>
    row.map(({ text }, c) => {
      const here = all.filter((e) => e.place.kind === "cell" && e.place.row === r && e.place.cell === c).sort((a, b) => b.start - a.start);
      const needsHand = checked[0].rows[r][c].numbers.some((n) => (n.state === "old" || n.state === "differs") && !n.change);
      return (needsHand ? "!" : "") + here.reduce((t, e) => t.slice(0, e.start) + e.new + t.slice(e.end), text).replace(/\u200e/g, "");
    }),
  );
};

describe("a number in the writing of the thesis", () => {
  const write = (cell: string, value: number, key = "mean", comma = false) => {
    const n = readNumbers(cell, comma)![0];
    const [a, b] = n.span!;
    const text = rewrite(cell.slice(a, b), n.decimals, value, key);
    return text === null ? null : (cell.slice(0, a) + text + cell.slice(b)).replace(/\u200e/g, "");
  };
  it("keeps decimals, digits, separators, signs and what stands around it", () => {
    expect(write("3.41", 3.5249)).toBe("3.52");
    expect(write("3.4", 3.96)).toBe("4.0");
    expect(write("٣٫٤١", 3.5249)).toBe("٣٫٥٢");
    expect(write("۳٫۴۱", 3.5249)).toBe("۳٫۵۲");
    expect(write("3,41", 3.5249, "mean", true)).toBe("3,52");
    expect(write(".45**", 0.5)).toBe(".50**");
    expect(write("0.45", 1.2)).toBe("1.20");
    expect(write(".45", 1.2)).toBe("1.20");
    expect(write("(0.72)", 0.8)).toBe("(0.80)");
    expect(write("40.5%", 41.26, "percent")).toBe("41.3%");
    expect(write("1,234.5", 2345.67)).toBe("2,345.7");
    expect(write("1,234", 999, "n")).toBe("999");
    expect(write("120", 131, "n")).toBe("131");
    expect(write(" 3.41 ", 3.5249)).toBe(" 3.52 ");
    // Halves go away from zero, as on the page.
    expect(write("3.41", 3.425)).toBe("3.43");
  });
  it("writes a sign where the thesis has it", () => {
    expect(write("-0.45", -0.51, "t")).toBe("-0.51");
    expect(write("−0.45", -0.51, "t")).toBe("−0.51");
    expect(write("0.45-", -0.51, "t")).toBe("0.51-");
    expect(write("-0.45", 0.51, "t")).toBe("0.51");
    expect(write("0.45", -0.51, "t")).toBe("-0.51");
    expect(write("+0.45", 0.51, "t")).toBe("+0.51");
    expect(write("-0.45", -0.001, "t")).toBe("0.00");
    expect(rewrite("0.45", 2, -0.51, "t")).toBe("\u200e-0.51\u200e");
  });
  it("never rounds a p-value to nothing, to one, or down to .05", () => {
    expect(write(".012", 0.00001, "p")).toBe("< .001");
    expect(write("0.012", 0.00001, "p")).toBe("< 0.001");
    expect(write("٠٫٠١٢", 0.00001, "p")).toBe("< ٠٫٠٠١");
    expect(write("< .001", 0.0123, "p")).toBe(".012");
    expect(write(".001>", 0.0123, "p")).toBe(".012");
    expect(write("0.01", 0.0021, "p")).toBe("< 0.01");
    expect(write("0.03", 0.052, "p")).toBe("0.052");
    expect(write(".030", 0.0502, "p")).toBe(".0502");
    expect(write(".030", 0.05000001, "p")).toBeNull();
    expect(write(".030", 0.99999, "p")).toBe("> .999");
    expect(write("0.03", 0.049, "p")).toBe("0.05");
  });
  it("offers nothing for a number of another kind", () => {
    expect(readNumbers("1.2e-5")![0].span).toBeNull();
  });
});

describe("the living thesis", () => {
  const D = ["n", "mean", "sd"];
  const means = (shift: number, patch: Partial<DataAnalysisResult> = {}, names = ["الرضا", "السهولة"]) =>
    result({ tables: [table("descriptives", D, [["V1", [names[0]], [120 + shift * 10, 3.4124 + shift, 0.7218 + shift / 7]], ["V2", [names[1]], [120, 3.8761, 0.6643]]])], ...patch });
  const newer = { fileSha256: "two", ranAt: "2026-02-01T00:00:00Z" };
  const page = [["المحور", "ن", "المتوسط", "الانحراف المعياري"], ["الرضا", "120", "3.41", "0.72"], ["السهولة", "120", "3.88", "0.66"]];

  it("knows an old number from the result that was replaced, and leaves what stayed the same", () => {
    const file = thesis(page);
    const items = [entry("a", [means(0), means(0.4, newer)])];
    expect(checkThesis(file, items, NONE)[0].counts).toEqual({ match: 3, differs: 0, old: 3, unknown: 0 });
    expect(updated(file, items)).toEqual([page[0], ["الرضا", "124", "3.81", "0.78"], page[2]]);
    const [first] = changesOf(file, checkThesis(file, items, NONE)).values();
    // The place counts the tables of the file, not those that are shown.
    expect(first).toMatchObject({ sure: true, edit: { place: { kind: "cell", table: 3, row: 1, cell: 1 }, start: 0, end: 3, old: "120", new: "124" } });
    // The copy agrees with the results of today.
    expect(checkThesis(thesis(updated(file, items)), items, NONE)[0].counts).toEqual({ match: 6, differs: 0, old: 0, unknown: 0 });
  });
  it("goes to today's result from any version in between, also when a column was renamed", () => {
    const items = [entry("a", [means(0), means(0.2, newer), means(0.4, { ...newer, fileSha256: "three" })])];
    expect(updated(thesis(page), items)[1]).toEqual(["الرضا", "124", "3.81", "0.78"]);
    const renamed = [entry("a", [means(0), means(0.4, newer, ["Satisfaction", "السهولة"])], { "الرضا": "Satisfaction" })];
    expect(updated(thesis(page), renamed)[1]).toEqual(["الرضا", "124", "3.81", "0.78"]);
  });
  it("says that a number is old when its place is gone, and offers no value", () => {
    const now = means(0.4, newer);
    now.tables[0].rows.shift();
    const t = checkThesis(thesis(page), [entry("a", [means(0), now])], NONE)[0];
    expect(t.rows[1].slice(1).flatMap((c) => c.numbers)).toMatchObject([{ state: "old", saved: [], change: null }, { state: "old", change: null }, { state: "old", change: null }]);
    expect(t.rows[2].slice(1).flatMap((c) => c.numbers.map((n) => n.state))).toEqual(["match", "match", "match"]);
  });
  it("offers the saved number for one that only differs, and is less sure of it", () => {
    const file = thesis([page[0], ["الرضا", "120", "3.41", "0.75"], page[2]]);
    const changes = [...changesOf(file, checkThesis(file, [entry("a", [means(0)])], NONE)).values()];
    expect(changes).toMatchObject([{ sure: false, edit: { old: "0.75", new: "0.72" } }]);
  });

  const groups = (d: number, order = [0, 1], patch: Partial<DataAnalysisResult> = {}) => {
    const rows: Row[] = [["V2=1", ["ذكر"], [48, 3.2145, 0.7011]], ["V2=2", ["أنثى"], [72, 3.5443 + d, 0.7102]]];
    return result({
      analysis: "compare_groups", outcome: "الرضا", group: "النوع",
      tables: [table("group_stats", D, order.map((i) => rows[i])), table("t_test", ["t", "df", "p", "diff"], [["welch", [], [-2.5113 - 5 * d, 101.33, d ? 0.00001 : 0.01361, -0.3298 - d]]])],
      ...patch,
    });
  };
  const compared = (t: string) => thesis([["النوع", "ن", "المتوسط", "الانحراف المعياري", "ت", "الدلالة"], ["ذكر", "48", "3.21", "0.70", t, "0.014"], ["أنثى", "72", "3.54", "0.71", "", ""]]);
  it("keeps the order of subtraction that the thesis chose", () => {
    const items = [entry("a", [groups(0), groups(0.2, [0, 1], newer)])];
    expect(updated(compared("-2.51"), items)[1].slice(4)).toEqual(["-3.51", "< 0.001"]);
    expect(updated(compared("2.51"), items)[1].slice(4)).toEqual(["3.51", "< 0.001"]);
    expect(updated(compared("2.51"), items)[2][2]).toBe("3.74");
  });
  it("keeps the stars true to the new probability", () => {
    const now = (p: string, ps: [number, number]) => {
      const file = compared("-2.51");
      file.tables[0].rows[1][5].text = p;
      const at = (value: number, patch: Partial<DataAnalysisResult> = {}) => {
        const r = groups(0, [0, 1], patch);
        r.tables[1].rows[0].cells[2] = value;
        return r;
      };
      return updated(file, [entry("a", [at(ps[0]), at(ps[1], newer)])])[1][5];
    };
    expect(now("0.014*", [0.01361, 0.2])).toBe("0.200");
    expect(now("0.014*", [0.01361, 0.004])).toBe("0.004**");
    expect(now("0.014*", [0.01361, 0.031])).toBe("0.031*");
    expect(now("0.0004***", [0.0004, 0.2])).toBe("0.2000");
    // No star in the table asks for none.
    expect(now("0.200", [0.2, 0.004])).toBe("0.004");
    // Raised stars, and stars with a meaning of their own, are for the person.
    expect(now("0.014^*", [0.01361, 0.2])).toBe("!0.014^*");
    expect(now("0.014**", [0.01361, 0.2])).toBe("!0.014**");
  });
  it("gives a number of a starred column its first star, and reads the probability of a relationship beside it", () => {
    const related = (cells: [number, number][], patch: Partial<DataAnalysisResult> = {}) =>
      result({ analysis: "correlation", tables: [table("correlations", ["r", "p"], [["V1|V2", ["الرضا", "السهولة"], cells[0]], ["V1|V3", ["الرضا", "الولاء"], cells[1]]])], ...patch });
    const matrix = thesis([["المتغيران", "معامل الارتباط"], ["الرضا - السهولة", "0.453**"], ["الرضا - الولاء", "0.121"]]);
    const items = [entry("a", [related([[0.4531, 0.001], [0.1212, 0.3]]), related([[0.2514, 0.03], [0.3127, 0.004]], newer)])];
    expect(updated(matrix, items).slice(1).map((r) => r[1])).toEqual(["0.251*", "0.313**"]);
  });
  it("leaves the sign to the person when the groups changed places or nothing shows their order", () => {
    expect(updated(compared("-2.51"), [entry("a", [groups(0), groups(0.2, [1, 0], newer)])])[1][4]).toBe("!-2.51");
    expect(updated(compared("-9.99"), [entry("a", [groups(0)])])[1][4]).toBe("!-9.99");
  });
  it("does not take a robust result for a newer ordinary one", () => {
    const model = (se: number, patch: Partial<DataAnalysisResult>) =>
      result({ analysis: "regression", outcome: "الرضا", tables: [table("coefficients", ["b", "se"], [["V2", ["السهولة"], [0.5123, se]]])], ...patch });
    const file = thesis([["المتغير", "B", "الخطأ المعياري"], ["السهولة", "0.512", "0.041"]]);
    file.tables[0].before = ["جدول (1) العوامل المرتبطة مع الرضا"];
    const t = checkThesis(file, [entry("a", [model(0.0412, {})]), entry("b", [model(0.0533, { ...newer, robust: true })])], NONE)[0];
    expect(t.counts).toMatchObject({ match: 2, old: 0, differs: 0 });
  });

  describe("sentences", () => {
    const items = [entry("a", [means(0), means(0.4, newer)])];
    const found = (...paragraphs: string[]) => {
      const file = thesis(page, paragraphs);
      return mentionsOf(file, [...changesOf(file, checkThesis(file, items, NONE)).values()]);
    };
    it("finds the same old number in its own writing", () => {
      const [one, two, three] = found("بلغ المتوسط ٣٫٤١ وهو مرتفع.", "كان المتوسط (3.41)، ثم 3.41.");
      expect(one).toMatchObject({ edit: { place: { kind: "paragraph", paragraph: 0 }, old: "٣٫٤١", new: "٣٫٨١" }, before: "بلغ المتوسط ", after: " وهو مرتفع.", now: ["3.81"] });
      expect(two.edit).toMatchObject({ start: 13, end: 17, new: "3.81" });
      expect(three.edit!.new).toBe("3.81");
    });
    it("leaves sections, addresses, counts and longer numbers alone", () => {
      expect(found("انظر 3.41.2 و 13.41 و 3.415 و doi 3.41/x و 120 طالبًا")).toEqual([]);
    });
    it("leaves a number with two new values to the person", () => {
      const file = thesis([page[0], ["الرضا", "120", "3.41", "0.72"], ["السهولة", "120", "3.41", "0.66"]], ["بلغ 3.41"]);
      const two = (a: number, b: number, patch = {}) => result({ tables: [table("descriptives", D, [["V1", ["الرضا"], [120, a, 0.72]], ["V2", ["السهولة"], [120, b, 0.66]]])], ...patch });
      const both = [entry("a", [two(3.41, 3.41), two(3.5, 3.6, newer)])];
      expect(mentionsOf(file, [...changesOf(file, checkThesis(file, both, NONE)).values()])).toMatchObject([{ edit: null, now: ["3.50", "3.60"] }]);
    });
    it("leaves a new sign or a limit to the person", () => {
      const file = compared("2.51");
      file.paragraphs = [{ text: "كانت الدلالة 0.014 وقيمة ت 2.51" }];
      const changes = changesOf(file, checkThesis(file, [entry("a", [groups(0), groups(0.2, [0, 1], newer)])], NONE));
      expect(mentionsOf(file, [...changes.values()])).toMatchObject([{ old: "0.014", edit: null, now: ["< 0.001"] }, { old: "2.51", edit: { new: "3.51" } }]);
    });
  });
});
