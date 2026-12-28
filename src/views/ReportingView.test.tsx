import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { toReportText } from "../i18n/toReport";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import type { AnalysisItem, OutputItem } from "./outputs";
import { NO_BOARD } from "./priorStudies";
import { ReportingView } from "./ReportingView";
import sample from "./testData/sampleResults.json";
import { NO_WORDS } from "./thesisWords";
import type { Reported } from "./toReport";
import type { useOutputs } from "./useOutputs";

/** Real results of the app's own sample questionnaire, which holds invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
const welch: AnalysisItem = { id: "welch", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: { ...results.welch, ranAt: "2026-12-20T10:00:00Z" } };
const onOpen = vi.fn();

const Page: React.FC<{ items: OutputItem[]; first?: Reported }> = ({ items, first = {} }) => {
  const [reported, keep] = useState(first);
  const setReported = (id: string, at: string | null) => keep(({ [id]: _, ...others }) => (at ? { ...others, [id]: at } : others));
  const outputs = { items, chapter: null, prior: NO_BOARD, words: NO_WORDS, reported, setReported } as unknown as ReturnType<typeof useOutputs>;
  return <ReportingView outputs={outputs} data={null} onOpen={onOpen} onBack={() => {}} />;
};
const show = (items: OutputItem[], first?: Reported, locale: "ar" | "en" = "en") => render(<I18nProvider initialLocale={locale}><Page items={items} first={first} /></I18nProvider>).container;
const point = (name: string) => screen.getByRole("heading", { level: 3, name }).closest("li")!;
const tickOf = (name: string) => screen.getByRole("checkbox", { name });
const { points, onlyOpen, notReady, noResults, stillFine, go } = toReportText.en;

afterEach(() => {
  cleanup();
  onOpen.mockReset();
});

describe("the page of what is left to report", () => {
  it("counts what is open, and a tick makes a point short without hiding what the results do not show", () => {
    const page = show([welch]);
    const all = page.querySelectorAll(".rep-point").length;
    expect(screen.getByRole("status").textContent).toContain(`Still open: ${all} points`);
    fireEvent.click(tickOf(points.people.name));
    expect(screen.getByRole("status").textContent).toContain(`Still open: ${all - 1} points`);
    const people = point(points.people.name);
    expect(people.textContent).not.toContain(points.people.what);
    expect(people.textContent).toContain(toReportText.en.facts.notDescribed);
    fireEvent.click(tickOf(points.people.name));
    expect(point(points.people.name).textContent).toContain(points.people.what);
  });

  it("says that the thesis is not ready by it once everything is ticked", () => {
    const first = Object.fromEntries(Object.keys(points).map((id) => [id, "2026-12-28T10:00:00.000Z"]));
    show([welch], first);
    const said = screen.getByRole("status").textContent!;
    expect(said).toContain(notReady);
    // What the results do not show stays on the page beside it.
    expect(screen.getByText(toReportText.en.lacking, { exact: false }).textContent).toContain(points.people.name);
    expect(said).not.toContain("Still open");
  });

  it("keeps a point under the hand that ticks it while only open ones are shown", () => {
    show([welch], { ethics: "2026-12-28T10:00:00.000Z" });
    fireEvent.click(screen.getByRole("checkbox", { name: onlyOpen }));
    expect(screen.queryByRole("heading", { level: 3, name: points.ethics.name })).toBeNull();
    fireEvent.click(tickOf(points.when.name));
    expect(point(points.when.name)).toBeTruthy();
  });

  it("leads from the top to a point without a saved result, also while only open ones are shown", () => {
    show([welch], { people: "2026-12-28T10:00:00.000Z" });
    fireEvent.click(screen.getByRole("checkbox", { name: onlyOpen }));
    fireEvent.click(screen.getByRole("button", { name: points.people.name }));
    expect(tickOf(points.people.name)).toHaveFocus();
  });

  it("asks to look again after later results, and one press settles it", () => {
    show([welch], { tests: "2026-12-19T10:00:00.000Z" });
    expect(tickOf(points.tests.name)).toBeChecked();
    expect(point(points.tests.name).textContent).toContain("were calculated later");
    fireEvent.click(within(point(points.tests.name)).getByRole("button", { name: stillFine }));
    expect(point(points.tests.name).textContent).not.toContain("were calculated later");
  });

  it("leads to the place in the app, and says which point a link belongs to", () => {
    show([welch]);
    const link = within(point(points.design.name)).getByRole("button", { name: go.prepare });
    expect(link).toHaveAccessibleDescription(points.design.name);
    fireEvent.click(link);
    expect(onOpen).toHaveBeenCalledWith("prepare");
  });

  it("says that it did not look into files of SPSS and scripts, and claims nothing about them", () => {
    const spss: OutputItem = { id: "s", kind: "spss", title: null, addedAt: "x", output: { fileName: "old.spv", version: "20.0", parts: [] } };
    const script: OutputItem = { id: "r", kind: "script", title: null, addedAt: "x", code: "1", result: { blocks: [] } as never };
    const { unread } = toReportText.en;
    expect(show([welch]).textContent).not.toContain("not looked into");
    cleanup();
    expect(show([spss, { ...spss, id: "s2" }, script]).textContent).toContain(unread(2, 1));
    expect(unread(2, 1)).toContain("files of SPSS (2), scripts of R (1).");
    cleanup();
    expect(show([welch, spss]).textContent).toContain(unread(1, 0));
    expect(point(points.people.name).textContent).toContain("None of your analyses here describes who took part");
  });

  it.each(["en", "ar"] as const)("works without a result, and names its sources (%s)", (locale) => {
    const page = show([], {}, locale);
    expect(page.textContent).toContain(toReportText[locale].noResults);
    fireEvent.click(screen.getByRole("button", { name: toReportText[locale].sources }));
    expect(page.textContent).toContain("https://doi.org/10.1007/s11606-021-06737-1");
    expect(page.textContent).toContain(toReportText[locale].sourcesNote);
    if (locale === "en") expect(noResults).toBe(toReportText.en.noResults);
  });
});
