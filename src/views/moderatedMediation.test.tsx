import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { ReportFigures } from "../components/ReportFigures";
import { I18nProvider } from "../i18n";
import type { DataAnalysisResult, DataColumn, DatasetSummary, RouteArrow } from "../types/dataAnalysis";
import { ModelPicker } from "./ModelPicker";
import { NO_CHOICES, readChoices, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsFor, findingsOf, type Finding } from "./findings";

const columns: DataColumn[] = [1, 2, 3, 4, 5].map((n) => ({
  key: `V${n}`, name: `q${n}`, description: null, kind: "numeric" as const, valid: 40, missing: 0, distinct: n === 5 ? 2 : 30, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null,
}));
const data: DatasetSummary = { token: "t", sha256: "s", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [], columns };
const route: Choices = { ...NO_CHOICES, kind: "mediation", focal: "V1", mediators: ["V2"], outcome: "V3" };

let now: Choices;
const Page = () => {
  const [choices, setChoices] = useState(route);
  now = choices;
  return (
    <I18nProvider initialLocale="en">
      <ModelPicker model={readChoices(data, choices).model!} choices={choices} change={(patch) => setChoices((c) => ({ ...c, ...patch }))} />
    </I18nProvider>
  );
};

const label = (key: string, ...names: string[]) => ({ key, names });
const table = (id: string, subject: ReturnType<typeof label> | null, cols: string[], rows: [ReturnType<typeof label>, (number | null)[]][]) => ({ id, subject, columns: cols.map((c) => label(c)), rows: rows.map(([l, cells]) => ({ label: l, cells })) });
const COEFFICIENTS = ["b", "p"];
/** Experience changes the arrow from ease to satisfaction, and with `grouped` two groups stand in its place. */
const result = (index: number, grouped = false, arrows: RouteArrow[] = ["first"]) => {
  const place = (n: number) => (grouped ? label(`V4=${n + 1}`, ["New", "Old"][n]) : label(["p16", "p84"][n]));
  return {
    analysis: "mediation", outcome: "Loyalty", group: null, variables: [], method: null, paired: null, completeRows: false, rowsUsed: 40, rowsTotal: 40,
    model: { focal: "Ease", mediators: ["Satisfaction"], moderator: "Experience", serial: false, moderates: arrows },
    missingCodes: [], preparation: { codings: [], reversed: [], scores: [] }, notes: [], packages: [], fileName: "f.csv", sheet: null, fileSha256: "x", rVersion: "4", appVersion: "1", ranAt: "2026-12-27T12:00:00Z",
    tables: [
      table("coefficients", label("V2", "Satisfaction"), COEFFICIENTS, [[label("constant"), [1, 0.01]], [label("V1", "Ease"), [0.41, 0.001]], [label("V4", "Experience"), [0.1, 0.2]], [label("V1|V4", "Ease", "Experience"), [0.27, 0.01]]]),
      table("interaction", null, ["r2_change", "f", "df1", "df2", "p"], [[label("V1|V4|V2", "Ease", "Experience", "Satisfaction"), [0.04, 7, 1, 36, 0.01]]]),
      table("coefficients", label("V3", "Loyalty"), COEFFICIENTS, [[label("constant"), [1, 0.01]], [label("V1", "Ease"), [0.12, 0.3]], [label("V2", "Satisfaction"), [0.55, 0.001]]]),
      table("effects", null, ["b", "p"], [[label("direct_effect"), [0.12, 0.3]]]),
      table("conditional_indirect", label("V2", "Satisfaction"), ["w_value", "b", "boot_se", "boot_low", "boot_high"], [[place(0), [grouped ? null : 1, 0.05, 0.05, -0.02, 0.15]], [place(1), [grouped ? null : 3, 0.35, 0.05, 0.2, 0.5]]]),
      table("mediation_index", null, ["b", "boot_se", "boot_low", "boot_high"], [[label("V1|V2|V3", "Ease", "Satisfaction", "Loyalty"), [index, 0.05, index - 0.1, index + 0.1]]]),
    ],
  } as unknown as DataAnalysisResult;
};

describe("mediation that changes with a moderator", () => {
  it("is asked for with at least one arrow of the route", () => {
    render(<Page />);
    expect(readChoices(data, now).request?.model).toEqual({ focal: "V1", mediators: ["V2"], moderator: null, serial: false });
    fireEvent.change(screen.getByLabelText("What changes it"), { target: { value: "V4" } });
    expect(readChoices(data, now).request?.model).toMatchObject({ moderator: "V4", moderates: ["first"] });
    fireEvent.click(screen.getByLabelText("Straight from the factor to the result"));
    fireEvent.click(screen.getByLabelText("From the factor to what lies between"));
    expect(readChoices(data, now).request).toBeNull();
    fireEvent.click(screen.getByLabelText("From what lies between to the result"));
    expect(readChoices(data, now).request?.model).toMatchObject({ moderates: ["last", "direct"] });
  });

  it("is not asked for beside mediators in a sequence", () => {
    const serial = { ...route, mediators: ["V2", "V4"], serial: true, changer: "V5" };
    expect(readChoices(data, serial).request?.model).toEqual({ focal: "V1", mediators: ["V2", "V4"], moderator: null, serial: true });
    expect(readChoices(data, { ...serial, serial: false }).request?.model).toMatchObject({ moderator: "V5" });
  });

  it("is told by the test of the change, not by the values beside each other", () => {
    const clear = buildReport(result(0.2), "en").paragraphs.join(" ");
    expect(clear).toContain("through “Satisfaction” changes with “Experience”");
    expect(clear).not.toContain("Only the test of the change does");
    const unclear = buildReport(result(0.05), "en").paragraphs.join(" ");
    expect(unclear).toContain("no sufficient evidence that the indirect relationship through “Satisfaction” changes");
    expect(unclear).toContain("Only the test of the change does");
    expect(findingsOf(result(0.05), "en").filter((f) => f.main).map((f) => f.clear)).toEqual([false]);
  });

  it("names a place without a capital in the middle of a sentence", () => {
    const around = result(0.2);
    around.tables.find((t) => t.id === "conditional_indirect")!.rows.forEach((r, i) => (r.label = label(["mean_less_sd", "mean_plus_sd"][i])));
    const words = buildReport(around, "en").paragraphs.join(" ");
    expect(words).toContain("one standard deviation below the mean (");
    expect(words).not.toMatch(/[a-z,;:] One standard/);
    // The name of a group is its own.
    expect(buildReport(result(0.2, true), "en").paragraphs.join(" ")).toMatch(/\bOld\b/);
  });

  it("is drawn with the number of the change on an arrow of its own", () => {
    const figure = buildReport(result(0.2), "en").figures!.find((f) => f.type === "paths")!;
    expect(figure).toMatchObject({ changes: [{ from: 0, to: 1, text: "0.270", clear: true }] });
    const { container } = render(<I18nProvider initialLocale="en"><ReportFigures figures={[figure]} /></I18nProvider>);
    expect(container.querySelectorAll(".path-box")).toHaveLength(4);
    // Between two groups an arrow that changes has no number of its own.
    const groups = buildReport(result(0.2, true), "en").figures!.find((f) => f.type === "paths")!;
    expect(groups).toMatchObject({ paths: [{ text: "" }, { text: "0.120" }, { text: "0.550" }] });
  });

  it("leaves no trace of a moderator that no longer fits", () => {
    const old = { ...route, mediators: ["V2", "V4"], serial: true, changer: "V5", contrasts: true, aroundMean: true };
    expect(readChoices(data, old).request?.details).toEqual({ contrasts: true });
    expect(readChoices(data, { ...old, serial: false }).request?.details).toEqual({ aroundMean: true });
    // The moderator became a mediator.
    expect(readChoices(data, { ...old, serial: false, changer: "V4" }).request?.details).toEqual({ contrasts: true });
  });

  it("answers only the question that a hypothesis asks", () => {
    const all = findingsOf(result(0.2), "en");
    const keys = (text: string) => findingsFor(all, text).map((f) => f.key);
    for (const text of [
      "Satisfaction mediates the relationship between Ease and Loyalty",
      "Satisfaction plays a mediating role in the relationship between Ease and Loyalty",
      "يوجد دور وسيط لـ Satisfaction في العلاقة بين Ease و Loyalty",
      "Satisfaction يؤدي دورًا وسيطًا في العلاقة بين Ease و Loyalty",
    ]) expect(keys(text), text).toEqual([]);
    // Without the names of all the columns, words of change still lead to it.
    expect(keys("The mediation depends on how long people have worked")).toEqual(["change:V1|V2|V3"]);
    expect(keys("Experience moderates the effect of Ease on Satisfaction")).toEqual(["moderation:V1|V4|V2"]);
    expect(keys("Experience moderates the indirect effect of Ease on Loyalty through Satisfaction")).toEqual(["change:V1|V2|V3"]);
  });

  it("knows one arrow at two levels from two arrows", () => {
    const both = ["moderation:a", "indirect:a"].map((key) => ({ key, names: ["Ease", "Support", "Loyalty"], main: true }) as Finding);
    const keys = (text: string) => findingsFor(both, text).map((f) => f.key);
    for (const text of [
      "يختلف أثر Ease في Loyalty عند مرتفعي Support عن أثره عند منخفضي Support",
      "تختلف العلاقة بين Ease و Loyalty لدى مرتفعي Support عن العلاقة لدى منخفضي Support",
      "يختلف أثر Ease في Loyalty للذكور عن أثره للإناث حسب Support",
      "يختلف أثر Ease في Loyalty في حالة ارتفاع Support عن أثره في حالة انخفاضه",
      "The effect of Ease on Loyalty when Support is high differs from the effect when Support is low",
    ]) expect(keys(text), text).toContain("moderation:a");
    for (const text of ["لا يختلف أثر Ease في Loyalty عن أثر Support عند مستوى دلالة 0.05", "The effect of Ease on Loyalty differs from the effect of Support", "The effect of Ease on Loyalty does not differ from the effect of Support among students", "لا يختلف أثر Ease في Loyalty عن أثر Support لدى الطلبة"]) expect(keys(text), text).toEqual(["indirect:a"]);
  });

  it("says why there is no test where one value stands for most people", () => {
    const one = result(0.2, false, ["first", "last"]);
    const told = buildReport({ ...one, tables: one.tables.filter((t) => t.id !== "mediation_index"), notes: [{ code: "one_place", detail: label("V4", "Experience") }] }, "en");
    expect(told.paragraphs.join(" ")).toContain("Most people have the same value of “Experience”");
    expect(told.footnotes.join(" ")).not.toContain("The index is");
  });
});
