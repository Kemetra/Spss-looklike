import { describe, expect, it } from "vitest";
import { aiText } from "../i18n/ai";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, type Chapter } from "./chapter";
import { entriesOf } from "./chapterEntries";
import { chapterForAi, chapterReport } from "./chapterFile";
import { withOtherNumbers, withoutLoneDoubts } from "./oneAnswer";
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
  ["linked_agreement", /^The expected result for each pair|^النتيجة المتوقعة/, "543"],
  ["moderation_first", /Johnson-Neyman|جونسون-نيمان/, "88.800"],
  ["moderation_amount", /Johnson-Neyman|جونسون-نيمان/, "17.370"],
  ["turning_first", /^The points of the drawing|^نقاط الرسم/, "17.370"],
];
const LOCALES = ["en", "ar"] as const;
const WORDS = { language: "screen", names: [], terms: [] } as never;
const BESIDE = { standing: () => null, stale: new Set<string>() };

const itemsOf = (all: Record<string, DataAnalysisResult>) => Object.entries(all).map(([id, result]) => ({ id, kind: "analysis", title: null, result, made: null, addedAt: "", aiDraft: null, earlier: [] })) as unknown as AnalysisItem[];
const chapterOf = (items: AnalysisItem[]) => ({ ...NEW_CHAPTER, hypotheses: items.map(({ id }) => ({ id, text: "It matters", kind: "research", comment: "", results: [{ itemId: id, findings: null, expected: null, skip: [] }] })) }) as unknown as Chapter;
const rowOf = (name: string, table: string, label: string) => resultForAi({ result: results[name], made: null }, "en").tables.find((t) => t.title === table)!.rows.find((r) => r.label === label)!.cells;
const rowsWithEffect = (result: DataAnalysisResult) => resultForAi({ result, made: null }, "en").tables[0].rows.map((r) => r.cells.slice(0, 4).filter((c) => c !== "").length);
const plain = (s: string) => s.replace(/[\u200e\u200f\u2066-\u2069]/g, "");
const sentences = (texts: string[]) => texts.flatMap((t) => plain(t).split(/(?<=[.!?؟])\s+/));

describe("a person who stands alone", () => {
  it("is in the results that these tests rest on", () => {
    for (const number of ["17.37", "91.93", "543", "88.8", "77.7", "63.21"]) expect(JSON.stringify(lone)).toContain(number);
  });

  // One request in one language at a time: all of them together are too long for one test on a slow machine.
  const everybody = itemsOf(results);
  const study = chapterOf(everybody);
  it.each(LOCALES)("is told with none of their numbers in a request about a result (%s)", (locale) => {
      const sent = resultsForAi(everybody, locale).map(({ item, text }) => {
        const highest = HIGHEST.filter(([id]) => id === item.id);
        return { ...text, tables: text.tables.map((t) => ({ ...t, rows: t.rows.map((r) => [r.label, ...r.cells].filter((c) => !highest.some(([, title, value]) => title.test(t.title) && c === value))) })) };
      });
      expect(JSON.stringify(sent).match(LONE)).toBeNull();
  });
  it.each(LOCALES)("is told with none of their numbers in the examiner's questions (%s)", (locale) => {
    expect(JSON.stringify(vivaQuestions(everybody, study, locale)).match(LONE)).not.toBeNull();
    expect(JSON.stringify(questionsForAi(study, everybody, locale)).match(LONE)).toBeNull();
  });
  it.each(LOCALES)("is told with none of their numbers in a chapter (%s)", (locale) => {
    expect(paragraphsOf(chapterReport(study, everybody, WORDS, DEFAULT_LOOK, locale, BESIDE)).join("\n").match(LONE)).not.toBeNull();
    expect(paragraphsOf(chapterForAi(study, everybody, WORDS, DEFAULT_LOOK, locale, BESIDE)).join("\n").match(LONE)).toBeNull();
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
    for (const name of Object.keys(results).filter((n) => n.startsWith("linked") && n !== "linked_pairs")) for (const locale of LOCALES) expect(resultForAi({ result: results[name], made: null }, locale).notes.join(" "), name).not.toMatch(/B = -?\d|3[67]\.\d|86\.\d/);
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

  it("is found in each table that tells the same coefficients again", () => {
    const kept = (name: string, id: string) => {
      const [real, other] = [results[name], withOtherNumbers(results[name])].map((r) => r.tables.find((t) => t.id === id)!);
      const b = real.columns.findIndex((c) => c.key === "b");
      return real.rows.filter((r, i) => r.cells[b] === other.rows[i].cells[b]).map((r) => r.label.key);
    };
    // What if the missing results were lower or higher: the average of the others, and this person's distance from it.
    const moved = ["lower_1", "lower_half", "as_filled", "higher_half", "higher_1"].map((how) => `V4|${how}`);
    for (const name of ["missing_among_zeros", "linked_gaps"]) {
      for (const id of ["missing_coefficients", "missing_left_out"]) expect(kept(name, id), `${name} ${id}`).toEqual(["V4"]);
      expect(kept(name, "missing_if"), name).toEqual(moved);
    }
    // The factor of a map that is a column of numbers. Beside another factor the effect that holds this column constant is free of this person.
    for (const name of ["cause_map_among_zeros", "linked_map"]) expect(kept(name, "map_effect"), name).toEqual([]);
    expect(kept("cause_map_among_zeros", "hidden_cause")).toEqual([]);
    expect(kept("map_beside_zeros", "map_effect")).toEqual(["alone", "held"]);
    for (const name of ["missing_among_zeros", "linked_gaps", "cause_map_among_zeros", "linked_map"]) for (const locale of LOCALES) expect(JSON.stringify(resultForAi({ result: results[name], made: null }, locale)), name).not.toMatch(/3[67]\.\d/);
  });

  it("is found in the relationships of a column of numbers, which add up to what this person scored", () => {
    const same = (name: string, id: string, result = results[name]) => {
      const [real, other] = [result, withOtherNumbers(result)].map((r) => r.tables.find((t) => t.id === id)!);
      return real.rows.flatMap((r, i) => r.cells.flatMap((v, c) => (v !== null && v === other.rows[i].cells[c] ? [`${r.label.key} ${real.columns[c].key}`] : [])));
    };
    // Average + r × standard deviation × 80 / √81 is the score of 91.93.
    const [scores] = results.correlation_among_zeros.tables[0].rows.map((r) => r.cells as number[]);
    expect(scores[0] + (results.correlation_among_zeros.tables[1].rows[0].cells[0]! * scores[1] * 80) / 9).toBeCloseTo(91.93, 5);
    const older = (name: string) => ({ ...results[name], saidByOne: undefined });
    for (const name of ["correlation_among_zeros", "ranks_among_zeros"]) for (const result of [results[name], older(name)]) expect(same(name, "correlation_pairs", result), name).toEqual(["V5|V23 n"]);
    // The others keep theirs.
    const kept = ["V5|V4 r", "V5|V4 ci_low", "V5|V4 ci_high", "V5|V4 p", "V5|V4 p_holm", "V5|V4 n"];
    expect(same("correlations_among_zeros", "correlation_pairs")).toEqual([...kept, "V5|V23 n", "V4|V23 n"]);
    expect(same("correlations_among_zeros", "correlation_matrix")).toEqual(["V5 V5", "V5 V4", "V4 V5", "V4 V4", "V23 V23"]);
    // Adjusted for three tests, a p can be that of the pair before it.
    const { correlations_among_zeros: many } = results;
    const taken = { ...many, tables: many.tables.map((t) => ({ ...t, rows: t.rows.map((r) => (r.label.key === "V5|V4" && t.id === "correlation_pairs" ? { ...r, cells: r.cells.map((v, i) => (t.columns[i].key === "p_holm" ? 0.9 : v)) } : r)) })) };
    expect(same("", "correlation_pairs", taken)).not.toContain("V5|V4 p_holm");
    expect(same("linked_correlations", "correlation_pairs").filter((cell) => !cell.endsWith(" n"))).toEqual(kept.slice(0, -1));
    expect(same("partial_among_zeros", "partial_pairs")).toEqual(["V5|V23 df"]);
    // Held constant, this person is in the plain relationships and not in the others.
    expect(same("partial_beside_one", "partial_pairs").every((cell) => cell.endsWith(" df"))).toBe(true);
    for (const locale of LOCALES) for (const name of ["correlation_among_zeros", "partial_among_zeros"]) expect(resultForAi({ result: results[name], made: null }, locale).notes.join(" "), name).not.toMatch(/0?\.8[23]\d|p [=<]/);
    // Only an older result is looked through by its averages: where one person holds the lower number, and not where many people give the same spread or the average does not fit.
    const with2 = (mean: number, saidByOne?: unknown[]) => ({ ...results.correlation_among_zeros, saidByOne, tables: results.correlation_among_zeros.tables.map((t) => ({ ...t, rows: t.rows.map((r) => (r.label.key === "V23" && t.id === "correlation_descriptives" ? { ...r, cells: [mean, 1 / 9, 81] } : r)) })) }) as unknown as DataAnalysisResult;
    for (const mean of [80 / 81, 1 + 1 / 81]) expect(same("", "correlation_pairs", with2(mean))).toEqual(["V5|V23 n"]);
    expect(same("", "correlation_pairs", with2(0.5))).toHaveLength(5);
    expect(withOtherNumbers(with2(80 / 81, [{ key: "|", names: [] }]))).toEqual(with2(80 / 81, [{ key: "|", names: [] }]));
    // An ordinary result is the same object.
    for (const name of ["correlation", "correlations", "partial"]) {
      const { [name]: result } = sample as unknown as Record<string, DataAnalysisResult>;
      expect(withOtherNumbers(result)).toBe(result);
    }
  });

  it("is not told by the note that one person decides a relationship", () => {
    const { correlations_among_zeros: many } = results;
    const told = (key: string, code = "one_person_turns", result = many) => {
      const names = key.split("|").map((k) => many.tables[0].rows.find((r) => r.label.key === k)!.label.names[0]);
      const noted = { ...result, notes: [...result.notes, { code, detail: { key, names } }] };
      return LOCALES.map((locale) => /One person|one person is|شخص واحد وحده|استبعاد شخص واحد/.test(resultForAi({ result: noted, made: null }, locale).notes.join(" ").replace(/[^.؛]*(?:no check for|Looked for|لا يوجد في هذا)[^.]*\./g, "")));
    };
    // The coefficient of this pair goes to an assistant, and so does what is said against it.
    expect(told("V5|V4")).toEqual([true, true]);
    // Those of the column that one person holds stay here, with the note.
    for (const key of ["V5|V23", "V4|V23"]) for (const code of ["one_person_turns", "one_person_pulls", "one_person_holds"]) expect(told(key, code), key).toEqual([false, false]);
    // A sentence about several says only what is left, and leaves no part of a sentence behind.
    const pair = (key: string) => ({ code: "one_person_turns", detail: { key, names: key.split("|").map((k) => many.tables[0].rows.find((r) => r.label.key === k)!.label.names[0]) } });
    for (const locale of LOCALES) {
      const said = (...keys: string[]) => resultForAi({ result: { ...many, notes: [...many.notes, ...keys.map(pair)] }, made: null }, locale).notes;
      expect(said("V5|V4", "V5|V23", "V4|V23")).toEqual(said("V5|V4"));
      expect(said("V5|V23")).toEqual(said());
      // A chapter and the questions are written from the whole study. There a hidden pair keeps that its question is open, or the assistant would read a decision that the app does
      // not take, and nothing that says why or whose number it is.
      const study = (engine: number, ...notes: ReturnType<typeof pair>[]) => {
        const items = itemsOf({ many: { ...many, engine, notes: [...many.notes, ...notes] } as DataAnalysisResult });
        const added = (studyWithoutRare(null, items, locale).items[0] as AnalysisItem).result.notes.slice(many.notes.length);
        const text = [paragraphsOf(chapterForAi(chapterOf(items), items, WORDS, DEFAULT_LOOK, locale, BESIDE)), questionsForAi(chapterOf(items), items, locale)];
        return { codes: added.map((n) => `${n.code} ${n.detail.key}`), text: plain(JSON.stringify(text)) };
      };
      const noted = (key: string, code: string) => ({ ...pair(key), code });
      for (const engine of [14, 15]) {
        expect(study(engine, pair("V5|V4"), pair("V5|V23"), pair("V4|V23")).codes).toEqual(["one_person_turns V5|V4", "doubt_kept_here V5|V23", "doubt_kept_here V4|V23"]);
        const [none, turns, holds, pulls] = [study(engine), ...["one_person_turns", "one_person_holds", "one_person_pulls"].map((code) => study(engine, noted("V5|V23", code)))];
        // Which of the two notes it was cannot be told, and the third leaves nothing open.
        expect(holds).toEqual(turns);
        expect(pulls).toEqual(none);
        expect(turns.text).not.toBe(none.text);
        const ofOne = (text: string) => text.match(/one person|شخص واحد/gi)?.length ?? 0;
        expect(ofOne(turns.text)).toBeLessThanOrEqual(ofOne(none.text));
      }
    }
    // One person can hold a pair alone where the others have gaps, which nothing else in the result says.
    const { correlation } = sample as unknown as Record<string, DataAnalysisResult>;
    const detail = correlation.tables.find((t) => t.id === "correlation_pairs")!.rows[0].label;
    expect(withoutLoneDoubts({ ...correlation, notes: [...correlation.notes, { code: "one_person_holds", detail }] }).notes).toEqual(correlation.notes);
    expect(withoutLoneDoubts(correlation)).toBe(correlation);
    expect(withoutLoneDoubts(correlation, true)).toBe(correlation);
  });

  it("cannot be worked out from the same model with this person and without", () => {
    const { shakeRegression, checkup } = sample as unknown as Record<string, DataAnalysisResult>;
    /** The people of the ways: everybody, then those of the second and the third choice. */
    const ways = (...people: number[]) => {
      const [shake] = shakeRegression.tables;
      const rows = shake.rows.slice(0, people.length).map((r, i) => ({ ...r, cells: r.cells.map((v, c) => (shake.columns[c].key === "n" ? people[i] : (v ?? 0) + i / 7)) }));
      const result = { ...shakeRegression, tables: [{ ...shake, rows }, ...shakeRegression.tables.slice(1)] };
      const other = withOtherNumbers(result).tables[0].rows;
      return rows.map((r, i) => shake.columns.map((c) => c.key).filter((_, c) => r.cells[c] !== other[i].cells[c]));
    };
    const effect = ["estimate", "ci_low", "ci_high", "p"];
    expect(ways(120, 120, 119, 119)).toEqual([[], [], effect, effect]);
    // Two people less are the sum of two. The way between them would say it of each.
    expect(ways(120, 119, 118)).toEqual([[], effect, []]);
    expect(ways(120, 118, 119, 117)).toEqual([[], [], effect, effect]);
    expect(ways(120, 118, 115)).toEqual([[], [], []]);
    // One person with a gap is only in one way. The main one stays.
    expect(ways(120, 119, 121)).toEqual([[], effect, effect]);
    // The ways without the column of one person have this person in the model again. The others do not.
    const without = (name: string) => rowsWithEffect(results[name]);
    expect(without("shake_groups_with_last")).toEqual([4, 0, 0, 0]);
    expect(without("shake_with_zeros")).toEqual([4, 0, 0, 0]);
    // The p of the main way stays. Robust errors cannot be calculated beside one person.
    expect(without("shake_with_last")).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
    const looked = { ...shakeRegression, saidByOne: [{ key: "|", names: [] }] };
    expect(withOtherNumbers(looked)).toEqual(looked);
    const ends = checkup.tables.find((t) => t.id === "without_one")!;
    const kept = withOtherNumbers(checkup).tables.find((t) => t.id === "without_one")!.rows[0].cells;
    expect(ends.columns.map((c) => c.key).filter((_, i) => kept[i] !== ends.rows[0].cells[i])).toEqual(["b_lowest", "b_highest", "p_lowest", "p_highest"]);
    for (const locale of LOCALES) {
      const { tables, notes } = resultForAi({ result: { ...results.shake_first, saidByOne: [{ key: "|", names: [] }], notes: [] }, made: null }, locale);
      expect(tables[0].rows.map((r) => r.cells.filter((c) => /\d\d\.\d/.test(c)).length)).toEqual([3, 0, 0, 0]);
      expect(notes.join(" ")).not.toMatch(/37\.59|43\.37|31\.81/);
      const checked = JSON.stringify(resultForAi({ result: checkup, made: null }, locale));
      const [row] = checkup.tables.find((t) => t.id === "without_one")!.rows;
      expect(checked).toContain(row.cells[0]!.toFixed(3));
      for (const end of [row.cells[2]!, row.cells[3]!]) expect(checked).not.toContain(end.toFixed(3));
    }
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

  it("leaves out where a model for an answer in steps starts, because it lies around the answer of the one person", () => {
    // The two limits are -1.34 and 1.34: the person whom all others are compared with gave the answer between them.
    const limits = (name: string, result = results[name]) => resultForAi({ result, made: null }, "en").tables.find((t) => t.title === "The limits between the answers")!.rows.map((r) => r.cells[0]);
    expect(results.limits_first.tables.find((t) => t.id === "answer_limits")!.rows.map((r) => r.cells[0]!.toFixed(2))).toEqual(["-1.34", "1.34"]);
    expect(limits("limits_first")).toEqual(["", ""]);
    expect(limits("limits").every((v) => /\d/.test(v))).toBe(true);
    expect(limits("limits", { ...results.limits, saidByOne: undefined })).toEqual(["", ""]);
    // The same start in the model for answers without an order, where the answer stands before it.
    const table = { id: "unordered_coefficients", subject: null, columns: [{ key: "b", names: [] }], rows: ["constant", "V22|V22=2", "V4", "V20|V20=2"].map((key) => ({ label: { key: `V27=4|${key}`, names: [] }, cells: [5] })) };
    const changed = (note: string, linked: string) => withOtherNumbers({ ...results.limits_first, saidByOne: [{ key: "V14", names: ["Aide"] }, { key: "|", names: [] }, { key: linked, names: [] }], notes: [{ code: "reference_group", detail: { key: note, names: ["Aide"] } }], tables: [table] } as unknown as DataAnalysisResult).tables[0].rows.map((r) => r.cells[0] !== 5);
    expect(changed("V22=1", "|")).toEqual([false, false, false, false]);
    expect(changed("V22=1", "V20|V22")).toEqual([true, true, false, true]);
  });

  it("is found in the model for the two people of a pair", () => {
    const cells = (name: string, id: string) => {
      const [before, after] = [results[name], withOtherNumbers(results[name])].map((r) => r.tables.find((t) => t.id === id)!);
      return before.rows.filter((r, i) => r.cells[0] === after.rows[i].cells[0]).map((r) => r.label.key);
    };
    expect(cells("linked_pairs", "pair_links")).toEqual(["own|V5|V4", "own|V8|V19", "other|V5|V19", "other|V8|V4"]);
    expect(cells("linked_pairs", "pair_differences")).toEqual(["own|V4|V19", "other|V19|V4"]);
    expect(cells("pairs_among_zeros", "pair_links")).toEqual(["own|V8|V4", "other|V5|V4"]);
    expect(cells("pairs_among_zeros", "pair_differences")).toEqual([]);
    // The note alone names the factor after the result.
    const noted = withOtherNumbers({ ...results.linked_pairs, saidByOne: [{ key: "|", names: [] }] }).tables.find((t) => t.id === "pair_links")!;
    expect(noted.rows.filter((r, i) => r.cells[0] === results.linked_pairs.tables.find((t) => t.id === "pair_links")!.rows[i].cells[0])).toHaveLength(4);
    for (const name of ["linked_pairs", "pairs_among_zeros"]) for (const locale of LOCALES) expect(JSON.stringify(resultForAi({ result: results[name], made: null }, locale))).not.toMatch(/3[67]\.\d|8[678]\.\d/);
  });

  it("is not in an older result of columns of numbers, which can be 0 and 1, because its model goes without its start", () => {
    const older = (name: string) => ({ ...results[name], notes: results[name].notes.filter((n) => n.code !== "one_person_holds"), saidByOne: undefined });
    const sent = (name: string) => resultForAi({ result: older(name), made: null }, "en");
    const row = (name: string, label: string) => sent(name).tables.flatMap((t) => t.rows).find((r) => r.label === label)!.cells[0];
    for (const name of ["linked_numbers", "linked_moderation_numbers", "linked_steps", "linked_split", "one_among_zeros", "growth_among_zeros", "linked_agreement"]) {
      const starts = sent(name).tables.filter((t) => t.title !== "How much people differ").flatMap((t) => t.rows).filter((r) => /constant|^(at the start|everyone)$/i.test(r.label)).map((r) => ({ cells: r.cells.filter((c) => /^\d\d\./.test(c)) }));
      expect(starts.length, name).toBeGreaterThan(0);
      expect(starts.flatMap((r) => r.cells), name).toEqual([]);
    }
    expect(row("linked_numbers", "By night")).toBe("36.738");
    // The ends of a question and of the lines of two columns, and the expected counts, hold the start too.
    expect(JSON.stringify(sent("linked_ask_numbers"))).not.toMatch(/73\.7|36\.2/);
    expect(JSON.stringify(sent("linked_moderation_numbers"))).not.toMatch(/91\.9|55\.19|53\.57/);
    const scenes = { ...older("linked_counts"), notes: [], tables: results.linked_counts.tables.map((t) => ({ ...t, rows: t.rows.filter((r) => t.id === "count_scenes" || !r.label.key.includes("=")).map((r, i) => ({ ...r, label: t.id === "count_scenes" ? r.label : { key: `V${24 + i}`, names: ["In office"] } })) })) };
    expect(withOtherNumbers(scenes).tables.find((t) => t.id === "count_scenes")!.rows.every((r, i) => r.cells[1] !== results.linked_counts.tables.find((t) => t.id === "count_scenes")!.rows[i].cells[1])).toBe(true);
    // Each of these tables gives the start back, in results without any group.
    const cells = (name: string, id: string) => [results[name], withOtherNumbers(older(name))].map((r) => r.tables.find((t) => t.id === id)!.rows.map((x) => x.cells));
    for (const [name, id] of [["linked_moderation_numbers", "lines"], ["moderation_amount", "lines"], ["limits_among_zeros", "answer_limits"], ["limits_among_zeros", "answer_chances"], ["linked_agreement", "surface"]]) {
      const [real, other] = cells(name, id);
      expect(real.flat().filter((v, i) => v !== null && v === other.flat()[i]), `${name} ${id}`).toEqual([]);
    }
    // The start stays in a result of today.
    expect(rowOf("unlinked", "Coefficients", "(Constant)")[0]).toMatch(/\d/);
  });

  it("keeps the numbers of the two answers that an agreement is about, and the chances of others", () => {
    const [now, other] = [results.linked_agreement, withOtherNumbers(results.linked_agreement)].map((r) => r.tables.find((t) => t.id === "agreement_model")!.rows);
    expect(now.filter((r, i) => r.cells[0] === other[i].cells[0]).map((r) => r.label.key)).toEqual(["first", "second", "first_sq", "product", "second_sq"]);
    const chances = [results.limits_among_zeros, withOtherNumbers(results.limits_among_zeros)].map((r) => r.tables.find((t) => t.id === "answer_chances")!.rows);
    expect(chances[0].filter((r, i) => r.cells[1] === chances[1][i].cells[1]).map((r) => r.label.key)).toEqual(["V4|p16", "V4|p84"]);
  });

  it("is hidden in a shaken correlation together with the p, which gives the coefficient back", () => {
    const { shake_first } = results;
    const [t, ...rest] = shake_first.tables;
    const rows = t.rows.slice(0, 1).map((r) => ({ ...r, label: { key: "pearson|all", names: [] } }));
    const shaken = (base: "correlation" | "regression", keys: string[]) =>
      ({ ...shake_first, notes: [], outcome: null, shake: { ...shake_first.shake!, base, focal: ["In office", "Visits"] }, tables: [{ ...t, rows }, ...rest], saidByOne: keys.map((key) => ({ key, names: [] })) }) as DataAnalysisResult;
    const changed = (result: DataAnalysisResult) => {
      const [other] = withOtherNumbers(result).tables;
      return t.columns.map((c) => c.key).filter((_, i) => other.rows[0].cells[i] !== rows[0].cells[i]);
    };
    expect(changed(shaken("correlation", ["|", "V24|"]))).toEqual(["estimate", "ci_low", "ci_high", "p", "same"]);
    // Nobody stands alone, so all of it can be read.
    expect(changed(shaken("correlation", ["|"]))).toEqual([]);
    // In a model with other columns the p alone does not give the coefficient.
    expect(changed(shaken("regression", ["|", "V24|"]))).toEqual(["estimate", "ci_low", "ci_high", "same"]);
    for (const locale of LOCALES) {
      const text = JSON.stringify(resultForAi({ result: shaken("correlation", ["|", "V24|"]), made: null }, locale));
      expect(text).toContain("81");
      expect(text).not.toMatch(/p [<=]|< ?\.?0?\.001/);
    }
  });

  it("is hidden in a shaken result that names no groups, when it ties the columns together", () => {
    const { shake_first } = results;
    const without = (keys: string[]) => ({ ...shake_first, notes: [], shake: { ...shake_first.shake!, focal: ["In office"] }, saidByOne: keys.map((key) => ({ key, names: [] })) }) as DataAnalysisResult;
    const first = (result: DataAnalysisResult) => withOtherNumbers(result).tables[0].rows[0].cells[0];
    expect(first(without(["|"]))).toBe(shake_first.tables[0].rows[0].cells[0]);
    expect(first(without(["|", "V24|V25"]))).not.toBe(shake_first.tables[0].rows[0].cells[0]);
  });

  it("hides the ends of a question where no note says which columns this person holds", () => {
    const { linked_ask_other } = results;
    const without = { ...linked_ask_other, notes: linked_ask_other.notes.filter((n) => n.code !== "one_person_holds") };
    const from = (result: DataAnalysisResult) => withOtherNumbers(result).tables.find((t) => t.id === "expected")!.rows[0].cells[0];
    expect(from(without)).not.toBe(linked_ask_other.tables.find((t) => t.id === "expected")!.rows[0].cells[0]);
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
    // The same map as if the person stood alone in a column that is held constant, and not in its factor.
    const tables = results.cause_map_first.tables.map((t) => (t.id === "overturn" ? { ...t, rows: t.rows.map((r) => ({ ...r, label: { key: "V4", names: ["Score"] } })) } : t));
    const held = { ...results.cause_map_first, tables, notes: [{ code: "reference_group", detail: { key: "V15=1", names: ["Man"] } }] } as DataAnalysisResult;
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
