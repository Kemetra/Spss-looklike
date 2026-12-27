import { describe, expect, it } from "vitest";
import study from "../../src-tauri/crates/core/tests/data/codebook_study.json";
import type { AnalysisReport, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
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
const rowsOf = ({ data, preparation }: Case, show = true, names = show) => {
  const [heads, ...rows] = codebookRows({ book: bookOf({ data, preparation }), columns: columnsAnswered(data), locale: "en", show: () => show, showNames: () => names, hidden: "[not shown]", said, usedIn: ({ key }) => (key === "V3" ? ["01", "02"] : []) });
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
      expect(rows.get("family")).toMatchObject({ role: "names the people who belong together", not_said: "" });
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
    // A number among the differences of two people is not an answer to the question.
    expect(find(codebookOf(data, { ...preparation, missing: [] }, { "V3a:99": true, "V3d:57": true }), "age").noAnswer).toEqual([99]);
  });

  it("does not take a name with a number in it for a meaning, nor every number in a meaning for a name", () => {
    const column = (name: string, description: string | null = null) => ({ key: "V1", name, description, kind: "numeric", valid: 60, missing: 0, distinct: 3, categorical: true, labelled: false, suspectCodes: [99], origin: null, answers: [1, 2, 3].map((value) => ({ value, text: String(value), count: 20 })) }) as unknown as DataColumn;
    const open = (c: DataColumn, asked = said) => openIn(codebookOf({ columns: [c] }, NO_PREPARATION).columns[0], c, asked);
    for (const name of ["Q7", "Q 7", "Q7 (2)", "Question 3", "سؤال 3", "العمر", "WRK_SAT", "hsc_grd", "Q7-work-place"]) expect(open(column(name)), name).toContain("meaning");
    for (const name of ["Age of the parent", "عمر الأب", "How old are you?"]) expect(open(column(name)), name).not.toContain("meaning");
    for (const text of ["Question 1 of part 2, asked 3 times", "Rated 1 to 3", "1 = public, 2 = private"]) expect(open(column("Q7", text)), text).toContain("names");
    for (const text of ["1 = public, 2 = private, 3 = other", "Sector: public (1), private (2), other (3)", "public 1, private 2, other 3", "١ حكومي، ٢ خاص، ٣ غير ذلك", "1- low 2- middle 3- high"]) expect(open(column("Q7", text)), text).not.toContain("names");
    // With two people in one row the person was asked about the column of one of them.
    const asked = { noAnswer: { "V1:99": false }, roles: { V1: "amount" } };
    expect(open(column("Q7"), asked)).toEqual(["meaning"]);
    expect(open(column("Q7"), { noAnswer: { "V1a:99": false }, roles: { V1b: "amount" } })).toEqual(["meaning"]);
  });

  it("finds the written question behind a theme, and calls its 1 and 0 numbers", () => {
    const base = { description: null, valid: 9, missing: 0, distinct: 9, categorical: false, labelled: false, suspectCodes: [], origin: null, answers: [] };
    const columns = [{ ...base, key: "V4", name: "What would you change?", kind: "text" }, { ...base, key: "T4x1", name: "Time", kind: "text", origin: { type: "theme", from: "V4", second: false, read: 9, unread: 0 } }] as unknown as DataColumn[];
    const [question, theme] = codebookOf({ columns }, NO_PREPARATION).columns;
    expect([question.holds, theme.holds]).toEqual(["words", "numbers"]);
    // What a second reader found is in a column that the app names in the language of the screen.
    const second = (name: string) => codebookOf({ columns: [columns[0], { ...columns[1], key: "U4x1", name, origin: { type: "theme", from: "V4", second: true, read: 9, unread: 0 } }] }, { ...NO_PREPARATION, themes: [{ column: "V4", codes: [{ id: 1, name: "Time" }], answers: {}, second: {} }] });
    const [english, arabic] = [second("Time (second reader)"), second("Time (القارئ الثاني)")];
    expect(english.version).toBe(arabic.version);
    expect(differencesIn(english, arabic)).toEqual([]);
    expect(usedBy(new Set(["T4x1"]), NO_PREPARATION).has("V4")).toBe(true);
  });

  it("reads the meanings back from a file for SPSS that the app wrote", () => {
    const rows = rowsOf(the("spss"));
    const by = (meaning: string) => [...rows.entries()].find(([name, r]) => r.meaning === meaning || name === meaning)![1];
    expect(by("Age of the parent [years]")).toMatchObject({ meaning_from: "the data file" });
    expect(by("We quarrel (reversed)").stands_for).toBe("1 = Always; 2 = Often; 3 = Sometimes; 4 = Rarely; 5 = Never");
    // Nobody chose "Always", and it is an answer to the question all the same.
    expect(by("The house is calm (number)").stands_for).toContain("5 = Always");
  });

  it("lists what an SPSS file declares as no answer, as if the person had said it", () => {
    const file = (columns: object[]): Case => ({ data: { columns: columns.map((c, i) => ({ key: `V${i + 1}`, description: "What was asked", valid: 40, distinct: 30, suspectCodes: [], answers: [], origin: null, ...c })) } as unknown as DatasetSummary, preparation: NO_PREPARATION });
    const study = file([
      { name: "age", kind: "numeric", low: 18, high: 60, labelled: true, allNames: [{ value: 98, text: "Refused" }], noAnswer: [{ from: "97", to: "98" }, 120, 99] },
      { name: "income", kind: "numeric", low: 0, high: 900, noAnswer: [{ from: null, to: "-1" }] },
      { name: "why", kind: "text", noAnswer: [{ text: "X", name: "Refused" }, { text: "Y", name: null }, { text: "99", name: "Not asked" }] },
      { name: "class", kind: "text", codes: "007" },
    ]);
    const rows = rowsOf(study);
    expect([...rows.values()].map((r) => r.no_answer)).toEqual(["99; 120; 97 to 98", "-1 and lower", "99 (Not asked); X (Refused); Y", ""]);
    expect(rows.get("class")!.holds).toBe("codes, as they are written");
    expect(rowsOf(study, false).get("why")!.no_answer).toBe("99 ([not shown]); [not shown]; [not shown]");
    // The cells are empty in the app, so the ends of the column are those of real answers.
    const text = textOf(buildDefinitions(study.data, NO_PREPARATION, "en"));
    expect(text).toContain("A number, 18 to 60 | 99, 120, 97 to 98");
    expect(text).not.toContain("98 = Refused");
    expect(textOf(buildDefinitions(study.data, { ...NO_PREPARATION, missing: [{ column: "V1", value: 55 }] }, "en"))).not.toContain("18 to 60");
    // The file that the app saved declares what the person said, and the book is the same one.
    const [marked, declared] = [file([{ name: "age", kind: "numeric" }]), file([{ name: "age", kind: "numeric", noAnswer: [99] }])];
    expect(bookOf({ ...marked, preparation: { ...NO_PREPARATION, missing: [{ column: "V1", value: 99 }] } }).version).toBe(bookOf(declared).version);
    expect(bookOf(marked).version).not.toBe(bookOf(declared).version);
    const suspected = { ...study.data.columns[0], suspectCodes: [98] };
    expect(openIn(bookOf(study).columns[0], suspected, said)).toEqual([]);
  });

  it("does not repeat the words of people where the answers stay out", () => {
    const rows = rowsOf(the("joined"), false);
    expect(rows.get("We quarrel (number)")!.stands_for).toMatch(/^1 = \[not shown\]; /);
    expect(rows.get("parent")!.role).toBe("says which of the two people a row is about: [not shown], [not shown]");
    // What a file of SPSS says a number stands for is part of the question.
    expect([...rowsOf(the("spss"), false, true).values()].map((r) => r.stands_for).join()).toContain("1 = Never");
  });

  it("has one version for one meaning, and another one as soon as a meaning changes", () => {
    const { data, preparation } = the("apart");
    const { version } = bookOf(the("apart"));
    // Saved results hold this version. If it changes here, none of them would match the codebook of today any more.
    expect(version).toBe("8D9C-4B55");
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

  it("keeps its version whatever does not change a meaning", () => {
    const { data, preparation } = the("apart");
    const { version } = bookOf(the("apart"));
    const same = (columns: DataColumn[], other: Partial<Preparation> = {}) => {
      const book = codebookOf({ columns }, { ...preparation, ...other });
      expect(differencesIn(bookOf(the("apart")), book)).toEqual([]);
      expect(book.version).toBe(version);
    };
    // People were left out, and with them everyone who gave one answer to the item that is turned round.
    same(data.columns.map((c) => (c.origin?.type === "reversed" ? { ...c, answers: c.answers.slice(1), distinct: c.distinct - 1 } : c)));
    // The same questions make the axis, pressed in another order.
    const [axis] = preparation.axes;
    const back = [...axis.items].reverse();
    same(data.columns.map((c) => (c.origin?.type === "score" ? { ...c, origin: { ...c.origin, items: [...c.origin.items].reverse() } } : c)), { axes: [{ ...axis, items: back, reversed: [...axis.reversed].reverse() }] });
    // The names that the app gives to columns of its own are in the language of the screen.
    const inArabic = data.columns.map((c) => ({ ...c, name: c.name.replace("(number)", "(رقم)").replace("(reversed)", "(معكوسة)") }));
    same(inArabic);
  });

  it("tells pairs, times and places apart", () => {
    const { data, preparation } = the("joined");
    const by = (rows: "pairs" | "times" | "places") => ({ data, preparation: { ...preparation, design: { rows, unit: "V1" } } });
    expect(new Set((["pairs", "times", "places"] as const).map((rows) => bookOf(by(rows)).version)).size).toBe(3);
    expect(rowsOf(by("times")).get("parent")!.role).toBe("says which of the two times a row is from: mother, father");
    expect(rowsOf(by("times")).get("family")!.role).toBe("names the person, who answered more than once");
    const text = textOf(buildDefinitions(data, by("times").preparation, "en"));
    expect(text).toContain("Each row holds one person, named by “family”, at two times: mother and father. A difference is the answer at “mother” minus the answer at “father”.");
    expect(text).not.toContain("two people");
    expect(textOf(buildDefinitions(data, by("times").preparation, "ar"))).not.toContain("شخصان");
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
  it("are read back as they were, without those that are damaged", () => {
    expect(readPreparation(preparation).meanings).toEqual([{ column: "V3", text: "Age of the parent", unit: "years" }]);
    // One that cannot be read changes no number, so it takes nothing else with it.
    const [good] = preparation.meanings!;
    for (const wrong of ["age", [{ column: "V3", text: "Age" }], [{ column: 3, text: "Age", unit: "" }], [null]]) {
      expect(readPreparation({ ...preparation, meanings: wrong }), JSON.stringify(wrong)).toEqual({ ...preparation, meanings: undefined });
      if (Array.isArray(wrong)) expect(readPreparation({ ...preparation, meanings: [...wrong, good] }).meanings).toEqual([good]);
    }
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
    expect(apart).toContain("family | Names the people who belong together | A name or a number for each");
    expect(apart).toContain("Rows with the same “family” go together.");
    expect(joined).toContain("Each row holds two people with the same “family”: mother and father. A difference is the answer of mother minus the answer of father. “parent” says which of the two a person is.");
    expect(joined).toContain("father, mother");
    const arabic = textOf(buildDefinitions(the("joined").data, the("joined").preparation, "ar")).replace(/[\u200e\u200f]/g, "");
    expect(arabic).toContain("في كل صف شخصان لهما نفس «family»: mother وfather.");
    expect(arabic).toContain("من 30 إلى 42 years");
  });
  it("names the answers that nobody chose, unless the list gets too long with them", () => {
    const text = textOf(buildDefinitions(the("spss").data, the("spss").preparation, "en"));
    expect(text).toContain("1 = Never, 2 = Rarely, 3 = Sometimes, 4 = Often, 5 = Always");
    const cities = ["Cairo", "Giza", "Luxor", "Aswan", "Qena", "Sohag", "Minya", "Fayoum", "Suez", "Ismailia", "Port Said", "Damietta", "Matrouh"].map((text, i) => ({ value: i + 1, text }));
    const city = { ...the("spss").data.columns[0], key: "V1", name: "city", kind: "numeric", valid: 80, distinct: 3, labelled: true, origin: null, answers: cities.slice(0, 3).map((a) => ({ ...a, count: 20 })), allNames: cities } as unknown as DataColumn;
    expect(textOf(buildDefinitions({ ...the("spss").data, columns: [city] }, NO_PREPARATION, "en"))).toContain("1 = Cairo, 2 = Giza, 3 = Luxor");
  });
  it("tells what an amount is counted in, also where it differs from person to person", () => {
    const { data } = the("apart");
    const income = { ...data.columns.find((c) => c.key === "V3")!, key: "V1", name: "income", description: "Income in a month", unit: "pounds", valid: 90, distinct: 90, low: 1000, high: 90000, answers: [], suspectCodes: [] };
    expect(textOf(buildDefinitions({ ...data, columns: [income] }, NO_PREPARATION, "en"))).toContain("A number that differs from person to person (pounds)");
  });
  it("names the version of the words of the file, in whichever language the table is", () => {
    const { data, preparation } = the("apart");
    const inEnglish = { ...data, columns: data.columns.map((c) => ({ ...c, description: "in the other language" })) };
    expect(textOf(buildDefinitions(inEnglish, preparation, "en", {}, bookOf(the("apart")).version))).toContain(`Version of these definitions: ${bookOf(the("apart")).version}.`);
  });
});
