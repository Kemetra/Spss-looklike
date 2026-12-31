import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { drawStructure, on } from "../components/StructureDiagram";
import { ReportFigures } from "../components/ReportFigures";
import { I18nProvider } from "../i18n";
import type { DataAnalysisResult, DataColumn, DatasetSummary, ReportFigure, Structure } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, readSession, sideBySide, withoutConstruct, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { sourceOf } from "./joinedFit";
import { twoModels } from "./joinedModels";
import { modelView } from "./modelView";
import type { AnalysisItem } from "./outputs";
import { StructurePicker } from "./StructurePicker";
import made from "./testData/twoMediators.json";

type Drawn = Extract<ReportFigure, { type: "structure" }>;
const { apart, joined, ordered } = structuredClone(made) as unknown as Record<string, DataAnalysisResult>;
const LOCALES = ["en", "ar"] as const;
const NAMES = ["X", "M", "N", "Y"];
const PATHS: Choices["paths"] = [[0, 1], [0, 2], [1, 3], [2, 3]];
const clean = (s: string) => s.replace(/[\u200e\u200f]/g, "").replace(/\u00a0/g, " ");

const columns: DataColumn[] = NAMES.flatMap((a, i) => [1, 2, 3].map((n) => ({
  key: `V${i * 3 + n}`, name: `${a} ${n}`, description: null, kind: "numeric" as const, valid: 40, missing: 0, distinct: 5, strayText: [], categorical: false, labelled: false, suspectCodes: [],
  answers: [1, 2, 3, 4, 5].map((value) => ({ value, text: `${value}`, count: 8 })), origin: null,
})));
const data: DatasetSummary = { token: "t", sha256: "s", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [], columns };
const model: Choices = { ...NO_CHOICES, kind: "sem", constructs: NAMES.map((name, i) => ({ name, items: [1, 2, 3].map((n) => `V${i * 3 + n}`), formative: false })), paths: PATHS };
const asked = (patch: Partial<Choices>) => readChoices(data, { ...model, ...patch }).request?.structure as Structure;

describe("two axes that stand side by side", () => {
  it("are those that arrows lead to, with no way from one to the other", () => {
    expect(sideBySide(PATHS, 4)).toEqual([[1, 2]]);
    expect(sideBySide([...PATHS, [1, 2]], 4)).toEqual([]);
    expect(sideBySide([[0, 1], [1, 2], [2, 3]], 4)).toEqual([]);
    expect(sideBySide([[0, 1], [0, 2], [0, 3]], 4)).toEqual([[1, 2], [1, 3], [2, 3]]);
    expect(sideBySide([], 4)).toEqual([]);
  });

  it("go into the question only while they do, and a question without them is the one of before", () => {
    expect("rests" in asked({})).toBe(false);
    expect(asked({ rests: [[2, 1]] }).rests).toEqual([[1, 2]]);
    expect("rests" in asked({ rests: [[2, 1]], paths: [...PATHS, [1, 2]] })).toBe(false);
    expect("rests" in asked({ rests: [[1, 2]], kind: "pls" })).toBe(false);
    expect("rests" in asked({ rests: [[1, 2]], kind: "method_bias" })).toBe(false);
  });

  it("keep their places when another axis goes, and go with their own", () => {
    expect(withoutConstruct({ ...model, rests: [[1, 2]] }, 0).rests).toEqual([[0, 1]]);
    expect(withoutConstruct({ ...model, rests: [[1, 2]] }, 2).rests).toEqual([]);
  });

  it("are kept with the work, which opens as before when it was saved without them", () => {
    const work = (choices: object) => readSession({ v: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "s", columns: columns.map((c) => c.name), choices, showResult: true, autoUpdate: true, savedAt: "2026-01-01T00:00:00Z" });
    expect(work({ ...model, rests: [[1, 2]] })?.choices.rests).toEqual([[1, 2]]);
    const older: Partial<typeof model> = { ...model };
    delete older.rests;
    expect(work(older)?.choices.rests).toEqual([]);
    for (const rests of [[[1, 9]], [[1, 1]], [[1]], "M"]) expect(work({ ...model, rests })).toBeNull();
  });

  it("are ticked under the arrows, seen on the drawing, and can be taken back", () => {
    let now = model;
    const Page = () => {
      const [choices, setChoices] = useState(model);
      now = choices;
      return (
        <I18nProvider initialLocale="en">
          <StructurePicker form={readChoices(data, choices).structure!} choices={choices} change={(patch) => setChoices((c) => ({ ...c, ...patch }))} axes={[]} found={[]} />
        </I18nProvider>
      );
    };
    const { container } = render(<Page />);
    expect(container.querySelectorAll(".path-rest")).toHaveLength(0);
    fireEvent.click(screen.getByLabelText("M ↔ N"));
    expect(now.rests).toEqual([[1, 2]]);
    expect(container.querySelectorAll(".path-rest")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /undo|take back/i }));
    expect(now.rests).toEqual([]);
  });
});

describe("the result of a model with such a pair", () => {
  const drawnIn = (r: DataAnalysisResult, locale: "ar" | "en") => buildReport(r, locale).figures!.find((f): f is Drawn => f.type === "structure")!;

  it("says what goes together and what that means, in both languages", () => {
    for (const r of [joined, ordered]) for (const locale of LOCALES) {
      const report = buildReport(r, locale);
      const text = clean(report.paragraphs.join("\n"));
      const link = drawnIn(r, locale).rests![0];
      expect(link).toMatchObject({ from: 1, to: 2, clear: true });
      expect(link.text).toMatch(/^0\.4\d\d$/);
      expect(text).toContain(locale === "en" ? `in “M” and “N” go together: r = ${link.text}` : `في «M» و«N»: ${link.text}`);
      expect(text).toContain(locale === "en" ? "or one of them leads to the other. The number does not say which." : "أو أن أحدهما يؤدي إلى الآخر. ولا يبيّن الرقم");
      expect(drawnIn(r, locale).caption).toContain(locale === "en" ? "A curve with two heads" : "المنحنى ذو الرأسين");
      const own = report.tables.find((t) => t.of?.id === "sem_rests")!;
      expect(own.rows).toHaveLength(1);
      expect(clean(own.rows[0][0])).toBe("M ↔ N");
    }
  });

  it("offers the pair beside the arrows, and says that the data cannot choose between them", () => {
    for (const locale of LOCALES) {
      const report = buildReport(apart, locale);
      expect(drawnIn(apart, locale).rests).toBeUndefined();
      expect(drawnIn(apart, locale).caption).not.toMatch(/two heads|ذو الرأسين/);
      expect(report.tables.some((t) => t.of?.id === "sem_add_rests")).toBe(true);
      expect(report.paragraphs.join("\n")).toMatch(locale === "en" ? /the data cannot say which of the three is right/ : /لا تستطيع البيانات أن تحدد الأصح/);
    }
    // Once it is in the model, there is nothing to choose.
    expect(buildReport(joined, "en").paragraphs.join("\n")).not.toContain("which of the three is right");
  });

  it("says that the data cannot choose only where the arrow and the link are worth the same", () => {
    // With other causes behind the two, one of them lowers chi-square by more.
    const told = structuredClone(apart);
    const arrows = told.tables.find((t) => t.id === "sem_add_paths")!;
    const mi = arrows.columns.findIndex((c) => c.key === "mi");
    const same = arrows.rows.map((r) => r.cells[mi]!);
    // Both arrows differ from the link, or only the one from the axis that has a cause more.
    for (const times of [[1.5, 1.5], [1, 1.5], [1.5, 1]]) {
      arrows.rows.forEach((r, i) => (r.cells[mi] = times[i % 2] * same[i]));
      for (const locale of LOCALES) expect(buildReport(told, locale).paragraphs.join("\n")).not.toMatch(/which of the three is right|أن تحدد الأصح/);
    }
  });

  it("says so when the interval passes what a correlation can be", () => {
    const wide = structuredClone(joined);
    const own = wide.tables.find((t) => t.id === "sem_rests")!;
    own.rows[0].cells[own.columns.findIndex((c) => c.key === "boot_high")] = 1.35;
    expect(clean(buildReport(wide, "en").paragraphs.join("\n"))).toContain("to 1.350. ");
    expect(buildReport(wide, "en").paragraphs.join("\n")).toContain("goes beyond what a correlation can be");
    expect(buildReport(wide, "ar").paragraphs.join("\n")).toContain("ما يمكن أن يصل إليه أي ارتباط");
    expect(buildReport(joined, "en").paragraphs.join("\n")).not.toContain("goes beyond what");
  });

  it("has its z value where the drawing shows z values, and is explained under the whole model", () => {
    const printed = structuredClone(ordered);
    printed.printout ??= [];
    if (printed.printout.length === 0) printed.printout.push({ id: "sem_items_covariance", subject: null, columns: [], rows: [] });
    const own = printed.tables.find((t) => t.id === "sem_rests")!;
    const z = own.rows[0].cells[own.columns.findIndex((c) => c.key === "z")]!;
    const whole = buildReport(printed, "en", true);
    const figures = [...(whole.more?.figures ?? []), ...(whole.printout?.figures ?? [])].filter((f): f is Drawn => f.type === "structure");
    const [plain, tested] = [figures.find((f) => f.caption.startsWith("Beside"))!, figures.find((f) => f.caption.startsWith("All numbers"))!];
    expect(Number(clean(tested.rests![0].text))).toBeCloseTo(z, 2);
    expect(tested.rests![0].clear).toBe(z >= 1.96);
    for (const f of [plain, tested]) expect(f.caption).toContain("curve with two heads");
    expect(Math.abs(Number(clean(plain.rests![0].text)))).toBeLessThan(1);
  });

  it("is seen in the model to look into, beside its arrows", () => {
    expect(modelView(joined, buildReport(joined, "en"))!.joined).toEqual([{ from: 1, to: 2, text: drawnIn(joined, "en").rests![0].text, clear: true, rest: true }]);
    expect(modelView(apart, buildReport(apart, "en"))!.joined).toEqual([]);
  });

  it("is told apart from the model without it, with every axis in one place", () => {
    const itemOf = (result: DataAnalysisResult, id: string): AnalysisItem => ({ id, kind: "analysis", title: id, addedAt: "2026-01-01T00:00:00Z", aiDraft: null, made: null, result });
    for (const locale of LOCALES) {
      const sources = [itemOf(apart, "Before"), itemOf(joined, "After")].map((i) => ({ ...sourceOf(i), name: i.id, report: buildReport(i.result, locale) }));
      const both = twoModels(sources as never, locale)!;
      expect(both.figures.map((f) => f.rests?.length)).toEqual([0, 1]);
      expect(both.differences).toHaveLength(1);
      expect(both.differences[0]).toMatch(/M.*N/);
      const placed = both.figures.map((f) => drawStructure(4, f.paths, locale === "ar", "narrow", f.places, f.rests).boxes);
      expect(placed[0]).toEqual(placed[1]);
    }
  });
});

describe("the curve on the drawing", () => {
  const five = { count: 6, paths: [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [2, 5], [3, 5], [4, 5]].map(([from, to]) => ({ from, to })) };
  const chain = { count: 7, paths: [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [4, 5], [5, 6]].map(([from, to]) => ({ from, to })) };
  it.each([
    ["two mediators", 4, PATHS.map(([from, to]) => ({ from, to })), [[1, 2]]],
    ["four mediators, all linked", five.count, five.paths, [[1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]]],
    ["a model that goes down a page", chain.count, chain.paths, [[1, 2]]],
  ] as const)("goes from box to box and through none: %s", (_, count, paths, pairs) => {
    const rests = pairs.map(([from, to]) => ({ from, to }));
    for (const rtl of [false, true]) for (const room of ["page", "wide", "narrow"] as const) {
      const { boxes, curves, numbers, left, top, width, height } = drawStructure(count, [...paths], rtl, room, undefined, rests);
      expect(curves).toHaveLength(rests.length);
      for (const { a, m, b } of curves) for (let s = 0; s <= 1; s += 0.02) {
        const [x, y] = on(a, m, b, s);
        for (const [bx, by] of boxes) expect(Math.abs(x - bx) < 60 && Math.abs(y - by) < 24).toBe(false);
        expect(x >= left && x <= left + width && y >= top && y <= top + height).toBe(true);
      }
      // Its number stands on no box and on no other number.
      numbers.forEach(([x, y], i) => {
        for (const [bx, by] of boxes) expect(Math.abs(x - bx) < 78 && Math.abs(y - by) < 32, `${room} number ${i}`).toBe(false);
        numbers.slice(i + 1).forEach(([u, v]) => expect(Math.abs(x - u) >= 40 || Math.abs(y - v) >= 14, `${room} number ${i}`).toBe(true));
      });
    }
  });

  it("leaves a drawing without it as it was", () => {
    const paths = PATHS.map(([from, to]) => ({ from, to }));
    const { boxes, height } = drawStructure(4, paths, false);
    expect([boxes[1], boxes[2], height]).toEqual([[327, 39.5], [327, 118.5], 158]);
  });

  it("is drawn with a head at both ends, also in the drawing with the items", () => {
    const figure = buildReport(joined, "en").figures!.find((f): f is Drawn => f.type === "structure")!;
    const whole: Drawn = { ...figure, items: figure.constructs.map(() => ({ makes: false, list: [{ name: "Item", text: "0.8" }] })) };
    for (const f of [figure, whole]) {
      const { container, unmount } = render(<I18nProvider initialLocale="en"><ReportFigures figures={[f]} /></I18nProvider>);
      const line = container.querySelector(".path-rest path")!;
      expect(line.getAttribute("marker-start")).toBeTruthy();
      expect(line.getAttribute("marker-start")).toBe(line.getAttribute("marker-end"));
      expect(container.querySelector(".path-rest text")!.textContent).toBe(f.rests![0].text);
      unmount();
    }
  });
});
