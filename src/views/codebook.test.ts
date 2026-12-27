import { describe, expect, it } from "vitest";
import study from "../../src-tauri/crates/core/tests/data/codebook_study.json";
import type { AnalysisReport, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, preparationBy, readPreparation, sessionOf } from "./analysisChoices";
import { codebookOf, columnsAnswered, differencesIn, openIn, usedBy, type Codebook } from "./codebook";
import { codebookRows } from "./codebookTable";
import { buildDefinitions } from "./definitionsReport";

/** A made-up study of mothers and fathers. The core wrote what it says about the columns: `codebook_tests.rs`. */
type Case = { data: DatasetSummary; preparation: Preparation };
const cases = study as unknown as Record<"apart" | "joined" | "spss", DatasetSummary & { preparation: Preparation }>;
const the = (name: keyof typeof cases): Case => ({ data: cases[name], preparation: cases[name].preparation });
const bookOf = ({ data, preparation }: Case, noAnswer = {}) => codebookOf(data, preparation, noAnswer);
const find = (book: Codebook, name: string) => book.columns.find((c) => c.name === name)!;
const said = { noAnswer: {}, roles: {} };
const rowsOf = ({ data, preparation }: Case, show = true, locale: "ar" | "en" = "en") => {
  const [heads, ...rows] = codebookRows({ book: bookOf({ data, preparation }), columns: columnsAnswered(data), locale, show: () => show, hidden: "[not shown]", said, usedIn: ({ key }) => (key === "V3" ? ["01", "02"] : []) });
  return new Map(rows.map((r) => [r[0], Object.fromEntries(heads.map((h, i) => [h, r[i]]))]));
};
const textOf = (r: AnalysisReport) => (r.blocks ?? []).flatMap((b) => (b.type === "table" ? [b.title, b.headers.join(" | "), ...b.rows.map((row) => row.join(" | "))] : b.type === "text" ? [b.text] : [])).join("\n");

describe("the codebook of a study", () => {
  it("keeps the direction of an item, the number for no answer and who answered, with both parents in one row too", () => {
    for (const name of ["apart", "joined"] as const) {
      const rows = rowsOf(the(name));
      expect(rows.get("age"), name).toMatchObject({ meaning: "Age of the parent", meaning_from: "the researcher", unit: "years", no_answer: "99", not_said: "", used_in: "01 02" });
      expect(rows.get("We quarrel")).toMatchObject({ axes: "Calm home (turned round)", made: "" });
      expect(rows.get("The house is calm")).toMatchObject({ axes: "Calm home" });
      expect(rows.get("We quarrel (reversed)")).toMatchObject({ made: "The answers to “We quarrel” turned round: 6 minus the answer" });
      expect(rows.get("We quarrel (number)")).toMatchObject({ made: "The answers to “We quarrel” as numbers", stands_for: "1 = Never; 2 = Rarely; 3 = Sometimes; 4 = Often; 5 = Always" });
      expect(rows.get("Calm home")!.made).toBe("The mean of: The house is calm, We eat together, We quarrel (turned round). From 1 to 5, for people who answered at least 60% of them");
      expect(rows.get("family")).toMatchObject({ role: "names what several rows share", not_said: "" });
    }
    expect(rowsOf(the("joined")).get("parent")).toMatchObject({ role: "says which of the two people a row is about: mother, father", not_said: "" });
    // The same columns, and nothing that stands only in the rows of two people.
    expect([...rowsOf(the("joined")).keys()]).toEqual([...rowsOf(the("apart")).keys()]);
  });

  it("names what nobody has said, and guesses nothing", () => {
    const city = rowsOf(the("apart")).get("city")!;
    expect(city).toMatchObject({ meaning: "", meaning_from: "", unit: "", holds: "numbers", stands_for: "" });
    expect(city.not_said).toBe("what it means; whether its numbers are amounts or stand for something");
    // Who a parent is was never said while both stand in rows of their own.
    expect(rowsOf(the("apart")).get("parent")).toMatchObject({ role: "", not_said: "what it means" });
    const { data, preparation } = the("apart");
    const without = codebookOf({ columns: data.columns.map((c) => (c.key === "V3" ? { ...c, suspectCodes: [99] } : c)) }, { ...preparation, missing: [] });
    const age = data.columns.find((c) => c.key === "V3")!;
    const open = (noAnswer: Record<string, boolean>) => openIn(find(without, "age"), { ...age, suspectCodes: [99] }, { noAnswer, roles: {} });
    expect(open({})).toEqual(["code"]);
    expect(open({ "V3:99": false })).toEqual([]);
    expect(find(codebookOf(data, { ...preparation, missing: [] }, { "V3:99": true, "V3:98": false }), "age").noAnswer).toEqual([99]);
  });

  it("reads the meanings back from a file for SPSS that the app wrote", () => {
    const rows = rowsOf(the("spss"));
    const by = (meaning: string) => [...rows.entries()].find(([name, r]) => r.meaning === meaning || name === meaning)![1];
    expect(by("Age of the parent")).toMatchObject({ meaning_from: "the data file" });
    expect(by("We quarrel (reversed)").stands_for).toBe("1 = Always; 2 = Often; 3 = Sometimes; 4 = Rarely; 5 = Never");
    // Nobody chose "Always", and it is an answer to the question all the same.
    expect(by("The house is calm (number)").stands_for).toContain("5 = Always");
  });

  it("does not repeat the words of people where the answers stay out", () => {
    const rows = rowsOf(the("joined"), false);
    expect(rows.get("We quarrel (number)")!.stands_for).toMatch(/^1 = \[not shown\]; /);
    expect(rows.get("parent")!.role).toBe("says which of the two people a row is about: [not shown], [not shown]");
    // What a file of SPSS says a number stands for is part of the question.
    expect([...rowsOf(the("spss"), false).values()].map((r) => r.stands_for).join()).toContain("1 = Never");
  });

  it("has one version for one meaning, and another one as soon as a meaning changes", () => {
    const { data, preparation } = the("apart");
    const { version } = bookOf(the("apart"));
    // Saved results hold this version. If it changes here, none of them would match the codebook of today any more.
    expect(version).toBe("707D-A1AE");
    expect(codebookOf({ columns: [...data.columns].reverse().map((c) => ({ ...c, valid: 3, answers: c.answers.map((a) => ({ ...a, count: 1 })) })) }, preparation).version).toBe(version);
    const [axis] = preparation.axes;
    const others: Partial<Preparation>[] = [
      { missing: [] },
      { axes: [{ ...axis, reversed: [] }] },
      { design: undefined },
      { joined: { unit: "V1", role: "V2", first: "mother", second: "father" } },
      { joined: { unit: "V1", role: "V2", first: "father", second: "mother" } },
      { mends: [{ type: "same", column: "V2", texts: ["mother", "mum"], to: "mother" }] },
      { orders: [{ column: "V5", answers: ["Never", "Always"] }] },
    ];
    const versions = others.map((part) => codebookOf(data, { ...preparation, ...part }).version);
    expect(new Set([version, ...versions]).size).toBe(others.length + 1);
    const unit = data.columns.map((c) => (c.key === "V3" ? { ...c, unit: "months" } : c));
    expect(codebookOf({ columns: unit }, preparation).version).not.toBe(version);
    const stricter = data.columns.map((c) => (c.origin?.type === "score" ? { ...c, origin: { ...c.origin, minAnswered: 0.8 } } : c));
    expect(codebookOf({ columns: stricter }, preparation).version).not.toBe(version);
    expect(codebookOf(data, preparation, { "V4:3": true }).version).not.toBe(version);
  });

  it("says in which columns two versions differ", () => {
    const { data, preparation } = the("apart");
    const book = bookOf(the("apart"));
    const [axis] = preparation.axes;
    const after = codebookOf({ columns: data.columns.filter((c) => c.key !== "V4") }, { ...preparation, missing: [], axes: [{ ...axis, reversed: [] }] });
    expect(differencesIn(book, after)).toEqual([
      { name: "age", what: ["noAnswer"] },
      { name: "We quarrel", what: ["axes"] },
      { name: "Calm home", what: ["made"] },
      { name: "city", what: ["gone"] },
    ]);
    expect(differencesIn(book, book)).toEqual([]);
  });

  it("knows which columns a result rests on, behind its axes and its people", () => {
    const { preparation } = the("joined");
    expect([...usedBy(new Set(["S1a", "S1", "C5", "C6", "C7"]), preparation)].sort()).toEqual(["C5", "C6", "C7", "R7", "S1", "V5", "V6", "V7"]);
    expect(usedBy(new Set(["V3b"]), preparation).has("V3")).toBe(true);
  });
});

describe("the words of the person about a column", () => {
  const { data, preparation } = the("apart");
  it("are read back as they were, and a file with something else in their place is refused", () => {
    expect(readPreparation(preparation).meanings).toEqual([{ column: "V3", text: "Age of the parent", unit: "years" }]);
    for (const wrong of ["age", [{ column: "V3", text: "Age" }], [{ column: 3, text: "Age", unit: "" }], [null]]) expect(readPreparation({ ...preparation, meanings: wrong }), JSON.stringify(wrong)).toBe(NO_PREPARATION);
    // Work from before there were any.
    expect(readPreparation({ ...preparation, meanings: undefined }).meanings).toBeUndefined();
  });
  it("follow their column to another file, and go with it where it is gone", () => {
    expect(preparationBy(preparation, (key) => (key === "V3" ? "V9" : key), data).meanings).toEqual([{ column: "V9", text: "Age of the parent", unit: "years" }]);
    expect(preparationBy(preparation, (key) => (key === "V3" ? "" : key), data).meanings).toEqual([]);
  });
  it("are saved with a result as one version", () => {
    const session = sessionOf(data, { type: "file", path: "/f.csv" }, NO_CHOICES, preparation, false, true);
    expect(session.codebook).toBe(bookOf(the("apart")).version);
  });
});

describe("the table of definitions", () => {
  it("says the same about the columns when two people stand in one row, and who they are", () => {
    const [apart, joined] = (["apart", "joined"] as const).map((name) => textOf(buildDefinitions(the(name).data, the(name).preparation, "en")));
    for (const text of [apart, joined]) {
      expect(text).toContain("Age of the parent | 30 to 42 years | 99");
      expect(text).toContain("We quarrel | Reversed");
      expect(text).toContain("Answers to every item: Never = 1, Rarely = 2, Sometimes = 3, Often = 4, Always = 5.");
      expect(text).toMatch(/Version of these definitions: [0-9A-F]{4}-[0-9A-F]{4}\./);
    }
    expect(apart).toContain("family | Names what several rows share | A name or a number for each");
    expect(apart).toContain("Rows with the same “family” go together.");
    expect(joined).toContain("Each row holds two people with the same “family”: mother and father. A difference is the answer of mother minus the answer of father. “parent” says which of the two a person is.");
    expect(joined).toContain("father, mother");
    const arabic = textOf(buildDefinitions(the("joined").data, the("joined").preparation, "ar")).replace(/[\u200e\u200f]/g, "");
    expect(arabic).toContain("في كل صف شخصان لهما نفس «family»: mother وfather.");
    expect(arabic).toContain("من 30 إلى 42 years");
  });
  it("names the answers that nobody chose", () => {
    const text = textOf(buildDefinitions(the("spss").data, the("spss").preparation, "en"));
    expect(text).toContain("1 = Never, 2 = Rarely, 3 = Sometimes, 4 = Often, 5 = Always");
  });
});
