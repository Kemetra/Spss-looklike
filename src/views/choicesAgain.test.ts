import { describe, expect, it } from "vitest";
import { copiedWords, plainRows } from "../copied";
import type { Axis, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type Choices, type Made, type SavedSession } from "./analysisChoices";
import { choicesAgain, hasChoices, isPreparedAlike } from "./choicesAgain";

const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 40, missing: 0, distinct: 5, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const axis = (key: string, name: string, items: string[], patch: Partial<Axis> = {}): Axis => ({ key, name, items, reversed: [], min: 1, max: 5, minAnswered: 1, ...patch }) as Axis;
const NAMES = ["sex", "q1", "q2", "q3"];
const sexes = (...texts: string[]) => column("V1", "sex", { kind: "text", categorical: true, answers: texts.map((text, i) => ({ value: i + 1, text, count: 20 })) as unknown as DataColumn["answers"] });
const file = (axes: Axis[], first = sexes("Male", "Female"), sha256 = "one"): DatasetSummary => ({
  token: "t", sha256, fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [],
  columns: [first, ...NAMES.slice(1).map((n, i) => column(`V${i + 2}`, n)), ...axes.map((a) => column(a.key, a.name, { origin: { type: "axis" } as unknown as DataColumn["origin"] }))],
});
const work = (preparation: Partial<Preparation>, choices: Partial<Choices>, patch: Partial<SavedSession> = {}) => ({
  version: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "one", columns: NAMES, choices: { ...NO_CHOICES, ...choices }, preparation: { ...NO_PREPARATION, ...preparation }, showResult: true, autoUpdate: true, ...patch,
}) as SavedSession;
const made = (before: SavedSession, patch: Partial<Made> = {}): Made => ({
  work: before, followUp: null,
  request: { analysis: "groups", outcome: before.choices.outcome, group: before.choices.group, variables: [], categories: [], missingCodes: [], theories: [], model: null, structure: null, map: null } as unknown as Made["request"],
  ...patch,
});
const trust = axis("S1", "Trust", ["V2", "V3"]);
const asked = { kind: "groups", outcome: "S1", group: "V1" } as unknown as Partial<Choices>;

describe("the choices of a result, opened again", () => {
  it("are the same ones while the data are as they were", () => {
    const then = made(work({ axes: [trust] }, asked));
    const now = work({ axes: [trust] }, { kind: "correlation" } as Partial<Choices>);
    expect(isPreparedAlike(then, now)).toBe(true);
    expect(choicesAgain(then, now, file([trust]))).toEqual(then.work.choices);
  });

  it("leave a gap where an axis is gone, or its key is another axis now", () => {
    const then = made(work({ axes: [trust] }, asked));
    for (const axes of [[], [axis("S1", "Ease", ["V4"])], [axis("S1", "Trust", ["V2", "V3", "V4"])], [{ ...trust, reversed: ["V3"] }]]) {
      const now = work({ axes }, {});
      expect(isPreparedAlike(then, now)).toBe(false);
      expect(choicesAgain(then, now, file(axes))).toMatchObject({ outcome: "", group: "V1" });
    }
  });

  it("stay where only something else was prepared", () => {
    const then = made(work({ axes: [trust] }, asked));
    const axes = [trust, axis("S2", "Ease", ["V4"])];
    const now = work({ axes }, {});
    expect(isPreparedAlike(then, now)).toBe(false);
    expect(choicesAgain(then, now, file(axes))).toMatchObject({ outcome: "S1", group: "V1" });
  });

  it("keep the chosen answer by its words, whatever its number is now", () => {
    const then = made(work({}, { kind: "logistic", outcome: "V1", event: "2" } as Partial<Choices>, { said: { "V1=2": "Female" } }));
    const mends = [{ type: "same" as const, column: "V1", texts: ["male", "Male"], to: "Male" }];
    expect(choicesAgain(then, work({ mends }, {}), file([], sexes("Female", "Male"))).event).toBe("1");
    expect(choicesAgain(then, work({ mends }, {}), file([], sexes("Male", "Other"))).event).toBe("");
  });

  it("take what was said last about a number that means no answer", () => {
    const then = made(work({}, { ...asked, outcome: "V2", noAnswer: { "V2:99": false } }));
    const now = work({}, { noAnswer: { "V2:99": true } });
    expect(choicesAgain(then, now, file([])).noAnswer).toEqual({ "V2:99": true });
  });

  it("take it along also where the result never used the column", () => {
    const then = made(work({}, { ...asked, outcome: "V2" }));
    const now = work({}, { noAnswer: { "V4:99": true } });
    expect(isPreparedAlike(then, now)).toBe(true);
    expect(choicesAgain(then, now, file([])).noAnswer).toEqual({ "V4:99": true });
  });

  it("leave a gap where the words of a column got other numbers, or the two people changed places", () => {
    const coded = (low: number, high: number) => ({ codings: [{ columns: ["V2"], answers: [{ text: "low", value: low }, { text: "high", value: high }] }] }) as Partial<Preparation>;
    const data = (...keys: string[]) => ({ ...file([]), columns: [...file([]).columns, ...keys.map((k) => column(k, k))] });
    const numbers = made(work(coded(1, 2), { ...asked, outcome: "C2" }));
    expect(choicesAgain(numbers, work(coded(1, 2), {}), data("C2")).outcome).toBe("C2");
    expect(choicesAgain(numbers, work(coded(2, 1), {}), data("C2")).outcome).toBe("");
    const pair = (first: string, second: string) => ({ joined: { unit: "V4", role: "V1", first, second } }) as unknown as Partial<Preparation>;
    const person = made(work(pair("Male", "Female"), { ...asked, outcome: "V3a" }));
    expect(choicesAgain(person, work(pair("Male", "Female"), {}), data("V3a")).outcome).toBe("V3a");
    expect(choicesAgain(person, work(pair("Female", "Male"), {}), data("V3a")).outcome).toBe("");
  });

  it("are there only for a question of its own", () => {
    const own = made(work({}, asked));
    expect(hasChoices(own)).toBe(true);
    expect(hasChoices(null)).toBe(false);
    expect(hasChoices({ ...own, leaveOut: [3] })).toBe(false);
    expect(hasChoices({ ...own, followUp: { kind: "shake", question: null } as unknown as Made["followUp"] })).toBe(false);
  });
});

describe("words for another program", () => {
  it("keep each number of a table under its own heading", () => {
    document.body.innerHTML = `<table><tr><th rowspan="2">Name</th><th colspan="2">Interval</th></tr><tr><th>Lower</th><th>Upper</th></tr><tr><td>A</td><td>1</td><td>2</td></tr></table>`;
    expect(plainRows([...document.querySelector("table")!.rows])).toEqual(["Name\tInterval\t", "\tLower\tUpper", "A\t1\t2"]);
  });


  it("have their direction, and never become tags", () => {
    const look = { style: "apa" } as Parameters<typeof copiedWords>[2];
    const said = copiedWords(["العمر < 30 & \"كبير\"", "p < .05"], "rtl", look);
    expect(said.text).toBe("العمر < 30 & \"كبير\"\np < .05");
    expect(said.html).toContain("العمر &lt; 30 &amp; &quot;كبير&quot;");
    expect(said.html.match(/dir="rtl"/g)).toHaveLength(3);
    expect(copiedWords(["x"], "ltr", { ...look, style: "thesis", font: "A'\"><b>", textSize: 14, tableSize: 12 } as typeof look).html).toContain("font-family:'Ab'");
  });
});
