import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { I18nProvider } from "../i18n";
import { sayProposer } from "../i18n/planRecord";
import { studyTemplateText } from "../i18n/studyTemplate";
import type { DataAnalysisRequest, DataAnalysisResult } from "../types/dataAnalysis";
import { assistantText } from "../i18n/assistant";
import { PairsTemplate } from "./PairsTemplate";
import { PlanCard } from "./PlanPanel";
import { readPlan, standingOf } from "./planRecord";
import { workFor, type PlanRest } from "./planRest";
import { pairMeasures, pairsPlan, startAnswers } from "./studyTemplate";
import { pairs, people } from "./testData/pairs";
import sample from "./testData/sampleResults.json";
import { useDataAnalysis } from "./useDataAnalysis";
import { useOutputs } from "./useOutputs";
import { usePlan, wordsOpen } from "./usePlan";

/** Real results of the app's own sample questionnaire, which holds invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
let kept: Record<string, unknown> | null = null;
/** The analysis with this number, counted from 1 over all starts, gets no answer from R before the app is closed. */
let hangs = 0;
const ran = () => vi.mocked(api.runDataAnalysis).mock.calls.map(([r]) => r.analysis);

function useApp() {
  const outputs = useOutputs();
  const session = useDataAnalysis({ onResult: outputs.add, onDraft: outputs.setDraft, onShelf: outputs.changeShelf });
  return { outputs, session, plan: usePlan(session, outputs) };
}
type App = { current: ReturnType<typeof useApp> };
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
/** The ready plan for climate and trust, not approved yet. */
async function offered(locale: "ar" | "en" = "en"): Promise<App> {
  const a = await start();
  await act(async () => void (await a.current.session.openAt("/branches.csv")));
  const plan = pairsPlan(pairs, { ...startAnswers(pairMeasures(pairs)), about: "same" }, locale)!;
  act(() => a.current.plan.offer("pairs", plan, "Read it first"));
  return a;
}
const NOTE = { record: (fingerprint: string) => `THE PLAN ${fingerprint}`, title: "Plan" };
const card = (a: App, locale: "ar" | "en" = "en") => (
  <I18nProvider initialLocale={locale}>
    <PlanCard session={a.current.plan} data={pairs} items={a.current.outputs.items} busy={false} onOpen={() => {}} onOther={() => {}} onShowResult={() => {}} />
  </I18nProvider>
);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  kept = null;
  hangs = 0;
  vi.spyOn(crypto.subtle, "digest").mockImplementation(async () => new ArrayBuffer(32));
  vi.spyOn(api, "runDataAnalysis")
    .mockReset()
    .mockImplementation(async (r: DataAnalysisRequest) => {
      const result = { ...(results[r.analysis] ?? { ...results.correlation, analysis: r.analysis, tables: [] }), fileName: pairs.fileName, sheet: null, fileSha256: pairs.sha256, rowsTotal: pairs.rows, ranAt: new Date().toISOString() } as DataAnalysisResult;
      return vi.mocked(api.runDataAnalysis).mock.calls.length === hangs ? new Promise(() => {}) : result;
    });
  vi.spyOn(api, "loadAnalysisSession").mockResolvedValue(null);
  vi.spyOn(api, "saveAnalysisSession").mockResolvedValue(undefined);
  vi.spyOn(api, "loadOutputsDraft").mockImplementation(async () => kept);
  vi.spyOn(api, "saveOutputsDraft").mockImplementation(async (draft) => void (kept = JSON.parse(JSON.stringify(draft))));
  vi.spyOn(api, "previewDataset").mockImplementation(async () => ({ ...pairs, noticed: { top: [], namesRow: null, startsWithPerson: false, withComma: null, below: [], underOneQuestion: 0 } }));
  vi.spyOn(api, "openPreviewedDataset").mockImplementation(async () => pairs);
  vi.spyOn(api, "openDataset").mockImplementation(async () => pairs);
  vi.spyOn(api, "stopAnalysis").mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a ready plan", () => {
  it("runs nothing before it is approved, and is locked with where it came from", async () => {
    const a = await offered();
    await settle();
    expect(ran()).toEqual([]);
    expect(a.current.outputs.plans).toEqual([]);
    expect(a.current.outputs.chapter).toBeNull();
    act(() => a.current.plan.reword(1, "  Do the two of a branch see its climate alike?  "));
    // Someone's own hypothesis gets a decision, like every other.
    act(() => a.current.plan.reword(3, "Managers report more trust than deputies"));
    act(() => void a.current.plan.approve({ ...NOTE, inChapter: true }));
    await settle();
    const [record] = a.current.outputs.plans;
    const plan = readPlan(record)!;
    expect(plan).toMatchObject({ from: "hypotheses", by: null, template: "pairs", seen: 0 });
    expect(plan.hypotheses.map((h) => [h.text, h.kind])).toEqual([
      ["How closely do “manager” and “deputy” agree about “climate”?", "question"],
      ["Do the two of a branch see its climate alike?", "question"],
      ["How closely do “manager” and “deputy” agree about “trust”?", "question"],
      ["Managers report more trust than deputies", "research"],
      ["What goes together, for each person and between “manager” and “deputy”?", "question"],
    ]);
    expect(plan.analyses.map((x) => [x.request.analysis, x.hypotheses.join()])).toEqual([["descriptives", ""], ["item_table", ""], ["reliability", ""], ["reliability", ""], ["reliability", ""], ["reliability", ""], ["raters", "0"], ["repeated", "1"], ["raters", "2"], ["repeated", "3"], ["correlation", "4"]]);
    expect(sayProposer(plan, "en")).toContain("come from a ready plan of the app");
    expect(sayProposer(plan, "ar")).toContain("من خطة جاهزة في البرنامج");
    // What describes the study stands before the questions, and each result at its question.
    const { chapter, items } = a.current.outputs;
    const kinds = (ids: string[]) => ids.map((id) => items.find((i) => i.id === id)).map((i) => (i?.kind === "analysis" ? i.made!.request.analysis : null));
    expect(kinds(chapter!.before.map((l) => l.itemId))).toEqual(["descriptives", "item_table", "reliability", "reliability", "reliability", "reliability"]);
    expect(chapter!.hypotheses.map((h) => kinds(h.results.map((l) => l.itemId)))).toEqual([["raters"], ["repeated"], ["raters"], ["repeated"], ["correlation"]]);
    const test = items.find((i) => i.kind === "analysis" && i.made!.request.analysis === "repeated")!;
    expect(test.kind === "analysis" && standingOf(test, a.current.outputs.plans, false)?.state).toBe("planned");
    expect(a.current.plan.plan?.state).toBe("finished");
    // It is not a plan that can be written anew once it was locked.
    act(() => a.current.plan.reword(0, "Other words"));
    expect(a.current.plan.plan!.hypotheses[0].text).toMatch(/^How closely/);
  });

  it("goes away when the columns that its questions name change, and not for a change that they do not show", async () => {
    const a = await offered();
    const prepared = async (data: typeof pairs) => {
      vi.spyOn(api, "prepareDataset").mockResolvedValue(data);
      await act(async () => void (await a.current.session.prepareWith(() => ({}))));
      await settle();
    };
    // A meaning of a column, and another column that no question names.
    await prepared({ ...pairs, columns: [...pairs.columns.map((c) => (c.key === "S1a" ? { ...c, description: "How it is to work there" } : c)), { ...pairs.columns[0], key: "V99", name: "new" }] });
    expect(a.current.plan.plan?.template).toBe("pairs");
    expect(a.current.plan.outdated).toBeNull();
    act(() => a.current.plan.reword(1, " My own question? "));
    // The two roles changed places: the keys are the same, and hold the answers of the other person.
    const swapped = (name: string) => name.replace(/\((manager|deputy)\)/, (_, role: string) => `(${role === "manager" ? "deputy" : "manager"})`);
    await prepared({ ...pairs, columns: pairs.columns.map((c) => ({ ...c, name: swapped(c.name) })) });
    expect(a.current.plan.plan).toBeNull();
    // What the person had written is not lost with it.
    expect(a.current.plan.outdated).toEqual(["My own question?"]);
    await prepared(pairs);
    const again = () => act(() => a.current.plan.offer("pairs", pairsPlan(pairs, { ...startAnswers(pairMeasures(pairs)), about: "own" }, "en")!, "x"));
    again();
    // They stand beside the next plan too, where the person needs them, until they are used.
    const { unmount } = render(card(a));
    expect(screen.getByText("My own question?")).toBeInTheDocument();
    unmount();
    act(() => a.current.plan.reword(0, "My own question?"));
    render(card(a));
    expect(screen.queryByText(studyTemplateText.en.yourWords)).toBeNull();
    act(() => a.current.plan.reword(0, "Another one?"));
    // An axis under the same key and name, made of other items.
    await prepared({ ...pairs, columns: pairs.columns.map((c) => (c.key === "S1a" ? { ...c, origin: { ...c.origin, items: ["V4a"] } as typeof c.origin } : c)) });
    expect([a.current.plan.plan, a.current.plan.outdated]).toEqual([null, ["Another one?", "My own question?"]]);
    again();
    act(() => a.current.plan.clear());
    expect(a.current.plan.outdated).toBeNull();
  });

  it("goes away with its file, and the words of the person stay until another plan is approved", async () => {
    const a = await offered();
    act(() => a.current.plan.reword(1, "My own question?"));
    const newer = { ...pairs, sha256: "newer", token: "p2" };
    // The first one was the wrong file.
    for (const file of [{ ...newer, sha256: "wrong", token: "p3" }, newer]) {
      vi.mocked(api.previewDataset).mockResolvedValue({ ...file, noticed: { top: [], namesRow: null, startsWithPerson: false, withComma: null, below: [], underOneQuestion: 0 } });
      vi.mocked(api.openPreviewedDataset).mockResolvedValue(file);
      vi.mocked(api.openDataset).mockResolvedValue(file);
      await act(async () => void (await a.current.session.openAt(`/${file.sha256}.csv`)));
      await settle();
    }
    expect([a.current.session.data?.sha256, a.current.plan.plan, a.current.plan.outdated]).toEqual(["newer", null, ["My own question?"]]);
    act(() => a.current.plan.offer("pairs", pairsPlan(newer, { ...startAnswers(pairMeasures(newer)), about: "own" }, "en")!, "x"));
    act(() => void a.current.plan.approve({ ...NOTE, inChapter: true }));
    await settle();
    expect(a.current.plan.outdated).toBeNull();
  });

  it("takes no plan of another kind away with it", async () => {
    const a = await start();
    await act(async () => void (await a.current.session.openAt("/branches.csv")));
    act(() => void a.current.plan.propose({ from: "map", by: null, request: "", hypotheses: [], dropped: 0, note: "", steps: [{ hypothesis: 0, analysis: "correlation", outcome: null, group: null, variables: ["S1a", "S2a"], reason: "" }] }));
    vi.spyOn(api, "prepareDataset").mockResolvedValue({ ...pairs, columns: pairs.columns.map((c) => ({ ...c, name: `${c.name} (new)` })) });
    await act(async () => void (await a.current.session.prepareWith(() => ({}))));
    await settle();
    expect([a.current.plan.plan?.steps.length, a.current.plan.outdated]).toEqual([1, null]);
  });

  it("stays while it runs, and says afterwards nothing about what to do before approving it", async () => {
    const a = await offered();
    const { unmount } = render(card(a));
    expect(screen.getByText("Read it first")).toBeInTheDocument();
    unmount();
    hangs = 1;
    act(() => void a.current.plan.approve({ ...NOTE, inChapter: true }));
    await settle();
    vi.spyOn(api, "prepareDataset").mockResolvedValue({ ...pairs, columns: pairs.columns.map((c) => ({ ...c, name: `${c.name} (new)` })) });
    act(() => void a.current.session.prepareWith(() => ({})));
    await settle();
    expect([a.current.plan.plan?.state, a.current.plan.outdated]).toEqual(["running", null]);
    render(card(a));
    expect(screen.queryByText("Read it first")).toBeNull();
  });

  it("does not run while a question has no words, or the words of another", async () => {
    const a = await offered();
    const approve = async () => {
      act(() => void a.current.plan.approve({ ...NOTE, inChapter: true }));
      await settle();
    };
    act(() => a.current.plan.reword(0, "   "));
    expect(wordsOpen(a.current.plan.plan!)).toBe("empty");
    await approve();
    const same = a.current.plan.plan!.hypotheses[1].text;
    act(() => a.current.plan.reword(0, ` ${same} `));
    expect(wordsOpen(a.current.plan.plan!)).toBe("same");
    await approve();
    expect(ran()).toEqual([]);
    // Taken out, its words do not matter.
    const at = a.current.plan.plan!.steps.findIndex((s) => s.hypothesis === 1);
    act(() => a.current.plan.editStep(at, { wanted: false }));
    expect(wordsOpen(a.current.plan.plan!)).toBeNull();
  });

  it("forgets a question whose analysis was taken out, because nobody asked it", async () => {
    const a = await offered();
    const { steps } = a.current.plan.plan!;
    for (const [i, s] of steps.entries()) if (s.hypothesis !== 2 && s.hypothesis !== 5) act(() => a.current.plan.editStep(i, { wanted: false }));
    act(() => void a.current.plan.approve({ ...NOTE, inChapter: true }));
    await settle();
    const plan = readPlan(a.current.outputs.plans[0])!;
    expect(plan.hypotheses).toHaveLength(2);
    expect(plan.analyses.map((x) => [x.request.analysis, x.hypotheses.join()])).toEqual([["repeated", "0"], ["correlation", "1"]]);
    expect(a.current.outputs.chapter!.hypotheses.map((h) => [h.text, h.results.length])).toEqual(plan.hypotheses.map((h) => [h.text, 1]));
  });

  it("goes on after the app was closed in the middle of it, and stays a ready plan", async () => {
    hangs = 4;
    const a = await offered();
    act(() => void a.current.plan.approve({ ...NOTE, inChapter: true }));
    await settle();
    close();
    const b = await start();
    const { record, rest } = b.current.plan.unfinished!;
    await act(async () => void (await b.current.session.openWork(workFor(rest as PlanRest, b.current.session.offer), rest.entry)));
    await settle();
    expect(b.current.plan.plan).toMatchObject({ id: record.id, state: "left", template: "pairs" });
    act(() => void b.current.plan.goOn(NOTE));
    await settle();
    expect(b.current.outputs.plans).toHaveLength(1);
    expect(b.current.outputs.chapter!.before).toHaveLength(6);
    expect(b.current.outputs.chapter!.hypotheses.map((h) => h.results.length)).toEqual([1, 1, 1, 1, 1]);
  });

  it("of an assistant has no place for a description in the chapter, as before", async () => {
    const a = await start();
    await act(async () => void (await a.current.session.openAt("/branches.csv")));
    const step = { outcome: null, group: null, reason: "" };
    act(() => void a.current.plan.propose({ from: "hypotheses", by: null, request: "", hypotheses: [{ text: "Climate goes with trust", kind: "research" }], dropped: 0, note: "", steps: [{ ...step, hypothesis: 0, analysis: "descriptives", variables: ["V8a"] }, { ...step, hypothesis: 1, analysis: "correlation", variables: ["S1a", "S2a"] }] }));
    act(() => void a.current.plan.approve({ ...NOTE, inChapter: true }));
    await settle();
    expect(readPlan(a.current.outputs.plans[0])).not.toHaveProperty("template");
    expect(a.current.outputs.chapter!.before).toEqual([]);
  });
});

describe("the card of a ready plan", () => {
  it.each(["en", "ar"] as const)("lets every question be written anew, and says that it does not know the study (%s)", async (locale) => {
    const a = await offered(locale);
    const t = studyTemplateText[locale];
    const { rerender } = render(card(a, locale));
    expect(screen.getByRole("heading", { name: t.card })).toBeInTheDocument();
    expect(screen.getAllByText(t.describes)).toHaveLength(6);
    const button = () => screen.getByRole("button", { name: new RegExp(assistantText[locale].plan.approve(11).replace(/[()]/g, "\\$&")) });
    expect(button()).toBeEnabled();
    fireEvent.change(screen.getByLabelText(t.words(1)), { target: { value: "" } });
    rerender(card(a, locale));
    expect(button()).toBeDisabled();
    expect(screen.getByText(t.wordsEmpty)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(t.words(1)), { target: { value: "My own\nquestion?" } });
    rerender(card(a, locale));
    expect(screen.getByLabelText(t.words(1))).toHaveValue("My own question?");
    fireEvent.click(button());
    await settle();
    const note = a.current.outputs.items.find((i) => i.kind === "text")!;
    const text = note.kind === "text" ? note.text : "";
    expect(text).toContain(t.record);
    expect(text).not.toContain(assistantText[locale].plan.recordAi);
    // The description has no number, and does not count as a question.
    expect(text).toContain(`\n${t.before}\n`);
    expect(text).toContain("\n1. My own question?\n");
    expect(text).toMatch(/\n5\. /);
    expect(text).not.toMatch(/\n6\. /);
  });
});

describe("the form of the ready plan", () => {
  const show = (data: typeof pairs, design: Parameters<typeof PairsTemplate>[0]["design"], locale: "ar" | "en" = "en", outdated: string[] | null = null) => {
    const on = { offer: vi.fn(), join: vi.fn() };
    render(
      <I18nProvider initialLocale={locale}>
        <PairsTemplate data={data} design={design} have={() => []} busy={false} outdated={outdated} onOffer={on.offer} onJoin={on.join} />
      </I18nProvider>,
    );
    return on;
  };

  it.each(["en", "ar"] as const)("asks what only the person knows before it proposes anything (%s)", (locale) => {
    const t = studyTemplateText[locale];
    const on = show(pairs, { rows: "pairs", unit: "V1" }, locale);
    const make = screen.getByRole("button", { name: t.make });
    expect(make).toBeDisabled();
    expect(make).toHaveAccessibleDescription(t.open.about);
    expect(within(screen.getByRole("group", { name: t.aboutWhat })).queryAllByRole("radio", { checked: true })).toEqual([]);
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(`^${t.kinds.mixed[0]}`) }));
    expect(make).toHaveAccessibleDescription(t.open.same);
    fireEvent.click(within(screen.getByRole("group", { name: t.same })).getByRole("checkbox", { name: "climate" }));
    expect(make).toBeEnabled();
    fireEvent.change(screen.getByLabelText(t.outcome), { target: { value: "S2a" } });
    expect(within(screen.getByRole("group", { name: t.by })).getAllByRole("checkbox")).toHaveLength(1);
    fireEvent.click(make);
    expect(on.offer).toHaveBeenCalledTimes(1);
    const [name, plan, caution] = on.offer.mock.calls[0];
    expect([name, caution]).toEqual(["pairs", t.caution]);
    expect(plan.hypotheses).toHaveLength(6);
  });

  it("says what is missing instead of a plan", () => {
    const t = studyTemplateText.en;
    const on = show(people, { rows: "pairs", unit: "V1" });
    expect(screen.getByText(t.state.apart)).toBeInTheDocument();
    expect(screen.getByText(t.roles)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.toJoin }));
    expect(on.join).toHaveBeenCalled();
    cleanup();
    show(people, { rows: "pairs", unit: null });
    expect(screen.getByText(t.state.nameless)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    // The page cannot know whether pairs share a place, so it always says what the plan leaves out.
    show(pairs, { rows: "pairs", unit: "V1" });
    expect(screen.getByText(t.places)).toBeInTheDocument();
    expect(screen.queryByText(t.outdated)).toBeNull();
    cleanup();
    show(pairs, { rows: "pairs", unit: "V1" }, "en", ["My own question?"]);
    expect(screen.getByText(t.outdated).closest("details")).toHaveAttribute("open");
    expect(screen.getByText("My own question?")).toBeInTheDocument();
    cleanup();
    show(people, { rows: "apart", unit: null });
    expect(screen.queryByText(t.title)).toBeNull();
  });
});
