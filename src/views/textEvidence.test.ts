import { describe, expect, it } from "vitest";
import { equationsIn, isNumber } from "./equations";
import type { DataAnalysisResult, PlanLine, ThesisFile } from "../types/dataAnalysis";
import type { AnalysisItem } from "./outputs";
import type { Standing } from "./planRecord";
import { FITTING, RESULTS, itemOf, resultOf, savedOf, type Locale } from "./testData/sentences";
import { evidenceIn, evidenceOf, saysSo, whyWithheld } from "./textEvidence";
import { buildReport } from "./analysisReport";
import { findingsOf, noEvidence } from "./findings";
import { placesOf } from "./numberPlaces";
import { textReport } from "./textReport";
import { checkThesis, doubtsIn } from "./thesisCheck";
import { spelled } from "./thesisSentences";
import { checkWording } from "./thesisWording";
import { reasonOf } from "../i18n/thesisWording";

const localeOf = (text: string): Locale => (/[\u0600-\u06ff]/.test(text) ? "ar" : "en");
const linesOf = (text: string): PlanLine[] =>
  [`# ${localeOf(text) === "ar" ? "نتائج الدراسة" : "Results"}`, ...text.split(" // ")].map((t) => {
    const [, marks, said] = /^(#*)\s*(.*)$/.exec(t)!;
    return { text: said, level: marks.length || null, bold: false, table: false };
  });
const read = (items: AnalysisItem[], text: string, stale: string[] = []) => checkWording(linesOf(text), null, items, new Set(stale), localeOf(text));
const evidence = (items: AnalysisItem[], text: string) => evidenceOf(read(items, text).numbers, localeOf(text));
/** The numbers of a text with their cells, in one line each. */
const cells = (ids: string, text: string) =>
  evidence(savedOf(ids, localeOf(text)), text).flatMap((s) => s.numbers.map((n) => [n.text, ...n.sources.flatMap((q) => q.cells.map((c) => `${q.item.id}: ${c.table} / ${c.row} / ${c.column} = ${c.shown}`))]));
const noted = (id: string, notes: string[], locale: Locale = "en", detail = {}): DataAnalysisResult => {
  const result = resultOf(id, locale);
  return { ...result, notes: [...result.notes, ...notes.map((code) => ({ code, detail: { key: null, names: [], ...detail } }))] as DataAnalysisResult["notes"] };
};
const states = (items: AnalysisItem[], text: string) => {
  const { fits, numbers, remarks } = read(items, text);
  return { fits, listed: numbers.length, states: remarks.map((r) => r.state) };
};

describe("the cell behind a number of the thesis", () => {
  it.each(FITTING)("is found, and holds that number: %i, %s, %s", (_, ids, text) => {
    const wording = read(savedOf(ids, localeOf(text)), text);
    const found = evidenceOf(wording.numbers, localeOf(text)).flatMap((s) => s.numbers);
    expect(found.length).toBeGreaterThan(0);
    for (const n of found) {
      expect(n.sources.length, n.text).toBeGreaterThan(0);
      const [said] = equationsIn(spelled(n.text));
      for (const { cells } of n.sources) {
        expect(cells.length, n.text).toBeGreaterThan(0);
        // A p that is printed as "<.001" and the p of a text may both be limits.
        for (const { shown } of cells) if (said && !shown.includes("<") && !said.bound) expect(isNumber(said, Number(shown.replace(/[^\d.-]/g, "")), true), `${n.text} ${shown}`).toBe(true);
      }
    }
  });
  it("names the table, the row and the column", () => {
    expect(cells("regression", "Trust predicted commitment (B = 0.476), but workload did not (B = 0.137, p = .126).")).toEqual([
      ["B = 0.476", expect.stringMatching(/^regression: .*Coefficients.* \/ Trust \/ B = 0\.476$/)],
      ["B = 0.137", expect.stringMatching(/ \/ Workload \/ B = 0\.137$/)],
      ["p = .126", expect.stringMatching(/ \/ Workload \/ .* = \.126$/)],
    ]);
    const [[said, cell]] = cells("regression", "أثرت الثقة في الالتزام (ب = 0.476).");
    expect(said).toContain("0.476");
    expect(cell).toMatch(/ \/ الثقة \/ .*B.* = 0\.476$/);
  });
  it("lists both results that have the same number", () => {
    const [n] = evidence(savedOf("correlation,correlations", "en"), "Trust and commitment were related, r = .505.")[0].numbers;
    expect(n.sources.map((s) => s.item.id)).toContain("correlation");
    const twice = [itemOf("one", resultOf("regression", "en")), itemOf("two", resultOf("regression", "en"))];
    expect(evidence(twice, "Trust predicted commitment (B = 0.476).")[0].numbers[0].sources.map((s) => s.item.id)).toEqual(["one", "two"]);
  });
  it("does not send a p to another line that has one below .001 as well", () => {
    const at = (id: string, text: string) => evidence([itemOf(id, resultOf(id, "en"))], text).flatMap((x) => x.numbers.flatMap((n) => n.sources.flatMap((q) => q.cells.map((c) => `${n.text}: ${c.row}`))));
    expect(at("missing_answers", "All factors together predicted satisfaction, F(2, 99.239) = 10.508, p < .001.").map((x) => x.split(": ")[1])).toEqual(["Gaps filled", "Gaps filled"]);
    expect(at("cause_map", "Trust predicted commitment (B = 0.475, t = 5.951, p < .001).").every((x) => x.endsWith("As the map says"))).toBe(true);
    expect(at("nested", "Age predicted distance (B = 0.660, p < .001).")).toEqual([expect.stringMatching(/: age$/i), expect.stringMatching(/: age$/i)]);
    // The fit of the whole model stands in a line with the name of the outcome.
    expect(new Set(at("importance", "Together, trust and workload explained 27.0% of the variance in commitment, F(2, 117) = 21.65, p < .001.").map((x) => x.split(": ")[1]))).toEqual(new Set(["Commitment"]));
    // Nothing in the sentence says which line has it.
    expect(at("joint_model", "The model agrees with the 9 studies only in part (χ²(2) = 196.42, p < .001, CFI = 0.808).").filter((x) => x.startsWith("p"))).toEqual([]);
    expect(at("agreement", "When both say the same, “Commitment” is higher the higher they both are (p < .001).")).toEqual([]);
    expect(new Set(at("before_after_groups", "The times differed, F(1, 58) = 80.788, p < .001.").map((x) => x.split(": ")[1])).size).toBe(1);
  });
  it("lists every cell of a result that can be meant", () => {
    const [n] = evidence(savedOf("reliability", "en"), "Cronbach's alpha for Interaction was .754.")[0].numbers;
    expect(n.sources[0].cells.length).toBe(2);
  });
  it.each([
    ["another variable", "Workload predicted commitment (B = 0.476)."],
    ["another sign", "Trust predicted commitment (B = -0.476)."],
    ["another p", "Trust predicted commitment (B = 0.476, p = .310)."],
    ["another interval", "Trust predicted commitment (B = 0.476, 95% CI [0.52, 0.91])."],
    ["the opposite in words", "Trust had a negative effect on commitment (B = 0.476, p < .001)."],
    ["الاتجاه في الكلام", "أثرت الثقة تأثيرًا سالبًا في الالتزام (ب = 0.476، مستوى الدلالة 0.000)."],
    ["غياب الدلالة في الكلام", "لم تؤثر الثقة تأثيرًا دالًا إحصائيًا في الالتزام (ب = 0.476، مستوى الدلالة 0.000)."],
    ["no significance in words", "Trust had no significant effect on commitment (B = 0.476, p < .001)."],
    ["متغير آخر", "أثر عبء العمل في الالتزام (ب = 0.476)."],
  ])("gives no cell to %s", (_, text) => {
    expect(states(savedOf("regression", localeOf(text)), text)).toEqual({ fits: 0, listed: 0, states: ["differs"] });
  });
  it("gives no cell of a result that is gone or old", () => {
    const text = "Trust predicted commitment (B = 0.476).";
    expect(states(savedOf("correlation", "en"), text)).toEqual({ fits: 0, listed: 0, states: ["unknown"] });
    const items = savedOf("regression", "en");
    const { numbers, remarks } = read(items, text, [items[0].id]);
    expect([numbers, remarks.map((r) => r.state)]).toEqual([[], ["old"]]);
  });
});

describe("a right number that is no evidence", () => {
  const SEM = { en: "Ease had a direct effect on satisfaction (β = .580, p < .001).", ar: "أثرت Ease في Satisfaction تأثيرًا مباشرًا (بيتا = 0.580)." };
  it("is told where the model came to an impossible solution", () => {
    for (const code of ["negative_variance", "constructs_not_apart", "axes_impossible_together"]) {
      const { remarks, numbers } = read([itemOf("sem", noted("sem", [code]))], SEM.en);
      expect(numbers).toEqual([]);
      expect(remarks).toMatchObject([{ state: "withheld", itemId: "sem", about: { kind: "withheld", why: ["impossible"], said: "β = .580, p < .001" } }]);
    }
    expect(states([itemOf("sem", noted("sem", ["negative_variance"], "ar"))], SEM.ar)).toEqual({ fits: 0, listed: 0, states: ["withheld"] });
    expect(states([itemOf("sem", resultOf("sem", "en"))], SEM.en)).toEqual({ fits: 1, listed: 1, states: [] });
  });
  it("is told where the rows go together, but not of an average", () => {
    const items = [itemOf("w", noted("welch", ["rows_not_apart"]))];
    expect(states(items, "There was no significant difference between women and men in commitment, t(111.71) = -0.21, p = .83.")).toEqual({ fits: 0, listed: 0, states: ["withheld"] });
    expect(states(items, "Women scored lower (M = 3.44) in commitment than men (M = 3.48).")).toEqual({ fits: 2, listed: 2, states: [] });
  });
  it("is told of the columns that are the same for a whole place, and of no other", () => {
    const items = [itemOf("r", noted("regression", ["same_for_place"], "en", { names: ["Workload"] }))];
    expect(states(items, "Workload had no effect on commitment (B = 0.137, p = .126).").states).toEqual(["withheld"]);
    expect(states(items, "Trust predicted commitment (B = 0.476).")).toEqual({ fits: 1, listed: 1, states: [] });
  });
  it("needs no word where the thesis says it itself", () => {
    const items = [itemOf("sem", noted("sem", ["negative_variance"]))];
    for (const more of ["The model came to an impossible solution, with a negative variance.", "This was a Heywood case.", "These numbers cannot be interpreted."])
      expect(states(items, `${SEM.en} ${more}`), more).toEqual({ fits: 1, listed: 1, states: [] });
    // Said under another heading, it does not reach the reader of this one.
    expect(states(items, `${SEM.en} // ## Another question // This was a Heywood case.`).states).toEqual(["withheld"]);
    expect(states([itemOf("sem", noted("sem", ["negative_variance"], "ar"))], `${SEM.ar} لكن النموذج انتهى إلى حل مستحيل.`).states).toEqual([]);
    const pairs = [itemOf("w", noted("welch", ["rows_not_apart"]))];
    expect(states(pairs, "Commitment did not differ by gender, t(111.71) = .21, p > .05. The answers of one couple are not independent.").states).toEqual([]);
    expect(states(pairs, "Commitment was the dependent variable. It did not differ by gender, t(111.71) = .21, p > .05.").states).toEqual(["withheld"]);
  });
  const WELCH = "Commitment did not differ by gender, t(111.71) = -0.21, p = .831.";
  it.each([
    ["welch", "rows_not_apart", WELCH, ["The assumption of independence of observations was met.", "The t test assumes independent observations.", "Commitment was independent of gender.", "Commitment was not independent of gender.", "There was no evidence of a difference.", "There was no evidence that they differ.", "Employees who did not trust their manager left.", "Commitment was the dependent variable.", "Age was not an independent variable.", "These results provide no evidence for the first hypothesis.", "The answers of women and men were alike.", "Participants' responses on trust and commitment were correlated.", "There was no dependence between observations.", "Independence was not violated.", "It was checked whether the observations were not independent."]],
    ["welch", "rows_not_apart", "لا توجد فروق ذات دلالة إحصائية في الالتزام تعزى لمتغير النوع، حيث بلغت قيمة ت (0.21).", ["ولا يعتمد الالتزام على النوع.", "ولا تفسر هذه النتيجة الفروق في العمر.", "هذه علاقة، وليست دليلًا على السبب.", "والعمر متغير غير مستقل هنا.", "وتحقق افتراض استقلال المشاهدات.", "وكانت إجابات الذكور والإناث متشابهة.", "لا يوجد عدم استقلال بين المشاهدات.", "أفراد العينة غير مترابطين.", "بيانات الدراسة غير مرتبطة ببعضها.", "ولا نعتمد على نموذج واحد في التفسير."]],
    ["sem", "negative_variance", SEM.en, ["It was impossible to reach all schools.", "It was impossible to estimate the number of schools.", "There was no evidence of a direct effect of age.", "Many students did not trust the platform.", "The correlation was negative.", "No negative variances were found.", "There were no Heywood cases.", "No convergence problems and Heywood cases were found.", "Impossible values such as an age of 200 were removed.", "The model produced no inadmissible estimates."]],
    ["sem", "negative_variance", SEM.ar, ["ومن المستحيل تعميم ذلك على كل الجامعات.", "ولا تفسر Ease سوى جزء صغير من التباين.", "وكانت العلاقة سالبة.", "ولا توجد تباينات سالبة.", "لا توجد ارتباطات أعلى من واحد وتباينات سالبة.", "ولم تظهر أي حالة هيوود.", "ولم ينته النموذج إلى حل غير مقبول."]],
  ])("is still told beside ordinary sentences, %s, %s: %s", (id, note, text, others) => {
    const items = [itemOf(id, noted(id, [note], localeOf(text)))];
    for (const more of ["", ...others]) expect(states(items, `${text} ${more}`).states, more).toEqual(["withheld"]);
  });
  it.each([
    ["welch", "rows_not_apart", WELCH, ["The answers of one couple are not independent.", "Independence was violated.", "Answers from the same family are related.", "The rows were not independent of each other.", "So this is no evidence, because the test does not suit the pairs.", "These results cannot be interpreted.", "The rows are dependent.", "The assumption of independent observations was violated.", "This result is not evidence.", "The answers of the two partners were correlated.", "This is not a random sample and the observations are not independent."]],
    ["welch", "rows_not_apart", "لا توجد فروق ذات دلالة إحصائية في الالتزام تعزى لمتغير النوع، حيث بلغت قيمة ت (0.21).", ["والصفوف غير المستقلة تخالف شرط الاختبار.", "وإجابات الزوجين مترابطة.", "وهذه النتيجة ليست دليلًا، لأن الصفوف أزواج.", "ولا يمكن الاعتماد على هذه النتيجة.", "ولم يتحقق شرط استقلال المشاهدات.", "وشرط الاستقلال غير متحقق.", "وإجابات الزوجين تعتمد على بعضها.", "ولا يمكن الوثوق بهذه النتيجة.", "وهذه النتيجة لا تعد دليلًا.", "العينة ليست عشوائية والمشاهدات غير مستقلة.", "ولا يُعتد بهذه النتيجة."]],
    ["sem", "negative_variance", SEM.en, ["The error variance was negative.", "The solution was not admissible.", "The model gave an improper solution.", "A Heywood case appeared.", "The model did not converge properly and gave a negative variance.", "One variance was below zero."]],
    ["sem", "negative_variance", SEM.ar, ["وكان تباين الخطأ سالبًا.", "وظهرت تباينات أخطاء سالبة.", "وانتهى النموذج إلى حل غير ممكن.", "والحل الذي وصل إليه النموذج مستحيل.", "لا تعتمد على هذه النتيجة بعد."]],
  ])("needs no word where the thesis says it in other words, %s, %s: %s", (id, note, text, others) => {
    const items = [itemOf(id, noted(id, [note], localeOf(text)))];
    for (const more of others) expect(states(items, `${text} ${more}`).states, more).toEqual([]);
  });
  it("shows the sentence that seems to say so, because it can be about another model", () => {
    const items = [itemOf("sem", noted("sem", ["negative_variance"]))];
    for (const more of ["The first model gave an improper solution and was dropped.", "The negative variance was corrected.", "The solution was improper; it was not fixed."]) {
      const wording = read(items, `${SEM.en} ${more}`);
      expect([wording.remarks, wording.admitted], more).toEqual([[], [{ text: more, itemId: "sem", why: ["impossible"] }]]);
      const saved = JSON.stringify(textReport(wording, () => null, true, "en"));
      expect(saved).toContain("Check that the sentence is about this result");
    }
    expect(read(items, SEM.en).admitted).toEqual([]);
    // Whole, and each of them.
    const [long, second] = [`${"The estimation used maximum likelihood with all answers of the people who had agreed to take part, ".repeat(3)}and in the first model a Heywood case appeared.`, "The final model also came to an impossible solution."];
    expect(read(items, `${SEM.en} ${long} ${second}`).admitted.map((a) => a.text)).toEqual([long, second]);
    expect(read([itemOf("sem", resultOf("sem", "en"))], `${SEM.en} This was a Heywood case.`).admitted).toEqual([]);
  });
  it("marks the place of the same number that is no evidence", () => {
    const [sound, failed] = [itemOf("good", resultOf("sem", "en")), itemOf("broken", noted("sem", ["negative_variance"]))];
    const { numbers, remarks } = read([sound, failed], SEM.en);
    expect(remarks).toEqual([]);
    for (const n of evidenceOf(numbers, "en").flatMap((s) => s.numbers)) expect(n.sources.map((s) => [s.item.id, s.why])).toEqual([["good", undefined], ["broken", ["impossible"]]]);
  });
  describe("in a table of the thesis", () => {
    const asTables = (result: DataAnalysisResult, locale: Locale) =>
      ({ fileName: "t.docx", tables: buildReport(result, locale).tables.map((t, index) => ({ index, before: ["", t.title], after: null, rows: [t.headers, ...t.rows].map((row) => row.map((text, column) => ({ text, column, span: 1, merged: false }))) })) }) as unknown as ThesisFile;
    const check = (result: DataAnalysisResult, items: AnalysisItem[], locale: Locale = "en") => checkThesis(asTables(result, locale), items, new Set());
    it.each([
      ["sem", "negative_variance", [], "impossible"],
      ["welch", "rows_not_apart", [], "rows"],
      ["regression", "same_for_place", ["Workload"], "part"],
    ] as const)("is told once for the result, with the tables that hold it, %s", (id, note, names, doubt) => {
      for (const locale of ["en", "ar"] as const) {
        const result = noted(id, [note], locale, { names });
        const [told, sound] = [check(result, [itemOf(id, result)], locale), check(result, [itemOf(id, resultOf(id, locale))], locale)];
        const found = doubtsIn(told);
        expect(found).toMatchObject([{ itemId: id, doubt }]);
        expect(found[0].tables.length).toBeGreaterThan(0);
        // The numbers stay right, and an average describes the answers whatever the test makes of them.
        expect(told.map((t) => t.counts)).toEqual(sound.map((t) => t.counts));
        expect(doubtsIn(sound)).toEqual([]);
        if (id === "welch") expect(told.some((t) => t.rows.flat().some((c) => c.numbers.some((n) => n.state === "match" && !n.doubts)))).toBe(true);
        // The tests of the whole model rest on that factor as well.
        if (id === "regression") expect(found[0].tables.length).toBeGreaterThan(1);
      }
    });
    it("is told of the numbers of a sound model that come from an impossible one beside it", () => {
      const result = noted("sem", ["measures_impossible"]);
      const [found, ...more] = doubtsIn(check(result, [itemOf("sem", result)]));
      expect([found.doubt, more, evidenceIn(result)]).toEqual(["impossible_part", [], "part"]);
      const titles = buildReport(result, "en").tables.map((t) => t.title);
      expect(found.tables.map((i) => titles[i])).toEqual(titles.filter((t) => /Fornell|measurement/i.test(t)));
    });
    it("is told of each reason: both of the whole, or one of the whole and one of a part", () => {
      const doubts = (notes: string[], detail = {}) => {
        const result = noted("sem", notes, "en", detail);
        return doubtsIn(check(result, [itemOf("sem", result)])).map((d) => d.doubt).sort();
      };
      expect(doubts(["rows_not_apart", "negative_variance"])).toEqual(["both"]);
      expect(doubts(["same_for_place", "negative_variance"], { names: ["Ease"] })).toEqual(["impossible", "part"]);
      expect(doubts(["same_for_place", "measures_impossible"], { names: ["Ease"] })).toEqual(["impossible_part", "part"]);
      expect(doubts(["rows_not_apart", "measures_impossible"])).toEqual(["impossible_part", "rows"]);
    });
    it("is not told of a table that leaves the impossible step out", () => {
      const result = noted("unfair", []);
      result.notes.push({ code: "impossible_step", detail: { key: "errors", names: [] } });
      const [whole, short] = [asTables(result, "en"), asTables(result, "en")];
      for (const t of short.tables) t.rows = t.rows.filter(([first]) => !first.text.startsWith("4."));
      const told = (file: ThesisFile) => doubtsIn(checkThesis(file, [itemOf("f", result)], new Set())).map((d) => [d.doubt, d.tables.length]);
      expect(told(whole)).toEqual([["impossible_part", 2]]);
      expect(told(short)).toEqual([]);
    });
    it("is not told where a sound result has the same number, whichever was saved first", () => {
      const [failed, sound] = [noted("sem", ["negative_variance"]), resultOf("sem", "en")];
      for (const items of [[itemOf("a", failed), itemOf("b", sound)], [itemOf("b", sound), itemOf("a", failed)]]) expect(doubtsIn(check(sound, items))).toEqual([]);
    });
  });
  it("is told of a result as a whole", () => {
    expect([evidenceIn(resultOf("sem", "en")), evidenceIn(noted("sem", ["negative_variance"])), evidenceIn(noted("welch", ["rows_not_apart"])), evidenceIn(noted("regression", ["same_for_place"], "en", { names: ["Workload"] }))]).toEqual(["", "impossible", "rows", "part"]);
  });
  it.each(["en", "ar"] as const)("draws no sentence in the chapter from an impossible solution, in %s", (locale) => {
    const said = (r: DataAnalysisResult) => { const { paragraphs, figures } = buildReport(r, locale); return [...paragraphs, ...(figures ?? []).map((f) => ("caption" in f ? f.caption : ""))].join("\n"); };
    const [sound, failed] = [said(resultOf("sem", locale)), said(noted("sem", ["negative_variance"], locale))];
    const finding = locale === "en" ? /positive relationship with|accounts for|not enough evidence of a relationship/ : /موجبة|يفسّر النموذج|لا توجد أدلة كافية/;
    expect(sound).toMatch(finding);
    expect(failed).not.toMatch(finding);
    expect(failed).toContain(locale === "en" ? "Nothing is said here about the relationships" : "لا يُقال هنا شيء عن العلاقات");
  });
  it.each(["en", "ar"] as const)("knows the app's own words for it, in %s", (locale) => {
    const said = (id: string, code: string) => buildReport(noted(id, [code], locale), locale).paragraphs.map(spelled);
    for (const code of ["negative_variance", "constructs_not_apart", "axes_impossible_together"]) expect(said("sem", code).some((p) => saysSo("impossible", p)), code).toBe(true);
    for (const why of ["rows", "impossible"] as const) expect(saysSo(why, spelled(`B = 1 (${noEvidence(why, locale)})`)), why).toBe(true);
  });
  it("is told of a whole model and of a step that rest on such a column", () => {
    const of = (id: string, name: string) => [itemOf(id, noted(id, ["same_for_place"], "en", { names: [name] }))];
    for (const text of ["The model explained 27.1% of the variance in commitment.", "The model explained 27.1% of the variance in commitment, F(3, 116) = 14.36, p < .001."]) {
      expect(states(of("regression", "Workload"), text).states, text).toEqual(["withheld"]);
      expect(states([itemOf("r", resultOf("regression", "en"))], text).states, text).toEqual([]);
    }
  });
  it.each([
    ["sem", "Satisfaction", "Ease explained 10.6% of the variance in interaction."],
    ["pls", "Satisfaction", "The model explained 6.5% of the variance in interaction."],
    ["mediation", "Commitment", "Trust explained 4.1% of the variance in workload."],
  ])("is not told of an equation without such a column, %s", (id, name, text) => {
    const of = (n: string) => states([itemOf(id, noted(id, ["same_for_place"], "en", { names: [n] }))], text).states;
    expect(of(name)).toEqual([]);
    expect(of(id === "mediation" ? "Trust" : "Ease")).toEqual(["withheld"]);
  });
  it("does not take long for a long text", () => {
    const start = performance.now();
    for (const piece of ["answers ", "variance of x ", "independence of word ", "صفوف ", "إجابات ", "حل كلمة ", "rows of "]) for (const why of ["rows", "impossible"] as const) saysSo(why, spelled(piece.repeat(5000)));
    expect(performance.now() - start).toBeLessThan(3000);
  });
  it("agrees with the findings of the app for every number that both have", () => {
    const off: string[] = [];
    const whom = (p: { names: string[][]; implied: string[] }) => [...new Set([...p.names[0], ...p.implied])].sort().join();
    for (const id of Object.keys(RESULTS)) {
      const base = resultOf(id, "en");
      for (const name of new Set(findingsOf(base, "en").flatMap((f) => f.names))) {
        const result = { ...base, notes: [...base.notes, { code: "same_for_place", detail: { key: null, names: [name] } }] } as DataAnalysisResult;
        const places = placesOf(itemOf(id, result), result);
        for (const f of findingsOf(result, "en"))
          for (const p of places.filter((x) => !x.cell && x.row === `finding|${f.key}` && !["mean", "sd", "alpha"].includes(x.statistic))) {
            if ((whyWithheld(p).length > 0) !== Boolean(f.withheld)) off.push(`${id}, ${name}: ${f.key}`);
            // The same line of a table, by all of its numbers.
            for (const q of places.filter((x) => x.cell && x.statistic === p.statistic && x.shown === f.stat && whom(x) === whom(p)))
              if ((whyWithheld(q).length > 0) !== Boolean(f.withheld)) off.push(`${id}, ${name}: ${f.key}, ${q.key}`);
          }
      }
    }
    expect([...new Set(off)]).toEqual([]);
  });
  // Once a sentence is compared with these, its remark has to name the part, as the note at the tables does.
  it("compares no sentence with the tables that can be impossible while the rest is sound", () => {
    const tables = ["sem_measurement", "fornell_larcker", "fair_steps", "fair_changes"];
    const held = Object.entries(RESULTS).filter(([, r]) => r.tables.some((t) => tables.includes(t.id)));
    expect(new Set(held.flatMap(([, r]) => r.tables.map((t) => t.id).filter((id) => tables.includes(id)))).size).toBe(4);
    expect(held.flatMap(([id, r]) => placesOf(itemOf(id, r), r).filter((p) => tables.includes(p.cell?.table ?? "")))).toEqual([]);
  });
  it("gives both reasons where there are two, and the one that is left where the thesis says the other", () => {
    const of = (text: string) => read([itemOf("sem", noted("sem", ["rows_not_apart", "negative_variance"], localeOf(text)))], text);
    const whys = (text: string) => of(text).remarks.map((r) => (r.about.kind === "withheld" ? r.about.why : []));
    const [couples, heywood] = ["The answers of one couple are not independent.", "This was a Heywood case."];
    expect(whys(SEM.en)).toEqual([["rows", "impossible"]]);
    expect(whys(SEM.ar)).toEqual([["rows", "impossible"]]);
    expect(whys(`${SEM.en} ${couples}`)).toEqual([["impossible"]]);
    expect(whys(`${SEM.en} ${heywood}`)).toEqual([["rows"]]);
    expect(whys(`${SEM.en} ${couples} ${heywood}`)).toEqual([]);
    expect(of(`${SEM.en} These numbers cannot be interpreted.`)).toMatchObject({ remarks: [], admitted: [{ why: ["rows", "impossible"] }] });
    const [{ state, about }] = of(SEM.en).remarks;
    expect(reasonOf(state, about, false, "en")).toBe("Your results have \u2066β = .580, p < .001\u2069, but it is no evidence, because the test does not suit the way the answers were collected, and because the model came to an impossible solution. Say so beside the number.");
    expect(noEvidence("both", "ar")).toBe("ليست دليلًا، لأن الاختبار لا يناسب طريقة جمع الإجابات، ولأن النموذج انتهى إلى حل مستحيل");
  });
  it("asks for the reasons of one result that has the number, and blames no text that gives them", () => {
    const sem = (id: string, notes: string[]) => itemOf(id, noted("sem", notes));
    const said = `${SEM.en} The answers of one couple are not independent.`;
    const both = [sem("both", ["rows_not_apart", "negative_variance"]), sem("rows", ["rows_not_apart"])];
    const one = [sem("impossible", ["negative_variance"]), sem("rows", ["rows_not_apart"])];
    for (const items of [both, [...both].reverse(), one, [...one].reverse()]) {
      expect(read(items, said)).toMatchObject({ remarks: [], admitted: [{ itemId: "rows", why: ["rows"] }] });
      expect(read(items, SEM.en).remarks).toHaveLength(1);
    }
  });
  it("gives each number of a sentence the reason of its own result", () => {
    const LINK = "Trust and commitment were related, r = .505";
    const text = `${LINK}, and ease had a direct effect on satisfaction (β = .580, p < .001).`;
    const items = [itemOf("r", noted("correlation", ["rows_not_apart"])), itemOf("sem", noted("sem", ["negative_variance"]))];
    const told = (t: string) => read(items, t).remarks.filter((r) => r.state === "withheld").map((r) => [r.itemId, r.about.kind === "withheld" ? [r.about.said, r.about.why] : r.state]);
    expect(told(text)).toEqual([["r", ["r = .505", ["rows"]]], ["sem", ["β = .580, p < .001", ["impossible"]]]]);
    expect(told(`${LINK} (p < .001). The answers of one couple are not independent.`)).toEqual([]);
    expect(told(`${text} The answers of one couple are not independent.`)).toEqual([["sem", ["β = .580, p < .001", ["impossible"]]]]);
  });
  it("counts where a sound result has it as well", () => {
    const items = [itemOf("bad", noted("sem", ["negative_variance"])), itemOf("good", resultOf("sem", "en"))];
    expect(states(items, SEM.en)).toEqual({ fits: 1, listed: 1, states: [] });
  });
});

describe("the check as a file", () => {
  const standing = () => ({ state: "exploratory", differences: [] }) as Standing;
  it.each(["en", "ar"] as const)("has every remark and every source, in %s", (locale) => {
    const text = "Trust predicted commitment (B = 0.476). // Workload predicted commitment (B = 0.476). // Trust explained a lot (B = 9.99).";
    const report = textReport(read(savedOf("regression", "en"), text), standing, true, locale);
    const tables = report.blocks!.flatMap((b) => (b.type === "table" ? [b] : []));
    expect(tables.map((t) => t.rows.length)).toEqual([1, 1, 1]);
    const [row] = tables[2].rows;
    expect(row[0]).toBe("Trust predicted commitment (B = 0.476).");
    expect(row[2]).toContain(locale === "en" ? "n = 120, Exploratory" : "ن = 120");
    expect(row[3]).toMatch(/ \/ Trust \/ .*B/);
    expect(row[4]).toBe("0.476");
    for (const t of tables) for (const r of t.rows) expect(r).toHaveLength(t.headers.length);
  });
  it("tells two results of the same title apart by when they were calculated", () => {
    const at = (id: string, ranAt: string) => itemOf(id, { ...resultOf("regression", "en"), ranAt });
    const items = [at("one", "2026-12-28T10:00:00Z"), at("two", "2026-12-29T11:30:00Z")];
    const of = (list: typeof items) => {
      const { blocks } = textReport(read(list, "Trust predicted commitment (B = 0.476)."), standing, false, "en");
      return blocks!.flatMap((b) => (b.type === "table" ? b.rows.map((r) => r[2]) : []));
    };
    expect(of(items)).toEqual([expect.stringMatching(/, 2026-12-2\d \d\d:\d\d:00 \(/), expect.stringMatching(/, 2026-12-2\d \d\d:\d\d:00 \(/)]);
    expect(new Set(of(items)).size).toBe(2);
    expect(of(items.slice(0, 1))[0]).not.toContain("2026-12");
  });
});
