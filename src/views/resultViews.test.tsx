import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ModelExplorer } from "../components/model/ModelExplorer";
import { withDpi } from "../components/pictureFile";
import { I18nProvider } from "../i18n";
import { DEFAULT_LOOK, listInOrder, numberTables } from "../look";
import type { AnalysisReport, DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { findingsOf } from "./findings";
import { modelView } from "./modelView";
import { cellOf, KEYS, keyNumbers, partsOfReport, statParts, type KeyNumber } from "./presentation";
import { reportsOf, tablesBefore } from "./outputExport";
import type { OutputItem } from "./outputs";
import { choiceFor, newChoice, publication, tablesIn, withoutPeople } from "./publication";
import { WholeResult } from "./ResultWorkspace";
import { reportWith } from "./thesisWords";
import sample from "./testData/sampleResults.json";

const RESULTS = Object.entries(sample as unknown as Record<string, DataAnalysisResult>);
const LOCALES = ["ar", "en"] as const;
const tablesOf = (r: AnalysisReport) => [...r.tables, ...(r.more?.tables ?? [])];

describe.each(RESULTS)("the four views of %s", (_, result) => {
  it.each(LOCALES)("show the same numbers as the tables (%s)", (locale) => {
    const report = buildReport(result, locale);
    const cells = new Set(tablesOf(report).flatMap((t) => t.rows.flat()));
    // A kind without numbers of its own shows what its tests say, in the words that the chapter uses.
    const said = findingsOf(result, locale).map((f) => f.stat.replace(/\u200e/g, ""));
    // The people of each pair are the fewest and the most, two cells of one table.
    const isCell = (v: string) => cells.has(v) || (/^\D*(\d+) (to|إلى) (\d+)$/.exec(v)?.filter((x) => /^\d+$/.test(x)).every((x) => cells.has(x)) ?? false);
    const whole = (k: KeyNumber) => [k.term ? `${k.term} = ${k.value}` : k.value, ...(k.beside?.split(" · ") ?? [])].join(", ");
    for (const k of keyNumbers(result, report)) expect(isCell(k.value) || k.value === String(result.rowsUsed) || said.includes(whole(k)), `${k.name}: ${k.value}`).toBe(true);
    // Each table stands in the details once.
    const placed = partsOfReport(report).flatMap((p) => p.cards.flatMap((c) => c.tables));
    expect(placed).toHaveLength(tablesOf(report).length);
    expect(new Set(placed)).toEqual(new Set(tablesOf(report)));
  });

  it("go into a file without a change to a number, and with what the reader has to know", () => {
    const report = buildReport(result, "en");
    for (const preset of ["publication", "review", "evidence"] as const) {
      const page = publication(report, newChoice(preset));
      expect(page.tables.map((t) => [t.rows, t.numbers, t.marks])).toEqual(tablesIn(report, preset).filter((t) => !t.table.people).map(({ table: t }) => [t.rows, t.numbers, t.marks]));
      expect(page.paragraphs).toEqual(report.paragraphs);
      const bare = publication(report, { ...newChoice(preset), sentences: false, drawings: false, notes: false });
      expect(bare.paragraphs).toEqual(report.cautions ?? []);
      const keys = tablesIn(report, preset).map((t) => t.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});

describe.each(RESULTS)("%s among the other results", (_, result) => {
  // The drawing comes before the long words there, and nothing may be lost on the way.
  it("has every sentence, warning, table and note once", () => {
    const report = buildReport(result, "en");
    const { container } = render(
      <I18nProvider initialLocale="en">
        <WholeResult report={report} result={result} tableId={(i) => `table-${i}`} />
      </I18nProvider>,
    );
    const plain = (text: string) => text.replace(/[\u200e\u200f\u2066-\u2069\s]/g, "");
    const said = [...container.querySelectorAll(".summary-lead p, .summary-words p, .cautions li")].map((p) => plain(p.textContent ?? ""));
    expect([...said].sort()).toEqual([...new Set([...report.paragraphs, ...(report.cautions ?? [])].map((p) => plain(listInOrder(p, "en"))))].sort());
    report.tables.forEach((t, i) => expect(plain(container.querySelector(`#table-${i}`)?.textContent ?? "")).toContain(plain(t.rows.at(-1)?.join("") ?? "")));
    expect(container.querySelectorAll("[id^=table-]")).toHaveLength(report.tables.length);
  });
});

describe("the page as it is handed in", () => {
  it("leaves a column out with its numbers and its marks", () => {
    const report = buildReport(sample.regression as unknown as DataAnalysisResult, "en");
    const at = report.tables.findIndex((t) => (t.numbers?.[0]?.length ?? 0) > 2);
    const { table: was, key } = tablesIn(report, "publication")[at];
    const now = publication(report, { ...newChoice("publication"), hidden: { [key]: [0] }, titles: { [key]: "My title" } }).tables[at];
    expect(now.title).toBe("My title");
    expect(now.headers).toEqual([was.headers[0], ...was.headers.slice(2)]);
    expect(now.rows).toEqual(was.rows.map((r) => [r[0], ...r.slice(2)]));
    expect(now.numbers).toEqual(was.numbers?.map((r) => r.slice(1)));
  });

  it("holds the answers of people only after they were allowed", () => {
    const report = buildReport(sample.pls as unknown as DataAnalysisResult, "en", true);
    const answers = { ...report, printout: { title: "", figures: [], notes: [], ...report.printout, tables: [{ ...report.tables[0], people: true }, report.tables[0]] } } as unknown as AnalysisReport;
    const inFile = (part: object) => publication(answers, { ...newChoice("evidence"), ...part }).printout?.tables.map((t) => t.people ?? false);
    expect(inFile({})).toEqual([false]);
    expect(inFile({ people: true })).toEqual([true, false]);
    expect(publication(answers, { ...newChoice("review"), people: true }).printout).toBeUndefined();
  });

  it("keeps a table about single people out until it is asked for by name", () => {
    for (const [name, id] of [["checkup", "pulling_people"], ["answer_signs", "signed_people"], ["growth", "growth_up"], ["raters_two", "disputed_rows"]] as const) {
      const result = (sample as unknown as Record<string, DataAnalysisResult>)[name];
      const report = buildReport(result, "en");
      const { key, table } = tablesIn(report, "publication").find((t) => t.table.of?.id === id)!;
      const ids = (r: AnalysisReport) => r.tables.map((t) => t.of?.id);
      expect(ids(publication(report, newChoice("publication"))), name).not.toContain(id);
      expect(ids(publication(report, { ...newChoice("publication"), allowed: [key] })), name).toContain(id);
      // What was allowed for one result says nothing about the next one.
      expect(choiceFor({ ...newChoice("review"), allowed: [key], people: true, drawings: false })).toEqual({ ...newChoice("review"), drawings: false });

      const file = withoutPeople(report);
      expect(ids(file)).not.toContain(id);
      expect(file.footnotes.join(" ")).toContain(`about single people: ${table.title.replace(/ \(.*/, "")}`);
      expect(file.footnotes.at(-1)).toBe(report.footnotes.at(-1));

      // The page and the file give every table the same number.
      const items = [{ id: "a", kind: "analysis", result }, { id: "b", kind: "analysis", result: sample.regression }] as unknown as OutputItem[];
      const look = { ...DEFAULT_LOOK, style: "apa" as const };
      const inFile = reportsOf(items, "en", look).flatMap((r) => r.tables.map((t) => t.title));
      const onPage = [numberTables(report, look), numberTables(buildReport(sample.regression as unknown as DataAnalysisResult, "en"), look, tablesBefore(items, "b", "en"))].flatMap((r) => r.tables.filter((t) => !t.people).map((t) => t.title));
      expect(inFile).toEqual(onPage);
      expect(reportsOf(items, "en", look, 0, true, true)[0].tables.map((t) => t.of?.id)).toContain(id);
    }
  });

  it("explains the stars wherever a table has some, also without the other notes", () => {
    const plain = buildReport(sample.regression as unknown as DataAnalysisResult, "en");
    const starred = { ...plain, tables: plain.tables.map((t) => ({ ...t, rows: t.rows.map((r) => [r[0], ...r.slice(1).map((c) => `${c}**`)]) })) };
    const legend = (r: AnalysisReport, notes: boolean) => publication(r, { ...newChoice("publication"), notes }).footnotes.filter((f) => f.startsWith("* p < .05"));
    expect(legend(starred, false)).toHaveLength(1);
    expect(legend(starred, true)).toHaveLength(1);
    expect(legend(plain, true)).toHaveLength(0);
  });
});

describe("what a reader has to keep in mind", () => {
  const with_ = (name: string, part: Partial<DataAnalysisResult>) => ({ ...(sample as unknown as Record<string, DataAnalysisResult>)[name], ...part });
  const note = (code: string, ...names: string[]) => ({ code, detail: { key: "", names } });

  it("stands with the evidence and in every file", () => {
    const many = with_("regression", { rowsTotal: 200, rowsUsed: 100, notes: [] });
    for (const locale of LOCALES) {
      const report = buildReport(many, locale);
      const [left] = report.cautions!;
      expect(left).toContain("5%");
      const inFile = (part: object) => {
        const page = publication(report, { ...newChoice("publication"), ...part });
        return [...page.paragraphs, ...page.footnotes].filter((x) => x === left).length;
      };
      expect(inFile({})).toBe(1);
      expect(inFile({ notes: false })).toBe(1);
      expect(inFile({ sentences: false })).toBe(1);
      expect(inFile({ sentences: false, notes: false })).toBe(1);
      expect(buildReport(with_("sem", { notes: [note("negative_variance", "Trust")] }), locale).cautions!.join(" ")).toContain("Trust");
      expect(buildReport(with_("choices", { notes: [note("few_choosers", "12")] }), locale).cautions!.join(" ")).toContain("12");
    }
  });

  it("reads the test of the model with robust errors, as the sentences do", () => {
    const usual = sample.regression as unknown as DataAnalysisResult;
    const word = (format: string) => ({ key: format, format, label: { key: format, names: [] } });
    const robust = { ...usual, robust: true, tables: [...usual.tables, { id: "robust_test", subject: null, columns: ["f", "df1", "df2", "p"].map(word), rows: [{ label: { key: "regression", names: [] }, cells: [7.77, 2, 97, 0.031] }] }] } as unknown as DataAnalysisResult;
    const tests = (r: DataAnalysisResult) => keyNumbers(r, buildReport(r, "en")).filter((k) => k.term === "F");
    expect(tests(usual)).toHaveLength(1);
    expect(tests(robust)).toEqual([expect.objectContaining({ value: "7.770", beside: "df = 2, 97 · p = .031" })]);
  });

  it("finds each number that it looks for in a result of that kind", () => {
    const missing = Object.entries(KEYS).flatMap(([kind, wanted]) => {
      const reports = RESULTS.filter(([, r]) => r.analysis === kind).map(([, r]) => buildReport(r, "en"));
      return wanted.filter((w) => !reports.some((r) => cellOf(r, w.table, w.column, w.row))).map((w) => `${kind}: ${w.table} ${w.row ?? ""} ${w.column}`);
    });
    // The people of a repeated measure have one table for the size, whatever the test is.
    expect(missing.filter((m) => !/^repeated: (anova_)?effect_size/.test(m))).toEqual([]);
  });

  it("shows the difference, its test and the size of the effect of two groups, and the size beside every other test", () => {
    const keys = (name: string) => keyNumbers(with_(name, {}), buildReport(with_(name, {}), "en")).map((k) => `${k.term ?? k.name} = ${k.value}${k.beside ? `; ${k.beside}` : ""}`);
    expect(keys("welch").slice(0, 3)).toEqual(["Difference of the averages = -0.034; 95% CI [-0.346, 0.279]", "t = -0.213; df = 111.71 · p = .831", "d = -0.039; 95% CI [-0.399, 0.320]"]);
    expect(keys("anova")[1]).toBe("η² = 0.091; 95% CI [0.011, 0.191]");
    for (const [name, size] of [["mann_whitney", "r_rb"], ["kruskal", "ε²"], ["paired", "dz"], ["repeated", "ηp²"], ["wilcoxon", "r_rb"], ["friedman", "W"], ["association", "V"]]) expect(keys(name).some((k) => k.startsWith(`${size} = `)), name).toBe(true);
    expect(keys("two_way").slice(0, 3)).toEqual(["F = 6.063; df = 2, 114 · p = .003 · ηp² = 0.096", "F = 0.040; df = 1, 114 · p = .841 · ηp² = 0.00035", "F = 0.444; df = 2, 114 · p = .643 · ηp² = 0.008"]);
    expect(keys("ancova")[0]).toMatch(/^F = 5\.377/);
  });

  it("says how many people stand behind the pairs where some answers are missing", () => {
    const usual = with_("kendall", {});
    const at = usual.tables.find((t) => t.id === "correlation_pairs")!;
    const n = at.columns.findIndex((c) => c.key === "n");
    const some = { ...usual, tables: usual.tables.map((t) => (t === at ? { ...t, rows: t.rows.map((r, i) => (i === 0 ? { ...r, cells: r.cells.map((c, k) => (k === n ? 113 : c)) } : r)) } : t)) };
    const people = (r: DataAnalysisResult) => keyNumbers(r, buildReport(r, "en")).at(-1)!;
    expect(people(usual)).toMatchObject({ value: "120", beside: "of 120 in the file" });
    expect(people(some)).toMatchObject({ name: "People in each pair", value: "113 to 120" });
  });

  it("sets only the number of a test large, and the rest of what it says small beside it", () => {
    expect(statParts("\u200eF(1.813, 105.17) = 13.207, ηp² = 0.185, p < .001\u200e")).toEqual({ term: "F(1.813, 105.17)", value: "13.207", beside: "ηp² = 0.185 · p < .001" });
    expect(statParts("κ = 0.412, 95% CI [0.201, 0.622]")).toEqual({ term: "κ", value: "0.412", beside: "95% CI [0.201, 0.622]" });
    expect(statParts("68.3%, p = .235")).toEqual({ value: "68.3%", beside: "p = .235" });
    const ticks = with_("choices_ticks", {});
    expect(keyNumbers(ticks, buildReport(ticks, "en"))[0]).toMatchObject({ term: "χ²(1)", value: "0.587", beside: "p > .999" });
  });

  it("gives the interval of RMSEA its own level", () => {
    const sem = sample.sem as unknown as DataAnalysisResult;
    expect(keyNumbers(sem, buildReport(sem, "en")).find((k) => k.term === "RMSEA")?.beside).toMatch(/^90% CI \[/);
  });

  it("leaves the app's own names of columns alone when the supervisor has other words", () => {
    const report = buildReport(sample.regression as unknown as DataAnalysisResult, "en");
    const said = reportWith(report, (s) => s.replace(/coefficients/gi, "weights"));
    expect(said.tables.map((t) => t.of)).toEqual(report.tables.map((t) => t.of));
    expect(said.tables.some((t) => /weights/i.test(t.title))).toBe(true);
  });
});

describe.each(["pls", "sem", "cfa"] as const)("the model of %s", (name) => {
  const result = sample[name] as unknown as DataAnalysisResult;

  it.each(LOCALES)("takes every number from the tables, letter for letter (%s)", (locale) => {
    const report = buildReport(result, locale);
    const view = modelView(result, report)!;
    const cells = new Set(report.tables.flatMap((t) => t.rows.flat()));
    const shown = [
      ...view.arrows.flatMap((a) => [a.estimate.text, a.estimate.low?.text, a.estimate.high?.text, a.p, a.t, ...a.facts.map((f) => f.value)]),
      ...view.axes.flatMap((a) => [a.r2, ...a.facts.map((f) => f.value), ...a.items.map((x) => x.loading.text)]),
      ...view.routes.map((r) => r.estimate.text),
      ...view.fit.map((f) => f.value),
    ].filter((x): x is string => Boolean(x));
    expect(shown.length).toBeGreaterThan(10);
    for (const text of shown) expect(cells.has(text), text).toBe(true);
    expect(view.axes.map((a) => a.items.length)).toEqual(result.structure!.constructs.map((c) => c.items.length));
    expect(view.arrows.map((a) => [a.from, a.to])).toEqual(result.structure!.paths);
  });
});

describe("the drawing to look into", () => {
  const open = (locale: "ar" | "en", name: "pls" | "sem" = "pls") => {
    const result = sample[name] as unknown as DataAnalysisResult;
    const view = modelView(result, buildReport(result, locale))!;
    render(
      <I18nProvider initialLocale={locale}>
        <ModelExplorer view={view} name="A model" />
      </I18nProvider>,
    );
    return view;
  };

  it("shows the numbers of an arrow that is pressed, also from the keyboard", () => {
    const view = open("en");
    const panel = screen.getByRole("complementary", { name: "Numbers of what is chosen" });
    const [a] = view.arrows;
    const arrow = screen.getByRole("button", { name: new RegExp(`^${view.axes[a.from].name} to ${view.axes[a.to].name}`) });
    expect(within(panel).queryByText(a.estimate.text)).toBeNull();
    fireEvent.keyDown(arrow, { key: "Enter" });
    expect(arrow).toHaveAttribute("aria-pressed", "true");
    expect(within(panel).getByText(a.estimate.text)).toBeInTheDocument();
    expect(panel).toHaveTextContent(`95% CI [${a.estimate.low?.text}, ${a.estimate.high?.text}]`);
    fireEvent.click(within(panel).getByRole("button", { name: "Back to the whole model" }));
    expect(panel).toHaveTextContent("Press an axis or an arrow");
  });

  it("does not call a wide interval proof that there is nothing", () => {
    const view = open("en");
    const i = view.arrows.findIndex((a) => !a.clear);
    expect(i).toBeGreaterThanOrEqual(0);
    const { from, to } = view.arrows[i];
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${view.axes[from].name} to ${view.axes[to].name}`) }));
    expect(screen.getByRole("complementary")).toHaveTextContent("This does not prove that there is none.");
  });

  it("does not speak of an interval that nobody calculated", () => {
    const result = sample.pls as unknown as DataAnalysisResult;
    const view = modelView(result, buildReport(result, "en"))!;
    const bare = { ...view, arrows: view.arrows.map((a) => ({ ...a, estimate: { text: a.estimate.text, value: a.estimate.value } })) };
    render(
      <I18nProvider initialLocale="en">
        <ModelExplorer view={bare} name="A model" />
      </I18nProvider>,
    );
    for (const { from, to } of bare.arrows) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${view.axes[from].name} to ${view.axes[to].name}`) }));
      const words = screen.getByRole("complementary").textContent;
      expect(words).toContain("no interval was calculated");
      expect(words).not.toMatch(/interval (is|includes)/);
    }
  });

  it("says in the legend what decides, the interval or p", () => {
    const view = open("en");
    expect(screen.getByText(/evidence of a relationship: the interval does not include zero/)).toBeInTheDocument();
    render(
      <I18nProvider initialLocale="en">
        <ModelExplorer view={{ ...view, byP: true }} name="Another model" />
      </I18nProvider>,
    );
    expect(screen.getByText(/evidence of a relationship: p < \.05/)).toBeInTheDocument();
    expect(screen.getByText(/Not enough evidence: p is not below \.05/)).toBeInTheDocument();
  });

  it("shows the items in the view of the measurement", () => {
    const view = open("ar", "sem");
    fireEvent.click(screen.getByRole("radio", { name: "القياس" }));
    for (const x of view.axes[0].items) expect(x.loading.text && screen.getByText(x.loading.text, { selector: "svg text" })).toBeInTheDocument();
  });
});

it("writes the size on paper into a PNG file", () => {
  // The signature, the first part of a picture of 1 by 1, and the end.
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
  const out = withDpi(png, 300);
  const view = new DataView(out.buffer);
  expect(out.length).toBe(png.length + 21);
  expect(String.fromCharCode(...out.slice(37, 41))).toBe("pHYs");
  expect(view.getUint32(41)).toBe(11811);
  expect(out.slice(-12)).toEqual(png.slice(-12));
});
