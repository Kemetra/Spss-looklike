import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadAiSettings } from "../ai";
import { api } from "../api/client";
import type { AiChangeReply, AiChanges, AiReply, AiStep, AiTask } from "../types/ai";
import type { DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary, PlanFile, PlanLine } from "../types/dataAnalysis";
import sample from "./testData/sampleResults.json";
import { NO_CHOICES, NO_PREPARATION, readChoices, sessionOf } from "./analysisChoices";
import { newLink } from "./chapter";
import type { MapChange } from "./mapChange";
import { readPlan, standingOf } from "./planRecord";
import type { Step } from "./repeat";
import { isQuestion } from "./questionOrRequest";
import { ThesisMapView } from "./ThesisMapView";
import { QuestionTray } from "../components/QuestionTray";
import { I18nProvider } from "../i18n";
import { entriesOf } from "./chapterEntries";
import type { TrayAt } from "./questionTray";
import { useDataAnalysis } from "./useDataAnalysis";
import { useOutputs } from "./useOutputs";
import { typedCards, type CommentCard } from "./comments";
import { CommentsView } from "./CommentsView";
import { holdsIn, useMapChange } from "./useMapChange";
import { usePlan } from "./usePlan";
import { useThesisMap } from "./useThesisMap";

/** Real results of the app's own sample questionnaire, which holds invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;

const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 40, missing: 0, distinct: 30, strayText: [{ text: "ROW-MARKER", count: 1 }], strayCells: 1, categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const data: DatasetSummary = {
  token: "t1", sha256: "one", fileName: "secret-file.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [["ROW-MARKER"]],
  columns: [
    column("V1", "Gender", { kind: "text", distinct: 2, categorical: true, answers: [{ value: 1, text: "ROW-MARKER", count: 20 }, { value: 2, text: "f", count: 20 }] }),
    column("V2", "Satisfaction"), column("V3", "Ease"), column("V4", "Support"),
  ],
};
const PLAIN = { top: [], namesRow: null, startsWithPerson: false, withComma: null, below: [], underOneQuestion: 0 };
const line = (text: string, level: number | null = null): PlanLine => ({ text, level, bold: false, table: false });
const TEXTS = ["There is a positive relationship between ease and satisfaction", "Satisfaction differs between women and men", "Satisfaction depends on income"];
const plan: PlanFile = {
  fileName: "plan.docx", words: 40,
  lines: [line("Budget", 1), line("PRIVATE-BUDGET is ten thousand"), line("Research hypotheses", 1), ...TEXTS.map((t) => line(`${t}.`))],
};
const step = (hypothesis: number, analysis: AiStep["analysis"], patch: Partial<AiStep>): AiStep => ({ hypothesis, analysis, outcome: null, group: null, variables: [], reason: "because", ...patch });
const correlation = step(1, "correlation", { variables: ["V2", "V3"] });
const groups = step(2, "compare_groups", { outcome: "V2", group: "V1" });
const reply = (steps: AiStep[]): AiReply => ({
  type: "map", axes: [], steps, dropped: 0, lost: 1, note: "",
  hypotheses: TEXTS.map((quote, i) => ({ paragraph: i + 1, quote, lacks: i === 2 ? "income" : "" })),
});

const ask = vi.spyOn(api, "aiAsk");
const ran = () => vi.mocked(api.runDataAnalysis).mock.calls.map(([r]) => r.analysis);
let now: { session: ReturnType<typeof useDataAnalysis>; outputs: ReturnType<typeof useOutputs>; map: ReturnType<typeof useThesisMap>; plan: ReturnType<typeof usePlan>; change: ReturnType<typeof useMapChange>; comments: () => void };
const on = { table: vi.fn(), code: vi.fn(), chapter: vi.fn(), data: vi.fn(), check: vi.fn(), settings: vi.fn(), question: vi.fn(), answers: vi.fn(), own: vi.fn() };

/** Whether the page knows the list of data files, as the app does. */
let listed = false;
const Page = () => {
  const outputs = useOutputs();
  const session = useDataAnalysis({ onResult: outputs.add, onDraft: outputs.setDraft, ...(listed && { onShelf: outputs.changeShelf }) });
  const map = useThesisMap(session, outputs);
  const plan = usePlan(session, outputs);
  const change = useMapChange(session, outputs, (items) => items);
  const [comment, setComment] = useState<string | null | undefined>();
  now = { session, outputs, map, plan, change, comments: () => setComment(null) };
  const answer = (card: CommentCard) => {
    change.beginComment(card, () => "There are differences", "en");
    setComment(undefined);
  };
  if (comment !== undefined) return <CommentsView outputs={outputs} data={session.data} preparation={session.preparation} session={change} at={comment} onAnswer={answer} onSettings={on.settings} onGoTo={on.data} onShowResult={on.table} onBack={() => setComment(undefined)} />;
  return <ThesisMapView map={map} change={change} session={session} outputs={outputs} onShowResult={on.table} onCode={on.code} onChapter={on.chapter} onData={on.data} onCheck={on.check} onSettings={on.settings} onAsk={(text) => (isQuestion(text) ? on.question(text) : change.begin(text))} onQuestion={on.question} onAnswer={answer} onComments={setComment} answers={0} onAnswers={on.answers} empty={outputs.items.length === 0} onOwn={on.own} />;
};
const press = async (name: string | RegExp) => {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  await act(async () => void fireEvent.click(button));
};
/** The page with both files, and a pretend assistant when it is on. */
async function begin(steps: AiStep[] | null) {
  localStorage.setItem("thesis-studio-ai", JSON.stringify({ ...loadAiSettings(), on: steps !== null }));
  if (steps) ask.mockResolvedValue(reply(steps));
  render(<Page />);
  await act(async () => {});
  await act(() => now.map.readPlan("/plan.docx"));
  await act(async () => void (await now.session.openAt("/f.csv")));
}
async function drawn(steps: AiStep[], described = false) {
  await begin(steps);
  await press("Send and draw the map");
  await screen.findByRole("table", { name: "Thesis map" });
  // Most of these tests are about the hypotheses alone.
  if (!described) alone();
}
const alone = () => void fireEvent.click(screen.getByLabelText("Add it to the chapter"));

beforeEach(() => {
  listed = false;
  localStorage.clear();
  ask.mockReset();
  Object.values(on).forEach((f) => f.mockReset());
  // The real one answers after a moment that no test can know. planRecord.test.ts looks at the fingerprint itself.
  vi.spyOn(crypto.subtle, "digest").mockImplementation(async () => new ArrayBuffer(32));
  vi.spyOn(api, "aiPreview").mockResolvedValue({ instructions: "rules", content: "data" });
  vi.spyOn(api, "readPlan").mockResolvedValue(plan);
  vi.spyOn(api, "tryPreparation").mockReset().mockResolvedValue(data);
  vi.spyOn(api, "itemDirections").mockReset().mockResolvedValue({});
  vi.spyOn(api, "prepareDataset").mockReset().mockResolvedValue(data);
  vi.spyOn(api, "runDataAnalysis").mockReset().mockImplementation(async (r: DataAnalysisRequest) => results[r.analysis === "correlation" ? "correlation" : "welch"]);
  vi.spyOn(api, "loadAnalysisSession").mockResolvedValue(null);
  vi.spyOn(api, "saveAnalysisSession").mockResolvedValue(undefined);
  vi.spyOn(api, "loadOutputsDraft").mockResolvedValue(null);
  vi.spyOn(api, "saveOutputsDraft").mockResolvedValue(undefined);
  vi.spyOn(api, "previewDataset").mockResolvedValue({ ...data, noticed: PLAIN });
  vi.spyOn(api, "openPreviewedDataset").mockResolvedValue(data);
  vi.spyOn(api, "openDataset").mockResolvedValue(data);
});

describe("the start of a map", () => {
  it("sends nothing before Send, and then only the sections that are ticked", async () => {
    await begin([correlation]);
    expect(screen.getByText(/From the plan: “Research hypotheses”/)).toBeInTheDocument();
    expect(screen.getByText("The other sections of the plan")).toBeInTheDocument();
    expect(ask).not.toHaveBeenCalled();
    await press("Send and draw the map");
    const task = ask.mock.calls[0][1] as Extract<AiTask, { task: "map" }>;
    expect(task.sections.map((s) => s.title)).toEqual(["Research hypotheses"]);
    expect(JSON.stringify(task)).not.toMatch(/PRIVATE-BUDGET|ROW-MARKER|secret-file/);
  });

  it("works without the assistant: the app reads the hypotheses of the plan, and says why it proposes each analysis", async () => {
    await begin(null);
    await press("Draw the map");
    expect(screen.getByText(/The app read the hypotheses by itself, without artificial intelligence/)).toBeInTheDocument();
    expect(screen.getByText("The hypothesis is about a relationship.")).toBeInTheDocument();
    expect(screen.getByText("The hypothesis compares groups.")).toBeInTheDocument();
    expect(screen.getByText(/No clear column was found in your file for “income”/)).toBeInTheDocument();
    expect(api.runDataAnalysis).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("Yes"));
    alone();
    await press("Approve, and run 2 analyses");
    expect(ran()).toEqual(["correlation", "compare_groups"]);
    expect(ask).not.toHaveBeenCalled();
  });

  it("locks the approved plan before the first analysis runs, and the plan stays when that one fails", async () => {
    await begin(null);
    await press("Draw the map");
    fireEvent.click(screen.getByLabelText("Yes"));
    alone();
    let fail = (_: unknown) => {};
    vi.mocked(api.runDataAnalysis)
      .mockImplementationOnce(() => new Promise((_, no) => (fail = no)))
      .mockImplementationOnce(async () => ({ ...results.welch, ranAt: new Date().toISOString(), fileSha256: data.sha256, rowsTotal: data.rows }));
    await press("Approve, and run 2 analyses");
    await waitFor(() => expect(ran()).toEqual(["correlation"]));
    // Nothing is known yet, and the plan is in the thesis.
    expect(now.outputs.items.map((i) => i.kind)).toEqual(["text"]);
    const [record] = now.outputs.plans;
    expect(readPlan(record)).toMatchObject({ from: "map", by: null, seen: 0, analyses: [{ hypotheses: [0], request: { analysis: "correlation" } }, { hypotheses: [1], request: { analysis: "compare_groups" } }] });
    expect(record.text).not.toMatch(/ROW-MARKER|secret-file/);
    expect(now.outputs.items[0]).toMatchObject({ id: record.note, text: expect.stringContaining(record.fingerprint) });
    await act(async () => fail(new Error("stopped")));
    await waitFor(() => expect(now.outputs.items).toHaveLength(2));
    // It came to its end, so nothing of it is offered again. The plan itself stays word for word.
    expect(now.outputs.plans).toEqual([{ id: record.id, text: record.text, fingerprint: record.fingerprint, note: record.note }]);
    expect(standingOf(now.outputs.items[1], now.outputs.plans, false)?.state).toBe("planned");
  });

  it("can go on after the app was closed in the middle, and gives the chapter that it would have given", async () => {
    listed = true;
    const approve = async () => {
      await begin(null);
      await press("Draw the map");
      fireEvent.click(screen.getByLabelText("Yes"));
      alone();
      vi.mocked(api.runDataAnalysis).mockImplementation(async (r) => ({ ...results[r.analysis === "correlation" ? "correlation" : "welch"], ranAt: new Date().toISOString(), fileSha256: data.sha256, rowsTotal: data.rows }));
    };
    const chapter = () => now.outputs.chapter?.hypotheses.map((h) => [h.text, h.results.map(({ itemId, ...link }) => ({ ...link, at: now.outputs.items.findIndex((i) => i.id === itemId) }))]);
    await approve();
    await press("Approve, and run 2 analyses");
    await waitFor(() => expect(now.outputs.items).toHaveLength(3));
    const whole = chapter();
    cleanup();

    await approve();
    vi.mocked(api.runDataAnalysis).mockClear();
    const first = { ...results.correlation, ranAt: new Date(Date.now() + 1000).toISOString(), fileSha256: data.sha256, rowsTotal: data.rows };
    vi.mocked(api.runDataAnalysis).mockImplementationOnce(async () => first).mockImplementationOnce(() => new Promise(() => {}));
    await press("Approve, and run 2 analyses");
    await waitFor(() => expect(ran()).toEqual(["correlation", "compare_groups"]));
    expect(now.plan.unfinished).toBeNull();
    // What the app had written by then. Nobody wrote anything after it.
    const { items, plans, chapter: written, shelf } = now.outputs;
    const kept = JSON.parse(JSON.stringify({ items, plans, chapter: written, shelf, liveId: null, path: null, savedAt: null, unsaved: true, work: null }));
    cleanup();
    vi.mocked(api.loadOutputsDraft).mockResolvedValueOnce(kept);
    render(<Page />);
    await waitFor(() => expect(now.plan.unfinished?.results).toEqual([items[1].id, null]));
    const { rest } = now.plan.unfinished!;
    await act(async () => void (await now.session.openWork(rest.work, rest.entry)));
    expect(now.plan.plan).toMatchObject({ state: "left", steps: [{ state: "done" }, { state: "waiting", differences: [] }] });
    await act(() => now.plan.goOn({ record: () => "", title: "" }));
    expect(ran()).toEqual(["correlation", "compare_groups", "compare_groups"]);
    expect(chapter()).toEqual(whole);
    expect(now.outputs.plans).toEqual([{ ...plans[0], rest: undefined }]);
  });

  it("runs nothing on another file that is opened while the plan is being locked, and waits for its own", async () => {
    listed = true;
    await begin(null);
    await press("Draw the map");
    fireEvent.click(screen.getByLabelText("Yes"));
    alone();
    let locks = (_: ArrayBuffer) => {};
    vi.mocked(crypto.subtle.digest).mockImplementationOnce(() => new Promise((yes) => (locks = yes)));
    await press("Approve, and run 2 analyses");
    vi.mocked(api.previewDataset).mockResolvedValue({ ...data, sha256: "two", noticed: PLAIN });
    vi.mocked(api.openPreviewedDataset).mockResolvedValue({ ...data, sha256: "two", fileName: "other.csv" });
    await act(async () => void (await now.session.openAt("/g.csv")));
    if (now.session.look) await act(async () => void (await now.session.openLooked()));
    expect(now.map.map).toBeNull();
    await act(async () => locks(new ArrayBuffer(32)));
    await waitFor(() => expect(now.plan.unfinished?.results).toEqual([null, null]));
    expect(ran()).toEqual([]);
    expect(now.plan.unfinished!.rest.work.source).toEqual({ type: "file", path: "/f.csv" });
    expect(now.outputs.chapter?.hypotheses).toHaveLength(3);
  });

  it("runs nothing when the plan cannot be locked, and says so", async () => {
    await begin(null);
    await press("Draw the map");
    fireEvent.click(screen.getByLabelText("Yes"));
    alone();
    vi.mocked(crypto.subtle.digest).mockRejectedValueOnce(new Error("no digest"));
    await press("Approve, and run 2 analyses");
    expect(ran()).toEqual([]);
    expect([now.outputs.items, now.outputs.plans]).toEqual([[], []]);
    expect(now.map.map?.state).toBe("open");
    expect(now.map.error).not.toBeNull();
    // Nothing is lost: the second time it runs.
    await press("Approve, and run 2 analyses");
    expect(ran()).toEqual(["correlation", "compare_groups"]);
  });

  it("asks once what a name of the plan is in the file, and completes its hypothesis", async () => {
    await begin(null);
    await press("Draw the map");
    const names = screen.getByRole("region", { name: "Names in your plan that your file does not have" });
    const choice = within(names).getByRole("combobox", { name: "What measures “Income” in your file?" });
    await act(async () => void fireEvent.change(choice, { target: { value: "-" } }));
    expect(screen.getByText(/Your file has nothing for this: income/)).toBeInTheDocument();
    await act(async () => void fireEvent.change(choice, { target: { value: "V4" } }));
    expect(screen.getByText("The hypothesis is about an effect on the result.")).toBeInTheDocument();
    expect(screen.queryByText(/No clear column was found/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Yes"));
    alone();
    await press("Approve, and run 3 analyses");
    expect(ran()).toEqual(["correlation", "compare_groups", "regression"]);
    // The record says what the person said, before the first result.
    expect(JSON.stringify(now.outputs.items[0])).toContain("“Income”: Support.");
    expect(ask).not.toHaveBeenCalled();
  });

  it("keeps what was said about a name when the map is drawn again", async () => {
    await begin(null);
    await press("Draw the map");
    const choice = () => screen.getByRole("combobox", { name: "What measures “Income” in your file?" });
    await act(async () => void fireEvent.change(choice(), { target: { value: "V4" } }));
    await act(async () => void (await now.session.prepare({ ...now.session.preparation, axes: [{ key: "S1", name: "Other", items: ["V2", "V3"], reversed: [], min: 1, max: 5, minAnswered: 0.8 }] })));
    expect(choice()).toBeDisabled();
    await press("Draw it again");
    expect(choice()).toBeEnabled();
    expect(choice()).toHaveValue("V4");
  });

  it("opens the form of the person with what the app understood", async () => {
    await begin(null);
    await press("Draw the map");
    fireEvent.click(screen.getByRole("button", { name: "Choose" }));
    const editor = screen.getByRole("group", { name: /The analysis of/ });
    expect(within(editor).getByLabelText(/^Analysis/)).toHaveValue("regression");
    expect(within(editor).getByLabelText("Result")).toHaveValue("V2");
    expect(within(editor).getByRole("button", { name: "Use it" })).toBeDisabled();
    fireEvent.click(within(editor).getByLabelText("Support"));
    fireEvent.click(within(editor).getByRole("button", { name: "Use it" }));
    expect(screen.queryByText(/No clear column was found in your file/)).not.toBeInTheDocument();
  });
});

describe("hypotheses with one outcome", () => {
  const pair = ["Ease has a positive effect on satisfaction", "Support has a positive effect on satisfaction"];
  const methods = "Multiple regression tests the factors together.";
  beforeEach(() => {
    vi.spyOn(api, "readPlan").mockResolvedValue({ ...plan, lines: [line("Research hypotheses", 1), ...pair.map((t) => line(`${t}.`)), line("Statistical analysis", 1), line(methods)] });
    // The names of the sample results are those of these columns.
    const names: Record<string, string> = { "Mean satisfaction": "Satisfaction", "Mean ease": "Ease", "Mean interaction": "Support" };
    const told = JSON.parse(JSON.stringify(results.robust), (_, v) => (typeof v === "string" ? (names[v] ?? v) : v)) as DataAnalysisResult;
    vi.spyOn(api, "runDataAnalysis").mockReset().mockResolvedValue(told);
  });
  const chosen = () => vi.mocked(api.runDataAnalysis).mock.calls.map(([r]) => r.variables);

  it("wait for the person, who sees what the plan says and what both ways mean", async () => {
    await begin(null);
    await press("Draw the map");
    const question = screen.getByRole("group", { name: "2 hypotheses speak of one outcome, “Satisfaction”. How should they be tested?" });
    expect(within(question).getByLabelText("Each one alone")).not.toBeChecked();
    expect(within(question).getByText(/what each factor adds/)).toBeInTheDocument();
    expect(within(question).getByText(/how each factor goes with the outcome/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Approve/ })).toBeDisabled();
    expect(screen.getByText(/Answer one question first/)).toBeInTheDocument();
    expect(within(question).getByText(methods)).toBeInTheDocument();
    expect(within(question).getByText("Your plan says, in “Statistical analysis”:")).toBeInTheDocument();
    alone();
    // The plan's own method hangs on the answer, so the list does not call it missing before.
    expect(screen.getByText(/^Your answer to the question about the hypotheses/)).toBeInTheDocument();
    fireEvent.click(within(question).getByLabelText("Each one alone"));
    expect(screen.queryByText(/^Your answer to the question about the hypotheses/)).toBeNull();
    expect(within(question).queryByText(/what each factor adds/)).not.toBeInTheDocument();
    await press("Approve, and run 2 analyses");
    expect(chosen()).toEqual([["V3"], ["V4"]]);
    expect(JSON.stringify(now.outputs.items[0])).toContain("chosen before the results: Each one alone.");
  });

  it("share one analysis after a press, which runs once and answers each of them by its own line", async () => {
    await begin(null);
    await press("Draw the map");
    alone();
    fireEvent.click(screen.getByLabelText("Together in one analysis"));
    expect(screen.getAllByText("Together with the factors of the other hypotheses, which are held constant.")).toHaveLength(2);
    await press("Approve, and run the analysis");
    expect(chosen()).toEqual([["V3", "V4"]]);
    const { outputs } = now;
    const [record, result] = outputs.items;
    expect(outputs.items).toHaveLength(2);
    expect(JSON.stringify(record)).toContain("which are held constant");
    expect(JSON.stringify(record)).toContain("chosen before the results: Together in one analysis.");
    expect(outputs.chapter!.hypotheses.map((h) => h.results.map((r) => [r.itemId, r.expected]))).toEqual([[[result.id, 1]], [[result.id, 1]]]);
    // Each hypothesis has the numbers of its own factor, and a drawing of that factor alone.
    const list = within(screen.getByRole("list", { name: "Your hypotheses and their results" })).getAllByRole("button");
    const stats = list.map((b) => b.querySelector("small[dir=ltr]")?.textContent);
    expect(new Set(stats).size).toBe(2);
    expect(list.map((b) => b.querySelectorAll(".tm-point").length)).toEqual([1, 1]);
  });

  it("keep the first answer in the chapter when a second map tests them the other way", async () => {
    await begin(null);
    await press("Draw the map");
    alone();
    fireEvent.click(screen.getByLabelText("Each one alone"));
    await press("Approve, and run 2 analyses");
    await press("Draw a new map");
    await press("Draw the map");
    alone();
    fireEvent.click(screen.getByLabelText("Together in one analysis"));
    await press("Approve, and run the analysis");
    expect(now.outputs.chapter!.hypotheses.map((h) => h.results.length)).toEqual([2, 2]);
  });

  it("go back to their own analyses, and one that the person changes goes its own way", async () => {
    await begin(null);
    await press("Draw the map");
    alone();
    fireEvent.click(screen.getByLabelText("Together in one analysis"));
    fireEvent.click(screen.getByLabelText("Each one alone"));
    expect(now.map.map!.rows.map((r) => r.steps.map((s) => s.choices.chosen))).toEqual([[["V3"]], [["V4"]]]);
    fireEvent.click(screen.getByLabelText("Together in one analysis"));
    fireEvent.click(screen.getAllByRole("button", { name: /^Change/ })[0]);
    const editor = screen.getByRole("group", { name: /The analysis of/ });
    fireEvent.click(within(editor).getByLabelText("Support"));
    fireEvent.click(within(editor).getByRole("button", { name: "Use it" }));
    // One hypothesis is left for this outcome, so there is nothing to put together.
    expect(now.map.map!.rows.map((r) => r.steps.map((s) => s.choices.chosen))).toEqual([[["V3"]], [["V4"]]]);
    expect(screen.queryByLabelText("Together in one analysis")).not.toBeInTheDocument();
  });

  it("stay together when the map is drawn again", async () => {
    await begin(null);
    await press("Draw the map");
    fireEvent.click(screen.getByLabelText("Together in one analysis"));
    await act(async () => void (await now.session.prepare({ ...now.session.preparation, axes: [{ key: "S1", name: "Other", items: ["V2", "V3"], reversed: [], min: 1, max: 5, minAnswered: 0.8 }] })));
    await press("Draw it again");
    expect(screen.getByLabelText("Together in one analysis")).toBeChecked();
    expect(now.map.map!.rows.map((r) => r.steps.map((s) => s.choices.chosen))).toEqual([[["V3", "V4"]], [["V3", "V4"]]]);
  });
});

describe("what stands out in the file", () => {
  const clean = { token: data.token, incomplete: [], incompleteTotal: 0, countedColumns: 0, repeated: [], repeatedTotal: 0, repeatedIn: 0, comparedColumns: 0, twice: [], several: [], below: [], hidden: [], sameAnswer: [], sameAnswerTotal: 0, items: 0, odd: [], spellings: [], smallGroups: [] };
  beforeEach(() => {
    const file = { ...data, columns: data.columns.map((c) => ({ ...c, strayText: [], strayCells: 0 })) };
    for (const read of ["openPreviewedDataset", "openDataset", "prepareDataset"] as const) vi.spyOn(api, read).mockResolvedValue(file);
  });

  it("is settled with one press, and nothing is decided before", async () => {
    vi.spyOn(api, "checkDataset").mockResolvedValue({ ...clean, hidden: [4, 5], odd: [{ column: "V2", value: 99, reason: "code", rows: [2], count: 1 }], several: [{ column: "V1", example: "a, b" }] });
    await begin(null);
    const list = await screen.findByRole("region", { name: "Something in your file can change the results" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(api.prepareDataset).not.toHaveBeenCalled();
    await press("Count it as no answer");
    const first = vi.mocked(api.prepareDataset).mock.lastCall![1];
    expect([first.missing, first.excluded ?? []]).toEqual([[{ column: "V2", value: 99 }], []]);
    await press("Leave them out");
    expect(vi.mocked(api.prepareDataset).mock.lastCall![1]).toMatchObject({ missing: [{ column: "V2", value: 99 }], excluded: [{ type: "rows", rows: [4, 5] }] });
    await press("Look at it");
    expect(on.check).toHaveBeenCalledOnce();
    expect(api.prepareDataset).toHaveBeenCalledTimes(2);
  });

  it("is not there for a clean file, and says when the look at it failed", async () => {
    vi.spyOn(api, "checkDataset").mockResolvedValue(clean);
    await begin(null);
    expect(screen.queryByRole("region", { name: /can change the results/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    cleanup();
    vi.spyOn(api, "checkDataset").mockRejectedValue("E|x");
    await begin(null);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Draw the map" })).toBeEnabled();
  });
});

describe("a map", () => {
  it("waits for the answer that only the person has, and runs nothing before the approval", async () => {
    await drawn([correlation, groups]);
    const approve = screen.getByRole("button", { name: "Approve, and run 2 analyses" });
    expect(approve).toBeDisabled();
    expect(screen.getByText(/Your file has nothing for this: income/)).toBeInTheDocument();
    expect(screen.getByText(/one hypothesis that is not in your plan/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Yes"));
    expect(approve).toBeEnabled();
    expect(api.runDataAnalysis).not.toHaveBeenCalled();
    expect(now.outputs.items).toEqual([]);
  });

  it("does not compare groups when some people answered more than once", async () => {
    await drawn([correlation, groups]);
    fireEvent.click(screen.getByLabelText("No, some answered more than once"));
    await press("Approve, and run the analysis");
    expect(ran()).toEqual(["correlation"]);
  });

  it("keeps the plan before the first result, and gives each hypothesis its own result and source", async () => {
    await drawn([correlation, groups]);
    fireEvent.click(screen.getByLabelText("Yes"));
    await press("Approve, and run 2 analyses");
    const [record, first, second] = now.outputs.items;
    expect(record).toMatchObject({ kind: "text", text: expect.stringContaining(TEXTS[2]) });
    const { hypotheses } = now.outputs.chapter!;
    expect(hypotheses.map((h) => [h.text, h.results.map((r) => [r.itemId, r.expected])])).toEqual([
      [TEXTS[0], [[first.id, 1]]],
      [TEXTS[1], [[second.id, null]]],
      [TEXTS[2], []],
    ]);
    expect(hypotheses[0].source).toEqual({ file: "plan.docx", section: "Research hypotheses" });
    expect(hypotheses[2].lacks).toBe("income");
  });

  it("describes the study first when nobody says no, and asks nothing for it", async () => {
    await drawn([correlation, groups], true);
    const lane = screen.getByText("Before the hypotheses").closest<HTMLElement>(".tm-row")!;
    expect(lane).toHaveTextContent("Gender");
    expect(lane).toHaveTextContent("Who took part, and the columns of the study");
    expect(document.querySelectorAll(".tm-question")).toHaveLength(1);
    fireEvent.click(screen.getByLabelText("Yes"));
    vi.mocked(api.runDataAnalysis).mockImplementation(async (r: DataAnalysisRequest) => ({ ...results.correlation, analysis: r.analysis }));
    await press("Approve, and run 3 analyses");
    expect(ran()).toEqual(["descriptives", "correlation", "compare_groups"]);
    const [record, first] = now.outputs.items;
    expect(record).toMatchObject({ kind: "text", text: expect.stringContaining("Before the hypotheses:") });
    expect(now.outputs.chapter!.before.map((l) => l.itemId)).toEqual([first.id]);
  });

  it("goes on after an analysis that fails, and says why beside its hypothesis", async () => {
    vi.mocked(api.runDataAnalysis).mockRejectedValueOnce("Validation|r_missing");
    await drawn([correlation, groups]);
    fireEvent.click(screen.getByLabelText("Yes"));
    await press("Approve, and run 2 analyses");
    expect(await screen.findByText(/Hypotheses with a result: 1 of 3/)).toBeInTheDocument();
    expect(screen.getByText(/Not tested, because the analysis did not run/)).toBeInTheDocument();
    // Its form opens as it was approved, not empty.
    await press("Choose the analysis: Hypothesis 1");
    const editor = await screen.findByRole("group", { name: new RegExp(TEXTS[0]) });
    expect(within(editor).getByLabelText(/^Analysis/)).toHaveValue("correlation");
    expect(within(editor).getAllByRole("checkbox", { checked: true })).toHaveLength(2);
    expect(within(editor).getByRole("button", { name: "Use it" })).toBeEnabled();
  });

  it("stays when nothing ran, because it says why", async () => {
    vi.mocked(api.runDataAnalysis).mockRejectedValue("Validation|r_missing");
    await drawn([correlation]);
    await press("Approve, and run the analysis");
    expect(screen.getByText(/It did not run/)).toBeInTheDocument();
    await press("Start again");
    expect(screen.getByRole("button", { name: "Send and draw the map" })).toBeInTheDocument();
  });

  it("waits when the data were prepared in another way, and goes when another file is opened", async () => {
    await drawn([correlation]);
    await act(async () => void (await now.session.prepare({ ...now.session.preparation, axes: [{ key: "S1", name: "x", items: ["V2", "V3"], reversed: [], min: 1, max: 5, minAnswered: 0.8 }] })));
    expect(screen.getByRole("button", { name: "Approve, and run the analysis" })).toBeDisabled();
    await press("Draw it again");
    expect(ask).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Approve, and run the analysis" })).toBeEnabled();
    vi.mocked(api.previewDataset).mockResolvedValue({ ...data, sha256: "two", noticed: PLAIN });
    vi.mocked(api.openPreviewedDataset).mockResolvedValue({ ...data, sha256: "two" });
    await act(async () => void (await now.session.openAt("/g.csv")));
    expect(now.map.map).toBeNull();
  });

  it("can take a hypothesis off and bring it back in its place", async () => {
    await drawn([correlation, groups]);
    fireEvent.click(screen.getByRole("button", { name: "Take off the map" }));
    expect(now.map.map?.rows.map((r) => r.text)).toEqual(TEXTS.slice(0, 2));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(now.map.map?.rows.map((r) => r.text)).toEqual(TEXTS);
  });
});

describe("the results of a map", () => {
  const finished = async () => {
    await drawn([correlation, groups]);
    fireEvent.click(screen.getByLabelText("Yes"));
    await press("Approve, and run 2 analyses");
    await screen.findByText(/Hypotheses with a result: 2 of 3/);
  };

  it("show the road of the number that is pressed, with its table and its code", async () => {
    await finished();
    await press(new RegExp(`^${TEXTS[1]}`));
    const chapter = screen.getByRole("region", { name: "Results chapter, Hypothesis 2" });
    const numbers = within(chapter).getAllByRole("button", { name: /^See where/ });
    fireEvent.keyDown(numbers[0], { key: "Enter" });
    expect(numbers[0]).toHaveAttribute("aria-pressed", "true");
    const road = within(chapter).getByRole("region", { name: `Where does the number ${numbers[0].textContent} come from?` });
    expect(within(road).getAllByRole("listitem")).toHaveLength(4);
    expect(road).toHaveTextContent("plan.docx, “Research hypotheses”");
    expect(road).toHaveTextContent(/in R/);
    fireEvent.click(within(road).getByRole("button", { name: "Open the table" }));
    fireEvent.click(within(road).getByRole("button", { name: "R code" }));
    expect(on.table).toHaveBeenCalledWith(now.outputs.items[2].id);
    expect(on.code).toHaveBeenCalledWith(now.outputs.items[2].id);
  });

  it("take a second map without doubling a hypothesis or an answer to the same question", async () => {
    await finished();
    await press("Draw a new map");
    await press("Back to the results");
    await press("Draw a new map");
    // The assistant quotes the full stop this time.
    ask.mockResolvedValue({ ...(reply([correlation]) as Extract<AiReply, { type: "map" }>), hypotheses: [{ paragraph: 1, quote: `${TEXTS[0]}.`, lacks: "" }] });
    await press("Send and draw the map");
    await screen.findByRole("table", { name: "Thesis map" });
    alone();
    await press("Approve, and run the analysis");
    await screen.findByText(/Hypotheses with a result: 2 of 3/);
    const { hypotheses } = now.outputs.chapter!;
    expect(hypotheses.map((h) => [h.text, h.results.length])).toEqual([[TEXTS[0], 1], [TEXTS[1], 1], [TEXTS[2], 0]]);
    expect(hypotheses[0].results[0].itemId).toBe(now.outputs.items.at(-1)!.id);
  });
});

describe("what the chapter still needs", () => {
  const needs = () => screen.getByRole("region", { name: "What your results chapter still needs" });
  /** The results of two hypotheses, without a description of the study. */
  const bare = async () => {
    await drawn([correlation, groups]);
    fireEvent.click(screen.getByLabelText("Yes"));
    await press("Approve, and run 2 analyses");
    await screen.findByText(/Hypotheses with a result: 2 of 3/);
    vi.mocked(api.runDataAnalysis).mockClear().mockImplementation(async (r: DataAnalysisRequest) => ({ ...results.correlation, analysis: r.analysis }));
  };

  it("is added after a look and a yes, and goes back", async () => {
    await bare();
    expect(screen.getByRole("button", { name: /^The chapter still needs/ })).toBeInTheDocument();
    expect(needs()).toHaveTextContent("Gender");
    ask.mockClear();
    fireEvent.click(within(needs()).getByRole("button", { name: "Add to the chapter" }));
    expect(await screen.findByText("Means and percentages: Gender, Satisfaction, Ease")).toBeInTheDocument();
    expect(ran()).toEqual([]);
    // It tests nothing, so nothing is exploratory.
    expect(document.querySelector(".ch-honest")).toBeNull();
    await press("I agree, make the changes");
    await screen.findByText("Done", { selector: "h2" });
    expect(ran()).toEqual(["descriptives"]);
    expect(ask).not.toHaveBeenCalled();
    const { before, changes } = now.outputs.chapter!;
    expect(before.map((l) => l.itemId)).toEqual([now.outputs.items.at(-1)!.id]);
    expect(changes).toMatchObject([{ added: [], again: [], described: [before[0].itemId] }]);
    await press("See the results");
    expect(needs()).not.toHaveTextContent("Add to the chapter");
    expect(screen.getByText("A description of the study was added.")).toBeInTheDocument();
    await press("Go back to before this change");
    await waitFor(() => expect(now.outputs.chapter!.before).toEqual([]));
    expect(needs()).toHaveTextContent("Add to the chapter");
  });

  it("gives a hypothesis its first analysis, and calls it no addition", async () => {
    await bare();
    await press("Choose the analysis: Hypothesis 3");
    const editor = await screen.findByRole("group", { name: new RegExp(TEXTS[2]) });
    fireEvent.change(within(editor).getByLabelText(/^Analysis/), { target: { value: "correlation" } });
    fireEvent.click(within(editor).getByLabelText("Ease"));
    fireEvent.click(within(editor).getByLabelText("Support"));
    fireEvent.click(within(editor).getByRole("button", { name: "Use it" }));
    await press("I agree, make the changes");
    await screen.findByText("Done", { selector: "h2" });
    const { hypotheses } = now.outputs.chapter!;
    expect(hypotheses.map((h) => h.results.length)).toEqual([1, 1, 1]);
    expect(hypotheses).toHaveLength(3);
  });

  it("asks the assistant only with a request that the person sees first", async () => {
    await bare();
    ask.mockClear();
    await press("Ask the assistant: Hypothesis 3");
    expect(ask).not.toHaveBeenCalled();
    expect(now.change.draft).toMatchObject({ state: "words", request: expect.stringContaining(TEXTS[2]) });
  });

  it("sends the person to the words that only they can write", async () => {
    await bare();
    await press("Write it in the chapter");
    expect(on.chapter).toHaveBeenCalledWith(now.outputs.chapter!.hypotheses[0].id);
  });
});

describe("the comments of a supervisor", () => {
  const nothing: AiChanges = { leaveOut: [], bringBack: [], join: [], scales: [], steps: [], cannot: [], dropped: 0, note: "" };
  const TITLE = "The supervisor's comments";
  const READ = [
    { ...nothing, number: 1, steps: [step(2, "compare_groups", { outcome: "V2", group: "V1" })] },
    { ...nothing, number: 2, note: "This is about the wording." },
    { ...nothing, number: 3, steps: [step(0, "compare_groups", { outcome: "V3", group: "V1" })], cannot: ["the font"] },
  ];
  const cards = () => now.outputs.comments;
  /** The page of comments with a result of the first hypothesis, and three comments. */
  async function commented(on: boolean) {
    await drawn([correlation]);
    await press("Approve, and run the analysis");
    vi.mocked(api.runDataAnalysis).mockClear();
    localStorage.setItem("thesis-studio-ai", JSON.stringify({ ...loadAiSettings(), on }));
    act(() => now.outputs.setComments(() => typedCards("Test the second hypothesis\nThis sentence is too long\nAdd ease by gender, and change the font", "Dr. PRIVATE-NAME").map((c, i) => ({ ...c, id: `k${i + 1}`, quote: i === 0 ? "The second hypothesis" : "", reply: i === 1 ? "MY-OWN-WORDS" : "" }))));
    act(() => now.comments());
    ask.mockReset().mockResolvedValue({ type: "comments", comments: READ });
  }

  it("are read in one go, and each says what it asks for", async () => {
    await commented(true);
    await press("See what the 3 open comments ask for");
    expect(ask).not.toHaveBeenCalled();
    await press("Send, and show what they ask for");
    const [, task] = ask.mock.calls[0] as [unknown, AiTask];
    expect(task).toMatchObject({ task: "comments", comments: [{ text: "Test the second hypothesis", marked: "The second hypothesis" }, { text: "This sentence is too long" }, { text: "Add ease by gender, and change the font" }], hypotheses: [{ analyses: ["Relationship between columns: Satisfaction, Ease"] }, {}, {}] });
    expect(JSON.stringify(task)).not.toMatch(/PRIVATE|MY-OWN|ROW-MARKER|secret/);
    expect(screen.getByText("2 comments ask for changes that the app can calculate.")).toBeInTheDocument();
    // Nothing is left to send, and nothing ran.
    expect(screen.queryByRole("button", { name: /^See what the/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^This sentence is too long.*nothing to calculate/ }));
    expect(screen.getByText("The assistant found nothing to calculate in this comment.")).toBeInTheDocument();
    expect(screen.getByText("This is about the wording.")).toBeInTheDocument();
    expect(ran()).toEqual([]);
  });

  it("do not read as settled when what was found does not fit the file, or has no change", async () => {
    await commented(true);
    ask.mockResolvedValue({
      type: "comments",
      comments: [
        { ...nothing, number: 1, steps: [step(2, "compare_groups", { outcome: "V99", group: "V1" })] },
        { ...nothing, number: 2 },
        { ...nothing, number: 3, cannot: ["the font"] },
      ],
    });
    await press("See what the 3 open comments ask for");
    await press("Send, and show what they ask for");
    fireEvent.click(screen.getByRole("button", { name: /^Test the second hypothesis.*look at it yourself/ }));
    expect(screen.getByText("The assistant suggested a change that does not fit your file, so we left it.")).toBeInTheDocument();
    expect(screen.queryByText(/found nothing to calculate/)).toBeNull();
    expect(screen.getByRole("button", { name: "Choose changes for it yourself" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^This sentence is too long.*nothing to calculate/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Add ease by gender.*look at it yourself/ }));
    expect(screen.getByText("the font")).toBeInTheDocument();
    expect(screen.queryByText(/found nothing to calculate/)).toBeNull();
  });

  it("go from the change to a linked reply, on to the next one, and back", async () => {
    await commented(true);
    await press("See what the 3 open comments ask for");
    await press("Send, and show what they ask for");
    ask.mockClear();
    await press("Begin with the first");
    expect(screen.getByText("Your supervisor's comment")).toBeInTheDocument();
    vi.mocked(api.runDataAnalysis).mockResolvedValueOnce(results.welch);
    fireEvent.click(await screen.findByLabelText("Yes"));
    await press("I agree, make the changes");
    expect(await screen.findByText(/^The comment is marked as done/)).toBeInTheDocument();
    // What was read before is not sent again.
    expect(ask).not.toHaveBeenCalled();
    const made = now.outputs.items.at(-1)!;
    expect(cards()[0]).toMatchObject({ state: "done", links: [made.id], reply: expect.stringMatching(/^New result: .+\. .+/) });
    expect(now.outputs.chapter!.hypotheses[1].results.map((l) => l.itemId)).toEqual([made.id]);

    // The third asks for something that is no change, so it stays open.
    vi.mocked(api.runDataAnalysis).mockResolvedValueOnce(results.welch);
    await press("Next comment (the last one)");
    expect(screen.getByText("the font")).toBeInTheDocument();
    const yes = screen.queryByLabelText("Yes");
    if (yes) fireEvent.click(yes);
    await press("I agree, make the changes");
    expect(await screen.findByText(/^The comment is still open, because a part/)).toBeInTheDocument();
    expect(cards()[2]).toMatchObject({ state: "todo", reply: expect.stringMatching(/^New result/) });
    // Its change was made, so it is not offered again.
    expect(now.change.asks(cards()[2])).toBeNull();
    await press("See the reply");
    expect(screen.queryByRole("button", { name: /^Begin with/ })).toBeNull();
    expect(screen.getByText("the font")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: TITLE })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Your reply" })).toHaveValue(cards()[2].reply);

    await act(() => now.change.goBack({ record: "back", title: "back" }));
    expect(cards()[2]).toMatchObject({ state: "todo", links: [], reply: "" });
    await act(() => now.change.goBack({ record: "back", title: "back" }));
    expect(cards()[0]).toMatchObject({ state: "todo", links: [], reply: "" });
    expect(cards()[0].answers).toBeUndefined();
    expect(now.change.asks(cards()[0])).toBe(1);
  });

  it("stay open when a change that they ask for is taken out", async () => {
    await commented(true);
    ask.mockResolvedValue({ type: "comments", comments: [{ ...READ[0], steps: [...READ[0].steps, ...READ[2].steps] }] });
    await press("See what the 3 open comments ask for");
    await press("Send, and show what they ask for");
    await press("Begin with it");
    fireEvent.click((await screen.findAllByRole("button", { name: /^Take out: New/ }))[0]);
    vi.mocked(api.runDataAnalysis).mockResolvedValueOnce(results.welch);
    fireEvent.click(await screen.findByLabelText("Yes"));
    await press("I agree, make the changes");
    expect(await screen.findByText(/^The comment is still open/)).toBeInTheDocument();
    expect(cards()[0]).toMatchObject({ state: "todo", reply: expect.stringMatching(/^New result/) });
  });

  it("are answered by hand without the assistant, and a comment that is left goes back to its place", async () => {
    await commented(false);
    expect(screen.getByText(/It is off\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Test the second hypothesis/ }));
    await press("Show what this comment would change");
    await press("Choose the changes");
    await press("Change nothing");
    expect(screen.getByRole("heading", { name: TITLE })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Test the second hypothesis/ })).toHaveAttribute("aria-current", "true");
    expect(cards()[0]).toMatchObject({ state: "todo", reply: "" });
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("a request", () => {
  const REQUEST = "Leave out everyone with an ease below 2, and add the differences by gender";
  const change = (patch: Partial<AiChangeReply> = {}): AiReply => ({ type: "change", leaveOut: [], bringBack: [], join: [], scales: [], steps: [], cannot: [], dropped: 0, note: "", ...patch });
  const wanted = change({ leaveOut: [{ column: "V3", answers: [], below: 2, above: null, quote: "below 2" }], steps: [step(0, "compare_groups", { outcome: "V2", group: "V1" })], cannot: ["the font of the tables"] });
  /** The data without the ten people that the request leaves out. */
  const fewer: DatasetSummary = { ...data, rows: 30, token: "t2", excluded: { total: 10, rows: [], answers: [{ column: "Ease", text: "2", count: 10, side: "below" }] } };
  /** The page with a result of the first hypothesis, and a request that was read. */
  async function asked(answer: AiReply | null) {
    await drawn([correlation]);
    await press("Approve, and run the analysis");
    vi.mocked(api.runDataAnalysis).mockClear();
    if (!answer) localStorage.setItem("thesis-studio-ai", JSON.stringify({ ...loadAiSettings(), on: false }));
    fireEvent.change(screen.getByRole("textbox", { name: "Ask about your results, ask for a change, or paste a comment of your supervisor" }), { target: { value: REQUEST } });
    await press("Continue. Nothing is sent before you agree.");
    if (!answer) return;
    ask.mockReset().mockResolvedValue(answer);
    vi.mocked(api.tryPreparation).mockResolvedValue(fewer);
    vi.mocked(api.prepareDataset).mockResolvedValue(fewer);
    vi.spyOn(api, "openRepeatDataset").mockResolvedValue({ ...data, token: "r1" });
    await press("Send, and show what will change");
  }

  it("sends no result and no answer of a participant, and nothing before Send", async () => {
    await drawn([correlation]);
    await press("Approve, and run the analysis");
    ask.mockReset().mockResolvedValue(change());
    act(() => now.change.begin(REQUEST));
    expect(ask).not.toHaveBeenCalled();
    await press("Send, and show what will change");
    const [, task] = ask.mock.calls[0] as [unknown, AiTask];
    expect(task).toMatchObject({ task: "change", request: REQUEST, hypotheses: [{ text: TEXTS[0], analyses: ["Relationship between columns: Satisfaction, Ease"] }, { analyses: [] }, { analyses: [] }] });
    expect(JSON.stringify(task)).not.toMatch(/ROW-MARKER|PRIVATE|secret/);
  });

  it("shows all that would change, and changes nothing before the approval", async () => {
    await asked(wanted);
    expect(await screen.findByText("10 people will be left out: Ease below 2")).toBeInTheDocument();
    expect(screen.getByText("From 40 people to 30. Your own file does not change.")).toBeInTheDocument();
    expect(screen.getByText("New hypothesis: There are differences in Satisfaction by Gender")).toBeInTheDocument();
    expect(screen.getByText("One analysis is calculated again")).toBeInTheDocument();
    expect(screen.getByText("the font of the tables")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I agree, make the changes" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Yes"));
    expect(screen.getByRole("button", { name: "I agree, make the changes" })).toBeEnabled();
    expect(api.prepareDataset).not.toHaveBeenCalled();
    expect(api.runDataAnalysis).not.toHaveBeenCalled();
    const before = now.outputs.items.length;
    await press("Change nothing");
    expect(now.outputs.items).toHaveLength(before);
    expect(now.outputs.chapter?.changes).toBeUndefined();
  });

  it("does it after a yes, tells the chapter, and goes back", async () => {
    await asked(wanted);
    fireEvent.click(await screen.findByLabelText("Yes"));
    fireEvent.change(screen.getByLabelText(/^The reason, as the chapter gives it/), { target: { value: "They do not know the job yet" } });
    const [, first] = now.outputs.items;
    vi.mocked(api.runDataAnalysis).mockResolvedValueOnce(results.welch);
    await press("I agree, make the changes");
    await screen.findByText("Done", { selector: "h2" });
    expect(ran()).toEqual(["correlation", "compare_groups"]);
    expect(vi.mocked(api.prepareDataset).mock.calls[0][1].excluded).toEqual([{ type: "range", column: "V3", below: 2 }]);
    const { hypotheses, changes } = now.outputs.chapter!;
    expect(hypotheses.map((h) => [h.text, h.results.length])).toEqual([[TEXTS[0], 1], [TEXTS[1], 0], [TEXTS[2], 0], ["There are differences in Satisfaction by Gender", 1]]);
    expect(changes).toMatchObject([{ request: REQUEST, why: "They do not know the job yet", seen: true, people: { before: 40, after: 30 }, out: [{ column: "Ease", text: "2", side: "below", count: 10 }], added: [hypotheses[3].id], again: [first.id] }]);
    // The record stands before the first new number, and the old number stays with its result.
    expect(now.outputs.items.map((i) => i.kind)).toEqual(["text", "analysis", "text", "analysis"]);
    expect(now.outputs.items[1]).toMatchObject({ id: first.id, earlier: [{ result: { analysis: "correlation" } }] });

    await press("See the results");
    expect(screen.getByText(/From 40 people to 30/)).toBeInTheDocument();
    expect(screen.getByText("Added after the results were seen")).toBeInTheDocument();
    // What a column means changes no number: writing it leaves the way back open, and it stays.
    const meanings = [{ column: "V2", text: "How well they like it", unit: "" }];
    vi.mocked(api.prepareDataset).mockResolvedValue(fewer);
    await act(async () => void (await now.session.prepareWith(() => ({ meanings }))));
    // Another decision closes it until that one is taken back.
    const back = () => screen.queryByRole("button", { name: "Go back to before this change" });
    expect(back()).toBeEnabled();
    await act(async () => void (await now.session.prepareWith(() => ({ missing: [{ column: "V2", value: 99 }] }))));
    expect(back()).toBeNull();
    await act(async () => void (await now.session.prepareWith(() => ({ missing: [] }))));
    vi.mocked(api.prepareDataset).mockResolvedValue(data);
    await press("Go back to before this change");
    await waitFor(() => expect(now.change.going).toBe(false));
    expect(now.session.preparation.meanings).toEqual(meanings);
    expect(now.outputs.chapter?.changes ?? []).toEqual([]);
    expect(now.outputs.chapter?.hypotheses).toHaveLength(3);
    expect(now.outputs.items[1]).toMatchObject({ id: first.id, result: { analysis: "correlation" } });
    expect(now.session.preparation.excluded ?? []).toEqual([]);
  });

  it("locks the questions that the models will ask, and gives each model its own back", async () => {
    await asked(null);
    vi.spyOn(api, "openRepeatDataset").mockResolvedValue({ ...data, token: "r1" });
    vi.mocked(api.runDataAnalysis).mockImplementation(async (r) => ({ ...results.correlation, analysis: r.analysis, rowsUsed: 30 + (r.structure?.constructs[0].items.length ?? 0) }));
    const trust = { key: "S1", name: "Trust", items: ["V2", "V3", "V4"], reversed: [], min: 1, max: 5, minAnswered: 1 };
    await act(async () => void (await now.session.prepareWith(() => ({ axes: [trust] }))));
    const add = async (id: string, name: string, items: string[]) => {
      const choices = { ...NO_CHOICES, kind: "sem" as const, constructs: [{ name, items, formative: false }] };
      const request = readChoices(data, choices).request!;
      const work = sessionOf(data, { type: "file", path: "/f.csv" }, choices, now.session.preparation, true, true);
      const result = await api.runDataAnalysis(request);
      act(() => now.outputs.addRepeated(id, result, { work, request: { ...request, token: "" }, followUp: null }, {}, null));
      act(() => now.outputs.changeChapter((ch) => ({ ...ch, before: [...ch.before, newLink(id)] })));
    };
    await add("renamed", "Belief", ["V2", "V3", "V4"]);
    await add("own", "Mine", ["V2", "V3"]);
    const askedNow = () => ["renamed", "own"].map((id) => now.outputs.items.flatMap((i) => (i.id === id && i.kind === "analysis" ? [i.made!.request.structure!.constructs[0].items] : []))[0]);
    act(() => now.change.byHand());
    act(() => now.change.add({ id: "a", type: "scale", key: "S1", turn: {}, remove: ["V4"] } as MapChange));
    act(() => now.change.add({ id: "b", type: "leave_out", column: "V3", answers: [], below: 2, above: null, unknown: [] }));
    await waitFor(() => expect(now.change.ready).toBe(true));
    await act(() => now.change.approve({ record: () => "record", title: "Change", locale: "en" }));
    expect(askedNow()).toEqual([["V2", "V3"], ["V2", "V3"]]);
    const lockedPlan = readPlan(now.outputs.plans.at(-1)!)!;
    const inPlan = lockedPlan.analyses.flatMap(({ request }) => (request.structure ? [[request.structure.constructs[0].name, request.structure.constructs[0].items]] : []));
    expect(inPlan).toEqual([["Belief", ["V2", "V3"]], ["Mine", ["V2", "V3"]]]);
    await act(() => now.change.goBack({ record: "back", title: "back" }));
    expect(now.session.preparation.axes[0].items).toEqual(["V2", "V3", "V4"]);
    expect(askedNow()).toEqual([["V2", "V3", "V4"], ["V2", "V3"]]);
  });

  const moved = data.columns.map((c, i) => ({ ...data.columns[(i + 1) % data.columns.length], key: c.key }));
  it.each([
    ["new rows", { rows: 41 }],
    ["its columns in another order", { columns: moved }],
  ])("does nothing and says so when the file on the disk has %s by then", async (_, newer) => {
    await asked(wanted);
    fireEvent.click(await screen.findByLabelText("Yes"));
    vi.mocked(api.openRepeatDataset).mockResolvedValue({ ...data, ...newer, sha256: "newer", contents: "newer", token: "r1" });
    const { items, chapter, plans } = now.outputs;
    const { preparation } = now.session;
    await press("I agree, make the changes");
    expect(await screen.findByRole("alert")).toHaveTextContent("The data file was saved again after the app read it");
    expect(api.prepareDataset).not.toHaveBeenCalled();
    expect(api.runDataAnalysis).not.toHaveBeenCalled();
    expect([now.outputs.items, now.outputs.chapter, now.outputs.plans, now.session.preparation]).toEqual([items, chapter, plans, preparation]);
    // The list is still there, and works as soon as the file is the one that is open.
    vi.mocked(api.openRepeatDataset).mockResolvedValue({ ...data, token: "r1" });
    vi.mocked(api.runDataAnalysis).mockResolvedValueOnce(results.welch);
    await press("I agree, make the changes");
    await screen.findByText("Done", { selector: "h2" });
    expect(ran()).toEqual(["correlation", "compare_groups"]);
  });

  const newerFile = { ...data, sha256: "newer", contents: "newer", token: "r1" };
  /** Holds the reading of the file until it is let go. */
  const held = () => {
    let letGo = (_: DatasetSummary) => {};
    vi.mocked(api.openRepeatDataset).mockImplementation(() => new Promise((r) => (letGo = r)));
    return async (d: DatasetSummary) => act(async () => letGo(d));
  };
  /** The change is made. `same`: the first result gets the same numbers, so that the way back has to calculate it. */
  async function changed(same: boolean) {
    await asked(wanted);
    fireEvent.click(await screen.findByLabelText("Yes"));
    vi.mocked(api.runDataAnalysis).mockResolvedValueOnce(same ? results.correlation : { ...results.correlation, rowsUsed: 30 }).mockResolvedValueOnce(results.welch);
    await press("I agree, make the changes");
    await screen.findByText("Done", { selector: "h2" });
    vi.mocked(api.runDataAnalysis).mockClear();
    vi.mocked(api.prepareDataset).mockClear().mockResolvedValue(data);
  }
  const stands = () => [now.outputs.items, now.outputs.chapter, now.outputs.plans, now.session.preparation];
  const back = () => now.change.goBack({ record: "back", title: "back" });

  it("goes back as a whole or not at all, when it has to calculate and the file is newer or gone", async () => {
    await changed(true);
    const before = stands();
    vi.mocked(api.openRepeatDataset).mockResolvedValue(newerFile);
    await act(back);
    expect(String(now.change.error)).toContain("|back_needs_file|");
    expect(stands()).toEqual(before);
    vi.mocked(api.openRepeatDataset).mockRejectedValue("data_error|file_missing|");
    await act(back);
    expect(String(now.change.error)).toContain("|file_missing|");
    expect(stands()).toEqual(before);
    expect([api.runDataAnalysis, api.prepareDataset].map((f) => vi.mocked(f).mock.calls.length)).toEqual([0, 0]);
    expect(now.change.canGoBack).toBe(true);
  });

  it("needs no file for the way back of results that have their numbers from then", async () => {
    await changed(false);
    vi.mocked(api.openRepeatDataset).mockClear().mockRejectedValue("data_error|file_missing|");
    await act(back);
    expect(now.change.error).toBeNull();
    expect(api.openRepeatDataset).not.toHaveBeenCalled();
    expect(now.session.preparation.excluded ?? []).toEqual([]);
    expect(now.outputs.items[1]).toMatchObject({ result: results.correlation });
  });

  it("does not go back over a newer file that a result was calculated from since, while the older one is open", async () => {
    await changed(true);
    const item = now.outputs.items[1] as Step;
    const names = moved.map((c) => c.name);
    act(() => now.outputs.addRepeated(item.id, item.result, { ...item.made, work: { ...item.made.work, sha256: "newer", contents: "newer", columns: names } }, {}, null));
    vi.mocked(api.openRepeatDataset).mockResolvedValue({ ...newerFile, columns: moved });
    const before = stands();
    await act(back);
    expect(String(now.change.error)).toContain("|back_needs_file|");
    expect(stands()).toEqual(before);
    expect(api.runDataAnalysis).not.toHaveBeenCalled();
  });

  it("does not go back when one of several results was calculated from another file since", async () => {
    await changed(true);
    const item = now.outputs.items[1] as Step;
    act(() => now.outputs.addRepeated("other", item.result, { ...item.made, work: { ...item.made.work, sha256: "newer", contents: "newer" } }, {}, null));
    act(() => now.outputs.changeChapter((ch) => ({ ...ch, changes: ch.changes!.map((c) => ({ ...c, again: [...c.again, "other"] })) })));
    vi.mocked(api.openRepeatDataset).mockResolvedValue({ ...data, token: "r1" });
    const before = stands();
    await act(back);
    expect(String(now.change.error)).toContain("|result_of_another_file|");
    expect(stands()).toEqual(before);
  });

  it("does not lose a decision that is still being made when the file has been read, and does not stop for an analysis", async () => {
    await asked(wanted);
    fireEvent.click(await screen.findByLabelText("Yes"));
    let letGo = held();
    let decided = (_: DatasetSummary) => {};
    vi.mocked(api.prepareDataset).mockImplementationOnce(() => new Promise((r) => (decided = r)));
    await press("I agree, make the changes");
    const missing = [{ column: "V2", value: 99 }];
    let work: Promise<unknown> | undefined;
    act(() => void (work = now.session.prepareWith(() => ({ missing }))));
    await letGo({ ...data, token: "r1" });
    await act(async () => {
      decided(data);
      await work;
    });
    expect(String(now.change.error)).toContain("|decided_meanwhile|");
    expect([now.session.preparation.missing, now.outputs.chapter?.changes]).toEqual([missing, undefined]);
    // An analysis on another page decides nothing.
    await waitFor(() => expect(now.change.ready).toBe(true));
    letGo = held();
    vi.mocked(api.runDataAnalysis).mockResolvedValueOnce(results.correlation).mockResolvedValueOnce(results.welch);
    await press("I agree, make the changes");
    act(() => now.session.setBusy("run"));
    await letGo({ ...data, token: "r1" });
    act(() => now.session.setBusy(null));
    await screen.findByText("Done", { selector: "h2" });
    expect(now.session.preparation).toMatchObject({ missing, excluded: [{ column: "V3" }] });
  });

  it("closes the way back when the columns that it speaks of stand somewhere else by now", () => {
    const names = data.columns.map((c) => c.name);
    const turned: DatasetSummary = { ...data, sha256: "newer", contents: "newer", columns: moved };
    const excluded = [{ type: "range" as const, column: "V3", below: 2 }];
    const out = { ...NO_PREPARATION, excluded };
    const axis = { key: "S1", name: "Trust", items: ["V2", "V3"], reversed: [], min: 1, max: 5, minAnswered: 1 };
    const then = { sha256: data.sha256, contents: data.contents, columns: names };
    // People come back: what is prepared today names no column, but the way back does.
    const brought = { before: out, after: NO_PREPARATION };
    expect([data, turned].map((d) => holdsIn(d, brought, then))).toEqual([true, false]);
    // New answers in the same columns move nothing.
    expect(holdsIn({ ...data, sha256: "newer", contents: "newer" }, brought, then)).toBe(true);
    // Without the plan of the change, only columns that the preparation of today names as well are known to stand where they stood.
    expect(holdsIn(data, brought, null)).toBe(false);
    expect(holdsIn(data, { before: NO_PREPARATION, after: out }, null)).toBe(true);
    expect(holdsIn(data, { before: { ...out, axes: [axis] }, after: { ...out, axes: [{ ...axis, items: ["V2", "V4"] }] } }, null)).toBe(true);
    expect(holdsIn(turned, { before: { ...NO_PREPARATION, axes: [axis] }, after: NO_PREPARATION }, then)).toBe(false);
    // Nobody compares the groups that chance formed with those of today, so they prove nothing.
    const design = { rows: "apart" as const, unit: null, chance: { decided: true, groups: ["V3"] } };
    expect(holdsIn(turned, { before: { ...out, design }, after: { ...NO_PREPARATION, design } }, null)).toBe(false);
    // Rows are people of one version of the file.
    const rows = { before: { ...NO_PREPARATION, excluded: [{ type: "rows" as const, rows: [4] }] }, after: NO_PREPARATION };
    expect([data, { ...data, sha256: "newer", contents: "newer" }].map((d) => holdsIn(d, rows, then))).toEqual([true, false]);
  });

  it("does not leave people out by another column on the way back over a newer file", async () => {
    await asked(null);
    vi.mocked(api.prepareDataset).mockResolvedValue(fewer);
    vi.spyOn(api, "openRepeatDataset").mockResolvedValue({ ...data, token: "r1" });
    await act(async () => void (await now.session.prepareWith(() => ({ excluded: [{ type: "range", column: "V3", below: 2 }] }))));
    act(() => now.outputs.changeChapter((ch) => ({ ...ch, changes: [{ id: "c", at: "2026-01-01T00:00:00.000Z", data: now.outputs.shelf.open, request: "", why: "", seen: true, people: { before: 30, after: 40 }, out: [], back: ["Ease"], scales: [], joined: [], added: [], replaced: [], described: [], again: [], before: now.session.preparation, after: { ...now.session.preparation, excluded: [] } }] })));
    await act(async () => void (await now.session.prepareWith(() => ({ excluded: [] }))));
    // Nothing says which columns the file had then.
    expect(now.change.canGoBack).toBe(false);
    vi.mocked(api.prepareDataset).mockClear();
    await act(back);
    expect(api.prepareDataset).not.toHaveBeenCalled();
    expect(now.outputs.chapter!.changes).toHaveLength(1);
    // The plan of the change does.
    const work = sessionOf(data, { type: "file", path: "/f.csv" }, NO_CHOICES, now.session.preparation, true, true);
    await act(async () => void (await now.outputs.lockPlan({ id: "c", from: "change", by: null, request: "", hypotheses: [], analyses: [], work }, () => "record", "Change")));
    expect(now.change.canGoBack).toBe(true);
  });

  it("leaves the way back open right after a change that calculates nothing, so that it has no plan", async () => {
    await asked(null);
    act(() => now.outputs.changeChapter((ch) => ({ ...ch, before: [], hypotheses: ch.hypotheses.map((h) => ({ ...h, results: [] })) })));
    vi.mocked(api.prepareDataset).mockResolvedValue(fewer);
    await act(async () => void (await now.session.prepareWith(() => ({ excluded: [{ type: "range", column: "V3", below: 2 }] }))));
    vi.mocked(api.prepareDataset).mockResolvedValue(data);
    act(() => now.change.byHand());
    act(() => now.change.add({ id: "b", type: "bring_back", column: "V3" } as MapChange));
    await waitFor(() => expect(now.change.ready).toBe(true));
    const plans = now.outputs.plans.length;
    await act(() => now.change.approve({ record: () => "record", title: "Change", locale: "en" }));
    expect(now.session.preparation.excluded ?? []).toEqual([]);
    expect(now.outputs.plans).toHaveLength(plans);
    expect(now.change.canGoBack).toBe(true);
    await act(back);
    expect(now.session.preparation.excluded).toEqual([{ type: "range", column: "V3", below: 2 }]);
  });

  it("keeps the columns of a change in its plan, for the way back after a restart", async () => {
    await changed(true);
    const [latest] = now.outputs.chapter!.changes!;
    expect(readPlan(now.outputs.plans.find((p) => p.id === latest.id)!)!.columns).toEqual(data.columns.map((c) => c.name));
  });

  it("does not lose a decision that is made while the file is read", async () => {
    await asked(wanted);
    fireEvent.click(await screen.findByLabelText("Yes"));
    const letGo = held();
    const missing = [{ column: "V2", value: 99 }];
    await press("I agree, make the changes");
    await act(async () => void (await now.session.prepareWith(() => ({ missing }))));
    await letGo({ ...data, token: "r1" });
    expect(await screen.findByRole("alert")).toHaveTextContent("was decided while the app was reading the file");
    expect(now.session.preparation.missing).toEqual(missing);
    expect(now.session.preparation.excluded ?? []).toEqual([]);
    expect(now.change.draft?.state).toBe("open");
    expect(now.outputs.chapter?.changes).toBeUndefined();
  });

  it.each([
    ["approve", "newer", newerFile],
    ["approve", "same", { ...data, token: "r1" }],
    ["back", "newer", newerFile],
    ["back", "same", { ...data, token: "r1" }],
  ])("does nothing and says nothing when the study is left while the file is read (%s, %s)", async (way, _, file) => {
    if (way === "back") await changed(true);
    else {
      await asked(wanted);
      fireEvent.click(await screen.findByLabelText("Yes"));
    }
    const letGo = held();
    const before = stands();
    let work: Promise<void> | undefined;
    act(() => void (work = way === "back" ? back() : now.change.approve({ record: () => "record", title: "Change", locale: "en" })));
    act(() => now.change.clear());
    await letGo(file);
    await act(async () => void (await work));
    expect(now.change.error).toBeNull();
    expect(now.change.draft).toBeNull();
    expect(stands()).toEqual(before);
  });

  it("makes the rest of a change when the file cannot be read, and says so at the results that need it", async () => {
    await asked(wanted);
    fireEvent.click(await screen.findByLabelText("Yes"));
    vi.mocked(api.openRepeatDataset).mockRejectedValue("data_error|file_missing|");
    vi.mocked(api.runDataAnalysis).mockResolvedValueOnce(results.welch);
    await press("I agree, make the changes");
    await screen.findByRole("alert");
    expect(ran()).toEqual(["compare_groups"]);
    expect(String(now.change.error)).toContain("|file_missing|");
    expect(now.outputs.chapter?.changes).toHaveLength(1);
  });

  it("leaves the way back open when the person says whether chance formed the groups, and keeps the answer", async () => {
    await asked(wanted);
    const rows = { rows: "apart", unit: null } as const;
    await act(async () => void (await now.session.prepareWith(() => ({ design: rows }))));
    fireEvent.click(await screen.findByLabelText("Yes"));
    vi.mocked(api.runDataAnalysis).mockResolvedValueOnce(results.welch);
    await press("I agree, make the changes");
    await screen.findByText("Done", { selector: "h2" });
    await press("See the results");
    const back = () => screen.queryByRole("button", { name: "Go back to before this change" });
    const design = { ...rows, chance: { decided: true, groups: ["V1"] } };
    vi.mocked(api.prepareDataset).mockResolvedValue(fewer);
    await act(async () => void (await now.session.prepareWith(() => ({ design }))));
    expect(back()).toBeEnabled();
    // How the rows go together is another matter.
    await act(async () => void (await now.session.prepareWith(() => ({ design: { ...design, rows: "places", unit: "V1" } }))));
    expect(back()).toBeNull();
    await act(async () => void (await now.session.prepareWith(() => ({ design }))));
    vi.mocked(api.prepareDataset).mockResolvedValue(data);
    await press("Go back to before this change");
    await waitFor(() => expect(now.change.going).toBe(false));
    expect(now.session.preparation.excluded ?? []).toEqual([]);
    expect(now.session.preparation.design).toEqual(design);
  });

  it("changes nothing when the plan of the change cannot be locked, and does it all the second time", async () => {
    await asked(wanted);
    fireEvent.click(await screen.findByLabelText("Yes"));
    vi.mocked(api.prepareDataset).mockResolvedValueOnce(fewer).mockResolvedValueOnce(data);
    vi.mocked(crypto.subtle.digest).mockRejectedValueOnce(new Error("no digest"));
    const before = now.outputs.items;
    await press("I agree, make the changes");
    await waitFor(() => expect(now.change.draft?.state).toBe("open"));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect([ran(), now.outputs.items, now.outputs.plans.length]).toEqual([[], before, 1]);
    expect([now.session.preparation.excluded ?? [], now.session.data?.rows]).toEqual([[], 40]);
    // Data that cannot be prepared are said in the same place.
    vi.mocked(api.prepareDataset).mockRejectedValueOnce({ kind: "failed", message: "x" });
    await press("I agree, make the changes");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    vi.mocked(api.runDataAnalysis).mockResolvedValueOnce(results.welch);
    await press("I agree, make the changes");
    await screen.findByText("Done", { selector: "h2" });
    expect([ran(), now.outputs.plans.length]).toEqual([["correlation", "compare_groups"], 2]);
  });

  it("keeps the earlier numbers of an analysis that fails, and says so", async () => {
    await asked(change({ leaveOut: [{ column: "V3", answers: [], below: 2, above: null, quote: "" }] }));
    await screen.findByText("One analysis is calculated again");
    vi.mocked(api.runDataAnalysis).mockRejectedValueOnce("Validation|r_missing");
    await press("I agree, make the changes");
    expect(await screen.findByText(/so the earlier numbers stay/)).toBeInTheDocument();
    expect(now.outputs.items[1]).toMatchObject({ kind: "analysis", result: { analysis: "correlation" } });
  });

  it("stops when another thesis is opened, and writes nothing into it", async () => {
    await asked(wanted);
    fireEvent.click(await screen.findByLabelText("Yes"));
    let finish = (_: DataAnalysisResult) => {};
    vi.mocked(api.runDataAnalysis).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await press("I agree, make the changes");
    await waitFor(() => expect(ran()).toEqual(["correlation"]));
    const was = now.outputs.items;
    act(() => now.change.clear());
    await act(async () => finish(results.welch));
    expect(ran()).toEqual(["correlation"]);
    expect(now.outputs.items).toEqual(was);
    expect(now.change.draft).toBeNull();
  });

  it("puts groups together by hand, under a name that follows the ticks until one is typed", async () => {
    const degree = column("V1", "Degree", { kind: "text", strayText: [], strayCells: 0, categorical: true, answers: ["Bachelor", "Doctorate", "Master"].map((text, i) => ({ value: i + 1, text, count: 20 - i })) });
    const file = { ...data, columns: [degree, ...data.columns.slice(1)] };
    for (const read of ["openPreviewedDataset", "openDataset", "prepareDataset", "tryPreparation"] as const) vi.spyOn(api, read).mockResolvedValue(file);
    await asked(null);
    await press("Choose the changes");
    await press("Put groups together");
    const agree = () => screen.getByRole("button", { name: "I agree, make the changes" });
    fireEvent.click(screen.getByLabelText(/^Doctorate/));
    expect(screen.getByLabelText("The name of the group")).toHaveValue("Doctorate");
    vi.mocked(api.tryPreparation).mockResolvedValue({ ...file, columns: [{ ...degree, answers: [{ value: 1, text: "Bachelor", count: 20 }, { value: 2, text: "Higher degree", count: 37 }] }, ...file.columns.slice(1)] });
    fireEvent.click(screen.getByLabelText(/^Master/));
    const name = screen.getByLabelText("The name of the group");
    expect(name).toHaveValue("Doctorate and Master");
    fireEvent.change(name, { target: { value: "Bachelor" } });
    expect(screen.getByText(/The column has this answer already/)).toBeInTheDocument();
    expect(agree()).toBeDisabled();
    await act(async () => void fireEvent.change(name, { target: { value: "Higher degree" } }));
    expect(await screen.findByText("In “Degree”, “Doctorate”, “Master” become one group: “Higher degree”")).toBeInTheDocument();
    expect(screen.getByText("37 people will be in it. Your own file does not change.")).toBeInTheDocument();
    await waitFor(() => expect(agree()).toBeEnabled());
    expect(vi.mocked(api.tryPreparation).mock.lastCall![1].mends).toEqual([{ type: "same", column: "V1", texts: ["Doctorate", "Master"], to: "Higher degree", grouped: true }]);
  });

  it("chooses in the columns of the file again when the request is written anew", async () => {
    const degree = column("V1", "Degree", { kind: "text", strayText: [], strayCells: 0, categorical: true, answers: ["Bachelor", "Doctorate", "Master"].map((text, i) => ({ value: i + 1, text, count: 20 - i })) });
    const file = { ...data, columns: [degree, ...data.columns.slice(1)] };
    const together = { ...file, columns: [{ ...degree, answers: [{ value: 1, text: "Bachelor", count: 20 }, { value: 2, text: "Higher degree", count: 37 }] }, ...file.columns.slice(1)] };
    for (const read of ["openPreviewedDataset", "openDataset", "prepareDataset"] as const) vi.spyOn(api, read).mockResolvedValue(file);
    await asked(change({ join: [{ column: "V1", answers: ["Doctorate", "Master"], name: "Higher degree" }] }));
    vi.mocked(api.tryPreparation).mockResolvedValue(together);
    await waitFor(() => expect(now.change.effect).not.toBeNull());
    await press("Edit the request");
    expect(now.change.effect).toBeNull();
  });

  it("works without the assistant, from lists", async () => {
    await asked(null);
    await press("Choose the changes");
    await press("Leave people out");
    expect(screen.getByRole("button", { name: "I agree, make the changes" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Column"), { target: { value: "V1" } });
    vi.mocked(api.tryPreparation).mockResolvedValue({ ...fewer, excluded: { total: 10, rows: [], answers: [{ column: "Gender", text: "f", count: 10 }] } });
    await act(async () => void fireEvent.click(screen.getByLabelText(/^f/)));
    expect(await screen.findByText("10 people will be left out: Gender = f")).toBeInTheDocument();
    expect(ask).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "I agree, make the changes" })).toBeEnabled());
  });
});

describe("the methods that the plan names", () => {
  const pair = ["There is a relationship between ease and satisfaction", "There is a relationship between support and satisfaction"];
  beforeEach(() => {
    const methods = ["Cronbach's alpha checks each axis.", "Skewness and kurtosis show the shape of the answers.", "Pearson correlations test the hypotheses.", "One-way ANOVA compares the regions."];
    vi.spyOn(api, "readPlan").mockResolvedValue({ ...plan, lines: [line("Research hypotheses", 1), ...pair.map((t) => line(`${t}.`)), line("Statistical analysis", 1), ...methods.map((m) => line(m))] });
  });
  const list = () => screen.getByRole("region", { name: "What your plan says it will use" });

  it("stand beside those of the map: there, to be added, or for the person to add", async () => {
    await begin(null);
    await press("Draw the map");
    expect(now.map.map!.named.map((m) => m.id)).toEqual(["alpha", "shape", "pearson", "anova"]);
    expect(within(list()).getByText(/^On the map: .*Pearson's correlation\.$/)).toBeInTheDocument();
    expect(within(list()).getByText(/No hypothesis on the map is tested with it/)).toBeInTheDocument();
    expect(within(list()).getByText("One-way ANOVA compares the regions.")).toBeInTheDocument();
    const box = within(list()).getByRole("checkbox", { name: "The check of a normal distribution: It is added before the hypotheses" });
    expect(box).toBeChecked();
    expect(now.map.before.map((d) => d.kind)).toContain("shape");
    fireEvent.click(box);
    expect(now.map.before.map((d) => d.kind)).not.toContain("shape");
    // It stays off when the map is drawn again.
    await act(async () => void (await now.map.redraw({} as never)));
    expect(within(list()).getByRole("checkbox")).not.toBeChecked();
  });

  it("go with the map into the chapter", async () => {
    await begin(null);
    await press("Draw the map");
    alone();
    // Without the descriptions, only the tests are compared.
    expect(within(list()).queryByRole("checkbox")).toBeNull();
    await press("Approve, and run 2 analyses");
    expect(now.outputs.chapter!.named!.map((m) => [m.id, m.off])).toEqual([["alpha", false], ["shape", false], ["pearson", false], ["anova", false]]);
  });

  it("are not spoken of where the plan names none", async () => {
    vi.spyOn(api, "readPlan").mockResolvedValue({ ...plan, lines: [line("Research hypotheses", 1), ...pair.map((t) => line(`${t}.`))] });
    await begin(null);
    await press("Draw the map");
    expect(screen.queryByRole("region", { name: "What your plan says it will use" })).toBeNull();
  });
});

describe("the ready example", () => {
  const offer = "See it with a ready example";
  it("fills the three cards at one press, and says that it is one until the person begins the own thesis", async () => {
    localStorage.setItem("thesis-studio-ai", JSON.stringify({ ...loadAiSettings(), on: false }));
    const sampled = vi.spyOn(api, "openSampleDataset").mockResolvedValue(data);
    render(<Page />);
    await press(offer);
    expect(sampled).toHaveBeenCalledWith("en", expect.objectContaining({ answerOrder: 2 }));
    expect(screen.getByRole("button", { name: "Research plan: Example plan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Questionnaire: Example questionnaire" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: offer })).toBeNull();
    await press("Draw the map");
    expect(now.map.map!.rows).toHaveLength(5);
    expect(screen.getByText(/This is an example with made-up answers/)).toBeInTheDocument();
    await press("Start with my own thesis");
    expect(on.own).toHaveBeenCalledOnce();
  });

  it("is not offered beside work of the person", async () => {
    await begin(null);
    expect(screen.queryByRole("button", { name: offer })).toBeNull();
    expect(screen.queryByText(/This is an example/)).toBeNull();
  });
});

describe("what an answer rests on", () => {
  const offer = /^What does this answer rest on\?/;
  const panel = () => screen.getByRole("region", { name: /^Results chapter/ });
  const second = () => within(screen.getByRole("list", { name: "Your hypotheses and their results" })).getByRole("button", { name: new RegExp(`^${TEXTS[1]}`) });
  /** The app keeps what is open while the person is on another page. */
  const Kept = ({ there }: { there: boolean }) => {
    const [tray, setTray] = useState<TrayAt>({ open: false, at: null });
    const outputs = useOutputs();
    const session = useDataAnalysis({ onResult: outputs.add, onDraft: outputs.setDraft });
    const map = useThesisMap(session, outputs);
    const plan = usePlan(session, outputs);
    const change = useMapChange(session, outputs, (items) => items);
    now = { session, outputs, map, plan, change, comments: () => {} };
    if (!there) return null;
    return <ThesisMapView map={map} change={change} session={session} outputs={outputs} tray={tray} onTray={setTray} onShowResult={on.table} onCode={on.code} onChapter={on.chapter} onData={on.data} onCheck={on.check} onSettings={on.settings} onAsk={() => {}} onQuestion={on.question} onAnswer={() => {}} onComments={() => {}} answers={0} onAnswers={on.answers} empty={false} onOwn={on.own} />;
  };
  /** The results of two hypotheses, on a page that can be left and opened again. */
  const finished = async () => {
    localStorage.setItem("thesis-studio-ai", JSON.stringify({ ...loadAiSettings(), on: true }));
    ask.mockResolvedValue(reply([correlation, groups]));
    const page = render(<Kept there />);
    await act(async () => {});
    await act(() => now.map.readPlan("/plan.docx"));
    await act(async () => void (await now.session.openAt("/f.csv")));
    await press("Send and draw the map");
    await screen.findByRole("table", { name: "Thesis map" });
    alone();
    fireEvent.click(screen.getByLabelText("Yes"));
    await press("Approve, and run 2 analyses");
    await screen.findByText(/Hypotheses with a result: 2 of 3/);
    return {
      again: () => {
        page.rerender(<Kept there={false} />);
        page.rerender(<Kept there />);
      },
    };
  };

  it("is closed until it is pressed, and opening it changes and calculates nothing", async () => {
    await finished();
    const button = within(panel()).getByRole("button", { name: offer });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("No remark here does not mean that the result is right.")).toBeNull();
    const before = panel().textContent;
    const chapter = now.outputs.chapter;
    vi.mocked(api.runDataAnalysis).mockClear();
    vi.mocked(api.saveOutputsDraft).mockClear();
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(within(panel()).getByText("No remark here does not mean that the result is right.")).toBeInTheDocument();
    expect(within(panel()).getByText(`“${TEXTS[0]}”`)).toBeInTheDocument();
    fireEvent.click(second());
    expect(within(panel()).getByText(`“${TEXTS[1]}”`)).toBeInTheDocument();
    expect(api.runDataAnalysis).not.toHaveBeenCalled();
    for (const [draft] of vi.mocked(api.saveOutputsDraft).mock.calls) expect((draft as { chapter: unknown }).chapter).toEqual(chapter);
    expect(now.outputs.chapter).toBe(chapter);
    fireEvent.click(second());
    fireEvent.click(within(panel()).getByRole("button", { name: offer }));
    fireEvent.click(within(screen.getByRole("list", { name: "Your hypotheses and their results" })).getAllByRole("button")[0]);
    expect(panel().textContent).toBe(before);
  });

  it("shows the analysis that the words ask for, to be approved, and runs nothing", async () => {
    await finished();
    act(() => now.outputs.changeChapter((c) => ({ ...c, hypotheses: c.hypotheses.map((h, i) => (i === 0 ? { ...h, results: c.hypotheses[1].results } : h)) })));
    fireEvent.click(within(panel()).getByRole("button", { name: offer }));
    vi.mocked(api.runDataAnalysis).mockClear();
    await press("See the analysis that it asks for");
    expect(await screen.findByRole("button", { name: "I agree, make the changes" })).toBeInTheDocument();
    expect(api.runDataAnalysis).not.toHaveBeenCalled();
  });

  it("brings the person back to the same hypothesis when it was left open, and not when it was closed", async () => {
    const page = await finished();
    fireEvent.click(second());
    fireEvent.click(within(panel()).getByRole("button", { name: offer }));
    page.again();
    expect(second()).toHaveAttribute("aria-pressed", "true");
    expect(second()).toHaveFocus();
    expect(within(panel()).getByRole("button", { name: offer })).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(within(panel()).getByRole("button", { name: offer }));
    page.again();
    expect(second()).toHaveAttribute("aria-pressed", "false");
    expect(document.body).toHaveFocus();
  });

  it("speaks Arabic", async () => {
    await finished();
    cleanup();
    const chapter = { ...now.outputs.chapter!, hypotheses: now.outputs.chapter!.hypotheses };
    const entry = entriesOf(chapter, now.outputs.items, "ar")[0];
    render(
      <I18nProvider initialLocale="ar">
        <QuestionTray entry={entry} chapter={chapter} items={now.outputs.items} data={data} reason="" busy={false} open onOpen={() => {}} onShowResult={on.table} onCode={on.code} onChapter={on.chapter} onRun={() => {}} />
      </I18nProvider>,
    );
    expect(screen.getByRole("button", { name: /^على ماذا تقوم هذه الإجابة؟/ })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "ما يحتاج إلى نظر" })).toHaveTextContent("عدم وجود ملاحظة هنا لا يعني أن النتيجة صحيحة.");
    expect(screen.getByText("لم يذكر أحد كيف جُمعت هذه الإجابات.", { exact: false })).toBeInTheDocument();
  });
});
