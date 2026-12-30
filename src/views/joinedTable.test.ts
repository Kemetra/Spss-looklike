import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_LOOK, changeLook } from "../look";
import type { DataAnalysisResult, JoinedPick, JoinedRecord } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, newLink } from "./chapter";
import { buildChapter } from "./chapterReport";
import { effectForests } from "./effectForest";
import { ENGINE, olderRules } from "./engineRules";
import { findingsOf, testName } from "./findings";
import { firstPick, keptPick, movedIn, readyWay, resultOf, sourceOf, whyNot, withChanges, withNewNumbers } from "./joinedFit";
import { sourcesOfTable } from "./joinedReport";
import { offered, tablesShared } from "./joinedTable";
import { reportsOf } from "./outputExport";
import { readOutputs, type AnalysisItem, type OutputItem } from "./outputs";
import { NO_PAPERS, chosenIn } from "./papers";
import { asHandedIn, newChoice, publication, tablesIn } from "./publication";
import { resultsForAi } from "./resultsForAi";
import sample from "./testData/sampleResults.json";
import { NO_WORDS, itemsIn, namesIn, setName } from "./thesisWords";
import { vivaQuestions } from "./viva";

const results = structuredClone(sample) as unknown as Record<string, DataAnalysisResult>;
const LOCALES = ["en", "ar"] as const;

/** The same analysis with a column under another name and other numbers. */
const like = (r: DataAnalysisResult, from: string, to: string, by = 0.0123456789): DataAnalysisResult =>
  JSON.parse(JSON.stringify(r).replaceAll(from, to), (key, v) => (key === "cells" ? (v as unknown[]).map((x) => (typeof x === "number" && !Number.isInteger(x) ? x + by : x)) : v)) as DataAnalysisResult;

const itemOf = (result: DataAnalysisResult, id: string, patch: Partial<AnalysisItem> = {}): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "2026-01-01T00:00:00Z", aiDraft: null, made: null, result, ...patch });
const listOf = (...all: DataAnalysisResult[]) => all.map((r, i) => itemOf(r, `r${i + 1}`));
const read = (sources: JoinedRecord["sources"], locale: "ar" | "en" = "en") => sourcesOfTable({ sources, digits: null }, locale, buildReport);
const recordOf = (items: AnalysisItem[], patch: Partial<JoinedRecord> = {}): JoinedRecord => {
  const sources = items.map(sourceOf);
  return { sources, picked: firstPick(read(sources)), digits: null, title: "", note: "", ...patch };
};
const tableOf = (items: AnalysisItem[], patch: Partial<JoinedRecord> = {}, id = "t") => itemOf(resultOf(recordOf(items, patch)), id);

const welch = [results.welch, like(results.welch, "Mean satisfaction", "Mean ease"), like(results.welch, "Mean satisfaction", "Mean interaction", -0.05)];
const models = [results.regression, { ...like(results.regression, "Mean interaction", "Years at work"), rowsUsed: 118 }];
const SETS: [string, DataAnalysisResult[]][] = [
  ["comparisons", welch],
  ["reliability", [results.reliability, like(results.reliability, "Interaction", "Ease")]],
  ["regressions", models],
  ["structural models", [results.sem, like(results.sem, "Ease", "Order")]],
  ["correlations", [results.correlation, like(results.correlation, "Mean ease", "Mean interaction")]],
  ["descriptions", [results.descriptives, like(results.descriptives, "Mean ease", "Mean order")]],
];

afterEach(() => changeLook(DEFAULT_LOOK));

describe("one table from several results", () => {
  it.each(SETS)("takes every cell of %s from its own result, with its text, its full number and its stars", { timeout: 60_000 }, (_, all) => {
    for (const stars of [false, true]) {
      changeLook({ stars });
      const items = listOf(...all);
      const sources = items.map(sourceOf);
      for (const locale of LOCALES) {
        const read1 = read(sources, locale);
        const picks: JoinedPick[] = (["lines", "under", "beside"] as const).flatMap((layout) =>
          (layout === "lines" ? [{ key: "" }] : tablesShared(read1)).map(({ key }) => {
            const { columns, rows } = offered(read1, { layout, table: key });
            return { layout, table: key, columns: columns.map((c) => c.key), rows: rows.map((r) => r.key) };
          }),
        );
        let seen = 0;
        const ofSource = new Map(items.map((i) => [i.id, buildReport(i.result, locale)]));
        for (const picked of [recordOf(items).picked, ...picks]) {
          const [table] = buildReport(resultOf(recordOf(items, { picked })), locale).tables;
          expect(new Set(table.headers).size, `two headings alike in ${picked.layout} ${picked.table}`).toBe(table.headers.length);
          expect(table.rows.every((r) => r.length === table.headers.length)).toBe(true);
          table.from!.forEach((line, r) =>
            line.forEach((from, c) => {
              if (!from) return expect([table.rows[r][c + 1], table.numbers![r][c]]).toEqual(["", null]);
              const places = ofSource.get(from.item)!.tables.filter((t) => t.title === from.table).flatMap((t) => t.rows.flatMap((row, y) => t.headers.flatMap((h, x) => (x > 0 && row[0] === from.row && h === from.column ? [{ text: row[x], number: t.numbers![y][x - 1], mark: t.marks?.[y]?.[x - 1] ?? null }] : []))));
              expect(places).toContainEqual({ text: table.rows[r][c + 1], number: table.numbers![r][c], mark: table.marks?.[r]?.[c] ?? null });
              if (table.numbers![r][c] !== null) seen += 1;
            }),
          );
        }
        expect(seen).toBeGreaterThan(20);
      }
    }
  });

  it("begins with the columns that a thesis has for these results", () => {
    const headers = (all: DataAnalysisResult[]) => buildReport(tableOf(listOf(...all)).result, "en").tables[0];
    expect(headers(welch).headers).toEqual(["", "Female: Mean", "Female: Std. Deviation", "Male: Mean", "Male: Std. Deviation", "t", "df", "Sig. (2-tailed)", "Cohen's d"]);
    expect(headers(welch).rows.map(([name]) => name)).toEqual(["Mean satisfaction", "Mean ease", "Mean interaction"]);
    expect(headers(models).headers).toEqual(["", "Model 1: B", "Model 1: Sig.", "Model 2: B", "Model 2: Sig."]);
    expect(headers(SETS[1][1]).headers.slice(1, 3)).toEqual(["N of Items", "Cronbach's Alpha"]);
  });

  it("leaves a cell empty where a model does not have the factor, and says so", () => {
    const [table] = buildReport(tableOf(listOf(...models)).result, "en").tables;
    const row = (name: string) => table.rows.find((r) => r[0] === name)!;
    expect(row("Mean interaction").slice(3)).toEqual(["", ""]);
    expect(row("Years at work").slice(1, 3)).toEqual(["", ""]);
    expect(row("Mean ease").every(Boolean)).toBe(true);
    expect(table.note).toContain("An empty cell: that result has no such number.");
    expect(table.note).toContain("Each model holds its own other factors constant");
  });

  it("tells under the table what stands between its rows", () => {
    const note = (all: DataAnalysisResult[], patch: Partial<JoinedRecord> = {}, locale: "ar" | "en" = "en") => buildReport(tableOf(listOf(...all), patch).result, locale).tables[0].note!;
    expect(note(welch)).toContain("The table holds 3 tests. Nothing was done here for their number");
    expect(note(welch)).toContain("The difference is “Female” minus “Male”.");
    expect(note(welch)).toContain("from the row “Equal variances not assumed (Welch)”");
    expect(note(welch)).toContain("The results are about different outcomes.");
    expect(note(welch)).toContain(`Number of people in every result: ${welch[0].rowsUsed}.`);
    expect(note(models)).toContain("The results do not rest on the same people: “Model 1” (n = 120), “Model 2” (n = 118).");
    expect(note([welch[0], { ...welch[1], fileName: "second.csv", fileSha256: "x" }])).toContain("The results come from different data");
    expect(note(welch, { note: "Only the first visit" })).toMatch(/^Note of the researcher: Only the first visit\. /);
    expect(note(welch, { note: "الزيارة الأولى فقط." }, "ar")).toMatch(/^ملاحظة الباحث: الزيارة الأولى فقط\. /);
    expect(note(welch)).not.toContain("Note of the researcher");
    // Two regressions of one outcome are two models, and two comparisons are not.
    expect(note([welch[0], { ...welch[0], rowsUsed: 118 }])).toContain("“Result 1” (n = 120), “Result 2” (n = 118)");
  });

  it("keeps what each result warns of, with the name of the result", () => {
    const sick = { ...welch[1], leftOut: undefined, notes: [...welch[1].notes, { code: "small_groups", detail: { key: "3", names: [] } }] } as DataAnalysisResult;
    const own = buildReport(sick, "en").cautions ?? [];
    const report = buildReport(tableOf(listOf(welch[0], sick)).result, "en");
    for (const c of own) expect(report.cautions!.some((x) => x.endsWith(c))).toBe(true);
    expect(own.length).toBeGreaterThan(0);
    expect(report.footnotes.at(-1)).toContain("fingerprint");
  });

  it("writes the decimals that were chosen, and the numbers behind them stay as they are", () => {
    const at = (digits: 2 | 3 | null) => buildReport(tableOf(listOf(...welch), { digits }).result, "en").tables[0];
    expect(at(2).rows[0][1]).toBe("3.44");
    expect(at(3).rows[0][1]).toMatch(/^3\.4\d\d$/);
    expect(at(2).numbers).toEqual(at(3).numbers);
    changeLook({ digits: 2 });
    expect(at(null).rows).toEqual(at(2).rows);
  });

  it("never offers a table about single people", () => {
    for (const r of Object.values(results)) {
      const report = buildReport(r, "en");
      const people = report.tables.filter((t) => t.people || t.onePerRow).map((t) => t.title);
      const shared = tablesShared(read(listOf(r, r).map(sourceOf))).map((t) => t.title);
      for (const title of people) expect(shared).not.toContain(title);
    }
  });

  it("never has two columns or two rows with one name, whichever results stand together", { timeout: 60_000 }, () => {
    const all = Object.values(results);
    const pairs = all.flatMap((a, i) => all.slice(i).filter((b) => a.analysis === b.analysis && whyNot(a, b, "en") === null).map((b) => [a, b]));
    expect(pairs.length).toBeGreaterThan(100);
    for (const pair of pairs) {
      const sources = listOf(...pair).map(sourceOf);
      const now = read(sources);
      for (const { layout, key } of [{ layout: "lines" as const, key: "" }, ...tablesShared(now).flatMap(({ key }) => [{ layout: "under" as const, key }, { layout: "beside" as const, key }])]) {
        const { columns, rows } = offered(now, { layout, table: key });
        if (columns.length === 0) continue;
        const [table] = buildReport(resultOf({ sources, picked: { layout, table: key, columns: columns.map((c) => c.key), rows: rows.map((r) => r.key) }, digits: null, title: "", note: "" }), "en").tables;
        for (const names of [table.headers, table.rows.map((r) => r[0])]) expect(names.filter((n, i) => names.indexOf(n) !== i), `${pair[0].analysis} ${layout} ${key}`).toEqual([]);
      }
    }
  });

  it("does not put an interval of 90% under one of 95%", () => {
    const other = like(results.reliability, "Interaction", "Ease");
    const heading = (r: DataAnalysisResult) => offered(read(listOf(results.reliability, r).map(sourceOf)), { layout: "lines", table: "" }).columns.map((c) => c.text);
    const both = heading(other);
    const interval = both.find((x) => x.includes("95%"));
    if (!interval) throw new Error("The sample has an interval.");
    const sources = read(listOf(results.reliability, other).map(sourceOf));
    const narrower = sources.map((s, i) => (i === 0 ? s : { ...s, report: { ...s.report, tables: s.report.tables.map((t) => ({ ...t, headers: t.headers.map((h) => h.replace("95%", "90%")) })) } }));
    expect(offered(narrower, { layout: "lines", table: "" }).columns.map((c) => c.text)).not.toContain(interval);
  });
});

describe("what does not fit together", () => {
  const says = (a: DataAnalysisResult, b: DataAnalysisResult) => whyNot(a, b, "en");
  it("is refused with its reason", () => {
    expect(says(welch[0], welch[1])).toBeNull();
    expect(says(welch[0], results.anova)).toMatch(/^Another test: /);
    expect(says(welch[0], results.regression)).toMatch(/^Another analysis\. The first one is: /);
    expect(says(results.regression, results.robust)).toMatch(/^Another test: /);
    const swapped = structuredClone(welch[1]);
    swapped.tables.find((t) => t.id === "group_stats")!.rows.reverse();
    expect(says(welch[0], swapped)).toBe("The other direction: here it is “Male” minus “Female”, and in the first one “Female” minus “Male”. The signs would say the opposite.");
    const turned = { ...welch[1], group: welch[0].group, preparation: { ...welch[1].preparation, reversed: [{ name: "Gender", min: 1, max: 2 }] } };
    expect(says(welch[0], turned)).toContain("the answers of “Gender” are reversed in one of them");
    expect(says(welch[0], tableOf(listOf(...welch)).result)).toBe("This is such a table already.");
    for (const why of [whyNot(welch[0], results.anova, "ar"), whyNot(welch[0], swapped, "ar")]) expect(why).toMatch(/[ء-ي]/);
  });
  it("knows the ready way where the app has one", () => {
    expect(readyWay(welch, "en")).toContain("makes this table in one step");
    expect(readyWay([results.reliability, SETS[1][1][1]], "en")).toContain("results chapter");
    expect(readyWay(models, "en")).toBeNull();
    expect(readyWay([results.regression], "en")).toBeNull();
  });
  it("sends nobody to an analysis that cannot make the table: one question for each group, or the same two columns twice", () => {
    const of = (r: DataAnalysisResult, text: string): DataAnalysisResult => ({ ...r, only: { column: "Gender", text, groups: 2 } });
    const pairs = [results.correlation, like(results.correlation, "Mean satisfaction", "Mean interaction")];
    expect(readyWay(pairs, "en")).toContain("makes this table in one step");
    expect(readyWay([results.correlation, { ...results.correlation, rowsUsed: 50 }], "en")).toBeNull();
    const more = { ...results.regression, factors: [...results.regression.factors!, { ...results.regression.factors![0], name: "Age" }] };
    for (const two of [pairs, welch, [results.reliability, results.reliability], [results.regression, more]]) {
      expect(readyWay(two, "en")).toBeTruthy();
      expect(readyWay(two.map((r) => of(r, "Female")), "en")).toBe(readyWay(two, "en"));
      expect(readyWay([of(two[0], "Female"), of(two[1], "Male")], "en")).toBeNull();
    }
    expect(readyWay([of(results.correlation, "Female"), of(results.correlation, "Male")], "ar")).toBeNull();
  });
});

describe("a table whose results changed", () => {
  const items = listOf(...welch);
  const table = tableOf(items);
  const again = like(welch[1], "nothing", "nothing", 0.2);
  const list = (second: OutputItem[]): OutputItem[] => withChanges([items[0], ...second, items[2], table]);
  const joined = (all: OutputItem[]) => (all.find((i) => i.id === "t") as AnalysisItem).result.joined!;

  it("says so in every file, and keeps its numbers until the person takes the new ones", () => {
    const now = list([itemOf(again, "r2")]);
    expect(joined(now).changed).toEqual(["r2"]);
    const [before, after] = [buildReport(table.result, "en"), buildReport(resultOf(joined(now)), "en")];
    expect(after.tables[0].numbers).toEqual(before.tables[0].numbers);
    expect(before.tables[0].note).not.toContain("Calculated again");
    expect(after.tables[0].note).toContain("Calculated again since this table was made: “Mean ease”. The table still shows the earlier numbers.");
    const taken = withNewNumbers(joined(now), now);
    expect(taken.changed).toBeUndefined();
    const fresh = buildReport(resultOf(taken), "en").tables[0];
    expect(fresh.numbers![1][0]).toBe(again.tables.find((t) => t.id === "group_stats")!.rows[0].cells[1]);
    expect(fresh.numbers![0]).toEqual(before.tables[0].numbers![0]);
    expect(fresh.headers).toEqual(before.tables[0].headers);
  });
  it("is quiet again when the earlier result comes back, and when the same numbers were calculated once more", () => {
    const now = list([itemOf(again, "r2")]);
    expect(joined(withChanges(now.map((i) => (i.id === "r2" ? items[1] : i)))).changed).toBeUndefined();
    expect(joined(list([itemOf({ ...welch[1], ranAt: "2026-06-01T00:00:00Z" }, "r2")])).changed).toBeUndefined();
  });
  it("takes the warnings of the newer rules with them when the numbers are the same", () => {
    const warned = { ...welch[1], engine: ENGINE, notes: [...welch[1].notes, { code: "one_person_turns", detail: { key: "V17", names: ["Mean ease"] } }] };
    const now = joined(list([itemOf(warned, "r2")]));
    expect(now.changed).toBeUndefined();
    expect(now.sources[1].result).toMatchObject({ engine: ENGINE, notes: warned.notes });
  });
  it("was not calculated by an older version when its results were not, and follows them when they give the same numbers again", () => {
    const by = (engine: number, item: AnalysisItem): AnalysisItem => ({ ...item, result: { ...item.result, engine } });
    const [today, before] = [items.map((i) => by(ENGINE, i)), items.map((i) => by(5, i))];
    expect(olderRules(tableOf(today).result)).toBeNull();
    const old = tableOf(before);
    expect(olderRules(old.result)).toBe(5);
    const half = withChanges([before[0], ...today.slice(1), old]);
    expect(olderRules((half.at(-1) as AnalysisItem).result)).toBe(5);
    const [table, numbers] = [withChanges([...today, old]).at(-1) as AnalysisItem, (r: AnalysisItem) => buildReport(r.result, "en").tables[0].numbers];
    expect(olderRules(table.result)).toBeNull();
    expect(numbers(table)).toEqual(numbers(old));
    expect(withChanges([...today, table]).at(-1)).toBe(table);
  });
  it("keeps the numbers of a result that left the list or became another analysis", () => {
    expect([...movedIn(joined([table]), [items[0], items[2]])]).toEqual([["r2", "gone"]]);
    expect(joined(list([])).changed).toBeUndefined();
    const other = list([itemOf(results.anova, "r2")]);
    expect([...movedIn(joined([table]), other)]).toEqual([["r2", "other"]]);
    expect(withNewNumbers(joined(other), other).sources[1].result).toEqual(joined([table]).sources[1].result);
    expect(withNewNumbers(joined(other), other).changed).toEqual(["r2"]);
  });
});

describe("changing the table", () => {
  it("keeps the choice when a result is added, taken out or put elsewhere", () => {
    const sources = listOf(...welch).map(sourceOf);
    const picked = { ...firstPick(read(sources.slice(0, 2))), columns: ["t_test/unequal/p", "group_stats/V1=1/mean"] };
    expect(keptPick(read(sources.slice(0, 2)), read(sources), picked).columns).toEqual(picked.columns);
    expect(keptPick(read(sources), read([sources[2], sources[0]]), picked).columns).toEqual(picked.columns);
  });
  it("shows a factor that only the new model has", () => {
    const sources = listOf(models[0], models[0], models[1]).map(sourceOf);
    const before = firstPick(read(sources.slice(0, 2)));
    const after = keptPick(read(sources.slice(0, 2)), read(sources), before);
    const rows = offered(read(sources), after).rows.filter((r) => after.rows.includes(r.key)).map((r) => r.text);
    expect(rows).toContain("Years at work");
  });
});

describe("an entry of the list like any other", () => {
  const items = listOf(...welch);
  const table = tableOf(items, { title: "Comparisons by Gender", note: "Own words" });
  const all: OutputItem[] = [...items, table];

  it("is read back from a file as it was, and a damaged one waits unread", () => {
    const file = JSON.parse(JSON.stringify({ v: 1, items: all })) as { items: AnalysisItem[] };
    const back = readOutputs(file)!;
    // Only a table of several results has such a part.
    const strange = JSON.parse(JSON.stringify(file)) as { items: AnalysisItem[] };
    strange.items.find((i) => i.result.analysis !== "joined")!.result.joined = 5 as unknown as JoinedRecord;
    expect(readOutputs(strange)!.items).toHaveLength(back.items.length - 1);
    expect(back.items).toHaveLength(4);
    expect(buildReport((back.items[3] as AnalysisItem).result, "ar")).toEqual(buildReport(table.result, "ar"));
    for (const damage of [{ sources: [] }, { picked: null }, { digits: 7 }, { title: null }, { sources: [table.result.joined!.sources[0], { id: "x", name: null, result: table.result }] }]) {
      const bad = { ...file, items: [...file.items.slice(0, 3), { ...file.items[3], result: { ...file.items[3].result, joined: { ...file.items[3].result.joined, ...damage } } }] };
      const read1 = readOutputs(JSON.parse(JSON.stringify(bad)))!;
      expect([read1.items.length, read1.unread.items.length]).toEqual([3, 1]);
    }
  });
  it("is one numbered table in what is handed in, with its note", () => {
    const reports = reportsOf(all, "en", { ...DEFAULT_LOOK, style: "thesis" });
    const handed = reports.at(-1)!;
    expect(handed.tables).toHaveLength(1);
    expect(handed.tables[0].title).toMatch(/^Table \(\d+\): Comparisons by Gender$/);
    expect(handed.tables[0].note).toContain("Note of the researcher: Own words.");
    const kept = publication(buildReport(table.result, "en"), { ...newChoice("publication"), notes: false, sentences: false });
    expect(kept.tables[0].note).toContain("The table holds 3 tests");
    expect(asHandedIn(buildReport(table.result, "en")).tables[0].rows).toEqual(buildReport(table.result, "en").tables[0].rows);
  });
  it("loses a hidden column together with the sources of its numbers", () => {
    const report = buildReport(table.result, "en");
    const choice = newChoice("publication");
    const [{ key }] = tablesIn(report, "publication");
    const [shown] = publication(report, { ...choice, hidden: { [key]: [0] } }).tables;
    expect(shown.headers).toEqual(["", ...report.tables[0].headers.slice(2)]);
    expect(shown.from).toEqual(report.tables[0].from!.map((r) => r.slice(1)));
  });
  it("counts no number twice: the method, the forest, the questions and the assistant see the results themselves", () => {
    expect(findingsOf(table.result, "en")).toEqual([]);
    expect(chosenIn(all, NO_PAPERS)).toEqual(chosenIn(items, NO_PAPERS));
    expect(effectForests(all, "en")).toEqual(effectForests(items, "en"));
    expect(vivaQuestions(all, NEW_CHAPTER, "en")).toEqual(vivaQuestions(items, NEW_CHAPTER, "en"));
    expect(resultsForAi(all, "en")).toEqual(resultsForAi(items, "en"));
  });
  it("adds no method to the list of the chapter, also where a test has no name of its own", () => {
    // A test that came with a later version has only the title of its result.
    const unnamed = [results.paired, like(results.paired, "Mean", "Average")].map((r) => ({ ...r, tables: r.tables.filter((t) => t.id !== "paired_test") }));
    expect(testName(unnamed[0], "en")).toBeNull();
    for (const own of [welch, unnamed]) {
      const each = listOf(...own);
      const methods = (list: OutputItem[]) => buildChapter({ ...NEW_CHAPTER, before: list.map((i) => newLink(i.id)) }, list, DEFAULT_LOOK, "en").blocks!.flatMap((b) => (b.type === "text" && b.text.startsWith("•") ? [b.text] : []));
      expect(methods(each).length).toBeGreaterThan(0);
      expect(methods([...each, tableOf(each)])).toEqual(methods(each));
    }
  });
  it("speaks with the names of the thesis, and the choice of columns holds", () => {
    const words = setName(setName(NO_WORDS, "Mean ease", "ar", "سهولة الاستخدام"), "Gender", "ar", "النوع");
    const [shown] = itemsIn([table], words, "ar") as AnalysisItem[];
    const report = buildReport(shown.result, "ar");
    expect(report.tables[0].rows[1][0]).toBe("سهولة الاستخدام");
    expect(report.tables[0].numbers).toEqual(buildReport(table.result, "ar").tables[0].numbers);
    expect(namesIn({ items: [table], chapter: null, papers: NO_PAPERS, prior: { studies: [], questions: [] } as never, viva: {}, comments: [], data: null } as never).map((n) => n.name)).toEqual(expect.arrayContaining(["Mean ease", "Gender"]));
  });
});
