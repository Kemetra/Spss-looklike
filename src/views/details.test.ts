import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, SPSS_WAY, detailsAsked, readChoices, readDetails, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { questionOf } from "./outputs";
import { SOURCES, partsOf, sourcesOf } from "./references";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
/** Everything that the reference list takes from a result. */
const cited = (r: DataAnalysisResult) => [...(sourcesOf(r) ?? []), ...partsOf(r).flatMap((p) => p.sources)].map((id) => SOURCES[id]).join("\n");
const choices = (patch: Partial<Choices>): Choices => ({ ...NO_CHOICES, ...patch });
const report = (name: string, locale: "ar" | "en" = "en") => buildReport(results[name], locale);
const tableOf = (name: string, title: string, locale: "ar" | "en" = "en") => report(name, locale).tables.find((t) => t.title.includes(title))!;

describe("small choices in the request", () => {
  it("stays out of a request that keeps everything as the app does it", () => {
    for (const kind of ["descriptives", "item_table", "mediation", "moderation", "pls", "sem", "find_factors"] as const) {
      expect(readDetails(choices({ kind })), kind).toBeNull();
      expect(detailsAsked(choices({ kind })), kind).toBe(false);
    }
  });

  it("sends only what the analysis uses", () => {
    const all = { manySamples: true, levels: "none", aroundMean: true, contrasts: true, shape: true, mediators: ["V1", "V2"] } as const;
    const of = (kind: Choices["kind"], patch: Partial<Choices> = {}) => readDetails(choices({ ...all, mediators: [...all.mediators], kind, ...patch }));
    expect(of("mediation")).toEqual({ samples: 10000, contrasts: true });
    expect(of("mediation", { mediators: ["V1"] })).toEqual({ samples: 10000 });
    expect(of("moderation")).toEqual({ aroundMean: true });
    expect(of("item_table")).toEqual({ levels: 0 });
    expect(of("item_table", { levels: "3" })).toEqual({ levels: 3 });
    expect(of("descriptives")).toEqual({ shape: true });
    expect(of("pls")).toEqual({ samples: 10000 });
    expect(of("correlation")).toBeNull();
  });

  it("asks for factors as SPSS usually finds them, and not when a number is typed", () => {
    const columns = ["V1", "V2", "V3", "V4"].map((key): DataColumn => ({
      key, name: key, description: null, kind: "numeric", valid: 60, missing: 0, distinct: 40, strayText: [], categorical: false, labelled: false, suspectCodes: [], origin: null, answers: [],
    }));
    const data = { token: "t", fileName: "f.csv", rows: 60, sheet: null, sheets: [], encoding: null, sha256: "x", preview: [], columns } as unknown as DatasetSummary;
    const asked = (patch: Partial<Choices>) => readChoices(data, choices({ kind: "find_factors", chosen: columns.map((c) => c.key), ...patch })).request?.factoring;
    expect(asked({})).toEqual({ count: null, extraction: "axis", rotation: "promax" });
    expect(asked({ ...SPSS_WAY, hideBelow: 40 })).toEqual({ count: null, rule: "eigenvalue", extraction: "components", rotation: "varimax", hideBelow: 40 });
    expect(asked({ ...SPSS_WAY, factorCount: "2" })).toEqual({ count: 2, extraction: "components", rotation: "varimax" });
  });
});

describe("small choices in the report", () => {
  it("shows the shape beside the averages, and says that a test of normality decides nothing", () => {
    const { paragraphs, footnotes } = report("shape");
    expect(paragraphs).toContain("By skewness and kurtosis, no column is far from the shape of a normal curve.");
    expect(footnotes.join("\n")).toContain("do not choose your analysis");
    expect(tableOf("shape", "Skewness and kurtosis").headers).toEqual(["", "Skewness", "Std. Error of skewness", "Kurtosis", "Std. Error of kurtosis"]);
    expect(tableOf("shape", "Tests of Normality").rows.at(-1)).toEqual(["Age", "0.143", "< .001", "0.938", "< .001", "117"]);
    // A column without a shape is named, and so is a test that is not made for this many people.
    const left = structuredClone(results.shape);
    left.notes.push({ code: "no_shape", detail: { key: "V9", names: ["Shift"] } });
    const normality = left.tables.find((t) => t.id === "normality")!;
    normality.rows[0].cells[normality.columns.findIndex((c) => c.key === "shapiro")] = null;
    const partly = buildReport(left, "en");
    expect(partly.paragraphs.join("\n")).toContain("not calculated for “Shift”");
    expect(partly.footnotes.join("\n")).toContain("up to 5000 answers, so it is missing for:");
    expect(footnotes.join("\n")).not.toContain("5000 answers");
    const far = structuredClone(results.shape);
    far.tables.find((t) => t.id === "shape")!.rows[0].cells[0] = -2.4;
    expect(buildReport(far, "en").paragraphs.join("\n")).toContain("far from the shape of a normal curve in: “Mean ease”.");
  });

  it("names Kendall's number as its own, and not as r", () => {
    const { paragraphs, footnotes } = report("kendall");
    expect(paragraphs[0]).toMatch(/\(τb = 0\.\d{3}, p/);
    expect(footnotes.join("\n")).toContain("Kendall's tau-b.");
    expect(tableOf("kendall", "Correlation details").headers[1]).toBe("Kendall's tau-b (τb)");
    expect(cited(results.kendall)).toContain("The treatment of ties in ranking problems");
  });

  it("sets each route against the others by name", () => {
    const table = tableOf("route_contrasts", "One route against another");
    expect(table.rows).toHaveLength(3);
    for (const [name] of table.rows) expect(name).toMatch(/^\(.*Mean ease.*Mean satisfaction\) minus \(.*Mean ease.*Mean satisfaction\)$/s);
    const [b1, b2, d12] = [0, 1].map((i) => results.route_contrasts.tables.find((t) => t.id === "indirect")!.rows[i].cells[0]!).concat(results.route_contrasts.tables.find((t) => t.id === "route_contrasts")!.rows[0].cells[0]!);
    expect(d12).toBeCloseTo(b1 - b2, 12);
    expect(report("route_contrasts").footnotes.join("\n")).toContain("10000 samples");
  });

  it("looks around the mean when asked, and at percentiles otherwise", () => {
    const [asked, usual] = ["around_mean", "moderation"].map((n) => report(n).footnotes.join("\n"));
    expect(asked).toContain("one standard deviation below and above it");
    expect(asked).not.toContain("percentiles");
    expect(usual).toContain("16th, 50th and 84th percentiles");
    expect(report("around_mean").paragraphs[1]).toMatch(/^When “Mean interaction” is one standard deviation below the mean \(/);
  });

  it("describes a mean with three words on a scale of five", () => {
    const { tables, footnotes } = report("three_levels");
    const words = new Set(tables.filter((t) => t.headers.includes("Level")).flatMap((t) => t.rows.map((r) => r[t.headers.indexOf("Level")])));
    expect([...words].every((w) => ["low", "medium", "high"].includes(w))).toBe(true);
    expect(footnotes.join("\n")).toContain("low ≤ 2.33, medium ≤ 3.67, high ≤ 5.00");
    const none = buildReport({ ...results.three_levels, details: { levels: 0 } }, "en");
    expect(none.footnotes.join("\n")).not.toContain("Limits of the levels");
  });

  it("leaves small loadings blank in the table and keeps them in the result", () => {
    const { tables, paragraphs, footnotes } = report("factors_spss");
    const shown = tables.find((t) => t.title === "Rotated Component Matrix")!;
    const kept = results.factors_spss.tables.find((t) => t.id === "factor_loadings")!;
    kept.rows.forEach((r, i) => kept.columns.forEach((c, j) => {
      if (!c.key.startsWith("factor")) return;
      const small = Math.abs(r.cells[j]!) < 0.4;
      expect(shown.rows[i][j + 1] === "", `${i}, ${j}`).toBe(small);
      expect(shown.numbers![i][j] === null).toBe(small);
    }));
    expect(shown.rows.flat()).toContain("");
    expect(footnotes.join("\n")).toContain("Loadings below 0.40 are left blank");
    expect(footnotes.join("\n")).toContain("principal components on the correlations, with Varimax rotation");
    expect(paragraphs.join("\n")).toContain("one for each eigenvalue above 1, as you chose");
    expect(cited(results.factors_spss)).toContain("Kaiser, H. F. (1960)");
    expect(cited(results.find_factors)).not.toContain("Kaiser, H. F. (1960)");
  });

  it("names the rotation that was used", () => {
    expect(report("factors_oblimin").footnotes.join("\n")).toContain("Direct Oblimin (delta 0) rotation");
    expect(report("find_factors").footnotes.join("\n")).toContain("Promax (kappa 4) rotation");
    expect(report("factors_oblimin", "ar").tables.some((t) => t.title.includes("undefined"))).toBe(false);
  });

  it("says that Mauchly's test does not choose the row", () => {
    expect(tableOf("three_times", "Mauchly").rows).toHaveLength(1);
    expect(report("three_times").footnotes.join("\n")).toContain("It does not choose the row");
    expect(report("repeated").footnotes.join("\n")).not.toContain("Mauchly");
  });

  it("says which models AIC and BIC can choose between, and stays silent where they are not shown", () => {
    const only = "models of the same items and the same people";
    expect(report("sem").footnotes.join("\n")).toContain(only);
    expect(report("sem", "ar").footnotes.join("\n")).toContain("نماذج لها نفس الفقرات ونفس الأشخاص");
    const without = structuredClone(results.sem);
    const fit = without.tables.find((t) => t.id === "sem_fit")!;
    fit.rows = fit.rows.filter((r) => !["aic", "bic"].includes(r.label.key));
    expect(buildReport(without, "en").footnotes.join("\n")).not.toContain(only);

    // In PLS each result has its own BIC, in the full list of numbers.
    const pls = structuredClone(results.pls);
    const notes = () => buildReport(pls, "en", true).printout?.notes.join("\n") ?? "";
    expect(notes()).not.toContain("BIC");
    const share = pls.tables.find((t) => t.id === "pls_r2")!;
    share.columns.push({ key: "bic", names: [] });
    share.rows.forEach((r, i) => r.cells.push(-10 - i));
    expect(notes()).toContain("models that explain the same axis");
    expect(notes()).toContain("does not compare two axes with each other");
  });

  it("tells two results apart when only a small choice differs", () => {
    const plain = { ...results.mediation, details: {} };
    expect(questionOf(plain)).toBe(questionOf(results.mediation));
    expect(questionOf({ ...plain, details: { samples: 10000 } })).not.toBe(questionOf(plain));
    const hidden = { ...results.find_factors, factoring: { ...results.find_factors.factoring!, hideBelow: 40 } };
    expect(questionOf(hidden)).toBe(questionOf(results.find_factors));
  });
});
