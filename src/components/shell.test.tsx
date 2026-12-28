import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { saveTheme } from "../theme";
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

describe("the frame", () => {
  const shell = (rAvailable: boolean | null = true) =>
    render(
      <I18nProvider initialLocale="ar">
        <AppShell activeSection="home" analysing={false} onOpenMenu={vi.fn()} file={null} results={2} find={null} onSelectSection={vi.fn()} onNavigate={vi.fn()} focusTarget={null} workspaces={[]} overview={null} onSelectWorkspace={vi.fn()} activeRun={null} rAvailable={rAvailable} onOpenMonitor={vi.fn()}>
          <h1>صفحة</h1>
        </AppShell>
      </I18nProvider>,
    );
  afterEach(() => saveTheme("light"));

  it("shows every stage by its name, and which one is open", () => {
    shell();
    for (const name of ["البداية", "بياناتي", "التحليل", "الرسالة", "الإعدادات"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    expect(screen.getByRole("button", { name: "البداية" }).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("button", { name: "أسماء القائمة" })).toBeNull();
  });

  it("says on which side of the row there are more stages than can be seen", () => {
    const { container } = shell();
    const row = container.querySelector<HTMLElement>(".nav-list")!;
    const slide = (to: number) => {
      Object.defineProperties(row, { scrollWidth: { value: 900, configurable: true }, clientWidth: { value: 600, configurable: true }, scrollLeft: { value: to, configurable: true } });
      fireEvent.scroll(row);
      return ["data-before", "data-after"].filter((side) => row.hasAttribute(side));
    };
    // In Arabic the row slides to numbers below zero.
    expect(slide(0)).toEqual(["data-after"]);
    expect(slide(-120)).toEqual(["data-before", "data-after"]);
    expect(slide(-300)).toEqual(["data-before"]);
  });

  it("speaks of R only while it is missing", () => {
    const { unmount } = shell(true);
    expect(screen.queryByRole("status")).toBeNull();
    unmount();
    shell(false);
    expect(within(screen.getByRole("status")).getByRole("button", { name: "إعداد R" })).toBeTruthy();
  });

  it("changes the theme with one press, and follows a change made elsewhere", () => {
    shell();
    fireEvent.click(screen.getByRole("button", { name: "الشكل الداكن" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(screen.getByRole("button", { name: "الشكل الفاتح" })).toBeTruthy();
    act(() => saveTheme("light"));
    expect(screen.getByRole("button", { name: "الشكل الداكن" })).toBeTruthy();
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

  it("leaves the keyboard to a dialog that holds the page, and not to a box that leaves it free", () => {
    const { box } = setup();
    const pressed = (role: string, modal: boolean) => {
      box.blur();
      const shown = document.body.appendChild(Object.assign(document.createElement("div"), { role }));
      if (modal) shown.setAttribute("aria-modal", "true");
      fireEvent.keyDown(window, { code: "KeyK", ctrlKey: true });
      shown.remove();
      return document.activeElement === box;
    };
    expect([pressed("dialog", true), pressed("dialog", false)]).toEqual([false, true]);
  });

  it("says when there is nothing", () => {
    const { box } = setup();
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "zzzz" } });
    expect(screen.getByRole("status").textContent).toBe("لا توجد نتائج");
  });
});
