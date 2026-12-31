import { keyNumbers } from "./presentation";
import { afterEach, describe, expect, it } from "vitest";
import { explainError } from "../i18n/dataAnalysis";
import { DEFAULT_LOOK, changeLook } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport, formatNumber, formatP } from "./analysisReport";
import { limitsOf } from "./chapterCautions";
import { explain } from "./plainReport";
import { asHandedIn } from "./publication";
import { inThesisVoice } from "./thesisVoice";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;

const word = (key: string) => ({ key, names: [] });

const tTest = (p: number, d: number): DataAnalysisResult => ({
  analysis: "compare_groups",
  method: "pearson",
  outcome: "الدرجة",
  group: "النوع",
  tables: [
    {
      id: "group_stats",
      subject: null,
      columns: [word("n"), word("mean")],
      rows: [
        { label: { key: "V2=1", names: ["أنثى"] }, cells: [12, 3.5] },
        { label: { key: "V2=2", names: ["ذكر"] }, cells: [11, 4.25] },
      ],
    },
    {
      id: "t_test",
      subject: null,
      columns: [word("t"), word("p"), word("diff")],
      rows: [{ label: word("welch"), cells: [-2.1, p, -0.75] }],
    },
    { id: "effect_size", subject: null, columns: [word("value")], rows: [{ label: word("cohen_d"), cells: [d] }] },
  ],
  notes: [],
  completeRows: false,
  robust: false,
  missingCodes: [],
  preparation: { codings: [], reversed: [], scores: [] },
  rowsUsed: 23,
  rowsTotal: 30,
  fileName: "a.xlsx",
  sheet: null,
  fileSha256: "0123456789abcdef",
  rVersion: "4.6.2",
  appVersion: "0.1.0",
  ranAt: "2026-12-24T22:00:00Z",
});

describe("regression with robust standard errors", () => {
  it("takes the overall p-value from the robust test and says so", () => {
    const regression = (robust: boolean): DataAnalysisResult => ({
      ...tTest(0.01, -0.9),
      analysis: "regression",
      robust,
      tables: [
        { id: "model", subject: null, columns: [word("r2")], rows: [{ label: word("model"), cells: [0.2] }] },
        { id: "anova", subject: null, columns: [word("p")], rows: [{ label: word("regression"), cells: [0.01] }] },
        { id: "robust_test", subject: null, columns: [word("p")], rows: [{ label: word("regression"), cells: [0.2] }] },
      ],
    });
    expect(buildReport(regression(false), "en").paragraphs[0]).toContain("p = .010");
    const report = buildReport(regression(true), "en");
    expect(report.paragraphs[0]).toContain("p = .200");
    expect(report.footnotes.join()).toContain("HC3");
  });
});

describe("number formats", () => {
  it("never shows a p-value of zero or hides which side of .05 it is on", () => {
    expect(formatP(0.0000001)).toBe("< .001");
    expect(formatP(0.035)).toBe(".035");
    expect(formatP(0.05004)).toBe(".0500");
    expect(formatP(0.0496)).toBe(".0496");
    expect(formatP(1)).toBe("> .999");
  });

  it("keeps tiny coefficients visible and negative zero away", () => {
    expect(formatNumber("b", 0.0000423)).toBe("0.000042");
    // What the arithmetic leaves over of a test statistic is zero. A small statistic is not, nor is a small number of any other kind.
    for (const key of ["f", "t", "z", "chi2", "wald", "m", "mi"]) expect([2.3e-29, -4e-17, 0.0000423].map((v) => formatNumber(key, v))).toEqual(["0.000", "0.000", "0.000042"]);
    for (const key of ["b", "se", "diff", "variance"]) expect(formatNumber(key, 2.3e-14)).toBe("0.000000000000023");
    expect(formatNumber("p", 2.3e-29)).toMatch(/^< 0?\.001$/);
    expect(formatNumber("b", -0.75)).toBe("-0.750");
    expect(formatNumber("n", 12)).toBe("12");
    expect(formatNumber("df", 17.776)).toBe("17.776");
    expect(formatNumber("b", null)).toBe("");
  });
});

describe("result sentences", () => {
  it("states the direction of a significant difference in both languages", () => {
    expect(buildReport(tTest(0.03, -0.8), "en").paragraphs[0]).toContain("lower in “أنثى” than in “ذكر”");
    expect(buildReport(tTest(0.03, -0.8), "ar").paragraphs[0]).toContain("أقل منه في مجموعة «ذكر»، والفرق دال إحصائيًا");
  });

  it("does not claim equality when nothing is found", () => {
    const text = buildReport(tTest(0.4, -0.1), "en").paragraphs.join(" ");
    expect(text).toContain("no sufficient evidence");
    expect(text).toContain("does not prove");
  });

  it("points out a significant but small difference", () => {
    expect(buildReport(tTest(0.01, -0.1), "en").paragraphs[1]).toContain("small");
  });

  it("says how many people stand behind each column of a description, where some did not answer all", () => {
    const { descriptives } = results;
    const [n] = descriptives.tables[0].rows[0].cells;
    const gap = { ...descriptives, tables: descriptives.tables.map((t) => (t.id === "descriptives" ? { ...t, rows: t.rows.map((r) => ({ ...r, cells: [Number(n) - 10, 10, ...r.cells.slice(2)] })) } : t)) } as DataAnalysisResult;
    expect(buildReport(descriptives, "en").footnotes.join(" ")).toContain("Used: 120. Left out for missing answers: 0.");
    for (const [locale, said] of [["en", "People behind each column: 110 to 120, because"], ["ar", "عدد المشاركين في كل عمود: من 110 إلى 120"]] as const) {
      const notes = buildReport(gap, locale).footnotes.join(" ");
      expect(notes).toContain(said);
      expect(notes).not.toMatch(/Left out|المستبعد/);
      // Its main numbers say the same.
      const people = keyNumbers(gap, buildReport(gap, locale)).find((k) => k.term === "N")!;
      expect(people.value).toBe(locale === "en" ? "110 to 120" : "من 110 إلى 120");
      expect(people.beside).not.toContain("120");
    }
  });

  it("reports used and excluded rows, and warns above 5%", () => {
    const notes = buildReport(tTest(0.03, -0.8), "en").footnotes.join(" ");
    expect(notes).toContain("Used: 23. Left out for missing answers: 7.");
    expect(notes).toContain("More than 5%");
  });

  it("says who has no score, and that all items were needed", () => {
    const score = (name: string, items: number, unscored: number) => ({ name, items, min: 1, max: 5, minAnswered: 0.8, partial: 0, unscored });
    const base = tTest(0.03, -0.8);
    const lost = (...scores: ReturnType<typeof score>[]) => ({ ...base, preparation: { ...base.preparation, scores } });
    const said = (result: DataAnalysisResult, locale: "ar" | "en") => buildReport(result, locale).cautions!.join(" ");
    const two = lost(score("Support", 4, 5), score("Trust", 5, 2), score("Ease", 4, 0));
    expect(said(two, "en")).toContain("7 of 30 (23%). People without a score: 5 in “Support” (4 of 4 answers needed), 2 in “Trust” (4 of 5 answers needed). One person can be counted in more than one of them. Where all items are needed, one blank answer");
    expect(said(two, "ar")).toContain("5 في «Support» (الإجابات المطلوبة: 4 من 4)، 2 في «Trust» (الإجابات المطلوبة: 4 من 5)");
    expect(said(lost(score("Trust", 5, 7)), "en")).not.toMatch(/One person|one blank|The rest/);
    // The counts are of the whole file, and this run has only a part of it.
    expect(said({ ...two, only: { column: "Gender", text: "f", groups: 2 } } as DataAnalysisResult, "en")).not.toContain("Support");
    expect(said(lost(), "en")).toContain("7 of 30 (23%). Check");
  });

  it("names only scores that explain who was left out, and says that others are left", () => {
    const score = (name: string, items: number, unscored: number, total?: boolean) => ({ name, items, min: 1, max: 5, minAnswered: 0.8, partial: 0, unscored, ...(total && { total }) });
    const base = tTest(0.03, -0.8);
    const said = (scores: ReturnType<typeof score>[], details = {}, locale: "ar" | "en" = "en") => buildReport({ ...base, details: { ...base.details, ...details }, preparation: { ...base.preparation, scores } } as DataAnalysisResult, locale).cautions!.join(" ");
    // The parts of a total are axes, and a blank answer does not lose an axis.
    const total = said([score("Quality", 4, 7, true), score("Speed", 5, 6), score("Care", 5, 5)]);
    expect(total).toContain("People without a score: 7 in “Quality” (scores in 4 of 4 axes needed). Check");
    // This total did without the axes that were missing.
    expect(said([score("Quality", 4, 0, true), score("Speed", 5, 6)])).toContain("(23%). Check");
    // More people than were left out: the analysis did not need this score.
    expect(said([score("Speed", 5, 12)])).toContain("(23%). Check");
    expect(said([score("Speed", 5, 5)], { fillMeans: true })).toContain("(23%). Check");
    expect(said([score("Speed", 5, 1)])).toContain("The rest, at least 6, lack an answer or a score in another column.");
    expect(said([score("Speed", 5, 1)], {}, "ar")).toContain("أما الباقون، وعددهم 6 على الأقل، فتنقصهم إجابة أو درجة في عمود آخر.");
  });

  it("writes a rule that is no whole percent as a number of answers", () => {
    const base = tTest(0.03, -0.8);
    const notes = (minAnswered: number) => buildReport({ ...base, preparation: { ...base.preparation, scores: [{ name: "Ease", items: 3, min: 1, max: 5, minAnswered, partial: 2, unscored: 0 }] } }, "en").footnotes.join(" ");
    expect(notes(2 / 3)).toContain("answered at least 2 of them");
    expect(notes(0.8)).toContain("answered at least 80% of them");
  });
});

describe("errors", () => {
  it("translates codes and names the column", () => {
    expect(explainError(new Error("data_error|constant_column|العمر"), "ar")).toMatch(/شبه متساوية.*العمر/);
    expect(explainError("data_error|r_missing|", "en")).toContain("R was not found");
  });
});

it("reads the items of an axis: mean, weight, level, highest and lowest", () => {
  const score = { key: "S1", names: ["الرضا"] };
  const result: DataAnalysisResult = {
    ...tTest(0.5, 0),
    analysis: "item_table",
    outcome: null,
    group: null,
    preparation: { codings: [], reversed: [], scores: [{ name: "الرضا", items: 2, min: 1, max: 5, minAnswered: 0.5, partial: 0, unscored: 0 }] },
    tables: [
      { id: "item_scores", subject: score, columns: [word("mean")], rows: [{ label: { key: "C1", names: ["أ"] }, cells: [4.5] }, { label: { key: "C2", names: ["ب"] }, cells: [2.25] }] },
      { id: "axis_scores", subject: null, columns: [word("mean"), word("weight"), word("level")], rows: [{ label: score, cells: [3.375, 67.5, 3] }] },
    ],
  } as DataAnalysisResult;
  const text = JSON.stringify(buildReport(result, "en"));
  expect(text).toContain("The mean of “الرضا” is 3.375 out of 5");
  expect(text).toContain("67.5%");
  expect(text).toContain("Its highest item is “أ” (4.500), and its lowest is “ب” (2.250).");
});

it("says that a row is a unit of two people, and how many units were left out", () => {
  const joined = { unit: "Family", roles: ["Mother", "Father"], units: 40, leftOut: 3, otherRows: 1 };
  const result = { ...tTest(0.5, 0), preparation: { codings: [], reversed: [], scores: [{ name: "All", items: 3, min: 1, max: 5, minAnswered: 1, total: true, partial: 0, unscored: 2 }], joined } } as DataAnalysisResult;
  const text = JSON.stringify(buildReport(result, "en"));
  expect(text).toContain("one unit of “Family” with two people: Mother and Father. Units: 40.");
  expect(text).toContain("one person in each role: 3.");
  expect(text).toContain("“All”: the mean of the scores of 3 axes");
  expect(JSON.stringify(buildReport(result, "ar"))).toContain("عدد الوحدات: 40");
});

it("names the people left out, and says which way a difference runs", () => {
  const joined = { unit: "Family", roles: ["Mother", "Father"], units: 4, leftOut: 0, otherRows: 0 };
  const excluded = { total: 3, rows: [7], answers: [{ column: "City", text: "Giza", count: 2 }] };
  const result = { ...tTest(0.5, 0), preparation: { codings: [], reversed: [], scores: [], joined, excluded, differences: [{ name: "Care (difference)", absolute: false }] } } as DataAnalysisResult;
  const text = JSON.stringify(buildReport(result, "en"));
  expect(text).toContain("decision (3): City = Giza (2), 1 rows of the file (7).");
  expect(text).toContain("A difference here is Mother minus Father");
  expect(text).not.toContain("size of a difference");
});

it("rounds halves the way people do", () => {
  expect(["3.4125", "-3.4125", "28.75", "2.0004", "123456.785"].map((v) => formatNumber("mean", Number(v)))).toEqual(["3.413", "-3.413", "28.750", "2.000", "123456.79"]);
  expect(formatNumber("percent", 28.75)).toBe("28.8");
  expect(formatNumber("mean", 1e25)).toBe((1e25).toFixed(2));
  expect([formatNumber("count|C4=5", 7), formatNumber("percent|C4=5", 31.25), formatNumber("rank", 1)]).toEqual(["7", "31.3", "1"]);
});

const cells = (key: string, names: string[], values: number[]) => ({ label: { key, names }, cells: values });
const table = (id: string, about: string | null, columns: string[], rows: ReturnType<typeof cells>[]) => ({
  id, subject: about === null ? null : { key: about, names: [about] }, columns: columns.map(word), rows,
});
const mediation = (low: number, high: number): DataAnalysisResult => ({
  ...tTest(0.5, 0),
  analysis: "mediation",
  outcome: "Y",
  group: null,
  robust: true,
  model: { focal: "X", mediators: ["M"], moderator: null, serial: false },
  tables: [
    table("coefficients", "M", ["b", "p"], [cells("constant", [], [1, 0.01]), cells("V1", ["X"], [0.48, 0.04])]),
    table("coefficients", "Y", ["b", "p"], [cells("constant", [], [1, 0.01]), cells("V1", ["X"], [0.25, 0.32]), cells("V2", ["M"], [0.51, 0.001])]),
    table("effects", null, ["b", "p"], [cells("total_effect", [], [0.5, 0.08]), cells("direct_effect", [], [0.25, 0.32])]),
    table("indirect", null, ["b", "boot_low", "boot_high"], [cells("V1|V2|V3", ["X", "M", "Y"], [0.24, low, high])]),
  ],
  notes: [
    { code: "boot_samples", detail: word("5000") },
    { code: "boot_seed", detail: word("20251225") },
  ],
});

describe("mediation report", () => {
  it("takes the interval, not a p-value, as the evidence, and draws each path with its own number", () => {
    const report = buildReport(mediation(0.01, 0.52), "en");
    expect(report.paragraphs[0]).toContain("related to “Y” through “M”");
    expect(report.paragraphs[1]).toContain("no sufficient evidence of a direct relationship");
    expect(buildReport(mediation(-0.02, 0.52), "en").paragraphs[0]).toContain("no sufficient evidence of an indirect relationship");
    const figure = report.figures![0];
    expect(figure.type === "paths" && figure.paths).toEqual([
      { from: 0, to: 1, text: "0.480", clear: true },
      { from: 0, to: 2, text: "0.250", clear: false },
      { from: 1, to: 2, text: "0.510", clear: true },
    ]);
    expect(report.footnotes.join(" ")).toContain("5000 samples, seed 20251225");
    expect(report.footnotes.join(" ")).toContain("HC3");
  });

  it("keeps the direction of a route in both languages", () => {
    const route = (locale: "ar" | "en") => buildReport(mediation(0.01, 0.52), locale).tables.at(-1)!.rows[0][0];
    expect(route("en")).toBe("\u200eX \u200e→\u200e M \u200e→\u200e Y");
    expect(route("ar")).toBe("\u200fX \u200f←\u200f M \u200f←\u200f Y");
  });
});

describe("PLS-SEM report", () => {
  const pls = (rhoC: number, htmt: number): DataAnalysisResult => ({
    ...tTest(0.5, 0),
    analysis: "pls",
    outcome: null,
    group: null,
    structure: {
      constructs: ["X", "M", "Y"].map((name) => ({ name, items: [`${name}1`, `${name}2`], formative: name === "X" })),
      paths: [[0, 1], [1, 2]],
    },
    tables: [
      table("pls_quality", null, ["rho_c", "ave"], [cells("L2", ["M"], [rhoC, 0.6]), cells("L3", ["Y"], [0.9, 0.7])]),
      table("htmt", null, ["htmt"], [cells("L2|L3", ["M", "Y"], [htmt])]),
      table("pls_r2", null, ["r2"], [cells("L2", ["M"], [0.25]), cells("L3", ["Y"], [0.1])]),
      table("pls_paths", null, ["b", "p"], [cells("L1|L2", ["X", "M"], [-0.5, 0.001]), cells("L2|L3", ["M", "Y"], [0.1, 0.3])]),
      table("pls_indirect", null, ["b", "boot_low", "boot_high"], [cells("L1|L2|L3", ["X", "M", "Y"], [-0.05, -0.2, 0.1])]),
    ],
    notes: [
      { code: "boot_samples", detail: word("5000") },
      { code: "boot_seed", detail: word("20251225") },
    ],
  });

  it("does not take a reliability above 1 for a good one", () => {
    const words = (rho: number, locale: "ar" | "en") => {
      const base = pls(0.8, 0.5);
      const quality = table("pls_quality", null, ["rho_a", "rho_c", "ave"], [cells("L2", ["M"], [rho, 0.8, 0.6]), cells("L3", ["Y"], [0.9, 0.9, 0.7])]);
      return buildReport({ ...base, tables: [quality, ...base.tables.slice(1)] }, locale).paragraphs.join("\n");
    };
    expect(words(5.9, "en")).toContain("A reliability above 1 is impossible, and it came out so for: “M”.");
    expect(words(5.9, "ar")).toContain("وقد جاء كذلك في: «M»");
    expect(words(1, "en")).not.toContain("impossible");
  });

  it("calls two axes different only when the interval and the other guide agree", () => {
    const words = (high: number, r: number) => {
      const none = null as unknown as number;
      const base = pls(0.8, 0.5);
      const both = [table("htmt", null, ["htmt", "boot_high"], [cells("L2|L3", ["M", "Y"], [0.5, high])]), table("fornell_larcker", null, ["L2", "L3"], [cells("L2", ["M"], [0.8, none]), cells("L3", ["Y"], [r, 0.7])])];
      return buildReport({ ...base, tables: [...base.tables.filter((t) => t.id !== "htmt"), ...both] }, "en").paragraphs.join("\n");
    };
    expect(words(0.8, 0.5)).toContain("every HTMT and its interval is at most 0.90, and each axis shares more with its own items");
    expect(words(0.95, 0.5)).toContain("The interval of HTMT goes above 0.90 for: “M” and “Y”.");
    expect(words(0.8, -0.72)).toContain("as with their own items (Fornell and Larcker): “M” and “Y”.");
    expect(words(0.95, 0.72)).not.toContain("are different from one another: every");
  });

  it("says why a limit of the fit in samples is missing", () => {
    const words = (high: number | null, locale: "ar" | "en") => {
      const fit = table("pls_fit_boot", "d_g", ["b", "boot_mean", "high_95"], [cells("saturated", [], [1.0, 1.4, high as number])]);
      return buildReport({ ...pls(0.8, 0.5), printout: [fit] }, locale, true).printout!.notes.join(" ");
    };
    expect(words(null, "en")).toContain("an average or a limit that rests on these samples is left out");
    expect(words(null, "ar")).toContain("لا نهاية لقيمة d_G");
    expect(words(2.1, "en")).not.toContain("is left out");
  });

  it("lets HTMT2 speak where it says something else than HTMT", () => {
    const none = null as unknown as number;
    const report = (first: number, second: number | null, high: number | null) => {
      const base = pls(0.8, first);
      const more = table("htmt2", null, ["htmt2", "boot_low", "boot_high"], [cells("L2|L3", ["M", "Y"], [second ?? none, 0.4, high ?? none])]);
      return buildReport({ ...base, tables: [...base.tables, more] }, "en");
    };
    const words = (...of: Parameters<typeof report>) => report(...of).paragraphs.join("\n");
    expect(words(0.5, 0.52, 0.7)).toContain("every HTMT and HTMT2 is at most 0.90");
    expect(words(0.88, 0.93, 0.97)).toContain("is above 0.90 for: “M” and “Y”.");
    expect(words(0.88, 0.89, 0.97)).toContain("The interval of HTMT2 goes above 0.90 for: “M” and “Y”.");
    for (const second of [0.93, 0.89]) expect(words(0.88, second, 0.97)).not.toContain("are different from one another: every");
    // Said once for a pair that HTMT names already.
    expect(words(0.95, 0.96, 0.99)).not.toContain("HTMT2");
    // A pair without the number did not pass it, and the page says why it is missing.
    expect(words(0.5, null, null)).toContain("every HTMT is at most 0.90");
    expect(report(0.5, null, null).footnotes.join(" ")).toContain("HTMT2 is missing where");
    expect(report(0.5, 0.52, 0.7).footnotes.join(" ")).not.toContain("HTMT2 is missing where");
  });

  it("reads the measures first, then only the relationships with enough evidence", () => {
    const report = buildReport(pls(0.8, 0.5), "en");
    const text = report.paragraphs.join("\n");
    expect(text).toContain("composite reliability is at least 0.70");
    expect(text).toContain("every HTMT is at most 0.90");
    expect(text).toContain("“X” has a negative relationship with “M”");
    expect(text).not.toContain("relationship with “Y”");
    expect(text).toContain("no sufficient evidence of an indirect relationship");
    const figure = report.figures![0];
    expect(figure.type === "structure" && [figure.constructs.map((c) => c.note), figure.paths.map((p) => [p.text, p.clear])]).toEqual([
      ["", "R² = 0.250", "R² = 0.100"],
      [["-0.500", true], ["0.100", false]],
    ]);
    expect(report.footnotes.join(" ")).toContain("5000 samples, seed 20251225");
    expect(report.footnotes.join(" ")).toContain("reliability does not apply: X.");
    // Never the regression heading, which would call it unstandardised.
    expect(report.tables.slice(-2).map((t) => t.headers[1])).toEqual(["Path coefficient", "Value (standardised)"]);
  });

  it("warns about weak reliability and axes that look the same", () => {
    const text = buildReport(pls(0.6, 0.95), "en").paragraphs.join("\n");
    expect(text).toContain("below the usual 0.70 for: “M”");
    expect(text).toContain("HTMT above 0.90): “M” and “Y”");
  });
});

describe("models fitted to covariances", () => {
  const named = (...names: string[]) => ({ key: names.join("|"), names });
  const rows = (id: string, columns: string[], list: [{ key: string; names: string[] }, (number | null)[]][], subject: { key: string; names: string[] } | null = null) => ({
    id, subject, columns: columns.map(word), rows: list.map(([label, values]) => ({ label, cells: values })),
  });
  const sem = (fit: number[], paths: [number, number][] = [], notes: DataAnalysisResult["notes"] = []): DataAnalysisResult => ({
    ...tTest(0.5, 0),
    analysis: "sem",
    outcome: null,
    group: null,
    structure: { constructs: ["X", "Y"].map((name) => ({ name, items: [`${name}1`, `${name}2`], formative: false })), paths, errors: [] },
    tables: [
      rows("sem_test", ["chi2", "df", "p"], [[word("model"), [71.544, 6, 0.0001]]]),
      rows("sem_fit", ["value", "ci_low", "ci_high"], ["cfi", "tli", "rmsea", "srmr"].map((k, i) => [word(k), [fit[i], null, null]])),
      ...["X", "Y"].map((n) => rows("sem_loadings", ["b", "beta"], [1, 2].map((i) => [named(`${n}${i}`), [1, 0.7 + i / 100]]), named(n))),
      ...(paths.length > 0
        ? [rows("sem_r2", ["r2"], [[named("Y"), [0.25]]]), rows("sem_paths", ["b", "p", "beta"], [[named("X", "Y"), [3, 0.001, -0.5]]])]
        : [rows("sem_joined", ["b", "p", "r"], [[named("X", "Y"), [2, 0.2, 0.1]]])]),
      rows("sem_add_errors", ["mi", "mi_low", "change"], [[named("X1", "Y1"), [63.7, 40.911, 1.2]]]),
    ],
    notes,
  });
  const text = (r: DataAnalysisResult) => buildReport(r, "en").paragraphs.join("\n");

  it("judges the fit by the usual guides and names what is outside them", () => {
    expect(text(sem([0.97, 0.96, 0.04, 0.03]))).toContain("fits the data well");
    expect(text(sem([0.93, 0.91, 0.07, 0.05]))).toContain("acceptable by the looser guides");
    expect(text(sem([0.97, 0.88, 0.11, 0.02]))).toMatch(/Outside the usual guides: TLI\s=\s0\.880, RMSEA\s=\s0\.110\. /);
  });

  it("is a confirmatory analysis without arrows, and says nothing about direction then", () => {
    const cfa = buildReport(sem([0.97, 0.96, 0.04, 0.03]), "en");
    expect(cfa.title).toBe("Confirmatory factor analysis (CFA): X, Y");
    expect(cfa.paragraphs.join()).not.toContain("direction of the arrows");
    expect(cfa.figures).toEqual([
      expect.objectContaining({
        type: "measurement",
        constructs: [
          { name: "X", items: [{ name: "X1", text: "0.710" }, { name: "X2", text: "0.720" }] },
          { name: "Y", items: [{ name: "Y1", text: "0.710" }, { name: "Y2", text: "0.720" }] },
        ],
        joined: [{ from: 0, to: 1, text: "0.100", clear: false }],
      }),
    ]);
    expect(cfa.footnotes.join()).not.toContain("PLS");
    const model = buildReport(sem([0.97, 0.96, 0.04, 0.03], [[0, 1]]), "en");
    expect(model.title).toContain("CB-SEM");
    expect(model.figures!.map((f) => f.type)).toEqual(["measurement", "structure"]);
    // The standardised value is the one in the sentence and on the arrow.
    expect(model.paragraphs.join("\n")).toContain("“X” has a negative relationship with “Y” (-0.500");
  });

  it("puts an impossible solution first, and suggests changes only with a reason", () => {
    const report = text(sem([0.97, 0.96, 0.04, 0.03], [], [{ code: "negative_variance", detail: named("X1") }]));
    expect(report.startsWith("Do not rely on this solution yet: the variance of “X1”")).toBe(true);
    expect(report).toContain("only where your theory");
  });

  it("says of an impossible solution what can be done and who decides, and that good numbers below it are no finding", () => {
    for (const code of ["negative_variance", "constructs_not_apart", "axes_impossible_together"]) {
      const bad = sem([0.99, 0.99, 0.03, 0.03], [[0, 1]], [{ code, detail: { key: "", names: ["X1", "Y1"] } }]);
      for (const locale of ["en", "ar"] as const) {
        const { paragraphs, cautions } = buildReport(bad, locale);
        const advice = paragraphs.findIndex((p) => (locale === "en" ? /^Do not rely on this as a finding.*The choice is yours/ : /^لا تعتمد على هذه النتيجة كدليل.*القرار لك/).test(p));
        expect(advice, code).toBe(1);
        expect(cautions).toContain(paragraphs[1]);
        // A chapter speaks of the study, and tells nobody what to do.
        expect(inThesisVoice(paragraphs[1], locale)).toMatch(locale === "en" ? /same solution\.$/ : /هذا الحل نفسه\.$/);
        expect(limitsOf(bad, locale)).toContain(paragraphs[1]);
      }
    }
    // Where the fit cannot be tested, nothing says that the rest can be read.
    const full = sem([1, 1, 0, 0], [[0, 1]], [{ code: "negative_variance", detail: { key: "", names: ["X1"] } }]);
    full.tables[0].rows[0].cells = [0, 0, null];
    expect(text(full)).toContain("its fit says nothing");
    expect(text(full)).not.toContain("can be read");
    // The page for the family or the workplace has no room for a doubt, so it says no finding at all.
    const plain = (notes: DataAnalysisResult["notes"]) => explain(sem([0.99, 0.99, 0.03, 0.03], [[0, 1]], notes), "en").say.join(" ");
    expect(plain([{ code: "negative_variance", detail: { key: "", names: ["X1"] } }])).toBe("This result cannot answer the question yet. The calculation ended at numbers that cannot be right together, so nothing is said here from it.");
    expect(plain([])).toContain("tend to be");
    // A sound model gets none of this.
    expect(text(sem([0.99, 0.99, 0.03, 0.03], [[0, 1]]))).not.toMatch(/Do not rely/);
  });

  it("does not print a number of people that nobody can find", () => {
    expect(formatNumber("need_05_80", 1267736345298)).toBe("> 1,000,000");
    expect(formatNumber("need_05_80", 619)).toBe("619");
    expect(formatNumber("n", 1267736345298)).toBe("1267736345298");
  });

  it("does not tell a share above 100% as a finding", () => {
    const model = sem([0.97, 0.96, 0.04, 0.03], [[0, 1]], [{ code: "negative_variance", detail: named("Y") }]);
    model.tables.find((t) => t.id === "sem_r2")!.rows[0].cells = [2.221];
    expect(text(model)).not.toContain("accounts for 222.1% of the differences");
    expect(text(model)).toMatch(/came out at 222\.1%\. More than all of it cannot be/);
    expect(buildReport(model, "ar").paragraphs.join("\n")).toContain("فهذا الرقم بلا معنى");
  });
});

it("shows an English name beside the Arabic one only where SPSS has that table", () => {
  const titles = buildReport(mediation(0.01, 0.52), "ar").tables.map((t) => t.title);
  expect(titles[0]).toBe("معاملات الانحدار (Coefficients): M");
  expect(titles.at(-1)).toBe("العلاقات غير المباشرة (الأثر غير المباشر)");
  const items = { ...mediation(0.01, 0.52), analysis: "item_table" as const, tables: [table("item_counts", "S", ["n"], [cells("V1", ["Q1"], [5])])] };
  expect(buildReport(items, "ar").tables[0].title).toBe("إجابات كل فقرة: S");
});

describe("rank tests, repeated measures and categories", () => {
  const table = (id: string, columns: string[], rows: [ReturnType<typeof word> | { key: string; names: string[] }, (number | null)[]][], subject: { key: string; names: string[] } | null = null) => ({
    id, subject, columns: columns.map(word), rows: rows.map(([label, cells]) => ({ label, cells })),
  });
  const named = (...names: string[]) => ({ key: names.join("|"), names });
  const base = { ...tTest(0.5, 0.1), notes: [] };

  it("lets the exact p-value lead and names the higher group", () => {
    const result: DataAnalysisResult = {
      ...base,
      tables: [
        table("group_ranks", ["n", "mean_rank"], [[named("A"), [8, 5]], [named("B"), [8, 12]]]),
        table("mann_whitney", ["u", "z", "p", "p_exact"], [[word("mann_whitney"), [10, -2.1, 0.036, 0.02]]]),
        table("effect_size", ["value"], [[word("rank_biserial"), [-0.6]]]),
      ],
    };
    const text = buildReport(result, "en").paragraphs.join(" ");
    expect(text).toContain("higher in “B” than in “A”");
    expect(text).toContain("p = .020");
    expect(text).toContain("80.0% of cases");
  });

  it("uses Fisher's test when the expected counts are low, and never claims there is no relationship", () => {
    const result: DataAnalysisResult = {
      ...base,
      analysis: "association",
      tables: [
        table("chi_square", ["chi2", "df", "p"], [[word("pearson_chi2"), [9, 4, 0.04]], [word("fisher_simulated"), [null, null, 0.07]]]),
        table("effect_size", ["value"], [[word("cramer_v"), [0.3]]]),
      ],
      notes: [{ code: "fisher_leads", detail: word("44.0") }],
    };
    for (const locale of ["en", "ar"] as const) {
      const report = buildReport(result, locale);
      expect(report.paragraphs[0]).toContain("p = .070");
      expect(report.paragraphs[0]).toContain(locale === "en" ? "does not prove" : "لا يثبت");
      expect(report.title).toContain("الدرجة × النوع");
    }
  });

  it("describes a change in the direction it went", () => {
    const result: DataAnalysisResult = {
      ...base,
      analysis: "repeated",
      outcome: null,
      group: null,
      tables: [
        table("repeated_stats", ["mean"], [[named("قبل"), [2]], [named("بعد"), [3.5]]]),
        table("paired_test", ["diff", "t", "p"], [[named("قبل", "بعد"), [-1.5, -4, 0.0004]]]),
        table("effect_size", ["value"], [[word("cohen_dz"), [-0.8]]]),
      ],
    };
    const report = buildReport(result, "ar");
    expect(report.title).toContain("قبل، بعد");
    expect(report.paragraphs[0]).toContain("متوسط «قبل» أقل من متوسط «بعد» بمقدار \u200e1.500\u200e");
    expect(report.paragraphs[0]).toContain("عند نفس الأشخاص");
    // Two people for one unit are no same person.
    const joined = { unit: "Family", roles: ["Mother", "Father"], units: 40, leftOut: 0, otherRows: 0 };
    const pairs = buildReport({ ...result, preparation: { ...result.preparation, joined } }, "en");
    expect(pairs.title).toMatch(/^Comparison for the same “Family”/);
    expect(pairs.paragraphs[0]).toMatch(/^For the same “Family”, the average of/);
    expect([pairs.title, ...pairs.paragraphs].join(" ")).not.toContain("the same people");
  });

  it("says before anything else that rows go together, and gives no advice in a file", () => {
    const result = { ...tTest(0.001, -0.9), notes: [{ code: "matched_rows", detail: { key: "V1", names: ["Family"] } }] };
    for (const locale of ["en", "ar"] as const) {
      const report = buildReport(result, locale);
      expect(report.cautions).toContain(report.paragraphs[0]);
      expect(report.paragraphs[0]).toMatch(locale === "en" ? /“Family”.*not independent.*Prepare the questionnaire/ : /«Family».*ليست مستقلة.*جهّز الاستبيان/);
      expect(asHandedIn(report).paragraphs[0]).toMatch(locale === "en" ? /does not allow for that\.$/ : /لا يراعي ذلك\.$/);
    }
  });

  it("sends the mother and the children of one family to the analysis of places, not of pairs", () => {
    const result = { ...tTest(0.001, -0.9), notes: [{ code: "one_and_many", detail: { key: "V1", names: ["Family"] } }] };
    for (const locale of ["en", "ar"] as const) {
      const report = buildReport(result, locale);
      expect(report.cautions).toContain(report.paragraphs[0]);
      expect(report.paragraphs[0]).toMatch(locale === "en" ? /“Family” are alike.*“People inside places \(multilevel\)” instead/ : /«Family» الواحد متشابهون.*«أشخاص داخل أماكن/);
      expect(asHandedIn(report).paragraphs[0]).toMatch(locale === "en" ? /does not allow for that\.$/ : /لا يراعي ذلك\.$/);
    }
  });
});

describe("cause map report", () => {
  const node = (name: string, hidden = false) => ({ name, hidden, x: 0, y: 0 });
  const effect = (b: number, low: number, high: number) => cells("held", [], [b, low, high, low > 0 ? 0.001 : 0.4]);
  const causeMap = (low: number, lacking: number[], p: number): DataAnalysisResult => ({
    ...tTest(0.5, 0),
    analysis: "cause_map",
    outcome: "Y",
    group: null,
    map: { nodes: [node("X"), node("Y"), node("Z"), node("W"), node("U", true)], arrows: [[0, 1], [2, 0], [2, 1], [4, 0], [4, 1]], focal: 0, outcome: 1, held: [2], lacking, claims: [[0, 3]] },
    tables: [
      table("map_effect", null, ["b", "ci_low", "ci_high", "p"], [cells("alone", [], [0.7, 0.5, 0.9, 0.001]), effect(0.5, low, 0.8)]),
      table("overturn", null, ["partial_r2", "to_unclear", "to_gone"], [cells("V1", ["X"], [20, 12.34, 23.1])]),
      table("hidden_limit", null, ["times_unclear", "times_gone"], [cells("V3", ["Z"], [1.52, 3.44])]),
      table("map_checks", null, ["r", "n", "p", "p_holm"], [cells("V1|V4|V3", ["X", "W", "Z"], [0.3, 100, p, p])]),
    ],
    notes: [],
  });

  it("ties the answer to the map, and says what could overturn it", () => {
    const report = buildReport(causeMap(0.2, [], 0.5), "en");
    const text = report.paragraphs.join("\n");
    expect(text).toContain("If your map is right, each point more of “X” raises “Y” by 0.500");
    expect(text).toContain("0.700 instead of 0.500");
    expect(text).toContain("explains 23.1% of what is left");
    expect(text).toContain("must be 1.5 times as strong to make the result unclear, and 3.4 times to remove it");
    expect(text).toContain("do not contradict the map");
    expect(text).not.toContain("could not be checked");
    const partly = { ...causeMap(0.2, [], 0.5), notes: [{ code: "checks_left_out", detail: { key: "2", names: [] } }] };
    expect(buildReport(partly, "en").paragraphs.join("\n")).toContain("could not be checked: 2.");
    expect(report.tables.at(-1)!.rows[0][0]).toBe("X - W (holding Z)");
    const figure = report.figures![0];
    expect(figure.type === "map" && [figure.arrows[0].text, figure.nodes[2].tone, figure.nodes[4].dashed]).toEqual(["0.500", "accent", true]);
  });

  it("names a missing cause and a disagreement, and has nothing to overturn without a clear answer", () => {
    const text = buildReport(causeMap(0.2, [4], 0.01), "en").paragraphs.join("\n");
    expect(text).not.toContain("If your map is right");
    expect(text).toContain("not complete, because “U” affects both sides");
    expect(text).toContain("“X” and “W” are unrelated once “Z” is held constant, but in the data they are related");
    const unclear = buildReport(causeMap(-0.2, [], 0.5), "ar").paragraphs.join("\n");
    expect(unclear).toContain("لا توجد أدلة كافية على أن «X» يؤثر في «Y» بعد تثبيت «Z»");
    expect(unclear).not.toContain("سبب ناقص يفسر");
  });
});

describe("a question about a regression", () => {
  const cells = (cols: string[], rows: [string, number[]][]) => ({ columns: cols.map(word), rows: rows.map(([k, c]) => ({ label: word(k), cells: c })) });
  const asked = (diff: number, low: number, high: number, matters: number | null): DataAnalysisResult => ({
    ...tTest(0.01, -0.9),
    analysis: "ask",
    outcome: "Satisfaction",
    group: null,
    question: { factor: "Training", from: "2", to: "4", matters, groups: false, others: ["Age"] },
    tables: [
      { id: "answer", subject: null, ...cells(["diff", "se", "ci_low", "ci_high"], [["difference", [diff, 0.1, low, high]]]) },
      { id: "expected", subject: null, ...cells(["expected", "se", "ci_low", "ci_high"], [["from", [3, 0.1, 2.8, 3.2]], ["to", [3 + diff, 0.1, 2.9 + diff, 3.2 + diff]]]) },
    ],
  });
  const words = (r: DataAnalysisResult) => buildReport(r, "en").paragraphs.join(" ");

  it("says how large the difference is, with its interval and without a cause", () => {
    const text = words(asked(0.6, 0.4, 0.8, null));
    expect(text).toContain("is 4 instead of 2, with the other factors alike");
    expect(text).toContain("higher by 0.600 (95% interval of the difference: 0.400 to 0.800)");
    expect(text).toContain("does not show that changing the factor would change the result");
    expect(text).not.toContain("care about");
    expect(words(asked(-0.6, -0.8, -0.4, null))).toContain("lower by 0.600");
  });

  it("judges the whole interval against the smallest difference that matters", () => {
    expect(words(asked(0.6, 0.4, 0.8, 0.3))).toContain("The difference matters");
    expect(words(asked(-0.6, -0.8, -0.4, 0.3))).toContain("The difference matters");
    expect(words(asked(0.1, 0.02, 0.18, 0.3))).toContain("too small to matter");
    expect(words(asked(0.1, -0.2, 0.4, 0.3))).toMatch(/includes zero.*not enough information/);
  });

  it("draws both averages and names the values in the table", () => {
    const report = buildReport(asked(0.6, 0.4, 0.8, null), "en");
    expect(report.figures).toMatchObject([{ type: "change", points: [{ name: "2", value: 3 }, { name: "4", value: 3.6 }] }]);
    expect(report.tables[1].rows.map((r) => r[0])).toEqual(["Training: 2", "Training: 4"]);
    expect(buildReport(asked(0.6, 0.4, 0.8, null), "ar").tables.map((t) => t.title).join()).not.toContain("(");
  });
});

describe("prediction for new people", () => {
  const table = (id: string, cols: string[], rows: [string, (number | null)[]][]) => ({
    id, subject: null, columns: cols.map(word), rows: rows.map(([k, cells]) => ({ label: word(k), cells })),
  });
  const tested = (unseen: number, miss: number): DataAnalysisResult => ({
    ...tTest(0.01, -0.9),
    analysis: "prediction",
    outcome: "Satisfaction",
    group: null,
    notes: [
      { code: "factor", detail: { key: "V1", names: ["Training"] } },
      { code: "fold_repeats", detail: word("20") },
      { code: "fold_seed", detail: word("7") },
    ],
    tables: [
      table("prediction", ["r2", "mae", "rmse"], [["same_people", [0.45, 0.4, 0.5]], ["new_people", [unseen, miss, 0.6]], ["new_tenths", [unseen, miss, 0.6]], ["average_only", [0, 0.5, 0.7]]]),
      table("prediction_range", ["half_width", "inside"], [["one_person", [1.1, 94.2]]]),
      table("prediction_groups", ["n", "predicted", "actual", "low80", "high80"], [["group1", [12, 2, 2.1, 1.5, 2.9]], ["group2", [8, 3, 2.8, null, null]]]),
    ],
  });
  const words = (r: DataAnalysisResult) => buildReport(r, "en").paragraphs.join(" ");

  it("compares the misses with guessing the average", () => {
    const text = words(tested(0.38, 0.42));
    expect(text).toContain("misses by 0.420 on average. Guessing the average for everyone misses by 0.500");
    expect(text).toContain("the model is 16% closer");
    expect(text).toContain("45% of the differences among the people it learned from, and 38% among new people");
    expect(text).toContain("inside its range for 94.2% of people");
  });

  it("never praises a model that does not help", () => {
    expect(words(tested(-0.02, 0.49))).toMatch(/no better for new people than guessing the average.*none among new people/);
    expect(words(tested(-0.02, 0.49))).not.toContain("closer");
    expect(words(tested(0.01, 0.499))).toContain("hardly closer");
  });

  it("draws the groups and names the factors", () => {
    const report = buildReport(tested(0.38, 0.42), "en");
    expect(report.figures).toMatchObject([{ type: "guesses", groups: [{ guess: 2, real: 2.1, low: 1.5 }, { guess: 3, low: null }] }]);
    expect(report.tables[2].rows.map((r) => r[0])).toEqual(["Group 1", "Group 2"]);
    expect(report.footnotes.join(" ")).toMatch(/regression on: Training.*20 random divisions, seed 7/);
  });
});

describe("the numbers as a thesis wants them", () => {
  afterEach(() => changeLook(DEFAULT_LOOK));
  const table = (p: number, locale: "ar" | "en" = "en") => buildReport(tTest(p, -0.9), locale).tables[1].rows[0].slice(1).map((c) => c.replace(/\u200e/g, ""));

  it("writes two digits, but never hides a value, its bias or its side of the usual guide", () => {
    changeLook({ digits: 2 });
    expect(["mean", "t"].map((k) => formatNumber(k, 3.4182))).toEqual(["3.42", "3.42"]);
    expect([0.0049, -0.0049, 0.0123, -0.0004].map((v) => formatNumber("b", v))).toEqual(["0.005", "-0.005", "0.01", "-0.0004"]);
    expect(formatNumber("bias", 0.0123)).toBe("0.012");
    // 0.697 is below the guide of 0.7, and 0.70 would say that it is not.
    expect([0.697, 0.713].map((v) => formatNumber("loading", v))).toEqual(["0.697", "0.71"]);
    expect([0.904, 0.894].map((v) => formatNumber("htmt", v))).toEqual(["0.904", "0.89"]);
    // The strict guide counts too, and a loading under another name is still one.
    expect([0.947, 0.968].map((v) => formatNumber("cfi", v))).toEqual(["0.947", "0.97"]);
    expect([formatNumber("rmsea", 0.083), formatNumber("omega", 0.697), formatNumber("d", -0.196)]).toEqual(["0.083", "0.697", "-0.196"]);
    expect([formatNumber("beta", 0.697), formatNumber("beta", 0.697, "loading")]).toEqual(["0.70", "0.697"]);
    // Three digits would say the same as two.
    expect(formatNumber("loading", 0.69996)).toBe("0.70");
    expect(formatNumber("mean", 3.4182, undefined, 3)).toBe("3.418");
    expect(formatNumber("p", 0.0321)).toBe(".032");
    expect(formatNumber("n", 12)).toBe("12");
  });

  it("writes the zero of a p-value everywhere or nowhere, and never moves one over the level", () => {
    expect([0.0321, 0.0004, 0.9999, 0.05004].map(formatP)).toEqual([".032", "< .001", "> .999", ".0500"]);
    changeLook({ zero: true });
    expect([0.0321, 0.0004, 0.9999, 0.05004].map(formatP)).toEqual(["0.032", "< 0.001", "> 0.999", "0.0500"]);
    expect(buildReport(tTest(0.0321, -0.9), "en").paragraphs[0]).toContain("p = 0.032");
  });

  it("puts a star beside the value, says what it means, and gives none to a value above the level", () => {
    const legend = (p: number) => buildReport(tTest(p, -0.9), "ar").footnotes.some((f) => f.includes("بجانب النجمة"));
    expect([table(0.0321)[1], legend(0.0321)]).toEqual([".032", false]);
    changeLook({ stars: true });
    expect([0.0321, 0.0099, 0.0004, 0.05, 0.2].map((p) => table(p, "ar")[1])).toEqual([".032*", ".0099**", "< .001**", ".050", ".200"]);
    expect([0.0321, 0.2].map(legend)).toEqual([true, false]);
    // The line about the file and the programs stays the last one, which every file relies on.
    expect(buildReport(tTest(0.0321, -0.9), "en").footnotes.at(-1)).toContain("Thesis Studio");
    // The whole number stands behind the cell, for Excel.
    expect(buildReport(tTest(0.0321, -0.9), "ar").tables[1].numbers).toEqual([[-2.1, 0.0321, -0.75]]);
  });
});

describe("how a result was calculated", () => {
  const how = (r: DataAnalysisResult, locale: "ar" | "en") => Object.fromEntries((buildReport(r, locale).how ?? []).map(([k, v]) => [k, v.replace(/\u200e/g, "")]));

  it("says the level, the people, the file and the programs in both languages", () => {
    expect(how(tTest(0.03, -0.9), "en")).toMatchObject({ "Significance level": "0.05, two-sided", "People used": "23 of 30", "Data file": "a.xlsx", Programs: "Thesis Studio 0.1.0, R 4.6.2", "Fingerprint of the file": "0123456789ab" });
    expect(how(tTest(0.03, -0.9), "ar")).toMatchObject({ "مستوى الدلالة": "0.05 من طرفين", "عدد المستخدم": "23 من 30", "بصمة الملف": "0123456789ab" });
  });

  it("names the intervals that are in its tables, and no level where nothing is judged", () => {
    const withCi = tTest(0.03, -0.9);
    withCi.tables[1].columns.push(word("ci_low"), word("ci_high"));
    withCi.tables[1].rows[0].cells.push(-1.4, -0.1);
    expect(how(withCi, "en")["Confidence intervals"]).toBe("95%");
    expect(how(withCi, "ar")["فترات الثقة"]).toBe("95%");
    const means = { ...tTest(0.03, -0.9), analysis: "descriptives" as const, tables: [{ id: "descriptives", subject: null, columns: [word("n"), word("mean")], rows: [{ label: { key: "V1", names: ["الدرجة"] }, cells: [12, 3.5] }] }] };
    expect(Object.keys(how(means, "en"))).not.toContain("Significance level");
  });
});

describe("answers in words", () => {
  const counted = (rows: [name: string, n: number, share: number][], missing = 0): DataAnalysisResult => ({
    ...tTest(0.03, -0.9),
    analysis: "descriptives",
    tables: [
      {
        id: "frequencies",
        subject: { key: "V1", names: ["النوع"] },
        columns: [word("n"), word("percent"), word("valid_percent")],
        rows: [
          ...rows.map(([name, n, share], i) => ({ label: { key: `V1=${i + 1}`, names: [name] }, cells: [n, share, share] })),
          ...(missing ? [{ label: { key: "missing", names: [] }, cells: [missing, 1, null] }] : []),
          { label: { key: "total", names: [] }, cells: [rows.reduce((sum, r) => sum + r[1], missing), 100, null] },
        ],
      },
    ],
  });
  const said = (r: DataAnalysisResult, locale: "ar" | "en") => buildReport(r, locale).paragraphs.map((p) => p.replace(/\u200e/g, ""));

  it("have a sentence for the commonest one, out of those who answered", () => {
    const one = counted([["ذكر", 108, 47.368], ["أنثى", 120, 52.632]], 3);
    expect(said(one, "ar")).toEqual(["أكثر إجابة في «النوع» هي «أنثى» (120 من 228، أي 52.6%)."]);
    expect(said(one, "en")).toEqual(["The most frequent answer to “النوع” is “أنثى” (120 of 228, 52.6%)."]);
  });

  it("name both answers when two are equally common, and none when all differ or all are the same", () => {
    expect(said(counted([["أ", 10, 40], ["ب", 10, 40], ["ج", 5, 20]]), "ar")).toEqual(["أكثر إجابتين في «النوع» هما «أ» و«ب» (10 من 25 لكل منهما، أي 40.0%)."]);
    expect(said(counted([["أ", 5, 33.3], ["ب", 5, 33.3], ["ج", 5, 33.3]]), "ar")).toEqual([]);
    expect(said(counted([["أ", 1, 50], ["ب", 1, 50]]), "ar")).toEqual([]);
  });
});
