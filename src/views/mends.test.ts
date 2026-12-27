import { describe, expect, it } from "vitest";
import { resultForAi } from "../ai";
import { quoted, sayMended } from "../i18n/mends";
import type { DataColumn, DatasetSummary, Mend, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, keyMover, moveChoices, movePreparation, readSession, sessionOf } from "./analysisChoices";
import { chosenWords, followWords, moveWords } from "./followWords";
import { canBeNumbers, groupable, isMend, isOneAnswer, joinOf, nameOfJoin, orderable, strayWords, withMend, withOrder, withoutMend } from "./mends";
import { NO_THEORY } from "./theories";

const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "text", valid: 40, missing: 0, distinct: 30, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const file = (columns: DataColumn[], sha256 = "one"): DatasetSummary => ({ token: "t", sha256, fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [], columns });
const age = column("V1", "age", { strayText: [{ text: "30 years", count: 2 }, { text: "?", count: 1 }], strayCells: 3 });
const numbers: Mend = { type: "numbers", column: "V1", answers: [{ text: "30 years", value: 30 }, { text: "?", value: null }] };
const same: Mend = { type: "same", column: "V2", texts: ["Male", "male", "MALE"], to: "Male" };

describe("words among numbers", () => {
  it("offers a column when all of its words are known and nothing was decided about them", () => {
    expect(strayWords(age, NO_PREPARATION)).toHaveLength(2);
    expect(strayWords({ ...age, strayCells: 90 }, NO_PREPARATION)).toEqual([]);
    expect(strayWords(age, { ...NO_PREPARATION, codings: [{ columns: ["V1"], answers: [] }] })).toEqual([]);
    expect(strayWords(column("V1", "age"), NO_PREPARATION)).toEqual([]);
  });

  it("takes the decisions about numbers back with the numbers", () => {
    const prepared = { ...withMend(NO_PREPARATION, numbers), missing: [{ column: "V1", value: 99 }, { column: "V3", value: 9 }] };
    expect(withoutMend(prepared, prepared.mends![0])).toEqual({ ...NO_PREPARATION, mends: [], missing: [{ column: "V3", value: 9 }] });
  });
});

describe("one answer in several ways", () => {
  const before: Preparation = {
    ...NO_PREPARATION,
    excluded: [{ type: "answer", column: "V2", text: "m" }, { type: "answer", column: "V3", text: "male" }, { type: "rows", rows: [4] }],
    codings: [
      { columns: ["V2"], answers: [{ text: "Male", value: 1 }, { text: "male", value: 1 }, { text: "Female", value: 2 }] },
      { columns: ["V2", "V3"], answers: [{ text: "Male", value: 1 }, { text: "male", value: 1 }] },
    ],
  };

  it("keeps the number of the one that stays, and leaves out the same people as before", () => {
    const after = withMend(before, same);
    expect(after.excluded).toEqual(before.excluded);
    expect(after.codings[0].answers).toEqual([{ text: "Male", value: 1 }, { text: "Female", value: 2 }]);
    // The other column can still have both.
    expect(after.codings[1]).toEqual(before.codings[1]);
  });

  it("keeps people left out when their answer comes apart again", () => {
    const joined = { ...withMend(before, same), excluded: [...before.excluded!, { type: "answer" as const, column: "V2", text: "Male" }] };
    const words = (p: Preparation, key: string) => p.excluded?.flatMap((e) => (e.type === "answer" && e.column === key ? [e.text] : []));
    const back = withoutMend(joined, joined.mends![0]);
    expect(words(back, "V2")).toEqual(["m", "Male", "male", "MALE"]);
    expect(words(back, "V3")).toEqual(["male"]);
    // 30 is what the person made of "30 years"; a word that counted as no answer was not among the people left out.
    const ages = { ...withMend(NO_PREPARATION, numbers), excluded: [{ type: "answer" as const, column: "V1", text: "30" }, { type: "answer" as const, column: "V1", text: "31" }] };
    expect(words(withoutMend(ages, ages.mends![0]), "V1")).toEqual(["30", "30 years", "31"]);
  });

  it("gives every way that comes back the number of the answer", () => {
    const joined = withMend({ ...NO_PREPARATION, codings: [before.codings[0]] }, same);
    const back = withoutMend(joined, joined.mends![0]);
    expect(back.mends).toEqual([]);
    expect(back.codings[0].answers.filter((a) => a.value === 1).map((a) => a.text)).toEqual(["Male", "male", "MALE"]);

    const words: Mend = { type: "same", column: "V1", texts: ["30 years", "30 Years"], to: "30 years" };
    const both = withMend(withMend(NO_PREPARATION, words), numbers);
    expect(withoutMend(both, both.mends![0]).mends).toEqual([{ ...numbers, answers: [...(numbers.type === "numbers" ? numbers.answers : []), { text: "30 Years", value: 30 }] }]);
  });
});

describe("the order of the answers", () => {
  const ordered = withOrder(NO_PREPARATION, "V2", ["Male", "male", "MALE", "Female"]);

  it("is one for each column, and nothing is left of it when it goes", () => {
    expect(withOrder(ordered, "V2", ["Female", "Male"]).orders).toEqual([{ column: "V2", answers: ["Female", "Male"] }]);
    expect(withOrder(ordered, "V2", null)).toEqual(NO_PREPARATION);
  });

  it("holds the place of answers that become one and come apart again", () => {
    const joined = withMend(ordered, same);
    expect(joined.orders).toEqual([{ column: "V2", answers: ["Male", "Female"] }]);
    expect(withoutMend(joined, joined.mends![0]).orders).toEqual(ordered.orders);
    // A column of numbers has the order of its numbers.
    expect(withMend(withOrder(ordered, "V1", ["?", "30 years"]), numbers).orders).toEqual(ordered.orders);
  });

  it("is offered for words whose answers are all known, unless their numbers say it", () => {
    const answers = ["Female", "Male"].map((text, i) => ({ value: i + 1, text, count: 9 }));
    const data = file([column("V1", "sex", { answers, distinct: 2 }), column("V2", "town", { answers, distinct: 40 }), column("V3", "age", { kind: "numeric", answers, distinct: 2 })]);
    expect(orderable(data, NO_PREPARATION).map((c) => c.key)).toEqual(["V1"]);
    expect(orderable(data, { ...NO_PREPARATION, codings: [{ columns: ["V1"], answers: [] }] })).toEqual([]);
  });

  it("moves to a newer file with its column, and is read from saved work", () => {
    const now = file([column("V1", "sex"), column("V2", "age", { kind: "numeric" })], "two");
    const saved = sessionOf(file([age, column("V2", "sex")]), { type: "file", path: "/f.csv" }, NO_CHOICES, withOrder(ordered, "V1", ["30 years"]), false, true);
    expect(movePreparation(saved, now).orders).toEqual([{ ...ordered.orders![0], column: "V1" }]);
    expect(readSession(JSON.parse(JSON.stringify(saved)))?.preparation?.orders).toHaveLength(2);
    expect(readSession({ ...saved, preparation: { ...ordered, orders: [{ column: "V2" }] } })?.preparation?.orders).toBeUndefined();
  });
});

describe("the answers that were chosen for an analysis", () => {
  const sex = (texts: string[], kind: DataColumn["kind"] = "text") => column("V2", "sex", { kind, answers: texts.map((text, i) => ({ value: i + 1, text, count: 9 })) });
  const apart = file([age, sex(["Female", "MALE", "Male", "Other", "male"])]);
  const together = file([age, sex(["Female", "Male", "Other"])]);
  const theory = { ...NO_THEORY, places: { "V2=1": 2, "V2=4": 1, V17: 1 } };
  const choices = { ...NO_CHOICES, kind: "logistic" as const, outcome: "V2", event: "4", right: { V2: "5" }, members: { V2: "1" }, against: "MALE", accepted: ["male"], theories: [theory, NO_THEORY] as typeof NO_CHOICES.theories };
  const joined = [same];

  it("stay the same when the words of the column get other numbers", () => {
    const words = chosenWords(choices, apart);
    expect(words).toEqual({ "V2=4": "Other", "V2=5": "male", "V2=1": "Female" });
    const now = followWords(choices, words, together, [], joined);
    expect(now).toMatchObject({ event: "3", right: { V2: "2" }, members: { V2: "1" }, against: "Male", accepted: ["male", "Male"] });
    expect(now.theories[0].places).toEqual({ "V2=1": 2, "V2=3": 1, V17: 1 });
    const back = followWords(now, chosenWords(now, together), apart, joined, []);
    expect(back).toMatchObject({ event: "4", right: { V2: "3" }, against: "Male" });
    expect([...back.accepted].sort()).toEqual(["MALE", "Male", "male"]);
  });

  it("are asked for again when nobody gives them any more, or when two theories about one answer differ", () => {
    const words = chosenWords(choices, apart);
    expect(followWords(choices, words, file([age, sex(["Female", "Male"])]), [], joined).event).toBe("");
    const two = { ...choices, theories: [{ ...NO_THEORY, places: { "V2=2": 1, "V2=3": 2, "V2=1": 3 } }, NO_THEORY] as typeof choices.theories };
    expect(followWords(two, chosenWords(two, apart), together, [], joined).theories[0].places).toEqual({ "V2=1": 3 });
  });

  it("forget that a number meant no answer once the column has words", () => {
    const before = { ...NO_CHOICES, noAnswer: { "V1:9": true, "V3:9": true } };
    expect(followWords(before, {}, file([age, sex([]), column("V3", "score", { kind: "numeric" })])).noAnswer).toEqual({ "V3:9": true });
  });

  it("are saved with their words, and found in a file with more answers", () => {
    const saved = readSession(JSON.parse(JSON.stringify(sessionOf(apart, { type: "file", path: "/f.csv" }, choices, NO_PREPARATION, false, true))))!;
    expect(saved.said).toEqual({ "V2=4": "Other", "V2=5": "male", "V2=1": "Female" });
    const newer = file([sex(["Another", "Female", "MALE", "Male", "Other", "male"]), age].map((c, i) => ({ ...c, key: `V${i + 1}` })), "two");
    const now = followWords(moveChoices(saved, newer), moveWords(saved.said!, keyMover(saved, newer)), newer);
    expect(now).toMatchObject({ outcome: "V1", event: "5", right: { V1: "6" }, members: { V1: "2" } });
    // Older work does not have the words, and stays as it was.
    expect(followWords(choices, {}, together).event).toBe("4");
    expect(readSession({ ...saved, said: { "V2=4": 4 } })).toBeNull();
  });
});

it("moves to a newer file by name, and says nothing more about a column that the person repaired there", () => {
  const data = file([age, column("V2", "sex")]);
  const saved = readSession(JSON.parse(JSON.stringify(sessionOf(data, { type: "file", path: "/f.csv" }, NO_CHOICES, { ...NO_PREPARATION, mends: [numbers, same] }, false, true))))!;
  expect(saved.preparation?.mends).toEqual([numbers, same]);
  const newer = (kind: "numeric" | "text") => file([column("V1", "id", { kind: "numeric" }), column("V2", "age", { kind }), column("V3", "sex")], "two");
  expect(movePreparation(saved, newer("text")).mends).toEqual([{ ...numbers, column: "V2" }, { ...same, column: "V3" }]);
  expect(movePreparation(saved, newer("numeric")).mends).toEqual([{ ...same, column: "V3" }]);
  const coded = file([column("V1", "id"), column("V2", "sex", { kind: "numeric" })], "four");
  expect(movePreparation(saved, coded).mends).toEqual([]);
  expect(movePreparation(saved, file([column("V1", "other")], "three")).mends).toEqual([]);
});

describe("answers in one group", () => {
  const degree = column("V2", "degree", { answers: ["Bachelor", "Doctorate", "Master"].map((text, i) => ({ value: i + 1, text, count: 9 - i })) });
  const higher: Mend = { type: "same", column: "V2", texts: ["Doctorate", "Master"], to: "Higher degree", grouped: true };

  it("needs answers that have no distance from each other", () => {
    const keys = (p: Preparation, patch: Partial<DataColumn> = {}) => groupable(file([{ ...degree, ...patch }]), p).map((c) => c.key);
    expect(keys(NO_PREPARATION)).toEqual(["V2"]);
    expect(keys({ ...NO_PREPARATION, codings: [{ columns: ["V2"], answers: [] }] })).toEqual([]);
    expect(keys({ ...NO_PREPARATION, axes: [{ key: "S1", name: "x", items: ["V2"], reversed: [], min: 1, max: 5, minAnswered: 0.8 }] })).toEqual([]);
    expect([keys(NO_PREPARATION, { kind: "numeric" }), keys(NO_PREPARATION, { kind: "numeric", labelled: true }), keys(NO_PREPARATION, { strayCells: 2 })]).toEqual([[], ["V2"], []]);
    expect(keys(NO_PREPARATION, { answers: degree.answers.slice(0, 2) })).toEqual([]);
  });

  it("are told apart from ways of writing one answer", () => {
    expect(joinOf(degree, ["Doctorate", "Master"], "Higher degree")).toEqual(higher);
    expect(joinOf(column("V2", "sex"), ["Male", "male"], "Male")).not.toHaveProperty("grouped");
    // A+ is another mark than A, whatever the letters say.
    expect([isOneAnswer(["Male", "MALE "]), isOneAnswer(["A", "A+"])]).toEqual([true, false]);
    expect([nameOfJoin(degree, ["Doctorate", "Master"], "en"), nameOfJoin(degree, [], "en")]).toEqual(["Doctorate and Master", ""]);
    const said = { type: "same" as const, column: "degree", texts: ["Doctorate", "Master"], to: "Higher degree", grouped: true };
    expect(sayMended(said, "en")).toBe("In “degree”, these answers were put together in one group, “Higher degree”: “Doctorate”, “Master”.");
    expect(sayMended(said, "ar")).toContain("جُمعت في");
  });

  it("leave their own words behind when the group is taken back", () => {
    const wider: Mend = { type: "same", column: "V2", texts: ["Higher degree", "Bachelor"], to: "Any degree", grouped: true };
    const both = withMend(withMend({ ...NO_PREPARATION, excluded: [{ type: "answer", column: "V2", text: "Higher degree" }] }, higher), wider);
    const back = withoutMend(both, both.mends![0]);
    expect(back.mends).toEqual([{ ...wider, texts: ["Bachelor", "Doctorate", "Master"] }]);
    expect(back.excluded).toEqual(["Doctorate", "Master"].map((text) => ({ type: "answer", column: "V2", text })));
  });
});

it("reads only whole decisions from a saved file", () => {
  expect([numbers, same, { ...same, grouped: true }].every(isMend)).toBe(true);
  expect(isMend({ ...same, grouped: 1 })).toBe(false);
  for (const broken of [null, {}, { ...same, to: 1 }, { ...same, texts: "Male" }, { ...numbers, answers: [{ text: "x" }] }, { ...numbers, answers: [{ text: "x", value: "3" }] }, { type: "other", column: "V1" }]) expect(isMend(broken)).toBe(false);
});

it("says under a result what was done, and cuts a long list", () => {
  const done = { type: "numbers" as const, column: "age", given: [{ text: "30 years", value: 30 }], none: ["?"], cells: 2 };
  expect(sayMended(done, "en")).toBe("“age” has words among its numbers. The researcher gave them their numbers: “30 years” = 30. Counted as no answer: “?” (cells: 2).");
  expect(quoted("30 سنة", "en")).toBe("\u200e“\u200f30 سنة\u200f”\u200e");
  expect(quoted("30 سنة", "ar")).toBe("«30 سنة»");
  expect(sayMended({ ...done, column: "العمر", given: [] }, "ar")).toBe("في «العمر» كلام وسط الأرقام. اعتُبر بلا إجابة: «?» (عدد الخلايا: 2).");
  expect(sayMended({ type: "same", column: "sex", texts: ["male"], to: "Male" }, "en")).toBe("One answer was written in several ways in “sex”: “male” counted as “Male”.");
  // After its number the next word of an Arabic list begins from the right again.
  expect(sayMended({ ...done, column: "العمر", given: [{ text: "30 سنة", value: 30 }, { text: "31 سنة", value: 31 }], none: [] }, "ar")).toContain("«30 سنة» = \u200e30\u200e\u200f، «31 سنة»");
  const many = Array.from({ length: 15 }, (_, i) => `w${i}`);
  expect(sayMended({ ...done, given: [], none: many, cells: 15 }, "en")).toContain("“w11”, and 3 more (cells: 15)");
});

it("names one example when each number was read from the words beside it", () => {
  const given = ["24 سنة", "٢٥ عامًا", "28.5 سنة", "سنة 30"].map((text, i) => ({ text, value: [24, 25, 28.5, 30][i] }));
  const record = { type: "numbers" as const, column: "العمر", given, none: [], cells: 0 };
  expect(sayMended(record, "ar")).toBe("في «العمر» كلام بجانب الأرقام، مثل «24 سنة»، وقُرئ الرقم وحده.");
  // One of them has another number than its words say, so the person sees them all.
  expect(sayMended({ ...record, given: [...given, { text: "نحو 40 أو 41", value: 40 }] }, "ar")).toContain("«نحو 40 أو 41» =");
  expect(sayMended({ ...record, given: given.map((g) => ({ ...g, value: g.value + 1 })) }, "ar")).toContain("«24 سنة» = \u200e25");
});

it("keeps the words of single people away from the optional AI", () => {
  const report = { locale: "en" as const, title: "Means", paragraphs: ["A sentence."], tables: [], footnotes: ["Quartiles.", "“age” has words."], ofCells: ["“age” has words."] };
  expect(resultForAi(report, "f.csv").notes).toEqual(["A sentence.", "Quartiles."]);
});

it("says that codes became numbers, and offers no other way for words that were decided about", () => {
  const done = { type: "numbers" as const, column: "id", given: [], none: [], cells: 0 };
  expect(sayMended(done, "en")).toBe("“id” holds codes that the researcher used as numbers, so a zero before them does not count.");
  expect(sayMended(done, "ar")).toContain("أكواد");
  const column = { key: "V1" } as DataColumn;
  expect(canBeNumbers(column, NO_PREPARATION)).toBe(true);
  expect(canBeNumbers(column, { ...NO_PREPARATION, codings: [{ columns: ["V1"], answers: [] }] })).toBe(false);
});
