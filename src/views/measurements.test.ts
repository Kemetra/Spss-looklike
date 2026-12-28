import { describe, expect, it } from "vitest";
import type { Axis, DatasetSummary } from "../types/dataAnalysis";
import type { Combined, CombinedFrom, Place, Time } from "../types/measurements";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "./analysisChoices";
import { carry, changedSources, firstPair, keptOf, measuringOf, nextName, placeFor, readCombinedFrom, whoLeft, withBy, withTimes } from "./measurements";

const time = (path: string, name: string, patch: Partial<Time> = {}): Time => ({ path, sheet: null, encoding: null, reading: null, name, by: null, ...patch });
const how = measuringOf([time("C:\\T\\Pre.xlsx", "before"), time("C:\\T\\Post.xlsx", "after")]);
const NAMES = ["before", "after"];

const axis = (key: string, name: string, items: string[], reversed: string[] = []): Axis => ({ key, name, items, reversed, min: 1, max: 5, minAnswered: 2 });
/** The file of the first measurement: Code, Gender, a1, a2, b1, b2. */
const work = (axes: Axis[], patch = {}): SavedSession => ({
  v: 1, source: { type: "file", path: "C:\\T\\Pre.xlsx" }, fileName: "Pre.xlsx", sheet: null, encoding: "UTF-8", sha256: "one", columns: ["Code", "Gender", "a1", "a2", "b1", "b2"],
  choices: NO_CHOICES, preparation: { ...NO_PREPARATION, axes, ...patch }, showResult: false, autoUpdate: true, savedAt: "2026-01-01T00:00:00Z",
});
const shared = (name: string): Place => ({ name, from: [name, name], time: null });
const each = (name: string, from: [string | null, string | null] = [name, name]): Place[] => NAMES.flatMap((n, t) => (from[t] === null ? [] : [{ name: `${name} (${n})`, from, time: t }])).sort((a, b) => a.time - b.time);
const inFile = (places: Place[]) => ({ columns: places.map((p, i) => ({ key: `V${i + 1}`, name: p.name, kind: "numeric", origin: null })) }) as unknown as DatasetSummary;
const scored = (data: DatasetSummary, ...names: string[]) => ({ ...data, columns: [...data.columns, ...names.map((name, i) => ({ key: `S${i + 1}`, name, kind: "numeric", origin: { type: "score" } }))] }) as unknown as DatasetSummary;

/** Code, Gender once; the questions of "before", then those of "after". */
const PLACES = [shared("Code"), shared("Gender"), ...["a1", "a2", "b1", "b2"].map((n) => each(n)[0]), ...["a1", "a2", "b1", "b2"].map((n) => each(n)[1])];

describe("what was decided about one measurement", () => {
  const made = (axes: Axis[], places = PLACES, patch = {}) => carry(work(axes, patch), 0, places, NAMES, inFile(places));

  it("keeps what was said of the rows and of chance, also when only one measurement has the column of the groups", () => {
    const apart = { rows: "apart", unit: null } as const;
    const said = (groups: string[] | null, places: Place[], rows: object = apart) => made([], places, { design: { ...rows, chance: { decided: true, groups } } }).design;
    const once = [shared("Code"), shared("Gender"), { name: "a1 (before)", from: ["a1", null], time: 0 } as Place, each("a2")[1]];
    // "a1" is the third column of the file, and stands in the first measurement alone.
    expect(said(["V3"], once)).toEqual({ ...apart, chance: { decided: true, groups: ["V3"] } });
    expect(said(["V2"], PLACES)).toEqual({ ...apart, chance: { decided: true, groups: ["V2"] } });
    expect(said(["V3"], PLACES)).toEqual({ ...apart, chance: { decided: true, groups: ["V3", "V7"] } });
    expect(said(null, PLACES)).toEqual({ ...apart, chance: { decided: true, groups: null } });
    expect(made([], PLACES, { design: apart }).design).toEqual(apart);
    // Without an answer on the rows there is no place for the one on chance.
    expect(said(["V2"], PLACES, { rows: "times", unit: "V1" })).toBeUndefined();
  });

  it("holds for each of them: an axis becomes one for every measurement, called after it", () => {
    const { axes } = made([axis("S1", "A", ["V3", "V4"], ["R4"]), axis("S2", "B", ["V5", "V6"])]);
    expect(axes.map(({ key, name, items, reversed }) => [key, name, items, reversed])).toEqual([
      ["S1", "A (before)", ["V3", "V4"], ["R4"]],
      ["S2", "A (after)", ["V7", "V8"], ["R8"]],
      ["S3", "B (before)", ["V5", "V6"], []],
      ["S4", "B (after)", ["V9", "V10"], []],
    ]);
  });

  it("keeps a total on the axes of its own measurement, also when the total stands first", () => {
    const { axes } = made([axis("S9", "All", ["S1", "S2"]), axis("S1", "A", ["V3", "V4"]), axis("S2", "B", ["V5", "V6"])]);
    expect(axes.slice(4).map(({ key, name, items }) => [key, name, items])).toEqual([["S5", "All (before)", ["S1", "S3"]], ["S6", "All (after)", ["S2", "S4"]]]);
  });

  it("leaves out an axis, and its total, where the questions were not asked", () => {
    const places = [shared("Code"), ...["a1", "a2"].map((n) => each(n)[0]), ...["b1", "b2"].map((n) => each(n, [n, null])[0]), ...["a1", "a2"].map((n) => each(n)[1])];
    const { axes } = made([axis("S1", "A", ["V3", "V4"]), axis("S2", "B", ["V5", "V6"]), axis("S3", "All", ["S1", "S2"])], places);
    expect(axes.map((a) => a.name)).toEqual(["A (before)", "A (after)", "B", "All"]);
  });

  it("stands once for columns that are in the file once, and people in pairs do not go along", () => {
    const places = ["Code", "Gender", "a1", "a2", "b1", "b2"].map(shared);
    const kept = made([axis("S1", "A", ["V3", "V4"])], places, {
      missing: [{ column: "V2", value: 9 }], codings: [{ columns: ["V3"], answers: [] }], joined: { unit: "V1", role: "V2" },
    });
    expect(kept.axes.map((a) => a.name)).toEqual(["A"]);
    expect([kept.missing, kept.codings.length, kept.joined]).toEqual([[{ column: "V2", value: 9 }], 1, null]);
    expect(made([], PLACES, { missing: [{ column: "V2", value: 9 }, { column: "V3", value: 9 }] }).missing.map((m) => m.column)).toEqual(["V2", "V3", "V7"]);
  });

  it("keeps the order of the answers for the same question of every measurement", () => {
    const data = inFile(PLACES);
    const words = { ...data, columns: data.columns.map((c) => ({ ...c, kind: "text" })) } as unknown as DatasetSummary;
    const answers = ["low", "middle", "high"];
    const kept = carry(work([], { orders: [{ column: "V2", answers }, { column: "V3", answers }] }), 0, PLACES, NAMES, words);
    expect(kept.orders).toEqual([{ column: "V2", answers }, { column: "V3", answers }, { column: "V7", answers }]);
  });

  it("finds the questions by the names in the file that was prepared", () => {
    // The second file calls them otherwise, and the work was done in the second.
    const places = [{ name: "Code", from: ["ID", "Code"], time: null }, ...["a1", "a2"].flatMap((n) => each(n, [`${n} pre`, n]))];
    expect(carry(work([axis("S1", "A", ["V3", "V4"])]), 1, places, NAMES, inFile(places)).axes.map((a) => a.items)).toEqual([["V2", "V4"], ["V3", "V5"]]);
  });
});

describe("the first comparison", () => {
  it("is of the first score that every measurement has, else of the first question", () => {
    const data = inFile(PLACES);
    expect(firstPair(scored(data, "B (before)", "A (before)", "A (after)"), PLACES, NAMES)).toEqual(["S2", "S3"]);
    expect(firstPair(data, PLACES, NAMES)).toEqual(["V3", "V7"]);
    // There are axes, but none for both, so the person chooses.
    expect(firstPair(scored(data, "Score"), PLACES, NAMES)).toEqual([]);
  });
});

describe("those who left", () => {
  const file = (places: Place[], gone: Record<string, number> = {}) => {
    const data = inFile(places);
    return { ...data, columns: data.columns.map((c) => ({ ...c, distinct: 5, missing: gone[c.name] ?? 0 })) } as unknown as DatasetSummary;
  };
  const seen = (joined: number, left: number) => ({ columns: PLACES, times: [{ by: "Code", missing: joined }, { by: "ID", missing: left }] }) as unknown as Combined;
  const gone = { "a1 (after)": 3, "a2 (after)": 3, "b1 (after)": 4, "b2 (after)": 3 };

  it("have nothing in the last measurement, and are compared on what the first one knew of everybody", () => {
    expect(whoLeft(file(PLACES, gone), seen(0, 3), NAMES)).toEqual({ empty: ["V7", "V8", "V9", "V10"], known: ["V2", "V3", "V4", "V5", "V6"] });
    // The score says it once, instead of each of its questions.
    const data = file(PLACES, gone);
    const withScores = { ...data, columns: [...data.columns, ...["A (before)", "A (after)"].map((name, i) => ({ key: `S${i + 1}`, name, kind: "numeric", distinct: 9, missing: 0, origin: { type: "score", items: i === 0 ? ["V3", "V4"] : ["V7", "V8"] } }))] } as unknown as DatasetSummary;
    expect(whoLeft(withScores, seen(0, 3), NAMES)?.known).toEqual(["V2", "S1"]);
  });

  it("are compared on what only the first measurement asked, such as age, beside the scores", () => {
    const places = [...PLACES, { name: "Age", from: ["Age", null], time: 0 }, { name: "m1", from: ["m1", null], time: 0 }, { name: "m2", from: ["m2", null], time: 0 }] as Place[];
    const data = file(places, gone);
    const [age, m1, m2] = data.columns.slice(-3).map((c) => c.key);
    const score = (key: string, name: string, items: string[]) => ({ key, name, kind: "numeric", distinct: 9, missing: 0, origin: { type: "score", items } });
    // "Mood" was measured only once, so it has no time in its name, and it stands for its questions too.
    const withScores = { ...data, columns: [...data.columns, score("S1", "A (before)", ["V3", "V4"]), score("S2", "A (after)", ["V7", "V8"]), score("S3", "Mood", [m1, m2])] } as unknown as DatasetSummary;
    expect(whoLeft(withScores, { ...seen(0, 3), columns: places }, NAMES)?.known).toEqual(["V2", "S1", "S3", age]);
  });

  it("are not compared on columns that those who joined later have too", () => {
    expect(whoLeft(file(PLACES, gone), seen(2, 3), NAMES)?.known).toEqual(["V3", "V4", "V5", "V6"]);
  });

  it("are not asked about where nobody left", () => {
    expect(whoLeft(file(PLACES), seen(2, 0), NAMES)).toBeNull();
  });
});

describe("names", () => {
  it("of the next measurement are free ones", () => {
    const more = (n: number) => `time ${n}`;
    expect(nextName([{ name: "before" }], NAMES, more)).toBe("after");
    expect(nextName([{ name: "after" }], NAMES, more)).toBe("before");
    expect(nextName([{ name: "before" }, { name: "after" }], NAMES, more)).toBe("time 3");
    expect(nextName([{ name: "a" }, { name: "time 3" }], NAMES, more)).toBe("time 4");
  });

  it("of the new file say what is in it, and hold nothing that Windows refuses", () => {
    expect(placeFor(how, "xlsx")).toBe("C:\\T\\Pre (before - after).xlsx");
    expect(placeFor(measuringOf([time("/data/a.b.sav", "1/3 "), time("/x.sav", "٢")]), "sav")).toBe("/data/a.b (13 - ٢).sav");
  });
});

describe("the way a file was put together", () => {
  const facts = (sheet: string, by: string, sha256: string) => ({ sheet, by, sha256, contents: `c-${sha256}` });
  const combined = { times: [facts("One", "Code", "a"), facts("Two", "ID", "b")] } as unknown as Combined;
  const joined = { ...how, once: { Gender: true }, same: [{ time: 1, text: "Mona A", knownAs: "Mona" }] };
  const kept = keptOf(joined, combined, "new");

  it("is kept with the proposed column as a decision, and names nobody", () => {
    expect(kept.times.map((t) => [t.sheet, t.by])).toEqual([["One", "Code"], ["Two", "ID"]]);
    expect(JSON.stringify(kept)).not.toContain("Mona");
    expect(readCombinedFrom(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
  });

  it("is not taken from a damaged file", () => {
    for (const broken of [null, {}, { ...kept, times: [kept.times[0]] }, { ...kept, read: [] }, { ...kept, times: [kept.times[0], { path: 3 }] }, { ...kept, sha256: undefined }]) expect(readCombinedFrom(broken)).toBeUndefined();
    expect(readCombinedFrom({ ...kept, repeated: "all", once: { a: "yes", b: false } })).toMatchObject({ repeated: "out", once: { b: false } });
  });

  it("says which of its files has other answers now", () => {
    const now = (contents: Record<string, string>) => changedSources(kept as CombinedFrom, ({ source }) => (source.type === "file" && contents[source.path] ? { sha256: "saved again", contents: contents[source.path] } : undefined) as never);
    expect(now({ "C:\\T\\Pre.xlsx": "c-a", "C:\\T\\Post.xlsx": "c-b" })).toEqual([]);
    expect(now({ "C:\\T\\Pre.xlsx": "c-a", "C:\\T\\Post.xlsx": "other" })).toEqual(["Post.xlsx"]);
    // A file that is not there now is another matter.
    expect(now({})).toEqual([]);
  });

  it("asks about spellings again when the files or the column are others", () => {
    expect(withTimes(joined, joined.times).same).toEqual([]);
    expect(withBy(joined, 1, "Name")).toMatchObject({ same: [], times: [{ by: null }, { by: "Name" }] });
  });
});
