import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { AiStep } from "../types/ai";
import type { DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { answerCall } from "./claudeTools";
import { ENGINE } from "./engineRules";
import { PlanCard } from "./PlanPanel";
import { readPlan, standingOf, type PlanRecord } from "./planRecord";
import { restOf, type PlanRest } from "./planRest";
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
/** What the app wrote on this computer. */
let kept: Record<string, unknown> | null = null;
/** The analysis with this number, counted from 1 over all starts, gets no answer from R before the app is closed. */
let hangs = 0;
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
  await act(async () => void (await a.current.session.openWork(rest.work, rest.entry)));
  await settle();
  expect(a.current.plan.plan).toMatchObject({ id: record.id, state: "left" });
}
const goOn = async (a: App) => {
  act(() => void a.current.plan.goOn(NOTE));
  await settle();
};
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
      if (vi.mocked(api.runDataAnalysis).mock.calls.length === hangs) return new Promise<never>(() => {});
      return { ...results[r.analysis === "compare_groups" ? "welch" : r.analysis], fileName: answers.fileName, sheet: null, fileSha256: answers.sha256, rowsTotal: answers.rows, ranAt: new Date().toISOString() };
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
    const a = await interrupted(() => (answers = { ...data, sha256: "two", contents: "others", rows: 45 }));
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
    render(<PlanCard session={a.current.plan} data={answers} items={a.current.outputs.items} busy={false} onOpen={() => {}} onShowResult={() => {}} />);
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
    const { choices } = a.current.plan.plan!.steps[1];
    act(() => void a.current.session.runSteps([choices], { start: () => {}, end: () => {}, stopped: () => false }));
    await settle();
    expect(states(a)).toEqual(["done", "done", "waiting", "waiting"]);
    const byHand = a.current.outputs.items.at(-1)!.id;
    await goOn(a);
    expect(ran().slice(3)).toEqual(["compare_groups V2,V1", "regression V2,V3,V4"]);
    expect(a.current.outputs.chapter!.hypotheses[1].results.map((r) => r.itemId)).toEqual([byHand]);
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
    // Leaving the rest keeps the plan and drops the offer.
    act(() => b.current.plan.leave(b.current.plan.plan!.id));
    expect(b.current.plan.plan).toBeNull();
    expect(b.current.outputs.plans).toHaveLength(1);
    expect(b.current.outputs.plans[0].rest).toBeUndefined();
    expect(ran()).toHaveLength(2);
  });
});
