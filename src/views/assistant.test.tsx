import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadAiSettings, type AiSettingsValue } from "../ai";
import { api } from "../api/client";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { sayWriter } from "../i18n/planRecord";
import type { AiReply, AiStep, AiTask } from "../types/ai";
import type { DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary, ThemeSet, WrittenAnswer } from "../types/dataAnalysis";
import { AskResultsView } from "./AskResultsView";
import { NO_TALK, type ResultsTalk } from "./askStudy";
import { NEW_CHAPTER, newLink, type Chapter } from "./chapter";
import { numberPlaces } from "./numberTrace";
import sample from "./testData/sampleResults.json";
import { readChoices, type Choices } from "./analysisChoices";
import { analysesForAi, columnsForAi, isToldByParts, partsOf, proposedChoices, stepChoices } from "./assistantPlan";
import { answerCall, writerOf } from "./claudeTools";
import { ExaminerPanel } from "./ExaminerPanel";
import type { AnalysisItem } from "./outputs";
import { AiPlanForm, PlanCard, columnsOf } from "./PlanPanel";
import { takes } from "./register";
import { resultsForAi } from "./resultsForAi";
import { ReviewPanel } from "./ReviewPanel";
import { sameChoices } from "./thesisMap";
import { TopicsPanel, nextAnswers, withTopic } from "./TopicsPanel";
import { useClaudeLink } from "./useClaudeLink";
import { useDataAnalysis } from "./useDataAnalysis";
import { useOutputs } from "./useOutputs";
import { usePlan, type Proposal } from "./usePlan";
import type { VivaQuestion } from "./viva";

const PLAIN = { top: [], namesRow: null, startsWithPerson: false, withComma: null, below: [], underOneQuestion: 0 };

const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 40, missing: 0, distinct: 30, strayText: [{ text: "ROW-MARKER", count: 1 }], strayCells: 1, categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const sex = column("V1", "Sex", { kind: "text", distinct: 2, categorical: true, answers: [{ value: 1, text: "ROW-MARKER", count: 20 }, { value: 2, text: "f", count: 20 }] });
const data: DatasetSummary = {
  token: "t1", sha256: "one", fileName: "secret-file.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [["ROW-MARKER"]],
  columns: [sex, column("V2", "Score"), column("V3", "Age"), column("V4", "Stress")],
};
const step = (analysis: string, outcome: string | null, group: string | null, variables: string[], hypothesis = 0): AiStep => ({ hypothesis, analysis, outcome, group, variables, reason: "because" });
const resultOf = (r: DataAnalysisRequest) =>
  ({
    analysis: r.analysis, method: "pearson", outcome: null, group: null, notes: [], completeRows: false, missingCodes: [], preparation: { codings: [], reversed: [], scores: [] }, rowsUsed: 40, rowsTotal: 40,
    fileName: "secret-file.csv", sheet: null, fileSha256: "one", rVersion: "4.3.3", appVersion: "0.1.0", ranAt: "2026-01-01T00:00:00Z",
    tables: [{ id: "descriptives", subject: null, columns: [{ key: "mean", names: [] }], rows: [{ label: { key: "V2", names: ["Score"] }, cells: [3.25] }] }],
  }) as unknown as DataAnalysisResult;
const item = (id: string, title: string): AnalysisItem => ({ id, kind: "analysis", title, result: resultOf({ analysis: "descriptives" } as DataAnalysisRequest), made: null, aiDraft: null, addedAt: "2026-01-01T00:00:00Z" }) as unknown as AnalysisItem;

const on: AiSettingsValue = { ...loadAiSettings(), on: true };
const local: AiSettingsValue = { ...on, provider: "local", models: { local: "qwen" } };
const ask = vi.spyOn(api, "aiAsk");
const send = async () => {
  const button = await screen.findByRole("button", { name: "Send" });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
};
const sent = <T extends AiTask["task"]>(call = 0) => ask.mock.calls[call][1] as Extract<AiTask, { task: T }>;

beforeEach(() => {
  localStorage.clear();
  ask.mockReset();
  // The real one answers after a moment that no test can know.
  vi.spyOn(crypto.subtle, "digest").mockImplementation(async () => new ArrayBuffer(32));
  vi.spyOn(api, "aiPreview").mockResolvedValue({ instructions: "rules", content: "data" });
  vi.spyOn(api, "runDataAnalysis").mockReset().mockImplementation(async (r) => resultOf(r));
  vi.spyOn(api, "loadAnalysisSession").mockResolvedValue(null);
  vi.spyOn(api, "saveAnalysisSession").mockResolvedValue(undefined);
  vi.spyOn(api, "loadOutputsDraft").mockResolvedValue(null);
  vi.spyOn(api, "saveOutputsDraft").mockResolvedValue(undefined);
  vi.spyOn(api, "previewDataset").mockResolvedValue({ ...data, noticed: PLAIN });
  vi.spyOn(api, "openPreviewedDataset").mockResolvedValue(data);
  vi.spyOn(api, "openDataset").mockResolvedValue(data);
});

describe("a proposed step", () => {
  it("becomes the choices of the form, and is refused when the form would not take it", () => {
    expect(stepChoices(data, step("compare_groups", "V2", "V1", []))).toMatchObject({ kind: "compare_groups", outcome: "V2", group: "V1" });
    expect(stepChoices(data, step("mediation", "V2", "V3", ["V4"]))).toMatchObject({ outcome: "V2", focal: "V3", mediators: ["V4"] });
    // A word column has no mean, a column that is not there has nothing, and a study model is not a step.
    expect(stepChoices(data, step("correlation", null, null, ["V1", "V2"]))).toBeNull();
    expect(stepChoices(data, step("regression", "V2", null, ["V9"]))).toBeNull();
    expect(stepChoices(data, step("structural", "V2", null, ["V3"]))).toBeNull();
    expect(stepChoices(data, step("moderation", "V2", "V3", ["V4", "V1"]))).toBeNull();
  });

  it("can hold a MANOVA, people in places, and groups before and after, with as many columns as the calculation takes", () => {
    const places = column("V5", "School", { kind: "text", distinct: 9, categorical: true });
    const many = Array.from({ length: 12 }, (_, i) => column(`M${i}`, `Mark ${i}`));
    const file: DatasetSummary = { ...data, columns: [...data.columns, places, ...many] };
    const keys = (n: number) => many.slice(0, n).map((c) => c.key);
    expect(stepChoices(file, step("manova", null, "V1", ["V2", "V3"]))).toMatchObject({ kind: "manova", group: "V1", chosen: ["V2", "V3"] });
    expect(stepChoices(file, step("mixed_design", null, "V1", ["V2", "V3"]))).toMatchObject({ kind: "mixed_design", group: "V1", chosen: ["V2", "V3"] });
    expect(stepChoices(file, step("nested", "V2", "V5", ["V3"]))).toMatchObject({ kind: "nested", outcome: "V2", group: "V5", chosen: ["V3"] });
    // The most that the list of the analyses allows, and one more.
    for (const kind of ["manova", "mixed_design"]) expect([10, 11].map((n) => stepChoices(file, step(kind, null, "V1", keys(n))) !== null), kind).toEqual([true, false]);
    expect(stepChoices(file, step("manova", null, "V1", ["V2"]))).toBeNull();
    // Everybody has another age, so nobody shares a place by it.
    expect(stepChoices(file, step("nested", "V2", "V3", ["V4"]))).toBeNull();
  });

  it("is offered people in places only where a column can say the place", () => {
    const kinds = (d: DatasetSummary) => analysesForAi(d, dataAnalysisText.en.kinds).map((a) => a.id);
    const school = (distinct: number, more: Partial<DataColumn> = {}) => ({ ...data, columns: [...data.columns, column("V5", "School", { kind: "text", distinct, categorical: true, ...more })] });
    const places = school(9);
    expect(kinds(data)).toEqual(expect.arrayContaining(["manova", "mixed_design"]));
    expect(kinds(places)).toContain("nested");
    expect(kinds({ ...data, columns: [column("V2", "Score", { distinct: 40 }), column("V3", "Age", { distinct: 39 })] })).not.toContain("nested");
    expect(kinds({ ...places, design: { rows: "times", unit: "School", units: 5, shared: 40 } })).not.toContain("nested");
    // Five opinions are no places, and neither are numbers without names, unless the person said that people come from places.
    for (const [file, offered] of [[school(5), false], [school(9, { kind: "numeric" }), false], [school(9, { kind: "numeric", labelled: true }), true]] as const) expect(kinds(file).includes("nested")).toBe(offered);
    for (const [distinct, offered] of [[4, false], [5, true]] as const) {
      const said = { ...school(distinct, { kind: "numeric" }), design: { rows: "places" as const, unit: "School", units: distinct, shared: 40 } };
      expect(kinds(said).includes("nested"), `${distinct}`).toBe(offered);
      expect(proposedChoices(said, step("nested", "V2", "V5", ["V3"])) !== null, `${distinct}`).toBe(offered);
      // The person can take what the form offers.
      expect(stepChoices(said, step("nested", "V2", "V5", ["V3"]))).not.toBeNull();
    }
    // Where the column of the places is known, no other one is proposed for them.
    const both = { ...school(9), design: { rows: "places" as const, unit: "School", units: 9, shared: 40 } };
    both.columns = [...both.columns, column("V6", "Years of work", { distinct: 12 })];
    expect(["V5", "V6"].map((place) => proposedChoices(both, step("nested", "V2", place, ["V3"])) !== null)).toEqual([true, false]);
    const [manova] = analysesForAi(data, dataAnalysisText.en.kinds).filter((a) => a.id === "manova");
    expect(manova).toMatchObject({ needsOutcome: false, needsGroup: true, minVariables: 2, maxVariables: 10 });
  });

  describe("of the analyses with places of their own in the form", () => {
    const agreed = ["Disagree", "Neutral", "Agree"].map((text, i) => ({ value: i + 1, text, count: 12 }));
    const file: DatasetSummary = {
      ...data,
      columns: [
        ...data.columns,
        column("V5", "Visits", { distinct: 9 }),
        column("V6", "Opinion", { kind: "text", distinct: 3, categorical: true, answers: agreed }),
        column("V8", "Hours", { distinct: 12, answers: Array.from({ length: 12 }, (_, i) => ({ value: i, text: String(i), count: 3 })) }),
        column("V7", "Work", { kind: "text", distinct: 3, categorical: true, answers: ["Farm", "Office", "Shop"].map((text, i) => ({ value: i + 1, text, count: 12 })) }),
      ],
    };
    const STEPS = [
      [step("blocks", "V2", "V4", ["V3", "V1"]), { outcome: "V2", chosen: ["V3", "V1", "V4"], steps: { V3: "1", V1: "1", V4: "2" } }],
      [step("partial", "V2", "V3", ["V4"]), { chosen: ["V2", "V3"], others: ["V4"], outcome: "", group: "" }],
      [step("counts", "V5", null, ["V3", "V1"]), { outcome: "V5", chosen: ["V3", "V1"] }],
      [step("turning", "V2", "V3", []), { outcome: "V2", focal: "V3", group: "" }],
      [step("many_answers", "V6", null, ["V3", "V1"]), { outcome: "V6", chosen: ["V3", "V1"], task: "ordered" }],
      [step("missing_answers", "V2", null, ["V3", "V4"]), { outcome: "V2", chosen: ["V3", "V4"] }],
      [step("steadiness", null, null, ["V2", "V3"]), { chosen: ["V2", "V3"], task: "twice" }],
    ] as const;

    it.each(STEPS)("fills them as a person does, and reads them there again: $analysis", (s, choices) => {
      const made = stepChoices(file, s);
      expect(made).toMatchObject({ kind: s.analysis, ...choices });
      expect(readChoices(file, made!).request).not.toBeNull();
      const back = partsOf(made!);
      expect(back).toEqual({ outcome: s.outcome ? [s.outcome] : [], group: s.group ? [s.group] : [], variables: s.variables });
      expect(analysesForAi(file, dataAnalysisText.en.kinds).map((a) => a.id)).toContain(s.analysis);
    });

    it.each([
      ["a column that would enter twice", step("blocks", "V2", "V4", ["V3", "V4"])],
      ["nothing before the last factor", step("blocks", "V2", "V4", [])],
      ["words where a number is needed", step("partial", "V2", "V1", ["V4"])],
      ["the same column held constant and related", step("partial", "V2", "V3", ["V3"])],
      ["nothing held constant", step("partial", "V2", "V3", [])],
      ["a factor that is the result", step("turning", "V2", "V2", [])],
      ["a factor of words, which has no turn", step("turning", "V2", "V1", [])],
      ["words as a count", step("counts", "V6", null, ["V3"])],
      ["answers whose order only the alphabet gives", step("many_answers", "V7", null, ["V3"])],
      ["two answers alone", step("many_answers", "V1", null, ["V3"])],
      ["one time", step("steadiness", null, null, ["V2"])],
      ["three times", step("steadiness", null, null, ["V2", "V3", "V4"])],
      ["the same time twice", step("steadiness", null, null, ["V2", "V2"])],
      ["more answers than the analysis takes", step("many_answers", "V8", null, ["V3"])],
      ["a factor of counts twice", step("counts", "V5", null, ["V3", "V3"])],
      ["a factor of a result with gaps twice", step("missing_answers", "V2", null, ["V3", "V3"])],
    ])("is refused with %s", (_, s) => expect(stepChoices(file, s)).toBeNull());

    it("is one step whichever of two related columns is named first", () => {
      const [a, b, other] = [step("partial", "V2", "V3", ["V4"]), step("partial", "V3", "V2", ["V4"]), step("partial", "V2", "V4", ["V3"])].map((s) => stepChoices(file, s)!);
      expect([sameChoices(a, b), sameChoices(a, other)]).toEqual([true, false]);
      const [last, before] = [step("blocks", "V2", "V4", ["V3"]), step("blocks", "V2", "V3", ["V4"])].map((s) => stepChoices(file, s)!);
      expect(sameChoices(last, before)).toBe(false);
    });

    it.each([
      ["turning", "a list", step("turning", "V2", "V3", ["V4"])],
      ["counts", "a group", step("counts", "V5", "V1", ["V3"])],
      ["many answers", "a group", step("many_answers", "V6", "V1", ["V3"])],
      ["missing answers", "a group", step("missing_answers", "V2", "V1", ["V3"])],
      ["steadiness", "a result", step("steadiness", "V4", null, ["V2", "V3"])],
    ])("is not proposed as if it had been asked without the rest: %s with %s", (_, __, s) => {
      expect(proposedChoices(file, s)).toBeNull();
      // In the form of the person, a place that the analysis does not have can still hold a column.
      expect(stepChoices(file, s)).not.toBeNull();
    });

    it("is not taken for another analysis of the same columns, which only the form can make", () => {
      const made = (kind: string) => stepChoices(file, STEPS.find(([s]) => s.analysis === kind)![0])!;
      const [blocks, counts, answers, missing, twice] = ["blocks", "counts", "many_answers", "missing_answers", "steadiness"].map(made);
      const byHand: [Choices, Choices][] = [
        [blocks, { ...blocks, steps: { V3: "1", V1: "2", V4: "3" } }],
        [blocks, { ...blocks, steps: { V3: "1", V1: "2", V4: "2" } }],
        [counts, { ...counts, others: ["V4"] }],
        [answers, { ...answers, task: "unordered" }],
        [missing, { ...missing, others: ["V1"] }],
        [twice, { ...twice, task: "once" }],
        [made("partial"), { ...made("partial"), chosen: ["V2", "V3", "V5"] }],
        [made("turning"), { ...made("turning"), covariates: ["V4"] }],
      ];
      for (const [step, other] of byHand) expect([sameChoices(step, { ...step }), sameChoices(step, other), isToldByParts(step), isToldByParts(other)], step.kind).toEqual([true, false, true, false]);
    });

    it("takes one factor less than the form where one stands alone", () => {
      const [most] = analysesForAi(file, dataAnalysisText.en.kinds).filter((a) => a.id === "blocks").map((a) => a.maxVariables!);
      expect(most).toBe(takes("blocks", "columns").most - 1);
    });

    it.each([
      ["partial", [["One of the two", "Score"], ["The other of the two", "Age"], ["Held constant", "Stress"]]],
      ["blocks", [["Result", "Score"], ["Enters last", "Stress"], ["Enter before it", "Age, Sex"]]],
      ["many_answers", [["Answers in order", "Opinion"], ["Factors", "Age, Sex"]]],
      ["steadiness", [["First and second time", "Score, Age"]]],
      ["turning", [["Result", "Score"], ["Main factor", "Age"]]],
    ])("says what each column is there: %s", (kind, parts) => {
      const choices = stepChoices(file, STEPS.find(([s]) => s.analysis === kind)![0])!;
      expect(columnsOf(file, { choices }, "en")).toEqual(parts);
    });
  });

  it("is chosen from what may be known of the file: no answers, no rows, no file name", () => {
    const known = JSON.stringify([columnsForAi(data), analysesForAi(data, dataAnalysisText.en.kinds)]);
    expect(known).toContain("Stress");
    expect(known).not.toMatch(/ROW-MARKER|secret-file/);
  });
});

async function app() {
  const made = renderHook(() => {
    const outputs = useOutputs();
    const session = useDataAnalysis({ onResult: outputs.add, onDraft: outputs.setDraft, onShelf: outputs.changeShelf });
    return { outputs, session, plan: usePlan(session, outputs) };
  });
  await act(async () => {});
  await act(() => made.result.current.session.lookAt("/f.csv"));
  await act(() => made.result.current.session.openLooked());
  return made.result;
}
const BY = { service: "gemini" as const, model: "gemini-3.8-flash", at: "2026-12-27T10:00:00.000Z" };
const proposal = (steps: AiStep[], patch: Partial<Proposal> = {}): Proposal => ({ from: "request", by: BY, request: "ask", hypotheses: [], dropped: 0, note: "", steps, ...patch });
const FORM = { record: () => "THE PLAN", title: "Plan", inChapter: false };

describe("a plan", () => {
  it("runs nothing before the approval, and then only the ticked steps", async () => {
    const a = await app();
    act(() => void a.current.plan.propose(proposal([step("descriptives", null, null, ["V2"]), step("correlation", null, null, ["V2", "V3"]), step("correlation", null, null, ["V1", "V2"])])));
    expect(a.current.plan.plan).toMatchObject({ dropped: 1, state: "open" });
    expect(api.runDataAnalysis).not.toHaveBeenCalled();
    act(() => a.current.plan.editStep(0, { wanted: false }));
    await act(() => a.current.plan.approve(FORM));
    expect(vi.mocked(api.runDataAnalysis).mock.calls.map(([r]) => r.analysis)).toEqual(["correlation"]);
    expect(a.current.plan.plan?.state).toBe("finished");
    expect(a.current.plan.plan?.steps[1]).toMatchObject({ state: "done", itemId: a.current.outputs.items[1].id });
  });

  it("runs each ticked step once, whatever comes out of it, and tells the service nothing of it", async () => {
    const a = await app();
    act(() => void a.current.plan.propose(proposal([step("compare_groups", "V2", "V1", []), step("compare_groups", "V3", "V1", [])], { request: "Try every test until one is significant" })));
    act(() => a.current.plan.answer(() => ({ paired: false })));
    await act(() => a.current.plan.approve(FORM));
    expect(api.runDataAnalysis).toHaveBeenCalledTimes(2);
    expect(a.current.outputs.items.map((i) => i.kind)).toEqual(["text", "analysis", "analysis"]);
    expect(ask).not.toHaveBeenCalled();
    await act(() => a.current.plan.approve(FORM));
    expect(api.runDataAnalysis).toHaveBeenCalledTimes(2);
  });

  it("keeps the plan before the first result, and links each hypothesis to its own", async () => {
    const a = await app();
    const hypotheses = [{ text: "Stress goes with score", kind: "research" as const }, { text: "Age goes with score", kind: "research" as const }];
    act(() => void a.current.plan.propose(proposal([step("correlation", null, null, ["V2", "V4"], 1), step("correlation", null, null, ["V2", "V3"], 2)], { from: "hypotheses", hypotheses })));
    await act(() => a.current.plan.approve({ record: (fingerprint) => `THE PLAN ${fingerprint}`, title: "Plan", inChapter: true }));
    const [plan, first, second] = a.current.outputs.items;
    expect(plan).toMatchObject({ kind: "text", text: expect.stringMatching(/^THE PLAN [0-9a-f]{64}$/) });
    expect(a.current.outputs.chapter?.hypotheses.map((h) => [h.text, h.results.map((r) => r.itemId)])).toEqual([
      ["Stress goes with score", [first.id]],
      ["Age goes with score", [second.id]],
    ]);
  });

  it("goes on after a step that fails, and stops when asked", async () => {
    const a = await app();
    const three = [step("descriptives", null, null, ["V2"]), step("descriptives", null, null, ["V3"]), step("descriptives", null, null, ["V4"])];
    act(() => void a.current.plan.propose(proposal(three)));
    vi.mocked(api.runDataAnalysis).mockRejectedValueOnce("data_error|x|");
    vi.mocked(api.runDataAnalysis).mockImplementationOnce(async (r) => {
      a.current.plan.stop();
      return resultOf(r);
    });
    await act(() => a.current.plan.approve(FORM));
    // What is left waits for another approval, and the step that failed says why.
    expect(a.current.plan.plan).toMatchObject({ state: "left", left: { stopped: true }, steps: [{ state: "failed", error: "data_error|x|" }, { state: "done" }, { state: "waiting" }] });
    expect(a.current.outputs.items.map((i) => i.kind)).toEqual(["text", "analysis"]);
  });

  it("is sent only after Send, and shows the steps for approval", async () => {
    const reply: AiReply = { type: "plan", steps: [step("compare_groups", "V2", "V1", [])], dropped: 0, note: "", by_hand: [] };
    ask.mockResolvedValue(reply);
    const onProposal = vi.fn(() => true);
    render(<AiPlanForm settings={on} data={data} chapter={null} onProposal={onProposal} onOpen={() => {}} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "compare them" } });
    fireEvent.click(screen.getByText("Continue"));
    await screen.findByRole("button", { name: "Send" });
    expect(ask).not.toHaveBeenCalled();
    await send();
    await waitFor(() => expect(onProposal).toHaveBeenCalledWith(expect.objectContaining({ from: "request", request: "compare them", steps: reply.steps })));
    expect(JSON.stringify(sent())).not.toMatch(/ROW-MARKER|secret-file/);
  });

  it("says why a method that was asked for is not in it, and opens what the assistant cannot plan", async () => {
    const a = await app();
    const onOther = vi.fn();
    const steps = [step("compare_groups", "V2", "V1", [])];
    act(() => void a.current.plan.propose({ ...proposal(steps), request: "Compare them with Duncan's test, then quantile regression", byHand: ["clusters"] }));
    render(<PlanCard session={a.current.plan} data={data} items={[]} busy={false} onOpen={() => {}} onOther={onOther} onShowResult={() => {}} />);
    const said = within(screen.getByRole("note", { name: "Methods that were named" })).getAllByRole("listitem");
    expect(said.map((li) => li.querySelector("strong")!.textContent)).toEqual(["LSD, Duncan or Newman-Keuls comparisons", "Quantile regression", dataAnalysisText.en.kinds.clusters[0]]);
    // The plan compares the groups already, and nothing here asks the same as the second one.
    expect(said.map((li) => within(li).queryAllByRole("button").length)).toEqual([0, 0, 1]);
    fireEvent.click(within(said[2]).getByRole("button"));
    expect(onOther).toHaveBeenCalledWith({ kind: "clusters" });
  });

  it("keeps the way to a MANCOVA beside a MANOVA, because its control variables are still to choose", async () => {
    const a = await app();
    act(() => void a.current.plan.propose({ ...proposal([step("manova", null, "V1", ["V2", "V3"])]), request: "Run a MANCOVA", byHand: [] }));
    render(<PlanCard session={a.current.plan} data={data} items={[]} busy={false} onOpen={() => {}} onOther={() => {}} onShowResult={() => {}} />);
    expect(within(screen.getByRole("note", { name: "Methods that were named" })).getAllByRole("button")).toHaveLength(1);
  });

  it("says the same where no step came of the request", async () => {
    ask.mockResolvedValue({ type: "plan", steps: [], dropped: 0, note: "No step can hold this.", by_hand: ["pls"] });
    const onOpen = vi.fn();
    render(<AiPlanForm settings={on} data={data} chapter={null} onProposal={() => null} onOpen={onOpen} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Rank the suppliers with AHP" } });
    fireEvent.click(screen.getByText("Continue"));
    await send();
    const [weighing, pls] = within(await screen.findByRole("note", { name: "Methods that were named" })).getAllByRole("listitem");
    expect(weighing).toHaveTextContent("The app has no such calculation.");
    fireEvent.click(within(pls).getByRole("button"));
    expect(onOpen).toHaveBeenCalledWith({ kind: "pls" });
    // The service gets the names of what no step can hold, and nothing else about it.
    expect(sent<"plan">().by_hand).toContainEqual({ id: "pls", name: dataAnalysisText.en.kinds.pls[0] });
  });

  it("asks the person what only they know before it may run", async () => {
    const a = await app();
    act(() => void a.current.plan.propose(proposal([step("compare_groups", "V2", "V1", [])])));
    const card = () => <PlanCard session={a.current.plan} data={data} items={[]} busy={false} onOpen={() => {}} onOther={() => {}} onShowResult={() => {}} />;
    render(card());
    expect(screen.getByText("Compare groups", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("because")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Approve and run/ })).toBeInTheDocument();
  });
});

describe("answers from the saved results", () => {
  it("sends only the chosen results, and leads from a sentence to its own result", async () => {
    ask.mockResolvedValue({ type: "answer", sentences: [{ segments: [{ text: "The mean is ", unverified: false }, { text: "9.99", unverified: true }], results: [1] }, { segments: [{ text: "No source.", unverified: false }], results: [] }], suggestion: "" });
    localStorage.setItem("thesis-studio-ai", JSON.stringify({ on: true }));
    const show = vi.fn();
    let talk: ResultsTalk = { ...NO_TALK, question: "what?", left: ["a"] };
    const view = () => <AskResultsView items={[item("a", "First"), item("b", "Second")]} chapter={null} data={null} talk={talk} onTalk={(t) => ((talk = t), page.rerender(view()))} onShowResult={show} onCode={() => {}} onChapter={() => {}} onRequest={() => {}} onSettings={() => {}} back="Thesis" onBack={() => {}} />;
    const page = render(view());
    fireEvent.click(screen.getByText("Continue"));
    await send();
    await screen.findByText(/The mean is/);
    expect(sent<"answer">().results.map((r) => r.title)).toEqual(["Second"]);
    expect(JSON.stringify(sent())).not.toContain("secret-file");
    fireEvent.click(screen.getByRole("button", { name: "Second" }));
    expect(show).toHaveBeenCalledWith("b");
    expect(screen.getByRole("alert")).toHaveTextContent("9.99");
    expect(screen.getByText(/nothing in it was checked/)).toBeInTheDocument();
  });
});

describe("an answer about the study", () => {
  const results = sample as unknown as Record<string, DataAnalysisResult>;
  const own = (id: string, over = {}): AnalysisItem => ({ id, kind: "analysis", title: null, result: results[id], made: null, aiDraft: null, addedAt: "2026-01-01T00:00:00Z", ...over });
  const chapter: Chapter = { ...NEW_CHAPTER, hypotheses: [{ id: "h1", text: "The groups differ", kind: "research", results: [newLink("welch")], comment: "" }] };
  const does = { request: vi.fn(), result: vi.fn(), code: vi.fn(), chapter: vi.fn() };
  let talk: ResultsTalk;
  let items: AnalysisItem[];
  let open: DatasetSummary | null;
  const view = () => <AskResultsView items={items} chapter={chapter} data={open} talk={talk} onTalk={(t) => ((talk = t), page.rerender(view()))} onShowResult={does.result} onCode={does.code} onChapter={does.chapter} onRequest={does.request} onSettings={() => {}} back="Thesis map" onBack={() => {}} />;
  let page: ReturnType<typeof render>;
  /** A number of the tables, as the app shows it. */
  const p = [...numberPlaces([own("welch")], "en").keys()].find((k) => k.startsWith("."))!;
  const start = (question: string, on = true) => {
    localStorage.setItem("thesis-studio-ai", JSON.stringify({ on }));
    [talk, items, open] = [{ ...NO_TALK, question, ready: true }, [own("welch")], data];
    page = render(view());
  };
  const answered = async (suggestion = "") => {
    ask.mockResolvedValue({ type: "answer", sentences: [{ segments: [{ text: `Here p = ${p} and `, unverified: false }, { text: "77.7", unverified: true }], results: [1] }], suggestion });
    await send();
    await screen.findByText("77.7");
  };

  it("is ready to send at once, and shows the road of a number that stands in a table", async () => {
    start("Why is the first hypothesis like this?");
    expect(screen.getByText("The groups differ")).toBeInTheDocument();
    expect(ask).not.toHaveBeenCalled();
    await answered();
    expect(sent<"answer">().hypotheses).toMatchObject([{ text: "The groups differ", results: [1] }]);
    const numbers = screen.getAllByRole("button", { name: /^See where .* came from$/ });
    expect(numbers.map((n) => n.textContent)).toEqual([p]);
    fireEvent.click(numbers[0]);
    expect(screen.getByText("Hypothesis 1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open the table" }));
    expect(does.result).toHaveBeenCalledWith("welch");
  });

  it("tells of a number that belongs to another variable of the same result", async () => {
    start("Which matter?");
    items = [{ ...own("regression"), id: "welch" }];
    page.rerender(view());
    ask.mockResolvedValue({
      type: "answer",
      sentences: [
        { segments: [{ text: "Mean interaction had an effect (B = 0.476).", unverified: false }], results: [1] },
        { segments: [{ text: "Mean ease had one too (B = 0.476).", unverified: false }], results: [1] },
        { segments: [{ text: "The number was 9.99.", unverified: false }], results: [] },
      ],
      suggestion: "",
    });
    await send();
    const alerts = await screen.findAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("and not for “Mean interaction”");
    // Old numbers are said to be old, and are not held against the new ones.
    items = [{ ...own("regression"), id: "welch", earlier: [{ result: results.regression, made: null, aiDraft: null, replacedAt: "2999-01-01T00:00:00Z", names: {} }] } as AnalysisItem];
    page.rerender(view());
    expect(screen.getByText("A result behind this answer has changed since.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reads each sentence after those before it, and with the results that it names", async () => {
    start("Which matter?");
    items = [own("welch"), own("regression")];
    page.rerender(view());
    const says = (text: string, ...from: number[]) => ({ segments: [{ text, unverified: false }], results: from });
    // The first sentence says what the second one is about. The third names a result that does not have its number.
    ask.mockResolvedValue({ type: "answer", sentences: [says("Mean ease came first.", 2), says("Its effect was strong (B = 0.476).", 2), says("Mean ease had an effect (β = 0.480).", 1)], suggestion: "" });
    await send();
    const open = await screen.findAllByText(/could not check for sure/);
    expect(open).toHaveLength(1);
    expect(open[0]).toHaveTextContent("β = 0.480");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("leads to a request for what the results do not have, while the data are open", async () => {
    start("Do older people differ?");
    await answered("Compare Score by Age");
    fireEvent.click(screen.getByRole("button", { name: "Show what will change" }));
    expect(does.request).toHaveBeenCalledWith("Compare Score by Age");
    open = null;
    page.rerender(view());
    expect(screen.queryByText("Compare Score by Age")).toBeNull();
  });

  it("says when its numbers are old, gives them no road, and can be asked again", async () => {
    start("Why?");
    await answered();
    items = [own("welch", { earlier: [{ result: results.welch, made: null, aiDraft: null, replacedAt: "2999-01-01T00:00:00Z", names: {} }] })];
    page.rerender(view());
    expect(screen.getByText("A result behind this answer has changed since.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^See where .* came from$/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ask again" }));
    expect(talk).toMatchObject({ question: "Why?", ready: true });
  });

  it("is given by the app itself for a hypothesis that is named, without the assistant", () => {
    start("Why is the first hypothesis like this?", false);
    expect(screen.getByText("From your results, with nothing sent:")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open it in the results chapter" }));
    expect(does.chapter).toHaveBeenCalledWith("h1");
    fireEvent.click(screen.getByRole("button", { name: "This is a request for a change, not a question" }));
    expect(does.request).toHaveBeenCalledWith("Why is the first hypothesis like this?");
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("the check of a chapter", () => {
  it("shows the sentence, why, and a wording to copy", async () => {
    ask.mockResolvedValue({ type: "review", findings: [{ paragraph: 1, quote: "This proves it.", kind: "proof", why: [{ text: "Too sure, with p = ", unverified: false }, { text: ".73", unverified: true }], better: [{ text: "This suggests it.", unverified: false }] }], dropped: 1 });
    render(<ReviewPanel settings={on} report={null} results={[]} sources={[]} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "One.\n\nThis proves it." } });
    fireEvent.click(screen.getByText("Check the text"));
    await send();
    await screen.findByText("This suggests it.");
    expect(sent<"review">().paragraphs).toEqual(["One.", "This proves it."]);
    expect(screen.getByText("Too certain")).toBeInTheDocument();
    expect(screen.getByText(".73", { selector: "mark" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(".73");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Other." } });
    expect(screen.getByText("The text has changed since this check.")).toBeInTheDocument();
  });
});

describe("a number of another variable", () => {
  const regression = { ...item("a", "Regression"), result: (sample as unknown as Record<string, DataAnalysisResult>).regression };
  const wrong = [{ text: "Mean interaction had an effect (B = 0.476).", unverified: false }];

  it("is a fault in the better wording of a sentence, and only open where the text speaks of the fault of another", async () => {
    ask.mockResolvedValue({ type: "review", findings: [{ paragraph: 1, quote: "Everything works.", kind: "number", why: wrong, better: wrong }], dropped: 0 });
    render(<ReviewPanel settings={on} report={null} results={[]} sources={[regression]} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Everything works." } });
    fireEvent.click(screen.getByText("Check the text"));
    await send();
    expect(await screen.findAllByRole("alert")).toHaveLength(1);
    expect(screen.getAllByText(/could not check for sure.*B = 0.476/)).toHaveLength(1);
  });

  it("is known in a better wording by what stands before its sentence", async () => {
    const better = [{ text: "The effect was strong (B = 0.476).", unverified: false }];
    ask.mockResolvedValue({ type: "review", findings: [{ paragraph: 2, quote: "It proves everything.", kind: "proof", why: better, better }], dropped: 0 });
    render(<ReviewPanel settings={on} report={null} results={[]} sources={[regression]} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Mean interaction came last.\n\nMean ease was looked at. It proves everything." } });
    fireEvent.click(screen.getByText("Check the text"));
    await send();
    await screen.findByText("It proves everything.", { selector: "blockquote" });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/could not check for sure/)).toBeNull();
  });

  it("is only open in what the examiner says about an answer", async () => {
    ask.mockResolvedValue({ type: "examine", comment: wrong, missing: [], next: [] });
    render(<ExaminerPanel settings={on} question={{ ask: "Which matter?", cover: [], evidence: [] } as unknown as VivaQuestion} answer="Both." sources={[regression]} />);
    fireEvent.click(screen.getByText("Show my answer to the examiner"));
    await send();
    expect(await screen.findByText(/could not check for sure.*B = 0.476/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the examiner", () => {
  it("is told which numbers are no evidence", async () => {
    const source = { id: "a", title: "Model" };
    const question = { ask: "What follows?", cover: [], evidence: [{ source, texts: ["240 of 240 rows"] }, { source, doubt: "impossible", texts: ["β = 1.2"] }, { source, doubt: "part", texts: ["VIF = 2"] }] } as unknown as VivaQuestion;
    ask.mockResolvedValueOnce({ type: "examine", comment: [], missing: [], next: [] });
    render(<ExaminerPanel settings={on} question={question} answer="Nothing." sources={[]} />);
    fireEvent.click(screen.getByText("Show my answer to the examiner"));
    await send();
    expect(sent<"examine">(0).evidence).toEqual(["Model: 240 of 240 rows", "Model: β = 1.2 (no evidence, because the model came to an impossible solution)", expect.stringMatching(/^Model: VIF = 2 \(Some of what this result says is no evidence/)]);
  });

  it("reads the person's answer and asks about it, with what was said before", async () => {
    const question = { ask: "Why this test?", cover: ["groups"], evidence: [{ texts: ["t = 2.1"] }] } as unknown as VivaQuestion;
    const said = (next: string): AiReply => ({ type: "examine", comment: [{ text: "Fine.", unverified: false }], missing: [], next: next ? [{ text: next, unverified: false }] : [] });
    ask.mockResolvedValueOnce(said("And the size?")).mockResolvedValueOnce(said(""));
    render(<ExaminerPanel settings={on} question={question} answer="Two groups." sources={[]} />);
    fireEvent.click(screen.getByText("Show my answer to the examiner"));
    await send();
    await screen.findByText("And the size?");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Medium." } });
    fireEvent.click(screen.getByText("Answer the examiner"));
    await send();
    await screen.findByText("The examiner has no more questions about this.");
    expect(sent<"examine">(1).turns).toEqual([{ ask: "Why this test?", answer: "Two groups." }, { ask: "And the size?", answer: "Medium." }]);
  });
});

describe("topics of written answers", () => {
  const set: ThemeSet = { column: "V1", codes: [{ id: 1, name: "Pay" }], answers: { a: [1] }, second: {} };
  const answers: WrittenAnswer[] = ["a", "b", "c"].map((id, i) => ({ id, text: `answer ${id}`, count: 1, row: i + 1 }));

  it("can come from an online service, after the person sees the answers that go to it", async () => {
    render(<TopicsPanel settings={on} question="q" set={set} answers={answers} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Propose topics" }));
    expect(ask).not.toHaveBeenCalled();
    expect(await screen.findByText(/sent to Gemini.*2 answers as people wrote them.*phone number/)).toBeInTheDocument();
  });

  it("change nothing until one is accepted, without the answers that were taken out", async () => {
    ask.mockResolvedValue({ type: "themes", topics: [{ name: "Pay", answers: [1, 2] }] });
    const change = vi.fn();
    render(<TopicsPanel settings={local} question="q" set={set} answers={answers} onChange={change} />);
    fireEvent.click(screen.getByRole("button", { name: "Propose topics" }));
    await send();
    fireEvent.click(await screen.findByRole("checkbox", { name: "answer c" }));
    expect(sent<"themes">().answers).toEqual(["answer b", "answer c"]);
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /^Accept/ }));
    expect(change.mock.calls[0][0].answers).toEqual({ a: [1], b: [1] });
  });

  it("are asked in parts, and stand beside codes that the person gave", () => {
    const many = Array.from({ length: 50 }, (_, i): WrittenAnswer => ({ id: `n${i}`, text: "x", count: 1, row: i }));
    expect(nextAnswers(many, {})).toHaveLength(40);
    expect(nextAnswers([{ ...many[0], text: "x".repeat(9000) }, many[1]], {})).toHaveLength(1);
    expect(withTopic(set, "Time", ["a", "b"])).toMatchObject({ codes: [{ name: "Pay" }, { id: 2, name: "Time" }], answers: { a: [1, 2], b: [2] } });
  });
});

describe("an assistant app, such as Claude or ChatGPT", () => {
  const items = [item("a", "First")];
  const read = (a: { ok: boolean; text: string }) => (expect(a.ok).toBe(true), JSON.parse(a.text));

  it("reads columns and results without rows or the name of the file", async () => {
    const a = await app();
    const call = (tool: string, args: unknown = {}) => answerCall(tool, args, { data, items, locale: "en", plan: a.current.plan });
    const all = ["list_columns", "list_analyses", "list_results"].map((t) => call(t).text).join() + call("read_result", { result: "a" }).text;
    expect(all).toContain("3.25");
    expect(all).not.toMatch(/ROW-MARKER|secret-file/);
    expect(call("read_result", { result: "zz" }).ok).toBe(false);
    // What only the person can open is in the list too, or Claude would call it missing.
    const { analyses, opened_by_the_person: others } = read(call("list_analyses"));
    const ids = (list: { id: string }[]) => list.map((x) => x.id);
    expect(others.about).toContain("Never say that it lacks one of them");
    expect(ids(others.analyses)).toEqual(expect.arrayContaining(["pls", "sem", "clusters"]));
    expect(ids(analyses).filter((id) => ids(others.analyses).includes(id))).toEqual([]);
    expect(call("delete_all").ok).toBe(false);
    expect(answerCall("list_columns", {}, { data: null, items, locale: "en", plan: a.current.plan }).ok).toBe(false);
  });

  it("proposes, waits for the person, and then reads the numbers", async () => {
    const a = await app();
    const call = (tool: string, args: unknown = {}) => answerCall(tool, args, { data: a.current.session.data, items: a.current.outputs.items, locale: "en", plan: a.current.plan });
    const steps = [{ analysis: "descriptives", variables: ["V2"], reason: "r" }];
    // A list with a mistake is not shown at all, so that Claude sends a whole one.
    act(() => expect(call("propose_analyses", { request: "x", steps: [...steps, { analysis: "correlation", variables: ["V1", "V2"], reason: "" }] }).text).toContain("columns: 2."));
    act(() => expect(call("propose_analyses", { request: "x", steps: "no" }).ok).toBe(false));
    expect(a.current.plan.plan).toBeNull();

    let id = "";
    act(() => void (id = read(call("propose_analyses", { request: "x", steps })).proposal));
    act(() => a.current.plan.clear());
    let answer: Record<string, unknown> = {};
    act(() => void (answer = read(call("propose_analyses", { request: "Describe it, with quantile regression", steps }))));
    expect(answer.named_and_not_in_the_proposal).toEqual([{ name: "Quantile regression", why: expect.stringContaining("another question") }]);
    act(() => a.current.plan.clear());
    act(() => void (id = read(call("propose_analyses", { request: "x", steps })).proposal));
    expect(read(call("check_proposal", { proposal: id })).state).toBe("waiting for approval");
    expect(api.runDataAnalysis).not.toHaveBeenCalled();
    // The answer to a call can be lost. The same call again gives the same proposal, and nothing is shown twice.
    act(() => expect(read(call("propose_analyses", { request: "x", steps }))).toMatchObject({ proposal: id, state: "waiting for approval" }));
    expect(a.current.plan.plan?.id).toBe(id);
    // What the person reads cannot be changed under their eyes.
    act(() => expect(call("propose_analyses", { request: "y", steps }).ok).toBe(false));
    expect(a.current.plan.plan?.request).toBe("x");

    await act(() => a.current.plan.approve(FORM));
    const done = read(call("check_proposal", { proposal: id }));
    expect(done).toMatchObject({ state: "finished", steps: [{ analysis: "descriptives", state: "done" }] });
    expect(JSON.stringify(done)).toContain("3.25");
    expect(call("check_proposal", { proposal: "other" }).ok).toBe(false);
  });

  it("is named as it names itself, whoever it is, and one approval holds for each", async () => {
    const plans = [];
    for (const client of ["claude-ai", "ChatGPT\u202e\n<b>Approve</b>", null]) {
      const a = await app();
      const call = (tool: string, args: unknown = {}) => answerCall(tool, args, { data: a.current.session.data, items: a.current.outputs.items, locale: "en", plan: a.current.plan, client });
      let id = "";
      act(() => void (id = read(call("propose_analyses", { request: `x\ud83d${"y".repeat(1997)}\u{1f600}`, steps: [{ analysis: "descriptives", variables: ["V2"], reason: "r\ud83d" }] })).proposal));
      expect(api.runDataAnalysis).not.toHaveBeenCalled();
      await act(() => a.current.plan.approve(FORM));
      expect(read(call("check_proposal", { proposal: id })).state).toBe("finished");
      const [record] = a.current.outputs.plans;
      // Half a letter cannot be saved.
      expect(record.text).not.toMatch(/\\ud[89a-f]/i);
      const { by, ...plan } = JSON.parse(record.text);
      plans.push({ ...plan, at: null });
      expect(by).toMatchObject(writerOf(client));
      vi.mocked(api.runDataAnalysis).mockClear();
    }
    expect(plans[1]).toEqual(plans[0]);
    expect(plans[2]).toEqual(plans[0]);
    expect(writerOf("claude-ai")).toEqual({ service: "assistant_app", model: "claude-ai" });
    expect(writerOf("ChatGPT\u202e\n<b>Approve</b>")).toEqual({ service: "assistant_app", model: "ChatGPT b Approve b" });
    expect(writerOf("x".repeat(80)).model).toHaveLength(40);
    // A letter of two halves at the end stays whole, because one half cannot be saved.
    expect(writerOf(`${"a".repeat(39)}\u{1d400}b`).model).toBe(`${"a".repeat(39)}\u{1d400}`);
    expect(writerOf(["ChatGPT"] as never).model).toBe("");
    // An older plan of an app with a name does not say more than the app said.
    expect(sayWriter({ service: "claude_app", model: "Other" }, "en")).toBe("an assistant app that calls itself “\u2068Other\u2069”");
    expect(writerOf(null)).toEqual({ service: "assistant_app", model: "" });
    expect([sayWriter(writerOf("ChatGPT"), "en"), sayWriter(writerOf(null), "en"), sayWriter({ service: "claude_app", model: "" }, "en")]).toEqual(["an assistant app that calls itself “\u2068ChatGPT\u2069”", "an assistant app on this computer", "the Claude app"]);
  });

  it("is told why an analysis failed, without the words of R, and that the person pressed Stop", async () => {
    const a = await app();
    const call = (tool: string, args: unknown = {}) => answerCall(tool, args, { data: a.current.session.data, items: a.current.outputs.items, locale: "ar", plan: a.current.plan });
    const steps = [1, 2, 3, 4].map(() => ({ analysis: "descriptives", variables: ["V2"], reason: "r" }));
    let id = "";
    act(() => void (id = read(call("propose_analyses", { request: "x", steps })).proposal));
    vi.mocked(api.runDataAnalysis).mockRejectedValueOnce("data_error|too_few_rows|").mockRejectedValueOnce("data_error|r_failed|Error: ROW-MARKER").mockRejectedValueOnce("data_error|group_too_small|ROW-MARKER").mockImplementationOnce(async () => {
      a.current.plan.stop();
      throw "data_error|stopped|";
    });
    await act(() => a.current.plan.approve(FORM));
    const told = read(call("check_proposal", { proposal: id }));
    expect(told.state).toMatch(/^stopped by the person/);
    expect(told.steps).toMatchObject([{ state: "failed", why: "There are too few complete rows for this analysis." }, { state: "failed", why: "R could not finish the calculation." }, { state: "failed", why: "This group has fewer than two people. Thesis Studio shows the person where." }, { state: "not run" }]);
    expect(told.steps[3]).not.toHaveProperty("why");
    expect(JSON.stringify(told)).not.toContain("ROW-MARKER");
  });

  it("is answered only while the switch is on, which it is not at first", async () => {
    const start = vi.spyOn(api, "linkStart").mockResolvedValue(null);
    const stop = vi.spyOn(api, "linkStop").mockResolvedValue(null);
    const answer = vi.spyOn(api, "linkAnswer").mockResolvedValue(null);
    vi.spyOn(api, "linkTake")
      .mockResolvedValueOnce([{ id: 7, tool: "list_results", arguments: {}, client: "claude-ai" }])
      .mockReturnValue(new Promise(() => {}));
    const { result, unmount } = renderHook(() => useClaudeLink((tool, _, client) => ({ ok: true, text: `${tool} ${client}` })));
    expect([result.current.on, start.mock.calls.length]).toEqual([false, 0]);
    act(() => result.current.turn(true));
    await waitFor(() => expect(answer).toHaveBeenCalledWith(7, { ok: true, text: "list_results claude-ai" }));
    await waitFor(() => expect(result.current.calls).toMatchObject([{ tool: "list_results", ok: true }]));
    act(() => result.current.turn(false));
    await waitFor(() => expect(stop).toHaveBeenCalled());
    expect(result.current.open).toBe(false);
    unmount();
  });
});

it("results for the assistant carry the title that the person gave", () => {
  expect(resultsForAi([item("a", "Mine")], "en")[0].text.title).toBe("Mine");
});
