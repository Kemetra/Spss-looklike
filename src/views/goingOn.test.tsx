import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { AiStep } from "../types/ai";
import type { DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "./analysisChoices";
import { NEW_CHAPTER, type Hypothesis } from "./chapter";
import { answerCall } from "./claudeTools";
import { ENGINE } from "./engineRules";
import { PlanCard } from "./PlanPanel";
import { readPlan, standingOf, type PlanRecord } from "./planRecord";
import type { AnalysisItem } from "./outputs";
import { isOpenData, restFor, restOf, withPlanned, workFor, type PlanRest } from "./planRest";
import { AFTER, locked, ran as planned, request, work } from "./testData/plans";
import sample from "./testData/sampleResults.json";
import { useDataAnalysis } from "./useDataAnalysis";
import { useOutputs } from "./useOutputs";
import { asksAgain, isAnother, usePlan } from "./usePlan";

const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 40, missing: 0, distinct: 30, strayText: [], strayCells: 0, categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const data: DatasetSummary = {
  token: "t1", sha256: "one", contents: "answers", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [],
  columns: [column("V1", "Sex", { kind: "text", distinct: 2, categorical: true, answers: [{ value: 1, text: "m", count: 20 }, { value: 2, text: "f", count: 20 }] }), column("V2", "Score"), column("V3", "Age"), column("V4", "Stress")],
};
/** Real results of the app's own sample questionnaire, which holds invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
const step = (hypothesis: number, analysis: string, patch: Partial<AiStep>): AiStep => ({ hypothesis, analysis, outcome: null, group: null, variables: [], reason: "", ...patch });
const STEPS = [
  step(1, "correlation", { variables: ["V2", "V3"] }),
  step(2, "correlation", { variables: ["V2", "V4"] }),
  step(3, "compare_groups", { outcome: "V2", group: "V1" }),
  step(4, "regression", { outcome: "V2", variables: ["V3", "V4"] }),
];
const HYPOTHESES = ["Age goes with score", "Stress goes with score", "Score differs by sex", "Age and stress lead to score"];
const NOTE = { record: (fingerprint: string) => `THE PLAN ${fingerprint}`, title: "Plan" };

/** The answers that the open data have now. */
let answers = data;
const OTHERS: DatasetSummary = { ...data, sha256: "two", contents: "others", rows: 45 };
/** What the app wrote on this computer. */
let kept: Record<string, unknown> | null = null;
/** The analysis with this number, counted from 1 over all starts, gets no answer from R before the app is closed. */
let hangs = 0;
/** R answers that one after all. */
let late = () => {};
const ran = () => vi.mocked(api.runDataAnalysis).mock.calls.map(([r]) => `${r.analysis} ${[r.outcome, r.group, ...r.variables].filter(Boolean).join()}`);

function useApp() {
  const outputs = useOutputs();
  const session = useDataAnalysis({ onResult: outputs.add, onDraft: outputs.setDraft, onShelf: outputs.changeShelf });
  return { outputs, session, plan: usePlan(session, outputs) };
}
type App = { current: ReturnType<typeof useApp> };
/** Lets the page be drawn, and then what it shows be kept. */
const settle = async () => {
  for (let i = 0; i < 3; i += 1) await act(() => vi.advanceTimersByTimeAsync(1000));
};
let close = () => {};
async function start(): Promise<App> {
  const { result, unmount } = renderHook(useApp);
  close = unmount;
  await settle();
  return result;
}
/** Four approved analyses. Returns once everything stands still. */
async function approved(): Promise<App> {
  const a = await start();
  await act(async () => void (await a.current.session.openAt("/f.csv")));
  const hypotheses = HYPOTHESES.map((text) => ({ text, kind: "research" as const }));
  act(() => void a.current.plan.propose({ from: "hypotheses", by: null, request: "", hypotheses, dropped: 0, note: "", steps: STEPS }));
  act(() => a.current.plan.answer(() => ({ paired: false })));
  act(() => void a.current.plan.approve({ ...NOTE, inChapter: true }));
  await settle();
  return a;
}
/** The app is closed in the middle of the second analysis and started again. `change`: what happened to the kept thesis meanwhile. */
async function interrupted(change: (plans: PlanRecord[]) => void = () => {}): Promise<App> {
  hangs = 2;
  await approved();
  return again(change);
}
async function again(change: (plans: PlanRecord[]) => void = () => {}): Promise<App> {
  close();
  kept = JSON.parse(JSON.stringify(kept));
  change(kept!.plans as PlanRecord[]);
  return start();
}
/** "Look at it", as in App.tsx. */
async function look(a: App) {
  const { record, rest } = a.current.plan.unfinished!;
  await act(async () => void (await a.current.session.openWork(workFor(rest, a.current.session.offer), rest.entry)));
  await settle();
  expect(a.current.plan.plan).toMatchObject({ id: record.id, state: "left" });
}
const goOn = async (a: App) => {
  act(() => void a.current.plan.goOn(NOTE));
  await settle();
};
/** The person runs these analyses of the plan from the form. */
const byHand = async (a: App, places: number[]) => {
  const { steps } = a.current.plan.plan!;
  act(() => void a.current.session.runSteps(places.map((n) => steps[n].choices), { start: () => {}, end: () => {}, stopped: () => false }));
  await settle();
};
const linksOf = (a: App) => a.current.outputs.chapter!.hypotheses.map((h) => h.results.length);
const states = (a: App) => a.current.plan.plan?.steps.map((s) => s.state);
const restIn = (plan: PlanRecord) => plan.rest as PlanRest;
/** What the thesis holds in the end, without names and times that are new each time. */
const thesisOf = ({ current: { outputs } }: App) => {
  const place = (id: string) => outputs.items.findIndex((i) => i.id === id);
  return {
    items: outputs.items.map((i) => (i.kind === "analysis" ? [i.result.analysis, i.made?.request, standingOf(i, outputs.plans, false)?.state] : i.kind)),
    links: outputs.chapter?.hypotheses.map((h) => [h.text, h.results.map(({ itemId, ...link }) => ({ ...link, at: place(itemId) }))]),
    plans: outputs.plans.map((p) => ({ ...readPlan(p), at: "", rest: p.rest, note: place(p.note!) })),
  };
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  answers = data;
  kept = null;
  hangs = 0;
  // The real one answers after a moment that no test can know. planRecord.test.ts looks at the fingerprint itself.
  vi.spyOn(crypto.subtle, "digest").mockImplementation(async () => new ArrayBuffer(32));
  vi.spyOn(api, "runDataAnalysis")
    .mockReset()
    .mockImplementation(async (r: DataAnalysisRequest) => {
      const { tables, ...numbers } = results[r.analysis === "compare_groups" ? "welch" : r.analysis];
      // The app tells results apart by the method and the columns that they name.
      const named = tables.map((t) => ({ ...t, rows: t.rows.map((row, i) => (r.variables[i] ? { ...row, label: { ...row.label, names: [r.variables[i]] } } : row)) }));
      const result = { ...numbers, tables: named, method: r.analysis === "correlation" ? r.method : numbers.method, fileName: answers.fileName, sheet: null, fileSha256: answers.sha256, rowsTotal: answers.rows, ranAt: new Date().toISOString() };
      return vi.mocked(api.runDataAnalysis).mock.calls.length === hangs ? new Promise((yes) => (late = () => yes(result))) : result;
    });
  vi.spyOn(api, "loadAnalysisSession").mockResolvedValue(null);
  vi.spyOn(api, "saveAnalysisSession").mockResolvedValue(undefined);
  vi.spyOn(api, "loadOutputsDraft").mockImplementation(async () => kept);
  vi.spyOn(api, "saveOutputsDraft").mockImplementation(async (draft) => void (kept = JSON.parse(JSON.stringify(draft))));
  vi.spyOn(api, "previewDataset").mockImplementation(async () => ({ ...answers, noticed: { top: [], namesRow: null, startsWithPerson: false, withComma: null, below: [], underOneQuestion: 0 } }));
  vi.spyOn(api, "openPreviewedDataset").mockImplementation(async () => answers);
  vi.spyOn(api, "openDataset").mockImplementation(async () => answers);
  vi.spyOn(api, "stopAnalysis").mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("an approved plan when the app was closed in the middle of it", () => {
  it("is offered again, runs only what is left, and leaves the same thesis as one that was never interrupted", async () => {
    const whole = await approved();
    const expected = thesisOf(whole);
    expect(expected.items).toHaveLength(5);
    expect(expected.links!.map(([, links]) => links!.length)).toEqual([1, 1, 1, 1]);
    expect(whole.current.plan.unfinished).toBeNull();
    close();

    kept = null;
    vi.mocked(api.runDataAnalysis).mockClear();
    const a = await interrupted();
    const [first] = a.current.outputs.items.filter((i) => i.kind === "analysis");
    expect(a.current.plan.unfinished?.results).toEqual([first.id, null, null, null]);
    // Its data are not open yet, so there is nothing to show and nothing to run.
    expect(a.current.plan.plan).toBeNull();
    await look(a);
    expect(states(a)).toEqual(["done", "waiting", "waiting", "waiting"]);
    expect(a.current.plan.plan!.steps.map((s) => s.differences)).toEqual([[], [], [], []]);
    expect(asksAgain(a.current.plan.plan!)).toBe(false);
    // Nothing ran by itself.
    expect(ran()).toHaveLength(2);
    await goOn(a);
    expect(ran()).toEqual(["correlation V2,V3", "correlation V2,V4", "correlation V2,V4", "compare_groups V2,V1", "regression V2,V3,V4"]);
    expect(a.current.plan.plan?.state).toBe("finished");
    expect(a.current.outputs.items.find((i) => i.id === first.id)).toEqual(first);
    expect(thesisOf(a)).toEqual(expected);
    // It came to its end, so the next start is silent.
    const next = await again();
    expect(next.current.plan.unfinished).toBeNull();
    expect(next.current.outputs.plans.map((p) => p.rest)).toEqual([undefined]);
  });

  it("goes on a second time when it was interrupted a second time", async () => {
    const a = await interrupted();
    await look(a);
    hangs = 4;
    await goOn(a);
    expect(states(a)).toEqual(["done", "done", "running", "waiting"]);
    const b = await again();
    await look(b);
    expect(states(b)).toEqual(["done", "done", "waiting", "waiting"]);
    await goOn(b);
    expect(ran().slice(4)).toEqual(["compare_groups V2,V1", "regression V2,V3,V4"]);
    expect(b.current.outputs.plans).toHaveLength(1);
    expect(b.current.outputs.items.map((i) => i.kind)).toEqual(["text", "analysis", "analysis", "analysis", "analysis"]);
  });

  it("asks again when the answers are others, and locks what is left as a plan of its own", async () => {
    const a = await interrupted(() => (answers = OTHERS));
    const [first] = a.current.outputs.plans;
    await look(a);
    const shown = a.current.plan.plan!;
    expect(shown.steps.map((s) => s.differences?.map((d) => d.what))).toEqual([["answers"], ["answers"], ["answers"], ["answers"]]);
    expect([asksAgain(shown), isAnother(shown)]).toEqual([true, true]);
    // When it cannot be locked, nothing runs, and it can be approved once more. The first call reads the plan again, the second one locks.
    vi.mocked(crypto.subtle.digest).mockImplementationOnce(async () => new ArrayBuffer(32)).mockRejectedValueOnce(new Error("no digest"));
    await goOn(a);
    expect(ran()).toHaveLength(2);
    expect(states(a)).toEqual(["done", "failed", "failed", "failed"]);
    expect(a.current.outputs.plans).toEqual([first]);
    await goOn(a);
    expect(ran()).toHaveLength(5);
    const { plans } = a.current.outputs;
    // The first plan stays word for word.
    expect(plans.map((p) => p.text)[0]).toBe(first.text);
    expect(plans.map((p) => p.rest)).toEqual([undefined, undefined]);
    expect(readPlan(plans[1])).toMatchObject({ from: "hypotheses", data: { rows: 45 }, seen: 1, hypotheses: HYPOTHESES.slice(1).map((text) => ({ text })), analyses: [{ hypotheses: [0] }, { hypotheses: [1] }, { hypotheses: [2] }] });
    expect(a.current.outputs.chapter!.hypotheses.map((h) => h.results.length)).toEqual([1, 1, 1, 1]);
  });

  it("does not run an analysis whose column is gone, and says so", async () => {
    const a = await interrupted(() => (answers = { ...data, sha256: "two", contents: "others", columns: data.columns.slice(0, 3) }));
    await look(a);
    const shown = a.current.plan.plan!.steps;
    expect(shown.map((s) => s.differences === null)).toEqual([false, true, false, false]);
    // What is left of the regression is another question than the one that was approved.
    expect(shown[3].differences).toContainEqual({ what: "columns", added: [], gone: ["Stress"] });
    render(<PlanCard session={a.current.plan} data={answers} items={a.current.outputs.items} busy={false} onOpen={() => {}} onOther={() => {}} onShowResult={() => {}} />);
    expect(screen.getAllByText(/does not fit the data as they are now/)).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Approve again and run (2)" })).toBeEnabled();
    await goOn(a);
    expect(ran().slice(2)).toEqual(["compare_groups V2,V1", "regression V2,V3"]);
  });

  it("asks again when the app calculates by other rules, and stays the plan that was approved", async () => {
    const a = await interrupted(([plan]) => void (restIn(plan).engine = ENGINE - 1));
    await look(a);
    expect(a.current.plan.plan!.left).toMatchObject({ rules: true, stopped: false, altered: false });
    expect([asksAgain(a.current.plan.plan!), isAnother(a.current.plan.plan!)]).toEqual([true, false]);
    hangs = 4;
    await goOn(a);
    // The approval holds for these rules from now on.
    const b = await again();
    await look(b);
    expect(asksAgain(b.current.plan.plan!)).toBe(false);
    expect(b.current.outputs.plans).toHaveLength(1);
  });

  it("runs nothing when its text is not the one that was locked", async () => {
    const a = await interrupted();
    await look(a);
    vi.mocked(crypto.subtle.digest).mockImplementationOnce(async () => new ArrayBuffer(16));
    await goOn(a);
    expect(ran()).toHaveLength(2);
    expect(a.current.plan.plan).toMatchObject({ state: "left", left: { altered: true } });
    expect([asksAgain(a.current.plan.plan!), isAnother(a.current.plan.plan!)]).toEqual([true, true]);
    await goOn(a);
    expect(ran()).toHaveLength(5);
    expect(a.current.outputs.plans).toHaveLength(2);
  });

  it("counts what the person ran by hand since", async () => {
    const a = await interrupted();
    await look(a);
    await byHand(a, [1]);
    expect(states(a)).toEqual(["done", "done", "waiting", "waiting"]);
    // Its hypothesis has it at once.
    expect(a.current.outputs.chapter!.hypotheses[1].results.map((r) => r.itemId)).toEqual([a.current.outputs.items.at(-1)!.id]);
    await goOn(a);
    expect(ran().slice(3)).toEqual(["compare_groups V2,V1", "regression V2,V3,V4"]);
    expect(linksOf(a)).toEqual([1, 1, 1, 1]);
  });

  it("comes to its end when the person ran the rest by hand, and does not come back when those results are calculated again", async () => {
    const a = await interrupted();
    await look(a);
    await byHand(a, [1, 2, 3]);
    expect(linksOf(a)).toEqual([1, 1, 1, 1]);
    expect(a.current.plan.plan).toBeNull();
    expect(a.current.outputs.plans.map((p) => p.rest)).toEqual([undefined]);
    // New answers: every result is calculated again and is not the one of the plan any more.
    act(() => {
      for (const i of a.current.outputs.items) if (i.kind === "analysis") a.current.outputs.addRepeated(i.id, { ...i.result, rowsTotal: 45, fileSha256: "two" }, { ...i.made!, work: { ...i.made!.work, sha256: "two", contents: "others", rows: 45 } }, {}, null);
    });
    await settle();
    expect(a.current.plan.unfinished).toBeNull();
    expect((await again()).current.plan.unfinished).toBeNull();
  });

  it("does not take an older result, or one of the made-up answers, for its own", async () => {
    const a = await interrupted();
    await look(a);
    const { choices } = a.current.plan.plan!.steps[1];
    vi.mocked(api.runDataAnalysis).mockImplementationOnce(async () => ({ ...results.correlation, fileName: "f.csv", sheet: null, fileSha256: "one", rowsTotal: 40, ranAt: "2020-01-01T00:00:00Z" }));
    act(() => void a.current.session.runSteps([choices], { start: () => {}, end: () => {}, stopped: () => false }));
    await settle();
    expect(states(a)).toEqual(["done", "waiting", "waiting", "waiting"]);
    const { made, result } = a.current.outputs.items.at(-1) as AnalysisItem;
    act(() => void a.current.outputs.add({ ...result, ranAt: new Date().toISOString() }, "beside", { ...made!, work: { ...made!.work, source: { type: "sample", locale: "en" } } }));
    await settle();
    expect(states(a)).toEqual(["done", "waiting", "waiting", "waiting"]);
  });

  it("gives each result to its hypothesis, also when that has other words by now", async () => {
    const a = await interrupted();
    act(() => a.current.outputs.changeChapter((c) => ({ ...c, hypotheses: c.hypotheses.map((h, i) => (i === 2 ? { ...h, text: "Women and men have other scores" } : h)) })));
    await look(a);
    await goOn(a);
    expect(linksOf(a)).toEqual([1, 1, 1, 1]);
    // Also when what is left becomes a plan of its own.
    close();
    kept = null;
    vi.mocked(api.runDataAnalysis).mockClear();
    const b = await interrupted(() => (answers = OTHERS));
    act(() => b.current.outputs.changeChapter((c) => ({ ...c, hypotheses: c.hypotheses.map((h, i) => (i === 2 ? { ...h, text: "Women and men have other scores" } : h)) })));
    await look(b);
    await goOn(b);
    expect(b.current.outputs.plans).toHaveLength(2);
    expect(linksOf(b)).toEqual([1, 1, 1, 1]);
  });

  it("follows a column to its new name, also after another start", async () => {
    const renamed = data.columns.map((c) => (c.key === "V4" ? { ...c, name: "Tension at work", key: "V5" } : c));
    // Another new column, so that only the person can say which one it is.
    const a = await interrupted(() => (answers = { ...OTHERS, columns: [...renamed.slice(0, 3), column("V4", "Something else"), renamed[3]] }));
    await look(a);
    expect(a.current.plan.plan!.steps.map((s) => s.differences === null)).toEqual([false, true, false, false]);
    await act(async () => void (await a.current.session.nameColumns({ Stress: "Tension at work" })));
    await settle();
    const fits = (x: App) => x.current.plan.plan!.steps.map((s) => s.differences?.map((d) => d.what));
    expect(fits(a)).toEqual([["answers"], ["answers"], ["answers"], ["answers"]]);
    const b = await again();
    await look(b);
    expect(fits(b)).toEqual(fits(a));
    // A still newer file has a third name for it.
    answers = { ...answers, sha256: "three", contents: "the newest", columns: answers.columns.map((c) => (c.key === "V5" ? { ...c, name: "Load" } : c)) };
    await act(() => b.current.session.refresh());
    await act(async () => void (await b.current.session.nameColumns({ "Tension at work": "Load" })));
    await settle();
    expect(fits(b)).toEqual(fits(a));
    // Going back to the first file is going back to the plan as it was approved.
    const newest = answers;
    answers = data;
    await act(() => b.current.session.refresh());
    await settle();
    expect(fits(b)).toEqual([[], [], [], []]);
    answers = newest;
    await act(() => b.current.session.refresh());
    await settle();
    await goOn(b);
    expect(ran().slice(2)).toEqual(["correlation V2,V5", "compare_groups V2,V1", "regression V2,V3,V5"]);
  });

  it("does not go round in a circle of names", async () => {
    const calls = (name: string, sha256: string) => ({ ...OTHERS, sha256, contents: sha256, columns: data.columns.map((c) => (c.key === "V4" ? { ...c, name } : c)) });
    const a = await interrupted(([plan]) => {
      restIn(plan).names = { Stress: "Load", Load: "Stress" };
      answers = calls("Something else", "two");
    });
    await look(a);
    expect(a.current.plan.plan!.steps.map((s) => s.differences === null)).toEqual([false, true, false, false]);
  });

  it("shows the words that a hypothesis has in the chapter now, and gives it a result that the person ran by hand only while they are the same", async () => {
    const a = await interrupted();
    const word = (change: (all: Hypothesis[]) => Hypothesis[]) => act(() => a.current.outputs.changeChapter((c) => ({ ...c, hypotheses: change(c.hypotheses) })));
    word(([one, two, three, four]) => [one, { ...two, text: "Stress goes with score." }, { ...three, text: "Age differs by region" }, four].slice(0, 3));
    await look(a);
    expect(a.current.plan.plan!.left!.words).toEqual([[], [], ["Age differs by region"], null]);
    render(<PlanCard session={a.current.plan} data={data} items={a.current.outputs.items} busy={false} onOpen={() => {}} onOther={() => {}} onShowResult={() => {}} />);
    expect(screen.getByText(/In your chapter now/)).toHaveTextContent("Age differs by region");
    expect(screen.getByText(/not in your chapter any more/)).toBeInTheDocument();
    await byHand(a, [1, 2]);
    expect(states(a)).toEqual(["done", "done", "done", "waiting"]);
    expect(linksOf(a)).toEqual([1, 1, 0]);
    // One that is written again is the one of the plan.
    word((all) => [...all, { id: "again", text: HYPOTHESES[3], kind: "research", results: [], comment: "" }]);
    expect(a.current.plan.plan!.left!.words[3]).toEqual([]);
    await goOn(a);
    expect(linksOf(a)).toEqual([1, 1, 0, 1]);
  });

  it("reads from the words of the chapter now which direction a hypothesis of the map expects", async () => {
    const asked = request("correlation", { variables: ["V3", "V4"] });
    const plan = readPlan(await locked([asked], { from: "map", hypotheses: [{ text: "There is a positive relationship between trust and score", kind: "research" }] }))!;
    const rest = restFor([NO_CHOICES], { inChapter: true, places: [["h"]], work: work(), entry: null });
    const chapter = { ...NEW_CHAPTER, hypotheses: [{ id: "h", text: "There is a negative relationship between trust and score", kind: "research" as const, results: [], comment: "" }] };
    const item = planned(asked, AFTER);
    expect(withPlanned(chapter, [item], { plan, rest }, 0, item.id).hypotheses[0].results).toMatchObject([{ itemId: item.id, expected: -1 }]);
  });

  it("does not count a result on the page that then turned into another analysis", async () => {
    const a = await interrupted(([plan]) => void (restIn(plan).inChapter = false));
    await look(a);
    const { choices } = a.current.plan.plan!.steps[1];
    act(() => a.current.session.change(choices));
    await act(async () => void (await a.current.session.run()));
    await settle();
    expect(states(a)).toEqual(["done", "done", "waiting", "waiting"]);
    // Nobody wanted it in the chapter.
    expect(linksOf(a)).toEqual([1, 0, 0, 0]);
    // The page calculates by itself after the first press.
    act(() => a.current.session.change({ method: "spearman" }));
    await settle();
    expect(a.current.outputs.items).toHaveLength(3);
    expect(states(a)).toEqual(["done", "waiting", "waiting", "waiting"]);
    await goOn(a);
    expect(a.current.plan.plan?.state).toBe("finished");
    expect(linksOf(a)).toEqual([1, 0, 0, 0]);
  });

  it("gives a hypothesis the result on the page, which stays when the person goes on to another method", async () => {
    const a = await interrupted();
    await look(a);
    const { choices } = a.current.plan.plan!.steps[1];
    act(() => a.current.session.change(choices));
    await act(async () => void (await a.current.session.run()));
    await settle();
    expect(linksOf(a)).toEqual([1, 1, 0, 0]);
    act(() => a.current.session.change({ method: "spearman" }));
    await settle();
    expect(a.current.outputs.items).toHaveLength(4);
    expect(linksOf(a)).toEqual([1, 1, 0, 0]);
    expect(states(a)).toEqual(["done", "done", "waiting", "waiting"]);
  });

  it("opens a step again when its result on the page turned into another analysis, because the hypothesis has other words and did not get it", async () => {
    const a = await interrupted();
    act(() => a.current.outputs.changeChapter((c) => ({ ...c, hypotheses: c.hypotheses.map((h, i) => (i === 1 ? { ...h, text: "Pressure at work goes with score" } : h)) })));
    await look(a);
    const { choices } = a.current.plan.plan!.steps[1];
    act(() => a.current.session.change(choices));
    await act(async () => void (await a.current.session.run()));
    await settle();
    expect(states(a)).toEqual(["done", "done", "waiting", "waiting"]);
    act(() => a.current.session.change({ method: "spearman" }));
    await settle();
    expect(a.current.outputs.items).toHaveLength(3);
    expect(states(a)).toEqual(["done", "waiting", "waiting", "waiting"]);
    await goOn(a);
    expect(linksOf(a)).toEqual([1, 1, 1, 1]);
  });

  it("asks again when the answers are prepared in another way", async () => {
    const a = await interrupted();
    await look(a);
    vi.spyOn(api, "prepareDataset").mockResolvedValue({ ...data, rows: 38 });
    await act(async () => void (await a.current.session.prepare({ ...a.current.session.preparation, excluded: [{ type: "rows", rows: [1, 2] }] } as never)));
    await settle();
    const shown = a.current.plan.plan!;
    expect(shown.state).toBe("left");
    expect([asksAgain(shown), isAnother(shown)]).toEqual([true, true]);
  });

  it("does not ask again when the person writes what a column means, because no number changes", async () => {
    const a = await interrupted();
    await look(a);
    const before = a.current.session.snapshot()!.codebook;
    const meanings = [{ column: "V4", text: "How much strain people feel", unit: "points" }];
    vi.spyOn(api, "prepareDataset").mockResolvedValue({ ...data, columns: data.columns.map((c) => (c.key === "V4" ? { ...c, description: meanings[0].text, unit: meanings[0].unit } : c)) });
    await act(async () => void (await a.current.session.prepareWith(() => ({ meanings }))));
    await settle();
    expect(a.current.session.preparation.meanings).toEqual(meanings);
    const after = a.current.session.snapshot()!.codebook;
    expect([typeof before, typeof after, before === after]).toEqual(["string", "string", false]);
    const shown = a.current.plan.plan!;
    expect([shown.state, asksAgain(shown), isAnother(shown)]).toEqual(["left", false, false]);
    await goOn(a);
    expect(linksOf(a)).toEqual([1, 1, 1, 1]);
    expect(a.current.outputs.plans).toHaveLength(1);
    // The first result was made before that, and the others after it.
    expect(a.current.outputs.items.flatMap((i) => (i.kind === "analysis" ? [i.made!.work.codebook] : []))).toEqual([before, after, after, after]);
  });

  it("waits, with its approval, when another file is opened while R works, and belongs to its own data only", async () => {
    hangs = 2;
    const a = await approved();
    const [{ entry, work }] = a.current.outputs.plans.map(restIn);
    answers = { ...OTHERS, sha256: "three", contents: "of another study", fileName: "g.csv", columns: [column("V1", "Pay"), column("V2", "Trust")] };
    await act(async () => void (await a.current.session.openAt("/g.csv")));
    if (a.current.session.look) await act(async () => void (await a.current.session.openLooked()));
    await settle();
    // R answers after the other file is there. That is a result of nothing that is open.
    late();
    await settle();
    expect(a.current.session.data?.fileName).toBe("g.csv");
    expect(ran()).toHaveLength(2);
    expect(a.current.outputs.items).toHaveLength(2);
    // These are not its data, so nothing of it can run here.
    expect(a.current.plan.plan).toBeNull();
    const b = await again();
    expect(b.current.plan.unfinished).toMatchObject({ rest: { entry, work: { source: work.source } } });
    expect(b.current.plan.unfinished!.rest.stopped).toBeUndefined();
    answers = data;
    await look(b);
    expect(asksAgain(b.current.plan.plan!)).toBe(false);
  });

  it("belongs to the made-up answers of its own language", () => {
    const of = { work: { source: { type: "sample", locale: "ar" } }, entry: null } as unknown as PlanRest;
    const shelf = { open: null, all: [] };
    expect([isOpenData(of, { source: { type: "sample", locale: "ar" } }, shelf), isOpenData(of, { source: { type: "sample", locale: "en" } }, shelf), isOpenData(of, { source: { type: "file", path: "/f.csv" } }, shelf)]).toEqual([true, false, false]);
    // Those that were opened since their years stand in order are other data than those of an older plan.
    const reading = { header: null, decimalComma: false, answerOrder: 1 };
    const [older, newer] = [of.work, { ...of.work, reading }];
    const open = [null, reading].map((r) => ({ source: { type: "sample" as const, locale: "ar" as const }, reading: r }));
    expect([older, newer].map((work) => open.map((o) => isOpenData({ ...of, work }, o, shelf)))).toEqual([[true, false], [false, true]]);
    expect([workFor({ ...of, work: older }, newer) === older, workFor({ ...of, work: newer }, older) === newer]).toEqual([true, true]);
  });

  it("keeps what was decided about the made-up answers since, which are in no list of data files", async () => {
    vi.spyOn(api, "openSampleDataset").mockResolvedValue(data);
    vi.spyOn(api, "prepareDataset").mockResolvedValue(data);
    hangs = 2;
    const first = await start();
    await act(async () => void (await first.current.session.openSample("en")));
    act(() => void first.current.plan.propose({ from: "hypotheses", by: null, request: "", hypotheses: HYPOTHESES.map((text) => ({ text, kind: "research" })), dropped: 0, note: "", steps: STEPS }));
    act(() => first.current.plan.answer(() => ({ paired: false })));
    act(() => void first.current.plan.approve({ ...NOTE, inChapter: true }));
    await settle();
    const meanings = [{ column: "V4", text: "How much strain people feel", unit: "points" }];
    const work = first.current.session.snapshot()!;
    vi.mocked(api.loadAnalysisSession).mockResolvedValue({ ...work, preparation: { ...work.preparation!, meanings } });
    const a = await again();
    const { rest } = a.current.plan.unfinished!;
    expect([rest.work.source, rest.work.preparation?.meanings]).toEqual([{ type: "sample", locale: "en" }, undefined]);
    await look(a);
    expect(a.current.session.preparation.meanings).toEqual(meanings);
    // Made-up answers that were opened afresh have no scale and no code of the plan, so its own work is opened.
    const axis = { key: "S1", name: "Strain", items: ["V3", "V4"], reversed: [], min: 1, max: 5, minAnswered: 0.8 };
    const bare = { ...work, preparation: NO_PREPARATION };
    const [scaled, coded, said] = [{ axes: [axis] }, { missing: [{ column: "V4", value: 99 }] }, { meanings }].map((part) => ({ ...work, preparation: { ...NO_PREPARATION, ...part } }));
    const opens = (own: SavedSession, waits: SavedSession) => workFor({ ...rest, work: own }, waits) === waits;
    expect([opens(scaled, bare), opens(scaled, said), opens(coded, bare)]).toEqual([false, false, false]);
    expect([opens(scaled, { ...scaled, preparation: { ...scaled.preparation, meanings } }), opens(bare, said), opens(bare, coded)]).toEqual([true, true, true]);
    // The answers in the other language are other data, and so is a file.
    const others = [{ ...work, source: { type: "sample" as const, locale: "ar" as const } }, { ...work, source: { type: "file" as const, path: "/f.csv" } }, null];
    expect(others.map((w) => workFor(rest, w) === rest.work)).toEqual([true, true, true]);
  });

  it("belongs to its own copy of the data", async () => {
    const a = await interrupted();
    await look(a);
    const { entry } = restIn(a.current.outputs.plans[0]);
    await act(async () => void (await a.current.session.duplicate(entry!, "copy", false)));
    await settle();
    expect(a.current.outputs.shelf.open).not.toBe(entry);
    expect(a.current.plan.plan).toBeNull();
    expect(a.current.plan.unfinished).not.toBeNull();
    await look(a);
    expect(a.current.outputs.shelf.open).toBe(entry);
  });

  it("still waits when R is not on this computer, and says why", async () => {
    const a = await interrupted();
    await look(a);
    vi.mocked(api.runDataAnalysis).mockRejectedValueOnce("data_error|r_missing|").mockRejectedValueOnce("data_error|r_missing|").mockRejectedValueOnce("data_error|r_missing|");
    await goOn(a);
    expect(a.current.plan.plan).toMatchObject({ state: "left", steps: [{ state: "done" }, { state: "failed", error: "data_error|r_missing|" }, { state: "failed" }, { state: "failed" }] });
    expect(asksAgain(a.current.plan.plan!)).toBe(false);
    await goOn(a);
    expect(a.current.plan.plan?.state).toBe("finished");
    expect(linksOf(a)).toEqual([1, 1, 1, 1]);
  });

  it("is offered as before when its text cannot be checked", async () => {
    const a = await interrupted();
    await look(a);
    vi.mocked(crypto.subtle.digest).mockRejectedValueOnce(new Error("no digest"));
    await goOn(a);
    expect(ran()).toHaveLength(2);
    expect(a.current.plan.plan).toMatchObject({ state: "left", left: { altered: false }, steps: [{ state: "done" }, { state: "failed" }, { state: "failed" }, { state: "failed" }] });
  });

  it("keeps the place of its data and its hypotheses when another file is opened while it is being locked", async () => {
    const a = await start();
    await act(async () => void (await a.current.session.openAt("/f.csv")));
    act(() => void a.current.plan.propose({ from: "hypotheses", by: null, request: "", hypotheses: HYPOTHESES.map((text) => ({ text, kind: "research" })), dropped: 0, note: "", steps: STEPS }));
    act(() => a.current.plan.answer(() => ({ paired: false })));
    const own = a.current.outputs.shelf.open;
    let locks = (_: ArrayBuffer) => {};
    vi.mocked(crypto.subtle.digest).mockImplementationOnce(() => new Promise((yes) => (locks = yes)));
    act(() => void a.current.plan.approve({ ...NOTE, inChapter: true }));
    // It has the same columns, so the plan could run on it without a word.
    answers = { ...OTHERS, fileName: "g.csv" };
    await act(async () => void (await a.current.session.openAt("/g.csv")));
    if (a.current.session.look) await act(async () => void (await a.current.session.openLooked()));
    await settle();
    await act(async () => locks(new ArrayBuffer(32)));
    await settle();
    expect(ran()).toHaveLength(0);
    expect(a.current.outputs.shelf.open).not.toBe(own);
    expect(a.current.plan.unfinished?.rest.entry).toBe(own);
    expect(a.current.outputs.chapter?.hypotheses.map((h) => h.text)).toEqual(HYPOTHESES);
  });

  it("runs nothing on another file that is opened while the rest is being locked as a plan of its own", async () => {
    const a = await interrupted(() => (answers = OTHERS));
    await look(a);
    const own = a.current.outputs.shelf.open;
    let locks = (_: ArrayBuffer) => {};
    vi.mocked(crypto.subtle.digest).mockImplementationOnce(async () => new ArrayBuffer(32)).mockImplementationOnce(() => new Promise((yes) => (locks = yes)));
    await goOn(a);
    answers = { ...OTHERS, sha256: "three", contents: "of another study", fileName: "g.csv" };
    await act(async () => void (await a.current.session.openAt("/g.csv")));
    if (a.current.session.look) await act(async () => void (await a.current.session.openLooked()));
    await settle();
    await act(async () => locks(new ArrayBuffer(32)));
    await settle();
    expect(ran()).toHaveLength(2);
    // The second plan was approved, so it is the one that waits, with its own data.
    expect(a.current.outputs.plans).toHaveLength(2);
    expect(a.current.plan.unfinished).toMatchObject({ record: { id: a.current.outputs.plans[1].id }, results: [null, null, null], rest: { entry: own } });
  });

  it("is told to Claude, who cannot put another list in its place", async () => {
    const a = await interrupted();
    await look(a);
    const context = () => ({ data: a.current.session.data, items: a.current.outputs.items, locale: "en" as const, plan: a.current.plan }) as unknown as Parameters<typeof answerCall>[2];
    expect(answerCall("propose_analyses", { steps: [STEPS[0]] }, context())).toMatchObject({ ok: false, text: expect.stringContaining("did not come to its end") });
    const told = JSON.parse(answerCall("check_proposal", { proposal: a.current.plan.plan!.id }, context()).text);
    expect(told.state).toMatch(/^interrupted/);
    expect(told.steps.map((s: { state: string }) => s.state)).toEqual(["done", "not run", "not run", "not run"]);
    act(() => a.current.plan.leave(a.current.plan.plan!.id));
    expect(answerCall("propose_analyses", { steps: [STEPS[0]] }, context()).ok).toBe(true);
  });

  it("is left alone, but stays in the thesis, when this version cannot read what is left of it", async () => {
    const newer = { v: 2, something: "else" };
    const a = await interrupted(([plan]) => void (plan.rest = newer));
    expect(a.current.plan.unfinished).toBeNull();
    act(() => void a.current.outputs.addText("x", "y"));
    await settle();
    expect((kept!.plans as PlanRecord[])[0].rest).toEqual(newer);
    const [plan] = a.current.outputs.plans;
    for (const rest of [undefined, null, "x", [], { steps: [] }, { steps: [1, 2, 3, 4], work: {} }]) expect(restOf({ ...plan, rest })).toBeNull();
  });
});

describe("Stop", () => {
  it("takes the approval back: what is left asks again, also after a restart, and never comes forward by itself", async () => {
    const a = await start();
    await act(async () => void (await a.current.session.openAt("/f.csv")));
    act(() => void a.current.plan.propose({ from: "request", by: null, request: "all", hypotheses: [], dropped: 0, note: "", steps: STEPS.map((s) => ({ ...s, hypothesis: 0 })) }));
    act(() => a.current.plan.answer(() => ({ paired: false })));
    vi.mocked(api.runDataAnalysis).mockRejectedValueOnce(new Error("data_error|x|")).mockImplementationOnce(async () => {
      a.current.plan.stop();
      throw new Error("data_error|stopped|");
    });
    act(() => void a.current.plan.approve({ ...NOTE, inChapter: false }));
    await settle();
    expect(states(a)).toEqual(["failed", "waiting", "waiting", "waiting"]);
    expect(a.current.plan.plan).toMatchObject({ state: "left", left: { stopped: true } });
    expect(asksAgain(a.current.plan.plan!)).toBe(true);
    const b = await again();
    expect(b.current.plan.unfinished).toBeNull();
    await act(async () => void (await b.current.session.openAt("/f.csv")));
    await settle();
    expect(b.current.plan.plan).toMatchObject({ state: "left", left: { stopped: true } });
    // Approved once more and closed again, it comes forward like any other.
    hangs = 3;
    await goOn(b);
    const c = await again();
    expect(c.current.plan.unfinished?.rest.stopped).toBeUndefined();
    await look(c);
    expect(asksAgain(c.current.plan.plan!)).toBe(false);
    // Leaving the rest keeps the plan and drops the offer.
    act(() => c.current.plan.leave(c.current.plan.plan!.id));
    expect(c.current.plan.plan).toBeNull();
    expect(c.current.outputs.plans).toHaveLength(1);
    expect(c.current.outputs.plans[0].rest).toBeUndefined();
    expect(ran()).toHaveLength(3);
  });
});
