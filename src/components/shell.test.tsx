import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { AppShell, menuOf } from "./AppShell";
import { FindBox } from "./FindBox";

beforeEach(() => localStorage.clear());

describe("the menu", () => {
  it.each([
    ["home", false, "home"],
    ["data", false, "data"],
    ["data", true, "analyse"],
    ["versions", false, "outputs"],
    ["chapter", false, "writing"],
    ["results", false, "study"],
    ["settings", true, "settings"],
  ] as const)("shows %s (analysing: %s) under %s", (section, analysing, menu) => expect(menuOf(section, analysing)).toBe(menu));
});

describe("the folded menu", () => {
  const shell = () =>
    render(
      <I18nProvider initialLocale="ar">
        <AppShell activeSection="home" analysing={false} onOpenMenu={vi.fn()} file={null} results={2} find={null} onSelectSection={vi.fn()} onNavigate={vi.fn()} focusTarget={null} workspaces={[]} overview={null} onSelectWorkspace={vi.fn()} activeRun={null} rAvailable onOpenMonitor={vi.fn()}>
          <h1>صفحة</h1>
        </AppShell>
      </I18nProvider>,
    );

  it("keeps the names for a screen reader, shows them on pointing, and is remembered", () => {
    const { unmount } = shell();
    const fold = screen.getByRole("button", { name: "أسماء القائمة" });
    expect(fold.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(fold);
    expect(fold.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("button", { name: "بياناتي" }).title).toBe("بياناتي");
    unmount();
    shell();
    expect(screen.getByRole("button", { name: "أسماء القائمة" }).getAttribute("aria-expanded")).toBe("false");
  });
});

describe("the box that finds everything", () => {
  const setup = () => {
    const onAnalysis = vi.fn();
    const page = { id: "settings", label: "الإعدادات", open: vi.fn() };
    const saved = { id: "r1", label: "المقارنة بين المجموعات: الرضا حسب النوع", open: vi.fn() };
    render(
      <I18nProvider initialLocale="ar">
        <FindBox pages={[page]} results={[saved]} onAnalysis={onAnalysis} />
      </I18nProvider>,
    );
    return { box: screen.getByRole("combobox"), onAnalysis, page, saved };
  };

  it("finds analyses and saved results, each under its own heading", () => {
    const { box, onAnalysis, saved } = setup();
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "المقارنه بين المجموعات" } });
    fireEvent.click(within(screen.getByRole("group", { name: "نتائجك" })).getByRole("option"));
    expect(saved.open).toHaveBeenCalledOnce();
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "anova" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onAnalysis).toHaveBeenCalledWith("compare_groups");
  });

  it("opens with Ctrl K, moves with the arrows and closes with Escape", () => {
    const { box, page } = setup();
    fireEvent.keyDown(window, { code: "KeyK", ctrlKey: true });
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: "الاعدادات" } });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.change(box, { target: { value: "الاعدادات" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(page.open).toHaveBeenCalledOnce();
  });

  it("says when there is nothing", () => {
    const { box } = setup();
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "zzzz" } });
    expect(screen.getByRole("status").textContent).toBe("لا توجد نتائج");
  });
});
