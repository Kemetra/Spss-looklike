import { describe, expect, it } from "vitest";
import { resultForAi } from "../ai";
import type { AnalysisKind, DataAnalysisResult, DataColumn, DatasetSummary, ResultTable } from "../types/dataAnalysis";
import { NO_CHOICES, keepKnown, moveChoices, readChoices, readSession, type Choices, type SavedSession } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { detailsIn } from "./chapterTables";
import { findingsFor, findingsOf, isRobust, testName } from "./findings";
import { firstPick, sourceOf } from "./joinedFit";
import { sourcesOfTable } from "./joinedReport";
import { isDoubted } from "./modelChecks";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";

const column = (key: string, name: string, more: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 60, missing: 0, distinct: 30, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...more,
});
const file = (columns: DataColumn[]): DatasetSummary => ({ token: "t", sha256: "one", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 60, preview: [], columns });
const data = file([column("V1", "w1"), column("V2", "w2"), column("V3", "w3"), column("V4", "class", { kind: "text", distinct: 25 }), column("V5", "sex", { kind: "text", distinct: 2 }), column("V6", "own code", { distinct: 60 })]);
const ask = (choices: Partial<Choices>) => readChoices(data, { ...NO_CHOICES, ...choices });

describe("the choices", () => {
  it("a place may have many words, but not a different one for each person", () => {
    const form = ask({ kind: "nested", outcome: "V1", group: "V4" });
    expect(form.groups.map((c) => c.key)).toEqual(["V2", "V3", "V4", "V5"]);
    expect(form.request).toMatchObject({ analysis: "nested", outcome: "V1", group: "V4", variables: [], further: { split: false } });
    expect(form.options.map((c) => c.key)).not.toContain("V4");
    // Nothing to split without a factor.
    expect(ask({ kind: "nested", outcome: "V1", group: "V4", split: true }).request?.further.split).toBe(false);
    expect(ask({ kind: "nested", outcome: "V1", group: "V4", split: true, chosen: ["V2"] }).request?.further.split).toBe(true);
    expect(ask({ kind: "nested", outcome: "V1", group: "V4", byPlace: true }).request?.robust).toBe(false);
    expect(ask({ kind: "nested", outcome: "V1", group: "V4", byPlace: true, chosen: ["V2"] }).request?.robust).toBe(true);
    // A tick for HC3 that stayed from a regression, or in a study saved earlier, asks for nothing here, nor this one there.
    expect(ask({ kind: "nested", outcome: "V1", group: "V4", robust: true, chosen: ["V2"] }).request?.robust).toBe(false);
    expect(ask({ kind: "regression", outcome: "V1", byPlace: true, chosen: ["V2"] }).request?.robust).toBe(false);
  });

  it("the times of a change must rise", () => {
    const growth = { kind: "growth" as const, chosen: ["V1", "V2", "V3"], others: ["V5", "V1"] };
    expect(ask({ ...growth, chosen: ["V1", "V2"] }).request).toBeNull();
    // A column cannot be a time and a reason at once.
    expect(ask(growth).request?.further).toEqual({ split: false, times: [0, 1, 2], others: ["V5"], count: null });
    expect(ask({ ...growth, times: { V3: "12", V2: "3.5" } }).request?.further.times).toEqual([0, 3.5, 12]);
    for (const V2 of ["0", "2", "", "soon"]) expect(ask({ ...growth, times: { V2 } }).request).toBeNull();
  });

  it("the second list follows its columns to a changed file, and drops the ones that are gone", () => {
    const saved = {
      v: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "one", columns: ["w1", "w2", "w3"],
      choices: { ...NO_CHOICES, kind: "growth", chosen: ["V1", "V2", "V3"], others: ["V2"], times: { V3: "9" } }, showResult: true, autoUpdate: true, savedAt: "x",
    } as SavedSession;
    const moved = moveChoices(saved, file([column("V1", "w3"), column("V2", "w2")]));
    expect([moved.chosen, moved.others, moved.times]).toEqual([["V2", "V1"], ["V2"], { V1: "9" }]);
    expect(keepKnown({ ...NO_CHOICES, others: ["S1", "V1"] }, data).others).toEqual(["V1"]);
    expect(readSession(saved)?.choices.times).toEqual({ V3: "9" });
    const older = { ...saved, choices: Object.fromEntries(Object.entries(saved.choices).filter(([k]) => !["others", "times", "count", "split"].includes(k))) };
    expect(readSession(older)?.choices).toMatchObject({ others: [], times: {}, count: null, split: false });
    for (const bad of [{ times: { V1: 3 } }, { count: 1 }, { others: [1] }]) expect(readSession({ ...saved, choices: { ...saved.choices, ...bad } })).toBeNull();
  });
});

const word = (key: string) => ({ key, names: [] as string[] });
const table = (id: string, columns: string[], rows: [string, string[], (number | null)[]][]): ResultTable => ({
  id, subject: null, columns: columns.map(word), rows: rows.map(([key, names, cells]) => ({ label: { key, names }, cells })),
});
const report = (analysis: AnalysisKind, tables: ResultTable[], more: Partial<DataAnalysisResult> = {}, locale: "ar" | "en" = "en") =>
  buildReport({
    analysis, method: "pearson", outcome: "score", group: "class", tables, notes: [], completeRows: false, missingCodes: [], preparation: { codings: [], reversed: [], scores: [] },
    rowsUsed: 60, rowsTotal: 60, fileName: "f.csv", sheet: null, fileSha256: "x", rVersion: "4", appVersion: "1", ranAt: "2026-12-25T00:00:00Z", ...more,
  } as DataAnalysisResult, locale);

describe("the sentences", () => {
  it("say how much depends on the place, and when ignoring it would change the conclusion", () => {
    const shown = report("nested", [
      table("place_share", ["icc", "ci_low", "ci_high", "chi2", "p", "design_effect"], [["icc", [], [0.3, 0.1, 0.5, 20, 0.001, 2]]]),
      table("nested_coefficients", ["b", "se", "p"], [["constant", [], [1, 1, 0.5]], ["V2", ["hours"], [0.4, 0.3, 0.2]], ["V5=2", ["girl"], [-2, 0.5, 0.01]]]),
      table("nested_ordinary", ["p_plain", "p_nested"], [["V2", ["hours"], [0.01, 0.2]], ["V5=2", ["girl"], [0.001, 0.01]]]),
    ]);
    const text = shown.paragraphs.join("\n");
    expect(text).toContain("30.0% of the differences in “score” lie between the places");
    expect(text).toContain("“score” is lower by 2.000 for “girl”");
    expect(text).toContain("no sufficient evidence of a relationship for: “hours”");
    expect(text).toContain("Ignoring the places would change the conclusion about: “hours”.");
  });

  it("answer a hypothesis about a factor with the factor, and one about the places with the places", () => {
    const result = {
      analysis: "nested", method: "pearson", outcome: "score", group: "class", notes: [], preparation: { codings: [], reversed: [], scores: [] },
      tables: [
        table("place_share", ["icc", "chi2", "p"], [["icc", [], [0.3, 20, 0.001]]]),
        table("nested_coefficients", ["b", "se", "t", "df", "p"], [["constant", [], [1, 1, 1, 20, 0.5]], ["V2", ["hours"], [0.4, 0.3, 1.33, 40, 0.2]]]),
      ],
    } as unknown as DataAnalysisResult;
    const keys = (text: string) => findingsFor(findingsOf(result, "en"), text).map((f) => f.key);
    expect(keys("There is a relationship between hours and score")).toEqual(["factor:V2"]);
    expect(keys("The score differs by class")).toEqual(["places"]);
    // Words that name no column: the places, whatever their column is called, where the words speak of them.
    for (const said of ["The places differ in achievement", "Achievement differs between schools", "توجد فروق في التحصيل بين المدارس", "تختلف المدارس في التحصيل", "The school has an effect on achievement", "Achievement depends on the school", "Lower secondary schools reach less", "توجد فروق في التحصيل تعزى لمتغير المدرسة"]) expect(keys(said), said).toEqual(["places"]);
    // A difference between other groups is not one between places. The result knows a group by its answer ("girl") and not by its column.
    for (const said of ["توجد فروق ذات دلالة إحصائية في التحصيل تعزى لمتغير الجنس", "توجد فروق في التحصيل بين الذكور والإناث", "توجد فروق بين طلاب المدارس تعزى لمتغير الجنس", "There are differences in achievement by sex", "Achievement differs between men and women", "School pupils differ in achievement by sex", "Work affects results in schools", "Work matters"])
      expect(keys(said), said).toEqual(["factor:V2"]);
  });

  it("answer the same where the column has the plain name of the place", () => {
    const keys = (group: string, factor: string, text: string) => {
      const tables = [table("place_share", ["icc", "chi2", "p"], [["icc", [], [0.3, 20, 0.001]]]), table("nested_coefficients", ["b", "se", "t", "df", "p"], [["constant", [], [1, 1, 1, 20, 0.5]], ["V5=2", [factor], [0.4, 0.3, 1.33, 40, 0.2]]])];
      const result = { analysis: "nested", method: "pearson", outcome: "total mark", group, notes: [], preparation: { codings: [], reversed: [], scores: [] }, tables } as unknown as DataAnalysisResult;
      return findingsFor(findingsOf(result, "en"), text).map((f) => f.key);
    };
    for (const said of ["Achievement differs between schools", "Schools differ in achievement", "There are differences in achievement by school", "Achievement depends on the school", "The school has an effect on achievement"]) expect(keys("School", "girl", said), said).toEqual(["places"]);
    for (const said of ["There are differences in achievement by sex", "There are differences by sex across all schools", "Achievement differs by place of residence", "Boys and girls differ in achievement in all schools"]) expect(keys("School", "girl", said), said).toEqual(["factor:V5=2"]);
    for (const said of ["توجد فروق في التحصيل تعزى لمتغير المدرسة", "يختلف التحصيل باختلاف المدرسة", "تؤثر المدرسة في التحصيل", "توجد فروق في التحصيل بين المدارس"]) expect(keys("المدرسة", "أنثى", said), said).toEqual(["places"]);
    for (const said of ["توجد فروق في التحصيل تعزى لمتغير مكان السكن", "توجد فروق في التحصيل تعزى لمتغير الفصل الدراسي", "توجد فروق بين الذكور والإناث في جميع المدارس", "توجد فروق تعزى لمتغير الجنس بالمدارس الثانوية", "توجد فروق في الالتزام تعزى للجنس لدى أساتذة الجامعات"]) expect(keys("المدرسة", "أنثى", said), said).toEqual(["factor:V5=2"]);
  });

  it("rest on the errors by place where these were asked for, and say what the others would have said", () => {
    const columns = ["b", "se", "t", "df", "p", "ci_low", "ci_high"];
    const rows = (se: number, p: number): Parameters<typeof table>[2] => [["constant", [], [1, 1, 1, 20, 0.5, 0, 2]], ["V2", ["hours"], [0.4, se, 0.4 / se, 9, p, 0.4 - 2 * se, 0.4 + 2 * se]]];
    const [share, model, place] = [table("place_share", ["icc", "p"], [["icc", [], [0.3, 0.001]]]), table("nested_coefficients", columns, rows(0.1, 0.001)), table("nested_by_place", columns, rows(0.3, 0.2))];
    const text = (tables: ResultTable[], locale: "en" | "ar" = "en") => report("nested", tables, {}, locale).paragraphs.join("\n");
    expect(text([share, model])).toContain("Each extra unit of “hours” goes with “score” higher");
    expect(text([share, model, place])).toContain("no sufficient evidence of a relationship for: “hours”");
    expect(text([share, model, place])).toContain("With the errors of the model alone, the conclusion would be another one about: “hours”.");
    expect(text([share, model, place], "ar")).toContain("يختلف الاستنتاج عن: «hours»");
    expect(text([share, model, { ...model, id: "nested_by_place" }])).toContain("lead to the same conclusions");
    const result = (tables: ResultTable[]) => ({ analysis: "nested", method: "pearson", outcome: "score", group: "class", robust: true, notes: [{ code: "changes_by_place", detail: { key: "V2", names: ["hours"] } }], preparation: { codings: [], reversed: [], scores: [] }, tables }) as unknown as DataAnalysisResult;
    const found = (tables: ResultTable[]) => findingsOf(result(tables), "en").find((f) => f.key === "factor:V2")!.clear;
    expect([found([share, model]), found([share, model, place])]).toEqual([true, false]);
    expect(testName(result([share, model, place]), "en")).toMatch(/with cluster-robust standard errors \(CR2\)$/);
    expect([isDoubted(result([share, model])), isDoubted(result([share, model, place]))]).toEqual([true, false]);
    expect(isRobust(result([share, model, place]))).toBe(false);
  });

  it("show the errors by place in the drawing, in the chapter and in a joined table, and keep those of the model beside them", () => {
    const { nested } = sample as unknown as Record<string, DataAnalysisResult>;
    const model = nested.tables.find((t) => t.id === "nested_coefficients")!;
    const wider = model.rows.map((r) => ({ ...r, cells: r.cells.map((v, i) => (model.columns[i].key === "ci_high" && v !== null ? v + 7 : v)) }));
    const byPlace = { ...nested, robust: true, tables: [...nested.tables, { ...model, id: "nested_by_place", rows: wider }] } as DataAnalysisResult;
    const inDetail = (r: DataAnalysisResult) => detailsIn(r)[r.tables.findIndex((t) => t.id === "nested_coefficients")];
    expect([inDetail(nested), inDetail(byPlace), detailsIn(byPlace).at(-1)]).toEqual([false, true, false]);
    const drawn = (r: DataAnalysisResult) => JSON.stringify(buildReport(r, "en").figures ?? []).includes("by place (CR2)");
    expect([drawn(nested), drawn(byPlace)]).toEqual([false, true]);
    const picked = (r: DataAnalysisResult) => {
      const item: AnalysisItem = { id: "a", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: r };
      return firstPick(sourcesOfTable({ sources: [sourceOf(item), sourceOf({ ...item, id: "b" })], digits: null }, "en", buildReport)).table;
    };
    expect([picked(nested), picked(byPlace)]).toEqual(["nested_coefficients", "nested_by_place"]);
  });

  it("compare ignoring the places with the errors that the reading rests on", () => {
    const said = (ignored: number, model: number, byPlace: number | null, locale: "en" | "ar" = "en") => {
      const rows = (p: number): Parameters<typeof table>[2] => [["constant", [], [1, 1, 0.5]], ["V2", ["hours"], [0.4, 0.1, p]]];
      const tables = [table("place_share", ["icc", "p"], [["icc", [], [0.3, 0.001]]]), table("nested_coefficients", ["b", "se", "p"], rows(model)), table("nested_ordinary", ["p_plain", "p_nested"], [["V2", ["hours"], [ignored, model]]])];
      if (byPlace !== null) tables.push(table("nested_by_place", ["b", "se", "p"], rows(byPlace)));
      return report("nested", tables, {}, locale).paragraphs.join("\n");
    };
    const [en, ar] = ["Ignoring the places would change the conclusion about: “hours”.", "تجاهل الأماكن كان سيغيّر الاستنتاج عن: «hours»"];
    expect([said(0.2, 0.001, null), said(0.2, 0.001, 0.2), said(0.001, 0.001, 0.2), said(0.001, 0.001, null)].map((t) => t.includes(en))).toEqual([true, false, true, false]);
    expect([said(0.2, 0.001, 0.2, "ar"), said(0.001, 0.001, 0.2, "ar")].map((t) => t.includes(ar))).toEqual([false, true]);
  });

  it("name the side of a factor, and the test of all groups, that rest on too few places", () => {
    const notes = [{ code: "few_places_behind", detail: { key: "V2|between", names: ["hours"] } }, { code: "few_places_whole", detail: { key: "V5", names: ["school type"] } }];
    const said = (locale: "en" | "ar") => report("nested", [table("nested_by_place", ["b", "p"], [["V2|between", ["hours"], [1, 0.2]]])], { notes } as never, locale).paragraphs.join("\n").replace(/[\u200e\u200f]/g, "");
    expect(said("en")).toContain("errors by place of: hours: between places.");
    expect(said("en")).toContain("all the groups together of: school type.");
    expect(said("ar")).toContain("hours: بين الأماكن");
    expect(said("ar")).toContain("كل الفئات معًا");
  });

  it("keep the two sides of a factor apart", () => {
    const shown = report("nested", [table("nested_coefficients", ["b", "p"], [["V2|within", ["hours"], [0.4, 0.01]], ["V2|between", ["hours"], [-1, 0.01]]])]);
    expect(shown.paragraphs.join("\n")).toMatch(/Inside a place: .*“hours” has “score” higher by 0.400[\s\S]*Between places: .*lower by 1.000/);
    expect(shown.tables[0].rows.map((r) => r[0].replace("\u200e", ""))).toEqual(["hours: inside the place", "hours: between places"]);
  });

  it("count the people who changed, and do not promise more than the data show", () => {
    const tables = [
      table("growth_means", ["time", "n", "mean", "sd"], [["V1", ["w1"], [0, 60, 5, 1]], ["V2", ["w2"], [3, 60, 6, 1]], ["V3", ["w3"], [12, 60, 7, 1]]]),
      table("growth_coefficients", ["b", "p", "ci_low", "ci_high"], [["start", [], [5, 0, 4, 6]], ["step", [], [0.2, 0.01, 0.1, 0.3]], ["V5=2", ["girl"], [1, 0.4, -1, 3]], ["V5=2|time", ["girl"], [0.1, 0.3, -0.1, 0.3]]]),
      table("growth_spread", ["sd", "chi2", "p"], [["start", [], [1, null, null]], ["step", [], [0.1, 1, 0.4]]]),
      table("growth_line", ["chi2", "df", "p"], [["line", [], [9, 1, 0.003]]]),
      table("growth_people", ["n", "up", "unclear", "down"], [["total", [], [60, 20, 37, 3]]]),
    ];
    const notes = [{ code: "reference_group", detail: { key: "V5=1", names: ["boy"] } }];
    const shown = report("growth", tables, { notes });
    const text = shown.paragraphs.join("\n");
    expect(text).toContain("For “boy”, on average: the measure goes up by 0.200");
    expect(text).toContain("Of 60 people, 20 clearly went up, 3 clearly went down, and for 37 the change is not clear.");
    expect(text).toContain("no sufficient evidence that the change differs with: “girl”");
    expect(text).toContain("A straight line does not describe the averages well");
    // The people who changed are for the person's eyes only.
    const each = report("growth", [...tables, table("growth_up", ["slope"], [["17", [], [0.9]]])], { notes });
    expect(each.tables[5].rows).toEqual([["17", "0.900"]]);
    expect(resultForAi(each, "f.csv").tables).toHaveLength(5);
    expect(shown.title).toBe("Change over time: w1, w2, w3");
    expect(shown.tables[0].rows[2].slice(0, 2)).toEqual(["w3", "12"]);
    expect(report("growth", tables, { notes }, "ar").paragraphs.join("\n")).toContain("ارتفع");
  });

  it("tell what leaving people out would have said", () => {
    const text = report("missing_answers", [
      table("missing_people", ["n", "percent"], [["complete", [], [40, 66.7]], ["incomplete", [], [20, 33.3]]]),
      table("little", ["chi2", "df", "p"], [["little", [], [3, 4, 0.5]]]),
      table("missing_coefficients", ["b", "p"], [["constant", [], [1, 0]], ["V2", ["hours"], [0.5, 0.02]]]),
      table("missing_left_out", ["b", "p"], [["constant", [], [1, 0]], ["V2", ["hours"], [0.4, 0.08]]]),
    ], { notes: [{ code: "copies", detail: word("34") }] }).paragraphs.join("\n");
    expect(text).toContain("20 people (33.3%) have at least one gap");
    expect(text).toContain("filled 34 times");
    expect(text).toContain("would change the conclusion about: “hours”");
    expect(text).toContain("This does not prove that they are random");
  });

  it("describe hidden groups without claiming that they are real", () => {
    const notes = [{ code: "lowest_bic", detail: word("3") }];
    const tables = [
      table("profile_sizes", ["n", "percent"], [["group1", [], [40, 66.7]], ["group2", [], [20, 33.3]]]),
      table("profile_z", ["group1", "group2"], [["V1", ["w1"], [-0.6, 1.2]], ["V2", ["w2"], [0.1, -0.2]]]),
      table("profile_shares", ["group1", "group2"], [["V5=1", ["boy"], [55.123, 40]]]),
    ];
    const shown = report("profiles", tables, { notes, further: { split: false, times: [], others: [], count: 2 } });
    const text = shown.paragraphs.join("\n");
    expect(text).toContain("You chose 2 groups. The best fit has 3");
    expect(text).toContain("Group 1 (40 people, 66.7%): low in “w1”.");
    expect(text).toContain("Group 2 (20 people, 33.3%): high in “w1”.");
    expect(text).toContain("not proof that such kinds of people exist");
    expect(shown.figures?.[0]).toMatchObject({ type: "profiles", columns: ["w1", "w2"] });
    expect(shown.tables[2].headers).toEqual(["", "Group 1", "Group 2"]);
    expect(shown.tables[2].rows[0]).toEqual(["boy", "55.1", "40.0"]);
    expect(text).not.toContain("That cannot be");
    const beyond = report("profiles", [tables[0], table("profile_shares", ["group1", "group2"], [["V5=1", ["boy"], [36.8, -4.2]], ["V5=2", ["girl"], [63.2, 104.2]]])], { notes });
    expect(beyond.cautions?.join("\n")).toContain("Percentages below 0 or above 100 came out for: “boy”, “girl”. That cannot be");
    const none = report("profiles", [table("profile_fit", ["bic"], [["groups1", [], [900]]])], { notes: [{ code: "lowest_bic", detail: word("1") }] });
    expect(none.paragraphs[0]).toContain("no sufficient evidence of hidden groups");
  });
});
