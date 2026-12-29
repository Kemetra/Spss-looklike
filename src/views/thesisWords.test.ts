import { describe, expect, it } from "vitest";
import { READY_TERMS } from "../i18n/words";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, decide, resolve, tableKeys, type Chapter } from "./chapter";
import { buildChapter } from "./chapterReport";
import { figureWords } from "./figureWords";
import { findingsOf } from "./findings";
import type { AnalysisItem } from "./outputs";
import { readOutputs } from "./outputs";
import { NO_PAPERS } from "./papers";
import { NO_BOARD, mineOf, newQuestion } from "./priorStudies";
import sample from "./testData/sampleResults.json";
import { AS_IS, NO_WORDS, boardIn, chapterIn, clashesIn, fileLocales, itemsIn, linesOf, missingIn, namesIn, readWords, reportWith, sayIn, setName, setNames, termsFor, translated, type ThesisWords } from "./thesisWords";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const item = (id: string, patch: Partial<AnalysisItem> = {}): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: results[id], ...patch });
const words = (patch: Partial<ThesisWords>): ThesisWords => ({ ...NO_WORDS, ...patch });
const foundIn = (items: AnalysisItem[], chapter: Chapter | null = null) => namesIn({ items, chapter, papers: NO_PAPERS, prior: NO_BOARD, viva: {}, comments: [], data: null });
/** A translation for every name, that no other text holds. */
const allNames = (items: AnalysisItem[]) => words({ names: foundIn(items).map((f, i) => ({ name: f.name, ar: `«اسم${i}»`, en: `<name${i}>` })) });
const look = DEFAULT_LOOK;

describe("names in both languages", () => {
  it("change every name of a result, and none of its numbers", () => {
    const left: string[] = [];
    for (const [id, result] of Object.entries(results)) {
      const book = allNames([item(id)]);
      for (const locale of ["ar", "en"] as const) {
        const [was, is] = [result, translated(result, sayIn(book, locale))].map((r) => buildReport(r, locale));
        expect(is.tables.map((t) => t.numbers), id).toEqual(was.tables.map((t) => t.numbers));
        expect(is.tables.map((t) => t.rows.length), id).toEqual(was.tables.map((t) => t.rows.length));
        const [f, g] = [result, translated(result, sayIn(book, locale))].map((r) => findingsOf(r, locale).map(({ key, clear, sign, main }) => ({ key, clear, sign, main })));
        expect(g, id).toEqual(f);
        const text = JSON.stringify(is);
        for (const { name } of foundIn([item(id)])) if (name.length > 4 && /[\s_\d]/.test(name) && text.includes(name)) left.push(`${id} ${locale}: ${name}`);
      }
    }
    expect(left).toEqual([]);
  });

  it("leave the saved result as it was", () => {
    const before = JSON.stringify(results.welch);
    itemsIn([item("welch")], allNames([item("welch")]), "ar");
    expect(JSON.stringify(results.welch)).toBe(before);
  });

  it("stay as written where two would read the same, and say so", () => {
    const [a, b] = foundIn([item("correlation")]).map((f) => f.name);
    const book = words({ names: [{ name: a, ar: "الرضا", en: "" }, { name: b, ar: "الرضا", en: "" }] });
    const shown = JSON.stringify(itemsIn([item("correlation")], book, "ar"));
    expect(shown).toContain(a);
    expect(shown).toContain(b);
    expect(shown).not.toContain("الرضا\"");
    expect(clashesIn([item("correlation")], book, "ar").sort()).toEqual([a, b].sort());
    expect(clashesIn([item("correlation")], book, "en")).toEqual([]);
  });

  it("are missing only for the language that they are not written in", () => {
    const found = foundIn([item("welch", { title: "Satisfaction by group" })]);
    expect(missingIn(found, NO_WORDS, "en").some((f) => f.name === "Satisfaction by group")).toBe(false);
    expect(missingIn(found, NO_WORDS, "ar").some((f) => f.name === "Satisfaction by group")).toBe(true);
    const book = setName(NO_WORDS, "Satisfaction by group", "ar", "الرضا حسب المجموعة");
    expect(missingIn(found, book, "ar").some((f) => f.name === "Satisfaction by group")).toBe(false);
    expect(setName(book, "Satisfaction by group", "ar", " ").names).toEqual([]);
  });
});

describe("the chapter in the other language", () => {
  const h = (text: string, id: string, skip: string[] = []) => ({ id: text, text, kind: "research" as const, comment: "تعليقي", results: [{ itemId: id, findings: null, expected: null, skip }] });

  it("keeps every decision, the findings under it and the tables that were left out", { timeout: 30_000 }, () => {
    for (const id of Object.keys(results)) {
      const items = [item(id)];
      const names = results[id].tables.flatMap((t) => t.rows.flatMap((r) => r.label.names));
      const chapter: Chapter = { ...NEW_CHAPTER, hypotheses: [h(`There is a relationship between ${[...new Set(names)].slice(0, 2).join(" and ")}`, id, tableKeys(results[id]).slice(0, 1))] };
      const book: ThesisWords = { ...allNames(items), names: [...allNames(items).names, { name: chapter.hypotheses[0].text, ar: "توجد علاقة", en: "" }] };
      const other = chapterIn(chapter, items, book, "ar");
      const others = itemsIn(items, book, "ar");
      expect(other.hypotheses[0].text).toBe("توجد علاقة");
      const [was, is] = [resolve(chapter.hypotheses[0].results, items, chapter.hypotheses[0].text, "ar", "research"), resolve(other.hypotheses[0].results, others, other.hypotheses[0].text, "ar", "research")];
      expect(is[0].chosen.map((f) => f.key), id).toEqual(was[0].chosen.map((f) => f.key));
      expect(decide("research", is, other.hypotheses[0].text), id).toEqual(decide("research", was, chapter.hypotheses[0].text));
      const tables = (c: Chapter, all: typeof others) => buildChapter(c, all, look, "ar").blocks!.filter((b) => b.type === "table").length;
      expect(tables(other, others), id).toBe(tables(chapter, items));
    }
  });
});

describe("earlier studies in the other language", () => {
  it("still know which question they were judged under", () => {
    for (const id of ["welch", "correlation", "regression"]) {
      const items = [item(id)];
      const question = newQuestion(items[0], findingsOf(results[id], "en")[0], "q");
      const book = allNames(items);
      const board = boardIn({ studies: [], questions: [question] }, items, book, "ar");
      expect(mineOf(board.questions[0], itemsIn(items, book, "ar"), "ar")?.changed, id).toBe(false);
    }
  });
});

describe("the supervisor's words", () => {
  const ar = (terms: ThesisWords["terms"], names: string[] = []) => termsFor(words({ terms }), "ar", names);

  it("replace whole words, also after the letters that join them", () => {
    const say = ar([{ from: "المحور", to: "البعد" }, { from: "محور", to: "بعد" }]);
    expect(say("المحور والمحور بالمحور للمحور وللمحور كالمحور")).toBe("البعد والبعد بالبعد للبعد وللبعد كالبعد");
    expect(say("محور لمحور ومحور محورين المحورية")).toBe("بعد لبعد وبعد محورين المحورية");
  });

  it("are exchanged once, even when one holds the other", () => {
    expect(ar([{ from: "المتوسط", to: "المتوسط الحسابي" }])("المتوسط أعلى من المتوسط")).toBe("المتوسط الحسابي أعلى من المتوسط الحسابي");
    const swap = termsFor(words({ terms: [{ from: "item", to: "axis" }, { from: "axis", to: "item" }] }), "en");
    expect(swap("Item and axis")).toBe("Axis and item");
  });

  it("leave what the person wrote", () => {
    const say = ar([{ from: "المحور", to: "البعد" }], ["المحور الأول", "سطر\nدرجة المحور عالية"]);
    expect(say("متوسط المحور الأول في المحور")).toBe("متوسط المحور الأول في البعد");
    expect(say("درجة المحور عالية")).toBe("درجة المحور عالية");
  });

  it("do nothing in the other language or while they are half written", () => {
    expect(ar([{ from: "axis", to: "dimension" }])).toBe(AS_IS);
    expect(ar([{ from: "المحور", to: " " }, { from: "", to: "x" }])).toBe(AS_IS);
  });

  it("never touch numbers or code", () => {
    const say = termsFor(words({ terms: [{ from: "mean", to: "average" }] }), "en");
    const report = reportWith({ locale: "en", title: "The mean", paragraphs: [], tables: [{ title: "Mean", headers: ["", "Mean"], rows: [["a", "3.4"]], numbers: [[3.4]] }], footnotes: [], blocks: [{ type: "code", text: "mean(x)" }] }, say);
    expect(report.title).toBe("The average");
    expect(report.tables[0]).toEqual({ title: "Average", headers: ["", "Average"], rows: [["a", "3.4"]], numbers: [[3.4]] });
    expect(report.blocks).toEqual([{ type: "code", text: "mean(x)" }]);
  });

  it("that are offered are words that the app writes", () => {
    for (const locale of ["ar", "en"] as const) {
      const all = Object.values(results).map((r) => {
        const report = buildReport(r, locale);
        return JSON.stringify([report, report.figures?.map((f) => figureWords(f, locale))]);
      }).join("\n");
      for (const [[from, to]] of READY_TERMS[locale]) expect(termsFor(words({ terms: [{ from, to }] }), locale)(all) !== all, from).toBe(true);
    }
  });
});

describe("saving", () => {
  it("opens older files without them, and leaves out what cannot be read", () => {
    const file = { items: [], work: null };
    expect(readOutputs(file)?.words).toEqual(NO_WORDS);
    expect(readWords({ language: "fr", names: [{ name: "a", ar: "ا" }, { name: "a", ar: "ب" }, { name: 3 }, null], terms: "x" })).toEqual({ language: "screen", names: [{ name: "a", ar: "ا", en: "" }], terms: [] });
  });

  it("follows the screen until a language is chosen", () => {
    expect(fileLocales("screen", "ar")).toEqual(["ar"]);
    expect(fileLocales("en", "ar")).toEqual(["en"]);
    expect(fileLocales("both", "ar")).toEqual(["ar", "en"]);
  });
});

describe("a column pasted from a sheet", () => {
  it("fills the names under one another, and leaves the rest and the other language as they are", () => {
    const before = setName(setName(NO_WORDS, "العمر", "en", "Age"), "النوع", "ar", "الجنس");
    const lines = linesOf("Gender\tx\r\n\r\nPlace\r\n");
    expect(lines).toEqual(["Gender", "", "Place"]);
    const after = setNames(before, ["النوع", "الوظيفة"], "en", lines);
    expect(after.names).toEqual([{ name: "العمر", ar: "", en: "Age" }, { name: "النوع", ar: "الجنس", en: "Gender" }]);
  });
});
