import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ModelExplorer } from "../components/model/ModelExplorer";
import { I18nProvider } from "../i18n";
import { CataloguePanel } from "./CataloguePanel";
import { HomeView } from "./HomeView";
import type { ModelView } from "./modelView";
import { lastPlace } from "./lastPlace";

afterEach(() => void (lastPlace.filter = ""));

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("the start page", () => {
  const show = (data: object | null) => {
    const openSample = vi.fn();
    const onOpen = vi.fn();
    const { container } = render(
      <I18nProvider initialLocale="en">
        <HomeView
          analysis={{ data, offer: null, busy: null, farPlace: null, restore: vi.fn(), openSample } as never}
          outputs={{ items: [], chapter: null, shelf: { all: [], open: null } } as never}
          planning={{ library: [] } as never}
          theses={{ can: false } as never}
          onOpen={onOpen}
          onChooser={vi.fn()}
          onOpenFile={vi.fn()}
          onTemplate={vi.fn()}
        />
      </I18nProvider>,
    );
    return { container, openSample, onOpen };
  };

  it("has one strong button without a file, and it opens a file", () => {
    const { container, openSample, onOpen } = show(null);
    const strong = container.querySelectorAll(".btn-primary");
    expect([...strong].map((b) => b.textContent)).toEqual(["Open a file"]);
    fireEvent.click(strong[0]);
    expect(onOpen).toHaveBeenLastCalledWith("data");
    fireEvent.click(screen.getByRole("button", { name: "Try a sample questionnaire" }));
    expect(openSample).toHaveBeenCalledWith("en");
  });

  it("has one strong button with a file, and it goes on with the analysis", () => {
    const { container } = show({ fileName: "answers.csv", columns: [] });
    expect([...container.querySelectorAll(".btn-primary")].map((b) => b.textContent)).toEqual(["Continue the analysis"]);
  });
});

describe("the catalogue", () => {
  it.each([
    ["en", "Start from your question", "Does … differ by …?"],
    ["ar", "ابدأ من سؤالك", "هل توجد فروق في … حسب …؟"],
  ] as const)("offers the plain questions as ways in (%s)", (locale, label, question) => {
    const onPick = vi.fn();
    render(<I18nProvider initialLocale={locale}><CataloguePanel onPick={onPick} /></I18nProvider>);
    const ways = screen.getByRole("list", { name: label });
    const buttons = within(ways).getAllByRole("button");
    expect(buttons).toHaveLength(6);
    fireEvent.click(buttons.find((b) => b.textContent === question)!);
    expect(onPick).toHaveBeenCalledWith("compare_groups");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "anova" } });
    expect(screen.queryByRole("list", { name: label })).toBeNull();
  });
});

describe("the arrows of a model", () => {
  const n = (value: number) => ({ value, text: value.toFixed(2) });
  const axis = (name: string) => ({ name, makes: false, facts: [], items: [] });
  const view: ModelView = {
    axes: ["A", "B", "C", "D"].map(axis),
    // The p-values say the opposite of the intervals, so that only the intervals can be behind the lines.
    changes: [],
    arrows: [
      { from: 0, to: 1, estimate: { ...n(0.4), low: n(0.2), high: n(0.6) }, clear: false, facts: [] },
      { from: 0, to: 2, estimate: { ...n(0.1), low: n(-0.1), high: n(0.3) }, clear: true, facts: [] },
      { from: 0, to: 3, estimate: n(0.5), clear: true, facts: [] },
    ],
    joined: [],
    routes: [],
    fit: [],
  };
  const show = (shown = view) => render(<I18nProvider initialLocale="en"><ModelExplorer view={shown} name="A model" /></I18nProvider>);
  const arrow = (name: string) => screen.getByRole("button", { name: new RegExp(`^A to ${name}`) });
  const panel = () => screen.getByRole("complementary", { name: "Numbers of what is chosen" });

  it("are dashed where the interval includes zero, and the legend says so", () => {
    show();
    const dashes = ["B", "C", "D"].map((name) => arrow(name).querySelector("path:not([data-screen])")!.getAttribute("stroke-dasharray"));
    expect(dashes).toEqual([null, "7 5", null]);
    expect(panel()).toHaveTextContent("Not enough evidence: the interval includes zero.");
    expect(panel()).toHaveTextContent("An arrow without an interval goes by its p-value");
    cleanup();
    show({ ...view, arrows: view.arrows.slice(0, 2) });
    expect(panel()).not.toHaveTextContent("without an interval");
  });

  it("draw their interval beside them, and only where there is one", () => {
    show();
    fireEvent.click(arrow("B"));
    expect(panel().querySelector(".claim-mark")).toHaveTextContent("95% CI [0.20, 0.60]");
    fireEvent.click(arrow("D"));
    expect(panel()).toHaveTextContent("0.50");
    expect(panel().querySelector(".claim-mark")).toBeNull();
  });
});
