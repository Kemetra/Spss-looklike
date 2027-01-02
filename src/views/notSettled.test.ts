import { describe, expect, it } from "vitest";
import { documentText } from "../i18n/chapter";
import { sayCause, sayHypothesis } from "../i18n/twoRuns";
import { oldOnlyIn } from "../components/OldNumbers";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult, DatasetSummary, PlanLine } from "../types/dataAnalysis";
import { NEW_CHAPTER, decide, resolve, type Chapter, type HypothesisKind, type LinkedResult } from "./chapter";
import { entriesOf, isYes, verdictOf } from "./chapterEntries";
import { yoursIn } from "./chapterNeeds";
import { decisionWithReasons, reasonsOf } from "./chapterReasons";
import { buildChapter } from "./chapterReport";
import { NOT_BESIDE } from "./chapterPlan";
import { claimInterval } from "./claim";
import { buildReport } from "./analysisReport";
import { ENGINE, OPEN_NOTES, ROW_GUESSES, canDiffer, canLeaveOpen, numbersCanDiffer } from "./engineRules";
import { findingsOf, noEvidence } from "./findings";
import { nextSteps } from "./nextSteps";
import type { AnalysisItem } from "./outputs";
import { NO_PAPERS } from "./papers";
import { explain } from "./plainReport";
import { sameNumbers } from "./repeat";
import { sharesUnsaid } from "./sharedUnsaid";
import { buildDeck } from "./slides";
import { fromStudy, studyWithoutRare } from "./resultsForAi";
import { request } from "./testData/plans";
import sample from "./testData/sampleResults.json";
import { doubtOf, evidenceIn, sameAnswer, saysSo } from "./textEvidence";
import { spelled } from "./thesisSentences";
import { checkWording } from "./thesisWording";
import { TO_THE_PERSON } from "./thesisVoice";
import { compareRuns } from "./twoRuns";
import { LEAVES_OPEN } from "./unsettled";
import { vivaQuestions } from "./viva";

/** Real results of the app's own sample questionnaire, which holds invented answers, with notes put in. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
type Note = DataAnalysisResult["notes"][number];
const note = (code: string, key: string, ...names: string[]): Note => ({ code, detail: { key, names } });
const having = (name: string, engine: number, ...notes: Note[]): DataAnalysisResult => ({ ...structuredClone(results[name]), engine, notes: [...results[name].notes, ...notes] });
const item = (result: DataAnalysisResult, id = "a"): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result });
const link = (findings: string[] | null, itemId = "a"): LinkedResult => ({ itemId, findings, expected: null, skip: [] });
const LOCALES = ["en", "ar"] as const;

const judge = (items: AnalysisItem[], links: LinkedResult[], locale: "en" | "ar" = "en", kind: HypothesisKind = "research") => {
  const linked = resolve(links, items, "x", locale, kind);
  const decision = decide(kind, linked, "x");
  const d = documentText(locale, false);
  const reasons = reasonsOf(decision, linked, locale, d);
  return { decision, d, reasons, text: decisionWithReasons(decision, reasons, d) };
};
const of = (r: DataAnalysisResult, key: string, locale: "en" | "ar" = "en", kind: HypothesisKind = "research") => judge([item(r)], [link([key])], locale, kind);

/** Each note, on a relationship that it names, beside another one of the same result that it does not name. */
const CASES: { name: string; made: Note; about: string; other: string }[] = [
  { name: "correlations", made: note("part_of_whole", "V17|V19", "Mean ease", "Mean satisfaction"), about: "V17|V19", other: "V18|V19" },
  { name: "correlations", made: note("same_answers", "V19|V17", "Mean satisfaction", "Mean ease"), about: "V17|V19", other: "V17|V18" },
  { name: "regression", made: note("same_answers", "V19|V17", "Mean satisfaction", "Mean ease"), about: "factor:V17", other: "factor:V18" },
  { name: "regression", made: note("one_person_holds", "V17", "Mean ease"), about: "factor:V17", other: "factor:V18" },
  { name: "regression", made: note("one_person_turns", "V18", "Mean interaction"), about: "factor:V18", other: "factor:V17" },
  { name: "correlations", made: note("doubt_kept_here", "V17|V19", "Mean ease", "Mean satisfaction"), about: "V17|V19", other: "V18|V19" },
  { name: "moderation", made: note("curve_or_interaction", "V17|V18", "Mean ease", "Mean interaction"), about: "V17|V18", other: "" },
  { name: "moderation", made: note("end_of_scale", "V17|V18", "Mean ease", "Mean interaction"), about: "V17|V18", other: "" },
  { name: "pls", made: note("arrow_from_weights", "L1|L2", "Ease", "Interaction"), about: "L1|L2", other: "L2|L3" },
];
/** The key of the finding for these columns, however the analysis calls it. */
const keyFor = (name: string, columns: string) => {
  const found = findingsOf(results[name], "en");
  const key = (found.find((f) => f.key === columns) ?? found.find((f) => f.key.endsWith(columns)) ?? found.find((f) => columns === "V17|V18" && f.main))?.key;
  if (!key) throw new Error(`${name}: ${columns} is none of ${found.map((f) => f.key).join(", ")}`);
  return key;
};

describe("a relationship that is not settled", () => {
  it("is what exactly seven notes leave, in one list for the rules and the reasons", () => {
    expect([...LEAVES_OPEN].sort()).toEqual([...OPEN_NOTES, ...ROW_GUESSES].sort());
    expect(new Set(CASES.map((c) => c.made.code))).toEqual(new Set(OPEN_NOTES));
  });

  it("is neither supported nor not supported, and says why in both languages", () => {
    for (const { name, made, about } of CASES) for (const locale of LOCALES) for (const kind of ["research", "null"] as const) {
      const key = keyFor(name, about);
      const { decision, reasons, text, d } = of(having(name, 15, made), key, locale, kind);
      expect(decision, `${made.code} ${name}`).toEqual({ kind: "unsettled", good: 0, total: 1 });
      expect(reasons.said, made.code).toHaveLength(1);
      expect(text).toContain(reasons.said[0]);
      expect(text).toMatch(locale === "en" ? /^Not settled: .*neither supported nor not supported/ : /لم يُحسم.*ولا إنه غير مدعوم/);
      expect(text).not.toMatch(TO_THE_PERSON);
      expect(d.short(decision)).toBe(locale === "en" ? "Not settled" : "لم يُحسم");
    }
    expect(documentText("ar", true).short({ kind: "unsettled", good: 0, total: 1 })).toBe("لم تُحسم");
  });

  it("does not reach a hypothesis about another relationship", () => {
    for (const { name, made, other } of CASES.filter((c) => c.other)) {
      const key = keyFor(name, other);
      const [now, plain] = [of(having(name, 15, made), key), of(having(name, 15), key)];
      expect(now.decision, `${made.code} ${name}`).toEqual(plain.decision);
      expect(now.decision.kind).not.toBe("unsettled");
    }
  });

  it("stays decided where a softer note stands alone", () => {
    const soft = [note("one_person_pulls", "V17", "Mean ease"), note("bent_relation", "V17", "Mean ease"), note("uneven_spread", "V17", "Mean ease"), note("high_vif", "V17", "Mean ease")];
    for (const n of soft) {
      const [now, plain] = [of(having("regression", 15, n), keyFor("regression", "factor:V17")), of(having("regression", 15), keyFor("regression", "factor:V17"))];
      expect(now.decision, n.code).toEqual(plain.decision);
    }
    // Beside one that leaves it open, only that one is the reason.
    const both = of(having("regression", 15, ...soft, note("one_person_turns", "V17", "Mean ease")), keyFor("regression", "factor:V17"));
    expect(both.decision.kind).toBe("unsettled");
    expect(both.reasons.said.join()).toContain("one person");
    expect(both.reasons.said.join()).not.toContain("size of this number");
  });

  it("does not take the route through an arrow, nor what differs between groups, for the arrow", () => {
    const route = findingsOf(results.pls, "en").find((f) => f.key.includes("L1|L2|L3"))!;
    expect(of(having("pls", 15, note("arrow_from_weights", "L1|L2", "Ease", "Interaction")), route.key).decision.kind).not.toBe("unsettled");
  });

  it("keeps the verdict of a result by older rules, and says what the newer ones would give", () => {
    for (const { name, made, about } of CASES) for (const engine of [undefined, 14]) for (const [i, locale] of LOCALES.entries()) {
      const key = keyFor(name, about);
      const old = { ...having(name, 14, made), engine } as DataAnalysisResult;
      const { decision, text, d } = of(old, key, locale);
      const { today, ...own } = decision;
      expect(own, name).toEqual(of({ ...having(name, 14), engine } as DataAnalysisResult, key, locale).decision);
      expect(today).toEqual({ kind: "unsettled", good: 0, total: 1 });
      expect(text).toContain(["By the newer rules the decision would be: Not settled", "وحسب القواعد الأحدث يكون القرار: لم يُحسم"][i]);
      expect(d.short(decision)).toContain(["[by the newer rules: Not settled]", "[حسب القواعد الأحدث: لم يُحسم]"][i]);
      expect(findingsOf(old, locale).some((f) => f.withheld === "unsettled")).toBe(false);
      expect(evidenceIn(old)).toBe("");
    }
  });

  it("leaves the decision to the other results, which then say how many are not settled", () => {
    const open = having("regression", 15, note("one_person_turns", "V17", "Mean ease"));
    const clear = findingsOf(results.correlations, "en").find((f) => f.clear)!;
    const links = [link([keyFor("regression", "factor:V17")]), link([clear.key], "b")];
    const [en, ar] = LOCALES.map((l) => judge([item(open), item(having("correlations", 15), "b")], links, l));
    expect(en.decision).toEqual({ kind: "supported", good: 1, total: 1, unsettled: 1 });
    expect(en.text).toContain("One more result behind it is not settled and does not count here.");
    expect(en.d.short(en.decision)).toBe("Supported (1 not settled)");
    expect(ar.text).toContain("لم تُحسم ولا تدخل في هذا القرار، وعددها 1");
    // None of them is evidence: not settled, although another is no evidence for another reason.
    const rows = having("correlations", 15, note("rows_not_apart", "", ""));
    expect(judge([item(open), item(rows, "b")], links).decision).toEqual({ kind: "unsettled", good: 0, total: 2 });
  });

  it("gives way to a reason that makes the whole result no evidence", () => {
    const r = having("regression", 15, note("rows_not_apart", "", ""), note("one_person_turns", "V17", "Mean ease"));
    expect(of(r, keyFor("regression", "factor:V17")).decision).toMatchObject({ kind: "withheld", why: "rows" });
    expect(evidenceIn(r)).toBe("rows");
  });

  /** The findings of a result that are not settled because of these notes. */
  const openIn = (r: DataAnalysisResult, ...notes: Note[]) => findingsOf({ ...structuredClone(r), engine: 15, notes: [...r.notes, ...notes] }, "en").filter((f) => f.withheld === "unsettled").map((f) => f.key);
  const only = (r: DataAnalysisResult, table: string, ...keys: string[]) => ({ ...r, tables: r.tables.map((t) => (t.id === table ? { ...t, rows: t.rows.filter((x) => keys.includes(x.label.key)) } : t)) });

  it("reaches every number of a factor where one answer of several is explained", () => {
    expect(openIn(results.unordered, note("one_person_turns", "V3", "Motivation"))).toEqual(["factor:V2=1|V3", "factor:V2=2|V3"]);
    expect(openIn(results.unordered, note("one_person_holds", "V4", "Contract"))).toEqual(["factor:V2=1|V4|V4=2", "factor:V2=2|V4|V4=2"]);
  });

  it("reaches the numbers of the groups of a factor, which have the names of the groups", () => {
    const { regression, whole_factor: three } = results;
    const [satisfaction, write] = [regression.outcome!, three.outcome!];
    expect(openIn(regression, note("part_of_whole", "V1|V19", "Gender", satisfaction))).toEqual(["factor:V1=2"]);
    expect(openIn(regression, note("same_answers", "V19|V1", satisfaction, "Gender"))).toEqual(["factor:V1=2"]);
    expect(openIn(three, note("part_of_whole", "V4|V9", "Kind", write)).sort()).toEqual(["factor:V4=2", "factor:V4=3", "whole:V4"]);
    // Two factors that share answers say nothing about either with the outcome, nor does a name that both columns have.
    expect(openIn(regression, note("same_answers", "V1|V17", "Gender", "Mean ease"))).toEqual([]);
    expect(openIn(regression, note("same_answers", "V1|V19", satisfaction, satisfaction))).toEqual([]);
  });

  it("takes the test of a model with a single factor for the test of this factor", () => {
    const two = only(results.regression, "coefficients", "constant", "V1=2");
    for (const n of [note("one_person_turns", "V1", "Gender"), note("part_of_whole", "V1|V19", "Gender", two.outcome!)]) {
      expect(openIn(two, n), n.code).toEqual(["model", "factor:V1=2"]);
      expect(of({ ...two, engine: 15, notes: [...two.notes, n] }, "model").reasons.said, n.code).toHaveLength(1);
    }
    // A factor of three groups has one test for both of its numbers, and nobody was looked for in that one.
    const three = only(results.whole_factor, "coefficients", "constant", "V4=2", "V4=3");
    expect(openIn(three, note("one_person_turns", "V4", "Kind"))).toEqual(["factor:V4=2", "factor:V4=3"]);
    expect(openIn(three, note("part_of_whole", "V4|V9", "Kind", three.outcome!))).toContain("model");
    // Beside another factor, the test of all of them stays.
    expect(openIn(results.regression, note("one_person_turns", "V1", "Gender"))).toEqual(["factor:V1=2"]);
  });

  it("leaves the test of an interaction with several groups to stand, as one person was looked for in each product alone", () => {
    const { moderation } = results;
    const products = { id: "coefficients", columns: [{ key: "b", names: [] }], rows: ["V17|V18=2", "V17|V18=3", "V18=2", "V18=3"].map((k) => ({ label: { key: k, names: [k] }, cells: [1] })) };
    const groups = { ...moderation, notes: [...moderation.notes, note("reference_group", "V18=1", "Low")], tables: [...moderation.tables.filter((t) => t.id !== "coefficients"), products] } as unknown as DataAnalysisResult;
    const names = ["Mean ease", "Mean interaction"];
    expect(openIn(moderation, note("one_person_turns", "V17|V18", ...names))).toContain("interaction");
    expect(openIn(groups, note("one_person_turns", "V17|V18", ...names))).not.toContain("interaction");
    for (const code of ["curve_or_interaction", "end_of_scale"]) expect(openIn(groups, note(code, "V17|V18", ...names)), code).toContain("interaction");
  });

  it("is in no sample result, so no decision about one changes", () => {
    let decided = 0;
    for (const [name, r] of Object.entries(results)) for (const f of findingsOf({ ...r, engine: 15 }, "en")) {
      decided += 1;
      expect(f.withheld, name).not.toBe("unsettled");
    }
    expect(decided).toBeGreaterThan(250);
  });
});

describe("every place that speaks of a decision", () => {
  const key = keyFor("regression", "factor:V17");
  const r = having("regression", 15, note("one_person_turns", "V17", "Mean ease"));
  const chapter: Chapter = { ...NEW_CHAPTER, hypotheses: [{ id: "h", text: "Mean ease matters", kind: "research", results: [link([key])], comment: "" }] };
  const items = [item(r)];

  it("says that it is not settled, and nowhere that it is supported or not", () => {
    for (const [i, locale] of LOCALES.entries()) {
      const words = ["Not settled", "لم يُحسم"][i];
      const [entry] = entriesOf(chapter, items, locale);
      expect(isYes(entry.decision)).toBe(false);
      const blocks = buildChapter(chapter, items, DEFAULT_LOOK, locale).blocks!;
      const row = blocks.flatMap((b) => (b.type === "table" ? b.rows : [])).find((x) => x.at(-1)?.startsWith(words));
      expect(row, locale).toBeDefined();
      const deck = JSON.stringify(buildDeck(items, NO_PAPERS, locale, { chapter, items }).slides);
      expect(deck).toContain(words);
      const asked = vivaQuestions(items, chapter, locale).filter((q) => q.id.startsWith("hypothesis:h"));
      expect(asked.map((q) => [q.id, q.kind])).toEqual([["hypothesis:h:unsettled", "defect"]]);
      expect(asked[0].evidence[0].doubt).toBe("unsettled");
      expect(asked[0].evidence[0].texts.join()).not.toContain(noEvidence("unsettled", locale));
    }
    const yours = yoursIn(chapter, items, "en");
    expect([yours.unsettled, yours.unfit, yours.impossible, yours.untested].map((x) => x.length)).toEqual([1, 0, 0, 0]);
  });

  it("knows the numbers of that relationship, and leaves the others alone", () => {
    expect(evidenceIn(r)).toBe("unsettled_part");
    const t = r.tables.find((x) => x.id === "coefficients")!;
    const p = t.columns.findIndex((c) => c.key === "b");
    const at = (row: string) => doubtOf(r, "coefficients", "b", t.rows.find((x) => x.label.key === row)!.cells[p] as number);
    expect([at("V17"), at("V18")]).toEqual([["unsettled_part"], []]);
    expect(doubtOf({ ...r, engine: 14 }, "coefficients", "b", t.rows.find((x) => x.label.key === "V17")!.cells[p] as number)).toEqual([]);
  });

  it("takes a sentence of a thesis that gives the reason, in both languages", () => {
    for (const said of [noEvidence("unsettled", "en"), noEvidence("unsettled", "ar"), "This relationship is not settled.", "One person alone decides this answer.", "The result rests on a single participant.", "لم تُحسم هذه العلاقة.", "يحسم هذه الإجابة شخص واحد وحده."]) expect(saysSo("unsettled", spelled(said)), said).toBe(true);
    for (const said of ["Ease raises satisfaction.", "One person was left out.", "No one person alone decides this.", "يرتبط الرضا بالسهولة."]) expect(saysSo("unsettled", spelled(said)), said).toBe(false);
  });

  it("reads its own decision in a thesis as no decision, and others that say neither", () => {
    const wording = (text: string, locale: "en" | "ar", kind: HypothesisKind = "research") => {
      const asked = { ...chapter, feminine: true, hypotheses: [{ ...chapter.hypotheses[0], kind }] };
      const head = locale === "en" ? ["Hypotheses", "The first hypothesis: Mean ease matters", "Results"] : ["فرضيات الدراسة", "الفرضية الأولى: Mean ease matters", "نتائج الدراسة"];
      const lines = [[head[0], 1], [head[1], null], [head[2], 1], [text, null]].map(([t, level]) => ({ text: t, level, bold: false, table: false })) as PlanLine[];
      return checkWording(lines, asked, items, new Set(), locale).remarks;
    };
    const seen = (text: string, locale: "en" | "ar", kind?: HypothesisKind) => JSON.stringify(wording(text, locale, kind));
    const own = LOCALES.map((l) => decisionWithReasons({ kind: "unsettled", good: 0, total: 1 }, { said: [], isWhole: true } as never, documentText(l, true)));
    for (const kind of ["research", "null"] as const) for (const [locale, text] of [
      ["en", own[0]], ["ar", own[1]], ["en", `The first hypothesis: ${own[0]}`], ["ar", `الفرضية الأولى: ${own[1]}`],
      ["en", "The first hypothesis is neither supported nor rejected."], ["en", "The results neither support nor reject the first hypothesis."], ["ar", "الفرضية الأولى ليست مدعومة ولا غير مدعومة."], ["ar", "الفرضية الأولى لم تُحسم."],
      ["en", "There is no evidence for or against H1."], ["en", "There is no evidence for H1 or against it."], ["ar", "الفرضية الأولى غير مقبولة ولا مرفوضة."], ["ar", "الفرضية الأولى لم تُقبل ولم تُرفض."],
    ] as const) expect(seen(text, locale, kind), `${kind}: ${text}`).not.toContain('"differs"');
    for (const [locale, text] of [["en", "The first hypothesis was supported."], ["en", "The first hypothesis was not supported."], ["en", "The first hypothesis was not supported or confirmed."], ["ar", "الفرضية الأولى مدعومة."], ["ar", "الفرضية الأولى غير مدعومة."],
      ["en", "H1 was not supported or not confirmed."], ["ar", "الفرضية الأولى غير مقبولة وغير مدعومة."], ["ar", "الفرضية الأولى غير مدعومة وغير مقبولة."], ["ar", "الفرضية الأولى لم تتحقق وغير مدعومة."]] as const) expect(seen(text, locale), text).toContain('"differs"');
    // A no and a yes, or a no said twice, is a decision: it is at least said to be not understood.
    for (const text of ["غير مدعومة ومرفوضة", "لم تُقبل ورفضت", "لم تتحقق ورُفضت", "غير صحيحة ومرفوضة", "لم تُرفض وقبلت", "غير مرفوضة ومدعومة"]) expect(wording(`الفرضية الأولى ${text}.`, "ar"), text).not.toEqual([]);
  });

  it("shows no direction of it on the map, and says how many are not settled", () => {
    const open = having("correlations", 15, note("one_person_turns", "V17|V19", "Mean ease", "Mean satisfaction"));
    const both = (engine: number): Chapter => ({ ...chapter, hypotheses: [{ ...chapter.hypotheses[0], results: [link(["V17|V19"]), link([key], engine === 15 ? "b" : "a")] }] });
    const said = (locale: "en" | "ar") => verdictOf(entriesOf(both(15), [item(open), item(having("regression", 15), "b")], locale)[0], false, locale);
    expect(said("en")).toEqual({ yes: true, text: "The data support it (1 not settled)" });
    expect(said("ar").text).toContain("(نتائج لم تُحسم: 1)");
    const old = { ...chapter, hypotheses: [{ ...chapter.hypotheses[0], results: [link(["V17|V19"])] }] };
    expect(verdictOf(entriesOf(old, [item({ ...open, engine: 14 })], "en")[0], false, "en").text).toBe("A positive relationship [by the newer rules: Not settled]");
  });

  it("is no change of the data for the committee when only the rules are newer", () => {
    const before = (result: DataAnalysisResult, now = r) => [{ ...item(now), earlier: [{ result, made: null, aiDraft: null, replacedAt: "x" }] }];
    const asked = (result: DataAnalysisResult, now = r) => vivaQuestions(before(result, now), chapter, "en").some((q) => q.id === "changed");
    const old = { ...r, engine: 14, notes: results.regression.notes };
    const other = structuredClone(old);
    const cells = other.tables.find((x) => x.id === "coefficients")!.rows[0].cells;
    cells[1] = (cells[1] as number) + 0.1;
    expect([asked(old), asked(r, old), asked(other)]).toEqual([false, false, true]);
  });

  it("speaks plainly, without yes or no", () => {
    for (const [i, locale] of LOCALES.entries()) {
      expect(explain(r, locale).say.join(" ")).toContain(["Not settled, which means neither a yes nor a no", "لم يُحسم، أي لا نعم ولا لا"][i]);
      expect(explain(r, locale).say.join(" ")).not.toMatch(/higher in “Mean ease”|الأعلى في «Mean ease»/);
      const moderated = having("moderation", 15, note("end_of_scale", "V17|V18", "Mean ease", "Mean interaction"));
      expect(explain(moderated, locale)).toMatchObject({ clear: null, bars: null });
      expect(nextSteps(moderated, { inChapter: false, done: new Set(), tabs: null })).toEqual([{ id: "unsettled" }]);
      expect(claimInterval(moderated, buildReport(moderated, locale))).toBeNull();
    }
  });
});

describe("a result by older rules", () => {
  it("is not called old for its numbers on a slide, where only the check or the rule is", () => {
    const today = { files: () => null, old: [], preparedNow: () => null, again: null };
    const sem = having("sem", 13);
    const checked = { ...sem, structure: { ...sem.structure!, constructs: [...sem.structure!.constructs, ...sem.structure!.constructs].slice(0, 3) } } as DataAnalysisResult;
    const [rule, check, numbers] = [item(having("regression", 14, note("one_person_turns", "V17", "Mean ease")), "rule"), item(checked, "check"), item(having("regression", 1), "numbers")];
    const only = oldOnlyIn(today, null);
    expect([rule, check, numbers].map(only)).toEqual(["rule", "check", null]);
    // A file that changed since makes the numbers old, whatever else is.
    expect(oldOnlyIn({ ...today, old: [rule as never] }, null)(rule)).toBeNull();
    for (const [i, locale] of LOCALES.entries()) {
      const said = (one: AnalysisItem) => JSON.stringify(buildDeck([one], NO_PAPERS, locale, undefined, { ...NOT_BESIDE, stale: new Set([one.id]), oldOnly: only }).slides);
      const [old, words] = [["Old numbers", "أرقام قديمة"][i], [["Old rule, same numbers", "القاعدة قديمة والأرقام كما هي"][i], ["Old check, same numbers", "الفحص قديم والأرقام كما هي"][i]]];
      expect([said(rule).includes(old), said(rule).includes(words[0]), said(check).includes(old), said(check).includes(words[1])], locale).toEqual([false, true, false, true]);
      expect(said(numbers)).toContain(old);
      expect(said(rule)).not.toContain(["These numbers are from before", "هذه الأرقام من قبل"][i]);
    }
  });

  it("is called old only where it can carry such a note, or was never looked through for one person", () => {
    const bare = (name: string) => having(name, 14);
    for (const name of ["regression", "moderation", "pls", "correlations", "kendall"]) expect(canDiffer(bare(name)), name).toBe(false);
    for (const { name, made } of CASES) {
      const old = having(name, 14, made);
      expect([canDiffer(old), numbersCanDiffer(old), canLeaveOpen(old)], made.code).toEqual([true, false, true]);
      expect(canDiffer({ ...old, engine: ENGINE })).toBe(false);
    }
    // Pearson's correlation looks for one person who decides it since the last version of rules 14.
    expect(canDiffer(bare("correlation"))).toBe(true);
    for (const code of ["looked_at", "not_looked_at"]) expect(canDiffer(having("correlation", 14, note(code, "person")))).toBe(false);
    expect(Object.keys(results).filter((k) => canDiffer(bare(k)))).toEqual(["correlation"]);
  });

  it("is told from its file when a score that came with it is held against its own answers", () => {
    const data = { fileName: "f.sav", sheet: null, sha256: "s", columns: ["V1", "V2", "V3", "V4"].map((k) => ({ key: k, origin: null })), found: { scores: [{ column: "V4", items: ["V1", "V2"] }], copies: [] } } as unknown as DatasetSummary;
    const asked = (patch: Parameters<typeof request>[1], analysis: DataAnalysisResult["analysis"] = "correlation", engine = 14, notes: Note[] = []) =>
      ({ ...item({ ...having("correlation", engine, ...notes), analysis, fileName: "f.sav", sheet: null, fileSha256: "s" }), made: { request: request(analysis, patch) } }) as unknown as AnalysisItem;
    expect(sharesUnsaid(asked({ variables: ["V4", "V1"] }), data)).toBe(true);
    expect(sharesUnsaid(asked({ variables: ["V4", "V3"] }), data)).toBe(false);
    expect(sharesUnsaid(asked({ outcome: "V4", variables: ["V2", "V3"] }, "regression"), data)).toBe(true);
    // Two factors of one model are not held against each other.
    expect(sharesUnsaid(asked({ outcome: "V3", variables: ["V4", "V1"] }, "regression"), data)).toBe(false);
    expect(sharesUnsaid(asked({ variables: ["V4", "V1"] }, "correlation", 15), data)).toBe(false);
    expect(sharesUnsaid(asked({ variables: ["V4", "V1"] }, "correlation", 14, [note("part_of_whole", "V1|V4", "a", "b")]), data)).toBe(false);
    expect(sharesUnsaid(asked({ variables: ["V4", "V1"] }), { ...data, sha256: "other" })).toBe(false);
    expect(sharesUnsaid(asked({ variables: ["V4", "V1"] }), null)).toBe(false);
  });

  it("is what an assistant reads too, and not why where that would say whose number it is", () => {
    const linked = (made: Note, engine = ENGINE) => ({ items: [item(having("correlations", engine, made))], chapter: { ...NEW_CHAPTER, hypotheses: [{ id: "h", text: "H", kind: "research" as const, comment: "", results: [link(["V17|V19"])] }] } });
    for (const code of ["one_person_turns", "one_person_holds"]) for (const [i, locale] of LOCALES.entries()) {
      const { items, chapter } = linked(note(code, "V17|V19", "Mean ease", "Mean satisfaction"));
      const sent = JSON.stringify(studyWithoutRare(chapter, items, locale).items);
      const text = JSON.stringify(fromStudy(chapter, items, locale, [], (study) => buildChapter(study.chapter!, study.items, DEFAULT_LOOK, locale), (one) => one));
      expect(text, code).toContain(["Not settled", "لم يُحسم"][i]);
      // Whose number it is may be told of a pair whose numbers go to the assistant anyway, and never that one person alone makes it possible.
      const told = code === "one_person_turns";
      expect([/one person alone|شخص واحد وحده/.test(text), sent.includes("doubt_kept_here")], code).toEqual([told, !told]);
    }
  });

  it("differs from a newer run only by the rule, and the comparison says so", () => {
    const made = note("one_person_turns", "V17", "Mean ease");
    const key = keyFor("regression", "factor:V17");
    const chapter = { ...NEW_CHAPTER, hypotheses: [{ id: "h", text: "x", kind: "research", results: [link([key])], comment: "" }] } as Chapter;
    const compared = (b: DataAnalysisResult, a: DataAnalysisResult) => compareRuns({ items: [item(b)], chapter }, { items: [item(a)], chapter }, [], "en");
    const [old, now] = [having("regression", 14, made), having("regression", 15, made)];
    // The note itself can be new too.
    for (const [b, a] of [[old, now], [now, old]]) {
      const { pairs, hypotheses, form } = compared(b, a);
      expect([pairs[0].causes.map((c) => c.what), pairs[0].numbers, form]).toEqual([["open"], "same", []]);
      expect(hypotheses).toMatchObject([{ what: "decision", byRule: "same" }]);
      expect(hypotheses[0].byCheck).toBeUndefined();
      expect(sayHypothesis(hypotheses[0], "en", false)).toMatch(/Not settled.*Only the rule for the decision is a newer one\./);
      expect(sayHypothesis(hypotheses[0], "ar", false)).toContain("وقاعدة القرار وحدها هي الأحدث");
      for (const l of LOCALES) expect(sayCause(pairs[0].causes[0], l)).toBeTruthy();
    }
    // Nobody had looked for it in the older one.
    expect(compared(having("regression", 14), now)).toMatchObject({ pairs: [{ causes: [{ what: "open" }] }], hypotheses: [{ what: "decision", byRule: "same" }] });
    // Calculated again, it is another answer with the same numbers.
    expect([sameNumbers(old, now), sameAnswer(old, now), sameAnswer(having("regression", 14), having("regression", 15))]).toEqual([true, false, true]);
    expect(compared(having("regression", 14), having("regression", 15))).toMatchObject({ hypotheses: [], form: ["rules"] });
    expect(compared(old, structuredClone(old)).hypotheses).toEqual([]);
  });
});
