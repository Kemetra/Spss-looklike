import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { documentText } from "../i18n/chapter";
import { DEFAULT_LOOK } from "../look";
import { lastPlace } from "./lastPlace";
import type { DataAnalysisResult, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, type Made } from "./analysisChoices";
import { NEW_CHAPTER, newLink, readChapter, type Chapter, type Hypothesis } from "./chapter";
import { BEFORE, placesOf } from "./chapterEntries";
import { buildChapter } from "./chapterReport";
import { ChapterView } from "./ChapterView";
import type { AnalysisItem, OutputItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import type { ChangeSession } from "./useMapChange";
import type { useOutputs } from "./useOutputs";

/** Real results of the app's own sample questionnaire, which holds invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
const item = (id: string): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: results[id] });
const YEARS = "Satisfaction differs between study years";
const SEXES = "Female and male students differ in satisfaction";
const hypothesis = (id: string, text: string, linked: string[] = [], patch: Partial<Hypothesis> = {}): Hypothesis => ({ id, text, kind: "research", results: linked.map(newLink), comment: "", ...patch });

let now: Chapter | null;
const on = { shown: vi.fn(), result: vi.fn(), back: vi.fn(), chooser: vi.fn(), map: vi.fn(), data: vi.fn() };
const Page = ({ items, first, at = null }: { items: OutputItem[]; first: Chapter | null; at?: string | null }) => {
  const [chapter, setChapter] = useState(first);
  now = chapter;
  const outputs = { items, chapter, setChapter, shelf: { open: null } } as unknown as ReturnType<typeof useOutputs>;
  return <ChapterView outputs={outputs} data={null} change={{} as ChangeSession} busy={false} at={at} onShown={on.shown} onShowResult={on.result} onBack={on.back} onChooser={on.chooser} onMap={on.map} onData={on.data} onRows={vi.fn()} />;
};
const part = (name: string) => screen.getAllByRole("article", { name })[0];
const head = (name: string) => within(part(name)).getAllByRole("button")[0];
const press = (button: HTMLElement) => act(async () => void fireEvent.click(button));

beforeEach(() => {
  localStorage.setItem("thesis-studio-locale", "en");
  lastPlace.part = null;
});

describe("the page of the results chapter", () => {
  it("links the hypotheses that one saved result fits together, and leaves the others to the person", async () => {
    render(<Page items={[item("welch"), item("anova"), item("reliability")]} first={null} />);
    expect(screen.queryByRole("region", { name: "As it will be saved" })).toBeNull();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: `${SEXES}\n${YEARS}\nIncome is related to sleep` } });
    await press(screen.getByRole("button", { name: "Add" }));
    const offer = screen.getByRole("group", { name: "Saved results that fit your hypotheses" });
    expect(within(offer).getAllByRole("checkbox")).toHaveLength(2);
    // Nothing is linked before the person says so, and the offer names no finding.
    expect(now!.hypotheses.every((h) => h.results.length === 0)).toBe(true);
    expect(offer.textContent).not.toMatch(/p [=<]|support/i);
    await press(within(offer).getByRole("checkbox", { name: /Hypothesis 2/ }));
    await press(within(offer).getByRole("button", { name: "Link the chosen ones (1)" }));
    expect(now!.hypotheses.map((h) => h.results.map((l) => l.itemId))).toEqual([["welch"], [], []]);
    // The first one that still waits is open.
    expect(head("Hypothesis 2")).toHaveAttribute("aria-expanded", "true");
    expect(head("Hypothesis 1")).toHaveAttribute("aria-expanded", "false");
  });

  it("asks whether a sentence that says there is no effect is a null hypothesis, and changes only that when told to", () => {
    const first = hypothesis("a", "There are no differences in satisfaction between the study years", ["anova"], { comment: "My words" });
    render(<Page items={[item("anova")]} at="a" first={{ ...NEW_CHAPTER, hypotheses: [first] }} />);
    const decision = () => document.querySelector(".ch-decision")!.textContent;
    const before = decision();
    expect(before).toMatch(/support/);
    fireEvent.click(screen.getByRole("button", { name: "It expects none at all: null hypothesis" }));
    expect(now!.hypotheses).toEqual([{ ...first, kind: "null" }]);
    expect(decision()).toMatch(/null hypothesis is rejected/);
    expect(screen.queryByText(/There is a “no” in this sentence/)).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "It says that" }), { target: { value: "research" } });
    expect(now!.hypotheses).toEqual([first]);
    expect(decision()).toBe(before);
  });

  it("asks which group is higher, and takes no answer for given", () => {
    render(<Page items={[item("anova")]} at="a" first={{ ...NEW_CHAPTER, hypotheses: [hypothesis("a", "Satisfaction is higher among the first years", ["anova"])] }} />);
    const before = document.querySelector(".ch-decision")!.textContent;
    expect(screen.getByText(/seems to say where something is stronger or higher\. If it does/)).toBeInTheDocument();
    const select = screen.getByRole("combobox", { name: "The group expected to be higher" });
    expect(select).toHaveValue("");
    fireEvent.change(select, { target: { value: "0" } });
    expect(screen.queryByText(/If it does, say here which way/)).toBeNull();
    expect(document.querySelector(".ch-decision")!.textContent).toBe(before);
  });

  it("says that a relationship alone does not test for whom it is stronger, and asks for no direction", () => {
    render(<Page items={[item("correlation")]} at="a" first={{ ...NEW_CHAPTER, hypotheses: [hypothesis("a", "The relationship of climate with stress is stronger for the father", ["correlation"])] }} />);
    expect(screen.getByText(/The test that counts here does not test that/)).toBeInTheDocument();
    expect(screen.queryByText(/If it does, say here which way/)).toBeNull();
  });

  it.each(["research", "null"] as const)("asks which test of a pair decides, before there is a decision on the hypothesis (%s)", async (kind) => {
    render(<Page items={[item("pair_links")]} at="a" first={{ ...NEW_CHAPTER, hypotheses: [hypothesis("a", "Climate matters for stress above all for the father", ["pair_links"], { kind })] }} />);
    if (head("Hypothesis 1").getAttribute("aria-expanded") !== "true") await press(head("Hypothesis 1"));
    const link = within(part("Hypothesis 1"));
    expect(link.getByText(/Tick above the one/)).toBeInTheDocument();
    for (const box of link.getAllByRole("checkbox", { name: /“climate”|“trust”/ })) expect(box).not.toBeChecked();
    await press(link.getAllByRole("checkbox", { name: /“mother” against “father”/ })[0]);
    expect(now!.hypotheses[0].results[0].findings).toEqual(["difference:own|V3a|V3b"]);
    expect(link.queryByText(/Tick above the one/)).toBeNull();
    // For whom it is stronger can be said now.
    expect(link.queryAllByRole("option", { name: "Stronger for “father”" })).toHaveLength(1);
  });

  it("says that a linked result answers another question, offers the right one, and stays quiet once the person keeps it", async () => {
    const ran = vi.fn();
    const data = {
      token: "t", fileName: "f.csv", sheet: null, sheets: [], encoding: null, sha256: "x", rows: 100, preview: [],
      columns: ["Gender", "Study year", "Satisfaction"].map((name, i) => ({ key: `V${i + 1}`, name, description: null, kind: i < 2 ? "text" : "numeric", valid: 100, missing: 0, distinct: i < 2 ? 3 : 60, strayText: [], categorical: i < 2, labelled: false, suspectCodes: [], low: 1, high: 5, usual: null, answers: i < 2 ? ["a", "b", "c"].map((text, n) => ({ value: n + 1, text, count: 33 })) : [], origin: null })),
    } as unknown as DatasetSummary;
    const made = { work: { source: { type: "file", path: "/f.csv" }, sha256: "x", columns: data.columns.map((c) => c.name), choices: { ...NO_CHOICES, kind: "compare_groups", outcome: "V3", group: "V1" } }, request: { analysis: "compare_groups", outcome: "V3", group: "V1", variables: [], missingCodes: [], structure: null, model: null }, followUp: null } as unknown as Made;
    const saved = { ...item("welch"), made };
    const Card = () => {
      const [chapter, setChapter] = useState<Chapter | null>({ ...NEW_CHAPTER, hypotheses: [hypothesis("a", "Satisfaction differs by study year", ["welch"])] });
      now = chapter;
      return <ChapterView outputs={{ items: [saved], chapter, setChapter, shelf: { open: null } } as unknown as ReturnType<typeof useOutputs>} data={data} change={{ test: ran } as unknown as ChangeSession} busy={false} at="a" onShown={on.shown} onShowResult={on.result} onBack={on.back} onChooser={on.chooser} onMap={on.map} onData={on.data} onRows={vi.fn()} />;
    };
    render(<Card />);
    const card = () => screen.queryByRole("group", { name: "Check its result" });
    const decision = document.querySelector(".ch-decision")!.textContent;
    expect(card()!.textContent).toContain("answer another question");
    fireEvent.click(within(card()!).getByRole("button", { name: "Run it" }));
    expect(ran.mock.lastCall![1]).toMatchObject([{ kind: "compare_groups", outcome: "V3", group: "V2" }]);
    // Only the approval page changes links.
    expect(now!.hypotheses[0].results.map((l) => l.itemId)).toEqual(["welch"]);
    fireEvent.click(within(card()!).getByRole("button", { name: "Keep the linked results" }));
    expect(card()).toBeNull();
    expect(document.querySelector(".ch-decision")!.textContent).toBe(decision);
    expect(readChapter(JSON.parse(JSON.stringify(now)))!.hypotheses[0].kept).toEqual(["welch"]);
    // Other words are looked at again.
    fireEvent.change(screen.getByDisplayValue("Satisfaction differs by study year"), { target: { value: "Satisfaction differs by the study year" } });
    expect(now!.hypotheses[0].kept).toBeUndefined();
    expect(card()).not.toBeNull();
  });

  it("lets the person choose where two saved results fit", () => {
    render(<Page items={[item("welch"), item("mann_whitney")]} first={{ ...NEW_CHAPTER, hypotheses: [hypothesis("a", SEXES), hypothesis("b", SEXES)] }} />);
    expect(screen.queryByRole("group", { name: "Saved results that fit your hypotheses" })).toBeNull();
    expect(within(part("Hypothesis 1")).getAllByRole("button", { name: /^Link: / })).toHaveLength(2);
  });

  it("says the same decision beside the page and on it, and opens a part from its heading there", async () => {
    render(<Page items={[item("welch"), item("anova")]} first={{ ...NEW_CHAPTER, hypotheses: [hypothesis("a", SEXES, ["welch"]), hypothesis("b", YEARS, ["anova"])] }} />);
    const page = screen.getByRole("region", { name: "As it will be saved" });
    // A statistic never breaks at the end of a line.
    expect(page.textContent).toMatch(/p\u00a0[=<]\u00a0\.\d/);
    expect(page.textContent).not.toMatch(/ [=<] \.?\d/);
    // Nothing waits, so the parts stand closed.
    expect(head("Hypothesis 1")).toHaveAttribute("aria-expanded", "false");
    await press(within(page).getByRole("button", { name: "Edit: Hypothesis 2" }));
    expect(head("Hypothesis 2")).toHaveAttribute("aria-expanded", "true");
    // The keyboard goes to the part, also when it stands open already.
    expect(head("Hypothesis 2")).toHaveFocus();
    act(() => head("Hypothesis 1").focus());
    await press(within(page).getByRole("button", { name: "Edit: Hypothesis 2" }));
    expect(head("Hypothesis 2")).toHaveFocus();
    const said = within(part("Hypothesis 2")).getByRole("status").textContent!;
    expect(page.querySelector("[data-current]")).toHaveTextContent(said);
    fireEvent.change(within(part("Hypothesis 2")).getByLabelText("Your interpretation"), { target: { value: "Older students know the site." } });
    expect(await within(page).findByText("Older students know the site.")).toBeInTheDocument();
  });

  it("opens the part where the person was, also after another page", async () => {
    const pageOf = () => <Page items={[item("welch"), item("anova")]} first={{ ...NEW_CHAPTER, hypotheses: [hypothesis("a", SEXES, ["welch"]), hypothesis("b", YEARS, ["anova"])] }} />;
    const { unmount } = render(pageOf());
    await press(head("Hypothesis 2"));
    unmount();
    render(pageOf());
    expect(head("Hypothesis 2")).toHaveAttribute("aria-expanded", "true");
  });

  it("gives a deleted hypothesis back in its place", async () => {
    render(<Page items={[item("welch")]} first={{ ...NEW_CHAPTER, hypotheses: [hypothesis("a", SEXES, ["welch"], { comment: "Mine" }), hypothesis("b", YEARS)] }} at="a" />);
    expect(on.shown).toHaveBeenCalled();
    expect(document.activeElement).toBe(within(part("Hypothesis 1")).getByLabelText("Your interpretation"));
    await press(within(part("Hypothesis 1")).getByRole("button", { name: "Delete" }));
    expect(now!.hypotheses.map((h) => h.id)).toEqual(["b"]);
    await press(screen.getByRole("button", { name: "Undo" }));
    expect(now!.hypotheses.map((h) => [h.id, h.comment])).toEqual([["a", "Mine"], ["b", ""]]);
  });
});

describe("where the parts stand on the page", () => {
  const chapter = (patch: Partial<Chapter> = {}): Chapter => ({ ...NEW_CHAPTER, appendix: true, before: ["descriptives", "reliability"].map(newLink), hypotheses: [hypothesis("a", SEXES, ["welch"]), hypothesis("q", "What do students think?", [], { kind: "question" }), hypothesis("b", YEARS, ["anova"])], ...patch });
  const items = ["descriptives", "reliability", "welch", "anova"].map(item);

  it.each(["en", "ar"] as const)("begins each at its own heading, whatever stands before and after (%s)", (locale) => {
    for (const patch of [{}, { before: [] }, { appendix: false }]) {
      const c = chapter(patch);
      const d = documentText(locale, false);
      const blocks = buildChapter(c, items, DEFAULT_LOOK, locale).blocks!;
      const places = placesOf(blocks, c.hypotheses.map((h) => h.id), d);
      const heading = (i: number) => (blocks[i]?.type === "heading" ? blocks[i].text : null);
      expect(places.map((p) => [p.id, heading(p.from)])).toEqual([...(c.before.length > 0 ? [[BEFORE, d.before]] : []), ["a", d.hypothesis(1)], ["q", d.question(1)], ["b", d.hypothesis(2)]]);
      expect(places.every((p) => p.to > p.from && (p.to === blocks.length || heading(p.to) !== null))).toBe(true);
      // The part of a hypothesis ends with it, and not with the table of all decisions.
      expect(blocks.slice(places.at(-1)!.from, places.at(-1)!.to).filter((b) => b.type === "heading")).toHaveLength(1);
    }
  });

  it("has no parts for a chapter without hypotheses", () => {
    expect(placesOf(buildChapter(chapter({ hypotheses: [], before: [] }), items, DEFAULT_LOOK, "en").blocks!, [], documentText("en", false))).toEqual([]);
  });
});
