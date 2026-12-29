import { describe, expect, it } from "vitest";
import { aiText } from "../i18n/ai";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, type Chapter } from "./chapter";
import { entriesOf } from "./chapterEntries";
import { chapterForAi, chapterReport } from "./chapterFile";
import { withOtherNumbers } from "./oneAnswer";
import type { AnalysisItem } from "./outputs";
import { withoutRareAnswers } from "./ownWords";
import { questionsForAi } from "./questionsForAi";
import { paragraphsOf } from "./ReviewPanel";
import { fromStudy, resultForAi, resultsForAi, studyWithoutRare } from "./resultsForAi";
import one from "./testData/oneAnswer.json";
import lone from "./testData/loneValues.json";
import sample from "./testData/sampleResults.json";
import { vivaQuestions } from "./viva";

/** Real results of the app on invented people, in each of which one person stands alone with a number that nobody else has (`one_answer_tests.rs`). */
const results = lone as unknown as Record<string, DataAnalysisResult>;
const LONE = /17\.37|91\.93|(?<![\d.])543\b|88\.8|77\.7|63\.21|37\.000|92\.62/g;
/** The highest value of a column is somebody's own, and these tables show how far a column goes. */
const HIGHEST: [string, RegExp, string][] = [
  ["waiting", /^The people and their times|^الأشخاص/, "543"],
  ["agreement_first", /^The expected result for each pair|^النتيجة المتوقعة/, "88.8"],
  ["moderation_first", /Johnson-Neyman|جونسون-نيمان/, "88.800"],
  ["turning_first", /^The points of the drawing|^نقاط الرسم/, "17.370"],
];
const LOCALES = ["en", "ar"] as const;
const WORDS = { language: "screen", names: [], terms: [] } as never;
const BESIDE = { standing: () => null, stale: new Set<string>() };

const itemsOf = (all: Record<string, DataAnalysisResult>) => Object.entries(all).map(([id, result]) => ({ id, kind: "analysis", title: null, result, made: null, addedAt: "", aiDraft: null, earlier: [] })) as unknown as AnalysisItem[];
const chapterOf = (items: AnalysisItem[]) => ({ ...NEW_CHAPTER, hypotheses: items.map(({ id }) => ({ id, text: "It matters", kind: "research", comment: "", results: [{ itemId: id, findings: null, expected: null, skip: [] }] })) }) as unknown as Chapter;
const rowOf = (name: string, table: string, label: string) => resultForAi({ result: results[name], made: null }, "en").tables.find((t) => t.title === table)!.rows.find((r) => r.label === label)!.cells;
const plain = (s: string) => s.replace(/[\u200e\u200f\u2066-\u2069]/g, "");
const sentences = (texts: string[]) => texts.flatMap((t) => plain(t).split(/(?<=[.!?؟])\s+/));

describe("a person who stands alone", () => {
  it("is in the results that these tests rest on", () => {
    for (const number of ["17.37", "91.93", "543", "88.8", "77.7", "63.21"]) expect(JSON.stringify(lone)).toContain(number);
  });

  it("is told with none of their numbers, in any request about a result or a study", () => {
    const items = itemsOf(results);
    const chapter = chapterOf(items);
    for (const locale of LOCALES) {
      const sent = resultsForAi(items, locale).map(({ item, text }) => {
        const highest = HIGHEST.filter(([id]) => id === item.id);
        return { ...text, tables: text.tables.map((t) => ({ ...t, rows: t.rows.map((r) => [r.label, ...r.cells].filter((c) => !highest.some(([, title, value]) => title.test(t.title) && c === value))) })) };
      });
      expect(JSON.stringify(sent).match(LONE)).toBeNull();
      expect(JSON.stringify(vivaQuestions(items, chapter, locale)).match(LONE)).not.toBeNull();
      expect(JSON.stringify(questionsForAi(chapter, items, locale)).match(LONE)).toBeNull();
      expect(paragraphsOf(chapterReport(chapter, items, WORDS, DEFAULT_LOOK, locale, BESIDE)).join("\n").match(LONE)).not.toBeNull();
      expect(paragraphsOf(chapterForAi(chapter, items, WORDS, DEFAULT_LOOK, locale, BESIDE)).join("\n").match(LONE)).toBeNull();
    }
  });

  it("changes no sentence: it is the same, or it is left out", () => {
    // Also where the engine gives no such result today: each group in turn has one person.
    const planted = Object.entries(sample as unknown as Record<string, DataAnalysisResult>).flatMap(([id, result]) =>
      result.tables.flatMap((t, n) => {
        const at = t.columns.findIndex((c) => c.key === "n");
        return at < 0 ? [] : t.rows.slice(0, 3).map((_, row): [string, DataAnalysisResult] => [`${id} ${t.id} ${row}`, { ...result, saidByOne: [], tables: result.tables.map((x, i) => (i === n ? { ...x, rows: x.rows.map((r, j) => (j === row ? { ...r, cells: r.cells.map((v, c) => (c === at ? 1 : v)) } : r)) } : x)) }]);
      }),
    );
    const wrong: string[] = [];
    for (const [name, result] of [...Object.entries(results), ...planted]) for (const locale of LOCALES) {
      // The real numbers, with other words for an answer of one person.
      const t = aiText[locale];
      const report = buildReport(withoutRareAnswers({ result, made: null }, { one: t.oneAnswer, unknown: t.unknownAnswer, own: t.ownAnswer }).result, locale);
      const said = new Set(sentences([...report.paragraphs, ...report.footnotes]));
      const added = new Set(sentences([t.ownAnswersOut, t.unknownAnswers]));
      for (const s of sentences(resultForAi({ result, made: null }, locale).notes)) if (!said.has(s) && !added.has(s)) wrong.push(`${locale} ${name}: ${s}`);
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  it("keeps the sentences about everybody else, and their numbers", () => {
    const { notes } = resultForAi({ result: results.waiting, made: null }, "en");
    expect(notes.filter((n) => n.startsWith("In “"))).toHaveLength(2);
    expect(notes.join()).not.toContain("fewer than half");
    expect(rowOf("two_factors", "Descriptive Statistics", "North - Man")).toEqual(["1", "", ""]);
    expect(rowOf("two_factors", "Estimated Marginal Means", "North - Man")).toEqual(["", "", "", ""]);
    expect(rowOf("two_factors", "Estimated Marginal Means", "North - Woman")[0]).toBe("6.938");
    expect(rowOf("two_factors", "Pairwise Comparisons", "East - South")[0]).toBe("-0.467");
    expect(rowOf("clusters", "The average of each group", "Far")).toEqual(["3.127", "9.708", "2.056", ""]);
  });

  it("cannot be worked out from an average in which each cell has the same weight, or from a difference", () => {
    // Twice the average of the north, less that of its women, is the score of its only man.
    expect(rowOf("two_factors", "Estimated Marginal Means", "North")[0]).toBe("");
    expect(rowOf("two_factors", "Pairwise Comparisons", "East - North").slice(0, 2)).toEqual(["", ""]);
    expect(rowOf("two_factors", "Pairwise Comparisons", "Man - Woman").slice(0, 2)).toEqual(["", ""]);
    expect(rowOf("ask", "The difference", "Difference")[0]).toBe("");
    expect(JSON.stringify(rowOf("regression", "Coefficients", "[an answer of one person, 1]"))).not.toMatch(/36\.7/);
  });

  it("leaves out every estimate against the one person whom a model compares all others with", () => {
    const numbers = (name: string, table: string) => resultForAi({ result: results[name], made: null }, "en").tables.filter((t) => t.title.startsWith(table)).flatMap((t) => t.rows.map((r) => [r.label, r.cells.filter((c) => c && !/^[<.]/.test(c)).length]));
    const four = ["(Constant)", "Clerk", "Nurse", "Teacher"].map((label) => [label, 0]);
    expect(numbers("regression_first", "Coefficients")).toEqual(four);
    // Another column in the model keeps its numbers.
    expect(numbers("missing_answers_first", "")).toEqual(expect.arrayContaining([...four, ["With a gap", expect.any(Number)]]));
    expect(rowOf("ask_two", "The difference", "Difference")[0]).toBe("0.271");
    expect(resultForAi({ result: results.ask_two, made: null }, "en").notes.join(" ")).toContain("higher by 0.271");
    for (const name of ["regression_first", "blocks_first", "nested_first", "counts_first", "growth_first", "mediation_first", "mediation_last", "cause_map_first", "cause_map_last", "shake_first", "ask_first"]) for (const locale of LOCALES) {
      const { notes } = resultForAi({ result: results[name], made: null }, locale);
      expect(notes.join(" "), `${name} ${locale}`).not.toMatch(/B = |3[67]\.\d|86\.7|28\.0/);
    }
  });

  it("leaves out the coefficient of the one person beside other columns too, because it fits this person exactly", () => {
    const row = (label: string) => rowOf("regression_more", "Coefficients", label)[0];
    expect(row("[an answer of one person, 1]")).toBe("");
    expect([row("(Constant)"), row("Nurse"), row("Score")]).toEqual(["54.461", "-0.790", "0.139"]);
  });

  it("is found where many people gave each answer, and only this one ties the groups of a model together", () => {
    const estimates = (result: DataAnalysisResult) => resultForAi({ result, made: null }, "en").tables.flatMap((t) => t.rows.map((r) => [r.label, r.cells.filter((c) => c && !/^[<.]/.test(c)).length] as const));
    // The only one of the laboratory by night: the constant and the night are the score of 91.93.
    for (const name of ["linked", "linked_blocks", "linked_nested", "linked_missing", "linked_mediation", "linked_growth"]) {
      const rows = estimates(results[name]).filter(([label]) => /(^|: |^Step 2.*)(\(Constant\)|constant|Night|Office)$|: at the start$|^At the start$/i.test(label) && !/^Step 1/.test(label));
      expect(rows.length, name).toBeGreaterThan(2);
      // How much people differ at the start, and how many went up or down, is said of groups of many.
      expect(rows.filter(([, n]) => n > 1).map(([label]) => label).filter((label) => !(name === "linked_growth" && /^(Lab|Office|Day|Night)$/.test(label))), name).toEqual([]);
    }
    // The only boy of the laboratory: four averages, one of which is his score.
    expect(JSON.stringify(resultForAi({ result: results.linked_moderation, made: null }, "en"))).not.toMatch(/91\.93|55\.2|36\.\d/);
    expect(resultForAi({ result: results.linked_nested, made: null }, "en").tables.flatMap((t) => t.rows).filter((r) => r.label === "Night").map((r) => r.cells.filter((c) => /\d\d\./.test(c)).length)).toEqual([0, 0]);
    expect(rowOf("linked_ask", "The difference", "Difference")[0]).toBe("");
    for (const name of Object.keys(results).filter((n) => n.startsWith("linked"))) for (const locale of LOCALES) expect(resultForAi({ result: results[name], made: null }, locale).notes.join(" "), name).not.toMatch(/B = -?\d|3[67]\.\d|86\.\d/);
    // What the third column adds is no number of this person.
    expect(resultForAi({ result: results.linked_mediation, made: null }, "en").tables.flatMap((t) => t.rows).filter((r) => r.label === "Far").map((r) => r.cells[0])).toContain("0.300");
    // Somebody else is there too, so the numbers are those of many.
    expect(rowOf("unlinked", "Coefficients", "Girls")[0]).toBe("-4.723");
  });

  it("is found as the only one with a value in a column of numbers", () => {
    const row = (label: string) => rowOf("one_among_zeros", "Coefficients", label)[0];
    expect([row("(Constant)"), row("Among zeros")]).toEqual(["", ""]);
    expect(Number(row("Score"))).not.toBe(0);
  });

  it("is found in a question about a column of numbers, and by the expected counts of the groups", () => {
    const { tables, notes } = resultForAi({ result: results.ask_among_zeros, made: null }, "en");
    expect(JSON.stringify([tables, notes])).not.toMatch(/91\.8|54\.80|37\.03/);
    // The question is about Score, which this person does not hold, though they hold two others in the same model.
    expect(rowOf("linked_ask_other", "The difference", "Difference")[0]).toBe("0.248");
    // The expected counts of the four groups and the number of people in them give 37 back.
    const scenes = (result: DataAnalysisResult) => result.tables.find((t) => t.id === "count_scenes")!.rows.map((r) => r.cells[1]);
    const same = (name: string) => scenes(withOtherNumbers(results[name])).map((v, i) => v === scenes(results[name])[i]);
    expect([same("linked_counts"), same("counts")]).toEqual([[false, false, false, false], [true, false, true]]);
    for (const locale of LOCALES) expect(resultForAi({ result: results.linked_counts, made: null }, locale).notes.join(" ")).not.toMatch(/19\.7|1\.07|18\.5|0\.05\d/);
  });

  it("is not taken for safe in a model that was saved before such people were looked for", () => {
    const { unlinked, linked } = results;
    for (const saved of [linked, unlinked]) {
      const before = { ...saved, notes: saved.notes.filter((n) => n.code !== "one_person_holds"), saidByOne: saved.saidByOne!.filter((l) => !l.key.includes("|")) };
      const rows = resultForAi({ result: before, made: null }, "en").tables.find((t) => t.title === "Coefficients")!.rows;
      expect(rows.filter((r) => /^(\(Constant\)|Office|Night|Girls)$/.test(r.label)).map((r) => r.cells[0])).toEqual(["", "", ""]);
    }
    // One grouping alone ties nothing together.
    const alone = { ...results.regression, saidByOne: [{ key: "V1", names: ["Imam"] }] };
    expect(resultForAi({ result: alone, made: null }, "en").tables.find((t) => t.title === "Coefficients")!.rows[0].cells[0]).toBe("55.193");
  });

  it("is named by the columns alone, so that no answer of many people gets another name", () => {
    const { linked } = results;
    const without = { ...linked, saidByOne: linked.saidByOne!.filter((l) => !l.key.includes("|")) };
    const words = { one: () => "ONE", unknown: () => "UNKNOWN", own: () => "OWN" };
    const [a, b] = [linked, without].map((result) => withoutRareAnswers({ result, made: null }, words));
    expect(a.names).toEqual(b.names);
    expect({ ...a.result, saidByOne: [] }).toEqual({ ...b.result, saidByOne: [] });
    expect(resultForAi({ result: linked, made: null }, "en").tables.flatMap((t) => t.rows.map((r) => r.label))).toEqual(expect.arrayContaining(["Night", "Office"]));
  });

  it("does not empty the effects of a cause in which nobody stands alone", () => {
    const held = { ...results.cause_map_first, notes: [{ code: "reference_group", detail: { key: "V15=1", names: ["Man"] } }] } as DataAnalysisResult;
    const effect = (result: DataAnalysisResult) => resultForAi({ result, made: null }, "en").tables[0].rows[0].cells[0];
    expect(effect(held)).toBe("-37.133");
    expect(effect(results.cause_map_first)).toBe("");
  });

  it("is looked for in the models of older versions, which do not count the people", () => {
    for (const name of ["regression", "regression_first", "regression_more", "ask", "ask_first", "mediation_first", "counts"]) for (const locale of LOCALES) {
      const result = { ...results[name], saidByOne: undefined };
      expect(JSON.stringify(resultForAi({ result, made: null }, locale)).match(/17\.37|91\.93|88\.8|\b37\.000|3[67]\.\d{3}/g), `${name} ${locale}`).toBeNull();
    }
  });

  it("leaves the tables of older versions that are no models as they were", () => {
    const { item_table } = results;
    expect(resultForAi({ result: { ...item_table, saidByOne: undefined }, made: null }, "en").tables).toEqual(resultForAi({ result: item_table, made: null }, "en").tables);
  });

  it("does not empty the row of another question with the same name", () => {
    const { tables } = resultForAi({ result: (one as unknown as Record<string, DataAnalysisResult>).regression, made: null }, "en");
    const yes = tables.find((t) => t.title === "Coefficients")!.rows.filter((r) => r.label === "Yes").map((r) => r.cells[0]);
    expect(yes).toEqual(["", "0.130"]);
  });

  it("is seen where the people are counted along a row, or as the only answer of a column", () => {
    const table = (columns: string[], rows: [string, (number | null)[]][]) => ({ id: "t", subject: null, columns: columns.map((key) => ({ key, names: [] })), rows: rows.map(([key, cells]) => ({ label: { key, names: [] }, cells })) });
    const changed = (t: unknown) => withOtherNumbers({ ...results.regression, saidByOne: [], notes: [], tables: [t] } as unknown as DataAnalysisResult).tables[0].rows.map((r) => r.cells);
    expect(changed(table(["n|V1=1", "mean|V1=1", "n|V1=2", "mean|V1=2"], [["V4", [1, 5, 30, 6]]]))).toEqual([[1, expect.not.closeTo(5), 30, 6]]);
    expect(changed(table(["V4", "V5"], [["valid", [1, 30]], ["mean", [5, 6]]]))).toEqual([[1, 30], [expect.not.closeTo(5), 6]]);
  });

  it("is looked for in the results behind one table", () => {
    const [source] = itemsOf({ regression_first: results.regression_first });
    const joined = { ...source, id: "table", result: { ...results.turning_first, tables: [], notes: [], saidByOne: [], joined: { sources: [{ id: source.id, name: "Model 1", result: source.result }], picked: {}, digits: null, title: "", note: "" } } } as unknown as AnalysisItem;
    const written = fromStudy(null, [joined], "en", [], (study) => [JSON.stringify((study.items[0] as AnalysisItem).result.joined!.sources[0].result.tables)], (text, other) => (text[0] === other[0] ? text : ["another"]));
    expect(written).toEqual(["another"]);
  });

  it("changes neither the decisions nor the questions", () => {
    const items = itemsOf({ ...results, ...(one as unknown as Record<string, DataAnalysisResult>) });
    const chapter = chapterOf(items);
    for (const locale of LOCALES) {
      const study = studyWithoutRare(chapter, items, locale);
      expect(entriesOf(study.chapter!, study.items, locale).map((e) => e.decision)).toEqual(entriesOf(chapter, items, locale).map((e) => e.decision));
      expect(questionsForAi(chapter, items, locale).map((q) => q.id)).toEqual(vivaQuestions(items, chapter, locale).map((q) => q.id));
    }
  });

  it("costs nothing where nobody stands alone, and never changes what is saved", () => {
    const { welch } = sample as unknown as Record<string, DataAnalysisResult>;
    expect(withOtherNumbers(welch)).toBe(welch);
    const before = JSON.stringify(results);
    for (const result of Object.values(results)) withOtherNumbers(result);
    expect(JSON.stringify(results)).toBe(before);
  });
});
