import { describe, expect, it } from "vitest";
import type { ChanceRecord, DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER, type Chapter, type Hypothesis } from "./chapter";
import { readOutputs, type AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import { readViva, vivaItems, vivaQuestions, type VivaQuestion } from "./viva";
import { buildVivaSheet } from "./vivaReport";
import { titleOf } from "./outputExport";
import { wideClaimsIn } from "./wideClaims";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const item = (id: string, patch: Partial<AnalysisItem> = {}): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: results[id], ...patch });
const all = Object.keys(results).map((id) => item(id));
const hypothesis = (id: string, text: string, itemIds: string[], patch: Partial<Hypothesis> = {}): Hypothesis => ({
  id, text, kind: "research", comment: "", results: itemIds.map((itemId) => ({ itemId, findings: null, expected: null, skip: [] })), ...patch,
});
const chapterOf = (...hypotheses: Hypothesis[]): Chapter => ({ ...NEW_CHAPTER, hypotheses });
const by = (questions: VivaQuestion[], id: string) => questions.find((q) => q.id === id)!;
const words = (q: VivaQuestion) => q.evidence.flatMap((e) => e.texts).join("\n");

describe("the questions of a committee", () => {
  it("show no interval of [0, 0] beside an eta squared above it", () => {
    const at = (ends: [number, number]) => {
      const result = structuredClone(results.anova);
      const t = result.tables.find((x) => x.id === "effect_size")!;
      const row = t.rows.find((r) => r.label.key === "eta_squared")!;
      Object.entries({ value: 0.001, ci_low: ends[0], ci_high: ends[1] }).forEach(([key, v]) => (row.cells[t.columns.findIndex((c) => c.key === key)] = v));
      return vivaQuestions([item("anova", { result })], chapterOf(hypothesis("h", "The years differ in satisfaction", ["anova"])), "en").map(words).join("\n").replace(/\u200e/g, "");
    };
    expect(at([0, 0.02])).toContain("Eta-squared: 0.001, 95% CI [0.000, 0.020]");
    expect(at([0, 0])).toContain("Eta-squared: 0.001");
    expect(at([0, 0])).not.toContain("[0.000, 0.000]");
  });

  it("cover every kind of analysis, each with evidence from its own result", () => {
    for (const locale of ["ar", "en"] as const) {
      for (const one of all) {
        const questions = vivaQuestions([one], null, locale);
        expect(new Set(questions.map((q) => q.id)).size, one.id).toBe(questions.length);
        const own = questions.filter((q) => q.topic === "method" || ["alpha", "signs"].includes(q.id));
        if (one.id === "descriptives") expect(own).toEqual([]);
        else {
          expect(own.length, one.id).toBeGreaterThan(0);
          for (const q of own) expect(q.evidence.length, `${one.id}, ${q.id}`).toBeGreaterThan(0);
        }
        for (const q of questions) {
          expect(q.cover.length).toBeGreaterThan(0);
          for (const text of [q.ask, ...q.cover, ...q.evidence.flatMap((e) => e.texts)]) {
            expect(text, `${one.id}, ${q.id}`).not.toMatch(/undefined|null\b|NaN|: \s*$|= ?$|: \u200e*$|^[\s\u200e]*:|«»|“”|= [<>]/);
            expect(text, `${one.id}, ${q.id}`).not.toMatch(/accept the null|highly significant|is proven|نقبل|قبول الفرض|دال جدًا/i);
          }
        }
      }
    }
  });

  it("show the numbers of the saved result", () => {
    const questions = vivaQuestions(all, null, "en");
    expect(words(by(questions, "method:welch"))).toContain("Welch: p = .831, equal variances assumed: p = .831");
    expect(words(by(questions, "alpha"))).toContain("α = 0.754, 95% CI [0.673, 0.819], items: 4");
    expect(words(by(questions, "method:fit"))).toContain("χ²(51) = 36.601, p = .936");
    expect(words(by(questions, "method:fit"))).toContain("CFI = 1.000, TLI = 1.042, RMSEA = 0.000, SRMR = 0.046");
    expect(words(by(questions, "method:chi_square"))).toContain("The lowest expected count: 18.000");
  });

  it("ask about errors by place once, and never about HC3, where places are taken as one piece", () => {
    const model = results.nested.tables.find((t) => t.id === "nested_coefficients")!;
    const byPlace = { ...results.nested, robust: true, tables: [...results.nested.tables, { ...model, id: "nested_by_place" }] } as DataAnalysisResult;
    for (const locale of ["ar", "en"] as const) {
      const ids = vivaQuestions([item("nested", { result: byPlace })], null, locale).map((q) => q.id);
      expect(ids.filter((id) => id === "method:by_place")).toHaveLength(1);
      expect(ids).not.toContain("method:robust");
      expect(vivaQuestions([item("nested")], null, locale).map((q) => q.id)).not.toContain("method:by_place");
    }
  });

  it("have a question of its own for each newer analysis, with its numbers", () => {
    const evidence = (id: string, question: string, locale: "ar" | "en" = "en") => words(by(vivaQuestions([item(id)], null, locale), `method:${question}`));
    expect(evidence("logistic", "logistic")).toContain("People the model places correctly: 55.0%\nCorrect if everyone were given the more common answer: 55.0%\nArea under the ROC curve: 0.514, 95% CI [0.409, 0.618]");
    expect(evidence("two_way", "interaction")).toContain("“Study year” among “Male”: p = .014");
    expect(evidence("shape", "normality")).toContain("“Mean ease”: skewness: -0.281, kurtosis: -0.365, Shapiro-Wilk: p = .089");
    expect(evidence("three_levels", "levels")).toBe("low ≤ 2.33, medium ≤ 3.67, high ≤ 5.00");
    expect(evidence("ancova", "covariate")).toContain("“Mean ease” differ between the groups? p = .105\n“First”: mean: 3.238, adjusted mean: 3.256");
    expect(evidence("find_factors", "find_factors")).toBe("KMO = 0.855, Bartlett χ²(78) = 569.44, p < .001\nAxes kept: 3\nSuggested by parallel analysis: 3\nEigenvalues above 1: 3\nVariance explained by the axes together: 51.8%");
    expect(evidence("checkup", "checkup")).toContain("“Mean ease”: B between 0.450 and 0.499 when any one person is left out");
    expect(evidence("nested", "nested")).toContain("“girl”: standard error in an ordinary regression: 0.445, allowing for the place: 0.761");
    expect(evidence("growth", "growth")).toContain("Clearly up: 27, not clear: 0, clearly down: 0");
    expect(evidence("missing_answers", "missing_answers")).toContain("“stress”: with filling in: B = -0.518, p = .039, without it: B = -0.465, p = .066");
    expect(evidence("profiles", "profiles")).toContain("Number of groups 3: BIC = 884.07, Entropy = 0.869");
    expect(evidence("shakeRegression", "shake")).toContain("Both factors come from earlier studies\nWays of analysis, with the main one: 8, same result: 8, another result: 0\nThe main way: 0.476, 95% CI [0.317, 0.634], p < .001");
    expect(evidence("raters_experts", "experts")).toContain("“clear”: 5 of 8 experts approved, CVR = 0.250, needed to beat guessing: 7");
    expect(evidence("raters_two", "raters")).toContain("Same judgement: 82.0%\nExpected by chance: 50.2%");
    expect(evidence("raters_amounts", "raters")).toContain("The same mark, one rater: ICC = 0.290, 95% CI [0.019, 0.761]");
    expect(evidence("outcomes_relation", "outcomes")).toContain("“reading”: before: p = .425, after Holm: p = .851");
    const readers: DataAnalysisResult = { ...results.raters_two, analysis: "readers", notes: [], tables: [{ id: "readers", subject: null, columns: ["n", "agreed", "kappa", "ci_low", "ci_high"].map((key) => ({ key, names: [] })), rows: [{ label: { key: "T1", names: ["price"] }, cells: [40, 90, 0.75, 0.5, 1] }] }] };
    expect(words(by(vivaQuestions([item("readers", { result: readers })], null, "en"), "method:raters"))).toMatch(/κ = 0\.750.*\n“price”: same judgement: 90\.0%/);
    expect(evidence("missing_answers", "missing_answers", "ar")).not.toContain("\u200e\u200e");
  });

  it("ask once about a choice that several results share", () => {
    const questions = vivaQuestions([item("welch"), item("anova")], null, "en");
    const [welch, ...rest] = questions.filter((q) => q.id === "method:welch");
    expect(rest).toEqual([]);
    expect(new Set(welch.evidence.map((e) => e.source?.id))).toEqual(new Set(["welch", "anova"]));
  });

  it("follow the chapter once it links results", () => {
    expect(vivaItems(all, NEW_CHAPTER)).toHaveLength(all.length);
    const chapter = chapterOf(hypothesis("a", "Men and women differ", ["welch"]), hypothesis("b", "Ease goes with satisfaction", ["correlation"]), hypothesis("c", "Not yet", []));
    const questions = vivaQuestions(all, chapter, "en");
    expect(questions.some((q) => q.id === "method:pls")).toBe(false);
    const nothing = by(questions, "hypothesis:a:nothing");
    expect(words(nothing)).toContain("The difference: -0.034, 95% CI [-0.346, 0.279]");
    expect(words(nothing)).toMatch(/Cohen's d.*-0\.039, 95% CI \[-0\.399, 0\.320\]/);
    expect(words(by(questions, "hypothesis:b:size"))).toContain("r(118) = 0.505, p < .001");
    expect(by(questions, "hypothesis:c:test")).toBeDefined();
    const sizes = (id: string) => words(by(vivaQuestions(all, chapterOf({ ...hypothesis("n", "x", [id]), kind: "null" }), "en"), results[id].analysis === "compare_groups" && id !== "mann_whitney" ? "hypothesis:n:size" : "hypothesis:n:nothing"));
    expect(sizes("anova")).toContain("Eta-squared: 0.091, 95% CI [0.011, 0.191]");
    for (const id of ["mann_whitney", "kruskal", "paired", "repeated", "wilcoxon", "friedman", "association"]) expect(sizes(id).split("\n").at(-1), id).toMatch(/^\S.*: -?[\d.]+/);
    // Two tests are not many.
    expect(questions.some((q) => q.id === "many")).toBe(false);
  });

  it("count the tests behind the hypotheses", () => {
    const chapter = chapterOf(...["welch", "anova", "correlation"].map((id) => hypothesis(id, id, [id])));
    expect(words(by(vivaQuestions(all, chapter, "en"), "many"))).toContain("a probability of 14%");
  });

  it("ask about two tests that disagree, a result in the opposite direction, and a change of the data", () => {
    const other = structuredClone(results.mann_whitney);
    other.tables.find((t) => t.id === "mann_whitney")!.rows[0].cells[2] = 0.01;
    const opposite = hypothesis("b", "Ease goes with less satisfaction", ["correlation"]);
    opposite.results[0].expected = -1;
    const corrected = structuredClone(results.welch);
    corrected.tables.find((t) => t.id === "t_test")!.rows[0].cells[2] = 0.04;
    const items = [item("welch", { why: "My supervisor asked for it.", earlier: [{ result: corrected, made: null, aiDraft: null, replacedAt: "x" }] }), item("mw", { result: other }), item("correlation")];
    const questions = vivaQuestions(items, chapterOf(hypothesis("a", "Men and women differ", ["welch"]), opposite), "en");
    expect(words(by(questions, "hypothesis:a:disagree"))).toContain("p = .010");
    expect(words(by(questions, "hypothesis:a:disagree"))).toContain("My supervisor asked for it.");
    expect(by(questions, "hypothesis:b:opposite")).toBeDefined();
    expect(words(by(questions, "changed"))).toMatch(/Before: .*p = \.040\. Now: .*p = \.831/);
  });

  it("ask about preparation only when there was some", () => {
    const plain = vivaQuestions([item("welch")], null, "en").map((q) => q.id);
    for (const id of ["missing", "excluded", "reversed", "scores"]) expect(plain).not.toContain(id);
    const result: DataAnalysisResult = {
      ...results.welch,
      rowsUsed: 112,
      preparation: { codings: [], reversed: [{ name: "Item 7", min: 1, max: 5 }], scores: [{ name: "Ease", items: 4, min: 1, max: 5, minAnswered: 0.75, partial: 2, unscored: 1 }], excluded: { total: 5, rows: [3, 9], answers: [{ column: "Year", text: "4", count: 3 }] } },
    };
    const questions = vivaQuestions([item("welch", { result })], null, "en");
    expect(words(by(questions, "missing"))).toContain("112 of the 120 rows");
    expect(words(by(questions, "reversed"))).toBe("“Item 7”: 6 − answer");
    expect(words(by(questions, "scores"))).toContain("the mean of 4 items, for people who answered at least 75% of them. Scores from fewer than all items: 2.");
    expect(words(by(questions, "excluded"))).toBe("everyone who answered “4” to “Year”: 3\nrows chosen one by one: 2");
  });

  it("keep their names when the numbers and the language change", () => {
    const ids = (locale: "ar" | "en") => vivaQuestions(all, null, locale).map((q) => q.id);
    expect(ids("ar")).toEqual(ids("en"));
  });

  it("ask first about the person's own sentences that go further than the study", () => {
    const lines = ["Discussion", "Mean ease causes higher Mean satisfaction.", "Ease of use leads to more satisfaction.", "These results apply to every student in the country."].map((text, i) => ({ text, level: i ? null : 1, bold: false, table: false }));
    const items = [item("welch"), item("regression")];
    const claims = wideClaimsIn(lines, null, items);
    const asked = (locale: "ar" | "en") => vivaQuestions(items, null, locale, claims).filter((q) => q.topic === "limits");
    const [cause, everyone, general] = asked("en");
    expect(cause.id).toBe("wide:cause:regression:factor:V17");
    expect(cause.ask).toBe("You write: “Mean ease causes higher Mean satisfaction.” Does your study show that one causes the other?");
    // The question names the result, with its numbers.
    expect(cause.evidence[0].source).toEqual({ id: "regression", title: titleOf(items[1], "en") });
    expect(cause.evidence[0].texts).toEqual([expect.stringMatching(/“Mean ease”.*B = 0\.476/)]);
    expect(cause.evidence[1]).toEqual({ source: null, texts: ["You also write: “Ease of use leads to more satisfaction.”"] });
    expect(everyone.id).toBe("wide:everyone");
    expect(everyone.ask).toContain("Your results come from 120 people. What lets you say it of everybody?");
    expect(everyone.evidence[0].source).not.toBeNull();
    expect(everyone.evidence[0].texts[0]).toContain("120 of the 120 rows");
    expect(general.id).toBe("cause");
    expect(asked("ar").map((q) => q.id)).toEqual(asked("en").map((q) => q.id));
    expect(asked("ar")[0].ask).toBe("كتبت: «Mean ease causes higher Mean satisfaction.» هل تُظهر دراستك أن أحد الأمرين سبب للآخر؟");
    for (const q of [...asked("ar"), ...asked("en")]) for (const text of [q.ask, ...q.cover, ...q.evidence.flatMap((e) => e.texts)]) expect(text).not.toMatch(/undefined|null\b|NaN/);
    // Without such a sentence, only the general questions stand there.
    expect(vivaQuestions(items, null, "en").some((q) => q.id.startsWith("wide:"))).toBe(false);
  });

  it("do not ask what is behind a result that the study did not find", () => {
    const cover = (text: string, id: string, locale: "ar" | "en") => {
      const lines = ["Discussion", text].map((t, i) => ({ text: t, level: i ? null : 1, bold: false, table: false }));
      return vivaQuestions([item(id)], null, locale, wideClaimsIn(lines, null, [item(id)])).find((q) => q.id.startsWith("wide:cause"))!.cover;
    };
    const weak = cover("Interaction leads to satisfaction.", "mediation", "en");
    expect(weak[0]).toBe("That the result does not give enough evidence about “Mean interaction” and “Mean satisfaction”, so there is nothing yet whose cause could be asked for.");
    expect(weak.join(" ")).not.toContain("is related to");
    expect(cover("Interaction leads to satisfaction.", "mediation", "ar").join(" ")).not.toContain("يرتبط");
    expect(cover("Interaction leads to satisfaction.", "importance", "en")[0]).toMatch(/several columns together and has no test of “Mean \w+” and “Mean \w+” alone/);
    expect(cover("Ease leads to satisfaction.", "mediation", "en").join(" ")).toContain("is related to");
  });

  it("go by what the person said of chance and the groups", () => {
    const limits = (locale: "ar" | "en", chance?: ChanceRecord, text = "The new teaching led to higher scores after the course.") => {
      const one = item("before_after_groups");
      const said = { ...one, result: { ...one.result, preparation: { ...one.result.preparation, ...(chance && { chance }) } } };
      const lines = ["Discussion", text].map((t, i) => ({ text: t, level: i ? null : 1, bold: false, table: false }));
      return Object.fromEntries(vivaQuestions([said], null, locale, wideClaimsIn(lines, null, [said])).filter((q) => q.topic === "limits").map((q) => [q.id.split(":").slice(0, 2).join(":"), q.cover]));
    };
    const no: ChanceRecord = { decided: false, groups: null, here: [] };
    expect(limits("en")["wide:cause"][0]).toMatch(/^How people came into the groups/);
    expect(limits("en", no)["wide:cause"][0]).toBe("That chance did not form these groups, as you said in “Prepare the questionnaire”. So they can differ in other things too.");
    expect(limits("ar", no)["wide:cause"][0]).toContain("كما ذكرت في «جهّز الاستبيان»");
    expect(limits("en").cause[0]).toMatch(/^Only when people were assigned to the groups at random/);
    expect(limits("en", no).cause[0]).toBe("No. The study did not assign people to groups by chance, so it shows a relationship.");
    // An experiment is asked how it was done, and not to take its words back.
    const yes: ChanceRecord = { decided: true, groups: ["Teaching"], here: ["Teaching"] };
    expect(limits("en", yes)["wide:cause"]).toBeUndefined();
    expect(limits("en", yes).cause).toEqual(["Only for “Teaching”, because chance formed these groups. Everything else is a relationship.", expect.stringContaining("How the lots were drawn"), expect.stringContaining("Who left before the end")]);
    expect(limits("ar", yes).cause[0]).toContain("فقط في «Teaching»");
    expect(limits("en", { ...yes, groups: null, here: [] }).cause[0]).toBe("Only between the groups that chance formed. Everything else is a relationship.");
    // Of all results together, and only what one of them found.
    const together = (locale: "ar" | "en", ...said: [id: string, chance?: ChanceRecord][]) => {
      const items = said.map(([id, chance]) => ({ ...item(id), result: { ...item(id).result, preparation: { ...item(id).result.preparation, ...(chance && { chance }) } } }));
      return vivaQuestions(items, null, locale, []).find((q) => q.id === "limits:cause" || q.id === "cause")!.cover[0];
    };
    const by = (...here: string[]): ChanceRecord => ({ decided: true, groups: here, here });
    const none = { ...by("Gender"), here: [] };
    expect(together("en", ["ancova", by("Study year")], ["regression", { ...by("Mean ease") }])).toContain("Only for “Study year” and “Mean ease”, because");
    expect(together("en", ["welch", by("Gender")], ["regression", none])).toBe("No. Chance formed groups in this study, but none of these findings is about them. So they show relationships.");
    expect(together("ar", ["welch", by("Gender")], ["regression", none])).toContain("لا تتعلق به أي نتيجة من هذه النتائج");
    // Where the answer does not reach every result, nothing is said of the others.
    expect(together("en", ["ancova"], ["regression", none])).toMatch(/^Only when people were assigned/);
    expect(together("en", ["ancova"], ["regression", by("Mean ease")])).toBe("For “Mean ease”, because chance formed these groups. For the other results only when people were assigned to the groups at random.");
    expect(together("ar", ["ancova"], ["regression", by("Mean ease")])).toContain("أما النتائج الأخرى فلا، إلا إذا");
    // One file with a no says nothing of another one where nobody said it.
    expect(together("en", ["regression", no], ["ancova"])).toMatch(/^Only when people were assigned/);
  });

  it("have nothing to ask without an analysis", () => {
    expect(vivaQuestions([], null, "en")).toEqual([]);
  });
});

describe("the answers", () => {
  it("are read again, and a damaged one is left out", () => {
    expect(readViva({ a: { text: "x", ready: true }, b: { text: 5 }, c: { text: "y" } })).toEqual({ a: { text: "x", ready: true }, c: { text: "y", ready: false } });
    expect(readViva(null)).toEqual({});
    expect(readOutputs({ items: [], viva: { a: { text: "x", ready: false } } })?.viva).toEqual({ a: { text: "x", ready: false } });
  });

  it("stand in the sheet under their question, or leave a place for them", () => {
    const questions = vivaQuestions([item("welch")], null, "en");
    const sheet = buildVivaSheet(questions, { sample: { text: "Every student of one faculty.\n", ready: true } }, "en");
    const texts = sheet.blocks!.map((b) => ("text" in b ? b.text : ""));
    const at = texts.findIndex((t) => t.startsWith("1. Your results rest on 120 cases"));
    expect(texts.slice(at + 1, at + 4)).toEqual(["Your answer:", "Every student of one faculty.", "The numbers behind it:"]);
    expect(texts.filter((t) => t === "[Your answer goes here]")).toHaveLength(questions.length - 1);
  });
});
