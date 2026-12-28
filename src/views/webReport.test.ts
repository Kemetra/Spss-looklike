import { describe, expect, it } from "vitest";
import { namePlaces } from "../components/namePlaces";
import { sharedHeadings } from "../components/ReportBody";
import type { DataAnalysisResult, ReportFigure, ResultTable } from "../types/dataAnalysis";
import { DEFAULT_LOOK } from "../look";
import { buildReport } from "./analysisReport";
import { figureWords } from "./figureWords";
import { hasPeople, reportsOf } from "./outputExport";
import type { OutputItem } from "./outputs";
import { marksOf, placeOf } from "./reportParts";

const word = (key: string) => ({ key, names: [] as string[] });
const row = (key: string, names: string[], cells: (number | null)[]) => ({ label: { key, names }, cells });
const table = (id: string, subject: ResultTable["subject"], columns: string[], rows: ResultTable["rows"]): ResultTable => ({ id, subject, columns: columns.map(word), rows });
const axis = (n: number, name: string) => ({ key: `L${n}`, names: [name] });

/** A and B lead to Y. Item B2 and the reliability of B are below the usual guides. */
const model = {
  analysis: "pls", method: "pearson", outcome: null, group: null, model: null,
  structure: { constructs: ["A", "B", "Y"].map((name) => ({ name, items: [`${name}1`, `${name}2`], formative: name === "A" })), paths: [[0, 2], [1, 2]] },
  tables: [
    table("pls_paths", null, ["b", "boot_se", "t", "p", "boot_low", "boot_high", "f2", "vif"], [
      row("L1|L3", ["A", "Y"], [0.5, 0.1, 5, 0.0001, 0.3, 0.7, 0.3, 1.2]),
      row("L2|L3", ["B", "Y"], [0.1, 0.1, 1, 0.31, -0.1, 0.3, 0.01, 6.2]),
    ]),
    table("pls_weights", axis(1, "A"), ["weight_b", "vif"], [row("V1", ["A1"], [0.6, 1]), row("V2", ["A2"], [0.5, 1])]),
    table("pls_loadings", axis(2, "B"), ["loading", "p"], [row("V3", ["B1"], [0.8, 0.0001]), row("V4", ["B2"], [0.55, 0.2])]),
    table("pls_loadings", axis(3, "Y"), ["loading", "p"], [row("V5", ["Y1"], [0.9, 0.0001]), row("V6", ["Y2"], [0.85, 0.0001])]),
    table("pls_quality", null, ["rho_c", "ave"], [row("L2", ["B"], [0.63, 0.47]), row("L3", ["Y"], [0.87, 0.77])]),
    table("htmt", null, ["htmt"], [row("L2|L3", ["B", "Y"], [0.4]), row("L1|L2", ["A", "B"], [0.95])]),
    table("pls_r2", null, ["r2"], [row("L3", ["Y"], [0.3])]),
    table("pls_fit", null, ["saturated", "estimated"], [row("srmr", [], [0.05, 0.09]), row("d_uls", [], [0.1, 0.2])]),
    table("pls_paths_boot", null, ["b", "boot_mean", "bias"], [row("L1|L3", ["A", "Y"], [0.5, 0.50000002, 0.00000002]), row("L2|L3", ["B", "Y"], [0.0004, 0.00026, -0.00014])]),
    table("pls_power", null, ["b", "power_05", "need_05_80"], [row("L1|L3", ["A", "Y"], [0.5, 99.987, 25]), row("L2|L3", ["B", "Y"], [0.1, 41.23, 619])]),
    table("pls_spread", null, ["start", "step", "bar1", "bar2"], [row("L1|L3", ["A", "Y"], [0.3, 0.2, 40, 60]), row("L2|L3", ["B", "Y"], [-0.1, 0.2, 50, 50])]),
  ],
  notes: [{ code: "boot_samples", detail: word("100") }, { code: "boot_seed", detail: word("1") }],
  completeRows: false, missingCodes: [], preparation: { codings: [], reversed: [], scores: [] }, rowsUsed: 98, rowsTotal: 100,
  fileName: "f.csv", sheet: null, fileSha256: "x", rVersion: "4", appVersion: "1", ranAt: "2026-12-25T12:00:00Z",
} as unknown as DataAnalysisResult;

const figure = <T extends ReportFigure["type"]>(type: T, locale: "ar" | "en" = "en") =>
  buildReport(model, locale).more!.figures.filter((f): f is Extract<ReportFigure, { type: T }> => f.type === type);

describe("the detail behind a model", () => {
  const report = buildReport(model, "en");

  it("stands apart from the tables of the thesis, so that their numbers stay as they are", () => {
    const [main, more] = [report.tables, report.more!.tables].map((list) => list.map((t) => t.title));
    expect(main).toContain("How well the model fits (SRMR and others)");
    expect(more).toEqual(expect.arrayContaining(["Direct relationships: bootstrap in full", "Was the sample enough? (inverse square root method)", "HTMT: every pair of axes"]));
    expect(main.filter((t) => more.includes(t))).toEqual([]);
    // The points of a drawing are no table for a reader.
    expect(JSON.stringify([...report.tables, ...report.more!.tables])).not.toContain("bar1");
    expect(new Set([...main, ...more]).size).toBe(main.length + more.length);
  });

  it("writes small bias, power and numbers of people as a reader expects them", () => {
    const cells = (title: string) => report.more!.tables.find((t) => t.title.startsWith(title))!.rows;
    expect(cells("Direct relationships: bootstrap")[0].at(-1)).toBe("0.000");
    expect(cells("Direct relationships: bootstrap")[1].slice(1)).toEqual(["0.000", "0.000", "0.000"]);
    expect(cells("Was the sample enough")[1].slice(2)).toEqual(["41.2", "619"]);
  });

  it("shows each pair once in a square", () => {
    const square = report.more!.tables.find((t) => t.title.startsWith("HTMT: every pair"))!;
    expect(square.headers).toEqual(["", "A", "B"]);
    expect(square.rows).toEqual([["B", "0.950", ""], ["Y", "", "0.400"]]);
    expect(square.marks).toEqual([["high", null], [null, "good"]]);
    const second = table("htmt2", null, ["htmt2"], [row("L2|L3", ["B", "Y"], [0.42]), row("L1|L2", ["A", "B"], [0.93])]);
    const beside = buildReport({ ...model, tables: [...model.tables, second] }, "en").more!.tables.find((t) => t.title.startsWith("HTMT2: every pair"))!;
    expect(beside.rows).toEqual([["B", "0.930", ""], ["Y", "", "0.420"]]);
    expect(beside.marks).toEqual([["high", null], [null, "good"]]);
    expect(beside.place).toMatchObject({ card: "Discriminant validity" });
  });

  it("puts the loading or the weight of every item in the drawing of the whole model", () => {
    const [whole] = figure("structure");
    expect(whole.items).toEqual([
      { makes: true, list: [{ name: "A1", text: "0.600" }, { name: "A2", text: "0.500" }] },
      { makes: false, list: [{ name: "B1", text: "0.800" }, { name: "B2", text: "0.550" }] },
      { makes: false, list: [{ name: "Y1", text: "0.900" }, { name: "Y2", text: "0.850" }] },
    ]);
    expect(buildReport({ ...model, structure: { ...model.structure!, constructs: model.structure!.constructs.map((c) => ({ ...c, items: Array.from({ length: 20 }, (_, i) => `${c.name}${i}`) })) } }, "en").more!.figures.some((f) => f.type === "structure")).toBe(false);
  });

  it("says in a drawing what is below the usual guide, and names an arrow in the direction of the page", () => {
    const [reliability, ave, effect] = figure("levels");
    expect([reliability, ave].map((f) => f.rows.map((r) => r.low))).toEqual([[true, false], [true, false]]);
    expect(effect.rows.map((r) => r.name.replace(/[\u200e\u200f]/g, ""))).toEqual(["A → Y", "B → Y"]);
    // Latin names in an Arabic page: the first name still stands on the right.
    expect(figure("levels", "ar")[2].rows[0].name).toBe("\u200fA \u200f←\u200f Y");
    expect(figureWords(reliability, "en").title).not.toBe("");
  });

  it("draws the samples of every arrow with its own value", () => {
    expect(figure("spread")[0].of.map((s) => [s.text, s.start, s.step, s.bars])).toEqual([["0.500", 0.3, 0.2, [40, 60]], ["0.100", -0.1, 0.2, [50, 50]]]);
  });
});

describe("places and marks", () => {
  it("gives everything of a model a card that says more than 'table'", () => {
    const { tables, figures, more } = buildReport(model, "ar");
    for (const { place } of [...tables, ...figures!, ...more!.tables, ...more!.figures]) {
      expect(place!.part).not.toBe("الجداول");
      expect(place!.card).toMatch(/\p{Script=Arabic}/u);
    }
  });

  it("gives any other result a card with the name of its table", () => {
    expect(placeOf("compare_groups", "anova", "ANOVA", "en")).toMatchObject({ part: "The tables", card: "ANOVA" });
    // The same id in another analysis is another table.
    expect(placeOf("compare_groups", "pls_paths", "X", "en").card).toBe("X");
  });

  it("marks what is outside a guide and explains only the marks that are there", () => {
    const { marks, legend } = marksOf("pls_quality", [[0.63, 0.47], [0.87, 0.77]], [["rho_c", "ave"], ["rho_c", "ave"]], () => false, "en");
    expect(marks).toEqual([["low", "low"], ["good", "good"]]);
    expect(legend).toContain("AVE ≥ 0.50");
    expect(legend).toContain("▾");
    expect(legend).not.toContain("HTMT");
    expect(marksOf("pls_quality", [[0.9]], [["rho_c"]], () => false, "en").legend).not.toContain("▾");
    // A reliability above 1 is a failed estimate, and no very good one.
    expect(marksOf("pls_quality", [[5.9, 1]], [["rho_a", "rho_c"]], () => false, "en").marks).toEqual([["high", "good"]]);
    // A guide belongs to its own table only.
    expect(marksOf("frequencies", [[0.1]], [["ave"]], () => false, "en")).toEqual({});
  });

  it("never paints a p-value as good or bad news", () => {
    const p = (id: string) => marksOf(id, [[0.01], [0.4]], [["p"], ["p"]], (k) => k === "p", "en").marks;
    for (const id of ["pls_paths", "normality"]) expect(p(id)).toEqual([["clear"], [null]]);
  });

  it("tells where the numbers come from at the top of the page", () => {
    expect(buildReport(model, "en").facts).toEqual([["Data file", "f.csv"], ["People used", "98 of 100"], ["Calculated on", expect.stringMatching(/^25 December 2026 at \d\d:\d\d$/)], ["Programs", "Thesis Studio 1, R 4"]]);
    const { title, heading } = buildReport(model, "en");
    expect(title).toBe(`${heading!.name}: ${heading!.about}`);
    // A result that the person named says under its name what it is.
    const item: OutputItem = { id: "1", kind: "analysis", title: "My second question", addedAt: "x", aiDraft: null, made: null, result: model };
    expect(reportsOf([item], "en", DEFAULT_LOOK)[0].heading).toEqual({ name: "My second question", about: title });
  });
});

describe("everything behind a model, for the page in a browser", () => {
  const people = (id: string, columns: string[], cells: number[][]) => table(id, null, columns, cells.map((c, i) => row(`row${i + 2}`, [], c)));
  const full = {
    ...model,
    printout: [
      people("pls_answers", ["V1", "V2"], [[4, 1.5], [3, 2]]),
      people("pls_scores", ["L1"], [[0.12345], [-1]]),
      table("pls_settings", null, ["value"], [row("most_rounds", [], [300]), row("tolerance", [], [1e-7]), row("rounds", [], [5])]),
      table("pls_weights_spread", axis(1, "A"), ["start", "step", "bar1", "bar2"], [row("V1", ["A1"], [0.5, 0.1, 40, 60])]),
    ],
  } as DataAnalysisResult;
  const page = (locale: "ar" | "en" = "en") => buildReport(full, locale, true);
  const found = (title: string) => page().printout!.tables.find((t) => t.title === title)!;

  it("goes to that page and nowhere else", () => {
    expect(buildReport(full, "en").printout).toBeUndefined();
    const rest = { ...page(), printout: undefined };
    expect(JSON.stringify(rest)).not.toContain("0.123");
  });

  it("draws each result as a square and as a list", () => {
    expect(found("Path coefficients")).toMatchObject({ headers: ["", "A", "B", "Y"], rows: [["A", "", "", "0.500"], ["B", "", "", "0.100"], ["Y", "", "", ""]] });
    expect(found("Outer loadings").rows.slice(2, 4)).toEqual([["B1", "", "0.800", ""], ["B2", "", "0.550", ""]]);
    expect(found("Outer loadings").marks![3]).toEqual([null, "low", null]);
    expect(found("Inner model").rows.map((r) => r[3])).toEqual(["1", "1", ""]);
    expect(found("Effect size f²").legend).toMatch(/^From the axis of the row/);
  });

  it("names a person by the row in the file, and writes the answers as they were given", () => {
    expect(found("Answers of each person")).toMatchObject({ rows: [["2", "4", "1.500"], ["3", "3", "2.000"]], onePerRow: true, grid: true });
    expect(found("Scores of the axes for each person").rows).toEqual([["2", "0.123"], ["3", "-1.000"]]);
  });

  it("starts with the drawing of the model and ends with the words", () => {
    for (const locale of ["ar", "en"] as const) {
      const report = page(locale);
      const all = [...report.tables, ...report.figures!, ...report.more!.tables, ...report.more!.figures, ...report.printout!.tables, ...report.printout!.figures];
      const first = all.reduce((a, b) => (a.place!.at <= b.place!.at ? a : b));
      expect(first).toMatchObject({ type: "structure" });
      expect(Math.max(...all.map((x) => x.place!.at))).toBeLessThan(report.explained!.at);
      // Every table has a place that is made for it.
      expect(all.filter((x) => x.place!.part === (locale === "ar" ? "الجداول" : "The tables"))).toEqual([]);
    }
  });

  it("gives the weights of each axis a tab of its own", () => {
    const [weights] = page().printout!.figures.filter((f) => f.type === "spread");
    expect(weights.place).toMatchObject({ card: "Outer weights: histogram", tab: "A" });
  });

  it("leaves the people out unless they are asked for", () => {
    const item = { kind: "analysis", id: "1", title: "", result: full, aiDraft: null, made: null } as OutputItem;
    const titles = (people?: boolean) => reportsOf([item], "en", DEFAULT_LOOK, 0, true, people)[0].printout!.tables.map((t) => t.title);
    expect(hasPeople([item])).toBe(true);
    expect(titles(true)).toContain("Answers of each person");
    expect(titles(false)).not.toContain("Answers of each person");
    expect(titles()).toEqual(titles(false));
    expect(titles(false)).toContain("Path coefficients");
    expect(reportsOf([item], "en", DEFAULT_LOOK, 0, true)[0].sources!.length).toBeGreaterThan(1);
  });
});

describe("the page of a model fitted to covariances", () => {
  const pair = (key: string, names: string[], cells: (number | null)[]) => row(key, names, cells);
  const sem = {
    ...model,
    analysis: "sem",
    structure: { constructs: ["A", "Y"].map((name) => ({ name, items: [`${name}1`, `${name}2`], formative: false })), paths: [[0, 1]] },
    tables: [
      table("sem_test", null, ["chi2", "df", "p", "chi2_df", "unknowns", "n"], [row("model", [], [1.5, 1, 0.22, 1.5, 9, 98])]),
      table("sem_fit", null, ["value", "ci_low", "ci_high"], [row("cfi", [], [0.85, null, null]), row("rmsea", [], [0.05, 0, 0.2])]),
      table("sem_loadings", axis(1, "A"), ["b", "se", "z", "p", "beta", "boot_low", "boot_high"], [row("V1", ["A1"], [1, null, null, null, 0.8, 0.7, 0.9]), row("V2", ["A2"], [0.9, 0.1, 9, 0.0001, 0.6, 0.5, 0.7])]),
      table("sem_loadings", axis(2, "Y"), ["b", "se", "z", "p", "beta", "boot_low", "boot_high"], [row("V3", ["Y1"], [1, null, null, null, 0.9, 0.8, 1]), row("V4", ["Y2"], [1.1, 0.1, 11, 0.0001, 0.85, 0.7, 0.9])]),
      table("sem_paths", null, ["b", "se", "z", "p", "beta", "boot_low", "boot_high"], [pair("L1|L2", ["A", "Y"], [0.6, 0.1, 6, 0.0001, 0.5, 0.3, 0.7])]),
    ],
    printout: [
      table("sem_paths_robust", null, ["b", "se", "z", "p"], [pair("L1|L2", ["A", "Y"], [0.6, 0.4, 1.5, 0.13])]),
      table("sem_loadings_robust", null, ["b", "se", "z", "p"], [
        pair("L1|V1", ["A", "A1"], [1, null, null, null]), pair("L1|V2", ["A", "A2"], [0.9, 0.1, 9, 0.0001]),
        pair("L2|V3", ["Y", "Y1"], [1, null, null, null]), pair("L2|V4", ["Y", "Y2"], [1.1, 0.1, 11, 0.0001]),
      ]),
      { ...table("sem_errors_covariance", null, ["V1", "V2"], [row("V1", ["A1"], [0.4, 0]), row("V2", ["A2"], [0, 0.5])]) },
      table("sem_fit_all", null, ["model", "model_scaled", "none", "none_scaled"], [row("chi2", [], [1.5, 1.4, 200, 190]), row("cfi", [], [0.85, 0.95, null, null]), row("rmsea", [], [0.05, 0.05, 0.5, null])]),
      table("sem_unknowns", null, ["matrix", "start", "b"], [
        pair("L1|V2", ["A", "A2"], [1, 0.95, 0.9]), pair("L2|V4", ["Y", "Y2"], [1, 1, 1.1]), pair("L1|L2", ["A", "Y"], [2, 0.4, 0.6]), row("L1", ["A"], [3, 0.5, 0.45]), row("L2", ["Y"], [3, 0.5, 0.3]),
        ...[1, 2, 3, 4].map((v) => row(`V${v}`, [["A1", "A2", "Y1", "Y2"][v - 1]], [4, 0.3, 0.2])),
      ]),
      table("sem_settings", null, ["value"], [row("most_rounds", [], [300]), row("rounds", [], [7])]),
    ],
  } as unknown as DataAnalysisResult;
  const report = buildReport(sem, "en", true);
  const found = (title: string) => report.printout!.tables.find((t) => t.title === title)!;

  it("gives every table a place of its own", () => {
    for (const locale of ["ar", "en"] as const) {
      const page = buildReport(sem, locale, true);
      const all = [...page.tables, ...page.figures!, ...page.more!.tables, ...page.more!.figures, ...page.printout!.tables, ...page.printout!.figures];
      expect(all.filter((x) => x.place!.part === (locale === "ar" ? "الجداول" : "The tables")).map((x) => ("rows" in x ? "" : x.type) + ("title" in x ? x.title : ""))).toEqual([]);
    }
  });

  it("sets each number of the model where the matrices have it", () => {
    expect(found("Direct relationships").rows).toEqual([["A", "", "0.600"], ["Y", "", ""]]);
    expect(found("Loadings, standardised")).toMatchObject({ rows: [["A1", "0.800", ""], ["A2", "0.600", ""], ["Y1", "", "0.900"], ["Y2", "", "0.850"]], marks: [["good", null], ["low", null], [null, "good"], [null, "good"]] });
    expect(found("Λ (Lambda), loadings: design").rows).toEqual([["A1", "= 1", ""], ["A2", "1", ""], ["Y1", "", "= 1"], ["Y2", "", "2"]]);
    expect(found("Β (Beta), arrows between the axes: estimated").rows[0]).toEqual(["A", "", "0.600"]);
    expect(found("Free parameters").rows[2].slice(0, 2)).toEqual(["3", "Β (Beta)"]);
    // Cells that the model does not have stay empty.
    expect(found("Covariances of the errors").rows).toEqual([["A1", "0.400", ""], ["A2", "", "0.500"]]);
    // Without an indirect route the total is the direct relationship.
    expect(found("Total effects, standardised").rows[0]).toEqual(["A", "", "0.500"]);
  });

  it("names the search that found the solution", () => {
    const search = (r: DataAnalysisResult) => buildReport(r, "en", true).printout!.tables.find((t) => t.title === "Settings of the calculation")!.rows.filter(([name]) => name === "Search" || name === "Rounds needed");
    expect(search(sem)).toEqual([["Search", "Fisher scoring"], ["Rounds needed", "7"]]);
    const slowly = table("sem_settings", null, ["value"], [row("most_rounds", [], [1000]), row("rounds", [], [47]), row("slowly", [], [1])]);
    expect(search({ ...sem, printout: sem.printout!.map((t) => (t.id === "sem_settings" ? slowly : t)) } as DataAnalysisResult)).toEqual([["Search", "Quasi-Newton"], ["Rounds needed", "47"]]);
  });

  it("marks the fit of this model, and not that of the model it is compared with", () => {
    const fit = found("Fit of the model: all measures");
    const at = (name: string) => fit.marks![fit.rows.findIndex((r) => r[0] === name)];
    expect(at("CFI")).toEqual(["low", "good", null, null]);
    expect(at("RMSEA")).toEqual(["good", "good", null, null]);
    expect(report.tables.find((t) => t.title === "Fit measures")!.marks).toEqual([["low", null, null], ["good", null, null]]);
  });

  it("draws the t values with the errors that hold without the normal curve", () => {
    const t = report.printout!.figures.find((f) => f.type === "structure")!;
    expect(t).toMatchObject({ paths: [{ text: "1.500", clear: false }], items: [{ list: [{ name: "A1", text: "" }, { name: "A2", text: "9.000" }] }, { list: [{ name: "Y1", text: "" }, { name: "Y2", text: "11.000" }] }] });
  });
});

describe("headings and names", () => {
  it("shares a heading between the numbers of people that a study needs", () => {
    expect(sharedHeadings(["", "العدد المطلوب: مستوى 5%", "العدد المطلوب: مستوى 1%", "فترة الثقة 95% للقيمة المعيارية: من", "فترة الثقة 95% للقيمة المعيارية: إلى"])).toEqual([
      { text: "", parts: [] },
      { text: "العدد المطلوب", parts: ["مستوى 5%", "مستوى 1%"] },
      { text: "فترة الثقة 95% للقيمة المعيارية", parts: ["من", "إلى"] },
    ]);
  });

  it.each([
    ["short names", [[100, 150, 30], [120, 152, 30], [128, 150, 30], [400, 151, 30], [425, 149, 30]]],
    // The map of a model with twelve axes: most dots stand together near the left side.
    ["long names", [[145, 157, 153], [178, 158, 221], [155, 157, 187], [80, 164, 187], [76, 160, 170], [371, 157, 153], [106, 162, 170], [73, 162, 221], [77, 161, 170], [175, 164, 187], [411, 157, 136]]],
  ])("keeps the %s of near dots apart from each other and from every dot", (_, given) => {
    const area = { left: 50, right: 540, top: 10, bottom: 300 };
    const dots = given.map(([x, y, wide]) => ({ x, y, wide }));
    const boxes = namePlaces(dots, area, { x: 270, y: 150 }).map((p, i) => {
      const { wide } = dots[i];
      const from = p.anchor === "start" ? p.x : p.anchor === "end" ? p.x - wide : p.x - wide / 2;
      return { from, to: from + wide, top: p.y - 11, bottom: p.y + 5 };
    });
    const apart = (a: (typeof boxes)[0], b: (typeof boxes)[0]) => a.to <= b.from || b.to <= a.from || a.bottom <= b.top || b.bottom <= a.top;
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(apart(a, b)).toBe(true)));
    for (const box of boxes) for (const d of dots) expect(apart(box, { from: d.x - 6, to: d.x + 6, top: d.y - 6, bottom: d.y + 6 })).toBe(true);
  });
});
