import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { ModelExplorer } from "../components/model/ModelExplorer";
import { placeChanges } from "../components/model/layout";
import { StructureDiagram } from "../components/StructureDiagram";
import { I18nProvider } from "../i18n";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, withoutConstruct, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsFor, findingsOf, suits } from "./findings";
import { modelView } from "./modelView";
import { productName } from "./plsModeratedReport";
import { StructurePicker } from "./StructurePicker";
import { withoutReport } from "./withoutReport";

const columns: DataColumn[] = [1, 2, 3, 4, 5, 6, 7].map((n) => ({
  key: `V${n}`, name: `q${n}`, description: null, kind: "numeric" as const, valid: 40, missing: 0, distinct: n === 7 ? 2 : 7, strayText: [], categorical: false, labelled: false, suspectCodes: [],
  answers: (n === 7 ? [1, 2] : [1, 2, 3, 4, 5, 6, 7]).map((value) => ({ value, text: `${value}`, count: 6 })), origin: null,
}));
const data: DatasetSummary = { token: "t", sha256: "s", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [], columns };
const axis = (name: string, ...items: string[]) => ({ name, items, formative: false });
const model: Choices = { ...NO_CHOICES, kind: "pls", constructs: [axis("Ease", "V1", "V2"), axis("Support", "V3", "V4"), axis("Loyalty", "V5", "V6")], paths: [[0, 2], [1, 2]], moderations: [[0, 1, 2]] };

let now: Choices;
const Page = ({ start }: { start: Choices }) => {
  const [choices, setChoices] = useState(start);
  now = choices;
  return (
    <I18nProvider initialLocale="en">
      <StructurePicker form={readChoices(data, choices).structure!} choices={choices} change={(patch) => setChoices((c) => ({ ...c, ...patch }))} axes={[]} found={[]} />
    </I18nProvider>
  );
};

const label = (key: string, ...names: string[]) => ({ key, names });
const table = (id: string, subject: ReturnType<typeof label> | null, cols: string[], rows: [ReturnType<typeof label>, number[]][]) => ({ id, subject, columns: cols.map((c) => label(c)), rows: rows.map(([l, cells]) => ({ label: l, cells })) });
const product = label("L1|L2|L3", "Ease", "Support", "Loyalty");
const result = (b: number, p: number) =>
  ({
    analysis: "pls", outcome: null, group: null, variables: [], method: null, paired: null, completeRows: false, rowsUsed: 40, rowsTotal: 40,
    structure: { constructs: [axis("Ease", "q1", "q2"), axis("Support", "q3", "q4"), axis("Loyalty", "q5", "q6")], paths: [[0, 2], [1, 2]], moderations: [[0, 1, 2]] },
    missingCodes: [], preparation: { codings: [], reversed: [], scores: [] }, notes: [], packages: [], fileName: "f.csv", sheet: null, fileSha256: "x", rVersion: "4", appVersion: "1", ranAt: "2026-12-27T12:00:00Z",
    tables: [
      table("pls_paths", null, ["b", "boot_se", "t", "p", "boot_low", "boot_high"], [[label("L1|L3", "Ease", "Loyalty"), [0.4, 0.05, 8, 0.0001, 0.3, 0.5]], [label("L2|L3", "Support", "Loyalty"), [0.1, 0.05, 2, 0.04, 0.01, 0.2]]]),
      table("pls_moderation", null, ["b", "boot_se", "t", "p", "boot_low", "boot_high", "r2_change", "f2_product", "vif"], [[product, [b, 0.05, 4, p, b - 0.1, b + 0.1, 0.04, 0.06, 1.1]]]),
      table("pls_slopes", product, ["w_value", "b", "p"], [[label("mean_less_sd"), [-1, 0.4 - b, 0.01]], [label("at_mean"), [0, 0.4, 0.0001]], [label("mean_plus_sd"), [1, 0.4 + b, 0.0001]]]),
      table("pls_slope_lines", product, ["x_low", "y_low", "x_high", "y_high"], [[label("mean_less_sd"), [-1, -0.3, 1, 0.1]], [label("at_mean"), [-1, -0.4, 1, 0.4]], [label("mean_plus_sd"), [-1, -0.5, 1, 0.7]]]),
    ],
  }) as unknown as DataAnalysisResult;

describe("an axis that changes an arrow", () => {
  it("is asked for only while both arrows stand, and not beside two groups", () => {
    expect(readChoices(data, model).request?.structure?.moderations).toEqual([[0, 1, 2]]);
    expect(readChoices(data, { ...model, modelGroup: "V7" }).request?.group ?? null).toBeNull();
    expect(readChoices(data, { ...model, paths: [[0, 2], [0, 1]] }).request?.structure).not.toHaveProperty("moderations");
    expect(readChoices(data, { ...model, kind: "sem" }).request?.structure).not.toHaveProperty("moderations");
    expect(withoutConstruct(model, 1).moderations).toEqual([]);
  });

  it("is added from the form with its own arrow to the result", () => {
    render(<Page start={{ ...model, paths: [[0, 2]], moderations: [] }} />);
    fireEvent.change(screen.getByLabelText("The arrow that may change"), { target: { value: "0,2" } });
    fireEvent.change(screen.getByLabelText("The axis that changes it"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add the moderator" }));
    expect(now.moderations).toEqual([[0, 1, 2]]);
    expect(now.paths).toEqual([[0, 2], [1, 2]]);
    fireEvent.click(screen.getByRole("button", { name: /^Remove .*Support × Ease/ }));
    expect(now.moderations).toEqual([]);
  });

  it("goes by its p and names the level when its interval has another one", () => {
    // p says yes and the interval holds zero.
    const wide = { ...result(0.05, 0.03), details: { level: 99 } } as DataAnalysisResult;
    const report = buildReport(wide, "en");
    expect(JSON.stringify([report, findingsOf(wide, "en")])).not.toContain("95%");
    render(
      <I18nProvider initialLocale="en">
        <ModelExplorer view={modelView(wide, report)!} name="A model" />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Support.*Ease.*: 0\.05|Ease.*Support.*: 0\.05/ }));
    const panel = screen.getByRole("complementary").textContent!;
    expect(panel).toContain("There is evidence that the coefficient of the arrow rises");
    expect(panel).toContain("99%\u00a0CI");
    expect(panel).not.toContain("do not agree");
  });

  it("is said, drawn and named in the report", () => {
    const report = buildReport(result(0.2, 0.001), "en");
    const words = report.paragraphs.join(" ");
    expect(words).toContain("changes with “Support”");
    expect(words).toContain("rises as “Support” rises");
    expect(words).toContain("Its strength by the value of “Support”: one standard deviation below the mean: ");
    expect(words).toContain("; one standard deviation above the mean: ");
    expect(report.tables.map((t) => t.title).join()).toContain("Support × Ease");
    expect(report.tables.some((t) => t.of?.id === "pls_slope_lines")).toBe(false);
    expect(report.figures!.find((f) => f.type === "lines")).toMatchObject({ x: "Ease", y: "Loyalty", ordered: true });
    expect(modelView(result(0.2, 0.001), report)?.changes).toMatchObject([{ from: 0, by: 1, to: 2, clear: true, estimate: { value: 0.2 } }]);
    const unclear = buildReport(result(0.02, 0.6), "ar");
    expect(unclear.paragraphs.join(" ")).toContain("لا توجد أدلة كافية على أن «Support» يغيّر");
  });

  it("stands with its t value in the drawing of the t values", () => {
    const whole = result(0.2, 0.001);
    const items = [["L1", "Ease", 1], ["L2", "Support", 3], ["L3", "Loyalty", 5]] as const;
    whole.tables.push(...(items.map(([key, name, n]) => table("pls_loadings", label(key, name), ["loading", "boot_se", "t", "p"], [n, n + 1].map((q) => [label(`V${q}`, `q${q}`), [0.8, 0.04, 20, 0.0001]]))) as unknown as typeof whole.tables));
    const { more, printout } = buildReport(whole, "en", true);
    const texts = [...more!.figures, ...printout!.figures].flatMap((f) => (f.type === "structure" ? [f.moderations?.map((m) => m.text)] : []));
    expect(texts).toEqual([["0.200"], ["4.000"]]);
  });

  it("leaves a hypothesis about a mediator to the indirect effect", () => {
    const both = result(0.02, 0.6);
    both.tables.push(table("pls_indirect", null, ["b", "boot_se", "boot_low", "boot_high"], [[product, [0.2, 0.05, 0.1, 0.3]]]) as unknown as (typeof both.tables)[number]);
    const all = findingsOf(both, "en");
    const leads = (text: string) => findingsFor(all, text).map((f) => f.key.split(":")[0]);
    const mediates = [
      "Support mediates the relationship between Ease and Loyalty", "Ease affects Loyalty through Support", "Ease and Support affect Loyalty", "Support يتوسط العلاقة بين Ease و Loyalty", "The independent variable Ease affects the dependent variable Loyalty through Support",
      "Organizational change in Ease affects Loyalty through Support", "تؤثر Ease في Loyalty من خلال Support", "لا يختلف أثر Ease عن أثر Support في Loyalty", "يوجد أثر لكل من Ease و Support على Loyalty",
    ];
    for (const text of mediates) expect(leads(text), text).toEqual(["indirect"]);
    const changes = [
      "Support moderates the relationship between Ease and Loyalty", "The effect of Ease on Loyalty depends on Support", "Support influences the relationship between Ease and Loyalty", "Support buffers the effect of Ease on Loyalty", "The effect of Ease on Loyalty varies with Support",
      "Support has an effect on the relationship between Ease and Loyalty", "The higher the Support, the stronger the relationship between Ease and Loyalty", "The effect of Ease on Loyalty is contingent on Support", "يوجد دور لـ Support في تعديل العلاقة بين Ease و Loyalty", "يعتمد أثر Ease في Loyalty على Support",
      "Support يعدّل العلاقة بين Ease و Loyalty", "تختلف علاقة Ease بـ Loyalty حسب Support", "يؤثر Support على العلاقة بين Ease و Loyalty", "يوجد أثر للتفاعل بين Ease و Support على Loyalty", "يعزز Support العلاقة بين Ease و Loyalty", "يزيد Support من قوة العلاقة بين Ease و Loyalty",
    ];
    for (const text of changes) expect(leads(text), text).toEqual(["moderation"]);
    // The name of an axis is no word of the question.
    const names: Record<string, string> = { Support: "Interaction", Loyalty: "معدل الدوران" };
    const renamed = all.map((f) => ({ ...f, names: f.names.map((n) => names[n] ?? n) }));
    for (const text of ["Interaction mediates the relationship between Ease and معدل الدوران", "تؤثر Ease و Interaction في معدل الدوران"]) expect(findingsFor(renamed, text).map((f) => f.key.split(":")[0]), text).toEqual(["indirect"]);
    const plain = { ...both, tables: both.tables.filter((t) => t.id !== "pls_moderation") };
    expect([suits(both, "Support moderates Ease"), suits(plain, "Support moderates Ease")]).toEqual([1, 0]);
  });

  it("counts as a conclusion of its own when some people are left out", () => {
    const report = withoutReport(result(0.2, 0.001), result(0.02, 0.6), "en");
    expect(report.tables[0].rows.map((r) => r[0])).toContain(productName(["Ease", "Support", "Loyalty"], "en"));
    expect(report.paragraphs.join(" ")).not.toContain("stay the same");
  });

  it("is a line from the axis to its arrow", () => {
    const { container } = render(
      <I18nProvider initialLocale="en">
        <StructureDiagram label="x" constructs={["A", "B", "C"].map((name) => ({ name, note: "" }))} paths={[[0, 2], [1, 2]].map(([from, to]) => ({ from, to, text: "0.40", clear: true }))} moderations={[{ from: 0, by: 1, to: 2, text: "0.20", clear: true }]} />
      </I18nProvider>,
    );
    expect(container.querySelectorAll(".path-change")).toHaveLength(1);
    const box = (x: number, y: number) => ({ x, y, w: 100, h: 50 });
    const [line] = placeChanges([{ from: 0, by: 1, to: 2 }], [{ from: 0, to: 2, a: [50, 0], m: [175, 50], b: [300, 100] }], [box(0, 0), box(0, 200), box(350, 100)]);
    expect(line.a[1]).toBeLessThanOrEqual(176);
    expect(line.b[1]).toBeGreaterThan(0);
    expect(line.b[1]).toBeLessThan(100);
  });
});
