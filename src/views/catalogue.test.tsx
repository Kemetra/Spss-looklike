import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { KINDS } from "./analysisChoices";
import { CATALOGUE, COLUMNS, GROUPS, kindsOf, recentKinds, rememberKind, search, starredKinds, type GroupId } from "./catalogue";
import { GUIDE } from "./catalogueGuide";
import { CataloguePanel } from "./CataloguePanel";
import { lastPlace } from "./lastPlace";

afterEach(() => void (lastPlace.filter = ""));

beforeEach(() => localStorage.clear());

describe("the list of analyses", () => {
  it("shows every analysis exactly once", () => {
    expect(COLUMNS.flat().flatMap(kindsOf).sort()).toEqual([...KINDS].sort());
    expect(COLUMNS.flat().sort()).toEqual((Object.keys(GROUPS) as GroupId[]).sort());
  });

  it("puts first what has just the words that were written", () => {
    for (const [words, kind] of [["t-test", "compare_groups"], ["اختبار ت", "compare_groups"], ["one-sample t", "known_number"], ["ت المترابطة", "repeated"]] as const) expect([words, search(words)[0]]).toEqual([words, kind]);
  });

  it("names everything in both languages, and no two alike", () => {
    for (const at of [0, 1]) expect(new Set(KINDS.map((k) => CATALOGUE[k].name[at])).size).toBe(KINDS.length);
    for (const k of KINDS) {
      expect(CATALOGUE[k].name[0]).not.toMatch(/[\u0600-\u06ff]/);
      expect(CATALOGUE[k].name[1]).toMatch(/[\u0600-\u06ff]/);
    }
  });

  it.each([
    ["anova", "compare_groups"],
    ["T-Test", "compare_groups"],
    ["انحدار", "regression"],
    ["الانحدار اللوجستي", "logistic"],
    ["الفا", "reliability"],
    ["ألفا", "reliability"],
    ["وساطه", "mediation"],
    ["معدل", "moderation"],
    ["smartpls", "pls"],
    ["amos", "sem"],
    ["التوكيدي", "sem"],
    ["ويلكوكسون", "repeated"],
    ["كا2", "association"],
    ["chi-square", "association"],
  ])("finds %s", (typed, kind) => expect(search(typed)).toContain(kind));

  it("puts a name before an explanation, and finds nothing for nothing", () => {
    expect(search("انحدار")[0]).toBe("regression");
    expect(search("   ")).toEqual([]);
    expect(search("زرافة")).toEqual([]);
  });

  it("remembers the last five, the newest first", () => {
    for (const k of ["regression", "pls", "regression", "sem", "raters", "descriptives", "reliability"] as const) rememberKind(k);
    expect(recentKinds()).toEqual(["reliability", "descriptives", "raters", "sem", "regression"]);
    localStorage.setItem("thesis-studio-recent-analyses", '["gone","pls"]');
    expect(recentKinds()).toEqual(["pls"]);
    localStorage.setItem("thesis-studio-recent-analyses", "{broken");
    expect(recentKinds()).toEqual([]);
  });

  it("opens an analysis from the list, from the search and with Enter", () => {
    const onPick = vi.fn();
    render(<I18nProvider initialLocale="ar"><CataloguePanel onPick={onPick} /></I18nProvider>);
    const survey = screen.getByRole("region", { name: "الاستبيان والمحكمون" });
    fireEvent.click(within(survey).getByRole("button", { name: /^ثبات الاستبيان/ }));
    expect(onPick).toHaveBeenLastCalledWith("reliability");
    const box = screen.getByRole("searchbox", { name: "ابحث عن تحليل" });
    fireEvent.change(box, { target: { value: "anova" } });
    expect(screen.queryByRole("region", { name: "الاستبيان والمحكمون" })).toBeNull();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onPick).toHaveBeenLastCalledWith(search("anova")[0]);
    fireEvent.change(box, { target: { value: "زرافة" } });
    expect(screen.getByRole("status")).toHaveTextContent("لا يوجد تحليل بهذا الاسم");
  });

  it("keeps what was starred at the top, and lets it go again", () => {
    const { unmount } = render(<I18nProvider initialLocale="en"><CataloguePanel onPick={vi.fn()} /></I18nProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Favourite: Factors and one result" }));
    expect(starredKinds()).toEqual(["regression"]);
    unmount();
    render(<I18nProvider initialLocale="en"><CataloguePanel onPick={vi.fn()} /></I18nProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Favourite: Factors and one result", pressed: true }));
    expect(starredKinds()).toEqual([]);
  });

  it("says of every analysis what it needs and gives, in both languages", () => {
    for (const kind of KINDS) {
      const [en, ar] = [0, 1].map((at) => Object.values(GUIDE[kind]).map((pair) => pair[at]));
      expect(en.every((x) => x.trim() && !/[\u0600-\u06ff]/.test(x)), kind).toBe(true);
      expect(ar.every((x) => /[\u0600-\u06ff]/.test(x)), kind).toBe(true);
    }
  });
});
