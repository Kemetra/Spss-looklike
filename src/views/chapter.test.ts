import { describe, expect, it } from "vitest";
import { resultForAi } from "../ai";
import { DEFAULT_LOOK } from "../look";
import type { AnalysisReport, DataAnalysisResult, ReportBlock } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, decide, disagreements, isLinked, mixesVersions, parseHypotheses, readChapter, reconsidered, resolve, suggest, tableKeys, type Chapter, type Hypothesis, type LinkedResult } from "./chapter";
import { buildChapter } from "./chapterReport";
import { findingsFor, findingsOf, mentioned, mentions, testName } from "./findings";
import type { AnalysisItem, OutputItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON } from "./thesisVoice";

/** Real results of the app's own sample questionnaire, which holds invented answers. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
const item = (id: string, patch: Partial<AnalysisItem> = {}): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: results[id], ...patch });
const items: OutputItem[] = Object.keys(results).map((id) => item(id));
const link = (itemId: string, patch: Partial<LinkedResult> = {}): LinkedResult => ({ itemId, findings: null, expected: null, skip: [], ...patch });
const hypothesis = (text: string, linked: LinkedResult[], patch: Partial<Hypothesis> = {}): Hypothesis => ({ id: text, text, kind: "research", results: linked, comment: "", ...patch });
const chapterOf = (hypotheses: Hypothesis[], patch: Partial<Chapter> = {}): Chapter => ({ ...NEW_CHAPTER, hypotheses, ...patch });
const look = DEFAULT_LOOK;
const textOf = (r: AnalysisReport) => r.blocks!.flatMap((b) => ("text" in b ? [b.text] : []));
const tablesOf = (r: AnalysisReport) => r.blocks!.filter((b): b is Extract<ReportBlock, { type: "table" }> => b.type === "table");
const decisionOf = (h: Hypothesis) => decide(h.kind, resolve(h.results, items, h.text, "en", h.kind), h.text);

describe("what a line of a model says about the other factors", () => {
  const labels = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => findingsOf(r, locale).filter((f) => f.key !== "model").map((f) => f.label);
  const keep = (r: DataAnalysisResult, ...keys: string[]): DataAnalysisResult => ({ ...r, tables: r.tables.map((t) => (["coefficients", "factor_shares"].includes(t.id) ? { ...t, rows: t.rows.filter((row) => keys.includes(row.label.key)) } : t)) });
  it("is that they are held constant, and nothing when there are none", () => {
    expect(labels(results.robust)).toEqual(["“Mean ease” with “Mean satisfaction”, the other factors held constant", "“Mean interaction” with “Mean satisfaction”, the other factors held constant"]);
    const one = keep(results.robust, "constant", "V17");
    expect(labels(one)).toEqual(["“Mean ease” with “Mean satisfaction”"]);
    expect(labels(one, "ar")).toEqual(["«Mean ease» مع «Mean satisfaction»"]);
    expect(labels(results.counts_poisson)).toEqual(["“Motivation” with “Questions asked”"]);
    expect(labels(results.counts_wide).every((l) => l.endsWith("the other factors held constant"))).toBe(true);
    // Two groups of one factor are no two factors.
    expect(labels(keep(results.whole_factor, "constant", "V4", "V4=2", "V4=3")).some((l) => l.includes("held constant"))).toBe(false);
  });
});

describe("reading hypotheses", () => {
  it("drops the numbering and tells a null hypothesis and a question apart", () => {
    const list = parseHypotheses("H1: Ease affects satisfaction\n\n2) There is no difference between men and women\nH0: The groups are equal\nRQ3: What do students think?\n- Ease does not affect satisfaction");
    expect(list).toEqual([
      { text: "Ease affects satisfaction", kind: "research" },
      { text: "There is no difference between men and women", kind: "null" },
      { text: "The groups are equal", kind: "null" },
      { text: "What do students think?", kind: "question" },
      { text: "Ease does not affect satisfaction", kind: "null" },
    ]);
  });

  it("does the same in Arabic", () => {
    const list = parseHypotheses("الفرض الأول: توجد علاقة بين الدافعية والتحصيل\n٢- لا توجد فروق دالة بين الذكور والإناث\nالفرضية الثالثة: لا يوجد أثر للتدريب\nهل يختلف الرضا حسب السنة؟\n4. توجد فروق في 3 محاور: الرضا والسهولة والتفاعل");
    expect(list).toEqual([
      { text: "توجد علاقة بين الدافعية والتحصيل", kind: "research" },
      { text: "لا توجد فروق دالة بين الذكور والإناث", kind: "null" },
      { text: "لا يوجد أثر للتدريب", kind: "null" },
      { text: "هل يختلف الرضا حسب السنة؟", kind: "question" },
      { text: "توجد فروق في 3 محاور: الرضا والسهولة والتفاعل", kind: "research" },
    ]);
  });
});

describe("the number of a hypothesis", () => {
  it("may come without a colon, and a name in the text is no number", () => {
    const list = parseHypotheses("H1a. Pay affects satisfaction\nH2 There is no difference between schools\nH1 يؤثر الأجر في الرضا\nH2 blockers reduce acid\nH01: The groups are equal");
    expect(list).toEqual([
      { text: "Pay affects satisfaction", kind: "research" },
      { text: "There is no difference between schools", kind: "null" },
      { text: "يؤثر الأجر في الرضا", kind: "research" },
      { text: "H2 blockers reduce acid", kind: "research" },
      { text: "The groups are equal", kind: "null" },
    ]);
  });
});

describe("findings", () => {
  it("use the p-value that the result page uses, for every analysis that has a test", () => {
    const without = Object.entries(results).filter(([, r]) => findingsOf(r, "en").length === 0).map(([k]) => k);
    expect(without.sort()).toEqual(["answer_signs", "checkup", "choices_list", "descriptives", "factors_oblimin", "factors_spss", "find_factors", "method_bias", "prediction", "raters_experts", "reliability", "shakeGroups", "shakeRegression", "shape", "steady_once", "test_items", "theories", "three_levels", "unfair", "waiting_alone", "weighted_column", "who_asked", "who_asked_total", "who_late", "who_left", "who_population"]);
    for (const [name, r] of Object.entries(results)) {
      const p = findingsOf(r, "en").find((f) => f.main && (f.clear || !["correlation", "outcomes"].includes(r.analysis)))?.stat.match(/p [<=>] [.\d]+/)?.[0];
      // The page answers a question by its interval, and the page names a path without its p-value when it is not clear.
      // Correlations between the axes stand in a table and a drawing, without a sentence for each.
      if (!p || r.analysis === "pls" || r.analysis === "ask" || name === "cfa") continue;
      // The arrows of this model are judged by their intervals, so the page gives those and leaves P to the table. Answers taken as an
      // order have a p for everything, and so the page gives that one.
      if (name === "cfa_ordered") continue;
      if (r.analysis === "sem" && !r.details?.ordered) {
        const paths = r.tables.find((t) => t.id === "sem_paths")!;
        const [b, low, high] = ["beta", "boot_low", "boot_high"].map((k) => paths.columns.findIndex((c) => c.key === k));
        const clear = paths.rows.filter(({ cells }) => cells[low]! * cells[high]! > 0);
        const lines = clear.map(({ cells }) => [b, low, high].map((i) => cells[i]!.toFixed(3)));
        for (const [size, from, to] of lines) expect(buildReport(r, "en").paragraphs.join(" "), name).toContain(`${size}, 95% interval ${from} to ${to}`);
        continue;
      }
      // Without a clear sign that agreement matters, its sentence says so in words.
      if (r.analysis === "agreement") {
        expect(buildReport(r, "en").paragraphs[0]).toMatch(/^There is no sufficient evidence that agreement/);
        continue;
      }
      expect(buildReport(r, "en").paragraphs.join(" ").replace(/\u00a0/g, " "), name).toContain(p);
    }
  });

  it("read the numbers behind a comparison and its direction", () => {
    const [welch] = findingsOf(results.welch, "en");
    expect(welch).toMatchObject({ stat: "t(111.71) = -0.213, p = .831", clear: false, sign: -1, directions: ["“Male” is higher", "“Female” is higher"] });
    expect(findingsOf(results.anova, "en")).toMatchObject([{ stat: "F(2, 76.772) = 6.960, p = .002", clear: true, sign: 0, directions: null }]);
  });

  it("decide about an indirect route by its interval", () => {
    const [route, ...rest] = findingsOf(results.mediation, "en");
    expect(route).toMatchObject({ clear: false, stat: "B = 0.025, 95% CI [-0.005, 0.073]" });
    expect(rest.map((f) => [f.key, f.clear])).toEqual([["total_effect", true], ["direct_effect", true]]);
  });

  it("read the paths of a covariance model, and the correlations when it has none", () => {
    const [first, , , indirect] = findingsOf(results.sem, "en");
    expect(first).toMatchObject({ key: "path:L1|L2", names: ["Ease", "Interaction"], stat: "β = 0.326, C.R. = 2.629, p = .009", clear: true, sign: 1, main: true });
    // The interval is that of the standardised value.
    expect(indirect).toMatchObject({ key: "indirect:L1|L2|L3", stat: "β = 0.034, 95% CI [-0.053, 0.115]", clear: false, main: false });
    expect(findingsOf(results.cfa, "en")[0]).toMatchObject({ key: "joined:L1|L2", stat: "r = 0.326, C.R. = 2.495, p = .013", clear: true, main: true });
    expect([testName(results.sem, "en"), testName(results.cfa, "en")]).toEqual([expect.stringContaining("CB-SEM"), expect.stringContaining("CFA")]);
  });

  it("read agreement only when the two columns say something together", () => {
    const main = (r: DataAnalysisResult) => findingsOf(r, "en").filter((f) => f.main).map((f) => [f.key, f.clear]);
    expect(main(results.agreement)).toEqual([["differ_curve", false]]);
    const nothing = structuredClone(results.agreement);
    nothing.tables.find((t) => t.id === "agreement_tests")!.rows[0].cells[4] = 0.4;
    expect(main(nothing)).toEqual([["model", false]]);
    expect(findingsOf(nothing, "en")).toHaveLength(1);
  });

  it("read the two sides of a turning point only when there is one", () => {
    const keys = (r: DataAnalysisResult) => findingsOf(r, "en").map((f) => f.key);
    expect(findingsOf(results.turning, "en")[0]).toMatchObject({ stat: "F = 3.469, p = .218", clear: false, directions: null });
    expect(keys(results.turning)).toEqual(["turning_point", "whole_line"]);
    const bent = structuredClone(results.turning);
    bent.tables.find((t) => t.id === "turning_point")!.rows[0].cells[4] = 0.01;
    expect(keys(bent)).toEqual(["turning_point", "before_turn", "after_turn"]);
    expect(findingsOf(bent, "en")[0].stat).toBe("the point = 2.824, F = 3.469, p = .010");
  });

  it("have a name for every test, in both languages", () => {
    for (const [name, r] of Object.entries(results)) for (const locale of ["ar", "en"] as const) expect(testName(r, locale), name).toBeTruthy();
    expect(testName(results.robust, "en")).toBe("Multiple linear regression, with robust standard errors (HC3)");
  });

  it("follow the names in the text", () => {
    const keys = (id: string, text: string) => findingsFor(findingsOf(results[id], "en"), text).map((f) => f.key);
    expect(keys("correlations", "Interaction is related to satisfaction")).toEqual(["V18|V19"]);
    expect(keys("regression", "Ease predicts satisfaction")).toEqual(["factor:V17"]);
    expect(keys("regression", "These factors matter")).toEqual(["model"]);
    for (const model of ["pls", "sem"]) {
      expect(keys(model, "Ease affects satisfaction through interaction")).toEqual(["indirect:L1|L2|L3"]);
      expect(keys(model, "Ease affects satisfaction")).toEqual(["path:L1|L3"]);
    }
    expect(keys("agreement", "Agreement between ease and interaction raises satisfaction")).toEqual(["differ_curve"]);
    expect(keys("turning", "Ease stops raising satisfaction at some point")).toEqual(["turning_point"]);
  });

  it("find Arabic names behind the letters that join them", () => {
    expect(mentions("توجد علاقة بين الدافعية والتحصيل الدراسي", "متوسط التحصيل الدراسي")).toBe(1);
    expect(mentions("تؤثر سهولة الاستخدام في الرضا", "الرضا الوظيفي")).toBe(0.5);
    expect(mentions("يرتبط التوتر بالقلق", "القلق")).toBe(1);
    expect(mentions("توجد فروق للخبرة", "الخبرة")).toBe(1);
    expect(mentions("توجد علاقة بين الدافعية والتحصيل", "العمر")).toBe(0);
  });

  it("do not take a word that two names share for both of them", () => {
    const named = (from: DataAnalysisResult) => JSON.parse(JSON.stringify(from).replaceAll("Mean ease", "القيادة التحويلية").replaceAll("Mean interaction", "الرضا الوظيفي").replaceAll("Mean satisfaction", "الأداء الوظيفي")) as DataAnalysisResult;
    const keys = (text: string) => findingsFor(findingsOf(named(results.correlations), "ar"), text).map((f) => f.key);
    expect(keys("توجد علاقة ارتباطية بين القيادة التحويلية والأداء الوظيفي")).toEqual(["V17|V19"]);
    expect(keys("توجد علاقة بين القيادة والأداء الوظيفي")).toEqual(["V17|V19"]);
    expect(keys("توجد علاقة بين الرضا والأداء الوظيفي")).toEqual(["V18|V19"]);
    expect(keys("توجد علاقات بين القيادة التحويلية والرضا الوظيفي والأداء الوظيفي")).toEqual(["V17|V18", "V17|V19", "V18|V19"]);
    // Of a name that stands alone, one word is still enough.
    expect(mentioned("توجد علاقة بين القيادة والأداء", ["القيادة التحويلية", "الرضا الوظيفي"])("القيادة التحويلية")).toBe(0.5);
  });

  it("know a column whose name is nothing but a word such as score, where no other column is meant", () => {
    expect([mentions("تختلف الدرجة الكلية باختلاف النوع", "الدرجة الكلية"), mentions("تختلف الدرجة الكلية باختلاف النوع", "الدرجة الكلية", true), mentions("تختلف الدرجة باختلاف النوع", "الدرجة الكلية", true)]).toEqual([0, 1, 0]);
    const named = (key: string, ...names: string[]) => ({ ...findingsOf(results.correlation, "en")[0], key, names, main: true });
    const all = [named("score-age", "الدرجة الكلية", "العمر"), named("score-years", "الدرجة الكلية", "الخبرة"), named("age-years", "العمر", "الخبرة"), named("ease-age", "السهولة", "العمر")];
    const keys = (text: string) => findingsFor(all, text).map((f) => f.key);
    expect(keys("توجد علاقة بين الدرجة الكلية والعمر")).toEqual(["score-age"]);
    expect(keys("توجد علاقة بين الدرجة الكلية للسهولة والعمر")).toEqual(["ease-age"]);
  });
});

describe("suggesting results", () => {
  it("offers those that have all the columns of the text, and never a linked one", () => {
    const ids = (text: string, linked: LinkedResult[] = []) => suggest(text, linked, items, 20).map((i) => i.id);
    expect(ids("Female and male students differ in satisfaction")).toEqual(expect.arrayContaining(["welch", "mann_whitney"]));
    expect(ids("Satisfaction differs between study years")).toEqual(expect.arrayContaining(["anova", "kruskal"]));
    expect(ids("Satisfaction differs between study years", [link("anova")])).not.toContain("anova");
    expect(ids("Income is related to sleep")).toEqual([]);
  });

  it("knows a word that ends in -y in its plural", () => {
    const paired = item("paired", { result: JSON.parse(JSON.stringify(results.paired).replaceAll("Mean ease", "Trust (Mother)").replaceAll("Mean interaction", "Trust (Father)")) });
    const ids = (text: string) => suggest(text, [], [paired]).map((i) => i.id);
    expect(ids("Mothers and fathers differ in trust")).toEqual(["paired"]);
    expect(ids("A mother and a father differ in trust")).toEqual(["paired"]);
    expect(ids("Mothers and teachers differ in trust")).toEqual([]);
    const nannies = item("nannies", { result: JSON.parse(JSON.stringify(paired.result).replaceAll("(Father)", "(Nanny)")) });
    expect(suggest("Mothers and nannies differ in trust", [], [nannies])).toEqual([nannies]);
    const hours = item("hours", { result: JSON.parse(JSON.stringify(results.correlation).replaceAll("Mean ease", "Study hours").replaceAll("Mean satisfaction", "Stress")) });
    expect(suggest("Studies show that stress is related to sleep", [], [hours])).toEqual([]);
    expect(suggest("Stress is related to study hours", [], [hours])).toEqual([hours]);
  });

  it("puts the kind of analysis that the words ask for first", () => {
    const first = (text: string) => suggest(text, [], ["mediation", "regression", "correlations", "anova"].map((id) => item(id)))[0]?.id;
    expect(first("Ease is correlated with satisfaction")).toBe("correlations");
    expect(first("توجد علاقة ارتباطية بين ease و satisfaction")).toBe("correlations");
    expect(first("يوجد أثر ل ease في satisfaction")).toBe("regression");
    expect(first("Satisfaction differs between study years")).toBe("anova");
    expect(first("Interaction mediates the relationship between ease and satisfaction")).toBe("mediation");
  });

  it("puts a result about these columns before one about many others too", () => {
    const wide = item("wide", { result: results.correlations });
    const narrow = item("narrow", { result: { ...results.correlations, tables: results.correlations.tables.map((t) => (t.id === "correlation_pairs" ? { ...t, rows: t.rows.filter((r) => /ease/i.test(r.label.names.join()) && /satisfaction/i.test(r.label.names.join())) } : t)) } });
    expect(new Set(findingsOf(narrow.result, "en").flatMap((f) => f.names)).size).toBe(2);
    expect(suggest("Ease is correlated with satisfaction", [], [wide, narrow]).map((i) => i.id)).toEqual(["narrow", "wide"]);
  });

  it("finds a column called only the score, after those with a name of their own", () => {
    const called = (id: string, name: string) => item(id, { result: JSON.parse(JSON.stringify(results.welch).replaceAll(results.welch.outcome!, name)) });
    const all = [called("score", "Total score"), called("trust", "Trust")];
    const sex = results.welch.group!;
    expect(suggest(`The total score differs by ${sex}`, [], all).map((i) => i.id)).toEqual(["score"]);
    expect(suggest(`The total score of trust differs by ${sex}`, [], all).map((i) => i.id)).toEqual(["trust", "score"]);
  });
});

describe("the decision", () => {
  it("follows the chosen findings", () => {
    const ease = "Ease is related to satisfaction";
    expect(decisionOf(hypothesis(ease, [link("correlation")]))).toEqual({ kind: "supported", good: 1, total: 1 });
    expect(decisionOf(hypothesis(ease, [link("correlation", { expected: -1 })])).kind).toBe("opposite");
    expect(decisionOf(hypothesis("Men and women differ", [link("welch")])).kind).toBe("unsupported");
    expect(decisionOf(hypothesis(ease, [link("regression", { findings: ["factor:V17", "factor:V18"] })]))).toEqual({ kind: "partly", good: 1, total: 2 });
    expect(decisionOf(hypothesis(ease, [])).kind).toBe("untested");
    expect(decisionOf(hypothesis(ease, [link("reliability")])).kind).toBe("untested");
    expect(decisionOf(hypothesis("No difference", [link("anova")], { kind: "null" })).kind).toBe("rejected");
    expect(decisionOf(hypothesis("No difference", [link("welch")], { kind: "null" })).kind).toBe("not_rejected");
    expect(decisionOf(hypothesis("Is there one?", [link("anova")], { kind: "question" })).kind).toBe("question");
  });

  it("warns of a saved result that says the opposite, from the same file only", () => {
    const other = structuredClone(results.mann_whitney);
    other.tables.find((t) => t.id === "mann_whitney")!.rows[0].cells[2] = 0.01;
    const linked = resolve([link("welch")], items, "", "en", "question");
    expect(disagreements(linked, items, "en")).toEqual([]);
    expect(disagreements(linked, [...items, item("x", { result: other })], "en").map((i) => i.id)).toEqual(["x"]);
    expect(disagreements(linked, [item("x", { result: { ...other, fileSha256: "other" } })], "en")).toEqual([]);
  });

  it("tells what became of it when results were calculated again", () => {
    const chapter = chapterOf([hypothesis("Is there one?", [link("anova")], { kind: "question" }), hypothesis("Satisfaction differs", [link("welch")]), hypothesis("Other", [link("anova")]), hypothesis("Satisfaction differs again", [link("welch")])]);
    const was = structuredClone(results.welch);
    was.tables.find((t) => t.id === "t_test")!.rows.forEach((r) => (r.cells = r.cells.map((c) => (typeof c === "number" && c > 0 && c < 1 ? 0.001 : c))));
    const found = reconsidered(chapter, items, new Map([["welch", was]]), "en");
    expect(found.map((x) => [x.hypothesis.text, x.n, x.before.kind, x.now.kind])).toEqual([["Satisfaction differs", 1, "supported", "unsupported"], ["Satisfaction differs again", 3, "supported", "unsupported"]]);
    expect(reconsidered(chapter, items, new Map(), "en")).toEqual([]);
  });

  it("notices results from two versions of one file", () => {
    const old = item("old", { result: { ...results.welch, fileSha256: "old" } });
    expect(mixesVersions(chapterOf([hypothesis("a", [link("anova"), link("welch")])]), items)).toBe(false);
    expect(mixesVersions(chapterOf([hypothesis("a", [link("anova"), link("old")])]), [...items, old])).toBe(true);
  });
});

describe("the chapter", () => {
  const full = chapterOf(
    [
      hypothesis("Ease is related to satisfaction", [link("correlation")], { comment: "My own words.\n" }),
      hypothesis("Men and women differ in satisfaction", [link("welch")]),
      hypothesis("Interaction is related to satisfaction", [link("correlations")]),
      hypothesis("Ease is related to interaction", [link("correlations")]),
      hypothesis("What helps?", [link("anova")], { kind: "question" }),
      hypothesis("Not tested yet", []),
    ],
    { before: [link("descriptives")] },
  );

  it("numbers its tables in order, and puts a result that is used twice only once", () => {
    const chapter = buildChapter(full, items, look, "en");
    const titles = tablesOf(chapter).map((t) => t.title);
    titles.forEach((title, i) => expect(title).toMatch(new RegExp(`^Table 4-${i + 1}: `)));
    expect(titles.filter((t) => t.includes("Correlation details"))).toHaveLength(2);
    const text = textOf(chapter);
    const spearman = text.filter((t) => t.startsWith("Test used: Spearman"));
    expect(spearman).toHaveLength(2);
    expect(spearman[0]).toBe(spearman[1]);
    // The words of the thesis look the same on the page and in Word.
    expect(tablesOf(buildChapter(full, items, { ...look, style: "apa" }, "ar"))[0].title).toMatch(/^جدول \u200e\(4-1\)\u200e\n/);
    expect(tablesOf(buildChapter({ ...full, number: "" }, items, look, "en"))[0].title).toMatch(/^Table 1: /);
  });

  it("shows exactly the numbers of the results", () => {
    const [table] = tablesOf(buildChapter(chapterOf([hypothesis("a", [link("welch")])]), items, look, "en"));
    expect(table.rows).toEqual(buildReport(results.welch, "en").tables[0].rows);
    expect(table.own).toBe(true);
  });

  it("speaks of each hypothesis only about its own pair of columns", () => {
    const text = textOf(buildChapter(full, items, look, "en"));
    const at = (name: string) => text.indexOf(name);
    const third = text.slice(at("Hypothesis 3"), at("Hypothesis 4")).join("\n");
    expect(third).toContain("“Mean interaction” and “Mean satisfaction”");
    expect(third).not.toContain("“Mean ease”");
    expect(third).toContain("6 relationships were tested together");
  });

  it("ends each hypothesis with its decision and the person's words, or a place for them", () => {
    const text = textOf(buildChapter(full, items, look, "en"));
    const first = text.slice(text.indexOf("Hypothesis 1"), text.indexOf("Hypothesis 2"));
    expect(first.slice(-2)).toEqual(["Decision: The results support the hypothesis at the 0.05 level.", "My own words."]);
    const second = text.slice(text.indexOf("Hypothesis 2"), text.indexOf("Hypothesis 3"));
    expect(second.slice(-2)).toEqual([
      "Decision: There is no sufficient evidence for the hypothesis at the 0.05 level. This does not prove that it is false.",
      "[Your interpretation and comparison with earlier studies go here]",
    ]);
    expect(text.slice(text.indexOf("Question 1"), text.indexOf("Hypothesis 5")).join()).not.toContain("Decision:");
    expect(text).toContain("[No result is linked to this hypothesis yet]");
    const summary = tablesOf(buildChapter(full, items, look, "en")).find((t) => t.title.includes("Decisions on the hypotheses"))!;
    expect(summary.rows.map((r) => r.at(-1))).toEqual(["Supported", "No sufficient evidence", "No sufficient evidence", "No sufficient evidence", "Not tested yet"]);
  });

  it("names only the tests that were used, and says each shared note once", () => {
    const text = textOf(buildChapter(full, items, look, "en"));
    expect(text.filter((t) => t.startsWith("• "))).toHaveLength(5);
    expect(text.join()).not.toMatch(/Mann-Whitney/);
    const notes = text.slice(text.indexOf("Notes on the calculations"));
    expect(notes.filter((t) => t.startsWith("File: "))).toHaveLength(1);
    // The pairs of the correlation have numbers of people of their own.
    expect(text.filter((t) => t.startsWith("Rows in the file")).map((t) => t.replace(/\u00a0/g, " "))).toEqual(["Rows in the file: 120. People behind each pair: 117 to 120, because some did not answer both variables.", "Rows in the file: 120. Used: 120. Left out for missing answers: 0."]);
  });

  it("leaves out unticked tables and keeps the reason for the analysis", () => {
    const [first] = tableKeys(results.welch);
    const list = [item("welch", { why: "My supervisor asked for it." })];
    const chapter = buildChapter(chapterOf([hypothesis("a", [link("welch", { skip: [first] })])]), list, look, "en");
    expect(tablesOf(chapter).some((t) => t.title.includes("Group Statistics"))).toBe(false);
    expect(textOf(chapter)).toContain("Reason for choosing it: My supervisor asked for it.");
  });

  it("leaves out tables with a row for each person, as what the AI gets does", () => {
    for (const [name, id] of [["checkup", "pulling_people"], ["answer_signs", "signed_people"], ["growth", "growth_up"], ["raters_two", "disputed_rows"]]) {
      const ids = results[name].tables.map((t) => t.id);
      expect(ids).toContain(id);
      const report = buildReport(results[name], "en");
      const hidden = report.tables.filter((t) => t.onePerRow).map((t) => t.title);
      expect(hidden, name).toHaveLength(1);
      expect(resultForAi(report, "f.csv").tables, name).toHaveLength(ids.length - 1);
      const chapter = buildChapter(chapterOf([hypothesis("a", [link(name)])]), [item(name)], look, "en");
      expect(tablesOf(chapter).some((t) => t.title.includes(hidden[0])), name).toBe(false);
      expect(textOf(chapter).join("\n"), name).not.toMatch(/last table|table shows the first/);
    }
  });

  it("never talks to the person, claims proof, or leaves an SPSS name in an Arabic title", { timeout: 30_000 }, () => {
    const all = chapterOf(Object.keys(results).map((id) => hypothesis(id, [link(id)])));
    for (const locale of ["ar", "en"] as const) {
      for (const feminine of [false, true]) {
        const chapter = buildChapter({ ...all, feminine }, items, look, locale);
        for (const text of textOf(chapter)) {
          if (text.startsWith("[")) continue;
          expect(text).not.toMatch(TO_THE_PERSON);
          expect(text).not.toMatch(/accept|highly significant|is proven|نقبل|قبول الفرض|(^|\s)ثبت أن|دال جدًا/i);
        }
        if (locale === "ar") for (const t of tablesOf(chapter)) {
          expect(t.title).not.toMatch(/ \([A-Z][a-z]+ [A-Z]/);
          expect(t.term).toBeUndefined();
        }
        if (feminine && locale === "ar") expect(textOf(chapter).join("\n")).not.toMatch(/الفرض(?![يا])/);
      }
    }
  });
});

describe("a saved chapter", () => {
  it("is read again as it was, and a damaged part is left out", () => {
    const chapter = chapterOf([hypothesis("a", [link("x", { findings: ["groups"], expected: -1, skip: ["t"] })], { comment: "c" })], { title: "T", feminine: true, before: [link("y")] });
    expect(readChapter(JSON.parse(JSON.stringify(chapter)))).toEqual(chapter);
    expect(readChapter(undefined)).toBeNull();
    const found = { ...hypothesis("b", []), source: { file: "plan.docx", section: "Hypotheses" }, lacks: "income" };
    expect(readChapter(JSON.parse(JSON.stringify(chapterOf([found]))))?.hypotheses).toEqual([found]);
    expect(readChapter({ hypotheses: [{ ...hypothesis("b", []), source: { file: 3 }, lacks: 4 }] })?.hypotheses).toEqual([hypothesis("b", [])]);
    expect(readChapter({ hypotheses: [{ id: "1", text: "ok", kind: "other", results: [{ itemId: 3 }, { itemId: "a", expected: 7 }] }, { text: 5 }] })).toEqual(
      // A chapter of an earlier version keeps its tables where they were.
      chapterOf([{ id: "1", text: "ok", kind: "research", comment: "", results: [link("a")] }], { appendix: undefined }),
    );
    expect(readChapter({ hypotheses: [], appendix: "yes" })?.appendix).toBeUndefined();
    expect(isLinked(chapter, "y")).toBe(true);
    expect(isLinked(chapter, "z")).toBe(false);
    expect(isLinked(null, "x")).toBe(false);
  });
});
