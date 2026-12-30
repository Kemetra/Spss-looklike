import { describe, expect, it } from "vitest";
import type { AnalysisReport, DataAnalysisResult, DataColumn, DatasetSummary, Preparation, VersionChanges } from "../types/dataAnalysis";
import { DEFAULT_LOOK } from "../look";
import { NO_CHOICES, NO_PREPARATION, type Made } from "./analysisChoices";
import { NEW_CHAPTER, newLink, type Hypothesis } from "./chapter";
import { buildChapter } from "./chapterReport";
import { buildDefinitions } from "./definitionsReport";
import { TEST_KEYS } from "./findings";
import { buildMethod } from "./methodReport";
import type { AnalysisItem } from "./outputs";
import { MOST_RESULT_SLIDES, NO_PAPERS, chosenIn, mixesCopies, onSlides, readPapers, sameWork } from "./papers";
import { buildPlain, explain } from "./plainReport";
import { SOURCES, TEST_SOURCES, inText, partsOf, sourcesOf } from "./references";
import { buildReferences } from "./referencesReport";
import { buildReport } from "./analysisReport";
import { buildDeck } from "./slides";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON } from "./thesisVoice";
import { touchedBy } from "./versions";

const results = Object.entries(sample as unknown as Record<string, DataAnalysisResult>);
const item = (result: DataAnalysisResult, i = 0, made: Made | null = null): AnalysisItem => ({ kind: "analysis", id: `i${i}`, title: null, addedAt: `2026-01-01T00:00:${String(i).padStart(2, "0")}Z`, result, aiDraft: null, made });
const items = results.map(([, r], i) => item(r, i));
const byName = (name: string) => (sample as unknown as Record<string, DataAnalysisResult>)[name];
const LOCALES = ["ar", "en"] as const;
const textsOf = (r: AnalysisReport) =>
  (r.blocks ?? []).flatMap((b) => (b.type === "text" || b.type === "heading" ? [b.text] : b.type === "table" ? [b.title, ...b.headers, ...b.rows.flat()] : b.type === "bars" ? [b.caption, ...b.bars.flatMap((x) => [x.name, x.text])] : []));

describe("rows that are not people", () => {
  const method = (name: string) => textsOf(buildMethod([item(byName(name))], "en")).join("\n").replace(/\u00a0/g, " ");
  it("counts periods as measurements and studies as k", () => {
    expect(method("trend_change")).toContain("The data file held 36 measurements over time.");
    expect(method("trend_change")).not.toContain("36 people");
    expect(method("studies_means")).toContain("k = 4");
    // A method has room for every name, and says how many samples stand behind an interval.
    expect(method("three_levels")).not.toMatch(/ more( |\.|$)/m);
    expect(method("mediation")).toContain("The bootstrap intervals rest on 5000 random samples with the seed ");
    expect(JSON.stringify(buildDeck([item(byName("trend_change"))], NO_PAPERS, "en"))).not.toContain("People:");
  });
});

describe("references", () => {
  it("has a published source with an address for every test", () => {
    expect(TEST_KEYS.filter((k) => TEST_SOURCES[k] === undefined)).toEqual([]);
    for (const [id, text] of Object.entries(SOURCES)) {
      expect(text.split("*").length % 2, id).toBe(1);
      expect(text, id).toMatch(/\((18|19|20)\d\d\)/);
      expect(text, id).toMatch(/https:\/\/(doi\.org\/10\.|www\.jstor\.org\/|[a-z0-9.]+\/)|Erlbaum|Sage|Guilford|Wiley|Press|Springer|Academic/);
      expect(inText(text), id).toMatch(/, (18|19|20)\d\d$/);
    }
    // One paper under two names would stand twice in the list of a thesis.
    expect(new Set(Object.values(SOURCES)).size).toBe(Object.keys(SOURCES).length);
  });
  it("names a test once, with or without errors by place, and gives the papers of those errors", () => {
    const plain = byName("nested");
    const model = plain.tables.find((t) => t.id === "nested_coefficients")!;
    const byPlace = { ...plain, robust: true, tables: [...plain.tables, { ...model, id: "nested_by_place" }] } as typeof plain;
    for (const locale of ["ar", "en"] as const) {
      const text = JSON.stringify(buildReferences([byPlace], locale));
      const first = (result: typeof plain) => JSON.stringify(buildReferences([result], locale).blocks![0]);
      expect(first(byPlace)).toBe(first(plain));
      expect(text).toContain("Bell");
      expect(JSON.stringify(buildReferences([plain], locale))).not.toContain("Bell");
    }
  });
  it("names the paper of an axis made of axes that belongs to its method", () => {
    const cited = (name: string) => {
      const r = structuredClone(byName(name));
      r.structure!.constructs.push({ name: "Whole", items: [], formative: false, parts: [0, 1] });
      return partsOf(r).flatMap((p) => p.sources.filter((s) => !partsOf(byName(name)).some((q) => q.sources.includes(s))));
    };
    expect(cited("pls")).toEqual(["sarstedtAxes"]);
    expect(cited("sem")).toEqual(["rindskopf"]);
  });
  it("lists the source of every sample result once", () => {
    for (const [name, r] of results) expect(sourcesOf(r), name).not.toBeUndefined();
    const listed = buildReferences(results.map(([, r]) => r), "ar").blocks!.flatMap((b) => (b.type === "source" ? [b.text] : []));
    expect(listed.length).toBeGreaterThan(20);
    expect(new Set(listed).size).toBe(listed.length);
  });
});

describe("a question for people who never studied statistics", () => {
  it("names what is between two columns, and what a relationship changes with", () => {
    expect(explain(byName("mediation"), "en")).toMatchObject({ ask: "Is “Mean ease” related to “Mean satisfaction” through “Mean interaction”?", say: ["The answers do not show this clearly. That does not mean that there is nothing there."] });
    const clear = byName("mediation");
    const through = { ...clear, tables: clear.tables.map((t) => (t.id === "indirect" ? { ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c, i) => (t.columns[i].key === "boot_low" ? 0.01 : c)) })) } : t)) };
    expect(explain(through, "ar").say).toEqual(["يرتبط «Mean ease» بـ«Mean satisfaction» من خلال «Mean interaction».", "ووجود علاقة لا يعني أن أحدهما سبب للآخر."]);
    expect(explain(byName("moderation"), "en").ask).toBe("Does the relationship of “Mean ease” with “Mean satisfaction” change with “Mean interaction”?");
    expect(explain(byName("two_way"), "en").ask).toBe("Does “Mean satisfaction” differ by “Study year” and “Gender”?");
    expect(explain(byName("pls"), "en").ask).toBe("How do these go together: Ease, Interaction, Satisfaction?");
  });
});

describe("the papers of a thesis", () => {
  it("never speaks to the person, in any result", () => {
    for (const locale of LOCALES)
      for (const i of items)
        for (const report of [buildMethod([i], locale), buildPlain([i], "", locale)]) for (const text of textsOf(report)) expect(text, i.result.analysis).not.toMatch(TO_THE_PERSON);
  });

  it("asks once whether the items of the axes agree, and names each axis", () => {
    const axis = (name: string, alpha: number) => {
      const i = structuredClone(byName("reliability"));
      const table = i.tables.find((t) => t.id === "reliability")!;
      table.rows[0].label = { key: "scale", names: [name] };
      table.rows[0].cells[table.columns.findIndex((c) => c.key === "alpha")] = alpha;
      return item(i);
    };
    expect(explain(axis("Trust", 0.8).result, "en").ask).toBe("Do the items of “Trust” agree with one another?");
    const texts = textsOf(buildPlain([axis("Trust", 0.8), axis("Ease", 0.9), axis("Risk", 0.5)], "", "en"));
    expect(texts.filter((t) => t.includes("agree with one another"))).toEqual(["Do the items of each axis agree with one another?"]);
    expect(texts.join(" ")).toMatch(/Yes, as far as is usually asked, in: “Trust” \(\d+ items\), “Ease” \(\d+ items\)\./);
    expect(texts.join(" ")).toMatch(/Less than is usually asked, in: “Risk” \(\d+ items\)\./);
  });

  it("explains without symbols, probabilities or causes", () => {
    for (const locale of LOCALES)
      for (const [name, r] of results) {
        const { ask, say } = explain(r, locale);
        expect(ask.length, name).toBeGreaterThan(3);
        expect(say.length, name).toBeGreaterThan(0);
        for (const text of say) expect(text, name).not.toMatch(/\b[pFtrdRβαη]\u200e? ?[=<]|χ|p-value|القيمة الاحتمالية|proves?\b|يثبت|undefined|NaN|null/);
      }
  });

  it("writes a slide or two for each of the first results", () => {
    for (const locale of LOCALES)
      for (const chosen of [items.slice(0, 1), items.slice(0, 2), items]) {
        const { slides } = buildDeck(chosen, NO_PAPERS, locale);
        expect(slides.length).toBeGreaterThanOrEqual(5);
        expect(slides.length).toBeLessThanOrEqual(12);
        expect(slides.every((s) => s.title.trim() && s.lines.length <= 7 && (s.table?.rows.length ?? 0) <= 8)).toBe(true);
      }
    expect(onSlides(items, { ...NO_PAPERS, slides: items.map((i) => i.id) })).toHaveLength(MOST_RESULT_SLIDES);
    expect(onSlides(items, { ...NO_PAPERS, slides: ["i3", "gone"] }).map((i) => i.id)).toEqual(["i3"]);
  });

  it("follows the hypotheses of the chapter: their words, a result for each, and the decisions", () => {
    const [correlations, two, many, regression] = ["kendall", "welch", "anova", "regression"].map((name) => items[results.findIndex(([n]) => n === name)]);
    const all = [correlations, two, many, regression];
    const h = (id: string, text: string, i: AnalysisItem | null, more: Partial<Hypothesis> = {}): Hypothesis => ({ id, text, kind: "research", results: i ? [newLink(i.id)] : [], comment: "", ...more });
    const chapter = {
      ...NEW_CHAPTER,
      hypotheses: [
        h("a", "There are differences in mean satisfaction by study year.", many),
        h("b", "Mean ease is related to mean satisfaction.", correlations),
        h("c", "What goes with mean satisfaction?", regression, { kind: "question" }),
        h("d", "There are differences in mean ease by gender.", null),
      ],
    };
    const { slides } = buildDeck(all, NO_PAPERS, "en", { chapter, items: all });
    const titles = slides.map((s) => s.title);
    expect(titles[2]).toBe("The hypotheses and questions");
    expect(slides[2].lines).toEqual(["Hypothesis 1: There are differences in mean satisfaction by study year.", "Hypothesis 2: Mean ease is related to mean satisfaction.", "Question 1: What goes with mean satisfaction?", "Hypothesis 3: There are differences in mean ease by gender."]);
    // Its own result first, and what nothing rests on has no slide.
    expect(titles[3]).toBe(explain(many.result, "en").ask);
    expect(slides[3].note).toMatch(/^Hypothesis 1, Welch/);
    expect(titles).not.toContain(explain(two.result, "en").ask);
    // Of all the pairs, the one that the hypothesis is about.
    const about = slides.filter((s) => s.note.startsWith("Hypothesis 2"));
    expect(about.at(-1)!.note).toContain("τb = 0.334");
    expect(about.every((s) => !s.table)).toBe(true);
    // The decisions are those of the chapter, also for what has no result yet.
    const decided = slides.find((s) => s.title === "Decisions on the hypotheses")!.table!;
    const inChapter = buildChapter(chapter, all, DEFAULT_LOOK, "en").blocks!.flatMap((b) => (b.type === "table" && b.title.includes("Decisions on the hypotheses") ? b.rows : []));
    expect(decided.rows).toEqual(inChapter.map(([what, , stats, short]) => [what, stats, short]));
    expect(decided.rows.at(-1)).toEqual(["Hypothesis 3: There are differences in mean ease by gender.", "", "Not tested yet"]);
    expect(slides.at(-2)).toMatchObject({ title: "What the results mean", lines: [`${explain(regression.result, "en").ask} - a clear answer`, "[What this means for the field, and its limits]"] });
  });

  it("puts what questions a result beside its answer, and in the words of a thesis", { timeout: 60_000 }, () => {
    const welch = items[results.findIndex(([n]) => n === "welch")];
    const detail = (names: string[]) => ({ key: "", names });
    const pairs = { ...welch, result: { ...welch.result, notes: [...welch.result.notes, { code: "matched_rows", detail: detail(["Family"]) }, { code: "small_groups", detail: detail([]) }] } } as AnalysisItem;
    const lines = (i: AnalysisItem, locale: "ar" | "en") => buildDeck([i], NO_PAPERS, locale).slides[2].lines;
    expect(lines(pairs, "en")).toEqual([expect.stringMatching(/^These rows go together by “Family”.*this test does not allow for that\.$/), ...lines(welch, "en")]);
    expect(lines(pairs, "ar")).toEqual([expect.stringMatching(/^هذه الصفوف مرتبطة ببعضها حسب «Family».*وهذا الاختبار لا يراعي ذلك\.$/), ...lines(welch, "ar")]);
    // A result with a table of numbers has it over the table, or under it where nothing is drawn. The slide still has room for both.
    for (const locale of LOCALES)
      for (const i of items) {
        const doubted = { ...i, result: { ...i.result, notes: [...i.result.notes, { code: "few_people_used", detail: detail(["12"]) }] } } as AnalysisItem;
        const [first] = buildDeck([doubted], NO_PAPERS, locale).slides.slice(2);
        expect(first.lines[0], i.result.analysis).toContain("12");
        if (first.table) expect(first.table.rows.length).toBeLessThanOrEqual(7);
      }
  });

  it("says once what each result says, and names the test where two results answer the same question", () => {
    const model = items.find((i) => i.result.analysis === "sem")!;
    const other = { ...model, id: "again", result: items.find((i) => i.result.analysis === "pls")!.result };
    const said = (chosen: AnalysisItem[]) => buildDeck(chosen, NO_PAPERS, "en").slides.at(-2)!.lines.slice(0, -1);
    expect(said([model, { ...model, id: "copy" }])).toHaveLength(1);
    const same = explain(model.result, "en").ask === explain(other.result, "en").ask;
    const both = said([model, other]);
    expect(new Set(both).size).toBe(both.length);
    expect(both.every((line) => /SEM\)/.test(line))).toBe(same);
  });

  it("puts long decisions on several slides", () => {
    const many = items[results.findIndex(([n]) => n === "regression")];
    const chapter = { ...NEW_CHAPTER, hypotheses: Array.from({ length: 9 }, (_, i) => ({ id: `h${i}`, text: `The factors of this study are related to mean satisfaction, as the earlier studies of number ${i} say.`, kind: "research" as const, results: [newLink(many.id)], comment: "" })) };
    const { slides } = buildDeck([many], NO_PAPERS, "ar", { chapter, items: [many] });
    const decided = slides.filter((s) => s.title.startsWith("القرارات الخاصة بالفروض"));
    expect(decided.length).toBeGreaterThan(1);
    expect(decided[1].title).toBe(`القرارات الخاصة بالفروض (2 من ${decided.length})`);
    expect(decided.flatMap((s) => s.table!.rows)).toHaveLength(9);
  });

  it("shows the drawing of a result before its numbers, and leaves bars that can be changed as they are", { timeout: 60_000 }, () => {
    for (const locale of LOCALES)
      for (const i of items) {
        const { bars, ask } = explain(i.result, locale);
        const own = buildDeck([i], NO_PAPERS, locale).slides.slice(2, -2).filter((s) => !/^(What limits the results|ما يحد من النتائج)/.test(s.title));
        expect(own.some((s) => s.drawing)).toBe(!bars && (buildReport(i.result, locale).figures ?? []).some((f) => !f.again));
        expect(own.every((s) => !(s.drawing && (s.bars || s.table)))).toBe(true);
        expect(own[0].title).toBe(ask);
        for (const s of own.filter((o) => o.drawing)) expect(s.drawing!.alt, i.result.analysis).not.toMatch(TO_THE_PERSON);
        if (own.length > 1) expect([own.length, own[0].drawing !== null, own[1].table !== null, own[1].title.startsWith(ask)]).toEqual([2, true, true, true]);
      }
    const sem = items.find((i) => i.result.analysis === "sem");
    expect(buildDeck([sem!], NO_PAPERS, "en").slides[2].drawing?.figure.type).toBe("structure");
  });

  it("keeps the order of the work, leaves out what was taken out, and reads damaged files", () => {
    const [a, b] = [item(results[0][1], 1), item(results[1][1], 2)];
    expect(chosenIn([b, a], NO_PAPERS)).toEqual([a, b]);
    expect(chosenIn([b, a], { ...NO_PAPERS, without: ["i1"] })).toEqual([b]);
    expect(readPapers({ without: ["x", 3], study: 5, slides: "no" })).toEqual({ ...NO_PAPERS, without: ["x"] });
    expect(readPapers(undefined)).toEqual(NO_PAPERS);
  });

  it("does not mix two copies of a file in one description", () => {
    const r = byName("compare_groups") ?? results[0][1];
    const later = { ...r, fileSha256: "other", rowsTotal: r.rowsTotal + 5 };
    expect(sameWork([item(r, 1), item(later, 2), item(r, 3)]).map((g) => g.items.length)).toEqual([2, 1]);
    expect(mixesCopies([item(r, 1), item(later, 2)])).toBe(true);
    expect(mixesCopies([item(r, 1), item(r, 2)])).toBe(false);
  });

  it("keeps what one of the results knows of chance and the groups, and the later word", () => {
    const r = byName("compare_groups") ?? results[0][1];
    const by = (decided: boolean): DataAnalysisResult => ({ ...r, preparation: { ...r.preparation, chance: { decided, groups: null, here: [] } } });
    const said = (...list: DataAnalysisResult[]) => sameWork(list.map((x, i) => item(x, i + 1))).map((g) => g.preparation.chance?.decided);
    expect(said(r, r)).toEqual([undefined]);
    expect(said(r, by(true))).toEqual([true]);
    expect(said(by(true), r)).toEqual([true]);
    expect(said(by(true), by(false))).toEqual([false]);
  });
});

it("does not say of a result that an answer was mended in it when it was not", () => {
  const r = results.map(([, x]) => x).find((x) => x.analysis === "compare_groups" && x.group)!;
  const mended = (one: DataAnalysisResult, to: string): DataAnalysisResult => ({ ...one, preparation: { ...one.preparation, mended: [{ type: "same", column: r.group!, texts: ["x"], to }] } });
  const groups = (...list: DataAnalysisResult[]) => sameWork(list.map((x, i) => item(x, i + 1))).map((g) => g.items.length);
  expect(groups(r, mended(r, "X"))).toEqual([1, 1]);
  expect(groups(mended(r, "X"), mended(r, "X"), mended(r, "x"))).toEqual([2, 1]);
  // A result about other columns says nothing against it.
  const other: DataAnalysisResult = { ...r, group: "Something else", tables: [], notes: [], factors: undefined };
  expect(groups(other, mended(r, "X"))).toEqual([2]);
});

const column = (key: string, name: string, more: Partial<DataColumn>): DataColumn => ({ key, name, description: null, kind: "numeric", valid: 60, missing: 0, distinct: 5, answers: [], labelled: false, strayText: [], origin: null, ...more }) as DataColumn;

describe("the table of definitions", () => {
  const people = Array.from({ length: 60 }, (_, i) => ({ value: i, text: `Person ${i}`, count: 1 }));
  const data = {
    columns: [
      column("V1", "Name", { kind: "text", distinct: 60, answers: people }),
      column("V2", "Phone", { distinct: 60, low: 1000001, high: 1999999 }),
      column("V3", "Age", { distinct: 25, low: 18, high: 61 }),
      column("V4", "Gender", { kind: "text", distinct: 2, answers: [{ value: 1, text: "Male", count: 30 }, { value: 2, text: "Female", count: 30 }] }),
    ],
  } as unknown as DatasetSummary;
  it("says nothing of what tells people apart, and gives the range of the rest", () => {
    for (const locale of LOCALES) {
      const text = textsOf(buildDefinitions(data, NO_PREPARATION, locale)).join("|");
      expect(text).not.toMatch(/Person \d|1000001|1999999/);
      expect(text).toMatch(/18.*61/);
      expect(text).toContain("Female");
    }
  });
  it("calls codes such as 007 what they are, without telling one of them", () => {
    const answers = Array.from({ length: 30 }, (_, i) => ({ value: i + 1, text: `00${i + 1}`, count: 1 }));
    const codes = (more: object) => ({ columns: [column("V1", "Code", { kind: "text", codes: "007", answers, ...more })] }) as unknown as DatasetSummary;
    const said = (more: object) => textsOf(buildDefinitions(codes(more), NO_PREPARATION, "en")).join("|");
    expect(said({ valid: 30, distinct: 30 })).toContain("A number that differs from person to person");
    expect(said({ valid: 90, distinct: 30 })).toContain("A code");
    expect(said({ valid: 30, distinct: 30 }) + said({ valid: 90, distinct: 30 })).not.toContain("007");
  });
  it("leaves no cell empty where the name in the file says what was asked", () => {
    const mixed = { columns: [data.columns[2], column("V5", "Study year", { distinct: 3, low: 1, high: 3 })] } as unknown as DatasetSummary;
    for (const [locale, rows] of [["en", [["Age", "[Meaning]"], ["The same as the meaning", "Study year"]]], ["ar", [["Age", "[المعنى]"], ["المعنى نفسه", "Study year"]]]] as const) {
      const [table] = buildDefinitions(mixed, NO_PREPARATION, locale).blocks!;
      expect(table.type === "table" && table.rows.map((r) => r.slice(1, 3))).toEqual(rows);
    }
  });
  it("tells the answers of an axis once when all its items share them", () => {
    const answers = [{ value: 1, text: "Disagree", count: 30 }, { value: 2, text: "Agree", count: 30 }];
    const items = (second: typeof answers) => ({ columns: [column("V1", "I like it", { labelled: true, distinct: 2, answers }), column("V2", "I use it", { labelled: true, distinct: 2, answers: second })] }) as unknown as DatasetSummary;
    const axis = { ...NO_PREPARATION, axes: [{ key: "A1", name: "Use", items: ["V1", "V2"], reversed: [], min: 1, max: 2, minAnswered: 0.8 }] } as unknown as Preparation;
    const [table, note] = buildDefinitions(items(answers), axis, "en").blocks!;
    expect(table).toMatchObject({ headers: ["No.", "Meaning"], rows: [["1", "I like it"], ["2", "I use it"]] });
    expect(note).toMatchObject({ text: "Answers to every item: 1 = Disagree, 2 = Agree." });
    const [other, score] = buildDefinitions(items([{ ...answers[0], text: "Never" }, answers[1]]), axis, "en").blocks!;
    expect(other).toMatchObject({ rows: [["1", "I like it", "1 = Disagree, 2 = Agree"], ["2", "I use it", "1 = Never, 2 = Agree"]] });
    expect(score).toMatchObject({ text: expect.stringMatching(/^Score of the axis/) });
  });
});

describe("two versions of the data", () => {
  const base = results.find(([, r]) => r.group !== null)![1];
  const made = (outcome: string, excluded: unknown[] = []) =>
    ({
      request: { analysis: "compare_groups", outcome, group: "V1", variables: [], categories: [], missingCodes: [], theories: [], further: { others: [] } },
      work: { v: 1, source: { type: "file", path: "/a.csv" }, sheet: base.sheet, encoding: null, sha256: base.fileSha256, columns: ["Gender", "Mark", "Age"], choices: NO_CHOICES, preparation: { ...NO_PREPARATION, excluded } },
    }) as unknown as Made;
  const facts = { fileName: "a.csv", sheet: base.sheet, sheets: [], sha256: base.fileSha256, rows: 9 };
  const none: VersionChanges = {
    old: facts, new: { ...facts, sha256: "new" }, keys: [], key: null, matched: 9, reordered: false, rowsAdded: [], rowsAddedTotal: 0, rowsRemoved: [], rowsRemovedTotal: 0, columnsAdded: ["x"], columnsRemoved: [], columnsRenamed: [], changed: [],
  };
  const list = [item(base, 1, made("V2")), item(base, 2, made("V3")), item({ ...base, fileSha256: "another" }, 3, made("V2")), item(base, 4), item(base, 5, made("V3", [{ type: "rows", rows: [2] }]))];
  const ids = (changes: Partial<VersionChanges>) => {
    const { touched, same, others } = touchedBy(list, { ...none, ...changes });
    return [touched.map((x) => x.item.id), same.map((x) => x.id), others.map((x) => x.id)];
  };
  it("names only the results that use what changed", () => {
    const changed = [{ name: "Mark", cells: 1, filled: 0, emptied: 0, examples: [] }];
    expect(ids({ changed })).toEqual([["i1"], ["i2", "i5"], ["i3", "i4"]]);
    expect(ids({})).toEqual([[], ["i1", "i2", "i5"], ["i3", "i4"]]);
    expect(ids({ columnsRemoved: ["Age"] })[0]).toEqual(["i2", "i5"]);
    expect(ids({ rowsAddedTotal: 1 })[0]).toEqual(["i1", "i2", "i5"]);
    expect(ids({ reordered: true })[0]).toEqual(["i5"]);
  });
  const onlyOrder = (one: AnalysisItem, reordered = true) => touchedBy([one], { ...none, reordered }).touched.map((x) => x.reasons);
  it("knows a result made without some rows, by their numbers", () => {
    const beside = item(base, 6, { ...made("V2"), leaveOut: [3, 8] });
    expect(onlyOrder(beside)).toEqual([["order"]]);
    expect(onlyOrder(beside, false)).toEqual([]);
  });
  it("knows a trend whose rows are the periods, and leaves one with a column of times alone", () => {
    const trend = (group: string | null) => {
      const m = made("V2");
      return item({ ...byName("trend_change"), fileSha256: base.fileSha256, sheet: base.sheet }, 7, { ...m, request: { ...m.request, analysis: "trend_change", group } });
    };
    expect(onlyOrder(trend(null))).toEqual([["order"]]);
    expect(onlyOrder(trend("V1"))).toEqual([]);
  });
});

it("calls no number of an impossible solution clear on a slide, and says so where the numbers stand", () => {
  for (const name of ["sem", "sem_ordered"]) for (const locale of LOCALES) {
    const sound = byName(name);
    const failed = { ...sound, notes: [...sound.notes, { code: "negative_variance", detail: { key: "", names: ["X1"] } }] };
    const [yes, none, why] = locale === "ar" ? ["نعم", "ليست دليلًا", "انتهى إلى أرقام لا يمكن أن تكون صحيحة معًا"] : ["Yes", "No evidence", "numbers that cannot be right together"];
    const numbersOf = (r: DataAnalysisResult) => buildDeck([item(r)], NO_PAPERS, locale).slides.filter((s) => s.table);
    const verdicts = (r: DataAnalysisResult) => numbersOf(r).flatMap((s) => s.table!.rows.map((row) => row.at(-1)));
    expect(verdicts(sound), name).toContain(yes);
    expect(new Set(verdicts(failed)), name).toEqual(new Set([none]));
    // The slide with the drawing says it once, or the slide with the numbers where there is no drawing.
    const said = buildDeck([item(failed)], NO_PAPERS, locale).slides.filter((s) => s.table || s.drawing);
    expect(said.length).toBeGreaterThan(0);
    for (const s of said.filter((x) => x.drawing || said.length === 1)) expect(s.lines.filter((l) => l.includes(why))).toHaveLength(1);
    // No arrow of the drawing is explained as evidence.
    expect(said.flatMap((x) => x.lines).join()).not.toMatch(/dashed|المتقطع/);
    expect(buildDeck([item(sound)], NO_PAPERS, locale).slides.flatMap((x) => x.lines).join()).toMatch(/dashed|المتقطع/);
    expect(JSON.stringify(numbersOf(sound))).not.toContain(why);
  }
});
