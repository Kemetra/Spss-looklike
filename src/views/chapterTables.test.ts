import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../look";
import type { AnalysisReport, DataAnalysisResult, ReportBlock } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, tableKeys, type Chapter, type Hypothesis, type LinkedResult } from "./chapter";
import { buildChapter } from "./chapterReport";
import { detailsIn } from "./chapterTables";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
/** The same items under another name, which is what the axis is called by. */
const named = (from: string, to: string, result: DataAnalysisResult): DataAnalysisResult => JSON.parse(JSON.stringify(result).replaceAll(`"${from} `, `"${to} `));

/** Two columns of answers in words, as a study describes its people. */
const people: DataAnalysisResult = (() => {
  const { tables, ...rest } = results.descriptives;
  const counts = tables.find((t) => t.id === "frequencies")!;
  const other = { ...counts, subject: { ...counts.subject!, key: "place", names: ["Place"] }, rows: counts.rows.map((r) => ({ ...r, label: { ...r.label, names: r.label.names.map((n) => ({ Female: "Town", Male: "Village" })[n] ?? n) } })) };
  return { ...rest, tables: [...tables.filter((t) => t.id === "statistics"), counts, other] };
})();
const own: Record<string, DataAnalysisResult> = { ...results, people, second: { ...named("Interaction", "Second axis", results.reliability), rowsTotal: 121 } };
const item = (id: string, patch: Partial<AnalysisItem> = {}): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: own[id], ...patch });
const link = (itemId: string, patch: Partial<LinkedResult> = {}): LinkedResult => ({ itemId, findings: null, expected: null, skip: [], ...patch });
const hypothesis = (text: string, linked: LinkedResult[]): Hypothesis => ({ id: text, text, kind: "research", results: linked, comment: "" });
const written = (before: LinkedResult[], hypotheses: Hypothesis[] = [], patch: Partial<Chapter> = {}, locale: "ar" | "en" = "en") =>
  buildChapter({ ...NEW_CHAPTER, before, hypotheses, ...patch }, Object.keys(own).map((id) => item(id)), DEFAULT_LOOK, locale);

const blocks = (r: AnalysisReport) => r.blocks!;
type TableBlock = Extract<ReportBlock, { type: "table" }>;
const isTable = (b: ReportBlock): b is TableBlock => b.type === "table";
const endOf = (r: AnalysisReport, name = "Detailed tables") => blocks(r).findIndex((b) => b.type === "heading" && b.level === 2 && b.text === name);
const main = (r: AnalysisReport) => (endOf(r) < 0 ? blocks(r) : blocks(r).slice(0, endOf(r)));
const last = (r: AnalysisReport) => (endOf(r) < 0 ? [] : blocks(r).slice(endOf(r)));
const nameOf = (b: ReportBlock) => (b.type === "table" ? b.title : b.type === "figure" ? `${b.name}: ${b.figure.title}` : "text" in b ? b.text : "");
const cells = (t: TableBlock[]) => t.flatMap((x) => x.rows.map((r) => r.join("|"))).sort();

describe("the tables at the end of the chapter", () => {
  const all = ["people", "reliability", "correlations", "regression", "mediation", "anova", "three_levels"].map((id) => link(id));

  it("hold every table that is not in the text, so that nothing is lost", () => {
    const [old, now] = [written(all, [], { appendix: undefined }), written(all)];
    expect(endOf(old)).toBe(-1);
    const [before, after] = [cells(blocks(old).filter(isTable)), cells(blocks(now).filter(isTable))];
    for (const row of before) expect(after).toContain(row);
    expect(main(now).filter(isTable).length).toBeLessThan(blocks(old).filter(isTable).length / 1.5);
  });

  it("name in the table of answers its own columns, and not the averages described beside them", () => {
    const { descriptives } = results;
    const titles = blocks(buildChapter({ ...NEW_CHAPTER, before: [link("descriptives")] }, [item("descriptives", { result: descriptives })], DEFAULT_LOOK, "en")).filter(isTable).map((t) => t.title);
    expect(titles.filter((t) => t.includes(": Statistics:"))).toEqual([expect.stringMatching(/: Statistics: Gender$/)]);
  });

  it("follow the count of the tables in the text, and the text names them", () => {
    const chapter = written(all);
    const numbers = blocks(chapter).filter(isTable).map((t) => Number(/^Table 4-(\d+):/.exec(t.title)![1]));
    expect(numbers).toEqual(numbers.map((_, i) => i + 1));
    const figures = blocks(chapter).flatMap((b) => (b.type === "figure" ? [Number(/^Figure 4-(\d+)$/.exec(b.name)![1])] : []));
    expect(figures).toEqual(figures.map((_, i) => i + 1));
    const said = main(chapter).map(nameOf).join("\n");
    for (const t of last(chapter).filter(isTable)) {
      const n = Number(/4-(\d+)/.exec(t.title)![1]);
      const ranges = [...said.matchAll(/Tables 4-(\d+) to 4-(\d+)/g)].some((m) => Number(m[1]) <= n && n <= Number(m[2]));
      expect(ranges || said.includes(`Table 4-${n}`), t.title).toBe(true);
    }
  });

  it("are not made for a chapter of an earlier version, which keeps its places", () => {
    const chapter = written(all, [], { appendix: undefined });
    const ids = blocks(chapter).filter(isTable).map((t) => t.title);
    expect(ids).toHaveLength(all.flatMap((l) => tableKeys(own[l.itemId])).length);
  });

  it("leave a result at least one table in the text", () => {
    for (const [id, result] of Object.entries(own)) {
      const chapter = written([link(id)]);
      if (blocks(chapter).some(isTable)) expect(main(chapter).some(isTable), id).toBe(true);
      expect(detailsIn(result), id).toHaveLength(tableKeys(result).length);
    }
  });

  it("do not hold what the person took out", () => {
    const [key] = tableKeys(results.anova).filter((_, i) => detailsIn(results.anova)[i]);
    const skipped = written([link("anova", { skip: [key] })]);
    expect(last(skipped).filter(isTable)).toHaveLength(last(written([link("anova")])).filter(isTable).length - 1);
  });
});

describe("a table of several results", () => {
  it("puts the people of the study in one table, letter for letter", () => {
    const chapter = written([link("people")]);
    const [table] = main(chapter).filter(isTable);
    expect(table.title).toBe("Table 4-1: Distribution of the sample");
    const alone = buildReport(people, "en").tables.filter((t) => t.of?.id === "frequencies");
    const column = (t: (typeof alone)[number], id: string) => t.of!.columns.indexOf(id) + 1;
    const wanted = alone.flatMap((t) => t.rows.filter((_, i) => !/total/.test(t.of!.rows[i])).map((r) => [r[0], r[column(t, "n")], r[column(t, "valid_percent")]]));
    expect(table.rows.map((r) => r.slice(1))).toEqual(wanted);
    expect(table.rows.map((r) => r[0]).filter(Boolean)).toEqual(["Gender", "Place"]);
    // Each drawing stands right after it.
    expect(main(chapter).filter((b) => b.type === "figure")).toHaveLength(2);
  });

  it("puts the reliability of all axes in one table, and says which axis a note is about", () => {
    const chapter = written([link("reliability"), link("correlations"), link("second")]);
    const heads = blocks(chapter).flatMap((b) => (b.type === "heading" && b.level === 3 ? [b.text] : []));
    expect(heads.filter((h) => /reliability/i.test(h))).toHaveLength(2);
    const table = main(chapter).filter(isTable).find((t) => /reliability/i.test(t.title))!;
    expect(table.rows.map((r) => r[0])).toEqual(["Interaction", "Second axis"]);
    expect(table.rows[0].slice(1)).toEqual(buildReport(results.reliability, "en").tables.find((t) => t.of?.id === "reliability")!.rows[0].slice(1));
    expect(blocks(chapter).map(nameOf).join("\n")).toMatch(/\nSecond axis: Rows in the file: 121/);
  });
});

describe("a drawing of the chapter", () => {
  it("stands beside the table that it draws", () => {
    const list = main(written([link("three_levels")]));
    const at = (text: RegExp) => list.findIndex((b) => text.test(nameOf(b)));
    expect(at(/^Figure .*answered.*Ease of use/)).toBeGreaterThan(at(/^Table .*Ease of use/));
    expect(at(/^Figure .*answered.*Ease of use/)).toBeLessThan(at(/^Table .*Satisfaction/));
  });

  it("says what it is about", () => {
    for (const chapter of [written([link("reliability"), link("second")]), written([link("regression")])]) {
      const titles = blocks(chapter).flatMap((b) => (b.type === "figure" ? [b.figure.title] : []));
      expect(titles.length).toBeGreaterThan(0);
      expect(new Set(titles).size).toBe(titles.length);
      for (const t of titles) expect(t).toContain(": ");
    }
  });
});

describe("the decisions", () => {
  it("say each finding in a line of its own, by the name that differs", () => {
    const names = results.regression.tables.find((t) => t.id === "coefficients")!.rows.slice(1).map((r) => r.label.names[0]);
    const chapter = written([], [hypothesis(`${names.join(" and ")} affect ${results.regression.outcome}`, [link("regression")])]);
    const table = main(chapter).filter(isTable).find((t) => t.title.includes("Decisions on the hypotheses"))!;
    const lines = table.rows[0][2].split("\n");
    expect(lines.map((l) => l.split(": ")[0])).toEqual(names.slice(0, lines.length));
    expect(lines.length).toBeGreaterThan(1);
  });
});
