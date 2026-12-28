import { expect, it } from "vitest";
import { aiText } from "../i18n/ai";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import type { Made } from "./analysisChoices";
import type { AnalysisItem } from "./outputs";
import { resultsForAi } from "./resultsForAi";
import sample from "./testData/sampleResults.json";

/** Real results of the app on invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;

/** A result that also lists the answers of the first column, one for each row, as a description of a column of words does. */
function listing(answers: string[], preparation: object = {}): AnalysisItem {
  const table = {
    id: "frequencies",
    subject: { key: "V1", names: ["Comment"] },
    columns: [{ key: "n", names: [] }, { key: "percent", names: [] }],
    rows: answers.map((name, i) => ({ label: { key: `V1=${i + 1}`, names: [name] }, cells: [1, 100 / answers.length] })),
  };
  const result = { ...results.descriptives, rowsUsed: answers.length, tables: [...results.descriptives.tables, table] } as unknown as DataAnalysisResult;
  const made = { work: { columns: ["Comment"], preparation: { missing: [], codings: [], axes: [], words: { coded: "", reversed: "" }, ...preparation } }, request: { analysis: "descriptives", variables: ["V1"] } } as unknown as Made;
  return { id: "a", kind: "analysis", title: null, addedAt: "", aiDraft: null, made, result } as AnalysisItem;
}
const sent = (item: AnalysisItem, locale: "ar" | "en") => JSON.stringify(resultsForAi([item], locale)[0].text);

it("keeps the words that people wrote away from the assistant, and says that something was left out", () => {
  const words = Array.from({ length: 20 }, (_, i) => `the manager of branch ${i} shouts`);
  for (const locale of ["en", "ar"] as const) {
    const text = sent(listing(words), locale);
    expect(text).not.toContain("shouts");
    expect(text).toContain(aiText[locale].ownAnswersOut);
    // The rest of the result still goes.
    expect(resultsForAi([listing(words)], locale)[0].text.tables.length).toBeGreaterThan(0);
  }
});

it("counts the people who answered, and not all in the file", () => {
  const some = listing(Array.from({ length: 12 }, (_, i) => `the manager of branch ${i} shouts`));
  expect(sent({ ...some, result: { ...some.result, rowsUsed: 60 } }, "en")).not.toContain("shouts");
  // Three answers that many people gave are choices.
  const many = listing(["Agree", "Neutral", "Disagree"]);
  const tables = many.result.tables.map((t) => (t.id === "frequencies" ? { ...t, rows: t.rows.map((r) => ({ ...r, cells: [20, 33.3] })) } : t));
  expect(sent({ ...many, result: { ...many.result, rowsUsed: 60, tables } }, "en")).toContain("Disagree");
});

it("keeps numbers of persons away too", () => {
  const numbers = Array.from({ length: 20 }, (_, i) => String(29805110100 + i));
  for (const locale of ["en", "ar"] as const) expect(sent(listing(numbers), locale)).not.toContain("298051101");
});

it("leaves the choices of a question as they are, also when the file has few people", () => {
  const choices = ["Agree", "Neutral", "Disagree"];
  const coded = { codings: [{ columns: ["V1"], codes: [] }] };
  expect(sent(listing(choices, coded), "en")).toContain("Disagree");
  expect(sent(listing(choices, coded), "en")).not.toContain(aiText.en.ownAnswersOut);
});

it("changes nothing in a result without such answers", () => {
  for (const id of ["anova", "correlation", "welch"]) {
    const item = { ...listing([]), result: results[id], made: null } as AnalysisItem;
    expect(sent(item, "en"), id).not.toContain(aiText.en.ownAnswersOut);
  }
});
