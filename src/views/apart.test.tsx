import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { I18nProvider } from "../i18n";
import type { AnalysisReport, DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary, OnlyGroup, Preparation } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NO_CHOICES, NO_PREPARATION, readChoices, readMade, sessionOf, type Choices } from "./analysisChoices";
import { ApartPicker, columnsApart } from "./ApartPicker";
import { changedSince } from "./decisions";
import { buildMethod } from "./methodReport";
import { sameWork } from "./papers";
import { buildPlain, explain } from "./plainReport";
import { keyNumbers } from "./presentation";
import { newChoice, publication } from "./publication";
import { columnsOf, ofRun, reopen, repeatStep, type Step } from "./repeat";
import { titleOf } from "./outputExport";
import sample from "./testData/sampleResults.json";
import { useDataAnalysis } from "./useDataAnalysis";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const only: OnlyGroup = { column: "place", text: "hill", groups: 3 };
const ofGroup = (name: string, patch: Partial<DataAnalysisResult> = {}): DataAnalysisResult => ({ ...results[name], only, leftOut: [2, 5, 9], ...patch });
const plain = (texts: string[]) => texts.join("\n").replace(/[\u200e\u200f]/g, "").replace(/\u00a0/g, " ");

describe("a result of one group", () => {
  it("has its group in the title, and counts the people of the group", () => {
    const [en, ar] = (["en", "ar"] as const).map((l) => buildReport(ofGroup("correlation"), l));
    for (const r of [en, ar]) {
      expect(r.title.endsWith(" (place: hill)")).toBe(true);
      expect(r.heading?.about.endsWith(" (place: hill)")).toBe(true);
      // The people of the other groups were not taken out for a comparison.
      expect(plain([r.title, ...r.footnotes])).not.toMatch(/without \d|من دون/);
    }
    expect(plain(en.footnotes)).toContain("People in this group: ");
    expect(plain(en.footnotes)).not.toContain("Rows in the file");
    expect(plain(ar.footnotes)).toContain("عدد الأشخاص في هذه المجموعة");
    expect(titleOf({ id: "1", title: null, addedAt: "", kind: "analysis", aiDraft: null, made: null, result: ofGroup("reliability") }, "en")).toContain("(place: hill)");
  });

  it.each([
    ["correlation", "Moderation tests", "التعديل"],
    ["regression", "Moderation tests", "التعديل"],
    ["welch", "two-way analysis of variance", "الثنائي"],
    ["repeated", "mixed design", "المختلط"],
    ["descriptives", "comparison of the groups in one analysis", "بمقارنة المجموعات في تحليل واحد"],
    ["pls", "inside the PLS-SEM model", "داخل نموذج PLS-SEM"],
    ["sem", "inside the CB-SEM model", "بمقارنة المجموعات داخل نموذج CB-SEM"],
    ["logistic", "Only a test with all the groups", "اختبار فيه كل المجموعات"],
  ])("%s: says near the top that it is about one group, and which analysis compares groups", (name, en, ar) => {
    const [inEnglish, inArabic] = (["en", "ar"] as const).map((l) => {
      const report = buildReport(ofGroup(name), l);
      // It stays when only the tables are handed in.
      const said = report.paragraphs.find((x) => x.includes("hill"))!;
      const bare = publication(report, { ...newChoice("publication"), sentences: false, notes: false });
      expect(plain(bare.paragraphs)).toContain(plain([said]));
      expect(report.paragraphs.filter((x) => x === said)).toHaveLength(1);
      expect(report.paragraphs.indexOf(said)).toBeLessThan(3);
      return plain([said]);
    });
    expect(inEnglish).toContain("about “hill” in “place” alone, one of 3 groups for which the same analysis was asked");
    expect(inEnglish).toContain("does not show that the groups differ");
    expect(inEnglish).toContain(en);
    expect(inArabic).toContain("عن «hill» في «place» وحدها، وقد طُلب التحليل نفسه لكل مجموعة على حدة، وعدد المجموعات 3");
    expect(inArabic).toContain(ar);
  });

  it("is about its group in plain words too", () => {
    for (const name of ["correlation", "reliability", "welch"]) {
      const said = explain(ofGroup(name), "en");
      expect(said.ask).toContain("(place: hill)");
      expect(said.say[0]).toContain("about “hill” alone");
    }
    expect(explain(results.correlation, "en").say.join()).not.toContain("alone");
  });

  it("belongs to the same study as the results of everybody", () => {
    const item = (result: DataAnalysisResult, n: number) => ({ id: `${n}`, title: null, addedAt: "x", kind: "analysis" as const, result, made: null, aiDraft: null });
    const whole = { ...results.correlation, rowsTotal: 40, rowsUsed: 40 };
    const items = [item(whole, 1), item({ ...whole, only, rowsTotal: 37, rowsUsed: 36, leftOut: [2, 5, 9] }, 2)];
    expect(sameWork(items)).toMatchObject([{ people: 40, items: [{ id: "1" }, { id: "2" }] }]);
    const said = (report: AnalysisReport) => plain((report.blocks ?? []).map((b) => ("text" in b ? b.text : "")));
    const method = said(buildMethod(items, "en"));
    expect(method).toMatch(/\(place: hill\) \(n = 36\)/);
    expect(method).not.toContain("Part 1 of the analyses");
    expect(said(buildPlain([items[1]], "", "en"))).toContain("People who took part: 40.");
    // Beside the main number it counts the group.
    expect(keyNumbers(items[1].result, buildReport(items[1].result, "en")).at(-1)?.beside).toBe("of 37 in this group");
  });
});

const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 90, missing: 0, distinct: 60, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const texts = (...all: string[]): Partial<DataColumn> => ({ kind: "text", categorical: true, distinct: all.length, answers: all.map((text, i) => ({ value: i + 1, text, count: 30 })) });
const file = (names: string[], sha256: string): DatasetSummary => ({
  token: `t-${sha256}`, fileName: `${sha256}.csv`, sheet: null, sheets: [], encoding: "UTF-8", sha256, rows: 90, preview: [],
  columns: names.map((n, i) => column(`V${i + 1}`, n, n === "place" ? texts("harbour", "hill", "market") : n === "shift" ? texts("early", "late") : {})),
});
const old = file(["place", "age", "score", "shift"], "old");
const answerTo = (request: DataAnalysisRequest): DataAnalysisResult => ({
  ...results.correlation, analysis: request.analysis, ...(request.only && { only: { ...request.only, column: "place" }, leftOut: [2, 5, 9] }),
});
const run = vi.spyOn(api, "runDataAnalysis");
beforeEach(() => void run.mockReset().mockImplementation(async (r) => answerTo(r)));

describe("making the result of one group again", () => {
  const choices: Choices = { ...NO_CHOICES, kind: "correlation", chosen: ["V2", "V3"] };
  const request = { ...readChoices(old, choices).request!, only: { column: "V1", text: "hill", groups: 3 } };
  const step: Step = {
    id: "1", title: null, addedAt: "x", kind: "analysis", aiDraft: null, result: answerTo(request),
    made: { work: sessionOf(old, { type: "file", path: "/f.csv" }, choices, NO_PREPARATION, true, true), ...ofRun(request, answerTo(request)), followUp: null },
  };
  const again = async (now: DatasetSummary, next?: Preparation) => {
    vi.spyOn(api, "openRepeatDataset").mockResolvedValue(now);
    vi.spyOn(api, "prepareDataset").mockImplementation(async () => ({ ...now, token: "p" }));
    return repeatStep(step, await reopen({ type: "file", path: "/f.csv" }, {}), {}, { next });
  };

  it("keeps the rows of everybody else for a version of the app that knows no groups", () => {
    expect(step.made).toMatchObject({ leaveOut: [2, 5, 9], request: { leaveOut: [2, 5, 9], token: "" } });
    expect(readMade(JSON.parse(JSON.stringify(step.made)))).toMatchObject({ leaveOut: [2, 5, 9], request: { only: { text: "hill" } } });
    // A file in which everybody is in the group leaves nobody out.
    expect(ofRun(request, { ...answerTo(request), leftOut: [] })).toEqual({ request: { ...request, token: "" } });
  });

  it("finds the group again by its answer, also in another file", async () => {
    const here = await again(old);
    expect(run.mock.lastCall![0]).toMatchObject({ only: { column: "V1", text: "hill" } });
    expect(run.mock.lastCall![0].leaveOut).toBeUndefined();
    expect(here).toMatchObject({ notices: [], made: { leaveOut: [2, 5, 9], request: { only: { column: "V1" } } } });
    const there = await again(file(["score", "shift", "age", "place"], "new"));
    expect(run.mock.lastCall![0]).toMatchObject({ variables: ["V3", "V1"], only: { column: "V4", text: "hill" } });
    expect(there.notices).toEqual([]);
    expect(there.result.only).toBeDefined();
  });

  it("needs the column of the group, and follows an answer that is written another way now", async () => {
    expect(columnsOf(step.made)).toContain("place");
    await expect(again(file(["age", "score"], "new"))).rejects.toThrow("columns_gone");
    const mended: Preparation = { ...NO_PREPARATION, mends: [{ type: "same", column: "V1", texts: ["hill", "Hill"], to: "Hill" }] };
    await again(old, mended);
    expect(run.mock.lastCall![0].only?.text).toBe("Hill");
    const now = { ...step.made.work, preparation: mended };
    expect(changedSince(step.made, now)).toEqual([{ what: "words", name: "place" }]);
  });
});

describe("asking for each group apart", () => {
  const groups = [{ text: "harbour", people: 50, answered: 48 }, { text: "hill", people: 39, answered: 39 }, { text: "market", people: 1, answered: 0 }];
  let session: ReturnType<typeof useDataAnalysis>;
  const onResult = vi.fn();
  const Page = () => {
    session = useDataAnalysis({ onResult, onDraft: () => {} });
    return <ApartPicker session={session} onShowOutputs={() => {}} />;
  };
  beforeEach(() => {
    onResult.mockReset();
    vi.spyOn(api, "loadAnalysisSession").mockResolvedValue(null);
    vi.spyOn(api, "saveAnalysisSession").mockResolvedValue(undefined);
    vi.spyOn(api, "openSampleDataset").mockResolvedValue(old);
    vi.spyOn(api, "groupsApart").mockResolvedValue(groups);
  });
  const open = async () => {
    render(<I18nProvider initialLocale="en"><Page /></I18nProvider>);
    await act(async () => void (await session.openSample("en")));
    expect(screen.getByText("Finish the choices of the analysis first.")).toBeTruthy();
    act(() => session.change({ kind: "correlation", chosen: ["V2", "V3"] }));
    fireEvent.change(screen.getByLabelText("Which column has the groups?"), { target: { value: "V1" } });
    await waitFor(() => screen.getByRole("table"));
  };

  it("shows the groups first, and calculates nothing before the person says so", async () => {
    await open();
    const cells = within(screen.getByRole("table")).getAllByRole("row").map((r) => r.textContent);
    expect(cells).toEqual(["GroupPeopleComplete answers", "harbour5048", "hill3939", "market10"]);
    expect(screen.getByText("Left out, because fewer than two people are in it: market.")).toBeTruthy();
    expect(screen.getByText(/does not show that the groups differ/)).toBeTruthy();
    expect(run).not.toHaveBeenCalled();
    // The form asks the same as before.
    expect(session.request?.only).toBeUndefined();
  });

  it("gives every group a result of its own, and names the ones without", async () => {
    await open();
    run.mockImplementation(async (r) => (r.only?.text === "hill" ? Promise.reject(new Error("data_error|too_few_rows|")) : answerTo(r)));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Run it for 2 groups" })));
    expect(run.mock.calls.map(([r]) => [r.variables, r.only])).toEqual([
      [["V2", "V3"], { column: "V1", text: "harbour", groups: 2 }],
      [["V2", "V3"], { column: "V1", text: "hill", groups: 2 }],
    ]);
    expect(onResult).toHaveBeenCalledTimes(1);
    const [result, how, made] = onResult.mock.lastCall!;
    expect([result.only.text, how, made.request.only.column, made.leaveOut]).toEqual(["harbour", "beside", "V1", [2, 5, 9]]);
    expect(screen.getByText("Results made: 1 of 2 groups. They are in the list of results.")).toBeTruthy();
    expect(screen.getByRole("listitem").textContent).toBe("hill: There are too few complete rows for this analysis.");
    // Another question starts from the beginning.
    act(() => session.change({ method: "spearman" }));
    expect(screen.queryByText(/Results made/)).toBeNull();
  });

  it("offers no column that the analysis uses itself", () => {
    const request = readChoices(old, { ...NO_CHOICES, kind: "compare_groups", outcome: "V2", group: "V1", paired: false }).request;
    expect(request).not.toBeNull();
    expect(columnsApart(old, { request, preparation: NO_PREPARATION }).map((c) => c.name)).toEqual(["shift"]);
  });
});
