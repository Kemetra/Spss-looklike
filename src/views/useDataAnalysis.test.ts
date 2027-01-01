import { lastPlace } from "./lastPlace";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary, Preparation, PublishedRequest, Reading } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, keepKnown, leadsTo, moveChoices, movePreparation, readChoices, readMade, readSession, requestAgain, withoutConstruct, type Made, type SavedSession } from "./analysisChoices";
import { DEFAULT_LOOK, changeLook } from "../look";
import type { Combined, Place } from "../types/measurements";
import { NO_SHELF, type DataShelf } from "./dataShelf";
import { showLike } from "./numberChecks";
import { useDataAnalysis, type ResultSink } from "./useDataAnalysis";

const PLAIN = { top: [], namesRow: null, startsWithPerson: false, withComma: null, below: [], underOneQuestion: 0 };

const column = (key: string, name: string): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 9, missing: 0, distinct: 9, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null,
});
const file = (token: string, names = ["a", "b", "c"], sha256 = "one"): DatasetSummary => ({
  token, sha256, fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 9, preview: [],
  columns: names.map((n, i) => column(`V${i + 1}`, n)),
});
const answer = (r: DataAnalysisRequest) => ({ ranAt: r.variables.join("+") }) as DataAnalysisResult;
const session = (patch: Partial<SavedSession> = {}): SavedSession => ({
  v: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: "UTF-8", sha256: "one", columns: ["a", "b", "c"],
  choices: { ...NO_CHOICES, chosen: ["V2"] }, showResult: true, autoUpdate: true, savedAt: "2026-01-01T00:00:00Z", ...patch,
});

const run = vi.spyOn(api, "runDataAnalysis");
const save = vi.spyOn(api, "saveAnalysisSession");
const load = vi.spyOn(api, "loadAnalysisSession");
const open = vi.spyOn(api, "openDataset");
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  run.mockReset().mockImplementation(async (r) => answer(r));
  save.mockReset().mockResolvedValue(undefined);
  load.mockReset().mockResolvedValue(null);
  open.mockReset().mockResolvedValue(file("t1"));
  vi.spyOn(api, "previewDataset").mockResolvedValue({ ...file("t1"), noticed: PLAIN });
  vi.spyOn(api, "openPreviewedDataset").mockResolvedValue(file("t1"));
});
afterEach(() => vi.useRealTimers());

async function opened() {
  const { result } = renderHook(() => useDataAnalysis());
  await wait(0);
  await act(() => result.current.lookAt("/f.csv"));
  expect(result.current.data).toBeNull();
  await act(() => result.current.openLooked());
  return result;
}

it("updates only after the person has pressed Run, and once for several quick changes", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V1"] }));
  await wait(2000);
  expect(run).not.toHaveBeenCalled();

  await act(async () => s.current.run());
  expect(s.current.fresh).toBe(true);
  act(() => s.current.change({ chosen: ["V1", "V2"] }));
  expect([s.current.fresh, s.current.updating, s.current.result?.ranAt]).toEqual([false, true, "V1"]);
  await wait(300);
  act(() => s.current.change({ chosen: ["V1", "V2", "V3"] }));
  await wait(700);
  expect(run).toHaveBeenCalledTimes(2);
  expect([s.current.fresh, s.current.result?.ranAt]).toEqual([true, "V1+V2+V3"]);

  // Another kind of analysis starts with the person again.
  act(() => s.current.change({ kind: "correlation" }));
  await wait(2000);
  expect(s.current.result).toBeNull();
  expect(run).toHaveBeenCalledTimes(2);
});

it("hides an old result when automatic updating is off or a choice is missing", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  act(() => s.current.change({ chosen: [] }));
  expect(s.current.result).toBeNull();
  act(() => {
    s.current.setAutoUpdate(false);
    s.current.change({ chosen: ["V2"] });
  });
  await wait(2000);
  expect(s.current.result).toBeNull();
  expect(run).toHaveBeenCalledTimes(1);
});

it("does not repeat a failed update, and drops a result that arrives after a new file", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  run.mockRejectedValueOnce("data_error|r_failed|");
  act(() => s.current.change({ chosen: ["V2"] }));
  await wait(5000);
  expect(run).toHaveBeenCalledTimes(2);
  expect([s.current.error, s.current.result]).toEqual(["data_error|r_failed|", null]);

  let finish = (_: DataAnalysisResult) => {};
  run.mockImplementationOnce(() => new Promise((r) => (finish = r)));
  act(() => s.current.change({ chosen: ["V3"] }));
  await wait(700);
  act(() => s.current.change({ kind: "correlation" }));
  await act(async () => finish(answer({ variables: ["late"] } as DataAnalysisRequest)));
  expect(s.current.result).toBeNull();
});

it("keeps the chosen answer when mended words give it another number", async () => {
  const answers = (texts: string[]) => texts.map((text, i) => ({ value: i + 1, text, count: 9 }));
  const sex = (texts: string[]): DataColumn => ({ ...column("V3", "c"), kind: "text", distinct: texts.length, answers: answers(texts) });
  const data = (token: string, texts: string[]) => ({ ...file(token), columns: [...file(token).columns.slice(0, 2), sex(texts)] });
  vi.spyOn(api, "openPreviewedDataset").mockResolvedValue(data("t1", ["FEMALE", "Female", "Male"]));
  const prepare = vi.spyOn(api, "prepareDataset").mockResolvedValue(data("t2", ["Female", "Male"]));
  const s = await opened();
  act(() => s.current.change({ kind: "known_number", task: "share", outcome: "V3", event: "3", known: "50" }));
  const mends = [{ type: "same" as const, column: "V3", texts: ["FEMALE", "Female"], to: "Female" }];
  await act(async () => void (await s.current.prepare({ ...NO_PREPARATION, mends })));
  expect(s.current.choices.event).toBe("2");
  await wait(2000);
  expect(save.mock.lastCall![0]).toMatchObject({ choices: { event: "2" }, said: { "V3=2": "Male" } });
  // Leaving people out does not touch the words.
  prepare.mockResolvedValue(data("t3", ["Female"]));
  await act(async () => void (await s.current.prepare({ ...NO_PREPARATION, mends, excluded: [{ type: "answer", column: "V3", text: "Male" }] })));
  expect(s.current.choices.event).toBe("2");
});

it("finds the chosen answer by its words in a file that has more of them", async () => {
  const text = (texts: string[]): DataColumn => ({ ...column("V1", "a"), kind: "text", answers: texts.map((t, i) => ({ value: i + 1, text: t, count: 9 })) });
  const newer = { ...file("t2", ["a", "b", "c"], "two"), columns: [text(["Maybe", "No", "Yes"]), ...file("t2").columns.slice(1)] };
  const work = (said?: Record<string, string>) => session({ showResult: false, choices: { ...NO_CHOICES, kind: "logistic", outcome: "V1", event: "2" }, ...(said && { said }) });
  for (const [saved, event] of [[work({ "V1=2": "Yes" }), "3"], [work(), "2"]] as const) {
    load.mockResolvedValue(saved);
    open.mockResolvedValue(newer);
    const { result } = renderHook(() => useDataAnalysis());
    await wait(0);
    await act(() => result.current.restore());
    expect(result.current.choices.event).toBe(event);
  }
});

it("saves the choices but no rows, and never before it knows about earlier work", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V2"] }));
  await wait(500);
  expect(s.current.autosaved).toBe(true);
  const last = save.mock.lastCall![0]!;
  expect(last).toMatchObject({ source: { type: "file", path: "/f.csv" }, columns: ["a", "b", "c"], choices: { chosen: ["V2"] }, showResult: false });
  expect(last).not.toHaveProperty("preview");

  load.mockResolvedValue(session());
  const next = renderHook(() => useDataAnalysis());
  await wait(1000);
  expect(next.result.current.offer?.fileName).toBe("f.csv");
  save.mockClear();
  await wait(1000);
  expect(save).not.toHaveBeenCalled();
});

it("continues the saved work with its result", async () => {
  load.mockResolvedValue(session());
  const { result: s } = renderHook(() => useDataAnalysis());
  await wait(0);
  await act(() => s.current.restore());
  expect([s.current.offer, s.current.fileChanged, s.current.result?.ranAt]).toEqual([null, false, "V2"]);
});

it("follows columns by name in a file that changed, and lets the person run it", async () => {
  load.mockResolvedValue(session());
  open.mockResolvedValue(file("t2", ["new", "a", "b"], "two"));
  const { result: s } = renderHook(() => useDataAnalysis());
  await wait(0);
  await act(() => s.current.restore());
  await wait(2000);
  expect([s.current.fileChanged, s.current.choices.chosen]).toEqual([true, ["V3"]]);
  expect(run).not.toHaveBeenCalled();
});

it("keeps the offer when the file is missing", async () => {
  load.mockResolvedValue(session());
  open.mockRejectedValue("data_error|file_not_found|");
  const { result: s } = renderHook(() => useDataAnalysis());
  await wait(0);
  await act(() => s.current.restore());
  expect(s.current.offer).not.toBeNull();
  expect(s.current.error).toBe("data_error|file_not_found|");
  await act(async () => s.current.forget());
  expect(save).toHaveBeenLastCalledWith(null);
});

it("moves answers with their columns and ignores unreadable saved work", () => {
  const saved = session({
    choices: { ...NO_CHOICES, outcome: "V1", group: "V3", roles: { V1: "code", V3: "amount" }, noAnswer: { "V1:99": true, "V3:-1": true } },
  });
  expect(moveChoices(saved, file("t", ["x", "a"], "two"))).toMatchObject({ outcome: "V2", group: "", roles: { V2: "code" }, noAnswer: { "V2:99": true } });
  expect(moveChoices(saved, file("t", ["x", "a"], "two")).noAnswer).toEqual({ "V2:99": true });
  expect(readSession({ ...session(), v: 2 })).toBeNull();
  expect(readSession({ ...session(), choices: { kind: "other" } })).toBeNull();
  expect(readSession("text")).toBeNull();
  // Work saved before questionnaires could be prepared still opens.
  expect(readSession(JSON.parse(JSON.stringify(session())))).toEqual(session({ preparation: NO_PREPARATION }));
});

it("shows calculated numbers with the digits of the known answer", () => {
  expect(showLike("2.072", 2.07167)).toBe("2.072");
  expect(showLike("-3482258.63459582", -3482258.6345958)).toBe("-3482258.63459580");
  expect(showLike("0.000429796848199937", 0.00042979684819993)).toBe("0.000429796848199930");
});

const prepared: Preparation = {
  missing: [{ column: "V3", value: 99 }],
  codings: [{ columns: ["V1", "V2"], answers: [{ text: "نعم", value: 1 }, { text: "لا", value: 0 }] }],
  axes: [{ key: "S1", name: "x", items: ["C1", "C2", "V3"], reversed: ["C2"], min: 0, max: 1, minAnswered: 0.8 }],
  words: { coded: "n", reversed: "r" },
};

it("moves the preparation with the columns of a changed file, and never takes C2 or S1 for the file's second or first column", () => {
  const saved = session({ preparation: prepared, choices: { ...NO_CHOICES, chosen: ["S1", "R2", "C1", "V3"] } });
  const now = file("t2", ["new", "b", "a"], "two");
  const moved = movePreparation(saved, now);
  expect(moved.codings[0].columns).toEqual(["V3", "V2"]);
  expect(moved.axes[0]).toMatchObject({ items: ["C3", "C2"], reversed: ["C2"] });
  expect(moved.missing).toEqual([]);
  expect(moveChoices(saved, now).chosen).toEqual(["S1", "R2", "C3"]);
});

it("moves a joined pair and its columns with a changed file, and undoes the joining when its column is gone", () => {
  const joined = { unit: "V1", role: "V2", first: "x", second: "y" };
  const saved = session({ preparation: { ...prepared, joined }, choices: { ...NO_CHOICES, chosen: ["S1a", "C1b", "V3a", "V1"] } });
  const now = file("t2", ["new", "b", "a"], "two");
  expect(movePreparation(saved, now).joined).toEqual({ ...joined, unit: "V3", role: "V2" });
  expect(moveChoices(saved, now).chosen).toEqual(["S1a", "C3b", "V3"]);
  expect(movePreparation(saved, file("t2", ["a", "c"], "two")).joined).toBeNull();
});

it("does not take row numbers to another file, and says that the step is lost", () => {
  const excluded = [{ type: "rows" as const, rows: [4] }, { type: "answer" as const, column: "V2", text: "x" }];
  const saved = session({ preparation: { ...prepared, excluded }, choices: NO_CHOICES });
  expect(movePreparation(saved, file("t2", ["b", "a"], "two")).excluded).toEqual([{ type: "rows", rows: [] }, { type: "answer", column: "V1", text: "x" }]);
});

it("saves the names of the file's columns, not those of the joined rows", async () => {
  const joinedFile = {
    ...file("t2"),
    columns: [column("V1", "a"), column("V3a", "c (x)"), column("V3b", "c (y)")],
    joined: { unit: "a", role: "b", roles: ["x", "y"] as [string, string], units: 2, leftOut: [], leftOutTotal: 0, otherRows: 0, fileColumns: ["a", "b", "c"] },
  };
  vi.spyOn(api, "prepareDataset").mockReset().mockResolvedValue(joinedFile);
  const s = await opened();
  await act(async () => expect(await s.current.prepare({ ...NO_PREPARATION, joined: { unit: "V1", role: "V2", first: "x", second: "y" } })).toBeNull());
  act(() => s.current.change({ chosen: ["V3a"] }));
  await wait(500);
  expect(save.mock.lastCall![0]!.columns).toEqual(["a", "b", "c"]);
});

it("saves the preparation, restores it before the choices, and keeps what still fits", async () => {
  const prepare = vi.spyOn(api, "prepareDataset").mockReset();
  const withScore = { ...file("t2"), columns: [...file("t2").columns, { ...column("S1", "x"), origin: { type: "score" as const, items: ["V1", "V2"], min: 1, max: 5, minAnswered: 1, total: false, partial: 0, unscored: 0 } }] };
  prepare.mockResolvedValue(withScore);
  const s = await opened();
  await act(async () => expect(await s.current.prepare(prepared)).toBeNull());
  act(() => s.current.change({ chosen: ["S1", "V1"] }));
  await wait(500);
  const saved = save.mock.lastCall![0]!;
  expect(saved.columns).toEqual(["a", "b", "c"]);
  expect(saved.preparation).toEqual(prepared);

  load.mockResolvedValue(saved);
  const again = renderHook(() => useDataAnalysis()).result;
  await wait(0);
  await act(() => again.current.restore());
  expect(prepare).toHaveBeenLastCalledWith("t1", prepared);
  expect([again.current.choices.chosen, again.current.lostSteps.length, again.current.fileChanged]).toEqual([["S1", "V1"], 0, false]);

  // The axis no longer works: the other steps stay, and the choice of its score goes.
  prepare.mockImplementation(async (_, p) => {
    if (p.axes.length > 0) throw new Error("data_error|outside_scale|");
    return file("t3");
  });
  const third = renderHook(() => useDataAnalysis()).result;
  await wait(0);
  await act(() => third.current.restore());
  expect(third.current.preparation).toMatchObject({ missing: prepared.missing, codings: prepared.codings, axes: [] });
  expect([third.current.choices.chosen, third.current.lostSteps.map((s) => s.what)]).toEqual([["V1"], ["axis"]]);

  // A decision the data refuses changes nothing and is explained.
  await act(async () => expect(await third.current.prepare(prepared)).toBeInstanceOf(Error));
  expect(third.current.preparation.axes).toEqual([]);
});

it("brings back what waited for a new word, once the person has said what it means", async () => {
  const mend = (texts: string[]) => ({ type: "numbers" as const, column: "V1", answers: texts.map((text) => ({ text, value: 30 })) });
  const axis = { key: "S1", name: "x", items: ["V1", "V2"], reversed: [], min: 1, max: 5, minAnswered: 1 };
  const saved = session({ preparation: { ...NO_PREPARATION, mends: [mend(["thirty"])], axes: [axis], excluded: [{ type: "rows", rows: [4, 9] }] }, choices: NO_CHOICES });
  const fresh = file("n1", ["a", "b"], "new");
  open.mockResolvedValue({ ...fresh, columns: fresh.columns.map((c) => (c.key === "V1" ? { ...c, kind: "text" as const } : c)) });
  // The new version has another word, and an axis of words cannot be calculated.
  vi.spyOn(api, "prepareDataset").mockReset().mockImplementation(async (_, p) => {
    const words = p.mends?.flatMap((m) => (m.type === "numbers" ? m.answers.map((a) => a.text) : [])) ?? [];
    if ((p.mends ?? []).length > 0 && !words.includes("fifty")) throw new Error("data_error|mend_incomplete|fifty");
    if (p.axes.length > 0 && words.length === 0) throw new Error("data_error|not_numeric|a");
    if (p.excluded?.some((e) => e.type === "rows" && e.rows.length === 0)) throw new Error("data_error|no_rows|");
    return { ...file("n2", ["a", "b"]), sha256: "new" };
  });
  load.mockResolvedValue(saved);
  const s = renderHook(() => useDataAnalysis()).result;
  await wait(0);
  await act(() => s.current.restore(undefined, true));
  expect(s.current.lostSteps.map((d) => [d.what, d.names, d.detail])).toEqual([["words", ["a"], undefined], ["rows", [], "4، 9"], ["axis", ["x"], undefined]]);
  expect([s.current.tab, s.current.goneColumns]).toEqual([expect.any(String), ["c"]]);

  await act(async () => expect(await s.current.prepare({ ...s.current.preparation, mends: [mend(["thirty", "fifty"])] })).toBeNull());
  expect(s.current.preparation.axes).toEqual([axis]);
  // Rows of the older file wait until the person names rows again.
  expect(s.current.lostSteps.map((d) => d.what)).toEqual(["rows"]);
  await act(async () => expect(await s.current.prepare({ ...s.current.preparation, excluded: [{ type: "rows", rows: [5] }] })).toBeNull());
  expect(s.current.lostSteps).toEqual([]);
});

it("asks what a column of an axis is called in a newer file, and goes on with the whole axis", async () => {
  const axis = { key: "S1", name: "x", items: ["V1", "V2", "V3"], reversed: ["V2"], min: 1, max: 5, minAnswered: 1 };
  const named = ["a", "about b", "c"];
  open.mockResolvedValue(file("n1", named, "new"));
  const prepare = vi.spyOn(api, "prepareDataset").mockReset().mockImplementation(async () => file("n2", named, "new"));
  load.mockResolvedValue(session({ preparation: { ...NO_PREPARATION, axes: [axis] }, choices: NO_CHOICES }));
  const s = renderHook(() => useDataAnalysis()).result;
  await wait(0);
  await act(() => s.current.restore(undefined, true));
  expect(s.current.preparation.axes[0].items).toEqual(["V1", "V3"]);
  expect(s.current.otherNamed).toMatchObject({ gone: ["b"], free: ["about b"], axes: [{ name: "x", was: 3, now: 2 }] });

  await act(() => s.current.nameColumns({ b: "about b" }));
  expect(prepare.mock.lastCall![1].axes).toEqual([axis]);
  expect([s.current.preparation.axes, s.current.otherNamed, s.current.goneColumns, s.current.calledNow]).toEqual([[axis], null, [], { b: "about b" }]);
});

it("asks no more about a column once it is another question, or once something else was decided", async () => {
  const axis = { key: "S1", name: "x", items: ["V1", "V2", "V3"], reversed: [], min: 1, max: 5, minAnswered: 1 };
  open.mockResolvedValue(file("n1", ["a", "d", "c"], "new"));
  vi.spyOn(api, "prepareDataset").mockReset().mockImplementation(async () => file("n2", ["a", "d", "c"], "new"));
  load.mockResolvedValue(session({ preparation: { ...NO_PREPARATION, axes: [axis] }, choices: NO_CHOICES }));
  for (const settle of [(s: ReturnType<typeof useDataAnalysis>) => s.nameColumns(null), (s: ReturnType<typeof useDataAnalysis>) => s.prepare({ ...s.preparation, missing: [{ column: "V1", value: 9 }] })]) {
    const s = renderHook(() => useDataAnalysis()).result;
    await wait(0);
    await act(() => s.current.restore(undefined, true));
    expect(s.current.otherNamed).not.toBeNull();
    await act(async () => void (await settle(s.current)));
    expect(s.current.otherNamed).toBeNull();
    expect(s.current.preparation.axes[0].items).toEqual(["V1", "V3"]);
  }
});

it("builds a model from columns that can take their place, and moves it with a changed file", () => {
  const data = file("t", ["a", "b", "c", "d"]);
  const model = { ...NO_CHOICES, kind: "mediation" as const, chosen: ["V4"], outcome: "V3", focal: "V1", mediators: ["V2"] };
  expect(readChoices(data, model).request).toMatchObject({
    outcome: "V3", group: null, variables: [], model: { focal: "V1", mediators: ["V2"], moderator: null, serial: false },
  });
  // A column cannot be two things at once, and a mediator that became the result is no longer a mediator.
  expect(readChoices(data, { ...model, outcome: "V2" }).request).toBeNull();
  expect(readChoices(data, { ...model, covariates: ["V1", "V4"] }).request!.variables).toEqual(["V4"]);
  expect(readChoices(data, { ...model, kind: "moderation" }).request).toBeNull();
  expect(readChoices(data, { ...model, kind: "moderation", moderator: "V2" }).request!.model).toMatchObject({ mediators: [], moderator: "V2" });

  const saved = session({ choices: { ...model, moderator: "V2", covariates: ["V3"] } });
  expect(moveChoices(saved, file("t2", ["x", "b", "a"], "two"))).toMatchObject({ focal: "V3", mediators: ["V2"], moderator: "V2", covariates: [], outcome: "" });
  expect(keepKnown({ ...model, focal: "S1", mediators: ["S2", "V2"] }, data)).toMatchObject({ focal: "", mediators: ["V2"] });
});

it("builds a model of constructs, and keeps it whole when columns or constructs go", () => {
  const data = file("t", ["a", "b", "c", "d"]);
  const [x, m, y] = [["V1", "V2"], ["V3"], ["V4"]].map((items, i) => ({ name: "XMY"[i], items, formative: false }));
  const pls = { ...NO_CHOICES, kind: "pls" as const, constructs: [x, m, y], paths: [[0, 1], [1, 2]] as [number, number][] };
  expect(readChoices(data, pls).request).toMatchObject({ outcome: null, variables: [], model: null, structure: { constructs: [x, m, y], paths: [[0, 1], [1, 2]] } });
  // Every construct needs a name of its own, items of its own and an arrow.
  expect(readChoices(data, { ...pls, constructs: [x, m, { ...y, name: "" }] }).request).toBeNull();
  expect(readChoices(data, { ...pls, constructs: [x, m, { ...y, name: "X" }] }).request).toBeNull();
  expect(readChoices(data, { ...pls, constructs: [x, m, { ...y, items: ["V1"] }] }).request).toBeNull();
  expect(readChoices(data, { ...pls, paths: [[0, 1]] }).request).toBeNull();

  expect([leadsTo(pls.paths, 0, 2), leadsTo(pls.paths, 2, 0)]).toEqual([true, false]);
  expect(withoutConstruct({ ...pls, paths: [[0, 1], [0, 2]] }, 1)).toEqual({ constructs: [x, y], paths: [[0, 1]], moderations: [], rests: [] });

  const moved = moveChoices(session({ choices: pls }), file("t2", ["x", "b", "a"], "two"));
  expect(moved.constructs.map((c) => c.items)).toEqual([["V3", "V2"], [], []]);
  expect(keepKnown({ ...pls, constructs: [{ ...x, items: ["S1", "V2"] }] }, data).constructs[0].items).toEqual(["V2"]);
  // Only a column with two answers that is not an item can split the people.
  const two = data.columns.map((c) => (c.key === "V4" ? { ...c, categorical: true, distinct: 3, suspectCodes: [99], answers: [1, 2, 99].map((value) => ({ value, text: String(value), count: 5 })) } : c));
  const split = { ...pls, constructs: [x, m], paths: [[0, 1]] as [number, number][], modelGroup: "V4" };
  expect(readChoices({ ...data, columns: two }, split).request).toMatchObject({ group: "V4" });
  expect(readChoices(data, split).request).toMatchObject({ group: null });
  expect(readChoices({ ...data, columns: two }, { ...pls, modelGroup: "V4" }).request).toMatchObject({ group: null });
  const ranged = (range: unknown) => readSession(session({ choices: { ...pls, constructs: [{ ...x, range } as typeof x, m, y] } }));
  expect(ranged([1, 5])?.choices.constructs[0].range).toEqual([1, 5]);
  expect(ranged([5, 1])).toBeNull();
  // An arrow to a construct that is not there would break the page.
  expect(readSession(session({ choices: pls }))?.choices.paths).toHaveLength(2);
  expect(readSession(session({ choices: { ...pls, paths: [[0, 7]] } }))).toBeNull();
});

it("reads a cause map, moves it with a changed file, and does not calculate again for a moved box", () => {
  const data = file("t", ["a", "b", "c"]);
  const map = {
    nodes: [{ id: "V1", x: 90, y: 220 }, { id: "V3", x: 670, y: 220 }, { id: "V2", x: 1, y: 2 }, { id: "H1", x: 3, y: 4, name: "motivation" }],
    arrows: [{ from: "V1", to: "V3" }, { from: "V2", to: "V1" }, { from: "V2", to: "V3" }, { from: "H1", to: "V2" }],
    hold: null,
  };
  const choices = { ...NO_CHOICES, kind: "cause_map" as const, focal: "V1", outcome: "V3", map };
  expect(readChoices(data, choices).request).toMatchObject({
    outcome: "V3", variables: ["V2"], model: null,
    map: { focal: 0, outcome: 1, held: [2], lacking: [], arrows: [[0, 1], [2, 0], [2, 1], [3, 2]], claims: [] },
  });
  // Without a way from the cause to the result there is no question to answer.
  expect(readChoices(data, { ...choices, map: { ...map, arrows: map.arrows.slice(1) } }).request).toBeNull();
  const moved = moveChoices(session({ choices }), file("t2", ["c", "a"], "two"));
  expect(moved.map.nodes.map((n) => n.id)).toEqual(["V2", "V1", "H1"]);
  expect(moved.map.arrows).toEqual([{ from: "V2", to: "V1" }]);
  expect(keepKnown(choices, file("t3", ["a"])).map.nodes.map((n) => n.id)).toEqual(["V1", "H1"]);
  // Work saved before the map existed is still readable, and a broken map is not.
  expect(readSession({ ...session(), choices: { ...choices, map: undefined } })).not.toBeNull();
  expect(readSession({ ...session(), choices: { ...choices, map: { nodes: [{}], arrows: [], hold: null } } })).toBeNull();
});

it("tells the output list which results are new and which are updates", async () => {
  const seen: string[] = [];
  const kept: string[][] = [];
  const { result: s } = renderHook(() => useDataAnalysis({ onResult: (r, how, made) => (seen.push(`${how} ${r.ranAt}`), kept.push(made!.work.choices.chosen)), onDraft: () => {} }));
  await wait(0);
  await act(() => s.current.lookAt("/f.csv"));
  await act(() => s.current.openLooked());
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  act(() => s.current.change({ chosen: ["V2"] }));
  await wait(700);
  // Pressing Run again without a change gives the same numbers, so it is not a second result.
  await act(async () => s.current.run());
  act(() => s.current.setAutoUpdate(false));
  act(() => s.current.change({ chosen: ["V3"] }));
  await act(async () => s.current.run());
  expect(seen).toEqual(["new V1", "update V2", "again V2", "new V3"]);
  expect(kept).toEqual([["V1"], ["V2"], ["V2"], ["V3"]]);
});

it("opens the data of an output file without running anything", async () => {
  const { result: s } = renderHook(() => useDataAnalysis());
  await wait(0);
  await act(() => s.current.continueWith(session()));
  await wait(2000);
  expect([s.current.data?.token, s.current.choices.chosen]).toEqual(["t1", ["V2"]]);
  expect(run).not.toHaveBeenCalled();
});

it("goes on with the analysis when a file opens, but never takes the person from a side they chose meanwhile", async () => {
  const s = await opened();
  act(() => s.current.setTab("check"));
  await act(() => s.current.continueWith(session()));
  expect(s.current.tab).toBe("analyse");
  let arrive = (_: DatasetSummary) => {};
  open.mockImplementationOnce(() => new Promise((r) => (arrive = r)));
  let done: Promise<boolean> | undefined;
  act(() => void (done = s.current.continueWith(session())));
  act(() => s.current.setTab("check"));
  await act(async () => {
    arrive(file("t2"));
    await done;
  });
  expect([s.current.data?.token, s.current.tab]).toEqual(["t2", "check"]);
});

it("replays the preparation of an output file, and puts it in the snapshot", async () => {
  const prepare = vi.spyOn(api, "prepareDataset").mockReset().mockResolvedValue(file("t2"));
  const { result: s } = renderHook(() => useDataAnalysis());
  await wait(0);
  await act(() => s.current.continueWith(session({ preparation: prepared })));
  expect(prepare).toHaveBeenLastCalledWith("t1", prepared);
  expect(s.current.snapshot()?.preparation).toEqual(prepared);
});

it("asks what a test for categories needs, and drops columns that do not fit it", () => {
  const data = file("t", ["before", "after", "city", "score"]);
  const words = (texts: string[]) => ({ kind: "text" as const, distinct: texts.length, answers: texts.map((text, i) => ({ value: i + 1, text, count: 3 })) });
  Object.assign(data.columns[0], words(["No", "Yes"]));
  Object.assign(data.columns[1], words(["Yes", "No"]));
  Object.assign(data.columns[2], words(["Cairo", "Giza", "Minya"]));
  data.columns[3].distinct = 40;
  const choices = { ...NO_CHOICES, kind: "association" as const, outcome: "V1", group: "V2" };
  // The same two answers may be one question asked twice, and only the person knows.
  expect(readChoices(data, choices)).toMatchObject({ maybeTwice: true, request: null });
  expect(readChoices(data, { ...choices, askedTwice: true }).request).toMatchObject({ outcome: "V1", group: "V2", paired: true });
  expect(readChoices(data, { ...choices, group: "V3", askedTwice: true }).request).toMatchObject({ group: "V3", paired: false });
  expect(readChoices(data, { ...choices, outcome: "V4" }).request).toBeNull();
  expect(readChoices(data, { ...choices, kind: "compare_groups", group: "V3", paired: false }).request).toBeNull();
});

it("sends ranks and Scheffé only where they mean something", () => {
  const data = file("t", ["a", "b", "c"]);
  const wish = { ...NO_CHOICES, ranks: true, scheffe: true, chosen: ["V3", "V1"] };
  expect(readChoices(data, { ...wish, kind: "correlation" }).request).toMatchObject({ ranks: false, scheffe: false });
  // The order in which the measurements were chosen is kept.
  expect(readChoices(data, { ...wish, kind: "repeated" }).request).toMatchObject({ ranks: true, variables: ["V3", "V1"] });
  expect(readChoices(data, { ...wish, kind: "repeated", chosen: ["V1"] }).request).toBeNull();
});

it("keeps an answer with the regression it was asked about, beside the other results", async () => {
  const onResult = vi.fn();
  const { result: s } = renderHook(() => useDataAnalysis({ onResult, onDraft: () => {} }));
  await wait(0);
  await act(() => s.current.lookAt("/f.csv"));
  await act(() => s.current.openLooked());
  act(() => s.current.change({ kind: "regression", outcome: "V1", chosen: ["V2"] }));
  await act(async () => s.current.run());

  const question = { factor: "V2", from: 1, to: 3, matters: null };
  await act(() => s.current.ask(question));
  expect(run.mock.lastCall![0]).toMatchObject({ analysis: "ask", outcome: "V1", variables: ["V2"], question });
  expect(onResult.mock.lastCall![1]).toBe("beside");
  // What is kept with each result makes the same request again, also after the choices on the page change.
  const [first, second] = onResult.mock.calls.map((c) => c[2] as Made);
  const data = s.current.data!;
  act(() => s.current.change({ chosen: ["V3"] }));
  expect(requestAgain(data, first)).toEqual(run.mock.calls[0][0]);
  expect(requestAgain(data, second)).toEqual(run.mock.calls[1][0]);
  expect(second.work).toMatchObject({ source: { path: "/f.csv" }, columns: ["a", "b", "c"], choices: { chosen: ["V2"] } });
  act(() => s.current.change({ chosen: ["V2"] }));
  expect(s.current.answer).not.toBeNull();
  // The same question again is not a second result.
  await act(() => s.current.ask(question));
  expect(run).toHaveBeenCalledTimes(2);

  // The test on new people stands beside the answer, and is not run twice either.
  await act(() => s.current.predict());
  await act(() => s.current.predict());
  expect(run).toHaveBeenCalledTimes(3);
  expect(run.mock.lastCall![0]).toMatchObject({ analysis: "prediction", outcome: "V1", variables: ["V2"] });
  expect([s.current.predicted, s.current.answer].every(Boolean)).toBe(true);

  run.mockRejectedValueOnce("data_error|outside_seen|b");
  await act(() => s.current.ask({ ...question, to: 99 }));
  expect([s.current.answer, s.current.askError, s.current.error]).toEqual([null, "data_error|outside_seen|b", null]);

  // Another regression: neither the old answer nor the old problem belongs to it.
  act(() => s.current.change({ chosen: ["V2", "V3"] }));
  await wait(700);
  expect([s.current.fresh, s.current.answer, s.current.askError, s.current.predicted]).toEqual([true, null, null, null]);
});

it("repeats the last analysis without some people, and keeps what made it", async () => {
  const onResult = vi.fn();
  const { result: s } = renderHook(() => useDataAnalysis({ onResult, onDraft: vi.fn() }));
  await wait(0);
  await act(() => s.current.lookAt("/f.csv"));
  vi.spyOn(api, "openPreviewedDataset").mockResolvedValue(file("t1", [..."abcdefgh"]));
  await act(() => s.current.openLooked());
  act(() => s.current.change({ chosen: ["V2"] }));
  await act(() => s.current.run()!);
  act(() => s.current.change({ kind: "answer_signs", chosen: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `V${i}`) }));
  await act(() => s.current.run()!);
  expect(run.mock.lastCall![0].analysis).toBe("answer_signs");

  await act(() => s.current.compareWithout([3, 8]));
  expect(run.mock.lastCall![0]).toEqual({ ...run.mock.calls[0][0], leaveOut: [3, 8] });
  expect(s.current.without).not.toBeNull();
  const [, how, made] = onResult.mock.lastCall! as [unknown, string, Made];
  expect(how).toBe("beside");
  expect(requestAgain(s.current.data!, made)).toEqual(run.mock.lastCall![0]);
  expect(readMade(JSON.parse(JSON.stringify(made)))?.leaveOut).toEqual([3, 8]);
  expect(readMade({ ...made, leaveOut: ["3"] })).toBeNull();
});

it("drops the answer about typed numbers that changed meanwhile", async () => {
  const onResult = vi.fn();
  const { result: s } = renderHook(() => useDataAnalysis({ onResult, onDraft: vi.fn() }));
  let finish = (_: DataAnalysisResult) => {};
  vi.spyOn(api, "analysePublished").mockImplementation(() => new Promise((done) => (finish = done)));
  const typed: PublishedRequest = { source: "", matters: null, numbers: { type: "checks", checks: [] } };
  let running: Promise<void>;
  act(() => void (running = s.current.analysePublished(typed)));
  act(() => s.current.setPublished({ ...s.current.published, lines: "z = 2" }));
  await act(async () => {
    finish({} as DataAnalysisResult);
    await running;
  });
  expect([s.current.publishedResult, s.current.busy, onResult.mock.calls.length]).toEqual([null, null, 0]);
});

it("sends a covariance model with or without arrows, and only pairs that are still in it", () => {
  const data = file("t1", ["a", "b", "c", "d"]);
  const x = { name: "X", items: ["V1", "V2"], formative: true };
  const y = { name: "Y", items: ["V3"], formative: false };
  const sem = { ...NO_CHOICES, kind: "sem" as const, constructs: [x, y], errors: [["V1", "V2"], ["V1", "V3"], ["V1", "V4"]] as [string, string][] };
  // An axis with one item has no error to correlate.
  expect(readChoices(data, sem).request?.structure).toEqual({ constructs: [{ ...x, formative: false }, y], paths: [], errors: [["V1", "V2"]] });
  expect(readChoices(data, { ...sem, constructs: [x] }).request).not.toBeNull();
  expect(readChoices(data, { ...sem, kind: "pls" }).request).toBeNull();
  // The range of answers belongs to PLS-SEM only.
  expect(readChoices(data, { ...sem, constructs: [{ ...x, range: [1, 5] }] }).request?.structure?.constructs[0].range).toBeUndefined();
  const moved = moveChoices(session({ choices: sem, columns: ["a", "b", "c", "d"] }), file("t2", ["b", "a", "c"], "two"));
  expect(moved.errors).toEqual([["V2", "V1"], ["V2", "V3"]]);
  // Saved before pairs existed, and broken.
  const older: Partial<typeof sem> = { ...sem };
  delete older.errors;
  expect(readSession(session({ choices: older as typeof sem }))?.choices.errors).toEqual([]);
  expect(readSession(session({ choices: { ...sem, errors: [["V1"]] as unknown as [string, string][] } }))).toBeNull();
});

/** The page with a list of data files, as the thesis keeps it. */
async function withList(knows = true, more: Partial<ResultSink> = {}) {
  let shelf: DataShelf = NO_SHELF;
  const onResult = vi.fn();
  const { result } = renderHook(() => useDataAnalysis({ onResult, onDraft: () => {}, onShelf: (change) => (shelf = change(shelf)), knows: () => knows, ...more }));
  await wait(0);
  const openFile = async (path: string, sha256: string) => {
    const summary = { ...file(sha256, undefined, sha256), fileName: path.slice(1) };
    vi.mocked(api.previewDataset).mockResolvedValueOnce({ ...summary, noticed: PLAIN });
    vi.mocked(api.openPreviewedDataset).mockResolvedValueOnce(summary);
    open.mockResolvedValue(summary);
    await act(() => result.current.lookAt(path));
    await act(() => result.current.openLooked());
  };
  vi.spyOn(api, "prepareDataset").mockImplementation(async (token) => ({ ...file("prepared", undefined, token === "prepared" ? "one" : token) }));
  return { s: result, openFile, onResult, list: () => shelf };
}
const nine: Preparation = { ...NO_PREPARATION, missing: [{ column: "V1", value: 9 }] };

it("brings a file back with what was done in it, after another one was open", async () => {
  const { s, openFile, list } = await withList();
  await openFile("/f.csv", "one");
  act(() => s.current.setTab("prepare"));
  await act(async () => void (await s.current.prepare(nine)));
  await openFile("/g.csv", "two");
  expect(s.current.preparation).toEqual(NO_PREPARATION);
  expect(list().all.map((e) => e.work.preparation)).toEqual([nine, NO_PREPARATION]);
  await openFile("/f.csv", "one");
  expect(s.current.preparation).toEqual(nine);
  expect(s.current.switched?.what).toBe("returned");
  expect(list().all).toHaveLength(2);
  // The person stays on the page of the data.
  expect(s.current.tab).not.toBe("analyse");
});

it("makes a copy with a preparation of its own, and nothing runs by itself in it", async () => {
  const { s, openFile, list } = await withList();
  await openFile("/f.csv", "one");
  await act(async () => void (await s.current.prepare(nine)));
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  const original = list().open!;
  act(() => s.current.setTab("prepare"));
  await act(() => s.current.duplicate(original, "f - copy", false));
  expect([s.current.preparation, s.current.choices.chosen, s.current.result, s.current.tab]).toEqual([nine, ["V1"], null, "prepare"]);
  expect(s.current.switched).toEqual({ what: "copied", name: "f - copy", original });
  await wait(2000);
  expect(run).toHaveBeenCalledTimes(1);

  // What is changed in the copy stays in the copy.
  await act(async () => void (await s.current.prepare(NO_PREPARATION)));
  await act(async () => void (await s.current.openEntry(original)));
  expect(s.current.preparation).toEqual(nine);
  expect(list().all.map((e) => e.work.preparation)).toEqual([nine, NO_PREPARATION]);

  await act(() => s.current.duplicate(original, "clean", true));
  expect([s.current.preparation, s.current.choices.chosen, list().all.map((e) => e.name)]).toEqual([NO_PREPARATION, [], [null, "clean", "f - copy"]]);
});

it("keeps a copy apart from its original when the file cannot be found", async () => {
  const { s, openFile, list } = await withList();
  await openFile("/f.csv", "one");
  const original = list().open!;
  await act(() => s.current.duplicate(original, "copy", false));
  await act(async () => void (await s.current.prepare(nine)));
  await act(async () => void (await s.current.openEntry(original)));
  open.mockRejectedValueOnce("data_error|file_not_found|");
  await act(async () => void (await s.current.openEntry(list().all[1].id)));
  expect(s.current.data).toBeNull();
  // Found somewhere else: both are in the same file.
  await act(async () => void (await s.current.restore("/new/f.csv")));
  expect(s.current.preparation).toEqual(nine);
  expect(list().all.map((e) => [e.work.source, e.work.preparation])).toEqual([[{ type: "file", path: "/new/f.csv" }, NO_PREPARATION], [{ type: "file", path: "/new/f.csv" }, nine]]);
});

it("asks before another file takes the place of one that is gone", async () => {
  const usual = vi.mocked(api.previewDataset).getMockImplementation();
  const onNewer = vi.fn();
  const { s, openFile, list } = await withList(true, { onNewer });
  await openFile("/f.csv", "one");
  await act(async () => void (await s.current.prepare(nine)));
  const id = list().open!;
  await act(() => s.current.duplicate(id, "copy", false));
  const places = () => list().all.map((e) => (e.work.source.type === "file" ? e.work.source.path : null));
  const show = async (summary: ReturnType<typeof file>) => {
    open.mockRejectedValueOnce("data_error|file_not_found|");
    await act(async () => void (await s.current.openEntry(id)));
    vi.mocked(api.previewDataset).mockResolvedValue({ ...summary, noticed: PLAIN });
    await act(async () => void (await s.current.restore("/wrong.csv")));
  };
  const other = file("wrong", ["a", "b"], "three");
  await show(other);
  // Nothing is taken over yet, and going back leaves the older one waiting for its file.
  expect([s.current.look?.older?.entry.id, s.current.look?.older?.missing?.length, places(), s.current.data]).toEqual([id, 1, ["/f.csv", "/f.csv"], null]);
  await act(async () => s.current.cancelLook());
  expect([s.current.look, s.current.offer?.source]).toEqual([null, { type: "file", path: "/f.csv" }]);
  // Another file: it stands beside the older one, which keeps its place and what was decided in it.
  await show(other);
  open.mockResolvedValueOnce(other);
  await act(async () => void (await s.current.openLooked()));
  expect([places(), list().all[0].work.preparation, s.current.source, onNewer.mock.calls.length]).toEqual([["/f.csv", "/f.csv", "/wrong.csv"], nine, { type: "file", path: "/wrong.csv" }, 0]);
  vi.mocked(api.previewDataset).mockReset();
  if (usual) vi.mocked(api.previewDataset).mockImplementation(usual);
});

it("lets a newer version take the place of a file that is gone, once the person says that it is one", async () => {
  const usual = vi.mocked(api.previewDataset).getMockImplementation();
  const onNewer = vi.fn();
  const { s, openFile, list } = await withList(true, { onNewer });
  await openFile("/f.csv", "one");
  await act(async () => void (await s.current.prepare(nine)));
  const id = list().open!;
  await act(() => s.current.duplicate(id, "copy", false));
  open.mockRejectedValueOnce("data_error|file_not_found|");
  await act(async () => void (await s.current.openEntry(id)));
  const newer = file("newer", undefined, "two");
  vi.mocked(api.previewDataset).mockResolvedValue({ ...newer, noticed: PLAIN });
  await act(async () => void (await s.current.restore("/new.csv")));
  expect(s.current.look?.older?.missing).toEqual([]);
  open.mockResolvedValueOnce(newer);
  await act(async () => void (await s.current.openAsNewer()));
  const moved = { source: { type: "file", path: "/new.csv" }, preparation: { missing: nine.missing } };
  expect(list().all.map((e) => e.work)).toMatchObject([moved, moved]);
  expect([list().open, onNewer.mock.calls.length]).toEqual([id, 1]);
  vi.mocked(api.previewDataset).mockReset();
  if (usual) vi.mocked(api.previewDataset).mockImplementation(usual);
});

it("never opens data on another computer that this one did not use before, until the person says so", async () => {
  const { s, list } = await withList(false);
  const far = session({ source: { type: "file", path: "\\\\server\\share\\f.csv" } });
  let found: boolean | undefined;
  await act(async () => void (found = await s.current.continueWith(far)));
  expect([found, s.current.farPlace, s.current.offer?.source]).toEqual([false, "\\\\server\\share\\f.csv", far.source]);
  expect(open).not.toHaveBeenCalled();
  await act(async () => void (await s.current.restore()));
  expect(open).toHaveBeenCalledTimes(1);
  // The same for another entry of the list, and for a copy of it.
  await act(() => s.current.lookAt("/g.csv"));
  await act(() => s.current.openLooked());
  open.mockClear();
  await act(async () => void (await s.current.openEntry(list().all[0].id)));
  await act(async () => void (await s.current.duplicate(list().all[0].id, "copy", false)));
  expect(open).not.toHaveBeenCalled();
});

it("goes back to the newest work of a file, and names its result after a copy", async () => {
  const { s, openFile, onResult, list } = await withList();
  await openFile("/f.csv", "one");
  const early = s.current.snapshot()!;
  await act(async () => void (await s.current.prepare(nine)));
  await openFile("/g.csv", "two");
  open.mockResolvedValue(file("one", undefined, "one"));
  await act(async () => void (await s.current.openWork(early)));
  expect(s.current.preparation).toEqual(nine);
  await act(() => s.current.duplicate(list().open!, "Women only", false));
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  expect(s.current.result?.dataName).toBe("Women only");
  expect(onResult.mock.lastCall![0].dataName).toBe("Women only");
});

it("looks at a new file as the app proposes, and at a known one as it was read before", async () => {
  const { s, list } = await withList();
  const preview = vi.mocked(api.previewDataset);
  const reading = { header: 4, decimalComma: false };
  const found = { ...file("t"), fileName: "f.csv", reading };
  preview.mockResolvedValueOnce({ ...found, noticed: PLAIN });
  vi.mocked(api.openPreviewedDataset).mockResolvedValueOnce(found);
  await act(() => s.current.lookAt("/f.csv"));
  expect(preview).toHaveBeenLastCalledWith("/f.csv", { reading: { header: null, decimalComma: false, shortNames: true, labelNames: true, answerOrder: 2, asWritten: true, namesApart: true, propose: true } });
  await act(() => s.current.openLooked());
  expect(list().all[0].work.reading).toEqual(reading);
  await act(() => s.current.lookAt("/f.csv"));
  expect(preview).toHaveBeenLastCalledWith("/f.csv", { reading });
});

it("turns a table round as a new one, and goes back to how it was read before", async () => {
  const { s, list } = await withList();
  const preview = vi.mocked(api.previewDataset);
  const look = async (token: string, reading: Reading | null, act_: () => Promise<unknown>) => {
    preview.mockResolvedValueOnce({ ...file(token), fileName: "f.csv", reading, noticed: PLAIN });
    await act(async () => void (await act_()));
    return s.current.look!.summary;
  };
  const use = async (token: string, reading: Reading | null) => {
    vi.mocked(api.openPreviewedDataset).mockResolvedValueOnce({ ...file(token), fileName: "f.csv", reading });
    await act(() => s.current.openLooked());
  };
  const [before, turned]: Reading[] = [{ header: 4, decimalComma: true }, { header: 2, decimalComma: true, turned: true }];
  const first = await look("t", before, () => s.current.lookAt("/f.csv"));
  await use("t", before);
  // The row with the names was one of the table as it stood.
  const other = await look("u", turned, () => s.current.turnRound("/f.csv", first));
  expect(preview.mock.lastCall![1]!.reading).toMatchObject({ turned: true, header: null, decimalComma: true, answerOrder: 2, asWritten: true, namesApart: true, propose: true });
  await look("t", before, () => s.current.turnRound("/f.csv", other));
  expect(preview.mock.lastCall![1]!.reading).toEqual(before);
  await look("u", turned, () => s.current.turnRound("/f.csv", first));
  await use("u", turned);
  expect(list().all.map((e) => e.work.reading)).toEqual([before, turned]);
  // The table that is open now is the turned one, and its other side is still the first.
  await look("t", before, () => s.current.turnRound("/f.csv", other));
  expect(preview.mock.lastCall![1]!.reading).toEqual(before);
});

it("calls the columns by their questions or by their short names, and keeps the work with them", async () => {
  const { s, list } = await withList();
  const codes = ["a", "b", "c"];
  const named = (labelNames: boolean): DatasetSummary => {
    const summary = { ...file("t", labelNames ? ["Is it easy?", "Is it fast?", "c"] : codes), reading: { header: null, decimalComma: false, labelNames } };
    if (labelNames) summary.columns.slice(0, 2).forEach((c, i) => (c.code = codes[i]));
    return summary;
  };
  vi.mocked(api.previewDataset).mockResolvedValue({ ...named(true), noticed: PLAIN });
  vi.mocked(api.openPreviewedDataset).mockResolvedValue(named(true));
  open.mockImplementation(async (_, as) => named(as?.reading?.labelNames === true));
  await act(() => s.current.lookAt("/f.csv"));
  await act(() => s.current.openLooked());
  act(() => s.current.change({ chosen: ["V2"] }));
  // Saved work goes by the names in the file, so it fits whatever the page calls them.
  expect(s.current.snapshot()?.columns).toEqual(codes);
  await act(() => s.current.nameByQuestions(false));
  expect([s.current.data?.columns[1].name, s.current.choices.chosen, s.current.goneColumns, list().all.length]).toEqual(["b", ["V2"], [], 1]);
  expect(list().all[0].work.reading?.labelNames).toBe(false);
  await act(() => s.current.nameByQuestions(true));
  expect([s.current.data?.columns[1].name, s.current.choices.chosen, list().all.length]).toEqual(["Is it fast?", ["V2"], 1]);
  // Opened again, the file is called what the page before it showed, and it is the same entry.
  vi.mocked(api.previewDataset).mockResolvedValue({ ...named(false), noticed: PLAIN });
  await act(() => s.current.lookAt("/f.csv"));
  await act(() => s.current.openLooked());
  expect([s.current.data?.columns[1].name, s.current.choices.chosen, list().all.length]).toEqual(["b", ["V2"], 1]);
});

it("shows a new sheet first when something about it has to be decided, and goes back to a known one at once", async () => {
  const { s, openFile, list } = await withList();
  const preview = vi.mocked(api.previewDataset);
  await openFile("/f.csv", "one");
  const second = { ...file("t2"), sheet: "Second", sha256: "one" };
  preview.mockResolvedValueOnce({ ...second, noticed: { ...PLAIN, startsWithPerson: true } });
  await act(() => s.current.openSheet("Second"));
  expect([s.current.look?.summary.sheet, list().all.length]).toEqual(["Second", 1]);
  vi.mocked(api.openPreviewedDataset).mockResolvedValueOnce(second);
  await act(() => s.current.openLooked());
  expect(list().all.map((e) => e.work.sheet)).toEqual([null, "Second"]);
  // Another plain sheet needs no question.
  const third = { ...second, sheet: "Third" };
  preview.mockResolvedValueOnce({ ...third, noticed: PLAIN });
  vi.mocked(api.openPreviewedDataset).mockResolvedValueOnce(third);
  await act(() => s.current.openSheet("Third"));
  expect([s.current.look, s.current.data?.sheet]).toEqual([null, "Third"]);
  preview.mockResolvedValueOnce({ ...second, noticed: { ...PLAIN, startsWithPerson: true } });
  open.mockResolvedValueOnce(second);
  await act(() => s.current.openSheet("Second"));
  expect([s.current.look, s.current.data?.sheet, list().all.length]).toEqual([null, "Second", 3]);
});

it("opens a plain file at once from the map, and shows one first in which something has to be decided", async () => {
  const { result } = renderHook(() => useDataAnalysis());
  let went = "";
  vi.mocked(api.previewDataset).mockResolvedValueOnce({ ...file("t2"), noticed: { ...PLAIN, below: [{ number: 41, cells: ["Total", "120"] }] } });
  await act(async () => void (went = await result.current.openAt("/sum.csv")));
  expect([went, result.current.look?.path, result.current.data]).toEqual(["look", "/sum.csv", null]);
  // The person sees first what the file has lost. Codes that stay words are nothing to wait for.
  const change = (what: "merged" | "codes") => ({ ...file("t3"), changes: [{ what, column: "town", example: "A2:A4", cells: 2 }] });
  vi.mocked(api.previewDataset).mockResolvedValueOnce({ ...change("merged"), noticed: PLAIN });
  await act(async () => void (went = await result.current.openAt("/merged.csv")));
  expect([went, result.current.look?.path]).toEqual(["look", "/merged.csv"]);
  act(() => result.current.cancelLook());
  vi.mocked(api.previewDataset).mockResolvedValueOnce({ ...change("codes"), noticed: PLAIN });
  await act(async () => void (went = await result.current.openAt("/codes.csv")));
  expect([went, result.current.look]).toEqual(["opened", null]);
  vi.mocked(api.previewDataset).mockResolvedValueOnce({ ...file("t1"), noticed: PLAIN });
  await act(async () => void (went = await result.current.openAt("/plain.csv")));
  expect([went, result.current.look, result.current.source]).toEqual(["opened", null, { type: "file", path: "/plain.csv" }]);
});

it("tells which sheet was left for another one of the same file, and nothing for another file", async () => {
  const onLeft = vi.fn();
  const { s, openFile, list } = await withList(true, { onLeft });
  await openFile("/f.csv", "one");
  const first = list().all[0].id;
  const second = { ...file("t2"), sheet: "Second", sha256: "one" };
  vi.mocked(api.previewDataset).mockResolvedValueOnce({ ...second, noticed: PLAIN });
  vi.mocked(api.openPreviewedDataset).mockResolvedValueOnce(second);
  await act(() => s.current.openSheet("Second"));
  expect(onLeft.mock.calls).toEqual([[first]]);
  await openFile("/g.csv", "two");
  expect(onLeft).toHaveBeenCalledTimes(1);
});

it("finds the same data beside a thesis that was moved, and no others", async () => {
  const onMoved = vi.fn();
  const { s, list } = await withList(true, { thesis: "D:\\new\\mine.tsout", onMoved });
  const preview = vi.mocked(api.previewDataset);
  const old = session({ source: { type: "file", path: "C:\\old\\f.csv" }, sha256: "one" });
  open.mockRejectedValue("data_error|file_not_found|C:\\old\\f.csv");
  preview.mockResolvedValueOnce({ ...file("t", undefined, "other"), noticed: PLAIN });
  await act(async () => void (await s.current.continueWith(old)));
  expect([s.current.data, s.current.offer?.source, onMoved.mock.calls.length]).toEqual([null, old.source, 0]);
  const same = file("t", undefined, "one");
  preview.mockResolvedValueOnce({ ...same, noticed: PLAIN });
  vi.mocked(api.openPreviewedDataset).mockResolvedValueOnce(same);
  await act(async () => void (await s.current.restore()));
  expect(preview.mock.lastCall![0]).toBe("D:\\new\\f.csv");
  expect([s.current.source, s.current.foundBeside]).toEqual([{ type: "file", path: "D:\\new\\f.csv" }, true]);
  expect(list().all.map((e) => e.work.source)).toEqual([{ type: "file", path: "D:\\new\\f.csv" }]);
  expect(onMoved).toHaveBeenCalledWith("C:\\old\\f.csv", "D:\\new\\f.csv", "one");
});

it("asks about a download under another name, and lets it take the place of the older file with all that was decided", async () => {
  const onNewer = vi.fn();
  const compare = vi.spyOn(api, "compareVersions").mockRejectedValue("data_error|file_not_found|/f.csv");
  const { s, openFile, list } = await withList(true, { onNewer });
  await openFile("/f.csv", "one");
  act(() => s.current.setTab("prepare"));
  await act(async () => void (await s.current.prepare(nine)));
  await act(async () => void (await s.current.duplicate(list().all[0].id, "Women only", false)));
  const newer = { ...file("two", undefined, "two"), fileName: "f (1).csv" };
  vi.mocked(api.previewDataset).mockResolvedValue({ ...newer, noticed: PLAIN });
  open.mockResolvedValue(newer);
  // A plain file is not opened before the person has answered.
  let went = "";
  await act(async () => void (went = await s.current.openAt("/f (1).csv")));
  const [first] = list().all;
  expect([went, s.current.look?.older?.entry.id, s.current.look?.older?.changes]).toEqual(["look", first.id, null]);
  expect(compare.mock.lastCall!.slice(0, 3)).toEqual([{ path: "/f.csv", sheet: null, encoding: "UTF-8", reading: null }, { path: "/f (1).csv", sheet: null, encoding: "UTF-8", reading: null }, ""]);
  vi.mocked(api.prepareDataset).mockResolvedValue({ ...newer, token: "newer, prepared" });
  await act(() => s.current.openAsNewer());
  expect([s.current.look, s.current.error, s.current.source, s.current.preparation.missing]).toEqual([null, null, { type: "file", path: "/f (1).csv" }, nine.missing]);
  expect([s.current.fileChanged, list().open]).toEqual([true, first.id]);
  // The copy waits with its older contents, so that opening it says what changed.
  expect(list().all.map(({ id, work }) => [id === first.id, work.fileName, work.source, work.sha256])).toEqual([
    [true, "f (1).csv", { type: "file", path: "/f (1).csv" }, "two"],
    [false, "f (1).csv", { type: "file", path: "/f (1).csv" }, "one"],
  ]);
  const move = onNewer.mock.lastCall![0] as (w: SavedSession) => SavedSession;
  expect([move(session()).source, move(session({ source: { type: "file", path: "/g.csv" } })).source]).toEqual([{ type: "file", path: "/f (1).csv" }, { type: "file", path: "/g.csv" }]);
});

it("keeps another file with the same columns beside the first one", async () => {
  const onNewer = vi.fn();
  vi.spyOn(api, "compareVersions").mockRejectedValue("gone");
  const { s, openFile, list } = await withList(true, { onNewer });
  await openFile("/before.csv", "one");
  await openFile("/after.csv", "two");
  expect([list().all.map((e) => e.work.fileName), onNewer.mock.calls.length, s.current.source]).toEqual([["before.csv", "after.csv"], 0, { type: "file", path: "/after.csv" }]);
  // Both are known now, so nothing is asked again.
  vi.mocked(api.previewDataset).mockResolvedValueOnce({ ...file("one"), noticed: PLAIN });
  await act(() => s.current.lookAt("/before.csv"));
  expect(s.current.look?.older).toBeNull();
});

it("looks for the names again when the contents of the file are others and the names are gone from their row", async () => {
  const { s } = await withList();
  const readings = () => open.mock.calls.map((c) => c[1]?.reading);
  const saved = (header: number) => session({ sha256: "one", columns: ["Age", "Score"], reading: { header, decimalComma: true } });
  open.mockClear().mockResolvedValue(file("t", undefined, "newer"));
  await act(async () => void (await s.current.continueWith(saved(4))));
  expect(readings()).toEqual([{ header: 4, decimalComma: true }, { header: null, decimalComma: true, propose: true }]);
  expect(s.current.fileChanged).toBe(true);
  // A file without names has none in its next version either, or its first person would be lost.
  open.mockClear();
  await act(async () => void (await s.current.continueWith(saved(0))));
  expect(readings()).toEqual([{ header: 0, decimalComma: true }]);
  // One more person, and the names where they were.
  open.mockClear();
  await act(async () => void (await s.current.continueWith({ ...saved(4), columns: file("t").columns.map((c) => c.name) })));
  expect(readings()).toEqual([{ header: 4, decimalComma: true }]);
  // The titles are gone, and the file ends above the old row of the names.
  open.mockClear().mockRejectedValueOnce("data_error|file_empty|");
  await act(async () => void (await s.current.continueWith(saved(4))));
  expect([readings().length, s.current.error]).toEqual([2, null]);
});

it("remembers that the person chose the first row for the names", async () => {
  const { s, openFile } = await withList();
  const preview = vi.mocked(api.previewDataset);
  await openFile("/f.csv", "one");
  preview.mockResolvedValueOnce({ ...file("t", undefined, "one"), noticed: PLAIN });
  await act(() => s.current.lookAt("/f.csv"));
  expect(preview).toHaveBeenLastCalledWith("/f.csv", { reading: null });
  // The same for a new file whose letters are read in another way.
  await act(() => s.current.lookAt("/new.csv", { encoding: "windows-1256", reading: null }));
  expect(preview).toHaveBeenLastCalledWith("/new.csv", { encoding: "windows-1256", reading: { header: null, decimalComma: false, answerOrder: 2, asWritten: true, namesApart: true } });
});

it("begins each new analysis with the choices of the thesis, and leaves the person's own ones alone", async () => {
  const s = await opened();
  const details = () => [s.current.choices.levels, s.current.choices.manySamples];
  act(() => s.current.change({ kind: "item_table" }));
  expect(details()).toEqual(["", false]);
  act(() => changeLook({ levels: "3", manySamples: true }));
  expect(details()).toEqual(["", false]);
  act(() => s.current.change({ kind: "mediation" }));
  expect(details()).toEqual(["3", true]);
  act(() => s.current.change({ manySamples: false }));
  act(() => s.current.change({ kind: "mediation", outcome: "V1" }));
  expect(details()).toEqual(["3", false]);
  // The same analysis from the list again: only what the thesis says otherwise now, and nothing that the person chose.
  act(() => changeLook({ manySamples: false }));
  act(() => s.current.change({ kind: "sem" }));
  act(() => changeLook({ manySamples: true }));
  act(() => s.current.change({ chosen: ["V1"] }));
  expect(details()).toEqual(["3", false]);
  act(() => s.current.change({ kind: "sem" }));
  expect(details()).toEqual(["3", true]);
  act(() => changeLook(DEFAULT_LOOK));
});

it("begins with the level of the thesis, and keeps one that the person chose", async () => {
  const s = await opened();
  const level = () => s.current.choices.level;
  act(() => changeLook({ level: 99 }));
  act(() => s.current.change({ kind: "correlation" }));
  expect(level()).toBe(99);
  act(() => s.current.change({ level: 90 }));
  act(() => s.current.change({ kind: "correlation" }));
  expect(level()).toBe(90);
  act(() => s.current.change({ kind: "regression" }));
  expect(level()).toBe(99);
  act(() => changeLook(DEFAULT_LOOK));
});

it("begins another analysis without what was chosen for one question", async () => {
  const s = await opened();
  const own = () => [s.current.choices.oneSided, s.current.choices.corrected, s.current.choices.seed, s.current.choices.factorScheme];
  act(() => s.current.change({ kind: "pls" }));
  act(() => s.current.change({ oneSided: true, corrected: true, seed: "7", factorScheme: true }));
  act(() => s.current.change({ kind: "pls", chosen: ["V1"] }));
  expect(own()).toEqual([true, true, "7", true]);
  act(() => s.current.change({ kind: "correlation" }));
  expect(own()).toEqual([false, false, "", false]);
});

it("puts two measurements into one new file, where what was decided about the first holds for both", async () => {
  const { s, openFile, list } = await withList();
  await openFile("/pre.csv", "one");
  const axis = { key: "S1", name: "Score", items: ["V2", "V3"], reversed: ["R3"], min: 1, max: 5, minAnswered: 1 };
  await act(async () => void (await s.current.prepare({ ...NO_PREPARATION, axes: [axis] })));
  act(() => s.current.measure(["before", "after"]));
  expect(s.current.measuring?.how.times.map((t) => [t.path, t.name])).toEqual([["/pre.csv", "before"]]);
  const how = { ...s.current.measuring!.how, times: [{ ...s.current.measuring!.how.times[0], by: "a" }, await s.current.timeFrom("/post.csv", null, "after", null)] };
  // Two files of one study stand the same way.
  await act(async () => void (await s.current.timeFrom("/post.csv", null, "after", { header: null, decimalComma: false, turned: true })));
  expect(vi.mocked(api.previewDataset).mock.lastCall?.[1]?.reading).toMatchObject({ turned: true, propose: true });

  const each = (n: string, t: number): Place => ({ name: `${n} (${["before", "after"][t]})`, from: [n, n], time: t });
  const columns: Place[] = [{ name: "a", from: ["a", "a"], time: null }, each("b", 0), each("c", 0), each("b", 1), each("c", 1)];
  const facts = (sha256: string) => ({ sheet: null, by: "a", sha256, contents: sha256 });
  const combinedOf = (...files: string[]) => ({ times: files.map(facts), columns }) as unknown as Combined;
  const write = vi.spyOn(api, "combineMeasurements").mockResolvedValue({ sha256: "new", combined: combinedOf("one", "two") });
  let sha256 = "new";
  const both = (token: string) => ({ ...file(token, columns.map((c) => c.name), sha256), fileName: "both.xlsx" });
  open.mockResolvedValue(both("both"));
  const prepare = vi.mocked(api.prepareDataset).mockClear().mockImplementation(async () => both("prepared"));
  await act(async () => void (await s.current.combine(how, "/both.xlsx", ["one", "two"], () => ({ pair: ["S1", "S2"] }))));

  expect(write).toHaveBeenCalledWith(how, "/both.xlsx", ["one", "two"]);
  expect(open).toHaveBeenLastCalledWith("/both.xlsx", { reading: { header: null, decimalComma: false, answerOrder: 2, asWritten: true, namesApart: true } });
  expect([s.current.error, s.current.measuring]).toEqual([null, null]);
  const { axes } = prepare.mock.calls.at(-1)![1];
  expect(axes.map((a) => [a.key, a.name, a.items, a.reversed])).toEqual([["S1", "Score (before)", ["V2", "V3"], ["R3"]], ["S2", "Score (after)", ["V4", "V5"], ["R5"]]]);
  expect(s.current.switched).toEqual({ what: "combined", name: "both.xlsx", original: null, pair: ["S1", "S2"] });
  // The first file stays as it was, and the new one knows where it is from.
  const [pre, made] = list().all;
  expect([pre.work.source, pre.work.preparation?.axes, pre.combined]).toEqual([{ type: "file", path: "/pre.csv" }, [axis], undefined]);
  expect([list().open, made.combined?.sha256, made.combined?.times.map((t) => [t.path, t.by])]).toEqual([made.id, "new", [["/pre.csv", "a"], ["/post.csv", "a"]]]);

  // One more answer: the same file is written again and keeps its own work.
  act(() => s.current.measure([], list().all[1]));
  expect(s.current.measuring).toMatchObject({ into: { id: made.id, path: "/both.xlsx", sha256: "new" }, how: { same: [] } });
  write.mockResolvedValue({ sha256: "newer", combined: combinedOf("one", "three") });
  sha256 = "newer";
  open.mockResolvedValue(both("again"));
  await act(async () => void (await s.current.combine(s.current.measuring!.how, "/both.xlsx", ["one", "three"], () => ({ pair: [] }))));
  expect(list().all).toHaveLength(2);
  expect(s.current.preparation.axes.map((a) => a.name)).toEqual(["Score (before)", "Score (after)"]);
  expect(list().all[1].combined).toMatchObject({ sha256: "newer", read: [{ sha256: "one" }, { sha256: "three" }] });

  // Files that are called by their questions make one that is, too.
  const byQuestion = { header: null, decimalComma: false, labelNames: true, answerOrder: 2, asWritten: true, namesApart: true };
  await act(async () => void (await s.current.combine({ ...how, times: how.times.map((t) => ({ ...t, reading: byQuestion })) }, "/all.sav", ["one", "two"], () => ({ pair: [] }))));
  expect(open).toHaveBeenLastCalledWith("/all.sav", { reading: byQuestion });
  await act(async () => void (await s.current.openEntry(made.id)));

  // Nothing is lost when the file cannot be written.
  write.mockRejectedValue("data_error|measure_changed|post.csv");
  act(() => s.current.measure([], list().all[1]));
  await act(async () => void (await s.current.combine(s.current.measuring!.how, "/both.xlsx", ["one", "three"], () => ({ pair: [] }))));
  expect(s.current.error).toContain("measure_changed");
  expect(s.current.measuring).not.toBeNull();
  expect(s.current.data?.sha256).toBe("newer");
});

it("begins another question without the columns of the one before, and offers them", async () => {
  const s = await opened();
  act(() => s.current.askNew({ kind: "descriptives" }));
  act(() => s.current.change({ chosen: ["V1", "V2"] }));
  // Nothing was calculated yet, so this is the same question asked in another way.
  act(() => s.current.askNew({ kind: "correlation" }));
  expect([s.current.choices.chosen, s.current.columnsBefore]).toEqual([["V1", "V2"], []]);
  act(() => s.current.askNew({ kind: "descriptives" }));
  await act(async () => s.current.run());
  expect(s.current.result).not.toBeNull();
  act(() => s.current.askNew({ kind: "descriptives" }));
  expect(s.current.choices.chosen).toEqual(["V1", "V2"]);
  act(() => s.current.askNew({ kind: "correlation" }));
  expect([s.current.choices.chosen, s.current.columnsBefore]).toEqual([[], ["V1", "V2"]]);
});

it("reads the made-up answers in the order of their work, and older work by the alphabet as before", async () => {
  const order: Reading = { header: null, decimalComma: false, answerOrder: 1 };
  const sample = vi.spyOn(api, "openSampleDataset").mockImplementation(async (_, reading) => ({ ...file("s1"), ...(reading && { reading: order }) }));
  const { result } = renderHook(() => useDataAnalysis());
  await wait(0);
  await act(() => result.current.openSample("ar"));
  expect(sample).toHaveBeenLastCalledWith("ar", expect.objectContaining({ answerOrder: 2 }));
  const work = result.current.snapshot()!;
  expect(work.reading).toEqual(order);
  await act(async () => void (await result.current.continueWith(work)));
  expect(sample).toHaveBeenLastCalledWith("ar", order);
  const older = { ...work, reading: undefined };
  await act(async () => void (await result.current.continueWith(older)));
  expect(sample).toHaveBeenLastCalledWith("ar", null);
  expect(result.current.snapshot()?.reading).toBeUndefined();
});

/** Runs that go on until they are stopped or finished by hand. */
function slowRuns() {
  const waiting = new Map<string, { asked: string; finish: () => void; fail: (e: unknown) => void }>();
  run.mockImplementation((r, name) => new Promise((resolve, reject) => waiting.set(name!, { asked: r.variables.join("+"), finish: () => resolve(answer(r)), fail: reject })));
  const stopping = vi.spyOn(api, "stopAnalysis").mockImplementation(async (name) => (waiting.get(name)!.fail("data_error|stopped|"), null));
  return { stopping, last: () => [...waiting.values()].at(-1)! };
}

it("leaves a calculation that newer choices made useless, and keeps it out of the list of results", async () => {
  const onResult = vi.fn();
  const { result: s } = renderHook(() => useDataAnalysis({ onResult, onDraft: vi.fn() }));
  await wait(0);
  await act(() => s.current.lookAt("/f.csv"));
  await act(() => s.current.openLooked());
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  const slow = slowRuns();
  act(() => s.current.change({ chosen: ["V1", "V2"] }));
  await wait(700);
  expect(slow.last().asked).toBe("V1+V2");
  act(() => s.current.change({ chosen: ["V1", "V2", "V3"] }));
  await wait(300);
  expect(slow.stopping).not.toHaveBeenCalled();
  await wait(400);
  expect(slow.stopping).toHaveBeenCalledTimes(1);
  await wait(700);
  expect(slow.last().asked).toBe("V1+V2+V3");
  // Nothing is said about a stop that the person did not ask for.
  expect([s.current.busy, s.current.stopped, s.current.error]).toEqual(["run", null, null]);
  await act(async () => slow.last().finish());
  expect([s.current.fresh, s.current.result?.ranAt]).toEqual([true, "V1+V2+V3"]);
  expect(onResult.mock.calls.map(([r, how]) => [r.ranAt, how])).toEqual([["V1", "new"], ["V1+V2+V3", "update"]]);
});

it("drops what a calculation gives when it ends before the stop arrives, and also when it cannot be stopped", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  const slow = slowRuns();
  slow.stopping.mockRejectedValue("gone");
  act(() => s.current.change({ chosen: ["V2"] }));
  await wait(700);
  act(() => s.current.change({ chosen: ["V3"] }));
  await wait(700);
  await act(async () => slow.last().finish());
  expect(s.current.result?.ranAt).toBe("V1");
  await wait(700);
  await act(async () => slow.last().finish());
  expect(s.current.result?.ranAt).toBe("V3");
});

it("goes on with a calculation when the choices come back to it", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  const slow = slowRuns();
  act(() => s.current.change({ chosen: ["V2"] }));
  await wait(700);
  act(() => s.current.change({ chosen: ["V3"] }));
  await wait(300);
  act(() => s.current.change({ chosen: ["V2"] }));
  await wait(2000);
  expect(slow.stopping).not.toHaveBeenCalled();
  await act(async () => slow.last().finish());
  expect([s.current.fresh, s.current.result?.ranAt]).toEqual([true, "V2"]);
});

it("gives the result of earlier choices at once, and asks R again when Run is pressed", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  act(() => s.current.change({ chosen: ["V2"] }));
  await wait(700);
  expect(run).toHaveBeenCalledTimes(2);
  act(() => s.current.change({ chosen: ["V1"] }));
  await wait(700);
  expect([s.current.fresh, s.current.result?.ranAt]).toEqual([true, "V1"]);
  expect(run).toHaveBeenCalledTimes(2);
  await act(async () => s.current.run());
  expect(run).toHaveBeenCalledTimes(3);
});

it("gives a new result its own place when its calculation was left for newer choices", async () => {
  const onResult = vi.fn();
  const { result: s } = renderHook(() => useDataAnalysis({ onResult, onDraft: vi.fn() }));
  await wait(0);
  await act(() => s.current.lookAt("/f.csv"));
  await act(() => s.current.openLooked());
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  const slow = slowRuns();
  act(() => s.current.change({ chosen: ["V2"] }));
  act(() => void s.current.run());
  act(() => s.current.change({ chosen: ["V3"] }));
  await wait(700);
  await wait(700);
  await act(async () => slow.last().finish());
  act(() => s.current.change({ chosen: ["V1", "V3"] }));
  await wait(700);
  await act(async () => slow.last().finish());
  expect(onResult.mock.calls.map(([r, how]) => [r.ranAt, how])).toEqual([["V1", "new"], ["V3", "new"], ["V1+V3", "update"]]);
});

it("leaves a calculation when the choices go back to the result that is on the page", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  const slow = slowRuns();
  act(() => s.current.change({ chosen: ["V2"] }));
  await wait(700);
  act(() => s.current.change({ chosen: ["V1"] }));
  await wait(700);
  expect(slow.stopping).toHaveBeenCalledTimes(1);
  expect([s.current.busy, s.current.stopped, s.current.fresh, s.current.result?.ranAt]).toEqual([null, null, true, "V1"]);
});

it("listens to Stop while a calculation that was left is still ending", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  const slow = slowRuns();
  // R takes its time to end.
  slow.stopping.mockResolvedValue(null);
  act(() => s.current.change({ chosen: ["V2"] }));
  await wait(700);
  act(() => s.current.change({ chosen: ["V3"] }));
  await wait(700);
  const calls = run.mock.calls.length;
  await act(async () => s.current.stop());
  await act(async () => slow.last().fail("data_error|stopped|"));
  expect(s.current.stopped).toBe("run");
  await wait(2000);
  expect(run).toHaveBeenCalledTimes(calls);
  act(() => s.current.change({ chosen: ["V1", "V3"] }));
  await wait(700);
  expect(slow.last().asked).toBe("V1+V3");
});

it("stops the calculation of a question that another analysis has replaced", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V1", "V2"] }));
  const slow = slowRuns();
  act(() => void s.current.run());
  await wait(100);
  act(() => s.current.change({ kind: "correlation" }));
  await wait(700);
  expect(slow.stopping).toHaveBeenCalledTimes(1);
  expect([s.current.busy, s.current.stopped, s.current.result]).toEqual([null, null, null]);
});

it("keeps the place of a new result through a failure", async () => {
  const onResult = vi.fn();
  const { result: s } = renderHook(() => useDataAnalysis({ onResult, onDraft: vi.fn() }));
  await wait(0);
  await act(() => s.current.lookAt("/f.csv"));
  await act(() => s.current.openLooked());
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  const slow = slowRuns();
  act(() => s.current.change({ chosen: ["V2"] }));
  act(() => void s.current.run());
  act(() => s.current.change({ chosen: ["V3"] }));
  await wait(700);
  await wait(700);
  await act(async () => slow.last().fail("data_error|few|"));
  act(() => s.current.change({ chosen: ["V1", "V3"] }));
  await wait(700);
  await act(async () => slow.last().finish());
  expect(onResult.mock.calls.map(([r, how]) => [r.ranAt, how])).toEqual([["V1", "new"], ["V1+V3", "new"]]);
});

it("asks again whether two groups are the same people once the groups are others, and waits for the answer", async () => {
  const data = file("t1", ["score", "gender", "time", "other"]);
  const two = (texts: string[]) => ({ distinct: 2, answers: texts.map((text, i) => ({ value: i + 1, text, count: 4 })), labelled: true });
  Object.assign(data.columns[1], two(["Man", "Woman"]));
  Object.assign(data.columns[2], two(["Before", "After"]));
  vi.spyOn(api, "openPreviewedDataset").mockResolvedValue(data);
  const s = await opened();
  act(() => s.current.change({ kind: "compare_groups", outcome: "V1", group: "V2", paired: false }));
  await act(async () => s.current.run());
  expect(run).toHaveBeenCalledTimes(1);
  // The same groups, chosen again, and another result are still about these people.
  act(() => s.current.change({ group: "V2" }));
  act(() => s.current.change({ outcome: "V4" }));
  await wait(700);
  expect([run.mock.calls.length, s.current.choices.paired]).toEqual([2, false]);

  act(() => s.current.change({ group: "V3" }));
  expect([s.current.choices.paired, s.current.form?.request]).toEqual([null, null]);
  await wait(3000);
  expect(run).toHaveBeenCalledTimes(2);
  act(() => s.current.change({ paired: false }));
  await wait(700);
  expect(run).toHaveBeenCalledTimes(3);
  // A step that brings its own answer is not asked about.
  act(() => s.current.change({ group: "V2", paired: false }));
  expect(s.current.choices.paired).toBe(false);
});

it("asks no second time where the whole file was said to hold different people", () => {
  const data: DatasetSummary = { ...file("t", ["score", "gender", "time"]), design: { rows: "people", unit: null } as unknown as DatasetSummary["design"] };
  expect(readChoices(data, { ...NO_CHOICES, kind: "compare_groups", outcome: "V1", group: "V3", paired: null }).paired).toBe(false);
});

it("asks again whether a question was asked twice once one of the two is another", async () => {
  const s = await opened();
  act(() => s.current.change({ kind: "association", outcome: "V1", group: "V2", askedTwice: true }));
  act(() => s.current.change({ outcome: "V3" }));
  expect(s.current.choices.askedTwice).toBeNull();
});

/** A result of V1 in /f.csv, as Output keeps it. */
async function withResult() {
  const onStep = vi.fn(), onResult = vi.fn();
  const all = await withList(true, { onStep, onResult });
  const { s, openFile } = all;
  await openFile("/f.csv", "one");
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  const [result, , made] = onResult.mock.lastCall! as [DataAnalysisResult, string, Made];
  const item = { id: "one", result: { ...result, notes: [] }, made, aiDraft: null } as Parameters<typeof s.current.reopen>[0];
  return { ...all, onStep, onResult, item };
}

it("opens the choices of a result again, beside it only while the data are prepared as they were", async () => {
  const { s, item, onResult } = await withResult();
  act(() => s.current.askNew({ kind: "correlation", chosen: ["V2", "V3"] }));
  let how: string | undefined;
  await act(async () => void (how = await s.current.reopen(item, true)));
  expect(s.current.choices).toMatchObject({ kind: item.made.work.choices.kind, chosen: ["V1"] });

  // With a 9 that means no answer now, the same question has other numbers. The result is not shown as if it were of today, and Run adds another one.
  await act(async () => void (await s.current.prepare(nine)));
  await act(async () => void (how = await s.current.reopen(item, true)));
  expect([how, s.current.fresh, s.current.result]).toEqual(["opened", false, null]);
  expect(s.current.choices.chosen).toEqual(["V1"]);
  await act(async () => s.current.run());
  expect(onResult.mock.lastCall![1]).toBe("new");
});

it("keeps what was said about a number of another column, and what did not run yet", async () => {
  const { s, item, onStep } = await withResult();
  act(() => s.current.change({ noAnswer: { "V2:99": true } }));
  act(() => s.current.askNew({ kind: "correlation", chosen: ["V2", "V3"] }));
  expect(s.current.hasUnrun).toBe(true);
  onStep.mockClear();
  await act(async () => void (await s.current.reopen(item, true)));
  expect(s.current.choices.noAnswer).toEqual({ "V2:99": true });
  expect(onStep.mock.calls[0]).toMatchObject(["choices", { choices: { kind: "correlation", chosen: ["V2", "V3"] } }]);
});

it("takes what was said about a number to the place where its column stands now", async () => {
  const { s, item, openFile } = await withResult();
  act(() => s.current.change({ noAnswer: { "V1:99": true } }));
  await openFile("/g.csv", "two");
  // The file of the result got a new first column meanwhile.
  open.mockResolvedValue(file("t9", ["new", "a", "b", "c"], "nine"));
  await act(async () => void (await s.current.reopen(item, false)));
  expect(s.current.choices).toMatchObject({ chosen: ["V2"], noAnswer: { "V2:99": true } });
  expect(s.current.choices.noAnswer).not.toHaveProperty("V1:99");
});

it("never takes the place of what R works on", async () => {
  const { s, item, onResult } = await withResult();
  let finish = (_: DataAnalysisResult) => {};
  run.mockImplementationOnce(() => new Promise((r) => (finish = r)));
  act(() => s.current.askNew({ kind: "correlation", chosen: ["V2", "V3"] }));
  act(() => void s.current.run());
  await act(async () => void (await s.current.reopen(item, true)));
  expect(s.current.choices.kind).toBe("correlation");
  onResult.mockClear();
  await act(async () => finish(answer({ variables: ["V2", "V3"] } as DataAnalysisRequest)));
  expect(onResult).toHaveBeenCalledTimes(1);
});

it("opens the choices that were asked for once a missing file is found", async () => {
  const { s, item, openFile } = await withResult();
  act(() => s.current.askNew({ kind: "correlation", chosen: ["V2", "V3"] }));
  await openFile("/g.csv", "two");
  open.mockRejectedValue("data_error|file_not_found|");
  let how: string | undefined;
  await act(async () => void (how = await s.current.reopen(item, false)));
  expect([how, s.current.data]).toEqual(["waiting", null]);
  open.mockResolvedValue(file("t1"));
  await act(() => s.current.restore());
  await wait(0);
  expect(s.current.choices).toMatchObject({ kind: item.made.work.choices.kind, chosen: ["V1"] });
});

it("does not say that choices never ran when their result is in Output", async () => {
  const ran: Made[] = [], onShownAgain = vi.fn();
  const { s, openFile } = await withList(true, { onResult: (_r, _h, made) => void (made && ran.push(made)), onShownAgain, get ran() { return [...ran]; } });
  await openFile("/f.csv", "one");
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  await openFile("/g.csv", "two");
  await openFile("/f.csv", "one");
  expect([s.current.choices.chosen, s.current.fresh, s.current.hasUnrun]).toEqual([["V1"], false, false]);
  act(() => s.current.change({ chosen: ["V2"] }));
  expect(s.current.hasUnrun).toBe(true);
});

it("forgets a request for a missing file once the page is closed", async () => {
  const { s, item, openFile } = await withResult();
  act(() => s.current.askNew({ kind: "correlation", chosen: ["V2", "V3"] }));
  await openFile("/g.csv", "two");
  open.mockRejectedValue("data_error|file_not_found|");
  await act(async () => void (await s.current.reopen(item, false)));
  act(() => s.current.close());
  open.mockResolvedValue(file("t1"));
  await openFile("/f.csv", "one");
  await wait(0);
  expect(s.current.choices.kind).toBe("correlation");
});

it("forgets where the person was on a page once another file is open", async () => {
  const { openFile } = await withResult();
  Object.assign(lastPlace, { filter: "t", part: "h1", tab: { kind: "correlation", id: "checks" }, pasting: true });
  await openFile("/g.csv", "two");
  expect(lastPlace).toEqual({ filter: "", part: null, tab: null, pasting: true, going: null });
  lastPlace.pasting = false;
});
