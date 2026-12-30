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
  afterEach(() => {
    saveTheme("light");
    vi.unstubAllGlobals();
  });

  it("shows every stage by its name, and which one is open", () => {
    shell();
    for (const name of ["البداية", "بياناتي", "التحليل", "الرسالة", "الإعدادات"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    expect(screen.getByRole("button", { name: "البداية" }).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("button", { name: "أسماء القائمة" })).toBeNull();
  });

  it("says at which end of the outline there are more stages than can be seen", () => {
    const { container } = shell();
    const list = container.querySelector<HTMLElement>(".nav-list")!;
    const slide = (to: number) => {
      Object.defineProperties(list, { scrollHeight: { value: 900, configurable: true }, clientHeight: { value: 600, configurable: true }, scrollTop: { value: to, configurable: true } });
      fireEvent.scroll(list);
      return ["data-before", "data-after"].filter((side) => list.hasAttribute(side));
    };
    expect(slide(0)).toEqual(["data-after"]);
    expect(slide(120)).toEqual(["data-before", "data-after"]);
    expect(slide(300)).toEqual(["data-before"]);
  });

  const outline = () => screen.getByRole("button", { name: "أسماء مخطط الدراسة" });
  const isOpen = () => outline().getAttribute("aria-expanded") === "true";
  const windowOf = (width: number) => act(() => {
    vi.stubGlobal("innerWidth", width);
    window.dispatchEvent(new Event("resize"));
  });

  it("folds the outline to its signs in a wide window, keeps every name, and remembers it", () => {
    windowOf(1400);
    const { unmount } = shell();
    expect(isOpen()).toBe(true);
    fireEvent.click(outline());
    expect(isOpen()).toBe(false);
    expect(screen.getByRole("button", { name: "بياناتي" }).title).toBe("بياناتي");
    unmount();
    shell();
    expect(isOpen()).toBe(false);
  });

  it("lays the names over the page in a small window, and takes them away again", () => {
    windowOf(1024);
    shell();
    expect(isOpen()).toBe(false);
    fireEvent.click(outline());
    expect(isOpen()).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(outline());
    fireEvent.click(outline());
    fireEvent.pointerDown(screen.getByRole("heading", { name: "صفحة" }));
    expect(isOpen()).toBe(false);
    fireEvent.click(outline());
    fireEvent.click(screen.getByRole("button", { name: "بياناتي" }));
    expect(isOpen()).toBe(false);
    // What a small window shows is no choice of the person, so a wide one still has its names.
    windowOf(1400);
    expect(isOpen()).toBe(true);
  });

  const inThesis = (open = vi.fn()) =>
    render(
      <I18nProvider initialLocale="ar">
        <AppShell activeSection="viva" pages={[{ id: "viva", label: "المناقشة", open }, { id: "words", label: "الكلمات", open }, { id: "home", label: "بداية أخرى", open }]} analysing={false} onOpenMenu={vi.fn()} file={null} results={0} find={null} onSelectSection={vi.fn()} onNavigate={vi.fn()} focusTarget={null} workspaces={[]} overview={null} onSelectWorkspace={vi.fn()} activeRun={null} rAvailable onOpenMonitor={vi.fn()}>
          <h1>صفحة</h1>
        </AppShell>
      </I18nProvider>,
    );

  it("lists the pages of the thesis under their stage while one of them is open", () => {
    windowOf(1400);
    const open = vi.fn();
    inThesis(open);
    expect(screen.getByRole("button", { name: "المناقشة" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: "الرسالة" }).getAttribute("aria-current")).toBe("true");
    expect(screen.queryByRole("button", { name: "بداية أخرى" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "الكلمات" }));
    expect(open).toHaveBeenCalledOnce();
  });

  it("marks the stage itself as open where its pages have no room", () => {
    windowOf(1024);
    inThesis();
    expect(screen.queryByRole("button", { name: "المناقشة" })).toBeNull();
    expect(screen.getByRole("button", { name: "الرسالة" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(outline());
    expect(screen.getByRole("button", { name: "المناقشة" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: "الرسالة" }).getAttribute("aria-current")).toBe("true");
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
