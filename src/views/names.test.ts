import { describe, expect, it } from "vitest";
import { sayMended } from "../i18n/mends";
import type { DataAnalysisResult, DataColumn, DatasetSummary, Mend, OnlyGroup, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, readChoices } from "./analysisChoices";
import { chosenWords, followWords } from "./followWords";
import { calledBeside, calledSince, isMend, isUnderGroup, nameable, withMend, withoutMend } from "./mends";
import { sayChanged } from "../i18n/fileNow";
import { decisionsIn } from "./replay";
import { withMendsOf } from "./decisions";
import { groupNow, saySame } from "./repeat";
import { isMendRecord } from "./outputs";

const names: Mend = { type: "names", column: "V1", answers: [{ text: "Male", value: 1 }, { text: "Female", value: 2 }] };
const column = (key: string, texts: string[], patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name: key, description: null, kind: "numeric", valid: 40, missing: 0, distinct: texts.length, strayText: [], categorical: true, labelled: false, suspectCodes: [], origin: null,
  answers: texts.map((text, i) => ({ value: Number(text) || i + 1, text, count: 20 })), ...patch,
});
const file = (...columns: DataColumn[]) => ({ token: "t", fileName: "f.csv", rows: 40, columns }) as unknown as DatasetSummary;

it("offers the columns whose whole numbers have no names, those with the fewest first", () => {
  const all = file(
    column("V1", ["1", "2", "3"]), column("V2", ["1", "2"]), column("V3", ["1", "2"], { labelled: true }), column("V4", ["Yes", "No"], { kind: "text" }),
    column("V5", ["1.5", "2"]), column("V6", ["1", "2"]), column("V7", ["1"]), column("V8", Array.from({ length: 11 }, (_, i) => String(i + 1))),
  );
  const preparation = { ...NO_PREPARATION, axes: [{ key: "A1", name: "a", items: ["V6"], reversed: [], min: 1, max: 5, minAnswered: null }] } as unknown as Preparation;
  expect(nameable(all, preparation).map((c) => c.key)).toEqual(["V2", "V1"]);
});

it("leaves the same people out when the names go", () => {
  const given = { ...withMend(NO_PREPARATION, names), excluded: [{ type: "answer" as const, column: "V1", text: "Male" }, { type: "answer" as const, column: "V2", text: "Male" }] };
  expect(withoutMend(given, given.mends![0])).toEqual({ ...NO_PREPARATION, mends: [], excluded: [{ type: "answer", column: "V1", text: "1" }, { type: "answer", column: "V2", text: "Male" }] });
});

it("keeps names as long as a group was made of them", () => {
  const group: Mend = { type: "same", column: "V1", texts: ["Male", "Female"], to: "All", grouped: true };
  expect(isUnderGroup(names, [names, group])).toBe(true);
  expect(isUnderGroup(names, [names, { ...group, column: "V2" }])).toBe(false);
  expect(isUnderGroup(group, [names, group])).toBe(false);
});

it("follows an answer that was chosen, to its name and back", () => {
  const [bare, named] = [file(column("V1", ["1", "2"])), file(column("V1", ["Male", "Female"], { labelled: true }))];
  const event = { ...NO_CHOICES, outcome: "V1", event: "2" };
  const words = chosenWords(event, bare);
  expect(words).toEqual({ "V1=2": "2" });
  expect(followWords(event, words, named, [], [names]).event).toBe("2");
  expect(followWords(event, chosenWords(event, named), bare, [names], []).event).toBe("2");
  expect(groupNow({ column: "V1", text: "2", groups: [] } as unknown as OnlyGroup, [names]).text).toBe("Female");
});

it("reads a saved decision and says what was done", () => {
  expect(isMend(names)).toBe(true);
  expect(isMend({ ...names, answers: [{ text: "Male", value: null }] })).toBe(false);
  const record = { type: "names" as const, column: "sex", given: names.type === "names" ? names.answers : [] };
  expect(isMendRecord(record)).toBe(true);
  expect(isMendRecord({ ...record, given: [{ text: "Male" }] })).toBe(false);
  expect(sayMended(record, "en")).toBe("The researcher named the numbers of “sex”: 1 = “Male”, 2 = “Female”.");
  expect(sayMended(record, "ar")).toMatch(/2.*Female/);
  const [decided] = decisionsIn({ ...NO_PREPARATION, mends: [names] }, file(column("V1", ["1", "2"])));
  expect(decided.what).toBe("names");
  expect(decided.isSettled(decided.put(NO_PREPARATION))).toBe(true);
});

it("calls a change of names by its own name", () => {
  expect(sayChanged([{ what: "names", name: "sex" }], "en")).toBe("the names of the numbers in “sex”");
  expect(sayChanged([{ what: "names", name: "sex" }], "ar")).toContain("أسماء الأرقام في");
});

describe("two columns with the same numbers", () => {
  const named = (key: string, ...texts: string[]) => column(key, texts, { labelled: true, named: true, answers: texts.map((text, i) => ({ value: i + 1, text, count: 20 })) });
  const asks = (a: DataColumn, b: DataColumn, askedTwice: boolean | null = null) => readChoices(file(a, b), { ...NO_CHOICES, kind: "association", outcome: a.key, group: b.key, askedTwice }).maybeTwice;
  const bare = column("V1", ["1", "2"]);

  it("stay one question asked twice when one of them, or both, get names", () => {
    expect(asks(bare, column("V2", ["1", "2"]))).toBe(true);
    expect(asks(bare, named("V2", "Yes", "No"))).toBe(true);
    expect(asks(named("V1", "Yes", "No"), named("V2", "Yes", "No"))).toBe(true);
    // Male and Female beside Yes and No: asked only where the person said yes before.
    expect(asks(named("V1", "Male", "Female"), named("V2", "Yes", "No"))).toBe(false);
    expect(asks(named("V1", "Agree", "Disagree"), named("V2", "Yes", "No"), true)).toBe(true);
    // One slip in a name does not take the two columns apart.
    expect(asks(named("V1", "Yes", "No"), named("V2", "Yes", "Not"))).toBe(true);
    // Names that an SPSS file brings are words of its own, as before.
    expect(asks(bare, { ...named("V2", "Yes", "No"), named: undefined })).toBe(false);
  });

  it("belong together by their names where these say it, and by their numbers otherwise", () => {
    const [a, b] = [named("V1", "Yes", "No"), named("V2", "No", "Yes")];
    expect(calledBeside(a, b)(a, a.answers[0])).toBe("Yes");
    expect(calledBeside(a, b)(b, b.answers[1])).toBe("Yes");
    const meet = (x: DataColumn, y: DataColumn, counts?: (c: DataColumn, value: number) => boolean) => {
      const called = calledBeside(x, y, counts);
      return x.answers.map((answer, i) => called(x, answer) === called(y, y.answers[i]));
    };
    expect(meet(a, named("V2", "Agree", "Disagree"))).toEqual([true, true]);
    expect(meet(a, named("V2", "Yes", "no"))).toEqual([true, true]);
    // A name that only an answer left out has says nothing.
    const [x, y] = [named("V1", "Yes", "No", "Missing"), named("V2", "Agree", "Missing", "Gone")];
    expect(meet(x, y, (c, value) => value !== (c.key === "V1" ? 3 : 2))).toEqual([true, true, true]);
    // A number never gets a name that its own column has for another number.
    const [one, two] = [named("V1", "Yes", "2"), named("V2", "1", "Yes")];
    expect(one.answers.map((answer) => calledBeside(one, two)(one, answer))).toEqual(["Yes", "2"]);
  });
});

describe("an older result after the names were changed", () => {
  const sex: Mend = names;
  const passed: Mend = { type: "names", column: "V2", answers: [{ text: "No", value: 1 }, { text: "Yes", value: 2 }] };
  const about = (event: string, against: string) => ({ notes: [{ code: "event", detail: { key: "V2=2", names: [event] } }, { code: "compared_with", detail: { key: "V1=1", names: [against] } }], tables: [], question: null, shake: null }) as unknown as DataAnalysisResult;

  it("asks the same when several columns got names, or lost them", () => {
    for (const all of [[sex, passed], [passed, sex]]) {
      expect(saySame(about("2", "1"), about("Yes", "Male"), all, [], all)).toBe(true);
      expect(saySame(about("Yes", "Male"), about("2", "1"), all, all, [])).toBe(true);
      expect(saySame(about("2", "1"), about("No", "Male"), all, [], all)).toBe(false);
    }
  });

  it("keeps its own group and the people left out when a name was corrected", () => {
    const level = (two: string): Mend => ({ type: "names", column: "V3", answers: [{ text: "Low", value: 1 }, { text: two, value: 2 }, { text: "High", value: 3 }] });
    const group: Mend = { type: "same", column: "V3", texts: ["Low", "Mid"], to: "Not high", grouped: true };
    const own: Preparation = { ...NO_PREPARATION, mends: [level("Mid"), group], excluded: [{ type: "answer", column: "V3", text: "Mid" }] };
    const today: Preparation = { ...NO_PREPARATION, mends: [level("Medium")] };
    expect(withMendsOf(own, today)).toMatchObject({ mends: [level("Medium"), { ...group, texts: ["Low", "Medium"] }], excluded: [{ text: "Medium" }] });
    expect(calledSince([level("Mid")], [level("Medium")], "V3", "Mid")).toBe("Medium");
    expect(calledSince([level("Mid")], [], "V3", "Mid")).toBe("2");
  });
});
