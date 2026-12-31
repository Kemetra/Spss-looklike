import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NO_CHOICES, isDrawn, readDetails, readSession, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { isClear } from "./chosenSettings";
import { DetailsPicker } from "./DetailsPicker";
import { FIML_LINE, byFormula, keepsEveryone, peopleKept } from "./everyoneCounts";
import { findingsOf, testKey, testName } from "./findings";
import { buildMethod } from "./methodReport";
import { modelChecks } from "./modelChecks";
import type { AnalysisItem } from "./outputs";
import { sourcesOf } from "./references";
import made from "./testData/everyone.json";
import { vivaQuestions } from "./viva";

const { kept, few, usual } = structuredClone(made) as unknown as Record<string, DataAnalysisResult>;
const LOCALES = ["en", "ar"] as const;
const clean = (s: string) => s.replace(/[\u200e\u200f]/g, "").replace(/\u00a0/g, " ");
const saidIn = (r: DataAnalysisResult, locale: "ar" | "en") => {
  const { paragraphs, footnotes, cautions = [] } = buildReport(r, locale);
  return clean([...paragraphs, ...footnotes, ...cautions].join("\n"));
};
const model: Choices = { ...NO_CHOICES, kind: "sem" };

describe("keeping everybody who answered an item, as a choice", () => {
  it("is off until somebody asks for it, and a saved study without it opens as before", () => {
    expect(NO_CHOICES.everyone).toBe(false);
    expect(readDetails(model)).toBeNull();
    const older: Partial<Choices> = { ...model };
    delete older.everyone;
    const saved = { v: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "s", columns: [], choices: older, showResult: true, autoUpdate: true, savedAt: "2026-01-01T00:00:00Z" };
    expect(readSession(saved)?.choices.everyone).toBe(false);
    expect(readSession({ ...saved, choices: { ...older, everyone: true } })?.choices.everyone).toBe(true);
    expect(readSession({ ...saved, choices: { ...older, everyone: "yes" } })).toBeNull();
  });

  it("goes into the request of a covariance model alone, and draws no samples", () => {
    const asked = { ...model, everyone: true, manySamples: true, corrected: true, seed: "x" };
    expect(readDetails(asked)).toEqual({ everyone: true });
    expect(isDrawn(asked)).toBe(false);
    expect(readDetails({ ...asked, ordered: true })).toEqual({ ordered: true });
    expect(readDetails({ ...model, kind: "pls", everyone: true })).toBeNull();
    expect(isDrawn({ ...model, kind: "pls", everyone: true })).toBe(true);
  });

  it("stands in the settings, and says why it cannot go with an order", () => {
    const Page = () => {
      const [choices, set] = useState(model);
      return <DetailsPicker choices={choices} change={(patch) => set((old) => ({ ...old, ...patch }))} />;
    };
    localStorage.setItem("thesis-studio-locale", "en");
    render(<I18nProvider><Page /></I18nProvider>);
    const keep = screen.getByRole<HTMLInputElement>("radio", { name: /Keep everybody/ });
    const leave = screen.getByRole<HTMLInputElement>("radio", { name: /Leave out who has one/ });
    expect(leave.checked).toBe(true);
    fireEvent.click(keep);
    expect(keep.checked).toBe(true);
    expect(screen.queryByText("Number of resamples")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /As an order/ }));
    expect(screen.getByText(/only people who answered every item count/)).toBeTruthy();
    expect([keep.matches(":disabled"), keep.checked, leave.checked]).toEqual([true, false, true]);
    fireEvent.click(screen.getByRole("radio", { name: /As numbers/ }));
    expect(keep.checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Back to the usual settings/ }));
    expect(leave.checked).toBe(true);
  });
});

describe("a result that kept everybody", () => {
  it("is known from its request, and another result is not", () => {
    expect([kept, few, usual].map(keepsEveryone)).toEqual([true, true, false]);
    expect([kept, usual].map(byFormula)).toEqual([true, false]);
    expect(keepsEveryone({ ...kept, details: { everyone: true, ordered: undefined }, analysis: "pls" })).toBe(false);
  });

  it("counts people honestly: whole, with gaps, and with no answer at all", () => {
    expect(peopleKept(kept)).toEqual({ used: 400, whole: 246, some: 154, none: 0 });
    const lost = { ...kept, rowsTotal: 430 };
    expect(peopleKept(lost).none).toBe(30);
    expect(saidIn(lost, "en")).toContain("counted: 400 (every item: 246; some items: 154). Answered none of them, and not counted: 30.");
    expect(saidIn(lost, "ar")).toContain("ومن لم يجب عن أي فقرة منه، وهم خارج الحساب: 30.");
    // More than 5% have no answer at all, and nobody was “left out for missing answers”.
    expect(saidIn(lost, "en")).toContain("30 rows, more than 5%, have no answer to any item of this model.");
    for (const r of [kept, few, lost]) {
      expect(saidIn(r, "en")).not.toMatch(/left out for missing|were left out/i);
      expect(saidIn(r, "ar")).not.toMatch(/المستبعد لنقص|تم استبعاد/);
    }
    expect(saidIn(usual, "en")).toContain("Left out for missing answers: 154.");
  });

  it("says which way was used, what it takes for granted, and that nobody was drawn again", () => {
    for (const locale of LOCALES) {
      const report = buildReport(kept, locale);
      expect(report.how?.some(([, v]) => clean(v).includes("(FIML)"))).toBe(true);
      expect(report.how?.some(([k]) => /Bootstrap|إعادة المعاينة/.test(k))).toBe(false);
      const text = saidIn(kept, locale);
      expect(text).toContain(FIML_LINE);
      expect(text).toContain("n / (n − 1)");
      expect(text).toMatch(locale === "en" ? /missing at random/ : /Missing at random/);
      expect(text).not.toMatch(/number of people minus one|عدد الأشخاص ناقص واحد|5000/);
      expect(report.tables.some((t) => t.of?.id === "sem_people")).toBe(true);
      // No name of a table, a row or a column without words.
      for (const t of report.tables) expect([t.title, ...t.headers, ...t.rows.map((r) => r[0])].join(" ")).not.toMatch(/sem_|nothing_missing|some_missing|\beveryone\b|sd_n/);
    }
    expect(modelChecks(kept).map((c) => c[0]).join(" ")).toContain("because of the very answer that is missing");
    expect(modelChecks(usual).map((c) => c[0]).join(" ")).not.toContain("the very answer");
  });

  it("names two items that few people answered together", () => {
    expect(saidIn(few, "en")).toContain("Few people answered both “x1” and “y3”: 9% of those who count.");
    expect(saidIn(few, "ar")).toContain("9%");
    expect(saidIn(kept, "en")).not.toContain("Few people answered both");
  });

  it("goes by p, for an arrow and for a route", () => {
    const found = findingsOf(kept, "en");
    const route = found.find((f) => f.key === "indirect:L1|L2|L3")!;
    expect(route.clear).toBe(true);
    expect(isClear(kept, 0.1, 0.2, 0.2)).toBe(false);
    const report = buildReport(kept, "en");
    expect(clean(report.paragraphs.join("\n"))).toContain("Indirect routes with p below .05: X → M → Y");
    expect(clean(report.paragraphs.join("\n"))).toContain("There is no sufficient evidence of a relationship here: X → Y");
  });

  it("is said in the method, and the caution about people left out names only those without any answer", () => {
    const item = (r: DataAnalysisResult) => ({ id: "a", kind: "analysis", createdAt: "", starred: false, note: "", result: r }) as unknown as AnalysisItem;
    const method = (r: DataAnalysisResult, locale: "ar" | "en") => clean(JSON.stringify(buildMethod([item(r)], locale).blocks));
    expect(method(kept, "en")).toContain("Everybody who answered at least one item of the model was kept");
    expect(method(kept, "ar")).toContain("بقي في الحساب كل من أجاب عن فقرة واحدة على الأقل");
    expect(method(usual, "en")).not.toContain("information maximum likelihood (Enders");
    const none = { ...kept, rowsTotal: kept.rowsUsed + 100 };
    expect(saidIn(none, "en")).toContain("100 rows, more than 5%, have no answer to any item of this model.");
    expect(saidIn(none, "en")).not.toContain("rows were left out");
    expect(saidIn({ ...usual, rowsTotal: usual.rowsUsed + 100 }, "en")).toContain("More than 5% of the rows were left out: 100 of");
  });

  it("has its own name as a test and its own source", () => {
    expect(testKey(kept)).toBe("sem_everyone");
    expect(testName(kept, "en")).toContain("full information maximum likelihood (FIML)");
    expect(sourcesOf(kept)).toContain("enders");
    expect(sourcesOf(usual)).not.toContain("enders");
  });

  it("has a report page without the numbers that this way does not give", () => {
    for (const locale of LOCALES) {
      const { printout } = buildReport(kept, locale, true);
      const text = JSON.stringify(printout);
      const titles = printout!.tables.map((t) => clean(t.title));
      for (const [en, ar] of [["Settings of the calculation", "إعدادات الحساب"], ["Who answered each item", "من أجاب عن كل فقرة"], ["Fit of the model: all measures", "مطابقة النموذج: كل المؤشرات"], ["Loadings", "تشبعات الفقرات"]]) expect(titles).toContain(locale === "en" ? en : ar);
      expect(text).toContain("(FIML)");
      expect(text).not.toMatch(/casewise|N − 1|Fisher scoring|[Bb]ootstrap|Huber|undefined|NaN|MLR/);
    }
  });

  it("gives a line of lavaan that joins no results by itself, and says when the first item was replaced", () => {
    expect(FIML_LINE).toBe('sem(model, data, missing = "fiml", auto.cov.y = FALSE)');
    const turned = { ...kept, notes: [...kept.notes, { code: "other_first_item", detail: { key: "L1|V2", names: ["X", "x2"] } }] };
    expect(saidIn(turned, "en")).toContain("written first: sem(model");
    expect(saidIn(turned, "ar")).toContain("بشرط كتابة الفقرة");
    expect(saidIn(kept, "en")).not.toContain("is written first");
  });

  it("says when the normal shape could not be looked at", () => {
    const unseen = { ...kept, notes: [...kept.notes, { code: "shape_unseen", detail: { key: "", names: [] } }] };
    expect(modelChecks(unseen).map((c) => c[0]).join(" ")).toMatch(/Could not be looked for in these data: .*not normally distributed together/);
    expect(modelChecks(unseen).map((c) => c[1]).join(" ")).toContain("التوزيع الطبيعي");
    expect(modelChecks(kept).map((c) => c[0]).join(" ")).not.toContain("normally distributed");
  });

  it("never says 0% of those who count", () => {
    const rare = { ...few, notes: few.notes.map((n) => (n.code === "few_together" ? { ...n, detail: { ...n.detail, key: "V1|V9|0" } } : n)) };
    expect(saidIn(rare, "en")).toContain("“y3”: less than 1% of those who count.");
    expect(saidIn(rare, "ar")).toContain("أقل من 1%");
  });

  it("is no gap of the method, and the viva room asks what it takes for granted", () => {
    const none = { ...kept, rowsTotal: kept.rowsUsed + 3 };
    const item = { id: "a", kind: "analysis", createdAt: "", starred: false, note: "", result: none } as unknown as AnalysisItem;
    for (const locale of LOCALES) {
      expect(clean(JSON.stringify(buildMethod([item], locale).blocks))).not.toMatch(/had answers in the columns|من لديه إجابات في الأعمدة/);
      const asked = clean(JSON.stringify(vivaQuestions([item], null, locale)));
      expect(asked).toMatch(locale === "en" ? /You kept people who skipped some items/ : /أبقيت في الحساب من تركوا بعض الفقرات/);
      expect(asked).not.toMatch(/Why those cases were left out|لماذا استُبعدت هذه الحالات/);
    }
  });

  it("explains the errors of its own in both languages", () => {
    for (const locale of LOCALES) expect(explainError("data_error|too_many_gaps|", locale)).toMatch(locale === "en" ? /^Too few people answered these items together/ : /^عدد من أجابوا عن هذه الفقرات معًا قليل/);
    for (const locale of LOCALES) for (const code of ["never_together", "overlap_too_small"]) expect(explainError(`data_error|${code}|“x1”, “x2”`, locale)).toMatch(/: “x1”, “x2”$/);
  });
});
