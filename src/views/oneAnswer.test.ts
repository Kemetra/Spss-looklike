import { describe, expect, it } from "vitest";
import { aiText } from "../i18n/ai";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { answerTask } from "./askStudy";
import { NEW_CHAPTER, type Chapter, type ChapterChange, type LinkedResult } from "./chapter";
import { entriesOf } from "./chapterEntries";
import { chapterForAi, chapterReport } from "./chapterFile";
import type { AnalysisItem, OutputItem } from "./outputs";
import { withoutRareAnswers, wordsOf } from "./ownWords";
import { paragraphsOf } from "./ReviewPanel";
import { resultForAi, resultsForAi, studyWithoutRare } from "./resultsForAi";
import { questionsForAi } from "./questionsForAi";
import kept from "./testData/oneAnswer.json";
import { vivaQuestions } from "./viva";

/** Real results of the app on invented people: one is an imam, one answered "No" where the others said "Yes" or "Perhaps", and one is 91 years old (`one_answer_tests.rs`). */
const results = kept as unknown as Record<string, DataAnalysisResult>;
const NAMES = Object.keys(results);
const LOCALES = ["en", "ar"] as const;
const item = (result: DataAnalysisResult, made: AnalysisItem["made"] = null) => ({ result, made });
/** The answers that the engine counted once. */
const saidOf = (result: DataAnalysisResult) => result.saidByOne!.filter((l) => l.names.length > 0);
const old = ({ saidByOne: _, ...result }: DataAnalysisResult): DataAnalysisResult => result;
/** The same result with another word for an answer, in the labels alone. */
const renamed = (result: DataAnalysisResult, from: string, to: string): DataAnalysisResult => JSON.parse(JSON.stringify(result).replaceAll(`"${from}"`, `"${to}"`));
const sent = (result: DataAnalysisResult, locale: "en" | "ar", made: AnalysisItem["made"] = null) => JSON.stringify(resultForAi(item(result, made), locale));
const instead = (locale: "en" | "ar") => ({ one: aiText[locale].oneAnswer, unknown: aiText[locale].unknownAnswer, own: aiText[locale].ownAnswer });

describe("an answer that only one person gave", () => {
  it("does not reach the assistant from any analysis", () => {
    expect(NAMES.length).toBeGreaterThan(10);
    for (const name of NAMES) for (const locale of LOCALES) {
      const text = sent(results[name], locale);
      expect(text, name).not.toMatch(name === "regression_codes" ? /Imam|\b91\b/ : /Imam/);
      const hidden = saidOf(results[name]).length > 0;
      expect(text.includes(aiText[locale].ownAnswersOut), name).toBe(hidden);
      if (hidden) expect(text, name).toMatch(locale === "en" ? /\[an answer of one person/ : /\[إجابة شخص واحد/);
      // It is known how many people gave the others.
      expect(text, name).not.toContain(aiText[locale].unknownAnswers);
    }
  });

  it("leaves the sentences as they are when the answer is a word of the language", () => {
    // Those where the imam is the only one, so that one word stands for all of them.
    const alone = NAMES.filter((name) => saidOf(results[name]).length === 1 && saidOf(results[name])[0].names[0] === "Imam");
    expect(alone.length).toBeGreaterThan(6);
    for (const name of alone) for (const locale of LOCALES) for (const word of ["No", "Not", "significant", "one", "لا", "ليست"]) {
      const { result } = withoutRareAnswers(item(renamed(results[name], "Imam", word)), instead(locale));
      const same = renamed(results[name], "Imam", aiText[locale].oneAnswer(null));
      expect(buildReport(result, locale), `${name} ${word}`).toEqual(buildReport({ ...same, saidByOne: [] }, locale));
    }
  });

  it("keeps an answer of the same words that many people gave to another question", () => {
    const text = JSON.parse(sent(results.descriptives, "en")) as { tables: { title: string; rows: { label: string }[] }[] };
    const labels = (title: string) => text.tables.filter((t) => t.title.includes(title)).flatMap((t) => t.rows.map((r) => r.label));
    expect(labels("Member")).toContain("No");
    expect(labels("Smokes")).not.toContain("No");
  });

  it("stays where the person gave the answers numbers, because they are choices", () => {
    const made = { work: { columns: ["Job", "Smokes"], preparation: { codings: [{ columns: ["V1"], answers: [] }] } }, request: {} } as unknown as AnalysisItem["made"];
    expect(sent(results.regression, "en", made)).toContain("Imam");
  });

  it("is hidden in a result of an older version too, with every answer whose count it does not tell", () => {
    for (const locale of LOCALES) {
      const counted = sent(old(results.descriptives), locale);
      expect(counted).not.toContain("Imam");
      expect(counted).toContain("Nurse");
      expect(counted).not.toContain(aiText[locale].unknownAnswers);
      const silent = sent(old(results.regression), locale);
      expect(silent).not.toMatch(/Imam|Nurse/);
      expect(silent).toContain(aiText[locale].unknownAnswers);
      expect(sent(old(results.regression_plain), locale)).toContain("First");
    }
  });

  it("is hidden where its one person was left out of everything", () => {
    const { regression_plain: plain } = results;
    const result = { ...plain, preparation: { ...plain.preparation, excluded: { total: 3, rows: [], answers: [{ column: "Job", text: "Mayor", count: 1 }, { column: "Job", text: "Porter", count: 2 }] } } };
    for (const locale of LOCALES) {
      expect(sent(result, locale)).not.toContain("Mayor");
      expect(sent(result, locale)).toContain("Porter");
    }
  });

  it("leaves out the name of the file also where it holds the answer", () => {
    for (const locale of LOCALES) expect(sent({ ...results.regression, fileName: "Imam study.csv" }, locale)).not.toMatch(/Imam|study\.csv/);
  });

  it("is hidden in an older answer to a question that names its groups nowhere else", () => {
    const { ask } = results;
    const bare = { ...old(ask), tables: [], notes: [], factors: [] };
    expect(ask.question?.groups).toBe(true);
    for (const locale of LOCALES) expect(JSON.stringify(withoutRareAnswers(item(bare), instead(locale)).result.question)).not.toMatch(/Imam|Nurse/);
  });

  it("stays among the points of a scale and the options that people compare", () => {
    const { descriptives } = results;
    for (const analysis of ["item_table", "preferences"] as const) expect(withoutRareAnswers(item({ ...descriptives, analysis }), instead("en")).hidden).toBe(false);
    const points = Array.from({ length: 20 }, (_, i) => ({ key: `count|V1=${i + 1}`, names: [`Point ${i + 1}`] }));
    const long = { ...descriptives, analysis: "item_table", tables: [{ id: "item_counts:S1", subject: null, columns: points, rows: [{ label: { key: "V1", names: ["Job"] }, cells: points.map(() => 6) }] }] } as unknown as DataAnalysisResult;
    expect(wordsOf(item(long), { clear: new Set(), written: new Set() }).words).toEqual([]);
    const made = { work: { columns: ["Job", "Smokes"], preparation: { codings: [], axes: [{ items: ["V1"] }] } }, request: {} } as unknown as AnalysisItem["made"];
    expect(sent(descriptives, "en", made)).toContain("Imam");
    expect(sent(descriptives, "en", made)).toContain(aiText.en.oneAnswer(null));
  });
});

describe("the sentences that the app writes about a study", () => {
  const items = NAMES.map((name) => ({ kind: "analysis", id: name, addedAt: "2026-12-29T00:00:00Z", title: null, made: null, earlier: [], result: results[name] })) as unknown as AnalysisItem[];
  const link = (itemId: string): LinkedResult => ({ itemId, findings: null, expected: null, skip: [] });
  const change = { id: "c", at: "2026-12-29T00:00:00Z", data: null, request: "", why: "", seen: true, people: { before: 121, after: 118 }, back: [], scales: [], added: [], replaced: [], described: [], again: [], before: null, after: null } as unknown as ChapterChange;
  const chapter: Chapter = {
    ...NEW_CHAPTER,
    before: [link("descriptives")],
    hypotheses: NAMES.filter((n) => n !== "descriptives").map((n) => ({ id: n, text: `There is an effect in ${n}`, kind: "research", results: [link(n)], comment: "" })),
    changes: [{ ...change, out: [{ column: "Job", text: "Mayor", count: 1 }, { column: "Job", text: "Porter", count: 2 }], joined: [{ column: "Job", texts: ["Baker", "Smith"], to: "Other" }] }],
  };

  it("give the examiner the same questions without such an answer", () => {
    for (const locale of LOCALES) {
      const all = vivaQuestions(items, chapter, locale);
      const read = questionsForAi(chapter, items, locale);
      expect(JSON.stringify(all)).toContain("Imam");
      expect(JSON.stringify(read)).not.toContain("Imam");
      expect(read.map((q) => q.id)).toEqual(all.map((q) => q.id));
    }
  });

  it("give the review a chapter without such an answer, with the same decisions", () => {
    const beside = { standing: () => null, stale: new Set<string>() };
    for (const locale of LOCALES) {
      const words = { language: "screen", names: [], terms: [] } as const;
      const whole = chapterReport(chapter, items, words as never, DEFAULT_LOOK, locale, beside);
      const read = chapterForAi(chapter, items, words as never, DEFAULT_LOOK, locale, beside);
      expect(paragraphsOf(whole).join("\n")).toMatch(/Imam[^]*Mayor|Mayor[^]*Imam/);
      expect(paragraphsOf(read).join("\n")).not.toMatch(/Imam|Mayor|Baker|Smith/);
      expect(paragraphsOf(read).join("\n")).toContain("Porter");
      // Only what rests on such an answer is missing.
      const [all, left] = [paragraphsOf(whole), new Set(paragraphsOf(read))];
      expect(all.filter((x) => !left.has(x) && !/Imam|Mayor|Baker|“No”|«No»|: No|, No|، No|91|3\.359|people\.csv/.test(x))).toEqual([]);
      const study = studyWithoutRare(chapter, items, locale);
      const decisions = (c: Chapter, of: OutputItem[]) => entriesOf(c, of, locale).map((e) => e.decision);
      expect(decisions(study.chapter!, study.items)).toEqual(decisions(chapter, items));
    }
  });

  it("name no written answer, also where several people gave it", () => {
    const letters = [..."ABCDEFGHIJKLMNOPQRST"].map((x) => `Craft${x}`);
    /** The job as twenty written answers: each label for the imam stands for all of them. */
    const many = (result: DataAnalysisResult): DataAnalysisResult => {
      const own = (key: string) => /(^|[|~])V1=2(\||$)/.test(key);
      const as = <T extends { key: string; names: string[] }>(l: T, i: number): T => ({ ...l, key: l.key.replace("V1=2", `V1=${i + 20}`), names: l.names.map((n) => (n === "Imam" ? letters[i] : n)) });
      const swap = (text: string) => (text === "Imam" ? letters[0] : text);
      return {
        ...result,
        saidByOne: [],
        tables: result.tables.map((t) => ({ ...t, columns: t.columns.map((c) => (own(c.key) ? as(c, 0) : c)), rows: t.rows.flatMap((r) => (own(r.label.key) ? letters.map((_, i) => ({ ...r, label: as(r.label, i) })) : [r])) })),
        printout: [],
        notes: result.notes.map((n) => ({ ...n, detail: { ...n.detail, names: n.detail.names.map(swap) } })),
        ...(result.factors && { factors: result.factors.map((f) => (f.key === "V1" ? { ...f, groups: [...f.groups.filter((g) => g.text !== "Imam"), ...letters.map((text, i) => ({ value: i + 20, text }))] } : f)) }),
        ...(result.question && { question: { ...result.question, from: swap(result.question.from), to: swap(result.question.to) } }),
        ...(result.shake && { shake: { ...result.shake, focal: result.shake.focal.map(swap) } }),
        preparation: { ...result.preparation, excluded: { total: 2, rows: [], answers: [{ column: "Job", text: "CraftZ", count: 2 }] } },
      };
    };
    for (const name of ["regression", "blocks", "counts"]) for (const locale of LOCALES) {
      const own = [{ ...items[0], id: name, result: many(results[name]) }] as AnalysisItem[];
      const alone: Chapter = { ...NEW_CHAPTER, hypotheses: [{ id: "h", text: "The result depends on the work", kind: "research", results: [link(name)], comment: "" }] };
      const study = studyWithoutRare(alone, own, locale);
      const chapterSaid = paragraphsOf(chapterForAi(alone, own, { language: "screen", names: [], terms: [] } as never, DEFAULT_LOOK, locale, { standing: () => null, stale: new Set<string>() }));
      expect(JSON.stringify(buildReport(own[0].result, locale)), name).toContain("Craft");
      expect(sent(own[0].result, locale).match(/.{60}Craft\w.{20}/g) ?? [], name).toEqual([]);
      expect(JSON.stringify(vivaQuestions(study.items, study.chapter, locale)), name).not.toContain("Craft");
      expect(chapterSaid.join("\n"), name).not.toContain("Craft");
    }
  });

  it("name nothing of it in the notes of the results behind one table", () => {
    const { regression } = results;
    const behind = { ...regression, fileName: "Village study.sav", preparation: { ...regression.preparation, mended: [{ type: "same", column: "Job", texts: ["Mufti", "Judge"], to: "Other", grouped: true }] } } as DataAnalysisResult;
    const one = { ...items[0], id: "one", result: behind };
    const table = { ...items[0], id: "table", result: { ...behind, tables: [], joined: { sources: [{ id: "one", name: "Model 1", result: behind }], picked: {}, digits: null, title: "", note: "" } } } as unknown as AnalysisItem;
    for (const locale of LOCALES) expect(JSON.stringify(studyWithoutRare(null, [one, table], locale).items)).not.toMatch(/Imam|Mufti|Judge|Village/);
  });

  it("name no answer in people's own words, no single cell and no file", () => {
    const letters = [..."ABCDEFGHIJKLMNOPQRST"].map((x) => `Craft${x}`);
    const { regression } = results;
    const factor = regression.tables.flatMap((t) => t.rows).find((r) => r.label.names.includes("Imam"))!;
    const wide = {
      ...regression,
      fileName: "Village study.sav",
      sheet: "Mosques",
      tables: regression.tables.map((t) => ({ ...t, rows: t.rows.flatMap((r) => (r.label.key === factor.label.key ? letters.map((x, i) => ({ ...r, label: { key: `V1=${i + 20}`, names: r.label.names.map((n) => (n === "Imam" ? x : n)) } })) : [r])) })),
      saidByOne: letters.map((x) => ({ key: "V1", names: [x] })),
      preparation: { ...regression.preparation, mended: [{ type: "same", grouped: true, column: "Job", texts: ["Mufti", "Judge"], to: "Other" }] },
    } as unknown as DataAnalysisResult;
    const own = [{ ...items[0], id: "wide", result: wide }] as AnalysisItem[];
    const alone: Chapter = { ...NEW_CHAPTER, hypotheses: [{ id: "h", text: "The result depends on the work", kind: "research", results: [link("wide")], comment: "" }] };
    const beside = { standing: () => null, stale: new Set<string>() };
    for (const locale of LOCALES) {
      const words = { language: "screen", names: [], terms: [] } as never;
      const study = studyWithoutRare(alone, own, locale);
      const read = [JSON.stringify(vivaQuestions(study.items, study.chapter, locale)), paragraphsOf(chapterForAi(alone, own, words, DEFAULT_LOOK, locale, beside)).join("\n")];
      const whole = [JSON.stringify(vivaQuestions(own, alone, locale)), paragraphsOf(chapterReport(alone, own, words, DEFAULT_LOOK, locale, beside)).join("\n")];
      expect(whole[0]).toMatch(/Craft/);
      expect(whole[1]).toMatch(/Craft/);
      expect(whole.join()).toContain("Village study.sav");
      for (const text of read) expect(text).not.toMatch(/Craft|Mufti|Judge|Village|Mosques/);
      expect(read.join()).toContain(aiText[locale].ownAnswer(1));
    }
  });

  it("tell a question about the study of a change without such an answer", () => {
    for (const locale of LOCALES) {
      const { changes } = answerTask("Why?", resultsForAi(items, locale), chapter, items, null, {} as never, locale);
      expect(changes.join("\n")).not.toMatch(/Mayor|Baker|Smith/);
      expect(changes.join("\n")).toContain("Porter");
    }
  });
});
