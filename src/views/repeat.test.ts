import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { AnalysisReport, DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary, Preparation, Reading } from "../types/dataAnalysis";
import { repeatText } from "../i18n/repeat";
import { NO_CHOICES, NO_PREPARATION, proposed, readChoices, sessionOf, type Choices } from "./analysisChoices";
import { changedTables } from "./compareResults";
import { columnsOf, placeOf, renamed, reopen, repeatStep, requestWith, suggestRenames, type Reopened, type Step } from "./repeat";
import { byFile, isOwnFile, questionsFor, useRepeat } from "./useRepeat";

const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 90, missing: 0, distinct: 60, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const file = (names: string[], sha256: string, patch: Record<string, Partial<DataColumn>> = {}): DatasetSummary => ({
  token: `t-${sha256}`, fileName: `${sha256}.csv`, sheet: null, sheets: [], encoding: "UTF-8", sha256, rows: 90, columns: names.map((n, i) => column(`V${i + 1}`, n, patch[n])), preview: [],
});
const source = { type: "file", path: "/f.csv" } as const;

const answerTo = (request: DataAnalysisRequest, patch: Partial<DataAnalysisResult> = {}): DataAnalysisResult => ({
  analysis: request.analysis, method: "pearson", outcome: null, group: null, notes: [], completeRows: false, missingCodes: [], preparation: { codings: [], reversed: [], scores: [] },
  rowsUsed: 9, rowsTotal: 9, fileName: "f.csv", sheet: null, fileSha256: "x", rVersion: "4", appVersion: "0", ranAt: "2026-01-01T00:00:00Z",
  tables: [{ id: "t", subject: null, columns: [{ key: "mean", names: [] }], rows: [{ label: { key: "V1", names: [request.variables.join()] }, cells: [1] }] }], ...patch,
});

const old = file(["age", "score", "extra", "unused"], "old");
function step(patch: Partial<Choices>, preparation: Preparation = NO_PREPARATION, data = old, result: Partial<DataAnalysisResult> = {}): Step {
  const choices = { ...NO_CHOICES, kind: "correlation" as const, chosen: ["V1", "V2"], ...patch };
  const request = readChoices(data, choices).request!;
  return {
    id: "1", title: null, addedAt: "x", kind: "analysis", aiDraft: null, result: answerTo(request, result),
    made: { work: sessionOf(data, source, choices, preparation, true, true), request: { ...request, token: "" }, followUp: null },
  };
}

const openFile = vi.spyOn(api, "openRepeatDataset");
const prepare = vi.spyOn(api, "prepareDataset");
const run = vi.spyOn(api, "runDataAnalysis");
let now: DatasetSummary;
beforeEach(() => {
  let n = 0;
  openFile.mockReset().mockImplementation(async () => now);
  prepare.mockReset().mockImplementation(async () => ({ ...now, token: `p${++n}` }));
  run.mockReset().mockImplementation(async (request) => answerTo(request));
});
const again = async (s: Step, renames = {}, next?: Preparation) => repeatStep(s, await reopen(source, {}), renames, { next });

describe("after answers of the same file were put together", () => {
  const texts = (...all: string[]) => ({ kind: "text" as const, categorical: true, distinct: all.length, answers: all.map((text, i) => ({ value: i + 1, text, count: 30 })) });
  const apart = file(["passed", "score", "degree", "age"], "old", { passed: texts("fail", "late", "pass"), degree: texts("Bachelor", "Doctorate", "Master") });
  const next = (column: string, all: string[], to: string): Preparation => ({ ...NO_PREPARATION, mends: [{ type: "same", column, texts: all, to, grouped: true }] });
  const event = (code: string, text: string): Partial<DataAnalysisResult> => ({ notes: [{ code: "event", detail: { key: `V1=${code}`, names: [text] } }] });
  const waiting = step({ kind: "waiting", outcome: "V2", others: ["V1"], chosen: [], event: "3" }, NO_PREPARATION, file(["passed", "score"], "old", { passed: texts("fail", "late", "pass") }), event("3", "pass"));

  it("asks about the same answer under its new number", async () => {
    now = file(["passed", "score"], "old", { passed: texts("not passed", "pass") });
    run.mockImplementation(async (r) => answerTo(r, event("2", "pass")));
    const { made } = await again(waiting, {}, next("V1", ["fail", "late"], "not passed"));
    expect(prepare.mock.lastCall![1].mends).toHaveLength(1);
    expect(run.mock.lastCall![0].event).toBe(2);
    expect(made.work.preparation?.mends).toHaveLength(1);
  });

  it("follows an answer into the group that it is in now, and refuses one that stands for something else", async () => {
    now = file(["passed", "score"], "old", { passed: texts("fail", "in the end") });
    const mended = next("V1", ["late", "pass"], "in the end");
    run.mockImplementation(async (r) => answerTo(r, event("2", "in the end")));
    await again(waiting, {}, mended);
    expect(run.mock.lastCall![0].event).toBe(2);
    run.mockImplementation(async (r) => answerTo(r, event("2", "fail")));
    await expect(again(waiting, {}, mended)).rejects.toMatchObject({ code: "answers_gone" });
  });

  it("follows an answer to its new number when the person put the answers in another order", async () => {
    now = file(["passed", "score"], "old", { passed: texts("pass", "late", "fail") });
    run.mockImplementation(async (r) => answerTo(r, event("1", "pass")));
    const { made } = await again(waiting, {}, { ...NO_PREPARATION, orders: [{ column: "V1", answers: ["pass", "late", "fail"] }] });
    expect([run.mock.lastCall![0].event, made.work.choices.event]).toEqual([1, "1"]);
  });

  it("follows an answer by its words into a newer file, where one word more gives it another number", async () => {
    now = file(["score", "passed"], "new", { passed: texts("fail", "ill", "late", "pass") });
    const moved: Partial<DataAnalysisResult> = { notes: [{ code: "event", detail: { key: "V2=4", names: ["pass"] } }] };
    run.mockImplementation(async (r) => answerTo(r, moved));
    const { made } = await again(waiting);
    expect([run.mock.lastCall![0].event, made.work.choices.event]).toEqual([4, "4"]);
    // Also where the app had chosen the answer by itself.
    const own = { ...waiting, made: { ...waiting.made, work: { ...waiting.made.work, said: undefined, choices: { ...waiting.made.work.choices, event: "" } } } };
    await again(own);
    expect(run.mock.lastCall![0].event).toBe(4);
    run.mockClear();
    now = file(["score", "passed"], "new", { passed: texts("fail", "ill", "late") });
    await expect(again(waiting)).rejects.toMatchObject({ code: "answers_gone" });
    expect(run).not.toHaveBeenCalled();
  });

  it("counts two answers of a table as one row when they are one now", async () => {
    const table = (...names: string[]): Partial<DataAnalysisResult> => ({ tables: [{ id: "answer_counts", subject: null, columns: [{ key: "n", names: [] }], rows: names.map((n, i) => ({ label: { key: `V3=${i + 1}`, names: [n] }, cells: [30] })) }] });
    const counted = step({ chosen: ["V2", "V4"] }, NO_PREPARATION, apart, table("Bachelor", "Doctorate", "Master"));
    now = apart;
    const mended = next("V3", ["Doctorate", "Master"], "Higher");
    run.mockImplementation(async (r) => answerTo(r, table("Bachelor", "Higher")));
    await expect(again(counted, {}, mended)).resolves.toBeTruthy();
    run.mockImplementation(async (r) => answerTo(r, table("Higher", "Bachelor")));
    await expect(again(counted, {}, mended)).rejects.toMatchObject({ code: "answers_gone" });
  });
});

describe("repeating one result", () => {
  it("asks exactly the same of the same file", async () => {
    now = old;
    const s = step({});
    const { made, notices } = await again(s);
    expect(run.mock.lastCall![0]).toEqual({ ...s.made.request, token: "p1" });
    expect(made.request).toEqual(s.made.request);
    expect(notices).toEqual([]);
  });

  it("asks the same after the app was closed, when the saved fields come back in another order", async () => {
    now = old;
    const s = step({ kind: "mediation", outcome: "V2", focal: "V1", mediators: ["V3"] });
    const turned = <T,>(x: T): T => JSON.parse(JSON.stringify(x, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v)));
    await again({ ...s, made: turned(s.made) });
    expect(run).toHaveBeenCalledOnce();
  });

  it("follows columns to another place and another name", async () => {
    now = file(["new", "Score", "age"], "new");
    const s = step({});
    const { made } = await again(s, { score: "Score" });
    expect(run.mock.lastCall![0].variables).toEqual(["V3", "V2"]);
    expect(made.work).toMatchObject({ sha256: "new", columns: ["new", "Score", "age"], choices: { chosen: ["V3", "V2"] } });
    // The outcome can be repeated in its turn.
    now = old;
    await again({ ...s, made }, { Score: "score" });
    expect(run.mock.lastCall![0].variables).toEqual(["V1", "V2"]);
  });

  it("looks for careless answers in the order in which the new file has the questions", async () => {
    const names = Array.from({ length: 12 }, (_, i) => `q${i + 1}`);
    const asked = file(names, "old");
    now = file([...names].reverse(), "new");
    await again(step({ kind: "answer_signs", chosen: asked.columns.slice(0, 10).map((c) => c.key) }, NO_PREPARATION, asked));
    expect(run.mock.lastCall![0].variables).toEqual(["V3", "V4", "V5", "V6", "V7", "V8", "V9", "V10", "V11", "V12"]);
  });

  it("moves the items and the pairs of a covariance model with their columns", async () => {
    now = file(["unused", "extra", "score", "age"], "new");
    await again(step({ kind: "sem", constructs: [{ name: "X", items: ["V1", "V2", "V3"], formative: false }], errors: [["V1", "V3"]] }));
    expect(run.mock.lastCall![0].structure).toMatchObject({ constructs: [{ items: ["V4", "V3", "V2"] }], errors: [["V4", "V2"]] });
  });

  it("moves the reasons for a change with their columns, and keeps the times", async () => {
    now = file(["unused", "extra", "score", "age"], "new");
    await again(step({ kind: "growth", chosen: ["V1", "V2", "V3"], others: ["V4"], times: { V2: "2", V3: "5" } }));
    expect(run.mock.lastCall![0]).toMatchObject({ variables: ["V4", "V3", "V2"], further: { times: [0, 2, 5], others: ["V1"] } });
  });

  it("stops instead of running with fewer columns or another question", async () => {
    now = file(["age", "extra"], "new");
    await expect(again(step({ chosen: ["V1", "V2", "V3"] }))).rejects.toMatchObject({ code: "columns_gone", detail: "score" });
    now = file(["age", "score", "extra"], "new", { extra: { kind: "text" } });
    await expect(again(step({ chosen: ["V1", "V2", "V3"] }))).rejects.toMatchObject({ code: "other_question" });
    expect(run).not.toHaveBeenCalled();
  });

  it("treats a column as an amount when it was one before, and says which values may be codes", async () => {
    now = file(["age", "score"], "new", { score: { categorical: true, suspectCodes: [99] } });
    const { notices } = await again(step({}));
    expect(run.mock.lastCall![0].categories).toEqual([]);
    expect(notices).toEqual([{ code: "new_code", detail: "score: 99" }]);
  });

  it("does not accept a question about answers that are others in the new file", async () => {
    now = old;
    const said = { factor: "group", from: "A", to: "B", matters: null, groups: true, others: [] };
    run.mockImplementation(async (r) => answerTo(r, { question: { ...said, to: "C" } }));
    await expect(again(step({}, NO_PREPARATION, old, { question: said }))).rejects.toMatchObject({ code: "answers_gone" });
    // The key of a test: the same code can stand for another answer.
    const right = (text: string) => ({ notes: [{ code: "right_answer", detail: { key: "V1=2", names: [text] } }] });
    run.mockImplementation(async (r) => answerTo(r, right("c")));
    await expect(again(step({}, NO_PREPARATION, old, right("b")))).rejects.toMatchObject({ code: "answers_gone" });
  });

  it("does not take the same codes for the same order when they stand for other answers", async () => {
    now = old;
    const several = (names: string[], base?: string): Partial<DataAnalysisResult> => ({
      notes: base ? [{ code: "compared_with", detail: { key: "V1=1", names: [base] } }] : [],
      tables: [{ id: "answer_counts", subject: null, columns: [{ key: "n", names: [] }], rows: names.map((n, i) => ({ label: { key: `V1=${i + 1}`, names: [n] }, cells: [30] })) }],
    });
    const before = (r: Partial<DataAnalysisResult>) => step({}, NO_PREPARATION, old, r);
    const after = (r: Partial<DataAnalysisResult>) => run.mockImplementation(async (request) => answerTo(request, r));
    after(several(["high", "low", "middle"]));
    await expect(again(before(several(["low", "middle", "high"])))).rejects.toMatchObject({ code: "answers_gone" });
    after(several(["low", "middle", "high"]));
    await expect(again(before(several(["low", "middle", "high"])))).resolves.toBeTruthy();
    // Without an order, the first answer is the one that the others are compared with.
    after(several(["bus", "car", "walk"], "bus"));
    await expect(again(before(several(["car", "bus", "walk"], "car")))).rejects.toMatchObject({ code: "answers_gone" });
  });

  it("keeps preparation that matters and leaves out only what does not", async () => {
    now = file(["age", "score"], "new");
    const s = step({}, {
      ...NO_PREPARATION,
      excluded: [{ type: "rows", rows: [3] }, { type: "answer", column: "V1", text: "no" }],
      missing: [{ column: "V1", value: 99 }, { column: "V3", value: 98 }],
    });
    prepare.mockRejectedValueOnce("data_error|answer_unknown|no");
    const { notices, made } = await again(s);
    expect(notices.map((n) => n.code)).toEqual(["rows_kept", "answer_absent"]);
    expect(made.work.preparation).toMatchObject({ excluded: [], missing: [{ column: "V1", value: 99 }] });
    prepare.mockReset().mockRejectedValue("data_error|not_numeric|age");
    await expect(again(s)).rejects.toBe("data_error|not_numeric|age");
  });

  it("keeps that two groups are other people when the answer about the rows cannot go along", async () => {
    now = file(["score", "extra"], "new");
    const compared = (rows: "places" | "pairs") => again(step({ chosen: ["V2", "V3"], paired: null }, { ...NO_PREPARATION, design: { rows, unit: "V1" } }));
    expect((await compared("places")).made.work.choices.paired).toBe(false);
    expect((await compared("pairs")).made.work.choices.paired).toBeNull();
  });

  it("says that what was told of the rows of one file was taken for another", async () => {
    const pairs = { ...NO_PREPARATION, design: { rows: "pairs" as const, unit: "V1" } };
    now = old;
    expect((await again(step({}, pairs))).notices).toEqual([]);
    now = file(["age", "score"], "new");
    const there = await again(step({}, pairs));
    expect(there.notices).toEqual([{ code: "design_pairs", detail: "age" }]);
    expect(there.made.work.preparation?.design).toEqual(pairs.design);
    expect((await again(step({}, { ...NO_PREPARATION, design: { rows: "apart", unit: null } }))).notices).toEqual([{ code: "design_apart", detail: "" }]);
    // That chance formed the groups opens the way to speak of effects, so that is told too. A no opens nothing.
    const lots = (groups: string[] | null) => ({ ...NO_PREPARATION, design: { rows: "apart" as const, unit: null, chance: { decided: true, groups } } });
    expect((await again(step({}, lots(["V1"])))).notices).toEqual([{ code: "design_apart", detail: "" }, { code: "by_chance", detail: "age" }]);
    expect((await again(step({}, lots(null)))).notices[1]).toEqual({ code: "by_chance", detail: "" });
    expect((await again(step({}, { ...NO_PREPARATION, design: { rows: "apart", unit: null, chance: { decided: false, groups: null } } }))).notices).toEqual([{ code: "design_apart", detail: "" }]);
    // The column that named the pairs is gone, so nobody knows anything of the rows.
    now = file(["score", "extra"], "new");
    const ungrouped = await again(step({ chosen: ["V2", "V3"] }, lots(["V1"])));
    expect(ungrouped.notices).toEqual([{ code: "design_apart", detail: "" }]);
    // Of two columns only the one that is there goes along, and only that one is told.
    const one = await again(step({ chosen: ["V2", "V3"] }, lots(["V1", "V2", "V3"])));
    expect(one.notices[1]).toEqual({ code: "by_chance", detail: "score\nextra" });
    expect(one.made.work.preparation?.design?.chance?.groups).toHaveLength(2);
    expect(repeatText.en.notices.by_chance("score\nextra")).toContain("“score”, “extra”");
    expect(repeatText.ar.notices.by_chance("score\nextra")).toContain("«score»، «extra»");
    expect(ungrouped.made.work.preparation?.design).toEqual({ rows: "apart", unit: null });
    const gone = await again(step({ chosen: ["V2", "V3"] }, pairs));
    expect(gone.notices).toEqual([{ code: "design_gone", detail: "age" }]);
    expect(gone.made.work.preparation?.design).toBeUndefined();
  });

  it("leaves out only the mended answer that nobody gives in the new file", async () => {
    now = file(["age", "score", "extra", "unused"], "new", { extra: { kind: "text" }, unused: { kind: "text" } });
    const same = (column: string) => ({ type: "same" as const, column, texts: ["Yes", "yes"], to: "Yes" });
    prepare.mockRejectedValueOnce("data_error|mend_unknown|unused: Yes");
    const { notices, made } = await again(step({}, { ...NO_PREPARATION, mends: [same("V3"), same("V4")] }));
    expect(notices).toEqual([{ code: "mend_absent", detail: "unused: Yes" }]);
    expect(made.work.preparation?.mends).toEqual([same("V3")]);
  });

  it("repeats a result without some rows as it was, and with everyone on another file", async () => {
    const s = step({});
    s.made = { ...s.made, request: { ...s.made.request, leaveOut: [2, 5] }, leaveOut: [2, 5] };
    now = old;
    const here = await again(s);
    expect(run.mock.lastCall![0].leaveOut).toEqual([2, 5]);
    expect(here).toMatchObject({ notices: [], made: { leaveOut: [2, 5] } });
    now = file(["age", "score"], "new");
    const there = await again(s);
    expect(run.mock.lastCall![0].leaveOut).toBeUndefined();
    expect(there.made.leaveOut).toBeUndefined();
    expect(there.notices).toEqual([{ code: "rows_kept", detail: "" }]);
  });
});

describe("with the decisions of today", () => {
  const axis = { key: "S1", name: "Axis", items: ["V2", "V3"], reversed: [] as string[], min: 1, max: 5, minAnswered: 1 };
  const withScore = (sha256: string) => ({ ...file(["age", "score", "extra", "unused"], sha256), columns: [...old.columns, column("S1", "Axis")] });
  const turned = { ...NO_PREPARATION, axes: [{ ...axis, reversed: ["V3"] }], missing: [{ column: "V1", value: 7 }] };
  const s = step({ chosen: ["V1", "S1"] }, { ...NO_PREPARATION, axes: [axis] }, withScore("old"));
  const today = (preparation: Preparation, sha256 = "new", choices: Partial<Choices> = {}) => ({ ...s.made.work, sha256, preparation, choices: { ...NO_CHOICES, ...choices } });
  const wanted = () => prepare.mock.lastCall![1];
  const repeated = async (work: ReturnType<typeof today>, whole: boolean) => repeatStep(s, await reopen(source, {}), {}, { today: { work, whole } });
  beforeEach(() => void (now = withScore("new")));

  it("prepares the new answers as they are prepared today, and keeps that with the result", async () => {
    const { made, notices } = await repeated(today(turned), true);
    expect(wanted()).toMatchObject({ axes: [{ reversed: ["V3"] }], missing: [{ column: "V1", value: 7 }] });
    expect([made.work.preparation!.axes[0].reversed, notices]).toEqual([["V3"], []]);
  });

  it("leaves the decisions of the result where the person wants that, and takes over mended answers only", async () => {
    const mends = [{ type: "numbers" as const, column: "V1", answers: [{ text: "fifty", value: 50 }] }];
    await repeated(today({ ...turned, mends }), false);
    expect(wanted()).toMatchObject({ axes: [{ reversed: [] }], missing: [], mends });
  });

  it("goes on with the axis of the result when it was deleted since, and says so", async () => {
    const { notices } = await repeated(today({ ...NO_PREPARATION, missing: [{ column: "V1", value: 7 }] }), true);
    expect(wanted()).toMatchObject({ axes: [{ key: "S1" }], missing: [] });
    expect(notices).toEqual([{ code: "own_decisions", detail: "Axis" }]);
  });

  it("checks the items that an axis has today, and the items that it had where the person wants that", async () => {
    const check = step({ kind: "reliability", chosen: ["V1", "V2", "V3"] }, { ...NO_PREPARATION, axes: [{ ...axis, items: ["V1", "V2", "V3"] }] }, withScore("old"));
    expect(check.made.request.variables).toEqual(["V1", "V2", "V3"]);
    const again = async (whole: boolean) => (await repeatStep(check, await reopen(source, {}), {}, { today: { work: today({ ...NO_PREPARATION, axes: [axis] }), whole } })).made;
    expect([(await again(true)).request.variables, run.mock.lastCall![0].variables]).toEqual([["V2", "V3"], ["V2", "V3"]]);
    expect((await again(true)).work.choices.chosen).toEqual(["V2", "V3"]);
    expect((await again(false)).request.variables).toEqual(["V1", "V2", "V3"]);
  });

  it("gives a model the items that its axis has today, without what was said about an item that is gone", async () => {
    const before = { ...axis, items: ["V1", "V2", "V3"] };
    const model = step({ kind: "sem", constructs: [{ name: "Axis", items: before.items, formative: false }], errors: [["V1", "V2"], ["V2", "V3"]] }, { ...NO_PREPARATION, axes: [before] }, withScore("old"));
    const again = async (whole: boolean) => (await repeatStep(model, await reopen(source, {}), {}, { today: { work: today({ ...NO_PREPARATION, axes: [axis] }), whole } })).made;
    const { request, work } = await again(true);
    expect(request.structure).toMatchObject({ constructs: [{ name: "Axis", items: ["V2", "V3"] }], errors: [["V2", "V3"]] });
    expect(work.choices).toMatchObject({ constructs: [{ name: "Axis", items: ["V2", "V3"] }], errors: [["V2", "V3"]] });
    expect((await again(false)).request.structure).toMatchObject({ constructs: [{ items: ["V1", "V2", "V3"] }], errors: [["V1", "V2"], ["V2", "V3"]] });
  });

  it("follows an axis that a change of the preparation changes, also under the name that the model gives it", async () => {
    const before = { ...axis, items: ["V1", "V2", "V3"] };
    const model = step({ kind: "sem", constructs: [{ name: "Belief", items: before.items, formative: false }] }, { ...NO_PREPARATION, axes: [before] }, withScore("old"));
    const next = { ...NO_PREPARATION, axes: [axis], missing: [{ column: "V1", value: 7 }] };
    now = withScore("old");
    const follow = async (s: Step, p: Preparation, follows = true) => (await repeatStep(s, await reopen(source, {}), {}, { next: p, followsAxes: follows })).made;
    const made = await follow(model, next);
    // A plan that is approved before it runs holds the same questions.
    expect(requestWith(model.made, next).structure).toEqual(made.request.structure);
    expect(made.request.structure).toMatchObject({ constructs: [{ name: "Belief", items: ["V2", "V3"] }] });
    expect(made.work.preparation).toMatchObject(next);
    // Questions that the person chose for this model alone stay.
    const own = step({ kind: "sem", constructs: [{ name: "Belief", items: ["V1", "V2"], formative: false }] }, { ...NO_PREPARATION, axes: [before] }, withScore("old"));
    expect((await follow(own, next)).request.structure).toMatchObject({ constructs: [{ items: ["V1", "V2"] }] });
    // On the way back a list of the person's own is not taken for the axis that had the same questions in between.
    const between = step({ kind: "sem", constructs: [{ name: "Belief", items: ["V2", "V3"], formative: false }] }, next, withScore("old"));
    expect((await follow(between, { ...NO_PREPARATION, axes: [before] }, false)).request.structure).toMatchObject({ constructs: [{ items: ["V2", "V3"] }] });
  });

  it("refuses a change that was decided on the open file when the file on the disk is a newer one", async () => {
    const s = step({}, NO_PREPARATION, withScore("old"));
    for (const columns of [["age", "score", "extra", "unused"], ["extra", "unused", "age", "score"]]) {
      now = file(columns, "new");
      await expect(repeatStep(s, await reopen(source, {}), {}, { next: { ...NO_PREPARATION, axes: [axis] } })).rejects.toThrow("|file_is_newer|");
    }
    expect(run).not.toHaveBeenCalled();
  });

  it("counts a number such as 99 as the person does today", async () => {
    now = { ...now, columns: now.columns.map((c) => (c.key === "V1" ? { ...c, suspectCodes: [99] } : c)) };
    await repeated(today({ ...NO_PREPARATION, axes: [axis] }, "new", { noAnswer: { "V1:99": true } }), true);
    expect(run.mock.lastCall![0].missingCodes).toEqual([{ column: "V1", value: 99 }]);
    await repeated(today({ ...NO_PREPARATION, axes: [axis] }, "new", { noAnswer: { "V1:99": true } }), false);
    expect(run.mock.lastCall![0].missingCodes).toEqual([]);
  });
});

it("opens for the results that were asked for elsewhere, and reads their own file at once", async () => {
  now = file(["age", "score", "extra", "unused"], "new");
  const { result: r } = renderHook(() => useRepeat(() => {}));
  const s = step({});
  await act(async () => void (await r.current.show([s])));
  expect([r.current.shown, r.current.asked, r.current.file?.summary.sha256]).toEqual([true, ["1"], "new"]);
  act(() => r.current.close());
  expect([r.current.shown, r.current.asked, r.current.file]).toEqual([false, null, null]);
  await act(async () => void (await r.current.show()));
  expect([r.current.shown, r.current.asked, r.current.file]).toEqual([true, null, null]);
});

it("calculates at once what was asked for so, as everything is decided today, and asks when a column has another name", async () => {
  now = old;
  const done: string[] = [];
  const { result: r } = renderHook(() => useRepeat((id) => done.push(id)));
  const steps = ["a", "b"].map((id) => ({ ...step({}), id }));
  run.mockClear().mockImplementation(async (q) => answerTo(q));
  await act(async () => void (await r.current.show(steps, (s) => s.id)));
  expect([r.current.state, r.current.job?.asNow, r.current.job?.inPlace, done]).toEqual(["finished", true, true, ["a", "b"]]);
  act(() => r.current.close());
  now = file(["Age", "score"], "new");
  await act(async () => void (await r.current.show(steps, (s) => s.id)));
  expect([r.current.state, r.current.job, r.current.file?.summary.sha256, run.mock.calls.length]).toEqual(["idle", null, "new", 2]);
});

it("goes through the results of several files one file after the other", async () => {
  now = file(["age", "score", "extra", "unused"], "new");
  const { result: r } = renderHook(() => useRepeat(() => {}));
  const from = (id: string, path: string): Step => {
    const s = step({});
    return { ...s, id, made: { ...s.made, work: { ...s.made.work, source: { type: "file", path } } } };
  };
  const all = [from("a", "/one.csv"), from("b", "/two.csv"), from("c", "/one.csv"), from("d", "/three.csv")];
  await act(async () => void (await r.current.show(all)));
  expect([r.current.asked, r.current.rest]).toEqual([["a", "c"], ["b", "d"]]);
  await act(async () => void (await r.current.show(all.filter((s) => r.current.rest.includes(s.id)))));
  expect([r.current.asked, r.current.rest]).toEqual([["b"], ["d"]]);
  act(() => r.current.close());
  expect(r.current.rest).toEqual([]);
});

it("knows the columns behind a score", () => {
  const axes = [{ key: "S1", name: "Axis", items: ["V3", "C4"], reversed: [], min: 1, max: 5, minAnswered: 2 }];
  const data = { ...old, columns: [...old.columns, column("S1", "Axis")] };
  const s = step({ chosen: ["V1", "S1"] }, { ...NO_PREPARATION, axes }, data);
  expect(columnsOf(s.made)).toEqual(["age", "extra", "unused"]);
});

it("suggests names that are alike, each only once", () => {
  expect(suggestRenames(["العمر", "الدرجة الكلية", "Q1"], ["عمر", "الدرجه الكليه", "income"])).toEqual({ "العمر": "عمر", "الدرجة الكلية": "الدرجه الكليه", Q1: "" });
  expect(suggestRenames(["score 1", "score one"], ["Score 1"])).toEqual({ "score 1": "Score 1", "score one": "" });
  now = file(["Age", "score"], "new");
  expect(questionsFor([step({})], { summary: now, source, token: "" })).toEqual({ gone: ["age"], free: ["Age"], suggested: { age: "Age" } });
});

it("stops where a step fails, keeps what is done, and can go on without it", async () => {
  now = old;
  const done: string[] = [];
  const { result: r } = renderHook(() => useRepeat((id) => done.push(id)));
  await act(() => r.current.open(source, {}));
  const steps = ["a", "b", "c"].map((id) => ({ step: { ...step({}), id }, title: id }));
  run.mockImplementationOnce(async (q) => answerTo(q)).mockRejectedValueOnce("data_error|too_few_rows|");
  await act(async () => r.current.start({ steps, renames: {}, inPlace: true }));
  expect([r.current.state, r.current.at, r.current.error]).toEqual(["stopped", 1, "data_error|too_few_rows|"]);
  expect(done).toEqual(["a"]);
  await act(async () => void (await r.current.goOn(true)));
  expect([r.current.state, r.current.done.map((d) => d.id)]).toEqual(["finished", ["a", "c"]]);
  expect(done).toEqual(["a", "c"]);
});

it("pairs the cells of two reports by name, also when rows were added or the names changed", () => {
  const report = (rows: string[][]): AnalysisReport => ({ locale: "en", title: "", paragraphs: [], footnotes: [], tables: [{ title: "T", headers: ["", "n"], rows }] });
  expect(changedTables(report([["a", "1"]]), report([["a", "1"]]))).toEqual([]);
  const cell = (before: string | null, after: string | null) => [{ before, after }];
  expect(changedTables(report([["a", "1"], ["b", "2"]]), report([["c", "3"], ["a", "1"], ["b", "4"]]))[0].rows).toEqual([
    { label: "c", cells: cell(null, "3") }, { label: "a", cells: cell("1", "1") }, { label: "b", cells: cell("2", "4") },
  ]);
  expect(changedTables(report([["old", "1"]]), report([["new", "2"]]))[0].rows).toEqual([{ label: "new", cells: cell("1", "2") }]);
  expect(renamed({ x: ["age", "age (number)", "ages"] }, { age: "Age" })).toEqual({ x: ["Age", "Age (number)", "ages"] });
});

it("takes the questions and the short names of one SPSS file for one place", () => {
  const at = (reading?: Reading) => placeOf({ source, sheet: null, reading });
  const byQuestion = { header: null, decimalComma: false, labelNames: true };
  expect(at(byQuestion)).toBe(at());
  expect(at({ ...byQuestion, arabicLetters: true })).not.toBe(at());
  expect(at({ header: null, decimalComma: false, turned: true })).not.toBe(at());
});

it("keeps the results of the made-up answers apart by the order of their answers", () => {
  const reading = { header: null, decimalComma: false, answerOrder: 1 };
  const of = (id: string, locale: "ar" | "en", own?: Reading): Step => {
    const s = step({});
    return { ...s, id, made: { ...s.made, work: { ...s.made.work, source: { type: "sample", locale }, reading: own } } };
  };
  const steps = [of("older", "ar"), of("newer", "ar", reading), of("older too", "ar"), of("english", "en"), of("english too", "en", reading)];
  // In English both orders are the same.
  expect(byFile(steps).map((g) => g.map((s) => s.id))).toEqual([["older", "older too"], ["english", "english too"], ["newer"]]);
  const file = (own?: Reading) => ({ source: { type: "sample", locale: "ar" }, summary: { sheet: null, reading: own } }) as unknown as Reopened;
  expect([file(), file(reading)].map((f) => steps.slice(0, 2).map((s) => isOwnFile(s, f)))).toEqual([[true, false], [false, true]]);
});

it("reads another table than the one of the results as a new one", async () => {
  const reading = { header: 4, decimalComma: true };
  const { result: r } = renderHook(() => useRepeat(() => {}));
  const asked = () => openFile.mock.calls.map(([, as]) => [as.sheet, as.reading]);
  const proposal = { header: null, decimalComma: true, propose: true };
  // The names stay as short, or as long, as they were in the work that is repeated.
  expect(proposed({ header: null, decimalComma: true, shortNames: true })).toEqual({ ...proposal, shortNames: true });
  expect(proposed({ header: 2, decimalComma: true, turned: true })).toEqual({ ...proposal, turned: true });
  openFile.mockClear().mockRejectedValueOnce("data_error|sheet_not_found|Data").mockResolvedValueOnce(old);
  await act(() => r.current.open(source, { sheet: "Data", reading }, { ...step({}).made.work, reading }));
  expect(asked()).toEqual([["Data", reading], [null, proposal]]);
  // The same file with other names in the row where they stood.
  openFile.mockClear().mockResolvedValue(file(["3", "4"], "newer"));
  await act(() => r.current.open(source, { sheet: null, reading }, { ...step({}).made.work, reading }));
  expect(asked()).toEqual([[null, reading], [null, proposal]]);
});
